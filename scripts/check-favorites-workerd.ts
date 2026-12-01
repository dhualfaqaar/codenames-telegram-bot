import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const bundle=await build({entryPoints:['scripts/fixtures/quiz-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent'});
const disk=await mkdtemp(join(tmpdir(),'favorites-do-')); const calls:any[]=[];
const options:ConstructorParameters<typeof Miniflare>[0]={modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{TEST_BOT:{className:'TestBotState',useSQLite:true}},durableObjectsPersist:disk,bindings:{TELEGRAM_BOT_TOKEN:'123:TEST',OWNER_ID:'111'},outboundService:async(req:Request)=>{
 const method=new URL(req.url).pathname.split('/').pop(); const body=await req.json().catch(()=>({}));calls.push({method,body});
 if(method==='getMe')return Response.json({ok:true,result:{id:123,is_bot:true,first_name:'Bot',username:'test_bot'}});
 if(method==='getChatMember')return Response.json({ok:true,result:{status:'member'}});
 return Response.json({ok:true,result:{message_id:7}});
}};
let mf=new Miniflare(options);
const get=async(path:string)=>await (await mf.dispatchFetch(`https://local.test${path}`)).json() as any;
let updateId=1000;
const webhook=async(user:number,section:string)=>{ const r=await mf.dispatchFetch('https://local.test/',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({update_id:updateId++,callback_query:{id:'webhook-callback',data:`hub:${section}`,from:{id:user,first_name:'مستخدم'},message:{message_id:7,chat:{id:user,type:'private'}}}})}); assert.equal(r.status,200); };
try{
 await get('/favorites-setup-old');await mf.dispose();mf=new Miniflare(options);
 let state=await get('/favorites-snapshot');assert.equal(state.first.name,'قديم');assert.equal(state.first.favoriteGames,undefined);assert.equal(state.reminder.title,'دراسة');
 await webhook(111,'favadd:m_love');
 await webhook(111,'favadd:i_chess');
 await webhook(111,'favadd:m_dignity');
 await webhook(222,'favadd:g_rps');
 assert(calls.some(x=>x.method==='answerCallbackQuery' && /انضافت/.test(x.body.text)));
 await mf.dispose();mf=new Miniflare(options);
 state=await get('/favorites-snapshot');assert.deepEqual(state.first.favoriteGames,['m_love','i_chess','m_dignity']);assert.deepEqual(state.second.favoriteGames,['g_rps']);assert.equal(state.reminder.title,'دراسة');
 await webhook(111,'favdel:m_love');await mf.dispose();mf=new Miniflare(options);
 state=await get('/favorites-snapshot');assert.deepEqual(state.first.favoriteGames,['i_chess','m_dignity']);assert.deepEqual(state.second.favoriteGames,['g_rps']);assert.equal(state.reminder.title,'دراسة');
 console.log('Favorites SQLite DO: old-state migration, persisted add/remove, owner isolation, saved reminders and restart passed (Telegram mocked).');
}finally{await mf.dispose();await rm(disk,{recursive:true,force:true});}
