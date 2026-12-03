import {writeFileSync} from 'node:fs';
import {searchYoutChoices, resolveSelectedLegacySong} from '../src/services/mediaServicesEngine';
import {traceSnapshot} from '../src/services/mediaResilience';
const found=await searchYoutChoices('No Doubt Dont Speak',5);
const result:any={};
for(const prefix of ['sc','sv','ht']) {
 const hit=found.find(x=>x.videoId.startsWith(prefix+':'));
 result[prefix]={found:!!hit,bytes:0};
 if (!hit) continue;
 const begin=Date.now(), p=await resolveSelectedLegacySong(hit);
 result[prefix].bytes=p?.bytes?.length||0;
 if(p?.bytes) writeFileSync(`/tmp/probe-${prefix}.${p.ext}`,p.bytes);
 result[prefix].status=traceSnapshot().filter(x=>x.at>=begin).map(t=>t.status||0);
}
writeFileSync('/tmp/probe-results.json',JSON.stringify(result));
