import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deliverExactYouTubeAudio, type SongSearchHit, type YoutStage } from '../src/services/mediaServicesEngine';

const id = 'Rr7qWIN9zT4'; // owner report #21; all responses are mocked
const hit: SongSearchHit = { videoId: `yt:${id}`, title: 'Selected recording', artist: 'Artist', duration: '', thumbnail: '' };
const audio = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
const originalFetch = globalThis.fetch;
const keepAlive = setInterval(() => {}, 1000); // bounded timers are unref'ed in the Worker helper
let oceanAvailable = true, fakCalls = 0, uploads = 0, wrongId = 0;
const calls: string[] = [];
try {
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url.toString());
    if (url.hostname === 'www.youtube.com') return new Response('', { status: 403 });
    if (url.hostname === 'yt-dl-api.faizankhichi.me') {
      if (url.pathname === '/') {
        fakCalls++;
        assert.equal(url.searchParams.get('url'), `https://www.youtube.com/watch?v=${id}`);
        return Response.json({ success: true, videoId: id, format: 'mp3',
          downloadUrl: `https://yt-dl-api.faizankhichi.me/dl?v=${id}&f=mp3&k=dl&sig=example` });
      }
      return Response.json({ error: 'upstream 502' }, { status: 502 });
    }
    if (url.hostname === 'media.savetube.me') return new Response('', { status: 530 });
    if (url.hostname.endsWith('.savetube.su')) {
      assert.equal(JSON.parse(String(init?.body)).url, `https://www.youtube.com/watch?v=${id}`);
      return new Promise<Response>(() => {}); // a CDN that never answers
    }
    if (url.hostname === 'p.oceansaver.in') {
      assert.equal(url.searchParams.get('url') || `https://www.youtube.com/watch?v=${id}`, `https://www.youtube.com/watch?v=${id}`);
      return oceanAvailable ? Response.json(url.pathname.endsWith('download.php') ? { id: 'job' } : { download_url: 'https://cdn.example.test/audio.m4a' }) : new Response('', { status: 530 });
    }
    if (url.hostname === 'cdn.example.test') return new Response(audio as unknown as BodyInit, { headers: { 'content-type': 'audio/mp4' } });
    if (url.hostname.includes('soundcloud') || url.hostname.includes('saavn') || url.hostname.includes('hearthis')) wrongId++;
    return new Response('', { status: 403 });
  }) as typeof fetch;
  const stages: YoutStage[] = [];
  const started = Date.now();
  const result = await deliverExactYouTubeAudio(hit, async payload => {
    uploads++;
    assert.deepEqual(payload.bytes, audio);
    return 'sent';
  }, stage => stages.push(stage));
  assert.equal(result, 'sent');
  assert.equal(uploads, 1);
  assert.equal(fakCalls, 1);
  assert(stages.some(s => s.provider === 'fak-audio' && s.details.includes('file HTTP 502')));
  assert(stages.some(s => s.provider === 'oceansaver' && s.result === 'sent'));
  assert(Date.now() - started < 5_000, 'a usable Ocean file must not wait for the hung SaveTube CDN');
  assert.equal(wrongId, 0, 'never search or substitute a different recording');
  // FAK's outage is scoped to this ID, and neither a 502 JSON page nor a
  // potentially late response from the other cloud source is uploaded.
  oceanAvailable = false;
  calls.length = 0;
  const startFailure = Date.now();
  const second = await deliverExactYouTubeAudio(hit, async () => { uploads++; return 'sent'; });
  assert.equal(second, 'unavailable');
  assert.equal(uploads, 1);
  assert.equal(fakCalls, 1, 'the broken signed file for this ID is not hammered');
  assert(Date.now() - startFailure < 16_000, 'SaveTube metadata/body must honor its total deadline');
  console.log('Yout outage: exact selected ID, file 502, quick independent fallback, no duplicate upload, bounded dead CDN (mocked).');
} finally { clearInterval(keepAlive); globalThis.fetch = originalFetch; }
