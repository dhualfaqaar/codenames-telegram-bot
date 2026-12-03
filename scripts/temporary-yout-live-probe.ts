import {writeFileSync} from 'node:fs';
import {searchYoutChoices, resolveSelectedLegacySong} from '../src/services/mediaServicesEngine';
const native=globalThis.fetch;
const result:any={trackOk:false,hasProgressive:false,hasHls:false,progressiveHostAllowed:false,hlsHostAllowed:false,mediaRequestOk:false,cdnHostAllowed:false,playlistReturned:false,playlistComplete:false,playlistLong:false,playlistEncrypted:false,playlistDiscontinuous:false,sourceSnip:false,mediaBadStatus:false};
globalThis.fetch=async (input:any, init?:RequestInit)=>{
 const url=new URL(String(input)); const r=await native(input,init);
 if(url.hostname==='api-v2.soundcloud.com'&&/\/tracks\/\d+/.test(url.pathname)&&!url.pathname.endsWith('/293')) {
   result.trackOk=r.ok;
   if(r.ok) {const j:any=await r.clone().json().catch(()=>null); const list=j?.media?.transcodings||[];
     result.sourceSnip=j?.policy==='SNIP';result.hasProgressive=list.some((x:any)=>x?.format?.protocol==='progressive');result.hasHls=list.some((x:any)=>x?.format?.protocol==='hls');
     result.progressiveHostAllowed=list.some((x:any)=>x?.format?.protocol==='progressive' && new URL(x.url).hostname==='api-v2.soundcloud.com');
     result.hlsHostAllowed=list.some((x:any)=>x?.format?.protocol==='hls' && new URL(x.url).hostname==='api-v2.soundcloud.com');
   }
 }
 if(url.hostname==='api-v2.soundcloud.com'&&url.pathname.includes('/media/')) {
   result.mediaRequestOk ||= r.ok;result.mediaBadStatus ||= !r.ok; (result.mediaStatuses ||= []).push(r.status);
   if(r.ok) {const j:any=await r.clone().json().catch(()=>null);if(j?.url) {const host=new URL(j.url).hostname; (result.cdnHosts ||= []).push(host); result.cdnHostAllowed ||= host==='playback.media-streaming.soundcloud.cloud'||host==='sndcdn.com'||host.endsWith('.sndcdn.com');}}
 }
 if((url.hostname.endsWith('.sndcdn.com')||url.hostname==='playback.media-streaming.soundcloud.cloud') && r.ok && (r.headers.get('content-type')||'').includes('mpegurl')) {
   const body=await r.clone().text(); result.playlistReturned=true;result.segmentCount=body.split(/\r?\n/).filter(l=>l.trim()&&!l.trim().startsWith('#')).length; result.hasMap=/#EXT-X-MAP/.test(body);result.mapHost=''; const map=body.match(/#EXT-X-MAP:URI="([^"]+)"/); if(map) result.mapHost=new URL(map[1],r.url||url.href).hostname; result.playlistComplete=/#EXT-X-ENDLIST(?:\s|$)/.test(body);result.playlistLong=body.split(/\r?\n/).filter(l=>l.trim()&&!l.trim().startsWith('#')).length>39; result.playlistEncrypted=/#EXT-X-KEY/.test(body);result.playlistDiscontinuous=/#EXT-X-DISCONTINUITY/.test(body);
 }
 return r;
};
const found=await searchYoutChoices('No Doubt Dont Speak',5),hit=found.find(x=>x.videoId.startsWith('sc:'));
result.scFound=!!hit;
if(hit){const p=await resolveSelectedLegacySong(hit);result.bytes=p?.bytes?.length||0;if(p?.bytes)writeFileSync(`/tmp/probe-sc.${p.ext}`,p.bytes);}
writeFileSync('/tmp/probe-results.json',JSON.stringify(result));

console.log(`::notice title=Provider diagnostics::${JSON.stringify(result)}`);
