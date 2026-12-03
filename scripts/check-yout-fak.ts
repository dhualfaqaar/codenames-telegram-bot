import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deliverExactYouTubeAudio, type YoutStage } from '../src/services/mediaServicesEngine';
import { extractMp4Audio } from '../src/services/mp4Audio';

// Real generated MP3, but all providers and delivery are simulated.
const mp3 = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.mp3'));
const m4a = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.m4a'));
const muxed = new Uint8Array(readFileSync('scripts/fixtures/yout-muxed.mp4'));
const extracted=extractMp4Audio(muxed); assert(extracted);
const largeMuxed = new Uint8Array(20*1024*1024+1);largeMuxed.set(muxed);
new DataView(largeMuxed.buffer).setUint32(muxed.length,largeMuxed.length-muxed.length);largeMuxed.set([102,114,101,101],muxed.length+4);
// ID from the owner's production report; all traffic and upload are mocked.
const id = '0QlCVnE-4YI';
const origin = 'https://yt-dl-api.faizankhichi.me';
const hit = {videoId:`yt:${id}`, title:'', artist:'', duration:'', thumbnail:''};
const oldFetch=globalThis.fetch; const realClock=Date.now;
type Scenario='valid'|'muxed'|'bad-mp4'|'large-mp4'|'wrong-id'|'wrong-url'|'other-host'|'redirect'|'html'|'partial'|'too-large'|'rate-limit'|'file-rate-limit'|'retry-503'|'always-503'|'retry-after-long'|'retry-429'|'retry-alt-success'|'retry-wrong-id'|'retry-after-huge';
let scenario:Scenario='valid';
let requests:string[]=[]; let delivered=0; let metadataCalls=0; let clockOffset=0, advanceClock=false;

globalThis.fetch=async(input:any, init?:RequestInit) => {
  const url=new URL(String(input)); requests.push(url.toString());
  if (advanceClock && url.origin!==origin) {clockOffset+=6000;advanceClock=false;}
  if (url.hostname==='www.youtube.com') return new Response('',{status:403});
  if (scenario==='retry-alt-success' && url.hostname==='api.piped.private.coffee' && url.pathname===`/streams/${id}`) return Response.json({audioStreams:[{mimeType:'audio/mp4',url:'https://mock.example/audio'}]});
  if (scenario==='retry-alt-success' && url.href==='https://mock.example/audio') return new Response(m4a as unknown as BodyInit);
  if (url.origin!==origin) return new Response('',{status:403});
  assert.equal(init?.redirect,'manual','untrusted responses must not redirect the bot');
  if (url.pathname==='/') {
    assert.equal(url.searchParams.get('url'),`https://www.youtube.com/watch?v=${id}`);
    assert.equal(url.searchParams.get('format'),'mp3'); metadataCalls++;
    if (['retry-503','always-503','retry-after-long','retry-429','retry-alt-success','retry-wrong-id','retry-after-huge'].includes(scenario) && (metadataCalls===1 || scenario==='always-503')) {
      advanceClock=true; return new Response('',{status:503,headers:scenario==='retry-after-long'?{'Retry-After':'120'}:scenario==='retry-after-huge'?{'Retry-After':'9'.repeat(320)}:{}});
    }
    if (scenario==='retry-429' && metadataCalls===2) return new Response('',{status:429,headers:{'Retry-After':'60'}});
    if (scenario==='rate-limit') return new Response('',{status:429,headers:{'Retry-After':'60'}});
    if (scenario==='too-large') return new Response('x'.repeat(32_769),{headers:{'content-type':'application/json'}});
    const responseId=scenario==='wrong-id' || scenario==='retry-wrong-id' ? 'AbCdEf_1234' : id;
    const target=scenario==='other-host' ? 'https://attacker.example/dl' : `${origin}/dl`;
    const signed=`${target}?v=${scenario==='wrong-url' ? 'AbCdEf_1234' : id}&f=mp3&k=dl&sig=example`;
    return Response.json({success:true,videoId:responseId,format:'mp3',downloadUrl:signed});
  }
  assert.equal(url.pathname,'/dl');
  if (scenario==='file-rate-limit') return new Response('',{status:429,headers:{'Retry-After':'60'}});
  if (scenario==='redirect') return new Response(null,{status:302,headers:{location:'https://attacker.example/secret'}});
  if (scenario==='html') return new Response('<html>oops</html>',{headers:{'content-type':'text/html'}});
  if (scenario==='partial') return new Response(mp3 as unknown as BodyInit,{status:206,headers:{'content-type':'audio/mpeg','content-range':`bytes 0-${mp3.length-1}/${mp3.length*2}`}});
  if (scenario==='muxed') return new Response(muxed as unknown as BodyInit,{headers:{'content-type':'audio/mpeg','content-length':String(muxed.length)}});
  if (scenario==='large-mp4') return new Response(largeMuxed as unknown as BodyInit,{headers:{'content-type':'video/mp4','content-length':String(largeMuxed.length)}});
  if (scenario==='bad-mp4') return new Response(muxed.subarray(0,muxed.length-128) as unknown as BodyInit,{headers:{'content-type':'video/mp4'}});
  return new Response(mp3 as unknown as BodyInit,{headers:{'content-type':'audio/mpeg','content-length':String(mp3.length)}});
};
const run=async(which:Scenario, decision:'sent'|'stop' = 'sent') => {
  scenario=which; requests=[]; delivered=0; metadataCalls=0; advanceClock=false; const stages:YoutStage[]=[];
  const outcome=await deliverExactYouTubeAudio(hit,async payload=>{
    delivered++;
    if (which==='muxed') {assert.equal(payload.ext,'m4a');assert.deepEqual(payload.bytes,extracted);}
    else if (which==='retry-alt-success') {assert.equal(payload.ext,'m4a');assert.deepEqual(payload.bytes,m4a);}
    else {assert.equal(payload.ext,'mp3');assert.deepEqual(payload.bytes,mp3);}
    return decision;
  },s=>stages.push(s));
  return {outcome,stages};
};
try {
  let result=await run('valid');
  assert.equal(result.outcome,'sent'); assert.equal(delivered,1);
  assert(result.stages.some(s=>s.provider==='fak-audio' && s.result==='sent'));
  result=await run('muxed');
  assert.equal(result.outcome,'sent');assert.equal(delivered,1);
  assert(result.stages.some(s=>s.details.includes('extracted MP4 audio')));
  for (const name of ['wrong-id','wrong-url','other-host','redirect','html','partial','too-large','bad-mp4','large-mp4'] as const) {
    result=await run(name); assert.equal(result.outcome,'unavailable',name); assert.equal(delivered,0,name);
    assert(!requests.some(u=>u.includes('attacker.example')),'never fetch attacker-controlled URLs');
    if (name==='wrong-id' || name==='wrong-url' || name==='other-host' || name==='too-large')
      assert(!requests.some(u=>u.startsWith(`${origin}/dl`)),`${name}: reject before download`);
  }
  const originalClock=Date.now;
  try {
    clockOffset=0; Date.now=()=>originalClock()+clockOffset;
    result=await run('retry-503');
    assert.equal(result.outcome,'sent');assert.equal(delivered,1);assert.equal(metadataCalls,2);
    assert(result.stages.some(s=>s.provider==='fak-audio' && s.details.includes('api HTTP 503')));
    assert(result.stages.some(s=>s.provider==='fak-audio-retry' && s.result==='sent'));
    result=await run('retry-503','stop');assert.equal(result.outcome,'uncertain');assert.equal(delivered,1);assert.equal(metadataCalls,2);
    result=await run('always-503');assert.equal(result.outcome,'unavailable');assert.equal(metadataCalls,2);
    assert(result.stages.some(s=>s.provider==='fak-audio-retry' && s.details.includes('api HTTP 503')));
    result=await run('retry-after-long');assert.equal(result.outcome,'unavailable');assert.equal(metadataCalls,1);
    result=await run('retry-after-huge');assert.equal(result.outcome,'unavailable');assert.equal(metadataCalls,1);
    result=await run('retry-alt-success');assert.equal(result.outcome,'sent');assert.equal(metadataCalls,1);
    assert(!result.stages.some(s=>s.provider==='fak-audio-retry'),'no retry once a mirror delivers');
    result=await run('retry-wrong-id');assert.equal(result.outcome,'unavailable');assert.equal(metadataCalls,2);
    assert.equal(delivered,0);assert(!requests.some(u=>u.startsWith(`${origin}/dl`)),'retry must reject wrong video');
    result=await run('retry-429');assert.equal(result.outcome,'unavailable');assert.equal(metadataCalls,2);
    assert(result.stages.some(s=>s.provider==='fak-audio-retry' && s.details.includes('api HTTP 429')));
  } finally { Date.now=originalClock; clockOffset=0; }
  // Advance beyond the retry's 429 cooldown for the existing cooldown checks.
  const clockForRetry=Date.now;
  Date.now=()=>clockForRetry()+180_000;
  result=await run('file-rate-limit');
  assert.equal(delivered,0); assert(result.stages.some(s=>s.details.includes('file HTTP 429')));
  result=await run('valid');
  assert.equal(delivered,0,'429 puts the source into cooldown');
  assert(!requests.some(u=>u.startsWith(origin)));
  assert(result.stages.some(s=>s.details.includes('fair-use cooldown')));
  const clock=Date.now;
  try {
    Date.now=()=>clock()+61_000;
    result=await run('rate-limit');
    assert(result.stages.some(s=>s.details.includes('api HTTP 429')));
    result=await run('valid');
    assert.equal(delivered,0,'metadata 429 also puts source in cooldown');
  } finally { Date.now=clock; }
} finally {globalThis.fetch=oldFetch; Date.now=realClock;}
console.log('FAK audio fallback: real MP3 bytes with mocked API, exact ID, URL/redirect safety, partials, size caps, and 429 cooldown passed.');
