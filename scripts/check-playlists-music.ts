import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { musicSocialUrl, recognizeMusic } from '../src/services/musicRecognition';
import type { Playlist } from '../src/services/playlistEngine';
const bot:any=new TelegramBotManager('123:TEST','111',true,{auddApiToken:'secret'});
const messages:any[]=[]; const answers:any[]=[]; const saved:any[]=[]; const audio:any[]=[];
bot.sendMessage=async (...x:any[])=>{messages.push(x);return {ok:true,result:{message_id:55}}};
bot.answerCallbackQuery=async(...x:any[])=>answers.push(x);bot.sendMessageRaw=async(...x:any[])=>{messages.push(x);return{ok:true,result:{message_id:55}}};bot.clearReplyKeyboard=async()=>{};
bot.setReminderPersistence(async()=>{saved.push(structuredClone(bot.exportState()))});
const realFetch=globalThis.fetch;let mode='ok';let held:((r:Response)=>void)|undefined;let started:(()=>void)|undefined;
globalThis.fetch=async (input:any,init:any)=>{const url=String(input);if(url.includes('/sendAudio')){audio.push(JSON.parse(init.body));if(mode==='hold')return await new Promise<Response>(resolve=>{held=resolve;started?.()});if(mode==='fail')return Response.json({ok:false,description:'blocked'});if(mode==='serverfail')return Response.json({ok:false,description:'internal'}, {status:500});if(mode==='throw')throw Error('connection lost');return Response.json({ok:true,result:{message_id:audio.length}});}if(url.includes('/getMe'))return Response.json({ok:true,result:{id:123,username:'test_bot'}});if(url.includes('/getChatMember')){const body=JSON.parse(init.body);return Response.json({ok:true,result:{status:body.user_id==='999'?'member':'administrator',can_post_messages:body.user_id!=='777'}});}throw Error('unexpected fetch '+url)};
const priv=(id:number,data:string)=>({id:'cb',from:{id,first_name:`U${id}`},message:{message_id:1,chat:{id,type:'private'}},data});
const callback=async(id:number,data:string)=>bot.playlistCallback(priv(id,data),data);
try {
 await callback(111,'pl:new');await bot.playlistInput('111',{text:'لستتي'},bot.playlistDrafts.get('111'));
 const list:Playlist=[...bot.playlists.values()][0] as Playlist;assert.equal(list.owner,'111');
 await bot.playlistJoin('222','ضيف',list.id);assert(!list.members[0].add);
 await callback(222,`pl:add:${list.id}`);assert(!bot.playlistDrafts.has('222'));
 await callback(111,`pl:permadd:${list.id}:222`);await callback(111,`pl:permremove:${list.id}:222`);await callback(111,`pl:permreorder:${list.id}:222`);
 await callback(222,`pl:add:${list.id}`);const draft=bot.playlistDrafts.get('222');
 await bot.playlistInput('222',{audio:{file_id:'bad',duration:0}},draft);assert.equal(list.tracks.length,0);
 for(const [file_id,title,duration] of [['A','الأول',2],['B','الثاني',3],['C','الثالث',4]] as const) await bot.playlistInput('222',{audio:{file_id,title,duration}},draft);
 const [a,b,c]=list.tracks;await callback(222,`pl:up:${list.id}:${c.id}`);assert.deepEqual(list.tracks.map(x=>x.fileId),['A','C','B']);
 await callback(222,`pl:remove:${list.id}:${b.id}`);assert.deepEqual(list.tracks.map(x=>x.fileId),['A','C']);
 // Stale buttons refer to a stable track ID, not a potentially different position.
 await callback(222,`pl:remove:${list.id}:${b.id}`);assert.equal(list.tracks.length,2);
 assert.equal(await bot.playlistDestinationAllowed('-10055','222'),true);assert.equal(await bot.playlistDestinationAllowed('-10055','999'),false);assert.equal(await bot.playlistDestinationAllowed('-10055','777'),false);
 await bot.startPlaylist('111',list,'-10055');assert.equal(audio.length,1);assert.equal(audio[0].audio,'A');assert(!('caption' in audio[0]));
 let run:any=[...bot.playlistRuns.values()].at(-1);assert.equal(run.status,'waiting');assert(run.nextAt>Date.now()+1500);assert.equal(run.index,1);
 assert.equal(await bot.stopPlaylist(run,'999'),false);assert.equal(await bot.stopPlaylist(run,'111'),true);run.nextAt=0;await bot.processPlaylists();assert.equal(audio.length,1);
 // Resume after restart from persisted state at next deadline.
 await bot.startPlaylist('111',list,'111');run=[...bot.playlistRuns.values()].at(-1);const snapshot=structuredClone(bot.exportState());const bot2:any=new TelegramBotManager('123:TEST','111',true);bot2.importState(snapshot);bot2.sendMessage=bot.sendMessage;bot2.setReminderPersistence(async()=>{});const restored:any=[...bot2.playlistRuns.values()][0];assert.equal(restored.index,1);restored.nextAt=0;await bot2.processPlaylists();assert.equal(audio.at(-1).audio,'C');assert.equal(restored.status,'done');assert(!messages.some(x=>String(x[1]).includes('اكتملت القائمة')));
 // Known API rejection is retried, but a network uncertainty is not resent.
 mode='fail';await bot.startPlaylist('222',list,'222');run=[...bot.playlistRuns.values()].at(-1);assert.equal(run.status,'waiting');assert.equal(run.attempts,1);assert(run.nextAt>Date.now()+29000);
 mode='throw';run.nextAt=0;await bot.processPlaylists();assert.equal(run.status,'stopped');const calls=audio.length;await bot.processPlaylists();assert.equal(audio.length,calls);
 // HTTP 5xx may be ambiguous too: never blindly retry it.
 mode='serverfail';await bot.startPlaylist('222',list,'222');assert.equal([...bot.playlistRuns.values()].some((r:any)=>r.chatId==='222'),false);
 // If stop races with an in-flight call, at most that already-started send can finish.
 mode='hold';const entered=new Promise<void>(resolve=>{started=resolve});const launching=bot.startPlaylist('111',list,'-10077');await entered;run=[...bot.playlistRuns.values()].at(-1);assert(await bot.stopPlaylist(run,'111'));held!(Response.json({ok:true,result:{message_id:1}}));await launching;assert.equal(run.status,'stopped');const count=audio.length;await bot.processPlaylists();assert.equal(audio.length,count);
 await callback(111,`pl:kick:${list.id}:222`);assert(!list.members.length);await bot.playlistJoin('222','ضيف',list.id);assert(!list.members.length);
 const quotas=await Promise.all(Array.from({length:12},()=>bot.reserveMusicQuota('222')));assert.equal(quotas.filter((x:string)=>x==='ok').length,10);assert.equal(quotas.filter((x:string)=>x==='limit').length,2);assert.equal(bot.musicRecognitionQuota.get('global').count,10);
 assert.equal(musicSocialUrl('https://www.tiktok.com/@x/video/123')?.startsWith('https://'),true);assert.equal(musicSocialUrl('https://tiktok.com.evil.test/x'),null);assert.equal(musicSocialUrl('https://tiktok.com@127.0.0.1/x'),null);assert.equal(musicSocialUrl('http://instagram.com/reel/x'),null);
 let form:any;const recognized=await recognizeMusic('secret',{bytes:new Uint8Array([1,2,3]),filename:'a.ogg'},async (_u,init)=>{form=init!.body;return Response.json({status:'success',result:[{songs:[{title:'Song',artist:'Artist'}]}]})});assert.deepEqual(recognized,{title:'Song',artist:'Artist'});assert.equal(form.get('limit'),'1');assert.equal(form.get('api_token'),'secret');
 assert.equal(await recognizeMusic('secret',{url:'https://tiktok.com/x'},async()=>Response.json({status:'success',result:[]})),null);await assert.rejects(()=>recognizeMusic('secret',{url:'https://tiktok.com/x'},async()=>Response.json({status:'error'})));
 console.log('Playlists: permissions, stable ordering, valid duration, channel checks, scheduling, stop races, errors and restart passed. AudD requests mocked.');
}finally{globalThis.fetch=realFetch;}
