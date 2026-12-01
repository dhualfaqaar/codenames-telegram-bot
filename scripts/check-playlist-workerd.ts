import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';import {join} from 'node:path';
const bundle=await build({entryPoints:['scripts/fixtures/playlist-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent'});
const disk=await mkdtemp(join(tmpdir(),'playlist-do-'));const sent:any[]=[];
const options:ConstructorParameters<typeof Miniflare>[0]={modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{TEST_BOT:{className:'TestBotState',useSQLite:true}},durableObjectsPersist:disk,bindings:{TELEGRAM_BOT_TOKEN:'123:TEST',OWNER_ID:'111111'},outboundService:async(req:Request)=>{const name=new URL(req.url).pathname.split('/').pop();if(name==='sendAudio'){const data=await req.json();sent.push(data);return Response.json({ok:true,result:{message_id:sent.length}})}if(name==='getMe')return Response.json({ok:true,result:{id:123,is_bot:true,first_name:'Bot',username:'test_bot'}});return Response.json({ok:true,result:{message_id:7}})}};
let mf=new Miniflare(options);const get=async(path:string)=>(await mf.dispatchFetch('https://local.test'+path)).json() as Promise<any>;
try{const initial=await get('/setup-playlist');assert.equal(sent.length,1);assert.equal(sent[0].audio,'track-A');assert(initial.alarm>Date.now());await mf.dispose();mf=new Miniflare(options);const before=await get('/playlist-snapshot');assert.equal(before.runs[0].index,1);
 const end=Date.now()+12000;while(sent.length<2&&Date.now()<end)await new Promise(r=>setTimeout(r,200));assert.equal(sent.length,2);assert.equal(sent[1].audio,'track-B');await mf.dispose();mf=new Miniflare(options);const after=await get('/playlist-snapshot');assert.equal(after.runs.length,0);console.log('Playlist SQLite DO alarm and restart: ordered delivery passed (Telegram mocked).');
}finally{await mf.dispose();await rm(disk,{recursive:true,force:true});}
