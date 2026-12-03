// Single real API request and signed file, GitHub runner only; no Telegram.
// Never log signed URLs, metadata, audio or response bodies.
import {execFileSync} from 'node:child_process';
import {writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {extractMp4Audio} from '../src/services/mp4Audio';
import {youtAudioFormat} from '../src/services/youtAudioValidation';

const result:Record<string,unknown>={api:'not-tested',file:'not-tested'};
const id='vcXaYHW84vs';
const ua='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';
const api=new URL('https://yt-dl-api.faizankhichi.me/');
api.searchParams.set('url',`https://www.youtube.com/watch?v=${id}`);
api.searchParams.set('format','mp3');api.searchParams.set('quality','128');
const dir=mkdtempSync(join(tmpdir(),'fak-audio-'));
try {
  const res=await fetch(api,{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{'User-Agent':ua,Accept:'application/json'}});result.api=res.status;
  if(!res.ok) throw new Error('API failure');
  const data:any=await res.json();
  if(!data.success||data.videoId!==id||data.format!=='mp3') throw new Error('incorrect metadata');
  const url=new URL(data.downloadUrl);
  if(url.origin!==api.origin||url.pathname!=='/dl'||url.searchParams.get('v')!==id||url.searchParams.get('f')!=='mp3'||url.searchParams.get('k')!=='dl') throw new Error('bad URL');
  const file=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(35000),headers:{'User-Agent':ua}});result.file=file.status;
  result.contentType=(file.headers.get('content-type')||'').slice(0,40);
  result.declared=file.headers.get('content-length')||'unknown';
  if(!file.ok||!file.body) throw new Error('file failure');
  const reader=file.body.getReader(),parts:Uint8Array[]=[];let size=0;
  while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>49*1024*1024){await reader.cancel();throw new Error('oversized');}parts.push(part.value);}
  const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  result.size=size;result.format=youtAudioFormat(bytes)||'other';
  const input=join(dir,'input');writeFileSync(input,bytes);
  const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg';
  const hash=(path:string)=>String(execFileSync(ffmpeg,['-v','error','-xerror','-i',path,'-map','0:a:0','-c:a','pcm_s16le','-f','hash','-hash','sha256','-'],{timeout:60000})).trim();
  try {const reference=hash(input);result.decode='ok';const out=extractMp4Audio(bytes);result.extract=out?'ok':'unsupported';if(out){const dest=join(dir,'out.m4a');writeFileSync(dest,out);try{result.audioMatches=hash(dest)===reference;}catch{result.audioMatches='decode-error';}}} catch (e:any) {result.decode='error';result.decodeCode=String(e.code||e.status||'unknown').slice(0,30);}
} catch(error:any) {result.error=String(error?.message||'error').replace(/https?:\/\/\S+/g,'url').replace(/\s+/g,' ').slice(0,80);}
finally {rmSync(dir,{recursive:true,force:true});}
console.log(Object.entries(result).map(([k,v])=>`${k}=${v}`).join(','));
