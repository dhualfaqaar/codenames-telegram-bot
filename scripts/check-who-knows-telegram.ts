import assert from 'node:assert/strict';
import {TelegramBotManager} from '../server/telegramBot';
const calls:Array<{method:string;body:any}>=[];
const old=globalThis.fetch;
globalThis.fetch=(async(input:any,init:any={})=>{const method=String(input).split('/').pop()!;const body=typeof init.body==='string'?JSON.parse(init.body):{};calls.push({method,body});if(method==='getMe')return Response.json({ok:true,result:{id:123456,is_bot:true,first_name:'Bot',username:'test_bot'}});return Response.json({ok:true,result:{message_id:1}})}) as typeof fetch;
try{
 const id='ABCDEFGHJKLMNPQR';const bot:any=new TelegramBotManager('TEST:TOKEN','111',true,{interactiveGamesUrl:'https://test.example/interactive',whoKnowsShareInfo:async(uid:string,code:string)=>uid==='111'&&code===id?{name:'أحمد',title:'منو يعرف أحمد؟'}:null});
 bot.avatarDeliveredV2=true;bot.commandsSyncVer=3;
 const menu=await bot.buildGamesMenu('g:who_knows');assert.equal(menu.keyboard[0][0].callback_data,'wn:home');
 await bot.handleInlineQuery({id:'i',from:{id:111,first_name:'A',is_bot:false},query:'wkshare_'+id});
 let response=calls.find(c=>c.method==='answerInlineQuery')!.body;assert.equal(response.results.length,1);assert.equal(response.results[0].reply_markup.inline_keyboard[0][0].url,`https://t.me/test_bot?start=wkp_${id}`);assert(response.results[0].input_message_content.message_text.includes('أحمد'));
 calls.length=0;await bot.handleInlineQuery({id:'i',from:{id:111,first_name:'A',is_bot:false},query:'wknshare_'+id});response=calls.find(c=>c.method==='answerInlineQuery')!.body;assert.equal(response.results[0].reply_markup.inline_keyboard[0][0].url,`https://t.me/test_bot?start=wknp_${id}`);
 calls.length=0;await bot.handleInlineQuery({id:'i',from:{id:222,first_name:'B',is_bot:false},query:'wkshare_'+id});response=calls.find(c=>c.method==='answerInlineQuery')!.body;assert.equal(response.results.length,0);
 calls.length=0;await bot.handleMessage({message_id:1,date:1,chat:{id:111,type:'private'},from:{id:111,first_name:'A',is_bot:false},text:`/start wkp_${id}`});
 let send=calls.find(c=>c.method==='sendMessage')!.body;assert.equal(send.reply_markup.inline_keyboard[0][0].web_app.url,`https://test.example/who-knows?profile=${id}`);
 calls.length=0;await bot.handleMessage({message_id:3,date:1,chat:{id:111,type:'private'},from:{id:111,first_name:'A',is_bot:false},text:`/start wkq_${id}`});
 send=calls.find(c=>c.method==='sendMessage')!.body;assert.equal(send.reply_markup.inline_keyboard[0][0].web_app.url,`https://test.example/who-knows?challenge=${id}`);
 calls.length=0;await bot.handleMessage({message_id:2,date:1,chat:{id:111,type:'private'},from:{id:111,first_name:'A',is_bot:false},text:`/start wkd_${id}`});
 send=calls.find(c=>c.method==='sendMessage')!.body;assert.equal(send.reply_markup.inline_keyboard[0][0].web_app.url,`https://test.example/who-knows?duel=${id}`);
 console.log('Who-knows Telegram: menu, owner-only inline share card, profile and duel deep links passed (mocked).');
}finally{globalThis.fetch=old}
