import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TelegramBotManager } from '../server/telegramBot';
import { searchYoutChoices, resolveSelectedLegacySong, youtChoiceLabel } from '../src/services/mediaServicesEngine';

const originalFetch=globalThis.fetch;
const mp3=new Uint8Array(readFileSync('scripts/fixtures/yout-tone.mp3'));
const videoId='TR3Vdo5etCQ';
const cid='abcdefghijklmnopqrstuvwxyz123456';
let requests:string[]=[], sent:any, uploadCount=0, edit:any, playlist='', many=false;
let mode:'progressive'|'hls'|'redirect'|'wrong-id'|'snip'='progressive';
let playlistUrl:any='https://cf-media.sndcdn.com/list.m3u8';
let hearthisMode:'ok'|'unsafe'|'loop'|'html'|'long' = 'ok';
const yt={musicResponsiveListItemRenderer:{playlistItemData:{videoId},flexColumns:[
  {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'No Doubt Dont Speak'}]}}},
  {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'No Doubt'}]}}}
]}};
const track={id:999, title:'No Doubt Dont Speak', policy:'ALLOW', duration:210000, user:{username:'Original'}, media:{transcodings:[{url:'https://api-v2.soundcloud.com/media/track/progressive',format:{protocol:'progressive',mime_type:'audio/mpeg'}}]}};
globalThis.fetch=async (input:any,init?:RequestInit)=>{
  const url=String(input);requests.push(url);
  if(url.includes('music.youtube.com/youtubei/v1/search')) return Response.json({contents:many?[{musicResponsiveListItemRenderer:{playlistItemData:{videoId:'music000001'},flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Track music'}]}}}]}}]:[yt]});
  if(url.includes('youtube.com/youtubei/v1/search')) return Response.json({contents:{twoColumnSearchResultsRenderer:{primaryContents:{sectionListRenderer:{contents:many?[{itemSectionRenderer:{contents:Array.from({length:8},(_,i)=>({videoRenderer:{videoId:`video00000${i}`,title:{runs:[{text:`Track ${i}`}]},ownerText:{runs:[{text:'Artist'}]},lengthText:{simpleText:'3:20'}}}))}}]:[]}}}}});
  if(url.includes('youtube.com/results?')) return new Response('',{status:404});
  if(url.startsWith('https://w.soundcloud.com/player/')) return new Response(`{"client_id":"${cid}"}`);
  if(url.startsWith('https://api-v2.soundcloud.com/tracks/293?')) return Response.json({id:293});
  if(url.startsWith('https://api-v2.soundcloud.com/search/tracks?')) return Response.json({collection:[track,{...track,id:777,policy:'SNIP'}]});
  if(url.startsWith('https://api-v2.soundcloud.com/tracks/999?')) return Response.json({...track,id:mode==='wrong-id'?111:999,policy:mode==='snip'?'SNIP':'ALLOW',media:{transcodings:mode==='hls'?[{url:'https://api-v2.soundcloud.com/media/track/hls',format:{protocol:'hls',mime_type:'audio/mpeg'}}]:track.media.transcodings}});
  if(url.startsWith('https://api-v2.soundcloud.com/media/track/progressive?')) return Response.json({url:mode==='redirect'?'https://cf-media.sndcdn.com/redirect':'https://cf-media.sndcdn.com/song.mp3'});
  if(url.startsWith('https://api-v2.soundcloud.com/media/track/hls?')) return Response.json({url:playlistUrl});
  if(url==='https://cf-media.sndcdn.com/list.m3u8') return new Response(playlist);
  if(url==='https://cf-media.sndcdn.com/segment.mp3') return new Response(mp3 as unknown as BodyInit);
  if(url==='https://cf-media.sndcdn.com/song.mp3') return new Response(mp3 as unknown as BodyInit,{headers:{'content-type':'audio/mpeg'}});
  if(url==='https://cf-media.sndcdn.com/redirect') {assert.equal(init?.redirect,'manual'); return new Response(null,{status:302,headers:{location:'https://bad.example/steal'}});}
  if(url.startsWith('https://api-v2.hearthis.at/search/')) {
    assert.equal(new URL(url).searchParams.get('count'),'12','search enough candidates before filtering downloads');
    return Response.json([
    {id:'11',title:'No Doubt Dont Speak blocked',duration:200,downloadable:'0',stream_url:'https://hearthis.app/a/listen/',user:{username:'x'}},
    {id:'12',title:'No Doubt Dont Speak blocked',duration:200,downloadable:'0',stream_url:'https://hearthis.app/b/listen/',user:{username:'x'}},
    {id:'13',title:'No Doubt Dont Speak blocked',duration:200,downloadable:'0',stream_url:'https://hearthis.app/c/listen/',user:{username:'x'}},
    {id:'22',title:'No Doubt Dont Speak Remix',duration:200,downloadable:'1',download_url:'https://hearthis.app/a/download/',user:{username:'Remix'}}
  ]);
  }
  if(url.startsWith('https://hearthis.app/a/download/')) {
    assert.equal(init?.redirect,'manual');
    const location=hearthisMode==='unsafe'?'https://127.0.0.1/admin':hearthisMode==='loop'?url:hearthisMode==='long'?'https://cdn.hearthis.at/step/0':'https://cdn.hearthis.at/file.mp3';
    return new Response(null,{status:302,headers:{location}});
  }
  if(url.startsWith('https://cdn.hearthis.at/step/')) {
    const n=Number(url.split('/').at(-1)); return new Response(null,{status:302,headers:{location:`/step/${n+1}`}});
  }
  if(url==='https://cdn.hearthis.at/file.mp3') {
    assert.equal(init?.redirect,'manual');
    if (hearthisMode==='html') return new Response('<html>not audio</html>',{headers:{'content-type':'text/html'}});
    return new Response(mp3 as unknown as BodyInit,{headers:{'content-type':'audio/mpeg'}});
  }
  if(url.startsWith('https://saavn.dev/')) return Response.json({data:{results:[{id:'33',name:'No Doubt Dont Speak',duration:200,artists:{primary:[{name:'artist'}]},downloadUrl:[{url:'https://aac.saavncdn.com/song.mp4'}]},{id:'44',name:'No Doubt Dont Speak',duration:200,downloadUrl:[{url:'https://bad.example/song'}]}]}});
  if(url.startsWith('https://aac.saavncdn.com/song.mp4')) return new Response(mp3 as unknown as BodyInit);
  if(url.startsWith('https://api.telegram.org') && url.endsWith('/sendMessage')) {sent=JSON.parse(String(init?.body));return Response.json({ok:true,result:{message_id:1}});}
  if(url.startsWith('https://api.telegram.org') && url.endsWith('/sendAudio')) {uploadCount++;assert.equal((init?.body as FormData).get('chat_id'),'-100');return Response.json({ok:true,result:{message_id:2}});}
  return new Response('',{status:404});
};
try {
  requests=[];
  const choices=await searchYoutChoices('No Doubt Dont Speak',99);
  assert.equal(choices[0].videoId,`yt:${videoId}`);
  assert(choices.length<=6 && choices.every(x=>x.videoId.startsWith('yt:')));
  assert(!requests.some(u=>/soundcloud|saavn|hearthis/i.test(u)),'search queries YouTube and YouTube Music only');
  assert(choices.every(x=>!youtChoiceLabel(x).startsWith('[يوتيوب]')));
  many=true;requests=[];
  const capped=await searchYoutChoices('Track',99);
  assert.equal(capped.length,6,'at most six even if caller requests more');
  assert.equal(new Set(capped.map(h=>h.videoId)).size,6);
  assert(requests.some(u=>u.includes('music.youtube.com/youtubei/v1/search')) && requests.some(u=>u.includes('www.youtube.com/youtubei/v1/search')));
  assert(!requests.some(u=>/soundcloud|saavn|hearthis/i.test(u)));
  assert.equal((await searchYoutChoices('Track',3)).length,3);
  assert.equal((await searchYoutChoices('Track',0)).length,0);
  many=false;
  const bot:any=new TelegramBotManager('TEST:TOKEN');
  bot.answerCallbackQuery=async()=>({ok:true}); bot.editMessageText=async(...args:any[])=>{edit=args;}; bot.deleteMessage=async()=>{}; bot.getSongBotQuote=async()=>null;
  many=true; requests=[]; await bot.handleYoutSongSearch('-100','Track');
  assert.equal(sent.reply_markup.inline_keyboard.length,6,'six displayed when enough results exist');
  assert(!requests.some(u=>/soundcloud|saavn|hearthis/i.test(u)));
  assert(sent.reply_markup.inline_keyboard.flat().every((b:any)=>!b.text.startsWith('[يوتيوب]')));
  many=false;
  requests=[];await bot.handleYoutSongSearch('-100','No Doubt Dont Speak');
  assert(!requests.some(u=>/soundcloud|saavn|hearthis/i.test(u)));
  assert(!sent.text.includes('خيارات مستقلة'));
  const buttons=sent.reply_markup.inline_keyboard.map((row:any)=>row[0]);
  assert(buttons.length<=6 && buttons.every((x:any)=>!/^\[(يوتيوب|SoundCloud|JioSaavn|hearthis.at)\]/.test(x.text)));
  // Existing cached buttons still refer to their own legacy sources.
  const hit={videoId:'sc:999',title:track.title,artist:'Original',duration:'3:30',thumbnail:''};
  const ht={videoId:'ht:22',title:'No Doubt Dont Speak Remix',artist:'Remix',duration:'3:20',thumbnail:'',directAudioUrl:'https://hearthis.app/a/download/',directExt:'mp3' as const};
  bot.songSearches.set('legacy',[hit,ht]);
  requests=[];
  await bot.handleCallbackQuery({id:'c',data:'yts:legacy:0',from:{id:1,first_name:'a'},message:{message_id:2,chat:{id:-100,type:'channel'}}});
  assert.equal(uploadCount,1);
  assert(!requests.some(u=>/youtube|saavn|hearthis|\/search\//i.test(u)), 'selected legacy track must never search or substitute');
  // Hearthis is a separate user-selected item, never the YouTube video.
  // Redirects and Telegram are mocked; these do not prove live availability.
  requests=[];
  assert.deepEqual((await resolveSelectedLegacySong(ht))?.bytes,mp3);
  assert.deepEqual(requests,['https://hearthis.app/a/download/','https://cdn.hearthis.at/file.mp3']);
  for(const failure of ['unsafe','loop','html','long'] as const){
    hearthisMode=failure; requests=[];
    assert.equal(await resolveSelectedLegacySong(ht),null);
    assert(!requests.some(url=>url.includes('127.0.0.1')));
    assert(requests.length<=4);
  }
  hearthisMode='ok'; requests=[];
  await bot.handleCallbackQuery({id:'ht',data:'yts:legacy:1',from:{id:1,first_name:'a'},message:{message_id:2,chat:{id:-100,type:'channel'}}});
  assert.equal(uploadCount,2);
  assert.deepEqual(requests.filter(url=>!url.startsWith('https://api.telegram.org')),['https://hearthis.app/a/download/','https://cdn.hearthis.at/file.mp3']);
  mode='redirect';requests=[];
  assert.equal(await resolveSelectedLegacySong(hit),null);
  assert(!requests.some(u=>u.includes('bad.example')));
  mode='wrong-id';const details:string[]=[];assert.equal(await resolveSelectedLegacySong(hit,d=>details.push(d)),null);
  assert(details.includes('track ID mismatch'));assert(!details.some(d=>d.includes('http://')||d.includes('https://')||d.includes(cid)));
  mode='snip';details.length=0;assert.equal(await resolveSelectedLegacySong(hit,d=>details.push(d)),null);assert(details.includes('track is snippet'));
  mode='hls';
  for (const [url,reason] of [
    [null,'missing'], ['', 'missing'], ['relative/path','malformed'],
    ['http://cf-media.sndcdn.com/a','non-https'],
    ['https://name:secret@cf-media.sndcdn.com/a','credentials'],
    ['https://cf-media.sndcdn.com:444/a','port'],
    ['https://other.soundcloud.com/path?token=private','other-soundcloud-host'],
    ['https://attacker.example/path?token=private','other-host']
  ] as const) {
    playlistUrl=url; details.length=0;requests=[];
    assert.equal(await resolveSelectedLegacySong(hit,d=>details.push(d)),null);
    assert(details.includes(`playlist URL rejected: ${reason}`),reason);
    assert.equal(requests.filter(r=>r.includes('/media/track/hls?')).length,1,'do not try the same HLS entry twice');
    assert(!details.some(d=>/https?:|private|attacker|secret/.test(d)),'no signed URL, hostname or credentials in diagnostics');
    assert(!requests.some(r=>r.includes('attacker.example')),'untrusted URL is never fetched');
  }
  playlistUrl='https://cf-media.sndcdn.com/list.m3u8';
  playlist='#EXTM3U\n'+Array(40).fill('#EXTINF:5,\nsegment.mp3').join('\n')+'\n#EXT-X-ENDLIST'; requests=[];
  assert.equal(await resolveSelectedLegacySong(hit),null);
  assert(!requests.some(u=>u.endsWith('segment.mp3')),'long playlist must not be truncated and uploaded');
  playlist='#EXTM3U\n#EXTINF:5,\nsegment.mp3\n';assert.equal(await resolveSelectedLegacySong(hit),null,'live/unfinished playlists are rejected');
  playlist='#EXTM3U\n#EXT-X-KEY:METHOD=AES-128\n#EXTINF:5,\nsegment.mp3\n#EXT-X-ENDLIST';assert.equal(await resolveSelectedLegacySong(hit),null);
  playlist='#EXTM3U\n#EXTINF:5,\nsegment.mp3\n#EXTINF:5,\nsegment.mp3\n#EXT-X-ENDLIST';
  assert((await resolveSelectedLegacySong(hit))?.bytes,'complete small HLS playlist accepted');
  const bad={...hit,videoId:'sv:1',directAudioUrl:'https://127.0.0.1/admin'}; requests=[];
  assert.equal(await resolveSelectedLegacySong(bad),null);assert.equal(requests.length,0);
  console.log('Explicit source choices: exact selected track, source labels, SNIP, no silent fallback, redirects, unsafe URLs and complete HLS (mocked).');
} finally {globalThis.fetch=originalFetch;}
