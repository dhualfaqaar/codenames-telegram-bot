import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { parseYoutQuery, parseYouTubeMusicSearch, rankYoutCandidates, searchYoutSongs } from '../src/services/mediaServicesEngine';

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
assert.deepEqual(parseYouTubeMusicSearch({contents:[musicItem,musicItem]}).map(h=>[h.videoId,h.title,h.artist,h.duration]),[[`yt:${id}`,'اسم الأغنية (Official Audio)','الفنان','3:45']]);

// Example based on the screenshot: fabricated search hits, not live results.
const sample = (videoId:string, title:string, artist='أنغام', official=false) => ({videoId:`yt:${videoId}`,title,artist,official,duration:'3:00',thumbnail:''});
const original=sample('original001','أنغام - بالمختصر');
const slowed=sample('slowvers001','أنغام - بالمختصر (بطيء)','أنغام',true);
const remix=sample('remixver001','أنغام - بالمختصر Remix','أنغام',true);
const unrelated=sample('unrelated01','أنغام - أغنية ثانية');
assert.deepEqual(rankYoutCandidates('انغام بالمختصر',[slowed,remix,unrelated,original,original]).map(h=>h.videoId),[original.videoId,slowed.videoId,remix.videoId,unrelated.videoId]);
assert.equal(rankYoutCandidates('انغام بالمختصر بطيء',[original,slowed,remix])[0].videoId,slowed.videoId,'requested versions remain selectable and rank first');
assert.equal(rankYoutCandidates('انغام بالمختصر remix',[original,remix])[0].videoId,remix.videoId);
// Fabricated titles model the screenshot; this is not a live search or proof of origin.
const tomorrow=sample('tomorrow001','بكره');
const tomorrowLong=sample('tomorlong01','بكره تشوف','أنغام',true);
const tomorrowLive=sample('tomorlive01','خلي بكره - حفل','أنغام',true);
assert.equal(rankYoutCandidates('انغام بكرة',[tomorrowLong,tomorrowLive,tomorrow])[0].videoId,tomorrow.videoId,'prefer the exact short title over another title starting with it');
assert.deepEqual(rankYoutCandidates('كلمات لا توجد بالعناوين',[original,slowed]),[],'lyrics with no title match remain provider-ranked suggestions');

const originalFetch = globalThis.fetch;
let calls:{url:string, init?:RequestInit}[] = [], message:any, sentAudio:FormData|undefined, rejectSend = false, providersFail = false, phraseHit = false, titleSearch = false, lyricGroup = false, multiGroup = false, lyricAlternates = false, lyricOriginal = false, expectedId = id;
const audio = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
globalThis.fetch = async (input:any, init?:RequestInit) => {
  const url = String(input); calls.push({url,init});
  if (url.includes('music.youtube.com/youtubei/v1/search')) {
    const query = JSON.parse(String(init?.body)).query;
    if (lyricOriginal) return Response.json({contents:[{musicResponsiveListItemRenderer:{playlistItemData:{videoId:'ArtistSong1'},flexColumns:[
      {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'الأماكن'}]}}},
      {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'أغنية'},{text:' • '},{text:'محمد عبده',navigationEndpoint:{browseEndpoint:{browseEndpointContextSupportedConfigs:{browseEndpointContextMusicConfig:{pageType:'MUSIC_PAGE_TYPE_ARTIST'}}}}}]}}}
    ]}}]});
    if (lyricGroup) return Response.json({contents:[{musicResponsiveListItemRenderer:{playlistItemData:{videoId:'othermusic1'},flexColumns:[
      {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'بالمختصر'}]}}},
      {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'أنغام'}]}}}
    ]}}]});
    if (titleSearch) return Response.json({contents:[musicItem]});
    // Recorded association is simulated; the live provider is not queried here.
    if (query === 'انغام بالمختصر بطيء') return Response.json({contents:[
      {musicResponsiveListItemRenderer:{playlistItemData:{videoId:'slowvers001'},flexColumns:[
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'انغام بالمختصر بطيء'}]}}},
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'انغام'}]}}}
      ]}}
    ]});
    if (query === 'نظرتي سهرانه فيها عبرتي') return Response.json({contents:[
      {musicResponsiveListItemRenderer:{playlistItemData:{videoId:'lqyQnk028IA'},flexColumns:[
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'أنغام - بالمختصر'}]}}},
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'أنغام'}]}}}
      ]}}, musicItem
    ]});
    return Response.json({contents:[musicItem]});
  }
  if (url.includes('youtube.com/youtubei/v1/search')) {
    const query = JSON.parse(String(init?.body)).query;
    if (lyricOriginal) return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:[
      {videoRenderer:{videoId:'LyricsMatch1',title:{runs:[{text:'الأماكن كلها مشتاقه لك - محمد عبده | كلمات'}]},lengthText:{simpleText:'8:00'},ownerText:{runs:[{text:'قناة معجب'}]}}},
      {videoRenderer:{videoId:'OtherCover1',title:{runs:[{text:'الأماكن كلها مشتاقه لك Cover'}]},lengthText:{simpleText:'4:00'},ownerText:{runs:[{text:'قناة ثانية'}]}}}
    ]}}]}}}}});
    if (lyricAlternates) return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:query.startsWith('\"') ? [
      {videoRenderer:{videoId:'Cover_12345',title:{runs:[{text:'اسم الأغنية Cover'}]},lengthText:{simpleText:'3:20'},ownerText:{runs:[{text:'مغنّي آخر'}]}}},
      {videoRenderer:{videoId:'Official123',title:{runs:[{text:'اسم الأغنية Official Audio'}]},lengthText:{simpleText:'3:21'},ownerText:{runs:[{text:'الفنان الرسمي'}]}}}
    ] : []}}]}}}}});
    if (lyricGroup) {
      const results=query.startsWith('\"') ? [
        {videoRenderer:{videoId:'lqyQnk028IA',title:{runs:[{text:'انغام - بالمختصر | من الألبوم'}]},lengthText:{simpleText:'5:43'},ownerText:{runs:[{text:'محمد'}]}}}
      ] : [];
      if (query.startsWith('\"') && multiGroup) {
        results.push({videoRenderer:{videoId:'vL9L_8uUR5Q',title:{runs:[{text:'انغام - بالمختصر'}]},lengthText:{simpleText:'5:47'},ownerText:{runs:[{text:'قناة أخرى'}]}}});
        results.push({videoRenderer:{videoId:'AbCdEf_1234',title:{runs:[{text:'انغام - بالمختصر نسخة ثالثة'}]},lengthText:{simpleText:'5:45'},ownerText:{runs:[{text:'قناة ثالثة'}]}}});
      }
      return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:results}}]}}}}});
    }
    if (titleSearch) return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:[
      {videoRenderer:{videoId:'0QlCVnE-4YI',title:{runs:[{text:'بكره'}]},lengthText:{simpleText:'4:11'},ownerText:{runs:[{text:'Angham'}]}}},
      {videoRenderer:{videoId:'cZqKl2C9pOo',title:{runs:[{text:'انغام - بكرة (Official Audio)'}]},lengthText:{simpleText:'4:10'},ownerText:{runs:[{text:'أنغام'}]}}},
      {videoRenderer:{videoId:'unrelated01',title:{runs:[{text:'أنغام - أغنية ثانية'}]},lengthText:{simpleText:'3:00'},ownerText:{runs:[{text:'أنغام'}]}}}
    ]}}]}}}}});
    const video = {videoRenderer:{videoId:'lqyQnk028IA',title:{runs:[{text:'أنغام - بالمختصر'}]},lengthText:{simpleText:'5:43'},ownerText:{runs:[{text:'محمد'}]}}};
    return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:phraseHit && query.startsWith('\"') ? [{itemSectionRenderer:{contents:[video,video]}}] : []}}}}});
  }
  if (url.includes('/results?')) return new Response('',{status:404});
  if (url.includes('/oembed')) return Response.json({title:'عنوان الفيديو (Official Audio)',author_name:'الفنان'});
  if (url.includes('/youtubei/v1/player')) {
    assert.equal(JSON.parse(String(init?.body)).videoId,expectedId, 'provider is always given the chosen ID');
    if (!providersFail) return Response.json({streamingData:{adaptiveFormats:[{itag:140,mimeType:'audio/mp4',url:'https://cdn.example.test/audio'}]}});
    return new Response('',{status:404});
  }
  if (url === 'https://cdn.example.test/audio') return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
  if (url.includes('api.telegram.org') && url.endsWith('/sendMessage')) { message = JSON.parse(String(init?.body)); return Response.json({ok:true,result:{message_id:5}}); }
  if (url.includes('api.telegram.org') && url.endsWith('/sendAudio')) { sentAudio = init?.body as FormData; return Response.json({ok:!rejectSend}); }
  return new Response('',{status:404});
};
try {
  titleSearch=true;
  const focused=await searchYoutSongs('انغام بكرة');
  assert.deepEqual(focused.map(x=>x.videoId),['yt:0QlCVnE-4YI','yt:cZqKl2C9pOo']);
  assert.equal(focused[1].title,'انغام - بكرة (Official Audio)');
  titleSearch=false;
  // Lyrics may not match the returned title: result must remain a suggestion.
  assert.equal((await searchYoutSongs('كلمات لا تشبه العنوان ابدا'))[0].videoId,`yt:${id}`);
  const lyricHits = await searchYoutSongs('نظرتي سهرانه فيها عبرتي');
  assert.deepEqual(lyricHits.map(h => h.videoId), ['yt:lqyQnk028IA', `yt:${id}`], 'lyrics without title matches preserve provider suggestions and exact IDs');
  // A quoted YouTube search returns a video whose title differs from the
  // phrase. Simulated response: no proof a real search or upload works.
  phraseHit=true; calls=[];
  const phraseHits=await searchYoutSongs('نظرتي سهرانه فيها عبرتي');
  assert.equal(phraseHits[0].videoId,'yt:lqyQnk028IA');
  assert.equal(new Set(phraseHits.map(h=>h.videoId)).size,phraseHits.length);
  assert.equal((await searchYoutSongs('انغام بالمختصر بطيء'))[0].videoId,'yt:slowvers001','a complete title match beats phrase suggestions');
  assert(calls.some(x=>x.url.includes('youtube.com/youtubei/v1/search') && JSON.parse(String(x.init?.body)).query==='\"نظرتي سهرانه فيها عبرتي\"'));
  calls=[]; await searchYoutSongs('انغام بالمختصر');
  assert(!calls.some(x=>x.url.includes('youtube.com/youtubei/v1/search') && JSON.parse(String(x.init?.body)).query.startsWith('\"')),'short name searches do not trigger an additional phrase search');
  phraseHit=false;
  lyricAlternates=true;
  assert.equal((await searchYoutSongs('كلمات لم تذكر في العنوان'))[0].videoId, 'yt:Official123',
    'unrequested cover should not outrank a plausible official lyrics suggestion');
  lyricAlternates=false;
  lyricOriginal=true;
  const originalLyrics = await searchYoutSongs('الاماكن كلها مشتاقه لك');
  assert.equal(originalLyrics[0].videoId, 'yt:ArtistSong1',
    'corroborated YouTube Music Song+artist outranks a full-lyrics fan upload');
  assert(originalLyrics.some(hit => hit.videoId === 'yt:LyricsMatch1'), 'keep the exact lyric video selectable');
  lyricOriginal=false;
  const bot:any = new TelegramBotManager('TEST:TOKEN');
  bot.answerCallbackQuery = async()=>({ok:true}); bot.editMessageText = async (...args:any[])=>{ edits.push(args); return {ok:true}; }; bot.deleteMessage = async()=>{ deleted++; }; bot.getSongBotQuote = async()=>null;
  const edits:any[]=[]; let deleted=0;
  // Group lyric search: a provider phrase match outranks a differently keyed
  // Music suggestion, then the callback delivers exactly that video's bytes.
  // Network and Telegram are mocked; this is not a live delivery claim.
  lyricGroup=true; expectedId='lqyQnk028IA'; calls=[]; sentAudio=undefined;
  await bot.handleYoutSongSearch('-100','انغام ناديت لك لا تبتعد',123);
  assert.equal(message.reply_markup.inline_keyboard.length,1,'no unrelated fill after phrase match');
  const lyricCallback={id:'lyric',data:message.reply_markup.inline_keyboard[0][0].callback_data,from:{id:42,first_name:'a'},message:{message_id:8,chat:{id:-100,type:'supergroup'}}};
  const lyricKey=lyricCallback.data.split(':')[1];
  assert.equal(bot.songSearches.get(lyricKey)[0].videoId,'yt:lqyQnk028IA');
  await bot.handleCallbackQuery(lyricCallback);
  assert.equal((sentAudio as FormData | undefined)?.get('chat_id'),'-100');
  assert(calls.some(x=>x.url.endsWith('/sendAudio')));
  // Every search button is tested independently against its corresponding ID.
  // Providers and Telegram are mocks: this does not assert live availability.
  multiGroup=true;
  for (const [index,video] of ['lqyQnk028IA','vL9L_8uUR5Q','AbCdEf_1234'].entries()) {
    expectedId=video;calls=[];sentAudio=undefined;
    await bot.handleYoutSongSearch('-100','انغام ناديت لك لا تبتعد',123);
    const buttons=message.reply_markup.inline_keyboard;
    assert.equal(buttons.length,3);
    const cb={id:`multi-${index}`,data:buttons[index][0].callback_data,from:{id:42,first_name:'a'},message:{message_id:20+index,chat:{id:-100,type:'supergroup'}}};
    assert.equal(bot.songSearches.get(cb.data.split(':')[1])[index].videoId,`yt:${video}`);
    await bot.handleCallbackQuery(cb);
    assert.equal((sentAudio as FormData | undefined)?.get('chat_id'),'-100');
    assert(calls.some(x=>x.url.includes('/youtubei/v1/player') && JSON.parse(String(x.init?.body)).videoId===video));
  }
  multiGroup=false; lyricGroup=false; expectedId=id; deleted=0;
  calls=[]; await bot.handleYoutSongSearch('-100',`https://youtu.be/${id}?t=4`,123);
  assert(!calls.some(x=>x.url.includes('/search')), 'URL is not searched as text');
  assert.equal(message.reply_parameters.message_id,123);
  assert.equal(message.reply_markup.inline_keyboard.length,1);
  assert.equal(message.reply_markup.inline_keyboard[0][0].text,'عنوان الفيديو — الفنان');
  assert.equal(bot.songSearches.get(message.reply_markup.inline_keyboard[0][0].callback_data.split(':')[1])[0].videoId,`yt:${id}`);
  const callback = {id:'cb',data:message.reply_markup.inline_keyboard[0][0].callback_data,from:{id:42,first_name:'a'},message:{message_id:9,chat:{id:-100,type:'channel'}}};
  await bot.handleCallbackQuery(callback);
  assert.equal((sentAudio as FormData | undefined)?.get('chat_id'),'-100');
  assert.equal(((sentAudio as FormData | undefined)?.get('audio') as File).type,'audio/mp4');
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
