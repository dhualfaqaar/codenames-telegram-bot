import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {readFile} from 'node:fs/promises';

const bundle=await build({entryPoints:['scripts/fixtures/study-runtime-worker.mjs'],bundle:true,write:false,platform:'browser',format:'esm',target:'es2022',external:['node:*'],logLevel:'silent'});
const common:ConstructorParameters<typeof Miniflare>[0]={modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-23',compatibilityFlags:['nodejs_compat'],durableObjects:{BOT_STATE:{className:'BotState',useSQLite:true}},durableObjectsPersist:false,assets:{directory:'./public',binding:'ASSETS',routerConfig:{invoke_user_worker_ahead_of_assets:true,has_user_worker:true}}};
for(const [label,bindings,enabled] of [['test',{DEPLOYMENT_ENV:'test'},true],['production',{},false],['test preview',{DEPLOYMENT_ENV:'test',PREVIEW_MODE:'true'},false]] as const){
 const mf=new Miniflare({...common,bindings});
 try{
  const page=await mf.dispatchFetch('https://example.test/who-knows');assert.equal(page.status,200);
  const html=await page.text();assert.equal(html.includes('window.__previewAvatarArt='),enabled,label);assert.equal(html.includes('who-knows-avatar-test/bundle.js'),enabled,label);
  const assets=['boy.glb','girl.glb','boy.webp','girl.webp','room-boy.webp','room-girl.webp','room-boy-wide.webp','room-girl-wide.webp','styles.css','bundle.js','engine.js','bvh-worker.js','THREE-LICENSE.txt','quality/view','quality/style.css','quality/app.js','quality/models/boy.glb','quality/models/girl.glb','quality/assets/room-boy-wide.webp','quality/assets/room-girl-wide.webp'];
  for(const name of assets){const response=await mf.dispatchFetch('https://example.test/assets/who-knows-avatar-test/'+name);assert.equal(response.status,enabled?200:404,`${label}: ${name}`);if(enabled){if(name==='quality/view')assert.match(response.headers.get('content-type')||'',/text\/html/);assert.match(response.headers.get('cache-control')||'',name==='quality/view'?/no-store/:/private, max-age=86400/);const bytes=new Uint8Array(await response.arrayBuffer());assert(bytes.length>100, name);if(name.endsWith('.glb'))assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'glTF');}}
  assert.equal((await mf.dispatchFetch('https://example.test/assets/who-knows-avatar-test/boy.glb',{method:'POST'})).status,404);
 }finally{await mf.dispose()}
}
assert.equal(await readFile('scripts/preview-avatar/bundle.js','utf8'),await readFile('public/assets/who-knows-avatar-test/bundle.js','utf8'),'checked-in bundle matches source build output');
assert.equal(await readFile('scripts/preview-avatar/engine.js','utf8'),await readFile('public/assets/who-knows-avatar-test/engine.js','utf8'),'renderer bundle matches preview');
assert.equal(await readFile('scripts/preview-avatar/bvh-worker.bundle.js','utf8'),await readFile('public/assets/who-knows-avatar-test/bvh-worker.js','utf8'),'fitting worker matches preview');
assert.equal(await readFile('scripts/preview-avatar/styles.css','utf8'),await readFile('public/assets/who-knows-avatar-test/styles.css','utf8'),'test CSS matches preview');
const license=await readFile('scripts/preview-avatar/THREE-LICENSE.txt','utf8');assert.match(license,/Garrett Johnson/);assert.match(license,/Arseny Kapoulkine/);assert.equal(license,await readFile('public/assets/who-knows-avatar-test/THREE-LICENSE.txt','utf8'),'bundled geometry acceleration license is distributed');
console.log('Test avatar: test-only UI and assets, production/preview isolation and model signatures passed.');

// Telegram's native back navigates inside the app before leaving the root.
// @ts-expect-error jsdom has no bundled declarations.
const {JSDOM}=await import('jsdom');
const dom=new JSDOM('<!doctype html><html><body><main><div id="app"></div></main></body></html>',{url:'https://example.test/who-knows',runScripts:'outside-only'});
try{
 const w:any=dom.window,app=w.document.getElementById('app');let handler=()=>{},visible=false,closed=0,home=0,back=0,drawerClosed=0;
 w.Telegram={WebApp:{initDataUnsafe:{user:{id:111111}},BackButton:{show(){visible=true},hide(){visible=false},onClick(fn:()=>void){handler=fn}},close(){closed++}}};
 w.__whoPreview={home(){home++;app.replaceChildren();w.document.body.className='home-screen'},clear(){app.replaceChildren();w.document.body.className=''},accountStats(){},api(){},stopPoll(){}};
 w.eval(await readFile('public/assets/who-knows-avatar-test/bundle.js','utf8'));assert.equal(visible,true,'Telegram back button is shown');
 const overlay=w.document.createElement('section');overlay.className='avatar-quality-overlay';w.document.body.append(overlay);handler();assert.equal(w.document.querySelector('.avatar-quality-overlay'),null,'Telegram back closes the experimental avatar');assert.equal(closed,0);
 app.innerHTML='<button class="back-link">رجوع</button>';app.querySelector('.back-link').onclick=()=>{back++};handler();assert.equal(back,1);assert.equal(closed,0);
 app.innerHTML='<section class="room-drawer"><button class="drawer-close">اغلاق</button></section>';app.querySelector('.drawer-close').onclick=()=>{drawerClosed++;app.querySelector('.room-drawer').hidden=true};handler();assert.equal(drawerClosed,1);assert.equal(closed,0);
 handler();assert.equal(home,1,'back from a room returns home');assert.equal(closed,0);handler();assert.equal(closed,1,'back from root returns to Telegram');
 await new Promise(resolve=>setTimeout(resolve,0));
}finally{dom.window.close()}
console.log('Test avatar: Telegram back navigates the drawer, game and home (mocked).');
