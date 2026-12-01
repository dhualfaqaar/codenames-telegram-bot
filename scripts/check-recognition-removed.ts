import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { TelegramBotManager } from '../server/telegramBot';

const token = process.env.AUDD_API_TOKEN; process.env.AUDD_API_TOKEN = 'unused-test-value';
const originalFetch = globalThis.fetch; let calls = 0;
globalThis.fetch = async () => { calls++; throw new Error('unexpected external request'); };
try {
  const bot: any = new TelegramBotManager('TEST:TOKEN', '111', true);
  const old: any = bot.exportState();
  old.musicRecognitionDrafts = [['222', Date.now()]];
  old.musicRecognitionQuota = [['global', {day:'2026-10-20', count:7}]];
  old.playlists = [['LIST23456789',{id:'LIST23456789',name:'قائمة',owner:'222',members:[],blocked:[],tracks:[]}]];
  bot.importState(old);
  assert.deepEqual(bot.exportState().musicRecognitionDrafts, [], 'old pending uploads must be cancelled');
  assert.deepEqual(bot.exportState().musicRecognitionQuota, []);
  assert.equal(bot.exportState().playlists[0][1].name, 'قائمة', 'shared lists are not removed');
  const answers: any[] = []; let menu: any[] = [];
  bot.hasRequiredChannelMembership = async () => true;
  bot.getBotUsername = async () => 'testbot';
  bot.answerCallbackQuery = async (...args: any[]) => {answers.push(args);return {ok:true};};
  bot.editMessageText = async (_chat: string, _id: number, _text: string, keyboard: any[][]) => {menu = keyboard;return {ok:true};};
  const cb = (data:string) => ({id:'cb',from:{id:222,first_name:'صديق'},message:{message_id:1,chat:{id:222,type:'private'}},data});
  await bot.handleCallbackQuery(cb('svc:musicid'));
  assert.match(answers.at(-1)[1], /أُلغيت/);
  await bot.handleCallbackQuery(cb('svc:main'));
  assert(menu.flat().some((b:any) => b.callback_data === 'svc:playlists'));
  assert(menu.some((row:any[]) => row.some(b => b.callback_data === 'svc:playlists') && row.some(b => b.callback_data === 'svc:shapevideo')), 'menu uses paired rows');
  assert(menu.filter((row:any[]) => !row.some(b => ['svc:age','hub:main'].includes(b.callback_data))).every((row:any[]) => row.length === 2), 'service buttons are arranged in pairs');
  assert(!menu.flat().some((b:any) => b.callback_data === 'svc:musicid'));
  assert.equal(calls,0,'old buttons and menus must not contact external recognition services');
  const worker = await readFile('worker/index.ts','utf8');
  const manager = await readFile('server/telegramBot.ts','utf8');
  assert(!manager.includes('enterprise.audd.io'));
  assert(!manager.includes('musicRecognitionInput'));
  assert(!worker.includes('auddApiToken:'));
  console.log('Removed recognition: stale button, old pending inputs, menu and retained playlists passed (Telegram mocked).');
} finally {
  globalThis.fetch = originalFetch;
  if (token === undefined) delete process.env.AUDD_API_TOKEN; else process.env.AUDD_API_TOKEN = token;
}
