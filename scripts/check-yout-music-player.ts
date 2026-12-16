import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deliverExactYouTubeAudio, type YoutStage } from '../src/services/mediaServicesEngine';

const id = 'Rr7qWIN9zT4'; // production report #25; requests below are ALL mocked
const audio = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
const realFetch = globalThis.fetch;
const musicUrl = 'https://music.youtube.com/youtubei/v1/player?prettyPrint=false';
let mode: 'valid' | 'wrong-id' | 'foreign-host' | 'redirect' | 'blocked' = 'valid';
let requests: string[] = [], uploads = 0;
globalThis.fetch = (async (input: any, init?: RequestInit) => {
  const url = String(input); requests.push(url);
  if (url === musicUrl) {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.videoId, id, 'Music player gets selected ID, never a search result');
    assert.equal(body.context.client.clientName, 'WEB_REMIX');
    assert.equal(init?.headers && (init.headers as Record<string,string>)['X-YouTube-Client-Name'], '67');
    if (mode === 'blocked') return new Response('', { status: 403 });
    return Response.json({ playabilityStatus: { status: 'OK' },
      videoDetails: { videoId: mode === 'wrong-id' ? 'TR3Vdo5etCQ' : id },
      streamingData: { adaptiveFormats: [{ itag: 140, mimeType: 'audio/mp4',
        url: mode === 'foreign-host' ? 'https://evil.example/audio.m4a' : 'https://rr1.googlevideo.com/audio.m4a' }] } });
  }
  if (url === 'https://rr1.googlevideo.com/audio.m4a') {
    if (mode === 'redirect') return new Response(null, { status: 302, headers: { location: 'https://evil.example/audio.m4a' } });
    assert.equal(init?.redirect, 'manual');
    return new Response(audio as unknown as BodyInit, { headers: { 'content-type': 'audio/mp4' } });
  }
  return new Response('', { status: 403 });
}) as typeof fetch;
try {
  for (const scenario of ['valid', 'wrong-id', 'foreign-host', 'redirect', 'blocked'] as const) {
    mode = scenario; requests = []; uploads = 0;
    const stages: YoutStage[] = [];
    const outcome = await deliverExactYouTubeAudio({ videoId: `yt:${id}`, title: 'selected', artist: '', duration: '', thumbnail: '' },
      async payload => { uploads++; assert.deepEqual(payload.bytes, audio); return 'sent'; }, stage => stages.push(stage));
    assert.equal(outcome, scenario === 'valid' ? 'sent' : 'unavailable');
    assert.equal(uploads, scenario === 'valid' ? 1 : 0);
    assert(requests.includes(musicUrl), 'Music attempted after native fails');
    assert(!requests.some(url => url.includes('evil.example')), 'no untrusted URL or redirect fetched');
    assert.equal(stages.find(s => s.provider === 'music-player')?.result, scenario === 'valid' ? 'sent' : 'no-audio');
    if (scenario === 'valid') assert(!requests.some(url => url.includes('yt-dl-api')), 'Music success skips slower external sources');
  }
  console.log('YouTube Music exact-ID WEB_REMIX: playable audio, mismatched ID, foreign CDN, redirect and 403 (mocked).');
} finally { globalThis.fetch = realFetch; }
