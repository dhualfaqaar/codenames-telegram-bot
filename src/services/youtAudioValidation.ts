/** Minimal, bounded checks before labelling untrusted bytes as Telegram audio.
 * These detect broken containers, not every possible codec or decoding failure.
 */
export type YoutAudioFormat = 'mp3' | 'm4a';
type Box = {type:string; data:number; end:number};

function mp4HasAudio(bytes: Uint8Array): boolean {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxes = (start:number, end:number): Box[] | null => {
    const result:Box[]=[];
    for (let pos=start; pos<end;) {
      if (end-pos < 8 || result.length >= 20000) return null;
      let size = data.getUint32(pos), header = 8;
      if (size === 1) {
        if (end-pos < 16) return null;
        const wide=data.getBigUint64(pos+8); if (wide > BigInt(Number.MAX_SAFE_INTEGER)) return null;
        size=Number(wide); header=16;
      } else if (size===0) size=end-pos;
      if (size<header || size>end-pos) return null;
      const type=String.fromCharCode(...bytes.subarray(pos+4,pos+8));
      result.push({type,data:pos+header,end:pos+size}); pos+=size;
    }
    return result;
  };
  const top=boxes(0,bytes.length);
  if (!top || top[0]?.type!=='ftyp' || !top.some(x=>x.type==='mdat' && x.end-x.data>=256)) return false;
  const moov=top.find(x=>x.type==='moov');
  if (!moov) return false;
  const tracks=boxes(moov.data,moov.end); if(!tracks) return false;
  for (const track of tracks.filter(x=>x.type==='trak')) {
    const mdia=boxes(track.data,track.end)?.find(x=>x.type==='mdia');
    const children=mdia && boxes(mdia.data,mdia.end);
    const hdlr=children?.find(x=>x.type==='hdlr');
    if (hdlr && hdlr.data+12<=hdlr.end && String.fromCharCode(...bytes.subarray(hdlr.data+8,hdlr.data+12))==='soun') return true;
  }
  return false;
}

function mp3HasFrames(bytes:Uint8Array):boolean {
  let start=0;
  if (bytes[0]===0x49 && bytes[1]===0x44 && bytes[2]===0x33) {
    if (bytes.length<10 || bytes.subarray(6,10).some(n=>n & 0x80)) return false;
    const size=(bytes[6]<<21)|(bytes[7]<<14)|(bytes[8]<<7)|bytes[9];
    start=10+size+((bytes[3]===4 && (bytes[5]&0x10)) ? 10 : 0);
    if (start>=bytes.length) return false;
  }
  const frameLength=(pos:number):number => {
    if (pos+4>bytes.length || bytes[pos]!==0xff || (bytes[pos+1]&0xe0)!==0xe0) return 0;
    const version=(bytes[pos+1]>>3)&3, layer=(bytes[pos+1]>>1)&3;
    const rateIndex=(bytes[pos+2]>>2)&3, bitrateIndex=(bytes[pos+2]>>4)&15;
    if(version===1 || layer!==1 || rateIndex===3 || bitrateIndex===0 || bitrateIndex===15) return 0;
    const rates=[44100,48000,32000], sampleRate=rates[rateIndex]/(version===3?1:version===2?2:4);
    const table=version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
    return Math.floor((version===3?144:72)*table[bitrateIndex]*1000/sampleRate)+((bytes[pos+2]>>1)&1);
  };
  for(let pos=start;pos<Math.min(bytes.length-4,start+4096);pos++) {
    const first=frameLength(pos); if(!first || pos+first>=bytes.length) continue;
    const second=frameLength(pos+first); if(second && pos+first+second<=bytes.length) return true;
  }
  return false;
}

export function youtAudioFormat(bytes:Uint8Array | undefined):YoutAudioFormat | null {
  if(!bytes || bytes.length<1000 || bytes.length>49*1024*1024) return null;
  try {
    if(bytes[4]===0x66 && bytes[5]===0x74 && bytes[6]===0x79 && bytes[7]===0x70) return mp4HasAudio(bytes) ? 'm4a' : null;
    return mp3HasFrames(bytes) ? 'mp3' : null;
  } catch {return null;}
}
