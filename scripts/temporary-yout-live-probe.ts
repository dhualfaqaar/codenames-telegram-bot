import {writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {searchYoutChoices, resolveSelectedLegacySong} from '../src/services/mediaServicesEngine';
const results:any[]=[];
for (const [name,query] of [['one','No Doubt Dont Speak'],['two','Daft Punk Around The World']] as const) {
 const hits=await searchYoutChoices(query,5),hit=hits.find(x=>x.videoId.startsWith('sc:'));
 const result:any={name,found:!!hit,bytes:0,decoded:false,durationMatches:false};
 if(hit){
  const p=await resolveSelectedLegacySong(hit);
  result.bytes=p?.bytes?.length||0;
  if(p?.bytes){
   const file=`/tmp/probe-${name}.${p.ext}`;writeFileSync(file,p.bytes);
   try {
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','format=duration','-of','json',file],{encoding:'utf8'}));
    const seconds=Number(probe?.format?.duration||0);
    execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-f','null','-'],{stdio:'pipe',timeout:90_000});
    result.decoded=true; result.seconds=Math.round(seconds);
    const parts=hit.duration.split(':').map(Number);const wanted=parts.reduce((a,n)=>a*60+n,0);
    result.expectedSeconds=wanted; result.durationMatches=!!wanted&&Math.abs(seconds-wanted)<=Math.max(5,wanted*.03);
   } catch {result.decoded=false;}
  }
 }
 results.push(result);
}
writeFileSync('/tmp/probe-results.json',JSON.stringify(results));
console.log(`::notice title=Live audio results::${JSON.stringify(results)}`);
