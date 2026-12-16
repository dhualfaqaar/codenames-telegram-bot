import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { readFileSync } from 'node:fs';

const id = 'Rr7qWIN9zT4'; // issue #23/#24; all traffic is mocked
const other = 'TR3Vdo5etCQ';
const audio = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
const realFetch = globalThis.fetch, realNow = Date.now;
let now = realNow(), providerCalls: string[] = [], alerts: string[] = [], ownerReports = 0;
const callback = (index: number) => ({ id: `press-${index}`, data: `yts:case:${index}`, from: { id: 42, first_name: 'Owner' },
  message: { message_id: 9, chat: { id: -100, type: 'channel' } } });
const configure = () => {
  const bot: any = new TelegramBotManager('TEST:TOKEN', '42');
  bot.answerCallbackQuery = async (_id: string, text: string) => { alerts.push(text); return { ok: true }; };
  bot.acquireDownloadSlot = async () => {};
  bot.releaseDownloadSlot = () => {};
  bot.sendMessage = async (to: string) => { if (to === '42') ownerReports++; return { ok: true }; };
  bot.editMessageText = async () => ({ ok: true });
  bot.deleteMessage = async () => ({ ok: true });
  bot.sendAudioPayloadDecision = async () => 'sent';
  bot.songSearches.set('case', [id, other].map(videoId => ({ videoId: `yt:${videoId}`, title: videoId, artist: '', duration: '', thumbnail: '' })));
  return bot;
};
try {
  Date.now = () => now;
  globalThis.fetch = (async (input: any, init?: RequestInit) => {
    const url = String(input);
    providerCalls.push(url);
    if (url.startsWith('https://yt-dl-api.faizankhichi.me/?')) {
      const videoId = new URL(url).searchParams.get('url')?.split('v=')[1];
      return Response.json({ success: true, videoId, format: 'mp3',
        downloadUrl: `https://yt-dl-api.faizankhichi.me/dl?v=${videoId}&f=mp3&k=dl&sig=x` });
    }
    if (url.startsWith('https://yt-dl-api.faizankhichi.me/dl')) return Response.json({ error: 'upstream failed' }, { status: 502 });
    if (url.startsWith('https://www.youtube.com/youtubei/v1/player') && JSON.parse(String(init?.body)).videoId === other)
      return Response.json({ streamingData: { adaptiveFormats: [{ itag: 140, mimeType: 'audio/mp4', url: 'https://cdn.example.test/audio.m4a' }] } });
    if (url === 'https://cdn.example.test/audio.m4a') return new Response(audio as unknown as BodyInit, { headers: { 'content-type': 'audio/mp4' } });
    if (url.startsWith('https://p.oceansaver.in/')) return new Response('', { status: 530 });
    return new Response('', { status: 403 });
  }) as typeof fetch;
  const first = configure();
  await first.handleCallbackQuery(callback(0));
  assert.equal(ownerReports, 1, 'real first failure gets an owner report');
  assert(providerCalls.some(u => u.includes('yt-dl-api.faizankhichi.me/dl')));
  const state = first.exportState();
  assert.equal(state.youtUnavailable.length, 1, 'only the exact failing ID is cached');
  const restarted = configure(); restarted.importState(state);
  providerCalls = [];
  await restarted.handleCallbackQuery(callback(0));
  assert.equal(providerCalls.length, 0, 'repeated tap after restart never re-hammers unavailable providers');
  assert.equal(ownerReports, 1, 'repeat tap does not spam the owner');
  assert(alerts.at(-1)?.includes('مو دليل إن الفيديو محذوف'));
  await restarted.handleCallbackQuery(callback(1));
  assert(providerCalls.some(url => url.includes('youtubei/v1/player')), 'another ID stays usable');
  assert.equal(ownerReports, 1);
  now += 91_000;
  providerCalls = [];
  await restarted.handleCallbackQuery(callback(0));
  assert(providerCalls.some(url => url.includes('yt-dl-api.faizankhichi.me/dl')), 'short outage expires and can be retried');
  console.log('Yout DO state: one exact ID failure persisted across restart, fast retry hint, other ID unaffected, cooldown expires (mocked).');
} finally { globalThis.fetch = realFetch; Date.now = realNow; }
