import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

// Entirely simulated: no real Telegram or Cloudflare deployment.
const bundle=await build({entryPoints:['scripts/fixtures/quiz-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent'});
const name='hshshshshhshshhhdhbot', token='123456:TEST_TOKEN_VALUE', expected='https://codenames-telegram-bot-test.m85-iraq.workers.dev';
const base={DEPLOYMENT_ENV:'test',WEBHOOK_URL:expected,WEBHOOK_SECRET:'mock-secret',OWNER_ID:'111',TELEGRAM_BOT_TOKEN:token};
const events:{method:string,body:any}[]=[]; let returnedName=name;
const outbound=async(req:Request)=>{
 const u=new URL(req.url); if(u.hostname!=='api.telegram.org') return new Response('',{status:404});
 const method=u.pathname.split('/').pop()!;let body:any={};
 try { if(req.headers.get('content-type')?.includes('json')) body=await req.json(); } catch {}
 events.push({method,body});
 if(method==='getMe') return Response.json({ok:true,result:{id:123456,is_bot:true,first_name:'Test',username:returnedName}});
 if(method==='getWebhookInfo') return Response.json({ok:true,result:{url:expected,allowed_updates:[]}});
 return Response.json({ok:true,result:{message_id:10}});
};
async function run(bindings:Record<string,string>, fn:(mf:Miniflare)=>Promise<void>) {
 const mf=new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{TEST_BOT:{className:'TestBotState',useSQLite:true}},bindings,outboundService:outbound});
 try {await fn(mf);} finally {await mf.dispose();}
}
const dispatch=(mf:Miniflare,body:any)=>mf.dispatchFetch('https://local.test/update',{method:'POST',body:JSON.stringify(body)});
try {
 console.log('Testing invalid configurations'); events.length=0;
 await run({...base,WEBHOOK_URL:'https://production.example'},async mf=>assert.equal((await mf.dispatchFetch('https://local.test/status')).status,503));
 assert.equal(events.length,0,'invalid test URL must not contact Telegram');
 await run({...base,OWNER_ID:''},async mf=>assert.equal((await mf.dispatchFetch('https://local.test/status')).status,503));
 assert.equal(events.length,0,'missing owner must not contact Telegram');
 returnedName='production_bot';
 await run(base,async mf=>assert.equal((await mf.dispatchFetch('https://local.test/status')).status,503));
 assert(events.every(e=>e.method==='getMe'),'wrong token cannot modify Telegram webhook or commands');
 console.log('Testing owner access'); returnedName=name; events.length=0;
 await run(base,async mf=>{
   const user=(id:number)=>({id,first_name:'Test',is_bot:false});
   const update=(id:number,uid:number)=>({update_id:id,message:{message_id:id,date:1,from:user(uid),chat:{id:uid,type:'private'},text:'/version'}});
   console.log('Testing non-owner'); assert.equal((await dispatch(mf,update(1,222))).status,200);
   assert(!events.some(e=>e.method==='sendMessage'),'unknown user ignored');
   assert.equal((await dispatch(mf,{update_id:2,channel_post:{message_id:2,date:1,chat:{id:-100,type:'channel'},text:'/version'}})).status,200);
   assert(!events.some(e=>e.method==='sendMessage'),'unverifiable channel sender ignored');
   await mf.dispatchFetch('https://local.test/setup');
   const guestStart={update_id:4,message:{message_id:4,date:1,from:user(222),chat:{id:222,type:'private'},text:'/start wkp_ABCDEFGHJKLMNPQR'}};
   assert.equal((await dispatch(mf,guestStart)).status,200);
   assert(events.some(e=>e.method==='sendMessage' && String(e.body.chat_id)==='222' && e.body.reply_markup?.inline_keyboard?.[0]?.[0]?.web_app?.url?.includes('profile=ABCDEFGHJKLMNPQR')),'shared invitation reaches guest');
   events.length=0;
   console.log('Testing native invitations');
   let seq=20;
   const nativeCallback=async(uid:number,data:string)=>dispatch(mf,{update_id:seq++,callback_query:{id:'native-'+seq,from:user(uid),data,message:{message_id:seq,date:1,chat:{id:uid,type:'private'}}}});
   const nativeText=async(uid:number,text:string)=>dispatch(mf,{update_id:seq++,message:{message_id:seq,date:1,from:user(uid),chat:{id:uid,type:'private'},text}});
   const lastNative=(uid:number)=>events.filter(e=>(e.method==='sendMessage'||e.method==='editMessageText') && String(e.body.chat_id)===String(uid)).at(-1)?.body;
   const button=(uid:number,op:string)=>lastNative(uid).reply_markup.inline_keyboard.flat().find((b:any)=>b.callback_data?.includes(':'+op+':')).callback_data;
   await nativeCallback(111,'hub:g:who_knows');await nativeCallback(111,button(111,'mode'));const ten=lastNative(111).reply_markup.inline_keyboard.flat().find((b:any)=>b.callback_data?.endsWith(':count:10')).callback_data;await nativeCallback(111,ten);await nativeText(111,'صاحب الغرفة');
   const invitation=lastNative(111).reply_markup.inline_keyboard.flat().find((b:any)=>b.url)?.url;
   const code=/wknd_([A-Z2-9]{16})/.exec(decodeURIComponent(invitation))?.[1];assert(code,'native room link');
   await nativeText(222,'/start wknd_'+code);await nativeText(222,'الضيف');
   assert(lastNative(222).text.includes('الجولة 1/10'),'guest can join native room');
   // Publish a real profile through the Telegram UI; follow its direct link as
   // a different user without relying on inline mode.
   const pressNative=async(uid:number,op:string,arg?:string|number)=>{const suffix=arg===undefined?`:${op}`:`:${op}:${arg}`;const item=lastNative(uid).reply_markup.inline_keyboard.flat().find((b:any)=>b.callback_data?.endsWith(suffix));assert(item,`missing ${op} on ${lastNative(uid).text}`);await nativeCallback(uid,item.callback_data)};
   await nativeCallback(111,'hub:g:who_knows');await pressNative(111,'settings');await pressNative(111,'mine');await pressNative(111,'new');await nativeText(111,'كرار');
   for(let n=0;n<10;n++)await pressNative(111,'pick',0);
   await pressNative(111,'publish');const ready=lastNative(111);assert(ready.text.includes('ملف <b>كرار</b> صار جاهز'));
   const direct=ready.reply_markup.inline_keyboard.flat().find((b:any)=>b.url?.startsWith('https://t.me/share/url?'));assert(direct,'direct sharing does not depend on inline mode');
   const link=new URL(direct.url).searchParams.get('url');assert(link);const target=new URL(link);assert.equal(target.hostname,'t.me');assert.equal(target.pathname,'/'+name);const start=target.searchParams.get('start');assert.match(start||'',/^wknp_[A-Z2-9]{16}$/);assert(ready.text.includes(link));
   await nativeText(444,'/start '+start);assert(lastNative(444).text.includes('كرار'));await nativeText(444,'صديق');
   for(let n=0;n<10;n++)await pressNative(444,'answer',0);await pressNative(444,'submit');assert(lastNative(444).text.includes('نتيجتك 10/10'));assert(!lastNative(444).text.includes('جوابك الصحيح'));
   await nativeCallback(111,'hub:g:who_knows');await pressNative(111,'settings');await pressNative(111,'statslist');await pressNative(111,'statistics',0);assert(lastNative(111).text.includes('صديق'));
   // Guessing an ID of a different game must not turn it into a profile.
   await nativeText(555,'/start wknp_'+code);assert(lastNative(555).text.includes('مو موجود'));
   events.length=0;await nativeText(333,'/version');assert(!events.some(e=>e.method==='sendMessage'),'uninvited guests remain blocked');
   events.length=0;
   console.log('Testing owner'); assert.equal((await dispatch(mf,{update_id:3,callback_query:{id:'owner-callback',from:user(111),data:'svc:musicid',message:{message_id:3,date:1,chat:{id:111,type:'private'}}}})).status,200);
   assert(events.some(e=>e.method==='answerCallbackQuery' && e.body.callback_query_id==='owner-callback'),'owner can use test bot');
   assert(!events.some(e=>e.method==='sendMessage' && String(e.body.chat_id)==='222'));
 });
 console.log('Isolated test bot: URL, identity, missing secrets, private owner mode, invitation-only guests and wrong-token fail-closed passed (mocked).');
} finally {returnedName=name;}
