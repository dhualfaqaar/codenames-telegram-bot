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
  const assets=['boy.glb','girl.glb','boy.webp','girl.webp','room-boy.webp','room-girl.webp','styles.css','bundle.js'];
  for(const name of assets){const response=await mf.dispatchFetch('https://example.test/assets/who-knows-avatar-test/'+name);assert.equal(response.status,enabled?200:404,`${label}: ${name}`);if(enabled){assert.match(response.headers.get('cache-control')||'',/no-store/);const bytes=new Uint8Array(await response.arrayBuffer());assert(bytes.length>100, name);if(name.endsWith('.glb'))assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'glTF');}}
  assert.equal((await mf.dispatchFetch('https://example.test/assets/who-knows-avatar-test/boy.glb',{method:'POST'})).status,404);
 }finally{await mf.dispose()}
}
assert.equal(await readFile('scripts/preview-avatar/bundle.js','utf8'),await readFile('public/assets/who-knows-avatar-test/bundle.js','utf8'),'checked-in bundle matches source build output');
assert.equal(await readFile('scripts/preview-avatar/styles.css','utf8'),await readFile('public/assets/who-knows-avatar-test/styles.css','utf8'),'test CSS matches preview');
console.log('Test avatar: test-only UI and assets, production/preview isolation and model signatures passed.');
