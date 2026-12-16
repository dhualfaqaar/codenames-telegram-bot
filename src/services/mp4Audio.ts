/**
 * Extract audio from a non-fragmented ISO BMFF file without re-encoding.
 * Keep box positions and sizes unchanged so the existing stco/co64 offsets
 * remain valid; replace video tracks with free boxes and erase their samples.
 * Unsupported or malformed files are rejected, not returned as fake audio.
 */
interface Box { start: number; end: number; data: number; type: string }
interface Range { start: number; end: number }

export function extractMp4Audio(source: Uint8Array): Uint8Array | null {
  try {
    const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
    const boxes = (start: number, end: number): Box[] | null => {
      const found: Box[] = [];
      for (let pos = start; pos < end;) {
        if (end - pos < 8) return null;
        let size = view.getUint32(pos), header = 8;
        if (size === 1) {
          if (end - pos < 16) return null;
          const wide = view.getBigUint64(pos + 8);
          if (wide > BigInt(Number.MAX_SAFE_INTEGER)) return null;
          size = Number(wide); header = 16;
        } else if (size === 0) size = end - pos;
        if (size < header || size > end - pos) return null;
        const type = String.fromCharCode(...source.subarray(pos + 4, pos + 8));
        found.push({start:pos, end:pos + size, data:pos + header, type});
        pos += size;
      }
      return found;
    };
    const children = (box: Box) => boxes(box.data, box.end);
    const top = boxes(0, source.length);
    if (!top || top[0]?.type !== 'ftyp' || top.filter(box => box.type === 'moov').length !== 1 || top.some(box => box.type === 'moof')) return null;
    const moov = top.find(box => box.type === 'moov');
    const mdats = top.filter(box => box.type === 'mdat');
    if (!moov || !mdats.length) return null;
    const moovChildren = children(moov);
    if (!moovChildren || moovChildren.some(box => box.type === 'mvex')) return null;

    const tracks: Array<{ box: Box; kind: string; mdia: Box }> = [];
    for (const box of moovChildren.filter(item => item.type === 'trak')) {
      const trackChildren = children(box), mdia = trackChildren?.find(item => item.type === 'mdia');
      const mediaChildren = mdia && children(mdia), hdlr = mediaChildren?.find(item => item.type === 'hdlr');
      if (!mdia || !mediaChildren || !hdlr || hdlr.data + 12 > hdlr.end) return null;
      const kind = String.fromCharCode(...source.subarray(hdlr.data + 8, hdlr.data + 12));
      tracks.push({box,kind,mdia});
    }
    if (!tracks.some(track => track.kind === 'soun')) return null;
    const videos = tracks.filter(track => track.kind === 'vide');
    // Already audio-only. Crucial for old drafts incorrectly marked as video:
    // retain the original ftyp, metadata and every byte of the sound file.
    if (!videos.length) return source;

    const samples = (mdia: Box): Range[] | null => {
      const minf = children(mdia)?.find(item => item.type === 'minf');
      const stbl = minf && children(minf)?.find(item => item.type === 'stbl');
      const entries = stbl && children(stbl);
      const stsc = entries?.find(item => item.type === 'stsc');
      const stsz = entries?.find(item => item.type === 'stsz');
      const offsets = entries?.find(item => item.type === 'stco' || item.type === 'co64');
      if (!stsc || !stsz || !offsets || stsc.data + 8 > stsc.end || stsz.data + 12 > stsz.end || offsets.data + 8 > offsets.end) return null;
      const scCount = view.getUint32(stsc.data + 4), sampleSize = view.getUint32(stsz.data + 4);
      const sampleCount = view.getUint32(stsz.data + 8), chunkCount = view.getUint32(offsets.data + 4);
      const stride = offsets.type === 'stco' ? 4 : 8;
      if (!scCount || !sampleCount || !chunkCount || scCount > Math.floor((stsc.end - stsc.data - 8) / 12) ||
          chunkCount > Math.floor((offsets.end - offsets.data - 8) / stride) ||
          (!sampleSize && sampleCount > Math.floor((stsz.end - stsz.data - 12) / 4)) || sampleCount > source.length) return null;
      const mapping: Array<{ first: number; count: number }> = [];
      for (let i = 0; i < scCount; i++) {
        const pos = stsc.data + 8 + i * 12, first = view.getUint32(pos), count = view.getUint32(pos + 4);
        if (!first || !count || first > chunkCount || (i === 0 && first !== 1) || (i > 0 && first <= mapping[i - 1].first)) return null;
        mapping.push({first,count});
      }
      const ranges: Range[] = [];
      let sample = 0, rule = 0;
      for (let chunk = 1; chunk <= chunkCount; chunk++) {
        while (rule + 1 < mapping.length && mapping[rule + 1].first <= chunk) rule++;
        const at = offsets.data + 8 + (chunk - 1) * stride;
        const wide = stride === 8 ? view.getBigUint64(at) : BigInt(view.getUint32(at));
        if (wide > BigInt(Number.MAX_SAFE_INTEGER)) return null;
        const start = Number(wide);
        let length = 0;
        for (let n = 0; n < mapping[rule].count; n++) {
          if (sample >= sampleCount) return null;
          length += sampleSize || view.getUint32(stsz.data + 12 + sample * 4);
          sample++;
        }
        const end = start + length;
        if (!Number.isSafeInteger(end) || !mdats.some(mdat => start >= mdat.data && end <= mdat.end)) return null;
        if (length) ranges.push({start,end});
      }
      return sample === sampleCount ? ranges : null;
    };

    // Never erase an audio or other track sample. Unknown/unsupported sample
    // tables fail closed instead of silently returning a damaged file.
    const videoRanges: Range[] = [], otherRanges: Range[] = [];
    for (const track of tracks) {
      const ranges = samples(track.mdia);
      if (!ranges) return null;
      (track.kind === 'vide' ? videoRanges : otherRanges).push(...ranges);
    }
    otherRanges.sort((a,b) => a.start-b.start);
    const maxEnds: number[] = [];
    for (const range of otherRanges) maxEnds.push(Math.max(maxEnds.at(-1) || 0, range.end));
    for (const range of videoRanges) {
      let low = 0, high = otherRanges.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (otherRanges[mid].start < range.end) low = mid + 1;
        else high = mid;
      }
      if (low && maxEnds[low - 1] > range.start) return null;
    }
    const output = Uint8Array.from(source);
    for (const range of videoRanges) output.fill(0,range.start,range.end);
    for (const track of videos) output.set([0x66,0x72,0x65,0x65], track.box.start + 4); // free
    return output;
  } catch {
    return null;
  }
}

/** Only report container layout, never byte contents or signed provider URLs. */
export function mp4AudioLayout(source: Uint8Array): 'fragmented' | 'flat' | 'unknown' {
  try {
    const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
    let pos = 0, moov = false, fragment = false;
    while (pos + 8 <= source.length) {
      let size = view.getUint32(pos), header = 8;
      if (size === 1) {
        if (pos + 16 > source.length) return 'unknown';
        const wide = view.getBigUint64(pos + 8);
        if (wide > BigInt(Number.MAX_SAFE_INTEGER)) return 'unknown';
        size = Number(wide); header = 16;
      } else if (size === 0) size = source.length - pos;
      if (size < header || size > source.length - pos) return 'unknown';
      const type = String.fromCharCode(...source.subarray(pos + 4, pos + 8));
      if (type === 'moov') moov = true;
      if (type === 'moof') fragment = true;
      pos += size;
    }
    return pos === source.length && moov ? fragment ? 'fragmented' : 'flat' : 'unknown';
  } catch { return 'unknown'; }
}

/**
 * Fragmented MP4s use moof/traf instead of stco sample tables. Hide the video
 * track and its fragments in place; do not change box lengths or mdat offsets.
 * Only the selected audio track remains referenced. The orphan video bytes stay
 * in mdat (we cannot safely shrink it without rewriting every data offset).
 * Reject unfamiliar layouts rather than handing an intact video to sendAudio.
 */
export function extractFragmentedMp4Audio(source: Uint8Array): Uint8Array | null {
  if (source.length < 1024 || source.length > 20 * 1024 * 1024) return null;
  try {
    const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
    const boxes = (start: number, end: number): Box[] | null => {
      const found: Box[] = [];
      for (let pos = start; pos < end;) {
        if (found.length >= 20000 || end - pos < 8) return null;
        let size = view.getUint32(pos), header = 8;
        if (size === 1) {
          if (end - pos < 16) return null;
          const wide = view.getBigUint64(pos + 8);
          if (wide > BigInt(Number.MAX_SAFE_INTEGER)) return null;
          size = Number(wide); header = 16;
        } else if (size === 0) size = end - pos;
        if (size < header || size > end - pos) return null;
        found.push({ start: pos, end: pos + size, data: pos + header,
          type: String.fromCharCode(...source.subarray(pos + 4, pos + 8)) });
        pos += size;
      }
      return found;
    };
    const top = boxes(0, source.length);
    if (!top || top[0]?.type !== 'ftyp' || top.filter(b => b.type === 'moov').length !== 1 ||
        !top.some(b => b.type === 'moof') || !top.some(b => b.type === 'mdat')) return null;
    const moov = top.find(b => b.type === 'moov')!;
    const moovChildren = boxes(moov.data, moov.end);
    const mvex = moovChildren?.find(b => b.type === 'mvex');
    if (!moovChildren || !mvex) return null;
    const trackIds = new Map<number, { kind: string; box: Box }>();
    for (const track of moovChildren.filter(b => b.type === 'trak')) {
      const children = boxes(track.data, track.end);
      const tkhd = children?.find(b => b.type === 'tkhd');
      const mdia = children?.find(b => b.type === 'mdia');
      const mdiaChildren = mdia && boxes(mdia.data, mdia.end);
      const hdlr = mdiaChildren?.find(b => b.type === 'hdlr');
      if (!tkhd || !hdlr || hdlr.data + 12 > hdlr.end) return null;
      const version = source[tkhd.data];
      const at = tkhd.data + (version === 0 ? 12 : version === 1 ? 20 : 0);
      if (at + 4 > tkhd.end || (version !== 0 && version !== 1)) return null;
      const id = view.getUint32(at);
      const kind = String.fromCharCode(...source.subarray(hdlr.data + 8, hdlr.data + 12));
      if (!id || trackIds.has(id) || (kind !== 'soun' && kind !== 'vide')) return null;
      if (kind === 'soun') {
        const minf = mdiaChildren?.find(b => b.type === 'minf');
        const stbl = minf && boxes(minf.data, minf.end)?.find(b => b.type === 'stbl');
        const stsd = stbl && boxes(stbl.data, stbl.end)?.find(b => b.type === 'stsd');
        if (!stsd || stsd.data + 16 > stsd.end || view.getUint32(stsd.data + 4) !== 1 ||
            view.getUint32(stsd.data + 8) < 16 || stsd.data + 8 + view.getUint32(stsd.data + 8) > stsd.end ||
            String.fromCharCode(...source.subarray(stsd.data + 12, stsd.data + 16)) !== 'mp4a') return null;
      }
      trackIds.set(id, { kind, box: track });
    }
    const audios = [...trackIds.entries()].filter(([, value]) => value.kind === 'soun');
    const videos = [...trackIds.entries()].filter(([, value]) => value.kind === 'vide');
    if (audios.length !== 1 || videos.length < 1) return null;
    const trex = boxes(mvex.data, mvex.end);
    if (!trex || trex.filter(b => b.type === 'trex').length !== trackIds.size) return null;
    const videoBoxes: Box[] = videos.map(([, value]) => value.box);
    const seenTrex = new Set<number>();
    for (const box of trex.filter(b => b.type === 'trex')) {
      if (box.data + 8 > box.end) return null;
      const id = view.getUint32(box.data + 4);
      if (seenTrex.has(id) || !trackIds.has(id)) return null;
      seenTrex.add(id);
      if (trackIds.get(id)!.kind === 'vide') videoBoxes.push(box);
    }
    const audioRanges: Range[] = [], videoRanges: Range[] = [];
    const mdats = top.filter(b => b.type === 'mdat');
    let sampleCountTotal = 0;
    for (const fragment of top.filter(b => b.type === 'moof')) {
      const children = boxes(fragment.data, fragment.end);
      if (!children) return null;
      let audioFragment = false;
      for (const traf of children.filter(b => b.type === 'traf')) {
        const fields = boxes(traf.data, traf.end);
        const tfhd = fields?.find(b => b.type === 'tfhd');
        if (!tfhd || tfhd.data + 8 > tfhd.end || !fields?.some(b => b.type === 'trun')) return null;
        const id = view.getUint32(tfhd.data + 4);
        const track = trackIds.get(id);
        if (!track) return null;
        const tfhdFlags = view.getUint32(tfhd.data) & 0xffffff;
        let at = tfhd.data + 8, base: number;
        if (tfhdFlags & 1) {
          if (at + 8 > tfhd.end) return null;
          const offset = view.getBigUint64(at);
          if (offset > BigInt(Number.MAX_SAFE_INTEGER)) return null;
          base = Number(offset); at += 8;
        } else if (tfhdFlags & 0x20000) base = fragment.start;
        else return null; // ambiguous implicit base offset
        if (tfhdFlags & 2) at += 4; // sample_description_index
        if (tfhdFlags & 8) at += 4; // default_sample_duration
        let defaultSize = 0;
        if (tfhdFlags & 16) {
          if (at + 4 > tfhd.end) return null;
          defaultSize = view.getUint32(at); at += 4;
        }
        if (tfhdFlags & 32) at += 4; // default_sample_flags
        if (at > tfhd.end) return null;
        for (const trun of fields!.filter(b => b.type === 'trun')) {
          if (trun.data + 12 > trun.end) return null;
          const flags = view.getUint32(trun.data) & 0xffffff;
          if (!(flags & 1)) return null; // require explicit data offset per run
          const count = view.getUint32(trun.data + 4);
          sampleCountTotal += count;
          if (!count || sampleCountTotal > 100000) return null;
          let sampleAt = trun.data + 8;
          const dataOffset = view.getInt32(sampleAt); sampleAt += 4;
          if (flags & 4) sampleAt += 4; // first_sample_flags
          let dataAt = base + dataOffset;
          if (!Number.isSafeInteger(dataAt)) return null;
          for (let i = 0; i < count; i++) {
            if (flags & 0x100) sampleAt += 4; // duration
            const size = flags & 0x200 ? (sampleAt + 4 <= trun.end ? view.getUint32(sampleAt) : 0) : defaultSize;
            if (flags & 0x200) sampleAt += 4;
            if (flags & 0x400) sampleAt += 4; // sample_flags
            if (flags & 0x800) sampleAt += 4; // composition_time_offset
            if (!size || sampleAt > trun.end || !Number.isSafeInteger(dataAt + size) ||
                !mdats.some(mdat => dataAt >= mdat.data && dataAt + size <= mdat.end)) return null;
            (track.kind === 'vide' ? videoRanges : audioRanges).push({ start: dataAt, end: dataAt + size });
            dataAt += size;
          }
          if (sampleAt !== trun.end) return null;
        }
        if (track.kind === 'vide') videoBoxes.push(traf);
        else audioFragment = true;
      }
      if (!audioFragment) return null;
      // Every audio fragment must have a following media data box. Offsets stay
      // untouched, so removing metadata must never shift this box.
      if (!top.some(b => b.type === 'mdat' && b.start >= fragment.end)) return null;
    }
    if (!videoRanges.length || !audioRanges.length) return null;
    audioRanges.sort((a, b) => a.start - b.start);
    videoRanges.sort((a, b) => a.start - b.start);
    for (let i = 1; i < audioRanges.length; i++) if (audioRanges[i].start < audioRanges[i - 1].end) return null;
    for (let i = 1; i < videoRanges.length; i++) if (videoRanges[i].start < videoRanges[i - 1].end) return null;
    let audioIndex = 0;
    for (const range of videoRanges) {
      while (audioIndex < audioRanges.length && audioRanges[audioIndex].end <= range.start) audioIndex++;
      if (audioIndex < audioRanges.length && audioRanges[audioIndex].start < range.end) return null;
    }
    const output = Uint8Array.from(source);
    for (const range of videoRanges) output.fill(0, range.start, range.end);
    for (const box of videoBoxes) output.set([0x66, 0x72, 0x65, 0x65], box.start + 4); // free
    // Random-access indexes may still refer to removed tracks. Strip them too.
    for (const box of top.filter(b => b.type === 'mfra' || b.type === 'sidx' || b.type === 'ssix'))
      output.set([0x66, 0x72, 0x65, 0x65], box.start + 4);
    return output;
  } catch { return null; }
}
