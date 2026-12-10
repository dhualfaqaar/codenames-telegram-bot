import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {createHmac} from 'node:crypto';
const compiled=await build({entryPoints:['scripts/fixtures/study-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent'});
const token='123456:TEST_TOKEN_VALUE',events:any[]=[];
const opts:ConstructorParameters<typeof Miniflare>[0]={modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{BOT_STATE:{className:'BotState',useSQLite:true}},durableObjectsPersist:false,assets:{directory:'./public',binding:'ASSETS',routerConfig:{invoke_user_worker_ahead_of_assets:true,has_user_worker:true}},bindings:{TELEGRAM_BOT_TOKEN:token,OWNER_ID:'999999'},outboundService:async(req:Request)=>{const method=new URL(req.url).pathname.split('/').pop();let body:any={};try{if(req.method==='POST')body=await req.json()}catch{}events.push({method,body});return Response.json({ok:true,result:{message_id:1,id:123456,is_bot:true,username:'hshshshshhshshhhdhbot'}})}};
function auth(id:number,username='friend_user'){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'صديق',last_name:'تجربة',username})});const check=[...p.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');const key=createHmac('sha256','WebAppData').update(token).digest();p.set('hash',createHmac('sha256',key).update(check).digest('hex'));return 'tma '+p}
let mf=new Miniflare(opts);
async function send(header:string,body:unknown){const r=await mf.dispatchFetch('https://local.test/api/who-knows',{method:'POST',headers:{Authorization:header,'Content-Type':'application/json'},body:JSON.stringify({kind:'support',action:'send',body})});return {status:r.status,data:await r.json() as any}}
try{
 assert.equal((await send('tma forged',{message:'test'})).status,401);
 assert.equal((await send(auth(123457),{message:' '.repeat(3)})).status,400);
 assert.equal((await send(auth(123457),{message:'x'.repeat(1201)})).status,400);
 const [a,b]=await Promise.all([send(auth(123457),{message:'رسالة * <tag>',id:'999',username:'spoofed'}),send(auth(123457),{message:'second'})]);
 assert.deepEqual([a.status,b.status].sort(),[200,429]);const messages=events.filter(e=>e.method==='sendMessage');assert.equal(messages.length,1);assert.equal(String(messages[0].body.chat_id),'8885518661');assert.match(messages[0].body.text,/صديق تجربة/);assert.match(messages[0].body.text,/@friend_user/);assert(!messages[0].body.text.includes('spoofed'));assert.equal(messages[0].body.parse_mode,undefined);
 await mf.dispose();events.length=0;mf=new Miniflare({...opts,bindings:{TELEGRAM_BOT_TOKEN:token,PREVIEW_MODE:'true'}});
 const demo=await send(auth(123458),{message:'مرحبا'});assert.equal(demo.status,200);assert.equal(demo.data.demo,true);assert.equal(demo.data.delivered,false);assert.equal(events.filter(e=>e.method==='sendMessage').length,0);
 await mf.dispose();events.length=0;mf=new Miniflare({...opts,bindings:{TELEGRAM_BOT_TOKEN:token,DEPLOYMENT_ENV:'test',OWNER_ID:'999999',WEBHOOK_SECRET:'secret',WEBHOOK_URL:'https://codenames-telegram-bot-test.m85-iraq.workers.dev'}});
 const test=await send(auth(123459),{message:'مرحبا'});assert.equal(test.data.demo,true);assert.equal(test.data.delivered,false);assert.equal(events.filter(e=>e.method==='sendMessage').length,0,'test must never send to the main owner');
 console.log('Support: signed identity, fixed owner-only recipient, plain text, validation, rate limit and non-sending preview passed (Telegram mocked).');
}finally{await mf.dispose()}
