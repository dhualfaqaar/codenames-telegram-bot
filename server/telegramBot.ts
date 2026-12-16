import * as PL from '../src/services/playlistEngine';
import * as RT from '../src/services/reminderTime';
import { CodenamesEngine, CODENAMES_TURN_MS } from '../src/services/codenamesEngine';
import * as Wordle from '../src/services/wordleEngine';
import * as Poet from '../src/services/poetEngine';
import * as RPS from '../src/services/rpsEngine';
import * as GG from '../src/services/groupGamesEngine';
import * as Song from '../src/services/songEngine';
import * as MathGame from '../src/services/mathEngine';
import * as Economy from '../src/services/economy';
import * as WK from '../src/services/whoKnowsEngine';
import * as MF from '../src/services/mafiaEngine';
import * as AU from '../src/services/amongUsEngine';
import * as OOL from '../src/services/outOfLoopEngine';
import * as MS from '../src/services/mediaServicesEngine';
import { classifyTelegramMedia } from '../src/services/mediaKind';
import * as ARX from '../src/services/arenaGamesEngine';
import * as Measure from '../src/services/measurementGames';
import { escapeTelegramHtml, telegramUserLink, telegramUsername } from '../src/services/telegramUserHtml';
import { ownerIssueContext, ownerIssueReason, socialIssueReason } from '../src/services/ownerIssueContext';
import { randomMeasurementComments } from '../src/services/measurementComments';
import * as TRN from '../src/services/tournamentEngine';
import * as STORY from '../src/services/truthLieEngine';
import * as GE from '../src/services/guessEliminationEngine';
import * as CH from '../src/services/chessGameEngine';
import * as EXT from '../src/services/extraToolsEngine';
import { audioFileMeta, canWriteId3Tags, isTelegramVoice, sniffAudioContainer } from '../src/services/audioFormats';
import * as Football from '../src/services/footballFixturesEngine';
import * as Reco from '../src/services/recommendationEngine';
import * as Books from '../src/services/bookRecommendationEngine';
import { BookCatalog, CATALOG_LANGUAGES, coverUrl, memoryBookStorage } from '../src/services/bookCatalog';
import { ChannelBookIndex, channelNameKey } from '../src/services/channelBookIndex';
import { ChannelImportQueue } from '../src/services/channelImportQueue';
import { isArabicText, isUsableDescription, localizeBookWithGemini, summarizeBookWithGemini } from '../src/services/bookDescriptions';
import { BUILD_TAG, buildVersionLines } from '../src/services/buildInfo';
import type { BookStorageAdapter, CatalogBook } from '../src/services/bookCatalog';
import * as Cinema from '../src/services/cinemaServices';
import { BOT_AVATAR_JPG_BASE64, BOT_AVATAR_PNG_BASE64 } from '../src/assets/botAvatarBase64';

const ZW_GUARD = '\u2060\u200D\u2060';
const UNKNOWN_GAME_PUBLISHER = 'unknown';
function inlinePublisherTarget(deployerId?: string): string {
  return deployerId && /^\d+$/.test(deployerId) ? `auto~${deployerId}` : 'auto';
}
function inlinePublisherId(target: string): string | undefined {
  return /^auto~(\d{1,20})$/.exec(target)?.[1];
}

function escapeMarkdownV2Text(value: string): string {
  return String(value || '').replace(/([_*[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
}
function encodeHiddenTag(payload: string): string {
  const bytes = Buffer.from(payload, 'utf8');
  let bits = '';
  for (const b of bytes) {
    bits += b.toString(2).padStart(8, '0').replace(/0/g, '\u200B').replace(/1/g, '\u200C');
  }
  return ZW_GUARD + bits + ZW_GUARD;
}
function decodeHiddenTag(text: string): { tag: string; deployerId?: string } | null {
  const s = String(text || '');
  const i = s.indexOf(ZW_GUARD);
  if (i < 0) return null;
  const j = s.indexOf(ZW_GUARD, i + ZW_GUARD.length);
  if (j < 0) return null;
  const raw = s.slice(i + ZW_GUARD.length, j);
  if (!raw || raw.length % 8 !== 0) return null;
  const bytes: number[] = [];
  for (let k = 0; k < raw.length; k += 8) {
    let byte = 0;
    for (let bit = 0; bit < 8; bit++) {
      byte = (byte << 1) | (raw[k + bit] === '\u200C' ? 1 : 0);
    }
    bytes.push(byte);
  }
  const decoded = Buffer.from(bytes).toString('utf8');
  const [tag, deployerId] = decoded.split('|');
  return tag ? { tag, deployerId: deployerId || undefined } : null;
}

const FOOTBALL_TEAM_ALIAS_GROUPS: string[][] = [
  ['Liverpool', 'ليفربول'], ['Manchester City', 'مانشستر سيتي', 'السيتي'],
  ['Manchester United', 'Manchester Utd', 'Man United', 'Man Utd', 'مانشستر يونايتد', 'مان يونايتد'], ['Arsenal', 'أرسنال', 'ارسنال'],
  ['Chelsea', 'تشيلسي'], ['Tottenham', 'Spurs', 'توتنهام'], ['Real Madrid', 'ريال مدريد'],
  ['Barcelona', 'برشلونة', 'برشا'], ['Atletico Madrid', 'أتلتيكو مدريد', 'اتلتيكو مدريد'],
  ['Bayern Munich', 'بايرن ميونخ', 'بايرن ميونيخ'], ['Borussia Dortmund', 'بوروسيا دورتموند', 'دورتموند'],
  ['Paris Saint-Germain', 'باريس سان جيرمان', 'بي اس جي', 'PSG'], ['Juventus', 'يوفنتوس'],
  ['Inter Milan', 'إنتر ميلان', 'انتر ميلان', 'Inter'], ['AC Milan', 'ميلان', 'اي سي ميلان'],
  ['Al Hilal', 'الهلال'], ['Al Nassr', 'النصر'], ['Al Ittihad', 'الاتحاد'],
  ['Al Ahli', 'الأهلي', 'الاهلي'], ['Al Shorta', 'الشرطة', 'الشرطه'],
  ['Al Zawraa', 'الزوراء'], ['Al Quwa Al Jawiya', 'القوة الجوية'], ['Iraq', 'العراق']
];

function normalizeFootballTeamName(value: string): string {
  let normalized = String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\b(?:football club|fc|cf|sc|ssc|afc|club)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  for (const aliases of FOOTBALL_TEAM_ALIAS_GROUPS) {
    if (aliases.some(alias => normalizeFootballAlias(alias) === normalized)) {
      normalized = normalizeFootballAlias(aliases[0]);
      break;
    }
  }
  return normalized;
}

function normalizeFootballAlias(value: string): string {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\b(?:football club|fc|cf|sc|ssc|afc|club)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
}

function footballTeamMatches(selected: string, actual: string): boolean {
  const wanted = normalizeFootballTeamName(selected);
  const found = normalizeFootballTeamName(actual);
  return Boolean(wanted && found && (wanted === found || (wanted.length >= 7 && found.includes(wanted)) || (found.length >= 7 && wanted.includes(found))));
}

function parseFootballScore(value: string | undefined): number | undefined {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function footballFollowSettingsKeyboard(follow: FootballTeamFollow): any[][] {
  const status = (enabled: boolean) => enabled ? '✅' : '❌';
  return [
    [{ text: `${status(follow.notifyGoals)} أهداف`, callback_data: 'svc:football:follow:toggle:goals' }],
    [
      { text: `${status(follow.notifyKickoff)} بداية المباراة`, callback_data: 'svc:football:follow:toggle:kickoff' },
      { text: `${status(follow.notifyFinal)} نهايتها`, callback_data: 'svc:football:follow:toggle:final' }
    ],
    [
      { text: '🔁 تغيير النادي', callback_data: 'svc:football:follow:change' },
      { text: '🗑️ إلغاء المتابعة', callback_data: 'svc:football:follow:remove' }
    ],
    [{ text: '⚽ المباريات', callback_data: 'svc:football' }]
  ];
}

import { CodenamesGame, CardType, GameStats, PlayerStat, PlayerRole, Team, Player } from '../src/types/codenames';

interface ReminderRecord {
  id: string; owner: string; title: string; description: string; zone: string;
  dueAt?: number; nagAt?: number; days: number[]; hour: number; minute: number;
  repeatMinutes: number; important: boolean; paused: boolean; done: boolean;
  retryAt?: number; deliveryToken?: string; deliveredAt?: number;
}
interface ReminderDraft { step: string; updatedAt: number; editId?: string; title?: string; description?: string; zone?: string; dueAt?: number; days?: number[]; repeatMinutes?: number; important?: boolean; deliveryToken?: string; }
interface ReminderSettings { zone: string; }

interface HeadToHeadRecord {
  players: [string, string]; wins: [number, number]; draws: number;
  last: { game: string; winner?: string; at: number };
}

interface TelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}

interface TelegramChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  title?: string;
  username?: string;
}

interface TelegramChatShared {
  request_id: number;
  chat_id: number;
  title?: string;
  username?: string;
}

interface TelegramChatMember {
  status: string;
  user: TelegramUser;
}

interface TelegramChatMemberUpdated {
  chat: TelegramChat;
  from: TelegramUser;
  new_chat_member: TelegramChatMember;
}

interface TelegramMessage {
  message_id: number;
  from?: TelegramUser;
  sender_chat?: TelegramChat;
  author_signature?: string;
  chat: TelegramChat;
  date: number;
  text?: string;
  chat_shared?: TelegramChatShared;
  /** الرسالة نُشرت عبر بوت إنلاين */
  via_bot?: TelegramUser;
  reply_markup?: { inline_keyboard?: Array<Array<{ callback_data?: string }>> };
  /** the message this one replies to (used by the owner's «حظر» replies) */
  reply_to_message?: TelegramMessage;
  // media people may send to the bot (delivered to the owner in his inbox)
  photo?: any[];
  sticker?: any;
  voice?: any;
  video?: any;
  video_note?: any;
  audio?: any;
  animation?: any;
  document?: any;
  forward_origin?: { type?: string; chat?: TelegramChat };
  forward_from_chat?: TelegramChat;
  location?: any;
  contact?: any;
}

interface FootballTeamFollow {
  teamName: string;
  notifyGoals: boolean;
  notifyKickoff: boolean;
  notifyFinal: boolean;
  lastFixtures: Record<string, { state: Football.FootballFixture['state']; homeScore?: string; awayScore?: string }>;
}

type CinemaFlowState =
  | { phase: 'identify' }
  | { phase: 'subtitle_title' }
  | { phase: 'subtitle_kind'; title: string }
  | { phase: 'subtitle_episode'; title: string };

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  /** موجود بدل message لو الرسالة أصلها إنلاين — الأزرار منها توصل هكذا */
  inline_message_id?: string;
  data?: string;
}

/** رسالة إنلاين — لما المستخدم يكتب @bot بالمحادثة */
interface TelegramInlineQuery {
  id: string;
  from: TelegramUser;
  query: string;
  offset?: string;
  chat_type?: 'sender' | 'private' | 'group' | 'supergroup' | 'channel';
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  channel_post?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
  inline_query?: TelegramInlineQuery;
  my_chat_member?: TelegramChatMemberUpdated;
}

/**
 * كلمات شائعة جداً — البوت ما يتعلمها أبداً كإساءة، حتى لا ينحظر إنسان بريء
 * بالغلط لمجرد إنه كتب كلمة عادية مثلها مثل البقية.
 */
const STOP_WORDS = new Set([
  'انت', 'انتي', 'انتو', 'انا', 'احنا', 'هذا', 'هاذ', 'هذه', 'هسه', 'هذول',
  'هو', 'هي', 'هم', 'كان', 'كانت', 'على', 'الي', 'اللي', 'شو', 'شنو', 'ليش',
  'كيف', 'وين', 'مثل', 'بس', 'ما', 'لا', 'مو', 'يا', 'من', 'في', 'عن', 'مع',
  'الى', 'قال', 'زين', 'طيب', 'اوكي', 'حبيبي', 'هلا', 'مرحبا', 'السلام',
  'عليكم', 'مساء', 'صباح', 'الخير', 'شكرا', 'اريد', 'اكو', 'اكيد', 'بعد',
  'قبل', 'كلش', 'وايد', 'هوايه', 'برب', 'تمام', 'اوك'
]);

/**
 * 🎮 صندوق الألعاب: كل لعبة بتفاصيلها وشرحها الخاص.
 * الترتيب: الصنف → اللعبة → صفحة اللعبة (الشرح + زر اللعب).
 */
interface BotGameCard {
  id: string;
  emoji: string;
  title: string;
  category: 'duo' | 'team' | 'team3' | 'team4' | 'group';
  /** كم لاعب */
  players: string;
  /** وين تنلعب */
  where: string;
  /** هدف اللعبة / شرط الفوز */
  goal?: string;
  /** النقاط */
  reward?: string;
  /** الشرح الكامل */
  about: string;
  /** زر اللعب مع البوت نفسه (إن كانت تنلعب بالخاص) */
  play?: { label: string; data: string };
  /** تنلعب بقناة/كروب؟ */
  channel?: boolean;
  /** لعبة خمّن؟ (تظهر داخل قسم «ألعاب خمّن» بالجماعية) */
  guess?: boolean;
  /** حمولة زر «العب بالقناة» للإنلاين (مثلاً 'gq general') */
  inline?: string;
  /** تنضم إلى طابور خصم عشوائي من نفس اللعبة؟ */
  randomMatch?: boolean;
  /** جاهزة للعب؟ (غير الجاهزة تظهر 🔜) */
  ready: boolean;
}

const BOT_GAMES: BotGameCard[] = [
  // ─────────────── 👥 ألعاب ثنائية (1 ضد 1) ───────────────
  {
    id: 'mafia',
    emoji: '🕵️',
    title: 'المافيا',
    category: 'group',
    players: 'من 4 إلى 12 لاعباً',
    where: 'في القناة أو المجموعة',
    goal: 'كشف أفراد المافيا وطردهم قبل سيطرتهم على المدينة',
    reward: 'خبرة وجوائز للفريق الفائز',
    about:
      'تتوزع الأدوار سرّاً بين المشاركين (مافيا، طبيب، محقق، ومواطنون).\n' +
      'في الليل تتحرك المافيا والطبيب والمحقق سرّاً، وفي النهار يصوّت الأحياء لطرد المشتبه به.',
    channel: true,
    inline: 'mf',
    ready: true
  },
  {
    id: 'out_of_loop',
    emoji: '🎭',
    title: 'منو برا السالفة؟',
    category: 'group',
    players: 'من 3 إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'كشف اللاعب الوحيد الذي لا يعرف السالفة السرية',
    reward: 'نقاط وخبرة وجوائز للأذكى بالتصويت والتخمين',
    about:
      'يعرف جميع اللاعبين الكلمة السرية ضمن الصنف المختار ما عدا لاعباً واحداً يكون «برا السالفة».\n' +
      'يتساءل اللاعبون ويصوّتون لكشفه، ثم يحصل هو على فرصة أخيرة لتخمين الكلمة السرية!',
    channel: true,
    inline: 'ool',
    ready: true
  },
  {
    id: 'among_us',
    emoji: '🚀',
    title: 'أمونغ أس — مهمة الطاقم',
    category: 'group',
    players: 'من 4 إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'إنجاز المهام وكشف المحتال قبل أن يسيطر على المركبة',
    reward: 'إحصائيات للمباريات والفوز والمهام المكتملة',
    about: 'طاقم بمهام قصيرة ومحتالون بأدوار سرية. ينفّذ الطاقم المهام، ويگدر المحتال يختار هدفاً، وبعد البلاغ يصوّت اللاعبون سراً لإخراج المشتبه به. ما توصل رسائل خاصة تلقائياً؛ كل لاعب يفتح دوره ومهامه بنفسه.',
    channel: true,
    inline: 'au',
    ready: true
  },
  {
    id: 'who_knows',
    emoji: '🤝',
    title: 'منو يعرف الثاني أكثر؟',
    category: 'duo',
    players: 'لاعبان (شخصان في التحدي)',
    where: 'في القناة والخاص مع البوت',
    goal: 'معرفة أكبر عدد من إجابات الطرف الثاني الحقيقية',
    reward: 'جوائز وخبرة للفائز ونقاط لكل بطاقة صحيحة',
    about:
      'يرسل البوت لكل مشارك في الخاص سلسلة أسئلة شخصية (أكلتك المفضلة، لونك المفضل، مشروبك، وجهتك…) وتُثبَّت إجابات كل طرف بسرية تامة عند البوت.\n' +
      'بعدها يحاول كل طرف تخمين إجابات الطرف الثاني، وفي النهاية تُكشف جميع البطاقات في القناة لمعرفة من يعرف الثاني أكثر وكم بطاقة أصاب كل طرف.',
    channel: true,
    inline: 'wk',
    randomMatch: true, ready: true
  },
  {
    id: 'rps',
    emoji: '✊',
    title: 'حجرة ورقة مقص',
    category: 'duo',
    players: 'لاعبان (1 ضد 1)',
    where: 'في القناة أو المجموعة',
    goal: 'الفوز بأغلبية الجولات على منافسك',
    reward: '0.011 💵 للفائز',
    about:
      'مواجهة ثنائية كلاسيكية: الحجرة تكسر المقص، والمقص يقص الورقة، والورقة تغطي الحجرة.\n' +
      'التعادل يعيد الجولة، وصاحب أعلى نقاط في النهاية يحسم الفوز. وتكدر تلعبها بالخاص ضد البوت.',
    channel: true,
    play: { label: '🤖 العب ضد البوت', data: 'hub:bot:rps' },
    randomMatch: true, ready: true
  },

  // ─────────────── ⚔️ ألعاب الفرق (2 ضد 2) ───────────────
  {
    id: 'codenames',
    emoji: '🕵️',
    title: 'كود نيمز',
    category: 'team',
    players: '4 لاعبين — فريقان (جاسوس 🕵️ + عميل 👤 لكل فريق)',
    where: 'في القناة أو المجموعة',
    goal: 'كشف جميع بطاقات فريقك قبل الفريق المنافس',
    about:
      'يتنافس الفريقان الأزرق 🔵 والأحمر 🔴 لكشف بطاقاتهما السرية على اللوحة.\n' +
      'يعطي الجاسوس تلميحاً من كلمة واحدة مع عدد البطاقات المرتبطة بها، ويختار العميل البطاقات المقصودة.\n' +
      'الفريق الذي يكشف جميع بطاقاته أولاً يفوز، ومن يكشف بطاقة القاتل 💀 يخسر فوراً.',
    channel: true,
    ready: true
  },

  // ─────────────── 🎉 الألعاب الجماعية بالقناة ───────────────
  {
    id: 'poet',
    emoji: '🎭',
    title: 'احزر الشاعر',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة الشاعر صاحب البيت الشهير',
    reward: 'نقطة لكل إجابة صحيحة وجوائز للمتصدر',
    about:
      'يُعرض بيت شعر عربي شهير في كل جولة مع أربعة شعراء، وعليك معرفة الشاعر القائل.',
    channel: true,
    inline: 'gq poet',
    ready: true
  },
  {
    id: 'guess_player',
    emoji: '⚽',
    title: 'احزر اللاعب',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة اسم لاعب كرة القدم من مسيرته وألقابه',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة وجوائز للمتصدر',
    about:
      'تُعرض معلومات وتلميحات عن نجم كرة قدم عربي أو عالمي مع أربعة أسماء، وعليك معرفة اللاعب المقصود.',
    channel: true,
    inline: 'gq player',
    ready: true
  },
  {
    id: 'football_tournament',
    emoji: '⚽',
    title: 'بطولة كرة القدم الفردية',
    category: 'group',
    players: 'بطولات فردية من 8 أو 16 أو 32 لاعباً',
    where: 'في القناة أو المجموعة',
    goal: 'الفوز بمواجهات ركلات الترجيح 1 ضد 1 والتأهل حتى النهائي',
    reward: 'جوائز وخبرة لبطل البطولة الفردية',
    about: 'كل لاعب ينافس لنفسه، بلا فرق أو زملاء. تُسحب قرعة خروج المغلوب، ويتواجه كل لاعبين بركلات ترجيح فردية؛ الفائز يتأهل للدور التالي حتى يتوّج بطل واحد. هذه البطولة الجماعية هي النظام المخصص لكرة القدم، أما مباراة 1 ضد 1 العادية فموجودة في قسم الألعاب الثنائية.',
    channel: true,
    ready: true
  },
  {
    id: 'guess_song',
    emoji: '🎵',
    title: 'احزر الأغنية',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة الفنان صاحب الأغنية المعروضة',
    reward: 'نقطة لكل إجابة صحيحة وجوائز للمتصدر',
    about:
      'اختر الأغاني العربية أو الإنجليزية، ويعرض البوت اسم أغنية معروفة مع أربعة أسماء فنانين لتعرف لمنو هذه الأغنية.',
    channel: true,
    ready: true
  },
  {
    id: 'odd_word',
    emoji: '🕵️',
    title: 'الكلمة الغريبة',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'اكتشاف الكلمة الدخيلة التي لا تنتمي لبقية الكلمات',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة وجوائز للمتصدر',
    about:
      'يعرض البوت 5 كلمات: 4 منها من نفس الصنف الواضح، وكلمة خامسة دخيلة لا تنتمي إليها.\n' +
      'اختر الكلمة الغريبة قبل انتهاء وقت الجولة.',
    channel: true,
    inline: 'gq odd',
    ready: true
  },

  // ─────────────── 🎉 الألعاب الجماعية بالقناة (من لاعبين إلى 10 لاعبين) ───────────────
  {
    id: 'math',
    emoji: '🧮',
    title: 'تحدي الحساب',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'حصد أعلى نقاط عبر سرعة الحل الصحيح',
    reward: 'نقطة لأسرع إجابة صحيحة في كل جولة',
    about:
      'مسائل حسابية سريعة في الجمع والطرح والضرب من 10 جولات.\n' +
      'يكسب نقطة الجولة أسرع لاعب يختار الناتج الصحيح، وصاحب أعلى رصيد في النهاية يفوز.',
    channel: true,
    inline: 'gq math',
    ready: true
  },
  {
    id: 'trivia_battle',
    emoji: '🧠',
    title: 'معركة المعلومات',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'تحقيق أعلى مجموع نقاط في 10 جولات',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'منافسة معلومات عامة من 10 جولات في مختلف المجالات.\n' +
      'أول لاعب يختار الإجابة الصحيحة يكسب نقطة الجولة، وصاحب أعلى مجموع في النهاية يفوز.',
    channel: true,
    inline: 'gq trivia',
    ready: true
  },
  {
    id: 'general_quiz',
    emoji: '📚',
    title: 'أسئلة عامة',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'حصد أعلى نقاط في 10 جولات ثقافية متنوعة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة وجوائز للمتصدر',
    about:
      'مسابقة جماعية متجددة من 10 جولات تغطي العلوم والفضاء واللغة والطبيعة والثقافة العامة.\n' +
      'أول لاعب يختار الإجابة الصحيحة خلال 15 ثانية يحصد نقطة الجولة، وصاحب أعلى رصيد في النهاية يحسم الفوز.',
    channel: true,
    inline: 'gq general',
    ready: true
  },
  {
    id: 'geography_quiz',
    emoji: '🗺️',
    title: 'جغرافيا',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'حصد أعلى نقاط في 10 جولات جغرافية',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة وجوائز للمتصدر',
    about:
      'منافسة جغرافية شيّقة من 10 جولات تشمل الدول والجزر والمضائق والأنهار والجبال والمحيطات وجغرافية العراق والعالم.\n' +
      'أول إجابة صحيحة تكسب نقطة الجولة، والأعلى رصيداً في ختام الجولات يفوز.',
    channel: true,
    inline: 'gq geo',
    ready: true
  },
  {
    id: 'history_quiz',
    emoji: '🇮🇶',
    title: 'تاريخ',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'حصد أعلى نقاط في 10 جولات تاريخية',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة وجوائز للمتصدر',
    about:
      'منافسة تاريخية ممتعة من 10 جولات تمتد من حضارات سومر وبابل وآشور في العراق إلى التاريخ العربي والإسلامي وأبرز محطات التاريخ العالمي.\n' +
      'أول إجابة صحيحة تكسب نقطة الجولة، وصاحب الصدارة في النهاية يفوز.',
    channel: true,
    inline: 'gq history',
    ready: true
  },
  {
    id: 'gq_country',
    emoji: '🏳️',
    title: 'الدول',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة أكبر عدد من الدول الصحيحة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'تُعرض معلومة مميزة عن دولة من دول العالم في كل جولة، وعليك معرفة الدولة المقصودة.',
    channel: true,
    inline: 'gq country',
    ready: true
  },
  {
    id: 'gq_movie',
    emoji: '🎬',
    title: 'الأفلام',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة أكبر عدد من الأفلام الصحيحة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'نبذة موجزة عن قصة فيلم شهير دون حرق للأحداث، وعليك معرفة اسم الفيلم الصحيح.',
    channel: true,
    inline: 'gq movie',
    ready: true
  },
  {
    id: 'gq_series',
    emoji: '📺',
    title: 'المسلسلات',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة أكبر عدد من المسلسلات الصحيحة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'نبذة موجزة عن مسلسل عربي أو عالمي شهير، وعليك معرفة اسم المسلسل الصحيح.',
    channel: true,
    inline: 'gq series',
    ready: true
  },
  {
    id: 'gq_number',
    emoji: '🧮',
    title: 'الرياضيات',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'حل مسائل رياضية متنوعة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'أسئلة حسابية في الجمع والطرح والضرب والقسمة، وتُعرض الإجابة الصحيحة بعد كل جولة.',
    channel: true,
    inline: 'gq number',
    ready: true
  },
  {
    id: 'gq_food',
    emoji: '🍲',
    title: 'الأكلات',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة أكبر عدد من الأكلات الصحيحة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'وصف لأشهر الأكلات العربية والعالمية، وعليك معرفة اسم الأكلة الصحيحة.',
    channel: true,
    inline: 'gq food',
    ready: true
  },
  {
    id: 'gq_flags',
    emoji: '🚩',
    title: 'الأعلام',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة أكبر عدد من أعلام الدول',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'يُعرض علم إحدى الدول في كل جولة، وعليك معرفة الدولة صاحبة هذا العلم.',
    channel: true,
    inline: 'gq flags',
    ready: true
  },
  {
    id: 'gq_capitals',
    emoji: '🏛️',
    title: 'العواصم',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة أكبر عدد من عواصم الدول',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'تُذكر دولة في كل جولة، وعليك معرفة عاصمتها الصحيحة.',
    channel: true,
    inline: 'gq capitals',
    ready: true
  },
  {
    id: 'gq_continents',
    emoji: '🌍',
    title: 'دولة القارة',
    category: 'group',
    guess: true,
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة الدولة التي تقع ضمن القارة المطلوبة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about:
      'تُحدَّد قارة في كل جولة، وعليك معرفة الدولة التي تقع ضمن هذه القارة من بين الدول المعروضة.',
    channel: true,
    inline: 'gq continents',
    ready: true
  },

  // ─────────────── 🏟️ جميع الألعاب التفاعلية الـ 25 الجديدة (جماعية + 1v1 + 2v2 + 3v3 + 4v4) ───────────────
  ...(Object.keys(ARX.ARENA_MODES) as ARX.ArenaMode[]).map(m => {
    const meta = ARX.ARENA_MODES[m];
    return {
      id: meta.mode,
      emoji: meta.emoji,
      title: meta.title,
      category: meta.category,
      players: meta.playersLabel,
      where: 'في القناة أو المجموعة',
      goal: meta.goal,
      reward: meta.reward,
      about: meta.about,
      channel: true,
      inline: `arx ${meta.shortCode}`,
      ready: true
    } as BotGameCard;
  }),

  // ─────────────── ⚡ ألعاب جماعية سريعة ───────────────
  {
    id: 'fast_islamic',
    emoji: '🕌',
    title: 'أسئلة دينية',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'حصد أعلى النقاط في أسئلة القرآن والأنبياء والسيرة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'منافسة دينية متجددة من 10 جولات عن القرآن الكريم والأنبياء والصحابة والسيرة النبوية.',
    channel: true,
    inline: 'gq islamic',
    ready: true
  },
  {
    id: 'fast_science',
    emoji: '🔬',
    title: 'علوم',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'اختبار المعرفة العلمية في مجالات متنوعة',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'جولات مشوّقة في الفيزياء والكيمياء والأحياء وجسم الإنسان والفضاء والاختراعات.',
    channel: true,
    inline: 'gq science',
    ready: true
  },
  {
    id: 'fast_animals',
    emoji: '🐾',
    title: 'الحيوانات والكائنات الحية',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة الحيوانات والكائنات الحية من المعلومات والصفات',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'لعبة موحّدة تجمع أسئلة معلومات الحيوانات والطيور والكائنات البحرية مع تخمين الكائن من صفاته وحقائقه.',
    channel: true,
    inline: 'gq animals',
    ready: true
  },
  {
    id: 'fast_dialects',
    emoji: '🗣️',
    title: 'اللهجة العراقية',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة معنى المفردة العراقية بالفصحى',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'يعرض البوت مفردة عراقية أصيلة، واختر معناها المقابل باللغة العربية الفصحى من أربعة خيارات.',
    channel: true,
    inline: 'gq dialects',
    ready: true
  },
  {
    id: 'fast_brands',
    emoji: '🚘',
    title: 'السيارات',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'التعرّف على طراز السيارة من صورتها',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'يعرض البوت صورة سيارة حقيقية وأربعة طرازات للاختيار؛ أول إجابة صحيحة تحصد نقطة الجولة.',
    channel: true,
    inline: 'gq cars',
    ready: true
  },
  {
    id: 'fast_tf',
    emoji: '✅',
    title: 'صح لو خطأ السريع',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'سباق سرعة حاسم لاختيار صح أو خطأ قبل الجميع',
    reward: 'نقطة لأسرع إجابة صحيحة في كل جولة',
    about: 'تُعرض حقيقة مدهشة مع زرّين فقط (✅ صح / ❌ خطأ)؛ أول إجابة صحيحة تحسم نقطة الجولة فوراً!',
    channel: true,
    inline: 'gq tf',
    ready: true
  },
  {
    id: 'fast_emoji_math',
    emoji: '🧮',
    title: 'إيموجي المعادلات الذكية',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'حل المعادلات المصوّرة بالإيموجي بأسرع وقت',
    reward: 'نقطة لأسرع حل صحيح في كل جولة',
    about: 'ألغاز معادلات رمزية بالرموز التعبيرية تختبر سرعة البديهة والحساب الذهني.',
    channel: true,
    inline: 'gq emath',
    ready: true
  },

  {
    id: 'guess_novel',
    emoji: '📚',
    title: 'الروايات والكتب',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة الرواية أو الكتاب الشهير من فكرته وأبطاله',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة وجوائز للمتصدر',
    about: 'نبذة مشوّقة عن كتاب أو رواية عربية أو عالمية خالدة مع 4 خيارات لاختيار العمل الصحيح.',
    channel: true,
    inline: 'gq novel',
    ready: true
  },
  {
    id: 'guess_landmark',
    emoji: '🏛️',
    title: 'المعالم السياحية',
    category: 'group',
    players: 'من لاعبين إلى 10 لاعبين',
    where: 'في القناة أو المجموعة',
    goal: 'معرفة المعلم السياحي أو الأثري الشهير من وصفه',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة وجوائز للمتصدر',
    about: 'وصف معماري وتاريخي لأشهر المعالم العراقية والعربية والعالمية وعليك معرفة المعلم المقصود.',
    channel: true,
    inline: 'gq landmark',
    ready: true
  },
  {
    id: 'arabic_vocab', emoji: '📖', title: 'مفردات عربية فصيحة', category: 'group',
    players: 'من لاعبين إلى 10 لاعبين', where: 'في القناة أو المجموعة',
    goal: 'اكتشاف معنى المفردة الفصيحة من أربعة خيارات',
    reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'أسئلة في مفردات عربية فصيحة نادرة، وكل الخيارات بالعربية الفصحى.',
    channel: true, inline: 'gq arabic_vocab', ready: true
  },
  {
    id: 'arabic_synonyms', emoji: '🪶', title: 'مرادفات عربية', category: 'group',
    players: 'من لاعبين إلى 10 لاعبين', where: 'في القناة أو المجموعة',
    goal: 'اختيار مرادف الكلمة الفصيحة', reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'تحدي مرادفات فصيحة بأربعة خيارات عربية خالصة.',
    channel: true, inline: 'gq arabic_synonyms', ready: true
  },
  {
    id: 'arabic_antonyms', emoji: '↔️', title: 'أضداد عربية', category: 'group',
    players: 'من لاعبين إلى 10 لاعبين', where: 'في القناة أو المجموعة',
    goal: 'اختيار ضدّ المفردة الفصيحة', reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'جولات لاختيار الأضداد الصحيحة باللغة العربية الفصحى.',
    channel: true, inline: 'gq arabic_antonyms', ready: true
  },
  {
    id: 'arabic_plurals', emoji: '🔤', title: 'مفرد وجمع', category: 'group',
    players: 'من لاعبين إلى 10 لاعبين', where: 'في القناة أو المجموعة',
    goal: 'اختيار الجمع الفصيح الصحيح', reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'اختبر معرفتك بجمع التكسير وجموع العربية الفصيحة.',
    channel: true, inline: 'gq arabic_plurals', ready: true
  },
  {
    id: 'arabic_grammar', emoji: '✍️', title: 'قواعد ونحو', category: 'group',
    players: 'من لاعبين إلى 10 لاعبين', where: 'في القناة أو المجموعة',
    goal: 'الإجابة عن أسئلة النحو والصرف والإعراب', reward: 'نقطة لأول إجابة صحيحة في كل جولة',
    about: 'أسئلة عربية فصيحة في قواعد اللغة والنحو والصرف والإعراب.',
    channel: true, inline: 'gq arabic_grammar', ready: true
  },
  {
    id: 'truth_lie_duo', emoji: '🤥', title: 'حقيقة وكذبة', category: 'duo',
    players: 'لاعبان فقط', where: 'في المجموعة والخاص',
    goal: 'اكتشاف الموقف المفبرك الذي يكتبه الخصم', reward: 'الفوز لمن يكتشف الكذبة',
    about: 'كل لاعب يرسل موقفاً حقيقياً وآخر مفبركاً برسالتين منفصلتين في الخاص. بعدها يخمّن كل لاعب أيّ موقف من موقفي خصمه هو الكذبة، وتُعرض النتيجة بعد انتهاء التخمينين.',
    channel: true, inline: 'st duo', randomMatch: true, ready: true
  },
  {
    id: 'truth_lies_group', emoji: '🕵️', title: 'كذبة وحقائق', category: 'group',
    players: 'من 3 إلى 10 لاعبين', where: 'في المجموعة والخاص',
    goal: 'كشف اللاعب الوحيد الذي يختلق موقفاً', reward: 'يفوز الفريق إذا كشف صاحب الكذبة بالتصويت',
    about: 'يختار البوت لاعباً سراً ليختلق موقفاً، بينما يرسل الآخرون مواقف حقيقية في الخاص. تظهر المواقف دون أسماء، ثم يصوّت اللاعبون لكشف الكاذب.',
    channel: true, inline: 'st group', ready: true
  },
  {
    id: 'guess_elimination', emoji: '🔎', title: 'خمن واستبعد', category: 'duo',
    players: 'لاعبان فقط', where: 'في المجموعة والخاص',
    goal: 'اكتشاف اختيار الخصم بأسئلة صفات واستبعادات', reward: 'نقطة للفائز الذي يخمّن اختيار خصمه أولاً',
    about: 'يختار كل لاعب سراً اسماً من فئة متنوعة. يتناوب اللاعبان على أسئلة نعم/لا غير مكررة، ويستبعدان المرشحين حتى يخمّن أحدهما اختيار خصمه. تشمل الفئات لاعبي كرة، حيوانات، فواكه، مزيجاً، وأسماء مركّبة طريفة.',
    channel: true, inline: 'ge mixed', randomMatch: true, ready: true
  },
  {
    id: 'chess', emoji: '♟️', title: 'شطرنج 1 ضد 1', category: 'duo',
    players: 'لاعبان فقط', where: 'في المجموعة',
    goal: 'كش مات لملك الخصم', reward: 'فوز بالكش مات أو التعادل بالقواعد الرسمية',
    about: 'مباراة شطرنج كاملة بحركات قانونية، مع اختيار قطعة ومربع وجهة من لوحة تفاعلية. الأبيض يبدأ، والترقية تتم تلقائياً إلى وزير. تگدر تلعب أيضاً بالخاص ضد البوت.',
    channel: true, inline: 'chess', play: { label: '🤖 العب ضد البوت', data: 'hub:bot:chess' }, randomMatch: true, ready: true
  }
];

// مسابقات الأسئلة يمكن تشغيلها بمطابقة خاصة بين لاعبين من دون الحاجة إلى مجموعة مشتركة.
for (const game of BOT_GAMES) {
  if (game.inline?.startsWith('gq ') || game.id === 'guess_song') game.randomMatch = true;
}

/** معلومات الأصناف */
const GAME_CATEGORIES: Record<string, { emoji: string; title: string; intro: string }> = {
  duo: {
    emoji: '👥',
    title: 'ألعاب ثنائية (1 ضد 1)',
    intro: 'منافسات مباشرة وجهاً لوجه وتحديات سريعة بين لاعبين.'
  },
  team: {
    emoji: '⚔️',
    title: 'ألعاب الفرق (2 ضد 2)',
    intro: 'منافسات تكتيكية وتعاونية بنظام الفريقين (2 ضد 2).'
  },
  team3: {
    emoji: '🔥',
    title: 'ألعاب ثلاثية (3v3)',
    intro: 'مواجهات حماسية بنظام الفريقين الثلاثيين (3 ضد 3).'
  },
  team4: {
    emoji: '🏰',
    title: 'ألعاب رباعية (4v4)',
    intro: 'معارك عشائر وفرق كبرى بنظام (4 ضد 4).'
  },
  group: {
    emoji: '🎉',
    title: 'الألعاب الجماعية',
    intro: 'ألعاب جماعية متنوعة؛ اختار اللعبة وابدأ التحدي.'
  }
};

/** ترتيب ألعاب الجماعية حسب تقارب طريقة اللعب والموضوع. */
const GROUP_GAME_ORDER = [
  'mafia', 'out_of_loop', 'among_us', 'truth_lies_group',
  'geography_quiz', 'gq_country', 'gq_flags', 'gq_capitals', 'gq_continents',
  'history_quiz', 'fast_islamic', 'poet',
  'guess_player', 'football_tournament', 'guess_song', 'gq_movie', 'gq_series', 'guess_novel', 'guess_landmark',
  'math', 'gq_number', 'trivia_battle', 'general_quiz', 'odd_word',
  'fast_science', 'fast_animals',
  'fast_dialects', 'arabic_vocab', 'arabic_synonyms', 'arabic_antonyms', 'arabic_plurals', 'arabic_grammar',
  'gq_food', 'fast_brands', 'fast_tf', 'fast_emoji_math'
];

const REQUIRED_SUBSCRIPTION_CHANNEL = '@pleasegodimtired';
const REQUIRED_SUBSCRIPTION_URL = 'https://t.me/pleasegodimtired';

/** رقم اللعبة بمعرّفها */
function findBotGame(id: string): BotGameCard | undefined {
  return BOT_GAMES.find(g => g.id === id);
}

function inlineDestinationButton(text: string, query: string, allowPrivateChat: boolean) {
  return {
    text,
    switch_inline_query_chosen_chat: {
      query: `!game ${query}`,
      allow_user_chats: allowPrivateChat,
      allow_group_chats: true,
      allow_channel_chats: true
    }
  };
}

/** Keep existing game controls and add a destination picker for the same variant. */
function withReplay(keyboard: any[][], query: string, finished: boolean): any[][] {
  if (!query || !finished) return keyboard;
  return [...keyboard, [inlineDestinationButton('اللعب مرة أخرى', query, true)]];
}

function canPlayInPrivateChat(game: BotGameCard): boolean {
  if (!game.ready || !game.channel) return false;
  if (['codenames', 'mafia', 'among_us'].includes(game.id)) return false;
  if (game.category === 'team' || game.category === 'team3' || game.category === 'team4') return false;
  return Boolean(game.inline) || game.id === 'rps' || game.id === 'football_tournament';
}


/** Stable IDs keep favorites valid across renamed games and restarts. */
type FavoriteGroup = 'measure' | 'games' | 'solo' | 'interactive';
interface FavoriteEntry { key: string; title: string; emoji: string; group: FavoriteGroup; section?: string; callback?: string; path?: string; }
const SOLO_FAVORITES: FavoriteEntry[] = [
  { key: 's_poet', title: 'احزر الشاعر بالخاص', emoji: '🎭', group: 'solo', callback: 'po:new' },
  { key: 's_song', title: 'احزر الأغنية بالخاص', emoji: '🎵', group: 'solo', callback: 'sg:new' },
  { key: 's_math', title: 'تحدي الحساب بالخاص', emoji: '🔢', group: 'solo', callback: 'ma:new' }
];
const INTERACTIVE_FAVORITES: FavoriteEntry[] = [
  { key: 'i_chess', title: 'الشطرنج التفاعلي', emoji: '♟️', group: 'interactive', path: '/chess' },
  { key: 'i_uno', title: 'أونو التفاعلية', emoji: '🃏', group: 'interactive', path: '/uno' },
  { key: 'i_gartic', title: 'لعبة الرسم التفاعلية', emoji: '🎨', group: 'interactive', path: '/gartic' },
  { key: 'i_poker', title: 'بوكر تكساس التفاعلية', emoji: '🃏', group: 'interactive', path: '/poker' },
  { key: 'i_amongus', title: 'أمونغ أس التفاعلية', emoji: '🚀', group: 'interactive', path: '/amongus' },
  { key: 'i_sudoku', title: 'سودوكو', emoji: '🔢', group: 'interactive', path: '/sudoku' },
  { key: 'i_codenames', title: 'كود نيمز التفاعلية', emoji: '🕵️', group: 'interactive', path: '/codenames' }
];
const FAVORITE_CATALOG: FavoriteEntry[] = [
  ...Object.entries(Measure.MEASUREMENT_GAMES).map(([kind, title]) => ({ key: `m_${kind}`, title, emoji: Measure.MEASUREMENT_META[kind as Measure.MeasurementKind].emoji, group: 'measure' as const, section: `measure:${kind}` })),
  ...BOT_GAMES.map(game => ({ key: `g_${game.id}`, title: game.title, emoji: game.emoji, group: 'games' as const, section: `g:${game.id}` })),
  ...SOLO_FAVORITES, ...INTERACTIVE_FAVORITES
];
const FAVORITE_BY_KEY = new Map(FAVORITE_CATALOG.map(entry => [entry.key, entry]));
function findFavorite(key: string): FavoriteEntry | undefined { return FAVORITE_BY_KEY.get(key); }
const FAVORITE_GROUP_LABELS: Record<FavoriteGroup, string> = { measure: 'ألعاب القياس', games: 'ألعاب القنوات والمجموعات', solo: 'الألعاب الفردية', interactive: 'الألعاب التفاعلية' };

/** Everything the bot knows about one of its users. */
interface BotUserRecord {
  id: string;
  name: string;
  username?: string;
  /** Personal game IDs, persisted with this user, never exposed to other chats. */
  favoriteGames?: string[];
  firstSeen: number;
  lastSeen: number;
  /** pressed /start in the private chat at least once */
  started: boolean;
  /** he blocked the bot (we learnt it from a failed private message) */
  blocked: boolean;
  /** the owner banned him: the bot ignores him completely */
  banned?: boolean;
  /** how many times he interacted with the bot */
  actions: number;
  /** did we already tell the owner that this user blocked the bot? */
  blockNotified?: boolean;
  /** last time we forwarded one of his messages to the owner (throttle) */
  lastForward?: number;
  /** last time we answered him with the game explanation (throttle) */
  lastWelcome?: number;
  /** نقاط الألعاب (خمّن الكلمة وغيره) */
  points?: number;
  /** كم مرة حلّ «خمّن الكلمة» */
  wordleWins?: number;
  /** كم جولة خلّصها بـ«خمّن الكلمة» (فاز أو خسر) */
  wordleGames?: number;
  /** كم بيت عرف ناظمه بـ«خمّن الشاعر» */
  poetWins?: number;
  /** كم بيت لعبه بـ«خمّن الشاعر» (فاز أو خسر) */
  poetGames?: number;
  /** ✊ كم مباراة حجرة ورقة مقص فاز */
  rpsWins?: number;
  /** ✊ كم مباراة حجرة ورقة مقص لعب (فاز أو خسر) */
  rpsGames?: number;
  /** 🎵 كم أغنية عرف بـ«خمّن الأغنية» */
  guessSongWins?: number;
  /** 🎵 كم أغنية لعب بـ«خمّن الأغنية» */
  guessSongGames?: number;
  /** 🔢 كم جولة فاز بـ«تحدي الحساب» */
  mathWins?: number;
  /** 🔢 كم جولة لعب بـ«تحدي الحساب» */
  mathGames?: number;
  /** 💵 رصيد الفلوس (غالية — بس من الألعاب مع ناس حقيقيين) */
  money?: number;
  /** 🎖️ نقاط الخبرة (تزيد بكل لعبة أونلاين) */
  xp?: number;
  /** كم لعبة أونلاين لعب */
  onlineGames?: number;
  /** كم لعبة أونلاين فاز */
  onlineWins?: number;
  /** يوم آخر ربح (للسقف اليومي) */
  earnDay?: string;
  /** كم ربح بهاي اليوم */
  earnedToday?: number;
  /** إحصائيات الألعاب الجماعية لكل نوع (speed / trivia / math / flags / ...) */
  gqStats?: Record<string, { games: number; wins: number; points: number }>;
  /** 🔐 ماسترمايند: كم لعبة لعب / فاز / أقل محاولات */
  mmGames?: number;
  mmWins?: number;
  mmBestTries?: number;
  /** ⚽ خمّن اللاعب: كم مباراة لعب / فاز */
  guessPlayerGames?: number;
  guessPlayerWins?: number;
  wkGames?: number;
  wkWins?: number;
  wkCorrect?: number;
  mfGames?: number;
  mfWins?: number;
  amongUsGames?: number;
  amongUsWins?: number;
  amongUsTasks?: number;
  amongUsImpostorWins?: number;
  amongUsCrewWins?: number;
  amongUsEjections?: number;
  oolGames?: number;
  oolWins?: number;
  owGames?: number;
  owWins?: number;
  /** Per-player game starts, including most recently used replay configuration. */
  inlineGameUsage?: Record<string, { count: number; lastUsed: number; query: string }>;
}

/** A chat the bot has seen (group, supergroup or channel). */
interface BotChatRecord {
  id: string;
  type: string;
  title: string;
  lastSeen: number;
}

/**
 * محوّل صوتي اختياري.
 *
 * تيليجرام يشترط OGG/Opus للبصمة الصوتية، والتحويل الحقيقي يحتاج ffmpeg.
 * الـWorker (Cloudflare) ما يشغّل برامج خارجية، فما يسجّل محوّل هنا، وبالتالي
 * البوت ما يرسل "بصمة" مزيفة؛ يسجّل حماية من الفويس الفارغ.
 */
export type AudioTranscoder = (input: Uint8Array) => Promise<Uint8Array | null>;

let audioTranscoder: AudioTranscoder | null = null;

export function registerAudioTranscoder(transcoder: AudioTranscoder | null): void {
  audioTranscoder = transcoder;
}

export function hasAudioTranscoder(): boolean {
  return audioTranscoder !== null;
}

export class TelegramBotManager {
  private token: string = '';
  private isPolling: boolean = false;
  private isWebhook: boolean = false;
  private webhookUrl: string = '';
  private pollAbortController: AbortController | null = null;
  private offset: number = 0;
  private botInfo: any = null;
  private lastError: string | undefined = undefined;
  private lastPollTimestamp: number = 0;

  // Active games stored in memory (Key: Chat ID string)
  private games: Map<string, CodenamesGame> = new Map();
  /** يمنع إرسال تلميحين متزامنين لنفس دور كود نيمز. */
  private codenamesPromptInFlight: Set<string> = new Set();
  /** قفل مؤقت غير محفوظ يمنع النقر المزدوج على «ابدأ» من تكرار الإشعارات. */
  private startingCodenamesGames: Set<string> = new Set();

  // Completed games history for statistics
  private completedGames: CodenamesGame[] = [];

  // Custom words per chat or global
  private customWords: string[] = [];

  // Private "no-command" clue flow:
  // user id -> game chat id that this spymaster must provide a clue for
  private awaitingClueWord: Map<string, string> = new Map();
  // user id -> the typed clue word while waiting for the number choice
  private pendingClueWord: Map<string, { chatId: string; word: string }> = new Map();

  // ---------------------------------------------------------------------
  // Users / chats / owner dashboard
  // ---------------------------------------------------------------------
  private users: Map<string, BotUserRecord> = new Map();
  private favoriteSaveQueue: Promise<void> = Promise.resolve();
  private headToHead = new Map<string, HeadToHeadRecord>();
  private reminders = new Map<string, ReminderRecord>();
  private reminderSettings = new Map<string, ReminderSettings>();
  private reminderDrafts = new Map<string, ReminderDraft>();
  private remindersProcessing = false;
  private reminderPersist?: () => Promise<void>;
  public setReminderPersistence(persist: () => Promise<void>): void { this.reminderPersist = persist; }
  private pendingHeadToHead = new Map<string, number>();
  private playlists = new Map<string, PL.Playlist>();
  private playlistRuns = new Map<string, PL.PlaylistPlayback>();
  private playlistDrafts = new Map<string, { step: 'name'|'audio'|'target'; listId?:string; at:number }>();
  private playlistProcessing = new Set<string>();
  private chats: Map<string, BotChatRecord> = new Map();
  /** Cached subscription checks to avoid asking Telegram for every button tap. */
  private channelSubscriptionCache: Map<string, { isMember: boolean; checkedAt: number }> = new Map();
  private channelSubscriptionChecks = new Map<string, object>();
  /** Telegram id of the bot owner (who gets the dashboard + alerts) */
  private ownerId: string | null = null;
  /** Should the owner receive alerts (new users, blocks, ...)? */
  private ownerAlerts: boolean = true;
  /**
   * Should every message people send to the bot be delivered to the owner?
   * (He can switch this on/off from his panel — sometimes it is too noisy.)
   */
  private ownerInbox: boolean = true;
  /**
   * Banned users list is inside `users`; this maps a message the BOT sent to
   * the owner back to the user it came from, so the owner can reply "حظر".
   */
  private inboxMap: Map<string, string> = new Map();
  /** owner-message id -> the original text of the delivered message (for learning) */
  private inboxRaw: Map<string, string> = new Map();
  /** كلمات إساءة تعلّمها البوت من قرارات صاحب البوت نفسه (رد «حظر») */
  private bannedWords: string[] = [];
  /** الحظر التلقائي للسبّابين: يشتغل/ينطفي من اللوحة */
  private autoBan: boolean = true;
  /** 🟩 «خمّن الكلمة»: لعبة لكل مستخدم داخل الخاص */
  private wordle: Map<string, Wordle.WordleState> = new Map();
  /** 🎭 «خمّن الشاعر» — جولة لكل لاعب (Key: User ID) */
  private poet: Map<string, Poet.PoetRound> = new Map();
  /** أي لعبة راح تنشرها بالقناة (Key: User ID) */
  private pendingChannelGame: Map<string, { gameId: string; rounds?: number; at: number }> = new Map();
  /** طوابير مطابقة مستقلة لكل لعبة تدعم جلسات خاصة بين لاعبين، وتُحفظ عبر إعادة التشغيل. */
  private randomMatchQueues: Map<string, Array<{ userId: string; name: string; queuedAt: number }>> = new Map();
  /** ✊✋✌️ مباريات حجرة ورقة مقص بالقنوات (Key: chatId) */
  private rpsGames: Map<string, RPS.RPSGame> = new Map();
  private gqGames: Map<string, GG.QuizGame> = new Map();
  // Prevent delayed Telegram edits from repainting an older quiz state last.
  private quizPaintQueues = new WeakMap<GG.QuizGame, Promise<void>>();
  private timedBoardQueues = new WeakMap<ARX.ArenaGame | TRN.TournamentGame, Promise<void>>();
  private mmGames: Map<string, GG.MMGame> = new Map();
  /** 🎵 جولات خمّن الأغنية (Key: user id) */
  private song: Map<string, Song.SongRound> = new Map();
  /** 🔢 جولات تحدي الحساب (Key: user id) */
  private mathGames: Map<string, MathGame.MathRound> = new Map();
  private wkGames: Map<string, WK.WKGame> = new Map();
  private storyGames: Map<string, STORY.StoryGame> = new Map();
  private guessEliminationGames: Map<string, GE.GuessGame> = new Map();
  private chessGames: Map<string, CH.ChessGame> = new Map();
  private mafiaGames: Map<string, MF.MafiaGame> = new Map();
  private amongUsGames: Map<string, AU.AmongUsGame> = new Map();
  private amongUsCompletedMatches = 0;
  private oolGames: Map<string, OOL.OOLGame> = new Map();
  private arenaGames: Map<string, ARX.ArenaGame> = new Map();
  private measurementGames: Map<string, Measure.MeasurementGame> = new Map();
  private tournamentGames: Map<string, TRN.TournamentGame> = new Map();
  private pendingClosestNum: Map<string, string> = new Map();
  private whispers: Map<string, MS.WhisperRecord> = new Map();
  private inlineWhisperChoices: Map<string, MS.WhisperRecord> = new Map();
  // Serialize card edits per message so simultaneous readers cannot paint an
  // older count or reader list over a newer one.
  private whisperCardEdits = new Map<string, Promise<void>>();
  private pendingWhisperLaunches: Map<string, Array<{ triggerMessageId: number; launcherMessageId: number; creatorId?: string; createdAt: number }>> = new Map();
  private pendingWhispers: Map<string, MS.PendingWhisperDraft> = new Map();
  private pendingSocialDl: Map<string, MS.SocialPlatform> = new Map();
  private seenUpdateIds: Set<number> = new Set();
  private activeSocialDownloads: Set<string> = new Set();
  /** آخر رابط فشل تحميله لكل مستخدم — زر «جرّب مرة ثانية» يعيد نفس المحاولة بلا كتابة الرابط. */
  private lastSocialAttempt: Map<string, { platform: MS.SocialPlatform; url: string }> = new Map();
  private activeDownloadSlots: number = 0;
  private waitingDownloadResolvers: Array<() => void> = [];
  private rouletteSessions: Map<string, EXT.RouletteSession> = new Map();
  private privateRouletteLists: Map<string, string[]> = new Map();
  private pendingRouletteText: Set<string> = new Set();
  private pendingAgeCalc: Set<string> = new Set();
  private pendingCinemaFlows: Map<string, CinemaFlowState> = new Map();
  /** محادثات تنتظر نص بحث عن كتاب (chat id). */
  private pendingBookSearch: Map<string, { at: number }> = new Map();
  /** آخر الكتب اللي انعرضت لكل محادثة — حتى «كتاب ثاني» ما يكررها. */
  private recentBooks: Map<string, string[]> = new Map();
  /** مكتبة الكتب الكبيرة المبنية من Open Library. */
  private bookCatalog!: BookCatalog;
  private channelBookIndex: ChannelBookIndex;
  private channelImportQueue: ChannelImportQueue;
  private footballTeamFollows: Map<string, FootballTeamFollow> = new Map();
  private pendingFootballFollow: Set<string> = new Set();
  private cinemaSubtitleResults: Map<string, Cinema.OpenSubtitleResult[]> = new Map();
  private lastCinemaRecognition: Map<string, { title: string; kind: Cinema.CinemaSubtitleKind }> = new Map();
  private readonly geminiApiKey: string;
  private readonly openSubtitlesApiKey: string;
  private readonly openSubtitlesUserAgent: string;
  private readonly interactiveGamesUrl: string;
  private readonly whoKnowsShareInfo?: (uid:string,id:string)=>Promise<{name:string;title:string}|null>;
  private pendingConvert: Map<string, { fileId: string; kind: string }> = new Map();
  private shapeVideos: Map<string, { fileId: string; session: string; at: number; directCircle?: boolean }> = new Map();
  private directCircleUploads = new Set<string>();
  private audioEditDrafts: Map<string, EXT.AudioMetadataDraft> = new Map();
  private audioOutputDrafts: Map<string, EXT.AudioMetadataDraft> = new Map();
  private audioMetadataPresets: Map<string, EXT.AudioMetadataPreset[]> = new Map();
  private avatarDeliveredV2: boolean = false;
  private pendingVocalSep: Set<string> = new Set();
  private songSearches: Map<string, MS.SongSearchHit[]> = new Map();
  /** Brief, persisted outage for one exact YouTube ID; never claim the song is gone. */
  private youtUnavailable = new Map<string, number>();
  private youtDeliveries = new Set<string>();
  private youtIssueCounter = 0;
  private ownerIssueReportsEnabled = true;
  private readonly recentOwnerIssues = new Map<string, number>();
  private youtIssueQueue: Promise<void> = Promise.resolve();
  private readonly nextYoutIssueNumber?: () => Promise<number>;
  private commandsSyncVer: number = 0;
  /** هل البيئة الخارجية (Cloudflare Durable Object Alarm) تدير المؤقت؟ */
  private externalScheduler: boolean = false;
  private localQuizTimer: any = null;

  constructor(
    initialToken?: string,
    ownerId?: string,
    externalScheduler: boolean = false,
    serviceConfig: {
      geminiApiKey?: string;
      openSubtitlesApiKey?: string;
      openSubtitlesUserAgent?: string;
      interactiveGamesUrl?: string;
      whoKnowsShareInfo?: (uid:string,id:string)=>Promise<{name:string;title:string}|null>;
      ownerIssueReportsEnabled?: boolean;
      /** تخزين Durable Object لمكتبة الكتب الكبيرة (اختياري). */
      bookStorage?: BookStorageAdapter;
      scheduleChannelImport?: () => Promise<void>;
      nextYoutIssueNumber?: () => Promise<number>;
    } = {}
  ) {
    if (initialToken) {
      this.token = initialToken.trim();
    }
    if (ownerId) this.ownerId = String(ownerId);
    this.externalScheduler = externalScheduler;
    this.nextYoutIssueNumber = serviceConfig.nextYoutIssueNumber;
    this.whoKnowsShareInfo = serviceConfig.whoKnowsShareInfo;
    this.ownerIssueReportsEnabled = serviceConfig.ownerIssueReportsEnabled !== false;
    this.geminiApiKey = String(serviceConfig.geminiApiKey || process.env.GEMINI_API_KEY || '').trim();
    this.openSubtitlesApiKey = String(serviceConfig.openSubtitlesApiKey || process.env.OPEN_SUBTITLES_API_KEY || '').trim();
    this.openSubtitlesUserAgent = String(serviceConfig.openSubtitlesUserAgent || process.env.OPEN_SUBTITLES_USER_AGENT || 'CodenamesTelegramBot v1.0').trim();
    this.interactiveGamesUrl = String(serviceConfig.interactiveGamesUrl || process.env.INTERACTIVE_GAMES_URL || 'https://codenames-telegram-bot.codenames-dhualfaqaar.workers.dev/interactive').trim();
    const channelStorage = serviceConfig.bookStorage || memoryBookStorage();
    this.channelBookIndex = new ChannelBookIndex(channelStorage);
    this.channelImportQueue = new ChannelImportQueue(channelStorage, this.channelBookIndex, serviceConfig.scheduleChannelImport);
    // تلخيص عربي للكتب اللي ما إلها وصف عند Open Library (نفس مفتاح Gemini).
    this.bookCatalog = new BookCatalog(serviceConfig.bookStorage, undefined, {
      summarizer: async (book, source) => {
        if (!this.geminiApiKey) return '';
        return summarizeBookWithGemini(
          {
            title: book.title,
            author: book.author,
            year: book.year,
            subjects: book.subject ? [book.subject] : [],
            genres: book.genres,
            language: book.lang
          },
          this.geminiApiKey,
          { source }
        );
      },
      localizer: book => localizeBookWithGemini(book, this.geminiApiKey)
    });
    this.seedInitialMatchHistory();
  }

  private seedInitialMatchHistory() {
    // Seed initial realistic finished matches so stats have meaningful charts right away
    const sampleCards = [
      { id: 0, word: 'شمس', type: 'blue' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'سارة' } },
      { id: 1, word: 'بحر', type: 'blue' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'سارة' } },
      { id: 2, word: 'تاج', type: 'blue' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'أحمد' } },
      { id: 3, word: 'قمر', type: 'red' as CardType, revealed: true, revealedBy: { team: 'red' as const, playerName: 'نور' } },
      { id: 4, word: 'نار', type: 'red' as CardType, revealed: true, revealedBy: { team: 'red' as const, playerName: 'عمر' } },
      { id: 5, word: 'سيف', type: 'bystander' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'سارة' } },
      { id: 6, word: 'ليل', type: 'assassin' as CardType, revealed: false },
    ];

    const match1: CodenamesGame = {
      id: 'match_hist_1',
      chatTitle: 'كروب الشباب 🎮',
      status: 'game_over',
      startingTeam: 'blue',
      currentTurn: 'blue',
      cards: sampleCards,
      players: [
        { id: 'u1', name: 'أحمد', team: 'blue', role: 'spymaster' },
        { id: 'u2', name: 'سارة', team: 'blue', role: 'operative' },
        { id: 'u3', name: 'عمر', team: 'red', role: 'spymaster' },
        { id: 'u4', name: 'نور', team: 'red', role: 'operative' },
      ],
      clueHistory: [],
      winner: 'blue',
      winReason: 'all_cards_found',
      wordPack: 'arabic_standard',
      logs: [],
      createdAt: Date.now() - 3600000 * 4,
      updatedAt: Date.now() - 3600000 * 3.5,
    };

    const match2: CodenamesGame = {
      id: 'match_hist_2',
      chatTitle: 'ديوانية بغداد ☕',
      status: 'game_over',
      startingTeam: 'red',
      currentTurn: 'red',
      cards: [
        { id: 0, word: 'دجلة', type: 'red' as CardType, revealed: true, revealedBy: { team: 'red' as const, playerName: 'نور' } },
        { id: 1, word: 'كليجة', type: 'red' as CardType, revealed: true, revealedBy: { team: 'red' as const, playerName: 'نور' } },
        { id: 2, word: 'شناشيل', type: 'red' as CardType, revealed: true, revealedBy: { team: 'red' as const, playerName: 'علي' } },
        { id: 3, word: 'فانوس', type: 'blue' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'سارة' } },
        { id: 4, word: 'طوبة', type: 'assassin' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'حيدر' } },
      ],
      players: [
        { id: 'u3', name: 'عمر', team: 'red', role: 'spymaster' },
        { id: 'u4', name: 'نور', team: 'red', role: 'operative' },
        { id: 'u5', name: 'علي', team: 'red', role: 'operative' },
        { id: 'u1', name: 'أحمد', team: 'blue', role: 'spymaster' },
        { id: 'u6', name: 'حيدر', team: 'blue', role: 'operative' },
      ],
      clueHistory: [],
      winner: 'red',
      winReason: 'assassin_triggered',
      wordPack: 'arabic_iraqi',
      logs: [],
      createdAt: Date.now() - 3600000 * 2,
      updatedAt: Date.now() - 3600000 * 1.5,
    };

    const match3: CodenamesGame = {
      id: 'match_hist_3',
      chatTitle: 'أصدقاء الجامعة 🎓',
      status: 'game_over',
      startingTeam: 'blue',
      currentTurn: 'blue',
      cards: [
        { id: 0, word: 'ذهب', type: 'blue' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'فاطمة' } },
        { id: 1, word: 'فضة', type: 'blue' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'فاطمة' } },
        { id: 2, word: 'تاج', type: 'blue' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'سارة' } },
        { id: 3, word: 'قصر', type: 'blue' as CardType, revealed: true, revealedBy: { team: 'blue' as const, playerName: 'فاطمة' } },
        { id: 4, word: 'نور', type: 'red' as CardType, revealed: true, revealedBy: { team: 'red' as const, playerName: 'عمر' } },
      ],
      players: [
        { id: 'u7', name: 'فاطمة', team: 'blue', role: 'operative' },
        { id: 'u2', name: 'سارة', team: 'blue', role: 'operative' },
        { id: 'u1', name: 'أحمد', team: 'blue', role: 'spymaster' },
        { id: 'u3', name: 'عمر', team: 'red', role: 'spymaster' },
      ],
      clueHistory: [],
      winner: 'blue',
      winReason: 'all_cards_found',
      wordPack: 'arabic_standard',
      logs: [],
      createdAt: Date.now() - 3600000,
      updatedAt: Date.now() - 1800000,
    };

    this.completedGames = [match3, match2, match1];
  }

  /**
   * تسجيل مباراة خلصت + صرف جوائزها (فلوس/مستوى) مرة وحدة بس.
   * يرجّع نص الجوائز إذا انصرفت، حتى ينرسل للقناة.
   */
  public recordFinishedGame(game: CodenamesGame): string | null {
    if (game.status !== 'game_over') return null;
    const exists = this.completedGames.some(g => g.id === game.id);
    if (!exists) {
      this.completedGames.unshift(game);
      if (this.completedGames.length > 50) {
        this.completedGames = this.completedGames.slice(0, 50);
      }
    }
    if (exists) return null;
    return this.settleCodenamesMatch(game);
  }

  // ---------------------------------------------------------------------
  // 💵 اقتصاد المباريات (فلوس غالية + خبرة/مستوى) — ناس حقيقيين بس
  // ---------------------------------------------------------------------

  /** سجل اللاعب (وينشئه إذا ما موجود) حتى نحدّث محفظته */
  private walletOf(player: Player): BotUserRecord {
    return this.ensureUser(player.id, player.name, player.username);
  }

  /** يجلب سجل المستخدم أو ينشئه فوراً حتى ما تضيع إحصائية أي لاعب بالقناة أو الخاص */
  private ensureUser(id: string | number, name?: string, username?: string): BotUserRecord {
    const key = String(id);
    let rec = this.users.get(key);
    if (!rec) {
      const now = Date.now();
      rec = {
        id: key,
        name: name || 'لاعب',
        username,
        firstSeen: now,
        lastSeen: now,
        started: false,
        blocked: false,
        banned: false,
        actions: 0
      };
      this.users.set(key, rec);
    } else {
      if (name && name !== 'لاعب' && name !== 'الناشر') rec.name = name;
      if (username) rec.username = username;
    }
    return rec;
  }

  private inlineGameKey(query: string): string | undefined {
    if (typeof query !== 'string') return undefined;
    const q = query.trim().toLowerCase();
    if (['cn', 'mf', 'ool', 'au', 'wk', 'chess'].includes(q)) return q;
    if (/^rps (5|10|15)$/.test(q)) return 'rps';
    if (q === 'gq mm') return 'gq:mm';
    const quiz = /^gq (?:speed )?([a-z_]+)$/.exec(q);
    if (quiz && Object.prototype.hasOwnProperty.call(GG.QUIZ_KINDS, quiz[1])) return `gq:${quiz[1]}`;
    const arena = /^arx ([a-z0-9_]+)$/.exec(q);
    if (arena) { const mode = ARX.findArenaModeByShort(arena[1]); if (mode) return `arx:${mode}`; }
    const tournament = /^trn ([a-z_]+) (8|16|32)$/.exec(q);
    if (tournament && TRN.isValidDiscipline(tournament[1])) return `trn:${tournament[1]}`;
    const story = /^st (duo|group)$/.exec(q);
    if (story) return `st:${story[1]}`;
    const guess = /^ge (football|animals|fruits|mixed|mashup)$/.exec(q);
    if (guess) return `ge:${guess[1]}`;
    const measure = /^measure ([a-z_]+)$/.exec(q);
    if (measure && Measure.isMeasurementKind(measure[1])) return `measure:${measure[1]}`;
    return undefined;
  }

  /** Legacy statistics have no reliable latest configuration or time; use defaults. */
  private inlineGameHistory(rec: BotUserRecord): Record<string, { count: number; lastUsed: number; query: string }> {
    const entries: Record<string, { count: number; lastUsed: number; query: string }> = {};
    const add = (query: string, count: unknown, lastUsed = 0) => {
      const key = this.inlineGameKey(query);
      const n = Number(count);
      if (key && Number.isFinite(n) && n > 0) entries[key] = { count: Math.floor(n), lastUsed, query };
    };
    add('rps 5', rec.rpsGames); add('gq mm', rec.mmGames); add('mf', rec.mfGames);
    add('ool', rec.oolGames); add('au', rec.amongUsGames); add('wk', rec.wkGames);
    for (const [kind, stat] of Object.entries(rec.gqStats || {})) {
      if (Object.prototype.hasOwnProperty.call(GG.QUIZ_KINDS, kind)) add(`gq ${kind}`, stat.games);
      else if (Object.prototype.hasOwnProperty.call(ARX.ARENA_MODES, kind)) add(`arx ${kind}`, stat.games);
      // Tournament records do not preserve the previous participant capacity.
    }
    const cnMatches = this.realMatches().filter(g => g.players?.some(p => String(p.id) === rec.id));
    if (cnMatches.length) add('cn', cnMatches.length, Math.max(0, ...cnMatches.map(g => Number(g.updatedAt) || 0)));
    for (const [key, saved] of Object.entries(rec.inlineGameUsage || {})) {
      if (!saved || this.inlineGameKey(saved.query) !== key || !Number.isFinite(saved.count) || saved.count < 1 || !Number.isFinite(saved.lastUsed)) continue;
      entries[key] = { count: Math.max(entries[key]?.count || 0, saved.count), lastUsed: saved.lastUsed, query: saved.query };
    }
    return entries;
  }

  /** Record actual participants once per started match, never inline previews or lobby browsing. */
  private rememberInlineGame(game: { status: string; players: Array<{ id: string | number; name: string; isBot?: boolean }> }, query: string) {
    if (game.status === 'lobby' || !this.inlineGameKey(query)) return;
    const mutable = game as typeof game & { inlineUsagePlayers?: string[] };
    const tracked = new Set(mutable.inlineUsagePlayers || []);
    for (const p of game.players || []) {
      const id = String(p.id || '');
      if (!/^\d+$/.test(id) || p.isBot || tracked.has(id)) continue;
      const rec = this.ensureUser(id, p.name);
      const history = this.inlineGameHistory(rec);
      const key = this.inlineGameKey(query)!;
      // A restored, previously running game may already have contributed to
      // legacy finish stats before its first board repaint on this version.
      const alreadyRewarded = Boolean((game as typeof game & { rewarded?: boolean }).rewarded);
      const oldSaved = rec.inlineGameUsage?.[key]?.count || 0;
      const count = alreadyRewarded
        ? Math.max(history[key]?.count || 0, oldSaved + 1)
        : (history[key]?.count || 0) + 1;
      history[key] = { count, lastUsed: Date.now(), query };
      // Bounded and stored with each user in the existing partitioned state.
      rec.inlineGameUsage = Object.fromEntries(Object.entries(history)
        .sort((a, b) => b[1].count - a[1].count || b[1].lastUsed - a[1].lastUsed).slice(0, 100));
      tracked.add(id);
    }
    mutable.inlineUsagePlayers = [...tracked];
  }

  /** سطر اقتباس ملوّن موحّد لأي اسم شخص بكل مكان بالبوت: > 1 - | *الاسم* | ... */
  private quoteRow(rankOrIcon: number | string, name: string, detail = ''): string {
    const safeName = GG.md(name || 'لاعب');
    const prefix = typeof rankOrIcon === 'number' ? `${rankOrIcon} - ` : rankOrIcon ? `${rankOrIcon} ` : '';
    const suffix = detail ? ` ${detail}` : '';
    return `> ${prefix}\\| *${safeName}* \\|${suffix}`;
  }

  private static readonly GQ_GAME_KIND: Record<string, GG.QuizKind> = {
    general_quiz: 'general',
    geography_quiz: 'geo',
    history_quiz: 'history',
    trivia_battle: 'trivia',
    math: 'math',
    gq_country: 'country',
    gq_movie: 'movie',
    gq_series: 'series',
    gq_number: 'number',
    gq_food: 'food',
    gq_flags: 'flags',
    gq_capitals: 'capitals',
    gq_continents: 'continents',
    odd_word: 'odd',
    poet: 'poet',
    guess_player: 'player',
    fast_islamic: 'islamic',
    fast_science: 'science',
    fast_animals: 'animals',
    fast_dialects: 'dialects',
    fast_brands: 'cars',
    fast_tf: 'tf',
    fast_emoji_math: 'emath',
    guess_novel: 'novel',
    guess_landmark: 'landmark',
    guess_creature: 'creature',
    arabic_vocab: 'arabic_vocab',
    arabic_synonyms: 'arabic_synonyms',
    arabic_antonyms: 'arabic_antonyms',
    arabic_plurals: 'arabic_plurals',
    arabic_grammar: 'arabic_grammar'
  };

  private userGqStat(u: BotUserRecord, kind: GG.QuizKind): { games: number; wins: number; points: number } {
    const cur = u.gqStats?.[kind] || { games: 0, wins: 0, points: 0 };
    if (kind === 'math') {
      return {
        games: cur.games + (u.mathGames || 0),
        wins: cur.wins + (u.mathWins || 0),
        points: cur.points
      };
    }
    if (kind === 'odd') {
      return {
        games: cur.games + (u.owGames || 0),
        wins: cur.wins + (u.owWins || 0),
        points: cur.points + (u.owWins || 0) * 10
      };
    }
    if (kind === 'poet') {
      return {
        games: cur.games + (u.poetGames || 0),
        wins: cur.wins + (u.poetWins || 0),
        points: cur.points + (u.poetWins || 0) * 10
      };
    }
    if (kind === 'player') {
      return {
        games: cur.games + (u.guessPlayerGames || 0),
        wins: cur.wins + (u.guessPlayerWins || 0),
        points: cur.points + (u.guessPlayerWins || 0)
      };
    }
    return cur;
  }

  /** لاعب حقيقي؟ (أرقام تليكرام بس — نتجاهل الحسابات التجريبية والألعاب الوهمية) */
  private isRealPlayer(player: Player): boolean {
    if (!player || player.isBot) return false;
    const raw = String(player.id);
    return /^\d{5,}$/.test(raw);
  }

  /**
   * 💵 يصرف جوائز مباراة كود نيمز:
   *  - الفائزون ياخذون فلوس حسب أدائهم (بطاقات كشفوها + مستوى الخصوم).
   *  - الخاسرون والخائبون ياخذون خبرة بس (المشاركة تزيد المستوى).
   * المباريات المزروعة (match_hist_) ما تنصرف لها أي جوائز.
   */
  private settleCodenamesMatch(game: CodenamesGame): string | null {
    if (String(game.id).startsWith('match_hist_')) return null;
    if (game.rewarded) return null;
    if (!game.winner) return null;
    // مباراة قديمة/مستوردة؟ ما نصرف عليها جوائز
    if (Date.now() - (game.updatedAt || game.createdAt || 0) > 6 * 3600 * 1000) return null;

    const winners = game.players.filter(p => p.team === game.winner && this.isRealPlayer(p));
    const losers = game.players.filter(p => p.team !== game.winner && this.isRealPlayer(p));
    if (!winners.length) return null;

    // الأداء: كم بطاقة صح كشف اللاعب (والغلط ينقص من أدائه)
    const isCorrect = (c: { type: string; revealedBy?: { team?: string } }) =>
      (c.type === 'blue' || c.type === 'red') && c.type === c.revealedBy?.team;
    const teamCorrect = game.cards.filter(c => c.revealed && c.revealedBy?.team === game.winner && isCorrect(c)).length;
    const correctBy = (name: string) =>
      game.cards.filter(c => c.revealed && c.revealedBy?.playerName === name && isCorrect(c)).length;
    const wrongBy = (name: string) =>
      game.cards.filter(c => c.revealed && c.revealedBy?.playerName === name && !isCorrect(c)).length;

    const shown = winners.map(p => {
      const correct = p.role === 'spymaster' ? teamCorrect : correctBy(p.name);
      const wrong = p.role === 'spymaster' ? 0 : wrongBy(p.name);
      return { player: p, correct, wrong, score: Math.max(0, correct - 0.5 * wrong) };
    });
    const best = Math.max(1, ...shown.map(s => s.score));

    // بطاقات صح لفريق معين (تستخدم لحساب أداء الخصم أيضاً)
    const teamCorrectOf = (team?: string) =>
      game.cards.filter(c => c.revealed && c.revealedBy?.team === team && isCorrect(c)).length;

    // متوسط مستوى الخصوم — الخصم الأقوى يدفع أكثر
    const loserLevels = losers.map(p => Economy.levelFromXp(this.users.get(String(p.id))?.xp || 0));
    const opponentLevel = loserLevels.length
      ? loserLevels.reduce((a, b) => a + b, 0) / loserLevels.length
      : 1;

    const gained: {
      name: string;
      money: number;
      xp: number;
      correct: number;
      wrong: number;
      level: number;
      levelUp: boolean;
      capped: boolean;
    }[] = [];

    for (const entry of shown) {
      const p = entry.player;
      const rec = this.walletOf(p);
      const levelBefore = Economy.levelFromXp(rec.xp || 0);
      const today = Economy.earnedToday(rec);
      const performance = 0.35 + 0.65 * (entry.score / best);
      const money = Economy.moneyForWin({
        gameId: 'codenames',
        performance,
        level: levelBefore,
        opponentLevel,
        earnedToday: today
      });
      // الخبرة تزيد مع الأداء (إبداع ودقة) — وما تتجاوز حد اللعبة (15)
      const xp = Economy.xpForResult('codenames', true, performance);

      rec.money = Economy.roundMoney((rec.money || 0) + money);
      rec.xp = (rec.xp || 0) + xp;
      rec.points = (rec.points || 0) + 5 + entry.correct;
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      rec.onlineWins = (rec.onlineWins || 0) + 1;
      Economy.addEarned(rec, money);
      this.users.set(rec.id, rec);

      gained.push({
        name: p.name,
        money,
        xp,
        correct: entry.correct,
        wrong: entry.wrong,
        level: Economy.levelFromXp(rec.xp || 0),
        levelUp: Economy.levelFromXp(rec.xp || 0) > levelBefore,
        capped: money === 0 && Economy.earnedToday(rec) >= Economy.DAILY_MONEY_CAP
      });
    }

    gained.sort((a, b) => b.money - a.money);

    // الخاسرون: خبرة بس — وتختلف حسب أدائهم حتى هم (بلا أي فلوس)
    const loserScores = losers.map(p => {
      const correct = p.role === 'spymaster' ? teamCorrectOf(p.team) : correctBy(p.name);
      const wrong = p.role === 'spymaster' ? 0 : wrongBy(p.name);
      return { player: p, score: Math.max(0, correct - 0.5 * wrong) };
    });
    const loserBest = Math.max(1, ...loserScores.map(s => s.score));

    const loserLines: string[] = [];
    for (const s of loserScores) {
      const rec = this.walletOf(s.player);
      const perf = 0.35 + 0.65 * (s.score / loserBest);
      const add = Economy.xpForResult('codenames', false, perf);
      rec.xp = (rec.xp || 0) + add;
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      this.users.set(rec.id, rec);
      loserLines.push(this.quoteRow('✨', s.player.name, `(+${add} XP)`));
    }

    game.rewarded = true;

    const lines: string[] = [`💰 *جوائز المباراة* — ${game.winner === 'blue' ? 'الأزرق 🔵' : 'الأحمر 🔴'} فاز`, `━━━━━━━━━━━━━━━━━━━`];
    lines.push(
      gained
        .map((g, i) => {
          const details: string[] = [];
          if (g.money > 0) details.push(`+${Economy.formatMoney(g.money)} 💵`);
          else if (g.capped) details.push(`وصل السقف اليومي 🔒`);
          if (g.xp) details.push(`+${g.xp} XP`);
          if (g.correct) details.push(`${g.correct} بطاقة`);
          if (g.wrong) details.push(`${g.wrong} غلط`);
          details.push(`مستوى ${g.level}${g.levelUp ? ' 🎖️' : ''}`);
          return this.quoteRow(i + 1, g.name, `(${details.join(' • ')})`);
        })
        .join('\n\n')
    );
    if (loserLines.length) {
      lines.push(`━━━━━━━━━━━━━━━━━━━`);
      lines.push(`🎖️ *خبرة الفريق الثاني:*`);
      lines.push(loserLines.join('\n\n'));
    }
    if (gained.every(g => g.money === 0) && gained.some(g => g.capped)) {
      lines.push(`🔒 *السقف اليومي:* ${Economy.formatMoney(Economy.DAILY_MONEY_CAP)} باليوم — ارجع باجر 🌙`);
    }

    return lines.join('\n');
  }

  /**
   * 👤 حالة اللاعب — كل فقرة بسطر لحالها (فوق رسالة /start بالخاص فقط).
   * مستواه، فلوسه، مبارياته، فوزه، خبرته المطلوبة، وتعليق قصير ذكي.
   * ترجع نص فاضي إذا ما عندنا اللاعب — يعني ما ينعرض ولا شي.
   */
  private playerStatusText(rec?: BotUserRecord): string {
    if (!rec) return '';
    const p = Economy.levelProgress(rec.xp || 0);
    const money = rec.money || 0;
    const games = rec.onlineGames || 0;
    const wins = rec.onlineWins || 0;

    const lines = [
      `🎖️ مستواي: *${p.level}* (${Economy.levelTitle(p.level)})`,
      `💵 فلوسي: *${Economy.formatMoney(money)}*`,
      `🎮 مبارياتي: *${games}*`,
      `🏆 فوزي: *${wins}*`
    ];
    if (p.level < 99) lines.push(`✨ باقي *${p.left}* XP للمستوى ${p.level + 1}`);

    const vibe = Economy.walletVibe({ level: p.level, money, onlineGames: games, wins });
    lines.push(`_${vibe}_`);
    return lines.join('\n');
  }

  public addSampleFinishedGame(): CodenamesGame {
    const sampleNames = ['أحمد', 'سارة', 'عمر', 'نور', 'علي', 'فاطمة', 'حيدر', 'مريم', 'يوسف', 'زينب'];
    const sampleWords = ['شمس', 'بحر', 'تاج', 'قمر', 'نار', 'سيف', 'ليل', 'نهر', 'ذهب', 'فانوس', 'نجم', 'كتاب', 'صقر', 'درع'];
    const sampleGroups = ['ديوانية الأصدقاء 🎮', 'مجموعة الرواد 🌟', 'تحدي كود نيمز 🏆', 'شلة الأنس ☕', 'كروب الكليات 🎓'];
    
    const randomGroup = sampleGroups[Math.floor(Math.random() * sampleGroups.length)];
    const randomWinner = Math.random() > 0.45 ? 'blue' : 'red';
    const isAssassin = Math.random() < 0.25;
    const winReason = isAssassin ? 'assassin_triggered' : 'all_cards_found';

    const p1 = sampleNames[Math.floor(Math.random() * 3)];
    const p2 = sampleNames[3 + Math.floor(Math.random() * 2)];
    const p3 = sampleNames[5 + Math.floor(Math.random() * 2)];
    const p4 = sampleNames[7 + Math.floor(Math.random() * 3)];

    const cards = [];
    const guessCount = 3 + Math.floor(Math.random() * 5);
    for (let i = 0; i < guessCount; i++) {
      const cardType = i % 2 === 0 ? randomWinner : (randomWinner === 'blue' ? 'red' : 'blue');
      const guesser = cardType === 'blue' ? p2 : p4;
      cards.push({
        id: i,
        word: sampleWords[i % sampleWords.length],
        type: cardType as CardType,
        revealed: true,
        revealedBy: {
          team: cardType as 'blue' | 'red',
          playerName: guesser
        }
      });
    }

    if (isAssassin) {
      cards.push({
        id: 99,
        word: 'قنبلة',
        type: 'assassin' as CardType,
        revealed: true,
        revealedBy: {
          team: (randomWinner === 'blue' ? 'red' : 'blue') as 'blue' | 'red',
          playerName: randomWinner === 'blue' ? p4 : p2
        }
      });
    }

    const newMatch: CodenamesGame = {
      id: `match_auto_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      chatTitle: `${randomGroup} #${Math.floor(Math.random() * 90 + 10)}`,
      status: 'game_over',
      startingTeam: randomWinner,
      currentTurn: randomWinner,
      cards,
      players: [
        { id: `u_${p1}`, name: p1, team: 'blue', role: 'spymaster' },
        { id: `u_${p2}`, name: p2, team: 'blue', role: 'operative' },
        { id: `u_${p3}`, name: p3, team: 'red', role: 'spymaster' },
        { id: `u_${p4}`, name: p4, team: 'red', role: 'operative' },
      ],
      clueHistory: [],
      winner: randomWinner,
      winReason,
      wordPack: 'arabic_standard',
      logs: [],
      createdAt: Date.now() - Math.floor(Math.random() * 3600000),
      updatedAt: Date.now(),
    };

    this.recordFinishedGame(newMatch);
    return newMatch;
  }

  public getStats(): GameStats {
    const allGames = [...this.completedGames];
    // Also include any active games that just reached game_over
    for (const g of this.games.values()) {
      if (g.status === 'game_over' && !allGames.some(cg => cg.id === g.id)) {
        allGames.unshift(g);
      }
    }

    const totalGamesPlayed = allGames.length;
    let blueWins = 0;
    let redWins = 0;
    let assassinTriggers = 0;
    let allCardsFoundWins = 0;
    let totalWordsGuessed = 0;

    const playerMap = new Map<string, PlayerStat>();

    for (const g of allGames) {
      if (g.winner === 'blue') blueWins++;
      if (g.winner === 'red') redWins++;

      if (g.winReason === 'assassin_triggered') assassinTriggers++;
      if (g.winReason === 'all_cards_found') allCardsFoundWins++;

      // Track players in game
      for (const p of g.players) {
        if (!playerMap.has(p.name)) {
          playerMap.set(p.name, {
            name: p.name,
            team: p.team,
            wordsGuessed: 0,
            correctGuesses: 0,
            wrongGuesses: 0,
            gamesPlayed: 0,
            winCount: 0
          });
        }
        const stat = playerMap.get(p.name)!;
        stat.gamesPlayed++;
        if (p.team === g.winner) {
          stat.winCount++;
        }
      }

      // Count revealed cards
      for (const card of g.cards) {
        if (card.revealed && card.revealedBy?.playerName) {
          totalWordsGuessed++;
          const name = card.revealedBy.playerName;
          if (!playerMap.has(name)) {
            playerMap.set(name, {
              name,
              team: card.revealedBy.team,
              wordsGuessed: 0,
              correctGuesses: 0,
              wrongGuesses: 0,
              gamesPlayed: 1,
              winCount: card.revealedBy.team === g.winner ? 1 : 0
            });
          }
          const stat = playerMap.get(name)!;
          stat.wordsGuessed++;
          if (card.type === card.revealedBy.team) {
            stat.correctGuesses++;
          } else {
            stat.wrongGuesses++;
          }
        }
      }
    }

    const playerStats = Array.from(playerMap.values()).sort((a, b) => b.correctGuesses - a.correctGuesses);
    const blueWinPercentage = totalGamesPlayed > 0 ? Math.round((blueWins / totalGamesPlayed) * 100) : 50;
    const redWinPercentage = totalGamesPlayed > 0 ? Math.round((redWins / totalGamesPlayed) * 100) : 50;

    return {
      totalGamesPlayed,
      blueWins,
      redWins,
      blueWinPercentage,
      redWinPercentage,
      assassinTriggers,
      allCardsFoundWins,
      totalWordsGuessed,
      playerStats,
      recentMatches: allGames.slice(0, 20)
    };
  }

  public getStatus() {
    const activeToken = this.token || (process.env.TELEGRAM_BOT_TOKEN ? process.env.TELEGRAM_BOT_TOKEN.trim() : '');
    if (!this.token && activeToken) {
      this.token = activeToken;
    }
    return {
      hasToken: Boolean(activeToken),
      tokenPreview: activeToken ? `${activeToken.slice(0, 6)}...${activeToken.slice(-4)}` : null,
      isActive: this.isPolling || this.isWebhook,
      mode: this.isWebhook ? 'webhook' : 'polling',
      webhookUrl: this.webhookUrl,
      botInfo: this.botInfo,
      activeGamesCount: this.games.size,
      lastError: this.lastError,
      lastPollTime: this.lastPollTimestamp
    };
  }

  /** Trusted Telegram Web App profile data for the authenticated player. */
  public getInteractiveProfile(userId: string | number) {
    const user = this.users.get(String(userId));
    const xp = Math.max(0, Number(user?.xp) || 0);
    const level = Economy.levelFromXp(xp);
    const progress = Economy.levelProgress(xp);
    const games = Math.max(0, Number(user?.onlineGames) || 0);
    const wins = Math.max(0, Number(user?.onlineWins) || 0);
    return {
      name: user?.name || 'لاعب',
      username: user?.username || '',
      xp,
      level,
      levelTitle: Economy.levelTitle(level),
      xpIntoLevel: progress.into,
      xpForNextLevel: progress.span,
      xpLeft: progress.left,
      money: Economy.formatMoney(Number(user?.money) || 0),
      games,
      wins,
      winRate: games ? Math.round((wins / games) * 100) : 0,
      points: Math.max(0, Number(user?.points) || 0),
      mafiaGames: Math.max(0, Number(user?.mfGames) || 0),
      amongUsGames: Math.max(0, Number(user?.amongUsGames) || 0),
      outOfLoopGames: Math.max(0, Number(user?.oolGames) || 0),
      firstSeen: Number(user?.firstSeen) || Date.now()
    };
  }

  public getGames(): CodenamesGame[] {
    return Array.from(this.games.values());
  }

  public getGame(chatId: string): CodenamesGame | undefined {
    return this.games.get(chatId);
  }

  /**
   * Serialize every piece of mutable game state.
   * Used by the Cloudflare Worker (Durable Object) to persist games across requests.
   */
  public exportState(): any {
    return {
      games: Array.from(this.games.entries()),
      completedGames: (this.completedGames || []).slice(-100),
      customWords: this.customWords,
      awaitingClueWord: Array.from(this.awaitingClueWord.entries()),
      pendingClueWord: Array.from(this.pendingClueWord.entries()),
      users: Array.from(this.users.entries()),
      chats: Array.from(this.chats.entries()),
      headToHead: Array.from(this.headToHead.entries()),
      reminders: Array.from(this.reminders.entries()),
      // Retain empty legacy partitions for a safe v102 storage migration.
      musicRecognitionQuota: [],
      musicRecognitionDrafts: [],
      playlists: Array.from(this.playlists.entries()),
      playlistRuns: Array.from(this.playlistRuns.entries()).filter(([,r]) => r.status === 'waiting' || r.status === 'sending'),
      playlistDrafts: Array.from(this.playlistDrafts.entries()).filter(([,d]) => Date.now()-d.at < 3600_000),
      reminderSettings: Array.from(this.reminderSettings.entries()),
      reminderDrafts: Array.from(this.reminderDrafts.entries()).filter(([, d]) => Date.now() - d.updatedAt < 3600_000),
      pendingHeadToHead: Array.from(this.pendingHeadToHead.entries()),
      ownerId: this.ownerId,
      ownerAlerts: this.ownerAlerts,
      ownerInbox: this.ownerInbox,
      inboxMap: Array.from(this.inboxMap.entries()),
      inboxRaw: Array.from(this.inboxRaw.entries()),
      bannedWords: this.bannedWords,
      autoBan: this.autoBan,
      wordle: Array.from(this.wordle.entries()),
      poet: Array.from(this.poet.entries()),
      rpsGames: Array.from(this.rpsGames.entries()),
      gqGames: Array.from(this.gqGames.entries()),
      mmGames: Array.from(this.mmGames.entries()),
      song: Array.from(this.song.entries()),
      mathGames: Array.from(this.mathGames.entries()),
      wkGames: Array.from(this.wkGames.entries()),
      storyGames: Array.from(this.storyGames.entries()).slice(-100),
      guessEliminationGames: Array.from(this.guessEliminationGames.entries()).slice(-100),
      chessGames: Array.from(this.chessGames.entries()).slice(-100),
      mafiaGames: Array.from(this.mafiaGames.entries()),
      amongUsGames: Array.from(this.amongUsGames.entries()),
      amongUsCompletedMatches: this.amongUsCompletedMatches,
      oolGames: Array.from(this.oolGames.entries()),
      arenaGames: Array.from(this.arenaGames.entries()),
      measurementGames: Array.from(this.measurementGames.entries()).slice(-200),
      tournamentGames: Array.from(this.tournamentGames.entries()).slice(-200),
      pendingClosestNum: Array.from(this.pendingClosestNum.entries()),
      whispers: Array.from(this.whispers.entries()).slice(-300),
      inlineWhisperChoices: Array.from(this.inlineWhisperChoices.entries()).slice(-500),
      pendingWhisperLaunches: Array.from(this.pendingWhisperLaunches.entries()),
      pendingWhispers: Array.from(this.pendingWhispers.entries()),
      pendingSocialDl: Array.from(this.pendingSocialDl.entries()),
      rouletteSessions: Array.from(this.rouletteSessions.entries()).slice(-200),
      privateRouletteLists: Array.from(this.privateRouletteLists.entries()).slice(-200),
      pendingRouletteText: Array.from(this.pendingRouletteText.values()),
      pendingAgeCalc: Array.from(this.pendingAgeCalc.values()),
      pendingCinemaFlows: Array.from(this.pendingCinemaFlows.entries()),
      pendingBookSearch: Array.from(this.pendingBookSearch.entries()).filter(([, pending]) => Date.now() - pending.at < 24 * 60 * 60_000).slice(-1000),
      footballTeamFollows: Array.from(this.footballTeamFollows.entries()),
      pendingFootballFollow: Array.from(this.pendingFootballFollow.values()),
      cinemaSubtitleResults: Array.from(this.cinemaSubtitleResults.entries()),
      lastCinemaRecognition: Array.from(this.lastCinemaRecognition.entries()),
      pendingConvert: Array.from(this.pendingConvert.entries()),
      shapeVideos: Array.from(this.shapeVideos.entries()).filter(([, item]) => Date.now() - item.at < 3600_000).slice(-1000),
      audioEditDrafts: Array.from(this.audioEditDrafts.entries()),
      audioOutputDrafts: Array.from(this.audioOutputDrafts.entries()).slice(-300),
      audioMetadataPresets: Array.from(this.audioMetadataPresets.entries()),
      avatarDeliveredV2: this.avatarDeliveredV2,
      pendingVocalSep: Array.from(this.pendingVocalSep.values()),
      songSearches: Array.from(this.songSearches.entries()).slice(-200),
      youtUnavailable: Array.from(this.youtUnavailable.entries()).filter(([, until]) => until > Date.now()).slice(-100),
      youtIssueCounter: this.youtIssueCounter,
      commandsSyncVer: this.commandsSyncVer,
      pendingChannelGame: Array.from(this.pendingChannelGame.entries()),
      randomMatchQueues: Array.from(this.randomMatchQueues.entries())
    };
  }

  /**
   * Restore state previously produced by exportState().
   */
  public importState(state: any) {
    if (!state) return;
    if (Array.isArray(state.games)) this.games = new Map(state.games);
    if (Array.isArray(state.playlists)) this.playlists = new Map(state.playlists);
    if (Array.isArray(state.playlistRuns)) this.playlistRuns = new Map(state.playlistRuns);
    if (Array.isArray(state.playlistDrafts)) this.playlistDrafts = new Map(state.playlistDrafts);
    if (Array.isArray(state.completedGames)) this.completedGames = state.completedGames;
    if (Array.isArray(state.customWords)) this.customWords = state.customWords;
    if (Array.isArray(state.awaitingClueWord)) this.awaitingClueWord = new Map(state.awaitingClueWord);
    if (Array.isArray(state.pendingClueWord)) this.pendingClueWord = new Map(state.pendingClueWord);
    if (Array.isArray(state.users)) this.users = new Map(state.users);
    if (Array.isArray(state.chats)) this.chats = new Map(state.chats);
    if (Array.isArray(state.headToHead)) this.headToHead = new Map(state.headToHead);
    if (Array.isArray(state.reminders)) this.reminders = new Map(state.reminders);
    // Retire old daily summaries while preserving each user's timezone.
    if (Array.isArray(state.reminderSettings)) this.reminderSettings = new Map(state.reminderSettings
      .filter((entry: any) => Array.isArray(entry) && typeof entry[0] === 'string' && entry[1] && typeof entry[1].zone === 'string')
      .map(([uid, settings]: [string, any]) => [uid, { zone: settings.zone }]));
    if (Array.isArray(state.reminderDrafts)) this.reminderDrafts = new Map(state.reminderDrafts);
    if (Array.isArray(state.pendingHeadToHead)) this.pendingHeadToHead = new Map(state.pendingHeadToHead);
    if (state.ownerId) this.ownerId = String(state.ownerId);
    if (typeof state.ownerAlerts === 'boolean') this.ownerAlerts = state.ownerAlerts;
    if (typeof state.ownerInbox === 'boolean') this.ownerInbox = state.ownerInbox;
    if (Array.isArray(state.inboxMap)) this.inboxMap = new Map(state.inboxMap);
    if (Array.isArray(state.inboxRaw)) this.inboxRaw = new Map(state.inboxRaw);
    if (Array.isArray(state.bannedWords)) this.bannedWords = state.bannedWords;
    if (typeof state.autoBan === 'boolean') this.autoBan = state.autoBan;
    if (Array.isArray(state.wordle)) this.wordle = new Map(state.wordle);
    if (Array.isArray(state.poet)) this.poet = new Map(state.poet);
    if (Array.isArray(state.rpsGames)) this.rpsGames = new Map(state.rpsGames);
    if (Array.isArray(state.gqGames)) this.gqGames = new Map(state.gqGames);
    if (Array.isArray(state.mmGames)) this.mmGames = new Map(state.mmGames);
    if (Array.isArray(state.song)) this.song = new Map(state.song);
    if (Array.isArray(state.mathGames)) this.mathGames = new Map(state.mathGames);
    if (Array.isArray(state.wkGames)) this.wkGames = new Map(state.wkGames);
    if (Array.isArray(state.storyGames)) this.storyGames = new Map(state.storyGames);
    if (Array.isArray(state.guessEliminationGames)) this.guessEliminationGames = new Map(state.guessEliminationGames);
    if (Array.isArray(state.chessGames)) this.chessGames = new Map(state.chessGames);
    if (Array.isArray(state.mafiaGames)) this.mafiaGames = new Map(state.mafiaGames);
    if (Array.isArray(state.amongUsGames)) this.amongUsGames = new Map(state.amongUsGames);
    if (Number.isFinite(state.amongUsCompletedMatches)) this.amongUsCompletedMatches = Number(state.amongUsCompletedMatches);
    if (Array.isArray(state.oolGames)) this.oolGames = new Map(state.oolGames);
    if (Array.isArray(state.arenaGames)) this.arenaGames = new Map(state.arenaGames);
    if (Array.isArray(state.measurementGames)) this.measurementGames = new Map(state.measurementGames.slice(-200));
    if (Array.isArray(state.tournamentGames)) this.tournamentGames = new Map(state.tournamentGames);
    if (Array.isArray(state.pendingClosestNum)) this.pendingClosestNum = new Map(state.pendingClosestNum);
    if (Array.isArray(state.whispers)) this.whispers = new Map(state.whispers);
    if (Array.isArray(state.inlineWhisperChoices)) this.inlineWhisperChoices = new Map(state.inlineWhisperChoices.slice(-500));
    if (Array.isArray(state.pendingWhisperLaunches)) this.pendingWhisperLaunches = new Map(state.pendingWhisperLaunches);
    if (Array.isArray(state.pendingWhispers)) this.pendingWhispers = new Map(state.pendingWhispers);
    if (Array.isArray(state.pendingSocialDl)) this.pendingSocialDl = new Map(state.pendingSocialDl);
    if (Array.isArray(state.rouletteSessions)) this.rouletteSessions = new Map(state.rouletteSessions);
    if (Array.isArray(state.privateRouletteLists)) this.privateRouletteLists = new Map(state.privateRouletteLists);
    if (Array.isArray(state.pendingRouletteText)) this.pendingRouletteText = new Set(state.pendingRouletteText);
    if (Array.isArray(state.pendingAgeCalc)) this.pendingAgeCalc = new Set(state.pendingAgeCalc);
    if (Array.isArray(state.pendingCinemaFlows)) this.pendingCinemaFlows = new Map(state.pendingCinemaFlows);
    if (Array.isArray(state.pendingBookSearch)) {
      this.pendingBookSearch = new Map(state.pendingBookSearch.filter((entry: any) =>
        Array.isArray(entry) && typeof entry[0] === 'string' && Number.isFinite(entry[1]?.at) && Date.now() - entry[1].at < 24 * 60 * 60_000
      ).slice(-1000));
    }
    if (Array.isArray(state.footballTeamFollows)) this.footballTeamFollows = new Map(state.footballTeamFollows);
    if (Array.isArray(state.pendingFootballFollow)) this.pendingFootballFollow = new Set(state.pendingFootballFollow);
    if (Array.isArray(state.cinemaSubtitleResults)) this.cinemaSubtitleResults = new Map(state.cinemaSubtitleResults);
    if (Array.isArray(state.lastCinemaRecognition)) this.lastCinemaRecognition = new Map(state.lastCinemaRecognition);
    if (Array.isArray(state.pendingConvert)) this.pendingConvert = new Map(state.pendingConvert);
    if (Array.isArray(state.shapeVideos)) this.shapeVideos = new Map(state.shapeVideos.filter((entry: any) => Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1]?.fileId === 'string' && typeof entry[1]?.session === 'string' && Number.isFinite(entry[1]?.at) && Date.now() - entry[1].at < 3600_000).slice(-1000));
    if (Array.isArray(state.audioEditDrafts)) this.audioEditDrafts = new Map(state.audioEditDrafts);
    if (Array.isArray(state.audioOutputDrafts)) this.audioOutputDrafts = new Map(state.audioOutputDrafts);
    if (Array.isArray(state.audioMetadataPresets)) this.audioMetadataPresets = new Map(state.audioMetadataPresets);
    if (typeof state.avatarDeliveredV2 === 'boolean') this.avatarDeliveredV2 = state.avatarDeliveredV2;
    if (Array.isArray(state.pendingVocalSep)) this.pendingVocalSep = new Set(state.pendingVocalSep);
    if (Array.isArray(state.songSearches)) this.songSearches = new Map(state.songSearches);
    if (Array.isArray(state.youtUnavailable)) this.youtUnavailable = new Map(state.youtUnavailable
      .filter((entry: any) => Array.isArray(entry) && /^yt:[A-Za-z0-9_-]{11}$/.test(entry[0]) &&
        Number.isFinite(entry[1]) && entry[1] > Date.now() && entry[1] < Date.now() + 5 * 60_000).slice(-100));
    if (Number.isSafeInteger(state.youtIssueCounter) && state.youtIssueCounter >= 0) this.youtIssueCounter = state.youtIssueCounter;
    if (typeof state.commandsSyncVer === 'number') this.commandsSyncVer = state.commandsSyncVer;
    if (Array.isArray(state.pendingChannelGame)) this.pendingChannelGame = new Map(state.pendingChannelGame);
    if (Array.isArray(state.randomMatchQueues)) this.randomMatchQueues = new Map(state.randomMatchQueues);
  }

  /** هل توجد متابعة فعّالة تحتاج منبّهاً دورياً مستقلاً عن Cron الخمس دقائق؟ */
  public hasActiveFootballAlerts(): boolean {
    return Array.from(this.footballTeamFollows.values()).some(follow =>
      follow.notifyGoals || follow.notifyKickoff || follow.notifyFinal
    );
  }

  /** Poll opted-in users' followed teams and send only state-change alerts. */
  public async processFootballAlerts(): Promise<void> {
    if (this.footballTeamFollows.size === 0 || Array.from(this.footballTeamFollows.values()).every(follow =>
      !follow.notifyGoals && !follow.notifyKickoff && !follow.notifyFinal
    )) return;
    const result = await Football.getFootballFixtures(Football.footballDate(0), true);
    if (result.unavailable) return;

    for (const [userId, follow] of this.footballTeamFollows) {
      const teamFixtures = result.fixtures.filter(fixture =>
        footballTeamMatches(follow.teamName, fixture.home) || footballTeamMatches(follow.teamName, fixture.away)
      );
      for (const fixture of teamFixtures) {
        const previous = follow.lastFixtures[fixture.id];
        const lines: string[] = [];
        const home = this.mdSafe(fixture.home);
        const away = this.mdSafe(fixture.away);
        const score = fixture.homeScore !== undefined && fixture.awayScore !== undefined
          ? `${fixture.homeScore} - ${fixture.awayScore}`
          : '—';

        if (previous?.state === 'scheduled' && fixture.state === 'live' && follow.notifyKickoff) {
          lines.push(`🔔 بدأت المباراة: *${home}* ضد *${away}*.`);
        }

        if (previous && fixture.state === 'live' && follow.notifyGoals) {
          const oldHome = parseFootballScore(previous.homeScore) ?? (previous.state === 'scheduled' ? 0 : undefined);
          const oldAway = parseFootballScore(previous.awayScore) ?? (previous.state === 'scheduled' ? 0 : undefined);
          const newHome = parseFootballScore(fixture.homeScore);
          const newAway = parseFootballScore(fixture.awayScore);
          const homeScored = oldHome !== undefined && newHome !== undefined && newHome > oldHome;
          const awayScored = oldAway !== undefined && newAway !== undefined && newAway > oldAway;
          if (homeScored || awayScored) {
            const followedTeamScored = (homeScored && footballTeamMatches(follow.teamName, fixture.home)) ||
              (awayScored && footballTeamMatches(follow.teamName, fixture.away));
            lines.push(`${followedTeamScored ? '⚽ ناديك سجّل هدفاً!' : '🥅 الفريق المنافس سجّل هدفاً.'} النتيجة: *${home} ${score} ${away}*.`);
          }
        }

        if (previous && previous.state !== 'finished' && fixture.state === 'finished' && follow.notifyFinal) {
          lines.push(`🏁 انتهت المباراة: *${home} ${score} ${away}*.`);
        }

        follow.lastFixtures[fixture.id] = {
          state: fixture.state,
          homeScore: fixture.homeScore,
          awayScore: fixture.awayScore
        };
        if (lines.length) {
          await this.sendMessage(userId, `🔔 *تنبيه ${this.mdSafe(follow.teamName)}*\n${lines.join('\n')}`);
        }
      }
      const entries = Object.entries(follow.lastFixtures);
      if (entries.length > 120) follow.lastFixtures = Object.fromEntries(entries.slice(-120));
    }
  }

  public setToken(token: string) {
    const trimmed = token ? token.trim() : '';
    if (!trimmed) {
      // If empty string passed, keep existing token or fallback to env var
      if (!this.token && process.env.TELEGRAM_BOT_TOKEN) {
        this.token = process.env.TELEGRAM_BOT_TOKEN.trim();
      }
      return;
    }
    if (this.token !== trimmed) {
      this.channelSubscriptionCache.clear();
      this.channelSubscriptionChecks.clear();
    }
    this.token = trimmed;
    this.botInfo = null;
    this.lastError = undefined;
  }

  /**
   * Test Telegram connection with current token
   */
  public async testConnection(): Promise<{ success: boolean; data?: any; error?: string }> {
    if (!this.token) {
      return { success: false, error: 'لم يتم إدخال رمز البوت (Bot Token).' };
    }

    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/getMe`);
      const data = await res.json();
      if (data.ok) {
        this.botInfo = data.result;
        this.lastError = undefined;
        return { success: true, data: data.result };
      } else {
        this.lastError = data.description || 'فشل التحقق من التوكن';
        return { success: false, error: this.lastError };
      }
    } catch (err: any) {
      this.lastError = err.message || 'خطأ في الاتصال بسيرفرات تلجرام';
      return { success: false, error: this.lastError };
    }
  }

  /**
   * Start long-polling Telegram API
   */
  public async startPolling(): Promise<{ success: boolean; message: string }> {
    if (!this.token && process.env.TELEGRAM_BOT_TOKEN) {
      this.token = process.env.TELEGRAM_BOT_TOKEN.trim();
    }
    if (!this.token) {
      return { success: false, message: 'يرجى إدخال Bot Token أولاً من @BotFather' };
    }

    const test = await this.testConnection();
    if (!test.success) {
      return { success: false, message: `تعذر الاتصال بالبوت: ${test.error}` };
    }

    if (this.isPolling) {
      return { success: true, message: 'البوت يعمل بالفعل!' };
    }

    // ⚠️ ما نمسح وصلة الاستقبال (Webhook) — البوت مستضاف على Cloudflare
    // وتشغيل نسخة ثانية هنا يسكته للأبد. نفحصها ونرفض بدل ما نكسر البوت.
    try {
      const info = await fetch(`https://api.telegram.org/bot${this.token}/getWebhookInfo`).then(r => r.json());
      const hooked = info?.result?.url;
      if (hooked) {
        return {
          success: false,
          message:
            'البوت مستضاف ويستقبل الرسائل عبر وصلة (Webhook) — التشغيل المحلي يوقفها ويطير البوت. ' +
            'خلّه مستضاف، أو احذف الوصلة أولاً إذا تبي تشغّله محلياً.'
        };
      }
    } catch {
      // فشل الفحص — نكمل كالمعتاد
    }

    // Clear any conflicting webhooks before polling
    try {
      await fetch(`https://api.telegram.org/bot${this.token}/deleteWebhook`);
    } catch (e) {
      // ignore
    }

    await this.syncBotCommands();
    this.isPolling = true;
    this.pollAbortController = new AbortController();
    this.runPollingLoop();

    return {
      success: true,
      message: `تم تشغيل البوت بنجاح باسم @${this.botInfo?.username || 'بوت كود نيمز'}!`
    };
  }

  /**
   * Stop polling
   */
  public stopPolling() {
    this.isPolling = false;
    if (this.pollAbortController) {
      this.pollAbortController.abort();
      this.pollAbortController = null;
    }
  }

  /**
   * Register Webhook for 24/7 on-demand execution
   */
  public async setWebhook(url: string): Promise<{ success: boolean; message: string; description?: string }> {
    if (!this.token) {
      return { success: false, message: 'يرجى إدخال Bot Token أولاً' };
    }

    this.stopPolling();

    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/setWebhook?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (data.ok) {
        await this.syncBotCommands();
        this.isWebhook = true;
        this.webhookUrl = url;
        this.lastError = undefined;
        return { success: true, message: 'تم تفعيل وضع الويب هوك (Webhook) بنجاح! البوت الآن يستقبل الرسائل على مدار الساعة.' };
      } else {
        this.lastError = data.description;
        return { success: false, message: data.description || 'فشل تسجيل الويب هوك في تلجرام' };
      }
    } catch (e: any) {
      this.lastError = e.message;
      return { success: false, message: e.message || 'خطأ في الاتصال بتلجرام' };
    }
  }

  /**
   * Delete Webhook and switch back
   */
  public async removeWebhook(): Promise<{ success: boolean; message: string }> {
    if (!this.token) return { success: false, message: 'لا يوجد توكن' };

    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/deleteWebhook`);
      const data = await res.json();
      if (data.ok) {
        this.isWebhook = false;
        this.webhookUrl = '';
        return { success: true, message: 'تم إلغاء الويب هوك بنجاح.' };
      }
      return { success: false, message: data.description || 'فشل إلغاء الويب هوك' };
    } catch (e: any) {
      return { success: false, message: e.message };
    }
  }

  /**
   * Background polling loop
   */
  private async runPollingLoop() {
    while (this.isPolling) {
      this.lastPollTimestamp = Date.now();
      try {
        const url = `https://api.telegram.org/bot${this.token}/getUpdates?offset=${this.offset}&timeout=25`;
        const res = await fetch(url, {
          signal: this.pollAbortController?.signal
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }

        const data = await res.json();
        if (data.ok && Array.isArray(data.result)) {
          for (const update of data.result) {
            this.offset = Math.max(this.offset, update.update_id + 1);
            await this.handleUpdate(update);
          }
        } else if (!data.ok) {
          this.lastError = data.description;
          await new Promise(r => setTimeout(r, 3000));
        }
      } catch (err: any) {
        if (err.name === 'AbortError') break;
        this.lastError = err.message;
        // Wait 3 seconds on error before retrying
        await new Promise(r => setTimeout(r, 3000));
      }
    }
  }

  /**
   * Handle incoming Telegram Update (Webhook or Polling or Simulator)
   */
  public async syncBotCommands(): Promise<void> {
    if (!this.token) return;
    const api = (method: string, body?: any) =>
      fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      }).catch(() => null);

    const scopes = [
      { type: 'default' },
      { type: 'all_private_chats' },
      { type: 'all_group_chats' },
      { type: 'all_chat_administrators' }
    ];
    for (const scope of scopes) {
      for (const language_code of [undefined, 'ar', 'en']) {
        await api('deleteMyCommands', language_code ? { scope, language_code } : { scope });
      }
    }
    const onlyStart = [{ command: 'start', description: 'تشغيل البوت والقائمة الرئيسية' }];
    for (const scope of [{ type: 'default' }, { type: 'all_private_chats' }]) {
      for (const language_code of [undefined, 'ar', 'en']) {
        await api(
          'setMyCommands',
          language_code ? { commands: onlyStart, scope, language_code } : { commands: onlyStart, scope }
        );
      }
    }
    await api('setChatMenuButton', { menu_button: { type: 'commands' } });
    this.commandsSyncVer = 3;
  }

  public async applyAndDeliverOfficialAvatar(force = false): Promise<{ applied: boolean; sent: boolean }> {
    if (!this.token) return { applied: false, sent: false };
    if (this.avatarDeliveredV2 && !force) return { applied: true, sent: false };
    this.avatarDeliveredV2 = true;

    let applied = false;
    let sent = false;
    try {
      const jpgBin = Uint8Array.from(atob(BOT_AVATAR_JPG_BASE64), c => c.charCodeAt(0));
      const pngBin = Uint8Array.from(atob(BOT_AVATAR_PNG_BASE64), c => c.charCodeAt(0));

      // 1) محاولة تعيين الصورة الشخصية للبوت مباشرة عبر واجهة تيليجرام الرسمية setMyProfilePhoto (Bot API 9.4+)
      try {
        const avatarForm = new FormData();
        avatarForm.append('photo', JSON.stringify({ type: 'static', photo: 'attach://avatar_file' }));
        avatarForm.append(
          'avatar_file',
          new Blob([jpgBin as unknown as ArrayBuffer], { type: 'image/jpeg' }),
          'code-games-avatar.jpg'
        );
        const setRes = await fetch(`https://api.telegram.org/bot${this.token}/setMyProfilePhoto`, {
          method: 'POST',
          body: avatarForm
        });
        const setJson: any = await setRes.json().catch(() => null);
        applied = Boolean(setJson?.ok);
      } catch {
        applied = false;
      }

      // 2) إرسال النسخة المربعة المضبوطة 1024×1024 مباشرة لمحادثة المالك بالخاص (صورة + ملف PNG أصلي كامل الدقة قابل للحفظ بنقرة واحدة)
      if (this.ownerId) {
        const pId = await this.sendBinaryMultipart(
          this.ownerId,
          'sendPhoto',
          'photo',
          jpgBin,
          'Code-Games-1024x1024.jpg',
          'image/jpeg',
          {
            caption: applied
              ? '🖼️ تم تثبيت لوغو البوت المربع (1024×1024) على حساب البوت مباشرة، وهذه النسخة جاهزة للحفظ بجهازك ✅'
              : '🖼️ لوغو البوت الأبيض ذو البطاقتين بمقاس مربع مضبوط 1024×1024 جاهز للحفظ بجهازك ✅'
          }
        );
        const dId = await this.sendBinaryMultipart(
          this.ownerId,
          'sendDocument',
          'document',
          pngBin,
          'Code-Games-Logo-1024x1024.png',
          'image/png',
          { caption: '📎 النسخة الأصلية بدون ضغط (PNG — 1024×1024)' }
        );
        sent = Boolean(pId || dId);
      }
    } catch {
      // ignore
    }
    return { applied, sent };
  }

  private async ensureCommandsSynced(): Promise<void> {
    if (!this.token) return;
    if (!this.avatarDeliveredV2) {
      await this.applyAndDeliverOfficialAvatar(false);
    }
    if (this.commandsSyncVer === 3) return;
    await this.syncBotCommands();
  }

  public async handleUpdate(update: TelegramUpdate) {
    try {
      const uidNum = Number((update as any)?.update_id);
      if (Number.isFinite(uidNum)) {
        if (this.seenUpdateIds.has(uidNum)) {
          return;
        }
        this.seenUpdateIds.add(uidNum);
        if (this.seenUpdateIds.size > 1500) {
          const oldest = this.seenUpdateIds.values().next().value;
          if (oldest !== undefined) this.seenUpdateIds.delete(oldest);
        }
      }
      // نتجاهل منشورات القناة العادية، باستثناء كلمات تشغيل الهمسة المباشرة.
      if (update.channel_post && !update.channel_post.via_bot &&
          !this.isWhisperLauncherTrigger(update.channel_post.text || '') &&
          !/^(?:\/?(?:يوت|yout))(?:\s+|:)(.+)$/i.test((update.channel_post.text || '').trim()) &&
          !this.isPublishedWhisperCard(update.channel_post)) return false; // no persisted state was touched

      await this.ensureCommandsSynced();
      const incoming = update.message || update.channel_post;

      // ---- bookkeeping: chats + users (used by the owner dashboard) ----
      const chat = incoming?.chat || update.callback_query?.message?.chat;
      if (chat) this.trackChat(chat);

      const actor = incoming?.from || update.callback_query?.from;
      if (actor && !actor.is_bot) {
        const record = this.trackUser(actor, false);

        // The owner banned him → the bot ignores him completely, silently.
        if ((record.banned || record.blocked) && !this.isOwner(actor.id)) {
          if (update.callback_query) {
            await this.answerCallbackQuery(update.callback_query.id, '');
          }
          return;
        }
      }

      if (incoming) {
        await this.handleMessage(incoming);
      } else if (update.callback_query) {
        await this.handleCallbackQuery(update.callback_query);
      } else if (update.inline_query) {
        await this.handleInlineQuery(update.inline_query);
      }
    } catch (e: any) {
      console.error('Error handling Telegram update:', ownerIssueReason(e));
      const sender = update.message?.from || update.channel_post?.from || update.callback_query?.from || update.inline_query?.from;
      await this.reportOwnerIssue(sender, ownerIssueContext(update), ownerIssueReason(e));
    }
  }

  /** Server-side Mini App failures can have no trustworthy Telegram actor; never guess one. */
  public async reportMiniAppFailure(game: string, reason: string): Promise<void> {
    // A polling game can issue many requests per second during an outage.
    const key = `${game}:${reason}`;
    if (Date.now() - (this.recentOwnerIssues.get(key) || 0) < 60_000) return;
    if (this.recentOwnerIssues.size > 100) this.recentOwnerIssues.clear();
    this.recentOwnerIssues.set(key, Date.now());
    await this.reportOwnerIssue(undefined, game, reason);
  }

  /** Report actual failures only; do not send raw messages, callback data or stack traces. */
  private async reportOwnerIssue(sender: Pick<TelegramUser, 'id' | 'first_name' | 'last_name'> | undefined, context: string, reason: string): Promise<void> {
    if (!this.ownerId || !this.ownerIssueReportsEnabled) return;
    const task = this.youtIssueQueue.then(async () => {
      const number = this.nextYoutIssueNumber ? await this.nextYoutIssueNumber() : ++this.youtIssueCounter;
      const actor = sender ? telegramUserLink(sender.id, [sender.first_name, sender.last_name].filter(Boolean).join(' ') || 'مستخدم') : 'مستخدم غير معروف';
      const text = `🧪 مشكلة #${number}\n👤 ${actor}\nالقسم: ${escapeTelegramHtml(context)}\nالسبب: ${escapeTelegramHtml(reason)}`;
      const sent = await this.sendMessage(this.ownerId!, text, undefined, 'HTML', 5000);
      if (!sent?.ok) console.error('OWNER_ISSUE_REPORT_FAILED');
    });
    this.youtIssueQueue = task.catch(() => {});
    await task.catch(() => console.error('OWNER_ISSUE_REPORT_FAILED'));
  }

  private isWhisperLauncherTrigger(rawText: string): boolean {
    const command = String(rawText || '')
      .normalize('NFKC')
      .trim()
      .replace(/^\/+/, '')
      .replace(/@\w+(?=$|[^\w])/g, '')
      .replace(/[\u064b-\u0652\u0640\u200b-\u200d\ufeff]/g, '')
      .replace(/[إأآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return ['همسه', 'الهمسه', 'اهمس', 'امر همسه', 'امر اهمس', 'امر الهمسه', 'الامر همسه', 'الامر الهمسه', 'whisper'].includes(command);
  }

  private async sendWhisperInlineLauncher(chatId: string, triggerMessageId: number, creatorId?: string, isChannel = false) {
    const modes: Array<{ mode: MS.WhisperMode; label: string }> = [
      { mode: 'all', label: '🌍 للجميع' },
      { mode: 'first', label: '⚡ لأول شخص' },
      { mode: '1', label: '👤 لأول شخص' },
      { mode: '2', label: '👥 لأول شخصين' },
      { mode: '3', label: '👥 لأول 3' },
      { mode: '4', label: '👥 لأول 4' },
      { mode: '5', label: '👥 لأول 5' }
    ];
    const makeButton = (mode: MS.WhisperMode, label: string) => ({
      text: label,
      ...(isChannel
        ? { callback_data: `wh:channel_mode:${mode}` }
        : { switch_inline_query_current_chat: `wh:new:${mode}:` })
    });
    const keyboard = [
      [makeButton(modes[0].mode, modes[0].label), makeButton(modes[1].mode, modes[1].label)],
      [makeButton(modes[2].mode, modes[2].label), makeButton(modes[3].mode, modes[3].label)],
      [makeButton(modes[4].mode, modes[4].label), makeButton(modes[5].mode, modes[5].label), makeButton(modes[6].mode, modes[6].label)]
    ];
    const instruction = isChannel
      ? '🤫 اختار نوع الهمسة؛ راح يوصلك البوت بالخاص حتى تكتب نصها، وبعدها ينشرها تلقائياً بهذه القناة.'
      : '🤫 اختار عدد القرّاء، اكتب نص الهمسة في خانة البوت التي تفتح داخل نفس المحادثة، ثم اختار النتيجة واضغط إرسال. نص الهمسة يبقى مخفياً ولا ينرسل كرسالة عادية.';
    const sent = await this.sendMessage(chatId, instruction, keyboard);
    const reason = String(sent?.description || 'Telegram returned no message id');
    if (!sent?.ok || !sent?.result?.message_id) {
      console.error(`Failed to send whisper launcher to chat ${chatId}: ${reason}`);
      if (this.ownerId && this.ownerId !== chatId) {
        await this.sendMessage(this.ownerId, `⚠️ تعذّر إرسال قائمة الهمسة إلى القناة ${chatId}. سبب Telegram: ${this.mdSafe(reason)}\nتأكد أن البوت مشرف ولديه صلاحية نشر الرسائل.`);
      }
      return;
    }
    const launcherMessageId = Number(sent.result.message_id);
    if (launcherMessageId) {
      const recent = (this.pendingWhisperLaunches.get(chatId) || []).filter(entry => Date.now() - entry.createdAt < 15 * 60 * 1000);
      recent.push({ triggerMessageId, launcherMessageId, creatorId, createdAt: Date.now() });
      this.pendingWhisperLaunches.set(chatId, recent.slice(-10));
    }
  }

  private isPublishedWhisperCard(message: TelegramMessage): boolean {
    return Boolean(
      message.reply_markup?.inline_keyboard?.some(row => row.some(button => button.callback_data?.startsWith('wh:open:'))) ||
      /^(?:🤫|🔒)\s*همسة/.test(message.text || '')
    );
  }

  private async cleanupWhisperLauncher(chatId: string, message: TelegramMessage) {
    const now = Date.now();
    const launches = (this.pendingWhisperLaunches.get(chatId) || []).filter(entry => now - entry.createdAt < 15 * 60 * 1000);
    const creatorId = message.from ? String(message.from.id) : '';
    let index = -1;
    for (let i = launches.length - 1; i >= 0; i--) {
      if (creatorId ? launches[i].creatorId === creatorId : true) {
        index = i;
        break;
      }
    }
    if (index < 0 && creatorId) {
      for (let i = launches.length - 1; i >= 0; i--) {
        if (!launches[i].creatorId) {
          index = i;
          break;
        }
      }
    }
    const [launch] = index >= 0 ? launches.splice(index, 1) : [];
    if (launches.length) this.pendingWhisperLaunches.set(chatId, launches);
    else this.pendingWhisperLaunches.delete(chatId);
    if (!launch) return;
    await this.deleteMessage(chatId, launch.triggerMessageId);
    await this.deleteMessage(chatId, launch.launcherMessageId);
  }

  private async cleanupWhisperLauncherByIds(chatId: string, triggerMessageId?: number, launcherMessageId?: number) {
    if (triggerMessageId === undefined && launcherMessageId === undefined) return;
    const launches = this.pendingWhisperLaunches.get(chatId) || [];
    const remaining = launches.filter(entry => !(
      (triggerMessageId === undefined || entry.triggerMessageId === triggerMessageId) &&
      (launcherMessageId === undefined || entry.launcherMessageId === launcherMessageId)
    ));
    if (remaining.length) this.pendingWhisperLaunches.set(chatId, remaining);
    else this.pendingWhisperLaunches.delete(chatId);
    if (triggerMessageId) await this.deleteMessage(chatId, triggerMessageId);
    if (launcherMessageId) await this.deleteMessage(chatId, launcherMessageId);
  }

  /**
   * Process Chat Messages & Commands
   */
  private async handleMessage(message: TelegramMessage) {
    const chatId = String(message.chat.id);
    const text = message.text?.trim() || '';
    const sender = message.from;
    const senderName = sender ? (sender.first_name + (sender.last_name ? ` ${sender.last_name}` : '')) : 'مجهول';

    // حزمة فهرس واحدة فقط، من مالك البوت؛ لا تحتوي ملفات الكتب.
    if (message.chat.type === 'private' && sender && this.isOwner(sender.id) &&
        String(message.document?.file_name || '') === 'lovekotob-import.json') {
      // Bulk indexing is paused while the account's write usage is investigated.
      // Do not stage another package over a job whose progress must be preserved.
      await this.sendMessage(chatId, 'فهرسة القناة متوقفة مؤقتاً لحماية حصة التخزين. البيانات والتقدّم المحفوظ باقين.');
      return;
    }

    if (/^\/channelindex(?:@\w+)?(?:\s|$)/i.test(text)) {
      if (!sender || !this.isOwner(sender.id) || message.chat.type !== 'private') return;
      const state = await this.channelImportQueue.state();
      if (!state) { await this.sendMessage(chatId, 'ماكو فهرس قناة مستورد بعد.'); return; }
      const status = state.status === 'processing' ? 'متوقفة مؤقتاً لحماية حصة التخزين' : state.status === 'done' ? 'مكتملة' : 'توقفت بسبب خطأ';
      await this.sendMessage(chatId, `الفهرسة ${status}.\nانفهرس ${state.indexed.toLocaleString('en-US')} من ${state.expected.toLocaleString('en-US')} رسالة.`);
      return;
    }

    // فهرسة دفعات أسماء PDF من تصدير القناة؛ المالك فقط وبملف محدود الحجم.
    if (message.chat.type === 'private' && sender && this.isOwner(sender.id) &&
        /^lovekotob-index-\d+\.json$/i.test(String(message.document?.file_name || ''))) {
      await this.sendMessage(chatId, 'فهرسة القناة متوقفة مؤقتاً لحماية حصة التخزين. البيانات والتقدّم المحفوظ باقين.');
      return;
    }

    // المالك يحوّل ملف من القناة للبوت: نفهرسه بالبصمة، مو بالاسم وحده.
    const source = message.forward_origin?.type === 'channel' ? message.forward_origin.chat : message.forward_from_chat;
    if (message.chat.type === 'private' && sender && this.isOwner(sender.id) &&
        source?.type === 'channel' && source.username?.toLowerCase() === 'lovekotob' && message.document) {
      const result = await this.indexForwardedBookPdf(message.document);
      await this.sendMessage(chatId, result ? 'انحفظ الملف بالفهرس. ينرسل إذا طابق نسخة ملكية عامة متحقّق منها.' : 'ما كدرت أفهرس الملف هسه. تأكد إنه PDF وحجمه ما يتجاوز 20 MB، وجرّب مرة ثانية.');
      return;
    }

    const isStartCommand = /^\/start(?:@\w+)?(?:\s|$)/i.test(text);

    // 🔎 /version — أي نسخة شغالة فعلاً؟ (المالك يشوف التفاصيل)
    if (/^\/version(?:@\w+)?(?:\s|$)/i.test(text)) {
      const extra: string[] = [];
      try {
        const stats = await this.bookCatalogStats();
        extra.push(
          `*المكتبة:* ${stats.total.toLocaleString('en-US')} كتاب · ${stats.languages} لغة · ${stats.done ? 'مكتملة' : 'تكمّل بالخلفية'}`
        );
        const distribution = await this.bookCatalog.genreDistribution();
        extra.push(`*الأصناف:* ${distribution.genres.length}`);
      } catch {
        extra.push('*المكتبة:* ما ردّت');
      }
      if (!sender || !this.isOwner(sender.id)) {
        await this.sendMessage(chatId, `*بصمة البناء:* \`${BUILD_TAG}\``);
        return;
      }
      await this.sendMessage(chatId, buildVersionLines(extra).join('\n'));
      return;
    }

    // Owner-only, private diagnostic: run the exact yout audio pipeline without
    // uploading a song. Per-invocation stages contain no title, URL or user ID.
    if (/^\/youttest(?:@\w+)?(?:\s|$)/i.test(text)) {
      if (!sender || !this.isOwner(sender.id) || message.chat.type !== 'private') return;
      const query = text.replace(/^\/youttest(?:@\w+)?\s*/i, '').trim();
      const parsed = MS.parseYoutQuery(query);
      if (parsed.kind !== 'video') {
        await this.sendMessage(chatId, 'دز /youttest وبعده رابط فيديو يوتيوب.'); return;
      }
      await this.sendMessage(chatId, '🧪 دا أفحص تجهيز الصوت من نفس الفيديو، هذا الفحص ما يرسل الأغنية.');
      await this.acquireDownloadSlot();
      try {
        const hit:MS.SongSearchHit = {videoId:`yt:${parsed.id}`,title:'',artist:'',duration:'',thumbnail:''};
        const stages:MS.YoutStage[] = [];
        let format = ''; let size = 0;
        const result = await MS.deliverExactYouTubeAudio(hit, async payload => {
          const bytes=payload.bytes!;
          format = bytes[4]===0x66 && bytes[5]===0x74 && bytes[6]===0x79 && bytes[7]===0x70 ? 'M4A' : 'MP3';
          size = bytes.byteLength;
          return 'sent'; // Diagnostic only: no Telegram upload happens here.
        }, stage => stages.push(stage));
        const rows = stages.map(stage => `${stage.provider}: ${stage.result === 'sent' ? 'ملف اجتاز الفحص' : 'ما جهّز ملف صالح'} (${(stage.ms/1000).toFixed(1)} ثانية)${stage.details.length ? `\n  ${stage.details.map(d => this.mdSafe(d)).join('، ')}` : ''}`);
        const summary = result === 'sent' ? `✅ تجهّز ملف ${format} بحجم ${(size/1024/1024).toFixed(2)} MB. الفحص ما يثبت نجاح الإرسال أو التشغيل.` : '❌ ما تجهّز ملف صالح من المصادر بهالمحاولة.';
        await this.sendMessage(chatId, `🧪 فحص يوت\n${rows.join('\n')}\n${summary}`);
      } finally { this.releaseDownloadSlot(); }
      return;
    }

    // 🧪 /dltest <رابط> — تشخيص كامل: كل نداء شبكة، رمزه، وزمنه.
    const isDlTest = /^\/dltest(?:@\w+)?(?:\s|$)/i.test(text);
    if (isDlTest) {
      if (!sender || !this.isOwner(sender.id)) return;
      const SEP = '━━━━━━━━━━━━━━━━━━━';
      const rest = text.replace(/^\/dltest(?:@\w+)?\s*/i, '').trim();
      const firstUrl = MS.extractFirstUrl(rest) || '';
      const platform = MS.detectPlatformFromUrl(rest) || (firstUrl ? MS.detectPlatformFromUrl(firstUrl) : null);
      if (!firstUrl || !platform) {
        await this.sendMessage(
          chatId,
          `🧪 *اختبار التحميل*\n${SEP}\nأرسل: \`/dltest <الرابط>\`\nمثال: \`/dltest https://youtu.be/xxxx\``
        );
        return;
      }
      const waitMsg = await this.sendMessage(chatId, '🧪 جاري فحص الطبقات... (قد يأخذ لحد ٣٤ ثانية)');
      const diag = await MS.diagnoseDownload(platform, firstUrl);
      const rows = diag.trace.slice(-18).map(entry => {
        const status = entry.status ? `HTTP ${entry.status}` : 'بلا استجابة';
        const size = entry.bytes ? ` · حجم مُعلَن ${Math.round(entry.bytes / 1024)}KB (مو ملف مُتحقَّق)` : '';
        const reason = entry.reason ? ` (${this.mdSafe(entry.reason)})` : '';
        return `• ${this.mdSafe(entry.provider)} → ${this.mdSafe(status)}${size} · ${entry.ms}ms${reason}`;
      });
      const head =
        `🧪 *فحص التحميل — ${MS.socialPlatformLabel(platform)}*\n${SEP}\n` +
        `🧩 ${diag.build} · ⏱️ ${(diag.elapsedMs / 1000).toFixed(1)}s\n` +
        `🎙️ تحويل الصوت لفويس: ${hasAudioTranscoder() ? '✅ متاح (ffmpeg)' : '⚠️ غير متاح على هذا السيرفر'}\n` +
        `📊 النتيجة: ${diag.result.ok ? '✅ نجاح' : '❌ فشل'}\n${SEP}\n`;
      const body = rows.length ? rows.join('\n') : '_ما صار أي نداء شبكة — الفشل قبل الاتصال._';
      const tail = diag.result.ok ? '' : `\n${SEP}\n⚠️ ${this.mdSafe(diag.result.error || '')}`;
      const report = `${head}${body}${tail}`.slice(0, 3900);
      if (waitMsg?.result?.message_id) await this.editMessageText(chatId, waitMsg.result.message_id, report);
      else await this.sendMessage(chatId, report);
      return;
    }

    // 🩺 حالة مزوّدي التحميل — للمالك فقط، تبيّن أي مرآة متعطلة فعلاً.
    const isDlStatus = /^\/dlstatus(?:@\w+)?(?:\s|$)/i.test(text);
    if (isDlStatus) {
      if (!sender || !this.isOwner(sender.id)) return;
      const SEP = '━━━━━━━━━━━━━━━━━━━';
      const report = MS.mediaProviderReport();
      const lines = report.length
        ? report
            .slice(0, 30)
            .map(entry => {
              const tail = entry.lastReason ? ` — ${entry.lastReason}` : '';
              return `• ${this.mdSafe(entry.provider)}: ${entry.status} (✅ ${entry.ok} / ❌ ${entry.failed})${this.mdSafe(tail)}`;
            })
            .join('\n')
        : '_ما انسجّل أي محاولة بعد — أرسل رابط من إحدى المنصات أولاً._';
      await this.sendMessage(
        chatId,
        `🩺 *حالة مزوّدي التحميل*\n${SEP}\n` +
          `🧩 نسخة المحرك: ${MS.MEDIA_ENGINE_BUILD}\n${SEP}\n${lines}\n\n` +
          `⏱️ مهلة الخطوة ${Math.round(MS.MEDIA_STEP_TIMEOUT_MS / 1000)} ثانية، والسقف الكلي ${Math.round(MS.MEDIA_TOTAL_BUDGET_MS / 1000)} ثانية.`
      );
      return;
    }

    if (sender && !this.isOwner(sender.id) && message.chat.type === 'private') {
      const member = await this.hasRequiredChannelMembership(String(sender.id), isStartCommand);
      if (member === null) {
        await this.sendSubscriptionCheckUnavailable(chatId);
        return;
      }
      if (!member) {
        await this.sendSubscriptionPrompt(chatId);
        return;
      }
    }
    // Result of "share the game to a channel" (chat_shared service message)
    if (message.chat_shared) {
      if ([5101,5102].includes(message.chat_shared.request_id)) { await this.playlistChatShared(message); return; }
      await this.handleChatShared(message);
      return;
    }

    // بعد نشر بطاقة الهمسة عبر الإنلاين، احذف رسالة المشغّل وأزراره حتى تبقى بطاقة الهمسة فقط.
    if (message.chat.type !== 'private' && this.isPublishedWhisperCard(message)) {
      await this.cleanupWhisperLauncher(chatId, message);
      return;
    }

    // بطاقة «العب بالقناة» نزلت هنا عبر الإنلاين؟ نشوف ونحوّلها للوبي فوراً
    if (message.via_bot && message.chat.type !== 'private') {
      await this.handleInlineLanding(message);
      return;
    }

    if (message.chat.type === 'private' && sender) {
      const draft = this.playlistDrafts.get(String(sender.id));
      if (draft && Date.now()-draft.at > 3600_000) this.playlistDrafts.delete(String(sender.id));
      else if (draft && !isStartCommand) {
        if (await this.playlistInput(String(sender.id), message, draft)) return;
      }
    }
    if (message.chat.type !== 'private' && /^\/stopplaylist(?:@\w+)?(?:\s|$)/i.test(text)) {
      await this.stopPlaylistsInChat(message); return;
    }

    // 🔄 استقبال الوسائط والملفات المرسلة بالخاص لخدمة «تحويل الصيغ» أو «عزل الموسيقى»
    if (message.chat.type === 'private' && sender) {
      const mUid = String(sender.id);
      const hasMedia = Boolean(
        message.video ||
          message.video_note ||
          message.audio ||
          message.voice ||
          message.photo ||
          message.sticker ||
          message.animation ||
          message.document
      );
      const shapeDraft = this.shapeVideos.get(mUid);
      if (shapeDraft && Date.now() - shapeDraft.at >= 3600_000) this.shapeVideos.delete(mUid);
      else if (hasMedia && shapeDraft) {
        await this.handleShapeVideoInput(mUid, message);
        return;
      }
      const editDraft = this.audioEditDrafts.get(mUid);
      if (hasMedia && editDraft?.waitingField === 'cover') {
        const coverFid =
          message.photo?.[message.photo.length - 1]?.file_id ||
          (String(message.document?.mime_type || '').startsWith('image/')
            ? message.document.file_id
            : '');
        if (coverFid) {
          editDraft.coverFileId = coverFid;
          editDraft.waitingField = undefined;
          this.audioEditDrafts.set(mUid, editDraft);
          await this.sendAudioMetadataEditorCard(mUid);
          return;
        }
      }
      const cinemaFlow = this.pendingCinemaFlows.get(mUid);
      if (hasMedia && cinemaFlow?.phase === 'identify') {
        const imageFileId = message.photo?.[message.photo.length - 1]?.file_id ||
          (String(message.document?.mime_type || '').startsWith('image/') ? message.document.file_id : '');
        if (!imageFileId) {
          await this.sendMessage(mUid, '🖼️ أرسل لقطة شاشة كصورة أو كملف صورة حتى أتعرف على العمل.');
          return;
        }
        this.pendingCinemaFlows.delete(mUid);
        await this.handleCinemaScreenshot(mUid, imageFileId, String(message.document?.mime_type || 'image/jpeg'));
        return;
      }
      if (hasMedia && this.pendingVocalSep.has(mUid)) {
        await this.handleVocalSeparationMediaInput(mUid, message);
        return;
      }
      if (hasMedia && this.pendingConvert.has(mUid)) {
        await this.handleFormatConvertMediaInput(mUid, message);
        return;
      }
    }

    if (!text) {
      // صور / ملصقات / صوتيات — توصل لصاحب البوت هم، وما يجي العضو أي رد.
      if (message.chat.type === 'private' && sender && !this.isOwner(sender.id)) {
        await this.forwardToOwnerInbox(message, sender);
      }
      return;
    }

    if (
      ['group', 'supergroup', 'channel'].includes(message.chat.type) &&
      this.isWhisperLauncherTrigger(text)
    ) {
      await this.sendWhisperInlineLauncher(chatId, message.message_id, sender ? String(sender.id) : undefined, message.chat.type === 'channel');
      return;
    }

    // A reply to a specific WK question is intentional even if another private
    // workflow is pending. Never reroute replies to unrelated bot messages.
    if (message.chat.type === 'private' && sender && message.reply_to_message &&
        !text.startsWith('/') && text !== '🎮 الألعاب' && text !== '👑 لوحة التحكم') {
      if (await this.tryHandleWhoKnowsPromptReply(sender, text, message.reply_to_message)) return;
    }

    if (message.chat.type === 'private' && sender && this.reminderDrafts.has(String(sender.id)) && (!text.startsWith('/') || text === '/cancel')) {
      if (await this.handleReminderInput(String(sender.id), text)) { this.scheduleLocalQuizTimer(); return; }
    }

    // 🎵 أمر البحث عن الأغاني «يوت <اسم الأغنية>» (يشتغل بالخاص والكروبات والقنوات!)
    const youtMatch = text.match(/^(?:\/?(?:يوت|yout))(?:\s+|:)(.+)$/i);
    if (youtMatch && youtMatch[1].trim()) {
      await this.handleYoutSongSearch(chatId, youtMatch[1].trim(), message.message_id);
      return;
    }

    // 📚 بحث سريع بالكتابة: «كتاب نجيب محفوظ» أو «/book نجيب محفوظ»
    const bookQuery = text.match(/^(?:\/?book|كتاب|كتب)(?:@\w+)?\s+(.{2,})$/i);
    if (bookQuery && bookQuery[1].trim().length >= 2) {
      this.pendingBookSearch.delete(`${chatId}:${sender?.id || ''}`);
      await this.handleBookSearchQuery(chatId, bookQuery[1].trim());
      return;
    }

    // 📚 انتظار نص بحث عن كتاب (خاص أو مجموعة) — ينتهي بعد 5 دقائق
    const bookSearchKey = `${chatId}:${sender?.id || ''}`;
    const pendingBook = this.pendingBookSearch.get(bookSearchKey);
    if (pendingBook && text && !text.startsWith('/')) {
      this.pendingBookSearch.delete(bookSearchKey);
      if (Date.now() - pendingBook.at < 10 * 60_000) {
        await this.handleBookSearchQuery(chatId, text);
      } else {
        await this.sendMessage(chatId, 'انتهى انتظار البحث. دوس «دوّر كتاب» واكتب الاسم من جديد.');
      }
      return;
    }

    if (message.chat.type === 'private' && sender && this.pendingHeadToHead.has(String(sender.id)) && (!text.startsWith('/') || text === '/cancel')) {
      if (text === '/cancel' || text === 'إلغاء') { this.pendingHeadToHead.delete(String(sender.id)); await this.sendMessage(chatId, 'تم إلغاء البحث.'); return; }
      await this.handleHeadToHeadInput(String(sender.id), text);
      return;
    }

    // 🤫 إكمال خطوات الخدمات الإضافية بالخاص
    if (message.chat.type === 'private' && sender && !text.startsWith('/') && text !== '🎮 الألعاب' && text !== '👑 لوحة التحكم') {
      const uid = String(sender.id);
      if (this.pendingFootballFollow.has(uid)) {
        const teamName = text.trim().slice(0, 50);
        if (/^(?:إلغاء|الغاء|cancel)$/i.test(teamName)) {
          this.pendingFootballFollow.delete(uid);
          await this.sendMessage(uid, 'تم إلغاء اختيار النادي؛ متابعة الفرق اختيارية وما تأثر على استخدام البوت أو المباريات.');
          return;
        }
        if (!teamName) {
          await this.sendMessage(uid, 'اكتب اسم النادي أو المنتخب، أو أرسل «إلغاء».');
          return;
        }
        const existing = this.footballTeamFollows.get(uid);
        this.footballTeamFollows.set(uid, {
          teamName,
          notifyGoals: existing?.notifyGoals ?? true,
          notifyKickoff: existing?.notifyKickoff ?? true,
          notifyFinal: existing?.notifyFinal ?? true,
          lastFixtures: {}
        });
        this.pendingFootballFollow.delete(uid);
        const follow = this.footballTeamFollows.get(uid)!;
        await this.sendMessage(uid,
          `✅ صارت متابعة *${this.mdSafe(teamName)}* مفعّلة. التنبيهات اختيارية وتگدر تديرها أو تلغي المتابعة بأي وقت.\n\n` +
          `راح أفحص النتائج كل ١٠ ثواني؛ وأرسل تنبيه الهدف وبداية/نهاية المباراة حسب إعداداتك. سرعة ظهور التنبيه تعتمد على تحديث المصدر نفسه.`,
          footballFollowSettingsKeyboard(follow));
        return;
      }
      const activeAudioDraft = this.audioEditDrafts.get(uid);
      if (activeAudioDraft?.waitingField === 'presetName') {
        const presetName = text.trim().slice(0, 32);
        if (!presetName) {
          await this.sendMessage(uid, '⚠️ اكتب اسماً للإعداد المحفوظ (مثلاً: اسم الفرقة).');
          return;
        }
        if (!activeAudioDraft.title.trim() && !activeAudioDraft.artist.trim() && !activeAudioDraft.fileName.trim() && !activeAudioDraft.coverFileId) {
          activeAudioDraft.waitingField = undefined;
          this.audioEditDrafts.set(uid, activeAudioDraft);
          await this.sendMessage(uid, '⚠️ خصّص اسم الأغنية أو الفنان أو اسم الملف أو أضف صورة قبل الحفظ.');
          await this.sendAudioMetadataEditorCard(uid);
          return;
        }
        const presets = this.audioMetadataPresets.get(uid) || [];
        const existing = presets.find(p => p.name.toLowerCase() === presetName.toLowerCase());
        const preset: EXT.AudioMetadataPreset = {
          id: existing?.id || `${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 5)}`,
          name: presetName,
          title: activeAudioDraft.title.trim(),
          artist: activeAudioDraft.artist.trim(),
          fileName: activeAudioDraft.fileName.trim(),
          coverFileId: activeAudioDraft.coverFileId
        };
        this.audioMetadataPresets.set(uid, [preset, ...presets.filter(p => p.id !== existing?.id && p.name.toLowerCase() !== presetName.toLowerCase())].slice(0, 20));
        activeAudioDraft.waitingField = undefined;
        if (activeAudioDraft.fileId) {
          this.audioEditDrafts.set(uid, activeAudioDraft);
          await this.sendMessage(uid, `✅ حفظت الإعداد «${presetName}». تگدر تطبّقه على هاي الأغنية أو أي أغنية ثانية.`);
          await this.sendAudioMetadataEditorCard(uid);
        } else {
          this.audioEditDrafts.delete(uid);
          await this.sendMessage(uid, `✅ حفظت الإعداد «${presetName}». هسه من ترسل أغنية اختاره حتى يطبّق اسم الأغنية والفنان والملف والصورة.`);
        }
        return;
      }
      if (activeAudioDraft?.waitingField && activeAudioDraft.waitingField !== 'cover') {
        const cleanedVal = text.trim();
        if (activeAudioDraft.waitingField === 'title') activeAudioDraft.title = cleanedVal;
        else if (activeAudioDraft.waitingField === 'artist') activeAudioDraft.artist = cleanedVal;
        else if (activeAudioDraft.waitingField === 'fileName') {
          activeAudioDraft.fileName = cleanedVal.replace(/[\\/:*?"<>|]/g, '').trim() || 'audio';
        }
        activeAudioDraft.waitingField = undefined;
        this.audioEditDrafts.set(uid, activeAudioDraft);
        await this.sendAudioMetadataEditorCard(uid);
        return;
      }
      const cinemaFlow = this.pendingCinemaFlows.get(uid);
      if (cinemaFlow?.phase === 'identify') {
        await this.sendMessage(uid, '🖼️ أرسل لقطة شاشة من الفيلم أو المسلسل أو الأنمي كصورة.');
        return;
      }
      if (cinemaFlow?.phase === 'subtitle_title') {
        const title = text.trim().slice(0, 100);
        if (!title) {
          await this.sendMessage(uid, 'اكتب اسم الفيلم أو المسلسل أو الأنمي.');
          return;
        }
        this.pendingCinemaFlows.set(uid, { phase: 'subtitle_kind', title });
        await this.sendMessage(uid, `🔎 *${this.mdSafe(title)}*\nاختار نوع العمل:`, [
          [{ text: '🎬 فيلم', callback_data: 'cinema:subtitle:kind:movie' }],
          [{ text: '📺 مسلسل أو أنمي', callback_data: 'cinema:subtitle:kind:series' }],
          [{ text: '❌ إلغاء', callback_data: 'svc:main' }]
        ]);
        return;
      }
      if (cinemaFlow?.phase === 'subtitle_episode') {
        const episode = Cinema.parseEpisodeInput(text);
        if (!episode) {
          await this.sendMessage(uid, 'اكتب الموسم والحلقة بهذا الشكل: `S01E02` أو `1x02` (مثلاً الموسم الأول، الحلقة الثانية).');
          return;
        }
        this.pendingCinemaFlows.delete(uid);
        await this.searchCinemaSubtitles(uid, cinemaFlow.title, 'series', episode.season, episode.episode);
        return;
      }
      if (this.pendingWhispers.has(uid)) {
        await this.handleWhisperTextStep(uid, sender, text);
        return;
      }
      if (this.pendingSocialDl.has(uid)) {
        await this.handleSocialDownloadInput(uid, text, message.message_id);
        return;
      }
      if (this.pendingAgeCalc.has(uid)) {
        await this.handleAgeCalcTextInput(uid, text);
        return;
      }
      if (this.pendingRouletteText.has(uid)) {
        await this.handlePrivateRouletteTextInput(uid, text);
        return;
      }
      if (this.pendingVocalSep.has(uid)) {
        await this.handleVocalSeparationTextInput(uid, text, message.message_id);
        return;
      }
      if (this.pendingClosestNum.has(uid)) {
        const targetChat = this.pendingClosestNum.get(uid)!;
        const parsed = parseFloat(
          text.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/,/g, '')
        );
        if (!Number.isFinite(parsed)) {
          await this.sendMessage(uid, '⚠️ أرسل رقماً صحيحاً فقط (مثال: `1850`).');
          return;
        }
        const ag = this.arenaGames.get(targetChat);
        if (!ag || ag.status !== 'playing') {
          this.pendingClosestNum.delete(uid);
          await this.sendMessage(uid, 'ℹ️ انتهت الجولة الحالية — انتظر السؤال القادم بالقناة!');
          return;
        }
        if (ag.boardRetryAt !== undefined || this.timedBoardQueues.has(ag)) {
          await this.sendMessage(uid, '⏳ دا نحدّث لوحة اللعبة، جرّب بعد شوي');
          return;
        }
        const sub = ARX.arenaSubmitFreeNumber(ag, uid, parsed);
        this.pendingClosestNum.delete(uid);
        await this.sendMessage(uid, sub.msg);
        if ((ag.status as string) === 'game_over') this.recordArenaFinish(ag);
        await this.paintArena(ag);
        this.scheduleLocalQuizTimer();
        return;
      }
    }

    // 🤥 المواقف السرية في «كذبة وحقيقة / كذبة وحقائق» تُستقبل بالخاص فقط.
    if (message.chat.type === 'private' && sender && !text.startsWith('/')) {
      const handledStory = await this.tryHandleStoryText(sender, text);
      if (handledStory) return;
    }

    // 🤝 إذا المستخدم يشارك حالياً بلعبة «منو يعرف الثاني أكثر؟» بالخاص → نثبّت جوابه/تخمينه فوراً
    if (message.chat.type === 'private' && sender && !text.startsWith('/') && text !== '🎮 الألعاب' && text !== '👑 لوحة التحكم') {
      if (!message.reply_to_message && !this.awaitingClueWord.get(String(sender.id))) {
        const handledWK = await this.tryHandleWhoKnowsText(sender, text);
        if (handledWK) return;
      }
    }

    const lower = text.toLowerCase();

    // ------------------------------------------------------------------
    // Owner: replying «حظر» to a delivered message bans that user
    // ------------------------------------------------------------------
    if (
      message.chat.type === 'private' &&
      sender &&
      this.isOwner(sender.id) &&
      message.reply_to_message
    ) {
      const targetId = this.inboxMap.get(String(message.reply_to_message.message_id));
      if (targetId) {
        const clean = text.replace(/[إأآٱ]/g, 'ا').replace(/[ًٌٍَُِّْـ]/g, '').trim();
        const target = this.users.get(targetId) || { id: targetId };

        if (clean === 'حظر' || clean === 'حض' || clean === 'بلك' || clean === 'block' || clean === 'حظر!') {
          await this.setBanned(targetId, true);
          // البوت يتعلّم من قرارك: نفس الكلام بعد لا يمرّ على أي واحد ثاني.
          const raw = this.inboxRaw.get(String(message.reply_to_message.message_id));
          if (raw) this.learnAbuse(raw);
          await this.sendMessage(
            chatId,
            `🛑 *تم الحظر:* ${this.linkUser(target)}\n` +
              `البوت صار يتجاهله تماماً — لا رسائل ولا أزرار ولا أي رد.\n\n` +
              `_(إذا تريد ترجّعه، رد على نفس الرسالة واكتب: الغاء الحظر)_`
          );
          return;
        }
        if (['الغاء الحظر', 'فك الحظر', 'الغاء', 'الغ حظر', 'رفع الحظر'].includes(clean)) {
          await this.setBanned(targetId, false);
          await this.sendMessage(chatId, `✅ *تم مسح الحظر عن:* ${this.linkUser(target)}`);
          return;
        }
      }
    }

    // ------------------------------------------------------------------
    // المالك: فك الحظر باليوزر — يكتب «الغاء حظر @username» (أو الآيدي)
    // ------------------------------------------------------------------
    if (message.chat.type === 'private' && sender && this.isOwner(sender.id)) {
      const unban = text.match(/^\s*(?:الغاء|الغ|فك|رفع)\s*(?:ال)?حظر\s*[،,:\-+]*\s*@?(\S+)\s*$/);
      if (unban) {
        const handle = unban[1].trim();
        const asId = /^\d+$/.test(handle);
        const target = Array.from(this.users.values()).find(u =>
          asId ? u.id === handle : (u.username || '').toLowerCase() === handle.toLowerCase()
        );

        if (!target) {
          await this.sendMessage(
            chatId,
            asId
              ? `⚠️ ما لكيت حساب بهذا الآيدي: \`${handle}\``
              : `⚠️ ما لكيت حساب بيوزر @${handle} — تأكد من اليوزر عدل.`
          );
          return;
        }

        await this.setBanned(target.id, false);
        await this.sendMessage(chatId, `✅ *تم مسح الحظر عن:* ${this.linkUser(target)}`);
        return;
      }
    }

    // Spymaster typing the clue word privately (NO command needed)
    if (message.chat.type === 'private' && sender && !text.startsWith('/')) {
      const pendingGameId = this.awaitingClueWord.get(String(sender.id));
      if (pendingGameId) {
        await this.handleClueWordInput(pendingGameId, sender, text);
        return;
      }
    }

    // زر «🎮 الألعاب» من كيبورد الخاص القديم — يفتح قائمة الألعاب (للجميع، حتى المالك)
    if (message.chat.type === 'private' && text === '🎮 الألعاب') {
      const view = await this.buildGamesMenu(
        'main',
        sender ? this.users.get(String(sender.id)) : undefined
      );
      await this.sendMessage(chatId, await this.withBotFooter(view.text), view.keyboard);
      await this.clearReplyKeyboard(chatId);
      return;
    }

    // Owner dashboard button (private chat only)
    if (message.chat.type === 'private' && text === '👑 لوحة التحكم' && this.isOwner(sender?.id)) {
      await this.sendAdminPanel(chatId);
      return;
    }

    // /start command
    if (lower.startsWith('/start')) {
      if (message.chat.type === 'private') {
        if (sender) {
          this.pendingWhispers.delete(String(sender.id));
          this.pendingSocialDl.delete(String(sender.id));
          this.playlistDrafts.delete(String(sender.id));
        }
        const rawPayload = (text.split(/\s+/)[1] || '').trim();
        const payload = rawPayload.toLowerCase();
        if (payload === 'spy') {
          await this.handleSpymasterReady(chatId, sender);
          return;
        }
        const knownInvite = rawPayload.match(/^wk([pdq])_([A-Z2-9]{16})$/i);
        if (knownInvite) {
          // The native handler processes private invitations before this fallback.
          // Never send a Mini App button for a Telegram-only game.
          const botName = await this.getBotUsername();
          const deepLink = botName && /^[A-Za-z0-9_]{5,32}$/.test(botName)
            ? `https://t.me/${botName}?start=wk${knownInvite[1].toLowerCase()}_${knownInvite[2].toUpperCase()}` : '';
          await this.sendMessage(chatId, '🤝 افتح دعوة اللعبة بخاص البوت حتى تلعب بالأزرار.',
            deepLink ? [[{text:'🎮 افتح اللعبة بالبوت',url:deepLink}]] : undefined, 'HTML');
          return;
        }
        if (rawPayload.startsWith('st_')) {
          await this.handleStoryPrivateReady(chatId, sender, rawPayload.slice(3));
          return;
        }
        if (rawPayload.startsWith('ge_')) {
          await this.handleGuessPrivateReady(chatId, sender, rawPayload.slice(3));
          return;
        }
        if (rawPayload.startsWith('wk_')) {
          await this.handleWhoKnowsPrivateReady(chatId, sender, rawPayload.slice(3));
          return;
        }
        if (rawPayload.startsWith('mf_')) {
          await this.handleMafiaPrivateReady(chatId, sender, rawPayload.slice(3));
          return;
        }
        const playlistInvite = rawPayload.match(/^playlist_([A-Z0-9]{12})$/i);
        if (playlistInvite && sender) { await this.playlistJoin(String(sender.id), sender.first_name, playlistInvite[1].toUpperCase()); return; }
        const studyInvite = rawPayload.match(/^study_([A-Z0-9]{12})$/i);
        if (studyInvite) {
          const appUrl = new URL('/study', this.interactiveGamesUrl);
          appUrl.searchParams.set('room', studyInvite[1].toUpperCase());
          await this.sendMessage(chatId, '🌿 وصلت دعوة لصف الدراسة — افتحها حتى تنضم لصديقك.', [[{ text: 'افتح صف الدراسة', web_app: { url: appUrl.toString() } }]], 'HTML');
          return;
        }
        const roomInvite = rawPayload.match(/^room_([A-Z0-9]{12})_(chess|uno|gartic|poker|sudoku|codenames)$/i);
        if (roomInvite) {
          const roomId = roomInvite[1].toUpperCase();
          const game = roomInvite[2].toLowerCase();
          const appUrl = new URL(this.interactiveGamesUrl);
          appUrl.searchParams.set('room', roomId);
          appUrl.searchParams.set('game', game);
          await this.sendMessage(chatId, '🎮 وصلت دعوة غرفة اللعب — افتحها حتى تنضم لصديقك.', [[{ text: 'فتح غرفة اللعبة', web_app: { url: appUrl.toString() } }]], 'HTML');
          return;
        }
        if (rawPayload.startsWith('cnum_')) {
          const targetChat = decodeURIComponent(rawPayload.slice(5));
          const ag = this.arenaGames.get(targetChat);
          if (!ag || ag.mode !== 'closest_num' || ag.status !== 'playing') {
            await this.sendMessage(chatId, 'ℹ️ لا توجد جولة «أقرب رقم» مفتوحة حالياً في القناة.');
            return;
          }
          if (sender) this.pendingClosestNum.set(String(sender.id), targetChat);
          await this.sendMessage(
            chatId,
            `🎯 *تخمينك السري — أقرب رقم*\n━━━━━━━━━━━━━━━━━━━\n❓ *${this.mdSafe(ag.prompt)}*\n\n✍️ أرسل الرقم الذي تتوقعه الآن بالأرقام فقط:`
          );
          return;
        }

        // He opened the bot in private → mark him as "started" (+ tell the owner)
        if (sender) {
          const before = this.users.get(String(sender.id));
          const wasStarted = Boolean(before?.started);
          this.trackUser(sender, true);

          if (!wasStarted) {
            if (this.ownerAlerts && !this.isOwner(sender.id)) {
              const rec = this.users.get(String(sender.id));
              if (rec) {
                await this.notifyOwner(`🆕 شغّل البوت: ${this.linkUser(rec)}`);
              }
            }
          }
        }

        const inlineCategory = /^inline_(solo|group|duo|team|team3|team4)$/.exec(payload);
        if (inlineCategory) {
          const view = await this.buildGamesMenu(inlineCategory[1], sender ? this.users.get(String(sender.id)) : undefined);
          await this.sendMessage(chatId, GG.toV2(await this.withBotFooter(view.text, true)), view.keyboard, 'MarkdownV2');
          return;
        }
        if (payload === 'inline_interactive') {
          await this.sendMessage(chatId, '🎮 الألعاب التفاعلية', [[{ text: 'افتح الألعاب', web_app: { url: this.interactiveGamesUrl } }]]);
          return;
        }
        if (payload === 'inline_games' || payload === 'inline_menu') {
          // Native Telegram buttons, not an inline Mini App. switch_inline_query
          // asks Telegram to choose a chat; it cannot guarantee the original one.
          const keyboard = [
            [{ text: '🤫 همسة', switch_inline_query: '' }],
            [{ text: '🎉 الألعاب الجماعية', callback_data: 'hub:group' }],
            [{ text: 'الألعاب الفردية', callback_data: 'hub:solo' }],
            [{ text: '👥 الألعاب الثنائية 1v1', callback_data: 'hub:duo' }],
            [{ text: '⚔️ ألعاب الفرق 2v2', callback_data: 'hub:team' }],
            [{ text: '🔥 ألعاب الفرق 3v3', callback_data: 'hub:team3' }],
            [{ text: '🏰 ألعاب الفرق 4v4', callback_data: 'hub:team4' }],
            [{ text: '🎮 الألعاب التفاعلية', web_app: { url: this.interactiveGamesUrl } }]
          ];
          const text = '*الهمسة وأقسام الألعاب*\nللهمسة بنفس المحادثة، اكتب نصك بعد يوزر البوت مباشرة.';
          await this.sendMessage(chatId, GG.toV2(await this.withBotFooter(text, true)), keyboard, 'MarkdownV2');
          return;
        }
        await this.sendPrivateWelcome(chatId, senderName);

        if (this.isOwner(sender?.id)) {
          await this.sendAdminPanel(chatId);
        }
        return;
      } else {
        // Group or channel start
        const creator = await this.resolveCreator(chatId, message);
        await this.startNewGameLobby(chatId, message.chat.title || 'مجموعة اللعب', creator);
        return;
      }
    }

    // ملاحظة: البوت يعتمد كلياً على الأزرار والقناة/الخاص.
    // لا توجد أي أوامر غير /start — أي شيء آخر يُتجاهل.

    // كل شي آخر يكتبه الناس للبوت بالخاص:
    //  1) يوصل لصاحب البوت (الاسم أزرق + الآيدي + النص) حتى يعرف منو اللي يسيء.
    //  2) والشخص ما يشوف إلا رسالة شرح اللعبة — ولا شي غيرها بالدنيا.
    if (message.chat.type === 'private' && sender && !this.isOwner(sender.id)) {
      // 0) السباب: إذا الرسالة بيها إساءة واضحة → حظر تلقائي فوري وبلا أي رد.
      const abuse = this.autoBan ? this.checkAbuse(text) : { ban: false, flag: false };
      if (abuse.ban) {
        const rec = this.trackUser(sender, false);
        await this.setBanned(rec.id, true);
        this.learnAbuse(text);
        const alert = await this.notifyOwner(
          `🛡️ *حظر تلقائي (سباب)*\n` +
            `👤 ${this.linkUser(rec)}\n` +
            `🆔 \`${rec.id}\`\n` +
            `━━━━━━━━━━━━━━━━━━━\n` +
            `${this.escapeMd(text)}\n` +
            `━━━━━━━━━━━━━━━━━━━\n` +
            `📴 البوت صار يتجاهله تماماً.\n` +
            `_(إذا تريد ترجّعه: رد هنا واكتب: الغاء الحظر)_`
        );
        const alertId = alert?.result?.message_id;
        if (alertId) {
          this.inboxMap.set(String(alertId), rec.id);
          this.trimInboxMap();
        }
        return;
      }

      // 1) يوصل لصاحب البوت (الاسم أزرق + الآيدي + النص) حتى يعرف منو اللي يسيء.
      await this.forwardToOwnerInbox(message, sender, abuse.flag);

      // 2) والشخص ما يشوف إلا رسالة شرح اللعبة — ولا شي غيرها بالدنيا.
      const rec = this.users.get(String(sender.id));
      const now = Date.now();
      if (!rec || !rec.lastWelcome || now - rec.lastWelcome > 10000) {
        if (rec) {
          rec.lastWelcome = now;
          this.users.set(rec.id, rec);
        }
        await this.sendPrivateWelcome(chatId, senderName);
      }
    }
  }

  /**
   * Handle Callback Queries from Telegram Inline Buttons
   */
  private async handleCallbackQuery(cb: TelegramCallbackQuery) {
    const data = cb.data || '';
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    // 🧭 المحادثة: من الرسالة، أو من مختوم الزر (رسائل الإنلاين ما توصل معها محادثة)
    let chatId = String(cb.message?.chat.id || '');
    if (!chatId) {
      const tail = data.split(':').slice(-1)[0] || '';
      if (/^-?\d{4,}$/.test(tail)) chatId = tail;
    }
    if (!chatId) chatId = String(cb.from.id);
    const userId = cb.from.id;
    const userName = cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : '');

    if (data === 'sub:check') {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'تحقّق الاشتراك متاح بمحادثة البوت الخاصة فقط.');
        return;
      }
      await this.handleSubscriptionCheck(cb);
      return;
    }
    // الاشتراك الإجباري يخص استخدام البوت بالخاص فقط؛ لا يمنع ضغط أزرار الألعاب بالكروبات أو القنوات.
    if (cb.message?.chat.type === 'private' && !this.isOwner(userId)) {
      const member = await this.hasRequiredChannelMembership(String(userId));
      if (member === null) {
        await this.answerCallbackQuery(cb.id, 'ما گدرت أتحقق من اشتراكك هسه. جرّب مرة ثانية بعد شوي.', true);
        await this.sendSubscriptionCheckUnavailable(String(userId));
        return;
      }
      if (!member) {
        await this.answerCallbackQuery(cb.id, 'اشترك بقناة @pleasegodimtired حتى تستخدم البوت.', true);
        await this.sendSubscriptionPrompt(String(userId));
        return;
      }
    }

    // Old Telegram messages can retain this button after the feature is removed.
    if (data === 'svc:musicid') { await this.answerCallbackQuery(cb.id, 'ميزة التعرّف على الأغاني أُلغيت.', true); return; }
    if (data === 'svc:playlists' || data.startsWith('pl:')) { await this.playlistCallback(cb, data); this.scheduleLocalQuizTimer(); return; }

    if (data === 'svc:reminders' || data.startsWith('rem:')) {
      if (data === 'svc:reminders') {
        if (cb.message?.chat.type !== 'private' || chatId !== String(userId)) { await this.answerCallbackQuery(cb.id, 'افتح البوت بالخاص أولاً.', true); return; }
        await this.answerCallbackQuery(cb.id, ''); await this.reminderHome(String(userId));
      } else await this.handleReminderCallback(cb, data);
      this.scheduleLocalQuizTimer(); return;
    }

    if (data === 'svc:headtohead') {
      if (cb.message?.chat.type !== 'private' || chatId !== String(userId)) {
        await this.answerCallbackQuery(cb.id, 'افتح البوت بالخاص أولاً.', true); return;
      }
      this.reminderDrafts.delete(String(userId));
      this.pendingHeadToHead.set(String(userId), Date.now());
      await this.answerCallbackQuery(cb.id, '');
      await this.sendMessage(chatId, '🏆 أرسل آيدي صديقك أو يوزره مثل @username. البحث باليوزر متاح إذا البوت يعرف حسابه من قبل.');
      return;
    }

    // ---- owner dashboard buttons (only the owner may use them) ----
    if (data.startsWith('admin:')) {
      // Invisible moderation: anyone who is not the owner is simply ignored —
      // no error, no hint that a dashboard (or an owner) even exists.
      if (!this.isOwner(userId)) {
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      const messageId = cb.message?.message_id;
      const parts = data.split(':');

      if (data === 'admin:noop') {
        await this.answerCallbackQuery(cb.id, '');
        return;
      }
      if (data === 'admin:alerts') {
        this.ownerAlerts = !this.ownerAlerts;
        await this.answerCallbackQuery(
          cb.id,
          this.ownerAlerts ? '🔔 الإشعارات مفعّلة' : '🔕 الإشعارات معطّلة'
        );
        await this.sendAdminPanel(chatId, messageId);
        return;
      }
      if (data === 'admin:panel' || data === 'admin:stats') {
        await this.answerCallbackQuery(cb.id, 'محدّث ✅');
        await this.sendAdminPanel(chatId, messageId);
        return;
      }
      if (parts[1] === 'list') {
        await this.answerCallbackQuery(cb.id, '');
        await this.sendUserList(chatId, messageId, parts[2] || 'all', parseInt(parts[3] || '0', 10));
        return;
      }
      if (parts[1] === 'u') {
        await this.answerCallbackQuery(cb.id, '');
        await this.sendUserDetail(chatId, messageId, parts[2] || '');
        return;
      }
      if (data === 'admin:inbox') {
        this.ownerInbox = !this.ownerInbox;
        await this.answerCallbackQuery(
          cb.id,
          this.ownerInbox ? '📨 وصل الرسائل: مفعّل' : '📴 وصل الرسائل: معطّل'
        );
        await this.sendAdminPanel(chatId, messageId);
        return;
      }
      if (data === 'admin:autoban') {
        this.autoBan = !this.autoBan;
        await this.answerCallbackQuery(
          cb.id,
          this.autoBan ? '🛡️ الحظر التلقائي: مفعّل' : '🛡️ الحظر التلقائي: معطّل'
        );
        await this.sendAdminPanel(chatId, messageId);
        return;
      }
      if (parts[1] === 'ban') {
        const target = this.users.get(parts[2] || '');
        if (!target) {
          await this.answerCallbackQuery(cb.id, 'المستخدم غير موجود.', true);
          return;
        }
        target.banned = !target.banned;
        this.users.set(target.id, target);
        await this.answerCallbackQuery(
          cb.id,
          target.banned ? `🚫 حظرت ${target.name}` : `✅ مسحت الحظر عن ${target.name}`
        );
        await this.sendUserDetail(chatId, messageId, target.id);
        return;
      }

      if (data === 'admin:avatar') {
        await this.answerCallbackQuery(cb.id, '🖼️ جاري تثبيت وإرسال لوغو البوت المربع...');
        const res = await this.applyAndDeliverOfficialAvatar(true);
        if (!res.sent) {
          await this.sendMessage(chatId, '✅ تم تنفيذ تثبيت لوغو البوت المربع (1024×1024).');
        }
        return;
      }

      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ---- 📊 إحصائيات الألعاب (متاحة للكل — للقراءة فقط، بلا أي تأثير على اللاعبين) ----
    if (data.startsWith('gstat:')) {
      await this.handleGameStats(cb, data.slice(6));
      return;
    }

    // ---- 💰 المتصدرون بالفلوس / المستوى / ملفي (عامة — قراءة بس) ----
    if (data.startsWith('rank:')) {
      await this.handleRanking(cb, data.slice(5));
      return;
    }

    // ---- 🎰 سحب الروليت بالقنوات والكروبات ----
    if (data.startsWith('rlt:')) {
      await this.handleRouletteChannelCb(cb, data);
      return;
    }

    // ---- ✨ الخدمات الإضافية ----
    if (
      data.startsWith('svc:') ||
      data.startsWith('wh:') ||
      data.startsWith('dl:') ||
      data.startsWith('ytq:') ||
      data.startsWith('yts:') ||
      data.startsWith('rltl:') ||
      data.startsWith('conv:') ||
      data.startsWith('shape:') ||
      data.startsWith('cinema:')
    ) {
      await this.handleExtraServicesCb(cb, data);
      return;
    }

    if (data.startsWith('measure:')) {
      await this.handleMeasurementCallback(cb, data);
      return;
    }

    // ---- 🎮 قائمة الألعاب ----
    if (data.startsWith('hub:')) {
      await this.handleGamesMenu(cb, data.slice(4));
      return;
    }
    if (data.startsWith('po:')) {
      await this.handlePoetKey(cb, data.slice(3));
      return;
    }

    // ---- ✊✋✌️ حجرة ورقة مقص ----
    if (data.startsWith('rpsb:')) {
      await this.handleRPSBoard(cb, data.slice(5));
      return;
    }
    if (data.startsWith('rpsm:')) {
      await this.handleRPSMove(cb, data.slice(5));
      return;
    }

    if (data.startsWith('st:')) {
      await this.handleStoryCallback(cb, data);
      return;
    }
    if (data.startsWith('ge:')) {
      await this.handleGuessEliminationCallback(cb, data);
      return;
    }
    if (data.startsWith('ch:')) {
      await this.handleChessCallback(cb, data);
      return;
    }

    // ---- 🎉 ألعاب الجماعة بالقنوات (أسئلة) ----
    if (data.startsWith('gq')) {
      await this.handleGroupQuizCb(cb, data);
      return;
    }

    // ---- 🏆 نظام البطولات والدوريات الإقصائية (8 / 16 / 32) ----
    if (data.startsWith('trn:')) {
      await this.handleTournamentCallback(cb, data);
      return;
    }

    // ---- 🏟️ الألعاب التفاعلية الـ 25 الجديدة ----
    if (data.startsWith('arx:')) {
      await this.handleArenaCb(cb, data);
      return;
    }

    // ---- 🎵 خمّن الأغنية ----
    if (data.startsWith('sg:')) {
      await this.handleSongKey(cb, data.slice(3));
      return;
    }
    // ---- 🔢 تحدي الحساب ----
    if (data.startsWith('ma:')) {
      await this.handleMathKey(cb, data.slice(3));
      return;
    }
    // ---- 🤝 منو يعرف الثاني أكثر؟ ----
    if (data.startsWith('wk')) {
      await this.handleWhoKnowsCb(cb, data);
      return;
    }
    // ---- 🚀 أمونغ أس ----
    if (data.startsWith('au:')) {
      await this.handleAmongUsCb(cb, data);
      return;
    }

    // ---- 🕵️ المافيا ----
    if (data.startsWith('mf:') || data.startsWith('mfn:')) {
      await this.handleMafiaCb(cb, data);
      return;
    }
    // ---- 🎭 منو برا السالفة؟ ----
    if (data.startsWith('ool:')) {
      await this.handleOOLCb(cb, data);
      return;
    }


    // Number chosen for a private clue (no-command flow) — this comes from the DM, not the game chat
    if (data.startsWith('setclue:')) {
      await this.handleClueNumberChoice(cb, parseInt(data.split(':')[1], 10));
      return;
    }
    if (data === 'setclue_cancel') {
      this.pendingClueWord.delete(String(userId));
      if (cb.message?.message_id) {
        await this.editMessageText(String(userId), cb.message.message_id, '❌ تم إلغاء التلميح. اكتب كلمة جديدة وقت ما يحين دورك.');
      }
      await this.answerCallbackQuery(cb.id, 'تم الإلغاء');
      return;
    }

    // ---- «هل تريد الانسحاب؟» — هذه الأزرار بالخاص، فاللعبة تنحدد بالمعرّف داخل الزر
    if (data.startsWith('leave:')) {
      const parts = data.split(':');
      const answer = parts[1];
      const targetChatId = parts.slice(2).join(':');
      const targetGame = this.games.get(targetChatId);

      if (!targetGame || targetGame.status !== 'lobby') {
        await this.answerCallbackQuery(cb.id, 'ما صار انسحاب — اللعبة انطلقت بالفعل.', true);
        if (cb.message?.message_id) {
          await this.editMessageText(
            String(userId),
            cb.message.message_id,
            'ℹ️ ما تقدر تنسحب هسه — اللعبة انطلقت بالفعل.'
          );
        }
        return;
      }

      if (answer !== 'yes') {
        if (cb.message?.message_id) {
          await this.editMessageText(
            String(userId),
            cb.message.message_id,
            `✅ تمام — إنت باقي على مقعدك.\n\n` +
              `🔁 وإذا تريد تبدّل، اضغط على أي مقعد فاضي بلوحة اللعبة:\n` +
              `▪️ ${this.freeSeatsText(targetGame)}`
          );
        }
        await this.answerCallbackQuery(cb.id, '✅ تمام، إنت باقي على مقعدك');
        return;
      }

      const left = CodenamesEngine.leaveGame(targetGame, userId);
      if (!left.success) {
        await this.answerCallbackQuery(cb.id, left.message, true);
        return;
      }

      this.games.set(targetChatId, left.game);
      await this.updateTelegramGameBoard(targetChatId, left.game);

      if (cb.message?.message_id) {
        await this.editMessageText(
          String(userId),
          cb.message.message_id,
          `🚪 تم انسحابك من اللعبة.\n\n` +
            `تقدر ترجع بأي وقت بالضغط على أي مقعد فاضي بلوحة اللعبة 👇`
        );
      }
      await this.answerCallbackQuery(cb.id, '🚪 تم الانسحاب');
      return;
    }

    let game = this.games.get(chatId);

    // أول دوسة على لوحة إنلاين؟ نربطها بمعرّفها حتى كل تعديل جاي يطل عليها بالضبط
    if (cb.inline_message_id && game && !(game as any).inlineMessageId) {
      (game as any).inlineMessageId = cb.inline_message_id;
      this.games.set(chatId, game);
    }

    // 🛡️ لوحة كود نيمز ضايعة (نظام نام أو لوحة قديمة)؟ نعيد بناء اللوبي بنفس الرسالة
    // بدل ما يوكل اللاعب «لا توجد لعبة» — ودوسة المقعد تكمل طبيعي عاللوبي الجديد.
    if (!game && data.startsWith('join:')) {
      const rebuilt = CodenamesEngine.createLobby(
        chatId,
        cb.message?.chat.title || 'المحادثة',
        'arabic_standard',
        this.customWords,
        String(cb.from.id)
      );
      if (cb.message?.message_id) rebuilt.messageId = cb.message.message_id;
      if (cb.inline_message_id) (rebuilt as any).inlineMessageId = cb.inline_message_id;
      this.games.set(chatId, rebuilt);
      game = rebuilt;
    }

    // If no game in this chat, notify (game:new can create one from scratch)
    if (!game && !data.startsWith('action:secret_map') && !data.startsWith('action:prompt_clue') && !data.startsWith('game:new')) {
      await this.answerCallbackQuery(cb.id, 'لا توجد لعبة نشطة في هذه المحادثة! ابدأ لعبة جديدة من الخاص بأمر /start.');
      return;
    }

    // 1. Join Team or Role: join:blue:operative, join:blue:spymaster, etc.
    if (data.startsWith('join:') && game) {
      const [, team, role] = data.split(':');

      // He pressed the SAME seat he already owns → offer to leave the game.
      const mine = game.players.find(p => String(p.id) === String(userId));
      if (mine && mine.team === team && mine.role === (role as PlayerRole)) {
        if (game.status !== 'lobby') {
          await this.answerCallbackQuery(cb.id, 'هذا مقعدك بالفعل — اللعبة انطلقت.', true);
          return;
        }

        const roleName = role === 'spymaster' ? 'جاسوس 🕵️' : 'عميل 👤';
        const teamName = team === 'blue' ? 'الأزرق 🔵' : 'الأحمر 🔴';
        const dm = await this.sendMessage(
          String(userId),
          `🚪 *إنت مسجّل بالفعل:* ${roleName} — فريق ${teamName}\n` +
            `فعلاً تريد تنسحب من لعبة «${this.mdSafe(game.chatTitle || 'اللعبة')}»؟\n\n` +
            `_إذا نسحبت، مقعدك يصير فاضي وواحد ثاني يقدر ياخذه._`,
          [
            [{ text: '🚪 نعم، انسحب', callback_data: `leave:yes:${chatId}` }],
            [{ text: '✅ لا، أبقى', callback_data: `leave:no:${chatId}` }]
          ]
        );

        await this.answerCallbackQuery(
          cb.id,
          dm?.ok
            ? '📩 أرسلتلك تأكيد الانسحاب بالخاص.'
            : '⚠️ افتح الخاص مع البوت واضغط Start حتى تقدر تنسحب.',
          !dm?.ok
        );
        return;
      }

      const result = CodenamesEngine.joinGame(game, {
        id: userId,
        name: userName,
        username: cb.from.username,
        team: team as any,
        role: role as PlayerRole
      });

      if (!result.success) {
        await this.answerCallbackQuery(
          cb.id,
          `${this.mdSafe(result.message)}\n\n${this.freeSeatsText(game)}`,
          true
        );
        return;
      }

      this.games.set(chatId, result.game);
      await this.updateTelegramGameBoard(chatId, result.game, cb.message?.message_id);

      let alertText = result.message;
      let showAlert = false;

      // If he was already in the lobby, this press MOVED him.
      if (mine) {
        const oldRole = mine.role === 'spymaster' ? 'جاسوس 🕵️' : 'عميل 👤';
        const oldTeam = mine.team === 'blue' ? 'الأزرق 🔵' : 'الأحمر 🔴';
        const newRole = role === 'spymaster' ? 'جاسوس 🕵️' : 'عميل 👤';
        const newTeam = team === 'blue' ? 'الأزرق 🔵' : 'الأحمر 🔴';
        alertText = `🔄 نقلناك من مقعدك القديم (${oldRole} — ${oldTeam}) إلى (${newRole} — ${newTeam})`;
        showAlert = true;
      }
      if (role === 'spymaster') {
        // No private messages on seat selection: request the clue/map explicitly from the game board.
        alertText += `\nالخريطة والتلميح متاحان من أزرار لوحة اللعبة عند طلبك.`;
      }
      await this.answerCallbackQuery(cb.id, alertText, showAlert);
      return;
    }

    // 2. Start game — one-shot: protect against double taps and webhook retries.
    if ((data === 'game:start' || data.startsWith('game:start:')) && game) {
      if (game.status !== 'lobby' || this.startingCodenamesGames.has(chatId)) {
        await this.answerCallbackQuery(cb.id, 'اللعبة بدأت بالفعل — ما راح أرسل رسائل ثانية.', true);
        return;
      }
      const fullLobby = this.lobbyIsFull(game);
      const isJoinedPlayer = game.players.some(p => String(p.id) === String(userId));
      let allowedStarter =
        !game.createdBy ||
        String(game.createdBy) === String(userId) ||
        this.isOwner(userId) ||
        (fullLobby && isJoinedPlayer);
      if (!allowedStarter) {
        const admins = await this.getChatAdministrators(chatId);
        if (admins.some(a => String(a?.user?.id || '') === String(userId))) {
          allowedStarter = true;
        }
      }
      if (!allowedStarter) {
        await this.answerCallbackQuery(cb.id, '⚠️ المشرف أو أحد اللاعبين بعد اكتمال العدد يقدر يبدأ اللعبة.', true);
        return;
      }

      const blueSpy = game.players.some(p => p.team === 'blue' && p.role === 'spymaster');
      const redSpy = game.players.some(p => p.team === 'red' && p.role === 'spymaster');
      if (game.players.length < 2) {
        await this.answerCallbackQuery(cb.id, '⚠️ لازم ينضم لاعبين على الأقل قبل البدء.', true);
        return;
      }
      if (!blueSpy || !redSpy) {
        await this.answerCallbackQuery(
          cb.id,
          '⚠️ كل فريق لازم يختار جاسوس (🕵️) قبل ما تبدأ اللعبة.',
          true
        );
        return;
      }

      this.startingCodenamesGames.add(chatId);
      try {
        const result = CodenamesEngine.startGame(game, this.customWords);
        if (!result.success) {
          await this.answerCallbackQuery(cb.id, result.message, true);
          return;
        }
        this.games.set(chatId, result.game);
        await this.answerCallbackQuery(cb.id, 'بدأت اللعبة! ما راح أرسل رسائل خاصة تلقائية.');
        await this.updateTelegramGameBoard(chatId, result.game, cb.message?.message_id);
      } finally {
        this.startingCodenamesGames.delete(chatId);
      }
      return;
    }

    // 3. New game / Rematch
    if (data === 'game:new' || data.startsWith('game:new:')) {
      if (game && game.status !== 'game_over' && game.createdBy && String(game.createdBy) !== String(userId)) {
        await this.answerCallbackQuery(cb.id, '⚠️ فقط المشرف صاحب اللعبة يقدر يبدأ جولة جديدة.', true);
        return;
      }
      const title = cb.message?.chat.title || 'المجموعة';
      const previousMessageId = game?.messageId || cb.message?.message_id;
      // لعبة جديدة = رسالة جديدة، والقديمة المنتهية تنحذف بعد ما تنزل الجديدة.
      const launched = await this.startNewGameLobby(chatId, title, game?.createdBy ?? userId);
      if (launched.messageId) {
        await this.retireFinishedBoard(chatId, previousMessageId);
      }
      await this.answerCallbackQuery(cb.id, 'تم بدء جولة جديدة! اختاروا الفرق 🔄');
      return;
    }

    // 4. Private clue prompt — only the current spymaster can request this message.
    if (data === 'action:prompt_clue' || data.startsWith('action:prompt_clue:')) {
      const player = game?.players.find(p => String(p.id) === String(userId));
      if (!game || game.status !== 'spymaster_turn' || !player || player.role !== 'spymaster' || player.team !== game.currentTurn) {
        await this.answerCallbackQuery(cb.id, 'هذا الزر للجاسوس الحالي فقط.', true);
        return;
      }
      const result = await this.promptSpymasterForClue(game);
      await this.answerCallbackQuery(
        cb.id,
        result === 'sent' ? 'طلب التلميح بالخاص انرسل.' : result === 'already' ? 'وصلك مربع التلميح لهذا الدور من قبل.' : 'افتح الخاص مع البوت واضغط Start، ثم اطلب التلميح مرة ثانية.',
        result === 'unavailable'
      );
      return;
    }

    // 5. View Secret Map (each spymaster sees only their own colored card)
    if (data === 'action:secret_map' || data.startsWith('action:secret_map:')) {
      if (!game || game.status === 'lobby') {
        await this.answerCallbackQuery(cb.id, 'اللعبة لم تبدأ بعد!', true);
        return;
      }

      const player = game.players.find(p => String(p.id) === String(userId));
      const isSpymaster = player?.role === 'spymaster';

      if (!isSpymaster && game.status !== 'game_over') {
        await this.answerCallbackQuery(
          cb.id,
          '⚠️ هذي الخريطة للجواسيس (🕵️) بس! إنت عليك تنتظر تلميح جاسوسك.',
          true
        );
        return;
      }

      const myTeam: Team = (player?.team as Team) || 'blue';
      const fullMap = CodenamesEngine.getSecretKeyVisual(game, myTeam);

      // The popup is limited to ~200 chars, so it only shows the compact color grid.
      const popup =
        `🗺️ خريطتك السرية — ${myTeam === 'red' ? 'أحمر 🔴' : 'أزرق 🔵'}\n` +
        `🔵 فريقك | 🔴 الخصم | ⚪ محايد | 💣 القاتل\n\n` +
        CodenamesEngine.getSecretKeyGrid(game);

      // الخريطة تُرسل فقط بعد ضغط الجاسوس للزر، وتُحدّث الرسالة نفسها عند تكرار الطلب.
      const mapText = `🕵️ *خريطتك السرية يا جاسوس* — إنت وحدك تشوفها:\n\n${fullMap}\n\n⚠️ _لا تشاركها مع أحد!_`;
      const priorMapMessageId = game.privateMapMessageIds?.[String(userId)];
      let dm = priorMapMessageId
        ? await this.editMessageText(String(userId), priorMapMessageId, mapText)
        : null;
      let delivered = Boolean(dm?.ok || String(dm?.description || '').includes('not modified'));
      if (!delivered) {
        dm = await this.sendMessage(String(userId), mapText);
        delivered = Boolean(dm?.ok);
        if (delivered && dm?.result?.message_id) {
          game.privateMapMessageIds = { ...(game.privateMapMessageIds || {}), [String(userId)]: Number(dm.result.message_id) };
          this.games.set(chatId, game);
        }
      }

      if (!delivered) {
        await this.answerCallbackQuery(
          cb.id,
          '⚠️ ما گدرت أرسللك الخريطة بالخاص.\n' +
            'افتح محادثة البوت بالخاص واضغط /start، وبعدين اضغط الزر مرة ثانية.',
          true
        );
        return;
      }

      const note = '\n\n📩 الخريطة الكاملة (بأسماء البطاقات) أرسلتها لك بالخاص.';
      const body = popup.length + note.length <= 200 ? popup + note : popup.slice(0, 200);
      await this.answerCallbackQuery(cb.id, body, true);
      return;
    }

    // 5. Show the full map after the game ended (nothing is secret anymore)
    if (data === 'game:show_all' || data.startsWith('game:show_all:')) {
      if (!game || game.status !== 'game_over') {
        await this.answerCallbackQuery(cb.id, '⚠️ هذا الزر يشتغل بس بعد نهاية اللعبة.', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, '📩 أرسلت الخريطة كاملة بالمحادثة.');
      await this.sendMessage(chatId, CodenamesEngine.getSecretKeyVisual(game));
      return;
    }

    // 6. Guess Card
    if (data.startsWith('guess:') && game) {
      const cardId = parseInt(data.split(':')[1] || '', 10);
      const card = game.cards.find(c => c.id === cardId);
      if (!card) {
        await this.answerCallbackQuery(cb.id, '⚠️ ما لكيت هاي الكلمة باللوحة.', true);
        return;
      }
      const player = game.players.find(p => String(p.id) === String(userId));
      const popupTeam: Team = player?.team || game.currentTurn;

      // نبين نوع البطاقة بالمربع المنبثق، من دون تغيير حالة اللعبة.
      if (game.status !== 'operative_turn') {
        await this.answerCallbackQuery(
          cb.id,
          this.codenamesCardPopup(card, popupTeam, '⏳ ليس دور التخمين الآن! بانتظار تلميح الجاسوس.'),
          true
        );
        return;
      }

      // Only a registered operative on the active team may reveal a card.
      if (!player) {
        await this.answerCallbackQuery(
          cb.id,
          this.codenamesCardPopup(card, popupTeam, '⛔ لازم تنضم للعبة وتختار مقعداً قبل التخمين.'),
          true
        );
        return;
      }
      if (player.role !== 'operative') {
        await this.answerCallbackQuery(
          cb.id,
          this.codenamesCardPopup(card, popupTeam, '⛔ أنت جاسوس، والتخمين على العملاء فقط.'),
          true
        );
        return;
      }
      if (player.team !== game.currentTurn) {
        const turnTeam = game.currentTurn === 'blue' ? 'الأزرق 🔵' : 'الأحمر 🔴';
        await this.answerCallbackQuery(
          cb.id,
          this.codenamesCardPopup(card, popupTeam, `⛔ مو دور فريقك — التخمين هسه لفريق ${turnTeam}.`),
          true
        );
        return;
      }

      // Guess card
      const result = CodenamesEngine.guessCard(game, cardId, userName, player.team);
      if (!result.success) {
        await this.answerCallbackQuery(cb.id, result.message, true);
        return;
      }

      this.games.set(chatId, result.game);
      let rewards: string | null = null;
      if (result.game.status === 'game_over') {
        rewards = this.recordFinishedGame(result.game);
      }
      const guessedCard = game.cards.find(c => c.id === cardId);
      await this.answerCallbackQuery(
        cb.id,
        guessedCard ? this.codenamesCardPopup(guessedCard, player.team, result.message) : result.message,
        true
      );
      await this.updateTelegramGameBoard(
        chatId,
        result.game,
        cb.message?.message_id,
        `${CodenamesEngine.nameTag(userName)} خمّن «${guessedCard?.word || ''}» — ${result.message}`
      );

      // 💵 جوائز المباراة (فلوس + مستوى) — الفائزون بس
      if (rewards) {
        await this.sendMessage(
          chatId,
          GG.toV2(await this.withBotFooter(rewards, true)),
          undefined,
          'MarkdownV2'
        );
      }

      // لا نرسل تلميهاً خاصاً تلقائياً؛ الجاسوس يطلبه بزر «اطلب مربع التلميح بالخاص».
      return;
    }

    // 7. Pass turn
    if ((data === 'action:pass' || data.startsWith('action:pass:')) && game) {
      if (game.status !== 'operative_turn') {
        await this.answerCallbackQuery(cb.id, 'لا يمكن إنهاء الدور الآن.', true);
        return;
      }

      const result = CodenamesEngine.passTurn(game, userName);
      this.games.set(chatId, result.game);

      await this.answerCallbackQuery(cb.id, 'تم إنهاء الدور والانتقال للفريق الآخر.');
      await this.updateTelegramGameBoard(
        chatId,
        result.game,
        cb.message?.message_id,
        `${CodenamesEngine.nameTag(userName)} أنهى الدور 🤝`
      );

      // الجاسوس الجديد يطلب التلميح بنفسه من زر اللوحة؛ لا نرسل رسالة تلقائية.
      return;
    }

    // Already revealed card clicked — repeat its known word and color in a clear popup.
    if (data.startsWith('info:revealed:') && game) {
      const cardId = parseInt(data.split(':')[2] || '', 10);
      const card = game.cards.find(c => c.id === cardId);
      if (card) {
        const player = game.players.find(p => String(p.id) === String(userId));
        const team: Team = player?.team || game.currentTurn;
        await this.answerCallbackQuery(
          cb.id,
          this.codenamesCardPopup(card, team, '✅ تم كشف هذه الكلمة مسبقاً.'),
          true
        );
      } else {
        await this.answerCallbackQuery(cb.id, 'تم كشف هذه الكلمة مسبقاً!');
      }
      return;
    }

    // Default acknowledge
    await this.answerCallbackQuery(cb.id, 'تم استقبال الإجراء');
  }

  /**
   * Start a new game lobby in a chat.
   * If a board message already exists in this chat, we EDIT it instead of sending a new one,
   * so the chat always has ONE single game message that keeps updating.
   * Returns the board message id (or null if it could not be sent).
   */
  private async startNewGameLobby(
    chatId: string,
    chatTitle: string,
    createdBy?: number | string,
    forcedGameId?: string,
    rounds?: number
  ): Promise<{ messageId: number | null; error?: string }> {
    // ── ✊✋✌️ حجرة ورقة مقص ──
    if (forcedGameId === 'rps') {
      const game = RPS.createGame(chatId, chatTitle, rounds ?? 5, String(createdBy ?? ''));
      this.rpsGames.set(chatId, game);
      const text = await this.withBotFooter(RPS.renderGame(game), true);
      const keyboard = withReplay(RPS.boardKeyboard(game), `rps ${game.totalRounds}`, game.status === 'game_over');

      const sent = await this.sendMessage(chatId, text, keyboard, 'MarkdownV2');
      const msgId = sent?.result?.message_id;
      if (msgId) {
        game.messageId = msgId;
        this.rpsGames.set(chatId, game);
        return { messageId: msgId };
      }
      const reason = sent?.description || 'ما وصل رد من تلجرام';
      console.error('startRPSLobby failed for', chatId, reason);
      return { messageId: null, error: reason };
    }

    const existing = this.games.get(chatId);
    const game = CodenamesEngine.createLobby(
      chatId,
      chatTitle,
      existing?.wordPack || 'arabic_standard',
      this.customWords,
      createdBy ?? existing?.createdBy
    );
    this.games.set(chatId, game);

    const text = GG.toV2(await this.withBotFooter(CodenamesEngine.getTelegramMessageText(game), true));
    const keyboard = await this.buildKeyboard(game);

    const sent = await this.sendMessage(chatId, text, keyboard, 'MarkdownV2');
    const msgId = sent?.result?.message_id;
    if (msgId) {
      game.messageId = msgId;
      this.games.set(chatId, game);
      return { messageId: msgId };
    }

    const reason = sent?.description || 'ما وصل رد من تلجرام';
    console.error('startNewGameLobby failed for', chatId, reason);
    return { messageId: null, error: reason };
  }

  /**
   * Make sure the bot's own username is known (needed for t.me deep links).
   * In the webhook/Worker flow getMe() is never called by itself, so we do it
   * lazily here and cache the result.
   */
  public async ensureBotInfo(): Promise<void> {
    if (this.botInfo?.username) return;
    if (!this.token) return;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/getMe`);
      const data: any = await res.json();
      if (data?.ok) this.botInfo = data.result;
      else console.error('getMe failed:', data?.description);
    } catch (e) {
      console.error('getMe error:', e);
    }
  }

  /** The bot's @username, fetching it if we don't know it yet. */
  public async getBotUsername(): Promise<string | undefined> {
    await this.ensureBotInfo();
    return this.botInfo?.username;
  }

  /** Caption attribution for sent songs, rendered by Telegram as a quote. */
  private async getSongBotQuote(): Promise<{ caption: string; caption_entities: Array<{ type: 'blockquote'; offset: number; length: number }> } | null> {
    const username = await this.getBotUsername();
    if (!username) return null;
    const caption = `@${username}`;
    return {
      caption,
      caption_entities: [{ type: 'blockquote', offset: 0, length: caption.length }]
    };
  }

  /**
   * Every game message ends with the bot's username, so anyone who still has
   * not started the bot can tap it and press Start (and save it if he wants).
   */
  private async withBotFooter(text: string, v2: boolean = false): Promise<string> {
    const botUser = await this.getBotUsername();
    if (!botUser) return text;
    // بصيغة MarkdownV2 (لوحات الألعاب الجماعية) لازم نهرّب الشرطة السفلية باليوزرنيم
    const shown = v2 ? botUser.replace(/_/g, '\\_') : botUser;
    return text + `\n━━━━━━━━━━━━━━━━━━━\n` + `🤖 *البوت:* @${shown}`;
  }

  /**
   * Board keyboard + an extra button that opens the bot's private chat.
   * Captains MUST do this once, otherwise Telegram blocks the bot from
   * messaging them (the secret map / clue prompt can't be delivered).
   */
  private async buildKeyboard(game: CodenamesGame): Promise<any[][]> {
    this.rememberInlineGame(game, 'cn');
    const keyboard = CodenamesEngine.getTelegramInlineKeyboard(game);
    const botUser = await this.getBotUsername();
    if (botUser) {
      keyboard.push([{
        text: game.status === 'lobby' ? '🕵️ الجواسيس: افتحوا الخاص مع البوت' : '🕵️ افتح الخاص لطلب تلميحك السري',
        url: `https://t.me/${botUser}?start=spy`
      }]);
    }
    return withReplay(keyboard, 'cn', game.status === 'game_over');
  }

  /**
   * Can the bot start a private conversation with this user?
   * Telegram forbids bots from writing first, so we probe with sendChatAction.
   */
  private async canReachPrivate(userId: string): Promise<boolean> {
    if (!this.token) return false;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendChatAction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: userId, action: 'typing' })
      });
      const data: any = await res.json();
      return Boolean(data?.ok);
    } catch (e) {
      return false;
    }
  }

  /** تأكيد واحد بعد أن يفتح الجاسوس الخاص بنفسه؛ لا نرسل خرائط أو تنبيهات تلقائية. */
  private async handleSpymasterReady(chatId: string, sender?: TelegramUser) {
    if (!sender) return;
    await this.sendMessage(
      chatId,
      `✅ تم فتح الخاص مع البوت.\n` +
        `ارجع للمباراة واضغط زر «🎨 بطاقاتي الملوّنة» للخريطة، أو «✍️ اطلب مربع التلميح بالخاص» عندما يحين دورك.\n` +
        `ما راح توصلك رسائل كود نيمز تلقائياً.`
    );
  }

  private async handleRandomMatchQueue(cb: TelegramCallbackQuery, gameId: string, cancel: boolean) {
    const userId = String(cb.from.id);
    const gameCard = findBotGame(gameId);
    if (!gameCard?.randomMatch) {
      await this.answerCallbackQuery(cb.id, 'المطابقة العشوائية غير متاحة لهذه اللعبة حالياً.', true);
      return;
    }
    if (cb.message?.chat.type !== 'private' || String(cb.message.chat.id) !== userId) {
      await this.answerCallbackQuery(cb.id, 'افتح صفحة اللعبة بالخاص مع البوت حتى تدخل طابور المطابقة.', true);
      return;
    }

    const keyboard = [[{ text: '✖️ إلغاء البحث', callback_data: `hub:matchcancel:${gameId}` }]];
    const queue = (this.randomMatchQueues.get(gameId) || []).filter(entry => Date.now() - entry.queuedAt < 10 * 60 * 1000);
    if (cancel) {
      const remaining = queue.filter(entry => entry.userId !== userId);
      if (remaining.length) this.randomMatchQueues.set(gameId, remaining);
      else this.randomMatchQueues.delete(gameId);
      await this.answerCallbackQuery(cb.id, 'تم إلغاء البحث عن لاعب.');
      await this.sendMessage(userId, `تم إلغاء البحث عن خصم عشوائي في ${gameCard.title}.`);
      return;
    }

    if (queue.some(entry => entry.userId === userId)) {
      this.randomMatchQueues.set(gameId, queue);
      await this.answerCallbackQuery(cb.id, 'أنت موجود بالطابور بالفعل.');
      await this.sendMessage(userId, `🎲 بعدنا نبحث لك عن لاعب في *${this.mdSafe(gameCard.title)}*.`, keyboard);
      return;
    }

    const opponentIndex = queue.findIndex(entry => entry.userId !== userId);
    if (opponentIndex < 0) {
      queue.push({
        userId,
        name: `${cb.from.first_name || 'لاعب'}${cb.from.last_name ? ` ${cb.from.last_name}` : ''}`,
        queuedAt: Date.now()
      });
      this.randomMatchQueues.set(gameId, queue);
      await this.answerCallbackQuery(cb.id, 'دخلت طابور البحث عن لاعب 🎲');
      await this.sendMessage(userId, `🎲 دخلت طابور *${this.mdSafe(gameCard.title)}*. راح نبدأ أول ما ينضم لاعب ثاني؛ تگدر تلغي البحث بأي وقت.`, keyboard);
      return;
    }

    const [opponent] = queue.splice(opponentIndex, 1);
    if (queue.length) this.randomMatchQueues.set(gameId, queue);
    else this.randomMatchQueues.delete(gameId);
    const currentName = `${cb.from.first_name || 'لاعب'}${cb.from.last_name ? ` ${cb.from.last_name}` : ''}`;
    const roomId = `rnd_${gameId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const players = [
      { userId: opponent.userId, name: opponent.name },
      { userId, name: currentName }
    ];
    await this.answerCallbackQuery(cb.id, '🎉 لگينا لاعب — جاي أبدأ المباراة!');
    try {
      await this.startRandomMatchGame(gameId, roomId, players);
    } catch (error) {
      const note = 'تعذر بدء المباراة هالمرة. ارجع لصفحة اللعبة وحاول تدخل الطابور من جديد.';
      for (const player of players) await this.sendMessage(player.userId, note);
      console.error('[Random matchmaking] Could not start game:', gameId, error);
    }
  }

  private async startRandomMatchGame(
    gameId: string,
    roomId: string,
    players: Array<{ userId: string; name: string }>
  ) {
    if (gameId === 'rps') {
      const game = RPS.createGame(roomId, 'مطابقة عشوائية', 5);
      game.privateMatch = true;
      game.players = players.map(player => ({ id: player.userId, name: player.name, score: 0, dmChatId: player.userId }));
      const started = RPS.start(game);
      this.rpsGames.set(roomId, started);
      await this.paintRPSBoard(started);
      return;
    }

    if (gameId === 'chess') {
      const game = CH.createChessLobby(roomId, 'مطابقة عشوائية');
      game.privateMatch = true;
      for (const player of players) CH.chessJoin(game, player.userId, player.name);
      CH.chessStart(game);
      this.chessGames.set(roomId, game);
      await this.paintChessBoard(game);
      return;
    }

    if (gameId === 'guess_elimination') {
      const game = GE.createGuessGame(roomId, 'مطابقة عشوائية', 'mixed');
      game.privateMatch = true;
      for (const entry of players) {
        GE.guessJoin(game, entry.userId, entry.name);
        const player = game.players.find(item => item.id === entry.userId);
        if (player) {
          player.dmReady = true;
          player.dmChatId = entry.userId;
        }
      }
      GE.guessStart(game);
      this.guessEliminationGames.set(roomId, game);
      for (const player of game.players) {
        const opponent = game.players.find(entry => entry.id !== player.id);
        await this.sendMessage(player.dmChatId || player.id, `🎉 لقيتلك خصم عشوائي: ${opponent?.name || 'لاعب'}. نبدأ خمن واستبعد الآن.`);
        await this.sendGuessSecretPicker(game, player);
      }
      return;
    }

    if (gameId === 'truth_lie_duo') {
      const game = STORY.createStoryGame(roomId, 'مطابقة عشوائية', 'duo');
      game.privateMatch = true;
      for (const entry of players) {
        STORY.storyJoin(game, entry.userId, entry.name);
        const player = game.players.find(item => item.id === entry.userId);
        if (player) {
          player.dmReady = true;
          player.dmChatId = entry.userId;
        }
      }
      STORY.storyStart(game);
      this.storyGames.set(roomId, game);
      for (const player of game.players) {
        const opponent = game.players.find(entry => entry.id !== player.id);
        await this.sendMessage(player.dmChatId || player.id, `🎉 لقيتلك خصم عشوائي: ${opponent?.name || 'لاعب'}. هسه اكتب موقفك الحقيقي أولاً.`);
        const prompt = STORY.storyNextPrompt(game, player.id);
        if (prompt) await this.sendMessage(player.dmChatId || player.id, prompt.text);
      }
      return;
    }

    if (gameId === 'who_knows') {
      const game = WK.createWKGame(roomId, 'مطابقة عشوائية');
      game.privateMatch = true;
      for (const entry of players) {
        WK.wkJoin(game, entry.userId, entry.name);
        const player = game.players.find(item => item.id === entry.userId);
        if (player) player.dmReady = true;
      }
      this.wkGames.set(roomId, game);
      const result = await this.startWhoKnowsGame(game);
      if (!result.started) throw new Error(result.missingNames.join(', '));
      return;
    }

    const gameCard = findBotGame(gameId);
    const quizKindRaw = gameId === 'guess_song' ? 'song_ar' : gameCard?.inline?.startsWith('gq ') ? gameCard.inline.slice(3).trim() : '';
    if ((Object.keys(GG.QUIZ_KINDS) as GG.QuizKind[]).includes(quizKindRaw as GG.QuizKind)) {
      const game = GG.createQuiz(roomId, 'مطابقة عشوائية', quizKindRaw as GG.QuizKind);
      game.privateMatch = true;
      for (const entry of players) GG.quizJoin(game, entry.userId, entry.name);
      const started = GG.quizStart(game);
      if (!started.ok) throw new Error(started.msg);
      this.gqGames.set(roomId, game);
      await this.paintQuiz(game);
      this.scheduleLocalQuizTimer();
      return;
    }

    throw new Error(`Unsupported random-match game: ${gameId}`);
  }

  private async handleMeasurementCallback(cb: TelegramCallbackQuery, data: string) {
    const key = cb.inline_message_id ? `inline:${cb.inline_message_id}` :
      cb.message ? `chat:${cb.message.chat.id}:${cb.message.message_id}` : '';
    if (!key) {
      await this.answerCallbackQuery(cb.id, 'ما گدرت أحدد رسالة اللعبة.', true);
      return;
    }
    const parts = data.split(':');
    const action = parts[1];
    const userId = String(cb.from.id);
    const edit = (text: string, keyboard: any[][], parseMode = 'Markdown') => cb.inline_message_id
      ? this.editInlineMessageText(cb.inline_message_id, text, keyboard, parseMode)
      : this.editMessageText(String(cb.message!.chat.id), cb.message!.message_id, text, keyboard, parseMode);
    let game = this.measurementGames.get(key);

    if (action === 'accept' || action === 'reject') {
      const kind = parts[2] || '';
      const hostId = parts[3] || '';
      if (!Measure.isMeasurementKind(kind) || !/^\d+$/.test(hostId)) {
        await this.answerCallbackQuery(cb.id, 'الدعوة غير صالحة.', true);
        return;
      }
      if (game) {
        await this.answerCallbackQuery(cb.id, 'هاي الدعوة تم الرد عليها.', true);
        return;
      }
      if (userId === hostId) {
        await this.answerCallbackQuery(cb.id, 'لازم لاعب ثاني يقبل أو يرفض الدعوة.', true);
        return;
      }
      game = {
        kind, hostId, guestId: userId,
        hostName: this.users.get(hostId)?.name || 'الناشر',
        guestName: [cb.from.first_name, cb.from.last_name].filter(Boolean).join(' ') || 'اللاعب الثاني',
        status: action === 'accept' ? 'playing' : 'rejected',
        cells: Array(Measure.MEASUREMENT_GRID_SIZE).fill(null), updatedAt: Date.now()
      };
      this.measurementGames.set(key, game);
      while (this.measurementGames.size > 200) {
        const oldest = this.measurementGames.keys().next().value;
        if (oldest === undefined) break;
        this.measurementGames.delete(oldest);
      }
      const text = action === 'accept'
        ? Measure.renderMeasurementBoard(game)
        : Measure.renderMeasurementRejection(game);
      const result = await edit(text, action === 'accept' ? Measure.measurementKeyboard(game) : [], 'HTML');
      if (!result?.ok) {
        if (this.measurementGames.get(key) === game) this.measurementGames.delete(key);
        await this.answerCallbackQuery(cb.id, 'ما گدرت أفتح اللعبة، حاول مرة ثانية.', true);
      } else {
        await this.answerCallbackQuery(cb.id, action === 'accept' ? 'تم قبول الدعوة' : 'تم رفض الدعوة');
      }
      return;
    }

    if (action === 'pick') {
      const index = Number(parts[2]);
      if (!game || game.status !== 'playing') {
        await this.answerCallbackQuery(cb.id, 'اللعبة مو متاحة هسه، انشر دعوة جديدة.', true);
        return;
      }
      if (userId !== game.hostId && userId !== game.guestId) {
        await this.answerCallbackQuery(cb.id, 'المربعات للاعبين اللي قبلوا الدعوة فقط.', true);
        return;
      }
      if (!/^\d+$/.test(parts[2] || '') || !Number.isInteger(index) || index < 0 || index >= Math.min(game.cells.length, Measure.MEASUREMENT_GRID_SIZE)) {
        await this.answerCallbackQuery(cb.id, 'المربع غير صالح.', true);
        return;
      }
      // Finish before awaiting Telegram so simultaneous taps cannot change the result.
      game.hostName ||= this.users.get(game.hostId)?.name || 'الناشر';
      game.guestName ||= this.users.get(game.guestId || '')?.name || (userId === game.guestId
        ? [cb.from.first_name, cb.from.last_name].filter(Boolean).join(' ')
        : '') || 'اللاعب الثاني';
      game.result = Array.from({ length: Measure.MEASUREMENT_META[game.kind].mode === 'shared' ? 1 : 2 }, () => Measure.randomMeasurement());
      game.comments = randomMeasurementComments(game.kind, game.result);
      game.status = 'finished';
      game.updatedAt = Date.now();
      const result = await edit(Measure.renderMeasurementResult(game), withReplay([], `measure ${game.kind}`, game.status === 'finished'), 'HTML');
      if (!result?.ok) {
        game.status = 'playing';
        delete game.result;
        delete game.comments;
        await this.answerCallbackQuery(cb.id, 'ما گدرت أفتح المربع، حاول مرة ثانية.', true);
      } else {
        this.rememberInlineGame({ status: 'finished', players: [
          { id: game.hostId, name: game.hostName || 'الناشر' },
          ...(game.guestId ? [{ id: game.guestId, name: game.guestName || 'لاعب' }] : [])
        ] }, `measure ${game.kind}`);
        await this.answerCallbackQuery(cb.id, '');
      }
      return;
    }
    await this.answerCallbackQuery(cb.id, 'الزر غير صالح.', true);
  }

  private async handleGamesMenu(cb: TelegramCallbackQuery, section: string) {
    const chatId = String(cb.message?.chat.id || cb.from.id);
    const messageId = cb.message?.message_id;

    const privateOwner = cb.message?.chat.type === 'private' && String(cb.message.chat.id) === String(cb.from.id);
    const favoriteSection = /^(?:favorites|favcatalog|favgroup|favdetail|favadd|favdel)(?::|$)/.test(section);
    if (favoriteSection && !privateOwner) {
      await this.answerCallbackQuery(cb.id, 'المفضلة الشخصية متاحة بالخاص فقط.', true); return;
    }
    const favoriteAction = /^(favadd|favdel):([a-z0-9_]+)$/.exec(section);
    if (favoriteAction) {
      const entry = findFavorite(favoriteAction[2]);
      if (!entry) { await this.answerCallbackQuery(cb.id, 'ما لكيت هاي اللعبة.', true); return; }
      // Serialize mutations and persist before reporting success. Replayed add/remove
      // callbacks are idempotent rather than toggling unexpectedly.
      const operation = this.favoriteSaveQueue.then(async () => {
        const rec = this.ensureUser(cb.from.id, cb.from.first_name, cb.from.username);
        const previous = rec.favoriteGames;
        const current = Array.isArray(previous) ? previous.filter(key => typeof key === 'string' && /^[a-z0-9_]{1,48}$/.test(key)) : [];
        rec.favoriteGames = favoriteAction[1] === 'favadd'
          ? [...new Set([...current, entry.key])]
          : current.filter(key => key !== entry.key);
        try { if (this.reminderPersist) await this.reminderPersist(); }
        catch (error) { rec.favoriteGames = previous; throw error; }
      });
      this.favoriteSaveQueue = operation.catch(() => {});
      try { await operation; } catch {
        await this.answerCallbackQuery(cb.id, 'ما گدرت أحفظ المفضلة، حاول مرة ثانية.', true); return;
      }
      const rec = this.users.get(String(cb.from.id));
      const view = await this.buildGamesMenu(`favdetail:${entry.key}`, rec);
      const text = await this.withBotFooter(view.text);
      if (messageId) await this.editMessageText(chatId, messageId, text, view.keyboard);
      else await this.sendMessage(chatId, text, view.keyboard);
      await this.answerCallbackQuery(cb.id, favoriteAction[1] === 'favadd' ? 'انضافت للمفضلة ⭐' : 'انشالت من المفضلة'); return;
    }

    const randomMatchAction = section.match(/^(match|matchcancel):([a-z_]+)$/);
    if (randomMatchAction) {
      await this.handleRandomMatchQueue(cb, randomMatchAction[2], randomMatchAction[1] === 'matchcancel');
      return;
    }

    if (section === 'soon') {
      await this.answerCallbackQuery(cb.id, '🔜 هاي اللعبة جاية قريب!');
      return;
    }

    const chessBotEloMatch = section.match(/^bot:chess:(\d+)$/);
    if (section === 'bot:rps' || section === 'bot:chess' || chessBotEloMatch) {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'اللعب ضد البوت متاح بالخاص فقط 🤖', true);
        return;
      }
      if (section === 'bot:rps') {
        const active = this.rpsGames.get(chatId);
        if (active && active.status !== 'game_over') {
          await this.answerCallbackQuery(cb.id, 'عندك مباراة حجرة ورقة مقص جارية؛ خلصها أولاً.', true);
          return;
        }
        const game = RPS.createBotGame(chatId, 'مباراة خاصة', 5, String(cb.from.id), cb.from.first_name || 'لاعب');
        this.rpsGames.set(chatId, game);
        await this.answerCallbackQuery(cb.id, 'بدأت مباراة من 5 جولات ضد البوت 🤖');
        await this.paintRPSBoard(game);
        return;
      }

      if (section === 'bot:chess') {
        const text =
          '♟️ *اختار قوة البوت بالشطرنج*\n' +
          '━━━━━━━━━━━━━━━━━━━\n' +
          'اختار تصنيف Elo تقريبي من السهل إلى القوي جداً. كلما ارتفع التصنيف صار البوت يبحث عن حركات أقوى.';
        const keyboard: any[][] = [];
        for (let i = 0; i < CH.CHESS_BOT_ELO_LEVELS.length; i += 2) {
          const first = CH.CHESS_BOT_ELO_LEVELS[i];
          const second = CH.CHESS_BOT_ELO_LEVELS[i + 1];
          const row: any[] = [{ text: `${first.elo} Elo · ${first.label}`, callback_data: `hub:bot:chess:${first.elo}` }];
          if (second) row.push({ text: `${second.elo} Elo · ${second.label}`, callback_data: `hub:bot:chess:${second.elo}` });
          keyboard.push(row);
        }
        keyboard.push([{ text: '🔙 رجوع للشطرنج', callback_data: 'hub:g:chess' }]);
        // النص يستخدم Markdown التقليدي؛ MarkdownV2 كان يرفض النقطة غير المهربة
        // في الوصف، فيفشل تحديث الرسالة قبل عرض أزرار مستويات Elo.
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard, 'Markdown');
        else await this.sendMessage(chatId, text, keyboard, 'Markdown');
        await this.answerCallbackQuery(cb.id, 'اختار المستوى اللي يناسبك 👇');
        return;
      }

      const selectedElo = CH.normalizeChessBotElo(Number(chessBotEloMatch?.[1]));
      if (String(selectedElo) !== chessBotEloMatch?.[1]) {
        await this.answerCallbackQuery(cb.id, 'المستوى غير صالح؛ اختار واحداً من القائمة.', true);
        return;
      }
      const active = this.chessGames.get(chatId);
      if (active?.status === 'playing' && active.botOpponent && active.botElo === selectedElo &&
          active.players.some(p => !p.isBot && p.id === String(cb.from.id))) {
        await this.answerCallbackQuery(cb.id, `رجعتلك مباراة Elo ${selectedElo} المحفوظة 🤖`);
        await this.paintChessBoard(active);
        return;
      }
      if (active) this.chessGames.delete(chatId);
      const game = CH.createChessBotGame(chatId, String(cb.from.id), cb.from.first_name || 'لاعب', selectedElo);
      this.chessGames.set(chatId, game);
      await this.answerCallbackQuery(cb.id, `بدأت مباراة ضد البوت — Elo ${selectedElo}. أنت الأبيض وتبدأ أولاً 🤖`);
      await this.paintChessBoard(game);
      return;
    }

    // لا نفتح منتقي القنوات بدون اختيار لعبة؛ وإلا قد تُفهم القناة على أنها طلب Codenames.
    if (section === 'channel') {
      await this.answerCallbackQuery(cb.id, 'اختار لعبة أولاً من القائمة حتى ما تننشر لعبة بالغلط.', true);
      return;
    }

    // حجرة ورقة مقص: اختار عدد الروندات → يحذف الرسالة ويطلع اختيار القناة
    if (section.startsWith('rpschan:')) {
      const r = parseInt(section.split(':')[1] || '5', 10);
      const rounds = [5, 10, 15].includes(r) ? r : 5;
      await this.answerCallbackQuery(cb.id);
      if (this.pendingChannelGame) {
        this.pendingChannelGame.set(String(cb.from.id), { gameId: 'rps', rounds, at: Date.now() });
      }
      if (messageId) {
        await this.deleteMessage(chatId, messageId);
      }
      await this.sendChannelKeyboard(chatId);
      return;
    }

    // ─────────────── 📢 نشر الألعاب على القنوات ───────────────

    // زر «🎮 العب بالقناة» من صفحة اللعبة (يشتغل لكل لعبة)
    if (section.startsWith('chpick:')) {
      const gameId = section.slice(7);
      const game = findBotGame(gameId);
      if (!game) {
        await this.answerCallbackQuery(cb.id, '⚠️ اللعبة غير معروفة.', true);
        return;
      }

      // ألعاب الخاص تنلعب هنا مع البوت بس — ما تننشر بقناة
      if (!game.channel) {
        await this.renderPrivateOnly(cb, game);
        return;
      }

      // حجرة ورقة مقص: أول نختار كم راوند، وبعدين منتقي القنوات
      if (gameId === 'rps') {
        await this.renderRoundsPicker(cb, game);
        return;
      }

      // اختار اللعبة قبل فتح منتقي القنوات حتى ما ينزل البوت كود نيمز كخيار افتراضي.
      this.pendingChannelGame.set(String(cb.from.id), { gameId, at: Date.now() });
      await this.answerCallbackQuery(cb.id);
      await this.sendChannelKeyboard(chatId);
      return;
    }

    // بعد اختيار الروندات (حجرة ورقة) → منتقي تليجرام الرسمي
    if (section.startsWith('chshare:')) {
      const parts = section.slice(8).split(':');
      const gameId = parts[0];
      const rounds = parseInt(parts[1] || '0', 10) || undefined;
      this.pendingChannelGame.set(String(cb.from.id), { gameId, rounds, at: Date.now() });
      await this.answerCallbackQuery(cb.id);
      await this.sendChannelKeyboard(chatId);
      return;
    }

    const view = await this.buildGamesMenu(
      section,
      privateOwner ? this.ensureUser(cb.from.id, cb.from.first_name, cb.from.username) : undefined
    );
    const text = await this.withBotFooter(view.text);
    if (messageId) {
      await this.editMessageText(chatId, messageId, text, view.keyboard);
    } else {
      await this.sendMessage(chatId, text, view.keyboard);
    }
    await this.answerCallbackQuery(cb.id, '');
  }

  // ---------------------------------------------------------------------
  // 📢 القنوات: نشر الألعاب عناوينها (من صفحة اللعبة)
  // ---------------------------------------------------------------------

  /** يعدّل رسالة القائمة الحالية — ولو ما كدر يرسل رسالة جديدة */
  private async paintMenuView(cb: TelegramCallbackQuery, view: { text: string; keyboard: any[][] }) {
    const chatId = String(cb.message?.chat.id || cb.from.id);
    const messageId = cb.message?.message_id;
    if (messageId) {
      const res = await this.editMessageText(chatId, messageId, view.text, view.keyboard);
      if (res?.ok || String(res?.description || '').includes('not modified')) {
        await this.answerCallbackQuery(cb.id, '');
        return;
      }
    }
    await this.sendMessage(chatId, view.text, view.keyboard);
    await this.answerCallbackQuery(cb.id, '');
  }

  /** حجرة ورقة مقص: شاشة اختيار الروندات قبل منتقي القنوات */
  private async renderRoundsPicker(cb: TelegramCallbackQuery, game: BotGameCard) {
    await this.paintMenuView(cb, {
      text:
        `${game.emoji} *${game.title}*\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `🎯 اختار عدد الجولات للمباراة:`,
        keyboard: [
          [inlineDestinationButton('🎮 العب — 5 جولات', 'rps 5', true)],
          [inlineDestinationButton('🎮 العب — 10 جولات', 'rps 10', true)],
          [inlineDestinationButton('🎮 العب — 15 جولة', 'rps 15', true)],
          [{ text: '🔙 رجوع', callback_data: 'hub:g:rps' }]
        ]
    });
  }

  /** ألعاب الخاص: تشتغل مع البوت — نعلم المستخدم ونعطيه زر البدء */
  private async renderPrivateOnly(cb: TelegramCallbackQuery, game: BotGameCard) {
    const keyboard: any[][] = [];
    if (game.play) {
      keyboard.push([{ text: game.play.label, callback_data: game.play.data }]);
    }
    keyboard.push([{ text: '🔙 رجوع', callback_data: `hub:g:${game.id}` }]);
    await this.paintMenuView(cb, {
      text:
        `${game.emoji} *${game.title}*\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `💬 هاللعبة *خاصة*: تنلعبها هنا مع البوت — ما تننشر بقناة.\n\n` +
        `👇 اضغط زر اللعب حتى تبدأ هسه:`,
      keyboard
    });
  }

  /**
   * نشر لعبة (كود نيمز / حجرة ورقة) على قناة:
   * ينضّف لوحاتها القديمة، يرسل اللوحة الجديدة، ويرجّع رسالة نجاح/فشل للمستخدم.
   */
  private async deployGameToChannel(
    channelId: string,
    title: string,
    byUser?: string | number,
    gameId?: string,
    rounds?: number
  ): Promise<{ ok: boolean; text: string }> {
    if (gameId !== 'rps' && gameId !== 'codenames') {
      return {
        ok: false,
        text: '⚠️ ما اخترت لعبة صالحة للنشر؛ ما نزلت أي لعبة. ارجع للقائمة واختار اللعبة المطلوبة أولاً.'
      };
    }

    // نبقي اللوحات السابقة موجودة بالقناة وما نحذفها أبداً — نبدأ لعبة جديدة بأسفلها فقط
    if (gameId === 'rps') {
      this.rpsGames.delete(channelId);
    } else {
      const existing = this.games.get(channelId);
      if (existing && existing.status === 'lobby') {
        this.games.delete(channelId);
      }
    }

    // لا نعيد إرسال الرسالة تلقائياً عند نتيجة غامضة من Telegram؛ قد يكون الإرسال الأول وصل فعلاً.
    const result = await this.startNewGameLobby(channelId, title, byUser, gameId, rounds);

    if (result.messageId) {
      const text =
        gameId === 'rps'
          ? `✅ نزّلت *حجرة ورقة مقص* بقناتك «${this.mdSafe(title)}».\n` +
            `روح للقناة — اللاعبين يضغطون (انضم) وبعدها تضغط (🚀 ابدأ).`
          : `✅ نزّلت *كود نيمز* بقناتك «${this.mdSafe(title)}».\n` +
            `روح للقناة — الأعضاء ينضمون للفرق 🔵🔴 وإنت المشرف تضغط (ابدأ اللعبة 🚀).`;
      return { ok: true, text };
    }
    return {
      ok: false,
      text:
        `⚠️ ما گدرت أنزل اللعبة بقناة «${this.mdSafe(title)}».\n` +
        `*السبب:* ${this.mdSafe(String(result.error || 'غير معروف'))}\n\n` +
        `تأكد إن البوت *مشرف (Admin)* بالقناة وبعدين جرّب مرة ثانية.`
    };
  }

  // ---------------------------------------------------------------------
  // 🚀 «العب بالقناة» عبر الإنلاين: ضغطة وحدة → منتقي التحويل الرسمي →
  // الرسالة تنزل بالقناة وتحوّل نفسها للوبي تلقائياً (بلا رسايل ولا بوكس)
  // ---------------------------------------------------------------------

  /** بطاقة النشر لكل لعبة (العنوان والوصف والنص اللي ينزل بالقناة لحظة الإرسال) */
  private inlineDeployCard(
    gameId: string,
    rounds?: number,
    deployerId?: string
  ): { title: string; desc: string; text: string; keyboard: any[][] } {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    const uid = deployerId ? `|${deployerId}` : '';
    if (gameId === 'rps') {
      const r = rounds || 5;
      const hidden = encodeHiddenTag(`rps:${r}${uid}`);
      return {
        title: `✊✋✌️ حجرة ورقة مقص (${r} راوندات)`,
        desc: 'اضغط لإرسال اللعبة مباشرة للقناة',
        text: `✊✋✌️ *حجرة ورقة مقص* (${r} راوندات)${hidden}\n${SEP}\n👥 *اللاعبون:* بانتظار الانضمام`,
        keyboard: [[{ text: 'انضم', callback_data: `rpsb:join:${r}:${inlinePublisherTarget(deployerId)}` }]]
      };
    }
    const hidden = encodeHiddenTag(`cn${uid}`);
    return {
      title: '🕵️ كود نيمز',
      desc: 'اضغط لإرسال اللعبة مباشرة للقناة',
      text:
        `🕵️‍♂️ *كود نيمز* 🕵️‍♀️${hidden}\n` +
        `${SEP}\n` +
        `👥 *المنضمون:* بانتظار اختيار الفرق`,
      keyboard: [
        [{ text: 'انضم', callback_data: 'join:auto:auto' }],
        [
          { text: '⬜ عميل أزرق 🔵', callback_data: 'join:blue:operative' },
          { text: '⬜ عميل أحمر 🔴', callback_data: 'join:red:operative' }
        ],
        [
          { text: '⬜ جاسوس أزرق 🕵️', callback_data: 'join:blue:spymaster' },
          { text: '⬜ جاسوس أحمر 🕵️', callback_data: 'join:red:spymaster' }
        ]
      ]
    };
  }

  /** بطاقة بطولة إقصائية (8 / 16 / 32) نظيفة 100٪ بدون أي كود ظاهر */
  private trnCard(rawDiscipline: string, rawCap: string | number, deployerId?: string): any {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    const uid = deployerId ? `|${deployerId}` : '';
    const canonicalDiscipline = rawDiscipline === 'creature' ? 'animals' : rawDiscipline;
    const discipline: TRN.TournamentDiscipline = TRN.isValidDiscipline(canonicalDiscipline)
      ? canonicalDiscipline
      : 'general';
    const capacity = TRN.parseCapacity(rawCap);
    const meta = TRN.getDisciplineMeta(discipline);
    const arCap = String(capacity);
    const hidden = encodeHiddenTag(`trn:${discipline}:${capacity}${uid}`);
    return {
      type: 'article',
      id: `trn:${discipline}:${capacity}`,
      title: `🏆 دوري الـ ${arCap} لاعباً — ${meta.emoji} ${meta.title}`,
      description: `اضغط لإرسال البطولة الإقصائية (خروج المغلوب حتى يتوَّج فائز واحد فقط)`,
      input_message_content: {
        message_text:
          `🏆 *بطولة إقصائية — ${meta.emoji} ${meta.title}*${hidden}\n` +
          `${SEP}\n` +
          `🏟️ فئة البطولة: *دوري الـ ${arCap} لاعباً* (خروج المغلوب)\n` +
          `👥 *المسجلون:* بانتظار انضمام اللاعبين`,
        parse_mode: 'Markdown'
      },
      reply_markup: {
        inline_keyboard: [
          [{ text: `🙋 انضمام للبطولة (0/${capacity})`, callback_data: `trn:auto:${discipline}:${capacity}` }]
        ]
      }
    };
  }

  private inlineLobbyCard(tag: string, title: string, description: string, callbackData: string): any {
    const hidden = encodeHiddenTag(tag);
    return {
      type: 'article',
      id: `${tag}:${Date.now().toString(36)}`,
      title,
      description,
      input_message_content: { message_text: `${title}${hidden}\n━━━━━━━━━━━━━━━━━━━\n👥 بانتظار اللاعبين`, parse_mode: 'Markdown' },
      reply_markup: { inline_keyboard: [[{ text: '🙋 انضم', callback_data: callbackData }]] }
    };
  }

  /** بطاقة لعبة جماعية نظيفة 100٪ بدون أي كود ظاهر أو نص تحضير */
  private gqCard(kind: string, deployerId?: string, speedMode = false): any {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    const uid = deployerId ? `|${deployerId}` : '';
    const canonicalKind = kind === 'creature' ? 'animals' : kind;
    const k: GG.QuizKind = (Object.keys(GG.QUIZ_KINDS) as GG.QuizKind[]).includes(canonicalKind as GG.QuizKind)
      ? (canonicalKind as GG.QuizKind)
      : 'general';
    const meta = GG.QUIZ_KINDS[k];
    const modeTitle = speedMode ? ' ⚡ السرعة' : '';
    const title = `${meta.emoji} ${meta.title}${modeTitle}`;
    const hidden = encodeHiddenTag(`gq:${k}${speedMode ? ':speed' : ''}${uid}`);
    return {
      type: 'article',
      id: `gq:${k}:${speedMode ? 'speed' : 'normal'}`,
      title,
      description: speedMode ? 'نقطة الجولة لأول إجابة صحيحة' : 'كل إجابة صحيحة تمنح صاحبها نقطة',
      input_message_content: {
        message_text: `${meta.emoji} *${meta.title}*${hidden}\n${SEP}\n${speedMode ? '⚡ *نظام السرعة:* نقطة واحدة لأول إجابة صحيحة.' : '🎯 *النظام العادي:* نقطة لكل لاعب يجيب إجابة صحيحة.'}\n👥 *المنضمون:* بانتظار اللاعبين`,
        parse_mode: 'Markdown'
      },
        reply_markup: {
        inline_keyboard: [[{ text: 'انضم', callback_data: `gqj:${k}:${speedMode ? 'speed' : 'normal'}:${inlinePublisherTarget(deployerId)}` }]]
      }
    };
  }

  /** بطاقة ماسترمايند نظيفة بدون أي كود ظاهر */
  private gqCardMM(deployerId?: string): any {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    const uid = deployerId ? `|${deployerId}` : '';
    const hidden = encodeHiddenTag(`gq:mm${uid}`);
    return {
      type: 'article',
      id: 'gq:mm',
      title: '🔐 ماسترمايند — كسر الرقم السري',
      description: 'اضغط لإرسال اللعبة مباشرة للقناة',
      input_message_content: {
        message_text: `🔐 *ماسترمايند*${hidden}\n${SEP}\n👥 *المنضمون:* بانتظار اللاعبين`,
        parse_mode: 'Markdown'
      },
      reply_markup: {
        inline_keyboard: [[{ text: 'انضم', callback_data: `mmj:${inlinePublisherTarget(deployerId)}` }]]
      }
    };
  }

  private inlineWhisperChoicesFor(iq: TelegramInlineQuery, input: string): any[] {
    const words = input.trim().split(/\s+/);
    const targets: string[] = [];
    const secretWords: string[] = [];
    for (const word of words) {
      if (!word.startsWith('@')) { secretWords.push(word); continue; }
      // A malformed or ambiguous target must never silently become a public whisper.
      if (!/^@[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(word)) return [];
      targets.push(MS.normalizeTargetToken(word));
    }
    const uniqueTargets = [...new Set(targets)];
    const secret = secretWords.join(' ').trim();
    if (!secret || secret.length > 195 || uniqueTargets.length > 5) return [];
    const wh = MS.createWhisperRecord({
      creatorId: String(iq.from.id), creatorName: [iq.from.first_name, iq.from.last_name].filter(Boolean).join(' '),
      creatorUsername: iq.from.username, mode: 'all', text: secret, allowedTargets: uniqueTargets
    });
    // This shared record has separate reader/lock state for each displayed option.
    wh.inlineChoices = {};
    this.inlineWhisperChoices.set(wh.id, wh);
    while (this.inlineWhisperChoices.size > 500) {
      const oldestId = this.inlineWhisperChoices.keys().next().value;
      if (oldestId === undefined) break;
      this.inlineWhisperChoices.delete(oldestId);
    }
    const choices: MS.WhisperMode[] = uniqueTargets.length ? [String(uniqueTargets.length) as MS.WhisperMode] : ['first', '2', '3', '4', '5', 'all'];
    const results = choices.map(mode => {
      const view: MS.WhisperRecord = { ...wh, id: `${wh.id}:${mode}`, mode, openedBy: [], locked: false };
      const label = uniqueTargets.length ? `لـ ${uniqueTargets.map(t => '@' + t).join(' و ')}` : MS.whisperModeLabel(mode);
      return {
        type: 'article', id: `wh-choice-${wh.id}-${mode}`, title: `🤫 همسة ${label}`,
        description: 'دوس حتى تنشر الهمسة المؤقتة؛ النص ما يظهر بالرسالة.',
        input_message_content: { message_text: MS.renderWhisperCardText(view), parse_mode: 'MarkdownV2' },
        reply_markup: { inline_keyboard: MS.whisperCardKeyboard(view) }
      };
    });
    return results;
  }

  /** المستخدم اختار لعبة لتحويلها للقناة — البطاقة تنزل نظيفة وجاهزة من أول لحظة بدون أي كود ظاهر */
  private async handleInlineQuery(iq: TelegramInlineQuery, collector?: any[], internal = false) {
    const rawQ = (iq.query || '').trim();
    const q = rawQ.toLowerCase();
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    if (!internal && iq.from && !iq.from.is_bot) this.trackUser(iq.from, false);
    const deployerId = iq.from?.id ? String(iq.from.id) : '';
    const uid = deployerId ? `|${deployerId}` : '';
    const answer = async (results: any[], button?: { text: string; start_parameter: string } | { text: string; web_app: { url: string } }) => {
      if (collector) { collector.push(...results); return; }
      await this.answerInlineQuery(iq.id, results, button);
    };

    const knownShare=rawQ.match(/^(wkshare|wknshare)_([A-Z2-9]{16})$/i);
    if(knownShare) {
      const id=knownShare[2].toUpperCase();
      const native=knownShare[1].toLowerCase() === 'wknshare';
      const info=this.whoKnowsShareInfo ? await this.whoKnowsShareInfo(deployerId,id) : null;
      const username=info ? await this.getBotUsername() : undefined;
      if(!info || !username) { await answer([]); return; }
      await answer([{type:'article',id:`${native ? 'wknshare' : 'wkshare'}_${id}`,title:info.title,description:'انشر اختبارك بزر يفتح البوت',input_message_content:{message_text:`🤝 ${info.title}\nملف ${info.name} صار جاهز، تگدر تجاوب على أسئلته من الزر.`},reply_markup:{inline_keyboard:[[{text:'🎮 ابدأ الاختبار',url:`https://t.me/${username}?start=${native ? 'wknp' : 'wkp'}_${id}`}]]}}]);
      return;
    }

    if (!internal && !q) {
      const rec = this.users.get(deployerId);
      const history = rec ? Object.values(this.inlineGameHistory(rec)) : [];
      history.sort((a, b) => b.count - a.count || b.lastUsed - a.lastUsed || a.query.localeCompare(b.query));
      const results: any[] = [];
      for (const entry of history.slice(0, 30)) {
        await this.handleInlineQuery({ ...iq, query: entry.query }, results, true);
      }
      if (!results.length) results.push({
        type: 'article', id: 'whisper:hint', title: '🤫 اكتب همستك بعد يوزر البوت',
        description: 'اكتب نص الهمسة مباشرة؛ ما تحتاج تضغط هذا المستطيل',
        input_message_content: { message_text: '🤫 اكتب همستك بعد يوزر البوت مباشرة' }
      });
      await answer(results);
      return;
    }

    if (!internal) {
      // New menu and replay buttons use a reserved protocol prefix; ordinary
      // text, including Arabic game names, is always treated as a whisper.
      if (q.startsWith('!game ')) {
        const command = rawQ.slice(6).trim();
        if (this.inlineGameKey(command) || command.toLowerCase() === 'roulette') {
          await this.handleInlineQuery({ ...iq, query: command }, collector, true);
          return;
        }
      }
      // Existing private whisper drafts and already-published old keyboards.
      if (/^wh:new:(all|first|[1-5]):/i.test(rawQ) || /^wh:[a-z0-9]+$/i.test(rawQ)) {
        await this.handleInlineQuery(iq, collector, true);
        return;
      }
      const whisperResults = this.inlineWhisperChoicesFor(iq, rawQ);
      // Old replay buttons emitted unprefixed machine codes. Keep those boards
      // usable without hiding the whisper choice for the same typed text.
      if (this.inlineGameKey(q) || q === 'roulette') {
        const legacyGames: any[] = [];
        await this.handleInlineQuery(iq, legacyGames, true);
        await answer([...whisperResults, ...legacyGames]);
      } else {
        await answer(whisperResults);
      }
      return;
    }

    const measureQuery = q.match(/^measure\s+([a-z_]+)$/);
    if (measureQuery && Measure.isMeasurementKind(measureQuery[1]) && deployerId) {
      const kind = measureQuery[1];
      const title = `${Measure.MEASUREMENT_META[kind].emoji} ${Measure.MEASUREMENT_GAMES[kind]}`;
      await answer([{
        type: 'article', id: `measure:${kind}`, title,
        input_message_content: {
          // The tag distinguishes this invitation from quiz titles when a
          // channel/group delivers the published inline message back to us.
          message_text: `${Measure.renderMeasurementInvitation(kind, deployerId, [iq.from.first_name, iq.from.last_name].filter(Boolean).join(' '))}${encodeHiddenTag(`measure:${kind}|${deployerId}`)}`,
          parse_mode: 'HTML'
        },
        reply_markup: { inline_keyboard: [[
          { text: 'موافق', callback_data: `measure:accept:${kind}:${deployerId}` },
          { text: 'رفض', callback_data: `measure:reject:${kind}:${deployerId}` }
        ]] }
      }]);
      return;
    }

    // ── إنشاء همسة آمنة مباشرة من المجموعة/القناة عبر الإنلاين ──
    const whisperCompose = rawQ.match(/^wh:new:(all|first|[1-5]):([\s\S]*)$/i);
    if (whisperCompose) {
      const secretText = whisperCompose[2].trim();
      if (!secretText || secretText.length > 195) {
        await answer([]);
        return;
      }
      const mode = whisperCompose[1].toLowerCase() as MS.WhisperMode;
      const wh = MS.createWhisperRecord({
        creatorId: String(iq.from.id),
        creatorName: iq.from.first_name + (iq.from.last_name ? ` ${iq.from.last_name}` : ''),
        creatorUsername: iq.from.username,
        mode,
        text: secretText,
        allowedTargets: []
      });
      this.whispers.set(wh.id, wh);
      while (this.whispers.size > 300) {
        const oldestId = this.whispers.keys().next().value;
        if (oldestId === undefined) break;
        this.whispers.delete(oldestId);
      }
      await answer([{
        type: 'article',
        id: `wh-compose-${wh.id}`,
        title: `🤫 همسة ${MS.whisperModeLabel(mode)} — جاهزة للإرسال`,
        description: 'اضغط لإدراج بطاقة الهمسة في هذه المحادثة؛ محتواها يبقى سرياً حتى يفتحوها.',
        input_message_content: {
          message_text: MS.renderWhisperCardText(wh),
          parse_mode: 'MarkdownV2'
        },
        reply_markup: { inline_keyboard: MS.whisperCardKeyboard(wh) }
      }]);
      return;
    }

    // ── 🤫 همسة سرية ──
    if (q.startsWith('wh:')) {
      const whId = q.slice(3).trim();
      const wh = this.whispers.get(whId);
      if (wh) {
        await answer([
          {
            type: 'article',
            id: `wh:${wh.id}`,
            title: `🤫 إرسال همستك (${MS.whisperModeLabel(wh.mode)})`,
            description: `اضغط لإرسال الهمسة الآن: «${wh.text.slice(0, 45)}${wh.text.length > 45 ? '…' : ''}»`,
            input_message_content: {
              message_text: MS.renderWhisperCardText(wh),
              parse_mode: 'MarkdownV2'
            },
            reply_markup: {
              inline_keyboard: MS.whisperCardKeyboard(wh)
            }
          }
        ]);
        return;
      }
    }

    // ── 🚀 أمونغ أس النصية ──
    if (q === 'au' || q.includes('among') || q.includes('امونغ') || q.includes('أمونغ')) {
      const hidden = encodeHiddenTag(`au${uid}`);
      await answer([{
        type: 'article',
        id: 'among-us',
        title: '🚀 أمونغ أس — مهمة الطاقم',
        description: 'مهام سرية، محتالون، اجتماعات وتصويت في المجموعة — بدون رسائل تلقائية بالخاص',
        input_message_content: {
          message_text: `🚀 *أمونغ أس — مهمة الطاقم*${hidden}\n${SEP}\n👥 انضموا للّوبي؛ بعد البدء كل لاعب يطلب دوره ومهامه بنفسه.`,
          parse_mode: 'Markdown'
        },
        reply_markup: { inline_keyboard: [[{ text: '🚀 انضم', callback_data: 'au:j:auto' }]] }
      }]);
      return;
    }

    // ── 🕵️ المافيا ──
    if (q === 'mf' || q.includes('مافيا')) {
      const hidden = encodeHiddenTag(`mf${uid}`);
      await answer([
        {
          type: 'article',
          id: 'mf',
          title: '🕵️ لعبة المافيا',
          description: 'اضغط لإرسال لعبة المافيا مباشرة للقناة (4 – 12 لاعباً)',
          input_message_content: {
            message_text: `🕵️ *لعبة المافيا*${hidden}\n${SEP}\n👥 *المنضمون:* بانتظار اللاعبين`,
            parse_mode: 'Markdown'
          },
          reply_markup: {
            inline_keyboard: [[{ text: 'انضم', callback_data: 'mf:j:auto' }]]
          }
        }
      ]);
      return;
    }

    // ── 🎭 منو برا السالفة؟ ──
    if (q === 'ool' || q.includes('السالفة') || q.includes('السالفه')) {
      const hidden = encodeHiddenTag(`ool${uid}`);
      await answer([
        {
          type: 'article',
          id: 'ool',
          title: '🎭 منو برا السالفة؟',
          description: 'اضغط لإرسال اللعبة مباشرة للقناة (3 – 10 لاعبين)',
          input_message_content: {
            message_text: `🎭 *منو برا السالفة؟*${hidden}\n${SEP}\n👥 *المنضمون:* بانتظار اللاعبين`,
            parse_mode: 'Markdown'
          },
          reply_markup: {
            inline_keyboard: [[{ text: 'انضم', callback_data: 'ool:j:auto' }]]
          }
        }
      ]);
      return;
    }

    // ── 🤝 منو يعرف الثاني أكثر؟ ──
    if (q === 'wk' || q.includes('يعرف')) {
      const hidden = encodeHiddenTag(`wk|${uid}`);
      await answer([
        {
          type: 'article',
          id: 'wk',
          title: '🤝 منو يعرف الثاني أكثر؟',
          description: 'تحدي شخصين — اضغط لإرسال اللعبة مباشرة للقناة',
          input_message_content: {
            message_text: `🤝 *منو يعرف الثاني أكثر؟*${hidden}\n${SEP}\n👥 *اللاعبون:* بانتظار الانضمام`,
            parse_mode: 'Markdown'
          },
          reply_markup: {
            inline_keyboard: [[{ text: 'انضم', callback_data: 'wkj:auto' }]]
          }
        }
      ]);
      return;
    }

    // ── 🏟️ الألعاب التفاعلية الـ 25 الجديدة (arx <shortCode>) ──
    if (q.startsWith('arx ') || q.startsWith('arx:')) {
      const code = q.slice(4).trim();
      const mode = ARX.findArenaModeByShort(code);
      if (mode) {
        const meta = ARX.ARENA_MODES[mode];
        const hidden = encodeHiddenTag(`arx:${mode}${uid}`);
        const initKb = meta.teamSize
          ? [
              [
                { text: '🔵 انضم للأزرق', callback_data: `arx:jb:${mode}:auto` },
                { text: '🔴 انضم للأحمر', callback_data: `arx:jr:${mode}:auto` }
              ]
            ]
          : [[{ text: 'انضم', callback_data: `arx:j:${mode}:auto` }]];
        await answer([
          {
            type: 'article',
            id: `arx:${mode}`,
            title: `${meta.emoji} ${meta.title}`,
            description: `اضغط لإرسال اللعبة مباشرة للقناة (${meta.playersLabel})`,
            input_message_content: {
              message_text: `${meta.emoji} *${meta.title}*${hidden}\n${SEP}\n👥 *المنضمون:* بانتظار اللاعبين`,
              parse_mode: 'Markdown'
            },
            reply_markup: { inline_keyboard: initKb }
          }
        ]);
        return;
      }
    }

    // ── 🎰 روليت السحب للقنوات والكروبات والمحادثات ──
    if (q === 'roulette' || q.includes('روليت')) {
      const rltId = Date.now().toString(36).slice(-5) + Math.random().toString(36).substring(2, 5);
      const creatorName = iq.from
        ? `${iq.from.first_name}${iq.from.last_name ? ` ${iq.from.last_name}` : ''}`
        : 'منظّم السحب';
      const sess = EXT.createRouletteSession(rltId, '', deployerId, creatorName);
      this.rouletteSessions.set(rltId, sess);
      const rendered = EXT.renderRouletteChannelView(sess);
      await answer([
        {
          type: 'article',
          id: `rlt:${rltId}`,
          title: '🎰 نشر سحب الروليت العشوائي',
          description: 'اضغط لنشر لوحة المشاركة والسحب العشوائي في القناة أو الكروب',
          input_message_content: {
            message_text: rendered.text,
            parse_mode: 'MarkdownV2'
          },
          reply_markup: { inline_keyboard: rendered.keyboard }
        }
      ]);
      return;
    }

    // ── 🏆 نظام البطولات والدوريات الإقصائية (trn <discipline> <8|16|32>) ──
    if (q.startsWith('trn')) {
      const parts = q.replace(/^trn[:\s]*/, '').trim().split(/\s+/).filter(Boolean);
      const disc = parts[0] || 'general';
      const cap = parts[1] || '8';
      await answer([this.trnCard(disc, cap, deployerId)]);
      return;
    }

    // ── 🎉 الألعاب الجماعية وألعاب خمّن ──
    if (q.startsWith('gq')) {
      const parts = q.replace(/^gq\s*/, '').trim().split(/\s+/).filter(Boolean);
      const speedMode = parts[0] === 'speed';
      const kind = (speedMode ? parts.slice(1) : parts).join(' ') || 'general';
      const card = kind === 'mm' ? this.gqCardMM(deployerId) : this.gqCard(kind, deployerId, speedMode);
      await answer([card]);
      return;
    }
    if (q.includes('عام') || q.includes('اسئل') || q.includes('أسئل')) {
      await answer([this.gqCard('general', deployerId)]);
      return;
    }
    if (q.includes('جغراف')) {
      await answer([this.gqCard('geo', deployerId)]);
      return;
    }
    if (q.includes('تاريخ')) {
      await answer([this.gqCard('history', deployerId)]);
      return;
    }
    if (q === 'chess' || q.includes('شطرنج')) {
      await answer([this.inlineLobbyCard('ch', '♟️ شطرنج 1 ضد 1', 'العبوا في القناة أو محادثة خاصة بين لاعبين.', 'ch:join:auto')]);
      return;
    }
    if (q.startsWith('st')) {
      const mode = /group|جماعي|جماعية/.test(q) ? 'group' : 'duo';
      const title = mode === 'duo' ? '🤥 حقيقة وكذبة' : '🕵️ كذبة وحقائق';
      const help = mode === 'duo'
        ? 'للاعبين اثنين: يكتب كل لاعب موقفاً حقيقياً وآخر مفبركاً سراً، ثم يخمّن كذبة خصمه.'
        : 'لـ3 إلى 10 لاعبين: شخص واحد يختلق موقفاً، والبقية يكتبون مواقف حقيقية، ثم يصوّت الجميع.';
      await answer([this.inlineLobbyCard(`st:${mode}`, title, help, `st:join:auto:${mode}`)]);
      return;
    }
    if (q.startsWith('ge') || q.includes('خمن واستبعد') || q.includes('خمّن واستبعد')) {
      const categoryRaw = q.split(/\s+/)[1] || 'mixed';
      const category: GE.GuessCategory = (['football', 'animals', 'fruits', 'mixed', 'mashup'] as string[]).includes(categoryRaw)
        ? categoryRaw as GE.GuessCategory
        : 'mixed';
      const meta = GE.GUESS_CATEGORY_INFO[category];
      await answer([this.inlineLobbyCard(`ge:${category}`, `🔎 خمن واستبعد — ${meta.emoji} ${meta.label}`, 'لاعبان يختاران سراً، ويسألان أسئلة صفات غير مكررة حتى يكشف كل منهما اختيار خصمه.', `ge:join:${category}:auto`)]);
      return;
    }

    const wantsCn = q === 'cn' || q.includes('كود') || q.includes('codenames');
    const wantsRps = q.startsWith('rps') || q.includes('حجرة');

    const results: any[] = [];
    if (wantsCn) {
      const card = this.inlineDeployCard('codenames', undefined, deployerId);
      results.push({
        type: 'article',
        id: 'cn',
        title: card.title,
        description: card.desc,
        input_message_content: { message_text: card.text, parse_mode: 'Markdown' },
        reply_markup: { inline_keyboard: card.keyboard }
      });
    }
    if (wantsRps) {
      const r = parseInt((q.match(/(\d+)/) || [])[1] || '5', 10);
      const rounds = [5, 10, 15].includes(r) ? r : 5;
      const card = this.inlineDeployCard('rps', rounds, deployerId);
      results.push({
        type: 'article',
        id: `rps:${rounds}`,
        title: card.title,
        description: card.desc,
        input_message_content: { message_text: card.text, parse_mode: 'Markdown' },
        reply_markup: { inline_keyboard: card.keyboard }
      });
    }
    if (!results.length && q) {
      // Unknown search text is not a secret by default: do not persist every
      // incremental game search or silently reinterpret it as a whisper.
      await answer([]);
      return;
    }

    await answer(results);
  }

  /**
   * لحظة نزول بطاقة الإنلاين بقناة/كروب (via_bot):
   * نقرأ العلامة المخفية غير المرئية (Zero-Width) ونربط اللوحة بالمحادثة فوراً ونجلس الناشر تلقائياً حتى بالقنوات العامة.
   */
  private async handleInlineLanding(message: TelegramMessage) {
    const text = message.text || '';
    const hidden = decodeHiddenTag(text);
    const hiddenTag = hidden?.tag || '';

    // Measurement invitations already have their own accept/reject callbacks;
    // never turn them into a quiz just because their title contains e.g.
    // «الرياضيات». Also protect invitations published before tags were added.
    const legacyMeasurementTitle = ['قياس الجذب', 'قياس نسبة المعدل'].includes(text.trim()) || Object.values(Measure.MEASUREMENT_GAMES).includes(text.trim() as typeof Measure.MEASUREMENT_GAMES[Measure.MeasurementKind]);
    if (hiddenTag.startsWith('measure:') || (!hiddenTag && legacyMeasurementTitle)) return;

    const isTrnCard = hiddenTag.startsWith('trn:');

    let gqMark: string[] | null = null;
    if (!isTrnCard && hiddenTag.startsWith('gq:')) {
      const [kind, mode] = hiddenTag.slice(3).split(':');
      gqMark = [hiddenTag, kind, mode || 'normal'];
    } else if (!isTrnCard) {
      gqMark = text.match(/gq:(\w+)(?::(speed|normal))?/);
    }
    if (!isTrnCard && !gqMark) {
      for (const k of Object.keys(GG.QUIZ_KINDS) as GG.QuizKind[]) {
        if (text.includes(GG.QUIZ_KINDS[k].title)) {
          gqMark = [`gq:${k}`, k];
          break;
        }
      }
    }
    let arxMode: ARX.ArenaMode | undefined = !isTrnCard && hiddenTag.startsWith('arx:')
      ? (hiddenTag.slice(4) as ARX.ArenaMode)
      : undefined;
    if (!isTrnCard && !arxMode) {
      for (const m of Object.keys(ARX.ARENA_MODES) as ARX.ArenaMode[]) {
        if (text.includes(ARX.ARENA_MODES[m].title)) {
          arxMode = m;
          break;
        }
      }
    }
    const isAmongUsCard = !isTrnCard && hiddenTag === 'au';
    const isMafiaCard = !isTrnCard && (hiddenTag === 'mf' || (text.includes('لعبة المافيا') && text.includes('المنضمون')));
    const isOOLCard = !isTrnCard && (hiddenTag === 'ool' || (text.includes('منو برا السالفة') && text.includes('المنضمون')));
    const isWkCard = !isTrnCard && (hiddenTag === 'wk' || text.includes('wk:start') || (text.includes('منو يعرف الثاني') && (text.includes('تحضير') || text.includes('بانتظار'))));
    // بطاقات كود نيمز الحالية تحمل علامة مخفية ثابتة؛ لا نحوّل نصاً عادياً يذكر اللعبة إلى لوبي.
    const isCodenamesCard = !isTrnCard && hiddenTag === 'cn';
    const isRpsCard = !isTrnCard && (hiddenTag.startsWith('rps:') || text.includes('حجرة ورقة مقص'));
    const isStoryCard = hiddenTag.startsWith('st:');
    const isGuessEliminationCard = hiddenTag.startsWith('ge:');
    const isChessCard = hiddenTag === 'ch';

    if (!isTrnCard && !gqMark && !arxMode && !isAmongUsCard && !isMafiaCard && !isOOLCard && !isWkCard && !isCodenamesCard && !isRpsCard && !isStoryCard && !isGuessEliminationCard && !isChessCard) return;

    await this.ensureBotInfo();
    const ours =
      String(message.via_bot?.id || '') === String(this.botInfo?.id || '') ||
      String(message.via_bot?.username || '') === String(this.botInfo?.username || '');
    if (!ours) return;

    const chatId = String(message.chat.id);
    // Channel posts can report an anonymous/channel sender, not the person who
    // selected this inline result. Never use a different user's recent query.
    const taggedPublisher = hidden?.deployerId && /^\d+$/.test(hidden.deployerId) ? hidden.deployerId : '';
    const senderPublisher = message.chat.type !== 'channel' && message.from?.id && !message.from.is_bot
      ? String(message.from.id) : '';
    const deployerUserId = taggedPublisher || senderPublisher;
    const deployerRecord = deployerUserId ? this.users.get(deployerUserId) : undefined;
    const sameSender = deployerUserId && String(message.from?.id || '') === deployerUserId;
    const deployerName = (sameSender ? message.from?.first_name : undefined) || deployerRecord?.name || 'الناشر';
    const deployerUsername = (sameSender ? message.from?.username : undefined) || deployerRecord?.username;

    if (isStoryCard) {
      const mode: STORY.StoryMode = hiddenTag.endsWith(':group') ? 'group' : 'duo';
      const game = STORY.createStoryGame(chatId, message.chat.title || 'المحادثة', mode);
      game.messageId = message.message_id;
      if (deployerUserId) STORY.storyJoin(game, deployerUserId, deployerName);
      this.storyGames.set(chatId, game);
      await this.paintStoryBoard(game);
      return;
    }
    if (isGuessEliminationCard) {
      const rawCategory = hiddenTag.split(':')[1] || 'mixed';
      const category: GE.GuessCategory = (['football', 'animals', 'fruits', 'mixed', 'mashup'] as string[]).includes(rawCategory)
        ? rawCategory as GE.GuessCategory
        : 'mixed';
      const game = GE.createGuessGame(chatId, message.chat.title || 'المحادثة', category);
      game.messageId = message.message_id;
      if (deployerUserId) GE.guessJoin(game, deployerUserId, deployerName);
      this.guessEliminationGames.set(chatId, game);
      await this.paintGuessEliminationBoard(game);
      return;
    }
    if (isChessCard) {
      const game = CH.createChessLobby(chatId, message.chat.title || 'المحادثة');
      game.messageId = message.message_id;
      if (deployerUserId) CH.chessJoin(game, deployerUserId, deployerName);
      this.chessGames.set(chatId, game);
      await this.paintChessBoard(game);
      return;
    }

    // ── 🏆 البطولات والدوريات الإقصائية ──
    if (isTrnCard) {
      const trnParts = hiddenTag.split(':');
      const rawDisc = trnParts[1] || 'general';
      const rawCap = trnParts[2] || '8';
      const discipline: TRN.TournamentDiscipline = TRN.isValidDiscipline(rawDisc) ? rawDisc : 'general';
      const capacity = TRN.parseCapacity(rawCap);
      const trnId = this.newTournamentId();
      const trnGame = TRN.createTournamentLobby(
        trnId,
        chatId,
        message.chat.title || 'المحادثة',
        discipline,
        capacity
      );
      trnGame.messageId = message.message_id;
      if (deployerUserId) {
        TRN.joinTournament(trnGame, deployerUserId, deployerName);
      }
      this.tournamentGames.set(trnId, trnGame);
      await this.paintTournament(trnGame);
      return;
    }

    // ── 🚀 أمونغ أس ──
    if (isAmongUsCard) {
      const game = AU.createLobby(chatId, message.chat.title || 'المحادثة');
      game.messageId = message.message_id;
      if (deployerUserId) AU.join(game, deployerUserId, deployerName);
      this.amongUsGames.set(chatId, game);
      await this.paintAmongUs(game);
      return;
    }

    // ── 🕵️ المافيا ──
    if (isMafiaCard) {
      const mfGame = MF.createMafiaLobby(chatId, message.chat.title || 'المحادثة', deployerUserId || undefined);
      mfGame.messageId = message.message_id;
      if (deployerUserId) {
        MF.mafiaJoin(mfGame, deployerUserId, deployerName);
      }
      this.mafiaGames.set(chatId, mfGame);
      const botUser = await this.getBotUsername();
      const res = await this.editMessageText(
        chatId,
        message.message_id,
        await this.withBotFooter(MF.renderMafiaBoard(mfGame), true),
        withReplay(MF.mafiaBoardKeyboard(mfGame, botUser), 'mf', mfGame.status === 'finished'),
        'MarkdownV2'
      );
      if (!res?.ok) this.mafiaGames.delete(chatId);
      return;
    }

    // ── 🎭 منو برا السالفة؟ ──
    if (isOOLCard) {
      const oolGame = OOL.createOOLLobby(chatId, message.chat.title || 'المحادثة', deployerUserId || undefined);
      oolGame.messageId = message.message_id;
      if (deployerUserId) {
        OOL.oolJoin(oolGame, deployerUserId, deployerName);
      }
      this.oolGames.set(chatId, oolGame);
      const res = await this.editMessageText(
        chatId,
        message.message_id,
        await this.withBotFooter(OOL.renderOOLBoard(oolGame), true),
        withReplay(OOL.oolBoardKeyboard(oolGame), 'ool', oolGame.status === 'finished'),
        'MarkdownV2'
      );
      if (!res?.ok) this.oolGames.delete(chatId);
      return;
    }

    // ── 🏟️ الألعاب التفاعلية الـ 25 الجديدة بالقناة ──
    if (arxMode && ARX.ARENA_MODES[arxMode]) {
      const ag = ARX.createArenaLobby(chatId, message.chat.title || 'المحادثة', arxMode);
      ag.messageId = message.message_id;
      if (deployerUserId) {
        ARX.arenaJoin(ag, deployerUserId, deployerName);
      }
      this.arenaGames.set(chatId, ag);
      const botUser = await this.getBotUsername();
      const res = await this.editMessageText(
        chatId,
        message.message_id,
        await this.withBotFooter(ARX.renderArenaText(ag), true),
        withReplay(ARX.renderArenaKeyboard(ag, botUser), `arx ${ag.mode}`, ag.status === 'game_over'),
        'MarkdownV2'
      );
      if (!res?.ok) this.arenaGames.delete(chatId);
      return;
    }

    // ── 🤝 منو يعرف الثاني أكثر؟ ──
    if (isWkCard) {
      const wkGame = WK.createWKGame(chatId, message.chat.title || 'المحادثة');
      wkGame.messageId = message.message_id;
      if (deployerUserId) {
        WK.wkJoin(wkGame, deployerUserId, deployerName);
      }
      this.wkGames.set(chatId, wkGame);
      const botUser = await this.getBotUsername();
      const res = await this.editMessageText(
        chatId,
        message.message_id,
        await this.withBotFooter(WK.renderWKBoard(wkGame), true),
        withReplay(WK.wkBoardKeyboard(wkGame, botUser), 'wk', wkGame.status === 'game_over'),
        'MarkdownV2'
      );
      if (!res?.ok) this.wkGames.delete(chatId);
      return;
    }

    // ── 🎉 ألعاب الجماعة (أسئلة + ماسترمايند) ──
    if (gqMark) {
      const kind = gqMark[1];
      this.gqGames.delete(chatId);
      this.mmGames.delete(chatId);

      if (kind === 'mm') {
        const game = GG.mmCreate(
          chatId,
          message.chat.title || 'المحادثة',
          deployerUserId || UNKNOWN_GAME_PUBLISHER
        );
        game.messageId = message.message_id;
        if (deployerUserId) {
          GG.mmJoin(game, deployerUserId, deployerName);
        }
        this.mmGames.set(chatId, game);
        const res = await this.editMessageText(
          chatId,
          message.message_id,
          await this.withBotFooter(GG.renderMM(game), true),
          withReplay(GG.mmKeyboard(game), 'gq mm', game.status === 'game_over'),
          'MarkdownV2'
        );
        if (!res?.ok) this.mmGames.delete(chatId);
        return;
      }

      const kind2: GG.QuizKind = (Object.keys(GG.QUIZ_KINDS) as GG.QuizKind[]).includes(kind as GG.QuizKind)
        ? (kind as GG.QuizKind)
        : 'general';
      const speedMode = gqMark[2] === 'speed';
      const game = GG.createQuiz(
        chatId,
        message.chat.title || 'المحادثة',
        kind2,
        speedMode,
        deployerUserId || UNKNOWN_GAME_PUBLISHER
      );
      game.messageId = message.message_id;
      if (deployerUserId) {
        GG.quizJoin(game, deployerUserId, deployerName);
      }
      this.gqGames.set(chatId, game);
      const res = await this.editMessageText(
        chatId,
        message.message_id,
        await this.withBotFooter(GG.renderQuiz(game), true),
        withReplay(GG.quizKeyboard(game), `gq ${game.speedMode ? 'speed ' : ''}${game.kind}`, game.status === 'game_over'),
        'MarkdownV2'
      );
      if (!res?.ok) this.gqGames.delete(chatId);
      return;
    }

    // ── ✊✋✌️ حجرة ورقة مقص ──
    if (isRpsCard) {
      const rFromHidden = hiddenTag.startsWith('rps:') ? parseInt(hiddenTag.split(':')[1] || '5', 10) : NaN;
      const rMatch = text.match(/(\d+)\s*راوند/);
      const r = !Number.isNaN(rFromHidden) ? rFromHidden : rMatch ? parseInt(rMatch[1], 10) : 5;
      const rounds = [5, 10, 15].includes(r) ? r : 5;

      let game = RPS.createGame(chatId, message.chat.title || 'المحادثة', rounds, deployerUserId || UNKNOWN_GAME_PUBLISHER);
      if (deployerUserId) {
        game = RPS.join(game, deployerUserId, deployerName);
      }
      game.messageId = message.message_id;
      this.rpsGames.set(chatId, game);

      const res = await this.editMessageText(
        chatId,
        message.message_id,
        await this.withBotFooter(RPS.renderGame(game), true),
        withReplay(RPS.boardKeyboard(game), `rps ${game.totalRounds}`, game.status === 'game_over'),
        'MarkdownV2'
      );
      if (!res?.ok) {
        this.rpsGames.delete(chatId);
      }
      return;
    }

    // ── ⚔️ كود نيمز ──
    const existing = this.games.get(chatId);
    if (existing && existing.status === 'lobby' && existing.messageId && existing.messageId !== message.message_id) {
      this.games.delete(chatId);
    }

    let creator: number | string | undefined = deployerUserId || undefined;
    if (!creator) {
      const admins = await this.getChatAdministrators(chatId);
      creator = admins.find(a => a?.user?.id && !a.user.is_bot)?.user?.id;
    }

    const game = CodenamesEngine.createLobby(
      chatId,
      message.chat.title || 'المحادثة',
      existing?.wordPack || 'arabic_standard',
      this.customWords,
      creator
    );
    game.messageId = message.message_id;

    // 🤝 الناشر يجلس تلقائياً بالمقعد الأول حتى بالقنوات العامة (channel_post)
    let seated: CodenamesGame = game;
    if (deployerUserId) {
      const joined = CodenamesEngine.joinGame(seated, {
        id: deployerUserId,
        name: deployerName,
        username: deployerUsername,
        team: 'auto' as any,
        role: 'auto' as any
      });
      if (joined.success) seated = joined.game;
    }
    this.games.set(chatId, seated);

    const res = await this.editMessageText(
      chatId,
      message.message_id,
      GG.toV2(await this.withBotFooter(CodenamesEngine.getTelegramMessageText(seated), true)),
      await this.buildKeyboard(seated),
      'MarkdownV2'
    );
    if (!res?.ok) {
      this.games.delete(chatId);
    }
  }

  // ---------------------------------------------------------------------
  // 🎉 أزرار ألعاب الجماعة داخل القناة (gqj انضم / gqs ابدأ / gqa جواب / gqn بطولة جديدة)
  // ---------------------------------------------------------------------

  private sleep(ms: number): Promise<void> {
    return new Promise(r => setTimeout(r, ms));
  }

  /** أقرب موعد انتهاء جولة أو شاشة نتيجة (للمنبّه التلقائي 10 ثواني) */
  public getNextQuizDeadline(): number | null {
    let earliest = Infinity;
    const now = Date.now();
    for (const g of this.gqGames.values()) {
      if (this.quizPaintQueues.has(g)) {
        earliest = Math.min(earliest, now + 1_000);
        continue;
      }
      if (g.boardRetryAt !== undefined) {
        if (g.boardRetryAt < earliest) earliest = g.boardRetryAt;
        continue;
      }
      if (g.status === 'playing') {
        const d = g.roundDeadline ?? (g.roundDeadline = now + GG.ROUND_MS);
        if (d < earliest) earliest = d;
      } else if (g.status === 'result') {
        const d = g.resultDeadline ?? (g.resultDeadline = now + GG.RESULT_MS);
        if (d < earliest) earliest = d;
      }
    }
    for (const game of this.games.values()) {
      const createdAt = Number(game.createdAt || game.updatedAt || now);
      const expiryAt = createdAt + 24 * 60 * 60 * 1000;
      if (expiryAt < earliest) earliest = expiryAt;
      if (game.status !== 'spymaster_turn' && game.status !== 'operative_turn') continue;
      const deadline = game.turnDeadline ?? (game.turnDeadline = now + CODENAMES_TURN_MS);
      const nextRefresh = (game.lastCountdownAt ?? now) + 15000;
      if (Math.min(deadline, nextRefresh) < earliest) earliest = Math.min(deadline, nextRefresh);
    }
    for (const mf of this.mafiaGames.values()) {
      if ((mf.status === 'night' || mf.status === 'day') && mf.phaseDeadline !== undefined) {
        if (mf.phaseDeadline < earliest) earliest = mf.phaseDeadline;
      }
    }
    for (const game of this.amongUsGames.values()) {
      if (game.status === 'meeting' && game.meetingDeadline !== undefined && game.meetingDeadline < earliest) {
        earliest = game.meetingDeadline;
      }
    }
    for (const ool of this.oolGames.values()) {
      if ((ool.status === 'questioning' || ool.status === 'voting' || ool.status === 'guessing') && ool.phaseDeadline !== undefined) {
        if (ool.phaseDeadline < earliest) earliest = ool.phaseDeadline;
      }
    }
    for (const ag of this.arenaGames.values()) {
      if (this.timedBoardQueues.has(ag)) { earliest = Math.min(earliest, now + 1_000); continue; }
      if (ag.boardRetryAt !== undefined) { earliest = Math.min(earliest, ag.boardRetryAt); continue; }
      if (ag.status !== 'lobby' && ag.status !== 'game_over' && ag.deadline !== undefined) {
        if (ag.deadline < earliest) earliest = ag.deadline;
      }
    }
    for (const trn of this.tournamentGames.values()) {
      if (this.timedBoardQueues.has(trn)) { earliest = Math.min(earliest, now + 1_000); continue; }
      if (trn.boardRetryAt !== undefined) { earliest = Math.min(earliest, trn.boardRetryAt); continue; }
      if (trn.status === 'playing' && trn.roundDeadline !== undefined && trn.roundDeadline < earliest) {
        earliest = trn.roundDeadline;
      } else if (trn.status === 'between' && trn.resultDeadline !== undefined && trn.resultDeadline < earliest) {
        earliest = trn.resultDeadline;
      }
    }
    return Number.isFinite(earliest) ? earliest : null;
  }

  /** جدولة محلية عند التشغيل خارج Cloudflare Durable Object */
  private scheduleLocalQuizTimer() {
    if (this.externalScheduler) return;
    if (this.localQuizTimer) {
      clearTimeout(this.localQuizTimer);
      this.localQuizTimer = null;
    }
    const deadlines = [this.getNextQuizDeadline(), this.getNextReminderDeadline(), this.getNextPlaylistDeadline()].filter((x): x is number => x !== null);
    if (!deadlines.length) return;
    const delay = Math.min(2147483647, Math.max(50, Math.min(...deadlines) - Date.now()));
    this.localQuizTimer = setTimeout(() => {
      this.localQuizTimer = null;
      Promise.all([this.processQuizTimers(), this.processReminders(), this.processPlaylists()]).catch(err => console.error('localTimer error:', err)).finally(() => this.scheduleLocalQuizTimer());
    }, delay);
  }

  /** يسجّل إحصائيات وخبرة وفلوس الألعاب الجماعية عند انتهائها (مرة واحدة فقط لكل جولة) */
  private recordGroupQuizFinish(game: GG.QuizGame) {
    if (game.rewarded || !game.players.length) return;
    game.rewarded = true;

    const topScore = Math.max(0, ...game.players.map(p => p.score));
    if (game.players.length === 2) {
      const [a, b] = game.players;
      this.recordHeadToHead(game.players, a.score === b.score ? undefined : a.score > b.score ? a.id : b.id, GG.QUIZ_KINDS[game.kind].title);
    }
    const avgOpponentLevel =
      game.players.reduce((s, p) => s + Economy.levelFromXp(this.users.get(p.id)?.xp || 0), 0) /
      Math.max(1, game.players.length);

    for (const p of game.players) {
      const rec = this.ensureUser(p.id, p.name);
      if (!rec.gqStats) rec.gqStats = {};
      const st = rec.gqStats[game.kind] || { games: 0, wins: 0, points: 0 };
      const won = topScore > 0 && p.score === topScore;
      st.games += 1;
      st.points += p.score;
      if (won) st.wins += 1;
      rec.gqStats[game.kind] = st;
      rec.points = (rec.points || 0) + p.score + (won ? 2 : 0);

      if (topScore > 0) {
        const levelBefore = Economy.levelFromXp(rec.xp || 0);
        const perf = Math.min(1, p.score / Math.max(1, game.totalRounds));
        rec.onlineGames = (rec.onlineGames || 0) + 1;
        const ecoGameId =
          game.kind === 'general'
            ? 'general_quiz'
            : game.kind === 'geo'
              ? 'geography_quiz'
              : game.kind === 'history'
                ? 'history_quiz'
                : 'group_quiz';
        if (won) {
          rec.onlineWins = (rec.onlineWins || 0) + 1;
          const money = Economy.moneyForWin({
            gameId: ecoGameId,
            performance: perf,
            level: levelBefore,
            opponentLevel: avgOpponentLevel,
            earnedToday: Economy.earnedToday(rec)
          });
          if (money > 0) {
            rec.money = Economy.roundMoney((rec.money || 0) + money);
            Economy.addEarned(rec, money);
          }
        }
        rec.xp = (rec.xp || 0) + Economy.xpForResult('group_quiz', won, perf);
      }
      this.users.set(rec.id, rec);
    }
  }

  /** يسجّل إحصائيات وخبرة وفلوس ماسترمايند عند انتهاء اللعبة */
  private recordMastermindFinish(game: GG.MMGame) {
    if (game.rewarded || !game.players.length) return;
    game.rewarded = true;
    if (game.players.length === 2 && game.winnerId) this.recordHeadToHead(game.players, game.winnerId, 'ماسترمايند');

    const avgOpponentLevel =
      game.players.reduce((s, p) => s + Economy.levelFromXp(this.users.get(p.id)?.xp || 0), 0) /
      Math.max(1, game.players.length);

    for (const p of game.players) {
      const rec = this.ensureUser(p.id, p.name);
      const won = Boolean(game.winnerId && p.id === game.winnerId);
      rec.mmGames = (rec.mmGames || 0) + 1;
      rec.points = (rec.points || 0) + (won ? 5 : 1);
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      if (won) {
        rec.mmWins = (rec.mmWins || 0) + 1;
        rec.onlineWins = (rec.onlineWins || 0) + 1;
        rec.mmBestTries = rec.mmBestTries ? Math.min(rec.mmBestTries, p.tries) : p.tries;
        const levelBefore = Economy.levelFromXp(rec.xp || 0);
        const perf = Math.min(1, Math.max(0.4, (GG.MM_MAX_TRIES_EACH - p.tries + 1) / GG.MM_MAX_TRIES_EACH));
        const money = Economy.moneyForWin({
          gameId: 'mastermind',
          performance: perf,
          level: levelBefore,
          opponentLevel: avgOpponentLevel,
          earnedToday: Economy.earnedToday(rec)
        });
        if (money > 0) {
          rec.money = Economy.roundMoney((rec.money || 0) + money);
          Economy.addEarned(rec, money);
        }
        rec.xp = (rec.xp || 0) + Economy.xpForResult('mastermind', true, perf);
      } else {
        rec.xp = (rec.xp || 0) + Economy.xpForResult('mastermind', false, 0.5);
      }
      this.users.set(rec.id, rec);
    }
  }

  /** Identify a just-closed quiz from its callback, without exposing player data. */
  public quizResultWakeForUpdate(update: any): { chatId: string; createdAt: number; round: number; deadline: number } | null {
    const cb = update?.callback_query;
    const data = String(cb?.data || '');
    if (!data.startsWith('gqa:') && !data.startsWith('gqskip:')) return null;
    const target = data.split(':').at(-1) || '';
    const game = this.gqGames.get(target) || (cb?.inline_message_id
      ? Array.from(this.gqGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined);
    if (!game || game.status !== 'result' || game.boardRetryAt !== undefined || game.resultDeadline === undefined) return null;
    return { chatId: game.chatId, createdAt: game.createdAt, round: game.round, deadline: game.resultDeadline };
  }

  /** Fallback handoff for the same result only; never skip a newer round. */
  public async processQuizResultWake(wake: { chatId: string; createdAt: number; round: number; deadline: number }): Promise<boolean> {
    const game = this.gqGames.get(wake.chatId);
    if (!game || game.createdAt !== wake.createdAt || game.round !== wake.round || game.status !== 'result' ||
        game.resultDeadline !== wake.deadline || game.boardRetryAt !== undefined ||
        this.quizPaintQueues.has(game) || Date.now() < wake.deadline) return false;
    await this.processOneQuizTimer(game, Date.now());
    return true;
  }

  private async processOneQuizTimer(g: GG.QuizGame, now: number): Promise<void> {
    try {
      if (this.quizPaintQueues.has(g)) return;
      if (g.boardRetryAt !== undefined) {
        if (now >= g.boardRetryAt) await this.paintQuiz(g);
        return;
      }
      const roundExpired = g.status === 'playing' && g.roundDeadline !== undefined && now >= g.roundDeadline;
      const resultExpired = g.status === 'result' && g.resultDeadline !== undefined && now >= g.resultDeadline;
      if (!roundExpired && !resultExpired) return;
      const adv = GG.quizAdvance(g);
      if (adv.over) this.recordGroupQuizFinish(g);
      await this.paintQuiz(g);
    } catch (error) {
      console.error('Quiz timer failed', g.kind, String((error as Error)?.name || 'Error'));
      g.boardRetryCount = (g.boardRetryCount || 0) + 1;
      g.boardRetryAt = Date.now() + Math.min(300_000, 2_000 * 2 ** Math.min(g.boardRetryCount - 1, 8));
    }
  }

  /** ينقل الجولات المنتهية تلقائياً للسؤال اللي بعده (بعد 15 ثانية أو بعد شاشة النتيجة القصيرة) */
  public async processQuizTimers(): Promise<void> {
    const now = Date.now();
    for (const g of Array.from(this.gqGames.values())) {
      await this.processOneQuizTimer(g, now);
    }

    // ⏱️ كود نيمز: تحديث لوحة العدّ كل 15 ثانية، وتمرير الدور بعد دقيقتين دون رسائل خاصة تلقائية.
    for (const game of Array.from(this.games.values())) {
      // لا نُحيي لوبي/مباراة قديمة: بعد 24 ساعة نوقفها بصمت.
      const createdAt = Number(game.createdAt || game.updatedAt || now);
      if (now - createdAt >= 24 * 60 * 60 * 1000) {
        this.games.delete(game.id);
        for (const player of game.players) {
          this.awaitingClueWord.delete(String(player.id));
          this.pendingClueWord.delete(String(player.id));
        }
        continue;
      }
      if (game.status !== 'spymaster_turn' && game.status !== 'operative_turn') continue;
      if (game.turnDeadline === undefined) game.turnDeadline = now + CODENAMES_TURN_MS;

      if (now >= game.turnDeadline) {
        const timedOutTeam = game.currentTurn;
        const timedOutSpy = game.players.find(p => p.team === timedOutTeam && p.role === 'spymaster');
        if (timedOutSpy) {
          this.awaitingClueWord.delete(String(timedOutSpy.id));
          this.pendingClueWord.delete(String(timedOutSpy.id));
        }
        const timeout = CodenamesEngine.timeoutTurn(game, now);
        if (timeout.success) {
          this.games.set(game.id, timeout.game);
          const event = `${timeout.message} لدى الجاسوس الجديد دقيقتان للتلميح.`;
          await this.updateTelegramGameBoard(game.id, timeout.game, timeout.game.messageId, event);
        }
        continue;
      }

      const refreshAt = (game.lastCountdownAt ?? 0) + 15000;
      if (now >= refreshAt) {
        game.lastCountdownAt = now;
        this.games.set(game.id, game);
        await this.updateTelegramGameBoard(game.id, game, game.messageId);
      }
    }

    for (const mf of Array.from(this.mafiaGames.values())) {
      if (mf.phaseDeadline === undefined || now < mf.phaseDeadline) continue;
      if (mf.status === 'night') {
        const nextSt = MF.resolveNight(mf);
        if (nextSt === 'finished') this.recordMafiaFinish(mf);
        await this.paintMafia(mf);
      } else if (mf.status === 'day') {
        const nextSt = MF.resolveDay(mf);
        if (nextSt === 'finished') {
          this.recordMafiaFinish(mf);
        } else if (nextSt === 'night') {
          await this.sendMafiaNightPrompts(mf);
        }
        await this.paintMafia(mf);
      }
    }

    for (const game of Array.from(this.amongUsGames.values())) {
      if (!AU.expireMeeting(game, now)) continue;
      if (game.status === 'finished') this.recordAmongUsFinish(game);
      await this.paintAmongUs(game);
    }

    for (const ool of Array.from(this.oolGames.values())) {
      if (ool.phaseDeadline === undefined || now < ool.phaseDeadline) continue;
      if (ool.status === 'questioning') {
        OOL.oolAdvanceQuestion(ool, undefined, now);
        await this.paintOOL(ool);
      } else if (ool.status === 'voting') {
        OOL.oolFinishVoting(ool);
        await this.paintOOL(ool);
      } else if (ool.status === 'guessing') {
        OOL.oolTimeoutGuess(ool);
        this.recordOOLFinish(ool);
        await this.paintOOL(ool);
      }
    }

    for (const ag of Array.from(this.arenaGames.values())) {
      if (this.timedBoardQueues.has(ag)) continue;
      if (ag.boardRetryAt !== undefined) {
        if (now >= ag.boardRetryAt) await this.paintArena(ag);
        continue;
      }
      if (ARX.tickSingleArenaGame(ag, now)) {
        if (ag.status === 'game_over') {
          this.recordArenaFinish(ag);
        }
        await this.paintArena(ag);
      }
    }

    for (const trn of Array.from(this.tournamentGames.values())) {
      if (this.timedBoardQueues.has(trn)) continue;
      if (trn.boardRetryAt !== undefined) {
        if (now >= trn.boardRetryAt) await this.paintTournament(trn);
        continue;
      }
      if (TRN.handleTournamentTimeout(trn)) {
        if (trn.status === 'finished') {
          this.recordTournamentFinish(trn);
        }
        await this.paintTournament(trn);
      }
    }

    this.scheduleLocalQuizTimer();
  }

  private newTournamentId(): string {
    let id = '';
    do {
      id = Math.random().toString(36).slice(2, 9);
    } while (this.tournamentGames.has(id));
    return id;
  }

  private recordTournamentFinish(game: TRN.TournamentGame) {
    if (game.rewarded || !game.champion || !game.players.length) return;
    game.rewarded = true;

    const champId = game.champion.id;
    const avgOpponentLevel =
      game.players.reduce((s, p) => s + Economy.levelFromXp(this.users.get(p.id)?.xp || 0), 0) /
      Math.max(1, game.players.length);

    for (const p of game.players) {
      const rec = this.ensureUser(p.id, p.name);
      const won = p.id === champId;
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      rec.points = (rec.points || 0) + (won ? 8 : game.runnerUp?.id === p.id ? 3 : 1);
      if (game.discipline === 'rps') {
        rec.rpsGames = (rec.rpsGames || 0) + 1;
        if (won) rec.rpsWins = (rec.rpsWins || 0) + 1;
      } else {
        if (!rec.gqStats) rec.gqStats = {};
        const statKey = game.discipline === 'football' ? 'football_tournament' : game.discipline;
        const st = rec.gqStats[statKey] || { games: 0, wins: 0, points: 0 };
        st.games += 1;
        if (won) st.wins += 1;
        st.points += won ? 5 : 1;
        rec.gqStats[statKey] = st;
      }
      if (won) {
        rec.onlineWins = (rec.onlineWins || 0) + 1;
        const levelBefore = Economy.levelFromXp(rec.xp || 0);
        const perf = Math.min(1, 0.7 + game.players.length / 32);
        const money = Economy.moneyForWin({
          gameId: 'tournament',
          performance: perf,
          level: levelBefore,
          opponentLevel: avgOpponentLevel,
          earnedToday: Economy.earnedToday(rec)
        });
        if (money > 0) {
          rec.money = Economy.roundMoney((rec.money || 0) + money);
          Economy.addEarned(rec, money);
        }
        rec.xp = (rec.xp || 0) + Economy.xpForResult('tournament', true, perf);
      } else {
        rec.xp = (rec.xp || 0) + Economy.xpForResult('tournament', false, game.runnerUp?.id === p.id ? 0.8 : 0.5);
      }
      this.users.set(rec.id, rec);
    }
  }

  /** Shared delivery guard for arena and tournament boards. A deadline only
   * resumes after Telegram confirms the new board, including after a restart. */
  private async paintTimedBoard(
    game: ARX.ArenaGame | TRN.TournamentGame,
    deliver: () => Promise<boolean>
  ): Promise<void> {
    const previous = this.timedBoardQueues.get(game) || Promise.resolve();
    const run = previous.catch(() => {}).then(async () => {
      // Recompute when this queued update actually runs, not when it was queued.
      const key = 'mode' in game
        ? (game.status !== 'lobby' && game.status !== 'game_over' ? 'deadline' : undefined)
        : (game.status === 'playing' ? 'roundDeadline' : game.status === 'between' ? 'resultDeadline' : undefined);
      const current = key ? (game as any)[key] as number | undefined : undefined;
      const retrying = game.boardRetryAt !== undefined;
      const remainingBeforeEdit = current === undefined ? undefined : Math.max(1_000, current - Date.now());
      let delivered = false;
      try { delivered = await deliver(); }
      catch (error) { console.error('Timed game board update failed', String((error as Error)?.name || 'Error')); }
      if (delivered) {
        const remaining = retrying ? game.boardRetryRemaining : remainingBeforeEdit;
        if (key && remaining !== undefined) (game as any)[key] = Date.now() + Math.max(1_000, remaining);
        delete game.boardRetryAt; delete game.boardRetryCount; delete game.boardRetryRemaining;
      } else {
        if (!retrying) game.boardRetryRemaining = remainingBeforeEdit;
        game.boardRetryCount = (game.boardRetryCount || 0) + 1;
        game.boardRetryAt = Date.now() + Math.min(300_000, 2_000 * 2 ** Math.min(game.boardRetryCount - 1, 8));
        console.warn('Timed game board delivery deferred', 'mode' in game ? game.mode : game.discipline, game.boardRetryCount);
      }
      this.scheduleLocalQuizTimer();
    });
    this.timedBoardQueues.set(game, run);
    try { await run; } finally { if (this.timedBoardQueues.get(game) === run) this.timedBoardQueues.delete(game); }
  }

  private async paintTournament(game: TRN.TournamentGame) {
    await this.paintTimedBoard(game, async () => {
      this.rememberInlineGame(game, `trn ${game.discipline} ${game.capacity}`);
      const rendered = TRN.renderTournamentView(game);
      rendered.buttons = withReplay(rendered.buttons, `trn ${game.discipline} ${game.capacity}`, game.status === 'finished');
      const fullText = await this.withBotFooter(rendered.text, true);
      let response: any;
      if (game.messageId && game.chatId && !game.chatId.startsWith('inline:')) {
        response = await this.editMessageText(game.chatId, game.messageId, fullText, rendered.buttons, 'MarkdownV2');
      } else if (game.inlineMessageId) {
        response = await this.editInlineMessageText(game.inlineMessageId, fullText, rendered.buttons, 'MarkdownV2');
      } else return true;
      return Boolean(response?.ok || String(response?.description || '').includes('not modified'));
    });
  }

  private async handleTournamentCallback(cb: TelegramCallbackQuery, rawData: string) {
    const parts = rawData.split(':');
    const action = parts[1] || '';
    const userId = String(cb.from.id);
    const userName = cb.from.first_name || cb.from.username || 'لاعب';

    // التهيئة الفورية إذا نقر لاعب على بطاقة إنلاين قبل أو بدون وصول رسالة المحادثة
    if (action === 'auto') {
      const rawDisc = parts[2] || 'general';
      const rawCap = parts[3] || '8';
      const discipline: TRN.TournamentDiscipline = TRN.isValidDiscipline(rawDisc) ? rawDisc : 'general';
      const capacity = TRN.parseCapacity(rawCap);
      const chatKey = cb.message ? String(cb.message.chat.id) : `inline:${cb.inline_message_id || userId}`;

      let existing: TRN.TournamentGame | undefined;
      for (const g of this.tournamentGames.values()) {
        if (cb.message && g.chatId === chatKey && g.messageId === cb.message.message_id) {
          existing = g;
          break;
        }
        if (cb.inline_message_id && g.inlineMessageId === cb.inline_message_id) {
          existing = g;
          break;
        }
      }

      if (!existing) {
        const id = this.newTournamentId();
        existing = TRN.createTournamentLobby(
          id,
          chatKey,
          cb.message?.chat.title || 'البطولة',
          discipline,
          capacity
        );
        if (cb.message) existing.messageId = cb.message.message_id;
        if (cb.inline_message_id) existing.inlineMessageId = cb.inline_message_id;
        this.tournamentGames.set(id, existing);
      }

      const j = TRN.joinTournament(existing, userId, userName);
      if (!j.ok) {
        await this.answerCallbackQuery(cb.id, j.reason || '', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, '✅ انضممت للبطولة الإقصائية!');
      await this.paintTournament(existing);
      return;
    }

    const trnId = parts[2] || '';
    const game = this.tournamentGames.get(trnId);
    if (!game) {
      await this.answerCallbackQuery(cb.id, '⚠️ انتهت صلاحية هذه البطولة — أنشئ بطولة جديدة من البوت.', true);
      return;
    }
    if (cb.inline_message_id && !game.inlineMessageId) {
      game.inlineMessageId = cb.inline_message_id;
    }

    if (game.boardRetryAt !== undefined || this.timedBoardQueues.has(game)) {
      await this.answerCallbackQuery(cb.id, '⏳ دا نحدّث لوحة اللعبة، جرّب بعد شوي');
      return;
    }

    if (action === 'j') {
      const j = TRN.joinTournament(game, userId, userName);
      if (!j.ok) {
        await this.answerCallbackQuery(cb.id, j.reason || '', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, '✅ تم تسجيلك في البطولة!');
      await this.paintTournament(game);
      return;
    }

    if (action === 'l') {
      const lv = TRN.leaveTournament(game, userId);
      if (!lv.ok) {
        await this.answerCallbackQuery(cb.id, lv.reason || '', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, 'تم انسحابك من البطولة.');
      await this.paintTournament(game);
      return;
    }

    if (action === 's') {
      const st = TRN.startTournament(game);
      if (!st.ok) {
        await this.answerCallbackQuery(cb.id, st.reason || '', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, '🎲 انطلقت القرعة والمواجهات الإقصائية!');
      await this.paintTournament(game);
      return;
    }

    if (action === 'a') {
      const optIdx = parseInt(parts[3] || '0', 10);
      const ans = TRN.handleTournamentQuizAnswer(game, userId, optIdx);
      if (!ans.ok) {
        await this.answerCallbackQuery(cb.id, ans.alert || '', Boolean(ans.alert));
        return;
      }
      await this.answerCallbackQuery(cb.id, ans.alert || '');
      if (game.status === 'finished') {
        this.recordTournamentFinish(game);
      }
      if (ans.changed) {
        await this.paintTournament(game);
      }
      return;
    }

    if (action === 'f') {
      const direction = parseInt(parts[3] || '-1', 10);
      const res = TRN.handleTournamentFootballChoice(game, userId, direction);
      if (!res.ok) {
        await this.answerCallbackQuery(cb.id, res.alert || '', Boolean(res.alert));
        return;
      }
      await this.answerCallbackQuery(cb.id, res.alert || '');
      if (game.status === 'finished') this.recordTournamentFinish(game);
      if (res.changed) await this.paintTournament(game);
      return;
    }

    if (action === 'r') {
      const mv = (parts[3] || 'r') as TRN.RpsThrow;
      if (mv !== 'r' && mv !== 'p' && mv !== 's') {
        await this.answerCallbackQuery(cb.id, '');
        return;
      }
      const res = TRN.handleTournamentRpsMove(game, userId, mv);
      if (!res.ok) {
        await this.answerCallbackQuery(cb.id, res.alert || '', Boolean(res.alert));
        return;
      }
      await this.answerCallbackQuery(cb.id, res.alert || '');
      if (game.status === 'finished') {
        this.recordTournamentFinish(game);
      }
      if (res.changed) {
        await this.paintTournament(game);
      }
      return;
    }

    if (action === 'n') {
      const freshId = this.newTournamentId();
      const fresh = TRN.createTournamentLobby(
        freshId,
        game.chatId,
        game.chatName,
        game.discipline,
        game.capacity
      );
      TRN.joinTournament(fresh, userId, userName);
      // لا نحذف لوحة التتويج السابقة في القناة أبداً — نرسل لوحة البطولة الجديدة أسفلها
      if (game.chatId && !game.chatId.startsWith('inline:')) {
        const rendered = TRN.renderTournamentView(fresh);
        const fullText = await this.withBotFooter(rendered.text, true);
        const sent = await this.sendMessage(game.chatId, fullText, rendered.buttons, 'MarkdownV2');
        if (sent?.ok && sent.result?.message_id) {
          fresh.messageId = sent.result.message_id;
          this.tournamentGames.set(freshId, fresh);
          await this.answerCallbackQuery(cb.id, '🏆 نزّلت بطولة إقصائية جديدة أسفل القناة!');
          return;
        }
      }
      if (game.inlineMessageId) {
        fresh.inlineMessageId = game.inlineMessageId;
        this.tournamentGames.set(freshId, fresh);
        await this.answerCallbackQuery(cb.id, '🏆 بدأت بطولة جديدة!');
        await this.paintTournament(fresh);
        return;
      }
      await this.answerCallbackQuery(cb.id, '');
    }
  }

  private async paintArena(game: ARX.ArenaGame) {
    await this.paintTimedBoard(game, async () => {
      this.rememberInlineGame(game, `arx ${game.mode}`);
      const botUser = await this.getBotUsername();
      const text = await this.withBotFooter(ARX.renderArenaText(game), true);
      const kb = withReplay(ARX.renderArenaKeyboard(game, botUser), `arx ${game.mode}`, game.status === 'game_over');
      const ok = (res: any) => Boolean(res?.ok || String(res?.description || '').includes('not modified'));
      if (game.messageId && ok(await this.editMessageText(game.chatId, game.messageId, text, kb, 'MarkdownV2'))) return true;
      if (game.inlineMessageId) return ok(await this.editInlineMessageText(game.inlineMessageId, text, kb, 'MarkdownV2'));
      return !game.messageId;
    });
  }

  private recordArenaFinish(game: ARX.ArenaGame) {
    if (game.rewarded || !game.players.length) return;
    game.rewarded = true;
    const meta = ARX.ARENA_MODES[game.mode];
    if (meta.category === 'duo' && game.players.length === 2 && game.winnerIds.length <= 1)
      this.recordHeadToHead(game.players, game.winnerIds[0], meta.title);
    const ecoId =
      meta.category === 'duo'
        ? 'arena_duo'
        : meta.category === 'team'
          ? 'arena_team'
          : meta.category === 'team3'
            ? 'arena_team3'
            : meta.category === 'team4'
              ? 'arena_team4'
              : 'arena_group';

    const avgOpponentLevel =
      game.players.reduce((s, p) => s + Economy.levelFromXp(this.users.get(p.id)?.xp || 0), 0) /
      Math.max(1, game.players.length);

    for (const p of game.players) {
      const rec = this.ensureUser(p.id, p.name);
      if (!rec.gqStats) rec.gqStats = {};
      const st = rec.gqStats[game.mode] || { games: 0, wins: 0, points: 0 };
      const won = game.winnerIds.includes(p.id);
      st.games += 1;
      st.points += Math.max(0, p.score);
      if (won) st.wins += 1;
      rec.gqStats[game.mode] = st;
      rec.points = (rec.points || 0) + Math.max(1, p.score) + (won ? 3 : 0);
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      const levelBefore = Economy.levelFromXp(rec.xp || 0);
      const perf = won ? 0.9 : 0.45;
      if (won) {
        rec.onlineWins = (rec.onlineWins || 0) + 1;
        const money = Economy.moneyForWin({
          gameId: ecoId,
          performance: perf,
          level: levelBefore,
          opponentLevel: avgOpponentLevel,
          earnedToday: Economy.earnedToday(rec)
        });
        if (money > 0) {
          rec.money = Economy.roundMoney((rec.money || 0) + money);
          Economy.addEarned(rec, money);
        }
      }
      rec.xp = (rec.xp || 0) + Economy.xpForResult(ecoId, won, perf);
      this.users.set(rec.id, rec);
    }
  }

  private async handleArenaCb(cb: TelegramCallbackQuery, data: string) {
    const parts = data.split(':');
    const op = parts[1] || '';
    const tailId = parts[parts.length - 1] || '';
    const modeCandidate = (parts[2] || '') as ARX.ArenaMode;
    const storedInline = cb.inline_message_id
      ? Array.from(this.arenaGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const cbChatId = (/^-?\d{4,}$/.test(tailId) || tailId.startsWith('arx_i_') ? tailId : '') ||
      String(cb.message?.chat.id || '') || storedInline?.chatId ||
      (cb.inline_message_id ? this.inlineSessionChatId('arx', cb.inline_message_id) : '');
    const playerId = String(cb.from.id);
    const playerName = cb.from.first_name || 'لاعب';

    let game = this.arenaGames.get(cbChatId);

    // بناء/استرجاع اللوحة الخالدة إذا كانت جديدة أو ضاعت من الذاكرة
    if (!game && cbChatId && ARX.ARENA_MODES[modeCandidate]) {
      game = ARX.createArenaLobby(cbChatId, cb.message?.chat.title || 'محادثة خاصة', modeCandidate);
      if (cb.message?.message_id && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;
      if (cb.inline_message_id) game.inlineMessageId = cb.inline_message_id;
      this.arenaGames.set(cbChatId, game);
    }

    if (!game) {
      await this.answerCallbackQuery(cb.id, '⚠️ أرسل اللعبة من جديد عبر زر العب بالقناة', true);
      return;
    }

    if (cb.inline_message_id && !game.inlineMessageId) game.inlineMessageId = cb.inline_message_id;
    if (cb.message?.message_id && !game.messageId) game.messageId = cb.message.message_id;

    if (op === 'wait') {
      await this.answerCallbackQuery(cb.id, '⏳ استعد للحظة القادمة!');
      if (!this.timedBoardQueues.has(game)) {
        const now = Date.now();
        if (game.boardRetryAt !== undefined) {
          if (now >= game.boardRetryAt) await this.paintArena(game);
        } else if (game.status === 'memorize' || game.status === 'result') {
          if (game.deadline !== undefined && now >= game.deadline && ARX.tickSingleArenaGame(game, now)) {
            if ((game.status as string) === 'game_over') this.recordArenaFinish(game);
            await this.paintArena(game);
          }
        } else {
          // The wait button is stale: repaint, never time out an unseen turn.
          await this.paintArena(game);
        }
      }
      return;
    }

    if (game.boardRetryAt !== undefined || this.timedBoardQueues.has(game)) {
      await this.answerCallbackQuery(cb.id, '⏳ دا نحدّث لوحة اللعبة، جرّب بعد شوي');
      return;
    }

    if (op === 'j' || op === 'jb' || op === 'jr') {
      const pref = op === 'jb' ? 'blue' : op === 'jr' ? 'red' : undefined;
      const r = ARX.arenaJoin(game, playerId, playerName, pref);
      await this.paintArena(game);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      return;
    }

    if (op === 'st') {
      const r = ARX.arenaStart(game);
      if (!r.ok) {
        await this.answerCallbackQuery(cb.id, r.msg, true);
        return;
      }
      await this.paintArena(game);
      this.scheduleLocalQuizTimer();
      await this.answerCallbackQuery(cb.id, r.msg);
      return;
    }

    if (op === 'nw') {
      const mode = ARX.ARENA_MODES[modeCandidate] ? modeCandidate : game.mode;
      const oldMessageId = game.messageId;
      const fresh = ARX.createArenaLobby(cbChatId, game.chatName || 'المحادثة', mode);
      ARX.arenaJoin(fresh, playerId, playerName);
      fresh.inlineMessageId = game.inlineMessageId;
      this.arenaGames.set(cbChatId, fresh);
      if (fresh.inlineMessageId) {
        await this.paintArena(fresh);
      } else {
        const botUser = await this.getBotUsername();
        const sent = await this.sendMessage(
          cbChatId,
          await this.withBotFooter(ARX.renderArenaText(fresh), true),
          withReplay(ARX.renderArenaKeyboard(fresh, botUser), `arx ${fresh.mode}`, fresh.status === 'game_over'),
          'MarkdownV2'
        );
        if (sent?.result?.message_id) {
          fresh.messageId = sent.result.message_id;
          this.arenaGames.set(cbChatId, fresh);
          await this.retireFinishedBoard(cbChatId, oldMessageId);
        }
      }
      await this.answerCallbackQuery(cb.id, '🆕 تم فتح لوبي مباراة جديدة!');
      return;
    }

    if (op === 'sec') {
      const sec = ARX.arenaInspectSecret(game, playerId);
      await this.answerCallbackQuery(cb.id, sec.alert, true);
      return;
    }

    if (op === 'act') {
      const actType = parts[2] || 'opt';
      const val = parseInt(parts[3] || '0', 10);
      const res = ARX.arenaAction(game, playerId, actType, val);
      if (game.status === 'game_over') {
        this.recordArenaFinish(game);
      }
      await this.paintArena(game);
      this.scheduleLocalQuizTimer();
      await this.answerCallbackQuery(cb.id, res.msg, !res.ok);
      return;
    }
  }

  /** Serialize quiz board updates; failed edits remain retryable after restart. */
  private async paintQuiz(game: GG.QuizGame): Promise<void> {
    const previous = this.quizPaintQueues.get(game) || Promise.resolve();
    const run = previous.catch(() => {}).then(async () => {
      const retrying = game.boardRetryAt !== undefined;
      const startedAt = Date.now();
      const deadline = game.status === 'playing' ? game.roundDeadline : game.status === 'result' ? game.resultDeadline : undefined;
      const remainingBeforeEdit = deadline === undefined ? undefined : Math.max(1_000, deadline - startedAt);
      let delivered = false;
      try {
        delivered = await this.paintQuizOnce(game);
      } catch (error) {
        console.error('Quiz board update failed', game.kind, String((error as Error)?.name || 'Error'));
      }
      if (delivered) {
        const remaining = retrying ? Math.max(1_000, game.boardRetryRemaining || 0) : remainingBeforeEdit;
        if (remaining !== undefined) {
          if (game.status === 'playing') game.roundDeadline = Date.now() + remaining;
          if (game.status === 'result') game.resultDeadline = Date.now() + remaining;
        }
        delete game.boardRetryAt;
        delete game.boardRetryCount;
        delete game.boardRetryRemaining;
      } else {
        const now = Date.now();
        if (!retrying) game.boardRetryRemaining = remainingBeforeEdit;
        game.boardRetryCount = (game.boardRetryCount || 0) + 1;
        game.boardRetryAt = now + Math.min(300_000, 2_000 * 2 ** Math.min(game.boardRetryCount - 1, 8));
        console.warn('Quiz board delivery deferred', game.kind, game.boardRetryCount);
      }
      this.scheduleLocalQuizTimer();
    });
    this.quizPaintQueues.set(game, run);
    try { await run; } finally {
      if (this.quizPaintQueues.get(game) === run) this.quizPaintQueues.delete(game);
    }
  }

  private async paintQuizOnce(game: GG.QuizGame): Promise<boolean> {
    this.rememberInlineGame(game, `gq ${game.speedMode ? 'speed ' : ''}${game.kind}`);
    const text = await this.withBotFooter(GG.renderQuiz(game), true);
    const isCarPhotoRound = game.kind === 'cars' && game.status !== 'lobby' && !game.inlineMessageId && !game.privateMatch;
    const kb = isCarPhotoRound ? [] : withReplay(GG.quizKeyboard(game), `gq ${game.speedMode ? 'speed ' : ''}${game.kind}`, game.status === 'game_over');
    const ok = (response: any) => Boolean(response?.ok || String(response?.description || '').includes('not modified'));
    if (game.privateMatch) {
      let allDelivered = true;
      for (const player of game.players) {
        if (player.dmMessageId) {
          const edited = await this.editMessageText(player.id, player.dmMessageId, text, kb, 'MarkdownV2');
          if (ok(edited)) continue;
          // Do not duplicate messages on rate limits, network errors or transient failures.
          if (!/message to edit not found/i.test(String(edited?.description || ''))) {
            allDelivered = false;
            continue;
          }
        }
        const sent = await this.sendMessage(player.id, text, kb, 'MarkdownV2');
        if (sent?.ok && sent?.result?.message_id) player.dmMessageId = sent.result.message_id;
        else allDelivered = false;
      }
      this.gqGames.set(game.chatId, game);
      return allDelivered;
    }
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, text, kb, 'MarkdownV2');
      if (ok(res)) {
        if (isCarPhotoRound && !(await this.paintCarQuizPhoto(game))) {
          const fallback = await this.editMessageText(game.chatId, game.messageId, text, withReplay(GG.quizKeyboard(game), `gq ${game.speedMode ? 'speed ' : ''}${game.kind}`, game.status === 'game_over'), 'MarkdownV2');
          return ok(fallback);
        }
        return true;
      }
    }
    if (game.inlineMessageId) {
      const res = await this.editInlineMessageText(game.inlineMessageId, text, kb, 'MarkdownV2');
      if (ok(res)) return true;
    }
    if (!game.messageId && !game.inlineMessageId) return true;
    return false;
  }

  /** يعرض سؤال السيارات كصورة حقيقية مع أزرار الخيارات، ويحدّث نفس الصورة بين الجولات. */
  private async paintCarQuizPhoto(game: GG.QuizGame): Promise<boolean> {
    if (!this.token) return false;
    const photoUrl = GG.quizPhotoUrl(game);
    if (!photoUrl) return false;

    let caption = `🚘 *السيارات${game.speedMode ? ' — ⚡ السرعة' : ''}* — الجولة *${game.round}* من *${game.totalRounds}*`;
    if (game.status === 'playing') {
      caption += `\n\n❓ *${GG.toV2(game.deck[game.qIndex][0])}*`;
      caption += game.speedMode
        ? '\n\n⚡ أول إجابة صحيحة فقط تكسب نقطة الجولة'
        : '\n\n✅ كل لاعب يجيب إجابة صحيحة يحصل على نقطة';
    } else if (game.status === 'result') {
      caption += game.lastLine ? `\n\n${GG.toV2(game.lastLine)}` : '\n\n⏳ انتهى وقت الجولة.';
    } else if (game.status === 'game_over') {
      caption += '\n\n🏁 انتهت اللعبة — شوفوا الترتيب باللوحة أعلاه.';
    }
    const keyboard = withReplay(GG.quizKeyboard(game), `gq ${game.speedMode ? 'speed ' : ''}${game.kind}`, game.status === 'game_over');
    const replyMarkup = { inline_keyboard: keyboard };

    try {
      if (game.photoMessageId) {
        const edited = await fetch(`https://api.telegram.org/bot${this.token}/editMessageMedia`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: game.chatId,
            message_id: game.photoMessageId,
            media: { type: 'photo', media: photoUrl, caption, parse_mode: 'MarkdownV2' },
            reply_markup: replyMarkup
          })
        });
        const editedData: any = await edited.json();
        if (editedData?.ok || String(editedData?.description || '').includes('message is not modified')) return true;

        // إذا تعذر تعديل الصورة القديمة، عطّل أزرارها قبل إرسال صورة جديدة حتى لا تبقى إجابات قديمة فعالة.
        await fetch(`https://api.telegram.org/bot${this.token}/editMessageReplyMarkup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: game.chatId, message_id: game.photoMessageId, reply_markup: { inline_keyboard: [] } })
        }).catch(() => undefined);
      }

      const sent = await fetch(`https://api.telegram.org/bot${this.token}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: game.chatId,
          photo: photoUrl,
          caption,
          parse_mode: 'MarkdownV2',
          reply_markup: replyMarkup
        })
      });
      const sentData: any = await sent.json();
      if (sentData?.ok && sentData?.result?.message_id) {
        game.photoMessageId = Number(sentData.result.message_id);
        return true;
      }
    } catch (error) {
      console.warn('Unable to send car quiz photo:', error);
    }
    return false;
  }

  private async paintMM(game: GG.MMGame) {
    this.rememberInlineGame(game, 'gq mm');
    const text = await this.withBotFooter(GG.renderMM(game), true);
    const kb = withReplay(GG.mmKeyboard(game), 'gq mm', game.status === 'game_over');
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, text, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
    if (game.inlineMessageId) {
      const res = await this.editInlineMessageText(game.inlineMessageId, text, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
  }

  /**
   * 🛡️ اللوحة الخالدة: نوع اللعبة ووضعها ومعرّف المحادثة داخل كل زر
   * فلو اللعبة ضاعت من الذاكرة (نظام نام أو لوحة قديمة) — نبنيها من الزر نفسه
   * بلكرفة بدل ما يطلع للاعب «انتهت». عمراً ما تموت لوحة.
   */
  private async handleGroupQuizCb(cb: TelegramCallbackQuery, data: string) {
    const parts = data.split(':');
    const op = parts[0]; // gqj gqs gqa gqn gqv gqskip
    const kindRaw = op === 'gqa' ? parts[2] : parts[1];
    const modeRaw = op === 'gqa' ? parts[3] : parts[2];
    const speedMode = modeRaw === 'speed';
    const kinds = Object.keys(GG.QUIZ_KINDS) as GG.QuizKind[];
    const kind: GG.QuizKind = kinds.includes(kindRaw as GG.QuizKind) ? (kindRaw as GG.QuizKind) : 'general';
    const target = parts[parts.length - 1] || '';
    const storedInline = cb.inline_message_id
      ? Array.from(this.gqGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const cbChatId = (/^-?\d{4,}$/.test(target) || target.startsWith('gq_i_') || target.startsWith('rnd_') ? target : '') ||
      String(cb.message?.chat.id || '') || storedInline?.chatId ||
      (cb.inline_message_id ? this.inlineSessionChatId('gq', cb.inline_message_id) : '');
    const playerId = String(cb.from.id);
    const playerName = cb.from.first_name || 'لاعب';

    let game = this.gqGames.get(cbChatId);

    // 🛡️ اللعبة ضايعة؟ نبني لوحة جديدة بنفس الرسالة ونرجّع اللاعب للوبي
    if (!game) {
      if (!cbChatId) {
        await this.answerCallbackQuery(cb.id, '⚠️ لوحة قديمة — ابعث اللعبة من جديد من صفحتها 🆕', true);
        return;
      }
      const rebuilt = GG.createQuiz(cbChatId, cb.message?.chat.title || 'المحادثة', kind, speedMode, inlinePublisherId(target) || UNKNOWN_GAME_PUBLISHER);
      if (cb.message?.message_id) rebuilt.messageId = cb.message.message_id;
      if (cb.inline_message_id) rebuilt.inlineMessageId = cb.inline_message_id;
      this.gqGames.set(cbChatId, rebuilt);

      if (op === 'gqj') {
        // داس انضم على لوحة ضايعة → ننفذ انضمامه على اللوحة المبنية
        const r = GG.quizJoin(rebuilt, playerId, playerName);
        await this.paintQuiz(rebuilt);
        await this.answerCallbackQuery(cb.id, r.ok ? '✅ اللوحة كانت قديمة — رجّعناها وانضميت منها 🆕' : r.msg, !r.ok);
        return;
      }
      // أي زر آخر → نرجّع لوحة اللوبي؛ لا نحاول الإرسال إلى معرّف خاص اصطناعي.
      await this.paintQuiz(rebuilt);
      if (!cbChatId.startsWith('gq_i_')) {
        await this.sendMessage(cbChatId, '🛡️ هاي اللوحة كانت قديمة — رجّعناها لوبي جديد بنفس الرسالة، انضموا من جديد 👇');
      }
      await this.answerCallbackQuery(cb.id, '🛡️ انبنى لوبي جديد');
      return;
    }

    // اللعبة موجودة — نكمل طبيعي
    game = game as GG.QuizGame;
    // أول دوسة من لوحة إنلاين؟ نربطها بمعرّفها
    if (cb.inline_message_id && !game.inlineMessageId) {
      game.inlineMessageId = cb.inline_message_id;
      this.gqGames.set(cbChatId, game);
    }

    // The result button can repair both a missed timer and an outdated board.
    if (op === 'gqv') {
      await this.answerCallbackQuery(cb.id, '');
      if (this.quizPaintQueues.has(game)) return;
      const now = Date.now();
      if (game.boardRetryAt !== undefined) {
        if (now >= game.boardRetryAt) await this.processOneQuizTimer(game, now);
      } else if (game.status === 'result') {
        if (game.resultDeadline === undefined) game.resultDeadline = now;
        await this.processOneQuizTimer(game, now);
      } else {
        // The message still shows the result, but state already moved on.
        // Repaint without advancing; an unseen, unanswered question gets its full time.
        if (game.status === 'playing' && (game.roundDeadline ?? 0) <= now &&
            game.players.every(player => !player.done)) {
          game.roundDeadline = now + GG.ROUND_MS;
        }
        await this.paintQuiz(game);
      }
      this.scheduleLocalQuizTimer();
      return;
    }

    // Old buttons must not answer a question that hasn't reached the board yet.
    if ((game.boardRetryAt !== undefined || this.quizPaintQueues.has(game)) &&
        (op === 'gqa' || op === 'gqskip' || op === 'gqs' || op === 'gqr')) {
      await this.answerCallbackQuery(cb.id, '⏳ دا نحدّث لوحة اللعبة، جرّب بعد شوي');
      return;
    }

    // ⏭️ ختم الجولة حتى ما تعلق
    if (op === 'gqskip') {
      const allowed = await this.canHostStartGame(cb, game.chatId, game.hostId);
      if (!allowed.ok) {
        await this.answerCallbackQuery(cb.id, '⏭️ بس ناشر اللعبة يقدر يختم الجولة', true);
        return;
      }
      const r = GG.quizSkip(game, playerId);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        await this.paintQuiz(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }

    // 🔄 مباراة عشوائية جديدة مع الخصم نفسه؛ لا نرجع للوبي مجموعة وهمية.
    if (op === 'gqn' && game.privateMatch) {
      const fresh = GG.createQuiz(game.chatId, game.chatName, game.kind, Boolean(game.speedMode));
      fresh.privateMatch = true;
      for (const player of game.players) GG.quizJoin(fresh, player.id, player.name);
      const started = GG.quizStart(fresh);
      if (!started.ok) {
        await this.answerCallbackQuery(cb.id, started.msg, true);
        return;
      }
      this.gqGames.set(game.chatId, fresh);
      await this.paintQuiz(fresh);
      this.scheduleLocalQuizTimer();
      await this.answerCallbackQuery(cb.id, '🔄 بدأت جولة جديدة بينكما!');
      return;
    }

    // 🔄 لعبة جديدة — للناشر فقط: تنحذف اللعبة المنتهية وتنزل الجديدة برسالة جديدة
    if (op === 'gqn') {
      const allowed = await this.canHostStartGame(cb, game.chatId, game.hostId);
      if (!allowed.ok) {
        await this.answerCallbackQuery(cb.id, '🔄 بس ناشر اللعبة يقدر يفتح لعبة جديدة', true);
        return;
      }
      const fresh = GG.createQuiz(
        game.chatId,
        game.chatName,
        game.kind,
        Boolean(game.speedMode),
        game.hostId || playerId
      );
      GG.quizJoin(fresh, playerId, playerName);
      fresh.inlineMessageId = game.inlineMessageId;
      this.gqGames.set(game.chatId, fresh);
      if (game.inlineMessageId) {
        fresh.messageId = game.messageId;
        await this.paintQuiz(fresh);
      } else {
        const oldMessageId = game.messageId;
        const sent = await this.sendMessage(
          game.chatId,
          await this.withBotFooter(GG.renderQuiz(fresh), true),
          withReplay(GG.quizKeyboard(fresh), `gq ${fresh.speedMode ? 'speed ' : ''}${fresh.kind}`, fresh.status === 'game_over'),
          'MarkdownV2'
        );
        if (sent?.ok && sent.result?.message_id) {
          fresh.messageId = sent.result.message_id;
          this.gqGames.set(game.chatId, fresh);
          // اللعبة القديمة المنتهية تنحذف بعد ما نزلت الجديدة بنجاح.
          await this.retireFinishedBoard(game.chatId, oldMessageId);
        } else {
          fresh.messageId = oldMessageId;
          await this.paintQuiz(fresh);
        }
      }
      await this.answerCallbackQuery(cb.id, '🔄 لعبة جديدة — انضموا!');
      return;
    }

    // ▶️ كمّل اللعبة المجمّدة — للناشر فقط
    if (op === 'gqr') {
      const allowed = await this.canHostStartGame(cb, game.chatId, game.hostId);
      if (!allowed.ok) {
        await this.answerCallbackQuery(cb.id, allowed.msg, true);
        return;
      }
      const r = GG.quizResume(game);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        await this.paintQuiz(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }

    // ➕ انضم
    if (op === 'gqj') {
      const r = GG.quizJoin(game, playerId, playerName);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) await this.paintQuiz(game);
      return;
    }

    // 🎮 ابدأ — بس ناشر اللعبة يبدأها
    if (op === 'gqs') {
      if (game.status === 'lobby') {
        const allowed = await this.canHostStartGame(cb, game.chatId, game.hostId);
        if (!allowed.ok) {
          await this.answerCallbackQuery(cb.id, allowed.msg, true);
          return;
        }
      }
      const r = GG.quizStart(game);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        await this.paintQuiz(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }

    // 🅰️ جواب — gqa:<idx>:<kind>:<chatId>
    if (op === 'gqa') {
      const idx = parseInt(parts[1] || '0', 10);
      const r = GG.quizAnswer(game, playerId, playerName, idx);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok && r.msg.startsWith('🚫'));
      if (r.ok) {
        await this.paintQuiz(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }
  }

  // ---------------------------------------------------------------------
  // 🔐 أزرار ماسترمايند (mmj انضم / mms ابدأ / mmd رقم / mmb مسح / mmc تأكيد / mmn جديدة)
  // ---------------------------------------------------------------------

  private async handleMastermindCb(cb: TelegramCallbackQuery, data: string) {
    const tailId = data.split(':').slice(-1)[0] || '';
    const storedInline = cb.inline_message_id
      ? Array.from(this.mmGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const cbChatId = (/^-?\d{4,}$/.test(tailId) || tailId.startsWith('mm_i_') ? tailId : '') ||
      String(cb.message?.chat.id || '') || storedInline?.chatId ||
      (cb.inline_message_id ? this.inlineSessionChatId('mm', cb.inline_message_id) : '');
    const playerId = String(cb.from.id);
    const playerName = cb.from.first_name || 'لاعب';

    let game = this.mmGames.get(cbChatId);

    // 🛡️ لوحة ضايعة؟ نبنيها من جديد بنفس الرسالة ونرجّع اللاعب للوبي
    if (!game) {
      if (!cbChatId) {
        await this.answerCallbackQuery(cb.id, '⚠️ لوحة قديمة — ابعث اللعبة من جديد من صفحتها 🆕', true);
        return;
      }
      const rebuilt = GG.mmCreate(cbChatId, cb.message?.chat.title || 'المحادثة', inlinePublisherId(tailId) || UNKNOWN_GAME_PUBLISHER);
      if (cb.message?.message_id) rebuilt.messageId = cb.message.message_id;
      if (cb.inline_message_id) rebuilt.inlineMessageId = cb.inline_message_id;
      this.mmGames.set(cbChatId, rebuilt);

      if (data.startsWith('mmj:')) {
        const r = GG.mmJoin(rebuilt, playerId, playerName);
        await this.paintMM(rebuilt);
        await this.answerCallbackQuery(cb.id, r.ok ? '✅ اللوحة كانت قديمة — رجّعناها وانضميت منها 🆕' : r.msg, !r.ok);
        return;
      }
      await this.paintMM(rebuilt);
      await this.sendMessage(cbChatId, '🛡️ هاي اللوحة كانت قديمة — رجّعناها لوبي جديد بنفس الرسالة، انضموا من جديد 👇');
      await this.answerCallbackQuery(cb.id, '🛡️ انبنى لوبي جديد');
      return;
    }

    // أول دوسة من لوحة إنلاين؟ نربطها بمعرّفها
    if (cb.inline_message_id && !(game as GG.MMGame).inlineMessageId) {
      (game as GG.MMGame).inlineMessageId = cb.inline_message_id;
      this.mmGames.set(cbChatId, game);
    }

    // 🔄 لعبة جديدة — نبقي نتيجة اللعبة السابقة محفوظة فوق ونرسل لوحة جديدة بأسفلها
    if (data.startsWith('mmn:')) {
      const allowed = await this.canHostStartGame(cb, game.chatId, game.hostId);
      if (!allowed.ok) {
        await this.answerCallbackQuery(cb.id, '🔄 بس ناشر اللعبة يقدر يفتح لعبة جديدة', true);
        return;
      }
      const oldMessageId = game.messageId;
      const fresh = GG.mmCreate(game.chatId, game.chatName, game.hostId || playerId);
      GG.mmJoin(fresh, playerId, playerName);
      this.mmGames.set(game.chatId, fresh);
      const sent = game.chatId
        ? await this.sendMessage(
            game.chatId,
            await this.withBotFooter(GG.renderMM(fresh), true),
            withReplay(GG.mmKeyboard(fresh), 'gq mm', fresh.status === 'game_over'),
            'MarkdownV2'
          )
        : null;
      if (sent?.ok && sent.result?.message_id) {
        fresh.messageId = sent.result.message_id;
        this.mmGames.set(game.chatId, fresh);
        await this.retireFinishedBoard(game.chatId, oldMessageId, fresh.inlineMessageId);
      } else {
        fresh.messageId = game.messageId;
        fresh.inlineMessageId = game.inlineMessageId;
        this.mmGames.set(game.chatId, fresh);
        await this.paintMM(fresh);
      }
      await this.answerCallbackQuery(cb.id, '🔄 رقم سري جديد — انضموا!');
      return;
    }

    if (data.startsWith('mmt:')) {
      const r = GG.mmSkipTurn(game, playerId);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) await this.paintMM(game);
      return;
    }

    if (data.startsWith('mmj:')) {
      const r = GG.mmJoin(game, playerId, playerName);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) await this.paintMM(game);
      return;
    }

    if (data.startsWith('mms:')) {
      const allowed = await this.canHostStartGame(cb, game.chatId, game.hostId);
      if (!allowed.ok) {
        await this.answerCallbackQuery(cb.id, allowed.msg, true);
        return;
      }
      const r = GG.mmStart(game);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) await this.paintMM(game);
      return;
    }

    if (data.startsWith('mmd:')) {
      const digit = data.split(':')[1] || '';
      const r = GG.mmPress(game, playerId, digit);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok && !!r.msg);
      if (r.ok) await this.paintMM(game);
      return;
    }

    if (data.startsWith('mmb:')) {
      const r = GG.mmBack(game, playerId);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok && !!r.msg);
      if (r.ok) await this.paintMM(game);
      return;
    }

    if (data.startsWith('mmc:')) {
      const r = GG.mmConfirm(game, playerId);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        if (r.won || r.stuck) {
          this.recordMastermindFinish(game);
        }
        await this.paintMM(game);
      }
      return;
    }
  }

  // ---------------------------------------------------------------------
  // 📊 إحصائيات الألعاب — تُعرض للكل (صاحب البوت وأي لاعب)، للقراءة فقط.
  // ما تغيّر أي حالة ولا تأثر على أي لعبة شغّالة.
  // ---------------------------------------------------------------------

  /** شريط صغير يبيّن النسبة بشكل مرتب */
  private statBar(part: number, total: number): string {
    if (!total) return '▱▱▱▱▱';
    const filled = Math.max(0, Math.min(5, Math.round((part / total) * 5)));
    return '▰'.repeat(filled) + '▱'.repeat(5 - filled);
  }

  private statPct(part: number, total: number): string {
    if (!total) return '0%';
    return `${Math.round((part / total) * 100)}%`;
  }

  private statMedal(index: number): string {
    return ['🥇', '🥈', '🥉'][index] || `${index + 1}.`;
  }

  /** المباريات الحقيقية فقط (الأمثلة القديمة للتجربة ما تنحسب) */
  private realMatches(): CodenamesGame[] {
    return this.completedGames.filter(g => !String(g.id).startsWith('match_hist_'));
  }

  /** كل أرقام الألعاب بمكان واحد */
  private gameStatsNumbers() {
    const users = Array.from(this.users.values());
    const matches = this.realMatches();
    const active = Array.from(this.games.values()).filter(g => g.status !== 'game_over');

    const blueWins = matches.filter(g => g.winner === 'blue').length;
    const redWins = matches.filter(g => g.winner === 'red').length;
    const assassinLosses = matches.filter(g => g.winReason === 'assassin_triggered').length;

    const solvers = users.filter(u => (u.wordleWins || 0) > 0);
    const solved = users.reduce((sum, u) => sum + (u.wordleWins || 0), 0);
    const totalPoints = users.reduce((sum, u) => sum + (u.points || 0), 0);

    return {
      users,
      matches,
      active,
      blueWins,
      redWins,
      assassinLosses,
      solvers,
      solved,
      totalPoints
    };
  }

  /** 🏆 أكثر اللاعبين فوزاً بمباريات «كود نيمز» (أي فريق) — limit = 0 يعني الكل */
  private codenamesWinBoard(limit = 5): { id: string; name: string; wins: number }[] {
    const tally = new Map<string, { id: string; name: string; wins: number }>();
    for (const g of this.realMatches()) {
      for (const p of g.players || []) {
        if (p.team !== g.winner) continue;
        const key = String(p.id);
        const cur = tally.get(key) || { id: key, name: p.name, wins: 0 };
        cur.wins += 1;
        cur.name = p.name;
        tally.set(key, cur);
      }
    }
    const board = Array.from(tally.values()).sort((a, b) => b.wins - a.wins);
    return limit > 0 ? board.slice(0, limit) : board;
  }

  /**
   * 👤 قسم إحصائية اللاعب نفسه ومقارنته المباشرة بالمتصدرين — كل معلومة بسطر مستقل واضح.
   */
  private buildPersonalComparison(opts: {
    viewerId: string;
    myScore: number;
    myGames: number;
    unitLabel: string;
    statLines: string[];
    board: { id: string; score: number }[];
  }): string {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    if (!opts.viewerId) return '';
    const rec = this.users.get(String(opts.viewerId));
    const myName = rec?.name || 'أنت';
    const rankIdx = opts.board.findIndex(x => String(x.id) === String(opts.viewerId));

    const out: string[] = [
      SEP,
      `👤 *إحصائيتك ومقارنتك بالمتصدرين:*`,
      this.quoteRow('', myName)
    ];

    if (rankIdx >= 0) {
      out.push(`🏅 ترتيبك: *#${rankIdx + 1}* من *${opts.board.length}*`);
    } else {
      out.push(`🏅 ترتيبك: غير مصنّف بعد`);
    }

    for (const ln of opts.statLines) {
      if (ln) out.push(ln);
    }

    if (!opts.board.length) {
      out.push(`📊 المقارنة: لا يوجد متصدر بعد — العب جولة وتصدّر!`);
    } else if (rankIdx === 0) {
      const lead = opts.board[1] ? opts.myScore - opts.board[1].score : -1;
      if (lead > 0) {
        out.push(`🥇 الصدارة: أنت المركز الأول بفارق *${lead} ${opts.unitLabel}* عن الثاني`);
      } else {
        out.push(`🥇 الصدارة: أنت في المركز الأول بـ *${opts.myScore} ${opts.unitLabel}*`);
      }
    } else if (!opts.myGames) {
      out.push(`📊 المتصدر الأول: *${opts.board[0].score} ${opts.unitLabel}*`);
    } else {
      const gap = opts.board[0].score - opts.myScore;
      if (gap <= 0) {
        out.push(`🥇 المقارنة: متعادل مع المركز الأول بـ *${opts.myScore} ${opts.unitLabel}*`);
      } else {
        out.push(`📊 الفرق عن المركز الأول: *${gap} ${opts.unitLabel}*`);
      }
    }

    return out.join('\n');
  }

  /** نصوص الإحصائيات: كل بند بسطر مستقل — عامة أولاً + المتصدرون + خط كامل + إحصائيتك ومقارنتك */
  private async buildGameStats(section: string, viewerId = ''): Promise<{ text: string; keyboard: any[][] }> {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    const n = this.gameStatsNumbers();
    const backStats = [{ text: '🔙 رجوع للإحصائيات', callback_data: 'gstat:main' }];

    if (section === 'cat:group' || section === 'cat:guess') {
      const list = BOT_GAMES.filter(g => g.category === 'group');
      const kb: any[][] = [];
      for (let i = 0; i < list.length; i += 2) {
        const row: any[] = [{ text: `${list[i].emoji} ${list[i].title}`, callback_data: `gstat:f:${list[i].id}` }];
        if (list[i + 1]) {
          row.push({ text: `${list[i + 1].emoji} ${list[i + 1].title}`, callback_data: `gstat:f:${list[i + 1].id}` });
        }
        kb.push(row);
      }
      kb.push(backStats);
      return {
        text: `🎉 *إحصائيات الألعاب الجماعية*\n${SEP}\nاختر اللعبة لعرض إحصائياتها ومقارنتك بالمتصدرين:`,
        keyboard: kb
      };
    }

    const fromGame = section.startsWith('g:');
    const fromHub = section.startsWith('f:');
    const gameId = fromGame || fromHub ? section.slice(2) : section === 'cn' ? 'codenames' : '';
    const backRow = fromGame
      ? [{ text: '🔙 رجوع للعبة', callback_data: `hub:g:${gameId}` }]
      : fromHub
        ? (() => {
            const gCard = findBotGame(gameId);
            if (gCard && gCard.category === 'group') {
              return [{ text: '🔙 رجوع للجماعية', callback_data: 'gstat:cat:group' }];
            }
            return backStats;
          })()
        : backStats;

    const myRec = viewerId ? this.users.get(String(viewerId)) : undefined;

    // ⚽ إحصائيات بطولة كرة القدم الفردية (مواجهات خروج المغلوب)
    if (gameId === 'football_tournament') {
      const rows = n.users
        .map(u => ({ u, st: u.gqStats?.football_tournament || { games: 0, wins: 0, points: 0 } }))
        .filter(x => x.st.games > 0)
        .sort((a, b) => b.st.wins - a.st.wins || b.st.points - a.st.points);
      const totalGames = rows.reduce((sum, row) => sum + row.st.games, 0);
      const totalWins = rows.reduce((sum, row) => sum + row.st.wins, 0);
      const top = rows.slice(0, 10);
      const leaders = top.length
        ? top.map((row, i) => this.quoteRow(i + 1, row.u.name, `(🏆 ${row.st.wins} لقب • 🎮 ${row.st.games} بطولة)`)).join('\n')
        : '_لا توجد نتائج مكتملة بعد_';
      const mine = myRec?.gqStats?.football_tournament || { games: 0, wins: 0, points: 0 };
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: mine.wins,
        myGames: mine.games,
        unitLabel: 'لقب',
        statLines: [
          `🎮 بطولاتك المكتملة: *${mine.games}*`,
          `🏆 ألقابك: *${mine.wins}*`,
          `🎯 نسبة التتويج: *${this.statPct(mine.wins, mine.games)}*`
        ],
        board: rows.map(row => ({ id: row.u.id, score: row.st.wins }))
      });
      return {
        text:
          `⚽ *إحصائيات بطولة كرة القدم الفردية*\n` +
          `👥 اللاعبون المشاركون: *${rows.length}*\n` +
          `🎮 إجمالي المشاركات المكتملة: *${totalGames}*\n` +
          `🏆 إجمالي ألقاب الأفراد: *${totalWins}*\n\n` +
          `🥇 *أكثر اللاعبين تتويجاً:*\n${leaders}` +
          (bottom ? `\n${bottom}` : ''),
        keyboard: [backRow]
      };
    }

    // 🎉 1) الألعاب الجماعية
    const gqKind = gameId ? TelegramBotManager.GQ_GAME_KIND[gameId] : undefined;
    if (gqKind) {
      const meta = GG.QUIZ_KINDS[gqKind];
      const rows = n.users
        .map(u => ({ u, st: this.userGqStat(u, gqKind) }))
        .filter(x => x.st.games > 0)
        .sort((a, b) => b.st.wins - a.st.wins || b.st.points - a.st.points);

      const totalParticipations = rows.reduce((s, x) => s + x.st.games, 0);
      const totalWins = rows.reduce((s, x) => s + x.st.wins, 0);
      const totalPts = rows.reduce((s, x) => s + x.st.points, 0);
      const top = rows.slice(0, 10);

      const lines = top.length
        ? top
            .map((x, i) => this.quoteRow(i + 1, x.u.name, `(🏆 ${x.st.wins} فوز • ⭐ ${x.st.points} نقطة)`)).join('\n')
        : '_لا يوجد متصدرون بعد_';

      const mySt = myRec ? this.userGqStat(myRec, gqKind) : { games: 0, wins: 0, points: 0 };
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: mySt.wins,
        myGames: mySt.games,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${mySt.games}*`,
          `🏆 فوزك: *${mySt.wins}*`,
          `⭐ نقاطك: *${mySt.points}*`,
          `🎯 نسبة الفوز: *${this.statPct(mySt.wins, mySt.games)}*`
        ],
        board: rows.map(x => ({ id: x.u.id, score: x.st.wins }))
      });

      const text =
        `${meta.emoji} *إحصائيات ${meta.title}*\n` +
        `👥 اللاعبون المشاركون: *${rows.length}*\n` +
        `🎮 المشاركات المكتملة: *${totalParticipations}*\n` +
        `🏆 إجمالي مرات الفوز: *${totalWins}*\n` +
        `⭐ إجمالي الإجابات الصحيحة: *${totalPts}*\n\n` +
        `🥇 *المتصدرون:*\n${lines}` +
        (bottom ? `\n${bottom}` : '');

      return { text, keyboard: [backRow] };
    }

    // 🕵️ إحصائيات المافيا
    if (gameId === 'mafia') {
      const players = n.users
        .filter(u => (u.mfGames || 0) > 0)
        .sort((a, b) => (b.mfWins || 0) - (a.mfWins || 0));
      const totalPlayed = players.reduce((acc, u) => acc + (u.mfGames || 0), 0);
      const totalWins = players.reduce((acc, u) => acc + (u.mfWins || 0), 0);
      const top = players.slice(0, 10);
      const lines = top.length
        ? top.map((u, i) => this.quoteRow(i + 1, u.name, `(🏆 ${u.mfWins || 0} فوز)`)).join('\n')
        : '_لا يوجد متصدرون بعد_';
      const myGames = myRec?.mfGames || 0;
      const myWins = myRec?.mfWins || 0;
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: myWins,
        myGames,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${myGames}*`,
          `🏆 فوزك: *${myWins}*`,
          `🎯 نسبة الفوز: *${this.statPct(myWins, myGames)}*`
        ],
        board: players.map(u => ({ id: u.id, score: u.mfWins || 0 }))
      });
      const text =
        `🕵️ *إحصائيات المافيا*\n` +
        `👥 اللاعبون المشاركون: *${players.length}*\n` +
        `🎮 المشاركات المكتملة: *${totalPlayed}*\n` +
        `🏆 إجمالي مرات الفوز: *${totalWins}*\n\n` +
        `🥇 *المتصدرون:*\n${lines}` +
        (bottom ? `\n${bottom}` : '');
      return { text, keyboard: [backRow] };
    }

    // 🚀 إحصائيات أمونغ أس مدمجة بصفحة اللعبة
    if (gameId === 'among_us') {
      const players = n.users
        .filter(u => (u.amongUsGames || 0) > 0)
        .sort((a, b) => (b.amongUsWins || 0) - (a.amongUsWins || 0) || (b.amongUsTasks || 0) - (a.amongUsTasks || 0));
      const totalWins = players.reduce((sum, u) => sum + (u.amongUsWins || 0), 0);
      const totalTasks = players.reduce((sum, u) => sum + (u.amongUsTasks || 0), 0);
      const top = players.slice(0, 10);
      const leaders = top.length
        ? top.map((u, i) => this.quoteRow(i + 1, u.name, `(🏆 ${u.amongUsWins || 0} فوز • 🧰 ${u.amongUsTasks || 0} مهمة)`)).join('\n')
        : '_لا توجد نتائج مكتملة بعد_';
      const myGames = myRec?.amongUsGames || 0;
      const myWins = myRec?.amongUsWins || 0;
      const myTasks = myRec?.amongUsTasks || 0;
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: myWins,
        myGames,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${myGames}*`,
          `🏆 فوزك: *${myWins}*`,
          `🧰 مهامك المكتملة: *${myTasks}*`,
          `🔪 انتصاراتك كمحتال: *${myRec?.amongUsImpostorWins || 0}*`,
          `🧑‍🚀 انتصاراتك كطاقم: *${myRec?.amongUsCrewWins || 0}*`,
          `🚪 مرات إخراجك بالتصويت: *${myRec?.amongUsEjections || 0}*`,
          `🎯 نسبة الفوز: *${this.statPct(myWins, myGames)}*`
        ],
        board: players.map(u => ({ id: u.id, score: u.amongUsWins || 0 }))
      });
      const text =
        `🚀 *إحصائيات أمونغ أس — مهمة الطاقم*\n` +
        `👥 اللاعبون المشاركون: *${players.length}*\n` +
        `🎮 المباريات المكتملة: *${this.amongUsCompletedMatches}*\n` +
        `🏆 إجمالي انتصارات اللاعبين: *${totalWins}*\n` +
        `🧰 المهام المكتملة: *${totalTasks}*\n\n` +
        `🥇 *المتصدرون:*\n${leaders}` +
        (bottom ? `\n${bottom}` : '');
      return { text, keyboard: [backRow] };
    }

    // 🎭 إحصائيات منو برا السالفة؟
    if (gameId === 'out_of_loop') {
      const players = n.users
        .filter(u => (u.oolGames || 0) > 0)
        .sort((a, b) => (b.oolWins || 0) - (a.oolWins || 0));
      const totalPlayed = players.reduce((acc, u) => acc + (u.oolGames || 0), 0);
      const totalWins = players.reduce((acc, u) => acc + (u.oolWins || 0), 0);
      const top = players.slice(0, 10);
      const lines = top.length
        ? top.map((u, i) => this.quoteRow(i + 1, u.name, `(🏆 ${u.oolWins || 0} فوز)`)).join('\n')
        : '_لا يوجد متصدرون بعد_';
      const myGames = myRec?.oolGames || 0;
      const myWins = myRec?.oolWins || 0;
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: myWins,
        myGames,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${myGames}*`,
          `🏆 فوزك: *${myWins}*`,
          `🎯 نسبة الفوز: *${this.statPct(myWins, myGames)}*`
        ],
        board: players.map(u => ({ id: u.id, score: u.oolWins || 0 }))
      });
      const text =
        `🎭 *إحصائيات منو برا السالفة؟*\n` +
        `👥 اللاعبون المشاركون: *${players.length}*\n` +
        `🎮 المشاركات المكتملة: *${totalPlayed}*\n` +
        `🏆 إجمالي مرات الفوز: *${totalWins}*\n\n` +
        `🥇 *المتصدرون:*\n${lines}` +
        (bottom ? `\n${bottom}` : '');
      return { text, keyboard: [backRow] };
    }

    // 🤝 منو يعرف الثاني أكثر؟
    if (gameId === 'who_knows') {
      const players = n.users
        .filter(u => (u.wkGames || 0) > 0)
        .sort((a, b) => (b.wkWins || 0) - (a.wkWins || 0) || (b.wkCorrect || 0) - (a.wkCorrect || 0));
      const totalPlayed = players.reduce((acc, u) => acc + (u.wkGames || 0), 0);
      const totalWins = players.reduce((acc, u) => acc + (u.wkWins || 0), 0);
      const totalCards = players.reduce((acc, u) => acc + (u.wkCorrect || 0), 0);
      const top = players.slice(0, 10);

      const lines = top.length
        ? top
            .map((u, i) =>
              this.quoteRow(i + 1, u.name, `(🏆 ${u.wkWins || 0} فوز • 🃏 ${u.wkCorrect || 0} بطاقة صح)`)
            )
            .join('\n')
        : '_لا يوجد متصدرون بعد_';

      const myGames = myRec?.wkGames || 0;
      const myWins = myRec?.wkWins || 0;
      const myCards = myRec?.wkCorrect || 0;
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: myWins,
        myGames,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${myGames}*`,
          `🏆 فوزك: *${myWins}*`,
          `🃏 بطاقاتك الصحيحة: *${myCards}*`,
          `🎯 نسبة الفوز: *${this.statPct(myWins, myGames)}*`
        ],
        board: players.map(u => ({ id: u.id, score: u.wkWins || 0 }))
      });

      const text =
        `🤝 *إحصائيات منو يعرف الثاني أكثر؟*\n` +
        `👥 اللاعبون المشاركون: *${players.length}*\n` +
        `🎮 المشاركات المكتملة: *${totalPlayed}*\n` +
        `🏆 إجمالي مرات الفوز: *${totalWins}*\n` +
        `🃏 إجمالي البطاقات الصحيحة: *${totalCards}*\n\n` +
        `🥇 *المتصدرون:*\n${lines}` +
        (bottom ? `\n${bottom}` : '');

      return { text, keyboard: [backRow] };
    }

    // 🏟️ إحصائيات جميع الألعاب التفاعلية الـ 25 الجديدة (1v1 / 2v2 / 3v3 / 4v4 / الجماعية)
    if (gameId && ARX.ARENA_MODES[gameId as ARX.ArenaMode]) {
      const meta = ARX.ARENA_MODES[gameId as ARX.ArenaMode];
      const rows = n.users
        .map(u => ({ u, st: u.gqStats?.[meta.mode] || { games: 0, wins: 0, points: 0 } }))
        .filter(x => x.st.games > 0)
        .sort((a, b) => b.st.wins - a.st.wins || b.st.points - a.st.points);

      const totalParticipations = rows.reduce((s, x) => s + x.st.games, 0);
      const totalWins = rows.reduce((s, x) => s + x.st.wins, 0);
      const totalPts = rows.reduce((s, x) => s + x.st.points, 0);
      const top = rows.slice(0, 10);

      const lines = top.length
        ? top
            .map((x, i) => this.quoteRow(i + 1, x.u.name, `(🏆 ${x.st.wins} فوز • ⭐ ${x.st.points} نقطة)`))
            .join('\n')
        : '_لا يوجد متصدرون بعد_';

      const mySt = myRec?.gqStats?.[meta.mode] || { games: 0, wins: 0, points: 0 };
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: mySt.wins,
        myGames: mySt.games,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${mySt.games}*`,
          `🏆 فوزك: *${mySt.wins}*`,
          `⭐ نقاطك: *${mySt.points}*`,
          `🎯 نسبة الفوز: *${this.statPct(mySt.wins, mySt.games)}*`
        ],
        board: rows.map(x => ({ id: x.u.id, score: x.st.wins }))
      });

      const text =
        `${meta.emoji} *إحصائيات ${meta.title}*\n` +
        `👥 اللاعبون المشاركون: *${rows.length}*\n` +
        `🎮 المشاركات المكتملة: *${totalParticipations}*\n` +
        `🏆 إجمالي مرات الفوز: *${totalWins}*\n` +
        `⭐ إجمالي النقاط: *${totalPts}*\n\n` +
        `🥇 *المتصدرون:*\n${lines}` +
        (bottom ? `\n${bottom}` : '');

      return { text, keyboard: [backRow] };
    }

    // 🎵 4) خمّن الأغنية (الأغاني العربية + الإنجليزية معاً)
    if (gameId === 'guess_song') {
      const songStat = (u: BotUserRecord) => {
        const ar = u.gqStats?.song_ar || { games: 0, wins: 0, points: 0 };
        const en = u.gqStats?.song_en || { games: 0, wins: 0, points: 0 };
        return {
          games: ar.games + en.games + (u.guessSongGames || 0),
          wins: ar.wins + en.wins + (u.guessSongWins || 0),
          points: ar.points + en.points + (u.guessSongWins || 0) * 10
        };
      };
      const rows = n.users
        .map(u => ({ u, st: songStat(u) }))
        .filter(x => x.st.games > 0)
        .sort((a, b) => b.st.wins - a.st.wins || b.st.points - a.st.points);

      const totalParticipations = rows.reduce((s, x) => s + x.st.games, 0);
      const totalWins = rows.reduce((s, x) => s + x.st.wins, 0);
      const totalPts = rows.reduce((s, x) => s + x.st.points, 0);
      const top = rows.slice(0, 10);

      const lines = top.length
        ? top
            .map((x, i) => this.quoteRow(i + 1, x.u.name, `(🏆 ${x.st.wins} فوز • ⭐ ${x.st.points} نقطة)`))
            .join('\n')
        : '_لا يوجد متصدرون بعد_';

      const mySt = myRec ? songStat(myRec) : { games: 0, wins: 0, points: 0 };
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: mySt.wins,
        myGames: mySt.games,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${mySt.games}*`,
          `🏆 فوزك: *${mySt.wins}*`,
          `⭐ نقاطك: *${mySt.points}*`,
          `🎯 نسبة الفوز: *${this.statPct(mySt.wins, mySt.games)}*`
        ],
        board: rows.map(x => ({ id: x.u.id, score: x.st.wins }))
      });

      const text =
        `🎵 *إحصائيات الأغاني*\n` +
        `👥 اللاعبون المشاركون: *${rows.length}*\n` +
        `🎮 المشاركات المكتملة: *${totalParticipations}*\n` +
        `🏆 إجمالي مرات الفوز: *${totalWins}*\n` +
        `⭐ إجمالي الإجابات الصحيحة: *${totalPts}*\n\n` +
        `🥇 *المتصدرون:*\n${lines}` +
        (bottom ? `\n${bottom}` : '');

      return { text, keyboard: [backRow] };
    }

    // ⚔️ 5) كود نيمز (خاص بالأشخاص فقط)
    if (gameId === 'codenames') {
      const spyWins = new Map<string, { name: string; wins: number }>();
      const uniquePlayers = new Set<string>();
      for (const g of n.matches) {
        for (const p of g.players || []) {
          uniquePlayers.add(String(p.id));
          if (p.role !== 'spymaster' || p.team !== g.winner) continue;
          const key = String(p.id);
          const cur = spyWins.get(key) || { name: p.name, wins: 0 };
          cur.wins += 1;
          cur.name = p.name;
          spyWins.set(key, cur);
        }
      }
      const topSpies = Array.from(spyWins.values())
        .sort((a, b) => b.wins - a.wins)
        .slice(0, 5);

      const fullBoard = this.codenamesWinBoard(0);
      const winBoard = fullBoard.slice(0, 5);

      const spyLines = topSpies.length
        ? topSpies
            .map((s, i) => this.quoteRow(i + 1, s.name, `(${s.wins} فوز)`)).join('\n')
        : '_لا يوجد جواسيس متصدرون بعد_';

      const winLines = winBoard.length
        ? winBoard
            .map((w, i) => this.quoteRow(i + 1, w.name, `(🏆 ${w.wins} فوز)`)).join('\n')
        : '_لا يوجد متصدرون بعد_';

      const myId = String(viewerId);
      const mine = viewerId ? n.matches.filter(g => (g.players || []).some(p => String(p.id) === myId)) : [];
      const myWins = mine.filter(g => (g.players || []).some(p => String(p.id) === myId && p.team === g.winner)).length;
      const mySpyWins = mine.filter(g =>
        (g.players || []).some(p => String(p.id) === myId && p.team === g.winner && p.role === 'spymaster')
      ).length;

      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: myWins,
        myGames: mine.length,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${mine.length}*`,
          `🏆 فوزك: *${myWins}*`,
          `🕵️ فوزك كجاسوس: *${mySpyWins}*`,
          `👤 فوزك كعميل: *${myWins - mySpyWins}*`,
          `🎯 نسبة الفوز: *${this.statPct(myWins, mine.length)}*`
        ],
        board: fullBoard.map(w => ({ id: w.id, score: w.wins }))
      });

      const text =
        `⚔️ *إحصائيات كود نيمز*\n` +
        `👥 اللاعبون المشاركون: *${uniquePlayers.size}*\n` +
        `🏁 المباريات المكتملة: *${n.matches.length}*\n` +
        `🔵 فوز الفريق الأزرق: *${n.blueWins}*\n` +
        `🔴 فوز الفريق الأحمر: *${n.redWins}*\n` +
        `💀 الخسارة ببطاقة القاتل: *${n.assassinLosses}*\n\n` +
        `🏆 *أكثر اللاعبين فوزاً:*\n${winLines}\n\n` +
        `🕵️ *أفضل الجواسيس:*\n${spyLines}` +
        (bottom ? `\n${bottom}` : '');

      return { text, keyboard: [backRow] };
    }

    // ✊ 6) حجرة ورقة مقص
    if (gameId === 'rps') {
      const players = n.users
        .filter(u => (u.rpsGames || 0) > 0)
        .sort((a, b) => (b.rpsWins || 0) - (a.rpsWins || 0));
      const totalGames = players.reduce((s, u) => s + (u.rpsGames || 0), 0);
      const totalWins = players.reduce((s, u) => s + (u.rpsWins || 0), 0);
      const topPlayers = players.slice(0, 10);

      const lines = topPlayers.length
        ? topPlayers
            .map((u, i) => {
              const games = u.rpsGames || 0;
              const wins = u.rpsWins || 0;
              const pct = games ? Math.round((wins / games) * 100) : 0;
              return this.quoteRow(i + 1, u.name, `(🏆 ${wins} فوز • ${pct}%)`);
            }).join('\n')
        : '_لا يوجد متصدرون بعد_';

      const myGames = myRec?.rpsGames || 0;
      const myWins = myRec?.rpsWins || 0;
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: myWins,
        myGames,
        unitLabel: 'فوز',
        statLines: [
          `🎮 مبارياتك: *${myGames}*`,
          `🏆 فوزك: *${myWins}*`,
          `🎯 نسبة الفوز: *${this.statPct(myWins, myGames)}*`
        ],
        board: players.map(u => ({ id: u.id, score: u.rpsWins || 0 }))
      });

      const text =
        `✊ *إحصائيات حجرة ورقة مقص*\n` +
        `👥 اللاعبون المشاركون: *${players.length}*\n` +
        `🎮 المشاركات المكتملة: *${totalGames}*\n` +
        `🏆 إجمالي مرات الفوز: *${totalWins}*\n\n` +
        `🥇 *المتصدرون:*\n${lines}` +
        (bottom ? `\n${bottom}` : '');

      return { text, keyboard: [backRow] };
    }

        // 🏆 لوحة الأبطال الشاملة
    if (section === 'top') {
      const pointsBoard = n.users
        .filter(u => (u.points || 0) > 0)
        .sort((a, b) => (b.points || 0) - (a.points || 0));
      const topPoints = pointsBoard.slice(0, 10);

      const pointsLines = topPoints.length
        ? topPoints
            .map((u, i) => this.quoteRow(i + 1, u.name, `(⭐ ${u.points || 0} نقطة)`)).join('\n')
        : '_لا يوجد متصدرون بعد_';

      const myPts = myRec?.points || 0;
      const myGames = myRec?.onlineGames || 0;
      const myWins = myRec?.onlineWins || 0;
      const bottom = this.buildPersonalComparison({
        viewerId,
        myScore: myPts,
        myGames: myGames + myPts,
        unitLabel: 'نقطة',
        statLines: [
          `⭐ نقاطك الكلية: *${myPts}*`,
          `🎮 مبارياتك: *${myGames}*`,
          `🏆 فوزك: *${myWins}*`
        ],
        board: pointsBoard.map(u => ({ id: u.id, score: u.points || 0 }))
      });

      const text =
        `🏆 *لوحة الأبطال*\n` +
        `👥 اللاعبون المسجلون: *${pointsBoard.length}*\n` +
        `⭐ مجموع نقاط اللاعبين: *${n.totalPoints}*\n\n` +
        `🥇 *الأكثر نقاطاً:*\n${pointsLines}` +
        (bottom ? `\n${bottom}` : '');

      return { text, keyboard: [backStats] };
    }

    // 📊 الشاشة الرئيسية للإحصائيات
    const poetSolved = n.users.reduce((sum, u) => sum + (u.poetWins || 0), 0);
    const gqTotal = n.users.reduce((s, u) => {
      if (!u.gqStats) return s;
      return s + Object.values(u.gqStats).reduce((acc, v) => acc + (v.games || 0), 0);
    }, 0);
    const mmTotal = n.users.reduce((s, u) => s + (u.mmGames || 0), 0);
    const soloPlayed = n.users.reduce(
      (s, u) =>
        s +
        (u.mathGames || 0) +
        (u.guessSongGames || 0),
      0
    );
    const rpsPlayed = n.users.reduce((s, u) => s + (u.rpsGames || 0), 0);
    const totalCompleted = n.matches.length + n.solved + poetSolved + soloPlayed + rpsPlayed + gqTotal + mmTotal;

    const pointsBoard = n.users
      .filter(u => (u.points || 0) > 0)
      .sort((a, b) => (b.points || 0) - (a.points || 0));
    const topPoints = pointsBoard.slice(0, 5);
    const topLines = topPoints.length
      ? topPoints
          .map((u, i) => this.quoteRow(i + 1, u.name, `(⭐ ${u.points || 0} نقطة)`)).join('\n')
      : '_لا يوجد متصدرون بعد_';

    const myPts = myRec?.points || 0;
    const myGames = myRec?.onlineGames || 0;
    const myWins = myRec?.onlineWins || 0;
    const bottom = this.buildPersonalComparison({
      viewerId,
      myScore: myPts,
      myGames: myGames + myPts,
      unitLabel: 'نقطة',
      statLines: [
        `⭐ نقاطك: *${myPts}*`,
        `🎮 مبارياتك: *${myGames}*`,
        `🏆 فوزك: *${myWins}*`
      ],
      board: pointsBoard.map(u => ({ id: u.id, score: u.points || 0 }))
    });

    const text =
      `📊 *إحصائيات الألعاب*\n` +
      `👥 اللاعبون: *${n.users.length}*\n` +
      `🎮 المشاركات المكتملة: *${totalCompleted}*\n` +
      `⚔️ مباريات كود نيمز: *${n.matches.length}*\n` +
      `🎉 الألعاب الجماعية: *${gqTotal + mmTotal}*\n` +
      `✊ حجرة ورقة مقص: *${rpsPlayed}*\n` +
      `🧩 الكلمات المحلولة: *${n.solved}*\n\n` +
      `🏆 *أقوى 5 لاعبين بالنقاط:*\n${topLines}` +
      (bottom ? `\n${bottom}` : '');

    const keyboard: any[][] = [
      [
        { text: '🎉 إحصائيات الجماعية', callback_data: 'gstat:cat:group' },
        { text: '🏆 لوحة الأبطال', callback_data: 'gstat:top' }
      ],
      [
        { text: '⚔️ كود نيمز', callback_data: 'gstat:cn' },
        { text: '✊ حجرة ورقة مقص', callback_data: 'gstat:f:rps' }
      ],
      [{ text: '🔙 رجوع', callback_data: 'hub:main' }],
      [{ text: '👑 لوحة التحكم', callback_data: 'admin:panel' }]
    ];

    return { text, keyboard };
  }

  // ---------------------------------------------------------------------
  // 💰 الفلوس والمستوى: كل معلومة بسطر مستقل بدون زر «ملفي» منفصل
  // ---------------------------------------------------------------------

  private buildRanking(section: string, viewerId: string): { text: string; keyboard: any[][] } {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    if (section === 'menu') {
      return {
        text: `🏅 *المتصدرون*\n${SEP}\nاختر التصنيف لعرض المتصدرين ومقارنتك بهم:`,
        keyboard: [
          [{ text: '💵 متصدرين بالفلوس', callback_data: 'rank:money' }],
          [{ text: '🎖️ متصدرين بالمستوى', callback_data: 'rank:level' }],
          [{ text: '🔙 رجوع', callback_data: 'hub:main' }]
        ]
      };
    }

    const users = Array.from(this.users.values()).filter(u => !u.banned);
    const rich = users
      .filter(u => (u.money || 0) > 0)
      .sort((a, b) => (b.money || 0) - (a.money || 0));
    const ranked = users
      .filter(u => (u.xp || 0) > 0 || (u.onlineGames || 0) > 0)
      .sort((a, b) => (b.xp || 0) - (a.xp || 0) || (b.onlineWins || 0) - (a.onlineWins || 0));

    const myRec = this.users.get(String(viewerId));

    // 🎖️ متصدرين بالمستوى — كل بند بسطر مستقل واضح
    if (section === 'level') {
      const top = ranked.slice(0, 5);
      const lines = top.length
        ? top
            .map((u, i) => {
              const p = Economy.levelProgress(u.xp || 0);
              return this.quoteRow(
                i + 1,
                u.name,
                `(مستوى ${p.level} • ${u.xp || 0} XP)`
              );
            }).join('\n')
        : '_لا يوجد متصدرون بالمستوى بعد_';

      const myXp = myRec?.xp || 0;
      const p2 = Economy.levelProgress(myXp);
      const g2 = myRec?.onlineGames || 0;
      const w2 = myRec?.onlineWins || 0;
      const myIdx = myRec ? ranked.findIndex(u => u.id === myRec.id) : -1;

      let cmpLine = '📊 المقارنة: لا يوجد متصدر بعد — العب أول مباراة وتصدّر!';
      if (top.length) {
        if (myIdx === 0) {
          const leadXp = top[1] ? myXp - (top[1].xp || 0) : -1;
          cmpLine = leadXp > 0
            ? `🥇 الصدارة: أنت المركز الأول بفارق *+${leadXp} XP* عن الثاني`
            : `🥇 الصدارة: أنت في المركز الأول بالمستوى!`;
        } else {
          const xpGap = (top[0].xp || 0) - myXp;
          cmpLine = xpGap <= 0 && myXp > 0
            ? `🥇 المقارنة: متعادل مع المركز الأول بـ *${myXp} XP*`
            : `📊 الفرق عن المركز الأول: *${Math.max(1, xpGap)} XP*`;
        }
      }

      const myBlock = [
        `👤 *إحصائيتك ومقارنتك بالمتصدرين:*`,
        this.quoteRow('', myRec?.name || 'أنت'),
        myIdx >= 0 ? `🏅 ترتيبك: *#${myIdx + 1}* من *${ranked.length}*` : `🏅 ترتيبك: غير مصنّف بعد`,
        `🎖️ مستواك: *${p2.level}* (${Economy.levelTitle(p2.level)})`,
        `✨ خبرتك الحالية: *${p2.into}* من *${p2.span} XP*`,
        `⏳ المتبقي للمستوى القادم: *${p2.left} XP*`,
        `🎮 مبارياتك: *${g2}*`,
        `🏆 فوزك: *${w2}*`,
        `🎯 نسبة الفوز: *${this.statPct(w2, g2)}*`,
        cmpLine
      ].join('\n');

      const text = [
        `🎖️ *متصدرين بالمستوى*`,
        lines,
        SEP,
        myBlock
      ].join('\n');

      return {
        text,
        keyboard: [
          [{ text: '💵 متصدرين بالفلوس', callback_data: 'rank:money' }],
          [{ text: '🔙 رجوع', callback_data: 'hub:main' }]
        ]
      };
    }

    // 💰 متصدرين بالفلوس — كل بند بسطر مستقل واضح
    const top = rich.slice(0, 5);
    const lines = top.length
      ? top
          .map((u, i) => {
            const level = Economy.levelFromXp(u.xp || 0);
            return this.quoteRow(i + 1, u.name, `(${Economy.formatMoney(u.money || 0)} 💵 • مستوى ${level})`);
          }).join('\n')
      : '_لا يوجد متصدرون بالفلوس بعد_';

    const myMoney = myRec?.money || 0;
    const myLevel = Economy.levelFromXp(myRec?.xp || 0);
    const myToday = myRec ? Economy.earnedToday(myRec) : 0;
    const myGames = myRec?.onlineGames || 0;
    const myWins = myRec?.onlineWins || 0;
    const myIdx2 = myRec ? rich.findIndex(u => u.id === myRec.id) : -1;

    let cmpLine2 = '📊 المقارنة: لا يوجد متصدر بعد — أول فوز يضعك في الصدارة!';
    if (top.length) {
      if (myIdx2 === 0) {
        const leadMoney = top[1] ? Economy.roundMoney(myMoney - (top[1].money || 0)) : -1;
        cmpLine2 = leadMoney > 0
          ? `🥇 الصدارة: أنت المركز الأول بفارق *${Economy.formatMoney(leadMoney)}* 💵 عن الثاني`
          : `🥇 الصدارة: أنت في المركز الأول بالفلوس!`;
      } else {
        const rawGap = Economy.roundMoney((top[0].money || 0) - myMoney);
        cmpLine2 = rawGap <= 0 && myMoney > 0
          ? `🥇 المقارنة: متعادل مع المركز الأول بـ *${Economy.formatMoney(myMoney)}* 💵`
          : `📊 الفرق عن المركز الأول: *${Economy.formatMoney(Math.max(0.001, rawGap))}* 💵`;
      }
    }

    const myBlock2 = [
      `👤 *إحصائيتك ومقارنتك بالمتصدرين:*`,
      this.quoteRow('', myRec?.name || 'أنت'),
      myIdx2 >= 0 ? `🏅 ترتيبك: *#${myIdx2 + 1}* من *${rich.length}*` : `🏅 ترتيبك: غير مصنّف بعد`,
      `💵 رصيدك الكلي: *${Economy.formatMoney(myMoney)}* 💵`,
      `💰 ربحك اليوم: *${Economy.formatMoney(myToday)}* من *${Economy.formatMoney(Economy.DAILY_MONEY_CAP)}* 💵`,
      `🎖️ مستواك: *${myLevel}* (${Economy.levelTitle(myLevel)})`,
      `🎮 مبارياتك: *${myGames}*`,
      `🏆 فوزك: *${myWins}*`,
      cmpLine2
    ].join('\n');

    const text2 = [
      `💰 *متصدرين بالفلوس*`,
      lines,
      SEP,
      myBlock2
    ].join('\n');

    return {
      text: text2,
      keyboard: [
        [{ text: '🎖️ متصدرين بالمستوى', callback_data: 'rank:level' }],
        [{ text: '🔙 رجوع', callback_data: 'hub:main' }]
      ]
    };
  }

  /** يفتح/يحدّث شاشات الفلوس والمستوى بصيغة MarkdownV2 لدعم الاقتباسات الملوّنة */
  private async handleRanking(cb: TelegramCallbackQuery, section: string) {
    const chatId = String(cb.message?.chat.id || cb.from.id);
    const messageId = cb.message?.message_id;
    this.ensureUser(cb.from.id, cb.from.first_name, cb.from.username);

    const view = this.buildRanking(section || 'money', String(cb.from.id));
    const text = GG.toV2(await this.withBotFooter(view.text, true));

    if (messageId) {
      const res = await this.editMessageText(chatId, messageId, text, view.keyboard, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) {
        await this.answerCallbackQuery(cb.id, 'محدّثة ✅');
        return;
      }
    }
    await this.sendMessage(chatId, text, view.keyboard, 'MarkdownV2');
    await this.answerCallbackQuery(cb.id, '');
  }

  private async handleGameStats(cb: TelegramCallbackQuery, section: string) {
    const chatId = String(cb.message?.chat.id || cb.from.id);
    const messageId = cb.message?.message_id;
    this.ensureUser(cb.from.id, cb.from.first_name, cb.from.username);

    const viewerId = cb.message?.chat.type === 'private' ? String(cb.from.id) : '';
    const view = await this.buildGameStats(section || 'main', viewerId);
    const keyboard = this.isOwner(cb.from.id)
      ? view.keyboard
      : view.keyboard
          .map(row => row.filter((b: any) => b.callback_data !== 'admin:panel'))
          .filter(row => row.length);

    const text = GG.toV2(await this.withBotFooter(view.text, true));
    if (messageId) {
      const res = await this.editMessageText(chatId, messageId, text, keyboard, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) {
        await this.answerCallbackQuery(cb.id, 'محدّثة ✅');
        return;
      }
    }
    await this.sendMessage(chatId, text, keyboard, 'MarkdownV2');
    await this.answerCallbackQuery(cb.id, '');
  }

  private async buildGamesMenu(section: string, viewer?: BotUserRecord): Promise<{ text: string; keyboard: any[][] }> {
    const botUser = await this.getBotUsername();
    const back = [{ text: '🔙 رجوع', callback_data: 'hub:main' }];

    const favoriteKeys = Array.isArray(viewer?.favoriteGames) ? viewer.favoriteGames : [];
    const favoriteButton = (key: string) => ({
      text: favoriteKeys.includes(key) ? '⭐ إزالة من المفضلة' : '⭐ أضف للمفضلة',
      callback_data: `hub:${favoriteKeys.includes(key) ? 'favdel' : 'favadd'}:${key}`
    });
    const favoriteNav = (page: number, count: number, prefix: string) => {
      const buttons: any[] = [];
      if (page > 0) buttons.push({text: '⬅️ السابق', callback_data: `hub:${prefix}:${page - 1}`});
      if ((page + 1) * 10 < count) buttons.push({text: 'التالي ➡️', callback_data: `hub:${prefix}:${page + 1}`});
      return buttons;
    };
    if (section === 'favorites' || section.startsWith('favorites:')) {
      if (!viewer) return { text: 'المفضلة الشخصية متاحة بالخاص فقط.', keyboard: [back] };
      const entries = [...new Set(favoriteKeys)].map(findFavorite).filter((entry): entry is FavoriteEntry => Boolean(entry));
      const requested = Number(section.split(':')[1] || 0);
      const page = Number.isSafeInteger(requested) ? Math.min(Math.max(requested, 0), Math.max(0, Math.ceil(entries.length / 10) - 1)) : 0;
      const keyboard = entries.slice(page * 10, page * 10 + 10).map(entry => [{ text: `${entry.emoji} ${entry.title}`, callback_data: `hub:favdetail:${entry.key}` }]);
      const nav = favoriteNav(page, entries.length, 'favorites'); if (nav.length) keyboard.push(nav);
      keyboard.push([{text: '➕ إضافة ألعاب', callback_data: 'hub:favcatalog'}], back);
      return {text: entries.length ? '⭐ *ألعابك المفضلة*\nاختار لعبة حتى تفتحها أو تشيلها.' : '⭐ *ألعابك المفضلة*\nبعد ما مضيف ألعاب. اضغط إضافة ألعاب واختار اللي تحبها.', keyboard};
    }
    if (section === 'favcatalog') {
      if (!viewer) return { text: 'المفضلة الشخصية متاحة بالخاص فقط.', keyboard: [back] };
      return {text:'➕ *إضافة ألعاب للمفضلة*\nاختار نوع الألعاب:', keyboard: [
        ...(['measure','games','solo','interactive'] as FavoriteGroup[]).map(group => [{text: FAVORITE_GROUP_LABELS[group], callback_data: `hub:favgroup:${group}:0`}]),
        [{text:'⭐ مفضّلتي',callback_data:'hub:favorites'}]
      ]};
    }
    if (section.startsWith('favgroup:')) {
      if (!viewer) return { text: 'المفضلة الشخصية متاحة بالخاص فقط.', keyboard: [back] };
      const [, rawGroup, rawPage] = section.split(':');
      if (!Object.prototype.hasOwnProperty.call(FAVORITE_GROUP_LABELS, rawGroup)) return {text:'القسم غير موجود.', keyboard:[back]};
      const group = rawGroup as FavoriteGroup;
      const entries = FAVORITE_CATALOG.filter(entry => entry.group === group);
      const requested = Number(rawPage || 0);
      const page = Number.isSafeInteger(requested) ? Math.min(Math.max(requested, 0), Math.max(0, Math.ceil(entries.length / 10) - 1)) : 0;
      const keyboard = entries.slice(page * 10, page * 10 + 10).map(entry => [{text:`${favoriteKeys.includes(entry.key) ? '⭐ ' : ''}${entry.emoji} ${entry.title}`, callback_data:`hub:favdetail:${entry.key}`}]);
      const nav = favoriteNav(page, entries.length, `favgroup:${group}`); if (nav.length) keyboard.push(nav);
      keyboard.push([{text:'🔙 أقسام الألعاب', callback_data:'hub:favcatalog'}]);
      return {text:`*${FAVORITE_GROUP_LABELS[group]}*\nاختار اللعبة حتى تضيفها أو تفتحها.`,keyboard};
    }
    if (section.startsWith('favdetail:')) {
      if (!viewer) return {text:'المفضلة الشخصية متاحة بالخاص فقط.', keyboard:[back]};
      const entry = findFavorite(section.slice('favdetail:'.length));
      if (!entry) return {text:'ما لكيت هاي اللعبة.',keyboard:[[{text:'🔙 المفضلة',callback_data:'hub:favorites'}]]};
      const open = entry.section ? {text:'🎮 افتح اللعبة',callback_data:`hub:${entry.section}`}
        : entry.callback ? {text:'🎮 العب',callback_data:entry.callback}
        : {text:'🎮 افتح اللعبة التفاعلية',web_app:{url:new URL(entry.path!, this.interactiveGamesUrl).toString()}};
      return {text:`${entry.emoji} *${entry.title}*`,keyboard:[[open],[favoriteButton(entry.key)],[{text:'🔙 المفضلة',callback_data:'hub:favorites'},{text:'➕ ألعاب',callback_data:`hub:favgroup:${entry.group}:0`}]]};
    }

    if (section === 'solo') {
      return {
        text: '*الألعاب الفردية*\nاختار اللعبة:',
        keyboard: [
          [{ text: '🎭 احزر الشاعر', callback_data: 'po:new' }],
          [{ text: '🎵 احزر الأغنية', callback_data: 'sg:new' }],
          [{ text: '🔢 تحدي الحساب', callback_data: 'ma:new' }],
          [{ text: 'سودوكو', web_app: { url: new URL('/sudoku', this.interactiveGamesUrl).toString() } }],
          back
        ]
      };
    }

    if (section === 'measure') {
      const entries = Object.entries(Measure.MEASUREMENT_GAMES);
      const keyboard: any[][] = [];
      for (let i = 0; i < entries.length; i += 2) {
        keyboard.push(entries.slice(i, i + 2).map(([kind, title]) => ({
          text: `${Measure.MEASUREMENT_META[kind as Measure.MeasurementKind].emoji} ${title}`, callback_data: `hub:measure:${kind}`
        })));
      }
      keyboard.push([{ text: 'رجوع', callback_data: 'hub:duo' }]);
      return { text: '*ألعاب القياس*', keyboard };
    }
    if (section.startsWith('measure:')) {
      const kind = section.slice('measure:'.length);
      if (!Measure.isMeasurementKind(kind)) return { text: 'ما لكيت هاي اللعبة.', keyboard: [[{ text: 'رجوع', callback_data: 'hub:measure' }]] };
      return {
        text: `*${Measure.MEASUREMENT_META[kind].emoji} ${Measure.MEASUREMENT_GAMES[kind]}*`,
        keyboard: [
          [inlineDestinationButton('انشر اللعبة', `measure ${kind}`, true)],
          ...(viewer ? [[favoriteButton(`m_${kind}`)]] : []),
          [{ text: 'رجوع', callback_data: 'hub:measure' }]
        ]
      };
    }

    // 📂 صفحة اختيار نوع الأغاني
    if (section === 'songpick') {
      return {
        text:
          `🎵 *احزر الأغنية*\n` +
          `━━━━━━━━━━━━━━━━━━━\n` +
          `👇 اختار نوع الأغاني:`,
        keyboard: [
          [inlineDestinationButton('🎤 أغاني عربية', 'gq song_ar', true), inlineDestinationButton('⚡ أغاني عربية — سرعة', 'gq speed song_ar', true)],
          [inlineDestinationButton('🎸 أغاني إنجليزية', 'gq song_en', true), inlineDestinationButton('⚡ أغاني إنجليزية — سرعة', 'gq speed song_en', true)],
          [{ text: '🔙 رجوع', callback_data: 'hub:g:guess_song' }]
        ]
      };
    }

    // ✊ حجرة ورقة مقص — النظام العادي (اختيار عدد الراوندات القابلة للتحويل فوراً)
    if (section === 'rps_normal') {
      return {
        text:
          `✊ *حجرة ورقة مقص — النظام العادي*\n` +
          `━━━━━━━━━━━━━━━━━━━\n` +
          `🎯 اختار عدد الجولات:`,
        keyboard: [
          [inlineDestinationButton('🎮 العب — 5 جولات', 'rps 5', true)],
          [inlineDestinationButton('🎮 العب — 10 جولات', 'rps 10', true)],
          [inlineDestinationButton('🎮 العب — 15 جولة', 'rps 15', true)],
          [{ text: '🔙 رجوع', callback_data: 'hub:g:rps' }]
        ]
      };
    }

    const normalizedSection = section === 'guess' ? 'group' : section;
    if (GAME_CATEGORIES[normalizedSection]) {
      const cat = GAME_CATEGORIES[normalizedSection];
      const list = BOT_GAMES.filter(g => g.category === normalizedSection);
      if (normalizedSection === 'group') {
        const order = new Map(GROUP_GAME_ORDER.map((id, index) => [id, index]));
        list.sort((a, b) => (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER));
      }

      // أزرار صغيرة مرتبة: مربعان بكل سطر بدلاً من الأزرار العريضة الطويلة
      const keyboard: any[][] = [];
      for (let i = 0; i < list.length; i += 2) {
        const row: any[] = [
          {
            text: `${list[i].emoji} ${list[i].title}`,
            callback_data: `hub:g:${list[i].id}`
          }
        ];
        if (list[i + 1]) {
          row.push({
            text: `${list[i + 1].emoji} ${list[i + 1].title}`,
            callback_data: `hub:g:${list[i + 1].id}`
          });
        }
        keyboard.push(row);
      }

      if (normalizedSection === 'duo') {
        keyboard.unshift([{ text: 'ألعاب القياس', callback_data: 'hub:measure' }]);
      }
      keyboard.push(back);

      const text =
        `${cat.emoji} *${cat.title}*\n` +
        `${cat.intro}\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `👇 اختار اللعبة:`;

      return { text, keyboard };
    }

    // 🏆 شاشة اختيار سعة البطولة الإقصائية (8 / 16 / 32) للعبة المختارة
    if (section.startsWith('trn:') || section.startsWith('trn_emoji:')) {
      const useEmoji = section.startsWith('trn_emoji:');
      const targetGameId = useEmoji ? section.slice('trn_emoji:'.length) : section.slice('trn:'.length);
      const game = findBotGame(targetGameId);
      if (!game) {
        return {
          text: `ما لكيت هاي اللعبة — ارجع واختار من القائمة.`,
          keyboard: [[{ text: 'رجوع', callback_data: 'hub:main' }]]
        };
      }

      if (game.id === 'guess_song' && !useEmoji) {
        return {
          text:
            `🏆 *نظام البطولات والدوريات — 🎵 الأغاني*\n` +
            `━━━━━━━━━━━━━━━━━━━\n` +
            `خروج المغلوب مثل أدوار كرة القدم تماماً حتى يتوَّج لاعب واحد فقط باللقب!\n` +
            `يشترط عدد زوجي من اللاعبين عند بدء القرعة.\n\n` +
            `👇 اختار نوع الأغاني وسعة البطولة:`,
          keyboard: [
            [
              inlineDestinationButton('🎤 عربي — 8', 'trn song_ar 8', true),
              inlineDestinationButton('🎤 عربي — 16', 'trn song_ar 16', true),
              inlineDestinationButton('🎤 عربي — 32', 'trn song_ar 32', true)
            ],
            [
              inlineDestinationButton('🎸 إنجليزي — 8', 'trn song_en 8', true),
              inlineDestinationButton('🎸 إنجليزي — 16', 'trn song_en 16', true),
              inlineDestinationButton('🎸 إنجليزي — 32', 'trn song_en 32', true)
            ],
            [{ text: '😀 بطولات الإيموجي (8 / 16 / 32)', callback_data: 'hub:trn_emoji:guess_song' }],
            [{ text: '🔙 رجوع للعبة', callback_data: `hub:g:${game.id}` }]
          ]
        };
      }

      let baseKind: GG.QuizKind | null = null;
      if (game.id === 'guess_song') baseKind = 'song_ar';
      else if (game.inline?.startsWith('gq ')) baseKind = game.inline.slice(3).trim() as GG.QuizKind;

      const emojiVariant = baseKind ? GG.EMOJI_VARIANT_OF[baseKind] : undefined;
      const disc: TRN.TournamentDiscipline =
        game.id === 'rps'
          ? 'rps'
          : game.id === 'football_tournament'
            ? 'football'
            : useEmoji && emojiVariant
              ? emojiVariant
              : baseKind || 'general';

      const kb: any[][] = [
        [inlineDestinationButton('🥇 دوري الـ 8', `trn ${disc} 8`, true)],
        [inlineDestinationButton('🥈 دوري الـ 16', `trn ${disc} 16`, true)],
        [inlineDestinationButton('👑 دوري الـ 32', `trn ${disc} 32`, true)]
      ];
      if (!useEmoji && emojiVariant) {
        kb.push([{ text: '😀 بطولات نظام الإيموجي (8 / 16 / 32)', callback_data: `hub:trn_emoji:${game.id}` }]);
      } else if (useEmoji) {
        kb.push([{ text: '🏆 رجوع لبطولات النظام العادي', callback_data: `hub:trn:${game.id}` }]);
      }
      kb.push([{ text: '🔙 رجوع للعبة', callback_data: `hub:g:${game.id}` }]);

      const modeTag = useEmoji ? ' (نظام الإيموجي 😀)' : '';
      return {
        text:
          `🏆 *نظام البطولات والدوريات — ${game.emoji} ${game.title}${modeTag}*\n` +
          `━━━━━━━━━━━━━━━━━━━\n` +
          `يتواجه كل لاعبين اثنين وجهاً لوجه بنظام خروج المغلوب مثل أدوار كرة القدم تماماً:\n` +
          `🏟️ دور الـ 32 ⬅️ دور الـ 16 ⬅️ ربع النهائي ⬅️ نصف النهائي ⬅️ النهائي الكبير 🏆\n` +
          `يشترط اكتمال *عدد زوجي* من اللاعبين لبدء القرعة، ويتوَّج *لاعب واحد فقط* بطلاً في النهاية!\n\n` +
          `👇 اختار حجم البطولة:`,
        keyboard: kb
      };
    }

    // 🎯 قائمة اللعبة
    if (section.startsWith('g:')) {
      const game = findBotGame(section.slice(2));
      if (!game) {
        return {
          text: `ما لكيت هاي اللعبة — ارجع واختار من القائمة.`,
          keyboard: [[{ text: 'رجوع', callback_data: 'hub:main' }]]
        };
      }

      if (game.id === 'who_knows' && this.whoKnowsShareInfo) {
        return {text:'🤝 *منو يعرف الثاني أكثر؟*\nاختبارات شخصية، مواجهة مباشرة، ترتيب أولويات، وحقيقتين وكذبة.',keyboard:[[{text:'🎮 العب داخل البوت',callback_data:'wn:home'}],[{text:'🔙 رجوع',callback_data:'hub:duo'}]]};
      }

      const gqKind: GG.QuizKind | null =
        game.id === 'guess_song'
          ? 'song_ar'
          : game.inline?.startsWith('gq ')
            ? (game.inline.slice(3).trim() as GG.QuizKind)
            : null;
      const emojiKind: GG.QuizKind | undefined = gqKind ? GG.EMOJI_VARIANT_OF[gqKind] : undefined;
      const supportsMultiMode = Boolean(gqKind || game.id === 'rps');
      const privateChatAllowed = canPlayInPrivateChat(game);
      const playButtonLabel = '🎮 العب';

      const lines = [`${game.emoji} *${game.title}*`];

      if (game.ready) {
        if (game.players) lines.push(game.players);
        if (supportsMultiMode) {
          lines.push(`⚙️ *اختر نظام نوع اللعب:* 👇`);
        }
      } else {
        lines.push('قريباً');
      }

      const keyboard: any[][] = [];

      if (game.ready) {
        if (game.randomMatch) {
          const randomLabel = game.id === 'rps' ? '🎲 لاعب عشوائي — 5 جولات' : '🎲 العب مع لاعب عشوائي';
          keyboard.push([{ text: randomLabel, callback_data: `hub:match:${game.id}` }]);
        }
        // ── أنظمة نوع اللعب للألعاب المتوافقة (عادي | بطولات 8/16/32 | إيموجي) ──
        if (game.channel) {
          if (game.id === 'football_tournament') {
            keyboard.push([inlineDestinationButton('🥇 بطولة 8 لاعبين', 'trn football 8', true)]);
            keyboard.push([inlineDestinationButton('🥈 بطولة 16 لاعباً', 'trn football 16', true)]);
            keyboard.push([inlineDestinationButton('👑 بطولة 32 لاعباً', 'trn football 32', true)]);
          } else if (game.id === 'guess_elimination') {
            keyboard.push([inlineDestinationButton('⚽ كرة القدم', 'ge football', privateChatAllowed), inlineDestinationButton('🐾 الحيوانات', 'ge animals', privateChatAllowed)]);
            keyboard.push([inlineDestinationButton('🍉 الفواكه', 'ge fruits', privateChatAllowed), inlineDestinationButton('🎲 مزيج', 'ge mixed', privateChatAllowed)]);
            keyboard.push([inlineDestinationButton('🥭 مركّبة', 'ge mashup', privateChatAllowed)]);
          } else if (game.id === 'guess_song') {
            keyboard.push([{ text: playButtonLabel, callback_data: 'hub:songpick' }]);
            keyboard.push([{ text: '🏆 نظام البطولات والدوريات (8 / 16 / 32)', callback_data: `hub:trn:${game.id}` }]);
            if (emojiKind) {
              keyboard.push([inlineDestinationButton('😀 إيموجي', `gq ${emojiKind}`, privateChatAllowed)]);
              keyboard.push([inlineDestinationButton('⚡ سرعة إيموجي', `gq speed ${emojiKind}`, privateChatAllowed)]);
            }
          } else if (gqKind && game.inline) {
            keyboard.push([inlineDestinationButton(playButtonLabel, game.inline, privateChatAllowed)]);
            keyboard.push([inlineDestinationButton('⚡ السرعة', `gq speed ${gqKind}`, privateChatAllowed)]);
            keyboard.push([{ text: '🏆 نظام البطولات والدوريات (8 / 16 / 32)', callback_data: `hub:trn:${game.id}` }]);
            if (emojiKind) {
              keyboard.push([inlineDestinationButton('😀 إيموجي', `gq ${emojiKind}`, privateChatAllowed)]);
              keyboard.push([inlineDestinationButton('⚡ سرعة إيموجي', `gq speed ${emojiKind}`, privateChatAllowed)]);
            }
          } else if (game.id === 'rps') {
            keyboard.push([{ text: playButtonLabel, callback_data: 'hub:rps_normal' }]);
            keyboard.push([{ text: '🏆 نظام البطولات', callback_data: `hub:trn:rps` }]);
          } else if (game.inline) {
            keyboard.push([inlineDestinationButton(playButtonLabel, game.inline, privateChatAllowed)]);
          } else {
            keyboard.push([inlineDestinationButton('🎮 العب', 'cn', false)]);
          }
          if (game.play) {
            keyboard.push([{ text: game.play.label, callback_data: game.play.data }]);
          }
        } else if (game.play) {
          keyboard.push([{ text: game.play.label, callback_data: game.play.data }]);
        } else {
          keyboard.push([{ text: '🎮 العب', callback_data: `hub:chpick:${game.id}` }]);
        }

        // ── المربعين جنب بعض: شرح + إحصائيات ──
        keyboard.push([
          { text: '📖 شرح اللعبة', callback_data: `hub:how:${game.id}` },
          { text: '📊 إحصائيات اللعبة', callback_data: `gstat:g:${game.id}` }
        ]);
      }

      if (viewer) keyboard.push([favoriteButton(`g_${game.id}`)]);

      // ── آخر زر (عريض): الخروج من القسم — يرجعك خطوة ──
      keyboard.push([{ text: '🔙 الخروج من القسم', callback_data: `hub:${game.category}` }]);

      return { text: lines.join('\n'), keyboard };
    }

    // 📖 شرح اللعبة (جوّا اللعبة نفسها)
    if (section.startsWith('how:')) {
      const game = findBotGame(section.slice(4));
      if (!game) {
        return { text: `⚠️ ما لكيت هاي اللعبة.`, keyboard: [back] };
      }

      const lines = [`${game.emoji} *${game.title}*`, `━━━━━━━━━━━━━━━━━━━`, game.about];
      if (game.goal) lines.push(`🎯 *الهدف:* ${game.goal}`);
      if (game.reward) lines.push(`🏆 *النقاط:* ${game.reward}`);
      if (!game.ready) lines.push(`🔜 *قريباً* — اللعبة بعدها ما نزلت.`);

      return {
        text: lines.join('\n'),
        keyboard: [[{ text: 'رجوع', callback_data: `hub:g:${game.id}` }]]
      };
    }

    // ❓ الشرح
    if (section === 'help') {
      const text =
        `كيف ألعب؟\n` +
        `كل شي بالأزرار — ما تحتاج تكتب ولا أمر (بس /start).\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `1️⃣ اختار الصنف من الشاشة الرئيسية.\n` +
        `2️⃣ اختار اللعبة من الصنف.\n` +
        `3️⃣ اختر من الأزرار حسب اللعبة.\n`;
      return {
        text,
        keyboard: [[{ text: 'رجوع', callback_data: 'hub:main' }]]
      };
    }

    // 🏠 الشاشة الرئيسية (الأصناف بس بالمربعات، بلا تكرار بالنص)
    // وإذا احنا بالخاص: نعرض حالة اللاعب تحت عنوان الألعاب كل فقرة بسطر لحالها
    const personal = this.playerStatusText(viewer);
    const text =
      `🎮 *بوت الألعاب*\n` +
      `كل الألعاب هنا — اختار الصنف وبعدها اللعبة 👇` +
      (personal ? `\n\n${personal}` : '');
    const keyboard: any[][] = [
      [{ text: '🎉 الألعاب الجماعية', callback_data: 'hub:group' }],
      [
        { text: '👥 ألعاب ثنائية 1v1', callback_data: 'hub:duo' },
        { text: '⚔️ ألعاب فرق 2v2', callback_data: 'hub:team' }
      ],
      [
        { text: '🔥 ألعاب ثلاثية 3v3', callback_data: 'hub:team3' },
        { text: '🏰 ألعاب رباعية 4v4', callback_data: 'hub:team4' }
      ]
    ];
    if (viewer) keyboard.unshift([{ text: '🎮 الألعاب التفاعلية', web_app: { url: this.interactiveGamesUrl } }]);
    // 💵 المتصدرون + خدمات أخرى، وتحتهم ارفع البوت مشرف بقناتك، وتحتهم القناة العريض
    keyboard.push([
      { text: '🏅 المتصدرون', callback_data: 'rank:menu' },
      { text: '✨ خدمات أخرى', callback_data: 'svc:main' }
    ]);
    if (viewer) keyboard.push([{ text: '⭐ ألعابي المفضلة', callback_data: 'hub:favorites' }]);
    if (botUser) {
      keyboard.push([
        {
          text: '🛡️ ارفع البوت مشرف بقناتك',
          url: `https://t.me/${botUser}?startchannel=true`
        }
      ]);
    }
    keyboard.push([
      { text: '📢 القناة', url: 'https://t.me/pleasegodimtired' }
    ]);
    return { text, keyboard };
  }

  /** اختيار القناة مباشرة يفتح picker القنوات فوراً */
  private async sendChannelKeyboard(chatId: string) {
    // ملاحظة: request_chat يشتغل بس داخل ReplyKeyboard (مو inline)
    const keyboard = [
      [
        {
          text: '📢 اختيار القناة ونشر اللعبة',
          request_chat: {
            request_id: 1001,
            chat_is_channel: true,
            bot_is_member: false
          }
        }
      ]
    ];
    await this.sendMessageRaw(chatId, '📢 اضغط الزر تحت لاختيار قناتك:', {
      keyboard,
      resize_keyboard: true,
      one_time_keyboard: true
    });
  }

  // ---------------------------------------------------------------------
  // 🟩 «خمّن الكلمة»
  // ---------------------------------------------------------------------

  /** تثبيت لعبة «خمّن الكلمة» مع تحديد حجم الذاكرة */
  private setWordle(userId: string, state: Wordle.WordleState) {
    if (!this.wordle.has(userId) && this.wordle.size >= 2000) {
      const oldest = this.wordle.keys().next().value;
      if (oldest) this.wordle.delete(oldest);
    }
    this.wordle.set(userId, state);
  }

  /** زر من أزرار «خمّن الكلمة» (حرف / مسح / إرسال / كلمة جديدة) */
  private async handleWordleKey(cb: TelegramCallbackQuery, key: string) {
    const isChannel = Boolean(cb.message?.chat && cb.message.chat.type !== 'private');
    const scopeId = isChannel ? String(cb.message!.chat.id) : String(cb.from.id);
    const userId = String(cb.from.id);

    if (key === 'new') {
      const previous = this.wordle.get(scopeId);
      const fresh = Wordle.createGame(previous?.target);
      this.setWordle(scopeId, fresh);
      if (isChannel) {
        const sent = await this.sendMessage(
          scopeId,
          await this.withBotFooter(Wordle.renderMessage(fresh)),
          Wordle.keyboard(fresh)
        );
        if (!sent?.ok) {
          await this.paintWordle(cb, fresh);
        }
      } else {
        await this.paintWordle(cb, fresh);
      }
      await this.answerCallbackQuery(cb.id, '🟩 كلمة جديدة — بالتوفيق!');
      return;
    }

    let game = this.wordle.get(scopeId);
    if (!game) {
      game = Wordle.createGame();
      this.setWordle(scopeId, game);
    }

    if (key === 'del') {
      const next = Wordle.deleteLetter(game);
      this.setWordle(scopeId, next);
      await this.paintWordle(cb, next);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (key === 'ok') {
      const res = Wordle.submitGuess(game);
      if (res.error) {
        await this.answerCallbackQuery(cb.id, res.error, true);
        return;
      }
      const next = res.state;
      this.setWordle(scopeId, next);

      if (!game.done && next.done) {
        const rec = this.ensureUser(userId, cb.from.first_name, cb.from.username);
        if (rec) {
          rec.wordleGames = (rec.wordleGames || 0) + 1;
          rec.onlineGames = (rec.onlineGames || 0) + 1;
          if (next.won) {
            rec.points = (rec.points || 0) + Wordle.pointsFor(next.guesses.length);
            rec.wordleWins = (rec.wordleWins || 0) + 1;
            rec.onlineWins = (rec.onlineWins || 0) + 1;
            const perf = Math.min(1, Math.max(0.4, (7 - next.guesses.length) / 6));
            const money = Economy.moneyForWin({
              gameId: 'wordle',
              performance: perf,
              level: Economy.levelFromXp(rec.xp || 0),
              opponentLevel: Economy.levelFromXp(rec.xp || 0),
              earnedToday: Economy.earnedToday(rec)
            });
            if (money > 0) {
              rec.money = Economy.roundMoney((rec.money || 0) + money);
              Economy.addEarned(rec, money);
            }
            rec.xp = (rec.xp || 0) + Economy.xpForResult('wordle', true, perf);
          } else {
            rec.xp = (rec.xp || 0) + Economy.xpForResult('wordle', false, 0.4);
          }
          this.users.set(rec.id, rec);
        }
      }
      await this.paintWordle(cb, next, next.done && next.won ? cb.from.first_name : undefined);
      await this.answerCallbackQuery(cb.id, next.won ? '🎉 حليتها!' : next.done ? '😅 خلصت المحاولات' : '');
      return;
    }

    const next = Wordle.addLetter(game, key);
    this.setWordle(scopeId, next);
    await this.paintWordle(cb, next);
    await this.answerCallbackQuery(cb.id, '');
  }

  /** يعرض/يحدّث لوحة «خمّن الكلمة» داخل الرسالة نفسها */
  private async paintWordle(cb: TelegramCallbackQuery, state: Wordle.WordleState, solverName?: string) {
    const chatId = String(cb.message?.chat.id || cb.from.id);
    const messageId = cb.message?.message_id;
    let text = Wordle.renderMessage(state);

    if (state.done && solverName) {
      text += `\n\n🏆 *الفائز:*\n${this.quoteRow('', solverName)}`;
    }

    const useV2 = Boolean(state.done && solverName);
    const fullText = await this.withBotFooter(text, useV2);
    const wireText = useV2 ? GG.toV2(fullText) : fullText;
    const mode = useV2 ? 'MarkdownV2' : 'Markdown';
    if (messageId) {
      await this.editMessageText(chatId, messageId, wireText, Wordle.keyboard(state), mode);
    } else {
      await this.sendMessage(chatId, wireText, Wordle.keyboard(state), mode);
    }
  }

  // ---------------------------------------------------------------------
  // 🎭 «خمّن الشاعر»
  // ---------------------------------------------------------------------

  /** تثبيت جولة «خمّن الشاعر» مع تحديد حجم الذاكرة */
  private setPoet(userId: string, round: Poet.PoetRound) {
    if (!this.poet.has(userId) && this.poet.size >= 2000) {
      const oldest = this.poet.keys().next().value;
      if (oldest) this.poet.delete(oldest);
    }
    this.poet.set(userId, round);
  }

  /** زر من أزرار «خمّن الشاعر» (بيت جديد / اختيار شاعر) */
  private async handlePoetKey(cb: TelegramCallbackQuery, key: string) {
    const userId = String(cb.from.id);

    if (key === 'new') {
      const previous = this.poet.get(userId);
      const fresh = Poet.createRound(previous?.verse, previous?.poet);
      this.setPoet(userId, fresh);
      await this.paintPoet(cb, fresh);
      await this.answerCallbackQuery(cb.id, '🎭 بيت جديد — منو الشاعر؟');
      return;
    }

    if (key === 'noop') {
      await this.answerCallbackQuery(cb.id, '❌ هذا الخيار غلط — اختار غيره.', true);
      return;
    }

    const round = this.poet.get(userId);
    if (!round) {
      await this.answerCallbackQuery(cb.id, 'اضغط «🎭 احزر الشاعر» من قائمة الألعاب.', true);
      return;
    }

    const index = parseInt(key, 10);
    if (isNaN(index)) {
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    const wasDone = round.done;
    const next = Poet.answer(round, index);
    this.setPoet(userId, next);

    // أول مرة تخلص الجولة → نسجّل النتيجة والنقاط
    if (!wasDone && next.done) {
      const rec = this.ensureUser(userId, cb.from.first_name, cb.from.username);
      if (rec) {
        rec.poetGames = (rec.poetGames || 0) + 1;
        if (next.won) {
          rec.poetWins = (rec.poetWins || 0) + 1;
          rec.points = (rec.points || 0) + Poet.pointsFor(next);
        }
        this.users.set(rec.id, rec);
      }
    }

    await this.paintPoet(cb, next);

    if (next.done) {
      await this.answerCallbackQuery(cb.id, next.won ? '🎉 عرفتها!' : '😅 الجواب كان: ' + next.poet);
    } else if (next.wrong.length) {
      await this.answerCallbackQuery(cb.id, '❌ غلط — بقيتلك محاولة وحدة!', true);
    } else {
      await this.answerCallbackQuery(cb.id, '');
    }
  }

  /** يعرض/يحدّث لوحة «خمّن الشاعر» داخل الرسالة نفسها */
  private async paintPoet(cb: TelegramCallbackQuery, round: Poet.PoetRound) {
    const chatId = String(cb.message?.chat.id || cb.from.id);
    const messageId = cb.message?.message_id;
    let text = Poet.renderMessage(round);

    if (round.done) {
      const rec = this.users.get(String(cb.from.id));
      const gained = Poet.pointsFor(round);
      const total = rec?.points || 0;
      text += round.won
        ? `\n\n🏆 *نقاطك:* ${total} _(+${gained})_`
        : `\n\n🏆 *نقاطك:* ${total}\n_الله يعوّضك — جرّب بيت ثاني!_`;
    }

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, Poet.keyboard(round));
    } else {
      await this.sendMessage(chatId, text, Poet.keyboard(round));
    }
  }

  // ---------------------------------------------------------------------
  // 🎵 خمّن الأغنية
  // ---------------------------------------------------------------------

  /** زر من أزرار «خمّن الأغنية» */
  private async handleSongKey(cb: TelegramCallbackQuery, key: string) {
    const userId = String(cb.from.id);

    if (key === 'new') {
      const previous = this.song.get(userId);
      const fresh = Song.createRound(previous?.snippet);
      this.song.set(userId, fresh);
      await this.paintSong(cb, fresh);
      await this.answerCallbackQuery(cb.id, '🎵 أغنية جديدة — منو المطرب؟');
      return;
    }

    if (key === 'noop') {
      await this.answerCallbackQuery(cb.id, '❌ هذا الخيار غلط — اختار غيره.', true);
      return;
    }

    const round = this.song.get(userId);
    if (!round) {
      await this.answerCallbackQuery(cb.id, 'اضغط «🎵 الأغاني» من قائمة الألعاب.', true);
      return;
    }

    const index = Number(key);
    if (!Number.isFinite(index)) {
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    const wasDone = round.done;
    const next = Song.answer(round, index);
    this.song.set(userId, next);

    if (!wasDone && next.done) {
      const rec = this.ensureUser(userId, cb.from.first_name, cb.from.username);
      if (rec) {
        rec.guessSongGames = (rec.guessSongGames || 0) + 1;
        if (next.won) {
          rec.guessSongWins = (rec.guessSongWins || 0) + 1;
          rec.points = (rec.points || 0) + Song.pointsFor(next);
        }
        this.users.set(rec.id, rec);
      }
    }

    await this.paintSong(cb, next);

    if (next.done) {
      await this.answerCallbackQuery(cb.id, next.won ? '🎉 عرفتها!' : '😅 الجواب كان: ' + next.answer);
    } else if (next.wrong.length) {
      await this.answerCallbackQuery(cb.id, '❌ غلط — بقيتلك محاولة وحدة!', true);
    } else {
      await this.answerCallbackQuery(cb.id, '');
    }
  }

  /** يعرض/يحدّث لوحة «خمّن الأغنية» */
  private async paintSong(cb: TelegramCallbackQuery, round: Song.SongRound) {
    const chatId = String(cb.message?.chat.id || cb.from.id);
    const messageId = cb.message?.message_id;
    let text = Song.renderMessage(round);

    if (round.done) {
      const rec = this.users.get(String(cb.from.id));
      const gained = Song.pointsFor(round);
      const total = rec?.points || 0;
      text += round.won
        ? `\n\n🏆 *نقاطك:* ${total} _(+${gained})_`
        : `\n\n🏆 *نقاطك:* ${total}\n_الله يعوّضك — جرّب أغنية ثانية!_`;
    }

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, Song.keyboard(round));
    } else {
      await this.sendMessage(chatId, text, Song.keyboard(round));
    }
  }

  // ---------------------------------------------------------------------
  // 🔢 تحدي الحساب
  // ---------------------------------------------------------------------

  /** زر من أزرار «تحدي الحساب» */
  private async handleMathKey(cb: TelegramCallbackQuery, key: string) {
    const userId = String(cb.from.id);

    if (key === 'new') {
      const fresh = MathGame.createGame();
      this.mathGames.set(userId, fresh);
      await this.paintMath(cb, fresh);
      await this.answerCallbackQuery(cb.id, '🔢 يلا — أسرع بالحساب!');
      return;
    }

    const round = this.mathGames.get(userId);
    if (!round) {
      await this.answerCallbackQuery(cb.id, 'اضغط «🔢 تحدي الحساب» من قائمة الألعاب.', true);
      return;
    }

    const value = Number(key);
    if (!Number.isFinite(value)) {
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    const wasDone = round.done;
    const { state: next, correct } = MathGame.answer(round, value);
    this.mathGames.set(userId, next);

    if (!wasDone && next.done) {
      const rec = this.ensureUser(userId, cb.from.first_name, cb.from.username);
      if (rec) {
        rec.mathGames = (rec.mathGames || 0) + 1;
        if (next.won) {
          rec.mathWins = (rec.mathWins || 0) + 1;
          rec.points = (rec.points || 0) + MathGame.pointsFor(next);
        }
        this.users.set(rec.id, rec);
      }
    }

    await this.paintMath(cb, next);

    if (next.done) {
      await this.answerCallbackQuery(cb.id, next.won ? '🏆 فزت! 🎉' : '😅');
    } else {
      await this.answerCallbackQuery(cb.id, correct ? '✅ صح!' : '❌ غلط!', !correct);
    }
  }

  /** يعرض/يحدّث لوحة «تحدي الحساب» */
  private async paintMath(cb: TelegramCallbackQuery, round: MathGame.MathRound) {
    const chatId = String(cb.message?.chat.id || cb.from.id);
    const messageId = cb.message?.message_id;
    let text = MathGame.renderMessage(round);

    if (round.done && round.won) {
      const rec = this.users.get(String(cb.from.id));
      text += `\n\n🏆 *نقاطك:* ${rec?.points || 0}`;
    }

    if (messageId) {
      await this.editMessageText(chatId, messageId, text, MathGame.keyboard(round));
    } else {
      await this.sendMessage(chatId, text, MathGame.keyboard(round));
    }
  }



  // ---------------------------------------------------------------------
  // 🤝 «منو يعرف الثاني أكثر؟» — هيكل خاص كامل (قناة + رسائل بالخاص + كشف البطاقات)
  // ---------------------------------------------------------------------

  // ---------------------------------------------------------------------
  // ✨ الخدمات الإضافية: 🤫 همسة | 📥 تحميل سوشيال ميديا | 🎵 الأغاني («يوت»)
  // ---------------------------------------------------------------------

  private async handleExtraServicesCb(cb: TelegramCallbackQuery, data: string, bookCallbackAcknowledged = false) {
    const userId = String(cb.from.id);
    const userName = cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : '');
    const chatId = String(cb.message?.chat.id || userId);
    const messageId = cb.message?.message_id;
    const SEP = '━━━━━━━━━━━━━━━━━━━';

    const channelWhisperMode = data.match(/^wh:channel_mode:(all|first|[1-5])$/);
    if (channelWhisperMode) {
      const channel = cb.message?.chat;
      if (!channel || channel.type !== 'channel') {
        await this.answerCallbackQuery(cb.id, 'هذا الخيار مخصص للقنوات.', true);
        return;
      }
      const channelId = String(channel.id);
      const launches = (this.pendingWhisperLaunches.get(channelId) || []).filter(entry => Date.now() - entry.createdAt < 15 * 60 * 1000);
      const selectedLaunch = launches.find(entry => entry.launcherMessageId === messageId);
      if (selectedLaunch) selectedLaunch.creatorId = userId;
      if (launches.length) this.pendingWhisperLaunches.set(channelId, launches);
      else this.pendingWhisperLaunches.delete(channelId);
      const mode = channelWhisperMode[1] as MS.WhisperMode;
      this.pendingWhispers.set(userId, {
        step: 'awaiting_text',
        mode,
        channelId,
        channelTitle: channel.title,
        triggerMessageId: selectedLaunch?.triggerMessageId,
        launcherMessageId: selectedLaunch?.launcherMessageId || messageId
      });
      const dm = await this.sendMessage(
        userId,
        `🤫 اكتب نص الهمسة لـ «${this.mdSafe(channel.title || 'القناة')}» برسالة هنا، والبوت ينشرها تلقائياً بالقناة.`,
        [[{ text: '❌ إلغاء الهمسة', callback_data: 'wh:channel_cancel' }]]
      );
      if (!dm?.ok) {
        this.pendingWhispers.delete(userId);
        await this.answerCallbackQuery(cb.id, 'افتح محادثة البوت واضغط Start أولاً، بعدها أعد ضغط زر الهمسة بالقناة.', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, '📩 اكتب الهمسة برسالة خاصة للبوت؛ راح تننشر بالقناة تلقائياً.');
      return;
    }

    if (data === 'wh:channel_cancel') {
      const draft = this.pendingWhispers.get(userId);
      if (draft?.channelId) this.pendingWhispers.delete(userId);
      await this.answerCallbackQuery(cb.id, 'تم إلغاء كتابة الهمسة.');
      if (draft?.channelId) await this.sendMessage(userId, 'تم الإلغاء؛ تگدر تبدأ من جديد بإرسال كلمة همسة بالقناة.');
      return;
    }

    // Reader/status buttons do not expose the secret or identify the tapper.
    if (data === 'wh:reader') {
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ── 1) فتح همسة منشورة بالكروب أو القناة (تعمل للرسائل العادية ورسائل الإنلاين!) ──
    if (data.startsWith('wh:open:')) {
      const [baseId, variant, extra] = data.slice(8).trim().split(':');
      const stored = variant ? this.inlineWhisperChoices.get(baseId) : this.whispers.get(baseId);
      const validVariant = variant && !extra && ['first', '1', '2', '3', '4', '5', 'all'].includes(variant) && stored?.inlineChoices &&
        (!stored.allowedTargets.length || variant === String(stored.allowedTargets.length));
      const variantMode = validVariant ? variant as MS.WhisperMode : undefined;
      const variantState = variantMode && stored?.inlineChoices?.[variantMode];
      const wh = stored && !variant ? stored : stored && variantMode ? {
        ...stored, id: `${baseId}:${variantMode}`, mode: variantMode,
        openedBy: variantState?.openedBy || [], locked: variantState?.locked || false
      } : undefined;
      if (!wh) {
        await this.answerCallbackQuery(cb.id, '⚠️ انتهت صلاحية هذه الهمسة.', true);
        return;
      }

      const res = MS.attemptOpenWhisper(wh, {
        id: userId,
        name: userName,
        username: cb.from.username
      });
      if (stored && variantMode && stored.inlineChoices) {
        stored.inlineChoices[variantMode] = { openedBy: wh.openedBy, locked: wh.locked };
        this.inlineWhisperChoices.set(baseId, stored);
      } else {
        this.whispers.set(wh.id, wh);
      }

      // Queue the snapshot before yielding: edits on the same card must stay
      // ordered even when Telegram is slow or readers press simultaneously.
      let cardEdit: Promise<void> | undefined;
      const cardKey = cb.inline_message_id ? `inline:${cb.inline_message_id}` :
        cb.message?.chat?.id && cb.message?.message_id ? `chat:${cb.message.chat.id}:${cb.message.message_id}` : '';
      if (res.shouldUpdateCard && cardKey) {
        const updatedText = MS.renderWhisperCardText(wh);
        const updatedKb = MS.whisperCardKeyboard(wh);
        const previous = this.whisperCardEdits.get(cardKey) || Promise.resolve();
        cardEdit = previous.catch(() => {}).then(async () => {
          if (cb.inline_message_id) {
            await this.editInlineMessageText(cb.inline_message_id, updatedText, updatedKb, 'MarkdownV2');
          } else if (cb.message?.chat?.id && cb.message?.message_id) {
            await this.editMessageText(String(cb.message.chat.id), cb.message.message_id, updatedText, updatedKb, 'MarkdownV2');
          }
        });
        this.whisperCardEdits.set(cardKey, cardEdit);
        void cardEdit.finally(() => {
          if (this.whisperCardEdits.get(cardKey) === cardEdit) this.whisperCardEdits.delete(cardKey);
        }).catch(() => {});
      }

      // Deliver the popup independently of a slow/blocked private DM.
      await this.answerCallbackQuery(cb.id, res.popupText, true);
      if (cardEdit) await cardEdit.catch(() => {});
      if (res.shouldNotifyCreator) {
        if (wh.mode === 'all' && !wh.allowedTargets.length) {
          const reader = telegramUserLink(userId, userName);
          const username = telegramUsername(cb.from.username);
          await this.sendMessage(wh.creatorId, `👀 فتح همستك العامة\nالاسم: ${reader}\nاليوزر: ${username}`, undefined, 'HTML');
        } else {
          const notifText = MS.buildWhisperOwnerNotificationV2(wh, {
            id: userId, name: userName, username: cb.from.username
          });
          await this.sendMessage(wh.creatorId, notifText, undefined, 'MarkdownV2');
        }
      }
      return;
    }

    // ── 2) اختيار أغنية من نتائج أمر «يوت» → إرسال ملف صوتي صافي فقط (أغنية وبس!) ──
    if (data.startsWith('yts:')) {
      const parts = data.split(':');
      const searchKey = parts[1] || '';
      const idx = parseInt(parts[2] || '0', 10);
      const list = this.songSearches.get(searchKey);
      const hit = list?.[idx];
      if (!hit) {
        await this.answerCallbackQuery(cb.id, '⚠️ انتهت صلاحية البحث — اكتب «يوت» واسم الأغنية من جديد.', true);
        return;
      }
      const outage = this.youtOutageSeconds(hit.videoId);
      if (outage) {
        await this.answerCallbackQuery(cb.id, `⏳ مصادر هالنسخة فشلت قبل شوي. جرّب بعد ${outage} ثانية أو اختار نسخة ثانية؛ مو دليل إن الفيديو محذوف.`, true);
        return;
      }

      const lockKey = `${chatId}:${messageId || searchKey}`;
      if (this.youtDeliveries.has(lockKey)) {
        await this.answerCallbackQuery(cb.id, '⏳ الأغنية ديتم تجهيزها، انتظر شوي.'); return;
      }
      this.youtDeliveries.add(lockKey);
      let acquired = false;
      try {
        await this.answerCallbackQuery(cb.id, '🎶 جاري تجهيز الأغنية...');
        // The callback toast already confirms the choice. Editing the search
        // message here delays resolution and can race with the final delete.
        await this.acquireDownloadSlot(); acquired = true;
        let outcome: MS.YoutDeliveryOutcome;
        // Capture bounded diagnostics for the owner only, for any user's selection.
        const ownerDiagnostic = Boolean(this.ownerId && this.ownerIssueReportsEnabled);
        const youtStages: MS.YoutStage[] = [];
        const telegramDetails: string[] = [];
        if (hit.videoId.startsWith('yt:')) {
          outcome = await MS.deliverExactYouTubeAudio(hit,
            payload => this.sendAudioPayloadDecision(chatId, payload, hit.title, hit.artist, true,
              ownerDiagnostic ? detail => { if (telegramDetails.length < 5) telegramDetails.push(detail); } : undefined),
            stage => { if (ownerDiagnostic || stage.provider === 'fak-audio' || stage.provider === 'fak-audio-retry') youtStages.push(stage); });
        } else {
          // Diagnose only this owner's own choice; no additional fetches or retries.
          const started=Date.now(), details:string[]=[];
          const payload = await MS.resolveSelectedLegacySong(hit,
            ownerDiagnostic ? detail => {if (details.length<24) details.push(detail);} : undefined);
          const decision = payload ? await this.sendAudioPayloadDecision(chatId, payload, hit.title, hit.artist, true,
            ownerDiagnostic ? detail => {if (telegramDetails.length<5) telegramDetails.push(detail);} : undefined) : null;
          outcome = decision === 'sent' ? 'sent' : decision === 'next' ? 'rejected' : decision === 'stop' ? 'uncertain' : 'unavailable';
          if (ownerDiagnostic && hit.videoId.startsWith('sc:')) youtStages.push({provider:'soundcloud',result:decision || 'no-audio',ms:Date.now()-started,details});
        }
        if (outcome === 'sent') {
          this.youtUnavailable.delete(hit.videoId);
          if (messageId) await this.deleteMessage(chatId, messageId);
        } else {
          // Cache only the proven signed-file 502 case after every independent
          // source failed. A temporary outage is not a permanent bad video.
          if (outcome === 'unavailable' && /^yt:[A-Za-z0-9_-]{11}$/.test(hit.videoId) &&
              youtStages.some(stage => (stage.provider === 'fak-audio' || stage.provider === 'fak-audio-retry') &&
                stage.details.some(detail => /^file HTTP 502\b/.test(detail)))) {
            this.youtUnavailable.set(hit.videoId, Date.now() + 90_000);
            if (this.youtUnavailable.size > 100) this.youtUnavailable.delete(this.youtUnavailable.keys().next().value!);
          }
          const sourcesBlocked = hit.videoId.startsWith('yt:') && youtStages.some(stage =>
            stage.details.some(detail => /\b(?:HTTP (?:403|429|500|502|503|530)|LOGIN-REQUIRED|UNPLAYABLE)\b/.test(detail)));
          const text = outcome === 'unavailable'
            ? sourcesBlocked
              ? '⚠️ ما گدرت أجهّز ملف صوت: يوتيوب أو مصادر الصوت قيّدت الطلبات هسه. مو دليل إن الفيديو محذوف أو رابطك غلط؛ جرّب بعدين.'
              : '⚠️ ما گدرت أجهّز ملف صالح للنسخة المختارة من المصادر المتاحة هسه. جرّب بعد شوي أو اختار نسخة ثانية.'
            : outcome === 'rejected'
              ? '⚠️ تيليگرام رفض ملفات النسخة المختارة اللي لكيتها. جرّب بعد شوي أو اختار نسخة ثانية.'
              : '⚠️ تيليگرام رفض الإرسال أو ما تأكدت من نتيجته. شوف المحادثة قبل ما تعيد المحاولة.';
          const keyboard = list.map((h, i) => [{ text: (this.youtOutageSeconds(h.videoId) ? '⏳ ' : '') + MS.youtChoiceLabel(h), callback_data: `yts:${searchKey}:${i}` }]);
          if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
          else await this.sendMessage(chatId, text, keyboard);
          if (ownerDiagnostic) {
            const source = hit.videoId.startsWith('yt:') && /^[A-Za-z0-9_-]{11}$/.test(hit.videoId.slice(3))
              ? `YouTube ID: ${hit.videoId.slice(3)}` : hit.videoId.startsWith('sc:') && /^\d{1,20}$/.test(hit.videoId.slice(3))
                ? `SoundCloud ID: ${hit.videoId.slice(3)}` : `المصدر: ${hit.videoId.split(':')[0]}`;
            const rows = youtStages.map(stage => `${stage.provider}: ${stage.result} (${(stage.ms/1000).toFixed(1)}s) ${stage.details.join(', ')}`);
            const lines=['القسم: بحث/إرسال أغنية يوت', source, `النتيجة: ${outcome}`, ...rows, ...telegramDetails.map(detail => `Telegram: ${detail}`)];
            const owner=this.ownerId!;
            // Serial allocation/send prevents concurrent failures reusing a number.
            // Only a sequence number is stored; no search text, URLs or media.
            const reportTask=this.youtIssueQueue.then(async () => {
              const number=this.nextYoutIssueNumber ? await this.nextYoutIssueNumber() : ++this.youtIssueCounter;
              const body=escapeTelegramHtml(lines.join('\n').slice(0,3000));
              const actor=telegramUserLink(userId,userName);
              await this.sendMessage(owner, `🧪 مشكلة #${number}\n👤 ${actor}\n${body}`, undefined, 'HTML', 5000);
            });
            this.youtIssueQueue=reportTask.catch(()=>{});
            await reportTask.catch(()=>{console.error('YOUT_OWNER_REPORT_FAILED');});
          }
        }
      } finally {
        if (acquired) this.releaseDownloadSlot();
        this.youtDeliveries.delete(lockKey);
      }
      return;
    }

    if (data.startsWith('svc:')) {
      this.pendingWhispers.delete(userId);
      this.pendingSocialDl.delete(userId);
      this.pendingAgeCalc.delete(userId);
      this.pendingCinemaFlows.delete(userId);
      this.cinemaSubtitleResults.delete(userId);
      this.pendingRouletteText.delete(userId);
      this.pendingConvert.delete(userId);
      this.shapeVideos.delete(userId);
      this.audioEditDrafts.delete(userId);
      this.pendingVocalSep.delete(userId);
      this.pendingFootballFollow.delete(userId);
    }

    if (data === 'svc:speedtest') {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'اختبار السرعة يفتح داخل الخاص مع البوت فقط.', true);
        return;
      }
      const text =
        `⚡ *قياس سرعة الإنترنت على جهازك*\n` +
        `${SEP}\n` +
        `راح يفتح الاختبار داخل نافذة تيليگرام ويقيس سرعة التنزيل والرفع وزمن الاستجابة على اتصال جهازك الحالي.`;
      const keyboard = [
        [{ text: '🚀 افتح الاختبار داخل تيليگرام', web_app: { url: 'https://speed.cloudflare.com/' } }],
        [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
      ];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (data.startsWith('svc:football:follow')) {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'متابعة النادي والتنبيهات متاحة اختيارياً بالخاص فقط.', true);
        return;
      }
      const follow = this.footballTeamFollows.get(userId);
      if ((data === 'svc:football:follow' || data === 'svc:football:follow:manage') && follow) {
        if (messageId) await this.editMessageText(chatId, messageId,
          `⭐ *متابعة ${this.mdSafe(follow.teamName)}*\nاختار التنبيهات اللي تريدها. كل نوع تگدر تشغّله أو تطفيه وحده.`,
          footballFollowSettingsKeyboard(follow));
        await this.answerCallbackQuery(cb.id, '');
        return;
      }
      if (data === 'svc:football:follow' || data === 'svc:football:follow:change') {
        this.pendingFootballFollow.add(userId);
        const text = data.endsWith(':change')
          ? 'اكتب اسم النادي أو المنتخب الجديد. المتابعة والتنبيهات اختيارية، وما تأثر على باقي الخدمات. أرسل «إلغاء» للتراجع.'
          : '🔔 *متابعة النادي المفضّل — اختيارية*\nاكتب اسم النادي أو المنتخب اللي تريد تتابعه. هذا الاختيار مو مطلوب لاستخدام البوت أو خدمة المباريات. أرسل «إلغاء» إذا غيّرت رأيك.';
        if (messageId) await this.editMessageText(chatId, messageId, text, [[{ text: 'إلغاء', callback_data: 'svc:football:follow:cancel' }]]);
        else await this.sendMessage(chatId, text, [[{ text: 'إلغاء', callback_data: 'svc:football:follow:cancel' }]]);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }
      if (data === 'svc:football:follow:cancel') {
        this.pendingFootballFollow.delete(userId);
        if (messageId) await this.editMessageText(chatId, messageId, 'تم إلغاء اختيار النادي. تگدر تستخدم المباريات وكل خدمات البوت بشكل طبيعي.');
        else await this.sendMessage(chatId, 'تم إلغاء اختيار النادي. تگدر تستخدم المباريات وكل خدمات البوت بشكل طبيعي.');
        await this.answerCallbackQuery(cb.id, '');
        return;
      }
      if (data === 'svc:football:follow:remove') {
        this.footballTeamFollows.delete(userId);
        this.pendingFootballFollow.delete(userId);
        if (messageId) await this.editMessageText(chatId, messageId, '🗑️ انلغت متابعة النادي والتنبيهات. خدمة المباريات وباقي البوت تبقى متاحة بشكل طبيعي.');
        else await this.sendMessage(chatId, '🗑️ انلغت متابعة النادي والتنبيهات. خدمة المباريات وباقي البوت تبقى متاحة بشكل طبيعي.');
        await this.answerCallbackQuery(cb.id, '');
        return;
      }
      const setting = data.match(/^svc:football:follow:toggle:(goals|kickoff|final)$/)?.[1];
      if (setting && follow) {
        const hadAnyAlerts = follow.notifyGoals || follow.notifyKickoff || follow.notifyFinal;
        if (setting === 'goals') follow.notifyGoals = !follow.notifyGoals;
        else if (setting === 'kickoff') follow.notifyKickoff = !follow.notifyKickoff;
        else follow.notifyFinal = !follow.notifyFinal;
        const hasAnyAlerts = follow.notifyGoals || follow.notifyKickoff || follow.notifyFinal;
        if (!hadAnyAlerts && hasAnyAlerts) follow.lastFixtures = {};
        if (messageId) await this.editMessageText(chatId, messageId,
          `⭐ *متابعة ${this.mdSafe(follow.teamName)}*\nاختار التنبيهات اللي تريدها.`,
          footballFollowSettingsKeyboard(follow));
        await this.answerCallbackQuery(cb.id, 'تم تحديث إعدادات التنبيه.');
        return;
      }
      await this.answerCallbackQuery(cb.id, 'ماكو متابعة حالية؛ اختار النادي من جديد.', true);
      return;
    }

    const footballDayMatch = data.match(/^svc:football:(day|refresh):(-1|0|1):([^:]+):(\d+)$/);
    if (data === 'svc:football' || footballDayMatch) {
      const offset = (footballDayMatch ? Number(footballDayMatch[2]) : 0) as Football.FootballDayOffset;
      const requestedZone = footballDayMatch?.[3] || 'Asia/Baghdad';
      const timeZone: Football.FootballTimezone = Football.isFootballTimezone(requestedZone) ? requestedZone : 'Asia/Baghdad';
      const requestedPage = footballDayMatch ? Math.max(0, Number(footballDayMatch[4]) || 0) : 0;
      const result = await Football.getFootballFixtures(Football.footballDate(offset), footballDayMatch?.[1] === 'refresh');
      const pageSize = 8;
      const pageCount = Math.max(1, Math.ceil(result.fixtures.length / pageSize));
      const page = Math.min(requestedPage, pageCount - 1);
      const shown = result.fixtures.slice(page * pageSize, (page + 1) * pageSize);
      const lines = [
        `⚽ *${Football.footballDayTitle(offset)}*`,
        `${SEP}`,
        `🕒 التوقيت المختار: ${Football.footballTimezoneLabel(timeZone)}. اضغط تحديث لمراجعة التغييرات.`,
        ''
      ];
      if (result.unavailable) {
        lines.push('⚠️ ما كدرت أوصل لمصدر المباريات حالياً؛ جرّب تحديث الصفحة بعد شوي.');
      } else if (!result.fixtures.length) {
        lines.push('ماكو مباريات مسجلة بهذا المصدر لهذا اليوم.');
      } else {
        for (let fixtureIndex = 0; fixtureIndex < shown.length; fixtureIndex++) {
          const fixture = shown[fixtureIndex];
          const icon = fixture.state === 'live' ? '🔴' : fixture.state === 'finished' ? '✅' : fixture.state === 'postponed' ? '⏸️' : '⚽';
          const score = fixture.homeScore !== undefined && fixture.awayScore !== undefined
            ? `${fixture.homeScore} - ${fixture.awayScore}`
            : 'ضد';
          const status = fixture.state === 'live' ? `مباشر · ${fixture.status}`
            : fixture.state === 'finished' ? `انتهت · ${fixture.status}`
              : fixture.state === 'postponed' ? `تأجلت/تغيرت · ${fixture.status}`
                : fixture.status;
          lines.push(`${icon} *${this.mdSafe(fixture.home)}* ${score} *${this.mdSafe(fixture.away)}*`);
          lines.push(`   ⏰ ${Football.formatFootballKickoff(fixture.startAt, timeZone)}  ·  ${this.mdSafe(fixture.competition)}  ·  ${this.mdSafe(status)}`);
          if (fixtureIndex < shown.length - 1) lines.push('━━━━━━━━━━━━━━━━━━━');
        }
        if (result.fixtures.length > pageSize) lines.push(`\nصفحة ${page + 1} من ${pageCount} · ${result.fixtures.length} مباراة`);
      }
      lines.push('', 'تُحدَّث الحالة عند إعادة فتح القائمة أو الضغط على «تحديث».');
      const keyboard: any[][] = [
        [
          { text: '📅 أمس', callback_data: `svc:football:day:-1:${timeZone}:0` },
          { text: '📅 اليوم', callback_data: `svc:football:day:0:${timeZone}:0` },
          { text: '📅 باچر', callback_data: `svc:football:day:1:${timeZone}:0` }
        ]
      ];
      for (let i = 0; i < Football.FOOTBALL_TIMEZONES.length; i += 2) {
        const first = Football.FOOTBALL_TIMEZONES[i];
        const second = Football.FOOTBALL_TIMEZONES[i + 1];
        const row = [{ text: `${first.id === timeZone ? '✓ ' : ''}${first.label}`, callback_data: `svc:football:day:${offset}:${first.id}:0` }];
        if (second) row.push({ text: `${second.id === timeZone ? '✓ ' : ''}${second.label}`, callback_data: `svc:football:day:${offset}:${second.id}:0` });
        keyboard.push(row);
      }
      if (pageCount > 1) {
        const pageButtons: any[] = [];
        if (page > 0) pageButtons.push({ text: '⬅️ السابق', callback_data: `svc:football:day:${offset}:${timeZone}:${page - 1}` });
        if (page < pageCount - 1) pageButtons.push({ text: 'التالي ➡️', callback_data: `svc:football:day:${offset}:${timeZone}:${page + 1}` });
        keyboard.push(pageButtons);
      }
      keyboard.push([{ text: '🔄 تحديث المباريات', callback_data: `svc:football:refresh:${offset}:${timeZone}:${page}` }]);
      if (cb.message?.chat.type === 'private') {
        const follow = this.footballTeamFollows.get(userId);
        keyboard.push([{
          text: follow ? `⭐ متابعة ${follow.teamName.slice(0, 35)}` : '🔔 متابعة نادٍ (اختياري)',
          callback_data: follow ? 'svc:football:follow:manage' : 'svc:football:follow'
        }]);
      }
      keyboard.push([{ text: '🔙 رجوع للخدمات', callback_data: 'svc:main' }]);
      const text = lines.join('\n');
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (data === 'svc:recommend' || data.startsWith('svc:rec:')) {
      const parts = data.split(':');
      if (data === 'svc:recommend') {
        const text = `🎬 *اقترحلي شي أشوفه*\n${SEP}\nاختار نوع المشاهدة أولاً 👇`;
        const keyboard = [
          [{ text: '🎬 فيلم', callback_data: 'svc:rec:kind:movie' }],
          [{ text: '📺 مسلسل', callback_data: 'svc:rec:kind:series' }],
          [{ text: '🍥 أنمي', callback_data: 'svc:rec:kind:anime' }],
          [{ text: '🔙 رجوع للخدمات', callback_data: 'svc:main' }]
        ];
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
        else await this.sendMessage(chatId, text, keyboard);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      const isType = (value: string): value is Reco.RecommendationType => ['movie', 'series', 'anime'].includes(value);
      const type = parts[3] || '';
      if (parts[2] === 'kind' && isType(type)) {
        const genres = Reco.recommendationGenres(type);
        const keyboard: any[][] = [];
        for (let i = 0; i < genres.length; i += 2) {
          const first = genres[i];
          const second = genres[i + 1];
          const row = [{ text: Reco.RECOMMENDATION_GENRE_LABELS[first], callback_data: `svc:rec:genre:${type}:${first}` }];
          if (second) row.push({ text: Reco.RECOMMENDATION_GENRE_LABELS[second], callback_data: `svc:rec:genre:${type}:${second}` });
          keyboard.push(row);
        }
        keyboard.push([{ text: '🔙 تغيير النوع', callback_data: 'svc:recommend' }]);
        const text = `${Reco.RECOMMENDATION_TYPE_LABELS[type]} *اختار التصنيف*\n${SEP}\nشنو الجو اللي تحبه؟`;
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
        else await this.sendMessage(chatId, text, keyboard);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      if (parts[2] === 'genre' && isType(type)) {
        const genre = parts[4] as Reco.RecommendationGenre;
        const decades = Reco.recommendationDecades(type, genre);
        if (!decades.length || !Reco.recommendationGenres(type).includes(genre)) {
          await this.answerCallbackQuery(cb.id, 'هذا التصنيف غير متوفر لهالنوع.', true);
          return;
        }
        const keyboard: any[][] = [];
        for (let i = 0; i < decades.length; i += 2) {
          const first = decades[i];
          const second = decades[i + 1];
          const row = [{ text: Reco.recommendationDecadeLabel(first), callback_data: `svc:rec:pick:${type}:${genre}:${first}` }];
          if (second !== undefined) row.push({ text: Reco.recommendationDecadeLabel(second), callback_data: `svc:rec:pick:${type}:${genre}:${second}` });
          keyboard.push(row);
        }
        keyboard.push([{ text: '🗓️ أي عقد', callback_data: `svc:rec:pick:${type}:${genre}:all` }]);
        keyboard.push([{ text: '🔙 تغيير التصنيف', callback_data: `svc:rec:kind:${type}` }]);
        const text = `🎭 *${Reco.RECOMMENDATION_GENRE_LABELS[genre]}*\n${SEP}\nاختار عقداً من عشر سنوات؛ مثلاً الستينات تعني 1960–1969:`;
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
        else await this.sendMessage(chatId, text, keyboard);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      if ((parts[2] === 'pick' || parts[2] === 'again') && isType(type)) {
        const genre = parts[4] as Reco.RecommendationGenre;
        const decadeText = parts[5] || '';
        const decade: Reco.RecommendationDecade = decadeText === 'all' ? 'all' : Number(decadeText);
        const excludeId = parts[2] === 'again' ? parts[6] : undefined;
        if (!Reco.recommendationGenres(type).includes(genre) || (decade !== 'all' && (!Number.isInteger(decade) || decade < 1900 || decade > 2030))) {
          await this.answerCallbackQuery(cb.id, 'الاختيار غير صالح؛ ابدأ من جديد.', true);
          return;
        }
        const item = Reco.pickRecommendation(type, genre, decade, excludeId);
        if (!item) {
          await this.answerCallbackQuery(cb.id, 'ما لكيت اقتراح مطابق؛ جرّب عقداً أو تصنيفاً آخر.', true);
          return;
        }
        const dateLabel = decade === 'all' ? `كل العقود · ${item.year}` : `عقد ${Reco.recommendationDecadeLabel(decade)} · سنة ${item.year}`;
        const text =
          `✨ *ترشيح إلك*\n${SEP}\n` +
          `${Reco.RECOMMENDATION_TYPE_LABELS[type]} · ${Reco.RECOMMENDATION_GENRE_LABELS[genre]}\n` +
          `🗓️ ${dateLabel}\n\n` +
          `🎞️ *${this.mdSafe(item.title)}*\n` +
          `${this.mdSafe(item.blurb)}\n\n` +
          `اقتراحات مختارة يدوياً — اختار اقتراحاً ثانياً أو غيّر الفلاتر.`;
        const keyboard = [
          [{ text: '🎲 اقتراح ثاني', callback_data: `svc:rec:again:${type}:${genre}:${decadeText}:${item.id}` }],
          [{ text: '🔄 تغيير العقد', callback_data: `svc:rec:genre:${type}:${genre}` }],
          [{ text: '🎭 تغيير التصنيف', callback_data: `svc:rec:kind:${type}` }],
          [{ text: '🔙 تغيير النوع', callback_data: 'svc:recommend' }]
        ];
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
        else await this.sendMessage(chatId, text, keyboard);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      await this.answerCallbackQuery(cb.id, 'الاختيار غير معروف؛ ابدأ من جديد.', true);
      return;
    }

    // ── 📚 اقترحلي كتاب: مكتبة كبيرة (Open Library) + اقتراحات مختارة ──
    if (data === 'svc:books' || data.startsWith('svc:books:')) {
      const parts = data.split(':');
      const isBookGenre = (value: string): value is Books.BookGenre =>
        (Object.keys(Books.BOOK_GENRE_LABELS) as Books.BookGenre[]).includes(value as Books.BookGenre);

      // 🔄 تحديث: نرسل شاشة جديدة بدل تعديل القديمة (القديمة قد تكون نسخة قديمة).
      if (data === 'svc:books:refresh') {
        if (messageId) await this.retireFinishedBoard(chatId, messageId);
        await this.handleExtraServicesCb({ ...cb, message: { ...cb.message, message_id: 0 } } as any, 'svc:books');
        return;
      }

      if (data === 'svc:books') {
        this.pendingBookSearch.delete(`${chatId}:${userId}`);
        const stats = await this.bookCatalog.stats();
        // عدد كتب كل صنف بالمكتبة الكبيرة (مع القاعدة المختارة كاحتياط).
        const distribution = await this.bookCatalog.genreDistribution();
        const catalogCounts = new Map(distribution.genres.map(entry => [entry.genre, entry.count]));
        const genres = Books.bookGenres();
        const countFor = (genre: Books.BookGenre) =>
          (catalogCounts.get(genre) || 0) + Books.booksFor(genre).length;
        // صنف بلا كتب: نعرض اسمه بلا رقم بدل «· 0».
        const labelFor = (genre: Books.BookGenre) => {
          const count = countFor(genre);
          return count > 0 ? `${Books.BOOK_GENRE_LABELS[genre]} · ${count}` : Books.BOOK_GENRE_LABELS[genre];
        };
        // الأكثر كتباً بالأول حتى الأصناف المطلوبة تكون بأول الشاشة.
        const orderedGenres = [...genres].sort((a, b) => {
          const diff = countFor(b) - countFor(a);
          return diff !== 0 ? diff : Books.BOOK_GENRE_LABELS[a].localeCompare(Books.BOOK_GENRE_LABELS[b], 'ar');
        });
        const keyboard: any[][] = [];
        for (let i = 0; i < orderedGenres.length; i += 2) {
          const first = orderedGenres[i];
          const second = orderedGenres[i + 1];
          const row = [{ text: labelFor(first), callback_data: `svc:books:genre:${first}` }];
          if (second) row.push({ text: labelFor(second), callback_data: `svc:books:genre:${second}` });
          keyboard.push(row);
        }
        keyboard.push([
          { text: '🎲 كتاب عشوائي', callback_data: 'svc:books:rand' },
          { text: '🔎 دوّر كتاب', callback_data: 'svc:books:search' }
        ]);
        // الرسائل القديمة بنافذة الشات ما تتحدث لحالها — هذا الزر يبني الشاشة من جديد.
        keyboard.push([{ text: '🔄 تحديث الشاشة', callback_data: 'svc:books:refresh' }]);
        keyboard.push([{ text: '🔙 رجوع للخدمات', callback_data: 'svc:main' }]);
        // نص عراقي بحت، وبلا أرقام ناقصة: لو المكتبة صفر ما نطبع رقم.
        const languagesWord = stats.languages >= 3 ? 'لغات' : 'لغة';
        const library = stats.total > 0
          ? `المكتبة بيها *${stats.total.toLocaleString('en-US')}* كتاب من ${stats.languages} ${languagesWord}، ومقسّمة على *${distribution.genres.length}* صنف.`
          : 'المكتبة بعدها تتجهّز — جرّب بعد شوية.';
        const lines = [`*اقترحلي كتاب* 📚`, '', library];
        // سطر «الرقم جنب الصنف» بلا معنى لو المكتبة فاضية — ما نكرر الكلام.
        if (stats.total > 0 && distribution.genres.length) lines.push('');
        if (stats.total > 0 && distribution.genres.length) lines.push('الرقم اللي بصف كل صنف هو عدد كتبه.');
        lines.push('');
        lines.push('اختار صنف من جوا، أو اضغط «كتاب عشوائي»، أو «دوّر كتاب» واكتب اسم الكتاب أو المؤلف.');
        const text = lines.join('\n');
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
        else await this.sendMessage(chatId, text, keyboard);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      const genre = parts[3] || '';
      if (parts[2] === 'genre' && isBookGenre(genre)) {
        // العقود من المكتبة الكبيرة أولاً (مع عدد الكتب)، ونضمّها لعقود القاعدة
        // المختارة حتى ما يختفي أي عقد.
        const genreStats = await this.bookCatalog.genreStats(genre);
        const catalogDecades = new Map(genreStats.decades.map(entry => [entry.decade, entry.count]));
        const decades = Array.from(
          new Set([...catalogDecades.keys(), ...Books.bookDecades(genre)])
        ).sort((a, b) => b - a);
        const label = (decade: number) => {
          const count = catalogDecades.get(decade) || 0;
          return count > 0
            ? `${Books.bookDecadeLabel(decade)} · ${count}`
            : `${Books.bookDecadeLabel(decade)} · ${Books.booksFor(genre).filter(book => Books.bookDecade(book.year) === decade).length}`;
        };
        const keyboard: any[][] = [];
        for (let i = 0; i < decades.length; i += 2) {
          const first = decades[i];
          const second = decades[i + 1];
          const row = [{ text: label(first), callback_data: `svc:books:pick:${genre}:${first}` }];
          if (second !== undefined) row.push({ text: label(second), callback_data: `svc:books:pick:${genre}:${second}` });
          keyboard.push(row);
        }
        keyboard.push([{ text: `🗓️ أي عقد · ${genreStats.total}`, callback_data: `svc:books:pick:${genre}:all` }]);
        keyboard.push([{ text: '🔙 تغيير التصنيف', callback_data: 'svc:books' }]);
        const pool = genreStats.total > 0
          ? `المكتبة بيها *${genreStats.total.toLocaleString('en-US')}* كتاب بهذا الصنف.`
          : 'هذا الصنف بعدها يتجهّز بالمكتبة — جرّب بعد شوية.';
        const text =
          `*${Books.BOOK_GENRE_LABELS[genre]}*\n\n` +
          `${pool}\n` +
          `اختار عقد، والرقم اللي جنبه = عدد كتبه:`;
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
        else await this.sendMessage(chatId, text, keyboard);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      if (parts[2] === 'pick' || parts[2] === 'again') {
        const pickGenre = parts[3] || 'all';
        const decadeText = parts[4] || 'all';
        const excludeId = parts[2] === 'again' ? parts[5] : undefined;
        const decade: Books.BookDecade = decadeText === 'all' ? 'all' : Number(decadeText);
        if (pickGenre !== 'all' && !isBookGenre(pickGenre)) {
          await this.answerCallbackQuery(cb.id, 'التصنيف غير معروف؛ ابدأ من جديد.', true);
          return;
        }
        if (decade !== 'all' && (!Number.isInteger(decade) || decade < 900 || decade > 2030)) {
          await this.answerCallbackQuery(cb.id, 'العقد غير صالح؛ ابدأ من جديد.', true);
          return;
        }
        const genreLabel = pickGenre === 'all'
          ? 'اقتراح عشوائي'
          : Books.BOOK_GENRE_LABELS[pickGenre as Books.BookGenre];
        const decadesLabel = decade === 'all' ? 'كل العقود' : `عقد ${Books.bookDecadeLabel(decade)}`;

        // المصدر الأول: المكتبة الكبيرة (١٠,٠٠٠ كتاب). القاعدة المختارة (٧٢) صارت
        // احتياط بس — قبل هذا كانت هي المصدر الوحيد، فكان «كتاب ثاني» يلف بين
        // ٤–٦ كتب فقط.
        let text = '';
        let itemId = '';
        let widened = false;
        let pickedCatalogBook: CatalogBook | undefined;
        const seen = this.recentBooks.get(chatId) || [];
        if (pickGenre === 'all') {
          const fromCatalog = await this.bookCatalog.pickRandom({ excludeId, excludeIds: seen });
          if (fromCatalog) {
            itemId = fromCatalog.id;
            pickedCatalogBook = fromCatalog;
            const locRandom = await this.bookCatalog.localize(fromCatalog);
            text = this.bookCardText({
              title: locRandom.title,
              author: locRandom.author,
              year: fromCatalog.year,
              pages: fromCatalog.pages,
              language: this.catalogLanguageLabel(fromCatalog.lang),
              meta: `${genreLabel} · ${decadesLabel}`,
              description: await this.bookCatalog.describe(fromCatalog)
            });
          }
        } else {
          const fromCatalog = await this.bookCatalog.pickByGenre(pickGenre, decade, excludeId, seen);
          if (fromCatalog) {
            itemId = fromCatalog.book.id;
            widened = fromCatalog.widened;
            const locGenre = await this.bookCatalog.localize(fromCatalog.book);
            text = this.bookCardText({
              title: locGenre.title,
              author: locGenre.author,
              year: fromCatalog.book.year,
              pages: fromCatalog.book.pages,
              language: this.catalogLanguageLabel(fromCatalog.book.lang),
              meta: `${genreLabel} · ${decadesLabel}`,
              description: await this.bookCatalog.describe(fromCatalog.book)
            });
            pickedCatalogBook = fromCatalog.book;
          }
        }

        // احتياط: قاعدة الكتب المختارة يدوياً (مع النبذة والبلد).
        if (!text) {
          const fallback = pickGenre === 'all'
            ? (() => {
                const pool = Books.allBooks().filter(book => book.id !== excludeId);
                const source = pool.length ? pool : Books.allBooks();
                return source[Math.floor(Math.random() * source.length)];
              })()
            : Books.pickBook(pickGenre as Books.BookGenre, decade, excludeId);
          if (!fallback) {
            await this.answerCallbackQuery(cb.id, 'ما لكيت كتاب مطابق؛ جرّب عقد أو تصنيف ثاني.', true);
            return;
          }
          itemId = fallback.id;
          text = this.bookCardText({
            title: fallback.title,
            author: fallback.author,
            year: fallback.year,
            pages: fallback.pages,
            country: fallback.country,
            blurb: fallback.blurb,
            meta: `${genreLabel} · ${decadesLabel}`
          });
        }
        if (widened) text += '\n\nما لكيت كتاب بهذا العقد بالتحديد، فاخترتلك من نفس التصنيف.';

        // نحفظ آخر ١٥ كتاب انعرضوا بهذي المحادثة حتى ما تتكرر بسرعة.
        {
          const history = (this.recentBooks.get(chatId) || []).filter(id => id !== itemId);
          history.push(itemId);
          this.recentBooks.set(chatId, history.slice(-15));
        }

        const backGenre = pickGenre === 'all' ? 'svc:books' : `svc:books:genre:${pickGenre}`;
        const keyboard: any[][] = [];
        if (pickedCatalogBook) {
          keyboard.push([{ text: '📥 نزّل الكتاب PDF', callback_data: `svc:books:pdf:${pickedCatalogBook.id}` }]);
        }
        keyboard.push([{ text: '🎲 كتاب ثاني', callback_data: `svc:books:again:${pickGenre}:${decadeText}:${itemId}` }]);
        keyboard.push([{ text: '🔄 تغيير العقد', callback_data: backGenre }]);
        keyboard.push([{ text: '📚 تغيير التصنيف', callback_data: 'svc:books' }]);
        keyboard.push([{ text: '🔙 رجوع للخدمات', callback_data: 'svc:main' }]);
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
        else await this.sendMessage(chatId, text, keyboard);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      // 🎲 كتاب عشوائي من المكتبة الكبيرة
      if (parts[2] === 'rand') {
        const excludeId = parts[3];
        const book = await this.bookCatalog.pickRandom({ excludeId });
        if (!book) {
          await this.answerCallbackQuery(cb.id, 'المكتبة بعدها تتجهّز — جرّب بعد شوية.', true);
          return;
        }
        await this.sendCatalogBookCard(cb, chatId, messageId, book, `كتاب عشوائي من المكتبة`);
        return;
      }

      // 🔎 بحث بالاسم أو المؤلف
      if (parts[2] === 'search') {
        this.pendingBookSearch.set(`${chatId}:${userId}`, { at: Date.now() });
        const text =
          `*دوّر على كتاب* 🔎\n\n` +
          `اكتب اسم الكتاب أو اسم المؤلف وأنا أدوّرلك بالمكتبة وبالنت.\n` +
          `مثال: *نجيب محفوظ* أو *مئة عام من العزلة*.`;
        const keyboard = [[{ text: '🔙 إلغاء', callback_data: 'svc:books' }]];
        if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
        else await this.sendMessage(chatId, text, keyboard);
        await this.answerCallbackQuery(cb.id, '');
        return;
      }

      // نتيجة القناة: نطلب تطابق عنوان غير ملتبس ثم نستخدم مسار التحقق من الحقوق.
      if (parts[2] === 'chpdf') {
        await this.answerCallbackQuery(cb.id, 'جاري التحقق من الكتاب والملف…');
        try {
          const entry = await this.withBookTimeout(this.channelBookIndex.get(parts[3] || ''), 4_000);
          if (!entry) {
            await this.sendMessage(chatId, 'النتيجة مو موجودة بالفهرس؛ دوّر من جديد.');
            return;
          }
          const result = await this.withBookTimeout(this.bookCatalog.searchDetailed(entry.title, 10), 8_000);
          const candidates = [...result.local, ...result.remote];
          const localizedCandidates = await Promise.all(candidates.map(async book => ({
            book,
            localized: await this.withBookTimeout(this.bookCatalog.localize(book), 6_000).catch(() => ({ title: book.title, author: book.author, localized: false }))
          })));
          const matches = [] as CatalogBook[];
          for (const { book, localized } of localizedCandidates) {
            // المطابقة الموثوقة أشد من فهرس البحث: لا نحذف ال التعريف أو لام الاسم.
            const words = (value: string) => channelNameKey(value).split(' ').filter(word => word.length >= 2 && word.length <= 40);
            const fields = [words(entry.title), words(entry.text)];
            const titleForms = [localized.title, book.title].map(words).filter(parts => parts.length > 0);
            const authorForms = [localized.author, book.author].map(words).filter(parts => parts.length > 0);
            const contains = (phrase: string[], author = false) => fields.some(field => field.some((_, start) =>
              phrase.every((part, offset) => field[start + offset] === part || (author && offset === 0 && field[start] === `ل${part}`))
            ));
            const titleForm = titleForms.find(parts => contains(parts));
            const authorForm = authorForms.find(parts => contains(parts, true));
            // كلمة عنوان وحدها لا تصلح دليلاً مستقلاً على المؤلف.
            const separateAuthor = titleForm && authorForm?.some(word => !titleForm.includes(word));
            const known = new Set([...(titleForm || []), ...(authorForm || [])]);
            if (authorForm?.[0]) known.add(`ل${authorForm[0]}`);
            const fillers = new Set(['كتاب', 'روايه', 'للكاتب', 'الكاتب', 'تاليف', 'بقلم', 'pdf']);
            // يمنع عنواناً قريباً مثل «الغريب وقصص أخرى» من التطابق مع «الغريب» وحده.
            const extra = words(entry.title).some(word => !known.has(word) && !fillers.has(word));
            if (titleForm && authorForm && separateAuthor && !extra && !matches.some(match => match.id === book.id)) matches.push(book);
          }
          if (matches.length !== 1) {
            await this.sendMessage(chatId, 'ما كدرت أتأكد من هوية الكتاب من بيانات القناة، لذلك ما أگدر أرسل ملفه.');
            return;
          }
          await this.handleExtraServicesCb(cb, `svc:books:pdf:${matches[0].id}`, true);
        } catch (error) {
          console.error('Channel book verification failed:', error);
          await this.sendMessage(chatId, 'تعذّر التحقق من الكتاب هسه. جرّب مرة ثانية.');
        }
        return;
      }

      // 📥 ملف الكتاب PDF — نجيبه من إنترنت أرشيف عند الضغط (كتب الملكية العامة بس)
      if (parts[2] === 'pdf' || parts[2] === 'open') {
        const id = parts[3] || '';
        if (!bookCallbackAcknowledged) await this.answerCallbackQuery(cb.id, 'جاري التحقق من الملف…');
        let book: CatalogBook | null | undefined;
        try {
          book = await this.withBookTimeout(this.bookCatalog.byId(id), 8_000);
        } catch {
          await this.sendMessage(chatId, 'تعذّر الوصول لبيانات الكتاب هسه. جرّب مرة ثانية.');
          return;
        }
        if (!book) {
          await this.sendMessage(chatId, 'الكتاب مو موجود بالمكتبة؛ دوّر من جديد.');
          return;
        }
        let file;
        try {
          file = await this.withBookTimeout(this.bookCatalog.archivePdf(book), 15_000);
        } catch {
          await this.sendMessage(chatId, 'تعذّر التحقق من ملف PDF هسه. جرّب مرة ثانية.');
          return;
        }
        if (!file) {
          // ما نلفّق ملف ولا نرسل نسخة محفوظة — نقولها بصراحة.
          await this.sendMessage(
            chatId,
            `ما لكيت ملف PDF من الملكية العامة لهذا الكتاب هسه.\n\n` +
              `جرّب «كتاب ثاني» أو دوّر كتاب ثاني.`,
            [[{ text: '🎲 كتاب ثاني', callback_data: `svc:books:rand:${book.id}` }], [{ text: '📚 خدمة الكتب', callback_data: 'svc:books' }]]
          );
          return;
        }
        const localized = await this.withBookTimeout(this.bookCatalog.localize(book), 6_000)
          .catch(() => ({ title: book!.title, author: book!.author, localized: false }));
        const caption = `📄 *${this.mdSafe(localized.title)}* — ${this.mdSafe(localized.author)}`;
        const keyboard = [[{ text: '📚 خدمة الكتب', callback_data: 'svc:books' }]];
        // لا نرسل نسخة القناة إلا إذا طابقت بصمة وحجم نسخة أرشيف المتحقق من حقوقها.
        const channelFile = await this.bookCatalog.channelPdf(file.sha1, file.sizeBytes);
        let sent = channelFile ? await this.sendPdfDocument(chatId, channelFile, caption, keyboard) : null;
        // قد يتعطل معرّف تيليجرام؛ المصدر المتحقق منه يبقى احتياطياً.
        if (!sent?.ok) sent = await this.sendPdfDocument(chatId, file.url, caption, keyboard);
        // Telegram أحياناً ما يجلب الروابط أو يرفض حجمها؛ نرفع نسخة أرشيف بعد التحقق.
        if (!sent?.ok) sent = await this.uploadArchivePdf(chatId, file.url, file.sizeBytes, caption, keyboard, file.sha1);
        if (!sent?.ok) {
          await this.sendMessage(
            chatId,
            `ما كدرت أرسل ملف PDF هسه. جرّب مرة ثانية.`,
            [[{ text: '📚 خدمة الكتب', callback_data: 'svc:books' }]]
          );
        }
        return;
      }

      await this.answerCallbackQuery(cb.id, 'الاختيار غير معروف؛ ابدأ من جديد.', true);
      return;
    }

    // ── القائمة الرئيسية للخدمات الأخرى ──
    if (data === 'svc:main') {
      const text =
        `✨ *خدمات أخرى*\n` +
        `${SEP}\n` +
        `اختر الخدمة 👇`;
      const keyboard = [
        [
          { text: '🤫 همسة', callback_data: 'svc:whisper' },
          { text: '📥 تحميل سوشيال', callback_data: 'svc:dl' }
        ],
        [
          { text: '🎵 الأغاني', callback_data: 'svc:songs' },
          { text: '🎰 روليت', callback_data: 'svc:roulette' }
        ],
        [
          { text: '🔄 تحويل الصيغ', callback_data: 'svc:convert' },
          { text: '🎼 عزل الموسيقى', callback_data: 'svc:vocal' }
        ],
        [{ text: '🎶 قوائم الأغاني', callback_data: 'svc:playlists' }, { text: '📹 فيد دائري', callback_data: 'svc:shapevideo' }],
        [{ text: '🔔 التذكيرات', callback_data: 'svc:reminders' }, { text: '🏆 سجل المواجهات', callback_data: 'svc:headtohead' }],
        [
          { text: '⚡ قياس سرعة النت', callback_data: 'svc:speedtest' },
          { text: '⚽ مباريات كرة القدم', callback_data: 'svc:football' }
        ],
        [
          { text: '🎬 اقترحلي مشاهدة', callback_data: 'svc:recommend' },
          { text: '📚 اقترحلي كتاب', callback_data: 'svc:books' }
        ],
        [
          { text: '🎂 حساب العمر', callback_data: 'svc:age' }
        ],
        [
          { text: '🖼️ تعرّف على فيلم/أنمي', callback_data: 'svc:cinema:identify' },
          { text: '🔤 ترجمة الأعمال السينمائية', callback_data: 'svc:cinema:subtitles' }
        ],
        [{ text: '🔙 رجوع', callback_data: 'hub:main' }]
      ];
      if (messageId) await this.editMessageText(chatId, messageId, await this.withBotFooter(text), keyboard);
      else await this.sendMessage(chatId, await this.withBotFooter(text), keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (data === 'svc:cinema:identify') {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'خدمة التعرّف على الأفلام والأنمي تشتغل بالخاص فقط.', true);
        return;
      }
      this.pendingCinemaFlows.set(userId, { phase: 'identify' });
      const text = `🖼️ *تعرّف على فيلم أو مسلسل أو أنمي*\n${SEP}\nأرسل لقطة شاشة واضحة من العمل، وأحاول أطلع اسمه. الأفضل تكون اللقطة من داخل المشهد مو بوستر عام.\n\nملاحظة: تُرسل الصورة لخدمة خارجية حتى يتم تحليلها؛ لا ترسل صوراً خاصة.`;
      const keyboard = [[{ text: '🔙 إلغاء', callback_data: 'svc:main' }]];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (data === 'svc:cinema:subtitles') {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'خدمة الترجمات تشتغل بالخاص فقط.', true);
        return;
      }
      this.pendingCinemaFlows.set(userId, { phase: 'subtitle_title' });
      const text = `🔤 *البحث عن ترجمة*\n${SEP}\nاكتب الاسم الرسمي للفيلم أو المسلسل أو الأنمي. للأنمي والمسلسل راح أحدد الموسم والحلقة بالخطوة الجاية.`;
      const keyboard = [[{ text: '🔙 إلغاء', callback_data: 'svc:main' }]];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (data === 'cinema:subtitle:use-last') {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'خدمة الترجمات تشتغل بالخاص فقط.', true);
        return;
      }
      const recognized = this.lastCinemaRecognition.get(userId);
      if (!recognized) {
        await this.answerCallbackQuery(cb.id, 'ما عندي نتيجة تعرّف محفوظة؛ ابدأ بالتعرّف على لقطة أولاً.', true);
        return;
      }
      this.pendingCinemaFlows.set(userId, { phase: 'subtitle_kind', title: recognized.title });
      await this.answerCallbackQuery(cb.id, '');
      await this.sendMessage(userId, `🔤 أبحث عن ترجمة لـ *${this.mdSafe(recognized.title)}*. اختار النوع:`, [
        [{ text: '🎬 فيلم', callback_data: 'cinema:subtitle:kind:movie' }],
        [{ text: '📺 مسلسل أو أنمي', callback_data: 'cinema:subtitle:kind:series' }],
        [{ text: '❌ إلغاء', callback_data: 'svc:main' }]
      ]);
      return;
    }

    if (data.startsWith('cinema:subtitle:kind:')) {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'خدمة الترجمات تشتغل بالخاص فقط.', true);
        return;
      }
      const flow = this.pendingCinemaFlows.get(userId);
      const kind = data.endsWith(':movie') ? 'movie' : data.endsWith(':series') ? 'series' : null;
      if (!flow || flow.phase !== 'subtitle_kind' || !kind) {
        await this.answerCallbackQuery(cb.id, 'انتهت خطوة اختيار النوع؛ ابدأ بحثاً جديداً.', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, '');
      if (kind === 'movie') {
        this.pendingCinemaFlows.delete(userId);
        await this.searchCinemaSubtitles(userId, flow.title, 'movie');
      } else {
        this.pendingCinemaFlows.set(userId, { phase: 'subtitle_episode', title: flow.title });
        await this.sendMessage(userId, `📺 اكتب الموسم والحلقة لـ *${this.mdSafe(flow.title)}*\nمثال: \`S01E02\` أو \`1x02\`، أو: الموسم 1 الحلقة 2.`, [
          [{ text: '❌ إلغاء', callback_data: 'svc:main' }]
        ]);
      }
      return;
    }

    const subtitleDownload = data.match(/^cinema:sub:get:([a-z0-9]+):(\d+)$/i);
    if (subtitleDownload) {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'افتح الخاص حتى أرسل ملف الترجمة.', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, '📥 جاري تجهيز ملف الترجمة...');
      await this.sendCinemaSubtitle(userId, subtitleDownload[1], Number(subtitleDownload[2]));
      return;
    }

    // ── قائمة إنشاء همسة جديدة ──
    if (data === 'svc:whisper') {
      const text =
        `🤫 *إنشاء همسة سرية*\n` +
        `${SEP}\n` +
        `اختر لمن تريد توجيه الهمسة، وستصلك رسالة فورية من البوت تخبرك بمن فتحها مع محتوى الهمسة 👇`;
      const keyboard = [
        [
          { text: '👤 لشخص واحد', callback_data: 'wh:m:1' },
          { text: '👥 لشخصين', callback_data: 'wh:m:2' }
        ],
        [
          { text: '👥 لـ 3 أشخاص', callback_data: 'wh:m:3' },
          { text: '👥 لـ 4 أشخاص', callback_data: 'wh:m:4' }
        ],
        [
          { text: '👥 لـ 5 أشخاص', callback_data: 'wh:m:5' },
          { text: '🌍 للجميع', callback_data: 'wh:m:all' }
        ],
        [{ text: '⚡ لأول شخص فقط (تقفل بعده)', callback_data: 'wh:m:first' }],
        [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
      ];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ── اختيار نوع الهمسة ──
    if (data.startsWith('wh:m:')) {
      const mode = data.slice(5) as MS.WhisperMode;
      this.pendingSocialDl.delete(userId);
      this.pendingWhispers.set(userId, { step: 'awaiting_text', mode });
      const text =
        `🤫 *همسة جديدة — ${MS.whisperModeLabel(mode)}*\n` +
        `${SEP}\n` +
        `✍️ اكتب الآن *نص الهمسة* وأرسله هنا بالمحادثة:`;
      const keyboard = [[{ text: '🔙 إلغاء ورجوع', callback_data: 'svc:whisper' }]];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ── تخطي تحديد اليوزرات (لأول N أشخاص يفتحوها) ──
    if (data === 'wh:notarget') {
      const draft = this.pendingWhispers.get(userId);
      if (!draft || !draft.text) {
        await this.answerCallbackQuery(cb.id, 'اكتب نص الهمسة أولاً.', true);
        return;
      }
      this.pendingWhispers.delete(userId);
      const wh = MS.createWhisperRecord({
        creatorId: userId,
        creatorName: userName,
        creatorUsername: cb.from.username,
        mode: draft.mode,
        text: draft.text,
        allowedTargets: []
      });
      this.whispers.set(wh.id, wh);
      const readyText =
        `✅ *همستك جاهزة للإرسال!*\n` +
        `${SEP}\n` +
        `🔐 *النوع:* ${MS.whisperModeLabel(wh.mode)}\n` +
        `💬 *المحتوى:* «${this.mdSafe(wh.text)}»\n\n` +
        `👇 اضغط الزر بالأسفل لاختيار الكروب أو القناة وإرسالها فوراً:`;
      const readyKb = [
        [{ text: '📤 إرسال الهمسة للكروب أو القناة', switch_inline_query: `wh:${wh.id}` }],
        [{ text: '🤫 إنشاء همسة أخرى', callback_data: 'svc:whisper' }],
        [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
      ];
      if (messageId) await this.editMessageText(chatId, messageId, readyText, readyKb);
      else await this.sendMessage(chatId, readyText, readyKb);
      await this.answerCallbackQuery(cb.id, '✅ جاهزة للإرسال!');
      return;
    }

    // ── قائمة التحميل من السوشيال ميديا ──
    if (data === 'svc:dl') {
      const text =
        `📥 *التحميل من السوشيال ميديا*\n` +
        `${SEP}\n` +
        `اختر المنصة التي تريد تحميل المنشور منها 👇`;
      const keyboard = [
        [
          { text: '▶️ تحميل من يوتيوب', callback_data: 'dl:yt' },
          { text: '📌 تحميل من بنترست', callback_data: 'dl:pin' }
        ],
        [
          { text: '🎵 تحميل من تيك توك', callback_data: 'dl:tt' },
          { text: '📸 تحميل من إنستغرام', callback_data: 'dl:ig' }
        ],
        [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
      ];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ── تحميل فيديو يوتيوب بدقة عالية HD (1080p / 720p) حتى لو تجاوز 50MB ──
    if (data.startsWith('ytq:hd:')) {
      const videoId = data.slice('ytq:hd:'.length).trim();
      const lockKey = `hd:${userId}`;
      if (this.activeSocialDownloads.has(lockKey)) {
        await this.answerCallbackQuery(cb.id, '⏳ جاري تجهيز نسخة HD بالفعل، انتظر لحظات...', false);
        return;
      }
      this.activeSocialDownloads.add(lockKey);
      await this.answerCallbackQuery(cb.id, '🎬 جاري تجهيز النسخة عالية الدقة HD...');

      const waitMsg = await this.sendMessage(chatId, '⏳ جاري استخراج وتحميل النسخة عالية الدقة *HD* ...');
      const waitMsgId = waitMsg?.result?.message_id;

      await this.acquireDownloadSlot();
      try {
        const hdRes = await MS.extractYouTubeHighDefinition(videoId);
        if (waitMsgId) await this.deleteMessage(chatId, waitMsgId);

        if (!hdRes.ok || !hdRes.items.length) {
          const errSent = await this.sendMessage(
            chatId,
            hdRes.error || '⚠️ تعذّر استخراج نسخة HD حالياً — حاول مجدداً بعد لحظات.'
          );
          return;
        }

        const hdItem = hdRes.items[0];
        let deliveredInline = false;
        if (!hdItem.oversized) {
          const sentId = await this.sendMediaBinaryOrUrl(
            chatId,
            'video',
            hdItem.url,
            hdItem.headers,
            hdItem.bytes
          );
          hdItem.bytes = undefined;
          if (sentId) {
            deliveredInline = true;
          }
        } else {
          hdItem.bytes = undefined;
        }

        const qBadge = hdItem.quality ? `${hdItem.quality}p ` : '';
        const sizeNote = hdItem.sizeMB ? ` (${hdItem.sizeMB} MB)` : '';
        const kb: any[][] = [];
        if (!deliveredInline) {
          kb.push([{ text: `📥 تنزيل نسخة ${qBadge}HD الكاملة مباشرة${sizeNote}`, url: hdItem.url }]);
        }
        kb.push([
          { text: '📥 تحميل منشور آخر', callback_data: 'svc:dl' },
          { text: '🔙 خدمات أخرى', callback_data: 'svc:main' }
        ]);

        const doneMsg = await this.sendMessage(
          chatId,
          deliveredInline
            ? `🎬 *تم إرسال النسخة عالية الدقة (${qBadge}HD) بنجاح!*`
            : `🎬 *النسخة عالية الدقة (${qBadge}HD) جاهزة للتحميل الكامل${sizeNote}!*\n` +
                `بما أن حجم النسخة يتجاوز سقف الرفع المباشر في تيليجرام (50MB)، اضغط الزر أدناه لتنزيل الملف الكامل بأقصى سرعة مباشرة إلى جهازك:`,
          kb
        );
      } finally {
        this.releaseDownloadSlot();
        this.activeSocialDownloads.delete(lockKey);
      }
      return;
    }

    // ── إعادة محاولة آخر رابط فشل (بدل ما يكتبه المستخدم مرة ثانية) ──
    if (data === 'dlretry') {
      const last = this.lastSocialAttempt.get(userId);
      if (!last) {
        await this.answerCallbackQuery(cb.id, 'أرسل الرابط مرة ثانية.', true);
        return;
      }
      if (messageId) await this.deleteMessage(chatId, messageId);
      await this.answerCallbackQuery(cb.id, '🔄 جاري إعادة المحاولة...');
      this.pendingSocialDl.set(userId, last.platform);
      await this.handleSocialDownloadInput(userId, last.url);
      return;
    }

    // ── اختيار منصة التحميل ──
    if (data.startsWith('dl:')) {
      const platform = data.slice(3) as MS.SocialPlatform;
      this.pendingWhispers.delete(userId);
      this.pendingSocialDl.set(userId, platform);
      const text =
        `📥 *التحميل من ${MS.socialPlatformLabel(platform)}*\n` +
        `${SEP}\n` +
        `🔗 أرسل الآن *رابط المنشور* هنا بالمحادثة ليتم تحميله وإرساله لك مباشرة 👇`;
      const keyboard = [[{ text: '🔙 رجوع للمنصات', callback_data: 'svc:dl' }]];
      if (messageId) {
        await this.editMessageText(chatId, messageId, text, keyboard);
      } else {
        const promptSent = await this.sendMessage(chatId, text, keyboard);
      }
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ── 🎵 البحث عن الأغاني ──
    if (data === 'svc:songs') {
      const text =
        `🎵 *البحث عن الأغاني*\n` +
        `${SEP}\n` +
        `اكتب \`يوت + اسم الأغنية\` للبحث والتحميل.`;
      const keyboard = [[{ text: '🔙 رجوع', callback_data: 'svc:main' }]];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ── 🎰 الروليت (سحب القنوات التفاعلي + قرعة الأسماء السريعة) ──
    if (data === 'svc:roulette') {
      const text =
        `🎰 *الروليت*\n` +
        `${SEP}\n` +
        `اختر نوع الروليت 👇`;
      const keyboard = [
        [inlineDestinationButton('🎰 روليت أونلاين', 'roulette', true)],
        [{ text: '📝 قرعة أسماء سريعة', callback_data: 'svc:roulette_list' }],
        [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
      ];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (data === 'svc:roulette_list') {
      this.pendingRouletteText.add(userId);
      const text =
        `📝 *قرعة أسماء سريعة*\n` +
        `${SEP}\n` +
        `أرسل الأسماء أو الخيارات (كل اسم بسطر أو بينها فواصل) 👇`;
      const keyboard = [[{ text: '🔙 رجوع', callback_data: 'svc:roulette' }]];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (data === 'rltl:spin') {
      const saved = this.privateRouletteLists.get(userId);
      if (!saved || saved.length < 2) {
        await this.answerCallbackQuery(cb.id, 'أرسل قائمة الأسماء أولاً.', true);
        return;
      }
      const winner = EXT.pickRandomFromChoices(saved);
      await this.answerCallbackQuery(cb.id, `🎉 الفائز: ${winner}`);
      const text =
        `🎰 *نتيجة الروليت*\n` +
        `${SEP}\n` +
        `👥 العدد: *${saved.length}*\n` +
        `🏆 *الفائز:* *${this.mdSafe(winner)}*`;
      const keyboard = [
        [{ text: '🔄 تدوير مرة ثانية', callback_data: 'rltl:spin' }],
        [{ text: '📝 قائمة جديدة', callback_data: 'svc:roulette_list' }],
        [{ text: '🔙 خدمات أخرى', callback_data: 'svc:main' }]
      ];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      return;
    }

    if (data.startsWith('shape:')) {
      if (cb.message?.chat.type !== 'private' || chatId !== userId) {
        await this.answerCallbackQuery(cb.id, 'هاي الخدمة تشتغل بالخاص فقط.', true);
        return;
      }
      const match = data.match(/^shape:([a-f0-9]{32}):(circle)$/);
      const draft = this.shapeVideos.get(userId);
      if (!match || !draft?.fileId || draft.session !== match[1] || Date.now() - draft.at >= 3600_000) {
        await this.answerCallbackQuery(cb.id, 'انتهى اختيار الفيديو. أرسل الفيديو من جديد.', true);
        return;
      }
      if (match[2] === 'circle' && draft.directCircle) {
        if (this.directCircleUploads.has(userId)) {
          await this.answerCallbackQuery(cb.id, 'جاري إرسال الفيديو، انتظر شوي.', true);
          return;
        }
        this.directCircleUploads.add(userId);
        await this.answerCallbackQuery(cb.id, 'جاري إرسال الفيديو...');
        const wait = await this.sendMessage(chatId, 'جاري إرسال الفيد الدائري.');
        try {
          const bytes = await this.downloadShapeVideo(userId, match[1], true);
          const sent = bytes && await this.sendBinaryMultipart(chatId, 'sendVideoNote', 'video_note', bytes, 'video.mp4', 'video/mp4');
          if (sent) { if (wait?.result?.message_id) await this.deleteMessage(chatId, wait.result.message_id); }
          else {
            const text = 'ما گدرت أرسل الفيديو مباشرة. ممكن صيغته غير مدعومة؛ دوس «حوّل الفيد» حتى أحاول بطريقة ثانية.';
            const keyboard = [[{ text: 'حوّل الفيد', web_app: { url: this.shapeVideoUrl(match[1], 'circle') } }]];
            if (wait?.result?.message_id) await this.editMessageText(chatId, wait.result.message_id, text, keyboard);
            else await this.sendMessage(chatId, text, keyboard);
          }
        } catch {
          if (wait?.result?.message_id) await this.deleteMessage(chatId, wait.result.message_id);
          await this.sendMessage(chatId, 'تعذّر إرسال الفيديو هسه. جرّب مرة ثانية.');
        } finally { this.directCircleUploads.delete(userId); }
        return;
      }
      await this.answerCallbackQuery(cb.id, 'هذا الشكل يحتاج تحويل فيديو.', true);
      return;
    }

    if (data === 'svc:shapevideo') {
      if (cb.message?.chat.type !== 'private') {
        await this.answerCallbackQuery(cb.id, 'هاي الخدمة تشتغل بالخاص فقط.', true);
        return;
      }
      for (const [id, item] of this.shapeVideos) if (Date.now() - item.at >= 3600_000) this.shapeVideos.delete(id);
      while (this.shapeVideos.size >= 1000) this.shapeVideos.delete(this.shapeVideos.keys().next().value!);
      this.shapeVideos.set(userId, { fileId: '', session: '', at: Date.now() });
      const text = 'فيد دائري\n\nأرسل فيديو مدته لحد 60 ثانية وحجمه أقل من 20 MB. الفيديو المربع ينرسل مباشرة إذا صيغته مدعومة، والبقية تحتاج تحويل على جهازك.';
      const keyboard = [[{ text: 'رجوع', callback_data: 'svc:main' }]];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ── 🔄 تحويل الصيغ وتعديل معلومات الصوتيات ──
    if (data === 'svc:convert') {
      this.pendingConvert.set(userId, { fileId: '', kind: 'waiting' });
      const text =
        `🔄 *تحويل الصيغ وتعديل الصوتيات*\n` +
        `${SEP}\n` +
        `أرسل الآن الملف هنا بالمحادثة، أو افتح «الإعدادات المخصصة» ثم «تخصيص إعدادات» لحفظ إعداد للأغاني القادمة:\n` +
        `• 🎵 أغنية أو 🎙️ بصمة ⬅️ تحويل الصيغة أو *تعديل الاسم والفنان واسم الملف والصورة*\n` +
        `• 🎬 فيديو ⬅️ صوت / بصمة / GIF\n` +
        `• 🖼️ صورة ⇄ ✨ ملصق / 📑 PDF\n` +
        `• 🎞️ متحركة GIF ⬅️ 🎬 فيديو`;
      const keyboard: any[][] = [
        [{ text: '⚙️ الإعدادات المخصصة', callback_data: 'conv:preset:menu' }],
        [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
      ];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    if (data.startsWith('conv:')) {
      await this.executeFormatConversion(cb, data.slice(5));
      return;
    }

    // ── 🎼 عزل الموسيقى عن الأغنية ──
    if (data === 'svc:vocal') {
      this.pendingVocalSep.add(userId);
      const text =
        `🎼 *عزل الموسيقى عن الأغنية*\n` +
        `${SEP}\n` +
        `أرسل الآن *ملف الأغنية / الفيديو / البصمة* أو اكتب *اسم الأغنية* ليتم فصل الصوت عن الموسيقى 👇`;
      const keyboard = [[{ text: '🔙 رجوع', callback_data: 'svc:main' }]];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }

    // ── 🎂 حساب العمر ──
    if (data === 'svc:age') {
      this.pendingAgeCalc.add(userId);
      const text =
        `🎂 *حساب العمر*\n` +
        `${SEP}\n` +
        `أرسل تاريخ ميلادك — مثال: \`15/8/2003\` 👇`;
      const keyboard = [[{ text: '🔙 رجوع', callback_data: 'svc:main' }]];
      if (messageId) await this.editMessageText(chatId, messageId, text, keyboard);
      else await this.sendMessage(chatId, text, keyboard);
      await this.answerCallbackQuery(cb.id, '');
      return;
    }
  }

  /** معالجة سحب الروليت التفاعلي داخل القنوات والكروبات والرسائل المضمّنة */
  private async handleRouletteChannelCb(cb: TelegramCallbackQuery, rawData: string) {
    const parts = rawData.split(':');
    const action = parts[1] || '';
    const rltId = parts[2] || '';
    let sess = this.rouletteSessions.get(rltId);

    if (!sess) {
      const clickerName = `${cb.from.first_name}${cb.from.last_name ? ` ${cb.from.last_name}` : ''}`.trim();
      sess = EXT.createRouletteSession(
        rltId || Date.now().toString(36).slice(-5),
        String(cb.message?.chat.id || ''),
        String(cb.from.id),
        clickerName
      );
      this.rouletteSessions.set(sess.id, sess);
    }

    const uid = String(cb.from.id);
    const uname = `${cb.from.first_name}${cb.from.last_name ? ` ${cb.from.last_name}` : ''}`.trim();

    if (action === 'join') {
      const res = EXT.toggleRouletteParticipant(sess, uid, uname);
      if (!res.ok) {
        await this.answerCallbackQuery(cb.id, res.reason || 'مغلق', true);
        return;
      }
      await this.answerCallbackQuery(
        cb.id,
        res.joined ? '✅ تم تسجيل اسمك بالسحب!' : '↩️ تم انسحابك من السحب.'
      );
    } else if (action === 'spin' || action === 'lock') {
      const isOrganizer = !sess.creatorId || sess.creatorId === uid || this.isOwner(uid);
      let isAdmin = isOrganizer;
      if (!isAdmin && cb.message?.chat.id) {
        const admins = await this.getChatAdministrators(String(cb.message.chat.id));
        isAdmin = admins.some(a => String(a?.user?.id || '') === uid);
      }
      if (!isAdmin) {
        await this.answerCallbackQuery(cb.id, '⛔ السحب والقفل خاص بمنظّم الروليت فقط!', true);
        return;
      }

      if (action === 'lock') {
        sess.open = !sess.open;
        await this.answerCallbackQuery(cb.id, sess.open ? '🔓 تم فتح المشاركة' : '🔒 تم قفل المشاركة');
      } else {
        const spin = EXT.spinRouletteWinner(sess);
        if (!spin.ok || !spin.winner) {
          await this.answerCallbackQuery(cb.id, spin.reason || 'لا يوجد مشاركون!', true);
          return;
        }
        await this.answerCallbackQuery(cb.id, `🎉 الفائز: ${spin.winner.name}`, true);
      }
    }

    const view = EXT.renderRouletteChannelView(sess);
    if (cb.inline_message_id) {
      await this.editInlineMessageText(cb.inline_message_id, view.text, view.keyboard, 'MarkdownV2');
    } else if (cb.message?.chat.id && cb.message?.message_id) {
      await this.editMessageText(
        String(cb.message.chat.id),
        cb.message.message_id,
        view.text,
        view.keyboard,
        'MarkdownV2'
      );
    }
  }

  private async handleCinemaScreenshot(uid: string, fileId: string, mimeType: string) {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    const wait = await this.sendMessage(uid, '🔎 دا أتعرف على العمل من اللقطة...');
    const waitId = Number(wait?.result?.message_id) || undefined;
    try {
      const file = await this.downloadTelegramFileBytes(fileId);
      if (!file?.bytes?.length) {
        if (waitId) await this.editMessageText(uid, waitId, '⚠️ ما كدرت أقرأ الصورة. أرسلها مرة ثانية كصورة أو ملف.');
        else await this.sendMessage(uid, '⚠️ ما كدرت أقرأ الصورة. أرسلها مرة ثانية كصورة أو ملف.');
        return;
      }
      if (file.bytes.length > 12 * 1024 * 1024) {
        if (waitId) await this.editMessageText(uid, waitId, '⚠️ الصورة كبيرة؛ أرسل لقطة شاشة أصغر من 12 ميغابايت.');
        return;
      }
      const detected = await Cinema.identifyCinemaScreenshot(file.bytes, mimeType, this.geminiApiKey);
      if (!detected) {
        const text = 'ما حصلت تطابق واثق من هاي الصورة، وما أريد أخمّن اسم غلط. جرّب لقطة أوضح من مشهد داخل العمل، مو بوستر أو صورة عامة.';
        if (waitId) await this.editMessageText(uid, waitId, text, [[{ text: '🔎 جرّب لقطة ثانية', callback_data: 'svc:cinema:identify' }], [{ text: '🔙 الخدمات', callback_data: 'svc:main' }]]);
        else await this.sendMessage(uid, text);
        return;
      }
      if (detected.type === 'anime') {
        const anime = detected.recognition;
        this.lastCinemaRecognition.set(uid, { title: anime.title, kind: 'series' });
        const confidence = Math.round(anime.similarity * 100);
        const episode = anime.episode && anime.episode !== 'null' ? `\n📺 الحلقة: *${this.mdSafe(String(anime.episode))}*` : '';
        const nativeTitle = anime.nativeTitle && anime.nativeTitle !== anime.title
          ? `\n🈯 الاسم الأصلي: ${this.mdSafe(anime.nativeTitle)}`
          : '';
        const text = `🍥 *أقرب تطابق أنمي*\n${SEP}\n🎞️ *${this.mdSafe(anime.title)}*${nativeTitle}${episode}\n🎯 تشابه اللقطة: ${confidence}%\n\nالنوع تأكد أولاً من شكل الصورة، وبعدها قارنّا اللقطة بمشاهد الأنمي.`;
        if (waitId) await this.editMessageText(uid, waitId, text, [[{ text: '🔤 أبحث عن ترجمة', callback_data: 'cinema:subtitle:use-last' }], [{ text: '🔎 لقطة ثانية', callback_data: 'svc:cinema:identify' }], [{ text: '🔙 الخدمات', callback_data: 'svc:main' }]]);
        else await this.sendMessage(uid, text);
        return;
      }

      const visual = detected.recognition;
      const recognizedKind: Cinema.CinemaSubtitleKind = visual.kind === 'movie' ? 'movie' : 'series';
      this.lastCinemaRecognition.set(uid, { title: visual.title, kind: recognizedKind });
      const titleParts = [`🎞️ *${this.mdSafe(visual.title)}*`];
      if (visual.originalTitle && visual.originalTitle.toLowerCase() !== visual.title.toLowerCase()) titleParts.push(`🈯 الاسم الأصلي: ${this.mdSafe(visual.originalTitle)}`);
      if (visual.year) titleParts.push(`📅 ${visual.year}`);
      const kindLabel = visual.kind === 'movie' ? 'فيلم' : visual.kind === 'anime' ? 'أنمي' : 'مسلسل';
      titleParts.push(`📺 النوع: ${kindLabel}`);
      titleParts.push(`🎯 ثقة التعرّف: ${Math.round(visual.confidenceScore)}%`);
      const text = `🎬 *نتيجة التعرّف*\n${SEP}\n${titleParts.join('\n')}\n\n${visual.note ? this.mdSafe(visual.note) : 'تم التأكد أن اللقطة حقيقية وليست أنمي قبل تحديد الاسم.'}`;
      const keyboard = [[{ text: '🔤 أبحث عن ترجمة هذا العمل', callback_data: 'cinema:subtitle:use-last' }], [{ text: '🔎 لقطة ثانية', callback_data: 'svc:cinema:identify' }], [{ text: '🔙 الخدمات', callback_data: 'svc:main' }]];
      if (waitId) await this.editMessageText(uid, waitId, text, keyboard);
      else await this.sendMessage(uid, text, keyboard);
    } catch (error) {
      console.error('Cinema image recognition failed:', error);
      const text = '⚠️ صار خلل بالتعرّف على اللقطة. جرّب من جديد بعد شوي.';
      if (waitId) await this.editMessageText(uid, waitId, text, [[{ text: '🔎 إعادة المحاولة', callback_data: 'svc:cinema:identify' }], [{ text: '🔙 الخدمات', callback_data: 'svc:main' }]]);
      else await this.sendMessage(uid, text);
    }
  }

  private async searchCinemaSubtitles(uid: string, title: string, kind: Cinema.CinemaSubtitleKind, season?: number, episode?: number) {
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    if (!this.openSubtitlesApiKey) {
      await this.sendMessage(uid, '🔤 خدمة الترجمات مو مفعّلة حالياً.');
      return;
    }
    for (const key of this.cinemaSubtitleResults.keys()) {
      if (key.startsWith(`${uid}:`)) this.cinemaSubtitleResults.delete(key);
    }
    const wait = await this.sendMessage(uid, '🔎 دا أبحث بترجمات OpenSubtitles...');
    const waitId = Number(wait?.result?.message_id) || undefined;
    try {
      const results = await Cinema.searchOpenSubtitles({
        apiKey: this.openSubtitlesApiKey,
        userAgent: this.openSubtitlesUserAgent,
        title,
        kind,
        season,
        episode
      });
      if (!results.length) {
        const detail = kind === 'series' ? ` للموسم ${season}، الحلقة ${episode}` : '';
        if (waitId) await this.editMessageText(uid, waitId, `ما لكيت ترجمة عربية أو إنجليزية مطابقة لـ *${this.mdSafe(title)}*${detail}. جرّب كتابة الاسم الأصلي أو اسم إصدار مختلف.`);
        else await this.sendMessage(uid, `ما لكيت ترجمة مطابقة لـ *${this.mdSafe(title)}*.`);
        return;
      }
      const resultToken = `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
      this.cinemaSubtitleResults.set(`${uid}:${resultToken}`, results);
      while (this.cinemaSubtitleResults.size > 200) {
        const oldest = this.cinemaSubtitleResults.keys().next().value;
        if (oldest === undefined) break;
        this.cinemaSubtitleResults.delete(oldest);
      }
      const keyboard: any[][] = results.map((result, index) => {
        const language = result.language === 'ar' ? '🇮🇶 عربي' : '🇬🇧 English';
        const episodeLabel = result.season && result.episode ? ` · S${String(result.season).padStart(2, '0')}E${String(result.episode).padStart(2, '0')}` : '';
        const label = `${language} · ${result.fileName}${episodeLabel}`.slice(0, 60);
        return [{ text: label, callback_data: `cinema:sub:get:${resultToken}:${index}` }];
      });
      keyboard.push([{ text: '🔤 بحث جديد', callback_data: 'svc:cinema:subtitles' }]);
      keyboard.push([{ text: '🔙 الخدمات', callback_data: 'svc:main' }]);
      const episodeText = kind === 'series' ? ` · الموسم ${season}، الحلقة ${episode}` : '';
      const text = `🔤 *لقيت ${results.length} ملف ترجمة*\n${SEP}\n🎞️ ${this.mdSafe(title)}${episodeText}\nاختار الملف حتى أرسله إلك مباشرة:`;
      if (waitId) await this.editMessageText(uid, waitId, text, keyboard);
      else await this.sendMessage(uid, text, keyboard);
    } catch (error) {
      console.error('OpenSubtitles search failed:', error);
      const text = '⚠️ تعذّر البحث في OpenSubtitles هسه. جرّب مرة ثانية بعد شوي.';
      if (waitId) await this.editMessageText(uid, waitId, text, [[{ text: '🔤 إعادة البحث', callback_data: 'svc:cinema:subtitles' }], [{ text: '🔙 الخدمات', callback_data: 'svc:main' }]]);
      else await this.sendMessage(uid, text);
    }
  }

  private async sendCinemaSubtitle(uid: string, resultToken: string, index: number) {
    const result = this.cinemaSubtitleResults.get(`${uid}:${resultToken}`)?.[index];
    if (!result) {
      await this.sendMessage(uid, '⚠️ انتهت صلاحية نتائج الترجمة؛ ابحث عن العمل مرة ثانية.');
      return;
    }
    await this.sendMessage(uid, '📥 دا أنزّل ملف الترجمة...');
    try {
      const subtitle = await Cinema.downloadOpenSubtitle({
        apiKey: this.openSubtitlesApiKey,
        userAgent: this.openSubtitlesUserAgent,
        fileId: result.fileId
      });
      const form = new FormData();
      form.append('chat_id', uid);
      form.append('document', new Blob([subtitle.bytes as unknown as ArrayBuffer], { type: 'application/x-subrip' }), subtitle.fileName);
      form.append('caption', `🔤 ترجمة ${result.language === 'ar' ? 'عربية' : 'إنجليزية'}\n🎞️ ${result.title}${result.year ? ` (${result.year})` : ''}\nالمصدر: OpenSubtitles`);
      const response = await fetch(`https://api.telegram.org/bot${this.token}/sendDocument`, { method: 'POST', body: form });
      const payload: any = await response.json();
      if (!payload?.ok) throw new Error(String(payload?.description || 'Telegram refused the subtitle file'));
    } catch (error) {
      console.error('OpenSubtitles file delivery failed:', error);
      await this.sendMessage(uid, '⚠️ ما كدرت أرسل ملف الترجمة؛ جرّب نتيجة ثانية أو أعد البحث بعد شوي.');
    }
  }

  private async handlePrivateRouletteTextInput(uid: string, rawText: string) {
    const items = EXT.parseRouletteTextChoices(rawText);
    if (items.length < 2) {
      await this.sendMessage(uid, '⚠️ أرسل خيارين أو اسمين على الأقل (كل اسم بسطر أو بينها فواصل).');
      return;
    }
    this.pendingRouletteText.delete(uid);
    this.privateRouletteLists.set(uid, items);
    const winner = EXT.pickRandomFromChoices(items);
    await this.sendMessage(
      uid,
      `🎰 *نتيجة الروليت*\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `👥 العدد: *${items.length}*\n` +
        `🏆 *الفائز:* *${this.mdSafe(winner)}*`,
      [
        [{ text: '🔄 تدوير مرة ثانية', callback_data: 'rltl:spin' }],
        [{ text: '📝 قائمة جديدة', callback_data: 'svc:roulette_list' }],
        [{ text: '🔙 خدمات أخرى', callback_data: 'svc:main' }]
      ]
    );
  }

  private async handleAgeCalcTextInput(uid: string, rawText: string) {
    const res = EXT.calculateExactAge(rawText);
    if (!res.ok) {
      await this.sendMessage(uid, res.error || '⚠️ صيغة التاريخ غير صحيحة — مثال: `15/8/2003`', [
        [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
      ]);
      return;
    }
    this.pendingAgeCalc.delete(uid);
    await this.sendMessage(uid, EXT.formatAgeCard(res), [
      [{ text: '🎂 حساب تاريخ آخر', callback_data: 'svc:age' }],
      [{ text: '🔙 خدمات أخرى', callback_data: 'svc:main' }]
    ]);
  }

  /** تنزيل بايتات أي ملف مرسل إلى تيليجرام عبر getFile */
  private async downloadTelegramFileBytes(fileId: string): Promise<{ bytes: Uint8Array; filePath: string } | null> {
    if (!this.token || !fileId) return null;
    try {
      const r = await fetch(`https://api.telegram.org/bot${this.token}/getFile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_id: fileId })
      });
      const j: any = await r.json();
      const filePath = j?.result?.file_path;
      if (!j?.ok || !filePath) return null;
      const dl = await fetch(`https://api.telegram.org/file/bot${this.token}/${filePath}`);
      if (!dl.ok) return null;
      const bytes = new Uint8Array(await dl.arrayBuffer());
      return { bytes, filePath: String(filePath) };
    } catch {
      return null;
    }
  }

  /**
   * يجيب بايتات OGG/Opus فقط. إذا الملف أصلاً OGG/Opus يمر كما هو، وإذا ماكو
   * تحويل متاح يرجع null حتى لا ينرسل فويس فارغ للمستخدم.
   */
  private async toVoiceBytes(bytes: Uint8Array): Promise<Uint8Array | null> {
    if (isTelegramVoice(bytes)) return bytes;
    if (!audioTranscoder) return null;
    try {
      const converted = await audioTranscoder(bytes);
      return converted && isTelegramVoice(converted) ? converted : null;
    } catch {
      return null;
    }
  }

  private async sendBinaryMultipart(
    chatId: string,
    method: 'sendAudio' | 'sendVoice' | 'sendDocument' | 'sendPhoto' | 'sendSticker' | 'sendVideo' | 'sendVideoNote' | 'sendAnimation',
    fieldName: string,
    bytes: Uint8Array,
    fileName: string,
    mimeType: string,
    extraFields?: Record<string, string>
  ): Promise<number | null> {
    if (!this.token) return null;
    try {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append(fieldName, new Blob([bytes as unknown as ArrayBuffer], { type: mimeType }), fileName);
      if (method === 'sendAudio') {
        const quote = await this.getSongBotQuote();
        if (quote) {
          form.append('caption', quote.caption);
          form.append('caption_entities', JSON.stringify(quote.caption_entities));
        }
      }
      if (extraFields) {
        for (const [k, v] of Object.entries(extraFields)) {
          form.append(k, v);
        }
      }
      const r = await fetch(`https://api.telegram.org/bot${this.token}/${method}`, {
        method: 'POST',
        body: form
      });
      const j: any = await r.json();
      if (j?.ok) return Number(j?.result?.message_id) || 1;
      return null;
    } catch {
      return null;
    }
  }

  private async handleShapeVideoInput(uid: string, msg: TelegramMessage): Promise<void> {
    // A new media input invalidates old buttons even when the new file is rejected.
    this.shapeVideos.set(uid, { fileId: '', session: '', at: Date.now() });
    const video = msg.video || msg.video_note || (String(msg.document?.mime_type || '').startsWith('video/') ? msg.document : null);
    if (!video?.file_id) {
      await this.sendMessage(uid, 'أرسل فيديو حتى نغيّر شكله.');
      return;
    }
    if (Number(video.file_size || 0) > 20 * 1024 * 1024) {
      await this.sendMessage(uid, 'حجم الفيديو أكبر من 20 MB. أرسل مقطع أصغر.');
      return;
    }
    if (Number(video.duration || 0) > 60) {
      await this.sendMessage(uid, 'مدة الفيديو أكثر من 60 ثانية. أرسل مقطع أقصر.');
      return;
    }
    const width = Number(msg.video?.width), height = Number(msg.video?.height), duration = Number(msg.video?.duration);
    const mime = String(msg.video?.mime_type || '').toLowerCase();
    const directCircle = Number.isInteger(width) && width > 0 && width === height && Number.isFinite(duration) && duration >= 0 && duration <= 60 && (!mime || mime === 'video/mp4');
    const session = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    this.shapeVideos.set(uid, { fileId: String(video.file_id), session, at: Date.now(), directCircle });
    const circle = directCircle ? {text:'فيد دائري',callback_data:`shape:${session}:circle`} : {text:'حوّل لفيد دائري',web_app:{url:this.shapeVideoUrl(session,'circle')}};
    const text = directCircle ? 'دوس «فيد دائري» حتى أرسله بالمحادثة.' : 'هذا الفيديو يحتاج تحويل على جهازك حتى ينرسل دائري.';
    await this.sendMessage(uid, text, [[circle], [{text:'رجوع للخدمات',callback_data:'svc:main'}]]);
  }

  private shapeVideoUrl(session: string, shape: string): string {
    const url = new URL('/shape-video/', this.interactiveGamesUrl);
    url.searchParams.set('session', session);
    url.searchParams.set('shape', shape);
    return url.toString();
  }

  public shapeVideoAllowed(uid: string, session: string): boolean {
    const draft = this.shapeVideos.get(uid);
    return Boolean(draft?.fileId && draft.session === session && Date.now() - draft.at < 3600_000);
  }

  /** Bound downloads and never expose the Telegram file URL or token. */
  private async downloadShapeVideo(uid: string, session: string, onlySquare: boolean): Promise<Uint8Array | null> {
    const draft = this.shapeVideos.get(uid);
    if (!draft?.fileId || !this.shapeVideoAllowed(uid, session) || (onlySquare && !draft.directCircle)) return null;
    const limit = 20 * 1024 * 1024;
    try {
      const response = await fetch(`https://api.telegram.org/bot${this.token}/getFile`, {
        method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({file_id:draft.fileId}), signal:AbortSignal.timeout(15000)
      });
      const json: any = await response.json(), path = json?.result?.file_path;
      if (!response.ok || !json?.ok || typeof path !== 'string' || !/^[a-zA-Z0-9_./-]+$/.test(path) || path.split('/').includes('..') || Number(json?.result?.file_size || 0) > limit) return null;
      const input = await fetch(`https://api.telegram.org/file/bot${this.token}/${path}`, {signal:AbortSignal.timeout(30000)});
      if (!input.ok || !input.body || Number(input.headers.get('content-length') || 0) > limit) return null;
      const reader = input.body.getReader(), chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.length;
        if (total > limit) { await reader.cancel(); return null; }
        chunks.push(part.value);
      }
      const current = this.shapeVideos.get(uid);
      if (!current?.fileId || !this.shapeVideoAllowed(uid, session) || (onlySquare && !current.directCircle) || total < 12) return null;
      const output = new Uint8Array(total);
      let pos = 0; for (const chunk of chunks) { output.set(chunk,pos); pos += chunk.length; }
      if (onlySquare && String.fromCharCode(...output.subarray(4,8)) !== 'ftyp') return null;
      return output;
    } catch { return null; }
  }

  /** These methods are only exposed through the signed Telegram Mini App Worker route. */
  public async shapeVideoSource(uid: string, session: string): Promise<Response> {
    if (!this.shapeVideoAllowed(uid, session)) return new Response('expired', {status:403});
    const bytes = await this.downloadShapeVideo(uid, session, false);
    return bytes ? new Response(bytes as unknown as BodyInit, {headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store'}}) : new Response('unavailable', {status:502});
  }

  public async sendShapeVideo(uid: string, session: string, shape: string, bytes: Uint8Array): Promise<boolean> {
    if (!this.shapeVideoAllowed(uid, session) || shape !== 'circle' || bytes.length < 16 || bytes.length > 15 * 1024 * 1024 || String.fromCharCode(...bytes.subarray(4,8)) !== 'ftyp' || this.directCircleUploads.has(uid)) return false;
    this.directCircleUploads.add(uid);
    try {
      return Boolean(await this.sendBinaryMultipart(uid, 'sendVideoNote', 'video_note', bytes, 'video.mp4', 'video/mp4', {length:'480'}));
    } finally { this.directCircleUploads.delete(uid); }
  }

  /** استلام الملف المراد تحويل صيغته وعرض الصيغ المتاحة فوراً */
  private async handleFormatConvertMediaInput(uid: string, msg: TelegramMessage) {
    let fileId = '';
    let kind = '';

    if (msg.video) {
      fileId = msg.video.file_id;
      kind = 'video';
    } else if (msg.video_note) {
      // Round video notes (الفيد الدائري) are plain MP4s, they just arrive under another field.
      fileId = msg.video_note.file_id;
      kind = 'video';
    } else if (msg.animation) {
      fileId = msg.animation.file_id;
      kind = 'animation';
    } else if (msg.audio) {
      fileId = msg.audio.file_id;
      kind = 'audio';
    } else if (msg.voice) {
      fileId = msg.voice.file_id;
      kind = 'voice';
    } else if (msg.photo && msg.photo.length) {
      fileId = msg.photo[msg.photo.length - 1].file_id;
      kind = 'photo';
    } else if (msg.sticker) {
      if (msg.sticker.is_animated) {
        await this.sendMessage(uid, '⚠️ أرسل ملصقاً ثابتاً أو صورة لتحويلها.');
        return;
      }
      fileId = msg.sticker.file_id;
      kind = 'sticker';
    } else if (msg.document) {
      const mime = String(msg.document.mime_type || '').toLowerCase();
      fileId = msg.document.file_id;
      if (mime.startsWith('image/')) kind = 'photo';
      else if (mime.startsWith('video/')) kind = 'video';
      else if (mime.startsWith('audio/')) kind = 'audio';
    }

    if (!fileId || !kind) {
      await this.sendMessage(uid, '⚠️ أرسل فيديو أو صوتاً أو بصمة أو صورة أو ملصقاً لتحويل صيغته.');
      return;
    }

    this.pendingConvert.set(uid, { fileId, kind });

    if (kind === 'audio' || kind === 'voice' || kind === 'video') {
      const initialTitle = String(msg.audio?.title || '').trim();
      const initialArtist = String(msg.audio?.performer || '').trim();
      const rawName = String(msg.audio?.file_name || msg.document?.file_name || 'audio')
        .replace(/\.[^.]+$/, '')
        .trim();
      this.audioEditDrafts.set(uid, {
        fileId,
        sourceKind: kind,
        title: initialTitle,
        artist: initialArtist,
        fileName: rawName || 'audio',
        coverFileId: String(msg.audio?.thumbnail?.file_id || msg.audio?.thumb?.file_id || '') || undefined
      });
    }

    const optionsByKind: Record<string, any[][]> = {
      video: [
        [{ text: '🎵 تحويل إلى ملف صوتي (M4A)', callback_data: 'conv:to_audio' }],
        [{ text: '✏️ استخراج الصوت وتعديل الاسم والفنان والصورة', callback_data: 'conv:edit_open' }],
        [{ text: '🎙️ تحويل إلى بصمة صوتية (Voice)', callback_data: 'conv:to_voice' }],
        [{ text: '🎞️ تحويل إلى متحركة (GIF)', callback_data: 'conv:to_gif' }]
      ],
      animation: [[{ text: '🎬 تحويل المتحركة إلى فيديو (MP4)', callback_data: 'conv:to_video' }]],
      audio: [
        [{ text: '✏️ تعديل الاسم والفنان والملف والصورة', callback_data: 'conv:edit_open' }],
        [{ text: '🎙️ تحويل الأغنية إلى بصمة صوتية', callback_data: 'conv:to_voice' }],
        [{ text: '📄 إرسال كملف (Document)', callback_data: 'conv:to_doc_mp3' }]
      ],
      voice: [
        [{ text: '🎵 تحويل البصمة إلى ملف صوتي (MP3)', callback_data: 'conv:to_audio' }],
        [{ text: '✏️ تحويل إلى ملف صوتي مع تعديل الاسم والصورة', callback_data: 'conv:edit_open' }]
      ],
      photo: [
        [{ text: '📑 تحويل الصورة إلى PDF', callback_data: 'conv:to_pdf' }],
        [{ text: '✨ تحويل الصورة إلى ملصق (Sticker)', callback_data: 'conv:to_sticker' }],
        [{ text: '🖼️ ملف صورة بدون ضغط (PNG)', callback_data: 'conv:to_doc_png' }]
      ],
      sticker: [
        [{ text: '🖼️ تحويل الملصق إلى صورة', callback_data: 'conv:to_photo' }],
        [{ text: '✨ ملف PNG شفاف', callback_data: 'conv:to_doc_png' }]
      ]
    };

    if (kind === 'audio' && (this.audioMetadataPresets.get(uid)?.length || 0) > 0) {
      optionsByKind.audio.unshift([{ text: '🎚️ تطبيق إعداد محفوظ على هذه الأغنية', callback_data: 'conv:preset:list' }]);
    }
    const kb = [...(optionsByKind[kind] || []), [{ text: '🔙 إلغاء', callback_data: 'svc:main' }]];
    const promptMsg = await this.sendMessage(uid, '🔄 *اختر الإجراء أو الصيغة المطلوبة:* 👇', kb);
  }

  private async sendAudioMetadataEditorCard(uid: string, editMsgId?: number) {
    const draft = this.audioEditDrafts.get(uid);
    if (!draft) return;
    const text =
      `${draft.fileId ? '🎛️ *تعديل معلومات وصورة المقطع الصوتي*' : '🎛️ *تخصيص إعدادات الأغاني*'}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `${draft.fileId ? '' : 'عدّل الحقول المطلوبة، ثم احفظ الإعداد باسم تختاره.\n'}` +
      `🎵 *اسم الأغنية:* ${this.mdSafe(draft.title || 'غير محدد')}\n` +
      `🎤 *اسم الفنان:* ${this.mdSafe(draft.artist || 'غير محدد')}\n` +
      `📁 *اسم الملف:* ${draft.fileName ? `\`${this.mdSafe(draft.fileName)}.mp3\`` : 'غير محدد'}\n` +
      `🖼️ *صورة الغلاف:* ${draft.coverFileId ? 'تمت إضافتها ✅' : 'بدون صورة'}`;

    const kb: any[][] = [
      [
        { text: '📝 اسم الأغنية', callback_data: 'conv:ef:title' },
        { text: '🎤 اسم الفنان', callback_data: 'conv:ef:artist' }
      ],
      [
        { text: '📁 اسم الملف', callback_data: 'conv:ef:fileName' },
        { text: '🖼️ الصورة', callback_data: 'conv:ef:cover' }
      ]
    ];
    if (!draft.fileId) kb.push([{ text: '✅ حفظ وتسمية الإعداد', callback_data: 'conv:preset:save' }]);
    if (draft.fileId && (this.audioMetadataPresets.get(uid)?.length || 0) > 0) {
      kb.push([{ text: '🎚️ تطبيق إعداد محفوظ', callback_data: 'conv:preset:list' }]);
    }
    if (draft.fileId) kb.push([{ text: '📤 إرسال المقطع بهذه التعديلات', callback_data: 'conv:edit_send' }]);
    kb.push([{ text: '🔙 إلغاء', callback_data: 'svc:main' }]);

    if (editMsgId) {
      const ed = await this.editMessageText(uid, editMsgId, text, kb);
      if (ed?.ok) return;
    }
    const sent = await this.sendMessage(uid, text, kb);
  }

  private async executeFormatConversion(cb: TelegramCallbackQuery, targetAction: string) {
    const uid = String(cb.from.id);
    const chatId = String(cb.message?.chat.id || uid);

    const outputField = targetAction.match(/^out:([a-z0-9]+):(title|artist|fileName|cover|all)$/i);
    if (outputField) {
      const outputDraft = this.audioOutputDrafts.get(`${uid}:${outputField[1]}`);
      if (!outputDraft) {
        await this.answerCallbackQuery(cb.id, 'انتهت صلاحية أزرار هذا الملف؛ أرسل الأغنية من جديد.', true);
        return;
      }
      this.audioEditDrafts.set(uid, { ...outputDraft });
      targetAction = outputField[2] === 'all' ? 'edit_open' : `ef:${outputField[2]}`;
    }

    if (targetAction === 'preset:menu') {
      const text =
        `⚙️ *الإعدادات المخصصة*\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `احفظ إعدادات أسماء الأغاني والفنان والملفات والأغلفة، أو احذف إعداداً محفوظاً.`;
      const keyboard: any[][] = [
        [{ text: '🎛️ تخصيص إعدادات', callback_data: 'conv:preset:setup' }],
        [{ text: '🗑️ حذف إعداد مخصص', callback_data: 'conv:preset:delete_list' }],
        [{ text: '🔙 رجوع لتحويل الصيغ', callback_data: 'svc:convert' }]
      ];
      await this.answerCallbackQuery(cb.id, '');
      if (cb.message?.message_id) {
        const edited = await this.editMessageText(chatId, cb.message.message_id, text, keyboard);
        if (edited?.ok) return;
      }
      await this.sendMessage(chatId, text, keyboard);
      return;
    }

    if (targetAction === 'preset:setup') {
      this.audioEditDrafts.set(uid, {
        fileId: '',
        sourceKind: 'audio',
        title: '',
        artist: '',
        fileName: ''
      });
      await this.answerCallbackQuery(cb.id, '');
      await this.sendAudioMetadataEditorCard(uid, cb.message?.message_id);
      return;
    }

    if (targetAction === 'edit_open') {
      const draft = this.audioEditDrafts.get(uid);
      if (!draft) {
        await this.answerCallbackQuery(cb.id, '⚠️ أرسل الأغنية أو البصمة أولاً.', true);
        return;
      }
      draft.waitingField = undefined;
      this.audioEditDrafts.set(uid, draft);
      await this.answerCallbackQuery(cb.id, '');
      await this.sendAudioMetadataEditorCard(uid, cb.message?.message_id);
      return;
    }

    if (targetAction === 'preset:save') {
      const draft = this.audioEditDrafts.get(uid);
      if (!draft) {
        await this.answerCallbackQuery(cb.id, '⚠️ أرسل الأغنية أولاً.', true);
        return;
      }
      draft.waitingField = 'presetName';
      this.audioEditDrafts.set(uid, draft);
      await this.answerCallbackQuery(cb.id, '');
      await this.sendMessage(chatId, '💾 شنو تسمّي هذا الإعداد؟ (مثلاً: اسم الفرقة)', [
        [{ text: '🔙 رجوع للمحرر', callback_data: 'conv:edit_open' }]
      ]);
      return;
    }

    if (targetAction === 'preset:list') {
      const presets = this.audioMetadataPresets.get(uid) || [];
      if (!presets.length) {
        await this.answerCallbackQuery(cb.id, 'ما عندك إعدادات محفوظة بعد؛ اضغط «تخصيص إعدادات» واحفظ أول إعداد باسم تختاره.', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, 'اختار الإعداد اللي تريد تطبّقه 👇');
      const keyboard = presets.map(p => [{
        text: `🎚️ ${p.name}`.slice(0, 64),
        callback_data: `conv:preset:preview:${p.id}`
      }]);
      keyboard.push([{ text: '🔙 رجوع للمحرر', callback_data: 'conv:edit_open' }]);
      await this.sendMessage(chatId, '🎚️ اختار الإعداد لتطبيق اسم الأغنية والفنان واسم الملف والصورة:', keyboard);
      return;
    }

    if (targetAction === 'preset:delete_list') {
      const presets = this.audioMetadataPresets.get(uid) || [];
      if (!presets.length) {
        await this.answerCallbackQuery(cb.id, 'ماكو إعدادات محفوظة حتى تحذفها.', true);
        return;
      }
      const keyboard = presets.map(p => [{
        text: `🗑️ ${p.name}`.slice(0, 64),
        callback_data: `conv:preset:delete:${p.id}`
      }]);
      keyboard.push([{ text: '🔙 رجوع', callback_data: 'svc:convert' }]);
      await this.answerCallbackQuery(cb.id, 'اختار الإعداد اللي تريد حذفه.');
      await this.sendMessage(chatId, '🗑️ اختار إعداداً محفوظاً للحذف:', keyboard);
      return;
    }

    const presetDelete = targetAction.match(/^preset:delete:([^:]+)$/);
    if (presetDelete) {
      const preset = (this.audioMetadataPresets.get(uid) || []).find(p => p.id === presetDelete[1]);
      if (!preset) {
        await this.answerCallbackQuery(cb.id, 'هذا الإعداد مو موجود.', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, 'تأكيد حذف الإعداد؟');
      await this.sendMessage(chatId, `تريد تحذف الإعداد «${this.mdSafe(preset.name)}»؟`, [
        [{ text: '🗑️ نعم، احذف', callback_data: `conv:preset:delete_confirm:${preset.id}` }],
        [{ text: 'إلغاء', callback_data: 'conv:preset:delete_list' }]
      ]);
      return;
    }

    const presetDeleteConfirm = targetAction.match(/^preset:delete_confirm:([^:]+)$/);
    if (presetDeleteConfirm) {
      const presets = this.audioMetadataPresets.get(uid) || [];
      const preset = presets.find(p => p.id === presetDeleteConfirm[1]);
      if (!preset) {
        await this.answerCallbackQuery(cb.id, 'هذا الإعداد مو موجود.', true);
        return;
      }
      const remaining = presets.filter(p => p.id !== preset.id);
      if (remaining.length) this.audioMetadataPresets.set(uid, remaining);
      else this.audioMetadataPresets.delete(uid);
      await this.answerCallbackQuery(cb.id, `✅ انحذف «${preset.name}»`);
      const keyboard: any[][] = [];
      if (remaining.length) keyboard.push([{ text: '🗑️ حذف إعداد آخر', callback_data: 'conv:preset:delete_list' }]);
      keyboard.push([{ text: '🎛️ رجوع لتحويل الصيغ', callback_data: 'svc:convert' }]);
      await this.sendMessage(chatId, `✅ انحذف الإعداد «${this.mdSafe(preset.name)}».`, keyboard);
      return;
    }

    const presetPreview = targetAction.match(/^preset:preview:(.+)$/);
    if (presetPreview) {
      const draft = this.audioEditDrafts.get(uid);
      const preset = (this.audioMetadataPresets.get(uid) || []).find(p => p.id === presetPreview[1]);
      if (!draft?.fileId || !preset) {
        await this.answerCallbackQuery(cb.id, 'الأغنية أو الإعداد مو موجود.', true);
        return;
      }
      const nextFileName = preset.fileName || draft.fileName;
      const currentCover = draft.coverFileId ? 'صورة موجودة' : 'بدون صورة';
      const nextCover = preset.coverFileId ? 'الصورة المحفوظة' : 'بدون صورة';
      const changes: string[] = [];
      if (preset.title !== draft.title) changes.push(`• اسم الأغنية راح يتغير إلى: «${this.mdSafe(preset.title || 'غير محدد')}»`);
      if (preset.artist !== draft.artist) changes.push(`• اسم الفنان راح يتغير إلى: «${this.mdSafe(preset.artist || 'غير محدد')}»`);
      if (nextFileName !== draft.fileName) changes.push(`• اسم الملف راح يتغير إلى: «${this.mdSafe(nextFileName || 'غير محدد')}»`);
      if (preset.coverFileId !== draft.coverFileId) changes.push(`• صورة الغلاف: ${preset.coverFileId ? 'راح تُطبّق الصورة المحفوظة' : 'راح تنحذف الصورة الحالية'}`);
      const preview =
        `🎚️ *مراجعة إعداد: ${this.mdSafe(preset.name)}*\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `*قبل التغيير*\n` +
        `🎵 الأغنية: ${this.mdSafe(draft.title || 'غير محدد')}\n` +
        `🎤 الفنان: ${this.mdSafe(draft.artist || 'غير محدد')}\n` +
        `📁 الملف: ${this.mdSafe(draft.fileName || 'غير محدد')}\n` +
        `🖼️ الغلاف: ${currentCover}\n\n` +
        `*بعد التطبيق*\n` +
        `🎵 الأغنية: ${this.mdSafe(preset.title || 'غير محدد')}\n` +
        `🎤 الفنان: ${this.mdSafe(preset.artist || 'غير محدد')}\n` +
        `📁 الملف: ${this.mdSafe(nextFileName || 'غير محدد')}\n` +
        `🖼️ الغلاف: ${nextCover}\n\n` +
        `*التغييرات:*\n${changes.length ? changes.join('\n') : 'ماكو تغييرات؛ بيانات الأغنية مطابقة للإعداد.'}`;
      await this.answerCallbackQuery(cb.id, 'راجع البيانات قبل التطبيق.');
      await this.sendMessage(chatId, preview, [
        [{ text: '✅ تطبيق الإعداد وإرسال الأغنية', callback_data: `conv:preset:apply:${preset.id}` }],
        [{ text: '🔙 إلغاء ورجوع للأغنية', callback_data: 'conv:edit_open' }]
      ]);
      return;
    }

    const presetApply = targetAction.match(/^preset:apply:(.+)$/);
    if (presetApply) {
      const draft = this.audioEditDrafts.get(uid);
      const preset = (this.audioMetadataPresets.get(uid) || []).find(p => p.id === presetApply[1]);
      if (!draft || !preset) {
        await this.answerCallbackQuery(cb.id, '⚠️ الإعداد أو الأغنية غير موجودة؛ أرسل الأغنية من جديد.', true);
        return;
      }
      draft.title = preset.title;
      draft.artist = preset.artist;
      draft.fileName = preset.fileName || draft.fileName;
      draft.coverFileId = preset.coverFileId;
      draft.waitingField = undefined;
      this.audioEditDrafts.set(uid, draft);
      // تطبيق الإعداد يعني تجهيز وإرسال نسخة جديدة فعلياً، مو بس تحديث المعاينة.
      await this.executeFormatConversion(cb, 'edit_send');
      return;
    }

    if (targetAction.startsWith('ef:')) {
      const field = targetAction.slice(3) as 'title' | 'artist' | 'fileName' | 'cover';
      const draft = this.audioEditDrafts.get(uid);
      if (!draft) {
        await this.answerCallbackQuery(cb.id, '⚠️ أرسل الأغنية أو البصمة أولاً.', true);
        return;
      }
      draft.waitingField = field;
      this.audioEditDrafts.set(uid, draft);
      await this.answerCallbackQuery(cb.id, '');
      const prompts: Record<string, string> = {
        title: '📝 أرسل الآن *اسم الأغنية الجديد*:',
        artist: '🎤 أرسل الآن *اسم الفنان الجديد*:',
        fileName: '📁 أرسل الآن *اسم الملف الجديد* (بدون امتداد):',
        cover: '🖼️ أرسل الآن *الصورة* التي تريد وضعها غلافاً للأغنية:'
      };
      const pMsg = await this.sendMessage(chatId, prompts[field] || 'أرسل القيمة الجديدة:', [
        [{ text: '🔙 رجوع للمحرر', callback_data: 'conv:edit_open' }]
      ]);
      return;
    }

    if (targetAction === 'edit_send') {
      const draft = this.audioEditDrafts.get(uid);
      if (!draft || !draft.fileId) {
        await this.answerCallbackQuery(cb.id, '⚠️ أرسل الأغنية أو البصمة أولاً.', true);
        return;
      }
      await this.answerCallbackQuery(cb.id, '⏳ جارٍ تجهيز المقطع بالتعديلات...');
      const waitMsg = await this.sendMessage(chatId, '⏳ جارٍ حفظ التعديلات وإرسال المقطع...');
      const waitId = waitMsg?.result?.message_id;

      try {
        const srcDl = await this.downloadTelegramFileBytes(draft.fileId);
        if (!srcDl) {
          if (waitId) await this.editMessageText(chatId, waitId, '⚠️ تعذّر قراءة الملف (تأكد أن حجمه أقل من 20MB).');
          return;
        }

        let audioBytes =
          draft.sourceKind === 'video' ? EXT.stripVideoTracksFromMp4ToM4a(srcDl.bytes) : srcDl.bytes;
        if (!audioBytes) {
          if (waitId) await this.deleteMessage(chatId, waitId);
          await this.sendMessage(chatId, 'تعذّر استخراج صوت سليم من هذا الملف. تأكد أن الفيديو بيه صوت وجرّب ملف MP4 آخر.');
          return;
        }
        let coverBytes: Uint8Array | undefined;
        if (draft.coverFileId) {
          const covDl = await this.downloadTelegramFileBytes(draft.coverFileId);
          if (covDl?.bytes) coverBytes = covDl.bytes;
        }

        // ID3 is an MP3-only marker: writing it on OGG/M4A corrupts the file, which is
        // exactly what used to produce a silent voice note.
        if (canWriteId3Tags(audioBytes)) {
          audioBytes = EXT.writeId3v23Tags(audioBytes, {
            title: draft.title,
            artist: draft.artist,
            coverBytes
          });
        }

        const container = sniffAudioContainer(audioBytes);
        const isVoiceNote = isTelegramVoice(audioBytes);
        const meta = audioFileMeta(container);
        const canCarryTags = !isVoiceNote;

        const safeBase = (draft.fileName || draft.title || 'audio').replace(/[\\/:*?"<>|]/g, '').trim() || 'audio';

        const form = new FormData();
        form.append('chat_id', chatId);
        if (isVoiceNote) {
          form.append('voice', new Blob([audioBytes as unknown as ArrayBuffer], { type: meta.mimeType }), `${safeBase}.${meta.extension}`);
        } else {
          form.append('audio', new Blob([audioBytes as unknown as ArrayBuffer], { type: meta.mimeType }), `${safeBase}.${meta.extension}`);
        }
        const outputToken = `${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 5)}`;
        const editKeyboard = [
          [
            { text: '📝 الاسم', callback_data: `conv:out:${outputToken}:title` },
            { text: '🎤 الفنان', callback_data: `conv:out:${outputToken}:artist` }
          ],
          [
            { text: '📁 اسم الملف', callback_data: `conv:out:${outputToken}:fileName` },
            { text: '🖼️ الغلاف', callback_data: `conv:out:${outputToken}:cover` }
          ],
          [{ text: '🎛️ كل التعديلات', callback_data: `conv:out:${outputToken}:all` }]
        ];
        form.append('reply_markup', JSON.stringify({ inline_keyboard: editKeyboard }));
        const quote = await this.getSongBotQuote();
        if (quote) {
          form.append('caption', quote.caption);
          form.append('caption_entities', JSON.stringify(quote.caption_entities));
        }
        if (canCarryTags && draft.title) form.append('title', draft.title);
        if (canCarryTags && draft.artist) form.append('performer', draft.artist);
        if (canCarryTags && coverBytes) {
          form.append('thumbnail', new Blob([coverBytes as unknown as ArrayBuffer], { type: 'image/jpeg' }), 'thumb.jpg');
        }

        const up = await fetch(`https://api.telegram.org/bot${this.token}/${isVoiceNote ? 'sendVoice' : 'sendAudio'}`, {
          method: 'POST',
          body: form
        });
        const upJson: any = await up.json();
        if (waitId) await this.deleteMessage(chatId, waitId);

        if (upJson?.ok && isVoiceNote && (draft.title || draft.artist || coverBytes)) {
          await this.sendMessage(
            chatId,
            'ℹ️ البصمة الصوتية بصيغة OGG ما تقبل اسم/فنان/صورة داخل الملف، فانرسلت مثل ما هي بلا وسوم.'
          );
        }

        if (upJson?.ok) {
          const sentMsgId = Number(upJson?.result?.message_id) || 1;
          const outputFileId = String(upJson?.result?.audio?.file_id || upJson?.result?.voice?.file_id || '');
          if (outputFileId) {
            draft.fileId = outputFileId;
            draft.sourceKind = isVoiceNote ? 'voice' : 'audio';
            draft.waitingField = undefined;
            this.audioEditDrafts.set(uid, draft);
            this.audioOutputDrafts.set(`${uid}:${outputToken}`, { ...draft });
            while (this.audioOutputDrafts.size > 300) {
              const oldest = this.audioOutputDrafts.keys().next().value;
              if (oldest === undefined) break;
              this.audioOutputDrafts.delete(oldest);
            }
          } else {
            this.audioEditDrafts.delete(uid);
          }
          this.pendingConvert.delete(uid);
        } else {
          const reason = String(upJson?.description || 'رفض تيليجرام الملف المعدّل');
          await this.sendMessage(chatId, `⚠️ ما انرسل الملف المعدّل، لذلك ما انطبقت الإعدادات. السبب: ${this.mdSafe(reason)}`);
        }
      } catch (error) {
        if (waitId) await this.deleteMessage(chatId, waitId);
        console.error('Audio metadata apply/send failed:', error);
        await this.sendMessage(chatId, '⚠️ صار خطأ أثناء تجهيز الأغنية؛ ما انطبقت الإعدادات. جرّب مرة ثانية.');
      }
      return;
    }

    const saved = this.pendingConvert.get(uid);
    if (!saved || !saved.fileId) {
      await this.answerCallbackQuery(cb.id, '⚠️ أرسل الملف أولاً من خدمة تحويل الصيغ.', true);
      return;
    }

    await this.answerCallbackQuery(cb.id, '⏳ جاري التحويل...');
    const waitMsg = await this.sendMessage(chatId, '⏳ جاري تحويل الصيغة ...');
    const waitId = waitMsg?.result?.message_id;

    try {
      const dl = await this.downloadTelegramFileBytes(saved.fileId);
      if (!dl) {
        if (waitId) {
          await this.editMessageText(chatId, waitId, '⚠️ يتعذّر قراءة هذا الملف (تأكد أن حجمه أقل من 20MB).');
        }
        return;
      }

      let sentId: number | null = null;
      if (targetAction === 'to_audio') {
        // The extension/MIME must match the real bytes, otherwise the player breaks.
        const outBytes =
          saved.kind === 'video' ? EXT.stripVideoTracksFromMp4ToM4a(dl.bytes) : dl.bytes;
        if (!outBytes) {
          if (waitId) await this.deleteMessage(chatId, waitId);
          await this.sendMessage(chatId, 'تعذّر استخراج صوت سليم من هذا الملف. تأكد أن الفيديو بيه صوت وجرّب ملف MP4 آخر.');
          return;
        }
        const meta = audioFileMeta(sniffAudioContainer(outBytes));
        sentId = await this.sendBinaryMultipart(
          chatId,
          'sendAudio',
          'audio',
          outBytes,
          `converted-audio.${meta.extension}`,
          meta.mimeType,
          { title: 'ملف صوتي محوّل' }
        );
      } else if (targetAction === 'to_voice') {
        // Telegram only plays a voice note when the bytes are OGG/Opus. Never fake it.
        const voiceBytes = await this.toVoiceBytes(dl.bytes);
        if (voiceBytes) {
          sentId = await this.sendBinaryMultipart(
            chatId,
            'sendVoice',
            'voice',
            voiceBytes,
            'voice.ogg',
            'audio/ogg'
          );
        } else {
          const audioBytes =
            saved.kind === 'video' ? EXT.stripVideoTracksFromMp4ToM4a(dl.bytes) : dl.bytes;
          if (!audioBytes) {
            if (waitId) await this.deleteMessage(chatId, waitId);
            await this.sendMessage(chatId, 'تعذّر استخراج صوت سليم من هذا الملف. تأكد أن الفيديو بيه صوت وجرّب ملف MP4 آخر.');
            return;
          }
          const meta = audioFileMeta(sniffAudioContainer(audioBytes));
          sentId = await this.sendBinaryMultipart(
            chatId,
            'sendAudio',
            'audio',
            audioBytes,
            `converted-audio.${meta.extension}`,
            meta.mimeType,
            { title: 'ملف صوتي محوّل' }
          );
          await this.sendMessage(
            chatId,
            'ℹ️ الصوت انرسل كـ*ملف صوتي* وليس بصمة، لأن تيليگرام يشغّل البصمة بصيغة OGG/Opus فقط ولا يصير نرسل ملف بصيغة مغلوطة (يطلع فارغ بلا صوت).'
          );
        }
      } else if (targetAction === 'to_gif') {
        sentId = await this.sendBinaryMultipart(
          chatId,
          'sendAnimation',
          'animation',
          dl.bytes,
          'converted.mp4',
          'video/mp4'
        );
      } else if (targetAction === 'to_video') {
        sentId = await this.sendBinaryMultipart(
          chatId,
          'sendVideo',
          'video',
          dl.bytes,
          'converted.mp4',
          'video/mp4'
        );
      } else if (targetAction === 'to_pdf') {
        const pdfBytes = EXT.buildPdfFromJpegBytes(dl.bytes);
        if (pdfBytes) {
          sentId = await this.sendBinaryMultipart(
            chatId,
            'sendDocument',
            'document',
            pdfBytes,
            'document.pdf',
            'application/pdf'
          );
        }
      } else if (targetAction === 'to_sticker') {
        sentId = await this.sendBinaryMultipart(
          chatId,
          'sendSticker',
          'sticker',
          dl.bytes,
          'sticker.webp',
          'image/webp'
        );
      } else if (targetAction === 'to_photo') {
        sentId = await this.sendBinaryMultipart(
          chatId,
          'sendPhoto',
          'photo',
          dl.bytes,
          'image.png',
          'image/png'
        );
      } else if (targetAction === 'to_doc_png') {
        sentId = await this.sendBinaryMultipart(
          chatId,
          'sendDocument',
          'document',
          dl.bytes,
          'image.png',
          'image/png'
        );
      } else if (targetAction === 'to_doc_mp3') {
        sentId = await this.sendBinaryMultipart(
          chatId,
          'sendDocument',
          'document',
          dl.bytes,
          'audio.mp3',
          'audio/mpeg'
        );
      }

      if (waitId) await this.deleteMessage(chatId, waitId);

      if (sentId) {
        this.pendingConvert.delete(uid);
        const done = await this.sendMessage(chatId, '✅ *تم تحويل الصيغة بنجاح!*', [
          [
            { text: '🔄 تحويل ملف آخر', callback_data: 'svc:convert' },
            { text: '🔙 خدمات أخرى', callback_data: 'svc:main' }
          ]
        ]);
      } else {
        await this.sendMessage(chatId, '⚠️ تعذّر إتمام هذا التحويل على هذا الملف — جرّب صيغة أخرى.', [
          [{ text: '🔄 ملف آخر', callback_data: 'svc:convert' }]
        ]);
      }
    } catch {
      if (waitId) await this.deleteMessage(chatId, waitId);
    }
  }

  /** عزل الموسيقى عن الأغنية عند إرسال ملف صوت/فيديو/بصمة */
  private async handleVocalSeparationMediaInput(uid: string, msg: TelegramMessage) {
    const fileObj = msg.audio || msg.voice || msg.video || msg.document;
    if (!fileObj?.file_id) {
      await this.sendMessage(uid, '⚠️ أرسل ملف صوت أو فيديو أو اكتب اسم الأغنية.');
      return;
    }
    const titleHint = String(msg.audio?.title || msg.document?.file_name || 'الأغنية').replace(/\.[^.]+$/, '');
    const waitMsg = await this.sendMessage(uid, '⏳ جارٍ فصل الصوت عن الموسيقى...');
    const waitId = waitMsg?.result?.message_id;

    await this.acquireDownloadSlot();
    try {
      const dl = await this.downloadTelegramFileBytes(fileObj.file_id);
      if (!dl) {
        if (waitId) {
          await this.editMessageText(
            uid,
            waitId,
            '⚠️ حجم الملف يتجاوز حد 20MB لملفات تيليجرام — اكتب اسم الأغنية نصاً وسأقوم بعزلها لك فوراً!'
          );
        }
        return;
      }

      const wavFast = EXT.separateWavStereoInstant(dl.bytes);
      const sep = wavFast || (await EXT.separateAudioViaGradioAI(dl.bytes, dl.filePath.split('/').pop() || 'song.mp3'));
      let delivered = 0;

      if (sep?.ok) {
        if (sep.vocalsBytes) {
          const s1 = await this.sendBinaryMultipart(
            uid,
            'sendAudio',
            'audio',
            sep.vocalsBytes,
            `vocals.${sep.vocalsExt || 'mp3'}`,
            sep.vocalsExt === 'wav' ? 'audio/wav' : 'audio/mpeg',
            { title: `${titleHint} — الصوت فقط (بدون موسيقى)`, performer: 'Vocals Only' }
          );
          sep.vocalsBytes = undefined;
          if (s1) {
            delivered += 1;
          }
        }
        if (sep.instrumentalBytes) {
          const s2 = await this.sendBinaryMultipart(
            uid,
            'sendAudio',
            'audio',
            sep.instrumentalBytes,
            `music.${sep.instrumentalExt || 'mp3'}`,
            sep.instrumentalExt === 'wav' ? 'audio/wav' : 'audio/mpeg',
            { title: `${titleHint} — الموسيقى فقط (بدون غناء)`, performer: 'Music Only' }
          );
          sep.instrumentalBytes = undefined;
          if (s2) {
            delivered += 1;
          }
        }
      }

      // إذا كانت خوادم GPU مزدحمة وكان للأغنية عنوان معروف، نجلب نسخة الموسيقى الصافية تلقائياً
      if (delivered === 0 && titleHint && titleHint !== 'الأغنية') {
        delivered = await this.deliverStudioKaraokeAndVocalsByQuery(uid, titleHint);
      }

      if (waitId) await this.deleteMessage(uid, waitId);
      if (delivered > 0) {
        this.pendingVocalSep.delete(uid);
        const done = await this.sendMessage(uid, '✅ *تم عزل الصوت والموسيقى بنجاح!*', [
          [
            { text: '🎼 عزل أغنية أخرى', callback_data: 'svc:vocal' },
            { text: '🔙 خدمات أخرى', callback_data: 'svc:main' }
          ]
        ]);
      } else {
        await this.sendMessage(
          uid,
          '⚠️ خادم العزل مزدحم حالياً — أرسل *اسم الأغنية* كتابةً أو أعد المحاولة بعد لحظات.',
          [[{ text: '🔙 خدمات أخرى', callback_data: 'svc:main' }]]
        );
      }
    } finally {
      this.releaseDownloadSlot();
    }
  }

  private async deliverStudioKaraokeAndVocalsByQuery(uid: string, songQuery: string): Promise<number> {
    let delivered = 0;
    const instHits = await MS.searchSongs(`${songQuery} instrumental karaoke بدون موسيقى`, 3);
    const cleanInst =
      instHits.length > 0 ? instHits[0] : (await MS.searchSongs(`${songQuery} karaoke instrumental`, 2))[0];
    if (cleanInst) {
      const pInst = await MS.resolveSongAudioPayload(cleanInst);
      if (pInst) {
        const okInst = await this.sendAudioPayload(
          uid,
          pInst,
          `${songQuery} — الموسيقى فقط`,
          'Instrumental'
        );
        if (okInst) delivered += 1;
      }
    }

    const vocHits = await MS.searchSongs(`${songQuery} acapella vocals بدون موسيقى`, 2);
    if (vocHits[0]) {
      const pVoc = await MS.resolveSongAudioPayload(vocHits[0]);
      if (pVoc) {
        const okVoc = await this.sendAudioPayload(
          uid,
          pVoc,
          `${songQuery} — الصوت بدون موسيقى`,
          'Vocals Only'
        );
        if (okVoc) delivered += 1;
      }
    }
    return delivered;
  }

  /** عزل الموسيقى عن الأغنية عند كتابة اسم الأغنية نصاً */
  private async handleVocalSeparationTextInput(uid: string, query: string, incomingMsgId?: number) {
    const waitMsg = await this.sendMessage(uid, '⏳ جارٍ فصل الصوت عن الموسيقى...');
    const waitId = waitMsg?.result?.message_id;

    await this.acquireDownloadSlot();
    try {
      let delivered = 0;
      const baseHits = await MS.searchSongs(query, 2);
      if (baseHits[0]) {
        const srcAudio = await MS.resolveSongAudioPayload(baseHits[0]);
        if (srcAudio?.bytes || srcAudio?.url) {
          let rawBytes = srcAudio.bytes;
          if (!rawBytes && srcAudio.url) {
            const fetched = await fetch(srcAudio.url).catch(() => null);
            if (fetched?.ok) rawBytes = new Uint8Array(await fetched.arrayBuffer());
          }
          if (rawBytes && rawBytes.byteLength < 25 * 1024 * 1024) {
            const aiSep = await EXT.separateAudioViaGradioAI(rawBytes, 'song.mp3');
            rawBytes = undefined;
            if (aiSep?.ok) {
              if (aiSep.vocalsBytes) {
                const s1 = await this.sendBinaryMultipart(
                  uid,
                  'sendAudio',
                  'audio',
                  aiSep.vocalsBytes,
                  'vocals.mp3',
                  'audio/mpeg',
                  { title: `${baseHits[0].title} — الصوت فقط (بدون موسيقى)`, performer: baseHits[0].artist }
                );
                aiSep.vocalsBytes = undefined;
                if (s1) {
                  delivered += 1;
                }
              }
              if (aiSep.instrumentalBytes) {
                const s2 = await this.sendBinaryMultipart(
                  uid,
                  'sendAudio',
                  'audio',
                  aiSep.instrumentalBytes,
                  'music.mp3',
                  'audio/mpeg',
                  { title: `${baseHits[0].title} — الموسيقى فقط`, performer: baseHits[0].artist }
                );
                aiSep.instrumentalBytes = undefined;
                if (s2) {
                  delivered += 1;
                }
              }
            }
          }
        }
      }

      if (delivered === 0) {
        delivered = await this.deliverStudioKaraokeAndVocalsByQuery(uid, query);
      }

      if (waitId) await this.deleteMessage(uid, waitId);
      if (delivered > 0) {
        this.pendingVocalSep.delete(uid);
        const done = await this.sendMessage(uid, '✅ *تم عزل الصوت والموسيقى بنجاح!*', [
          [
            { text: '🎼 عزل أغنية أخرى', callback_data: 'svc:vocal' },
            { text: '🔙 خدمات أخرى', callback_data: 'svc:main' }
          ]
        ]);
      } else {
        await this.sendMessage(uid, '⚠️ ما لكيت نسخة متاحة لهذه الأغنية — جرّب إرسال ملف الأغنية مباشرة.', [
          [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
        ]);
      }
    } finally {
      this.releaseDownloadSlot();
    }
  }

  /** معالجة رسائل المستخدم بالخاص أثناء إنشاء همسة */
  private async handleWhisperTextStep(userId: string, sender: TelegramUser, rawText: string) {
    const draft = this.pendingWhispers.get(userId);
    if (!draft) return;
    const SEP = '━━━━━━━━━━━━━━━━━━━';
    const creatorName = sender.first_name + (sender.last_name ? ` ${sender.last_name}` : '');

    if (draft.step === 'awaiting_text') {
      if (draft.channelId) {
        const channelText = rawText.trim();
        if (!channelText) {
          await this.sendMessage(userId, '⚠️ اكتب نص الهمسة برسالة حتى أنشرها بالقناة.');
          return;
        }
        if (channelText.length > 195) {
          await this.sendMessage(userId, '⚠️ نص الهمسة طويل؛ اختصره إلى 195 حرفاً أو أقل.');
          return;
        }
        const wh = MS.createWhisperRecord({
          creatorId: userId,
          creatorName,
          creatorUsername: sender.username,
          mode: draft.mode,
          text: channelText,
          allowedTargets: []
        });
        this.whispers.set(wh.id, wh);
        while (this.whispers.size > 300) {
          const oldestId = this.whispers.keys().next().value;
          if (oldestId === undefined) break;
          this.whispers.delete(oldestId);
        }
        const published = await this.sendMessage(
          draft.channelId,
          MS.renderWhisperCardText(wh),
          MS.whisperCardKeyboard(wh),
          'MarkdownV2'
        );
        if (!published?.ok || !published?.result?.message_id) {
          this.whispers.delete(wh.id);
          await this.sendMessage(userId, `⚠️ ما كدرت أنشر الهمسة بالقناة. سبب تيليجرام: ${this.mdSafe(String(published?.description || 'تعذّر إرسال الرسالة'))}`);
          return;
        }
        this.pendingWhispers.delete(userId);
        await this.cleanupWhisperLauncherByIds(draft.channelId, draft.triggerMessageId, draft.launcherMessageId);
        await this.sendMessage(userId, `✅ نُشرت همستك بالقناة «${this.mdSafe(draft.channelTitle || 'القناة')}» بنجاح.`);
        return;
      }
      const clean = rawText.trim().slice(0, 190);
      if (draft.mode === 'all' || draft.mode === 'first') {
        this.pendingWhispers.delete(userId);
        const wh = MS.createWhisperRecord({
          creatorId: userId,
          creatorName,
          creatorUsername: sender.username,
          mode: draft.mode,
          text: clean,
          allowedTargets: []
        });
        this.whispers.set(wh.id, wh);
        await this.sendMessage(
          userId,
          `✅ *همستك جاهزة للإرسال!*\n` +
            `${SEP}\n` +
            `🔐 *النوع:* ${MS.whisperModeLabel(wh.mode)}\n` +
            `💬 *المحتوى:* «${this.mdSafe(wh.text)}»\n\n` +
            `👇 اضغط الزر بالأسفل لاختيار الكروب أو القناة وإرسالها فوراً:`,
          [
            [{ text: '📤 إرسال الهمسة للكروب أو القناة', switch_inline_query: `wh:${wh.id}` }],
            [{ text: '🤫 إنشاء همسة أخرى', callback_data: 'svc:whisper' }],
            [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
          ]
        );
        return;
      }

      const count = MS.whisperMaxCount(draft.mode) || 1;
      const example = count > 1 ? '`@user1 @user2`' : '`@username`';
      draft.step = 'awaiting_targets';
      draft.text = clean;
      this.pendingWhispers.set(userId, draft);
      await this.sendMessage(
        userId,
        `🎯 *تحديد المستلمين (${MS.whisperModeLabel(draft.mode)})*\n` +
          `${SEP}\n` +
          `أرسل الآن يوزرات الأشخاص المسموح لهم قراءة الهمسة (مثلاً: ${example})،\n` +
          `أو اضغط الزر بالأسفل إذا تريد أي *${count}* يفتحوها وبعدهم تقفل تلقائياً:`,
        [
          [{ text: `🔓 لأول ${count} يفتحوها (بدون تحديد يوزر)`, callback_data: 'wh:notarget' }],
          [{ text: '🔙 إلغاء', callback_data: 'svc:whisper' }]
        ]
      );
      return;
    }

    const maxCount = MS.whisperMaxCount(draft.mode) || 1;
    const targets = MS.parseWhisperTargets(rawText, maxCount);
    this.pendingWhispers.delete(userId);
    const wh = MS.createWhisperRecord({
      creatorId: userId,
      creatorName,
      creatorUsername: sender.username,
      mode: draft.mode,
      text: draft.text || '',
      allowedTargets: targets
    });
    this.whispers.set(wh.id, wh);
    await this.sendMessage(
      userId,
      `✅ *همستك جاهزة للإرسال!*\n` +
        `${SEP}\n` +
        `🔐 *النوع:* ${MS.whisperModeLabel(wh.mode)}\n` +
        (targets.length ? `🎯 *المستلمون:* ${targets.map(t => (/^\d+$/.test(t) ? t : `@${t}`)).join(' ، ')}\n` : '') +
        `💬 *المحتوى:* «${this.mdSafe(wh.text)}»\n\n` +
        `👇 اضغط الزر بالأسفل لاختيار الكروب أو القناة وإرسالها فوراً:`,
      [
        [{ text: '📤 إرسال الهمسة للكروب أو القناة', switch_inline_query: `wh:${wh.id}` }],
        [{ text: '🤫 إنشاء همسة أخرى', callback_data: 'svc:whisper' }],
        [{ text: '🔙 رجوع', callback_data: 'svc:main' }]
      ]
    );
  }

  private async acquireDownloadSlot(): Promise<void> {
    if (this.activeDownloadSlots < 2) {
      this.activeDownloadSlots += 1;
      return;
    }
    await new Promise<void>(resolve => {
      this.waitingDownloadResolvers.push(resolve);
    });
  }

  private releaseDownloadSlot(): void {
    const next = this.waitingDownloadResolvers.shift();
    if (next) {
      next();
    } else {
      this.activeDownloadSlots = Math.max(0, this.activeDownloadSlots - 1);
    }
  }

  /** تحميل الميديا وإرسالها مباشرة إلى صاحب الطلب. */
  private async handleSocialDownloadInput(userId: string, rawUrl: string, incomingMsgId?: number) {
    const platform = this.pendingSocialDl.get(userId);
    if (!platform) return;

    // قفل فوري لكل مستخدم حتى يستحيل إرسال «جاري تحميل المنشور...» أكثر من مرة واحدة إطلاقاً!
    if (this.activeSocialDownloads.has(userId)) {
      return;
    }
    this.activeSocialDownloads.add(userId);

    const statusMsg = await this.sendMessage(userId, `⏳ جاري تحميل المنشور من *${MS.socialPlatformLabel(platform)}* ...`);
    const statusMsgId = statusMsg?.result?.message_id;

    await this.acquireDownloadSlot();
    try {
      this.lastSocialAttempt.set(userId, { platform, url: rawUrl });
      const result = await MS.downloadFromPlatform(platform, rawUrl);
      if (!result.ok || !result.items.length) {
        const baseErr = result.error || '⚠️ تعذّر تحميل هذا الرابط — تأكد أنه رابط منشور عام وصحيح.';
        // للمالك فقط: سطر تشخيص يبيّن أي مزوّد فشل ولأي سبب، بدل التخمين.
        let errText = baseErr;
        if (this.isOwner(Number(userId))) {
          const trace = result.diagnostics?.trace || [];
          const failing = trace
            .filter(entry => !entry.ok)
            .slice(-4)
            .map(entry => `${entry.provider}=${entry.status ? `HTTP ${entry.status}` : entry.reason || 'فشل'}`);
          // No failed call at all is itself the answer: nothing was even attempted,
          // or every host answered 200 with useless content.
          const verdict = failing.length
            ? `فشل: ${failing.join(' · ')}`
            : trace.length
              ? `كل النداءات رجعت 200 بس بلا ميديا (${trace.length} نداء)`
              : 'ما صار أي نداء شبكة';
          errText += `\n\n🔍 _تشخيص: ${this.mdSafe(verdict)}_`;
        }
        // Instead of making the user paste the link again, offer an explicit retry.
        const failKb: any[][] = [
          [{ text: '🔁 جرّب مرة ثانية', callback_data: 'dlretry' }]
        ];
        if (statusMsgId) {
          await this.editMessageText(userId, statusMsgId, errText, failKb);
        } else {
          await this.sendMessage(userId, errText, failKb);
        }
        // Validation errors are not service outages; report only attempted downloads.
        if (result.diagnostics?.trace?.length || result.diagnostics?.timedOut) {
          const rec = this.users.get(userId);
          await this.reportOwnerIssue({ id: Number(userId), first_name: rec?.name || 'مستخدم' },
            `تحميل ${MS.socialPlatformLabel(platform)}`, socialIssueReason(result.diagnostics?.trace));
        }
        return;
      }

      let deliveredInline = 0;
      let failed = Math.max(0, result.items.length - 5);
      for (const item of result.items.slice(0, 5)) {
        if (item.oversized) { item.bytes = undefined; failed++; continue; }
        const sentId = await this.sendMediaBinaryOrUrl(userId, item.kind, item.url, item.headers, item.bytes);
        item.bytes = undefined;
        if (sentId) deliveredInline++; else failed++;
      }
      if (deliveredInline > 0) this.pendingSocialDl.delete(userId);
      if (statusMsgId) await this.deleteMessage(userId, statusMsgId);
      if (failed) {
        await this.sendMessage(userId, deliveredInline
          ? 'انرسلت الملفات المتاحة، وبعض الملفات ما كدرت أرسلها بصيغتها الصحيحة أو حجمها كبير.'
          : 'ما كدرت أرسل الملف بصيغته الصحيحة أو حجمه أكبر من حد الإرسال. جرّب رابط ثاني أو أعد المحاولة.');
        const rec = this.users.get(userId);
        await this.reportOwnerIssue({ id: Number(userId), first_name: rec?.name || 'مستخدم' },
          `إرسال ملف ${MS.socialPlatformLabel(platform)}`, deliveredInline ? 'بعض الملفات فشلت بالإرسال' : 'كل الملفات فشلت بالإرسال أو حجمها كبير');
      }
    } finally {
      this.releaseDownloadSlot();
      this.activeSocialDownloads.delete(userId);
    }
  }

  /** Last attempted exact ID failed at every source. This is a short outage,
   * not a verdict on the song or a reason to replace its recording silently. */
  private youtOutageSeconds(videoId: string): number {
    const until = this.youtUnavailable.get(videoId) || 0;
    if (until <= Date.now()) { this.youtUnavailable.delete(videoId); return 0; }
    return Math.ceil((until - Date.now()) / 1000);
  }

  /** البحث بأمر «يوت <اسم الأغنية>» بالخاص أو الكروبات أو القنوات */
  private async handleYoutSongSearch(chatId: string, query: string, replyToMessageId?: number) {
    const request = MS.parseYoutQuery(query);
    if (request.kind === 'invalid-link') {
      await this.sendMessage(chatId, '⚠️ هذا الرابط مو رابط فيديو يوتيوب صالح. دز رابط الفيديو أو اكتب اسم الأغنية.'); return;
    }
    const hits = request.kind === 'video' ? [await MS.youtVideoHit(request.id)] : await MS.searchYoutChoices(request.text, 6);
    if (request.kind === 'text') hits.sort((a, b) =>
      Number(this.youtOutageSeconds(a.videoId) > 0) - Number(this.youtOutageSeconds(b.videoId) > 0));
    if (!hits.length) {
      await this.sendMessage(chatId, `⚠️ ما ظهرت نتائج لـ «${this.mdSafe(query)}» هسه؛ ممكن البحث ما لكى نتيجة أو المصدر غير متاح.`);
      return;
    }

    const searchKey = Date.now().toString(36).slice(-5) + Math.random().toString(36).substring(2, 5);
    this.songSearches.set(searchKey, hits);

    const kb = hits.map((h, i) => [
      {
        text: (this.youtOutageSeconds(h.videoId) ? '⏳ ' : '') + MS.youtChoiceLabel(h),
        callback_data: `yts:${searchKey}:${i}`
      }
    ]);

    const body: any = {
      chat_id: chatId,
      text: request.kind === 'video'
        ? `🎶 *الفيديو المحدد:* ${this.mdSafe(hits[0].title)}\nاضغط حتى أرسل صوته:`
        : `🎶 *نتائج البحث عن:* «${this.mdSafe(query)}»\nاختار النسخة؛ ⏳ يعني هالنسخة فشلت مؤقتاً، مو إن الأغنية محذوفة. بعض نتائج الكلمات اقتراحات:`,
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: kb }
    };
    if (replyToMessageId) {
      body.reply_parameters = { message_id: replyToMessageId, allow_sending_without_reply: true };
    }
    await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).catch(() => null);
  }

  /** إرسال ملف صوتي صافي 100% على شكل أغنية فقط (يدعم البايتات المباشرة والروابط مع Headers مطابقة) */
  private async sendAudioPayload(
    chatId: string,
    payload: MS.ResolvedAudioPayload,
    title: string,
    performer: string
  ): Promise<boolean> {
    return (await this.sendAudioPayloadDecision(chatId, payload, title, performer)) === 'sent';
  }

  private async sendAudioPayloadDecision(
    chatId: string, payload: MS.ResolvedAudioPayload, title: string, performer: string, requireYoutValidation = false,
    diagnostic?: (detail:string) => void
  ): Promise<MS.YoutDeliveryDecision> {
    if (!this.token) return 'stop';
    const quote = await this.getSongBotQuote();

    // Only download the selected media with bounded time and memory.
    let bytes = payload.bytes;
    if (!bytes && payload.url) {
      try {
        const response = await fetch(payload.url, {headers:{'User-Agent':'Mozilla/5.0', ...(payload.headers || {})}, redirect:'follow', signal:AbortSignal.timeout(25_000)});
        const type = (response.headers.get('content-type') || '').toLowerCase();
        const max = 49 * 1024 * 1024;
        if (!response.ok || type.includes('text/html') || type.includes('application/json') || Number(response.headers.get('content-length') || 0) > max || !response.body) {
          await response.body?.cancel().catch(() => undefined); return 'next';
        }
        let expectedRangeLength = 0;
        if (response.status === 206) {
          const range = (response.headers.get('content-range') || '').match(/^bytes (\d+)-(\d+)\/(\d+)$/i);
          if (!range || Number(range[1]) !== 0 || Number(range[2]) + 1 !== Number(range[3])) {
            await response.body.cancel().catch(() => undefined); return 'next';
          }
          expectedRangeLength = Number(range[3]);
        }
        const declared = (response.headers.get('content-encoding') || 'identity') === 'identity' ? Number(response.headers.get('content-length') || 0) : 0;
        const chunks: Uint8Array[] = []; let total = 0;
        const reader = response.body.getReader();
        while (true) {
          const part = await reader.read(); if (part.done) break;
          total += part.value.byteLength;
          if (total > max) { await reader.cancel().catch(() => undefined); return 'next'; }
          chunks.push(part.value);
        }
        if ((declared > 0 && total !== declared) || (expectedRangeLength > 0 && total !== expectedRangeLength)) return 'next';
        bytes = new Uint8Array(total); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength; }
      } catch { return 'next'; }
    }
    if (!bytes || bytes.byteLength < 1000 || bytes.byteLength > 49 * 1024 * 1024 || (requireYoutValidation && !MS.isYoutUploadableAudio(bytes))) return 'next';
    // Avoid HTML error pages even if a provider mislabels the content type.
    if (bytes[0] === 0x3c && [0x21,0x68,0x48].includes(bytes[1])) return 'next';
    // Providers sometimes label MP3 as M4A (or return a WebM/HTML error).
    // Telegram's sendAudio supports MP3 and M4A, not arbitrary containers.
    const isMp4 = bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
    const isMp3 = (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
    if (!isMp4 && !isMp3) return 'next';
    const mime = isMp4 ? 'audio/mp4' : 'audio/mpeg';
    const fileName = `audio_${Date.now()}.${isMp4 ? 'm4a' : 'mp3'}`;
    try {
      const form = new FormData();
      form.append('chat_id', chatId); form.append('title', title); form.append('performer', performer);
      if (quote) { form.append('caption',quote.caption); form.append('caption_entities',JSON.stringify(quote.caption_entities)); }
      form.append('audio',new Blob([bytes as unknown as ArrayBuffer],{type:mime}),fileName);
      const upload = async () => {
        const response = await fetch(`https://api.telegram.org/bot${this.token}/sendAudio`, {method:'POST', body:form, signal:AbortSignal.timeout(45_000)});
        return await response.json() as any;
      };
      let result = await upload();
      diagnostic?.(`sendAudio ${Number(result?.error_code) || (result?.ok ? 200 : 0)}`);
      // Telegram explicitly rejected the request, so one short flood-wait retry
      // is safe; network errors and 5xx are ambiguous and are never retried.
      const wait = Number(result?.parameters?.retry_after || 0);
      if (!result?.ok && result?.error_code === 429 && wait > 0 && wait <= 4) {
        await new Promise(resolve => setTimeout(resolve, wait * 1000));
        result = await upload();
        diagnostic?.(`sendAudio retry ${Number(result?.error_code) || (result?.ok ? 200 : 0)}`);
      }
      if (result?.ok) return 'sent';
      const description = String(result?.description || '');
      if (result?.error_code === 400 && /wrong file|invalid (?:file|audio)|audio (?:file|content).*(?:invalid|empty)|failed to (?:process|decode).*audio/i.test(description)) return 'next';
      return 'stop';
    } catch { diagnostic?.('sendAudio network-or-parse-error'); return 'stop'; }
  }

  /** إرسال فيديو أو صورة (مع حماية كاملة للذاكرة) */
  private async sendMediaBinaryOrUrl(
    chatId: string, kind: 'video' | 'photo', mediaUrl: string,
    customHeaders?: Record<string, string>, preloadedBytes?: Uint8Array
  ): Promise<number | null> {
    if (!this.token) return null;
    const maxBytes = 49 * 1024 * 1024;
    let bytes = preloadedBytes;
    if (!bytes) {
      try {
        const response = await fetch(mediaUrl, { headers: { 'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
          ...(customHeaders || {}) }, redirect: 'follow', signal: AbortSignal.timeout(30_000) });
        if (!response.ok || Number(response.headers.get('content-length') || 0) > maxBytes || !response.body) {
          await response.body?.cancel().catch(() => undefined); return null;
        }
        const reader = response.body.getReader(), chunks: Uint8Array[] = [];
        let length = 0;
        for (;;) {
          const part = await reader.read(); if (part.done) break;
          length += part.value.byteLength;
          if (length > maxBytes) { await reader.cancel().catch(() => undefined); return null; }
          chunks.push(part.value);
        }
        bytes = new Uint8Array(length); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
      } catch { return null; }
    }
    if (bytes.length <= 500 || bytes.length > maxBytes) return null;
    const media = classifyTelegramMedia(bytes, kind);
    if (!media) return null;
    try {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append(media.field, new Blob([bytes as unknown as ArrayBuffer], { type: media.mime }), `media.${media.extension}`);
      if (media.method === 'sendVideo') form.append('supports_streaming', 'true');
      const response = await fetch(`https://api.telegram.org/bot${this.token}/${media.method}`, { method: 'POST', body: form });
      const result: any = await response.json();
      return result?.ok ? Number(result?.result?.message_id) || 1 : null;
    } catch { return null; }
  }

  // ---------------------------------------------------------------------
  // 🚀 «أمونغ أس» — مباراة جماعية، بلا رسائل خاصة تلقائية
  // ---------------------------------------------------------------------

  private async paintAmongUs(game: AU.AmongUsGame) {
    this.rememberInlineGame(game, 'au');
    const text = await this.withBotFooter(AU.renderBoard(game), true);
    const keyboard = withReplay(AU.boardKeyboard(game), 'au', game.status === 'finished');
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, text, keyboard, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
    const sent = await this.sendMessage(game.chatId, text, keyboard, 'MarkdownV2');
    if (sent?.result?.message_id) {
      game.messageId = sent.result.message_id;
      this.amongUsGames.set(game.chatId, game);
    }
  }

  private recordAmongUsFinish(game: AU.AmongUsGame) {
    if (game.rewarded || game.status !== 'finished' || !game.winner) return;
    game.rewarded = true;
    this.amongUsCompletedMatches += 1;
    for (const player of game.players) {
      const rec = this.ensureUser(player.id, player.name);
      const won = (game.winner === 'impostors' && player.role === 'impostor') ||
        (game.winner === 'crew' && player.role === 'crewmate');
      rec.amongUsGames = (rec.amongUsGames || 0) + 1;
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      rec.amongUsTasks = (rec.amongUsTasks || 0) + player.completedTasks.length;
      if (player.ejected) rec.amongUsEjections = (rec.amongUsEjections || 0) + 1;
      if (won) {
        rec.amongUsWins = (rec.amongUsWins || 0) + 1;
        rec.onlineWins = (rec.onlineWins || 0) + 1;
        rec.points = (rec.points || 0) + 1;
        if (player.role === 'impostor') rec.amongUsImpostorWins = (rec.amongUsImpostorWins || 0) + 1;
        else rec.amongUsCrewWins = (rec.amongUsCrewWins || 0) + 1;
      }
      this.users.set(rec.id, rec);
    }
    this.amongUsGames.set(game.chatId, game);
  }

  private async refreshAmongUsPrivatePanel(game: AU.AmongUsGame, player: AU.AmongUsPlayer) {
    if (!player.privateMessageId) return;
    await this.editMessageText(
      player.id,
      player.privateMessageId,
      AU.privatePanelText(game, player),
      AU.privatePanelKeyboard(game, player),
      'MarkdownV2'
    );
  }

  /** لا يرسل أي دور/مهمة تلقائياً؛ اللاعب يطلب لوحته السرية بزر واضح بنفسه. */
  private async openAmongUsPrivatePanel(cb: TelegramCallbackQuery, game: AU.AmongUsGame) {
    const player = AU.getPlayer(game, String(cb.from.id));
    if (!player) {
      await this.answerCallbackQuery(cb.id, 'انضم للمباراة أولاً حتى تشوف معلوماتك.', true);
      return;
    }
    const text = AU.privatePanelText(game, player);
    const keyboard = AU.privatePanelKeyboard(game, player);
    if (player.privateMessageId) {
      const edited = await this.editMessageText(player.id, player.privateMessageId, text, keyboard, 'MarkdownV2');
      if (edited?.ok || String(edited?.description || '').includes('not modified')) {
        await this.answerCallbackQuery(cb.id, 'حدّثت لوحتك السرية.');
        return;
      }
    }
    const sent = await this.sendMessage(player.id, text, keyboard, 'MarkdownV2');
    if (sent?.ok && sent?.result?.message_id) {
      player.privateMessageId = Number(sent.result.message_id);
      this.amongUsGames.set(game.chatId, game);
      await this.answerCallbackQuery(cb.id, 'وصلتك لوحتك السرية بالخاص.');
    } else {
      await this.answerCallbackQuery(cb.id, 'افتح الخاص مع البوت واضغط Start، وبعدها اطلب لوحتك من جديد.', true);
    }
  }

  private async handleAmongUsCb(cb: TelegramCallbackQuery, data: string) {
    const parts = data.split(':');
    const op = parts[1] || '';
    const rawChatId = parts.slice(op === 't' ? 4 : op === 'q' ? 3 : op === 'k' || op === 'v' ? 3 : 2).join(':');
    const chatId = !rawChatId || rawChatId === 'auto'
      ? String(cb.message?.chat.id || '')
      : rawChatId;
    if (!chatId) {
      await this.answerCallbackQuery(cb.id, 'ما لكيت المحادثة المرتبطة بالمباراة.', true);
      return;
    }
    const userId = String(cb.from.id);
    const userName = cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : '');
    let game = this.amongUsGames.get(chatId);

    if (op === 'n') {
      const oldMessageId = game?.messageId;
      const fresh = AU.createLobby(chatId, cb.message?.chat.title || 'المحادثة');
      AU.join(fresh, userId, userName);
      const sent = await this.sendMessage(chatId, await this.withBotFooter(AU.renderBoard(fresh), true), withReplay(AU.boardKeyboard(fresh), 'au', fresh.status === 'finished'), 'MarkdownV2');
      if (sent?.ok && sent.result?.message_id) {
        fresh.messageId = Number(sent.result.message_id);
        this.amongUsGames.set(chatId, fresh);
        await this.retireFinishedBoard(chatId, oldMessageId);
      } else {
        fresh.messageId = oldMessageId;
        this.amongUsGames.set(chatId, fresh);
      }
      await this.answerCallbackQuery(cb.id, 'فتحت لوبي جديد 🚀');
      return;
    }

    if (!game && op === 'j' && cb.message?.chat) {
      game = AU.createLobby(chatId, cb.message.chat.title || 'المحادثة');
      if (cb.message.message_id) game.messageId = cb.message.message_id;
      this.amongUsGames.set(chatId, game);
    }
    if (!game) {
      await this.answerCallbackQuery(cb.id, 'ما لكيت مباراة شغّالة؛ انشر اللعبة من جديد.', true);
      return;
    }
    if (cb.message?.message_id && !game.messageId && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;

    if (op === 'j') {
      const result = AU.join(game, userId, userName);
      await this.answerCallbackQuery(cb.id, result.msg, !result.ok);
      if (result.ok) await this.paintAmongUs(game);
      return;
    }
    if (op === 's') {
      const result = AU.start(game);
      await this.answerCallbackQuery(cb.id, result.msg, !result.ok);
      if (result.ok) {
        await this.paintAmongUs(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }
    if (op === 'p') {
      await this.openAmongUsPrivatePanel(cb, game);
      return;
    }
    if (op === 'q') {
      const taskId = Number(parts[2]);
      const player = AU.getPlayer(game, userId);
      const task = AU.taskQuestion(taskId);
      if (!player || player.role !== 'crewmate' || !player.alive || !task || !player.tasks.includes(taskId) || player.completedTasks.includes(taskId)) {
        await this.answerCallbackQuery(cb.id, 'المهمة مو متاحة إلك.', true);
        return;
      }
      if (!player.privateMessageId) player.privateMessageId = cb.message?.message_id;
      const text = `🧰 *مهمتك الحالية*\n${GG.toV2(task.prompt)}\nاختار جوابك:`;
      const keyboard = AU.taskAnswerKeyboard(game, taskId);
      keyboard.push([{ text: '🔙 رجوع إلى معلوماتي', callback_data: `au:p:${chatId}` }]);
      await this.editMessageText(player.id, player.privateMessageId!, text, keyboard, 'MarkdownV2');
      await this.answerCallbackQuery(cb.id, 'اختار الإجابة بالخاص.');
      return;
    }
    if (op === 't') {
      const taskId = Number(parts[2]);
      const answerIndex = Number(parts[3]);
      const result = AU.answerTask(game, userId, taskId, answerIndex);
      await this.answerCallbackQuery(cb.id, result.msg, !result.ok);
      if (result.ok) {
        if (result.finished) this.recordAmongUsFinish(game);
        await this.paintAmongUs(game);
        const player = AU.getPlayer(game, userId);
        if (player) await this.refreshAmongUsPrivatePanel(game, player);
        this.scheduleLocalQuizTimer();
      }
      return;
    }
    if (op === 'k') {
      const targetId = parts[2] || '';
      const result = AU.kill(game, userId, targetId);
      await this.answerCallbackQuery(cb.id, result.msg, !result.ok);
      if (result.ok) {
        if (result.finished) this.recordAmongUsFinish(game);
        await this.paintAmongUs(game);
        const actor = AU.getPlayer(game, userId);
        if (actor) await this.refreshAmongUsPrivatePanel(game, actor);
        this.scheduleLocalQuizTimer();
      }
      return;
    }
    if (op === 'r' || op === 'm') {
      const result = AU.callMeeting(game, userId);
      await this.answerCallbackQuery(cb.id, result.msg, !result.ok);
      if (result.ok) {
        await this.paintAmongUs(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }
    if (op === 'v') {
      const targetId = parts[2] || '';
      const result = AU.vote(game, userId, targetId);
      await this.answerCallbackQuery(cb.id, result.msg, !result.ok);
      if (result.ok) {
        if (game.status === 'finished') this.recordAmongUsFinish(game);
        await this.paintAmongUs(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }
    await this.answerCallbackQuery(cb.id, 'هذا الإجراء غير معروف.', true);
  }

  // ---------------------------------------------------------------------
  // 🕵️ «المافيا» — لعبة جماعية متكاملة بالقناة + الخاص
  // ---------------------------------------------------------------------

  private async paintMafia(game: MF.MafiaGame) {
    this.rememberInlineGame(game, 'mf');
    const botUser = await this.getBotUsername();
    const text = await this.withBotFooter(MF.renderMafiaBoard(game), true);
    const kb = withReplay(MF.mafiaBoardKeyboard(game, botUser), 'mf', game.status === 'finished');
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, text, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
    const sent = await this.sendMessage(game.chatId, text, kb, 'MarkdownV2');
    if (sent?.result?.message_id) {
      game.messageId = sent.result.message_id;
      this.mafiaGames.set(game.chatId, game);
    }
  }

  private async sendMafiaNightPrompts(game: MF.MafiaGame) {
    for (const p of game.players) {
      const prompt = MF.buildNightDmPrompt(game, p);
      if (prompt) {
        await this.sendMessage(p.id, prompt.text, prompt.keyboard);
      }
    }
  }

  private async handleMafiaPrivateReady(dmChatId: string, sender?: TelegramUser, gameChatId?: string) {
    if (!sender || !gameChatId) return;
    const game = this.mafiaGames.get(gameChatId);
    if (!game) {
      await this.sendMessage(dmChatId, '✅ تم فتح الخاص! ارجع للقناة وانضم للجولة.');
      return;
    }
    const me = game.players.find(p => p.id === String(sender.id));
    if (!me) {
      await this.sendMessage(dmChatId, '✅ تم تفعيل الخاص! اضغط «انضم» بلوحة المافيا بالقناة.');
      return;
    }
    if (game.status === 'lobby') {
      await this.sendMessage(dmChatId, '✅ تم ربط الخاص! أول ما تبدأ لعبة المافيا يوصلك دورك السري هنا فوراً.');
      return;
    }
    await this.sendMessage(dmChatId, MF.secretRolePopupText(game, me.id));
    const prompt = MF.buildNightDmPrompt(game, me);
    if (prompt) {
      await this.sendMessage(dmChatId, prompt.text, prompt.keyboard);
    }
  }

  private recordMafiaFinish(game: MF.MafiaGame) {
    if (game.rewarded || !game.players.length || !game.winner) return;
    game.rewarded = true;
    const citizensWon = game.winner === 'citizens';
    const avgOpponentLevel =
      game.players.reduce((s, p) => s + Economy.levelFromXp(this.users.get(p.id)?.xp || 0), 0) /
      Math.max(1, game.players.length);

    for (const p of game.players) {
      const rec = this.ensureUser(p.id, p.name);
      const won = citizensWon ? p.role !== 'mafia' : p.role === 'mafia';
      rec.mfGames = (rec.mfGames || 0) + 1;
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      rec.points = (rec.points || 0) + (won ? 5 : 1);
      if (won) {
        rec.mfWins = (rec.mfWins || 0) + 1;
        rec.onlineWins = (rec.onlineWins || 0) + 1;
        const money = Economy.moneyForWin({
          gameId: 'mafia',
          performance: p.alive ? 1 : 0.7,
          level: Economy.levelFromXp(rec.xp || 0),
          opponentLevel: avgOpponentLevel,
          earnedToday: Economy.earnedToday(rec)
        });
        if (money > 0) {
          rec.money = Economy.roundMoney((rec.money || 0) + money);
          Economy.addEarned(rec, money);
        }
        rec.xp = (rec.xp || 0) + Economy.xpForResult('mafia', true, p.alive ? 1 : 0.7);
      } else {
        rec.xp = (rec.xp || 0) + Economy.xpForResult('mafia', false, 0.5);
      }
      this.users.set(rec.id, rec);
    }
  }

  private async handleMafiaCb(cb: TelegramCallbackQuery, data: string) {
    const userId = String(cb.from.id);
    const userName = cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : '');

    // حركات الليل بالخاص: mfn:k|s|c:<chatId>:<targetIdx>
    if (data.startsWith('mfn:')) {
      const parts = data.split(':');
      const action = parts[1];
      const targetIdx = parseInt(parts[parts.length - 1], 10);
      const gameChatId = parts.slice(2, -1).join(':');
      const game = this.mafiaGames.get(gameChatId);
      if (!game || game.status !== 'night') {
        await this.answerCallbackQuery(cb.id, 'انتهت الليلة بالفعل.', true);
        return;
      }
      const actor = game.players.find(p => p.id === userId && p.alive);
      const target = game.players[targetIdx];
      if (!actor || !target || !target.alive) {
        await this.answerCallbackQuery(cb.id, 'اختيار غير متاح.', true);
        return;
      }

      if (action === 'k' && actor.role === 'mafia') {
        game.nightKills[actor.id] = target.id;
        if (cb.message?.message_id) {
          await this.editMessageText(userId, cb.message.message_id, `🔪 اخترت تصفية: *${this.mdSafe(target.name)}*`);
        }
        await this.answerCallbackQuery(cb.id, `🔪 تم اختيار ${target.name}`);
      } else if (action === 's' && actor.role === 'doctor') {
        game.doctorSave = target.id;
        if (cb.message?.message_id) {
          await this.editMessageText(userId, cb.message.message_id, `🩺 اخترت حماية: *${this.mdSafe(target.name)}*`);
        }
        await this.answerCallbackQuery(cb.id, `🩺 تمت حماية ${target.name}`);
      } else if (action === 'c' && actor.role === 'detective') {
        game.detectiveChecked = true;
        const verdict = target.role === 'mafia' ? '🔪 مافيا!' : '✅ بريء';
        game.detectiveNotes.push(`${target.name}: ${verdict}`);
        if (cb.message?.message_id) {
          await this.editMessageText(
            userId,
            cb.message.message_id,
            `🔍 نتيجة فحص *${this.mdSafe(target.name)}*: *${verdict}*`
          );
        }
        await this.answerCallbackQuery(cb.id, `🔍 ${target.name}: ${verdict}`, true);
      } else {
        await this.answerCallbackQuery(cb.id, 'غير مسموح.', true);
        return;
      }

      if (MF.isNightComplete(game)) {
        const nextSt = MF.resolveNight(game);
        if (nextSt === 'finished') this.recordMafiaFinish(game);
        await this.paintMafia(game);
      }
      this.scheduleLocalQuizTimer();
      return;
    }

    // أزرار القناة: mf:j|s|r|v|n:<chatId>[:extra]
    const parts = data.split(':');
    const op = parts[1];
    const hasExtra = op === 'v';
    const extra = hasExtra ? parts[parts.length - 1] : '';
    const rawChat = hasExtra ? parts.slice(2, -1).join(':') : parts.slice(2).join(':');
    const chatId = rawChat === 'auto' || !rawChat ? String(cb.message?.chat.id || '') : rawChat;
    if (!chatId) return;

    let game = this.mafiaGames.get(chatId);
    if (!game && (op === 'j' || op === 'n')) {
      game = MF.createMafiaLobby(chatId, cb.message?.chat.title || 'المحادثة', userId);
      if (cb.message?.message_id && op === 'j') game.messageId = cb.message.message_id;
      this.mafiaGames.set(chatId, game);
    }

    if (op === 'n') {
      const oldMessageId = game?.messageId;
      const fresh = MF.createMafiaLobby(chatId, cb.message?.chat.title || 'المحادثة', userId);
      MF.mafiaJoin(fresh, userId, userName);
      this.mafiaGames.set(chatId, fresh);
      const botUser = await this.getBotUsername();
      const sent = await this.sendMessage(
        chatId,
        await this.withBotFooter(MF.renderMafiaBoard(fresh), true),
        withReplay(MF.mafiaBoardKeyboard(fresh, botUser), 'mf', fresh.status === 'finished'),
        'MarkdownV2'
      );
      if (sent?.result?.message_id) {
        fresh.messageId = sent.result.message_id;
        this.mafiaGames.set(chatId, fresh);
        await this.retireFinishedBoard(chatId, oldMessageId);
      }
      await this.answerCallbackQuery(cb.id, '🕵️ تم فتح لوبي مافيا جديد!');
      return;
    }

    if (!game) {
      await this.answerCallbackQuery(cb.id, 'انتهت هذه الجولة.', true);
      return;
    }
    if (cb.message?.message_id && !game.messageId) game.messageId = cb.message.message_id;

    if (op === 'j') {
      const r = MF.mafiaJoin(game, userId, userName);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) await this.paintMafia(game);
      return;
    }

    if (op === 's') {
      const r = MF.mafiaStart(game);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        // نرسل لكل لاعب دوره السري بالخاص + قائمة الحركة الليلية للأدوار الليلية
        for (const p of game.players) {
          await this.sendMessage(p.id, MF.secretRolePopupText(game, p.id));
        }
        await this.sendMafiaNightPrompts(game);
        await this.paintMafia(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }

    if (op === 'r') {
      const popup = MF.secretRolePopupText(game, userId);
      const me = game.players.find(p => p.id === userId);
      if (me && game.status === 'night') {
        const prompt = MF.buildNightDmPrompt(game, me);
        if (prompt) {
          await this.sendMessage(userId, prompt.text, prompt.keyboard);
        }
      }
      await this.answerCallbackQuery(cb.id, popup, true);
      return;
    }

    if (op === 'v') {
      const targetId = extra === 'skip' ? 'skip' : game.players[parseInt(extra, 10)]?.id || '';
      const r = MF.mafiaVoteDay(game, userId, targetId);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        if (r.allVoted) {
          const nextSt = MF.resolveDay(game);
          if (nextSt === 'finished') {
            this.recordMafiaFinish(game);
          } else if (nextSt === 'night') {
            await this.sendMafiaNightPrompts(game);
          }
        }
        await this.paintMafia(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }
  }

  // ---------------------------------------------------------------------
  // 🎭 «منو برا السالفة؟» — لعبة جماعية بالقناة
  // ---------------------------------------------------------------------

  private async paintOOL(game: OOL.OOLGame) {
    this.rememberInlineGame(game, 'ool');
    const text = await this.withBotFooter(OOL.renderOOLBoard(game), true);
    const kb = withReplay(OOL.oolBoardKeyboard(game), 'ool', game.status === 'finished');
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, text, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    } else if (game.inlineMessageId) {
      const res = await this.editInlineMessageText(game.inlineMessageId, text, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
      if (game.chatId.startsWith('ool_i_')) return;
    }
    const sent = await this.sendMessage(game.chatId, text, kb, 'MarkdownV2');
    if (sent?.result?.message_id) {
      game.messageId = sent.result.message_id;
      this.oolGames.set(game.chatId, game);
    }
  }

  private recordOOLFinish(game: OOL.OOLGame) {
    if (game.rewarded || !game.players.length) return;
    game.rewarded = true;
    const topScore = Math.max(0, ...game.players.map(p => p.score));
    const avgOpponentLevel =
      game.players.reduce((s, p) => s + Economy.levelFromXp(this.users.get(p.id)?.xp || 0), 0) /
      Math.max(1, game.players.length);

    for (const p of game.players) {
      const rec = this.ensureUser(p.id, p.name);
      const won = topScore > 0 && p.score === topScore;
      rec.oolGames = (rec.oolGames || 0) + 1;
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      rec.points = (rec.points || 0) + p.score + (won ? 3 : 0);
      if (won) {
        rec.oolWins = (rec.oolWins || 0) + 1;
        rec.onlineWins = (rec.onlineWins || 0) + 1;
        const money = Economy.moneyForWin({
          gameId: 'out_of_loop',
          performance: Math.min(1, Math.max(0.5, p.score / 3)),
          level: Economy.levelFromXp(rec.xp || 0),
          opponentLevel: avgOpponentLevel,
          earnedToday: Economy.earnedToday(rec)
        });
        if (money > 0) {
          rec.money = Economy.roundMoney((rec.money || 0) + money);
          Economy.addEarned(rec, money);
        }
        rec.xp = (rec.xp || 0) + Economy.xpForResult('out_of_loop', true, 0.9);
      } else {
        rec.xp = (rec.xp || 0) + Economy.xpForResult('out_of_loop', false, 0.5);
      }
      this.users.set(rec.id, rec);
    }
  }

  private async handleOOLCb(cb: TelegramCallbackQuery, data: string) {
    const userId = String(cb.from.id);
    const userName = cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : '');
    const parts = data.split(':');
    const op = parts[1];
    const hasIdx = op === 'v' || op === 'g';
    const idx = hasIdx ? parseInt(parts[parts.length - 1], 10) : -1;
    const rawChat = hasIdx ? parts.slice(2, -1).join(':') : parts.slice(2).join(':');
    const storedInline = cb.inline_message_id
      ? Array.from(this.oolGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const chatId = (rawChat && rawChat !== 'auto' ? rawChat : '') || String(cb.message?.chat.id || '') ||
      storedInline?.chatId || (cb.inline_message_id ? this.inlineSessionChatId('ool', cb.inline_message_id) : '');

    let game = this.oolGames.get(chatId);
    if (!game && (op === 'j' || op === 's') && chatId) {
      game = OOL.createOOLLobby(chatId, cb.message?.chat.title || 'محادثة خاصة', userId);
      if (cb.message?.message_id && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;
      if (cb.inline_message_id) game.inlineMessageId = cb.inline_message_id;
      if (op === 's') OOL.oolJoin(game, userId, userName);
      this.oolGames.set(chatId, game);
    }
    if (cb.inline_message_id && game && !game.inlineMessageId) game.inlineMessageId = cb.inline_message_id;

    if (op === 'n') {
      const oldMessageId = game?.messageId;
      const fresh = OOL.createOOLLobby(chatId, cb.message?.chat.title || 'المحادثة', userId);
      OOL.oolJoin(fresh, userId, userName);
      fresh.inlineMessageId = game?.inlineMessageId || cb.inline_message_id;
      this.oolGames.set(chatId, fresh);
      if (fresh.inlineMessageId) {
        await this.paintOOL(fresh);
      } else {
        const sent = await this.sendMessage(
          chatId,
          await this.withBotFooter(OOL.renderOOLBoard(fresh), true),
          withReplay(OOL.oolBoardKeyboard(fresh), 'ool', fresh.status === 'finished'),
          'MarkdownV2'
        );
        if (sent?.result?.message_id) {
          fresh.messageId = sent.result.message_id;
          this.oolGames.set(chatId, fresh);
          await this.retireFinishedBoard(chatId, oldMessageId);
        }
      }
      await this.answerCallbackQuery(cb.id, '🎭 تم فتح جولة جديدة!');
      return;
    }

    if (!game) {
      await this.answerCallbackQuery(cb.id, 'انتهت هذه الجولة.', true);
      return;
    }
    if (cb.message?.message_id && !game.messageId) game.messageId = cb.message.message_id;

    if (op === 'j') {
      const r = OOL.oolJoin(game, userId, userName);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) await this.paintOOL(game);
      return;
    }

    if (op === 's') {
      const r = OOL.oolStart(game);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        for (const p of game.players) {
          await this.sendMessage(p.id, OOL.oolSecretPopup(game, p.id));
        }
        await this.paintOOL(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }

    if (op === 'q') {
      const r = OOL.oolAdvanceQuestion(game, userId);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        await this.paintOOL(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }

    if (op === 'sec') {
      await this.answerCallbackQuery(cb.id, OOL.oolSecretPopup(game, userId), true);
      return;
    }

    if (op === 'v') {
      const r = OOL.oolVote(game, userId, idx);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) {
        if (r.allVoted) {
          OOL.oolFinishVoting(game);
        }
        await this.paintOOL(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }

    if (op === 'g') {
      const r = OOL.oolOutsiderGuess(game, userId, idx);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok || Boolean(r.msg));
      if (r.ok) {
        this.recordOOLFinish(game);
        await this.paintOOL(game);
        this.scheduleLocalQuizTimer();
      }
      return;
    }
  }

  private async paintStoryBoard(game: STORY.StoryGame, notice?: string) {
    this.rememberInlineGame(game, `st ${game.mode}`);
    if (game.privateMatch) return;
    const botUser = await this.getBotUsername();
    const kb: any[][] = [];
    if (game.status === 'lobby') {
      kb.push([{ text: '🙋 انضم', callback_data: `st:join:${game.chatId}:${game.mode}` }]);
      kb.push([{ text: '🚀 ابدأ', callback_data: `st:start:${game.chatId}:${game.mode}` }]);
      if (botUser) kb.push([{ text: '💬 افتح الخاص مع البوت', url: `https://t.me/${botUser}?start=st_${encodeURIComponent(game.chatId)}` }]);
    } else if (game.status === 'voting') {
      game.players.forEach((p, i) => kb.push([{ text: `🗳️ الموقف ${i + 1}`, callback_data: `st:vote:${game.chatId}:${i}:${game.mode}` }]));
    } else if (game.status === 'finished') {
      kb.push([{ text: '🔄 جولة جديدة', callback_data: `st:new:${game.chatId}:${game.mode}` }]);
    }
    if (game.status === 'finished') kb.push([inlineDestinationButton('اللعب مرة أخرى', `st ${game.mode}`, true)]);
    let text = STORY.storyRender(game);
    if (notice) text = `${notice}\n\n${text}`;
    const rendered = await this.withBotFooter(text, true);
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, rendered, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    } else if (game.inlineMessageId) {
      const res = await this.editInlineMessageText(game.inlineMessageId, rendered, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
      if (game.chatId.startsWith('st_i_')) return;
    }
    const sent = await this.sendMessage(game.chatId, rendered, kb, 'MarkdownV2');
    if (sent?.result?.message_id) game.messageId = sent.result.message_id;
  }

  private async handleStoryPrivateReady(dmChatId: string, sender: TelegramUser | undefined, originChatId: string) {
    if (!sender) return;
    const game = this.storyGames.get(originChatId);
    const player = game?.players.find(p => p.id === String(sender.id));
    if (!game || !player) {
      await this.sendMessage(dmChatId, 'ما لكيت لعبة نشطة إنت مشارك بيها. ارجع للمجموعة وانضم أولاً.');
      return;
    }
    player.dmReady = true;
    player.dmChatId = dmChatId;
    if (game.status === 'writing') {
      const prompt = STORY.storyNextPrompt(game, player.id);
      await this.sendMessage(dmChatId, prompt?.text || '✅ وصلني الخاص. انتظر اكتمال المرحلة الحالية.');
    } else if (game.status === 'guessing') {
      await this.sendDuoGuessPrompt(game, player);
    } else if (game.status === 'voting') {
      await this.sendMessage(dmChatId, '✅ تم فتح الخاص. صوّت في لوحة المجموعة على الموقف الذي تظنه كاذباً.');
    } else {
      await this.sendMessage(dmChatId, '✅ تم فتح الخاص. انتظر بدء الجولة من لوحة المجموعة.');
    }
    await this.paintStoryBoard(game);
  }

  private async sendDuoGuessPrompt(game: STORY.StoryGame, player: STORY.StoryPlayer) {
    const other = game.players.find(p => p.id !== player.id);
    if (!other || !player.dmChatId || game.status !== 'guessing') return;
    const kb = other.statements.map((_, i) => [{ text: `الموقف ${i + 1} هو الكذبة؟`, callback_data: `st:guess:${game.chatId}:${i}` }]);
    await this.sendMessage(player.dmChatId, '🔎 اختار أي موقف من موقفي خصمك مفبرك:', kb);
  }

  private async tryHandleStoryText(sender: TelegramUser, text: string): Promise<boolean> {
    const uid = String(sender.id);
    const game = Array.from(this.storyGames.values()).find(g => g.status === 'writing' && g.players.some(p => p.id === uid && (g.mode === 'group' ? p.statements.length < 1 : p.statements.length < 2)));
    if (!game) return false;
    const result = STORY.storySubmitStatement(game, uid, text);
    const player = game.players.find(p => p.id === uid)!;
    await this.sendMessage(player.dmChatId || uid, result.msg);
    if (!result.ok) {
      const prompt = STORY.storyNextPrompt(game, uid);
      if (prompt) await this.sendMessage(player.dmChatId || uid, prompt.text);
      return true;
    }
    if (result.phaseChanged && game.mode === 'duo') {
      for (const p of game.players) await this.sendDuoGuessPrompt(game, p);
      await this.paintStoryBoard(game);
    } else if (result.phaseChanged) {
      await this.paintStoryBoard(game);
      for (const p of game.players) if (p.dmChatId) await this.sendMessage(p.dmChatId, '✅ اكتملت المواقف. ارجعوا للوحة المجموعة وصوّتوا لكشف الكاذب.');
    } else {
      const prompt = STORY.storyNextPrompt(game, uid);
      if (prompt) await this.sendMessage(player.dmChatId || uid, prompt.text);
      await this.paintStoryBoard(game);
    }
    return true;
  }

  private async handleStoryCallback(cb: TelegramCallbackQuery, data: string) {
    const p = data.split(':');
    const op = p[1];
    const target = p[2] || '';
    const storedInline = cb.inline_message_id
      ? Array.from(this.storyGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const chatId = (target && target !== 'auto' ? target : '') || String(cb.message?.chat.id || '') ||
      storedInline?.chatId || (cb.inline_message_id ? this.inlineSessionChatId('st', cb.inline_message_id) : '');
    let game = this.storyGames.get(chatId);
    const uid = String(cb.from.id);
    if (!game && ['join', 'start', 'vote', 'new'].includes(op) && chatId) {
      const rawMode = op === 'vote' ? p[4] : p[3];
      const modeCandidate = rawMode || (cb.message?.text?.includes('كذبة وحقائق') ? 'group' : 'duo');
      const mode: STORY.StoryMode = modeCandidate === 'group' ? 'group' : 'duo';
      game = STORY.createStoryGame(chatId, cb.message?.chat.title || 'محادثة خاصة', mode);
      if (cb.message?.message_id && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;
      if (cb.inline_message_id) game.inlineMessageId = cb.inline_message_id;
      if (op !== 'join' && op !== 'new') STORY.storyJoin(game, uid, cb.from.first_name);
      this.storyGames.set(chatId, game);
    }
    if (!game) {
      await this.answerCallbackQuery(cb.id, 'ما لگيت جلسة اللعبة؛ اضغط «انضم» من اللوحة حتى نفتحها من جديد.', true);
      return;
    }
    if (cb.inline_message_id && !game.inlineMessageId) game.inlineMessageId = cb.inline_message_id;
    if (cb.message?.message_id && !game.messageId && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;
    let response = 'تم';
    let alert = false;
    if (op === 'join') {
      const r = STORY.storyJoin(game, uid, cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : ''));
      response = r.msg; alert = !r.ok;
    } else if (op === 'start') {
      const ready = STORY.storyCanStart(game);
      if (!ready.ok) { response = ready.msg; alert = true; }
      else {
        const missing = game.players.filter(x => !x.dmReady).map(x => x.name);
        if (missing.length) { response = `افتحوا الخاص مع البوت أولاً: ${missing.join('، ')}`; alert = true; }
        else {
          const r = STORY.storyStart(game); response = r.msg; alert = !r.ok;
          if (r.ok) {
            for (const player of game.players) {
              const prompt = STORY.storyNextPrompt(game, player.id);
              if (prompt && player.dmChatId) await this.sendMessage(player.dmChatId, prompt.text);
            }
          }
        }
      }
    } else if (op === 'vote') {
      const index = parseInt(p[3] || '-1', 10);
      const target = game.players[index];
      const r = target ? STORY.storyVoteLiar(game, uid, target.id) : { ok: false, msg: 'اختيار غير صالح.', finished: false };
      response = r.msg; alert = !r.ok;
    } else if (op === 'guess') {
      const index = parseInt(p[3] || '-1', 10);
      const r = STORY.storyGuessDuo(game, uid, index);
      response = r.msg; alert = !r.ok;
    } else if (op === 'new') {
      const fresh = STORY.createStoryGame(game.chatId, game.chatTitle, game.mode);
      STORY.storyJoin(fresh, uid, cb.from.first_name);
      if (game.messageId) fresh.messageId = game.messageId;
      if (game.inlineMessageId) fresh.inlineMessageId = game.inlineMessageId;
      this.storyGames.set(chatId, fresh);
      response = 'بدأت لوحة جديدة.';
    }
    if (game.status === 'finished' && game.mode === 'duo' && game.players.length === 2 && !game.h2hRecorded) {
      const [a, b] = game.players;
      const winner = (a.guess === 1) === (b.guess === 1) ? undefined : a.guess === 1 ? a.id : b.id;
      this.recordHeadToHead(game.players, winner, 'حقيقة وكذبة'); game.h2hRecorded = true;
    }
    await this.answerCallbackQuery(cb.id, response, alert);
    await this.paintStoryBoard(this.storyGames.get(chatId) || game);
    if (game.status === 'finished' && game.mode === 'duo') {
      for (const player of game.players) {
        const opponent = game.players.find(entry => entry.id !== player.id);
        const summary = game.privateMatch
          ? `🏁 انتهى التحدي العشوائي. ${player.guess === 1 ? '✅ اكتشفت كذبة خصمك!' : '❌ ما اكتشفت كذبة خصمك هذه المرة.'}\nالحقيقة: ${opponent?.statements[0] || '—'}\nالكذبة: ${opponent?.statements[1] || '—'}`
          : '🏁 اكتمل التخمينان؛ النتيجة نُشرت في لوحة المجموعة.';
        if (player.dmChatId) await this.sendMessage(player.dmChatId, summary);
      }
    }
  }

  private async paintGuessEliminationBoard(game: GE.GuessGame, notice?: string) {
    this.rememberInlineGame(game, `ge ${game.category}`);
    if (game.privateMatch) return;
    const meta = GE.GUESS_CATEGORY_INFO[game.category];
    const kb: any[][] = [];
    if (game.status === 'lobby') {
      kb.push([{ text: '🙋 انضم', callback_data: `ge:join:${game.chatId}:${game.category}` }, { text: '🚀 ابدأ', callback_data: `ge:start:${game.chatId}:${game.category}` }]);
      const botUser = await this.getBotUsername();
      if (botUser) kb.push([{ text: '💬 افتح الخاص مع البوت', url: `https://t.me/${botUser}?start=ge_${encodeURIComponent(game.chatId)}` }]);
    }
    if (game.status === 'finished') kb.push([inlineDestinationButton('اللعب مرة أخرى', `ge ${game.category}`, true)]);
    const players = game.players.map(p => `• ${escapeMarkdownV2Text(p.name)}${p.dmReady ? ' ✅' : ' ⏳'}`).join('\n') || 'بانتظار اللاعبين';
    let text = `🔎 *خمن واستبعد — ${meta.emoji} ${meta.label}*\n━━━━━━━━━━━━━━━━━━━\n👥 اللاعبون: ${game.players.length} من 2\n${players}`;
    if (game.status === 'lobby') text += '\n\nينضم لاعبان، يفتحان الخاص ويختاران اسمين سريين مختلفين. بعدها تتناوبون بأسئلة نعم/لا واستبعادات.';
    if (game.status === 'selecting') text += '\n\n🎭 اختاروا الاسم السري من الخاص؛ ما راح يظهر اختياركم للمنافس.';
    if (game.status === 'playing') {
      const active = game.players.find(p => p.id === game.activePlayerId);
      text += `\n\n🎯 الدور: ${escapeMarkdownV2Text(active?.name || '—')}\n❓ الأسئلة المستعملة: ${game.usedQuestions.length}\nاستعمل زر «افتح الخاص» لإدارة الأسئلة والاستبعاد بسرية.`;
    }
    if (game.status === 'finished') text += `\n\n🏆 الفائز: ${escapeMarkdownV2Text(game.players.find(p => p.id === game.winnerId)?.name || '—')}`;
    if (notice) text = `${notice}\n\n${text}`;
    const sentText = await this.withBotFooter(text, true);
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, sentText, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    } else if (game.inlineMessageId) {
      const res = await this.editInlineMessageText(game.inlineMessageId, sentText, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
      if (game.chatId.startsWith('ge_i_')) return;
    }
    const sent = await this.sendMessage(game.chatId, sentText, kb, 'MarkdownV2');
    if (sent?.result?.message_id) game.messageId = sent.result.message_id;
  }

  private async handleGuessPrivateReady(dmChatId: string, sender: TelegramUser | undefined, originChatId: string) {
    if (!sender) return;
    const game = this.guessEliminationGames.get(originChatId);
    const player = game?.players.find(p => p.id === String(sender.id));
    if (!game || !player) { await this.sendMessage(dmChatId, 'انضم إلى تحدي خمن واستبعد في المجموعة أولاً.'); return; }
    player.dmReady = true; player.dmChatId = dmChatId;
    if (game.status === 'selecting' && !player.secretId) await this.sendGuessSecretPicker(game, player);
    else if (game.status === 'playing') await this.sendGuessTurn(game, player);
    else await this.sendMessage(dmChatId, '✅ تم فتح الخاص. انتظر بدء التحدي من لوحة المجموعة.');
    await this.paintGuessEliminationBoard(game);
  }

  private async sendGuessSecretPicker(game: GE.GuessGame, player: GE.GuessPlayer) {
    const items = GE.guessGameItems(game);
    const kb: any[][] = [];
    for (let i = 0; i < items.length; i += 2) {
      const row = [{ text: items[i].name, callback_data: `ge:secret:${game.chatId}:${items[i].id}` }];
      if (items[i + 1]) row.push({ text: items[i + 1].name, callback_data: `ge:secret:${game.chatId}:${items[i + 1].id}` });
      kb.push(row);
    }
    await this.sendMessage(player.dmChatId || player.id, '🎭 اختار اسماً سرياً. لا تختار نفس اسم خصمك؛ الاختيار يبقى مخفياً عنه.', kb);
  }

  private async sendGuessTurn(game: GE.GuessGame, player: GE.GuessPlayer, notice?: string) {
    const active = game.activePlayerId === player.id;
    const opponent = game.players.find(p => p.id !== player.id);
    if (game.status === 'finished') {
      await this.sendMessage(player.dmChatId || player.id, `🏁 انتهى التحدي. الشخصية التي اخترتها: ${GE.guessGameItems(game).find(x => x.id === player.secretId)?.name || '—'}\nالفائز: ${game.players.find(p => p.id === game.winnerId)?.name || '—'}`);
      return;
    }
    if (!active) {
      await this.sendMessage(player.dmChatId || player.id, `⏳ دور ${opponent?.name || 'خصمك'} الآن. انتظر نتيجته.`);
      return;
    }
    const remaining = GE.guessRemainingItems(game, player.id);
    const kb: any[][] = [];
    for (const q of GE.guessQuestions(game)) kb.push([{ text: `❓ ${q.label}`, callback_data: `ge:q:${game.chatId}:${q.id}` }]);
    if (player.canGuess) {
      for (let i = 0; i < remaining.length; i += 2) {
        const row = [{ text: `🎯 ${remaining[i].name}`, callback_data: `ge:pick:${game.chatId}:${remaining[i].id}` }];
        if (remaining[i + 1]) row.push({ text: `🎯 ${remaining[i + 1].name}`, callback_data: `ge:pick:${game.chatId}:${remaining[i + 1].id}` });
        kb.push(row);
      }
      kb.push([{ text: '⏭️ مرر الدور', callback_data: `ge:pass:${game.chatId}` }]);
    }
    const msg = `${notice ? `${escapeMarkdownV2Text(notice)}\n\n` : ''}🔎 *دورك! السؤال غير المكرر التالي أو خمن من المرشحين*\nباقي ${remaining.length} مرشحاً${player.canGuess ? '' : ' — اسأل أولاً'}\nاختيارك السري: ${GE.guessGameItems(game).find(x => x.id === player.secretId)?.name || '—'}`;
    await this.sendMessage(player.dmChatId || player.id, msg, kb, 'MarkdownV2');
  }

  private async handleGuessEliminationCallback(cb: TelegramCallbackQuery, data: string) {
    const p = data.split(':');
    const op = p[1];
    const validCategories = ['football', 'animals', 'fruits', 'mixed', 'mashup'];
    const initialCategory = validCategories.includes(p[2])
      ? p[2] as GE.GuessCategory
      : validCategories.includes(p[3]) ? p[3] as GE.GuessCategory : undefined;
    const target = validCategories.includes(p[2]) ? (p[3] || '') : (p[2] || '');
    const storedInline = cb.inline_message_id
      ? Array.from(this.guessEliminationGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const chatId = (target && target !== 'auto' ? target : '') || String(cb.message?.chat.id || '') ||
      storedInline?.chatId || (cb.inline_message_id ? this.inlineSessionChatId('ge', cb.inline_message_id) : '');
    let game = this.guessEliminationGames.get(chatId);
    const uid = String(cb.from.id);
    if (!game && (op === 'join' || op === 'start') && chatId) {
      const category = initialCategory || 'mixed';
      game = GE.createGuessGame(chatId, cb.message?.chat.title || 'محادثة خاصة', category);
      if (cb.message?.message_id && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;
      if (cb.inline_message_id) game.inlineMessageId = cb.inline_message_id;
      if (op === 'start') GE.guessJoin(game, uid, cb.from.first_name || 'لاعب');
      this.guessEliminationGames.set(chatId, game);
    }
    if (!game) { await this.answerCallbackQuery(cb.id, 'ما لگيت جلسة التحدي؛ اضغط «انضم» من اللوحة حتى نفتحها من جديد.', true); return; }
    if (cb.inline_message_id && !game.inlineMessageId) game.inlineMessageId = cb.inline_message_id;
    if (cb.message?.message_id && cb.message.chat.type !== 'private' && !game.messageId) game.messageId = cb.message.message_id;
    let r: { ok: boolean; msg: string; finished?: boolean; started?: boolean; remaining?: number } = { ok: true, msg: 'تم' };
    if (op === 'join') r = GE.guessJoin(game, uid, cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : ''));
    else if (op === 'start') {
      const missing = game.players.filter(x => !x.dmReady).map(x => x.name);
      if (missing.length) r = { ok: false, msg: `افتحوا الخاص أولاً: ${missing.join('، ')}` };
      else r = GE.guessStart(game);
      if (r.ok) for (const player of game.players) await this.sendGuessSecretPicker(game, player);
    } else {
      const player = game.players.find(x => x.id === uid);
      if (!player) r = { ok: false, msg: 'أنت مو مشارك بهالتحدي.' };
      else if (op === 'secret') {
        r = GE.guessSelectSecret(game, uid, p[3] || '');
        if (r.ok && r.started) for (const pl of game.players) await this.sendGuessTurn(game, pl);
      } else if (op === 'q') {
        r = GE.guessAsk(game, uid, p[3] || '');
        if (r.ok && r.finished) {
          for (const pl of game.players) await this.sendGuessTurn(game, pl, r.msg);
        } else if (r.ok) {
          await this.sendMessage(player.dmChatId || uid, `${r.msg}\nباقي ${r.remaining} مرشحاً.`);
          await this.sendGuessTurn(game, player);
        }
      } else if (op === 'pick') {
        r = GE.guessMakeGuess(game, uid, p[3] || '');
        if (r.ok) for (const pl of game.players) await this.sendGuessTurn(game, pl, r.msg);
      } else if (op === 'pass') {
        r = GE.guessPass(game, uid);
        if (r.ok) for (const pl of game.players) await this.sendGuessTurn(game, pl, pl.id === uid ? r.msg : undefined);
      }
    }
    if (game.status === 'finished' && !game.h2hRecorded) { this.recordHeadToHead(game.players, game.winnerId, 'خمّن واستبعد'); game.h2hRecorded = true; }
    await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
    await this.paintGuessEliminationBoard(game);
  }

  private async paintChessBoard(game: CH.ChessGame, notice?: string) {
    this.rememberInlineGame(game, 'chess');
    let kb: any[][];
    if (game.status === 'lobby') kb = [
      [{ text: '🙋 انضم للأبيض/الأسود', callback_data: `ch:join:${game.chatId}` }],
      [{ text: '🚀 ابدأ المباراة', callback_data: `ch:start:${game.chatId}` }]
    ];
    else kb = CH.chessBoardKeyboard(game);
    if (!game.privateMatch) kb = withReplay(kb, 'chess', game.status === 'finished');
    const text = await this.withBotFooter(`${notice ? `${escapeMarkdownV2Text(notice)}\n\n` : ''}${CH.renderChess(game)}`, true);
    if (game.privateMatch) {
      for (const player of game.players.filter(entry => !entry.isBot)) {
        if (player.dmMessageId) {
          const edited = await this.editMessageText(player.id, player.dmMessageId, text, kb, 'MarkdownV2');
          if (edited?.ok || String(edited?.description || '').includes('not modified')) continue;
        }
        const sent = await this.sendMessage(player.id, text, kb, 'MarkdownV2');
        if (sent?.result?.message_id) player.dmMessageId = sent.result.message_id;
      }
      this.chessGames.set(game.chatId, game);
      return;
    }
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, text, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
    // رسائل الإنلاين قد تحمل messageId من تحديث المجموعة، لكن تحريرها يجب أن يرجع إلى inline_message_id.
    if (game.inlineMessageId) {
      const res = await this.editInlineMessageText(game.inlineMessageId, text, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
      if (game.chatId.startsWith('ch_i_')) return;
    }
    const sent = await this.sendMessage(game.chatId, text, kb, 'MarkdownV2');
    if (sent?.result?.message_id) game.messageId = sent.result.message_id;
  }

  private async handleChessCallback(cb: TelegramCallbackQuery, data: string) {
    const p = data.split(':');
    const op = p[1];
    const target = p[2] || '';
    const storedInline = cb.inline_message_id
      ? Array.from(this.chessGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const chatId = (target && target !== 'auto' ? target : '') || String(cb.message?.chat.id || '') ||
      storedInline?.chatId || (cb.inline_message_id ? this.inlineSessionChatId('ch', cb.inline_message_id) : '');
    let game = this.chessGames.get(chatId);
    const uid = String(cb.from.id);
    if (op === 'new') {
      if (game?.privateMatch) {
        if (game.status !== 'finished') {
          await this.answerCallbackQuery(cb.id, 'المباراة العشوائية ما زالت جارية.', true);
          return;
        }
        const fresh = CH.createChessLobby(chatId, 'مطابقة عشوائية');
        fresh.privateMatch = true;
        for (const player of game.players) CH.chessJoin(fresh, player.id, player.name);
        CH.chessStart(fresh);
        this.chessGames.set(chatId, fresh);
        await this.answerCallbackQuery(cb.id, '🔄 بدأت مباراة جديدة بينكما.');
        await this.paintChessBoard(fresh);
        return;
      }
      const botRematch = Boolean(game?.botOpponent || p[3] === 'bot');
      const botElo = CH.normalizeChessBotElo(Number(p[4]) || game?.botElo);
      const fresh = botRematch
        ? CH.createChessBotGame(chatId, uid, cb.from.first_name || 'لاعب', botElo)
        : CH.createChessLobby(chatId, cb.message?.chat.title || 'المحادثة');
      if (!botRematch) CH.chessJoin(fresh, uid, cb.from.first_name);
      const oldMessageId = game?.messageId;
      if (game?.inlineMessageId || cb.inline_message_id) {
        fresh.inlineMessageId = game?.inlineMessageId || cb.inline_message_id;
        fresh.messageId = oldMessageId;
      }
      this.chessGames.set(chatId, fresh);
      await this.answerCallbackQuery(cb.id, botRematch ? 'بدأت مباراة جديدة ضد البوت.' : 'بدأت لوحة جديدة.');
      // بلا messageId قديم → paintChessBoard يرسل لوحة جديدة، وبعدها تنحذف المنتهية.
      await this.paintChessBoard(fresh);
      if (!fresh.inlineMessageId) await this.retireFinishedBoard(chatId, oldMessageId);
      return;
    }
    if (!game && (op === 'join' || op === 'start') && chatId) {
      game = CH.createChessLobby(chatId, cb.message?.chat.title || 'محادثة خاصة');
      if (cb.message?.message_id && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;
      if (cb.inline_message_id) game.inlineMessageId = cb.inline_message_id;
      if (op === 'start') CH.chessJoin(game, uid, cb.from.first_name || 'لاعب');
      this.chessGames.set(chatId, game);
    }
    if (!game) { await this.answerCallbackQuery(cb.id, 'ما لگيت جلسة الشطرنج؛ اضغط «انضم» من اللوحة حتى نفتحها من جديد.', true); return; }
    if (cb.inline_message_id && !game.inlineMessageId) game.inlineMessageId = cb.inline_message_id;
    if (cb.message?.message_id && !game.messageId && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;
    let r: { ok: boolean; msg: string; moved?: boolean };
    if (op === 'join') r = CH.chessJoin(game, uid, cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : ''));
    else if (op === 'start') r = CH.chessStart(game);
    else if (op === 'sq') r = CH.chessSelect(game, uid, p[3] || '');
    else if (op === 'resign') r = CH.chessResign(game, uid);
    else r = { ok: false, msg: 'زر غير معروف.' };
    let notice = r.msg;
    if (r.ok && r.moved && game.botOpponent && game.status === 'playing') {
      const current = CH.chessCurrentPlayer(game);
      if (current?.isBot) {
        const botMove = CH.chessBotMove(game);
        if (botMove.ok) notice = botMove.msg;
      }
    }
    if (game.status === 'finished' && !game.h2hRecorded && !game.botOpponent) { this.recordHeadToHead(game.players, game.winnerId, 'الشطرنج'); game.h2hRecorded = true; }
    await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
    // أعد رسم اللوحة بعد كل ضغطة مربع أيضاً: الاختيار الخاطئ قد يزيل تحديداً قديماً أو يوضح القطع القانونية.
    if (r.ok || op === 'start' || op === 'sq') await this.paintChessBoard(game, notice);
  }

  private findActiveWKForUser(userId: string): WK.WKGame | undefined {
    for (const g of this.wkGames.values()) {
      if ((g.status === 'answering' || g.status === 'guessing') && g.players.some(p => p.id === userId)) {
        const p = g.players.find(x => x.id === userId)!;
        if (g.status === 'answering' && p.answers.length < g.questions.length) return g;
        if (g.status === 'guessing' && p.guesses.length < g.questions.length) return g;
      }
    }
    return undefined;
  }

  private async paintWKBoard(game: WK.WKGame, notice?: string) {
    this.rememberInlineGame(game, 'wk');
    if (game.privateMatch) return;
    const botUser = await this.getBotUsername();
    const text = await this.withBotFooter(WK.renderWKBoard(game, notice), true);
    const kb = withReplay(WK.wkBoardKeyboard(game, botUser), 'wk', game.status === 'game_over');

    if (game.inlineMessageId && !game.messageId) {
      await this.editInlineMessageText(game.inlineMessageId, text, kb, 'MarkdownV2');
      return;
    }
    if (game.messageId) {
      const res = await this.editMessageText(game.chatId, game.messageId, text, kb, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
    const sent = await this.sendMessage(game.chatId, text, kb, 'MarkdownV2');
    if (sent?.result?.message_id) {
      game.messageId = sent.result.message_id;
      this.wkGames.set(game.chatId, game);
    }
  }

  private async sendWKCurrentPrompt(game: WK.WKGame, userId: string, editMsgId?: number) {
    const player = game.players.find(p => p.id === userId);
    const prompt = WK.renderWKPrompt(game, userId);
    if (!player || !prompt) return;

    // في مرحلة التخمين: نحدّث نفس الرسالة بمكانها (editMessageText) بدل إرسال رسائل متكررة
    if (game.status === 'guessing') {
      const targetMsgId = editMsgId || player.guessMsgId;
      if (targetMsgId) {
        const edited = await this.editMessageText(userId, targetMsgId, prompt.text, prompt.keyboard, 'MarkdownV2');
        if (edited?.ok || String(edited?.description || '').includes('not modified')) {
          player.guessMsgId = targetMsgId;
          this.wkGames.set(game.chatId, game);
          return;
        }
      }
      const sent = await this.sendMessage(userId, prompt.text, prompt.keyboard, 'MarkdownV2');
      if (sent?.result?.message_id) {
        player.guessMsgId = sent.result.message_id;
        this.wkGames.set(game.chatId, game);
      }
      return;
    }

    const answerIndex = player.answers.length;
    const sent = await this.sendMessage(userId, prompt.text, prompt.keyboard, 'MarkdownV2');
    // A fast plain-text answer may advance the game while Telegram is sending;
    // never let the older response overwrite the ID for the current question.
    if (sent?.ok && sent?.result?.message_id && game.status === 'answering' && player.answers.length === answerIndex) {
      player.answerPromptId = sent.result.message_id;
      this.wkGames.set(game.chatId, game);
    }
  }

  private recordWhoKnowsFinish(game: WK.WKGame) {
    if (game.rewarded || game.players.length < 2) return;
    game.rewarded = true;
    this.recordHeadToHead(game.players, game.winnerId, 'منو يعرف الثاني أكثر؟');

    const avgLevel =
      game.players.reduce((acc, p) => acc + Economy.levelFromXp(this.users.get(p.id)?.xp || 0), 0) / 2;

    for (const p of game.players) {
      const rec = this.ensureUser(p.id, p.name);
      const won = Boolean(game.winnerId && game.winnerId === p.id);
      rec.wkGames = (rec.wkGames || 0) + 1;
      rec.wkCorrect = (rec.wkCorrect || 0) + p.score;
      rec.points = (rec.points || 0) + p.score * 2 + (won ? 3 : 0);
      rec.onlineGames = (rec.onlineGames || 0) + 1;

      const perf = Math.min(1, Math.max(0.3, p.score / Math.max(1, game.questions.length)));
      if (won) {
        rec.wkWins = (rec.wkWins || 0) + 1;
        rec.onlineWins = (rec.onlineWins || 0) + 1;
        const money = Economy.moneyForWin({
          gameId: 'who_knows',
          performance: perf,
          level: Economy.levelFromXp(rec.xp || 0),
          opponentLevel: avgLevel,
          earnedToday: Economy.earnedToday(rec)
        });
        if (money > 0) {
          rec.money = Economy.roundMoney((rec.money || 0) + money);
          Economy.addEarned(rec, money);
        }
        rec.xp = (rec.xp || 0) + Economy.xpForResult('who_knows', true, perf);
      } else {
        rec.xp = (rec.xp || 0) + Economy.xpForResult('who_knows', false, perf);
      }
      this.users.set(rec.id, rec);
    }
  }

  private async startWhoKnowsGame(game: WK.WKGame): Promise<{ started: boolean; missingNames: string[] }> {
    const missing: string[] = [];
    for (const p of game.players) {
      if (p.dmReady) continue;
      const ok = await this.canReachPrivate(p.id);
      if (ok) p.dmReady = true;
      else missing.push(p.name);
    }
    if (missing.length) {
      return { started: false, missingNames: missing };
    }

    game.status = 'answering';
    game.updatedAt = Date.now();
    this.wkGames.set(game.chatId, game);
    await this.paintWKBoard(game);
    for (const p of game.players) {
      await this.sendWKCurrentPrompt(game, p.id);
    }
    return { started: true, missingNames: [] };
  }

  private async handleWhoKnowsPrivateReady(dmChatId: string, sender: TelegramUser | undefined, targetChatId: string) {
    if (!sender) return;
    this.trackUser(sender, true);
    const uid = String(sender.id);
    const game = this.wkGames.get(targetChatId);

    if (!game) {
      await this.sendMessage(dmChatId, '✅ تم فتح الخاص بنجاح! ارجع للقناة وانضم للتحدي.');
      return;
    }

    const player = game.players.find(p => p.id === uid);
    if (!player) {
      // إذا بعد اكو مقعد شاغر باللوبي، نضمّه مباشرة لراحته!
      if (game.status === 'lobby' && game.players.length < 2) {
        WK.wkJoin(game, uid, sender.first_name || 'لاعب');
        const joined = game.players.find(p => p.id === uid);
        if (joined) joined.dmReady = true;
        this.wkGames.set(game.chatId, game);
        await this.paintWKBoard(game);
        await this.sendMessage(dmChatId, '✅ انضميت للتحدي وتم تفعيل الخاص! بانتظار اكتمال اللاعب الثاني.');
        return;
      }
      await this.sendMessage(dmChatId, '✅ تم تفعيل الخاص بنجاح!');
      return;
    }

    player.dmReady = true;
    this.wkGames.set(game.chatId, game);

    if (game.status === 'lobby' && game.players.length === 2) {
      const res = await this.startWhoKnowsGame(game);
      if (!res.started) {
        await this.sendMessage(
          dmChatId,
          `✅ خاصك جاهز! بانتظار فتح الخاص من الطرف الثاني (${res.missingNames.join('، ')}).`
        );
      }
      return;
    }

    if (game.status === 'answering' || game.status === 'guessing') {
      await this.sendWKCurrentPrompt(game, uid);
      return;
    }

    await this.sendMessage(dmChatId, '✅ خاصك جاهز! بانتظار انضمام اللاعب الثاني وبدء التحدي.');
  }

  private async advanceWhoKnowsStep(game: WK.WKGame, userId: string, rawInput: string, editMsgId?: number) {
    if (game.status === 'answering') {
      const res = WK.wkSubmitSelfAnswer(game, userId, rawInput);
      if (!res.ok) return;
      // Invalidate before the first await so a second tap/reply cannot use the
      // previous prompt to submit an answer to the next question.
      const player = game.players.find(p => p.id === userId);
      if (player) delete player.answerPromptId;
      this.wkGames.set(game.chatId, game);
      await this.paintWKBoard(game);

      if (res.phaseComplete) {
        const partner = WK.wkPartner(game, userId);
        if (partner) {
          partner.guessMsgId = undefined;
          await this.sendWKCurrentPrompt(game, partner.id);
        }
        const me = game.players.find(p => p.id === userId);
        if (me) me.guessMsgId = undefined;
        await this.sendWKCurrentPrompt(game, userId);
        return;
      }

      if (res.playerDone) {
        await this.sendMessage(
          userId,
          '✅ تم تثبيت جميع إجاباتك السرية عند البوت 🔒\n⏳ بانتظار إكمال الطرف الثاني حتى تبدأ مرحلة التخمين!'
        );
        return;
      }

      await this.sendWKCurrentPrompt(game, userId);
      return;
    }

    if (game.status === 'guessing') {
      const player = game.players.find(p => p.id === userId);
      const res = WK.wkSubmitGuess(game, userId, rawInput);
      if (!res.ok) return;
      if (player && editMsgId) player.guessMsgId = editMsgId;
      this.wkGames.set(game.chatId, game);

      if (res.gameOver) {
        this.recordWhoKnowsFinish(game);
        await this.paintWKBoard(game);
        const privateReveal = await this.withBotFooter(WK.renderWKPrivateReveal(game), true);
        for (const p of game.players) {
          if (p.guessMsgId) {
            const edited = await this.editMessageText(p.id, p.guessMsgId, privateReveal, [], 'MarkdownV2');
            if (edited?.ok || String(edited?.description || '').includes('not modified')) continue;
          }
          await this.sendMessage(p.id, privateReveal, [], 'MarkdownV2');
        }
        return;
      }

      await this.paintWKBoard(game);
      if (res.playerDone) {
        const waitText =
          `✅ *أنهيت تخمين جميع البطاقات\\!*\n` +
          `⏳ _بانتظار انتهاء الطرف الثاني حتى توصلكم بطاقات الكشف هنا بالخاص_ 🃏`;
        const targetId = editMsgId || player?.guessMsgId;
        if (targetId) {
          const edited = await this.editMessageText(userId, targetId, waitText, [], 'MarkdownV2');
          if (edited?.ok || String(edited?.description || '').includes('not modified')) return;
        }
        const sent = await this.sendMessage(userId, waitText, [], 'MarkdownV2');
        if (player && sent?.result?.message_id) {
          player.guessMsgId = sent.result.message_id;
          this.wkGames.set(game.chatId, game);
        }
        return;
      }

      await this.sendWKCurrentPrompt(game, userId, editMsgId || player?.guessMsgId);
    }
  }

  /** Route a reply only to the question it actually answers, never another service. */
  private async tryHandleWhoKnowsPromptReply(sender: TelegramUser, text: string, replied: TelegramMessage): Promise<boolean> {
    const uid = String(sender.id);
    const active = Array.from(this.wkGames.values()).filter(game =>
      (game.status === 'answering' || game.status === 'guessing') &&
      game.players.some(player => player.id === uid &&
        (game.status === 'answering' ? player.answers.length : player.guesses.length) < game.questions.length)
    );
    if (!active.length) return false;

    // A tracked message ID identifies the game even if another game happens
    // to have the same question and index.
    const exactMatches = active.filter(game => {
      const player = game.players.find(p => p.id === uid)!;
      return (game.status === 'guessing' ? player.guessMsgId : player.answerPromptId) === replied.message_id;
    });
    if (exactMatches.length === 1) {
      const game = exactMatches[0];
      await this.advanceWhoKnowsStep(game, uid, text, game.status === 'guessing' ? replied.message_id : undefined);
      return true;
    }
    if (exactMatches.length > 1) {
      await this.sendMessage(uid, 'ما گدرت أحدد اللعبة. اكتب الجواب برسالة عادية حتى ينحسب باللعبة النشطة.');
      return true;
    }

    // Existing games may have been sent before answerPromptId existed, or the
    // player may have reopened the same question. Verify the bot and the exact
    // current question plus index before accepting that legacy prompt.
    const replyText = replied.text || '';
    const looksLikeQuestion = Boolean(replied.from?.is_bot && replyText.includes('منو يعرف الثاني أكثر؟') && replyText.includes('السؤال '));
    if (looksLikeQuestion && !this.botInfo?.id) await this.ensureBotInfo();
    const isOurQuestion = looksLikeQuestion && Boolean(this.botInfo?.id) && String(replied.from?.id) === String(this.botInfo.id);
    const matches = active.filter(game => {
      if (game.status !== 'answering') return false;
      const player = game.players.find(p => p.id === uid)!;
      const index = player.answers.length;
      const question = game.questions[index];
      return isOurQuestion && Boolean(question) &&
        replyText.includes(`السؤال ${index + 1} من ${game.questions.length}`) && replyText.includes(question.askSelf);
    });
    if (matches.length === 1) {
      await this.advanceWhoKnowsStep(matches[0], uid, text,
        matches[0].status === 'guessing' ? replied.message_id : undefined);
      return true;
    }
    if (matches.length > 1) {
      await this.sendMessage(uid, 'عندك أكثر من لعبة بنفس السؤال. اكتب الجواب برسالة عادية حتى تنحسب باللعبة النشطة.');
      return true;
    }
    if (isOurQuestion) {
      // Do not accidentally forward a private answer to the owner's inbox.
      await this.sendMessage(uid, 'هذا سؤال سابق، رد على السؤال الحالي أو اكتب جوابك برسالة جديدة.');
      return true;
    }
    return false;
  }

  private async tryHandleWhoKnowsText(sender: TelegramUser, text: string): Promise<boolean> {
    const uid = String(sender.id);
    const game = this.findActiveWKForUser(uid);
    if (!game) return false;
    await this.advanceWhoKnowsStep(game, uid, text);
    return true;
  }

  private inlineSessionChatId(prefix: string, inlineMessageId: string): string {
    let hash = 14695981039346656037n;
    for (let i = 0; i < inlineMessageId.length; i++) {
      hash ^= BigInt(inlineMessageId.charCodeAt(i));
      hash = BigInt.asUintN(64, hash * 1099511628211n);
    }
    return `${prefix}_i_${hash.toString(36)}`;
  }

  private inlineWKChatId(inlineMessageId: string): string {
    return this.inlineSessionChatId('wk', inlineMessageId);
  }

  private async handleWhoKnowsCb(cb: TelegramCallbackQuery, data: string) {
    const uid = String(cb.from.id);
    const uname = cb.from.first_name || 'لاعب';

    // أزرار الإجابة/التخمين بالخاص: wkp:a:<chatId>:<qIdx>:<sIdx> أو wkp:g:<chatId>:<qIdx>:<tag>
    if (data.startsWith('wkp:')) {
      const parts = data.split(':');
      const mode = parts[1];
      const gChatId = parts[2] || '';
      const qIdx = parseInt(parts[3] || '0', 10);
      const token = parts[4] || '';
      const game = this.wkGames.get(gChatId);
      if (!game) {
        await this.answerCallbackQuery(cb.id, 'انتهت هذه الجولة', true);
        return;
      }
      const player = game.players.find(p => p.id === uid);
      const other = WK.wkPartner(game, uid);
      if (!player || !other) {
        await this.answerCallbackQuery(cb.id, 'غير مشارك في هذه الجولة', true);
        return;
      }

      if (mode === 'g') {
        if (game.status !== 'guessing' || player.guesses.length !== qIdx) {
          await this.answerCallbackQuery(cb.id, 'تم تخمين هذه البطاقة مسبقاً ✅');
          return;
        }
        const sets = WK.ensureChoiceSets(game, player);
        const cIdx = parseInt(token, 10);
        const chosen = !Number.isNaN(cIdx) ? sets[qIdx]?.[cIdx] || '' : '';
        if (!chosen) {
          await this.answerCallbackQuery(cb.id, '');
          return;
        }
        await this.answerCallbackQuery(cb.id, `🃏 اخترت: ${chosen}`);
        await this.advanceWhoKnowsStep(game, uid, chosen, cb.message?.message_id);
        return;
      }
      return;
    }

    // أزرار اللوحة: استخدم chat_id من الزر أو الرسالة. زر inline القديم (wkj:auto)
    // لا يحمل chat_id؛ نربطه بمعرّف ثابت للرسالة حتى لا تظهر «لوحة قديمة» عند أول انضمام.
    const target = data.slice(data.indexOf(':') + 1);
    const storedInlineGame = cb.inline_message_id
      ? Array.from(this.wkGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const payloadChatId = /^-?\d{4,}$/.test(target) ? target : '';
    const gChatId = payloadChatId || String(cb.message?.chat.id || '') || storedInlineGame?.chatId ||
      (target.startsWith('wk_i_') ? target : '') ||
      (cb.inline_message_id && target === 'auto' ? this.inlineWKChatId(cb.inline_message_id) : '');
    let game = this.wkGames.get(gChatId);

    if (!game) {
      if (!gChatId || (!data.startsWith('wkj:') && !payloadChatId)) {
        await this.answerCallbackQuery(cb.id, 'ما لگيت جلسة اللعبة؛ اضغط «انضم» من لوحة اللعبة حتى نفتح جلسة جديدة.', true);
        return;
      }
      game = WK.createWKGame(gChatId, cb.message?.chat.title || 'المحادثة');
      if (cb.message?.message_id) game.messageId = cb.message.message_id;
      if (cb.inline_message_id) game.inlineMessageId = cb.inline_message_id;
      this.wkGames.set(gChatId, game);
    }

    if (cb.inline_message_id && !game.inlineMessageId) {
      game.inlineMessageId = cb.inline_message_id;
    }

    if (data.startsWith('wkj:')) {
      const r = WK.wkJoin(game, uid, uname);
      this.wkGames.set(gChatId, game);
      await this.answerCallbackQuery(cb.id, r.msg, !r.ok);
      if (r.ok) await this.paintWKBoard(game);
      return;
    }

    if (data.startsWith('wks:')) {
      if (game.status !== 'lobby') {
        await this.answerCallbackQuery(cb.id, 'التحدي جارٍ بالفعل');
        return;
      }
      if (game.players.length < 2) {
        await this.answerCallbackQuery(cb.id, 'يجب انضمام لاعبين اثنين أولاً', true);
        return;
      }
      const res = await this.startWhoKnowsGame(game);
      if (!res.started) {
        await this.paintWKBoard(
          game,
          `يجب على (${res.missingNames.join('، ')}) الضغط على «افتح الخاص مع البوت» أولاً`
        );
        await this.answerCallbackQuery(
          cb.id,
          `لازم ${res.missingNames.join(' و ')} يفتحون الخاص مع البوت أولاً 💬`,
          true
        );
        return;
      }
      await this.answerCallbackQuery(cb.id, '🚀 بدأ التحدي! تفقدوا الخاص الآن 💬');
      return;
    }

    if (data.startsWith('wkn:')) {
      const fresh = WK.createWKGame(game.chatId, game.chatTitle || 'المحادثة');
      WK.wkJoin(fresh, uid, uname);
      fresh.inlineMessageId = game.inlineMessageId;
      this.wkGames.set(game.chatId, fresh);
      if (game.inlineMessageId && !game.messageId && game.chatId.startsWith('wk_i_')) {
        await this.paintWKBoard(fresh);
      } else {
        const botUser = await this.getBotUsername();
        const sent = game.chatId
          ? await this.sendMessage(
              game.chatId,
              await this.withBotFooter(WK.renderWKBoard(fresh), true),
              withReplay(WK.wkBoardKeyboard(fresh, botUser), 'wk', fresh.status === 'game_over'),
              'MarkdownV2'
            )
          : null;
        if (sent?.ok && sent.result?.message_id) {
          fresh.messageId = sent.result.message_id;
          this.wkGames.set(game.chatId, fresh);
        } else {
          fresh.messageId = game.messageId;
          this.wkGames.set(game.chatId, fresh);
          await this.paintWKBoard(fresh);
        }
      }
      await this.answerCallbackQuery(cb.id, '🔄 تحدٍّ جديد — بانتظار اللاعب الثاني!');
      return;
    }
  }

  // ---------------------------------------------------------------------
  // ✊✋✌️ حجرة ورقة مقص
  // ---------------------------------------------------------------------

  /** تحديث رسالة لوحة RPS بالقناة */
  private async paintRPSBoard(game: RPS.RPSGame) {
    this.rememberInlineGame(game, `rps ${game.totalRounds}`);
    const text = await this.withBotFooter(RPS.renderGame(game), true);
    const keyboard = withReplay(RPS.boardKeyboard(game), `rps ${game.totalRounds}`, game.status === 'game_over');
    if (game.privateMatch) {
      for (const player of game.players.filter(entry => !entry.isBot)) {
        const dmChatId = player.dmChatId || player.id;
        if (player.dmMessageId) {
          const edited = await this.editMessageText(dmChatId, player.dmMessageId, text, keyboard, 'MarkdownV2');
          if (edited?.ok || String(edited?.description || '').includes('not modified')) continue;
        }
        const sent = await this.sendMessage(dmChatId, text, keyboard, 'MarkdownV2');
        if (sent?.result?.message_id) player.dmMessageId = sent.result.message_id;
      }
      this.rpsGames.set(game.chatId, game);
      return;
    }
    if (game.messageId) {
      await this.editMessageText(game.chatId, game.messageId, text, keyboard, 'MarkdownV2');
    } else if (game.inlineMessageId) {
      await this.editInlineMessageText(game.inlineMessageId, text, keyboard, 'MarkdownV2');
    } else {
      const sent = await this.sendMessage(game.chatId, text, keyboard, 'MarkdownV2');
      const msgId = sent?.result?.message_id;
      if (msgId) game.messageId = msgId;
      this.rpsGames.set(game.chatId, game);
    }
  }

  /** أزرار لوحة حجرة ورقة مقص (انضم/ابدأ/حركة/جديدة) */
  private async handleRPSBoard(cb: TelegramCallbackQuery, body: string) {
    const parts = body.split(':');
    const action = parts[0];
    const lastPart = parts[parts.length - 1] || '';
    const target = lastPart === action ? '' : lastPart;
    const storedInline = cb.inline_message_id
      ? Array.from(this.rpsGames.values()).find(g => g.inlineMessageId === cb.inline_message_id)
      : undefined;
    const chatId = (target && target !== 'auto' && !inlinePublisherId(target) && !['5', '10', '15'].includes(target) ? target : '') ||
      String(cb.message?.chat.id || '') || storedInline?.chatId ||
      (cb.inline_message_id ? this.inlineSessionChatId('rps', cb.inline_message_id) : '');
    let game = this.rpsGames.get(chatId);
    const userId = String(cb.from.id);
    const userName = cb.from.first_name || 'لاعب';

    if (!game && (action === 'join' || action === 'start') && chatId) {
      const requestedRounds = parseInt(parts.find(x => ['5', '10', '15'].includes(x)) || '5', 10);
      game = RPS.createGame(chatId, cb.message?.chat.title || 'محادثة خاصة', requestedRounds, inlinePublisherId(target) || UNKNOWN_GAME_PUBLISHER);
      if (cb.message?.message_id && cb.message.chat.type !== 'private') game.messageId = cb.message.message_id;
      if (cb.inline_message_id) game.inlineMessageId = cb.inline_message_id;
      if (action === 'start') RPS.join(game, userId, userName);
      this.rpsGames.set(chatId, game);
    }
    if (!game) {
      await this.answerCallbackQuery(cb.id, 'ما لگيت جلسة المباراة؛ اضغط «انضم» من اللوحة حتى نفتحها من جديد.', true);
      return;
    }
    if (cb.inline_message_id && !game.inlineMessageId) game.inlineMessageId = cb.inline_message_id;
    if (cb.message?.message_id && cb.message.chat.type !== 'private' && !game.messageId) game.messageId = cb.message.message_id;

    if (action === 'join') {
      const before = game.players.length;
      const next = RPS.join(game, userId, userName);
      this.rpsGames.set(chatId, next);
      if (next.players.length === before) {
        await this.answerCallbackQuery(cb.id, 'ما گدرت تنضم (اللعبة فل أو بدأت)', true);
      } else {
        await this.answerCallbackQuery(cb.id, '✅ انضميت!');
      }
      await this.paintRPSBoard(next);
      return;
    }

    if (action === 'start') {
      if (game.status !== 'lobby') {
        await this.answerCallbackQuery(cb.id, 'المباراة شغّالة بالفعل', true);
        return;
      }
      const allowed = await this.canHostStartGame(cb, chatId, game.createdBy);
      if (!allowed.ok) {
        await this.answerCallbackQuery(cb.id, allowed.msg, true);
        return;
      }
      if (game.players.length < 2) {
        await this.answerCallbackQuery(cb.id, 'يحتاج لاعبين اثنين', true);
        return;
      }
      const started = RPS.start(game);
      this.rpsGames.set(chatId, started);
      await this.answerCallbackQuery(cb.id, '🚀 بدت المباراة!');
      await this.paintRPSBoard(started);
      return;
    }

    if (action === 'pick') {
      // نرسل أزرار الحركة بالخاص للاعب
      const player = game.players.find(p => p.id === userId);
      if (!player) {
        await this.answerCallbackQuery(cb.id, 'إنت مو منضم للمباراة', true);
        return;
      }
      await this.sendMessage(userId, '✊✋✌️ اختر حركتك:', RPS.moveKeyboard(chatId));
      await this.answerCallbackQuery(cb.id, '📩 شيك الخاص');
      return;
    }

    if (action === 'again') {
      if (game.privateMatch) {
        if (game.status !== 'game_over') {
          await this.answerCallbackQuery(cb.id, 'المباراة الجديدة بدأت بالفعل.', true);
          return;
        }
        const fresh = RPS.createGame(chatId, game.chatTitle, game.totalRounds);
        fresh.privateMatch = true;
        fresh.players = game.players.filter(player => !player.isBot).map(player => ({
          id: player.id, name: player.name, score: 0, dmChatId: player.dmChatId || player.id
        }));
        const started = RPS.start(fresh);
        this.rpsGames.set(chatId, started);
        await this.answerCallbackQuery(cb.id, '🔄 بدأت مباراة جديدة بينكما.');
        await this.paintRPSBoard(started);
        return;
      }
      const allowed = await this.canHostStartGame(cb, chatId, game.createdBy);
      if (!allowed.ok) {
        await this.answerCallbackQuery(cb.id, '🔄 بس ناشر المباراة يقدر يفتح مباراة جديدة', true);
        return;
      }
      const human = game.players.find(p => !p.isBot);
      const oldMessageId = game.messageId;
      const fresh = game.botOpponent && human
        ? RPS.createBotGame(chatId, game.chatTitle, game.totalRounds, human.id, human.name)
        : RPS.createGame(chatId, game.chatTitle, game.totalRounds, game.createdBy || userId);
      if (game.inlineMessageId) {
        fresh.inlineMessageId = game.inlineMessageId;
        fresh.messageId = oldMessageId;
        this.rpsGames.set(chatId, fresh);
        await this.answerCallbackQuery(cb.id, '🔄 مباراة جديدة');
        await this.paintRPSBoard(fresh);
        return;
      }
      const sent = await this.sendMessage(
        chatId,
        await this.withBotFooter(RPS.renderGame(fresh), true),
        withReplay(RPS.boardKeyboard(fresh), `rps ${fresh.totalRounds}`, fresh.status === 'game_over'),
        'MarkdownV2'
      );
      if (sent?.ok && sent.result?.message_id) {
        fresh.messageId = Number(sent.result.message_id);
        this.rpsGames.set(chatId, fresh);
        await this.retireFinishedBoard(chatId, oldMessageId);
      } else {
        fresh.messageId = oldMessageId;
        this.rpsGames.set(chatId, fresh);
        await this.paintRPSBoard(fresh);
      }
      await this.answerCallbackQuery(cb.id, '🔄 مباراة جديدة');
      return;
    }

    await this.answerCallbackQuery(cb.id, '');
  }

  /** اختيار حجرة/ورقة/مقص مباشرة من أزرار لوحة القناة (بلا رسالة خاصة) */
  private async handleRPSMove(cb: TelegramCallbackQuery, body: string) {
    const parts = body.split(':');
    const move = parts[0] as RPS.RPSMove;
    const chatId = parts.slice(1).join(':');
    const game = this.rpsGames.get(chatId);
    const userId = String(cb.from.id);

    if (!game || game.status !== 'playing') {
      await this.answerCallbackQuery(cb.id, 'المباراة مو شغّالة', true);
      return;
    }

    const player = game.players.find(p => p.id === userId);
    if (!player) {
      await this.answerCallbackQuery(cb.id, 'إنت مو منضم للمباراة', true);
      return;
    }

    // اللاعب مختار بالفعل هالجولة؟ نمنع التبديل بعد الكشف اللحظي
    if (player.move) {
      await this.answerCallbackQuery(cb.id, `✅ اخترت ${RPS.MOVE_LABEL[player.move]} — انتظر الخصم`, true);
      return;
    }

    let next = RPS.setMove(game, userId, move);
    let reveal = false;
    if (game.botOpponent) {
      const bot = next.players.find(p => p.isBot);
      if (bot) next = RPS.setMove(next, bot.id, RPS.randomMove());
    }
    if (RPS.allMoved(next)) {
      next = RPS.resolveRound(next);
      reveal = true;
    }
    this.rpsGames.set(chatId, next);
    if (reveal && next.status === 'game_over' && !next.botOpponent) this.recordHeadToHead(next.players, next.winnerId, 'حجرة ورقة مقص');

    // التوست يطلع للضاغط بس — الحركة تبقى سرية لحد ما يختار الثاني
    await this.answerCallbackQuery(cb.id, `✅ اخترت ${RPS.MOVE_LABEL[move]}`);
    // حدّث لوحة القناة: يبين من اختار (بدون كشف حركته) أو تكشف نتيجة الجولة
    await this.paintRPSBoard(next);

    // خلصت المباراة؟ نوزع الجوائز
    if (reveal && next.status === 'game_over') {
      await this.awardRPS(next);
    }
  }

  /** توزيع الفلوس/XP والإحصائيات على لاعبي حجرة ورقة مقص */
  private async awardRPS(game: RPS.RPSGame) {
    // مباريات البوت للتسلية فقط؛ لا تمنح XP أو نقاطاً أو أموالاً ولا تغيّر سجل اللاعب.
    if (game.botOpponent) return;
    const winner = game.players.find(p => p.id === game.winnerId && !p.isBot);
    for (const p of game.players) {
      if (p.isBot) continue;
      const rec = this.ensureUser(p.id, p.name);
      const won = p.id === game.winnerId;
      rec.rpsGames = (rec.rpsGames || 0) + 1;
      if (won) rec.rpsWins = (rec.rpsWins || 0) + 1;
      rec.points = (rec.points || 0) + (won ? 2 : 0);
      rec.onlineGames = (rec.onlineGames || 0) + 1;
      if (won) rec.onlineWins = (rec.onlineWins || 0) + 1;

      const xp = Economy.xpForResult('rps', won, 1);
      rec.xp = (rec.xp || 0) + xp;
      if (won) {
        // فلوس RPS ضئيلة جداً وبس ضمن سقف يومي صغير خاص فيها
        const today = Economy.earnedToday(rec);
        const room = Math.max(0, Economy.RPS_DAILY_CAP - today);
        const gain = Math.min(Economy.RPS_REWARD, room);
        if (gain > 0) {
          rec.money = Economy.roundMoney((rec.money || 0) + gain);
          Economy.addEarned(rec, gain);
        }
      }
      this.users.set(rec.id, rec);
    }

    if (winner) {
      const rec = this.users.get(winner.id);
      const capped = Boolean(rec) && Economy.earnedToday(rec!) >= Economy.RPS_DAILY_CAP;
      const moneyLine = capped
        ? `🔒 وصلت السقف اليومي لفلوس حجرة ورقة`
        : `+${Economy.formatMoney(Economy.RPS_REWARD)} 💵`;
      await this.sendMessage(
        winner.id,
        `🏆 *فزت بمباراة حجرة ورقة مقص!*\n${moneyLine}\n+${Economy.xpForResult('rps', true, 1)} XP`
      );
    }
    const loser = game.players.find(p => !p.isBot && p.id !== game.winnerId);
    if (loser) {
      await this.sendMessage(
        loser.id,
        `😅 *خسرت مباراة حجرة ورقة مقص.*\n+${Economy.xpForResult('rps', false, 1)} XP\nجرّب مرة ثانية!`
      );
    }
  }

  /** true/false are confirmed Telegram results; null means verification failed. */
  private async hasRequiredChannelMembership(userId: string, forceRefresh = false): Promise<boolean | null> {
    const cached = this.channelSubscriptionCache.get(userId);
    const cacheTtl = cached?.isMember ? 15_000 : 5_000;
    if (!forceRefresh && cached && Date.now() - cached.checkedAt < cacheTtl) return cached.isMember;
    const numericUserId = Number(userId);
    if (!this.token || !Number.isSafeInteger(numericUserId) || numericUserId <= 0) return null;

    // A slower earlier request must never overwrite a newer forced check.
    const attempt = {};
    this.channelSubscriptionChecks.set(userId, attempt);
    const isLatest = () => this.channelSubscriptionChecks.get(userId) === attempt;
    try {
      const response = await fetch(`https://api.telegram.org/bot${this.token}/getChatMember`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: REQUIRED_SUBSCRIPTION_CHANNEL, user_id: numericUserId }),
        signal: AbortSignal.timeout(8_000)
      });
      const data: any = await response.json();
      if (!response.ok || data?.ok !== true) {
        if (isLatest()) this.channelSubscriptionCache.delete(userId);
        // Log only numeric codes, never a token-bearing URL or untrusted description.
        console.warn('REQUIRED_CHANNEL_CHECK_FAILED', JSON.stringify({ http: response.status, telegramCode: Number.isInteger(data?.error_code) ? data.error_code : null }));
        return null;
      }
      const status = data.result?.status;
      let member: boolean;
      if (['creator', 'administrator', 'member'].includes(status)) member = true;
      else if (['left', 'kicked'].includes(status)) member = false;
      else if (status === 'restricted' && typeof data.result?.is_member === 'boolean') member = data.result.is_member;
      else {
        if (isLatest()) this.channelSubscriptionCache.delete(userId);
        console.warn('REQUIRED_CHANNEL_CHECK_INVALID_RESPONSE');
        return null;
      }
      if (isLatest()) this.channelSubscriptionCache.set(userId, { isMember: member, checkedAt: Date.now() });
      return member;
    } catch {
      if (isLatest()) this.channelSubscriptionCache.delete(userId);
      console.warn('REQUIRED_CHANNEL_CHECK_UNAVAILABLE');
      return null;
    } finally {
      if (isLatest()) this.channelSubscriptionChecks.delete(userId);
    }
  }

  private async sendSubscriptionCheckUnavailable(chatId: string) {
    await this.sendMessage(chatId, 'ما گدرت أتحقق من اشتراكك هسه. جرّب مرة ثانية بعد شوي.', [
      [{ text: 'تحقّق وابدأ', callback_data: 'sub:check' }]
    ]);
  }

  private async sendSubscriptionPrompt(chatId: string) {
    const text =
      '🔒 *الاشتراك مطلوب لتشغيل البوت*\n' +
      'اشترك بقناة @pleasegodimtired، وبعدها اضغط «تحقّق وابدأ».\n\n' +
      'إذا أنت مشترك وما تم التحقق، لازم يكون البوت مشرفاً بالقناة حتى يگدر يتأكد من الاشتراك.';
    await this.sendMessage(chatId, text, [
      [{ text: '📣 اشترك بالقناة', url: REQUIRED_SUBSCRIPTION_URL }],
      [{ text: '✅ تحقّق وابدأ', callback_data: 'sub:check' }]
    ]);
  }

  private async handleSubscriptionCheck(cb: TelegramCallbackQuery) {
    const userId = String(cb.from.id);
    if (!this.isOwner(cb.from.id)) {
      const member = await this.hasRequiredChannelMembership(userId, true);
      if (member === null) {
        await this.answerCallbackQuery(cb.id, 'ما گدرت أتحقق من اشتراكك هسه. جرّب مرة ثانية بعد شوي.', true);
        return;
      }
      if (!member) {
        await this.answerCallbackQuery(cb.id, 'ما ظهرلي اشتراكك بعد؛ اشترك بالقناة وبعدين أعد التحقق.', true);
        return;
      }
    }

    await this.answerCallbackQuery(cb.id, '✅ تم التحقق من اشتراكك.');
    const privateChatId = cb.message?.chat.type === 'private' ? String(cb.message.chat.id) : '';
    if (!privateChatId) {
      await this.sendMessage(userId, '✅ اشتراكك مؤكد. افتح محادثة البوت واضغط /start حتى تبدأ.');
      return;
    }

    this.trackUser(cb.from, true);
    await this.sendPrivateWelcome(privateChatId, cb.from.first_name || 'لاعب');
    if (this.isOwner(cb.from.id)) await this.sendAdminPanel(privateChatId);
  }

  /**
   * Private /start welcome, with a button that lets the user pick a channel to play in.
   */
  private async sendPrivateWelcome(chatId: string, userName: string) {
    // بالخاص: نعرض للاعب حالته (مستواه + فلوسه + تعليق قصير) تحت عنوان الألعاب
    const rec = this.users.get(String(chatId));
    const view = await this.buildGamesMenu('main', rec);
    const welcome = `👋 *أهلاً بك*\n${this.quoteRow('', userName)}\n\n${view.text}`;
    await this.sendMessage(
      chatId,
      GG.toV2(await this.withBotFooter(welcome, true)),
      view.keyboard,
      'MarkdownV2'
    );
    await this.clearReplyKeyboard(chatId);
  }

  /**
   * يشيل أي كيبورد سفلي قديم (مثل زر «🎮 الألعاب» اللي كان موجود).
   * تيليكرام يحتفظ بالكيبورد الأخير إلا إذا انبعثله remove_keyboard —
   * فنسوي رسالة صامتة ونمسحها فوراً.
   */
  private async clearReplyKeyboard(chatId: string) {
    const res = await this.sendMessageRaw(chatId, '✂️', { remove_keyboard: true });
    const messageId = res?.result?.message_id;
    if (messageId) await this.deleteMessage(chatId, messageId);
  }

  /**
   * The user picked a channel from the "share game to channel" button.
   */
  private async handleChatShared(message: TelegramMessage) {
    const shared = message.chat_shared!;
    const channelId = String(shared.chat_id);
    const title = shared.title || 'القناة';
    const byUser = message.from ? String(message.from.id) : '';

    // شنو اللعبة اللي اختارها المستخدم؟
    const pending = byUser ? this.pendingChannelGame.get(byUser) : undefined;
    if (byUser) this.pendingChannelGame.delete(byUser);
    // نتجاهل الاختيار القديم (أكثر من 15 دقيقة) ولا نحوّل غيابه إلى Codenames افتراضياً.
    const fresh = pending && Date.now() - pending.at < 15 * 60 * 1000 ? pending : undefined;

    if (!byUser) return;
    if (!fresh || (fresh.gameId !== 'rps' && fresh.gameId !== 'codenames')) {
      await this.sendMessage(
        byUser,
        '⚠️ ماكو اختيار لعبة صالح مرتبط بهالطلب، لذلك ما نشرت أي لعبة. ارجع اختار اللعبة المطلوبة من القائمة وحاول من جديد.'
      );
      await this.clearReplyKeyboard(byUser);
      return;
    }

    const res = await this.deployGameToChannel(channelId, title, message.from?.id, fresh.gameId, fresh.rounds);
    await this.sendMessage(byUser, res.text);

    // خلص اختيار القناة → نشيل الكيبورد السفلي (يرجع من مربع «📣 نزّل لعبة بقناتك»)
    await this.clearReplyKeyboard(byUser);
  }

  /**
   * يرسل مربع التلميح فقط بعد أن يطلبه الجاسوس من لوحة المباراة؛ لا توجد رسائل دور تلقائية.
   */
  private async promptSpymasterForClue(game: CodenamesGame): Promise<'sent' | 'already' | 'unavailable'> {
    if (game.status !== 'spymaster_turn') return 'unavailable';
    const spy = game.players.find(p => p.team === game.currentTurn && p.role === 'spymaster');
    if (!spy) return 'unavailable';

    const promptKey = `${game.id}:${game.currentTurn}:${game.turnDeadline || game.updatedAt}`;
    if (game.lastPrivatePromptKey === promptKey || this.codenamesPromptInFlight.has(promptKey)) return 'already';

    this.codenamesPromptInFlight.add(promptKey);
    const teamName = game.currentTurn === 'blue' ? 'الأزرق 🔵' : 'الأحمر 🔴';
    try {
      if (!(await this.canReachPrivate(String(spy.id)))) return 'unavailable';
      const res = await this.sendMessageRaw(
        String(spy.id),
        `🎯 *دورك يا جاسوس الفريق ${teamName}*\n` +
          `━━━━━━━━━━━━━━━━━━━\n` +
          `✍️ اكتب كلمة تلميح واحدة فقط، ثم اختار عدد الكلمات المقصودة.\n` +
          `🎨 خريطتك السرية متاحة من زر «بطاقاتي الملوّنة» بلوحة المباراة.`,
        { force_reply: true, selective: true, input_field_placeholder: 'اكتب كلمة التلميح (كلمة واحدة)' }
      );
      if (!res?.ok) return 'unavailable';
      game.lastPrivatePromptKey = promptKey;
      this.games.set(String(game.id), game);
      this.awaitingClueWord.set(String(spy.id), String(game.id));
      return 'sent';
    } finally {
      this.codenamesPromptInFlight.delete(promptKey);
    }
  }

  /**
   * Spymaster typed the clue word privately (no command). Show the number chooser next.
   */
  private async handleClueWordInput(gameChatId: string, sender: TelegramUser, rawWord: string) {
    const userId = String(sender.id);
    const word = rawWord.trim();
    const game = this.games.get(gameChatId);

    if (!game) {
      this.awaitingClueWord.delete(userId);
      await this.sendMessage(userId, '⚠️ ما لقيت اللعبة، جرّب من جديد.');
      return;
    }

    const player = game.players.find(p => String(p.id) === userId);
    if (!player || player.role !== 'spymaster') {
      this.awaitingClueWord.delete(userId);
      await this.sendMessage(userId, '⚠️ إنت مو جاسوس بهذي اللعبة.');
      return;
    }
    if (player.team !== game.currentTurn) {
      this.awaitingClueWord.delete(userId);
      await this.sendMessage(userId, '⏳ هسه دور جاسوس الفريق الثاني.');
      return;
    }

    if (game.status !== 'spymaster_turn') {
      this.awaitingClueWord.delete(userId);
      await this.sendMessage(userId, '⏳ ما حان دورك حالياً.');
      return;
    }

    if (word.includes(' ')) {
      await this.sendMessage(userId, '❌ التلميح لازم يكون *كلمة وحدة* بلا مسافات. اكتبها مره ثانية 👇');
      return;
    }

    const cardMatch = game.cards.find(c => !c.revealed && c.word.toLowerCase() === word.toLowerCase());
    if (cardMatch) {
      await this.sendMessage(userId, '🚫 هاي الكلمة موجودة على اللوحة! اختار كلمة تلميح ثانية 👇');
      return;
    }

    // Word accepted: stop expecting free text and ask for the number
    this.awaitingClueWord.delete(userId);
    this.pendingClueWord.set(userId, { chatId: gameChatId, word });

    await this.sendMessage(
      userId,
      `✅ *تلميحك:* «${this.mdSafe(word)}»\n` +
        `━━━━━━━━━━━━━━━━━━━\n` +
        `🔢 كم كلمة من كلمات فريقك تربطهن بهذا التلميح؟\n` +
        `خلي الرقم متساوي لعدد الكلمات اللي قصدتها.\n\n` +
        `👇 اختار الرقم:`,
      [
        [
          { text: '1', callback_data: 'setclue:1' },
          { text: '2', callback_data: 'setclue:2' },
          { text: '3', callback_data: 'setclue:3' }
        ],
        [
          { text: '4', callback_data: 'setclue:4' },
          { text: '5', callback_data: 'setclue:5' },
          { text: '6', callback_data: 'setclue:6' }
        ],
        [
          { text: '7', callback_data: 'setclue:7' },
          { text: '8', callback_data: 'setclue:8' },
          { text: '9', callback_data: 'setclue:9' }
        ],
        [
          { text: '❌ إلغاء', callback_data: 'setclue_cancel' }
        ]
      ]
    );
  }

  /**
   * Spymaster pressed a number for their private clue: publish it to the game chat.
   */
  private async handleClueNumberChoice(cb: TelegramCallbackQuery, count: number) {
    const userId = String(cb.from.id);
    const userName = cb.from.first_name + (cb.from.last_name ? ` ${cb.from.last_name}` : '');
    const pending = this.pendingClueWord.get(userId);

    if (!pending) {
      await this.answerCallbackQuery(cb.id, 'انتهت صلاحية التلميح، اكتب الكلمة من جديد.', true);
      return;
    }

    const game = this.games.get(pending.chatId);
    if (!game || game.status !== 'spymaster_turn') {
      this.pendingClueWord.delete(userId);
      await this.answerCallbackQuery(cb.id, 'ما عاد دورك، اللعبة تقدمت.', true);
      return;
    }
    const player = game.players.find(p => String(p.id) === userId);
    if (!player || player.role !== 'spymaster' || player.team !== game.currentTurn) {
      this.pendingClueWord.delete(userId);
      await this.answerCallbackQuery(cb.id, '⛔ هذا التلميح مو إلك — انتظر دور فريقك.', true);
      return;
    }

    const result = CodenamesEngine.giveClue(game, pending.word, count, userName);
    if (!result.success) {
      this.pendingClueWord.delete(userId);
      await this.answerCallbackQuery(cb.id, '❌ ' + result.message, true);
      await this.sendMessage(userId, `❌ ${result.message}\nاكتب كلمة تلميح ثانية 👇`);
      this.awaitingClueWord.set(userId, pending.chatId);
      return;
    }

    this.pendingClueWord.delete(userId);
    this.games.set(pending.chatId, result.game);

    await this.answerCallbackQuery(cb.id, `تم ✅ التلميح: ${count}`);

    // Turn the DM chooser into a confirmation
    if (cb.message?.message_id) {
      await this.editMessageText(
        userId,
        cb.message.message_id,
        `✅ تم إرسال تلميحك: *${this.mdSafe(pending.word)}* (${count})\nبالتوفيق 🤞`
      );
    }

    // Publish to the game chat (single board message)
    const teamName = result.game.currentTurn === 'blue' ? 'الأزرق 🔵' : 'الأحمر 🔴';
    await this.updateTelegramGameBoard(
      pending.chatId,
      result.game,
      game.messageId,
      `${CodenamesEngine.nameTag(userName)} (${teamName}) قال: «${this.mdSafe(pending.word)}» × ${count}`
    );
  }

  /**
   * Update or Edit existing Telegram Game Board message.
   * Single-message mode: we always try to EDIT the same board message.
   * A new message is only sent if the old one was deleted from the chat.
   */
  private async updateTelegramGameBoard(chatId: string, game: CodenamesGame, messageId?: number, lastEvent?: string) {
    const msgId = messageId || game.messageId;
    if (lastEvent) game.lastEvent = lastEvent;
    this.games.set(chatId, game);
    this.scheduleLocalQuizTimer();
    const text = GG.toV2(await this.withBotFooter(CodenamesEngine.getTelegramMessageText(game, game.lastEvent), true));
    const keyboard = await this.buildKeyboard(game);

    // لوحة أصلها إنلاين وما عدنا رقم الرسالة بالمحادثة؟ نعدّلها بمعرّف الإنلاين.
    // إذا تعذر تعديلها نوقف اللعبة ولا ننشئ منشوراً جديداً يعيد إحياء لوحة قديمة.
    if (!msgId && (game as any).inlineMessageId) {
      const res = await this.editInlineMessageText((game as any).inlineMessageId, text, keyboard, 'MarkdownV2');
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
      this.games.delete(chatId);
      this.scheduleLocalQuizTimer();
      return;
    }

    if (!msgId) {
      this.games.delete(chatId);
      this.scheduleLocalQuizTimer();
      return;
    }

    const res = await this.editMessageText(chatId, msgId, text, keyboard, 'MarkdownV2');
    if (res?.ok || res?.description === 'Bad Request: message is not modified') {
      game.messageId = msgId;
      this.games.set(chatId, game);
      return;
    }

    // لا نرسل لوحة بديلة تلقائياً؛ فشل التعديل يجب ألا يتحول إلى منشورات مكررة.
    this.games.delete(chatId);
    for (const player of game.players) {
      this.awaitingClueWord.delete(String(player.id));
      this.pendingClueWord.delete(String(player.id));
    }
    this.scheduleLocalQuizTimer();
  }

  private codenamesCardTypeLabel(type: string, team: Team): string {
    if (type === 'assassin') return '💣 القنبلة';
    if (type === 'bystander') return '⚪ كلمة محايدة';
    if (type === team) return `🔹 كلمة لفريقك (${team === 'blue' ? 'الأزرق' : 'الأحمر'})`;
    return `🔸 كلمة للخصم (${team === 'blue' ? 'الأحمر' : 'الأزرق'})`;
  }

  private codenamesCardPopup(card: { word: string; type: string }, team: Team, notice: string): string {
    const briefNotice = notice.length > 52 ? `${notice.slice(0, 49)}…` : notice;
    const briefWord = card.word.length > 65 ? `${card.word.slice(0, 62)}…` : card.word;
    return `${briefNotice}\n━━━━━━━━━━━━━━\n🔤 الكلمة: ${briefWord}\n🏷 النوع: ${this.codenamesCardTypeLabel(card.type, team)}`;
  }

  /** Remove characters that break Telegram Markdown from dynamic values. */
  // ---------------------------------------------------------------------
  // 📚 كروت الكتب (مكتبة Open Library + الاقتراحات المختارة)
  // ---------------------------------------------------------------------

  /**
   * نص بطاقة كتاب: كل معلومة بسطر مستقل وبعنوان عريض، بلا إيموجي داخل السطر
   * حتى النص العربي ما ينقلب بالـRTL.
   */
  private bookCardText(book: {
    title: string;
    author: string;
    year?: number | null;
    pages?: number | null;
    country?: string;
    blurb?: string;
    meta?: string;
    language?: string;
    description?: string;
  }): string {
    const lines: string[] = [];
    if (book.meta) lines.push(this.mdSafe(book.meta));
    lines.push(`*اسم الكتاب:* ${this.mdSafe(book.title)}`);
    lines.push(`*المؤلف:* ${this.mdSafe(book.author)}`);
    if (book.year) lines.push(`*السنة:* ${book.year}`);
    if (book.pages) lines.push(`*الصفحات:* ${book.pages}`);
    if (book.country) lines.push(`*البلد:* ${this.mdSafe(book.country)}`);
    if (book.language) lines.push(`*اللغة:* ${this.mdSafe(book.language)}`);
    // «النبذة» بس إذا عندنا وصف حقيقي عن الكتاب — مو بيانات نشر مكررة.
    const rawBlurb = String(book.blurb || book.description || '').trim();
    const blurb = rawBlurb && isArabicText(rawBlurb) && isUsableDescription(rawBlurb, book) ? rawBlurb : '';
    if (blurb) {
      lines.push('');
      lines.push('*النبذة:*');
      lines.push(this.mdSafe(blurb));
    }
    return lines.join('\n');
  }

  /** اسم اللغة بالعربي من رمزها. */
  private catalogLanguageLabel(code: string): string {
    return CATALOG_LANGUAGES.find(entry => entry.code === code)?.label || code;
  }

  /** يبعت بطاقة كتاب من المكتبة الكبيرة: بغلاف لو موجود، وبلا غلاف كنص. */
  private async sendCatalogBookCard(
    cb: TelegramCallbackQuery,
    chatId: string,
    messageId: number | undefined,
    book: CatalogBook,
    header: string
  ): Promise<void> {
    const description = await this.bookCatalog.describe(book);
    // نجرّب الطبعة العربية أولاً حتى الأسماء تطلع «عبد الله» مو «Abd Allah».
    const localized = await this.bookCatalog.localize(book);
    const caption = this.bookCardText({
      meta: header,
      title: localized.title,
      author: localized.author,
      year: book.year,
      pages: book.pages,
      language: this.catalogLanguageLabel(book.lang),
      description
    });
    const keyboard = await this.bookActionRows(book);
    const cover = coverUrl(book.cover, 'M');
    let delivered = false;
    if (cover) {
      const sent = await this.sendPhoto(chatId, cover, caption, keyboard);
      if (sent?.ok) {
        delivered = true;
        // البطاقة نزلت برسالة جديدة، فنحذف شاشة الخيارات القديمة حتى ما تتراكم.
        if (messageId) await this.retireFinishedBoard(chatId, messageId);
      }
    }
    if (!delivered) {
      if (messageId) {
        const edited = await this.editMessageText(chatId, messageId, caption, keyboard);
        if (edited?.ok) delivered = true;
      }
      if (!delivered) await this.sendMessage(chatId, caption, keyboard);
    }
    await this.answerCallbackQuery(cb.id, '');
  }

  /** أزرار بطاقة الكتاب: زر الملف دايمًا موجود — والملف نجيب من إنترنت أرشيف عند الضغط. */
  private async bookActionRows(book: CatalogBook): Promise<any[][]> {
    const rows: any[][] = [];
    rows.push([{ text: '📥 نزّل الكتاب PDF', callback_data: `svc:books:pdf:${book.id}` }]);
    rows.push([{ text: '🎲 كتاب ثاني', callback_data: `svc:books:rand:${book.id}` }]);
    rows.push([{ text: '🔎 دوّر كتاب', callback_data: 'svc:books:search' }]);
    rows.push([{ text: '📚 خدمة الكتب', callback_data: 'svc:books' }]);
    return rows;
  }

  /** نفهرس فقط PDF محوّل من القناة، ونحسب بصمته من محتواه الفعلي. */
  private async indexForwardedBookPdf(document: any): Promise<boolean> {
    const size = Number(document?.file_size);
    const fileId = document?.file_id;
    if (!this.token || typeof fileId !== 'string' || !fileId || fileId.length > 1024 ||
        !Number.isSafeInteger(size) || size < 5 || size > 20 * 1024 * 1024 ||
        !(document.mime_type === 'application/pdf' || /\.pdf$/i.test(document.file_name || ''))) return false;
    try {
      const response = await fetch(`https://api.telegram.org/bot${this.token}/getFile`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_id: fileId }), signal: AbortSignal.timeout(15000)
      });
      const data: any = await response.json();
      const path = data?.result?.file_path;
      if (!response.ok || !data.ok || typeof path !== 'string' || !/^[a-zA-Z0-9_./-]+$/.test(path) || path.split('/').includes('..')) return false;
      const download = await fetch(`https://api.telegram.org/file/bot${this.token}/${path}`, { signal: AbortSignal.timeout(30000) });
      if (!download.ok) return false;
      const declaredSize = Number(download.headers.get('content-length'));
      if (declaredSize && declaredSize !== size) return false;
      const bytes = await download.arrayBuffer();
      if (bytes.byteLength !== size) return false;
      const header = new Uint8Array(bytes, 0, 5);
      if (String.fromCharCode(...header) !== '%PDF-') return false;
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', bytes));
      const sha1 = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
      await this.bookCatalog.rememberChannelPdf(sha1, fileId, size);
      return true;
    } catch {
      // لا نسجل رمز البوت أو رابط التحميل في السجلات.
      return false;
    }
  }

  /** احتياطاً نرفع PDF حر بعد تنزيل محدود الحجم، بدون تسجيل الرابط أو الرمز. */
  private async uploadArchivePdf(chatId: string, url: string, size: number | null, caption: string, keyboard: any[][], sha1?: string): Promise<any> {
    const limit = 30 * 1024 * 1024;
    if (!this.token || !size || size < 5 || size > limit || !url.startsWith('https://archive.org/download/')) return null;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
      if (!response.ok || !response.body) return null;
      const header = Number(response.headers.get('content-length'));
      if (header && (header !== size || header > limit)) return null;
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > size || total > limit) { await reader.cancel(); return null; }
        chunks.push(part.value);
      }
      if (total !== size) return null;
      const blob = new Blob(chunks as BlobPart[], { type: 'application/pdf' });
      const prefix = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
      if (String.fromCharCode(...prefix) !== '%PDF-') return null;
      if (sha1) {
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', await blob.arrayBuffer()));
        if (Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') !== sha1) return null;
      }
      const form = new FormData();
      form.set('chat_id', chatId);
      form.set('document', blob, 'book.pdf');
      form.set('caption', caption);
      form.set('reply_markup', JSON.stringify({ inline_keyboard: keyboard }));
      const sent = await fetch(`https://api.telegram.org/bot${this.token}/sendDocument`, {
        method: 'POST', body: form, signal: AbortSignal.timeout(45_000)
      });
      return await sent.json();
    } catch { return null; }
  }

  /** يرسل ملف PDF بمعرّف تيليجرام أو برابط أرشيف. */
  private async sendPdfDocument(chatId: string, url: string, caption: string, keyboard?: any[][]): Promise<any> {
    if (!this.token) return null;
    try {
      const body: any = { chat_id: chatId, document: url, caption };
      if (keyboard) body.reply_markup = { inline_keyboard: keyboard };
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendDocument`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return await res.json();
    } catch (e) {
      console.error('sendPdfDocument failed:', e);
      return null;
    }
  }

  /** يرسل صورة برابط مع كابشن وأزرار. */
  private async sendPhoto(
    chatId: string,
    photoUrl: string,
    caption: string,
    inlineKeyboard?: any[][],
    parseMode: string = 'Markdown'
  ): Promise<any> {
    if (!this.token) return null;
    try {
      const body: any = { chat_id: chatId, photo: photoUrl, caption, parse_mode: parseMode };
      if (inlineKeyboard) body.reply_markup = { inline_keyboard: inlineKeyboard };
      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendPhoto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return await res.json();
    } catch (e) {
      console.error('sendPhoto failed:', e);
      return null;
    }
  }

  private async withBookTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([promise, new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('book lookup timeout')), ms);
      })]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /** نتيجة بحث الكتاب: تفضيل المكتبة المحلية وبعدها Open Library. */
  private async handleBookSearchQuery(chatId: string, query: string): Promise<void> {
    const clean = String(query || '').trim();
    if (clean.length < 2) {
      await this.sendMessage(chatId, 'اكتب حرفين على الأقل من اسم الكتاب أو المؤلف.');
      return;
    }
    // خلّي الفهرسين مستقلين: تعطل واحد منهم ما يسكت البحث كله.
    const [catalogAttempt, channelAttempt] = await Promise.allSettled([
      this.withBookTimeout(this.bookCatalog.searchDetailed(clean, 5), 8_000),
      this.withBookTimeout(this.channelBookIndex.search(clean, 5), 8_000)
    ]);
    let local: CatalogBook[] = [];
    let remote: CatalogBook[] = [];
    let remoteFailed = catalogAttempt.status === 'rejected' || channelAttempt.status === 'rejected';
    if (catalogAttempt.status === 'fulfilled') {
      local = catalogAttempt.value.local;
      remote = catalogAttempt.value.remote;
      remoteFailed ||= catalogAttempt.value.remoteFailed;
    } else {
      console.error('Book search unavailable:', catalogAttempt.reason);
      try { local = await this.withBookTimeout(this.bookCatalog.searchLocal(clean, 5), 2_000); } catch { /* الرد البديل أدناه */ }
    }
    if (channelAttempt.status === 'rejected') console.error('Channel index search unavailable:', channelAttempt.reason);
    const results = [...local, ...remote].slice(0, 5);
    const channelResults = channelAttempt.status === 'fulfilled' ? channelAttempt.value : [];
    if (!results.length && !channelResults.length && remoteFailed) {
      await this.sendMessage(
        chatId,
        `*المكتبة ما ردّت هسه* ⏳\n\n` +
          `دوّرت محلياً وما لكيت، والإنترنت ما استجاب للحظة. جرّب بعد دقيقة، ` +
          `وبنفس الوقت تكدر تصفح بالتصنيفات.`,
        [
          [{ text: '🔎 جرّب مرة ثانية', callback_data: 'svc:books:search' }],
          [{ text: '📚 خدمة الكتب', callback_data: 'svc:books' }]
        ]
      );
      return;
    }
    if (!results.length && !channelResults.length) {
      await this.sendMessage(
        chatId,
        `*ما لكيت نتيجة* لـ ${this.mdSafe(clean)}\n\n` +
          `دوّرت بالمكتبة وبـOpen Library. جرّب:\n` +
          `• اسم العائلة بس (مثلاً: محفوظ)\n` +
          `• الاسم بلا همزات (احمد بدل أحمد)\n` +
          `• أو اسم الكتاب بالإنجليزي`,
        [[{ text: '🔎 دوّر مرة ثانية', callback_data: 'svc:books:search' }, { text: '📚 خدمة الكتب', callback_data: 'svc:books' }]]
      );
      return;
    }
    // نعرّب نتائج البحث كذلك (بالتوازي حتى ما يتأخر الرد).
    const localizedResults = await Promise.all(
      results.map(async book => ({ book, loc: await this.withBookTimeout(this.bookCatalog.localize(book), 6_000).catch(() => ({ title: book.title, author: book.author, localized: false })) }))
    );
    const lines = localizedResults.map(({ book, loc }, index) => {
      const year = book.year ? ` · ${book.year}` : '';
      const lang = book.lang ? ` · ${this.catalogLanguageLabel(book.lang)}` : '';
      return `${index + 1}) *${this.mdSafe(loc.title)}* — ${this.mdSafe(loc.author)}${year}${lang}`;
    });
    const keyboard = localizedResults.map(({ book, loc }) => [
      { text: `تحقق PDF: ${loc.title.slice(0, 28)} — ${loc.author.slice(0, 20)}`, callback_data: `svc:books:pdf:${book.id}` }
    ]);
    for (const item of channelResults) {
      const ambiguous = channelResults.some(other => other.id !== item.id && other.title === item.title && other.text !== item.text);
      const label = ambiguous && item.text ? `${item.title} — ${item.text.slice(0, 70)}` : item.title;
      lines.push(`القناة: ${this.mdSafe(label)}`);
      keyboard.push([{ text: `تحقق PDF: ${label.slice(0, 50)}`, callback_data: `svc:books:chpdf:${item.id}` }]);
    }
    keyboard.push([{ text: '🔎 دوّر غير كتاب', callback_data: 'svc:books:search' }]);
    keyboard.push([{ text: '📚 خدمة الكتب', callback_data: 'svc:books' }]);
    const text = `*نتائج البحث عن* ${this.mdSafe(clean)} 🔎\n\n${lines.join('\n')}\n\nاضغط على الكتاب حتى أرسل ملفه PDF إذا متوفر من الملكية العامة:`;
    const sent = await this.sendMessage(chatId, text, keyboard);
    // بعض أسماء الملفات فيها محارف تكسر Markdown؛ أعد المحاولة بنص عادي.
    if (!sent?.ok && /parse|entities/i.test(String(sent?.description || ''))) {
      await this.sendMessage(chatId, text.replace(/[*]/g, ''), keyboard, '');
    }
  }

  /** عدد كتب المكتبة الكبيرة (للاختبارات ولوحة المالك). */
  public async channelImportPending(): Promise<boolean> {
    return (await this.channelImportQueue.state())?.status === 'processing';
  }

  public async processChannelImport(): Promise<void> {
    // Paused without touching staged batches or the cursor. Existing indexes stay searchable.
  }

  public async bookCatalogStats(): Promise<{ total: number; languages: number; done: boolean }> {
    return this.bookCatalog.stats();
  }

  /** يبذر دفعة من مكتبة Open Library. ينادى من منبّه الـDurable Object. */
  public async seedBookCatalog(queries = 3): Promise<{ added: number; total: number; done: boolean }> {
    try {
      return await this.bookCatalog.seed(queries);
    } catch (e) {
      console.error('seedBookCatalog failed:', e);
      return { added: 0, total: 0, done: false };
    }
  }

  public bookCatalogNeedsMore(): boolean {
    return this.bookCatalog.needsMore();
  }

  /** تأخير دفعة البذر الجاية بالمللي ثانية. */
  public bookCatalogNextDelayMs(): number {
    return this.bookCatalog.nextDelayMs();
  }

  public async bookCatalogSummary(): Promise<string> {
    return this.bookCatalog.summaryText();
  }

  private mdSafe(value: string): string {
    return (value || '').replace(/[*_`\[\]]/g, '');
  }

  /** Escape text written by a user so it can never break the Markdown parse. */
  private escapeMd(value: string): string {
    return String(value || '').replace(/([_*`\[\]])/g, '\\$1');
  }

  // ---------------------------------------------------------------------
  // حماية البوت من السباب (moderation)
  // ---------------------------------------------------------------------
  /**
   * أسوأ الكلمات — إذا انوجدت بالرسالة *ككلمة كاملة* ينحظر صاحبها تلقائياً.
   * مكتوبة بصيغتها المُوحّدة (بلا همزات/تشكيل، ة = ه، ى = ي).
   */
  private static readonly ABUSE_HARD: string[] = [
    'كس', 'كسك', 'كسه', 'كسها', 'كسم', 'كسمك', 'كسامك', 'كسخت', 'كسختك', 'كسكم',
    'زب', 'زبك', 'زبه', 'زبي', 'زبر', 'زبرك',
    'طيز', 'طيزك', 'طيزه',
    'كساس', 'نيكامك', 'نيكاختك', 'نيكك', 'نياك',
    'شرموط', 'شرموطه', 'شرموطك', 'شرمطه',
    'قحبه', 'قحبت', 'قحبتك', 'قحاب',
    'عرص', 'عرصه', 'عرصك', 'عرصات',
    'دعره', 'عاهره', 'عاهر', 'زانيه',
    'لوطي', 'لواط', 'منيك', 'منيوك', 'منيوكه',
    'fuck', 'fucker', 'fucking', 'bitch', 'whore', 'slut', 'cunt', 'asshole',
    'nigger', 'nigga', 'bastard'
  ];

  /**
   * كلمات بذيئة/خفيفة — تُعلَّم فقط بعلامة ⚠️ وينتظر قرار صاحب البوت
   * (حتى لا ينحظر إنسان بريء بالغلط).
   */
  private static readonly ABUSE_SOFT: string[] = [
    'كلب', 'كلبه', 'كلبك', 'كلاب', 'حمار', 'حماره', 'خنزير', 'خنزيره', 'خول',
    'غبي', 'غبيه', 'اهبل', 'هبل', 'مجنون', 'مجنونه', 'معتوه', 'حقير', 'حقيره',
    'قرد', 'تيس', 'بقره', 'وضيع', 'فاشل', 'فاشله', 'زفت', 'خرا', 'خرائي', 'وسخ',
    'عاهر', 'عاهره', 'زانيه', 'يلعن', 'لعنه', 'ملعون', 'انقلع', 'تخسا', 'نيك',
    'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'pussy', 'whore',
    'slut', 'cunt', 'idiot', 'stupid', 'moron'
  ];

  /**
   * توحيد النص حتى الإساءة تنمسك مهما تلاعبوا بالكتابة:
   * همزات، تشكيل، تطويل، محارف مخفية، ة/ه، ى/ي، حروف فارسية، رموز وإيموجي.
   */
  private normalizeAbuse(text: string): { compact: string; tokens: string[] } {
    const cleaned = String(text || '')
      .toLowerCase()
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '')
      .replace(/[\u064b-\u0652\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/[ىئ]/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ة/g, 'ه')
      .replace(/[کڪ]/g, 'ك')
      .replace(/ی/g, 'ي')
      .replace(/[گ]/g, 'ك')
      .replace(/[چ]/g, 'ج')
      .replace(/[ڤ]/g, 'ف')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const tokens = cleaned.split(' ').filter(Boolean);
    return { compact: tokens.join(''), tokens };
  }

  /** هل الرسالة سباب؟ (الحظر التلقائي للواضح بس) */
  private checkAbuse(text: string): { ban: boolean; flag: boolean } {
    const { compact, tokens } = this.normalizeAbuse(text);
    if (!compact) return { ban: false, flag: false };

    const hard = new Set([...TelegramBotManager.ABUSE_HARD, ...this.bannedWords]);
    const soft = new Set(TelegramBotManager.ABUSE_SOFT);

    // إذا الرسالة كلها كلمة وحدة → حظر (حتى لو كاتبها «ك س م» متفرقة)
    if (hard.has(compact)) return { ban: true, flag: true };

    // المرشحين: كل كلمة، وكل كلمتين ملزوقات («نيك» + «امك» = «نيكامك»)
    const candidates = [...tokens];
    for (let i = 0; i < tokens.length - 1; i++) {
      candidates.push(tokens[i] + tokens[i + 1]);
    }

    if (candidates.some(w => hard.has(w))) return { ban: true, flag: true };
    return { ban: false, flag: candidates.some(w => soft.has(w)) };
  }

  /** تعلّم كلمة إساءة جديدة من قرار صاحب البوت (رد «حظر»). */
  private learnAbuse(text: string) {
    const { compact, tokens } = this.normalizeAbuse(text);
    if (!compact || compact.length > 40) return;
    // نتعلّم نص الرسالة كامل (نفس الكلام بعد لا يمرّ)
    if (!this.bannedWords.includes(compact)) this.bannedWords.push(compact);
    // وإذا كانت الرسالة كلها كلمة وحدة، نتعلم الكلمة نفسها حتى لو جت داخل جملة.
    if (tokens.length === 1) {
      const token = tokens[0];
      if (token.length >= 3 && !STOP_WORDS.has(token) && !this.bannedWords.includes(token)) {
        this.bannedWords.push(token);
      }
    }
    if (this.bannedWords.length > 200) this.bannedWords = this.bannedWords.slice(-200);
  }

  // ---------------------------------------------------------------------
  // Users, chats and the owner dashboard
  // ---------------------------------------------------------------------

  /** A clickable (blue) mention of a user — tapping it opens his account. */
  private linkUser(user: { id: string | number; name?: string; username?: string }): string {
    const label = this.mdSafe(
      `${user.name || 'مستخدم'}${user.username ? ` (@${user.username})` : ''}`
    );
    return `[${label}](tg://user?id=${user.id})`;
  }

  private reminderZone(uid: string): string { return this.reminderSettings.get(uid)?.zone || 'Asia/Baghdad'; }

  private async reminderHome(uid: string): Promise<void> {
    await this.sendMessage(uid, `🔔 *التذكيرات*\nالتوقيت: ${this.mdSafe(this.reminderZone(uid))}\nالتنبيه رسالة من البوت، وقد يتأخر عند تعطل الخدمة أو تيليجرام.`, [
      [{ text: '➕ تذكير جديد', callback_data: 'rem:new' }, { text: '📋 تذكيراتي', callback_data: 'rem:list' }],
      [{ text: '🌍 تغيير التوقيت', callback_data: 'rem:zone' }],
      [{ text: '🔙 الخدمات الأخرى', callback_data: 'svc:main' }]
    ]);
  }

  private async reminderList(uid: string): Promise<void> {
    const list = [...this.reminders.values()].filter(x => x.owner === uid && (!x.done || x.nagAt || x.deliveryToken)).sort((a, b) => (a.dueAt || a.nagAt || Infinity) - (b.dueAt || b.nagAt || Infinity));
    const keyboard = list.map(r => [{ text: `${r.important ? '🔴 ' : ''}${r.paused ? '⏸ ' : ''}${r.title.slice(0, 40)}`, callback_data: `rem:view:${r.id}` }]);
    keyboard.push([{ text: '🔙 التذكيرات', callback_data: 'rem:home' }]);
    await this.sendMessage(uid, list.length ? '📋 *تذكيراتك*\nاختار تذكير حتى تعدله أو تلغيه.' : 'ما عندك تذكيرات قادمة.', keyboard);
  }

  private async reminderView(uid: string, r: ReminderRecord): Promise<void> {
    const at = r.dueAt || r.nagAt;
    const recurrence = r.days.length === 7 ? 'يومي' : r.days.length ? `أيام الأسبوع: ${r.days.join('، ')}` : 'مرة واحدة';
    await this.sendMessage(uid, `🔔 *${this.mdSafe(r.title)}*${r.description ? `\n${this.mdSafe(r.description)}` : ''}\n🕒 ${at ? this.mdSafe(RT.formatReminderDate(at, r.zone)) : 'بانتظار التأكيد'}\n🔁 ${recurrence}\n${r.paused ? '⏸ متوقف مؤقتاً' : '✅ فعال'} · ${r.important ? '🔴 مهم' : 'أولوية عادية'}\nإعادة التنبيه: ${r.repeatMinutes ? `${r.repeatMinutes} دقيقة` : 'متوقفة'}`, [
      [{ text: '✏️ العنوان', callback_data: `rem:editTitle:${r.id}` }, { text: '📝 الوصف', callback_data: `rem:editDescription:${r.id}` }],
      [{ text: '📅 الموعد', callback_data: `rem:editTime:${r.id}` }, { text: '🔁 التكرار', callback_data: `rem:editDays:${r.id}` }],
      [{ text: r.paused ? '▶️ استئناف' : '⏸ إيقاف مؤقت', callback_data: `rem:pause:${r.id}` }, { text: '🔴 الأولوية', callback_data: `rem:important:${r.id}` }],
      [{ text: '⏰ إعادة التنبيه', callback_data: `rem:editRepeat:${r.id}` }, { text: '🗑 حذف', callback_data: `rem:delete:${r.id}` }],
      [{ text: '🔙 القائمة', callback_data: 'rem:list' }]
    ]);
  }

  private async reminderAskTime(uid: string): Promise<void> {
    await this.sendMessage(uid, `اختار الوقت، أو اكتب تاريخ ووقت بتوقيت ${this.mdSafe(this.reminderDrafts.get(uid)?.zone || this.reminderZone(uid))} بهذا الشكل:\n\`2026-12-31 20:30\``, [
      [{ text: 'بعد ١٠ دقايق', callback_data: 'rem:quick:10' }, { text: 'بعد ساعة', callback_data: 'rem:quick:60' }],
      [{ text: 'اليوم ٨ مساءً', callback_data: 'rem:quick:evening' }, { text: 'باچر ٩ صباحاً', callback_data: 'rem:quick:tomorrow' }],
      [{ text: '❌ إلغاء', callback_data: 'rem:cancel' }]
    ]);
  }

  private async reminderAskDays(uid: string): Promise<void> {
    await this.sendMessage(uid, 'اختار تكرار التذكير:', [
      [{ text: 'مرة واحدة', callback_data: 'rem:days:once' }, { text: 'يومياً', callback_data: 'rem:days:daily' }],
      [{ text: 'أيام معينة', callback_data: 'rem:days:custom' }],
      [{ text: '❌ إلغاء', callback_data: 'rem:cancel' }]
    ]);
  }

  private async reminderAskRepeat(uid: string): Promise<void> {
    await this.sendMessage(uid, 'إذا ما ضغطت «تم»، أعيد التنبيه بعد شكد؟', [
      [{ text: 'بدون إعادة', callback_data: 'rem:repeat:0' }, { text: '١٠ دقايق', callback_data: 'rem:repeat:10' }],
      [{ text: 'نص ساعة', callback_data: 'rem:repeat:30' }, { text: 'ساعة', callback_data: 'rem:repeat:60' }],
      [{ text: '⏱ مدة مخصصة', callback_data: 'rem:repeat:custom' }],
      [{ text: '❌ إلغاء', callback_data: 'rem:cancel' }]
    ]);
  }

  private async reminderConfirm(uid: string): Promise<void> {
    const d = this.reminderDrafts.get(uid);
    if (!d || !d.title || !d.dueAt) return;
    const days = d.days?.length === 7 ? 'يومي' : d.days?.length ? `أيام ${d.days.join('، ')}` : 'مرة واحدة';
    await this.sendMessage(uid, `راجع تذكيرك قبل الحفظ:\n\n🔔 *${this.mdSafe(d.title)}*${d.description ? `\n${this.mdSafe(d.description)}` : ''}\n🕒 ${this.mdSafe(RT.formatReminderDate(d.dueAt, d.zone || this.reminderZone(uid)))}\n🔁 ${days}\n${d.important ? '🔴 مهم' : 'أولوية عادية'} · إعادة التنبيه: ${d.repeatMinutes ? `${d.repeatMinutes} دقيقة` : 'لا'}`, [
      [{ text: d.important ? '🔴 مهم' : '⚪ عادي', callback_data: 'rem:draftImportant' }, { text: '💾 حفظ', callback_data: 'rem:save' }],
      [{ text: '❌ إلغاء', callback_data: 'rem:cancel' }]
    ]);
  }

  private async handleReminderInput(uid: string, text: string): Promise<boolean> {
    const d = this.reminderDrafts.get(uid);
    if (!d) return false;
    if (Date.now() - d.updatedAt > 3600_000) { this.reminderDrafts.delete(uid); await this.sendMessage(uid, 'انتهت جلسة التذكير. افتحها من جديد.'); return true; }
    const value = text.trim();
    if (value === '/cancel' || value === 'إلغاء') { this.reminderDrafts.delete(uid); await this.sendMessage(uid, 'تم الإلغاء.'); return true; }
    d.updatedAt = Date.now();
    if (d.step === 'zone') {
      if (!RT.validTimeZone(value)) { await this.sendMessage(uid, 'التوقيت غير معروف. اكتب مثل Asia/Baghdad أو Europe/London.'); return true; }
      const old = this.reminderSettings.get(uid) || { zone: 'Asia/Baghdad' };
      old.zone = value;
      this.reminderSettings.set(uid, old); this.reminderDrafts.delete(uid);
      await this.sendMessage(uid, 'تم تغيير التوقيت للتذكيرات الجديدة. التذكيرات الموجودة تبقى بتوقيتها الأصلي.');
      await this.reminderHome(uid); return true;
    }
    const record = d.editId ? this.reminders.get(d.editId) : undefined;
    if (d.editId && (!record || record.owner !== uid)) { this.reminderDrafts.delete(uid); await this.sendMessage(uid, 'التذكير غير موجود.'); return true; }
    if (d.step === 'title') {
      if (!value || value.length > 120) { await this.sendMessage(uid, 'اكتب عنواناً من ١ إلى ١٢٠ حرفاً.'); return true; }
      if (record) { record.title = value; this.reminderDrafts.delete(uid); await this.reminderView(uid, record); return true; }
      d.title = value; d.step = 'description';
      await this.sendMessage(uid, 'اكتب وصف التذكير، أو اضغط تخطي.', [[{ text: 'تخطي', callback_data: 'rem:skipDescription' }, { text: '❌ إلغاء', callback_data: 'rem:cancel' }]]); return true;
    }
    if (d.step === 'description') {
      if (value.length > 300) { await this.sendMessage(uid, 'الوصف أطول من ٣٠٠ حرف.'); return true; }
      if (record) { record.description = value === '-' ? '' : value; this.reminderDrafts.delete(uid); await this.reminderView(uid, record); return true; }
      d.description = value; d.step = 'time'; await this.reminderAskTime(uid); return true;
    }
    if (d.step === 'time' || d.step === 'snoozeTime') {
      const at = RT.parseReminderDate(value, record?.zone || d.zone || this.reminderZone(uid));
      if (!at || at <= Date.now() + 1000) { await this.sendMessage(uid, 'الوقت غير صالح أو مضى. اكتب مثلاً 2026-12-31 20:30 بتاريخ مستقبلي.'); return true; }
      if (d.step === 'snoozeTime' && record) { if (!d.deliveryToken || record.deliveryToken !== d.deliveryToken) { this.reminderDrafts.delete(uid); await this.sendMessage(uid, 'هذا التنبيه قديم.'); return true; } record.nagAt = at; record.retryAt = undefined; record.deliveryToken = undefined; this.reminderDrafts.delete(uid); await this.sendMessage(uid, '⏰ تم التأجيل للموعد المختار.'); return true; }
      await this.reminderSetTime(uid, d, at); return true;
    }
    if (d.step === 'customRepeat') {
      const digits = value.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0));
      const minutes = Number(digits);
      if (!/^\d+$/.test(digits) || minutes < 1 || minutes > 1440) { await this.sendMessage(uid, 'اكتب عدد الدقائق بين ١ و١٤٤٠.'); return true; }
      if (record) { record.repeatMinutes = minutes; if (record.deliveryToken) record.nagAt = Date.now() + minutes * 60_000; this.reminderDrafts.delete(uid); await this.reminderView(uid, record); return true; }
      d.repeatMinutes = minutes; d.step = 'confirm'; await this.reminderConfirm(uid); return true;
    }
    if (d.step === 'days') {
      const nums = value.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).split(/[،,\s]+/).filter(Boolean);
      if (!nums.length || nums.some(n => !/^[0-6]$/.test(n))) { await this.sendMessage(uid, 'اكتب أرقام الأيام من 0 إلى 6، مفصولة بفاصلة.'); return true; }
      const days = [...new Set(nums.map(Number))].sort();
      if (!record && d.dueAt) { const p = RT.zonedParts(d.dueAt, d.zone || this.reminderZone(uid)); d.dueAt = RT.nextReminderOccurrence(d.dueAt - 1, d.zone || this.reminderZone(uid), p.hour, p.minute, days) || d.dueAt; }
      if (record) { this.updateReminderDays(record, days); this.reminderDrafts.delete(uid); await this.reminderView(uid, record); return true; }
      d.days = days; d.step = 'repeat'; await this.reminderAskRepeat(uid); return true;
    }
    return true;
  }

  private updateReminderDays(record: ReminderRecord, days: number[]): void {
    record.days = days;
    if (!days.length) return;
    const after = record.dueAt && record.dueAt > Date.now() ? record.dueAt - 1 : Date.now();
    record.dueAt = RT.nextReminderOccurrence(after, record.zone, record.hour, record.minute, days) || undefined;
    record.done = false;
  }

  private async reminderSetTime(uid: string, d: ReminderDraft, at: number): Promise<void> {
    const record = d.editId ? this.reminders.get(d.editId) : undefined;
    if (record && record.owner === uid) {
      record.dueAt = at; record.done = false; record.nagAt = undefined; record.retryAt = undefined; record.deliveryToken = undefined;
      const p = RT.zonedParts(at, record.zone); record.hour = p.hour; record.minute = p.minute;
      this.reminderDrafts.delete(uid); await this.reminderView(uid, record); return;
    }
    d.dueAt = at; d.step = 'chooseDays'; await this.reminderAskDays(uid);
  }

  private async handleReminderCallback(cb: TelegramCallbackQuery, data: string): Promise<void> {
    const uid = String(cb.from.id);
    if (cb.message?.chat.type !== 'private' || String(cb.message.chat.id) !== uid) { await this.answerCallbackQuery(cb.id, 'التذكيرات متاحة بالخاص فقط.', true); return; }
    const [, op, arg, token] = data.split(':');
    let draft = this.reminderDrafts.get(uid);
    if (draft && Date.now() - draft.updatedAt > 3600_000) { this.reminderDrafts.delete(uid); draft = undefined; }
    const r = arg ? this.reminders.get(arg) : undefined;
    // Old Telegram buttons must never reactivate or schedule summaries.
    if (op === 'summary') { await this.answerCallbackQuery(cb.id, 'تم إلغاء ملخص الصباح. تذكيراتك تبقى بوقتها.', true); return; }
    await this.answerCallbackQuery(cb.id, '');
    if (op === 'home') { await this.reminderHome(uid); return; }
    if (op === 'list') { await this.reminderList(uid); return; }
    if (op === 'cancel') { this.reminderDrafts.delete(uid); await this.sendMessage(uid, 'تم إلغاء العملية.'); return; }
    if (op === 'new') {
      if ([...this.reminders.values()].filter(x => x.owner === uid && !x.done).length >= 30) { await this.sendMessage(uid, 'وصلت الحد: ٣٠ تذكيراً فعالاً. احذف واحداً أولاً.'); return; }
      this.pendingHeadToHead.delete(uid);
      this.reminderDrafts.set(uid, { step: 'title', zone: this.reminderZone(uid), updatedAt: Date.now() });
      await this.sendMessage(uid, 'اكتب عنوان التذكير (حتى ١٢٠ حرف). اكتب إلغاء للتراجع.'); return;
    }
    if (op === 'zone') { this.reminderDrafts.set(uid, { step: 'zone', updatedAt: Date.now() }); await this.sendMessage(uid, 'أرسل اسم المنطقة الزمنية مثل Asia/Baghdad أو Europe/London. التذكيرات الحالية تحتفظ بمنطقتها.'); return; }
    if (op === 'skipDescription' && draft?.step === 'description' && !draft.editId) { draft.description = ''; draft.step = 'time'; await this.reminderAskTime(uid); return; }
    if (op === 'quick' && draft?.step === 'time') {
      let at: number | null = null; const now = Date.now(); const zone = draft.zone || this.reminderZone(uid);
      if (arg === '10' || arg === '60') at = now + Number(arg) * 60_000;
      else { const p = RT.zonedParts(now, zone); const day = new Date(Date.UTC(p.year, p.month - 1, p.day) + (arg === 'tomorrow' ? 86400000 : 0));
        if (arg === 'evening' || arg === 'tomorrow') at = RT.localToUtc({ year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate(), hour: arg === 'evening' ? 20 : 9, minute: 0 }, zone); }
      if (!at || at <= now) { await this.sendMessage(uid, 'هذا الوقت مضى أو غير متاح. اختار وقتاً مستقبلياً.'); return; }
      await this.reminderSetTime(uid, draft, at); return;
    }
    if (op === 'days' && draft && (draft.step === 'chooseDays' || draft.step === 'editDays')) {
      if (arg === 'custom') { draft.step = 'days'; await this.sendMessage(uid, 'اكتب أرقام الأيام مفصولة بفاصلة:\n0 الأحد، 1 الاثنين، 2 الثلاثاء، 3 الأربعاء، 4 الخميس، 5 الجمعة، 6 السبت.'); return; }
      if (arg !== 'once' && arg !== 'daily') return;
      const days = arg === 'daily' ? [0,1,2,3,4,5,6] : [];
      const edit = draft.editId ? this.reminders.get(draft.editId) : undefined;
      if (edit?.owner === uid) { this.updateReminderDays(edit, days); this.reminderDrafts.delete(uid); await this.reminderView(uid, edit); return; }
      draft.days = days; draft.step = 'repeat'; await this.reminderAskRepeat(uid); return;
    }
    if (op === 'repeat' && draft?.step === 'repeat' && arg === 'custom') {
      draft.step = 'customRepeat'; await this.sendMessage(uid, 'اكتب بعد كم دقيقة أعيد التنبيه، من ١ إلى ١٤٤٠.'); return;
    }
    if (op === 'repeat' && draft?.step === 'repeat' && ['0','10','30','60'].includes(arg)) {
      const edit = draft.editId ? this.reminders.get(draft.editId) : undefined;
      if (edit?.owner === uid) { edit.repeatMinutes = Number(arg); if (!edit.repeatMinutes) edit.nagAt = undefined; else if (edit.deliveryToken) edit.nagAt = Date.now() + edit.repeatMinutes * 60_000; this.reminderDrafts.delete(uid); await this.reminderView(uid, edit); return; }
      draft.repeatMinutes = Number(arg); draft.step = 'confirm'; await this.reminderConfirm(uid); return;
    }
    if (op === 'draftImportant' && draft?.step === 'confirm') { draft.important = !draft.important; await this.reminderConfirm(uid); return; }
    if (op === 'save' && draft?.step === 'confirm' && draft.title && draft.dueAt) {
      if (draft.dueAt <= Date.now()) { draft.step = 'time'; await this.sendMessage(uid, 'الوقت مضى، اختار وقتاً جديداً.'); await this.reminderAskTime(uid); return; }
      if ([...this.reminders.values()].filter(x => x.owner === uid && !x.done).length >= 30) { await this.sendMessage(uid, 'وصلت الحد: ٣٠ تذكيراً فعالاً.'); return; }
      const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16); const zone = draft.zone || this.reminderZone(uid); const p = RT.zonedParts(draft.dueAt, zone);
      const record: ReminderRecord = { id, owner: uid, title: draft.title, description: draft.description || '', zone, dueAt: draft.dueAt, days: draft.days || [], hour: p.hour, minute: p.minute, repeatMinutes: draft.repeatMinutes || 0, important: !!draft.important, paused: false, done: false };
      this.reminders.set(id, record); this.reminderDrafts.delete(uid);
      try { if (this.reminderPersist) await this.reminderPersist(); }
      catch {
        // Do not claim a reminder was saved when durable storage rejected it.
        this.reminders.delete(id); this.reminderDrafts.set(uid, draft);
        await this.sendMessage(uid, 'تعذّر حفظ التذكير. بياناتك باقية بهالجلسة؛ جرّب زر الحفظ مرة ثانية.'); return;
      }
      await this.sendMessage(uid, '✅ انحفظ التذكير.'); await this.reminderView(uid, record); return;
    }
    if (!r || r.owner !== uid) { await this.sendMessage(uid, 'التذكير غير موجود أو الزر انتهت صلاحيته.'); return; }
    if (op === 'view') { await this.reminderView(uid, r); return; }
    if (op === 'delete') { this.reminders.delete(r.id); await this.sendMessage(uid, '🗑 انحذف التذكير.'); return; }
    if (op === 'pause') {
      r.paused = !r.paused;
      if (!r.paused && r.dueAt && r.dueAt < Date.now()) {
        r.dueAt = r.days.length ? RT.nextReminderOccurrence(Date.now(), r.zone, r.hour, r.minute, r.days) || undefined : Date.now() + 1000;
      }
      await this.reminderView(uid, r); return;
    }
    if (op === 'important') { r.important = !r.important; await this.reminderView(uid, r); return; }
    if (['done','snooze'].includes(op)) {
      if (!r.deliveryToken || r.deliveryToken !== token) { await this.sendMessage(uid, 'هذا التنبيه قديم أو تم التعامل وياه.'); return; }
      if (op === 'done') { r.nagAt = undefined; r.deliveryToken = undefined; if (!r.days.length && !r.dueAt) { this.reminders.delete(r.id); } await this.sendMessage(uid, '✅ تم.'); return; }
      await this.sendMessage(uid, 'أجّل التنبيه:', [[{ text: '١٠ دقايق', callback_data: `rem:snooze10:${r.id}:${token}` }, { text: 'نص ساعة', callback_data: `rem:snooze30:${r.id}:${token}` }, { text: 'ساعة', callback_data: `rem:snooze60:${r.id}:${token}` }], [{ text: '📅 وقت آخر', callback_data: `rem:snoozeCustom:${r.id}:${token}` }]]); return;
    }
    if (op === 'snoozeCustom') {
      if (!r.deliveryToken || r.deliveryToken !== token) { await this.sendMessage(uid, 'هذا التنبيه قديم.'); return; }
      this.reminderDrafts.set(uid, { step: 'snoozeTime', editId: r.id, zone: r.zone, deliveryToken: token, updatedAt: Date.now() });
      await this.sendMessage(uid, `اكتب وقت التأجيل بتوقيت ${this.mdSafe(r.zone)} مثل 2026-12-31 20:30.`); return;
    }
    if (op.startsWith('snooze') && ['snooze10','snooze30','snooze60'].includes(op)) {
      if (!r.deliveryToken || r.deliveryToken !== token) { await this.sendMessage(uid, 'هذا التنبيه قديم.'); return; }
      r.nagAt = Date.now() + Number(op.slice(6)) * 60_000; r.deliveryToken = undefined; await this.sendMessage(uid, '⏰ تم التأجيل.'); return;
    }
    const editStep: Record<string, string> = { editTitle: 'title', editDescription: 'description', editTime: 'time', editDays: 'editDays', editRepeat: 'repeat' };
    if (editStep[op]) {
      const d: ReminderDraft = { step: editStep[op], editId: r.id, zone: r.zone, updatedAt: Date.now() }; this.reminderDrafts.set(uid, d);
      if (d.step === 'title') await this.sendMessage(uid, 'اكتب العنوان الجديد.');
      if (d.step === 'description') await this.sendMessage(uid, 'اكتب الوصف الجديد، أو أرسل - لمسحه.');
      if (d.step === 'time') await this.reminderAskTime(uid);
      if (d.step === 'editDays') await this.reminderAskDays(uid);
      if (d.step === 'repeat') await this.reminderAskRepeat(uid);
    }
  }

  private async playlistHome(uid:string):Promise<void> {
    const lists=[...this.playlists.values()].filter(x=>PL.playlistAllowed(x,uid)).slice(0,40);
    const rows:any[][]=lists.map(x=>[{text:`🎶 ${x.name} · ${x.tracks.length}`,callback_data:`pl:view:${x.id}`}]);
    rows.push([{text:'➕ إنشاء قائمة',callback_data:'pl:new'},{text:'⏹ إيقاف التشغيل',callback_data:'pl:running'}]);
    rows.push([{text:'🔙 خدمات أخرى',callback_data:'svc:main'}]);
    await this.sendMessage(uid,'🎶 *قوائم الأغاني المشتركة*\nأضف ملفات صوتية بمدة معروفة من تيليجرام، وشغّلها بالترتيب. الإرسال مجدول حسب المدة، مو حسب استماعك.',rows);
  }
  private async playlistView(uid:string, list:PL.Playlist):Promise<void> {
    const owner=list.owner===uid; const kb:any[][]=[];
    if(PL.playlistAllowed(list,uid,'add')) kb.push([{text:'➕ إضافة ملفات صوتية',callback_data:`pl:add:${list.id}`}]);
    if(list.tracks.length) kb.push([{text:'🎼 إدارة وترتيب الأغاني',callback_data:`pl:tracks:${list.id}`}]);
    if(owner) kb.push([{text:'👥 الأعضاء والصلاحيات',callback_data:`pl:members:${list.id}`},{text:'🔗 دعوة صديق',callback_data:`pl:invite:${list.id}`}]);
    if(list.tracks.length) kb.push([{text:'▶️ تشغيل بالخاص',callback_data:`pl:play:${list.id}`}],[{text:'📢 تشغيل بقناة أو مجموعة',callback_data:`pl:target:${list.id}`}]);
    if(owner) kb.push([{text:'🗑 حذف القائمة',callback_data:`pl:deleteConfirm:${list.id}`}]);
    else kb.push([{text:'🚪 مغادرة القائمة',callback_data:`pl:leave:${list.id}`}]);
    kb.push([{text:'🔙 قوائمي',callback_data:'pl:home'}]);
    await this.sendMessage(uid,`🎶 *${this.mdSafe(list.name)}*\n${list.tracks.length} أغنية · ${list.members.length+1} أعضاء\nالمالك: ${this.mdSafe(this.users.get(list.owner)?.name || list.owner)}`,kb);
  }
  private async playlistJoin(uid:string,name:string,id:string):Promise<void> {
    const list=this.playlists.get(id);
    if(!list||list.blocked.includes(uid)) {await this.sendMessage(uid,'الدعوة غير صالحة أو ما عندك صلاحية تدخل هاي القائمة.');return;}
    if(uid!==list.owner&&!list.members.some(x=>x.id===uid)) {
      if(list.members.length>=30){await this.sendMessage(uid,'القائمة ممتلئة.');return;}
      list.members.push({id:uid,name:name.slice(0,40),add:false,remove:false,reorder:false});
    }
    await this.sendMessage(uid,'✅ انضميت للقائمة. صاحبها يحدد صلاحيات الإضافة والحذف والترتيب.'); await this.playlistView(uid,list);
  }
  private async playlistInput(uid:string,msg:TelegramMessage,draft:{step:'name'|'audio'|'target';listId?:string;at:number}):Promise<boolean> {
    const text=(msg.text||'').trim();
    if(text==='/cancel'||text==='إلغاء'){this.playlistDrafts.delete(uid);await this.sendMessage(uid,'تم الإلغاء.');return true;}
    if(draft.step==='name') {
      if(!text||text.length>60){await this.sendMessage(uid,'أرسل اسم القائمة من ١ إلى ٦٠ حرف.');return true;}
      if([...this.playlists.values()].filter(x=>x.owner===uid).length>=20){this.playlistDrafts.delete(uid);await this.sendMessage(uid,'وصلت حد ٢٠ قائمة.');return true;}
      let id=PL.playlistCode(); if(this.playlists.has(id)) id=PL.playlistCode();
      const list:PL.Playlist={id,name:text,owner:uid,members:[],tracks:[],blocked:[]};this.playlists.set(id,list);this.playlistDrafts.delete(uid);await this.playlistView(uid,list);return true;
    }
    if(draft.step==='audio') {
      const list=this.playlists.get(draft.listId||'');
      if(!list||!PL.playlistAllowed(list,uid,'add')){this.playlistDrafts.delete(uid);await this.sendMessage(uid,'ما عندك صلاحية الإضافة.');return true;}
      const audio=msg.audio;
      if(!audio||!PL.validTrack(audio.file_id,audio.duration)){await this.sendMessage(uid,'أرسل أغنية كملف صوتي من تيليجرام بمدة معروفة، أو اكتب إلغاء. الفويس والفيديو ما تنضاف للقائمة.');return true;}
      if(list.tracks.length>=30){await this.sendMessage(uid,'القائمة وصلت حد ٣٠ أغنية.');return true;}
      const title=String(audio.title||audio.file_name||'أغنية').replace(/[\r\n]/g,' ').slice(0,80);
      list.tracks.push({id:PL.playlistCode(),fileId:String(audio.file_id),duration:Number(audio.duration),title});draft.at=Date.now();
      await this.sendMessage(uid,`✅ انضافت ${this.mdSafe(title)} · ${audio.duration} ثانية. أرسل أغنية ثانية أو اضغط تم.`,[[{text:'✅ تم',callback_data:`pl:done:${list.id}`}]]);return true;
    }
    return false;
  }
  private async playlistMemberStatus(chatId:string, userId:string):Promise<any|null> {
    try {const r=await fetch(`https://api.telegram.org/bot${this.token}/getChatMember`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chatId,user_id:userId}),signal:AbortSignal.timeout(10000)});const j:any=await r.json();return r.ok&&j.ok?j.result:null;}catch{return null;}
  }
  private async playlistDestinationAllowed(chatId:string,uid:string):Promise<boolean> {
    await this.ensureBotInfo(); const botId=this.botInfo?.id;if(!botId)return false;
    const [user,bot]=await Promise.all([this.playlistMemberStatus(chatId,uid),this.playlistMemberStatus(chatId,String(botId))]);
    const admin=(x:any)=>x && (x.status==='creator'||x.status==='administrator');
    // Require both to be administrators. For a channel, Telegram explicitly reports posting rights.
    return Boolean(admin(user)&&admin(bot)&&user.can_post_messages!==false&&bot.can_post_messages!==false);
  }
  private async playlistChatShared(message:TelegramMessage):Promise<void> {
    const uid=String(message.from?.id||'');const shared=message.chat_shared!;const d=this.playlistDrafts.get(uid);
    this.playlistDrafts.delete(uid);await this.clearReplyKeyboard(uid);
    const list=d?.step==='target'&&Date.now()-d.at<15*60000?this.playlists.get(d.listId||''):undefined;
    if(message.chat.type!=='private'||!list||!PL.playlistAllowed(list,uid)){await this.sendMessage(uid,'اختيار المكان منتهي أو ما عندك صلاحية.');return;}
    const dest=String(shared.chat_id);
    if(!/^-\d+$/.test(dest)||!(await this.playlistDestinationAllowed(dest,uid))){await this.sendMessage(uid,'ما گدرت أتحقق من صلاحيتك وصلاحية البوت للنشر. لازم أنتو الاثنين مشرفين وبصلاحية النشر.');return;}
    await this.startPlaylist(uid,list,dest);
  }
  private async startPlaylist(uid:string,list:PL.Playlist,chatId:string):Promise<void> {
    if(!PL.playlistAllowed(list,uid)||!list.tracks.length){await this.sendMessage(uid,'القائمة فارغة أو ما عندك صلاحية.');return;}
    if([...this.playlistRuns.values()].some(r=>r.chatId===chatId&&(r.status==='waiting'||r.status==='sending'))){await this.sendMessage(uid,'أكو قائمة شغالة بهذا المكان. أوقفها أولاً.');return;}
    const run:PL.PlaylistPlayback={id:PL.playlistCode(),listId:list.id,owner:list.owner,starter:uid,chatId,tracks:structuredClone(list.tracks),index:0,nextAt:Date.now(),status:'waiting',attempts:0};
    this.playlistRuns.set(run.id,run);
    try {if(this.reminderPersist)await this.reminderPersist();}catch{this.playlistRuns.delete(run.id);await this.sendMessage(uid,'ما گدرت أحفظ التشغيل، ما انرسلت أغنية. حاول مرة ثانية.');return;}
    await this.processPlaylist(run);
    this.scheduleLocalQuizTimer();
  }
  public getNextPlaylistDeadline():number|null {return PL.nextPlaylistDeadline(this.playlistRuns.values());}
  public async processPlaylists():Promise<void> {
    for(const r of this.playlistRuns.values()) if((r.status==='waiting'||r.status==='sending')&&r.nextAt<=Date.now()) await this.processPlaylist(r);
  }
  private async processPlaylist(run:PL.PlaylistPlayback):Promise<void> {
    if(this.playlistProcessing.has(run.id)||run.status==='stopped'||run.status==='done')return;
    this.playlistProcessing.add(run.id);
    try {
      if(run.status==='sending') {
        // Telegram has no idempotency key. After an interrupted send, do not duplicate it.
        run.status='stopped'; if(this.reminderPersist)await this.reminderPersist();
        await this.sendMessage(run.starter,'⚠️ توقف نشر القائمة لأن نتيجة إرسال أغنية قبل إعادة التشغيل غير مؤكدة. افحص المحادثة قبل إعادة التشغيل.'); return;
      }
      const track=run.tracks[run.index]; if(!track||!PL.validTrack(track.fileId,track.duration)){run.status='stopped';if(this.reminderPersist)await this.reminderPersist();await this.sendMessage(run.starter,'توقف النشر: ملف أو مدة الأغنية غير صالحة.');return;}
      run.status='sending';run.nextAt=Date.now()+60_000;
      try {if(this.reminderPersist)await this.reminderPersist();}catch(e){run.status='waiting';run.nextAt=Date.now()+10000;throw e;}
      if(run.status!=='sending')return;
      let response:any; let unknown=false;
      try {const r=await fetch(`https://api.telegram.org/bot${this.token}/sendAudio`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:run.chatId,audio:track.fileId,reply_markup:{inline_keyboard:[[{text:'⏹ إيقاف نشر القائمة',callback_data:`pl:stop:${run.id}`}]]}}),signal:AbortSignal.timeout(25000)});response=await r.json();if(r.status>=500||(response?.ok!==true&&response?.ok!==false)||(!r.ok&&response?.ok!==false))unknown=true;}catch{unknown=true;}
      if(run.status!=='sending')return; // A stop during an in-flight network call prevents subsequent songs.
      if(unknown) {run.status='stopped';if(this.reminderPersist)await this.reminderPersist();await this.sendMessage(run.starter,'⚠️ نتيجة إرسال الأغنية غير مؤكدة؛ أوقفت البقية حتى ما تتكرر. افحص المحادثة.');return;}
      if(!response?.ok){
        run.attempts++; if(run.attempts>=3){run.status='stopped';if(this.reminderPersist)await this.reminderPersist();await this.sendMessage(run.starter,'⚠️ تعذر إرسال أغنية بعد عدة محاولات، فتوقف نشر القائمة. تأكد من صلاحيات البوت والملف.');return;}
        run.status='waiting';run.nextAt=Date.now()+Math.max(30,Math.min(86400,Number(response?.parameters?.retry_after)||30))*1000;
        if(this.reminderPersist)await this.reminderPersist();return;
      }
      run.index++;run.attempts=0;
      if(run.index>=run.tracks.length){run.status='done';}else{run.status='waiting';run.nextAt=Date.now()+track.duration*1000;}
      if(this.reminderPersist)await this.reminderPersist();
    } finally {this.playlistProcessing.delete(run.id); if(run.status==='done'||run.status==='stopped') this.playlistRuns.delete(run.id);}
  }
  private async playlistCanStop(run:PL.PlaylistPlayback,uid:string):Promise<boolean> {
    if(uid===run.starter||uid===run.owner)return true;
    if(Number(run.chatId)>0)return false;
    const member=await this.playlistMemberStatus(run.chatId,uid);return Boolean(member&&(member.status==='creator'||member.status==='administrator'));
  }
  private async stopPlaylist(run:PL.PlaylistPlayback,uid:string):Promise<boolean> {
    if(run.status==='done'||run.status==='stopped'||!(await this.playlistCanStop(run,uid)))return false;
    const previous=run.status;run.status='stopped';
    try {if(this.reminderPersist)await this.reminderPersist();}catch{run.status=previous;this.playlistRuns.set(run.id,run);throw new Error('stop persistence failed');}
    this.playlistRuns.delete(run.id);return true;
  }
  private async stopPlaylistsInChat(message:TelegramMessage):Promise<void> {
    const uid=String(message.from?.id||'');if(!uid)return;
    const runs=[...this.playlistRuns.values()].filter(r=>r.chatId===String(message.chat.id)&&(r.status==='waiting'||r.status==='sending'));
    let stopped=0;for(const run of runs)if(await this.stopPlaylist(run,uid))stopped++;
    await this.sendMessage(String(message.chat.id),stopped?'⏹ توقف نشر باقي الأغاني.':'ماكو تشغيل تملك صلاحية إيقافه.');this.scheduleLocalQuizTimer();
  }
  private async playlistCallback(cb:TelegramCallbackQuery,data:string):Promise<void> {
    const uid=String(cb.from.id);const [,op,id,arg]=data.split(':');
    if(op==='stop'){
      const run=this.playlistRuns.get(id);try {if(!run||!(await this.stopPlaylist(run,uid))){await this.answerCallbackQuery(cb.id,'التشغيل انتهى أو ما عندك صلاحية.',true);return;}} catch {await this.answerCallbackQuery(cb.id,'تعذر حفظ الإيقاف، حاول مرة ثانية.',true);return;}
      await this.answerCallbackQuery(cb.id,'توقف نشر باقي الأغاني.');return;
    }
    if(cb.message?.chat.type!=='private'||String(cb.message.chat.id)!==uid){await this.answerCallbackQuery(cb.id,'افتح البوت بالخاص أولاً.',true);return;}
    await this.answerCallbackQuery(cb.id,'');
    if(data==='svc:playlists'||op==='home'){this.playlistDrafts.delete(uid);await this.playlistHome(uid);return;}
    if(op==='new'){this.playlistDrafts.set(uid,{step:'name',at:Date.now()});await this.sendMessage(uid,'اكتب اسم القائمة، أو اكتب إلغاء.');return;}
    if(op==='running'){
      const runs=[...this.playlistRuns.values()].filter(r=>(r.owner===uid||r.starter===uid)&&(r.status==='waiting'||r.status==='sending'));
      const kb=runs.map(r=>[{text:`⏹ إيقاف ${this.playlists.get(r.listId)?.name||'قائمة'} (${r.chatId})`,callback_data:`pl:stop:${r.id}`}]);kb.push([{text:'🔙 قوائمي',callback_data:'pl:home'}]);await this.sendMessage(uid,runs.length?'اختار التشغيل اللي تريد توقفه:':'ما عندك قائمة شغالة حالياً.',kb);return;
    }
    const list=this.playlists.get(id);if(!list||!PL.playlistAllowed(list,uid)){await this.sendMessage(uid,'القائمة غير موجودة أو ما عندك صلاحية.');return;}
    const owner=list.owner===uid;
    if(op==='view'||op==='done'){this.playlistDrafts.delete(uid);await this.playlistView(uid,list);return;}
    if(op==='add'&&PL.playlistAllowed(list,uid,'add')){this.playlistDrafts.set(uid,{step:'audio',listId:id,at:Date.now()});await this.sendMessage(uid,'أرسل الأغاني كملفات صوتية من تيليجرام، وحدة وحدة. مدة الملف لازم تكون معروفة.',[[{text:'✅ تم',callback_data:`pl:done:${id}`}]]);return;}
    if(op==='invite'&&owner){const bot=await this.getBotUsername();if(!bot){await this.sendMessage(uid,'تعذر إنشاء الرابط.');return;}await this.sendMessage(uid,`🔗 رابط الدعوة:\nhttps://t.me/${bot}?start=playlist_${id}\nأي شخص عنده الرابط يگدر ينضم. تگدر تطرده وتحدد صلاحياته.`);return;}
    if(op==='members'&&owner){const kb=list.members.map((m,i)=>[{text:`${m.name} · ${m.add?'➕✅':'➕❌'} ${m.remove?'🗑✅':'🗑❌'} ${m.reorder?'↕️✅':'↕️❌'}`,callback_data:`pl:member:${id}:${m.id}`}]);kb.push([{text:'🔙 القائمة',callback_data:`pl:view:${id}`}]);await this.sendMessage(uid,'اختار العضو حتى تعدل صلاحياته أو تطرده.',kb);return;}
    if(op==='member'&&owner){const m=list.members.find(member=>member.id===arg);if(!m){await this.sendMessage(uid,'العضو غير موجود.');return;}const key=`${id}:${m.id}`;await this.sendMessage(uid,`👤 ${this.mdSafe(m.name)}`,[ [{text:`إضافة ${m.add?'✅':'❌'}`,callback_data:`pl:permadd:${key}`},{text:`حذف ${m.remove?'✅':'❌'}`,callback_data:`pl:permremove:${key}`}], [{text:`ترتيب ${m.reorder?'✅':'❌'}`,callback_data:`pl:permreorder:${key}`},{text:'🚫 طرد',callback_data:`pl:kick:${key}`}],[{text:'🔙 الأعضاء',callback_data:`pl:members:${id}`}]]);return;}
    if(owner&&['permadd','permremove','permreorder','kick'].includes(op)) {const member=list.members.find(m=>m.id===arg);if(!member){await this.sendMessage(uid,'العضو غير موجود.');return;}if(op==='kick'){list.members=list.members.filter(m=>m.id!==arg);if(!list.blocked.includes(arg))list.blocked.push(arg);await this.sendMessage(uid,'تم طرد العضو.');}else{const perm=op.slice(4) as PL.PlaylistPermission;member[perm]=!member[perm];await this.sendMessage(uid,`تم تعديل صلاحية ${this.mdSafe(member.name)}.`);}await this.playlistView(uid,list);return;}
    if(op==='tracks') {const kb:any[][]=[];list.tracks.forEach((track,i)=>{const buttons:any[]=[{text:`${i+1}. ${track.title.slice(0,35)}`,callback_data:'pl:noop'}];if(PL.playlistAllowed(list,uid,'reorder')){if(i>0)buttons.push({text:'⬆️',callback_data:`pl:up:${id}:${track.id}`});if(i<list.tracks.length-1)buttons.push({text:'⬇️',callback_data:`pl:down:${id}:${track.id}`});}if(PL.playlistAllowed(list,uid,'remove'))buttons.push({text:'🗑',callback_data:`pl:remove:${id}:${track.id}`});kb.push(buttons);});kb.push([{text:'🔙 القائمة',callback_data:`pl:view:${id}`}]);await this.sendMessage(uid,'🎼 ترتيب القائمة:',kb);return;}
    if(['up','down','remove'].includes(op)) {const i=list.tracks.findIndex(track=>track.id===arg);if(i<0){await this.sendMessage(uid,'الأغنية غير موجودة.');return;}if(op==='remove'&&PL.playlistAllowed(list,uid,'remove'))list.tracks.splice(i,1);else if(op!=='remove'&&PL.playlistAllowed(list,uid,'reorder')){const j=i+(op==='up'?-1:1);if(j>=0&&j<list.tracks.length)[list.tracks[i],list.tracks[j]]=[list.tracks[j],list.tracks[i]];}else{await this.sendMessage(uid,'ما عندك هاي الصلاحية.');return;}await this.sendMessage(uid,'✅ تم التعديل. افتح ترتيب الأغاني من جديد.',[[{text:'🎼 الترتيب',callback_data:`pl:tracks:${id}`}]]);return;}
    if(op==='play'){await this.startPlaylist(uid,list,uid);return;}
    if(op==='target'){this.playlistDrafts.set(uid,{step:'target',listId:id,at:Date.now()});await this.sendMessageRaw(uid,'اختار قناة أو مجموعة أنت والبوت مشرفين بيها:',{keyboard:[[{text:'📢 اختيار قناة',request_chat:{request_id:5101,chat_is_channel:true,bot_is_member:true}}],[{text:'👥 اختيار مجموعة',request_chat:{request_id:5102,chat_is_channel:false,bot_is_member:true}}]],resize_keyboard:true,one_time_keyboard:true});return;}
    if(op==='leave'&&!owner){list.members=list.members.filter(x=>x.id!==uid);await this.sendMessage(uid,'غادرت القائمة.');return;}
    if(op==='deleteConfirm'&&owner){await this.sendMessage(uid,'تأكيد حذف القائمة؟ التشغيل الحالي يبقى إلى أن توقفه.',[[{text:'🗑 تأكيد الحذف',callback_data:`pl:delete:${id}`}],[{text:'تراجع',callback_data:`pl:view:${id}`}]]);return;}
    if(op==='delete'&&owner){this.playlists.delete(id);await this.sendMessage(uid,'انحذفت القائمة.');return;}
    await this.sendMessage(uid,'ما عندك صلاحية لهذا الإجراء.');
  }

  public getNextReminderDeadline(): number | null {
    let min = Infinity;
    for (const r of this.reminders.values()) {
      if (r.paused) continue;
      for (const at of [r.dueAt, r.nagAt]) if (at) min = Math.min(min, Math.max(at, r.retryAt || 0));
    }
    return Number.isFinite(min) ? min : null;
  }

  /** At-least-once delivery: state is persisted after Telegram responds, so a restart can duplicate a notice. */
  public async processReminders(): Promise<void> {
    if (this.remindersProcessing) return;
    this.remindersProcessing = true;
    try {
      const now = Date.now();
      for (const [id, r] of this.reminders) {
        if (r.done && !r.nagAt && r.deliveredAt && now - r.deliveredAt > 30 * 86400000) this.reminders.delete(id);
      }
      let processed = 0;
      for (const r of this.reminders.values()) {
        if (processed >= 15) break;
        if (r.paused || (r.retryAt && r.retryAt > now) || !((r.dueAt && r.dueAt <= now) || (r.nagAt && r.nagAt <= now))) continue;
        processed++;
        const scheduled = r.dueAt && r.dueAt <= now; const oldDue = r.dueAt; const oldNag = r.nagAt;
        const token = crypto.randomUUID().replace(/-/g, '').slice(0, 10);
        const sent = await this.sendMessage(r.owner, `🔔 ${r.important ? '🔴 ' : ''}*تذكير: ${this.mdSafe(r.title)}*${r.description ? `\n${this.mdSafe(r.description)}` : ''}`, [[{ text: '✅ تم', callback_data: `rem:done:${r.id}:${token}` }, { text: '⏰ تأجيل', callback_data: `rem:snooze:${r.id}:${token}` }]], 'Markdown', 10_000);
        if (this.reminders.get(r.id) !== r || r.paused || r.dueAt !== oldDue || r.nagAt !== oldNag) continue;
        if (!sent?.ok) { r.retryAt = Date.now() + (sent?.error_code === 403 ? 6 * 3600_000 : 60_000); continue; }
        r.retryAt = undefined; r.deliveryToken = token; r.deliveredAt = now;
        if (scheduled) { r.dueAt = r.days.length ? RT.nextReminderOccurrence(now, r.zone, r.hour, r.minute, r.days) || undefined : undefined; r.done = !r.days.length; }
        r.nagAt = r.repeatMinutes ? now + r.repeatMinutes * 60_000 : undefined;
      }
    } finally { this.remindersProcessing = false; }
  }

  /** Accumulate only completed human 1v1 matches; historical matches cannot be inferred. */
  private recordHeadToHead(players: Array<{ id: string; isBot?: boolean }>, winner: string | undefined, game: string): void {
    if (players.length !== 2 || players.some(p => p.isBot || !/^\d+$/.test(p.id)) || players[0].id === players[1].id) return;
    if (winner && !players.some(p => p.id === winner)) return;
    const ids = players.map(p => p.id).sort() as [string, string];
    const key = ids.join(':');
    const record = this.headToHead.get(key) || { players: ids, wins: [0, 0] as [number, number], draws: 0, last: { game, at: 0 } };
    if (winner) record.wins[ids.indexOf(winner)]++;
    else record.draws++;
    record.last = { game, winner, at: Date.now() };
    this.headToHead.set(key, record);
  }

  private async handleHeadToHeadInput(uid: string, input: string): Promise<void> {
    const at = this.pendingHeadToHead.get(uid) || 0;
    if (Date.now() - at > 10 * 60_000) {
      this.pendingHeadToHead.delete(uid);
      await this.sendMessage(uid, 'انتهى وقت البحث. افتح سجل المواجهات مرة ثانية.'); return;
    }
    const value = input.trim();
    let target = '';
    if (/^\d{1,16}$/.test(value)) target = value;
    else if (/^@?[A-Za-z][A-Za-z0-9_]{3,31}$/.test(value)) {
      const name = value.replace(/^@/, '').toLowerCase();
      const matches = Array.from(this.users.values()).filter(u => u.username?.toLowerCase() === name);
      if (matches.length === 1) target = matches[0].id;
    }
    if (!target || target === uid) {
      await this.sendMessage(uid, target === uid ? 'هذا آيديك، أرسل آيدي صديقك.' : 'ما لكيت حساب مؤكد بهذا اليوزر. جرّب آيدي صديقك أو يوزره الصحيح.'); return;
    }
    this.pendingHeadToHead.delete(uid);
    const ids = [uid, target].sort();
    const record = this.headToHead.get(ids.join(':'));
    if (!record) {
      await this.sendMessage(uid, 'ماكو مواجهات مسجلة بيناتكم لحد الآن. السجل يبدأ من تفعيل الميزة ويشمل الألعاب المدعومة فقط.'); return;
    }
    const friend = this.users.get(target)?.name || `المستخدم ${target}`;
    const myWins = record.wins[ids.indexOf(uid)];
    const friendWins = record.wins[ids.indexOf(target)];
    const lastWinner = record.last.winner === uid ? 'إنت' : record.last.winner === target ? friend : 'تعادل';
    const total = myWins + friendWins + record.draws;
    await this.sendMessage(uid, `🏆 *سجل مواجهاتك ويا ${this.mdSafe(friend)}*\n🎮 المباريات: ${total}\n🥇 انتصاراتك: ${myWins}\n🥈 انتصاراته: ${friendWins}\n🤝 تعادل: ${record.draws}\n\nآخر مواجهة: ${this.mdSafe(record.last.game)} — ${this.mdSafe(lastWinner)}\n\nيشمل المباريات الثنائية المدعومة المسجلة من تفعيل الميزة.`);
  }

  /** Remember/refresh a user we saw in an update. */
  private trackUser(user: TelegramUser, privateStart = false): BotUserRecord {
    const id = String(user.id);
    const name = user.first_name + (user.last_name ? ` ${user.last_name}` : '');
    const now = Date.now();

    const existing = this.users.get(id);
    if (!existing) {
      const fresh: BotUserRecord = {
        id,
        name,
        username: user.username,
        firstSeen: now,
        lastSeen: now,
        started: privateStart,
        blocked: false,
        banned: false,
        actions: 1
      };
      this.users.set(id, fresh);
      return fresh;
    }

    existing.name = name;
    existing.username = user.username;
    existing.lastSeen = Date.now();
    existing.actions += 1;
    if (privateStart) existing.started = true;
    this.users.set(id, existing);
    return existing;
  }

  /**
   * Ban / unban a user. A banned user gets absolutely nothing from the bot:
   * every update he sends is dropped before it is processed.
   */
  private async setBanned(userId: string, banned: boolean) {
    const rec = this.users.get(String(userId));
    if (!rec) return;
    rec.banned = banned;
    rec.lastSeen = Date.now();
    this.users.set(rec.id, rec);
  }

  /** Keep the reply→user map small (only the newest entries matter). */
  private trimInboxMap() {
    const max = 300;
    if (this.inboxMap.size <= max) return;
    const extra = this.inboxMap.size - max;
    const keys = Array.from(this.inboxMap.keys());
    for (let i = 0; i < extra; i++) {
      this.inboxMap.delete(keys[i]);
      this.inboxRaw.delete(keys[i]);
    }
  }

  /**
   * Send one message a user wrote to the bot into the owner's private chat.
   *
   * The owner sees the text, the sender's id and his name as a BLUE link, and
   * he can simply reply to that message with «حظر» to ban the sender.
   */
  private async forwardToOwnerInbox(message: TelegramMessage, sender: TelegramUser, warn = false) {
    if (!this.ownerId || !this.ownerInbox) return;
    if (message.chat.type !== 'private') return;
    if (this.isOwner(sender.id)) return;
    // Game messages (the captain typing his clue) are not "inbox" messages.
    if (
      this.awaitingClueWord.has(String(sender.id)) ||
      this.pendingClueWord.has(String(sender.id))
    ) {
      return;
    }

    const rec = this.trackUser(sender, false);
    const now = Date.now();
    // Very light anti-flood: at most one delivered message per 2 seconds.
    if (rec.lastForward && now - rec.lastForward < 2000) return;
    rec.lastForward = now;
    this.users.set(rec.id, rec);

    let body: string;
    if (message.text) {
      const raw = message.text.length > 2500 ? message.text.slice(0, 2500) + '…' : message.text;
      body = this.escapeMd(raw);
    } else if (message.photo) body = '🖼️ _صورة_';
    else if (message.sticker) body = `🎭 _ملصق_${message.sticker.emoji ? ' ' + message.sticker.emoji : ''}`;
    else if (message.voice) body = '🎤 _رسالة صوتية_';
    else if (message.video_note) body = '⭕ _فيديو دائري_';
    else if (message.video) body = '🎬 _فيديو_';
    else if (message.audio) body = '🎵 _تسجيل صوتي_';
    else if (message.animation) body = '🎞️ _صورة متحركة_';
    else if (message.document) body = '📎 _ملف_';
    else if (message.location) body = '📍 _موقع_';
    else if (message.contact) body = '👤 _جهة اتصال_';
    else body = '📨 _رسالة_';

    const header =
      `📨 *رسالة جديدة للبوت*\n` +
      (warn ? `⚠️ *يبدو بيها كلام مسيء* — راجعها وقرّر.\n` : '') +
      `👤 ${this.linkUser(rec)}\n` +
      `🆔 \`${rec.id}\`\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `${body}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `↩️ ردّ على هذه الرسالة واكتب *حظر* حتى تحظره.`;

    const sent = await this.sendMessage(String(this.ownerId), header);
    const sentId = sent?.result?.message_id;
    if (sentId) {
      this.inboxMap.set(String(sentId), rec.id);
      if (message.text) this.inboxRaw.set(String(sentId), message.text);
      this.trimInboxMap();
    }

    // Media: send a copy as well, so the owner really sees what was sent.
    if (!message.text && sentId) {
      const copy = await this.copyMessage(String(this.ownerId), String(message.chat.id), message.message_id);
      const copyId = copy?.result?.message_id;
      if (copyId) {
        this.inboxMap.set(String(copyId), rec.id);
        this.trimInboxMap();
      }
    }
  }

  /** «المقاعد الفاضية: 🔵 عميل — 🔴 جاسوس» — يخلي الرد واضح لكل واحد. */
  private freeSeatsText(game: CodenamesGame): string {
    const parts: string[] = [];
    for (const team of ['blue', 'red'] as Team[]) {
      const list = game.players.filter(p => p.team === team);
      const free: string[] = [];
      if (!list.some(p => p.role === 'spymaster')) free.push('جاسوس 🕵️');
      if (!list.some(p => p.role === 'operative')) free.push('عميل 👤');
      const teamName = team === 'blue' ? '🔵' : '🔴';
      parts.push(`${teamName} ${free.length ? free.join(' + ') : 'مكتمل ❌'}`);
    }
    return `المقاعد الفاضية: ${parts.join(' | ')}`;
  }

  /** كل المقاعد الأربعة ماخوذة؟ (جاسوس + عميل بكل فريق) */
  private lobbyIsFull(game: CodenamesGame): boolean {
    return (['blue', 'red'] as Team[]).every(
      team =>
        game.players.some(p => p.team === team && p.role === 'spymaster') &&
        game.players.some(p => p.team === team && p.role === 'operative')
    );
  }

  /** Remember/refresh a group or channel the bot lives in. */
  private trackChat(chat?: TelegramChat) {
    if (!chat || chat.type === 'private') return;
    this.chats.set(String(chat.id), {
      id: String(chat.id),
      type: chat.type,
      title: chat.title || 'بدون اسم',
      lastSeen: Date.now()
    });
  }

  public isOwner(userId?: string | number): boolean {
    return Boolean(userId && this.ownerId && String(userId) === String(this.ownerId));
  }

  /** Send an alert to the bot owner. */
  private async notifyOwner(text: string) {
    if (!this.ownerId) return undefined;
    return await this.sendMessage(this.ownerId, text);
  }

  /**
   * Set the owner manually (used by the worker when the OWNER_ID variable is
   * configured). There is NO auto-detection: the dashboard belongs to exactly
   * one Telegram account.
   */
  public setOwnerId(ownerId?: string | number) {
    if (ownerId === undefined || ownerId === null || ownerId === '') return;
    this.ownerId = String(ownerId);
  }

  /**
   * A private message to a user failed. "blocked" means he blocked the bot —
   * the owner wants to know that.
   */
  private async noteDmFailure(userId: string, description?: string) {
    if (!this.ownerId || String(userId) === this.ownerId) return;
    const rec = this.users.get(String(userId));
    if (!rec) return;

    const desc = String(description || '').toLowerCase();
    const blocked =
      desc.includes('blocked') || desc.includes('deactivated') || desc.includes('kicked');
    if (!blocked) return;
    if (rec.blocked && rec.blockNotified) return;

    rec.blocked = true;
    rec.blockNotified = true;
    rec.lastSeen = Date.now();
    this.users.set(String(userId), rec);

    if (this.ownerAlerts) {
      await this.notifyOwner(`🚫 ${this.linkUser(rec)} حظر البوت!`);
    }
  }

  /** Compact human date (UTC) used inside the dashboard. */
  private stamp(ts: number): string {
    if (!ts) return '—';
    return new Date(ts).toISOString().replace('T', ' ').slice(0, 16);
  }

  /** The full statistics text. */
  private async buildDashboardText(): Promise<string> {
    const users = Array.from(this.users.values());
    const started = users.filter(u => u.started).length;
    const blocked = users.filter(u => u.blocked).length;
    const banned = users.filter(u => u.banned).length;

    const chats = Array.from(this.chats.values());
    const channels = chats.filter(c => c.type === 'channel');
    const groups = chats.filter(c => c.type === 'group' || c.type === 'supergroup');

    // In how many of those channels is the bot an admin?
    let adminIn = 0;
    if (this.botInfo?.id && channels.length) {
      for (const channel of channels.slice(0, 8)) {
        const admins = await this.getChatAdministrators(channel.id);
        if (admins.some(a => String(a?.user?.id) === String(this.botInfo.id))) adminIn += 1;
      }
    }

    return (
      `📊 *إحصائيات البوت*\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `👥 *المستخدمون:* ${users.length}\n` +
      `✅ شغّلوا البوت: ${started}\n` +
      `🚫 حظروا البوت: ${blocked}\n` +
      `🛑 حظرتهم إنت: ${banned}\n` +
      `📨 وصول رسائل الناس إلك: ${this.ownerInbox ? 'مفعّل ✅' : 'معطّل ❌'}\n` +
      `🛡️ الحظر التلقائي للسباب: ${this.autoBan ? 'مفعّل ✅' : 'معطّل ❌'}\n\n` +
      `💬 *المحادثات:* ${chats.length}\n` +
      `📣 القنوات: ${channels.length} — البوت مشرف بـ ${adminIn}\n` +
      `👥 المجموعات: ${groups.length}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `📊 إحصائيات الألعاب: من زر «📊 إحصائيات الألعاب» تحت.\n` +
      `🕒 آخر تحديث: ${this.stamp(Date.now())}`
    );
  }

  private adminPanelKeyboard(): any[][] {
    const users = Array.from(this.users.values());
    const banned = users.filter(u => u.banned).length;
    const blocked = users.filter(u => u.blocked).length;

    return [
      [{ text: '🔄 تحديث الإحصائيات', callback_data: 'admin:stats' }],
      [{ text: '🖼️ تثبيت وإرسال لوغو البوت (1024×1024)', callback_data: 'admin:avatar' }],
      [{ text: '📊 إحصائيات الألعاب', callback_data: 'gstat:main' }],
      [
        { text: `👥 المستخدمون (${users.length})`, callback_data: 'admin:list:all:0' },
        { text: `🛑 المحظورون (${banned})`, callback_data: 'admin:list:banned:0' }
      ],
      [
        { text: `🚫 حظروا البوت (${blocked})`, callback_data: 'admin:list:blocked:0' },
        {
          text: this.ownerInbox ? '📨 رسائل الناس: ✅' : '📴 رسائل الناس: ❌',
          callback_data: 'admin:inbox'
        }
      ],
      [
        {
          text: this.ownerAlerts ? '🔔 الإشعارات: ✅' : '🔕 الإشعارات: ❌',
          callback_data: 'admin:alerts'
        },
        {
          text: this.autoBan ? '🛡️ الحظر التلقائي: ✅' : '🛡️ الحظر التلقائي: ❌',
          callback_data: 'admin:autoban'
        }
      ]
    ];
  }

  /** Show/refresh the owner dashboard. */
  private async sendAdminPanel(chatId: string, messageId?: number) {
    const body = `👑 *لوحة تحكم صاحب البوت*\n\n${await this.buildDashboardText()}`;
    const keyboard = this.adminPanelKeyboard();

    if (messageId) {
      const res = await this.editMessageText(chatId, messageId, body, keyboard);
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
    await this.sendMessage(chatId, body, keyboard);
  }

  /** A page of the users list (all / banned / blocked). */
  private async sendUserList(
    chatId: string,
    messageId: number | undefined,
    kind: string,
    page: number
  ) {
    let list = Array.from(this.users.values()).sort((a, b) => b.lastSeen - a.lastSeen);
    if (kind === 'blocked') list = list.filter(u => u.blocked);
    if (kind === 'banned') list = list.filter(u => u.banned);

    const perPage = 8;
    const totalPages = Math.max(1, Math.ceil(list.length / perPage));
    const safePage = Math.min(Math.max(0, page), totalPages - 1);
    const slice = list.slice(safePage * perPage, safePage * perPage + perPage);

    const title =
      kind === 'blocked' ? '🚫 اللي حظروا البوت' : kind === 'banned' ? '🛑 المحظورون عندك' : '👥 المستخدمون';

    const keyboard: any[][] = slice.map(u => [
      {
        text: `${u.banned ? '🛑' : u.blocked ? '🚫' : u.started ? '✅' : '▪️'} ${u.name}${u.username ? ` (@${u.username})` : ''}`,
        callback_data: `admin:u:${u.id}`
      }
    ]);

    if (totalPages > 1) {
      const nav: any[] = [];
      if (safePage > 0) nav.push({ text: '⬅️', callback_data: `admin:list:${kind}:${safePage - 1}` });
      nav.push({ text: `${safePage + 1}/${totalPages}`, callback_data: 'admin:noop' });
      if (safePage < totalPages - 1) nav.push({ text: '➡️', callback_data: `admin:list:${kind}:${safePage + 1}` });
      keyboard.push(nav);
    }
    keyboard.push([{ text: '🔙 اللوحة', callback_data: 'admin:panel' }]);

    const body =
      `👑 *لوحة تحكم صاحب البوت*\n\n` +
      (list.length === 0
        ? `_لا أحد هنا._`
        : `${title} — *${list.length}*\n👇 اضغط على أي اسم حتى تشوف تفاصيله وتتحكم بيه.`);

    if (messageId) {
      const res = await this.editMessageText(chatId, messageId, body, keyboard);
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
    await this.sendMessage(chatId, body, keyboard);
  }

  /** One user's details + the control buttons. */
  private async sendUserDetail(chatId: string, messageId: number | undefined, targetId: string) {
    const u = this.users.get(String(targetId));
    if (!u) {
      if (messageId) await this.editMessageText(chatId, messageId, '⚠️ هذا المستخدم مو موجود بالقائمة.');
      return;
    }

    const body =
      `👤 ${this.linkUser(u)}\n` +
      `━━━━━━━━━━━━━━━━━━━\n` +
      `🆔 \`${u.id}\`\n` +
      `📅 أول ظهور: ${this.stamp(u.firstSeen)}\n` +
      `🕒 آخر نشاط: ${this.stamp(u.lastSeen)}\n` +
      `🔁 عدد التفاعلات: ${u.actions}\n` +
      `✅ شغّل البوت: ${u.started ? 'نعم' : 'لا'}\n` +
      `🚫 هو حظر البوت: ${u.blocked ? 'نعم' : 'لا'}\n` +
      `🛑 حظرته إنت: ${u.banned ? 'نعم — البوت يتجاهله' : 'لا'}`;

    const keyboard: any[][] = [
      [{ text: '🔗 افتح حسابه', url: `tg://user?id=${u.id}` }],
      [
        {
          text: u.banned ? '✅ امسح الحظر' : '🛑 احظره',
          callback_data: `admin:ban:${u.id}`
        }
      ],
      [{ text: '🔙 اللوحة', callback_data: 'admin:panel' }]
    ];

    const full = `👤 *تفاصيل المستخدم*\n\n${body}`;

    if (messageId) {
      const res = await this.editMessageText(chatId, messageId, full, keyboard);
      if (res?.ok || String(res?.description || '').includes('not modified')) return;
    }
    await this.sendMessage(chatId, full, keyboard);
  }

  /** Telegram API: getChatAdministrators (used to find the lobby owner inside channels). */
  private async getChatAdministrators(chatId: string): Promise<any[]> {
    if (!this.token) return [];
    try {
      const res = await fetch(
        `https://api.telegram.org/bot${this.token}/getChatAdministrators?chat_id=${encodeURIComponent(chatId)}`
      );
      const data: any = await res.json();
      return data?.ok ? data.result || [] : [];
    } catch (e) {
      console.error('getChatAdministrators failed:', e);
      return [];
    }
  }

  /**
   * Who owns the lobby?
   * In groups it is whoever sent the message. Channel posts have no `from`,
   * so we fall back to the first chat administrator.
   */
  private async resolveCreator(chatId: string, message: TelegramMessage): Promise<number | string | undefined> {
    if (message.from?.id) return message.from.id;
    if (message.chat.type === 'channel') {
      const admins = await this.getChatAdministrators(chatId);
      const owner = admins.find(a => a?.user?.id)?.user?.id;
      if (owner) return owner;
    }
    return (message as any).sender_chat?.id;
  }

  /**
   * Telegram API: sendMessage with a custom reply_markup (reply keyboard, force reply, ...)
   */
  public async sendMessageRaw(chatId: string, text: string, replyMarkup?: any): Promise<any> {
    if (!this.token) return null;
    try {
      const body: any = {
        chat_id: chatId,
        text,
        parse_mode: 'Markdown'
      };
      if (replyMarkup) body.reply_markup = replyMarkup;

      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      return await res.json();
    } catch (e) {
      console.error('sendMessageRaw failed:', e);
      return null;
    }
  }

  /**
   * Telegram API: copyMessage (used to show the owner the media people send)
   */
  public async copyMessage(toChatId: string, fromChatId: string, messageId: number): Promise<any> {
    if (!this.token) return null;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/copyMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: toChatId,
          from_chat_id: fromChatId,
          message_id: messageId
        })
      });
      return await res.json();
    } catch (e) {
      console.error('copyMessage failed:', e);
      return null;
    }
  }

  /**
   * Telegram API: deleteMessage (used when re-sharing a fresh lobby into a channel)
   */
  /**
   * يحذف رسالة لعبة منتهية قبل ما تنزل اللعبة الجديدة برسالة جديدة نظيفة.
   * الحذف «أفضل جهد»: لو فشل (صلاحيات، أقدم من 48 ساعة، رسالة إنلاين) نكمل عادي.
   */
  private async retireFinishedBoard(
    chatId: string,
    messageId?: number | string | null,
    inlineMessageId?: string | null
  ): Promise<boolean> {
    const numeric = Number(messageId);
    if (!chatId || !numeric || numeric <= 0 || inlineMessageId) return false;
    try {
      const res = await this.deleteMessage(chatId, numeric);
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  /**
   * لعبة جماعية تبدأها بس اللي نشرها.
   * اللوحات القديمة اللي ما بيها ناشر تبقى مفتوحة حتى ما تتعطل.
   */
  private async canHostStartGame(
    cb: TelegramCallbackQuery,
    chatId: string,
    hostId?: string | null
  ): Promise<{ ok: boolean; msg: string }> {
    const userId = String(cb.from.id);
    // Old persisted games without a publisher keep their legacy behaviour.
    // Newly reconstructed boards must not assign the first player as publisher.
    if (!hostId) return { ok: true, msg: '' };
    if (hostId === UNKNOWN_GAME_PUBLISHER) {
      return { ok: false, msg: 'ما گدرت أحدد ناشر اللعبة؛ انشرها من جديد حتى تبدأ.' };
    }
    if (String(hostId) === userId) return { ok: true, msg: '' };
    return { ok: false, msg: '🎮 بس اللي نشر اللعبة يقدر يبدأها' };
  }

  public async deleteMessage(chatId: string, messageId: number): Promise<any> {
    if (!this.token) return null;
    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/deleteMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, message_id: messageId })
      });
      return await res.json();
    } catch (e) {
      console.error('deleteMessage failed:', e);
      return null;
    }
  }

  /**
   * Telegram API: sendMessage
   */
  public async sendMessage(chatId: string, text: string, inlineKeyboard?: any[][], parseMode: string = 'Markdown', timeoutMs?: number): Promise<any> {
    if (!this.token) return null;

    try {
      const body: any = {
        chat_id: chatId,
        text
      };
      if (parseMode) body.parse_mode = parseMode;

      if (inlineKeyboard && inlineKeyboard.length > 0) {
        body.reply_markup = { inline_keyboard: inlineKeyboard };
      }

      const res = await fetch(`https://api.telegram.org/bot${this.token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {})
      });

      const data: any = await res.json();

      // A private message failed (positive id = private user) → learn from it.
      if (!data?.ok && Number(chatId) > 0) {
        await this.noteDmFailure(String(chatId), data?.description);
      }

      return data;
    } catch (e) {
      console.error('sendMessage failed:', e);
      return null;
    }
  }

  /**
   * Telegram API: editMessageText
   */
  public async editMessageText(chatId: string, messageId: number, text: string, inlineKeyboard?: any[][], parseMode: string = 'Markdown'): Promise<any> {
    if (!this.token) return null;

    try {
      const body: any = {
        chat_id: chatId,
        message_id: messageId,
        text,
        parse_mode: parseMode
      };

      if (inlineKeyboard) {
        body.reply_markup = { inline_keyboard: inlineKeyboard };
      }

      let res = await fetch(`https://api.telegram.org/bot${this.token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      let data: any = await res.json();
      if (!data?.ok && data?.error_code === 429) {
        const waitSec = Number(data?.parameters?.retry_after || 0);
        if (waitSec > 0 && waitSec <= 5) {
          await this.sleep(waitSec * 1000 + 150);
          res = await fetch(`https://api.telegram.org/bot${this.token}/editMessageText`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });
          data = await res.json();
        }
      }
      return data;
    } catch (e) {
      return null;
    }
  }

  /** تعديل رسالة أصلها إنلاين (بدون chat_id — بمعرّف الإنلاين فقط) */
  public async editInlineMessageText(inlineMessageId: string, text: string, inlineKeyboard?: any[][], parseMode: string = 'Markdown'): Promise<any> {
    if (!this.token) return null;

    try {
      const body: any = {
        inline_message_id: inlineMessageId,
        text,
        parse_mode: parseMode
      };

      if (inlineKeyboard) {
        body.reply_markup = { inline_keyboard: inlineKeyboard };
      }

      let res = await fetch(`https://api.telegram.org/bot${this.token}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      let data: any = await res.json();
      if (!data?.ok && data?.error_code === 429) {
        const waitSec = Number(data?.parameters?.retry_after || 0);
        if (waitSec > 0 && waitSec <= 5) {
          await this.sleep(waitSec * 1000 + 150);
          res = await fetch(`https://api.telegram.org/bot${this.token}/editMessageText`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
          });
          data = await res.json();
        }
      }
      return data;
    } catch (e) {
      return null;
    }
  }

  /**
   * Telegram API: answerCallbackQuery
   */
  public async answerCallbackQuery(callbackQueryId: string, text?: string, showAlert: boolean = false): Promise<any> {
    if (!this.token) return null;

    try {
      const body: any = {
        callback_query_id: callbackQueryId,
        show_alert: showAlert
      };
      if (text) {
        body.text = text.length > 195 ? text.slice(0, 194) + '…' : text;
      }

      const res = await fetch(`https://api.telegram.org/bot${this.token}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      return await res.json();
    } catch (e) {
      return null;
    }
  }

  /**
   * Telegram API: answerInlineQuery (بطاقات «العب بالقناة» بالإنلاين)
   */
  public async answerInlineQuery(queryId: string, results: any[], button?: { text: string; start_parameter: string } | { text: string; web_app: { url: string } }): Promise<any> {
    if (!this.token) return null;

    try {
      const res = await fetch(`https://api.telegram.org/bot${this.token}/answerInlineQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inline_query_id: queryId,
          results,
          cache_time: 0, is_personal: true, ...(button ? { button } : {})
        })
      });
      return await res.json();
    } catch (e) {
      return null;
    }
  }

  /**
   * Allow Simulator to inject simulated games directly into engine
   */
  public simulateAction(chatId: string, action: string, payload: any): any {
    let game = this.games.get(chatId);
    if (!game) {
      game = CodenamesEngine.createLobby(chatId, payload.chatTitle || 'مجموعة تجريبية', payload.wordPack || 'arabic_standard');
      this.games.set(chatId, game);
    }

    if (action === 'new_game') {
      game = CodenamesEngine.createLobby(chatId, payload.chatTitle || 'مجموعة تجريبية', payload.wordPack || 'arabic_standard');
      this.games.set(chatId, game);
      return { success: true, game };
    }

    if (action === 'join') {
      const res = CodenamesEngine.joinGame(game, payload.player);
      if (res.success) this.games.set(chatId, res.game);
      return res;
    }

    if (action === 'start') {
      const res = CodenamesEngine.startGame(game, this.customWords);
      if (res.success) this.games.set(chatId, res.game);
      return res;
    }

    if (action === 'clue') {
      const res = CodenamesEngine.giveClue(game, payload.word, payload.count, payload.spymasterName);
      if (res.success) this.games.set(chatId, res.game);
      return res;
    }

    if (action === 'guess') {
      const res = CodenamesEngine.guessCard(game, payload.cardId, payload.operativeName, payload.operativeTeam);
      if (res.success) {
        this.games.set(chatId, res.game);
        if (res.game.status === 'game_over') {
          this.recordFinishedGame(res.game);
        }
      }
      return res;
    }

    if (action === 'pass') {
      const res = CodenamesEngine.passTurn(game, payload.operativeName);
      if (res.success) this.games.set(chatId, res.game);
      return res;
    }

    if (action === 'record_finish' || action === 'record_game') {
      if (payload.game && payload.game.status === 'game_over') {
        this.recordFinishedGame(payload.game);
        return { success: true, message: 'Game recorded' };
      }
      return { success: false, message: 'Game is not over' };
    }

    if (action === 'sample_match') {
      const sample = this.addSampleFinishedGame();
      return { success: true, match: sample };
    }

    return { success: false, message: 'إجراء غير معروف' };
  }
}

export const telegramBot = new TelegramBotManager(process.env.TELEGRAM_BOT_TOKEN);
