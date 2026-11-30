import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import * as MS from '../src/services/mediaServicesEngine';

const bot: any = new TelegramBotManager('TEST:TOKEN');
const edits: any[] = [];
const messages: any[] = [];
const answers: any[] = [];
bot.editInlineMessageText = async (id: string, text: string, keyboard: any[][]) => { edits.push({ id, text, keyboard }); return { ok: true }; };
bot.editMessageText = async (chat: string, id: number, text: string, keyboard: any[][]) => { edits.push({ chat, id, text, keyboard }); return { ok: true }; };
bot.answerCallbackQuery = async (id: string, text: string, alert: boolean) => { answers.push({ id, text, alert }); return { ok: true }; };
bot.sendMessage = async (chat: string, text: string, _kb: any, parseMode: string) => { messages.push({ chat, text, parseMode }); return { ok: true }; };
let cards: any[] = [];
bot.answerInlineQuery = async (_id: string, results: any[]) => { cards = results; return { ok: true }; };
const creator = { id: 111, first_name: 'صاحب الهمسة', is_bot: false };
const longSecret = 'أ'.repeat(195);
const longWhisper = MS.createWhisperRecord({ creatorId: '111', creatorName: 'صاحب', mode: 'all', text: longSecret });
assert.equal(MS.attemptOpenWhisper(longWhisper, { id: 222, name: 'قارئ' }).popupText, longSecret);
assert.equal(MS.attemptOpenWhisper(longWhisper, { id: 111, name: 'صاحب' }).popupText, longSecret);
const make = async (text: string) => {
  await bot.handleInlineQuery({ id: 'query', query: text, from: creator });
  return cards;
};
const click = async (data: string, id: number, name: string, username = '', inline = 'test-message') => {
  await bot.handleExtraServicesCb({ id: `cb${id}`, from: { id, first_name: name, username, is_bot: false }, inline_message_id: inline }, data);
};
const buttons = () => edits.at(-1).keyboard;
const secret = 'نص سري جداً';
const choices = await make(secret);
assert.equal(choices.length, 6);
assert(!JSON.stringify(choices).includes(secret));
const first = choices[0].reply_markup.inline_keyboard[0][0].callback_data;
assert(choices[0].input_message_content.message_text.includes('لأول شخص'));
await click(first, 222, 'علي');
assert.equal(answers.at(-1).text.includes(secret), true);
assert.deepEqual(buttons().map((r: any[]) => r.map(b => b.text)), [['علي']]);
await click('wh:reader', 333, 'ثاني');
assert.equal(answers.at(-1).text, '');
await click(first, 333, 'ثاني');
assert(!answers.at(-1).text.includes(secret));

const five = choices[4].reply_markup.inline_keyboard[0][0].callback_data;
for (let n = 1; n <= 5; n++) {
  await click(five, 300 + n, `قارئ ${n}`, '', 'five');
  assert(answers.at(-1).text.includes(secret));
  assert.deepEqual(buttons().slice(1).map((r: any[]) => r[0].text), Array.from({ length: n }, (_, i) => `قارئ ${i + 1}`));
  assert.equal(buttons()[0][0].text, n === 5 ? '🔒 انتهت الهمسة' : '🔓 فتح الهمسة');
  if (n === 1) {
    const before = edits.length;
    await click(five, 301, 'قارئ 1', '', 'five');
    assert.equal(edits.length, before, 'repeat does not add a second reader or consume capacity');
  }
}
await click(five, 400, 'سادس', '', 'five');
assert(!answers.at(-1).text.includes(secret));

const everyone = choices[5].reply_markup.inline_keyboard[0][0].callback_data;
assert.equal(choices[5].reply_markup.inline_keyboard[0][0].text, '🔓 فتح الهمسة • 0');
messages.length = 0;
for (let n = 1; n <= 4; n++) {
  await click(everyone, 500 + n, `شخص ${n}`, `user${n}`, 'public');
  assert.deepEqual(buttons().map((r: any[]) => r.map(b => b.text)), [[`🔓 فتح الهمسة • ${n}`]]);
  assert(!JSON.stringify(edits.at(-1)).includes(`شخص ${n}`));
  assert(!JSON.stringify(edits.at(-1)).includes(secret));
  assert.equal(messages.at(-1).chat, '111');
  assert.equal(messages.at(-1).text, `👀 فتح همستك العامة\nالاسم: <a href="tg://user?id=${500 + n}">شخص ${n}</a>\nاليوزر: @user${n}`);
  assert.equal(messages.at(-1).parseMode, 'HTML');
  assert(!messages.at(-1).text.includes(secret));
}
// Missing usernames are described accurately and arbitrary names are escaped.
await click(everyone, 505, '<Ali & Co>\n', '', 'public');
assert.equal(messages.at(-1).text, '👀 فتح همستك العامة\nالاسم: <a href="tg://user?id=505">&lt;Ali &amp; Co&gt;</a>\nاليوزر: ما متوفر');
assert.equal(buttons()[0][0].text, '🔓 فتح الهمسة • 5');
const messagesBeforeRepeat = messages.length;
await click(everyone, 501, 'شخص 1', 'user1', 'public');
assert.equal(messages.length, messagesBeforeRepeat, 'repeat opening does not notify or count again');
await click(everyone, 111, 'صاحب الهمسة', '', 'public');
assert(answers.at(-1).text.includes(secret));
assert.equal(messages.length, messagesBeforeRepeat, 'creator preview is not a reader');

const targeted = await make('@Some_User رسالة خاصة');
assert.equal(targeted.length, 1);
assert(targeted[0].input_message_content.message_text.includes('مخصصة'));
assert(targeted[0].input_message_content.message_text.includes('@some\\_user'));
const target = targeted[0].reply_markup.inline_keyboard[0][0].callback_data;
await click(target, 700, 'غريب', 'other', 'target');
assert(!answers.at(-1).text.includes('رسالة خاصة'));
await click(target, 701, 'المستلم', 'SOME_USER', 'target');
assert(answers.at(-1).text.includes('رسالة خاصة'));
assert.deepEqual(buttons().map((r: any[]) => r.map(b => b.text)), [['✅ انقرت الهمسة']]);
assert(!JSON.stringify(edits.at(-1)).includes('المستلم'));
await click(target, 701, 'المستلم', 'SOME_USER', 'target');
assert(!answers.at(-1).text.includes('رسالة خاصة'), 'targeted one-person whisper closes after reading');

// Named multi-target whispers close once all allowed readers have opened.
const multi = await make('@User_One @User_Two متعدد');
const multiButton = multi[0].reply_markup.inline_keyboard[0][0].callback_data;
await click(multiButton, 800, 'أول', 'User_One', 'targets');
await click(multiButton, 801, 'ثاني', 'User_Two', 'targets');
assert.equal(buttons()[0][0].text, '🔒 انتهت الهمسة');
assert.deepEqual(buttons().slice(1).map((r: any[]) => r[0].text), ['أول', 'ثاني']);

// Old direct channel messages get the same behavior as inline cards.
const old = MS.createWhisperRecord({ creatorId: '111', creatorName: 'صاحب', mode: '1', text: secret });
bot.whispers.set(old.id, old);
await bot.handleExtraServicesCb({ id: 'direct', from: { id: 900, first_name: 'قديم', is_bot: false }, message: { message_id: 55, chat: { id: -100123, type: 'channel' } } }, `wh:open:${old.id}`);
assert.equal(edits.at(-1).chat, '-100123');
assert.deepEqual(buttons().map((r: any[]) => r.map(b => b.text)), [['قديم']]);

// Concurrent opens must paint in order even if the first Telegram edit is slow.
const concurrent = await make('سر للتزامن');
const concurrentButton = concurrent[5].reply_markup.inline_keyboard[0][0].callback_data;
let release!: () => void;
const gate = new Promise<void>(resolve => { release = resolve; });
let inFlight = 0;
const painted: string[] = [];
bot.editInlineMessageText = async (_id: string, _text: string, kb: any[][]) => {
  inFlight++;
  assert.equal(inFlight, 1, 'edits to one card are serialized');
  if (!painted.length) await gate;
  painted.push(kb[0][0].text);
  inFlight--;
  return { ok: true };
};
const p1 = click(concurrentButton, 901, 'واحد', '', 'race');
const p2 = click(concurrentButton, 902, 'اثنين', '', 'race');
await new Promise(resolve => setTimeout(resolve, 0));
release();
await Promise.all([p1, p2]);
assert.deepEqual(painted, ['🔓 فتح الهمسة • 1', '🔓 فتح الهمسة • 2']);

const restored: any = new TelegramBotManager('TEST:TOKEN');
restored.importState(bot.exportState());
const base = everyone.split(':')[2];
assert.equal(restored.inlineWhisperChoices.get(base).inlineChoices.all.openedBy.length, 5);
console.log('Whisper cards: first, targeted, 5-person, public privacy, repeat readers, direct cards, persistence and concurrent edits passed (Telegram mocked).');
