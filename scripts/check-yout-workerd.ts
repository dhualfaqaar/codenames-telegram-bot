import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const bundle = await build({entryPoints:['scripts/fixtures/quiz-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent'});
const disk=await mkdtemp(join(tmpdir(),'yout-workerd-'));
// Same official video as the reported failing selection; all network responses remain mocked.
const id='TR3Vdo5etCQ', events:any[]=[], audio=new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
const options:ConstructorParameters<typeof Miniflare>[0]={modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{TEST_BOT:{className:'TestBotState',useSQLite:true}},durableObjectsPersist:disk,bindings:{TELEGRAM_BOT_TOKEN:'123:TEST',OWNER_ID:'111'},outboundService:async(req:Request)=>{
 const url=new URL(req.url);
 if (url.hostname==='www.youtube.com' && url.pathname==='/oembed') return Response.json({title:'العنوان',author_name:'الفنان'});
 if (url.pathname==='/youtubei/v1/player') {
   const request:any=await req.json(); assert.equal(request.videoId,id);
   return Response.json({streamingData:{adaptiveFormats:[{itag:140,mimeType:'audio/mp4',url:'https://media.example/bad'},{itag:141,mimeType:'audio/mp4',url:'https://media.example/good'}]}});
 }
 if (url.hostname==='media.example' && url.pathname==='/bad') return new Response(audio as unknown as BodyInit,{status:206,headers:{'content-range':`bytes 0-${audio.length-1}/${audio.length*2}`}});
 if (url.hostname==='media.example' && url.pathname==='/good') return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mp4'}});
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
 console.log('Yout Worker SQLite DO: channel link, exact video, partial-stream recovery and multipart Telegram delivery passed (mocked).');
} finally {await mf.dispose();await rm(disk,{recursive:true,force:true});}
