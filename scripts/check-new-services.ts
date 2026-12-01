import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { rankSongHits, parseSongViewCount, songFallbackMatches } from '../src/services/mediaServicesEngine';
import * as T from '../src/services/reminderTime';

assert.equal(T.parseReminderDate('2026-12-31 20:30', 'Asia/Baghdad'), Date.UTC(2026, 11, 31, 17, 30));
assert.equal(T.parseReminderDate('٢٠٢٦-١٢-٣١ ٢٠:٣٠', 'Asia/Baghdad'), Date.UTC(2026, 11, 31, 17, 30));
assert.equal(T.parseReminderDate('2026-02-30 10:30', 'Asia/Baghdad'), null);
assert.equal(T.parseReminderDate('2026-03-29 01:30', 'Europe/London'), null, 'nonexistent DST time rejected');
assert.equal(T.nextReminderOccurrence(Date.UTC(2026, 0, 4, 8), 'Asia/Baghdad', 12, 0, [1]), Date.UTC(2026, 0, 5, 9));
assert.equal(parseSongViewCount('١٬٢٣٤٬٥٦٧ مشاهدة'), 1234567);
assert.equal(parseSongViewCount('1.5M views'), 1_500_000);
const hit = (videoId: string, title: string, artist: string, views = 0, official = false) => ({videoId, title, artist, duration: '4:00', thumbnail: '', views, official});
const actual = hit('yt:1', 'يا طير', 'كاظم الساهر', 50000000, true);
const unrelated = hit('sc:2', 'اغاني عراقية متنوعة', 'مجهول', 900000000);
const obscure = hit('yt:3', 'يا طير', 'كاظم الساهر', 500);
assert.deepEqual(rankSongHits('كاظم الساهر يا طير', [unrelated, obscure, actual]).map(h => h.videoId), ['yt:1','yt:3']);
assert(!songFallbackMatches(actual, unrelated));
assert(songFallbackMatches(actual, hit('sc:4', 'يا طير', 'كاظم')));

const bot: any = new TelegramBotManager('TEST:TOKEN');
bot.externalScheduler = true;
const sent: any[] = [];
let fail = false;
bot.sendMessage = async (uid: string, text: string, kb?: any[][]) => { sent.push({uid,text,kb}); return fail ? {ok:false,error_code:429} : {ok:true,result:{message_id:1}}; };
bot.answerCallbackQuery = async () => ({ok:true});
const cb = (uid: number, data: string, type = 'private') => ({ id: 'cb', data, from: { id: uid, first_name: String(uid), is_bot: false }, message: { chat: { id: type === 'private' ? uid : -100, type }, message_id: 1, date: 1 } });
const press = async (uid: number, data: string, type = 'private') => bot.handleReminderCallback(cb(uid,data,type),data);
await press(111, 'rem:new');
assert(await bot.handleReminderInput('111', 'دراسة العربي'));
await press(111, 'rem:skipDescription');
await press(111, 'rem:quick:10');
await press(111, 'rem:days:custom');
await bot.handleReminderInput('111', '0,2,4');
await press(111, 'rem:repeat:10');
await press(111, 'rem:draftImportant');
await press(111, 'rem:save');
assert.equal(bot.reminders.size, 1);
let r: any = [...bot.reminders.values()][0];
assert.deepEqual(r.days, [0,2,4]); assert.equal(r.repeatMinutes, 10); assert.equal(r.important, true);
assert([0,2,4].includes(new Date(Date.UTC(...(() => { const p = T.zonedParts(r.dueAt, r.zone); return [p.year,p.month-1,p.day] as [number,number,number] })())).getUTCDay()));
const id = r.id;
await press(222, `rem:delete:${id}`); assert.equal(bot.reminders.size, 1, 'another user cannot delete');
const exported = bot.exportState();
const restored: any = new TelegramBotManager('TEST:TOKEN'); restored.externalScheduler = true; restored.importState(exported);
assert.equal(restored.reminders.get(id).title, 'دراسة العربي');
r.dueAt = Date.now() - 1; fail = true; await bot.processReminders(); assert(r.retryAt > Date.now()); assert(r.dueAt);
r.retryAt = undefined; fail = false; await bot.processReminders(); assert(r.deliveryToken); assert(r.nagAt > Date.now()); assert(r.dueAt > Date.now());
const oldToken = r.deliveryToken;
await press(111, `rem:snooze:${id}:${oldToken}`); await press(111, `rem:snooze30:${id}:${oldToken}`);
assert(!r.deliveryToken); assert(r.nagAt > Date.now() + 29 * 60_000);
await press(111, `rem:done:${id}:${oldToken}`); assert(r.nagAt, 'stale done cannot clear a snoozed alert');
r.nagAt = Date.now() - 1; await bot.processReminders(); const token = r.deliveryToken; await press(111, `rem:done:${id}:${token}`); assert(!r.nagAt); assert(r.dueAt);
await press(111, `rem:pause:${id}`); assert(r.paused); assert.equal(bot.getNextReminderDeadline(), null); await press(111, `rem:pause:${id}`); assert(!r.paused);
await press(111, 'rem:summary'); assert(!bot.reminderSettings.get('111')?.summary, 'stale summary button cannot enable summaries');
await press(111, 'rem:zone'); await bot.handleReminderInput('111', 'Europe/London'); assert.equal(bot.reminderSettings.get('111').zone, 'Europe/London'); assert.equal(r.zone, 'Asia/Baghdad');
await press(111, `rem:delete:${id}`); assert.equal(bot.reminders.size, 0);

bot.recordHeadToHead([{id:'111'}, {id:'222'}], '111', 'لعبة');
bot.recordHeadToHead([{id:'111'}, {id:'222'}], undefined, 'لعبة');
bot.users.set('222', {id:'222', name:'صديقي', username:'friend222'});
bot.pendingHeadToHead.set('111', Date.now()); await bot.handleHeadToHeadInput('111','@friend222');
assert(sent.at(-1).text.includes('المباريات: 2')); assert(sent.at(-1).text.includes('تعادل: 1'));
const bot2: any = new TelegramBotManager('TEST:TOKEN'); bot2.importState(bot.exportState()); assert.equal(bot2.headToHead.get('111:222').wins[0], 1);
let searches = 0; bot.ensureCommandsSynced = async () => {}; bot.handleYoutSongSearch = async (_chat: string, q: string) => { assert.equal(q,'كاظم'); searches++; };
await bot.handleUpdate({update_id: 991, channel_post: {message_id: 1, date: 1, chat: {id:-1001,type:'channel'}, text: 'يوت كاظم'}});
assert.equal(searches,1,'channel command must pass early filter');
assert.equal(await bot.handleUpdate({update_id: 992, channel_post: {message_id: 2, date: 1, chat: {id:-1001,type:'channel'}, text: 'منشور عادي'}}), false);
console.log('Reminder flows, date/DST, ownership, retry, persistence, head-to-head, ranking and channel routing passed (Telegram mocked).');

// Exercise the actual channel -> YouTube provider -> Telegram button path.
const previousFetch = globalThis.fetch;
let telegramBody: any;
const videos = [
  {videoId:'obscure1234', title: {runs:[{text:'كاظم الساهر يا طير'}]}, lengthText:{simpleText:'3:30'}, ownerText:{runs:[{text:'حساب عادي'}]}, viewCountText:{simpleText:'100 views'}},
  {videoId:'official123', title: {runs:[{text:'كاظم الساهر يا طير Official Video'}]}, lengthText:{simpleText:'3:45'}, ownerText:{runs:[{text:'Rotana'}]}, viewCountText:{simpleText:'1000000 views'}}
];
globalThis.fetch = async (input: any, init?: RequestInit) => {
  const url = String(input);
  if (url.includes('/youtubei/v1/search')) return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:videos.map(videoRenderer => ({videoRenderer}))}}]}}}}});
  if (url.includes('api.telegram.org') && url.endsWith('/sendMessage')) { telegramBody = JSON.parse(String(init?.body)); return Response.json({ok:true,result:{message_id:5}}); }
  return new Response('', {status:404});
};
try {
  const channelBot: any = new TelegramBotManager('TEST:TOKEN'); channelBot.ensureCommandsSynced = async () => {};
  await channelBot.handleUpdate({update_id: 2000,channel_post:{message_id:7,date:1,chat:{id:-100987,type:'channel'},text:'يوت كاظم الساهر يا طير'}});
  assert.equal(telegramBody.chat_id, '-100987');
  const buttons = telegramBody.reply_markup.inline_keyboard.flat();
  assert.equal(buttons.length, 2);
  assert(buttons[0].text.includes('يا طير'));
  assert.equal(channelBot.songSearches.values().next().value[0].videoId, 'yt:official123');
  assert(buttons.every((button: any) => !/🎵|🎶/.test(button.text)));
  assert(buttons.every((button: any) => !/\(3:/.test(button.text)), 'buttons show titles only');
} finally { globalThis.fetch = previousFetch; }
console.log('Actual mocked YouTube search and channel buttons passed.');

// Real finish-recording hook must not count the same match twice.
const historyBot: any = new TelegramBotManager('TEST:TOKEN');
const wk: any = {id:'wk-1',status:'game_over',players:[{id:'111',name:'A',score:2},{id:'222',name:'B',score:1}],winnerId:'111',questions:[{},{}],rewarded:false};
historyBot.recordWhoKnowsFinish(wk); historyBot.recordWhoKnowsFinish(wk);
assert.equal(historyBot.headToHead.get('111:222').wins[0],1);
historyBot.recordHeadToHead([{id:'111'},{id:'chess_bot',isBot:true}], '111', 'bot');
assert.equal(historyBot.headToHead.size,1, 'bot matches excluded');
// Recurrence editing must make a completed one-off into a future recurring reminder.
const recurrence: any = {id:'r',owner:'111',title:'تجربة',description:'',zone:'Asia/Baghdad',days:[],hour:9,minute:0,done:true,paused:false,important:false,repeatMinutes:0};
historyBot.updateReminderDays(recurrence,[0,1,2,3,4,5,6]);
assert(recurrence.dueAt > Date.now()); assert.equal(recurrence.done,false);
console.log('Completed match de-duplication and recurrence editing passed.');
const failureBot: any = new TelegramBotManager('TEST:TOKEN'); failureBot.answerCallbackQuery = async () => ({ok:true});
const failureMessages: string[] = []; failureBot.sendMessage = async (_id: string, text: string) => { failureMessages.push(text); return {ok:true}; };
failureBot.setReminderPersistence(async () => { throw new Error('storage unavailable'); });
failureBot.reminderDrafts.set('111', {step:'confirm',title:'تذكير',zone:'Asia/Baghdad',dueAt:Date.now()+60_000,days:[],updatedAt:Date.now()});
await failureBot.handleReminderCallback(cb(111,'rem:save'),'rem:save');
assert.equal(failureBot.reminders.size, 0); assert(failureBot.reminderDrafts.has('111'));
assert(failureMessages.some(x => x.includes('تعذّر حفظ'))); assert(!failureMessages.some(x => x.includes('انحفظ التذكير')));
console.log('Storage failure does not falsely confirm reminder creation.');
