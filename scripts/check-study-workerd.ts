import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const bundle = await build({ entryPoints:['scripts/fixtures/study-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent' });
const disk = await mkdtemp(join(tmpdir(),'study-do-')); const token='123:TEST';
const options: ConstructorParameters<typeof Miniflare>[0] = { modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{BOT_STATE:{className:'BotState',useSQLite:true}},durableObjectsPersist:disk,assets:{directory:'./public',binding:'ASSETS',routerConfig:{invoke_user_worker_ahead_of_assets:true,has_user_worker:true}},bindings:{TELEGRAM_BOT_TOKEN:token,PREVIEW_MODE:'true'} };
let mf = new Miniflare(options);
function auth(id:number,name:string) {
 const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:name})});
 const check=[...params.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');
 const secret=createHmac('sha256','WebAppData').update(token).digest(); params.set('hash',createHmac('sha256',secret).update(check).digest('hex')); return `tma ${params}`;
}
async function request(authHeader:string, body?:unknown) {const res=await mf.dispatchFetch('https://example.test/api/study',{method:body?'POST':'GET',headers:{Authorization:authHeader,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}); return {status:res.status,data:await res.json() as any};}
try {
 const page=await mf.dispatchFetch('https://example.test/study'); assert.equal(page.status,200); const html = await page.text(); assert(html.includes('Study With Me'));
 assert.equal((await request('tma forged')).status,401);
 assert.equal((await request(auth(123456,'علي').replace('123456','123457'))).status,401);
 const a=auth(123456,'علي'),b=auth(123457,'سارة');
 const create=await request(a,{action:'create',name:'غرفتنا'}); assert.equal(create.status,200); const id=create.data.room.id;
 assert.equal((await request(b,{action:'join',roomId:id})).status,200);
 const notes='سطر\n'.repeat(800); assert.equal(notes.length,3200); assert.equal((await request(b,{action:'notesSave',text:notes})).status,200); assert.equal((await request(a)).data.user.notes,'');
 assert.equal((await request(b,{action:'start',minutes:1,breakMinutes:1,count:2,subject:'فيزياء'})).status,200);
 assert.equal((await request(a,{action:'pause',userId:'123457'})).status,409);
 await mf.dispose(); mf=new Miniflare(options);
 const restored=await request(b); assert.equal(restored.status,200); assert.equal(restored.data.room.id,id); assert.equal(restored.data.user.session.subject,'فيزياء'); assert.equal(restored.data.user.notes, notes);
 assert(!JSON.stringify((await request(a)).data.room).includes('فيزياء'));
 console.log('Study Worker: HTML asset, Telegram signature, permission boundaries and SQLite DO restart passed (Telegram simulated).');
} finally {await mf.dispose();await rm(disk,{recursive:true,force:true});}
