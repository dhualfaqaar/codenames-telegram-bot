import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TelegramBotManager } from '../server/telegramBot';
import { MEASUREMENT_GAMES, MEASUREMENT_META, MEASUREMENT_GRID_SIZE, renderMeasurementBoard, renderMeasurementInvitation, renderMeasurementRejection, renderMeasurementResult } from '../src/services/measurementGames';
import { randomMeasurementComment, randomMeasurementComments } from '../src/services/measurementComments';

const bot: any = new TelegramBotManager('TEST:TOKEN');
bot.getBotUsername = async () => 'testbot';
let result: any;
let edits: any[] = [];
let answers: any[] = [];
let failEdit = false;
bot.answerInlineQuery = async (_id: string, cards: any[]) => { result = cards; return { ok: true }; };
bot.answerCallbackQuery = async (_id: string, text: string, alert: boolean) => { answers.push({ text, alert }); return { ok: true }; };
bot.editInlineMessageText = async (id: string, text: string, keyboard: any[][], parseMode: string) => {
  edits.push({ id, text, keyboard, parseMode });
  return { ok: !failEdit };
};
bot.editMessageText = async (id: string, message: number, text: string, keyboard: any[][], parseMode: string) => {
  edits.push({ id, message, text, keyboard, parseMode });
  return { ok: !failEdit };
};
const cb = (id: number, data: string, inline = 'inline-A') => ({
  id: `query-${id}`, from: { id, first_name: id === 222 ? 'ضيف' : `Player${id}`, last_name: id === 222 ? 'ثاني' : undefined }, inline_message_id: inline, data
});
const press = async (id: number, data: string, inline = 'inline-A') => {
  await bot.handleMeasurementCallback(cb(id, data, inline), data);
};

const categories = await bot.buildGamesMenu('duo');
assert(categories.keyboard.flat().some((item: any) => item.callback_data === 'hub:measure'));
const menu = await bot.buildGamesMenu('measure');
assert.equal(menu.text, '*ألعاب القياس*');
assert.equal(Object.keys(MEASUREMENT_GAMES).length, 39);
assert.equal(MEASUREMENT_GRID_SIZE, 36);
assert.equal(MEASUREMENT_GAMES.average, 'قياس معدل السادس');
assert.equal(MEASUREMENT_GAMES.dignity, 'قياس الكرامة');
assert.equal(MEASUREMENT_META.dignity.mode, 'individual');
assert.equal(MEASUREMENT_META.dignity.emoji, '🫡');
assert.equal(MEASUREMENT_META.fahawa.mode, 'individual');
assert.equal(MEASUREMENT_META.sourness.mode, 'individual');
assert.equal(MEASUREMENT_META.beauty.mode, 'individual');
assert.equal(MEASUREMENT_META.arrogance.mode, 'individual');
assert.equal(MEASUREMENT_GAMES.lying, 'قياس الچذب');
assert.equal(MEASUREMENT_META.lying.emoji, '🤥');
assert.equal(MEASUREMENT_GAMES.attraction, 'قياس قوة الجذب');
assert.equal(MEASUREMENT_META.attraction.emoji, '🧲');
assert.equal(MEASUREMENT_META.attraction.mode, 'shared');
assert.notEqual(MEASUREMENT_META.stubbornness.emoji, '🪨');
const legacyQuizCount = bot.gqGames.size;
await bot.handleInlineLanding({message_id: 77, chat:{id:-100123,type:'channel'}, via_bot:{id:1,username:'testbot',is_bot:true,first_name:'Bot'}, text:'قياس الجذب'});
assert.equal(bot.gqGames.size, legacyQuizCount, 'old spelling remains an invitation');
await bot.handleInlineLanding({message_id: 78, chat:{id:-100123,type:'channel'}, via_bot:{id:1,username:'testbot',is_bot:true,first_name:'Bot'}, text:'قياس نسبة المعدل'});
assert.equal(bot.gqGames.size, legacyQuizCount, 'old sixth-grade title remains an invitation');
// Exercise every kind, band, boundary, and random choice without relying on chance.
for (const kind of Object.keys(MEASUREMENT_GAMES) as Array<keyof typeof MEASUREMENT_GAMES>) {
  for (const [low, high] of [[0, 49], [50, 79], [80, 100]]) {
    const choices = Array.from({ length: 6 }, (_, i) => randomMeasurementComment(kind, low, () => (i + 0.5) / 6));
    assert.equal(new Set(choices).size, 6, `${kind} band ${low} needs varied comments`);
    assert.deepEqual(choices, Array.from({ length: 6 }, (_, i) => randomMeasurementComment(kind, high, () => (i + 0.5) / 6)));
    assert(choices.every(text => text.length > 0 && text.length <= 100 && !/[<>\n]/.test(text)));
    assert(choices.every(text => !/النسبة (قليلة|عالية)|هالمرة النسبة|فيها/u.test(text)));
    // The user explicitly approved two 😌 responses in the dignity middle band.
    assert(choices.filter(text => /\p{Extended_Pictographic}/u.test(text)).length <= (kind === 'dignity' && low === 50 ? 2 : 1), 'emoji should be used sparingly');
  }
}
// Preserve the latest approved attraction and shyness copy verbatim, at all band boundaries.
const approvedAttractionAndShyness = {
  attraction: [["واحد يفتح سالفة والثاني يختفي", "تدز هلا ويرد عليك بعد يومين", "تسولف وياه وينشغل بموبايله", "من تدخل الگعدة محد ينتبه", "حتى السلام يجيك متأخر", "تدور واحد يعبرك وكلها لابستك"], ["من تدخل يسلمون عليك ويكملون سوالفهم", "أكو ناس تباوع عليك بس تستحي تحچي", "مرة يردون بسرعة ومرة ينسون", "تسولف وياهم ويضحكون على سوالفك", "من تغيب يسألون وين رحت", "واحد يريد يسولف وياك ومستحي يبادر"], ["شني ولك مغاطيز النساء", "عمي النسوان كاتلات روحهن عليك", "عمي على كيفك خلي رجليك بالكاع", "هنت الله بينا", "شمسويلهم ولك كلهم يباوعون عليك", "ولك خلي شوية جذب لغيرك"]],
  shyness: [["ولك خلي غيرك يحچي", "تدخل بالسوالف بدون مقدمات", "ولك انطي مجال لغيرك", "أول واحد يفتح السالفة", "تدخل بكل سالفة وتصير صاحبها", "تحچي والكل يسمع غصب"], ["شوي خجل وشوية لطلطة", "بالبداية ساكت وبعدين شيسكتك", "تستحي بالبداية وبعدين تتلطلط", "من أحد يحرجك تخجل وباقي الوقت لطلطة", "تستحي تسأل بس إذا بديت ما تقصر بالحچي", "من ترتاح تبدي السوالف"], ["يمهفدوة شون يخجل", "من يسلمون عليك ترد بصوت ما ينسمع", "تعرف الجواب وتخجل تجاوب", "تسلم وتهرب بسرعة", "كلمة حلوة وحدة وتخجل", "ولك عيونك اربعشرين ساعة بالكاع شني مضيع شي"]],
} as const;
for (const kind of ['attraction','shyness'] as const) {
  for (const [band, values] of [[0,49],[50,79],[80,100]].entries()) {
    for (const value of values) assert.deepEqual(
      Array.from({length:6},(_,i)=>randomMeasurementComment(kind,value,()=>(i+.5)/6)), approvedAttractionAndShyness[kind][band]);
  }
}

// Preserve every user-approved dignity line verbatim, at the right boundaries.
const approvedDignity = [
 ['والكرامة؟ سجليها غياب','گلت مستحيل أرجع ورجعت','بلك وفك البلوك بنفس الدقيقة','دگ للمرة العاشرة يمكن يرد','الكرامة؟ بعدين نحچي بيها','منو يحتاج كرامة أصلاً'],
 ['تكتب بالرسائل وتمسح','لا تدز الكرامة دتباوع','خليه هو يبادر اول 😌','كلت ارجع بس افكر','أرد بس أخليه ينتظر شوي 😌','تفتح المحادثة وتطلع'],
 ['اذا تشتاق روح نام احسلك','لو اخر شخص بالعالم ما ادز','ما ابادر لو شيصير','الكرامة أولاً حتى لو چنت غلطان','على جثتي اهم شي ما ادز','لو يطوني مليون هم ما ابادر']
];
for (const [band, values] of [[0,49],[50,79],[80,100]].entries()) {
  for (const value of values) assert.deepEqual(
    Array.from({length:6},(_,i)=>randomMeasurementComment('dignity',value,()=>(i+.5)/6)), approvedDignity[band]);
}
const approvedKiss = [
 ['يلا العافية بالتداريج','بعدكم بالبدايات','البوسة بعد ما وصلت','كلها خجل بخجل','بوسة من بعيد لبعيد','بعدها سلامات بس'],
 ['هم مو راحة','متطورين عمي','شوية شوية على القبلة','بوسة وعلى السريع','أكو تقدم بالموضوع','البوسة نص ونص'],
 ['شني سالفة وين كاعدين بشاونطن','شني سالفة ماشايفين','جا شخليتوا لغيركم','هونوا علينا شوي','هاي بوسة لو فلم','ترى الناس تباوع']
];
for (const [band,value] of [0,50,80].entries()) assert.deepEqual(
  Array.from({length:6},(_,i)=>randomMeasurementComment('kiss',value,()=>(i+.5)/6)), approvedKiss[band]);
assert.equal(randomMeasurementComment('fahawa',100,()=>0),'ألو ألو، أكو أحد بالبيت؟');
assert.equal(randomMeasurementComment('sourness',100,()=>0),'ولك شكد حامض');
// Keep the explicitly approved and rejected phrases covered when editing copy.
const allComments = Object.keys(MEASUREMENT_GAMES).flatMap(kind => [0, 50, 80].flatMap(value =>
  Array.from({length: 6}, (_, i) => randomMeasurementComment(kind as keyof typeof MEASUREMENT_GAMES, value, () => (i + .5) / 6))));
assert(allComments.every(line => !/[….]{1,}/u.test(line)), 'measurement comments must not use ellipsis or dots mid-sentence');
for (const rejected of ['شنو كل هذا', 'خطوة خطوة عمي', 'عود مو عبالك', 'خلص موالكم', 'جان عبالي', 'هسه هذا حب لو معرفة', 'لهلدرجة ناسيه', 'فدوة هلكد تحبون', 'الربع', 'مو بطّال', 'عاشت إيدك عالحل', 'أستاذنا الكبير', 'تتهاوشون', 'الله يديم المحبة']) {
  assert(allComments.every(line => !line.includes(rejected)), `rejected copy must not return: ${rejected}`);
}
for (const approved of ['شني سالفة وين كاعدين بشاونطن', 'شني سالفة ماشايفين', 'جا شخليتوا لغيركم', 'اعتزلوا ماتفيدون', 'هو هذا الصديق الحقيقي']) {
  assert(allComments.includes(approved), `approved copy must be present: ${approved}`);
}
assert.throws(() => randomMeasurementComment('luck', -1), RangeError);
assert.throws(() => randomMeasurementComment('luck', 101), RangeError);
// Equal and nearby scores must never duplicate a comment, even when random
// repeatedly returns the same index; both must come from their own score band.
for (const kind of Object.keys(MEASUREMENT_GAMES) as Array<keyof typeof MEASUREMENT_GAMES>) {
  if (MEASUREMENT_META[kind].mode !== 'individual') continue;
  for (const [a, b] of [[0, 0], [49, 49], [49, 50], [50, 51], [79, 80], [80, 80], [100, 100], [0, 100]]) {
    for (const draw of [0, 0.17, 0.5, 0.999999]) {
      const comments = randomMeasurementComments(kind, [a, b], () => draw);
      assert.notEqual(comments[0], comments[1], `${kind}: ${a}% and ${b}%`);
      for (const [index, value] of [a, b].entries()) {
        const band = Array.from({ length: 6 }, (_, i) => randomMeasurementComment(kind, value, () => (i + 0.5) / 6));
        assert(band.includes(comments[index]), `${kind} comment must match ${value}%`);
      }
    }
  }
}
assert.equal(randomMeasurementComments('love', [55], () => 0).length, 1, 'shared results keep one comment');
// School games must not fall back to one shared set of generic comments.
const schoolKinds = ['average', 'arabic', 'english', 'biology', 'chemistry', 'physics', 'islamic', 'maths'] as const;
for (const value of [0, 50, 80]) {
  const pools = schoolKinds.map(kind => Array.from({ length: 6 }, (_, i) => randomMeasurementComment(kind, value, () => (i + 0.5) / 6)));
  for (const [index, pool] of pools.entries()) {
    const otherLines = new Set(pools.flatMap((other, i) => i === index ? [] : other));
    assert(pool.filter(line => !otherLines.has(line)).length >= 5, `${schoolKinds[index]} needs distinct school-specific lines at ${value}%`);
  }
}
// User-requested Iraqi references appear in their own high-score categories.
assert.equal(randomMeasurementComment('maths', 80, () => 0), 'شني ولك حيدر وليد؟');
assert.equal(randomMeasurementComment('friendship', 80, () => 0), 'ترى الخوة خوة وأروحلها فدوة');
assert.equal(randomMeasurementComment('friendship', 80, () => 0.2), 'أخوي الزود وحزام الظهر');
const samples = (kind: keyof typeof MEASUREMENT_GAMES, value: number) => Array.from({length:6}, (_,i) => randomMeasurementComment(kind, value, () => (i + .5) / 6));
assert(samples('lying', 100).some(s => /القصة|الأعذار|نايم/.test(s)), 'lying is about fibbing, not attraction');
assert(samples('attraction', 100).includes('شني ولك مغاطيز النساء'), 'attraction is distinct from lying');
assert(samples('study_delay', 100).includes('الدراسة كلها على باچر'));
assert(samples('study_delay', 100).includes('أبدي من السبت أي سبت؟'));
for (const kind of Object.keys(MEASUREMENT_GAMES) as Array<keyof typeof MEASUREMENT_GAMES>) {
  assert.equal(new Set([0,50,80].flatMap(value => samples(kind, value))).size,18, `${kind} bands must contain distinct lines`);
}
// The review document must show exactly what a new result can display, in order.
const reviewDocument = readFileSync('docs/تعليقات-القياس.md', 'utf8');
for (const [kind, title] of Object.entries(MEASUREMENT_GAMES)) {
  const section = reviewDocument.split(`## ${title}\n`)[1]?.split('\n## ')[0];
  assert(section, `${kind} is missing from the review document`);
  const listed = [...section.matchAll(/^- (.+)$/gm)].map(match => match[1]);
  const actual = [0, 50, 80].flatMap(value => samples(kind as keyof typeof MEASUREMENT_GAMES, value));
  assert.deepEqual(listed, actual, `${kind}: document and runtime comments must match exactly`);
}
// Existing finished results keep their persisted text rather than being regenerated.
const saved = renderMeasurementResult({kind:'friendship',hostId:'1',guestId:'2',status:'finished',cells:[],result:[95],comments:['تعليق محفوظ سابقاً'],updatedAt:1});
assert(saved.includes('تعليق محفوظ سابقاً'));

for (const [kind, label] of Object.entries(MEASUREMENT_GAMES)) {
  assert(menu.keyboard.flat().some((item: any) => item.callback_data === `hub:measure:${kind}` && item.text === `${MEASUREMENT_META[kind as keyof typeof MEASUREMENT_META].emoji} ${label}`));
  const page = await bot.buildGamesMenu(`measure:${kind}`);
  assert.equal(page.text, `*${MEASUREMENT_META[kind as keyof typeof MEASUREMENT_META].emoji} ${label}*`);
  assert.equal(page.keyboard[0][0].switch_inline_query_chosen_chat.query, `!game measure ${kind}`);
  await bot.handleInlineQuery({ id: 'iq', query: `!game measure ${kind}`, from: { id: 111, first_name: 'ناشر', last_name: 'الأول' } });
  assert.equal(result[0].title, `${MEASUREMENT_META[kind as keyof typeof MEASUREMENT_META].emoji} ${label}`);
  assert.equal(result[0].description, undefined);
  const cardText = result[0].input_message_content.message_text as string;
  assert.equal(result[0].input_message_content.parse_mode, 'HTML');
  assert(cardText.startsWith('يريد <a href="tg://user?id=111">ناشر الأول</a> قياس نسبة '));
  assert(cardText.includes(`اضغط زر موافق للبدء ${MEASUREMENT_META[kind as keyof typeof MEASUREMENT_META].emoji}`));
  assert(cardText.length > label.length + 2, 'new invitations carry an identifying tag');
  assert.equal(result[0].reply_markup.inline_keyboard[0][0].text, 'موافق');
  // Simulate the published channel/group update, not just the inline preview.
  // A legacy untagged card must also remain an invitation rather than a quiz.
  for (const chatType of ['channel', 'supergroup']) {
    for (const text of [cardText.replace(/<[^>]+>/g, ''), label]) {
      const before = edits.length;
      const quizBefore = bot.gqGames.size;
      await bot.handleInlineLanding({
        message_id: 77, chat: { id: -100123, type: chatType },
        via_bot: { id: 1, username: 'testbot', is_bot: true, first_name: 'Bot' }, text
      });
      assert.equal(edits.length, before, `${kind} ${chatType}: landing must not overwrite an invitation`);
      assert.equal(bot.gqGames.size, quizBefore, `${kind} ${chatType}: must not create a quiz`);
    }
  }
  assert.equal(result[0].reply_markup.inline_keyboard[0][0].callback_data, `measure:accept:${kind}:111`);
  assert.equal(result[0].reply_markup.inline_keyboard[0][1].callback_data, `measure:reject:${kind}:111`);
  const message = `case-${kind}`;
  await press(222, `measure:accept:${kind}:111`, message);
  const game = bot.measurementGames.get(`inline:${message}`);
  assert.equal(game.hostName, 'ناشر الأول');
  assert.equal(game.guestName, 'ضيف ثاني');
  assert.equal(edits.at(-1).text, renderMeasurementBoard(game));
  assert.equal(edits.at(-1).parseMode, 'HTML');
  assert(edits.at(-1).text.includes(`انت الآن تختبر نسبة ${MEASUREMENT_META[kind as keyof typeof MEASUREMENT_META].label}`));
  assert(edits.at(-1).text.includes('<a href="tg://user?id=111">ناشر الأول</a>'));
  assert(edits.at(-1).text.includes('<a href="tg://user?id=222">ضيف ثاني</a>'));
  assert(edits.at(-1).text.includes('اختار اي مربع من اللي جوا لعرض النسبة'));
  assert(!edits.at(-1).text.includes('مرحبا'));
  assert(!edits.at(-1).text.includes('%'), 'the board must not reveal the result');
  assert.equal(game.result, undefined, 'nothing is measured before the guest picks');
  assert.equal(edits.at(-1).keyboard.length, 6);
  assert.equal(edits.at(-1).keyboard.flat().length, 36);
  assert(edits.at(-1).keyboard.flat().every((b: any) => b.text === MEASUREMENT_META[kind as keyof typeof MEASUREMENT_META].emoji));
  await press(222, 'measure:pick:35', message);
  assert.equal(game.status, 'finished');
  const mode = MEASUREMENT_META[kind as keyof typeof MEASUREMENT_META].mode;
  assert.equal(game.result.length, mode === 'shared' ? 1 : 2);
  assert(game.result.every((x: number) => Number.isInteger(x) && x >= 0 && x <= 100));
  assert.equal(game.comments.length, game.result.length);
  for (const [index, value] of game.result.entries()) {
    const allowed = Array.from({ length: 6 }, (_, i) => randomMeasurementComment(kind as keyof typeof MEASUREMENT_GAMES, value, () => (i + 0.5) / 6));
    assert(allowed.includes(game.comments[index]), `${kind} comment must match its own percentage`);
  }
  assert.equal(edits.at(-1).parseMode, 'HTML');
  assert.equal(edits.at(-1).keyboard[0][0].switch_inline_query_chosen_chat.query, `!game measure ${kind}`);
  const text = edits.at(-1).text as string;
  assert(text.includes('<a href="tg://user?id=111">ناشر الأول</a>'));
  assert(text.includes('<a href="tg://user?id=222">ضيف ثاني</a>'));
  // A comment may itself mention a percentage (e.g. «التحميل 1%»).
  assert.equal((text.match(/<b>\d+%<\/b>/g) || []).length, mode === 'shared' ? 1 : 2);
  for (const [index, value] of game.result.entries()) assert(text.includes(`<b>${value}%</b>\n${game.comments[index]}`));
  if (mode === 'shared') assert(text.includes('</a> و <a href='));
  else {
    const label = MEASUREMENT_META[kind as keyof typeof MEASUREMENT_META].label.replace(/^ال/u, '');
    assert(text.includes(`نسبة ${label} <a href="tg://user?id=111">ناشر الأول</a>`));
    assert(text.includes(`نسبة ${label} <a href="tg://user?id=222">ضيف ثاني</a>`));
    assert(!text.includes(' لـ '));
    assert.notEqual(game.comments[0], game.comments[1], 'players in one result get distinct comments');
    assert(text.includes('\n\n'), 'personal results must be separated by a blank line');
  }
}
// A real quiz card still lands as a quiz, even with a similar title.
const quizBot: any = new TelegramBotManager('TEST:TOKEN');
quizBot.botInfo = { id: 1, username: 'testbot' };
quizBot.ensureBotInfo = async () => {};
quizBot.withBotFooter = async (text: string) => text;
let quizEdits = 0;
quizBot.editMessageText = async () => { quizEdits++; return { ok: true }; };
const quizCard = quizBot.gqCard('number', '111');
await quizBot.handleInlineLanding({
  message_id: 88, chat: { id: -100123, type: 'channel' },
  via_bot: { id: 1, username: 'testbot', is_bot: true, first_name: 'Bot' },
  text: quizCard.input_message_content.message_text.replace(/\*/g, '')
});
assert.equal(quizBot.gqGames.get('-100123')?.kind, 'number');
assert.equal(quizEdits, 1, 'the actual mathematics quiz should still be initialized');

// Any one of the 36 cells is selectable by the player who accepted.
for (let i = 0; i < MEASUREMENT_GRID_SIZE; i++) {
  const id = `cell-${i}`;
  await press(222, 'measure:accept:luck:111', id);
  await press(222, `measure:pick:${i}`, id);
  assert.equal(bot.measurementGames.get(`inline:${id}`).status, 'finished');
}
// Deterministic end-to-end examples in the actual Telegram callback rendering.
await press(222, 'measure:accept:friendship:111', 'friend-reference');
const beforeExamplesRandom = Math.random;
try {
  const friendshipDraws = [0.9, 0];
  Math.random = () => friendshipDraws.shift() ?? 0;
  await press(222, 'measure:pick:0', 'friend-reference');
  assert(edits.at(-1).text.includes('<b>90%</b>\nترى الخوة خوة وأروحلها فدوة'));
  await press(222, 'measure:accept:maths:111', 'math-reference');
  const mathsDraws = [0.9, 0, 0, 0];
  Math.random = () => mathsDraws.shift() ?? 0;
  await press(222, 'measure:pick:0', 'math-reference');
  assert(edits.at(-1).text.includes('<b>90%</b>\nشني ولك حيدر وليد؟'));
  assert(edits.at(-1).text.includes(`<b>0%</b>\n${randomMeasurementComment('maths', 0, () => 0)}`));
} finally { Math.random = beforeExamplesRandom; }
// The new game renders independent, approved low/high comments in the real callback flow.
await press(222, 'measure:accept:dignity:111', 'dignity-example');
const dignityRandom = Math.random;
try {
  const dignityDraws = [0, 0.999999, 0, 0.999999];
  Math.random = () => dignityDraws.shift() ?? 0;
  await press(222, 'measure:pick:0', 'dignity-example');
} finally { Math.random = dignityRandom; }
const dignityGame = bot.measurementGames.get('inline:dignity-example');
assert.deepEqual(dignityGame.result, [0, 100]);
assert.deepEqual(dignityGame.comments, ['والكرامة؟ سجليها غياب', 'لو يطوني مليون هم ما ابادر']);
assert(edits.at(-1).text.includes('<b>0%</b>\nوالكرامة؟ سجليها غياب'));
assert(edits.at(-1).text.includes('<b>100%</b>\nلو يطوني مليون هم ما ابادر'));
assert(edits.at(-1).text.includes('نسبة كرامة <a href="tg://user?id=111">'));
assert(edits.at(-1).text.includes('نسبة كرامة <a href="tg://user?id=222">'));
const savedDignity: any = new TelegramBotManager('TEST:TOKEN');
savedDignity.importState(structuredClone(bot.exportState()));
assert.deepEqual(savedDignity.measurementGames.get('inline:dignity-example').comments, dignityGame.comments);

// Force equal values and identical random draws through the full callback path.
await press(222, 'measure:accept:loyalty:111', 'same-score');
const savedRandom = Math.random;
const sameDraws = [0.5, 0.5, 0, 0];
try {
  Math.random = () => sameDraws.shift() ?? 0;
  await press(222, 'measure:pick:0', 'same-score');
} finally {
  Math.random = savedRandom;
}
const sameScore = bot.measurementGames.get('inline:same-score');
assert.deepEqual(sameScore.result, [50, 50]);
assert.notEqual(sameScore.comments[0], sameScore.comments[1]);
assert(edits.at(-1).text.includes(`نسبة وفاء <a href="tg://user?id=111">ناشر الأول</a>`));
assert(edits.at(-1).text.includes(`نسبة وفاء <a href="tg://user?id=222">ضيف ثاني</a>`));
assert.equal((edits.at(-1).text.match(/50%/g) || []).length, 2);
assert(edits.at(-1).text.includes(sameScore.comments[0]));
assert(edits.at(-1).text.includes(sameScore.comments[1]));

// Individual results select their comment using each player's own result.
await press(222, 'measure:accept:loyalty:111', 'independent');
const originalRandom = Math.random;
const draws = [0, 0.999999, 0, 0.999999];
try {
  Math.random = () => draws.shift() ?? 0;
  await press(222, 'measure:pick:12', 'independent');
} finally {
  Math.random = originalRandom;
}
const separate = bot.measurementGames.get('inline:independent');
assert.deepEqual(separate.result, [0, 100]);
assert.equal(separate.comments[0], randomMeasurementComment('loyalty', 0, () => 0));
assert.equal(separate.comments[1], randomMeasurementComment('loyalty', 100, () => 0.999999));
assert(edits.at(-1).text.includes(`<b>0%</b>\n${separate.comments[0]}`));
assert(edits.at(-1).text.includes(`<b>100%</b>\n${separate.comments[1]}`));
assert.equal(MEASUREMENT_META.kiss.mode, 'shared');
assert.equal(MEASUREMENT_META.love.mode, 'shared');
assert.equal(MEASUREMENT_META.understanding.mode, 'shared');
for (const key of ['loyalty', 'intelligence', 'average', 'arabic', 'english', 'biology', 'chemistry', 'physics', 'islamic', 'maths'] as const) {
  assert.equal(MEASUREMENT_META[key].mode, 'individual');
}
await press(111, 'measure:accept:love:111');
assert(!bot.measurementGames.has('inline:inline-A'), 'the host cannot accept their own invitation');
await press(222, 'measure:accept:love:111');
const active = bot.measurementGames.get('inline:inline-A');
assert.equal(active.guestId, '222');
await press(333, 'measure:accept:love:111');
assert.equal(active.guestId, '222');
const before = edits.length;
await press(333, 'measure:pick:0');
await press(222, 'measure:pick:36');
assert.equal(edits.length, before, 'outsiders and invalid indices cannot reveal a result');
failEdit = true;
await press(222, 'measure:pick:0');
assert.equal(active.status, 'playing');
assert.equal(active.result, undefined, 'failed edit restores ability to retry');
assert.equal(active.comments, undefined, 'failed edit discards comments too');
failEdit = false;
await press(222, 'measure:pick:0');
assert.equal(active.status, 'finished');
const value = active.result[0];
const count = edits.length;
await press(222, 'measure:pick:1');
assert.equal(edits.length, count, 'a stale second tap must not replace a result');
assert.equal(active.result[0], value);
await press(222, 'measure:reject:love:111', 'inline-B');
assert.equal(bot.measurementGames.get('inline:inline-B').status, 'rejected');
assert.equal(edits.at(-1).parseMode, 'HTML');
assert(edits.at(-1).text.includes('<a href="tg://user?id=111">ناشر الأول</a>'));
assert(edits.at(-1).text.includes('<a href="tg://user?id=222">ضيف ثاني</a>'));
assert(edits.at(-1).text.includes('رفض دعوة'));
await press(333, 'measure:accept:love:111', 'inline-B');
assert.equal(bot.measurementGames.get('inline:inline-B').status, 'rejected');
failEdit = true;
await press(222, 'measure:accept:luck:111', 'inline-C');
assert(!bot.measurementGames.has('inline:inline-C'), 'failed invite edit allows retry');
failEdit = false;
await press(222, 'measure:accept:luck:111', 'inline-C');
assert.equal(bot.measurementGames.get('inline:inline-C').status, 'playing');
const restored: any = new TelegramBotManager('TEST:TOKEN');
restored.importState(bot.exportState());
assert.equal(restored.measurementGames.get('inline:inline-A').result[0], value);
assert.deepEqual(restored.measurementGames.get('inline:inline-A').comments, active.comments);
assert.equal(renderMeasurementResult(restored.measurementGames.get('inline:inline-A')), renderMeasurementResult(active));
assert.equal(restored.measurementGames.get('inline:inline-A').status, 'finished');
assert.equal(restored.measurementGames.get('inline:inline-B').status, 'rejected');
assert(answers.some(x => x.text.includes('لازم لاعب ثاني')));
const messageCb = { id: 'chat', from: { id: 222, first_name: 'ضيف', last_name: 'ثاني' }, message: { chat: { id: -100123, type: 'channel' }, message_id: 55 } };
await bot.handleMeasurementCallback(messageCb, 'measure:accept:trust:111');
assert.equal(bot.measurementGames.get('chat:-100123:55').status, 'playing');
assert.equal(edits.at(-1).message, 55);
await bot.handleMeasurementCallback(messageCb, 'measure:pick:2');
assert.equal(edits.at(-1).message, 55);
assert.equal(edits.at(-1).parseMode, 'HTML');
// A game already accepted before this release has 16 cells and no stored names.
bot.measurementGames.set('inline:old', { kind: 'maths', hostId: '111', guestId: '222', status: 'playing', cells: Array(16).fill(null), updatedAt: Date.now() });
await press(222, 'measure:pick:15', 'old');
assert.equal(bot.measurementGames.get('inline:old').status, 'finished');
assert(edits.at(-1).text.includes('ناشر الأول') && edits.at(-1).text.includes('ضيف ثاني'));
const dangerousGame = { kind: 'loyalty' as const, hostId: '1', guestId: '2', hostName: '<b>&Ali</b>', guestName: 'Name\nGuest', status: 'finished' as const, cells: [], result: [24, 62], updatedAt: 1 };
const dangerousInvite = renderMeasurementInvitation('maths', '123', '<i>Ali & Bob</i>\n');
assert(dangerousInvite.includes('<a href="tg://user?id=123">&lt;i&gt;Ali &amp; Bob&lt;/i&gt;</a>'));
const invalidIdInvite = renderMeasurementInvitation('maths', '123" onclick="bad', 'ناشر');
assert(!invalidIdInvite.includes('href='));
assert(!invalidIdInvite.includes('onclick'));
const dangerousRejection = renderMeasurementRejection(dangerousGame);
assert(dangerousRejection.includes('<a href="tg://user?id=1">&lt;b&gt;&amp;Ali&lt;/b&gt;</a>'));
const dangerousBoard = renderMeasurementBoard(dangerousGame);
assert(dangerousBoard.includes('&lt;b&gt;&amp;Ali&lt;/b&gt;'));
assert(dangerousBoard.includes('Name Guest'));
assert(!dangerousBoard.includes('<b>&Ali</b>'));
const dangerous = renderMeasurementResult(dangerousGame);
assert(dangerous.includes('&lt;b&gt;&amp;Ali&lt;/b&gt;'));
assert(dangerous.includes('Name Guest'));
assert(dangerous.includes('24%') && dangerous.includes('62%'));
const escapedComment = renderMeasurementResult({ kind: 'luck', hostId: '1', guestId: '2', status: 'finished', cells: [], result: [1, 99], comments: ['<bad>&', 'safe'], updatedAt: 1 });
assert(escapedComment.includes('&lt;bad&gt;&amp;'));
assert(escapedComment.includes('<b>99%</b>\nsafe'));
assert(!dangerous.includes('undefined'), 'older saved games without comments remain renderable');
// Two near-simultaneous presses cannot overwrite the selected result.
await press(222, 'measure:accept:friendship:111', 'race');
let releaseEdit!: () => void;
let editStarted!: () => void;
const editStartedPromise = new Promise<void>(resolve => { editStarted = resolve; });
const releasePromise = new Promise<void>(resolve => { releaseEdit = resolve; });
const oldEdit = bot.editInlineMessageText;
bot.editInlineMessageText = async (...args: any[]) => {
  if (args[0] === 'race') { editStarted(); await releasePromise; }
  return oldEdit(...args);
};
const first = press(111, 'measure:pick:0', 'race');
await editStartedPromise;
const raceGame = bot.measurementGames.get('inline:race');
const chosen = raceGame.result[0];
await press(222, 'measure:pick:1', 'race');
assert.equal(raceGame.result[0], chosen);
releaseEdit();
await first;
bot.editInlineMessageText = oldEdit;
console.log('Measurement games: all categories, 36 themed cells, shared and individual results, names, rejection, old games and persistence passed (Telegram mocked).');
