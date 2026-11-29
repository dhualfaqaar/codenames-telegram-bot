import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import * as GG from '../src/services/groupGamesEngine';
import * as MS from '../src/services/mediaServicesEngine';

const calls: Array<{ method: string; body: any }> = [];
globalThis.fetch = (async (input: any, init?: any) => {
  const method = String(input).split('/').pop()!;
  let body: any = {};
  if (typeof init?.body === 'string') body = JSON.parse(init.body);
  calls.push({ method, body });
  if (method === 'getMe') return Response.json({ ok: true, result: { id: 1, is_bot: true, first_name: 'Bot', username: 'testbot' } });
  if (method === 'getChatMember') return Response.json({ ok: true, result: { status: 'member' } });
  return Response.json({ ok: true, result: { message_id: 1, chat: { id: body.chat_id || 111 } } });
}) as typeof fetch;
const bot: any = new TelegramBotManager('TEST:TOKEN', '42', true);
const user = { id: 111, first_name: 'Owner', is_bot: false };
const query = async (text: string) => {
  calls.length = 0;
  await bot.handleInlineQuery({ id: 'iq', from: user, query: text });
  const call = calls.find(c => c.method === 'answerInlineQuery');
  assert(call, `missing inline response for ${text}`);
  return call.body;
};
const cb = (id: number, username: string, data: string, inline = 'inline-message') => ({
  id: `c${id}`, from: { id, username, first_name: username, is_bot: false }, inline_message_id: inline, data
});
const answer = () => calls.filter(c => c.method === 'answerCallbackQuery').at(-1)?.body;
const lastEdit = () => calls.filter(c => c.method === 'editMessageText').at(-1)?.body;

const home = await query('');
assert.equal(home.button.start_parameter, 'inline_games');
assert(home.is_personal);
assert(home.results.length > 20 && home.results.length <= 50);
assert(home.results.some((x: any) => x.id === 'gq:flags:normal'));
assert(home.results.some((x: any) => x.id.startsWith('st:duo:')));
assert(!calls.some(c => c.method === 'sendMessage'), 'the query itself must not send anything');
const ownerBot: any = new TelegramBotManager('TEST:TOKEN', '42', true);
calls.length = 0;
await ownerBot.handleMessage({ message_id: 1, date: 0, chat: { id: 42, type: 'private' }, from: { id: 42, first_name: 'Owner', is_bot: false }, text: '/start inline_games' });
const menuMessage = calls.find(c => c.method === 'sendMessage');
assert(menuMessage?.body.reply_markup.inline_keyboard.flat().some((x: any) => x.callback_data === 'hub:group'));
assert(menuMessage?.body.reply_markup.inline_keyboard.flat().some((x: any) => x.callback_data === 'hub:duo'));


for (const [input, expected] of [
  ['cn', 'cn'], ['rps 15', 'rps 15'], ['gq speed flags', 'gq speed flags'],
  ['gq mm', 'gq mm'], ['trn football 16', 'trn football 16'],
  ['arx bs2', 'arx battleship_2v2'], ['ge animals', 'ge animals'],
  ['st group', 'st group'], ['chess', 'chess'], ['measure loyalty', 'measure loyalty'],
] as const) {
  const data = await query(input);
  const buttons = data.results[0]?.reply_markup?.inline_keyboard?.flat() || [];
  const replay = buttons.find((b: any) => b.text === 'اللعب مرة أخرى');
  assert(replay, `missing replay for ${input}`);
  // Arena's canonical code is returned in the result ID; it must resolve to the same card.
  if (input.startsWith('arx ')) {
    const replayed = await query(replay.switch_inline_query_chosen_chat.query);
    assert.equal(replayed.results[0].id, data.results[0].id);
  } else assert.equal(replay.switch_inline_query_chosen_chat.query, expected);
  assert(replay.switch_inline_query_chosen_chat.allow_user_chats);
  assert(replay.switch_inline_query_chosen_chat.allow_group_chats);
  assert(replay.switch_inline_query_chosen_chat.allow_channel_chats);
}

const secret = 'كلام سري ومهم';
const options = await query(`همسة ${secret}`);
assert.equal(options.results.length, 6);
assert.equal(new Set(options.results.map((x: any) => x.id)).size, 6);
for (const result of options.results) {
  assert(!JSON.stringify(result).includes(secret), 'secret must not be in public result or button');
}
assert.equal(bot.inlineWhisperChoices.size, 1, 'all modes for a query share one stored secret');
const first = options.results[0].reply_markup.inline_keyboard[0][0].callback_data;
const two = options.results[1].reply_markup.inline_keyboard[0][0].callback_data;
const restored: any = new TelegramBotManager('TEST:TOKEN', '42', true);
restored.importState(bot.exportState());
calls.length = 0;
await restored.handleExtraServicesCb(cb(222, 'guestone', first), first);
assert(answer().text.includes(secret));
assert(lastEdit().text.includes('مغلقة'));
await restored.handleExtraServicesCb(cb(333, 'guesttwo', first), first);
assert(!answer().text.includes(secret));
await restored.handleExtraServicesCb(cb(333, 'guesttwo', two, 'another-message'), two);
assert(answer().text.includes(secret), 'one mode must not lock the other mode');
const saved: any = new TelegramBotManager('TEST:TOKEN', '42', true);
saved.importState(restored.exportState());
await saved.handleExtraServicesCb(cb(444, 'guestthree', first), first);
assert(!answer().text.includes(secret), 'locked state persists after restart');

const targeted = await query('همسة @Some_User نص مخفي');
assert.equal(targeted.results.length, 1);
const targetButton = targeted.results[0].reply_markup.inline_keyboard[0][0].callback_data;
assert(targeted.results[0].input_message_content.message_text.includes('@some\\_user'));
calls.length = 0;
await bot.handleExtraServicesCb(cb(555, 'stranger', targetButton), targetButton);
assert(!answer().text.includes('نص مخفي'));
await bot.handleExtraServicesCb(cb(666, 'SOME_USER', targetButton), targetButton);
assert(answer().text.includes('نص مخفي'));
const forged = targetButton.replace(/:1$/, ':all');
await bot.handleExtraServicesCb(cb(555, 'stranger', forged), forged);
assert(!answer().text.includes('نص مخفي'), 'target cannot be bypassed by changing mode');
assert.equal((await query('همسة @bad نص')).results.length, 0, 'invalid username must fail closed');
assert.equal((await query('همسة @Some_User')).results.length, 0, 'no text means no whisper');
assert.equal((await query('همسة ' + 'x'.repeat(196))).results.length, 0);
const previousSize = bot.inlineWhisperChoices.size;
assert.equal((await query('just a search')).results.length, 0);
assert.equal(bot.inlineWhisperChoices.size, previousSize, 'unknown searches do not persist secrets');
// Generating many inline previews cannot evict previously published old-style whispers.
const old = MS.createWhisperRecord({ creatorId: '111', creatorName: 'Owner', mode: 'first', text: 'old secret' });
bot.whispers.set(old.id, old);
for (let i = 0; i < 510; i++) await query(`همسة preview${i}`);
assert(bot.whispers.has(old.id));
assert.equal(bot.inlineWhisperChoices.size, 500);


// A painted quiz must keep its variant in the replay destination.
const game = GG.createQuiz('-100123', 'قناة', 'flags', true, '111');
game.messageId = 99;
await bot.paintQuiz(game);
const replay = lastEdit().reply_markup.inline_keyboard.flat().find((x: any) => x.text === 'اللعب مرة أخرى');
assert.equal(replay.switch_inline_query_chosen_chat.query, 'gq speed flags');
console.log('Inline whisper and replay checks passed (Telegram mocked).');
