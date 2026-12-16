import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { classifyTelegramMedia } from '../src/services/mediaKind';
import { clearMediaCache, resetMediaProviders, resetTikTokCooldown, downloadFromPlatform, diagnoseDownload } from '../src/services/mediaServicesEngine';
import { resetProviderHealth } from '../src/services/mediaResilience';

const buf = (prefix: number[], ...parts: string[]) => { const data = new Uint8Array(6000); data.set(prefix); let at = 24; for (const part of parts) { data.set(new TextEncoder().encode(part), at); at += part.length; } return data; };
const jpg = buf([0xff, 0xd8, 0xff]);
const mp4 = buf([0, 0, 0, 24, 102, 116, 121, 112], 'moov', 'vide');
const audio = buf([0, 0, 0, 24, 102, 116, 121, 112], 'moov', 'soun');
const gif = buf([71, 73, 70, 56, 57, 97]);
const animatedWebp = buf([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 88, 0, 0, 0, 0, 2]);
assert.equal(classifyTelegramMedia(jpg, 'video'), null);
assert.equal(classifyTelegramMedia(mp4, 'photo')?.method, 'sendVideo');
assert.equal(classifyTelegramMedia(audio, 'video'), null);
assert.equal(classifyTelegramMedia(gif, 'photo')?.method, 'sendAnimation');
assert.equal(classifyTelegramMedia(animatedWebp, 'photo'), null);
assert.equal(classifyTelegramMedia(buf([0x89, 80, 78, 71, 13, 10, 26, 10], 'acTL'), 'photo'), null);
let media = mp4;
let calls: { method: string, body: any }[] = [];
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input);
  if (url.includes('api.telegram.org')) {
    const method = url.split('/').pop()!;
    const body = init?.body instanceof FormData ? init.body : JSON.parse(init?.body || '{}');
    calls.push({ method, body });
    return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { headers: { 'content-type': 'application/json' } });
  }
  if (url.includes('vt.tiktok.com')) return new Response(null, { status: 301, headers: { location: 'https://www.tiktok.com/@test/video/7300000000000000777' } });
  if (/tnktok|vxtiktok|tiktxk/.test(url)) return new Response('<meta property="og:video" content="https://cdn.example.test/video.mp4">');
  if (url.includes('cdn.example.test')) return new Response(media as unknown as BodyInit, { headers: { 'content-type': 'video/mp4' } });
  return new Response('no', { status: 404 });
}) as typeof fetch;
const bot = new TelegramBotManager('TEST:TOKEN') as any;
async function send(kind: string, bytes: Uint8Array) { calls = []; return bot.sendMediaBinaryOrUrl('77', kind, 'https://cdn.example.test/video.mp4', undefined, bytes); }
assert.ok(await send('photo', jpg)); assert.equal(calls[0].method, 'sendPhoto'); assert.equal(calls[0].body.get('chat_id'), '77'); assert.equal(calls[0].body.get('reply_markup'), null);
assert.ok(await send('photo', mp4)); assert.equal(calls[0].method, 'sendVideo'); assert.equal(calls[0].body.get('video').type, 'video/mp4');
assert.ok(await send('photo', gif)); assert.equal(calls[0].method, 'sendAnimation');
assert.equal(await send('video', jpg), null); assert.equal(calls.length, 0);
assert.equal(await send('video', audio), null); assert.equal(calls.length, 0);
clearMediaCache(); resetMediaProviders(); resetProviderHealth(); resetTikTokCooldown();
calls = []; bot.pendingSocialDl.set('77', 'tt'); media = mp4;
await bot.handleSocialDownloadInput('77', 'https://vt.tiktok.com/ZSgtWrq3e/');
assert.equal(calls.filter(c => c.method === 'sendVideo').length, 1);
assert.equal(calls.filter(c => c.method === 'sendVideo')[0].body.get('chat_id'), '77');
assert.equal(calls.filter(c => c.method === 'sendMessage').length, 1, 'no extra success/back message');
assert.equal(bot.pendingSocialDl.has('77'), false);
clearMediaCache(); resetMediaProviders(); resetProviderHealth(); resetTikTokCooldown();
calls = []; bot.pendingSocialDl.set('77', 'tt'); media = jpg;
await bot.handleSocialDownloadInput('77', 'https://vt.tiktok.com/ZSgtWrq3e/');
assert.equal(calls.filter(c => c.method === 'sendPhoto').length, 0, 'video cover must not be sent');
assert.equal(calls.filter(c => c.method === 'sendVideo').length, 0);
assert.ok(calls.some(c => c.method === 'sendMessage' && String(c.body.text).includes('ما كدرت أرسل')));
console.log('Media delivery: actual formats, GIF, previews, direct private delivery, failure and no success keyboard passed.');

// Thumbnail-only responses must not be promoted to original video content.
clearMediaCache(); resetMediaProviders(); resetProviderHealth(); resetTikTokCooldown();
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  if (/tnktok|vxtiktok|tiktxk/.test(url)) return new Response('<meta property="og:image" content="https://cdn.example.test/cover.jpg">');
  return new Response('no', { status: 404 });
}) as typeof fetch;
const videoCover = await downloadFromPlatform('tt', 'https://www.tiktok.com/@user/video/7300000000000000777');
assert.equal(videoCover.ok, false, 'a video mirror thumbnail alone must not become a photo result');
clearMediaCache(); resetMediaProviders(); resetProviderHealth();
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  if (url.includes('pinterest.com/pin/')) return new Response('<meta property="og:image" content="https://i.pinimg.com/736x/ab/cd/ef/abcdef0123456789.jpg"> https://v1.pinimg.com/videos/example/master.m3u8 '+ ' '.repeat(5000));
  if (url.includes('pinimg.com')) throw new Error('video cover must never be fetched');
  return new Response('no', {status:404});
}) as typeof fetch;
const hlsCover = await diagnoseDownload('pin', 'https://www.pinterest.com/pin/123456789012/');
assert.equal(hlsCover.result.ok, false, 'HLS cannot be concatenated or replaced by its thumbnail');
assert(hlsCover.trace.some(entry => entry.provider === 'pinterest:video' && entry.reason?.includes('no downloadable MP4')));
// A pin.it redirect and a sparse, valid Pin page must not be discarded only
// because Pinterest omitted the several kilobytes of hydration scripts.
clearMediaCache(); resetMediaProviders(); resetProviderHealth();
let fetchedPinImage = false;
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  if (url === 'https://pin.it/example') return new Response(null, { status: 302,
    headers: { location: 'https://www.pinterest.com/pin/123456789012/' } });
  if (url === 'https://www.pinterest.com/pin/123456789012/')
    return new Response('<meta property="og:image" content="https://i.pinimg.com/originals/ab/cd/ef/abcdef0123456789.jpg">',
      { headers: { 'content-type': 'text/html' } });
  if (url === 'https://i.pinimg.com/originals/ab/cd/ef/abcdef0123456789.jpg') {
    fetchedPinImage = true;
    return new Response(jpg as unknown as BodyInit, { headers: { 'content-type': 'image/jpeg' } });
  }
  return new Response('no', { status: 404 });
}) as typeof fetch;
const sparsePin = await downloadFromPlatform('pin', 'https://pin.it/example');
assert.equal(sparsePin.ok, true, 'a sparse public Pin page should still resolve its original image');
assert.equal(sparsePin.items[0]?.kind, 'photo');
assert.equal(fetchedPinImage, true);
// Reproduce a short-link bounce: 308 -> API 302 -> Pinterest 302 -> pin.it
// 200 JS shell. Only an intermediate, trusted redirect carries the Pin ID.
clearMediaCache(); resetMediaProviders(); resetProviderHealth();
let resourceCalls = 0, imageCalls = 0;
globalThis.fetch = (async (input: any, init?: RequestInit) => {
  const url = String(input);
  if (url === 'https://pin.it/1xToExmna' && init?.redirect === 'manual')
    return new Response(null, { status: 308, headers: { location: 'https://api.pinterest.com/url_shortener/?url=https%3A%2F%2Fwww.pinterest.com%2Fpin%2F123456789012%2F' } });
  if (url.startsWith('https://api.pinterest.com/url_shortener/'))
    return new Response(null, { status: 302, headers: { location: 'https://www.pinterest.com/sent/?pin=123456789012' } });
  if (url.startsWith('https://www.pinterest.com/sent/'))
    return new Response(null, { status: 302, headers: { location: 'https://pin.it/1xToExmna?s=1' } });
  if (url.startsWith('https://pin.it/')) return new Response('<meta property="og:image" content="https://i.pinimg.com/originals/aa/bb/cc/aaaaaaaaaaaaaaaa.jpg">');
  if (url === 'https://www.pinterest.com/pin/123456789012/') return new Response('<html>Login to continue</html>');
  if (url.startsWith('https://www.pinterest.com/resource/PinResource/get/')) {
    resourceCalls++;
    assert.equal(new URL(url).searchParams.get('source_url'), '/pin/123456789012/');
    return Response.json({ resource_response: { data: { id: '123456789012',
      images: { orig: { url: 'https://i.pinimg.com/originals/ab/cd/ef/abcdef0123456789.jpg' } } } } });
  }
  if (url === 'https://i.pinimg.com/originals/ab/cd/ef/abcdef0123456789.jpg') {
    imageCalls++; return new Response(jpg as unknown as BodyInit, { headers: { 'content-type': 'image/jpeg' } });
  }
  if (url.includes('i.pinimg.com')) throw new Error('pin.it landing image must not be fetched');
  return new Response('no', { status: 404 });
}) as typeof fetch;
const bounced = await downloadFromPlatform('pin', 'https://pin.it/1xToExmna');
assert.equal(bounced.ok, true, 'a Pin ID in a trusted intermediate redirect should survive the JS-shell bounce');
assert.equal(bounced.items[0]?.kind, 'photo');
assert.equal(resourceCalls, 1); assert.equal(imageCalls, 1);

// Video Pins can use the ID-bound resource too; never return the cover.
clearMediaCache(); resetMediaProviders(); resetProviderHealth();
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  if (url.startsWith('https://www.pinterest.com/resource/PinResource/get/'))
    return Response.json({ resource_response: { data: { id: '123456789012', is_video: true,
      videos: { video_list: { V_720P: { url: 'https://v1.pinimg.com/videos/demo/clip.mp4' } } },
      images: { orig: { url: 'https://i.pinimg.com/originals/ab/cd/ef/abcdef0123456789.jpg' } } } } });
  if (url.startsWith('https://www.pinterest.com/pin/')) return new Response('<html>Login required</html>');
  if (url === 'https://v1.pinimg.com/videos/demo/clip.mp4') return new Response(mp4 as unknown as BodyInit, { headers: { 'content-type': 'video/mp4' } });
  if (url.includes('i.pinimg.com')) throw new Error('do not fetch video cover');
  return new Response('no', { status: 404 });
}) as typeof fetch;
const resourceVideo = await downloadFromPlatform('pin', 'https://www.pinterest.com/pin/123456789012/');
assert.equal(resourceVideo.ok, true);
assert.equal(resourceVideo.items[0]?.kind, 'video');

// The same resource must not turn a video cover into a photo.
clearMediaCache(); resetMediaProviders(); resetProviderHealth();
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  if (url.startsWith('https://www.pinterest.com/resource/PinResource/get/'))
    return Response.json({ resource_response: { data: { id: '123456789012', is_video: true,
      images: { orig: { url: 'https://i.pinimg.com/originals/ab/cd/ef/abcdef0123456789.jpg' } } } } });
  if (url.startsWith('https://www.pinterest.com/pin/')) return new Response('<html>Login required</html>');
  if (url.includes('pinimg.com')) throw new Error('video cover must not be fetched');
  return new Response('no', { status: 404 });
}) as typeof fetch;
const resourceCover = await downloadFromPlatform('pin', 'https://www.pinterest.com/pin/123456789012/');
assert.equal(resourceCover.ok, false);
clearMediaCache(); resetMediaProviders(); resetProviderHealth();
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  if (url.startsWith('https://www.pinterest.com/resource/PinResource/get/'))
    return Response.json({ resource_response: { data: { id: '999999999999',
      images: { orig: { url: 'https://i.pinimg.com/originals/ab/cd/ef/abcdef0123456789.jpg' } } } } });
  if (url.startsWith('https://www.pinterest.com/pin/')) return new Response('<html>Login required</html>');
  if (url.includes('pinimg.com')) throw new Error('other Pin must not be fetched');
  return new Response('no', { status: 404 });
}) as typeof fetch;
const wrongPin = await diagnoseDownload('pin', 'https://www.pinterest.com/pin/123456789012/');
assert.equal(wrongPin.result.ok, false);
assert(wrongPin.trace.some(entry => entry.reason?.includes('Pin ID mismatch')));
clearMediaCache(); resetMediaProviders(); resetProviderHealth();
globalThis.fetch = (async (input: any) => {
  const url = String(input);
  if (url.startsWith('https://pin.it/')) return new Response('<html>Login or Javascript</html>');
  if (url.includes('pinimg.com')) throw new Error('a pin.it shell is not a Pin image');
  return new Response('no', { status: 404 });
}) as typeof fetch;
const unresolved = await diagnoseDownload('pin', 'https://pin.it/no-id');
assert.equal(unresolved.result.ok, false);
assert(unresolved.result.error?.includes('ما نكدر نجزم إن الرابط خطأ'));
assert(unresolved.trace.some(entry => entry.reason?.includes('no canonical Pin ID')));
console.log('Media sources: Pinterest short-link bounce recovers same Pin image via ID-bound resource; foreign Pins and video covers rejected (mocked).');
