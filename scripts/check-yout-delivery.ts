import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { boundedFetch } from '../src/services/mediaResilience';

const id = 'AbCdEf_1234';
const audio = new Uint8Array(25000); audio.set([0,0,0,24,102,116,121,112]);
const wrong = new Uint8Array(24000); wrong.set([0x1a,0x45,0xdf,0xa3]);
const originalFetch = globalThis.fetch;
let scenario: 'invalid-first' | 'partial' | 'truncated' | 'bad-media' | 'permission' | 'network' | 'flood' | 'concurrent' = 'invalid-first';
let calls: string[] = [], uploads = 0, playerCalls = 0;
let releaseUpload: (()=>void) | undefined, uploadStarted: (()=>void) | undefined;
let started = new Promise<void>(resolve => {uploadStarted = resolve;});
const bot:any = new TelegramBotManager('TEST:TOKEN');
bot.getSongBotQuote = async () => null;
bot.answerCallbackQuery = async () => ({ok:true});
const edits:any[]=[]; let deleted=0;
bot.editMessageText = async (...args:any[]) => {edits.push(args); return {ok:true};};
bot.deleteMessage = async()=>{deleted++;};
bot.songSearches.set('case', [{videoId:`yt:${id}`,title:'ناديت لك لا تبتعد',artist:'فنان',duration:'',thumbnail:''}]);
const cb={id:'one',data:'yts:case:0',from:{id:42,first_name:'م'},message:{message_id:9,chat:{id:-100,type:'channel'}}};

globalThis.fetch = async (input:any, init?:RequestInit) => {
  const url=String(input); calls.push(url);
  if (url.includes('/youtubei/v1/player')) {
    playerCalls++;
    assert.equal(JSON.parse(String(init?.body)).videoId,id);
    return Response.json({streamingData:{adaptiveFormats:[
      {itag:140,mimeType:'audio/mp4',url:'https://cdn.example/bad'},
      {itag:141,mimeType:'audio/mp4',url:'https://cdn.example/good'}
    ]}});
  }
  if (url==='https://cdn.example/bad') {
    if (scenario==='invalid-first') return new Response(wrong as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
    if (scenario==='partial') return new Response(audio as unknown as BodyInit,{status:206,headers:{'content-type':'audio/mp4','content-range':'bytes 0-24999/50000','content-length':'25000'}});
    if (scenario==='truncated') return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4','content-length':'50000'}});
    return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
  }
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
  for (const which of ['invalid-first','partial','truncated'] as const) {
    await run(which); assert.equal(uploads,1,`${which} should recover without uploading bad bytes`);
    assert(calls.includes('https://cdn.example/good')); assert.equal(playerCalls,1);
  }
  await run('bad-media');
  assert.equal(uploads,2,'explicit file rejection may use a second provider');
  assert(calls.some(u=>u.startsWith('https://p.oceansaver.in/ajax/download.php')));
  assert(!calls.some(u=>/soundcloud|saavn|hearthis/i.test(u)));
  await run('permission'); assert.equal(uploads,1); assert(!calls.some(u=>u.includes('oceansaver'))); assert(edits.at(-1)[2].includes('رفض الإرسال'));
  await run('network'); assert.equal(uploads,1); assert(!calls.some(u=>u.includes('oceansaver'))); assert(edits.at(-1)[2].includes('ما تأكدت'));
  await run('flood'); assert.equal(uploads,2); assert(!calls.some(u=>u.includes('oceansaver')));
  scenario='concurrent'; calls=[]; uploads=0;
  const first=bot.handleCallbackQuery(cb); await started;
  await bot.handleCallbackQuery({...cb,id:'two'});
  assert.equal(uploads,1,'same button while running must not duplicate upload');
  releaseUpload!(); await first; assert.equal(uploads,1);
  // Caller-provided abort signal is not lost by boundedFetch.
  const controller = new AbortController(); controller.abort();
  globalThis.fetch = async (_input:any, init?:RequestInit) => {assert(init?.signal?.aborted); throw new DOMException('aborted','AbortError');};
  await assert.rejects(boundedFetch('https://example.test/',{signal:controller.signal},1000));
} finally {globalThis.fetch=originalFetch;}
console.log('Yout delivery recovery: invalid/partial/truncated media, exact-ID fallback, Telegram errors, flood wait, concurrent clicks and signal propagation passed (mocked).');
