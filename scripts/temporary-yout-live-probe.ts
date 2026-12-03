import {searchYoutChoices, resolveSelectedLegacySong} from '../src/services/mediaServicesEngine';
import {traceSnapshot} from '../src/services/mediaResilience';
// One publicly known song, only source/status/size; never log direct media URLs.
const found=await searchYoutChoices('No Doubt Dont Speak',5);
console.log('choices',found.map(x=>x.videoId.split(':')[0]).join(','));
for(const prefix of ['sc:','sv:','ht:']) {
 const hit=found.find(x=>x.videoId.startsWith(prefix));
 if (!hit) {console.log(prefix,'none');continue;}
 const start=Date.now();const p=await resolveSelectedLegacySong(hit);
 console.log(prefix,'result',p?.bytes?.length||0,'elapsed',Date.now()-start);
}
console.log('statuses',traceSnapshot().map(t=>`${t.provider}:${t.status??t.reason??'network'}`).join(','));
