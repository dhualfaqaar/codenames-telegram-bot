// Local-only experimental preview. It never changes the bot or its assets.
import {createServer} from 'node:http';
import {readFile,access} from 'node:fs/promises';
import {build} from 'esbuild';
const paths=Object.fromEntries(['boy','girl'].map(name=>[name,process.env.AVATAR_MODEL_DIR?`${process.env.AVATAR_MODEL_DIR}/${name}-face-preserved.glb`:`public/assets/who-knows-avatar-test/quality/models/${name}.glb`]));
for(const name of ['boy','girl'])try{await access(paths[name])}catch{throw new Error(`Missing model ${paths[name]}`)}
const bundle=(await build({entryPoints:['scripts/preview-avatar-quality/app.js'],bundle:true,write:false,format:'iife',platform:'browser'})).outputFiles[0].contents;
const routes={'/':['scripts/preview-avatar-quality/index.html','text/html; charset=utf-8'],'/style.css':['scripts/preview-avatar-quality/style.css','text/css; charset=utf-8'],'/models/boy.glb':[paths.boy,'model/gltf-binary'],'/models/girl.glb':[paths.girl,'model/gltf-binary']};
for(const gender of ['boy','girl'])for(const suffix of ['','-wide'])routes[`/assets/room-${gender}${suffix}.webp`]=[`public/assets/who-knows-avatar-test/room-${gender}${suffix}.webp`,'image/webp'];
const port=Number(process.env.PORT||4177);
createServer(async(req,res)=>{try{const path=new URL(req.url,'http://preview').pathname;if(path==='/app.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(bundle)}const route=routes[path];if(!route){res.writeHead(404);return res.end('Not found')}const data=await readFile(route[0]);res.writeHead(200,{'Content-Type':route[1],'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(data)}catch(error){console.error(error);res.writeHead(500);res.end('Preview error')}}).listen(port,'0.0.0.0',()=>console.log(`Experimental avatar preview listening on ${port}`));
