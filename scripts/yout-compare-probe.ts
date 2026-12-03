// Isolated external network comparison. Never calls Telegram or logs URLs,
// response bodies, credentials or audio; GitHub's network is not Cloudflare.
import { execFileSync } from 'node:child_process';
import { youtAudioFormat } from '../src/services/youtAudioValidation';
const old = await import('../src/services/probeHistorical');
const current = await import('../src/services/probeCurrent');
const original = globalThis.fetch;
let telemetry: Array<{client:string,status:number|null,playability?:string,candidates?:number}> = [];
globalThis.fetch=async (input:any,init?:RequestInit)=>{
  const url=String(input);
  if (url.includes('/youtubei/v1/player')) {
    const body=JSON.parse(String(init?.body));
    const row={client:String(body?.context?.client?.clientName || 'unknown'), status:null as number|null, playability:undefined as string|undefined, candidates:undefined as number|undefined};
    telemetry.push(row);
    try {
      const response=await original(input,init); row.status=response.status;
      try {const j:any=await response.clone().json();row.playability=String(j?.playabilityStatus?.status||'unknown').slice(0,50);row.candidates=Array.isArray(j?.streamingData?.adaptiveFormats)?j.streamingData.adaptiveFormats.filter((x:any)=>String(x?.mimeType||'').startsWith('audio/') && x?.url).length:0;} catch { /* no diagnostic payload */ }
      return response;
    } catch (error) {throw error;}
  }
  return original(input,init);
};
async function run(label:string,id:string,kind:'old'|'current') {
  telemetry=[]; const started=Date.now(); const stages:any[]=[];
  try {
    const task=kind==='old' ? old.compareNative(id,'audio') : (async()=>{let chosen:any;await current.deliverExactYouTubeAudio({videoId:`yt:${id}`,title:'test',artist:'test',duration:'',thumbnail:''},async(p:any)=>{chosen=p;return 'sent';},(stage:any)=>stages.push(stage));return chosen;})();
    const result:any=await Promise.race([task,new Promise((_,reject)=>setTimeout(()=>reject(new Error('deadline')),120000))]);
    const bytes=result?.bytes as Uint8Array|undefined;
    let decode:'ok'|'error'|'none'='none'; let why=''; let host='none';
    try {host=new URL(result?.url).hostname;} catch { /* no source URL */ }
    if(bytes?.length) {
      try {execFileSync(process.env.FFMPEG_PATH || 'ffmpeg',['-v','error','-xerror','-i','pipe:0','-map','0:a:0','-f','null','-'],{input:bytes,timeout:30000,stdio:['pipe','ignore','pipe']});decode='ok';} catch (e:any) {decode='error';why=String(e?.code || e?.status || e?.message || 'unknown').replace(/https?:\/\/\S+/g,'[url]').replace(/[\r\n|/]+/g,' ').slice(0,100);}
    }
    console.log(JSON.stringify({label,kind,ms:Date.now()-started,bytes:bytes?.length||0,format:youtAudioFormat(bytes),decode,why,host,stages,players:telemetry}));
  } catch(error:any) {console.log(JSON.stringify({label,kind,ms:Date.now()-started,error:String(error?.message||error).slice(0,100),players:telemetry}));}
}
try { console.log('FFMPEG '+String(execFileSync(process.env.FFMPEG_PATH || 'ffmpeg',['-version'],{timeout:3000})).split('\n')[0]); } catch(e:any) {console.log('FFMPEG_ERROR '+String(e?.code || e?.message || 'unknown').slice(0,100));}
for(const [label,id] of [['song1','TR3Vdo5etCQ'],['song2','lqyQnk028IA']] as const) {
  await run(label,id,'old'); await run(label,id,'current');
}
console.log('GitHub Actions network only; no Telegram delivery or Cloudflare Worker was tested.');
process.exit(0);
