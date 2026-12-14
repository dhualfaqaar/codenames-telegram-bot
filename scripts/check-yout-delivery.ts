import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { boundedFetch } from '../src/services/mediaResilience';
import { youtAudioFormat } from '../src/services/youtAudioValidation';

// The official video selected in the reported production failure.
const id = 'TR3Vdo5etCQ';
const audio = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
const wrong = new Uint8Array(24000); wrong.set([0x1a,0x45,0xdf,0xa3]);
const originalFetch = globalThis.fetch;
const realNow = Date.now; let timeOffset = 0;
let scenario: 'invalid-first' | 'partial' | 'truncated' | 'bad-media' | 'permission' | 'network' | 'flood' | 'concurrent' | 'native-deadline' | 'reported-outage' | 'piped-second' | 'invidious-second' | 'slow-early-clients' | 'slow-visitor' = 'invalid-first';
let calls: string[] = [], uploads = 0, playerCalls = 0;
let releaseUpload: (()=>void) | undefined, uploadStarted: (()=>void) | undefined;
let started = new Promise<void>(resolve => {uploadStarted = resolve;});
const bot:any = new TelegramBotManager('TEST:TOKEN','42');
bot.getSongBotQuote = async () => null;
bot.answerCallbackQuery = async () => ({ok:true});
const edits:any[]=[], reports:any[]=[]; let deleted=0;
bot.sendMessage=async (...args:any[])=>{reports.push(args);return {ok:true};};
bot.editMessageText = async (...args:any[]) => {edits.push(args); return {ok:true};};
bot.deleteMessage = async()=>{deleted++;};
bot.songSearches.set('case', [{videoId:`yt:${id}`,title:'ناديت لك لا تبتعد',artist:'فنان',duration:'',thumbnail:''}]);
const cb={id:'one',data:'yts:case:0',from:{id:42,first_name:'م'},message:{message_id:9,chat:{id:-100,type:'channel'}}};

globalThis.fetch = async (input:any, init?:RequestInit) => {
  const url=String(input); calls.push(url);
  if (scenario==='reported-outage' && !url.includes('api.telegram.org')) {
    if (url.includes('/youtubei/v1/player')) {
      assert.equal(JSON.parse(String(init?.body)).videoId,id);
      return new Response('',{status:429});
    }
    if (url.includes('/streams/')) assert.equal(new URL(url).pathname,`/streams/${id}`);
    if (url.includes('/api/v1/videos/')) assert.equal(new URL(url).pathname,`/api/v1/videos/${id}`);
    if (url.includes('oceansaver.in/ajax/download.php')) assert.equal(new URL(url).searchParams.get('url'),`https://www.youtube.com/watch?v=${id}`);
    if (url.includes('savetube') && init?.method==='POST') assert.equal(JSON.parse(String(init.body)).url,`https://www.youtube.com/watch?v=${id}`);
    return new Response('',{status:url.includes('youtube.com') ? 429 : url.includes('private.coffee') || url.includes('ducks.party') ? 500 : 403});
  }
  if (scenario==='slow-visitor' && url.endsWith('/sw.js_data')) {
    return new Promise<Response>((_resolve,reject) => {
      if (init?.signal?.aborted) return reject(new DOMException('aborted','AbortError'));
      const keepAlive=setTimeout(()=>reject(new Error('visitor request was not aborted')), 3000);
      init?.signal?.addEventListener('abort',()=>{clearTimeout(keepAlive);reject(new DOMException('aborted','AbortError'));}, {once:true});
    });
  }
  if (url.includes('/youtubei/v1/player')) {
    playerCalls++;
    assert.equal(JSON.parse(String(init?.body)).videoId,id);
    if (scenario==='native-deadline') { timeOffset=20_000; return new Response('', {status:403}); }
    if (scenario==='slow-early-clients' && playerCalls < 4) {
      return new Promise<Response>((_resolve,reject) => {
        if (init?.signal?.aborted) return reject(new DOMException('aborted','AbortError'));
        const keepAlive=setTimeout(()=>reject(new Error('client was not aborted')), 5000);
        init?.signal?.addEventListener('abort',()=>{clearTimeout(keepAlive);reject(new DOMException('aborted','AbortError'));}, {once:true});
      });
    }
    if (scenario==='piped-second' || scenario==='invidious-second') return new Response('', {status:403});
    return Response.json({streamingData:{adaptiveFormats:[
      {itag:140,mimeType:'audio/mp4',url:'https://cdn.example/bad'},
      {itag:141,mimeType:'audio/mp4',url:'https://cdn.example/good'}
    ]}});
  }
  if (url==='https://cdn.example/bad') {
    if (scenario==='invalid-first' || scenario==='piped-second' || scenario==='invidious-second') return new Response(wrong as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
    if (scenario==='partial') return new Response(audio as unknown as BodyInit,{status:206,headers:{'content-type':'audio/mp4','content-range':`bytes 0-${audio.length-1}/${audio.length*2}`,'content-length':String(audio.length)}});
    if (scenario==='truncated') return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4','content-length':String(audio.length*2)}});
    return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
  }
  if (url===`https://api.piped.private.coffee/streams/${id}` && scenario==='native-deadline') return Response.json({audioStreams:[{mimeType:'audio/mp4',url:'https://cdn.example/good'}]});
  if (url===`https://api.piped.private.coffee/streams/${id}` && scenario==='piped-second') return Response.json({audioStreams:[{mimeType:'audio/mp4',url:'https://cdn.example/bad'},{mimeType:'audio/mp4',url:'https://cdn.example/good'}]});
  if (url===`https://inv.nadeko.net/api/v1/videos/${id}` && scenario==='invidious-second') return Response.json({adaptiveFormats:[{itag:140,type:'audio/mp4',url:'https://cdn.example/bad'},{itag:141,type:'audio/mp4',url:'https://cdn.example/good'}]});
  if (url==='https://cdn.example/good' || url==='https://cdn.example/ocean') return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
  if (url.startsWith('https://p.oceansaver.in/ajax/download.php')) {
    assert.equal(new URL(url).searchParams.get('url'),`https://www.youtube.com/watch?v=${id}`);
    return Response.json({id:'job'});
  }
  if (url.startsWith('https://p.oceansaver.in/ajax/progress.php')) return Response.json({download_url:'https://cdn.example/ocean'});
  if (url.endsWith('/sendAudio')) {
    uploads++;
    const form = init?.body as FormData;
    assert.equal(form.get('chat_id'),'-100');
    assert.equal((form.get('audio') as File).type,'audio/mp4');
    if (scenario==='bad-media' && uploads===1) return Response.json({ok:false,error_code:400,description:'Bad Request: wrong file'});
    if (scenario==='permission') return Response.json({ok:false,error_code:403,description:'Forbidden: not enough rights'});
    if (scenario==='network') throw new Error('response lost after upload');
    if (scenario==='flood' && uploads===1) return Response.json({ok:false,error_code:429,parameters:{retry_after:1}});
    if (scenario==='concurrent') { uploadStarted?.(); await new Promise<void>(resolve => {releaseUpload=resolve;}); }
    return Response.json({ok:true,result:{message_id:123}});
  }
  return new Response('',{status:404});
};
const run = async (which: typeof scenario) => {scenario=which; calls=[]; uploads=0; playerCalls=0; edits.length=0; await bot.handleCallbackQuery(cb);};
try {
  assert.equal(youtAudioFormat(audio),'m4a');
  assert.equal(youtAudioFormat(new Uint8Array(readFileSync('scripts/fixtures/yout-tone.mp3'))),'mp3');
  const fake = new Uint8Array(22000); fake.set([0,0,0,24,102,116,121,112]);
  assert.equal(youtAudioFormat(fake),null,'a fake MP4 header is not a playable track');
  const fakeId3 = new Uint8Array(22000); fakeId3.set([73,68,51,4,0,0,0,0,0,0]);
  assert.equal(youtAudioFormat(fakeId3),null,'an ID3 header alone is not audio');
  assert.equal(youtAudioFormat(audio.subarray(0,1000)),null,'truncated MP4 rejected');
  for (const which of ['invalid-first','partial','truncated'] as const) {
    await run(which); assert.equal(uploads,1,`${which} should recover without uploading bad bytes`);
    assert(calls.includes('https://cdn.example/good')); assert.equal(playerCalls,1);
  }
  Date.now = () => realNow()+timeOffset;
  try {
    await run('native-deadline');
    assert.equal(uploads,1,'mirror must get its own time budget after a slow native attempt');
    assert(calls.includes(`https://api.piped.private.coffee/streams/${id}`));
  } finally { Date.now=realNow; timeOffset=0; }
  await run('slow-visitor');
  assert.equal(playerCalls,1,'an optional stalled visitor lookup must not block the player');
  assert.equal(uploads,1,'playback can still succeed when visitor lookup times out');
  await run('slow-early-clients');
  assert.equal(playerCalls,4,'slow early clients cannot starve the iOS client');
  assert.equal(uploads,1,'later client can deliver the exact video after earlier timeouts');
  assert(!calls.some(u=>/soundcloud|saavn|hearthis/i.test(u)),'do not substitute another recording');
  for (const which of ['piped-second','invidious-second'] as const) {
    await run(which);
    assert.equal(uploads,1,`${which} should try a second MP4 candidate`);
    assert(calls.includes('https://cdn.example/bad') && calls.includes('https://cdn.example/good'));
  }
  reports.length=0;
  await run('reported-outage');
  assert.equal(reports.length,1);
  assert.equal(reports[0][0],'42'); assert(reports[0][1].includes(`YouTube ID: ${id}`) && reports[0][1].includes('مشكلة #1') && reports[0][1].includes('tg://user?id=42'));
  assert(reports[0][1].includes('native: no-audio') && reports[0][1].includes('fak-audio: no-audio'));
  assert(!reports[0][1].includes('-100')); assert(!reports[0][1].includes('https://'));
  assert.equal(uploads,0,'no fabricated audio when the reported providers are blocked');
  assert(edits.at(-1)[2].includes('ما گدرت أجهّز') && edits.at(-1)[2].includes('مو دليل إن الفيديو محذوف'), 'provider outage must not blame the video');
  assert(!calls.some(u=>/soundcloud|saavn|hearthis/i.test(u)), 'never substitute another video or song');
  await run('bad-media');
  assert.equal(uploads,2,'explicit file rejection may use a second provider');
  assert(calls.some(u=>u.startsWith('https://p.oceansaver.in/ajax/download.php')));
  assert(!calls.some(u=>/soundcloud|saavn|hearthis/i.test(u)));
  reports.length=0; await run('permission'); assert(reports[0][1].includes('Telegram: sendAudio 403')); assert.equal(uploads,1); assert(!calls.some(u=>u.includes('oceansaver'))); assert(edits.at(-1)[2].includes('رفض الإرسال'));
  reports.length=0; await run('network'); assert(reports[0][1].includes('sendAudio network-or-parse-error')); assert.equal(uploads,1); assert(!calls.some(u=>u.includes('oceansaver'))); assert(edits.at(-1)[2].includes('ما تأكدت'));
  reports.length=0; await run('flood'); assert.equal(reports.length,0,'successful uploads do not produce a diagnostic DM'); assert.equal(uploads,2); assert(!calls.some(u=>u.includes('oceansaver')));
  scenario='reported-outage';reports.length=0;
  await bot.handleCallbackQuery({...cb,from:{id:43,first_name:'a'}});
  assert.equal(reports.length,1,'the owner receives failures for other users');
  assert.equal(reports[0][0],'42');assert(reports[0][1].includes('tg://user?id=43'));
  reports.length=0;
  await bot.handleCallbackQuery({...cb,message:{message_id:9,chat:{id:42,type:'private'}}});
  assert.equal(reports.length,1,'private failures also go to the owner');
  bot.hasRequiredChannelMembership=async()=>true; reports.length=0;
  await bot.handleCallbackQuery({...cb,from:{id:43,first_name:'زائر'},message:{message_id:9,chat:{id:43,type:'private'}}});
  assert.equal(reports.length,1);assert.equal(reports[0][0],'42');assert(reports[0][1].includes('tg://user?id=43'));
  // Two overlapping failures in different groups get distinct consecutive IDs.
  reports.length=0;
  await Promise.all([bot.handleCallbackQuery({...cb,from:{id:43,first_name:'a'},message:{message_id:10,chat:{id:-101,type:'group'}}}),bot.handleCallbackQuery({...cb,from:{id:44,first_name:'b'},message:{message_id:11,chat:{id:-102,type:'group'}}})]);
  const numbers=reports.map(r=>Number(r[1].match(/مشكلة #(\d+)/)?.[1]));
  assert.equal(numbers.length,2);assert.equal(numbers[1],numbers[0]+1);
  scenario='concurrent'; calls=[]; uploads=0;
  const first=bot.handleCallbackQuery(cb); await started;
  await bot.handleCallbackQuery({...cb,id:'two'});
  assert.equal(uploads,1,'same button while running must not duplicate upload');
  releaseUpload!(); await first; assert.equal(uploads,1);
  // Caller-provided abort signal is not lost by boundedFetch.
  const controller = new AbortController(); controller.abort();
  globalThis.fetch = async (_input:any, init?:RequestInit) => {assert(init?.signal?.aborted); throw new DOMException('aborted','AbortError');};
  await assert.rejects(boundedFetch('https://example.test/',{signal:controller.signal},1000));
} finally {globalThis.fetch=originalFetch; Date.now=realNow;}
console.log('Yout delivery recovery: invalid/partial/truncated media, exact-ID fallback, Telegram errors, flood wait, concurrent clicks and signal propagation passed (mocked).');
