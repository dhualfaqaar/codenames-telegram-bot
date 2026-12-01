import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { MEASUREMENT_GAMES } from '../src/services/measurementGames';

const bot:any = new TelegramBotManager('TEST:TOKEN','111',true);
bot.getBotUsername = async () => 'testbot';
bot.withBotFooter = async (text:string) => text;
let output:any; let answer:any; let persistenceCalls=0;
bot.editMessageText = async (_chat:string,_msg:number,text:string,keyboard:any[][]) => {output={text,keyboard};return {ok:true};};
bot.sendMessage = async (_chat:string,text:string,keyboard:any[][]) => {output={text,keyboard};return {ok:true};};
bot.answerCallbackQuery = async (_id:string,text:string,alert:boolean) => {answer={text,alert};return {ok:true};};
bot.setReminderPersistence(async () => {persistenceCalls++;});
const user = (id:number) => bot.ensureUser(id,`U${id}`);
const press = async (id:number, section:string, type='private', chatId=id) => bot.handleGamesMenu({id:'cb',from:{id,first_name:`U${id}`},message:{message_id:1,chat:{id:chatId,type}}},section);
const main=await bot.buildGamesMenu('main',user(111));
const rows=main.keyboard;
const favoriteIndex=rows.findIndex((row:any[]) => row.some(b=>b.callback_data==='hub:favorites'));
const adminIndex=rows.findIndex((row:any[]) => row.some(b=>b.text.includes('ارفع البوت مشرف')));
assert.equal(favoriteIndex+1,adminIndex,'favorites directly above the add-admin button');
assert(!((await bot.buildGamesMenu('main')).keyboard.flat().some((b:any) => b.callback_data==='hub:favorites')));
await press(111,'favorites'); assert.match(output.text,/بعد ما مضيف/);
await press(111,'favcatalog');
for(const group of ['measure','games','solo','interactive']) assert(output.keyboard.flat().some((b:any)=>b.callback_data===`hub:favgroup:${group}:0`));
// Walk every page, ensure every catalog item is reachable and every callback fits Telegram's limit.
const collected: Record<string,string[]> = {};
for(const group of ['measure','games','solo','interactive']) {
  let page=0;const keys:string[]=[];
  do {
    await press(111,`favgroup:${group}:${page}`);
    const flat=output.keyboard.flat();
    for(const b of flat) if(b.callback_data) assert(Buffer.byteLength(b.callback_data)<=64);
    keys.push(...flat.filter((b:any)=>b.callback_data?.startsWith('hub:favdetail:')).map((b:any)=>b.callback_data.split(':')[2]));
    if(!flat.some((b:any)=>b.callback_data===`hub:favgroup:${group}:${page+1}`)) break;
    page++;
  } while(page<100);
  assert.equal(new Set(keys).size,keys.length);collected[group]=keys;
}
assert.deepEqual(new Set(collected.measure),new Set(Object.keys(MEASUREMENT_GAMES).map(k=>`m_${k}`)));
assert.deepEqual(new Set(collected.interactive),new Set(['i_chess','i_uno','i_gartic','i_poker','i_amongus','i_sudoku','i_codenames']));
assert.deepEqual(new Set(collected.solo),new Set(['s_poet','s_song','s_math']));
for(const section of ['group','duo','team','team3','team4']) {
 const view=await bot.buildGamesMenu(section);
 for(const b of view.keyboard.flat()) if(b.callback_data?.startsWith('hub:g:')) assert(collected.games.includes('g_'+b.callback_data.slice(6)), `${b.callback_data} missing from favorites`);
}
for(const key of ['m_friendship','m_fahawa','m_dignity','g_rps','s_math','i_chess','i_amongus','i_sudoku','i_codenames']) {
 await press(111,`favdetail:${key}`); assert(output.keyboard.flat().some((b:any)=>b.callback_data===`hub:favadd:${key}`));
 await press(111,`favadd:${key}`); assert.match(answer.text,/انضافت/);
 assert(output.keyboard.flat().some((b:any)=>b.callback_data===`hub:favdel:${key}`));
}
assert.equal(persistenceCalls,9);
await press(111,'favadd:m_friendship'); // repeated old add button is idempotent
assert.equal(user(111).favoriteGames.filter((k:string)=>k==='m_friendship').length,1);
assert.equal(user(222).favoriteGames,undefined);
await press(222,'favorites');assert.match(output.text,/بعد ما مضيف/);
await press(222,'favadd:m_love','supergroup',-100);assert.equal(answer.alert,true);assert.equal(user(222).favoriteGames,undefined);
await press(222,'favadd:m_love','private',111);assert.equal(answer.alert,true);assert.equal(user(222).favoriteGames,undefined);
await press(111,'favadd:m_no_such_kind');assert.equal(answer.alert,true);
// Per-game page buttons use correct add/remove actions in private only.
let view=await bot.buildGamesMenu('measure:friendship',user(111));
assert(view.keyboard.flat().some((b:any)=>b.callback_data==='hub:favdel:m_friendship'));
assert(!(await bot.buildGamesMenu('measure:friendship')).keyboard.flat().some((b:any)=>b.callback_data?.includes('fav')));
view=await bot.buildGamesMenu('g:rps',user(111));assert(view.keyboard.flat().some((b:any)=>b.callback_data==='hub:favdel:g_rps'));
for(const [key,path] of [['i_chess','/chess'],['i_uno','/uno'],['i_gartic','/gartic'],['i_poker','/poker'],['i_amongus','/amongus'],['i_sudoku','/sudoku'],['i_codenames','/codenames']]) {
 await press(111,`favdetail:${key}`);const web=output.keyboard.flat().find((b:any)=>b.web_app);assert.equal(new URL(web.web_app.url).pathname,path);
}
for (const [key,action] of [['s_poet','po:new'],['s_song','sg:new'],['s_math','ma:new']]) {
 await press(111,`favdetail:${key}`);assert(output.keyboard.flat().some((b:any)=>b.callback_data===action));
}
const state=structuredClone(bot.exportState()); const restarted:any=new TelegramBotManager('TEST:TOKEN','111',true); restarted.importState(state);
assert.deepEqual(restarted.users.get('111').favoriteGames,user(111).favoriteGames,'favorite IDs survive export/import');
// Failure before persistence must not claim success or leave a changed favorite list.
const before=[...user(111).favoriteGames];
bot.setReminderPersistence(async()=>{throw new Error('injected storage failure');});
await press(111,'favadd:m_love');assert.equal(answer.alert,true);assert.match(answer.text,/ما گدرت أحفظ/);assert.deepEqual(user(111).favoriteGames,before);
bot.setReminderPersistence(async()=>{});
await press(111,'favdel:m_friendship');assert(!user(111).favoriteGames.includes('m_friendship'));
await press(111,'favdel:m_friendship');assert(!user(111).favoriteGames.includes('m_friendship'));
// Callback serialization must keep concurrent adds rather than dropping either.
await Promise.all([press(111,'favadd:m_friendship'),press(111,'favadd:m_love')]);
assert(user(111).favoriteGames.includes('m_friendship'));assert(user(111).favoriteGames.includes('m_love'));
// The saved list itself paginates and clamps stale/invalid page numbers.
user(111).favoriteGames = collected.measure.slice(0, 14);
await press(111,'favorites:0');
assert.equal(output.keyboard.flat().filter((b:any)=>b.callback_data?.startsWith('hub:favdetail:')).length,10);
assert(output.keyboard.flat().some((b:any)=>b.callback_data==='hub:favorites:1'));
await press(111,'favorites:1');
assert.equal(output.keyboard.flat().filter((b:any)=>b.callback_data?.startsWith('hub:favdetail:')).length,4);
assert(output.keyboard.flat().some((b:any)=>b.callback_data==='hub:favorites:0'));
await press(111,'favorites:999999');
assert.equal(output.keyboard.flat().filter((b:any)=>b.callback_data?.startsWith('hub:favdetail:')).length,4);
// A game removed temporarily from a later catalog is retained, not silently erased.
user(111).favoriteGames.push('g_future_game');
await press(111,'favadd:i_uno');assert(user(111).favoriteGames.includes('g_future_game'));
console.log('Favorites: every category, pagination, launches, ownership, idempotency, failure rollback and restart passed (Telegram mocked).');
