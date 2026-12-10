// Copy the UI and bundle its code; model binaries are deliberately checked in
// separately so a clean Cloudflare build doesn't need the original uploads.
import {copyFile,access,mkdir} from 'node:fs/promises';
import {build} from 'esbuild';
const dir='public/assets/who-knows-avatar-test/quality';
await mkdir(dir,{recursive:true});
for(const name of ['index.html','style.css'])await copyFile(`scripts/preview-avatar-quality/${name}`,`${dir}/${name}`);
await build({entryPoints:['scripts/preview-avatar-quality/app.js'],bundle:true,minify:true,format:'iife',platform:'browser',outfile:`${dir}/app.js`});
for(const name of ['boy','girl']){
 await access(`${dir}/models/${name}.glb`);
 for(const suffix of ['','-wide'])await copyFile(`public/assets/who-knows-avatar-test/room-${name}${suffix}.webp`,`${dir}/assets/room-${name}${suffix}.webp`);
}
