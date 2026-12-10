import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const bundle=await build({entryPoints:['scripts/fixtures/study-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent'});
const disk=await mkdtemp(join(tmpdir(),'wk-do-')),token='123:TEST';
const options:ConstructorParameters<typeof Miniflare>[0]={modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{BOT_STATE:{className:'BotState',useSQLite:true}},durableObjectsPersist:disk,assets:{directory:'./public',binding:'ASSETS',routerConfig:{invoke_user_worker_ahead_of_assets:true,has_user_worker:true}},bindings:{TELEGRAM_BOT_TOKEN:token,PREVIEW_MODE:'true'}};
let mf=new Miniflare(options);
function auth(id:number){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'ignored name'})});const check=[...p.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');const secret=createHmac('sha256','WebAppData').update(token).digest();p.set('hash',createHmac('sha256',secret).update(check).digest('hex'));return `tma ${p}`;}
async function req(header:string,kind:string,action:string,body:any={}){const r=await mf.dispatchFetch('https://example.test/api/who-knows',{method:'POST',headers:{Authorization:header,'Content-Type':'application/json'},body:JSON.stringify({kind,action,body})});return {status:r.status,data:await r.json() as any};}
try{
 const testAssets=new Miniflare({...options,durableObjectsPersist:false,bindings:{TELEGRAM_BOT_TOKEN:token,DEPLOYMENT_ENV:'test'}});try{const check=await testAssets.dispatchFetch('https://example.test/__test/who-knows-background');const report=await check.json() as any;assert.equal(report.ok,true);assert.equal(report.webp,true);assert.equal(report.status,200);assert.match(report.type,/^image\/webp/);assert(report.bytes>100000);}finally{await testAssets.dispose();}
 const page=await mf.dispatchFetch('https://example.test/who-knows');assert.equal(page.status,200);const pageText=await page.text();assert(pageText.includes('منو يعرف الثاني'));
 assert(pageText.includes('/assets/who-knows/memory-scrapbook.webp'));const bg=await mf.dispatchFetch('https://example.test/assets/who-knows/memory-scrapbook.webp');assert.equal(bg.status,200);assert.match(bg.headers.get('content-type')||'',/^image\/webp/);const bytes=new Uint8Array(await bg.arrayBuffer());assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'RIFF');assert.equal(new TextDecoder().decode(bytes.slice(8,12)),'WEBP');
 assert.equal((await req('tma forged','profile','questions')).status,401);
 const a=auth(123456),b=auth(123457),q=await req(a,'profile','questions');assert(q.data.questions.length>=30);
 const answers=q.data.questions.slice(0,10).map((x:any,i:number)=>({question:x.id,choice:i%6}));
 assert.equal((await req(a,'profile','saveDraft',{name:'أحمد',title:'اختبار',theme:'blue',answers})).status,200);
 const pub=await req(a,'profile','publish');const id=pub.data.profile.id;
 const read=await req(b,'profile','view',{id});assert.equal(read.status,200);assert(!JSON.stringify(read.data).includes('"choice"'));
 assert.equal((await req(b,'profile','stats',{id})).status,404);assert.equal((await req(b,'profile','ownerDetails',{id})).status,404);assert.equal((await req(a,'profile','ownerDetails',{id})).data.profile.items.length,10);
 assert.equal((await req(b,'profile','submit',{id,name:'علي',answers})).data.score,10);
 const create=await req(a,'duel','create',{name:'أحمد',mode:'direct'}),room=create.data.room.id;
 assert.equal((await req(b,'duel','join',{name:'علي',id:room})).status,200);
 await req(a,'profile','accountName',{name:'أحمد'});await req(b,'profile','accountName',{name:'علي'});
 for(const mode of ['personal','rank','truth'])assert.equal((await req(a,'challenge','prepare',{mode,method:'auto',count:1})).status,400,'initial setup is required even via the signed API');
 for(const item of answers)assert.equal((await req(a,'challenge','save',{mode:'personal',id:item.question,value:item.choice})).status,200);
 const library=await req(a,'challenge','library',{mode:'personal'});const draft=await req(a,'challenge','prepare',{mode:'personal',method:'manual',ids:answers.slice(0,3).map((x:any)=>x.question)});assert.equal(draft.data.items.length,library.data.items.slice(0,3).length);const snapshot=await req(a,'challenge','create',{token:draft.data.token});const challengeId=snapshot.data.id;assert(challengeId);
 const preview=await req(b,'challenge','view',{id:challengeId});assert.equal(preview.data.challenge.questions.length,3);assert(!JSON.stringify(preview.data).includes('answer'));
 assert.equal((await req(a,'challenge','saveCustom',{mode:'personal',text:'سؤال من عندي',choices:['صح','غلط ١','غلط ٢','غلط ٣']})).status,200);
 assert.equal((await req(a,'duel','saveSetup',{mode:'rank',index:0,value:[3,2,1,0]})).status,200);
 assert.equal((await req(a,'duel','saveSetup',{mode:'truth',value:{statements:['الأول','الثاني','الثالث'],lie:1}})).status,200);
 assert.equal((await req(b,'duel','setup',{mode:'truth'})).data.saved,null);
 await mf.dispose();mf=new Miniflare(options);
 assert((await req(a,'challenge','library',{mode:'personal'})).data.items.some((x:any)=>x.text==='سؤال من عندي'),'custom data survives SQLite restart');
 assert.deepEqual((await req(a,'duel','setup',{mode:'rank'})).data.questions[0].saved,[3,2,1,0]);assert.equal((await req(a,'duel','setup',{mode:'truth'})).data.saved.lie,1);
 assert.equal((await req(a,'profile','stats',{id})).data.count,1);assert.equal((await req(b,'challenge','submit',{id:challengeId,answers:[0,0,0]})).data.score,1);const history=await req(a,'challenge','history');assert.equal(history.data.results.length,1);assert.equal(history.data.results[0].mistakes.length,2);assert.equal((await req(auth(123459),'challenge','history')).data.results.length,0);
 assert.equal((await req(a,'duel','view',{id:room})).data.room.phase,'own');
 assert.equal((await req('tma forged','duel','view',{id:room})).status,401);
 await mf.dispose(); mf=new Miniflare({...options,bindings:{TELEGRAM_BOT_TOKEN:token,PREVIEW_MODE:'true',DEPLOYMENT_ENV:'test',OWNER_ID:'123456'}});
 const c=auth(123458);assert.equal((await req(c,'profile','account')).status,403,'uninvited guest cannot use accounts');assert.equal((await req(c,'profile','accountName',{name:'x'})).status,403);assert.notEqual((await req(c,'duel','invite',{id:'ABCDEFGHJKLMNPQR'})).status,200);assert.equal((await req(c,'profile','accountName',{name:'x'})).status,403);assert.equal((await req(c,'profile','view',{id})).status,200);assert.equal((await req(c,'profile','accountName',{name:'صديق'})).status,200);assert.equal((await req(c,'profile','account')).data.account.name,'صديق');assert.equal((await req(c,'profile','mine')).status,403);assert.equal((await req(c,'challenge','library',{mode:'personal'})).status,403);assert.equal((await req(c,'challenge','history')).status,403);assert.equal((await req(c,'challenge','saveCustom',{mode:'personal',text:'x',choices:['a','b','c','d']})).status,403);assert.equal((await req(c,'challenge','prepare',{mode:'personal',method:'auto',count:1})).status,403);assert.equal((await req(c,'challenge','create',{token:draft.data.token})).status,403);assert.equal((await req(c,'challenge','view',{id:challengeId})).status,200);assert.equal((await req(c,'profile','ensureAccountProfile')).status,403);assert.equal((await req(c,'duel','setup',{mode:'truth'})).status,403);assert.equal((await req(c,'duel','saveSetup',{mode:'truth',value:{statements:['a','b','c'],lie:1}})).status,403);
 assert.equal((await req(b,'profile','questions')).data.guestOnly,true,'invited guests receive restricted UI');
 assert.equal((await req(b,'profile','mine')).status,403,'guest cannot list personal profiles');
 assert.equal((await req(b,'duel','create',{name:'غير',mode:'direct'})).status,403,'guest cannot create games');
 assert.equal((await req(b,'profile','view',{id})).status,200,'invited guest can view the shared profile');
 assert.equal((await req(b,'profile','stats',{id})).status,403,'guest cannot view statistics');assert.equal((await req(b,'profile','ownerDetails',{id})).status,403,'guest cannot view answers');
 assert.equal((await req(a,'profile','questions')).status,200,'test owner remains permitted');
 console.log('Who-knows Worker: asset, signed Telegram identity, secrecy, owner stats, rooms and SQLite restart passed (simulated Telegram).');
}finally{await mf.dispose();await rm(disk,{recursive:true,force:true})}
