import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import * as GG from '../src/services/groupGamesEngine';
import * as MS from '../src/services/mediaServicesEngine';
import { CodenamesEngine } from '../src/services/codenamesEngine';
import * as RPS from '../src/services/rpsEngine';
import * as ARX from '../src/services/arenaGamesEngine';
import * as AU from '../src/services/amongUsEngine';
import * as MF from '../src/services/mafiaEngine';
import * as OOL from '../src/services/outOfLoopEngine';
import * as WK from '../src/services/whoKnowsEngine';
import * as STORY from '../src/services/truthLieEngine';
import * as GE from '../src/services/guessEliminationEngine';
import * as CH from '../src/services/chessGameEngine';
import * as TRN from '../src/services/tournamentEngine';
// jsdom does not ship TypeScript declarations in this project.
// @ts-expect-error Runtime dependency is installed for DOM tests.
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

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
assert.equal(home.button.text, '🤫 الهمسة والأقسام');
assert.equal(new URL(home.button.web_app.url).pathname, '/inline-menu.html');
assert.equal(new URL(home.button.web_app.url).searchParams.get('bot'), 'testbot');
assert(home.is_personal);
assert.deepEqual(home.results, [], 'the empty inline query must not show or send individual games');
assert(!calls.some(c => c.method === 'sendMessage'));
const originalUsername = bot.getBotUsername;
bot.getBotUsername = async () => undefined;
assert.equal((await query('')).button.start_parameter, 'inline_menu', 'when getMe fails, use a private-menu fallback');
bot.getBotUsername = originalUsername;

const ownerBot: any = new TelegramBotManager('TEST:TOKEN', '42', true);
calls.length = 0;
await ownerBot.handleMessage({ message_id: 1, date: 0, chat: { id: 42, type: 'private' }, from: { id: 42, first_name: 'Owner', is_bot: false }, text: '/start inline_menu' });
const menuMessage = calls.find(c => c.method === 'sendMessage');
assert.equal(menuMessage?.body.reply_markup.inline_keyboard[0][0].switch_inline_query, 'همسة ');
assert(menuMessage?.body.reply_markup.inline_keyboard.flat().some((x: any) => x.callback_data === 'hub:group'));
for (const section of ['group', 'duo', 'team', 'team3', 'team4']) {
  calls.length = 0;
  await ownerBot.handleMessage({ message_id: 2, date: 0, chat: { id: 42, type: 'private' }, from: { id: 42, first_name: 'Owner', is_bot: false }, text: `/start inline_${section}` });
  const sent = calls.find(c => c.method === 'sendMessage');
  assert(sent?.body.reply_markup.inline_keyboard.flat().some((x: any) => String(x.callback_data || '').startsWith('hub:g:')), section);
}

calls.length = 0;
await ownerBot.handleMessage({ message_id: 3, date: 0, chat: { id: 42, type: 'private' }, from: { id: 42, first_name: 'Owner', is_bot: false }, text: '/start inline_solo' });
const soloButtons = calls.find(c => c.method === 'sendMessage')?.body.reply_markup.inline_keyboard.flat();
assert(soloButtons.some((x: any) => x.callback_data === 'po:new'));
assert(soloButtons.some((x: any) => x.callback_data === 'sg:new'));
assert(soloButtons.some((x: any) => x.callback_data === 'ma:new'));
assert(soloButtons.some((x: any) => new URL(x.web_app?.url || 'https://invalid.test/').pathname === '/sudoku'));

// Exercise the actual Mini App script using a Telegram API mock.
const html = readFileSync(new URL('../public/inline-menu.html', import.meta.url), 'utf8');
const transitions: string[] = [];
const dom = new JSDOM(html, { url: home.button.web_app.url, runScripts: 'dangerously', beforeParse(window: any) {
  window.Telegram = { WebApp: { ready() {}, expand() {}, switchInlineQuery(q: string) { transitions.push(`query:${q}`); }, openTelegramLink(url: string) { transitions.push(url); } } };
} });
const document = dom.window.document;
assert.equal(document.querySelector('.list button')?.textContent?.trim().startsWith('🤫 همسة'), true);
(document.querySelector('[data-action="whisper"]') as HTMLButtonElement).click();
assert.equal(transitions[0], 'query:همسة ', 'whisper returns to the current inline composer');
(document.querySelector('[data-section="group"]') as HTMLButtonElement).click();
assert.equal(transitions[1], 'https://t.me/testbot?start=inline_group');
(document.querySelector('[data-section="solo"]') as HTMLButtonElement).click();
assert.equal(transitions[2], 'https://t.me/testbot?start=inline_solo');
assert(!transitions.some(x => x.includes('sendMessage')));
dom.window.close();

for (const input of ['cn', 'rps 15', 'gq speed flags', 'gq mm', 'trn football 16', 'arx bs2', 'ge animals', 'st group', 'chess', 'measure loyalty']) {
  const data = await query(input);
  const buttons = data.results[0]?.reply_markup?.inline_keyboard?.flat() || [];
  assert(!buttons.some((b: any) => b.text === 'اللعب مرة أخرى'), `no replay on the initial card: ${input}`);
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


// Each supported board: replay is absent in the lobby, then appears only after the actual terminal status.
const boardTests: Array<{ name: string; game: any; render: (g: any) => Promise<void>; terminal: string; replay: string }> = [
  { name: 'quiz', game: GG.createQuiz('-100123', 'قناة', 'flags', true, '111'), render: g => bot.paintQuiz(g), terminal: 'game_over', replay: 'gq speed flags' },
  { name: 'mastermind', game: GG.mmCreate('-100123', 'قناة', '111'), render: g => bot.paintMM(g), terminal: 'game_over', replay: 'gq mm' },
  { name: 'rps', game: RPS.createGame('-100123', 'قناة', 15, '111'), render: g => bot.paintRPSBoard(g), terminal: 'game_over', replay: 'rps 15' },
  { name: 'arena', game: ARX.createArenaLobby('-100123', 'قناة', 'battleship_2v2'), render: g => bot.paintArena(g), terminal: 'game_over', replay: 'arx battleship_2v2' },
  { name: 'among us', game: AU.createLobby('-100123', 'قناة'), render: g => bot.paintAmongUs(g), terminal: 'finished', replay: 'au' },
  { name: 'mafia', game: MF.createMafiaLobby('-100123', 'قناة', '111'), render: g => bot.paintMafia(g), terminal: 'finished', replay: 'mf' },
  { name: 'out of loop', game: OOL.createOOLLobby('-100123', 'قناة', '111'), render: g => bot.paintOOL(g), terminal: 'finished', replay: 'ool' },
  { name: 'who knows', game: WK.createWKGame('-100123', 'قناة'), render: g => bot.paintWKBoard(g), terminal: 'game_over', replay: 'wk' },
  { name: 'story', game: STORY.createStoryGame('-100123', 'قناة', 'group'), render: g => bot.paintStoryBoard(g), terminal: 'finished', replay: 'st group' },
  { name: 'guess', game: GE.createGuessGame('-100123', 'قناة', 'animals'), render: g => bot.paintGuessEliminationBoard(g), terminal: 'finished', replay: 'ge animals' },
  { name: 'chess', game: CH.createChessLobby('-100123', 'قناة'), render: g => bot.paintChessBoard(g), terminal: 'finished', replay: 'chess' },
  { name: 'tournament', game: TRN.createTournamentLobby('test', '-100123', 'قناة', 'football', 16), render: g => bot.paintTournament(g), terminal: 'finished', replay: 'trn football 16' },
];
for (const test of boardTests) {
  test.game.messageId = 99;
  if (test.name === 'tournament') test.game.champion = { id: '111', name: 'ناشر' };
  calls.length = 0;
  await test.render(test.game);
  let buttons = lastEdit()?.reply_markup?.inline_keyboard?.flat() || [];
  assert(!buttons.some((b: any) => b.text === 'اللعب مرة أخرى'), `${test.name} lobby has no replay`);
  test.game.status = test.terminal;
  await test.render(test.game);
  buttons = lastEdit()?.reply_markup?.inline_keyboard?.flat() || [];
  const replay = buttons.find((b: any) => b.text === 'اللعب مرة أخرى');
  assert(replay, `${test.name} final board has replay`);
  assert.equal(replay.switch_inline_query_chosen_chat.query, test.replay);
  assert(replay.switch_inline_query_chosen_chat.allow_user_chats && replay.switch_inline_query_chosen_chat.allow_group_chats && replay.switch_inline_query_chosen_chat.allow_channel_chats);
  const result = await query(test.replay);
  assert(result.results.length, `${test.name} replay must resolve`);
}
const cn = CodenamesEngine.createLobby('-100123', 'قناة', 'arabic_standard', [], '111');
assert(!(await bot.buildKeyboard(cn)).flat().some((b: any) => b.text === 'اللعب مرة أخرى'));
cn.status = 'game_over';
assert.equal((await bot.buildKeyboard(cn)).flat().find((b: any) => b.text === 'اللعب مرة أخرى').switch_inline_query_chosen_chat.query, 'cn');
// An active round, the result between rounds and an idle paused quiz are not finished.
const quiz = GG.createQuiz('-100123', 'قناة', 'flags', false, '111');
quiz.messageId = 99;
GG.quizJoin(quiz, '111', 'الناشر');
GG.quizJoin(quiz, '222', 'لاعب');
assert(GG.quizStart(quiz).ok);
for (const status of ['playing', 'result', 'paused'] as const) {
  quiz.status = status;
  await bot.paintQuiz(quiz);
  assert(!lastEdit().reply_markup.inline_keyboard.flat().some((b: any) => b.text === 'اللعب مرة أخرى'), status);
}
// A rejected measurement invitation is not a finished game.
calls.length = 0;
await bot.handleMeasurementCallback(cb(222, 'guest', 'measure:reject:love:111', 'rejected-measure'), 'measure:reject:love:111');
assert(!lastEdit().reply_markup.inline_keyboard.flat().some((b: any) => b.text === 'اللعب مرة أخرى'));
console.log('Inline sections, whisper and post-game replay checks passed (Telegram mocked).');
