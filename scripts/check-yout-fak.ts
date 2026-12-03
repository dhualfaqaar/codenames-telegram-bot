import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deliverExactYouTubeAudio, type YoutStage } from '../src/services/mediaServicesEngine';
import { extractMp4Audio } from '../src/services/mp4Audio';

// Real generated MP3, but all providers and delivery are simulated.
const mp3 = new Uint8Array(readFileSync('scripts/fixtures/yout-tone.mp3'));
const muxed = new Uint8Array(readFileSync('scripts/fixtures/yout-muxed.mp4'));
const extracted=extractMp4Audio(muxed); assert(extracted);
const largeMuxed = new Uint8Array(20*1024*1024+1);largeMuxed.set(muxed);
new DataView(largeMuxed.buffer).setUint32(muxed.length,largeMuxed.length-muxed.length);largeMuxed.set([102,114,101,101],muxed.length+4);
const id = 'TR3Vdo5etCQ';
const origin = 'https://yt-dl-api.faizankhichi.me';
const hit = {videoId:`yt:${id}`, title:'', artist:'', duration:'', thumbnail:''};
const oldFetch=globalThis.fetch;
type Scenario='valid'|'muxed'|'bad-mp4'|'large-mp4'|'wrong-id'|'wrong-url'|'other-host'|'redirect'|'html'|'partial'|'too-large'|'rate-limit'|'file-rate-limit';
let scenario:Scenario='valid';
let requests:string[]=[]; let delivered=0;

globalThis.fetch=async(input:any, init?:RequestInit) => {
  const url=new URL(String(input)); requests.push(url.toString());
  if (url.hostname==='www.youtube.com') return new Response('',{status:403});
  if (url.origin!==origin) return new Response('',{status:403});
  assert.equal(init?.redirect,'manual','untrusted responses must not redirect the bot');
  if (url.pathname==='/') {
    assert.equal(url.searchParams.get('url'),`https://www.youtube.com/watch?v=${id}`);
    assert.equal(url.searchParams.get('format'),'mp3');
    if (scenario==='rate-limit') return new Response('',{status:429,headers:{'Retry-After':'60'}});
    if (scenario==='too-large') return new Response('x'.repeat(32_769),{headers:{'content-type':'application/json'}});
    const responseId=scenario==='wrong-id' ? 'AbCdEf_1234' : id;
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
const run=async(which:Scenario) => {
  scenario=which; requests=[]; delivered=0; const stages:YoutStage[]=[];
  const outcome=await deliverExactYouTubeAudio(hit,async payload=>{
    delivered++;
    if (which==='muxed') {assert.equal(payload.ext,'m4a');assert.deepEqual(payload.bytes,extracted);}
    else {assert.equal(payload.ext,'mp3');assert.deepEqual(payload.bytes,mp3);}
    return 'sent';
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
} finally {globalThis.fetch=oldFetch;}
console.log('FAK audio fallback: real MP3 bytes with mocked API, exact ID, URL/redirect safety, partials, size caps, and 429 cooldown passed.');
