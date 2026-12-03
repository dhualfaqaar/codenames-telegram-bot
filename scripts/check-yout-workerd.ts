import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractMp4Audio } from '../src/services/mp4Audio';
const bundle = await build({entryPoints:['scripts/fixtures/quiz-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent'});
const disk=await mkdtemp(join(tmpdir(),'yout-workerd-'));
// Same official video as the reported failing selection; all network responses remain mocked.
const id='TR3Vdo5etCQ', events:any[]=[], audio=new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
let fallback=false, redirectFile=false, fakMuxed=false, retry503=false, retryCalls=0, knightMode=false, scFailure=false, scPlaylistRejection=false, scMetadataCalls=0;
const mp3=new Uint8Array(readFileSync('scripts/fixtures/yout-tone.mp3'));
const muxed=new Uint8Array(readFileSync('scripts/fixtures/yout-muxed.mp4'));
const extracted=extractMp4Audio(muxed);assert(extracted);
const options:ConstructorParameters<typeof Miniflare>[0]={modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{TEST_BOT:{className:'TestBotState',useSQLite:true}},durableObjectsPersist:disk,bindings:{TELEGRAM_BOT_TOKEN:'123:TEST',OWNER_ID:'111'},outboundService:async(req:Request)=>{
 const url=new URL(req.url);
 if (url.hostname==='music.youtube.com' && url.pathname==='/youtubei/v1/search') return Response.json({contents:[{musicResponsiveListItemRenderer:{playlistItemData:{videoId:id},flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'No Doubt Dont Speak'}]}}}]}}]});
 if (url.hostname==='www.youtube.com' && url.pathname==='/youtubei/v1/search') return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:[]}}}}});
 if (url.hostname==='w.soundcloud.com') return new Response('{"client_id":"abcdefghijklmnopqrstuvwxyz123456"}');
 if (url.hostname==='api-v2.soundcloud.com' && url.pathname==='/tracks/293') return Response.json({id:293});
 if (url.hostname==='api-v2.soundcloud.com' && url.pathname==='/search/tracks') return Response.json({collection:[{id:999,title:'No Doubt Dont Speak',policy:'ALLOW',duration:210000,user:{username:'Uploader'},media:{transcodings:[{url:'https://api-v2.soundcloud.com/media/test',format:{protocol:'progressive',mime_type:'audio/mpeg'}}]}}]});
 if (url.hostname==='api-v2.soundcloud.com' && url.pathname==='/tracks/999' && scFailure) return new Response('',{status:403});
 if (url.hostname==='api-v2.soundcloud.com' && url.pathname==='/tracks/999' && scPlaylistRejection) return Response.json({id:999,policy:'ALLOW',media:{transcodings:[{url:'https://api-v2.soundcloud.com/media/hls',format:{protocol:'hls',mime_type:'audio/mpeg'}}]}});
 if (url.hostname==='api-v2.soundcloud.com' && url.pathname==='/media/hls' && scPlaylistRejection) {scMetadataCalls++;return Response.json({url:'https://attacker.example/path?token=private'});}
 if (url.hostname==='api-v2.soundcloud.com' && url.pathname==='/tracks/999') return Response.json({id:999,policy:'ALLOW',media:{transcodings:[{url:'https://api-v2.soundcloud.com/media/test',format:{protocol:'progressive',mime_type:'audio/mpeg'}}]}});
 if (url.hostname==='api-v2.soundcloud.com' && url.pathname==='/media/test') return Response.json({url:'https://cf-media.sndcdn.com/song.mp3'});
 if (url.hostname==='cf-media.sndcdn.com') return new Response(mp3 as unknown as BodyInit,{headers:{'content-type':'audio/mpeg'}});
 if (url.hostname==='www.youtube.com' && url.pathname==='/oembed') return Response.json({title:'العنوان',author_name:'الفنان'});
 if (url.pathname==='/youtubei/v1/player') {
   const request:any=await req.json(); assert.equal(request.videoId,id);
   if (fallback) return new Response('',{status:403});
   return Response.json({streamingData:{adaptiveFormats:[{itag:140,mimeType:'audio/mp4',url:'https://media.example/bad'},{itag:141,mimeType:'audio/mp4',url:'https://media.example/good'}]}});
 }
 if (url.hostname==='yt-dl-api.faizankhichi.me') {
   assert(fallback);
   if (url.pathname==='/') {
     assert.equal(url.searchParams.get('url'),`https://www.youtube.com/watch?v=${id}`);
     if (knightMode) return new Response('',{status:503});
     if (retry503 && ++retryCalls===1) return new Response('',{status:503});
     return Response.json({success:true,videoId:id,format:'mp3',downloadUrl:`https://yt-dl-api.faizankhichi.me/dl?v=${id}&f=mp3&k=dl&sig=example`});
   }
   if (url.pathname==='/dl') return redirectFile ? new Response(null,{status:302,headers:{location:'https://attacker.example/secret'}}) : new Response((fakMuxed?muxed:mp3) as unknown as BodyInit,{headers:{'content-type':fakMuxed?'video/mp4':'audio/mpeg','content-length':String(fakMuxed?muxed.length:mp3.length)}});
 }
 if (url.hostname==='knightbotapi.stream' && knightMode) {
   if (url.pathname==='/api/download/ytaudio') {
     assert.equal(url.searchParams.get('url'),`https://www.youtube.com/watch?v=${id}`);
     return Response.json({success:true,result:{url:`https://youtu.be/${id}`,download:'https://knightbotapi.stream/files/1234567890123.mp3'}});
   }
   if (url.pathname==='/files/1234567890123.mp3') return new Response(mp3 as unknown as BodyInit,{headers:{'content-type':'audio/mpeg','content-length':String(mp3.length)}});
 }
 if (url.hostname==='media.example' && url.pathname==='/bad') return new Response(audio as unknown as BodyInit,{status:206,headers:{'content-range':`bytes 0-${audio.length-1}/${audio.length*2}`}});
 if (url.hostname==='media.example' && url.pathname==='/good') return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
 if (url.hostname==='attacker.example') events.push({method:'unsafe-fetch'});
 if (url.hostname==='api.telegram.org') {
   const method=url.pathname.split('/').pop();
   if(method==='sendAudio') {const f=await req.formData();const file=f.get('audio') as File;events.push({method,chat:f.get('chat_id'),type:file.type,size:file.size,bytes:Array.from(new Uint8Array(await file.arrayBuffer()))});}
   else {const body=await req.json().catch(()=>({}));events.push({method,body});}
   if(method==='getMe')return Response.json({ok:true,result:{id:123,is_bot:true,first_name:'Bot',username:'test_bot'}});
   return Response.json({ok:true,result:{message_id:77}});
 }
 return new Response('',{status:404});
}};
const mf=new Miniflare(options);
try {
 const command=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1000,channel_post:{message_id:1,date:1,chat:{id:-1001234,type:'channel'},text:`يوت https://youtu.be/${id}`}})});
 assert.equal(command.status,200);
 const message=events.find(e=>e.method==='sendMessage' && e.body.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data?.startsWith('yts:'));
 assert(message, JSON.stringify(events)); const data=message.body.reply_markup.inline_keyboard[0][0].callback_data;
 const press=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1001,callback_query:{id:'press',data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert.equal(press.status,200);
 assert.deepEqual(events.filter(e=>e.method==='sendAudio'),[{method:'sendAudio',chat:'-1001234',type:'audio/mp4',size:audio.length,bytes:Array.from(audio)}]);
 assert(events.some(e=>e.method==='deleteMessage'));
 const requestDiagnostic = async (updateId:number, sender:number, type:string) => mf.dispatchFetch('https://local.test/update', {method:'POST', body:JSON.stringify({update_id:updateId,message:{message_id:updateId,date:1,from:{id:sender,first_name:'مستخدم',is_bot:false},chat:{id:sender,type},text:`/youttest https://youtu.be/${id}`}})});
 const before=events.length;
 assert.equal((await requestDiagnostic(1002,222,'private')).status,200);
 assert.equal((await requestDiagnostic(1003,111,'group')).status,200);
 assert(!events.slice(before).some(e=>e.body?.text?.includes('فحص يوت')),'diagnostic is private and owner-only');
 assert.equal((await requestDiagnostic(1004,111,'private')).status,200);
 const report=events.slice(before).find(e=>e.method==='sendMessage' && e.body?.text?.includes('فحص يوت'));
 assert(report && report.body.text.includes('native:') && report.body.text.includes('HTTP 200') && report.body.text.includes('audio candidates 2') && report.body.text.includes('ما يثبت نجاح الإرسال أو التشغيل'));
 assert.equal(events.filter(e=>e.method==='sendAudio').length,1,'diagnostic must not upload audio');
 fallback=true;
 const secondPress=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1005,callback_query:{id:'fallback-press',data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert.equal(secondPress.status,200);
 const uploads=events.filter(e=>e.method==='sendAudio');
 assert.equal(uploads.length,2,'fallback should upload one more audio');
 assert.deepEqual(uploads[1],{method:'sendAudio',chat:'-1001234',type:'audio/mpeg',size:mp3.length,bytes:Array.from(mp3)});
 redirectFile=true;
 const thirdPress=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1006,callback_query:{id:'redirect-press',data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert.equal(thirdPress.status,200);
 assert.equal(events.filter(e=>e.method==='sendAudio').length,2,'redirect response is not an audio file');
 assert(!events.some(e=>e.method==='unsafe-fetch'),'Worker must not follow a redirect to another host');
 const failureReport=events.find(e=>e.method==='sendMessage' && e.body.chat_id==='111' && e.body.text?.includes('فحص اختيارك الفاشل'));
 assert(failureReport, 'owner gets a private report after their failed group selection');
 assert(failureReport.body.text.includes(`YouTube ID: ${id}`) && failureReport.body.text.includes('fak-audio: no-audio'));
 assert(!failureReport.body.text.includes('-1001234') && !failureReport.body.text.includes('https://'));

 const textSearch=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1007,channel_post:{message_id:7,date:1,chat:{id:-1001234,type:'channel'},text:'يوت No Doubt Dont Speak'}})});
 assert.equal(textSearch.status,200);
 const sourceMessage=events.filter(e=>e.method==='sendMessage' && e.body.text?.includes('خيارات مستقلة')).at(-1);
 const sourceButton=sourceMessage?.body.reply_markup.inline_keyboard.flat().find((b:any)=>b.text.startsWith('[SoundCloud]'));
 assert(sourceButton, 'text search presents explicit SoundCloud choice');
 const alternativePress=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1008,callback_query:{id:'sc-press',data:sourceButton.callback_data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert.equal(alternativePress.status,200);
 const selectedUploads=events.filter(e=>e.method==='sendAudio');
 assert.equal(selectedUploads.length,3);
 assert.deepEqual(selectedUploads[2],{method:'sendAudio',chat:'-1001234',type:'audio/mpeg',size:mp3.length,bytes:Array.from(mp3)});
 scFailure=true;
 const scFailureStart=events.length;
 const failedSc=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1012,callback_query:{id:'sc-failure',data:sourceButton.callback_data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert.equal(failedSc.status,200);
 const scReport=events.slice(scFailureStart).find(e=>e.method==='sendMessage' && e.body.chat_id==='111' && e.body.text?.includes('فحص اختيارك الفاشل'));
 assert(scReport && scReport.body.text.includes('SoundCloud ID: 999') && scReport.body.text.includes('track HTTP 403'));
 assert(!scReport.body.text.includes('https://') && !scReport.body.text.includes('-1001234') && !scReport.body.text.includes('client_id'));
 assert.equal(events.filter(e=>e.method==='sendAudio').length,3,'diagnostics must not resend audio');
 const nonownerStart=events.length;
 await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1013,callback_query:{id:'sc-nonowner',data:sourceButton.callback_data,from:{id:222,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert(!events.slice(nonownerStart).some(e=>e.method==='sendMessage' && e.body.text?.includes('فحص اختيارك الفاشل')),'no report for other users');
 scFailure=false;scPlaylistRejection=true;
 const rejectedStart=events.length;
 await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1014,callback_query:{id:'sc-unsafe-link',data:sourceButton.callback_data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 const rejectedReport=events.slice(rejectedStart).find(e=>e.method==='sendMessage' && e.body.chat_id==='111' && e.body.text?.includes('فحص اختيارك الفاشل'));
 assert(rejectedReport && rejectedReport.body.text.includes('playlist URL rejected: other-host'));
 assert(!/https?:|attacker|private|client_id|-1001234/.test(rejectedReport.body.text));
 assert(!events.slice(rejectedStart).some(e=>e.method==='unsafe-fetch'));
 assert.equal(scMetadataCalls,1,'no duplicate request for same HLS entry');
 assert.equal(events.filter(e=>e.method==='sendAudio').length,3);
 scPlaylistRejection=false;
 redirectFile=false;fakMuxed=true;
 const muxedPress=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1009,callback_query:{id:'muxed-press',data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert.equal(muxedPress.status,200);
 const muxedUploads=events.filter(e=>e.method==='sendAudio');
 assert.equal(muxedUploads.length,4,'muxed fallback uploads only extracted audio');
 assert.deepEqual(muxedUploads[3],{method:'sendAudio',chat:'-1001234',type:'audio/mp4',size:extracted.length,bytes:Array.from(extracted)});
 // Simulate a transient 503 followed by a successful response for exactly the
 // same video. Outbound services and Telegram are mocks, not production proof.
 retry503=true; fakMuxed=false; retryCalls=0;
 const retryPress=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1010,callback_query:{id:'retry-press',data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert.equal(retryPress.status,200); assert.equal(retryCalls,2);
 const retryUploads=events.filter(e=>e.method==='sendAudio');
 assert.equal(retryUploads.length,5,'one successful upload after 503');
 assert.deepEqual(retryUploads[4],{method:'sendAudio',chat:'-1001234',type:'audio/mpeg',size:mp3.length,bytes:Array.from(mp3)});
 knightMode=true; retry503=false;
 const knightPress=await mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify({update_id:1011,callback_query:{id:'knight-press',data,from:{id:111,first_name:'مستخدم',is_bot:false},message:{message_id:77,date:1,chat:{id:-1001234,type:'channel'}}}})});
 assert.equal(knightPress.status,200);
 const knightUploads=events.filter(e=>e.method==='sendAudio');
 assert.equal(knightUploads.length,6,'Knight fallback sends exactly one audio');
 assert.deepEqual(knightUploads[5],{method:'sendAudio',chat:'-1001234',type:'audio/mpeg',size:mp3.length,bytes:Array.from(mp3)});
 console.log('Yout Worker SQLite DO: exact selections, 503 retry, Knight fallback and multipart Telegram delivery passed (mocked).');
} finally {await mf.dispose();await rm(disk,{recursive:true,force:true});}
