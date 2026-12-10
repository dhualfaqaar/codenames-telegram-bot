import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {WhoKnowsProfiles, PROFILE_QUESTIONS, type ProfileStore} from '../src/services/whoKnowsProfiles';
import {WhoKnowsDuels} from '../src/services/whoKnowsDuels';
import {WhoKnowsChallenges} from '../src/services/whoKnowsChallenges';
// Separate in-memory demo: it never connects to a bot, Telegram, or real storage.
class Memory implements ProfileStore {
 data=new Map<string,unknown>();queue:Promise<unknown>=Promise.resolve();
 async get<T>(k:string){const x=this.data.get(k);return x===undefined?undefined:structuredClone(x) as T}
 async put(k:string,v:unknown){this.data.set(k,structuredClone(v))}
 async delete(k:string){return this.data.delete(k)}
 transaction<T>(f:(tx:Pick<ProfileStore,'get'|'put'>)=>Promise<T>){const p=this.queue.then(()=>f(this));this.queue=p.catch(()=>{});return p}
}
const store=new Memory(),profiles=new WhoKnowsProfiles(store),duels=new WhoKnowsDuels(store),challenges=new WhoKnowsChallenges(store);
// Embed the artwork in the preview page so proxies cannot block its asset request.
const previewBackground=(await readFile('public/assets/who-knows/memory-scrapbook.webp')).toString('base64');
const avatarCss=await readFile('scripts/preview-avatar/styles.css','utf8');
const avatarScript=await readFile('scripts/preview-avatar/bundle.js','utf8');
const previewBoy=(await readFile('scripts/preview-avatar/boy.webp')).toString('base64');
const previewGirl=(await readFile('scripts/preview-avatar/girl.webp')).toString('base64');
const previewRoomBoy=(await readFile('scripts/preview-avatar/room-boy.webp')).toString('base64');
const previewRoomGirl=(await readFile('scripts/preview-avatar/room-girl.webp')).toString('base64');
await profiles.handle({id:'333'},'accountName',{name:'ملف تجريبي'});
for(const q of PROFILE_QUESTIONS.slice(0,10))await challenges.handle({id:'333'},'save',{mode:'personal',id:q.id,value:0});
const prep:any=await challenges.handle({id:'333'},'prepare',{mode:'personal',method:'auto',count:5});const created:any=await challenges.handle({id:'333'},'create',{token:prep.data.token});const demoId=created.data.id;
// The preview proxy may consume Authorization. Carry the synthetic demo identity
// in the JSON envelope as well, without changing or bypassing the real API.
const stub=`<script>(()=>{const id=/^(111|222|333)$/.test(new URLSearchParams(location.search).get('preview_user')||'')?new URLSearchParams(location.search).get('preview_user'):'333';const realFetch=window.fetch.bind(window);window.fetch=(resource,options)=>{if(resource==='/api/who-knows'&&options?.body){try{options={...options,body:JSON.stringify({...JSON.parse(options.body),previewId:id})}}catch(_){}}return realFetch(resource,options)};window.Telegram={WebApp:{BackButton:{show(){},hide(){},onClick(callback){window.__testTelegramBack=callback}},initData:'preview-'+id,ready(){},expand(){},switchInlineQuery(){alert('المشاركة الفعلية تشتغل داخل تيليگرام فقط')},openTelegramLink(link){try{const raw=new URL(link);const target=new URL(raw.searchParams.get('url')||link);const start=target.searchParams.get('start')||'';const match=start.match(/^wkn?q_([A-Z2-9]{16})$/);if(match){window.open('/?challenge='+match[1]+'&preview_user=222','_blank');return}}catch(e){}alert('المشاركة الفعلية تشتغل داخل تيليگرام فقط')}}}})();</script>`;

http.createServer(async(req,res)=>{try{
 const path=new URL(req.url||'/', 'http://preview.local').pathname;
 if(req.method==='GET'&&(path==='/'||path==='/who-knows')){const html=(await readFile('public/who-knows-app.html','utf8')).replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>',stub).replace("url('/assets/who-knows/memory-scrapbook.webp')",`url('data:image/webp;base64,${previewBackground}')`).replace('</style></head>',`${avatarCss}</style></head>`).replace('})();</script></body></html>',()=>`window.__whoPreview={home,clear,accountStats,api,stopPoll,cancelPendingScreen,showError};})();</script><script>window.__previewAvatarArt={boy:'data:image/webp;base64,${previewBoy}',girl:'data:image/webp;base64,${previewGirl}',roomBoy:'data:image/webp;base64,${previewRoomBoy}',roomGirl:'data:image/webp;base64,${previewRoomGirl}',roomBoyWide:'/assets/who-knows-avatar-test/room-boy-wide.webp',roomGirlWide:'/assets/who-knows-avatar-test/room-girl-wide.webp'}</script><script>${avatarScript.replace(/<\/script/gi,'<\\/script')}</script></body></html>`);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(html);return;}
 if(req.method==='GET'&&['/assets/who-knows-avatar-test/room-boy-wide.webp','/assets/who-knows-avatar-test/room-girl-wide.webp'].includes(path)){const data=await readFile('public'+path);res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-store'});res.end(data);return;}
 if(req.method==='GET'&&/^\/assets\/who-knows-avatar-test\/quality\/(?:view|style\.css|app\.js|models\/(?:boy|girl)(?:-fast)?\.glb|assets\/room-(?:boy|girl)(?:-wide)?\.webp)$/.test(path)){const data=await readFile('public'+(path.endsWith('/view')?path+'.txt':path)),type=path.endsWith('/view')?'text/html; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':path.endsWith('.js')?'text/javascript; charset=utf-8':path.endsWith('.glb')?'model/gltf-binary':'image/webp';res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data);return;}
 if(req.method==='GET'&&path==='/assets/who-knows-avatar-test/bvh-worker.js'){const data=await readFile('scripts/preview-avatar/bvh-worker.bundle.js');res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});res.end(data);return;}
 if(req.method==='GET'&&path==='/assets/who-knows-avatar-test/engine.js'){const data=await readFile('scripts/preview-avatar/engine.js');res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});res.end(data);return;}
 if(req.method==='GET'&&(path==='/assets/who-knows-avatar-test/boy.glb'||path==='/assets/who-knows-avatar-test/girl.glb')){try{const data=await readFile(path==='/assets/who-knows-avatar-test/boy.glb'?'public/assets/who-knows-avatar-test/boy.glb':'public/assets/who-knows-avatar-test/girl.glb');res.writeHead(200,{'Content-Type':'model/gltf-binary','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data)}catch{res.writeHead(404).end('Model not uploaded')}return;}
 if(req.method==='GET'&&path==='/assets/who-knows/memory-scrapbook.webp'){const image=await readFile('public/assets/who-knows/memory-scrapbook.webp');res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'no-store'});res.end(image);return;}
 if(req.method==='POST'&&path==='/api/who-knows'){let raw='';for await(const x of req){raw+=x;if(raw.length>50000){res.writeHead(413,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({ok:false,error:'الطلب كبير؛ جرّب مرة ثانية.'}));return}}const body=JSON.parse(raw),auth=String(req.headers.authorization||''),id=/^(111|222|333)$/.test(String(body.previewId||''))?String(body.previewId):/^tma preview-(111|222|333)$/.exec(auth)?.[1];if(!id){res.writeHead(401,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({ok:false,error:'انتهت جلسة المعاينة، حدّث الصفحة.'}));return}const service=body.kind==='profile'?profiles:body.kind==='duel'?duels:body.kind==='challenge'?challenges:null;const result=body.kind==='support'&&body.action==='send'?{status:200,data:{ok:true,demo:true,delivered:false}}:service?await service.handle({id},String(body.action||''),body.body||{}):{status:400,data:{ok:false,error:'طلب غير معروف'}};res.writeHead(result.status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(result.data));return;}
 if(req.method==='GET'&&path==='/api/interactive/config'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({botUsername:'preview_bot'}));return;}
 res.writeHead(404).end('Not found');
 }catch(e){console.error(e);res.writeHead(500,{'Content-Type':'application/json'}).end(JSON.stringify({ok:false,error:'تعذّر تشغيل المعاينة'}));}}).listen(Number(process.env.PORT||4174),'0.0.0.0',()=>console.log(`Isolated who-knows preview ready on ${process.env.PORT||4174}`));
