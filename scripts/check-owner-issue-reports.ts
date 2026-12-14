import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import { ownerIssueContext, ownerIssueReason, socialIssueReason } from '../src/services/ownerIssueContext';

assert.equal(ownerIssueContext({callback_query:{data:'chess:secret'}}), 'لعبة شطرنج');
assert.equal(ownerIssueContext({callback_query:{data:'yts:abc:1'}}), 'بحث/إرسال أغنية يوت');
assert.equal(ownerIssueContext({message:{text:'/uno hidden'}}), 'لعبة أونو');
assert.equal(ownerIssueReason(new Error('HTTP 429 https://example.com/?token=secret')), 'الخدمة رجعت HTTP 429');
assert.equal(socialIssueReason([{ok:false,status:403},{ok:false,status:530}]), 'المصادر ردّت HTTP 403 / 530');

const bot: any = new TelegramBotManager('TEST:TOKEN', '42');
let next = 10;
bot.nextYoutIssueNumber = async () => ++next;
const sent: any[] = [];
bot.sendMessage = async (...args: any[]) => { sent.push(args); return {ok:true}; };
// Trigger the update catch without requiring a live Telegram connection.
bot.ensureCommandsSynced = async () => { throw new Error('HTTP 429 https://example.com/?token=secret'); };
await bot.handleUpdate({update_id:501,callback_query:{id:'x',data:'chess:secret',from:{id:17,first_name:'<علي>',is_bot:false}}});
assert.equal(sent.length, 1);
assert.equal(sent[0][0], '42');
assert.equal(sent[0][3], 'HTML');
assert.match(sent[0][1], /مشكلة #11/);
assert.match(sent[0][1], /tg:\/\/user\?id=17/);
assert.match(sent[0][1], /لعبة شطرنج/);
assert.match(sent[0][1], /HTTP 429/);
assert(!sent[0][1].includes('secret') && !sent[0][1].includes('example.com'));
await bot.handleUpdate({update_id:501,callback_query:{id:'x',data:'chess:secret',from:{id:17,first_name:'<علي>',is_bot:false}}});
assert.equal(sent.length, 1, 'duplicate updates must not produce repeat alerts');
await bot.reportMiniAppFailure('لعبة أونو', 'الخادم رجع HTTP 503');
await bot.reportMiniAppFailure('لعبة أونو', 'الخادم رجع HTTP 503');
assert.equal(sent.length, 2, 'polling errors are coalesced for a minute');
assert(sent[1][1].includes('مشكلة #12') && sent[1][1].includes('لعبة أونو') && sent[1][0] === '42');
console.log('Owner issue reports: routing, game labels, safe diagnostics and duplicate/polling handling passed (mocked).');
