import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import * as WK from '../src/services/whoKnowsEngine';

const bot: any = new TelegramBotManager('TEST:TOKEN', '999', true);
bot.ensureCommandsSynced = async () => {};
bot.hasRequiredChannelMembership = async () => true;
bot.botInfo = { id: 7, username: 'testbot', first_name: 'Bot', is_bot: true };
bot.getBotUsername = async () => 'testbot';
let nextMessage = 100;
const sent: Array<{ chat: string; text: string; id: number }> = [];
bot.sendMessage = async (chat: string, text: string) => {
  const id = nextMessage++;
  sent.push({ chat, text, id });
  return { ok: true, result: { message_id: id } };
};
bot.editMessageText = async () => ({ ok: true });
bot.editInlineMessageText = async () => ({ ok: true });
bot.sendMessageRaw = async () => ({ ok: true });
bot.withBotFooter = async (text: string) => text;
let forwardCount = 0;
bot.forwardToOwnerInbox = async () => { forwardCount++; };
let updateId = 1;
const send = async (uid: number, text: string, reply?: any) => {
  await bot.handleUpdate({ update_id: updateId++, message: {
    message_id: nextMessage++, date: 0, chat: { id: uid, type: 'private' },
    from: { id: uid, first_name: `لاعب ${uid}`, is_bot: false }, text,
    ...(reply ? { reply_to_message: reply } : {})
  } });
};
const botReply = (id: number, text = '') => ({ message_id: id, date: 0, chat: { id: 111, type: 'private' }, from: { id: 7, username: 'testbot', first_name: 'Bot', is_bot: true }, text });
const plainPrompt = (game: WK.WKGame, uid: string) => {
  // Telegram delivers the parsed MarkdownV2 as plain text in reply_to_message.
  return WK.renderWKPrompt(game, uid)!.text.replace(/\\([_*[\]()~`>#+\-=|{}.!\\])/g, '$1').replace(/[*_]/g, '');
};
const game = WK.createWKGame('-100123', 'قناة');
WK.wkJoin(game, '111', 'أول');
WK.wkJoin(game, '222', 'ثاني');
game.status = 'answering';
game.privateMatch = true;
bot.wkGames.set(game.chatId, game);
const first = game.players[0];
const second = game.players[1];
await bot.sendWKCurrentPrompt(game, '111');
await bot.sendWKCurrentPrompt(game, '222');
assert(first.answerPromptId && second.answerPromptId);

// A reply to the current question is accepted, even while unrelated workflows
// are waiting; they must not consume or receive the private answer.
const firstId = first.answerPromptId!;
const firstText = plainPrompt(game, '111');
let otherFlow = 0;
bot.pendingWhispers.set('111', { step: 'awaiting_text', mode: 'all' });
bot.handleWhisperTextStep = async () => { otherFlow++; };
bot.awaitingClueWord.set('111', 'other-game');
bot.handleClueWordInput = async () => { otherFlow++; };
await send(111, 'بيتزا', botReply(firstId, firstText));
assert.deepEqual(first.answers, ['بيتزا']);
assert.notEqual(first.answerPromptId, firstId);
assert.equal(otherFlow, 0);
assert.equal(forwardCount, 0);
assert(bot.pendingWhispers.has('111') && bot.awaitingClueWord.has('111'));
bot.pendingWhispers.delete('111');
bot.awaitingClueWord.delete('111');

// No-reply text retains the existing route, for both participants.
await send(111, 'أزرق');
assert.equal(first.answers.length, 2);
await send(222, 'دولمة');
assert.equal(second.answers.length, 1);
const secondId = second.answerPromptId!;
await send(222, 'أحمر', botReply(secondId, plainPrompt(game, '222')));
assert.equal(second.answers.length, 2);
assert.equal(forwardCount, 0);

// A reply to an old question must not consume the next answer or be leaked to
// the owner; a reply to an unrelated message keeps its old routing behavior.
const currentId = first.answerPromptId;
await send(111, 'رد متأخر', botReply(firstId, firstText));
assert.equal(first.answers.length, 2);
assert.equal(first.answerPromptId, currentId);
assert.equal(forwardCount, 0);
assert(sent.at(-1)?.text.includes('سؤال سابق'));
await send(111, 'جواب لخدمة ثانية', botReply(9999, 'رسالة خدمة أخرى'));
assert.equal(first.answers.length, 2);
assert.equal(forwardCount, 1, 'unrelated replies retain normal inbox routing');

// Export/import keeps current prompt IDs; previously sent questions without
// an ID are recognized by the bot author and the current question text.
const stored = bot.exportState();
const restored: any = new TelegramBotManager('TEST:TOKEN', '999', true);
restored.importState(stored);
const saved = restored.wkGames.get(game.chatId);
assert.equal(saved.players[0].answerPromptId, currentId);
const legacy = WK.createWKGame('-100456', 'قديمة');
WK.wkJoin(legacy, '333', 'قديم');
WK.wkJoin(legacy, '444', 'ثاني');
legacy.status = 'answering';
legacy.privateMatch = true;
bot.wkGames.set(legacy.chatId, legacy);
const legacyText = plainPrompt(legacy, '333');
const legacyReply = { ...botReply(8765, legacyText), chat: { id: 333, type: 'private' } };
await send(333, 'قهوة', legacyReply);
assert.equal(legacy.players[0].answers.length, 1);
const previous = legacy.players[0].answers.length;
const fake = { ...botReply(8766, plainPrompt(legacy, '333')), from: { id: 42, is_bot: true, first_name: 'Other bot' } };
await send(333, 'لا ينحسب', fake);
assert.equal(legacy.players[0].answers.length, previous, 'another bot cannot impersonate a legacy prompt');

// A player in multiple games is routed by the actual prompt ID, not map order.
const other = WK.createWKGame('-100789', 'ثانية');
WK.wkJoin(other, '111', 'أول');
WK.wkJoin(other, '555', 'ثاني');
other.status = 'answering';
other.privateMatch = true;
bot.wkGames.set(other.chatId, other);
await bot.sendWKCurrentPrompt(other, '111');
await send(111, 'شاي', botReply(other.players[0].answerPromptId!, plainPrompt(other, '111')));
assert.equal(other.players[0].answers.length, 1);
assert.equal(first.answers.length, 2);

// Two games can have identical current questions; an exact prompt ID wins.
const matchA = WK.createWKGame('-100810', 'أولى');
WK.wkJoin(matchA, '930', 'مشترك');
WK.wkJoin(matchA, '931', 'ثاني');
matchA.status = 'answering';
matchA.privateMatch = true;
const matchB = WK.createWKGame('-100811', 'ثانية');
WK.wkJoin(matchB, '930', 'مشترك');
WK.wkJoin(matchB, '932', 'ثاني');
matchB.questions = matchA.questions;
matchB.status = 'answering';
matchB.privateMatch = true;
bot.wkGames.set(matchA.chatId, matchA);
bot.wkGames.set(matchB.chatId, matchB);
await bot.sendWKCurrentPrompt(matchA, '930');
await bot.sendWKCurrentPrompt(matchB, '930');
await send(930, 'بيتزا', botReply(matchB.players[0].answerPromptId!, plainPrompt(matchB, '930')));
assert.equal(matchA.players[0].answers.length, 0);
assert.equal(matchB.players[0].answers.length, 1);

// A reply to the owner's moderation inbox must keep its original meaning.
const ownerGame = WK.createWKGame('-100654', 'المالك');
WK.wkJoin(ownerGame, '999', 'المالك');
WK.wkJoin(ownerGame, '888', 'لاعب');
ownerGame.status = 'answering';
ownerGame.privateMatch = true;
bot.wkGames.set(ownerGame.chatId, ownerGame);
await bot.sendWKCurrentPrompt(ownerGame, '999');
bot.inboxMap.set('9001', '1357');
let banned = '';
bot.setBanned = async (id: string) => { banned = id; };
await send(999, 'حظر', botReply(9001, 'رسالة شخص آخر'));
assert.equal(banned, '1357');
assert.equal(ownerGame.players[0].answers.length, 0);

// Simultaneous replies to one question cannot consume the next question.
const race = WK.createWKGame('-100222', 'تزامن');
WK.wkJoin(race, '901', 'أول');
WK.wkJoin(race, '902', 'ثاني');
race.status = 'answering';
race.privateMatch = true;
bot.wkGames.set(race.chatId, race);
await bot.sendWKCurrentPrompt(race, '901');
const raceId = race.players[0].answerPromptId!;
const raceText = plainPrompt(race, '901');
let release!: () => void;
let started!: () => void;
const blocked = new Promise<void>(resolve => { release = resolve; });
const startedPromise = new Promise<void>(resolve => { started = resolve; });
const originalSend = bot.sendMessage;
bot.sendMessage = async (chat: string, text: string, ...rest: any[]) => {
  if (chat === '901' && text.includes('السؤال 2')) { started(); await blocked; }
  return originalSend(chat, text, ...rest);
};
const one = send(901, 'بيتزا', botReply(raceId, raceText));
await startedPromise;
await send(901, 'بيتزا', botReply(raceId, raceText));
assert.equal(race.players[0].answers.length, 1);
release();
await one;
bot.sendMessage = originalSend;

// A slow Telegram send for an older question must not replace the current ID.
const delayed = WK.createWKGame('-100333', 'تأخير');
WK.wkJoin(delayed, '903', 'أول');
WK.wkJoin(delayed, '904', 'ثاني');
delayed.status = 'answering';
delayed.privateMatch = true;
bot.wkGames.set(delayed.chatId, delayed);
let finishOld!: () => void;
let oldStarted!: () => void;
const oldGate = new Promise<void>(resolve => { finishOld = resolve; });
const oldStartedPromise = new Promise<void>(resolve => { oldStarted = resolve; });
const normalSend = bot.sendMessage;
bot.sendMessage = async (chat: string, text: string, ...rest: any[]) => {
  if (chat === '903' && text.includes('السؤال 1')) { oldStarted(); await oldGate; }
  return normalSend(chat, text, ...rest);
};
const pendingOld = bot.sendWKCurrentPrompt(delayed, '903');
await oldStartedPromise;
await send(903, 'بيتزا');
const newId = delayed.players[0].answerPromptId;
assert(newId);
finishOld();
await pendingOld;
assert.equal(delayed.players[0].answerPromptId, newId);
bot.sendMessage = normalSend;

// Guessing uses one edited prompt: replies to it and ordinary text both work.
const guessing = WK.createWKGame('-100987', 'تخمين');
WK.wkJoin(guessing, '666', 'أول');
WK.wkJoin(guessing, '777', 'ثاني');
guessing.privateMatch = true;
guessing.status = 'answering';
for (let i = 0; i < guessing.questions.length; i++) {
  WK.wkSubmitSelfAnswer(guessing, '666', 'بيتزا');
  WK.wkSubmitSelfAnswer(guessing, '777', 'قهوة');
}
assert.equal(guessing.status, 'guessing');
bot.wkGames.set(guessing.chatId, guessing);
await bot.sendWKCurrentPrompt(guessing, '666');
const guessPrompt = guessing.players[0].guessMsgId!;
await send(666, 'قهوة', botReply(guessPrompt, '🃏 خمّن اختيار الطرف الثاني'));
assert.equal(guessing.players[0].guesses.length, 1);
await send(666, 'قهوة');
assert.equal(guessing.players[0].guesses.length, 2);
assert.equal(guessing.players[0].guessMsgId, guessPrompt);

console.log('Who Knows: replies, normal messages, stale and unrelated replies, pending workflows, old prompts, persistence, multiple games and guessing passed (Telegram mocked).');
