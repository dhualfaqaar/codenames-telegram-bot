/** Optional real decoder check with a generated fixture; every remote request and
 * Telegram itself is mocked. Requires ffmpeg on PATH (or FFMPEG=/path/to/ffmpeg).
 * This proves the captured mock upload preserves this fixture, not that any
 * live song works, is complete, or gets uploaded to Telegram. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { TelegramBotManager } from '../server/telegramBot';

const ffmpeg=process.env.FFMPEG || 'ffmpeg';
const fixture=readFileSync('scripts/fixtures/yout-tone.mp3');
const muxed=readFileSync('scripts/fixtures/yout-muxed.mp4');
function decode(bytes:Uint8Array):Buffer {
  return execFileSync(ffmpeg,['-v','error','-xerror','-i','pipe:0','-map','0:a:0','-f','s16le','-acodec','pcm_s16le','pipe:1'],{input:bytes,maxBuffer:16*1024*1024});
}
const expected=decode(fixture);
const expectedMuxed=decode(muxed);
assert(expected.length>1000 && expected.some(v=>v!==0),'fixture actually decodes to non-silent PCM');
const originalFetch=globalThis.fetch;
let requests:string[]=[]; let sent:any; let upload:Uint8Array|undefined; let fak=false;
const ytId='AbCdEf_1234';
const json=(value:unknown)=>Response.json(value);
globalThis.fetch=async(input:any,init?:RequestInit)=>{
  const url=String(input);requests.push(url);
  if(url.includes('/oembed')) return json({title:'اختبار صوت',author_name:'اختبار'});
  if(url.includes('/youtubei/v1/player')) {
    assert.equal(JSON.parse(String(init?.body)).videoId,ytId,'chosen video ID is preserved');
    if(fak) return new Response('',{status:403});
    return json({streamingData:{adaptiveFormats:[{itag:140,mimeType:'audio/mp4',url:'https://media.example.test/audio'}]}});
  }
  if(url.startsWith('https://yt-dl-api.faizankhichi.me/')) {
    const parsed=new URL(url);
    if(parsed.pathname==='/') return json({success:true,videoId:ytId,format:'mp3',downloadUrl:`https://yt-dl-api.faizankhichi.me/dl?v=${ytId}&f=mp3&k=dl&sig=fixture`});
    return new Response(muxed,{headers:{'content-type':'video/mp4','content-length':String(muxed.length)}});
  }
  if(url==='https://media.example.test/audio') return new Response(fixture,{headers:{'content-type':'audio/mpeg','content-length':String(fixture.length)}});
  if(url.includes('music.youtube.com/youtubei/v1/search')) return json({contents:[]});
  if(url.includes('youtube.com/youtubei/v1/search')) return json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[]}}}}});
  if(url.startsWith('https://api-v2.hearthis.at/search/')) return json([{id:'22',title:'مثال اختبار',duration:'210',downloadable:'1',download_url:'https://hearthis.app/test/download/',user:{username:'مثال'}}]);
  if(url==='https://hearthis.app/test/download/') {assert.equal(init?.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://cdn.hearthis.at/test.mp3'}});}
  if(url==='https://cdn.hearthis.at/test.mp3') {assert.equal(init?.redirect,'manual');return new Response(fixture,{headers:{'content-type':'audio/mpeg','content-length':String(fixture.length)}});}
  if(url.startsWith('https://api.telegram.org') && url.endsWith('/sendMessage')) {sent=JSON.parse(String(init?.body));return json({ok:true,result:{message_id:1}});}
  if(url.startsWith('https://api.telegram.org') && url.endsWith('/sendAudio')) {const form=init?.body as FormData; assert.equal(form.get('chat_id'),'-100'); const blob=form.get('audio') as File;assert.equal(blob.type,fak?'audio/mp4':'audio/mpeg');upload=new Uint8Array(await blob.arrayBuffer());return json({ok:true,result:{message_id:2}});}
  return new Response('',{status:404});
};
try {
  const bot:any=new TelegramBotManager('TEST:TOKEN');
  bot.answerCallbackQuery=async()=>({ok:true});bot.editMessageText=async()=>({ok:true});bot.deleteMessage=async()=>({ok:true});bot.getSongBotQuote=async()=>null;
  const select=async (text:string, prefix:string)=>{
    upload=undefined;sent=undefined;requests=[];
    await bot.handleYoutSongSearch('-100',text);
    const choice=sent.reply_markup.inline_keyboard.flat().find((b:any)=>b.text.startsWith(prefix));
    assert(choice,'expected choice exists');requests=[];
    await bot.handleCallbackQuery({id:'cb',data:choice.callback_data,from:{id:1,first_name:'test'},message:{message_id:1,chat:{id:-100,type:'channel'}}});
    assert(upload,'fixture upload captured');assert.deepEqual(decode(upload!),fak?expectedMuxed:expected,'captured upload decodes to identical PCM');
  };
  await select(`https://youtu.be/${ytId}`,'[يوتيوب]');
  assert(!requests.some(url=>/soundcloud|hearthis|saavn/i.test(url)),'YouTube choice never substitutes another source');
  await select('مثال اختبار','[hearthis.at]');
  assert(requests.includes('https://hearthis.app/test/download/'));
  assert(requests.includes('https://cdn.hearthis.at/test.mp3'));
  assert(!requests.some(url=>/youtube|soundcloud|saavn|\/search\//i.test(url)),'independent choice does not search for another recording');
  fak=true;await select(`https://youtu.be/${ytId}`,'[يوتيوب]');
  assert(requests.some(url=>url.startsWith('https://yt-dl-api.faizankhichi.me/dl?')));
  assert.throws(()=>execFileSync(ffmpeg,['-v','error','-i','pipe:0','-map','0:v:0','-f','null','-'],{input:upload!,stdio:['pipe','ignore','pipe']}),'video track was removed');
  console.log('Real FFmpeg PCM decoding of fixture preserved for mocked YouTube, FAK MP4 and hearthis Telegram uploads; no network or Telegram delivery was tested.');
} finally {globalThis.fetch=originalFetch;}
