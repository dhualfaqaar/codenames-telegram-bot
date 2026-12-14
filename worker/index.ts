/**
 * Cloudflare Worker entry point for the Codenames Telegram bot.
 *
 * Telegram delivers updates to this Worker through a webhook.
 * All game state lives inside a single Durable Object instance ("main"),
 * which keeps the games in memory and persists them to its own storage,
 * so the bot stays online 24/7 with no server that can sleep.
 */
import { TelegramBotManager } from '../server/telegramBot';
import { PartitionedBotState } from '../src/services/partitionedBotState';
import { SUDOKU_MINI_APP_HTML } from '../src/services/sudokuMiniApp';
import { interactiveGamesMiniAppHtml } from '../src/services/interactiveGamesMiniApp';
import { BOT_AVATAR_JPG_BASE64 } from '../src/assets/botAvatarBase64';
import { CHESS_HERO_JPG_BASE64, DRAWING_HERO_JPG_BASE64, SUDOKU_HERO_JPG_BASE64 } from '../src/assets/gameArtBase64';
import { InteractiveGameRooms } from '../src/services/interactiveGameRooms';
import { StudyRooms } from '../src/services/studyRooms';
import { WhoKnowsProfiles } from '../src/services/whoKnowsProfiles';
import { WhoKnowsDuels } from '../src/services/whoKnowsDuels';
import { WhoKnowsChallenges } from '../src/services/whoKnowsChallenges';
import { sendWhoKnowsSupport } from '../src/services/whoKnowsSupport';
import { guestKey } from '../src/services/whoKnowsAccount';
import { WhoKnowsNative } from '../src/services/whoKnowsNative';
import { AmongUsRooms } from '../src/services/amongUsRooms';
import { amongUsMiniAppHtml } from '../src/services/amongUsMiniApp';
import { BOOKS_BUILD, BUILD_FEATURES, BUILD_STORAGE_KEY, BUILD_TAG, INTERACTIVE_APP_BUILD } from '../src/services/buildInfo';


interface Env {
  TELEGRAM_BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  /** Where Telegram must deliver updates (defaults to this Worker's URL). */
  WEBHOOK_URL?: string;
  /** True only for isolated Worker Previews; external Telegram integrations stay disabled. */
  PREVIEW_MODE?: string;
  DEPLOYMENT_ENV?: string;
  /** Optional: Telegram id of the bot owner (otherwise it is auto-detected). */
  OWNER_ID?: string;
  GEMINI_API_KEY?: string;
  /** Redact a legacy secret if it remains configured, although recognition was removed. */
  AUDD_API_TOKEN?: string;
  OPEN_SUBTITLES_API_KEY?: string;
  OPEN_SUBTITLES_USER_AGENT?: string;
  /** Legacy secret may remain configured; redact it even though it is unused. */
  UPLOAD_POST_API_KEY?: string;
  BOT_STATE: any;
  ASSETS?: { fetch(request: Request): Promise<Response> };
}

const DEFAULT_WEBHOOK_URL = 'https://codenames-telegram-bot.codenames-dhualfaqaar.workers.dev';

// Staging is fail-closed: never make mutating Telegram calls until getMe proves
// this token is the separately created test bot. No network calls use the main bot.
const TEST_BOT_USERNAME = 'hshshshshhshshhhdhbot';
const TEST_WEBHOOK_URL = 'https://codenames-telegram-bot-test.m85-iraq.workers.dev';
const testerKey=(uid:string)=>`test:approved:${uid}`;
// Successful identity checks are reused briefly for this exact isolated config.
// Different tokens/configurations never share a result; failures are never cached.
let testIdentityCache:{key:string;expires:number}|null=null;
async function testBotConfigured(env: Env): Promise<boolean> {
  if (env.DEPLOYMENT_ENV !== 'test' || env.PREVIEW_MODE === 'true') return true;
  if (env.WEBHOOK_URL !== TEST_WEBHOOK_URL || !env.TELEGRAM_BOT_TOKEN ||
      !/^[A-Za-z0-9_-]{1,256}$/.test(env.WEBHOOK_SECRET || '') || !/^[1-9]\d{0,19}$/.test(env.OWNER_ID || '')) return false;
  const key=JSON.stringify([env.TELEGRAM_BOT_TOKEN,env.WEBHOOK_URL,env.WEBHOOK_SECRET,env.OWNER_ID]);
  if(testIdentityCache?.key===key && testIdentityCache.expires>Date.now())return true;
  try{
    const response=await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getMe`, {redirect:'manual', signal:AbortSignal.timeout(6000)});
    const body:any=await response.json();
    const valid=response.ok && body?.ok===true && body.result?.is_bot===true &&
      String(body.result?.username || '').toLowerCase()===TEST_BOT_USERNAME &&
      String(body.result?.id || '') === env.TELEGRAM_BOT_TOKEN.split(':')[0];
    if(valid)testIdentityCache={key,expires:Date.now()+15000};
    return valid;
  }catch{return false}
}

/** Diagnostic logs must never include credentials or request URLs. */
function safeRuntimeError(error: unknown, env: Partial<Env>): string {
  const message = error && typeof error === 'object' && typeof (error as any).message === 'string'
    ? (error as any).message : String(error ?? 'unknown error');
  let detail = message || '(empty error message)';
  for (const secret of [env.TELEGRAM_BOT_TOKEN, env.WEBHOOK_SECRET, env.GEMINI_API_KEY, env.AUDD_API_TOKEN, env.OPEN_SUBTITLES_API_KEY, env.UPLOAD_POST_API_KEY]) {
    if (secret && secret.length >= 4) detail = detail.split(secret).join('[redacted]');
  }
  return detail.replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/\b\d{5,}:[A-Za-z0-9_-]{20,}\b/g, '[redacted]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/[\r\n\t]+/g, ' ').slice(0, 600);
}

/** Log strings explicitly: serializing Error objects can lose their message. */
function logRuntimeFailure(stage: string, error: unknown, env: Partial<Env>): void {
  const value = error && typeof error === 'object' ? error as { name?: unknown; cause?: unknown } : null;
  const name = typeof value?.name === 'string' ? safeRuntimeError(value.name, env).slice(0, 80) : typeof error;
  const cause = value?.cause === undefined ? undefined : safeRuntimeError(value.cause, env);
  console.error(stage, JSON.stringify({ name, message: safeRuntimeError(error, env), ...(cause === undefined ? {} : { cause }) }));
}

async function verifyTelegramWebAppInitData(initData: string, botToken: string): Promise<{ id: string; name: string; username: string } | null> {
  if (!initData || initData.length > 8192 || !botToken) return null;
  try {
    const params = new URLSearchParams(initData);
    const suppliedHash = (params.get('hash') || '').toLowerCase();
    const authDate = Number(params.get('auth_date'));
    if (!/^[a-f0-9]{64}$/.test(suppliedHash) || !Number.isFinite(authDate) || Math.abs(Date.now() / 1000 - authDate) > 86400) return null;
    const userJson = params.get('user');
    if (!userJson) return null;
    const telegramUser = JSON.parse(userJson);
    if (!telegramUser?.id || !/^\d{5,}$/.test(String(telegramUser.id))) return null;

    const checkString = Array.from(params.entries())
      .filter(([key]) => key !== 'hash')
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');
    const encoder = new TextEncoder();
    const algorithm = { name: 'HMAC', hash: 'SHA-256' };
    const secretBase = await crypto.subtle.importKey('raw', encoder.encode('WebAppData'), algorithm, false, ['sign']);
    const secret = await crypto.subtle.sign('HMAC', secretBase, encoder.encode(botToken));
    const dataKey = await crypto.subtle.importKey('raw', secret, algorithm, false, ['sign']);
    const digest = new Uint8Array(await crypto.subtle.sign('HMAC', dataKey, encoder.encode(checkString)));
    const calculatedHash = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    let mismatch = 0;
    for (let i = 0; i < 64; i++) mismatch |= calculatedHash.charCodeAt(i) ^ suppliedHash.charCodeAt(i);
    if (mismatch !== 0) return null;
    const fullName = [telegramUser.first_name, telegramUser.last_name]
      .filter((part: unknown) => typeof part === 'string' && String(part).trim())
      .join(' ')
      .trim();
    return { id: String(telegramUser.id), name: fullName, username: typeof telegramUser.username==='string'?telegramUser.username:'' };
  } catch {
    return null;
  }
}

/**
 * المالك الوحيد (أحمد) — التنبيهات تروح له بس.
 * مكتوب هنا على طول حتى تنبيه الإصلاح ما يوصل أبداً لغيرك حتى لو تغيّر الإعداد.
 */
const OWNER_ONLY_ID = '8885518661';

/**
 * ضمان أن وصلة الاستقبال (Webhook) مسجّلة عند تيليجرام.
 *
 * إذا مسحتها أي نسخة ثانية (مثلاً التشغيل المحلي اللي يمسح الوصلة قبل البولينج)،
 * البوت المضبوط يسكت للأبد — فهالدالة ترجّعها تلقائياً وتبلّغ المالك.
 * تشتغل من: أول طلب للحالة، ومن المؤقت (Cron) كل 5 دقائق.
 */
async function ensureWebhook(env: Env, notify = false): Promise<{ url: string; repaired: boolean; error?: string }> {
  if (env.PREVIEW_MODE === 'true') {
    return { url: env.WEBHOOK_URL || '', repaired: false, error: 'Telegram webhook management is disabled in Worker Previews' };
  }
  const token = env.TELEGRAM_BOT_TOKEN;
  const expected = env.WEBHOOK_URL || DEFAULT_WEBHOOK_URL;
  if (!token) return { url: '', repaired: false, error: 'no token' };

  const call = (method: string, payload?: unknown) =>
    fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: payload ? 'POST' : 'GET',
      headers: payload ? { 'Content-Type': 'application/json' } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      // بدون مهلة، لو تيليجرام تأخّر تعلق طلبات الـWorker والمؤقت معها.
      signal: AbortSignal.timeout(6_000)
    }).then(r => r.json());

  // أنواع التحديثات اللي البوت يحتاجها — ضروري إن inline_query بيها حتى
  // يقدر يرد على منتقي «العب بالقناة» (بدونها يدور ويطلع ✖)، وchannel_post
  // حتى يستلم بطاقات الإنلاين لما تنزل بالقناة ويحوّلها لألعاب حيّة.
  const REQUIRED_UPDATES = ['message', 'channel_post', 'callback_query', 'my_chat_member', 'inline_query'];

  try {
    // نفحص الوصلة أولاً — لو تيليجرام ما جاوب بسرعة نرجع فوراً بدل ما نعلّق
    // الطلب خلف اثنتي عشرة نداءً كل واحد ممكن ينتظر طويلاً.
    const info = await call('getWebhookInfo').catch(() => null);
    if (!info?.ok) {
      return { url: '', repaired: false, error: String(info?.description || 'getWebhookInfo failed') };
    }

    // 🧹 تنظيف زر القائمة الزرقاء (Menu) وإبقاء أمر /start فقط بكل النطاقات واللغات
    const scopes = [
      { type: 'default' },
      { type: 'all_private_chats' },
      { type: 'all_group_chats' },
      { type: 'all_chat_administrators' }
    ];
    for (const scope of scopes) {
      for (const language_code of [undefined, 'ar', 'en']) {
        await call('deleteMyCommands', language_code ? { scope, language_code } : { scope }).catch(() => undefined);
      }
    }
    const onlyStart = [{ command: 'start', description: 'تشغيل البوت والقائمة الرئيسية' }];
    for (const scope of [{ type: 'default' }, { type: 'all_private_chats' }]) {
      for (const language_code of [undefined, 'ar', 'en']) {
        await call(
          'setMyCommands',
          language_code ? { commands: onlyStart, scope, language_code } : { commands: onlyStart, scope }
        ).catch(() => undefined);
      }
    }
    await call('setChatMenuButton', { menu_button: { type: 'commands' } }).catch(() => undefined);

    const current: string = info?.result?.url || '';
    // هل القائمة الحالية ناقصها شي؟ (القائمة الفاضية تعني "كل الأنواع" — إذن ما ناقص شي)
    const currentUpdates: string[] = info?.result?.allowed_updates || [];
    const updatesMissing = currentUpdates.length > 0 && REQUIRED_UPDATES.some(u => !currentUpdates.includes(u));

    if (current === expected && !updatesMissing) return { url: current, repaired: false };

    const set = await call('setWebhook', {
      url: expected,
      secret_token: env.WEBHOOK_SECRET || undefined,
      allowed_updates: REQUIRED_UPDATES,
      drop_pending_updates: false
    });

    if (set?.result) {
      console.log(`webhook repaired: "${current}" -> "${expected}"`);
      if (notify) {
        // رسالة خاصة بحصة المالك فقط (chat_id واحد مكتوب بالكود) — لا إذاعة ولا غيرك أبداً
        await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: OWNER_ONLY_ID,
            text: '🔧 البوت: وصلة تيليجرام كانت مفقودة (مسحتها نسخة ثانية) ورجعناها تلقائياً — البوت يشتغل طبيعي الآن ✅'
          })
        }).catch(() => undefined);
      }
      return { url: expected, repaired: true };
    }

    return { url: current, repaired: false, error: set?.description || 'setWebhook failed' };
  } catch (e: any) {
    return { url: '', repaired: false, error: e?.message || 'webhook check failed' };
  }
}

// ---------------------------------------------------------------------------
// Durable Object: owns the bot + persisted game state
// ---------------------------------------------------------------------------
const BOOK_SEED_NEXT_AT = 'books:seed:next-at';
const BOOK_SEED_INTERVAL_MS = 60 * 60 * 1000;

export class BotState {
  private readonly state: any;
  private readonly env: Env;
  private readonly interactiveRooms: InteractiveGameRooms;
  private readonly amongUsRooms: AmongUsRooms;
  private readonly studyRooms: StudyRooms;
  private readonly whoKnowsProfiles: WhoKnowsProfiles;
  private readonly whoKnowsDuels: WhoKnowsDuels;
  private readonly whoKnowsChallenges: WhoKnowsChallenges;
  private nativeWhoKnows: WhoKnowsNative | null = null;
  private bot: TelegramBotManager | null = null;
  private botLoading: Promise<TelegramBotManager> | null = null;
  private readonly stateStore: PartitionedBotState;
  // Serialize state writes, and remember failed writes for the next opportunity.
  private stateSaveQueue: Promise<void> = Promise.resolve();
  private stateSavePending = false;
  // Scheduling can be requested by overlapping updates and the alarm itself.
  // Calculate deadlines inside the queue, not before waiting for storage.
  private alarmSyncQueue: Promise<void> = Promise.resolve();

  private async saveBotState(bot: TelegramBotManager): Promise<void> {
    this.stateSavePending = true;
    const save = this.stateSaveQueue.then(async () => {
      await this.stateStore.save(bot.exportState());
      this.stateSavePending = false;
    });
    this.stateSaveQueue = save.catch(() => { this.stateSavePending = true; });
    return save;
  }

  constructor(state: any, env: Env) {
    this.state = state;
    this.env = env;
    this.stateStore = new PartitionedBotState(state.storage);
    this.interactiveRooms = new InteractiveGameRooms(state.storage);
    this.studyRooms = new StudyRooms(state.storage);
    this.whoKnowsProfiles = new WhoKnowsProfiles(state.storage);
    this.whoKnowsDuels = new WhoKnowsDuels(state.storage);
    this.whoKnowsChallenges = new WhoKnowsChallenges(state.storage);
    // The player name always comes from the signed Telegram payload, never the client text.
    this.amongUsRooms = new AmongUsRooms(state.storage, async initData => {
      const user = await verifyTelegramWebAppInitData(initData, String(this.env.TELEGRAM_BOT_TOKEN || ''));
      return user ? user.name : null;
    });
  }

  /**
   * يسجّل وقت أول تشغيل لهذي النسخة. `/version` يعرضه حتى نتأكد إن النشر
   * وصل فعلاً للـWorker الشغّال — بدل التخمين.
   */
  private async ensureBuildSeen(): Promise<void> {
    let seen: { tag: string; at: number } | undefined;
    try {
      seen = await this.state.storage.get<{ tag: string; at: number }>(BUILD_STORAGE_KEY);
    } catch (e) {
      logRuntimeFailure('BOT_BUILD_STAMP_READ_FAILED', e, this.env);
      return;
    }
    if (seen?.tag === BUILD_TAG) return;
    try {
      await this.state.storage.put(BUILD_STORAGE_KEY, { tag: BUILD_TAG, at: Date.now() });
    } catch (e) {
      logRuntimeFailure('BOT_BUILD_STAMP_WRITE_FAILED', e, this.env);
    }
  }

  private async getBot(): Promise<TelegramBotManager> {
    if (this.bot) return this.bot;
    if (!this.botLoading) this.botLoading = this.loadBot();
    try { return await this.botLoading; } finally { this.botLoading = null; }
  }

  private async loadBot(): Promise<TelegramBotManager> {
    await this.ensureBuildSeen();

    const interactiveGamesUrl = new URL('/interactive', this.env.WEBHOOK_URL || DEFAULT_WEBHOOK_URL);
    interactiveGamesUrl.searchParams.set('app_build', INTERACTIVE_APP_BUILD);
    const bot = new TelegramBotManager(this.env.TELEGRAM_BOT_TOKEN, this.env.OWNER_ID, true, {
      geminiApiKey: this.env.GEMINI_API_KEY,
      openSubtitlesApiKey: this.env.OPEN_SUBTITLES_API_KEY,
      openSubtitlesUserAgent: this.env.OPEN_SUBTITLES_USER_AGENT,
      interactiveGamesUrl: interactiveGamesUrl.toString(),
      whoKnowsShareInfo: (uid,id)=>this.whoKnowsProfiles.shareInfo(uid,id),
      testWhoKnowsInvites: this.env.DEPLOYMENT_ENV === 'test',
      testUserAccess: this.env.DEPLOYMENT_ENV === 'test' && this.env.PREVIEW_MODE !== 'true' ? async uid => (await this.state.storage.get(testerKey(uid))) === true : undefined,
      // Atomic reservation before reporting, separate from the game snapshot.
      ownerIssueReportsEnabled: this.env.DEPLOYMENT_ENV !== 'test' && this.env.PREVIEW_MODE !== 'true',
      nextYoutIssueNumber: async () => this.state.storage.transaction(async (txn:any) => {
        const previous=await txn.get('yout:issue-counter');
        if (previous !== undefined && (!Number.isSafeInteger(previous) || previous < 0)) throw new Error('invalid yout issue counter');
        const next=(previous || 0)+1;
        if (!Number.isSafeInteger(next)) throw new Error('yout issue counter exhausted');
        await txn.put('yout:issue-counter',next);
        return next;
      }),
      // مكتبة الكتب الكبيرة تنحفظ بمفاتيح مستقلة داخل نفس الـDurable Object.
      bookStorage: this.state.storage as any
    });
    let saved: unknown;
    try {
      saved = await this.stateStore.load();
    } catch (e) {
      logRuntimeFailure('BOT_STATE_STORAGE_READ_FAILED', e, this.env);
      // لا نكتب حالة فارغة فوق بيانات محفوظة إذا تعذّر قراءتها.
      throw new Error('Persisted bot state unavailable');
    }
    if (saved) {
      try {
        bot.importState(saved);
      } catch (e) {
        logRuntimeFailure('BOT_STATE_RESTORE_FAILED', e, this.env);
        // بيانات موجودة لكن تعذّر استعادتها: لا نستبدلها بحالة فارغة.
        throw new Error('Persisted bot state unavailable');
      }
    }

    bot.setReminderPersistence(() => this.saveBotState(bot));
    this.bot = bot;
    return bot;
  }

  /** يضبط منبّه الـ Durable Object لأقرب مؤقت لعبة أو فحص متابعة الفرق كل 10 ثوانٍ. */
  private async syncAlarm(bot: TelegramBotManager): Promise<void> {
    const sync = this.alarmSyncQueue.then(() => this.syncAlarmNow(bot));
    this.alarmSyncQueue = sync.catch(() => {});
    await sync;
  }

  private async syncAlarmNow(bot: TelegramBotManager): Promise<void> {
    try {
      const deadlines: number[] = [];
      const nextQuizAt = bot.getNextQuizDeadline();
      if (nextQuizAt !== null) deadlines.push(nextQuizAt);
      const nextPlaylistAt = bot.getNextPlaylistDeadline();
      if (nextPlaylistAt !== null) deadlines.push(nextPlaylistAt);
      const nextReminderAt = bot.getNextReminderDeadline();
      if (nextReminderAt !== null) deadlines.push(nextReminderAt);
      // 📚 المكتبة بعدها ناقصة؟ نجدول دفعة بذر قريبة.
      if (bot.bookCatalogNeedsMore()) {
        const nextSeed = await this.state.storage.get<number>(BOOK_SEED_NEXT_AT);
        deadlines.push(Math.max(Date.now() + 2_500, nextSeed || 0));
      }
      // Channel import is paused; never schedule a two-second indexing loop.
      if (bot.hasActiveFootballAlerts()) deadlines.push(Date.now() + 10_000);
      if (deadlines.length) {
        const existing = await this.state.storage.getAlarm();
        const next = Math.min(...deadlines);
        // Do not rewrite an alarm that already fires early enough.
        if (existing === null || existing > next) await this.state.storage.setAlarm(next);
      } else if (await this.state.storage.getAlarm() !== null) {
        await this.state.storage.deleteAlarm();
      }
    } catch (e) {
      logRuntimeFailure('BOT_ALARM_SCHEDULE_FAILED', e, this.env);
      throw e;
    }
  }

  /** Short independent handoff while the webhook is still active. The durable
   * alarm remains the fallback if this object restarts before the timer fires. */
  private scheduleQuizResultHandoff(bot: TelegramBotManager, update: unknown): void {
    if (typeof this.state.waitUntil !== 'function') return;
    const wake = bot.quizResultWakeForUpdate(update);
    if (!wake) return;
    const work = (async () => {
      const delay = Math.max(0, wake.deadline - Date.now() + 25);
      await new Promise(resolve => setTimeout(resolve, delay));
      if (!(await bot.processQuizResultWake(wake))) return;
      await this.saveBotState(bot);
      await this.syncAlarm(bot);
    })().catch(error => logRuntimeFailure('BOT_QUIZ_RESULT_HANDOFF_FAILED', error, this.env));
    this.state.waitUntil(work);
  }

  async alarm(): Promise<void> {
    if (!await testBotConfigured(this.env)) throw new Error('test bot configuration unavailable');
    const bot = await this.getBot();
    // Compare serialized snapshots, not mutable object references, before persisting.
    const before = JSON.stringify(bot.exportState());
    try {
      await bot.processQuizTimers();
    } catch (e) {
      console.error('Quiz alarm error:', e);
    }
    try {
      await bot.processReminders();
    } catch (e) {
      console.error('Reminder alarm error:', e);
    }
    try {
      await bot.processPlaylists();
    } catch (e) {
      logRuntimeFailure('BOT_PLAYLIST_ALARM_FAILED', e, this.env);
      throw e;
    }
    try {
      await bot.processFootballAlerts();
    } catch (e) {
      console.error('Football alert alarm error:', e);
    }
    try {
      const now = Date.now();
      const nextSeed = await this.state.storage.get<number>(BOOK_SEED_NEXT_AT);
      if (bot.bookCatalogNeedsMore() && (!nextSeed || nextSeed <= now)) {
        // Reserve first: a crash or an unrelated alarm cannot trigger repeated seed writes.
        await this.state.storage.put(BOOK_SEED_NEXT_AT, now + BOOK_SEED_INTERVAL_MS);
        await bot.seedBookCatalog(1);
      }
    } catch (e) {
      console.error('Book catalog seed error:', e);
    }
    try {
      const after = bot.exportState();
      if (this.stateSavePending || JSON.stringify(after) !== before) await this.saveBotState(bot);
    } catch (e) {
      logRuntimeFailure('BOT_ALARM_STATE_SAVE_FAILED', e, this.env);
      // A successful return would consume the alarm and lose the automatic retry.
      throw e;
    }
    await this.syncAlarm(bot);
  }

  async fetch(request: Request): Promise<Response> {
    if (!await testBotConfigured(this.env)) return new Response('test bot not configured', {status:503});
    const pathname = new URL(request.url).pathname;
    // فحص/إصلاح وصلة تيليجرام من داخل الـDurable Object: مكان البوت الفعلي
    // يوصل api.telegram.org، بينما بعض مواقع الـWorker الطرفية محجوبة عنها.
    if (pathname === '/webhook-selfcheck') {
      const result = await ensureWebhook(this.env, true);
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (pathname === '/who-knows-notices' && request.method === 'POST') {
      if(this.env.PREVIEW_MODE==='true')return new Response('disabled',{status:403});
      const cursor=await this.state.storage.get('wkprofile:notice-cursor');
      const jobs=await this.state.storage.list({prefix:'wkprofile:notice:',...(cursor?{startAfter:cursor}:{}),limit:20});
      const bot=await this.getBot();let last='';for(const [key] of jobs){last=key;const match=key.match(/^wkprofile:notice:([A-Z2-9]{16}):(\d{1,20})$/);if(match)await this.whoKnowsProfiles.notifyResult(match[1],match[2],async(owner,message)=>!!(await bot.sendMessage(owner,message,undefined,'',6000))?.ok);}
      await this.state.storage.put('wkprofile:notice-cursor',jobs.size===20?last:'');return Response.json({ok:true});
    }
    if (pathname === '/who-knows-action' && request.method === 'POST') {
      const payload = await request.json() as { user: {id: string;name:string;username:string;guest?:boolean}; action: string; body: unknown; kind: string };
      const uid=String(payload.user.id),guest=this.env.DEPLOYMENT_ENV==='test' && uid!==String(this.env.OWNER_ID||'') && (await this.state.storage.get(testerKey(uid)))!==true;
      payload.user.guest=guest;
      if(payload.kind==='support' && payload.action!=='send')return Response.json({ok:false,error:'طلب غير معروف'},{status:400});
      if(payload.kind==='support' && payload.action==='send'){
        const demo=this.env.DEPLOYMENT_ENV==='test'||this.env.PREVIEW_MODE==='true';
        const result=await sendWhoKnowsSupport(this.state.storage,payload.user,payload.body,async text=>{
          const bot=await this.getBot();return !!(await bot.sendMessage(OWNER_ONLY_ID,text,undefined,'',6000))?.ok;
        },demo);
        return Response.json(result.data,{status:result.status,headers:{'Cache-Control':'no-store'}});
      }
      const guestAllowed=payload.kind==='profile'?['questions','view','submit','account','accountName'].includes(payload.action):payload.kind==='challenge'?['view','answer','submit'].includes(payload.action):['invite','join','view','own','guess'].includes(payload.action);
      if(guest&&!guestAllowed)return Response.json({ok:false,error:'هذا القسم خاص بصاحب بوت التجربة'},{status:403});
      if(guest && payload.kind==='profile' && ['account','accountName'].includes(payload.action) && !await this.state.storage.get(guestKey(uid))) return Response.json({ok:false,error:'افتح رابط الدعوة أول.'},{status:403});
      const service = payload.kind === 'duel' ? this.whoKnowsDuels : payload.kind==='challenge'?this.whoKnowsChallenges:this.whoKnowsProfiles;
      const result = await service.handle(payload.user, payload.action, payload.body);
      if(payload.user.guest && result.status===200 && ((['profile','challenge'].includes(payload.kind) && payload.action==='view') || (payload.kind==='duel' && ['join','invite'].includes(payload.action) && (payload.action!=='invite' || (result.data as any).available)))) await this.state.storage.put(guestKey(payload.user.id),true);
      if(['profile','challenge'].includes(payload.kind) && payload.action==='submit' && result.status===200 && this.env.PREVIEW_MODE!=='true'){
        const body=payload.body as any;
        try{const bot=await this.getBot();await this.whoKnowsProfiles.notifyResult(body?.id,String(payload.user.id),async(owner,message)=>!!(await bot.sendMessage(owner,message,undefined,'',6000))?.ok);}catch(e){logRuntimeFailure('WHO_KNOWS_NOTIFY_FAILED',e,this.env);}
      }
      return Response.json(result.data, {status:result.status, headers:{'Cache-Control':'no-store'}});
    }
    if (pathname === '/study-action' && request.method === 'POST') {
      const payload = await request.json() as { user: { id: string; name: string }; action: string; body: unknown };
      const result = await this.studyRooms.handle(payload.user, payload.action === 'snapshot' ? 'GET' : 'POST', payload.body);
      return Response.json(result.data, {status: result.status, headers: {'Cache-Control':'no-store'}});
    }
    if (pathname.startsWith('/api/amongus') || pathname.startsWith('/api/interactive/rooms') || pathname.startsWith('/api/interactive/matchmaking')) {
      // Only server failures, not invalid buttons/expired rooms (4xx). A room
      // request may have no verified Telegram user, so never attribute it to one.
      const gameNames: Record<string, string> = {chess:'شطرنج',uno:'أونو',gartic:'رسم',poker:'بوكر',sudoku:'سودوكو',codenames:'كودنيمز'};
      const kind = pathname.startsWith('/api/amongus') ? 'لعبة أمونغ أس' :
        pathname.startsWith('/api/interactive/matchmaking') ? 'مطابقة الألعاب' : 'لعبة تفاعلية';
      const payload = request.method === 'POST' && pathname === '/api/interactive/rooms'
        ? await request.clone().json().catch(() => null) as {game?: string} | null : null;
      const context = payload?.game && gameNames[payload.game] ? `لعبة ${gameNames[payload.game]}` : kind;
      try {
        const result = pathname.startsWith('/api/amongus') ? await this.amongUsRooms.handle(request) : await this.interactiveRooms.handle(request);
        if (result.status >= 500 && this.env.PREVIEW_MODE !== 'true') {
          try { const bot = await this.getBot(); await bot.reportMiniAppFailure(context, `الخادم رجع HTTP ${result.status}`); }
          catch { console.error('GAME_ROOM_REPORT_FAILED'); }
        }
        return result;
      } catch (error) {
        logRuntimeFailure('GAME_ROOM_FAILED', error, this.env);
        if (this.env.PREVIEW_MODE !== 'true') {
          try { const bot = await this.getBot(); await bot.reportMiniAppFailure(context, 'خطأ بالخادم أثناء اللعب'); }
          catch { console.error('GAME_ROOM_REPORT_FAILED'); }
        }
        return Response.json({error:'تعذّر الاتصال بالغرفة، حاول مرة ثانية'}, {status:503});
      }
    }
    const bot = await this.getBot();
    if (pathname === '/interactive-config' && request.method === 'GET') return Response.json({ botUsername: await bot.getBotUsername() }, { headers: { 'Cache-Control': 'public, max-age=300' } });

    // The outer Worker verifies Telegram initData and replaces these headers;
    // the Durable Object itself is not reachable from the public internet.
    if (pathname === '/shape-video-check' && request.method === 'POST') {
      const allowed = bot.shapeVideoAllowed(request.headers.get('x-shape-user') || '', request.headers.get('x-shape-session') || '');
      return new Response(null, {status: allowed ? 204 : 403});
    }
    if (pathname === '/shape-video-source' && request.method === 'POST') {
      return bot.shapeVideoSource(request.headers.get('x-shape-user') || '', request.headers.get('x-shape-session') || '');
    }
    if (pathname === '/shape-video-send' && request.method === 'POST') {
      const uid = request.headers.get('x-shape-user') || '', session = request.headers.get('x-shape-session') || '', shape = request.headers.get('x-shape-kind') || '';
      if (!bot.shapeVideoAllowed(uid, session)) return Response.json({ok:false}, {status:403});
      const bytes = new Uint8Array(await request.arrayBuffer());
      const ok = await bot.sendShapeVideo(uid, session, shape, bytes);
      return Response.json({ok}, {status: ok ? 200 : 502, headers: {'Cache-Control':'no-store'}});
    }

    // 🔎 /version — أي نسخة شغالة؟ (بلا كاش حتى تكون القراءة حقيقية)
    if (pathname === '/version' && request.method === 'GET') {
      let seen: { tag: string; at: number } | null = null;
      try {
        seen = (await this.state.storage.get<{ tag: string; at: number }>(BUILD_STORAGE_KEY)) || null;
      } catch {
        seen = null;
      }
      let books: { total: number; languages: number; done: boolean } | null = null;
      try {
        books = await bot.bookCatalogStats();
      } catch {
        books = null;
      }
      return Response.json(
        {
          ok: true,
          tag: BUILD_TAG,
          booksBuild: BOOKS_BUILD,
          features: BUILD_FEATURES,
          servingSince: seen?.tag === BUILD_TAG ? seen.at : null,
          staleStamp: seen && seen.tag !== BUILD_TAG ? seen : null,
          books,
          now: Date.now()
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // من يفتح رابط الـWorker من متصفح (أو من داخل تليجرام بالغلط) لازم يشوف
    // واجهة الألعاب، مو JSON. أبقِ JSON فقط لطلبات التشخيص/المراقبة.
    if (request.method === 'GET' && pathname === '/' && (request.headers.get('accept') || '').includes('text/html')) {
      return Response.redirect(new URL('/interactive', request.url).toString(), 302);
    }

    if (request.method !== 'POST') {
      const avatarSync = await bot.applyAndDeliverOfficialAvatar(false);
      if (avatarSync.sent || avatarSync.applied) {
        try {
          await this.saveBotState(bot);
        } catch {
          // ignore
        }
      }
      const games = bot.getGames() as any[];
      return Response.json({
        ok: true,
        info: 'Codenames Telegram bot (Cloudflare Worker)',
        tokenConfigured: Boolean(this.env.TELEGRAM_BOT_TOKEN),
        activeGames: games.length
      });
    }

    if (new URL(request.url).pathname === '/interactive-profile') {
      try {
        const body = await request.json() as { userId?: string };
        if (!body.userId || !/^\d{5,}$/.test(String(body.userId))) return Response.json({ error: 'invalid user' }, { status: 400 });
        return Response.json({ profile: bot.getInteractiveProfile(body.userId) });
      } catch {
        return Response.json({ error: 'invalid profile request' }, { status: 400 });
      }
    }

    if (new URL(request.url).pathname === '/football-alerts') {
      try {
        // Cron runs every five minutes even when nobody follows a team.
        // In that case it does not change bot state, but retry an earlier failed save.
        const nextGame = bot.getNextQuizDeadline();
        const gamesDue = nextGame !== null && nextGame <= Date.now();
        if (gamesDue) await bot.processQuizTimers();
        const nextReminder = bot.getNextReminderDeadline();
        const remindersDue = nextReminder !== null && nextReminder <= Date.now();
        if (remindersDue) await bot.processReminders();
        const playlistDeadline = bot.getNextPlaylistDeadline();
        const playlistDue = playlistDeadline !== null && playlistDeadline <= Date.now();
        if (playlistDue) await bot.processPlaylists();
        if (bot.hasActiveFootballAlerts()) await bot.processFootballAlerts();
        if (gamesDue || remindersDue || playlistDue || bot.hasActiveFootballAlerts() || this.stateSavePending) await this.saveBotState(bot);
        await this.syncAlarm(bot);
        return Response.json({ ok: true });
      } catch (error) {
        console.error('Football alert polling failed:', error);
        return new Response('football alert polling failed', { status: 500 });
      }
    }

    let update: any;
    try {
      update = await request.json();
    } catch {
      return new Response('invalid json', { status: 400 });
    }


    // منع تكرار نفس التحديث نهائياً (يحمي من إعادة إرسال «جاري تحميل المنشور...» أكثر من مرة واحدة!)
    const uid = Number(update?.update_id);
    if (Number.isFinite(uid)) {
      if ((this as any)._seenIds?.has(uid)) {
        return new Response('ok');
      }
      if (!(this as any)._seenIds) (this as any)._seenIds = new Set<number>();
      (this as any)._seenIds.add(uid);
      if ((this as any)._seenIds.size > 1500) {
        const oldest = (this as any)._seenIds.values().next().value;
        if (oldest !== undefined) (this as any)._seenIds.delete(oldest);
      }
    }

    // Owner-only test access management; IDs stay in private DO storage, not Git.
    if(this.env.DEPLOYMENT_ENV==='test' && this.env.PREVIEW_MODE!=='true'){
      const m=update?.message,txt=typeof m?.text==='string'?m.text.trim():'';
      const cmd=txt.match(/^\/(testadd|testremove)(?:@\w+)?\s+([1-9]\d{4,19})$/i);
      if(cmd){
        if(m?.chat?.type==='private' && String(m.chat.id)===String(m.from?.id) && String(m.from.id)===String(this.env.OWNER_ID||'')){
          await this.state.storage.put(testerKey(cmd[2]),cmd[1].toLowerCase()==='testadd');
          await bot.sendMessage(String(m.from.id),cmd[1].toLowerCase()==='testadd'?'✅ تم تفعيل وصول المجرب.':'✅ تم إيقاف وصول المجرب.',undefined,'');
        }
        return new Response('ok');
      }
    }

    if (!this.nativeWhoKnows) this.nativeWhoKnows = new WhoKnowsNative(this.state.storage, this.whoKnowsProfiles, this.whoKnowsDuels, bot, String(this.env.OWNER_ID || ''), this.env.DEPLOYMENT_ENV === 'test' && this.env.PREVIEW_MODE !== 'true',async uid => (await this.state.storage.get(testerKey(uid)))===true,
      this.env.DEPLOYMENT_ENV === 'test' ? new URL('/who-knows',this.env.WEBHOOK_URL || DEFAULT_WEBHOOK_URL).toString() : undefined);
    if (await this.nativeWhoKnows.handle(update)) return new Response('ok');

    // The test owner controls the bot. A guest may only open an explicitly
    // shared who-knows link; other updates remain private to the owner.
    if (this.env.DEPLOYMENT_ENV === 'test' && this.env.PREVIEW_MODE !== 'true') {
      const actor=update?.message?.from?.id ?? update?.callback_query?.from?.id ?? update?.inline_query?.from?.id ?? update?.my_chat_member?.from?.id;
      const invite=update?.message?.chat?.type==='private' && typeof update?.message?.text==='string' && /^\/start(?:@\w+)?\s+wk[dpq]_[A-Z2-9]{16}$/i.test(update.message.text.trim());
      if (!actor || (String(actor)!==String(this.env.OWNER_ID) && (await this.state.storage.get(testerKey(String(actor))))!==true && !invite)) return new Response('ok');
    }
    const changed = await bot.handleUpdate(update);

    try {
      // Only the explicitly ignored channel posts are known to be state-free.
      // Do not skip a retry of an earlier failed write.
      if (changed !== false || this.stateSavePending) await this.saveBotState(bot);
    } catch (e) {
      console.error('Failed to persist state:', e);
    }

    this.scheduleQuizResultHandoff(bot, update);
    await this.syncAlarm(bot);

    return new Response('ok');
  }
}

/**
 * Worker entrypoint: Telegram webhook receiver.
 */
export default {
  async fetch(request: Request, env: any, ctx: ExecutionContext): Promise<Response> {
    const requestUrl = new URL(request.url);
    // These prototype assets and UI are intentionally unavailable on the primary bot.
    const avatarTest = env.DEPLOYMENT_ENV === 'test' && env.PREVIEW_MODE !== 'true';
    if (requestUrl.pathname.startsWith('/assets/who-knows-avatar-test/')) {
      if (!avatarTest || !env.ASSETS || !['GET','HEAD'].includes(request.method)) return new Response('Not found', {status:404});
      // Cloudflare canonicalizes index.html paths; serve this isolated preview
      // from a stable extensionless URL backed by a text asset instead.
      const qualityView=requestUrl.pathname==='/assets/who-knows-avatar-test/quality/view';
      const assetRequest=qualityView?new Request(new URL('/assets/who-knows-avatar-test/quality/view.txt',request.url),request):request;
      const asset = await env.ASSETS.fetch(assetRequest);
      const headers = new Headers(asset.headers);if(qualityView&&asset.ok)headers.set('Content-Type','text/html; charset=utf-8');headers.set('Cache-Control',qualityView?'no-store':asset.ok?'private, max-age=86400':'no-store');headers.set('X-Content-Type-Options','nosniff');
      return new Response(asset.body,{status:asset.status,headers});
    }
    if ((requestUrl.pathname === '/who-knows' || requestUrl.pathname === '/who-knows/') && request.method === 'GET') {
      if (env.DEPLOYMENT_ENV !== 'test' && env.PREVIEW_MODE !== 'true') return new Response('Not found', {status:404});
      if (!env.ASSETS) return new Response('unavailable', {status:503});
      const page=await env.ASSETS.fetch(new Request(new URL('/who-knows-app', request.url),request));
      const headers=new Headers(page.headers);headers.set('Cache-Control','no-store');headers.set('X-Content-Type-Options','nosniff');
      if (!avatarTest || !page.ok) return new Response(page.body,{status:page.status,headers});
      const html=await page.text();
      const style='</style></head>', end='})();</script></body></html>';
      if(!html.includes(style)||!html.includes(end)) return new Response('Test avatar app unavailable', {status:503});
      const dir='/assets/who-knows-avatar-test/',version='?v=157';
      const art={boy:dir+'boy.webp'+version,girl:dir+'girl.webp'+version,roomBoy:dir+'room-boy.webp'+version,roomGirl:dir+'room-girl.webp'+version,roomBoyWide:dir+'room-boy-wide.webp'+version,roomGirlWide:dir+'room-girl-wide.webp'+version};
      const result=html.replace(style,`</style><link rel="stylesheet" href="${dir}styles.css${version}"></head>`)
        .replace(end,()=>`window.__whoPreview={home,clear,accountStats,api,stopPoll,cancelPendingScreen,showError};})();</script><script>window.__previewAvatarArt=${JSON.stringify(art)}</script><script src="${dir}bundle.js${version}" defer></script></body></html>`);
      headers.delete('content-length');headers.delete('content-encoding');headers.delete('etag');
      return new Response(result,{status:page.status,headers});
    }
    // Public, non-sensitive deployment check for the test Mini App background.
    if (env.DEPLOYMENT_ENV === 'test' && env.PREVIEW_MODE !== 'true' && requestUrl.pathname === '/__test/who-knows-background' && request.method === 'GET') {
      if (!env.ASSETS) return Response.json({ok:false}, {status:503});
      const asset=await env.ASSETS.fetch(new Request(new URL('/assets/who-knows/memory-scrapbook.webp',request.url)));
      const data=new Uint8Array(await asset.arrayBuffer());
      const signature=new TextDecoder().decode(data.slice(0,4)) === 'RIFF' && new TextDecoder().decode(data.slice(8,12)) === 'WEBP';
      return Response.json({ok:asset.ok && signature, status:asset.status, type:asset.headers.get('content-type'), bytes:data.length, webp:signature}, {headers:{'Cache-Control':'no-store'}});
    }
    if (requestUrl.pathname === '/assets/who-knows/memory-scrapbook.webp' && (request.method === 'GET' || request.method === 'HEAD')) {
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response('unavailable', {status:503});
    }
    if ((requestUrl.pathname === '/study' || requestUrl.pathname === '/study/') && request.method === 'GET') {
      if (!env.ASSETS) return new Response('Study assets unavailable', {status:503});
      const page = await env.ASSETS.fetch(new Request(new URL('/study-app', request.url), request));
      const headers = new Headers(page.headers); headers.set('Cache-Control', 'no-store, max-age=0, must-revalidate');
      headers.set('X-Content-Type-Options', 'nosniff');
      return new Response(page.body, {status:page.status, statusText:page.statusText, headers});
    }
    if (requestUrl.pathname.startsWith('/stockfish/') && env.ASSETS) {
      const asset = await env.ASSETS.fetch(request);
      if (asset.status === 404) return asset;
      const headers = new Headers(asset.headers);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('X-Content-Type-Options', 'nosniff');
      return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
    }
    if (request.method === 'GET' && ['/chess','/uno','/gartic','/poker','/codenames'].includes(requestUrl.pathname.replace(/\/$/, ''))) {
      return new Response(interactiveGamesMiniAppHtml(requestUrl.pathname.replaceAll('/', ''), env.DEPLOYMENT_ENV === 'test'), {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, max-age=0, must-revalidate',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin'
        }
      });
    }
    if (request.method === 'GET' && (requestUrl.pathname === '/interactive' || requestUrl.pathname === '/interactive/')) {
      return new Response(interactiveGamesMiniAppHtml(requestUrl.searchParams.get('game') || '', env.DEPLOYMENT_ENV === 'test'), {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, max-age=0, must-revalidate',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin'
        }
      });
    }
    const gameArt = request.method === 'GET' ? ({ '/chess-hero-v2.jpg': CHESS_HERO_JPG_BASE64, '/drawing-hero.jpg': DRAWING_HERO_JPG_BASE64, '/sudoku-hero.jpg': SUDOKU_HERO_JPG_BASE64 } as Record<string, string>)[requestUrl.pathname] : undefined;
    if (gameArt) {
      const binary = atob(gameArt);
      const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
      return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
    }
    if (request.method === 'GET' && requestUrl.pathname === '/code-games-avatar.jpg') {
      const binary = atob(BOT_AVATAR_JPG_BASE64);
      const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
      return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
    }
    if (request.method === 'GET' && (requestUrl.pathname === '/amongus' || requestUrl.pathname === '/amongus/')) {
      return new Response(amongUsMiniAppHtml(), {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, max-age=0, must-revalidate',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin'
        }
      });
    }
    if (request.method === 'GET' && (requestUrl.pathname === '/sudoku' || requestUrl.pathname === '/sudoku/')) {
      return new Response(SUDOKU_MINI_APP_HTML, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin'
        }
      });
    }

    const id = env.BOT_STATE.idFromName('main');
    const stub = env.BOT_STATE.get(id);
    if (requestUrl.pathname === '/api/who-knows') {
      if (env.DEPLOYMENT_ENV !== 'test' && env.PREVIEW_MODE !== 'true') return new Response('Not found', {status:404});
      if(request.method !== 'POST') return Response.json({error:'method not allowed'},{status:405});
      const authorization=request.headers.get('Authorization') || '';
      const user=await verifyTelegramWebAppInitData(authorization.startsWith('tma ')?authorization.slice(4):'',String(env.TELEGRAM_BOT_TOKEN||''));
      if(!user) return Response.json({error:'unauthorized'},{status:401,headers:{'Cache-Control':'no-store'}});
      let body:any; try { const raw=await request.text(); if(raw.length>16384) return Response.json({error:'request too large'},{status:413}); body=JSON.parse(raw); } catch {return Response.json({error:'invalid JSON'},{status:400});}
      if(!body || typeof body!=='object' || Array.isArray(body) || !['profile','duel','challenge','support'].includes(body.kind) || typeof body.action!=='string') return Response.json({error:'invalid request'},{status:400});
      try {return await stub.fetch('https://bot.internal/who-knows-action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user:{id:user.id,name:user.name,username:user.username},kind:body.kind,action:body.action,body:body.body})});}
      catch(error) {logRuntimeFailure('WHO_KNOWS_FAILED',error,env);return Response.json({error:'تعذّر الاتصال، حاول مجددًا'},{status:503});}
    }
    if (requestUrl.pathname === '/api/study') {
      if (request.method !== 'GET' && request.method !== 'POST') return Response.json({error:'method not allowed'}, {status:405});
      const authorization = request.headers.get('Authorization') || '';
      const user = await verifyTelegramWebAppInitData(authorization.startsWith('tma ') ? authorization.slice(4) : '', String(env.TELEGRAM_BOT_TOKEN || ''));
      if (!user) return Response.json({error:'unauthorized'}, {status:401, headers:{'Cache-Control':'no-store'}});
      let body: any = {};
      if (request.method === 'POST') {
        const text = await request.text();
        // Notes allow 4,000 characters; JSON escaping can expand them considerably.
        if (text.length > 32768) return Response.json({error:'request too large'}, {status:413});
        try { body = JSON.parse(text); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error(); } catch { return Response.json({error:'invalid JSON'}, {status:400}); }
      }
      return stub.fetch('https://bot.internal/study-action', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user, action:request.method === 'GET' ? 'snapshot' : String(body.action || ''), body})});
    }
    if (requestUrl.pathname === '/api/interactive/config' && request.method === 'GET') return stub.fetch('https://bot.internal/interactive-config');
    if (requestUrl.pathname === '/api/shape-video/source' || requestUrl.pathname === '/api/shape-video/send') {
      if (env.PREVIEW_MODE === 'true' || request.method !== 'POST') return new Response('unavailable', {status: 404});
      const auth = request.headers.get('authorization') || '';
      const user = await verifyTelegramWebAppInitData(auth.startsWith('tma ') ? auth.slice(4) : '', String(env.TELEGRAM_BOT_TOKEN || ''));
      const session = request.headers.get('x-shape-session') || '', shape = request.headers.get('x-shape-kind') || '';
      if (!user || !/^[a-f0-9]{32}$/.test(session) || shape !== 'circle') return new Response('unauthorized', {status:401});
      const headers = new Headers({'x-shape-user':user.id, 'x-shape-session':session, 'x-shape-kind':shape});
      const send = requestUrl.pathname.endsWith('/send');
      let body: Uint8Array | undefined;
      if (send) {
        try {
          const valid = await stub.fetch('https://bot.internal/shape-video-check', {method:'POST', headers});
          if (!valid.ok) return new Response('expired', {status:403});
        } catch { return new Response('unavailable', {status:503}); }
        const max = 15 * 1024 * 1024, size = Number(request.headers.get('content-length') || 0);
        if (size > max || !request.body) return new Response('too large', {status:413});
        const reader = request.body.getReader(), chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          total += part.value.length;
          if (total > max) { await reader.cancel(); return new Response('too large', {status:413}); }
          chunks.push(part.value);
        }
        body = new Uint8Array(total);
        let at = 0; for (const chunk of chunks) { body.set(chunk, at); at += chunk.length; }
      }
      try {
        return await stub.fetch(`https://bot.internal/shape-video-${send ? 'send' : 'source'}`, {method:'POST', headers, body: body as unknown as BodyInit});
      } catch (error) {
        logRuntimeFailure('SHAPE_VIDEO_REQUEST_FAILED', error, env);
        return new Response('unavailable', {status:503});
      }
    }

    if (requestUrl.pathname.startsWith('/api/amongus')) {
      const headers = new Headers(request.headers);
      headers.delete('content-length');
      const init: RequestInit = { method: request.method, headers };
      if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.text();
      try {
        return await stub.fetch(`https://bot.internal${requestUrl.pathname}${requestUrl.search}`, init);
      } catch (error) {
        logRuntimeFailure('AMONGUS_ROOM_REQUEST_FAILED', error, env);
        return Response.json({ok:false, error:'تعذّر الاتصال بالغرفة، حاول مرة ثانية'}, {status:503, headers:{'Cache-Control':'no-store'}});
      }
    }
    if (requestUrl.pathname.startsWith('/api/interactive/rooms') || requestUrl.pathname.startsWith('/api/interactive/matchmaking')) {
      const headers = new Headers(request.headers);
      headers.delete('content-length');
      const init: RequestInit = { method: request.method, headers };
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        const text = await request.text();
        try {
          const body = JSON.parse(text) as Record<string, unknown>;
          const roomCreation = requestUrl.pathname === '/api/interactive/rooms';
          const roomJoin = requestUrl.pathname.startsWith('/api/interactive/rooms/') && body.action === 'join';
          const matchmaking = requestUrl.pathname === '/api/interactive/matchmaking';
          if (roomCreation || roomJoin || matchmaking) {
            const authenticatedUser = await verifyTelegramWebAppInitData(String(body.initData || ''), String(env.TELEGRAM_BOT_TOKEN || ''));
            body.isBotCreator = Boolean(authenticatedUser && String(authenticatedUser.id) === OWNER_ONLY_ID);
          } else {
            delete body.isBotCreator;
          }
          delete body.initData;
          init.body = JSON.stringify(body);
        } catch {
          init.body = text;
        }
      }
      return stub.fetch(`https://bot.internal${requestUrl.pathname}${requestUrl.search}`, init);
    }

    // Preview builds can exercise isolated browser game rooms without touching the production Durable Object.
    if (env.PREVIEW_MODE === 'true') {
      return Response.json({ ok: true, info: 'Worker Preview; Telegram bot integration is disabled.' });
    }

    if (request.method === 'GET' && requestUrl.pathname === '/version') {
      try {
        return await stub.fetch('https://bot.internal/version');
      } catch (error: any) {
        const detail = safeRuntimeError(error, env);
        console.error('BotState version probe failed:', detail);
        const reason = /quota|limit|exceed/i.test(detail) ? 'resource_limit' :
          /sqlite|database|storage/i.test(detail) ? 'storage' :
          /overload/i.test(detail) ? 'overloaded' : 'unavailable';
        return Response.json({ ok: false, tag: BUILD_TAG, botState: reason }, {
          status: 503, headers: { 'Cache-Control': 'no-store' }
        });
      }
    }

    if (request.method === 'POST' && requestUrl.pathname === '/api/interactive/profile') {
      let body: any;
      try {
        body = await request.json();
      } catch {
        return Response.json({ error: 'invalid request' }, { status: 400 });
      }
      const authenticatedUser = await verifyTelegramWebAppInitData(String(body?.initData || ''), String(env.TELEGRAM_BOT_TOKEN || ''));
      if (!authenticatedUser) return Response.json({ error: 'unauthorized' }, { status: 401 });
      const response = await stub.fetch('https://bot.internal/interactive-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: authenticatedUser.id })
      });
      const profilePayload = await response.json().catch(() => null);
      if (!response.ok || !profilePayload?.profile) return Response.json({ error: 'profile unavailable' }, { status: 503 });
      return Response.json({ profile: profilePayload.profile, isBotCreator: String(authenticatedUser.id) === OWNER_ONLY_ID }, { headers: { 'Cache-Control': 'no-store' } });
    }

    // فتح رابط الـWorker من متصفح (أو من زر تطبيق داخل تليجرام) لازم يوصل
    // لواجهة الألعاب التفاعلية، مو لـJSON التشخيصي.
    if (request.method === 'GET' && requestUrl.pathname === '/' && (request.headers.get('accept') || '').includes('text/html')) {
      return Response.redirect(new URL('/interactive', requestUrl).toString(), 302);
    }

    if (request.method !== 'POST') {
      // فحص + إصلاح ذاتي: لو الوصلة مسحت، ترجع تلقائياً بأول فحص.
      // ننفّذه داخل الـDurable Object لأن بعض مواقع الـWorker الطرفية
      // ما توصل api.telegram.org (حجب شبكي)، بينما مكان البوت يوصلها.
      const webhook = await stub
        .fetch('https://bot.internal/webhook-selfcheck')
        .then(r => r.json())
        .catch((e: any) => ({ url: '', repaired: false, error: String(e?.message || e) }));
      const status = await stub.fetch('https://bot.internal/status');
      const data: any = await status.clone().json().catch(() => ({}));
      return Response.json({
        ...data,
        webhook,
        // تأكيد أن إعداد المالك مضبوط على حسابك (رقم واحد فقط)
        ownerIsYou: String(env.OWNER_ID || '') === OWNER_ONLY_ID
      });
    }

    const secret = request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '';
    if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
      return new Response('forbidden', { status: 403 });
    }

    const body = await request.text();

    // الرد الفوري بـ ok خلال أقل من 1ms وتمرير التحديث بالخلفية عبر ctx.waitUntil يمنع إعادة محاولات تيليجرام الـ 3 نهائياً!
    ctx.waitUntil(
      stub
        .fetch('https://bot.internal/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body
        })
        .catch((err: unknown) => console.error('DO webhook processing error:', safeRuntimeError(err, env)))
    );

    return new Response('ok');
  },

  /**
   * مؤقت كل 5 دقائق: يفحص الوصلة ويصلّحها لو مسحتها نسخة ثانية.
   * هكذا البوت ما يسكت حتى لو صار شي بالليل.
   */
  async scheduled(_event: ScheduledEvent, env: any, ctx: ExecutionContext): Promise<void> {
    if (env.PREVIEW_MODE === 'true') return;
    ctx.waitUntil(
      (async () => {
        // الفحص يتم داخل الـDurable Object: هو اللي يوصل api.telegram.org
        // من كل المواقع، بعكس الـWorker الطرفي اللي ممكن يكون محجوباً.
        const id = env.BOT_STATE.idFromName('main');
        const stub = env.BOT_STATE.get(id);
        try {
          const r: any = await stub.fetch('https://bot.internal/webhook-selfcheck').then(x => x.json());
          if (r?.error) console.log('cron webhook check failed:', r.error);
        } catch (e: any) {
          console.log('cron webhook check unreachable:', String(e?.message || e));
        }
        try {
          await stub.fetch('https://bot.internal/status');
          await stub.fetch('https://bot.internal/football-alerts', { method: 'POST' });
          await stub.fetch('https://bot.internal/who-knows-notices', { method: 'POST' });
        } catch {
          // ignore
        }
      })()
    );
  }
};