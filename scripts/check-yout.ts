import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { parseYoutQuery, parseYouTubeMusicSearch, searchYoutSongs } from '../src/services/mediaServicesEngine';

const id = 'AbCdEf_1234';
for (const url of [`https://youtu.be/${id}?t=42`, `https://www.youtube.com/watch?list=foo&v=${id}`, `music.youtube.com/watch?v=${id}`, `https://youtube.com/shorts/${id}`, `https://youtube.com/live/${id}`, `https://youtube-nocookie.com/embed/${id}`])
  assert.deepEqual(parseYoutQuery(url), {kind:'video', id});
for (const url of ['https://youtube.com/playlist?list=aaa', 'https://youtube.com/watch?v=bad', `https://youtube.com.evil.test/watch?v=${id}`, `https://open.spotify.com/track/${id}`])
  assert.equal(parseYoutQuery(url).kind, 'invalid-link');
assert.deepEqual(parseYoutQuery('يا طير خبرني'), {kind:'text', text:'يا طير خبرني'});

const musicItem = {musicResponsiveListItemRenderer:{playlistItemData:{videoId:id},flexColumns:[
  {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'اسم الأغنية (Official Audio)'}]}}},
  {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'الفنان',navigationEndpoint:{browseEndpoint:{browseEndpointContextSupportedConfigs:{browseEndpointContextMusicConfig:{pageType:'MUSIC_PAGE_TYPE_ARTIST'}}}}},{text:' • 3:45'}]}}}
]}};
assert.deepEqual(parseYouTubeMusicSearch({contents:[musicItem,musicItem]}).map(h=>[h.videoId,h.title,h.artist,h.duration]),[[`yt:${id}`,'اسم الأغنية','الفنان','3:45']]);

const originalFetch = globalThis.fetch;
let calls:{url:string, init?:RequestInit}[] = [], message:any, sentAudio:FormData|undefined, rejectSend = false, providersFail = false;
const audio = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
globalThis.fetch = async (input:any, init?:RequestInit) => {
  const url = String(input); calls.push({url,init});
  if (url.includes('music.youtube.com/youtubei/v1/search')) return Response.json({contents:[musicItem]});
  if (url.includes('youtube.com/youtubei/v1/search')) return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[]}}}}});
  if (url.includes('/results?')) return new Response('',{status:404});
  if (url.includes('/oembed')) return Response.json({title:'عنوان الفيديو (Official Audio)',author_name:'الفنان'});
  if (url.includes('/youtubei/v1/player')) {
    assert.equal(JSON.parse(String(init?.body)).videoId,id, 'provider is always given the chosen ID');
    if (!providersFail) return Response.json({streamingData:{adaptiveFormats:[{itag:140,mimeType:'audio/mp4',url:'https://cdn.example.test/audio'}]}});
    return new Response('',{status:404});
  }
  if (url === 'https://cdn.example.test/audio') return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
  if (url.includes('api.telegram.org') && url.endsWith('/sendMessage')) { message = JSON.parse(String(init?.body)); return Response.json({ok:true,result:{message_id:5}}); }
  if (url.includes('api.telegram.org') && url.endsWith('/sendAudio')) { sentAudio = init?.body as FormData; return Response.json({ok:!rejectSend}); }
  return new Response('',{status:404});
};
try {
  // Lyrics may not match the returned title: result must remain a suggestion.
  assert.equal((await searchYoutSongs('كلمات لا تشبه العنوان ابدا'))[0].videoId,`yt:${id}`);
  const bot:any = new TelegramBotManager('TEST:TOKEN');
  bot.answerCallbackQuery = async()=>({ok:true}); bot.editMessageText = async (...args:any[])=>{ edits.push(args); return {ok:true}; }; bot.deleteMessage = async()=>{ deleted++; }; bot.getSongBotQuote = async()=>null;
  const edits:any[]=[]; let deleted=0;
  calls=[]; await bot.handleYoutSongSearch('-100',`https://youtu.be/${id}?t=4`,123);
  assert(!calls.some(x=>x.url.includes('/search')), 'URL is not searched as text');
  assert.equal(message.reply_parameters.message_id,123);
  assert.equal(message.reply_markup.inline_keyboard.length,1);
  assert.equal(message.reply_markup.inline_keyboard[0][0].text,'[يوتيوب] عنوان الفيديو — الفنان');
  assert.equal(bot.songSearches.values().next().value[0].videoId,`yt:${id}`);
  const callback = {id:'cb',data:message.reply_markup.inline_keyboard[0][0].callback_data,from:{id:42,first_name:'a'},message:{message_id:9,chat:{id:-100,type:'channel'}}};
  await bot.handleCallbackQuery(callback);
  assert.equal(sentAudio?.get('chat_id'),'-100');
  assert.equal((sentAudio?.get('audio') as File).type,'audio/mp4');
  assert.equal(deleted,1);
  assert(!calls.some(x=>/soundcloud|saavn|hearthis/i.test(x.url)));
  // A Telegram rejection must not cause a silent substitution or repeated upload.
  rejectSend=true; sentAudio=undefined; const before = calls.filter(x=>x.url.endsWith('/sendAudio')).length;
  await bot.handleCallbackQuery(callback);
  assert.equal(calls.filter(x=>x.url.endsWith('/sendAudio')).length,before+1);
  assert(edits.at(-1)[2].includes('ما تأكدت من نتيجته'));
  assert.equal(deleted,1);
  // Invalid/oversize bytes cannot be sent under a false format label.
  const mp3 = new Uint8Array(2000); mp3.set([73,68,51]); rejectSend=false;
  assert(await bot.sendAudioPayload('7',{bytes:mp3,ext:'m4a'},'title','artist'));
  assert.equal((sentAudio!.get('audio') as File).type,'audio/mpeg');
  assert.equal(await bot.sendAudioPayload('7',{bytes:new Uint8Array(2000),ext:'m4a'},'title','artist'),false);
  assert.equal(await bot.sendAudioPayload('7',{bytes:new Uint8Array(49*1024*1024+1),ext:'mp3'},'title','artist'),false);
  providersFail=true; calls=[]; sentAudio=undefined;
  await bot.handleCallbackQuery(callback);
  assert.equal(sentAudio,undefined); assert(edits.at(-1)[2].includes('المختارة'));
  assert(!calls.some(x=>/soundcloud|saavn|hearthis/i.test(x.url)));
} finally {globalThis.fetch=originalFetch;}
console.log('Yout links, music lyrics suggestions, exact ID, media formats, failures and Telegram delivery passed (mocked providers and Telegram).');
