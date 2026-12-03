import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deliverExactYouTubeAudio, type YoutStage} from '../src/services/mediaServicesEngine';

// Synthetic media and mocked networks; not proof of upstream/Telegram availability.
const audio=new Uint8Array(readFileSync('scripts/fixtures/yout-tone.mp3'));
const id='0QlCVnE-4YI';
const origin='https://knightbotapi.stream';
const hit={videoId:`yt:${id}`,title:'',artist:'',duration:'',thumbnail:''};
const realFetch=globalThis.fetch, realNow=Date.now;
let offset=0, mode='valid', requests:string[]=[], uploads=0;
globalThis.fetch=async(input:any, init?:RequestInit)=>{
  const url=new URL(String(input)); requests.push(url.href);
  if (url.origin!==origin) return new Response('',{status:403});
  assert.equal(init?.redirect,'manual');
  if (url.pathname==='/api/download/ytaudio') {
    assert.equal(url.searchParams.get('url'),`https://www.youtube.com/watch?v=${id}`);
    assert.equal(new Headers(init?.headers).get('X-API-Key'),'knight');
    if (mode==='rate') return new Response('',{status:429,headers:{'retry-after':'180'}});
    if (mode==='too-large-json') return new Response(' '.repeat(32769));
    const source=mode==='wrong-id'?'https://youtu.be/AbCdEf_1234':`https://youtu.be/${id}`;
    const target=mode==='other-host'?'https://attacker.example/files/1234567890123.mp3':mode==='query'?`${origin}/files/1234567890123.mp3?x=y`:mode==='bad-path'?`${origin}/files/../private`:`${origin}/files/1234567890123.mp3`;
    return Response.json({success:true,result:{url:source,download:target}});
  }
  assert.equal(url.pathname,'/files/1234567890123.mp3');
  if (mode==='redirect') return new Response(null,{status:302,headers:{location:'https://attacker.example/x'}});
  if (mode==='html') return new Response('<html>bad</html>',{headers:{'content-type':'text/html'}});
  if (mode==='truncated') return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mpeg','content-length':String(audio.length+5)}});
  if (mode==='partial') return new Response(audio as unknown as BodyInit,{status:206,headers:{'content-range':`bytes 0-${audio.length-1}/${audio.length*2}`}});
  return new Response(audio as unknown as BodyInit,{headers:{'content-type':'audio/mpeg','content-length':String(audio.length)}});
};
Date.now=()=>realNow()+offset;
async function run(which:string, decision:'sent'|'stop'|'next'='sent') {
  mode=which; requests=[]; uploads=0; offset+=61_000;
  const stages:YoutStage[]=[];
  const outcome=await deliverExactYouTubeAudio(hit,async payload=>{
    uploads++; assert.equal(payload.ext,'mp3');assert.deepEqual(payload.bytes,audio); return decision;
  },stage=>stages.push(stage));
  return {outcome,stages};
}
try {
  let result=await run('valid');
  assert.equal(result.outcome,'sent');assert.equal(uploads,1);
  assert(result.stages.some(s=>s.provider==='knight-audio' && s.result==='sent'));
  result=await run('valid','stop');assert.equal(result.outcome,'uncertain');assert.equal(uploads,1);
  assert(!result.stages.some(s=>s.provider==='piped'),'uncertain Telegram send must not be repeated');
  for (const bad of ['wrong-id','other-host','query','bad-path','redirect','html','truncated','partial','too-large-json']) {
    result=await run(bad);assert.equal(result.outcome,'unavailable',bad);assert.equal(uploads,0,bad);
    assert(!requests.some(r=>r.includes('attacker.example')),bad);
    if (['wrong-id','other-host','query','bad-path','too-large-json'].includes(bad)) assert(!requests.some(r=>r.includes('/files/')),bad);
  }
  result=await run('rate');assert.equal(result.outcome,'unavailable');
  assert(result.stages.some(s=>s.provider==='knight-audio' && s.details.includes('api HTTP 429')));
  result=await run('valid');assert.equal(result.outcome,'unavailable');
  assert(result.stages.some(s=>s.provider==='knight-audio' && s.details.includes('fair-use cooldown')));
  assert(!requests.some(r=>r.startsWith(origin)),'respect shared-key cooldown');
  console.log('Knight audio: exact IDs, bounded metadata/files, validation, cooldown and uncertain upload passed (mocked).');
} finally {globalThis.fetch=realFetch;Date.now=realNow;}
