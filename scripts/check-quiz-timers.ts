import assert from 'node:assert/strict';
import { TelegramBotManager } from '../server/telegramBot';
import * as GG from '../src/services/groupGamesEngine';
import * as ARX from '../src/services/arenaGamesEngine';
import * as TRN from '../src/services/tournamentEngine';
const { BotState } = await (new Function('url', 'return import(url)'))(new URL('../worker/index.ts', import.meta.url).href);

const realNow = Date.now;
let now = 1_700_000_000_000;
Date.now = () => now;
const bot = (): any => {
  const b: any = new TelegramBotManager('TEST:TOKEN', '42', true);
  b.withBotFooter = async (text: string) => text;
  b.processFootballAlerts = async () => {};
  b.bookCatalogNeedsMore = () => false;
  b.hasActiveFootballAlerts = () => false;
  return b;
};
const game = (kind: GG.QuizKind, chat = '-1001234') => {
  const g = GG.createQuiz(chat, 'قناة', kind, false, '111');
  g.messageId = 99;
  GG.quizJoin(g, '111', 'واحد'); GG.quizJoin(g, '222', 'اثنين');
  assert(GG.quizStart(g).ok);
  return g;
};
const finish = (g: GG.QuizGame) => {
  GG.quizAnswer(g, '111', 'واحد', g.correctIdx);
  GG.quizAnswer(g, '222', 'اثنين', g.correctIdx);
  assert.equal(g.status, 'result');
};
const ok = { ok: true, result: { message_id: 99 } };
try {
  assert.equal(GG.ROUND_MS, 15_000);
  assert.equal(GG.RESULT_MS, 1_800);
  // Every quiz kind uses the same answer/result/deadline path, including cars fallback.
  for (const kind of Object.keys(GG.QUIZ_KINDS) as GG.QuizKind[]) {
    const b = bot(), g = game(kind); b.gqGames.set(g.chatId, g);
    b.editMessageText = async () => ok;
    b.paintCarQuizPhoto = async () => false;
    assert.equal(g.roundDeadline, now + 15_000, kind);
    GG.quizAnswer(g, '111', 'واحد', g.correctIdx);
    assert.equal(g.status, 'playing', `${kind}: waits for all players`);
    GG.quizAnswer(g, '222', 'اثنين', (g.correctIdx + 1) % g.options.length);
    assert.equal(g.status, 'result', kind);
    assert.equal(g.resultDeadline, now + 1_800, kind);
    assert.deepEqual(GG.quizKeyboard(g), [], `${kind}: no between-round button`);
    const resultText = GG.renderQuiz(g);
    assert(resultText.includes('✅') && resultText.includes('❌'), `${kind}: correct and wrong shown`);
    now = g.resultDeadline! - 1;
    await b.processQuizTimers(); assert.equal(g.round, 1, kind);
    now++; await b.processQuizTimers();
    assert.equal(g.round, 2, kind); assert.equal(g.status, 'playing', kind);
    assert.equal(g.roundDeadline, now + GG.ROUND_MS, kind);
  }

  // Speed mode still closes on the first correct answer, but has no waiting button.
  const speed = GG.createQuiz('-1005555', 'قناة', 'dialects', true, '111');
  GG.quizJoin(speed, '111', 'واحد'); GG.quizJoin(speed, '222', 'اثنين');
  assert(GG.quizStart(speed).ok);
  GG.quizAnswer(speed, '111', 'واحد', speed.correctIdx);
  assert.equal(speed.status, 'result');
  assert.equal(speed.resultDeadline, now + 1_800);
  assert.deepEqual(GG.quizKeyboard(speed), []);

  // Tournament interludes keep their previous timing; quiz timing is independent.
  const tournamentTiming = TRN.createTournamentLobby('timing', '-1005556', 'قناة', 'rps', 8);
  TRN.joinTournament(tournamentTiming, '111', 'واحد');
  TRN.joinTournament(tournamentTiming, '222', 'اثنين');
  assert(TRN.startTournament(tournamentTiming).ok);
  const fixture = tournamentTiming.fixtures[tournamentTiming.currentMatchIdx];
  TRN.handleTournamentRpsMove(tournamentTiming, fixture.p1.id, 'r');
  TRN.handleTournamentRpsMove(tournamentTiming, fixture.p2.id, 'r');
  assert.equal(tournamentTiming.status, 'between');
  assert.equal(tournamentTiming.resultDeadline, now + 2_000);

  // Model Cloudflare's consuming the scheduled alarm before each alarm() call.
  const storageMap = new Map<string, any>();
  let alarm: number | null = null;
  const storage: any = { get: async (k: string) => storageMap.get(k), put: async (k: string, v: any) => storageMap.set(k, structuredClone(v)), getAlarm: async () => alarm, setAlarm: async (t: number) => { alarm = t; }, deleteAlarm: async () => { alarm = null; } };
  const w: any = new BotState({ storage }, {});
  const b = bot(); const g = game('dialects'); b.gqGames.set(g.chatId, g); finish(g);
  let fail = true, edits = 0;
  b.editMessageText = async () => { edits++; return fail ? { ok: false, description: 'Too Many Requests' } : ok; };
  w.bot = b; w.stateStore = { save: async (s: any) => storage.put('state', s) };
  await w.syncAlarm(b); assert.equal(alarm, g.resultDeadline);
  now = alarm!; alarm = null; await w.alarm();
  assert.equal(g.round, 2); assert.equal(g.boardRetryAt, now + 2000); assert.equal(alarm, g.boardRetryAt);
  assert.equal(g.boardRetryRemaining, GG.ROUND_MS);
  const callback = { id: 'x', from: { id: 111, first_name: 'واحد' }, message: { chat: { id: -1001234 }, message_id: 99 } };
  b.answerCallbackQuery = async () => {};
  await b.handleGroupQuizCb(callback, 'gqa:0:dialects:normal:-1001234');
  assert.equal(g.players[0].done, false, 'stale buttons cannot answer an undelivered question');
  // Rehydrate from persisted state in a fresh DO and keep retries from skipping a round.
  const b2 = bot(); b2.importState(structuredClone(storageMap.get('state')));
  const restored = b2.gqGames.get(g.chatId) as GG.QuizGame;
  b2.editMessageText = async () => { edits++; return fail ? { ok: false, description: 'Too Many Requests' } : ok; };
  const w2: any = new BotState({ storage }, {}); w2.bot = b2; w2.stateStore = { save: async (s: any) => storage.put('state', s) };
  now = alarm!; alarm = null; await w2.alarm();
  assert.equal(restored.round, 2); assert.equal(restored.boardRetryCount, 2); assert.equal(alarm, now + 4000);
  fail = false; now = alarm!; alarm = null; await w2.alarm();
  assert.equal(restored.round, 2); assert.equal(restored.boardRetryAt, undefined);
  assert.equal(restored.roundDeadline, now + GG.ROUND_MS); assert.equal(alarm, restored.roundDeadline);
  assert.equal(edits, 3);

  // Inline and private boards retry safely; don't resend a DM on transient errors.
  const inline = bot(), ig = game('flags'); delete ig.messageId; ig.inlineMessageId = 'inline'; inline.gqGames.set(ig.chatId, ig);
  let inlineFails = true;
  inline.editInlineMessageText = async () => inlineFails ? { ok: false, description: 'temporary' } : { ok: false, description: 'message is not modified' };
  finish(ig); now = ig.resultDeadline!; await inline.processQuizTimers();
  assert(ig.boardRetryAt); inlineFails = false; now = ig.boardRetryAt!; await inline.processQuizTimers();
  assert.equal(ig.boardRetryAt, undefined); assert.equal(ig.roundDeadline, now + GG.ROUND_MS);
  const privateBot = bot(), pg = game('flags', 'rnd_123'); pg.privateMatch = true; delete pg.messageId;
  pg.players[0].dmMessageId = 10; pg.players[1].dmMessageId = 11; privateBot.gqGames.set(pg.chatId, pg);
  let sends = 0, privateFail = true;
  privateBot.editMessageText = async (id: string) => id === '111' && privateFail ? { ok: false, description: 'temporary' } : ok;
  privateBot.sendMessage = async () => { sends++; return ok; };
  finish(pg); now = pg.resultDeadline!; await privateBot.processQuizTimers();
  assert(pg.boardRetryAt); assert.equal(sends, 0);
  privateFail = false; now = pg.boardRetryAt!; await privateBot.processQuizTimers();
  assert.equal(pg.boardRetryAt, undefined); assert.equal(sends, 0);

  // A tap wakes an overdue result even when the alarm was missed.
  const wake = bot(), wg = game('dialects'); wake.gqGames.set(wg.chatId, wg);
  wake.editMessageText = async () => ok; wake.answerCallbackQuery = async () => {};
  finish(wg); now = wg.resultDeadline!;
  await wake.handleGroupQuizCb(callback, 'gqv:dialects:normal:-1001234');
  assert.equal(wg.round, 2);

  // A result button from a stale board must repaint the current state, not silently do nothing.
  let repaints = 0;
  wake.editMessageText = async () => { repaints++; return ok; };
  now = wg.roundDeadline! + 1000;
  await wake.handleGroupQuizCb(callback, 'gqv:dialects:normal:-1001234');
  assert.equal(wg.round, 2); assert.equal(repaints, 1);
  assert.equal(wg.roundDeadline, now + GG.ROUND_MS);
  // Legacy result games without a recorded deadline can also recover on a tap.
  const old = game('dialects', '-1009876'); old.messageId = 88; finish(old);
  delete old.resultDeadline; wake.gqGames.set(old.chatId, old);
  await wake.handleGroupQuizCb(callback, 'gqv:dialects:normal:-1009876');
  assert.equal(old.round, 2);

  // The short handoff is tied to the exact result, and cannot skip a new round
  // when the real alarm or a manual wake already processed it.
  const hb = bot(), hg = game('dialects'); hb.gqGames.set(hg.chatId, hg);
  hb.editMessageText = async () => ok;
  const update = { callback_query: { data: `gqa:0:dialects:normal:${hg.chatId}` } };
  assert.equal(hb.quizResultWakeForUpdate(update), null);
  finish(hg);
  const token = hb.quizResultWakeForUpdate(update);
  assert(token);
  assert.equal(await hb.processQuizResultWake(token), false); // never before result deadline
  now = token.deadline;
  assert.equal(await hb.processQuizResultWake(token), true);
  assert.equal(hg.round, 2);
  assert.equal(await hb.processQuizResultWake(token), false); // competing alarm/wakeup
  assert.equal(hg.round, 2);
  const stale = game('dialects'); stale.createdAt = token.createdAt + 1; finish(stale);
  hb.gqGames.set(stale.chatId, stale);
  assert.equal(await hb.processQuizResultWake(token), false); // replaced game
  const inl = game('dialects', 'gq_i_abc'); delete inl.messageId; inl.inlineMessageId = 'test-inline';
  hb.gqGames.set(inl.chatId, inl); finish(inl);
  assert.equal(hb.quizResultWakeForUpdate({ callback_query: { data: 'gqa:0:dialects:normal:auto', inline_message_id: 'test-inline' } }).chatId, inl.chatId);

  // A slow successful delivery must not consume the next question's 15 seconds.
  const slow = bot(), sg = game('dialects'); slow.gqGames.set(sg.chatId, sg);
  slow.editMessageText = async () => { now += 20_000; return ok; };
  finish(sg); now = sg.resultDeadline!; await slow.processQuizTimers();
  assert.equal(sg.roundDeadline, now + GG.ROUND_MS);

  // Other families share the scheduler: check a real arena and tournament transition.
  const other = bot(); other.getBotUsername = async () => 'bot'; other.editMessageText = async () => ok;
  const arena = ARX.createArenaLobby('-1008888', 'قناة', 'memory_colors');
  arena.messageId = 55;
  ARX.arenaJoin(arena, '111', 'واحد'); ARX.arenaJoin(arena, '222', 'اثنين');
  assert(ARX.arenaStart(arena).ok);
  other.arenaGames.set(arena.id, arena);
  const tour = TRN.createTournamentLobby('t1', '-1009999', 'قناة', 'rps', 8);
  tour.messageId = 56;
  TRN.joinTournament(tour, '111', 'واحد'); TRN.joinTournament(tour, '222', 'اثنين');
  assert(TRN.startTournament(tour).ok);
  other.tournamentGames.set(tour.id, tour);
  assert.equal(other.getNextQuizDeadline(), Math.min(arena.deadline!, tour.roundDeadline!));
  now = arena.deadline!; const previous = arena.status; await other.processQuizTimers();
  assert.notEqual(arena.status, previous);
  now = tour.roundDeadline!; await other.processQuizTimers();
  assert(tour.status === 'between' || tour.status === 'playing' || tour.status === 'finished');
  assert(tour.roundDeadline !== now);

  // Arena and tournament also pause on a rejected edit; their pending update
  // survives export/import and stale buttons cannot act on a hidden round.
  for (const family of ['arena', 'tournament'] as const) {
    const tb = bot(); tb.getBotUsername = async () => 'testbot';
    let rejectEdit = true;
    tb.editMessageText = async () => rejectEdit ? { ok: false, description: 'Too Many Requests' } : ok;
    tb.answerCallbackQuery = async () => {};
    let current: any;
    if (family === 'arena') {
      current = ARX.createArenaLobby('-1007777', 'قناة', 'memory_colors'); current.messageId = 77;
      ARX.arenaJoin(current, '111', 'واحد'); ARX.arenaJoin(current, '222', 'اثنين');
      assert(ARX.arenaStart(current).ok); tb.arenaGames.set(current.chatId, current);
      now = current.deadline;
    } else {
      current = TRN.createTournamentLobby('retrytest', '-1007777', 'قناة', 'rps', 8); current.messageId = 77;
      TRN.joinTournament(current, '111', 'واحد'); TRN.joinTournament(current, '222', 'اثنين');
      assert(TRN.startTournament(current).ok); tb.tournamentGames.set(current.id, current);
      now = current.roundDeadline;
    }
    await tb.processQuizTimers();
    assert(current.boardRetryAt, family);
    const status = current.status, round = current.round;
    const cb = { id: 'busy', from: { id: 111, first_name: 'واحد' }, message: { chat: { id: -1007777 }, message_id: 77 } };
    if (family === 'arena') await tb.handleArenaCb(cb, 'arx:act:opt:0:-1007777');
    else await tb.handleTournamentCallback(cb, 'trn:r:retrytest:r');
    assert.equal(current.status, status); assert.equal(current.round, round);
    now = current.boardRetryAt - 1; await tb.processQuizTimers();
    assert.equal(current.status, status);
    const restoredBot = bot(); restoredBot.importState(structuredClone(tb.exportState()));
    restoredBot.getBotUsername = async () => 'testbot';
    restoredBot.editMessageText = async () => ok;
    current = family === 'arena' ? restoredBot.arenaGames.get('-1007777') : restoredBot.tournamentGames.get('retrytest');
    now = current.boardRetryAt; await restoredBot.processQuizTimers();
    assert.equal(current.status, status, family);
    assert.equal(current.boardRetryAt, undefined, family);
    const deadline = family === 'arena' ? current.deadline : current.status === 'between' ? current.resultDeadline : current.roundDeadline;
    assert(deadline > now, family);
    rejectEdit = false;
  }

  // Overlapping syncs cannot overwrite a newer earlier deadline with a stale one.
  let current: number | null = null, release!: () => void, entered!: () => void;
  const waiting = new Promise<void>(r => { release = r; });
  const started = new Promise<void>(r => { entered = r; });
  let first = true;
  const raceStore: any = { getAlarm: async () => current, setAlarm: async (v: number) => { if (first) { first = false; entered(); await waiting; } current = v; }, deleteAlarm: async () => { current = null; } };
  const rw: any = new BotState({ storage: raceStore }, {});
  let deadline = now + 20_000;
  const rb: any = { getNextReminderDeadline: () => null, processReminders: async () => {}, getNextPlaylistDeadline: () => null, processPlaylists: async () => {}, getNextQuizDeadline: () => deadline, bookCatalogNeedsMore: () => false, hasActiveFootballAlerts: () => false };
  const a = rw.syncAlarm(rb); await started; deadline = now + 2_000; const c = rw.syncAlarm(rb); release(); await Promise.all([a, c]);
  assert.equal(current, deadline);
  console.log(`Quiz timers: ${Object.keys(GG.QUIZ_KINDS).length} kinds, alarm race, retry/restart, inline/private, arena/tournament and wake-up passed (mocked Telegram and DO storage).`);
} finally { Date.now = realNow; }
