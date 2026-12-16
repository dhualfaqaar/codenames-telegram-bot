/**
 * ✨ محرك الخدمات الإضافية المتكامل (متوافق 100% مع Cloudflare Workers بدون حظر IP):
 *   1) 🤫 الهمسات السرية (1..5 أشخاص، للجميع، لأول شخص فقط + إظهار العدد فقط للعامة وإرسال بيانات القارئ لصاحب الهمسة بالخاص)
 *   2) 🎵 البحث وتحميل الأغاني الكاملة («يوت») عبر SoundCloud AWS CloudFront المباشر + YouTube Innertube المحدّث
 *   3) 📥 التحميل المباشر من السوشيال ميديا (تيك توك، إنستغرام، بنترست، يوتيوب) بدون وسطاء محجوبين
 */

import { youtAudioFormat } from './youtAudioValidation';
import { extractMp4Audio, extractFragmentedMp4Audio, mp4AudioLayout } from './mp4Audio';

import {
  boundedFetch,
  withTimeout,
  raceProviders,
  providerHealth,
  summarizeFailures,
  MEDIA_STEP_TIMEOUT_MS,
  MEDIA_TOTAL_BUDGET_MS,
  MEDIA_PROBE_TIMEOUT_MS,
  MEDIA_STREAM_TIMEOUT_MS,
  MEDIA_ENGINE_BUILD,
  MEDIA_CACHE_TTL_MS,
  cacheClear,
  cacheDelete,
  cacheGet,
  cacheSet,
  tracePush,
  traceSnapshotSince,
  type TraceEntry,
  type ProviderAttempt
} from './mediaResilience';

// =====================================================================
// 1) 🤫 نظام الهمسات السرية (Whispers)
// =====================================================================

export type WhisperMode = '1' | '2' | '3' | '4' | '5' | 'all' | 'first';

export interface WhisperReader {
  id: string;
  name: string;
  username?: string;
  at: number;
}

export interface WhisperRecord {
  id: string;
  creatorId: string;
  creatorName: string;
  creatorUsername?: string;
  text: string;
  mode: WhisperMode;
  /** قائمة المعرّفات أو اليوزرات المسموح لهم (بدون @ وبأحرف صغيرة). فارغة = أي شخص ضمن العدد المسموح */
  allowedTargets: string[];
  openedBy: WhisperReader[];
  locked: boolean;
  createdAt: number;
  /** Independent states for the inline choices sharing this secret. */
  inlineChoices?: Partial<Record<WhisperMode, { openedBy: WhisperReader[]; locked: boolean }>>;
}

export interface PendingWhisperDraft {
  step: 'awaiting_text' | 'awaiting_targets';
  mode: WhisperMode;
  text?: string;
  /** Optional destination metadata when a channel admin composes a whisper in private chat. */
  channelId?: string;
  channelTitle?: string;
  triggerMessageId?: number;
  launcherMessageId?: number;
}

export function whisperModeLabel(mode: WhisperMode): string {
  switch (mode) {
    case '1':
      return 'لشخص واحد';
    case '2':
      return 'لشخصين';
    case '3':
      return 'لـ 3 أشخاص';
    case '4':
      return 'لـ 4 أشخاص';
    case '5':
      return 'لـ 5 أشخاص';
    case 'all':
      return 'للجميع';
    case 'first':
      return 'لأول شخص فقط';
  }
}

export function whisperMaxCount(mode: WhisperMode): number | null {
  if (mode === 'all') return null;
  if (mode === 'first') return 1;
  const n = parseInt(mode, 10);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : 1;
}

export function normalizeTargetToken(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function parseWhisperTargets(input: string, maxCount: number): string[] {
  const parts = input
    .split(/[\s,،\n]+/)
    .map(normalizeTargetToken)
    .filter(Boolean);
  return Array.from(new Set(parts)).slice(0, maxCount);
}

export function createWhisperRecord(opts: {
  creatorId: string;
  creatorName: string;
  creatorUsername?: string;
  mode: WhisperMode;
  text: string;
  allowedTargets?: string[];
}): WhisperRecord {
  const id = Date.now().toString(36).slice(-5) + Math.random().toString(36).substring(2, 5);
  return {
    id,
    creatorId: String(opts.creatorId),
    creatorName: opts.creatorName || 'مستخدم',
    creatorUsername: opts.creatorUsername,
    text: opts.text.slice(0, 195),
    mode: opts.mode,
    allowedTargets: opts.allowedTargets || [],
    openedBy: [],
    locked: false,
    createdAt: Date.now()
  };
}

function mdV2Escape(s: string): string {
  return String(s || '').replace(/([_*[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
}

/** Public cards never include the secret or the creator's private notification. */
export function renderWhisperCardText(wh: WhisperRecord): string {
  if (wh.allowedTargets.length) {
    const targets = wh.allowedTargets.map(t => /^\d+$/.test(t) ? mdV2Escape(t) : `@${mdV2Escape(t)}`).join('، ');
    return `🔒 هذه همسة سرية مخصصة لـ ${targets}`;
  }
  if (wh.mode === 'all') return '🔒 هذه همسة سرية للجميع';
  const count = whisperMaxCount(wh.mode) || 1;
  return count === 1
    ? '🔒 هذه همسة سرية لأول شخص يقوم بقرائتها'
    : `🔒 هذه همسة سرية لأول ${count} أشخاص يقومون بقرائتها`;
}

// Button text is plain Telegram text; remove line breaks, control and bidi
// characters supplied by readers so a name cannot impersonate another button.
function whisperReaderButtonName(reader: WhisperReader): string {
  return Array.from(String(reader.name || 'مستخدم')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ').trim() || 'مستخدم').slice(0, 50).join('');
}

export function whisperCardKeyboard(wh: WhisperRecord): any[][] {
  const open = { text: '🔓 فتح الهمسة', callback_data: `wh:open:${wh.id}` };
  if (wh.allowedTargets.length === 1) {
    return [[wh.openedBy.length ? { text: '✅ انقرت الهمسة', callback_data: 'wh:reader' } : open]];
  }
  if (!wh.allowedTargets.length && wh.mode === 'all') {
    return [[{ ...open, text: `🔓 فتح الهمسة • ${wh.openedBy.length}` }]];
  }
  if (!wh.allowedTargets.length && whisperMaxCount(wh.mode) === 1 && wh.openedBy.length) {
    return [[{ text: whisperReaderButtonName(wh.openedBy[0]), callback_data: 'wh:reader' }]];
  }
  const rows = [[wh.locked ? { text: '🔒 انتهت الهمسة', callback_data: `wh:open:${wh.id}` } : open]];
  for (const reader of wh.openedBy) rows.push([{ text: whisperReaderButtonName(reader), callback_data: 'wh:reader' }]);
  return rows;
}

export interface OpenWhisperResult {
  allowed: boolean;
  popupText: string;
  justLocked: boolean;
  shouldUpdateCard: boolean;
  shouldNotifyCreator: boolean;
}

export function attemptOpenWhisper(
  wh: WhisperRecord,
  viewer: { id: string | number; name: string; username?: string }
): OpenWhisperResult {
  const viewerId = String(viewer.id);
  const viewerUname = normalizeTargetToken(viewer.username || '');

  // صاحب الهمسة يقدر يعاين همسته بأي وقت بدون أن تنقفل أو تستهلك عدّاد الفتح
  if (viewerId === wh.creatorId) {
    return {
      allowed: true,
      // Leave the entire 195-character secret within Telegram's alert limit.
      popupText: wh.text,
      justLocked: false,
      shouldUpdateCard: false,
      shouldNotifyCreator: false
    };
  }

  // إذا مقفولة مسبقاً → لا يقدر أي شخص آخر يفتحها بعد الآن (إلا من قرأها فعلاً إن أراد تذكّرها؟ لا: طلب المستخدم لأول شخص تقفل نهائياً!)
  if (wh.locked) {
    return {
      allowed: false,
      popupText: '🔒 عذراً، هذه الهمسة انفتحت وانقفلت نهائياً — ما يقدر أحد يشوفها بعد!',
      justLocked: false,
      shouldUpdateCard: false,
      shouldNotifyCreator: false
    };
  }

  // التحقق من قائمة المستهدفين إذا حدّد صاحب الهمسة أشخاصاً معيّنين
  if (wh.allowedTargets.length > 0) {
    const matched =
      wh.allowedTargets.includes(viewerId.toLowerCase()) ||
      (viewerUname !== '' && wh.allowedTargets.includes(viewerUname));
    if (!matched) {
      return {
        allowed: false,
        popupText: '🚫 هذه الهمسة خاصة ومو موجّهة إلك!',
        justLocked: false,
        shouldUpdateCard: false,
        shouldNotifyCreator: false
      };
    }
  }

  const alreadyOpened = wh.openedBy.some(o => o.id === viewerId);
  if (!alreadyOpened) {
    wh.openedBy.push({
      id: viewerId,
      name: viewer.name || 'مستخدم',
      username: viewer.username,
      at: Date.now()
    });
  }

  const maxCount = whisperMaxCount(wh.mode);
  let justLocked = false;
  const limit = wh.allowedTargets.length
    ? Math.min(wh.allowedTargets.length, maxCount ?? wh.allowedTargets.length)
    : maxCount;
  if (limit !== null && wh.openedBy.length >= limit) {
    wh.locked = true;
    justLocked = true;
  }

  return {
    allowed: true,
    popupText: wh.text,
    justLocked,
    shouldUpdateCard: !alreadyOpened || justLocked,
    shouldNotifyCreator: !alreadyOpened
  };
}

export function buildWhisperOwnerNotificationV2(
  wh: WhisperRecord,
  opener: { id: string | number; name: string; username?: string }
): string {
  const SEP = '━━━━━━━━━━━━━━━━━━━';
  const unamePart = opener.username ? ` \\(@${mdV2Escape(opener.username)}\\)` : '';
  const maxCount = whisperMaxCount(wh.mode);
  const statusText = wh.locked
    ? '🔒 انقفلت الهمسة نهائياً وما عاد أحد يقدر يشوفها'
    : maxCount !== null
      ? `📊 فُتحت من *${wh.openedBy.length}* من أصل *${maxCount}*`
      : `🌍 متاحة للجميع \\(عدد القارئين حتى الآن: *${wh.openedBy.length}*\\)`;

  return [
    `🔔 *إشعار فتح همستك\\!*`,
    SEP,
    `👤 *الشخص اللي فتح الهمسة:*`,
    `> \\| *${mdV2Escape(opener.name || 'مستخدم')}* \\|${unamePart}`,
    `💬 *محتوى الهمسة:*`,
    `«${mdV2Escape(wh.text)}»`,
    `🔐 *نوع الهمسة:* ${mdV2Escape(whisperModeLabel(wh.mode))}`,
    statusText
  ].join('\n');
}

// =====================================================================
// أدوات HTTP مساعدة متوافقة مع Cloudflare Workers
// =====================================================================

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';
const MOBILE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const TG_BOT_UA = 'TelegramBot (like TwitterBot)';

export function extractFirstUrl(raw: string): string | null {
  const m = String(raw || '').match(/https?:\/\/[^\s<>"'`]+/i);
  if (!m) return null;
  return m[0].replace(/[),.;!?\]}]+$/, '');
}

function formatDurationSec(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, '0');
  return `${mins}:${rem}`;
}

function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

/**
 * يسحب الملف الثنائي فعلياً ويتأكد أنه فيديو/صورة/صوت حقيقي وليس صفحة خطأ HTML أو 403،
 * حتى إذا فشل أحد المزوّدين ينتقل الكود تلقائياً للطبقة التالية بدون أن تتوقف العملية!
 */
interface ProbedMediaResult {
  directUrl: string;
  bytes?: Uint8Array;
  oversized: boolean;
  sizeMB?: number;
}

/**
 * فحص ذكي وآمن للذاكرة (لا يتجاوز سقف ذاكرة Cloudflare البالغ 128MB أبداً مهما بلغ حجم الفيديو 500MB أو 2GB!):
 * - إذا كان الملف <= 49MB يسحب بايتاته كاملة ليرفعها مباشرة داخل محادثة تيليجرام.
 * - إذا تجاوز 49MB يتحقق من أول حزمة ثنائية حقيقية ثم يغلق الدفق فوراً خلال جزء من الثانية ويعيد الرابط المباشر السحابي الكامل!
 */
async function probeMediaStreamOrBytes(
  url: string,
  headers?: Record<string, string>,
  minBytes = 1500,
  redirect: RequestRedirect = 'follow',
  onStatus?: (status:number, headers:Headers) => void,
  maxBytes = 49 * 1024 * 1024,
  streamTimeoutMs = MEDIA_STREAM_TIMEOUT_MS
): Promise<ProbedMediaResult | null> {
  const MAX_TG_BYTES = maxBytes;
  try {
    // A 20MB video is not a JSON call: give the bytes their own deadline, or a
    // perfectly healthy CDN looks "dead" just because it is slow.
    const r = await boundedFetch(url, {
      redirect,
      // Keep the deadline active while the body is being read too.
      signal: AbortSignal.timeout(streamTimeoutMs),
      headers: {
        'User-Agent': BROWSER_UA,
        ...(headers || {})
      }
    }, streamTimeoutMs);
    onStatus?.(r.status,r.headers);
    if (!r.ok) {
      await r.body?.cancel().catch(() => undefined);
      return null;
    }
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json')) {
      await r.body?.cancel().catch(() => undefined);
      return null;
    }

    const finalUrl = r.url || url;
    const declaredLen = parseInt(r.headers.get('content-length') || '0', 10);
    // A successful partial response isn't a complete song. Never send it.
    let expectedRangeLength = 0;
    if (r.status === 206) {
      const range = (r.headers.get('content-range') || '').match(/^bytes (\d+)-(\d+)\/(\d+)$/i);
      if (!range || Number(range[1]) !== 0 || Number(range[2]) + 1 !== Number(range[3])) {
        await r.body?.cancel().catch(() => undefined); return null;
      }
      expectedRangeLength = Number(range[3]);
    }
    const expectedLength = (r.headers.get('content-encoding') || 'identity') === 'identity' ? declaredLen : 0;

    // إذا أعلن الخادم مسبقاً أن الحجم أكبر من 49MB: نفحص أول بايتات فقط ثم نغلق الاتصال فوراً دون استهلاك الذاكرة!
    if (declaredLen > MAX_TG_BYTES && r.body) {
      const reader = r.body.getReader();
      const first = await reader.read();
      await reader.cancel().catch(() => undefined);
      const sample = first.value;
      if (!sample || sample.byteLength < 64) return null;
      if (sample[0] === 0x3c && (sample[1] === 0x21 || sample[1] === 0x68 || sample[1] === 0x48)) return null;
      return {
        directUrl: finalUrl,
        oversized: true,
        sizeMB: Math.round((declaredLen / (1024 * 1024)) * 10) / 10
      };
    }

    if (!r.body) {
      const buf = new Uint8Array(await r.arrayBuffer());
      if (buf.byteLength < minBytes || (expectedLength > 0 && buf.byteLength !== expectedLength) || (expectedRangeLength > 0 && buf.byteLength !== expectedRangeLength)) return null;
      if (buf[0] === 0x3c && (buf[1] === 0x21 || buf[1] === 0x68 || buf[1] === 0x48)) return null;
      if (buf.byteLength > MAX_TG_BYTES) {
        return {
          directUrl: finalUrl,
          oversized: true,
          sizeMB: Math.round((buf.byteLength / (1024 * 1024)) * 10) / 10
        };
      }
      return { directUrl: finalUrl, bytes: buf, oversized: false };
    }

    // قراءة تدريجية محمية السقف حتى في حال عدم إرسال Content-Length
    const reader = r.body.getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        if (total === 0 && value[0] === 0x3c && (value[1] === 0x21 || value[1] === 0x68 || value[1] === 0x48)) {
          await reader.cancel().catch(() => undefined);
          return null;
        }
        total += value.byteLength;
        if (total > MAX_TG_BYTES) {
          await reader.cancel().catch(() => undefined);
          parts.length = 0;
          return {
            directUrl: finalUrl,
            oversized: true,
            sizeMB: declaredLen > 0 ? Math.round((declaredLen / (1024 * 1024)) * 10) / 10 : undefined
          };
        }
        parts.push(value);
      }
    }

    if (total < minBytes || (expectedLength > 0 && total !== expectedLength) || (expectedRangeLength > 0 && total !== expectedRangeLength)) return null;
    const merged = concatUint8Arrays(parts);
    parts.length = 0;
    return { directUrl: finalUrl, bytes: merged, oversized: false };
  } catch {
    return null;
  }
}

async function tryFetchMediaBytes(
  url: string,
  headers?: Record<string, string>,
  minBytes = 1500
): Promise<Uint8Array | null> {
  const res = await probeMediaStreamOrBytes(url, headers, minBytes);
  return res?.bytes || null;
}

// =====================================================================
// 2) 🎵 البحث عن الأغاني («يوت») وسحب الصوت الكامل (SoundCloud CDN + YouTube Innertube)
// =====================================================================

export interface SongSearchHit {
  /** sc:<trackId> أو sv:<url> أو ht:<url> أو yt:<videoId> */
  videoId: string;
  title: string;
  artist: string;
  duration: string;
  thumbnail: string;
  directAudioUrl?: string;
  directExt?: 'mp3' | 'm4a';
  views?: number;
  official?: boolean;
  /** YouTube Music explicitly labels this result a Song and links an artist entity. Not proof of ownership. */
  musicSong?: boolean;
}


export interface ResolvedAudioPayload {
  url?: string;
  bytes?: Uint8Array;
  headers?: Record<string, string>;
  ext: 'mp3' | 'm4a';
}

let cachedScClientId: { id: string; exp: number } | null = null;
let cachedVisitorData: { id: string; exp: number } | null = null;

/** استخراج client_id حي وتلقائي من مشغّل SoundCloud المدمج العام (w.soundcloud.com/player بدون أي حظر WAF على Cloudflare Workers!) + النسخة المحمولة والويب */
async function getSoundCloudClientId(signal?: AbortSignal): Promise<string | null> {
  if (cachedScClientId && cachedScClientId.exp > Date.now()) {
    return cachedScClientId.id;
  }

  const probeClientId = async (cid: string): Promise<boolean> => {
    try {
      const r = await boundedFetch(`https://api-v2.soundcloud.com/tracks/293?client_id=${encodeURIComponent(cid)}`, {
        headers: {
          'User-Agent': BROWSER_UA,
          Origin: 'https://w.soundcloud.com',
          Referer: 'https://w.soundcloud.com/'
        }, signal
      });
      return r.ok;
    } catch {
      return false;
    }
  };

  // 1) المصدر الذهبي الأول: مشغّل الـ Widget العام (widget.sndcdn.com) — مفتوح عالمياً من كل السيرفرات وCloudflare بدون أي WAF!
  const pageTargets = [
    'https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F293',
    'https://m.soundcloud.com',
    'https://soundcloud.com'
  ];

  for (const pageUrl of pageTargets) {
    if (signal?.aborted) return null;
    try {
      const resp = await boundedFetch(pageUrl, {
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8'
        }, signal
      });
      if (!resp.ok) continue;
      const html = await resp.text();

      // قد يوجد client_id مباشرة داخل HTML المشغّل المدمج!
      const inlineMatch =
        html.match(/["']client_id["']\s*:\s*["']([a-zA-Z0-9_-]{20,64})["']/) ||
        html.match(/client_id\s*:\s*["']([a-zA-Z0-9_-]{20,64})["']/) ||
        html.match(/client_id=([a-zA-Z0-9_-]{20,64})/);
      if (inlineMatch?.[1] && (await probeClientId(inlineMatch[1]))) {
        cachedScClientId = { id: inlineMatch[1], exp: Date.now() + 6 * 3600_000 };
        return inlineMatch[1];
      }

      const scripts =
        html.match(/https:\/\/(?:widget|a-v2|m)\.sndcdn\.com\/[^\s"'<>]+\.js/g) || [];
      for (const scriptUrl of scripts.slice(-8).reverse()) {
        if (signal?.aborted) return null;
        try {
          const sResp = await boundedFetch(scriptUrl, { headers: { 'User-Agent': BROWSER_UA }, signal });
          if (!sResp.ok) continue;
          const js = await sResp.text();
          const candidates = Array.from(
            js.matchAll(/(?:["']?client_id["']?\s*[:=]\s*["']?)([a-zA-Z0-9_-]{24,48})/g)
          ).map(m => m[1]);
          for (const cid of candidates.slice(0, 4)) {
            if (await probeClientId(cid)) {
              cachedScClientId = { id: cid, exp: Date.now() + 6 * 3600_000 };
              return cid;
            }
          }
        } catch {
          continue;
        }
      }
    } catch {
      continue;
    }
  }

  return null;
}

function cleanSongTitle(raw: string): string {
  return String(raw || '')
    .replace(/\s*[\(\[](official\s*(music\s*)?video|official\s*audio|lyrics?|حصرياً?|نسخة أصلية|4k|hd|hq)[\)\]]\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** البحث في SoundCloud عن الأغاني الكاملة حصراً (استبعاد المقاطع الترويجية القصيرة SNIP) */
async function searchSoundCloudSongs(query: string, limit = 5, signal?: AbortSignal): Promise<SongSearchHit[]> {
  const clientId = await getSoundCloudClientId(signal);
  if (!clientId) return [];
  try {
    const url =
      `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}` +
      `&client_id=${encodeURIComponent(clientId)}&limit=${Math.max(12, limit * 3)}`;
    const res = await boundedFetch(url, {
      headers: {
        'User-Agent': BROWSER_UA,
        Origin: 'https://soundcloud.com',
        Referer: 'https://soundcloud.com/'
      }, signal
    });
    if (res.status === 401 || res.status === 403) {
      cachedScClientId = null;
      return [];
    }
    if (!res.ok) return [];
    const data: any = await res.json();
    const list: any[] = data?.collection || [];
    const hits: SongSearchHit[] = [];

    for (const t of list) {
      if (!t?.id) continue;
      // استبعاد المقاطع المقصوصة (30 ثانية Go+) أو القصيرة جداً أو الطويلة جداً (> 25 دقيقة حتى لا تتجاوز 50MB)
      if (String(t.policy || '').toUpperCase() === 'SNIP') continue;
      const durMs = Number(t.full_duration || t.duration || 0);
      if (durMs < 25_000 || durMs > 25 * 60_000) continue;
      const transcodings: any[] = t?.media?.transcodings || [];
      if (!transcodings.length) continue;

      const title = cleanSongTitle(t.title || query) || query;
      const artist =
        t?.publisher_metadata?.artist ||
        t?.user?.username ||
        'فنان';
      const thumb = String(t.artwork_url || t?.user?.avatar_url || '').replace('-large', '-t500x500');

      hits.push({
        videoId: `sc:${t.id}`,
        title,
        artist,
        duration: formatDurationSec(Math.round(durMs / 1000)),
        thumbnail: thumb,
        views: Number(t.playback_count) || undefined,
        official: Boolean(t?.user?.verified)
      });
      if (hits.length >= limit) break;
    }
    return hits;
  } catch {
    return [];
  }
}

/** Third-party responses are untrusted. Never fetch arbitrary internal hosts
 * or follow their redirects in the explicit-source selection path. */
function trustedYoutSourceUrl(raw:unknown, source:'sc'|'sv'|'ht'):boolean {
  if (typeof raw !== 'string') return false;
  try {
    const u=new URL(raw), host=u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
    if (source === 'sc') return host === 'api-v2.soundcloud.com' || host === 'sndcdn.com' || host.endsWith('.sndcdn.com');
    if (source === 'sv') return host === 'saavncdn.com' || host.endsWith('.saavncdn.com') || host === 'jiosaavn.com' || host.endsWith('.jiosaavn.com');
    return host === 'hearthis.app' || host.endsWith('.hearthis.app') || host === 'hearthis.at' || host.endsWith('.hearthis.at');
  } catch { return false; }
}

/** Classify rejected links without emitting hostnames, paths or signed tokens.
 * This does not expand the allowed destinations or make network requests. */
function soundCloudUrlRejection(raw:unknown):string {
  if (typeof raw!=='string' || !raw) return 'missing';
  try {
    const u=new URL(raw);
    if (u.protocol!=='https:') return 'non-https';
    if (u.username || u.password) return 'credentials';
    if (u.port && u.port!=='443') return 'port';
    const host=u.hostname.toLowerCase();
    return host==='soundcloud.com' || host.endsWith('.soundcloud.com') ? 'other-soundcloud-host' : 'other-host';
  } catch {return 'malformed';}
}

/** سحب ملف MP3 كامل ونقي 100% من SoundCloud (يدعم كلاً من Progressive MP3 وتجميع شرائح HLS MP3 من AWS CloudFront) */
async function resolveSoundCloudAudio(trackId: string, strict = false, detail?: YoutDetail): Promise<ResolvedAudioPayload | null> {
  if (strict && !/^\d+$/.test(trackId)) {detail?.('invalid track ID'); return null;}
  const clientId = await getSoundCloudClientId();
  if (!clientId) {detail?.('client unavailable'); return null;}
  detail?.('client available');

  try {
    const infoRes = await boundedFetch(
      `https://api-v2.soundcloud.com/tracks/${encodeURIComponent(trackId)}?client_id=${encodeURIComponent(clientId)}`,
      {
        headers: {
          'User-Agent': BROWSER_UA,
          Origin: 'https://soundcloud.com',
          Referer: 'https://soundcloud.com/'
        }, ...(strict ? {redirect:'manual' as const} : {})
      }
    );
    detail?.(`track HTTP ${infoRes.status}`);
    if (!infoRes.ok) return null;
    const track: any = await infoRes.json();
    if (strict && String(track?.id || '') !== trackId) {detail?.('track ID mismatch'); return null;}
    if (strict && String(track?.policy || '').toUpperCase() === 'SNIP') {detail?.('track is snippet'); return null;}
    const transcodings: any[] = Array.isArray(track?.media?.transcodings) ? track.media.transcodings : [];
    detail?.(`formats progressive ${transcodings.filter(t=>t?.format?.protocol==='progressive').length} hls ${transcodings.filter(t=>t?.format?.protocol==='hls').length}`);

    // 1) الأولوية للرابط المباشر Progressive MP3 مع فحص البايتات الفعلي بالذاكرة
    const progMp3 =
      transcodings.find(
        t => t?.format?.protocol === 'progressive' && String(t?.format?.mime_type || '').includes('mpeg')
      ) || transcodings.find(t => t?.format?.protocol === 'progressive');

    if (progMp3?.url && strict && !trustedYoutSourceUrl(progMp3.url, 'sc')) detail?.('progressive URL rejected');
    if (progMp3?.url && (!strict || trustedYoutSourceUrl(progMp3.url, 'sc'))) {
      const sRes = await boundedFetch(
        `${progMp3.url}${progMp3.url.includes('?') ? '&' : '?'}client_id=${encodeURIComponent(clientId)}`,
        { headers: { 'User-Agent': BROWSER_UA }, ...(strict ? {redirect:'manual' as const} : {}) }
      );
      detail?.(`progressive HTTP ${sRes.status}`);
      if (sRes.ok) {
        const sj: any = await sRes.json();
        if (strict && !trustedYoutSourceUrl(sj?.url, 'sc')) detail?.('progressive file URL rejected');
        if (sj?.url && (!strict || trustedYoutSourceUrl(sj.url, 'sc'))) {
          const verifiedProg = strict
            ? (await probeMediaStreamOrBytes(String(sj.url), { 'User-Agent': BROWSER_UA }, 2000, 'manual', status=>detail?.(`progressive file HTTP ${status}`)))?.bytes || null
            : await tryFetchMediaBytes(String(sj.url), { 'User-Agent': BROWSER_UA }, 20_000);
          if (verifiedProg) detail?.(`progressive bytes ${verifiedProg.length} format ${youtAudioFormat(verifiedProg) || 'unknown'}`);
          else detail?.('progressive file rejected');
          if (verifiedProg && (!strict || isYoutUploadableAudio(verifiedProg))) {
            return { bytes: verifiedProg, url: String(sj.url), ext: 'mp3', headers: { 'User-Agent': BROWSER_UA } };
          }
        }
      }
    }

    // 2) إذا كانت الأغنية بصيغة HLS (.m3u8) نسحب ترويسة #EXT-X-MAP (إن وجدت لملفات fMP4/AAC) + الشرائح بالتوازي من CloudFront!
    const hlsCandidates = [...new Set([
      ...transcodings.filter(
        t => t?.format?.protocol === 'hls' && String(t?.format?.mime_type || '').includes('mpeg')
      ),
      ...transcodings.filter(
        t => t?.format?.protocol === 'hls' && String(t?.format?.mime_type || '').includes('mp4')
      ),
      ...transcodings.filter(
        t => t?.format?.protocol === 'hls' && !String(t?.format?.mime_type || '').includes('ogg')
      )
    ])];

    for (const hlsEntry of hlsCandidates) {
      if (!hlsEntry?.url || (strict && !trustedYoutSourceUrl(hlsEntry.url, 'sc'))) {detail?.('hls URL rejected'); continue;}
      const mimeStr = String(hlsEntry?.format?.mime_type || '').toLowerCase();
      const sRes = await boundedFetch(
        `${hlsEntry.url}${hlsEntry.url.includes('?') ? '&' : '?'}client_id=${encodeURIComponent(clientId)}`,
        { headers: { 'User-Agent': BROWSER_UA }, ...(strict ? {redirect:'manual' as const} : {}) }
      );
      detail?.(`hls HTTP ${sRes.status}`);
      if (!sRes.ok) continue;
      const sj: any = await sRes.json();
      if (!sj?.url || (strict && !trustedYoutSourceUrl(sj.url, 'sc'))) {detail?.(`playlist URL rejected: ${soundCloudUrlRejection(sj?.url)}`); continue;}

      const m3uRes = await boundedFetch(String(sj.url), { headers: { 'User-Agent': BROWSER_UA }, ...(strict ? {redirect:'manual' as const} : {}) });
      detail?.(`playlist HTTP ${m3uRes.status}`);
      if (!m3uRes.ok) continue;
      const m3uText = await m3uRes.text();

      // مهم جداً: التقاط مقطع التهيئة #EXT-X-MAP:URI="..." حتى لا يرفض تيليجرام ملفات fMP4/M4A الحديثة!
      const mapMatch = m3uText.match(/#EXT-X-MAP:URI="([^"]+)"/);
      const initUrl = mapMatch?.[1]
        ? mapMatch[1].startsWith('http')
          ? mapMatch[1]
          : new URL(mapMatch[1], String(sj.url)).toString()
        : null;

      const mediaSegs = m3uText
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l && !l.startsWith('#'))
        .map(l => (l.startsWith('http') ? l : new URL(l, String(sj.url)).toString()));

      // The legacy path used to silently slice long playlists. Never send a
      // partial selected track, a live/encrypted playlist, or a range segment.
      if (strict && (!/#EXT-X-ENDLIST(?:\s|$)/.test(m3uText) || /#EXT-X-(?:KEY|BYTERANGE|DISCONTINUITY)(?::|\s|$)/.test(m3uText) || mediaSegs.length > (initUrl ? 38 : 39))) {detail?.('playlist unsupported or over segment limit'); continue;}
      detail?.(`playlist segments ${mediaSegs.length}`);
      if (mediaSegs.length > 0) {
        const allUrls = initUrl ? [initUrl, ...mediaSegs.slice(0, 38)] : mediaSegs.slice(0, 39);
        const chunks: Uint8Array[] = [];
        if (strict && allUrls.some(u => !trustedYoutSourceUrl(u, 'sc'))) {detail?.('segment URL rejected'); continue;}
        const batchSize = strict ? 4 : 10;
        for (let i = 0; i < allUrls.length; i += batchSize) {
          const batch = allUrls.slice(i, i + batchSize);
          const buffers = await Promise.all(
            batch.map(async u => {
              if (strict) {
                const segment = await probeMediaStreamOrBytes(u, { 'User-Agent': BROWSER_UA }, 1, 'manual', undefined, 2 * 1024 * 1024);
                if (!segment?.bytes) throw new Error('seg_failed');
                return segment.bytes;
              }
              const r = await boundedFetch(u, { headers: { 'User-Agent': BROWSER_UA } });
              if (!r.ok) throw new Error('seg_failed');
              return new Uint8Array(await r.arrayBuffer());
            })
          );
          chunks.push(...buffers);
          if (strict && chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0) > 49 * 1024 * 1024) return null;
        }
        const merged = concatUint8Arrays(chunks);
        detail?.(`hls bytes ${merged.length} format ${youtAudioFormat(merged) || 'unknown'}`);
        if (merged.byteLength > 20_000 && (!strict || isYoutUploadableAudio(merged))) {
          const ext: 'mp3' | 'm4a' = initUrl || mimeStr.includes('mp4') ? 'm4a' : 'mp3';
          return { bytes: merged, ext };
        }
      }
    }
  } catch {
    detail?.('network-or-parse-error');
    return null;
  }
  return null;
}

/** جلب visitorData حي من يوتيوب لتحاشي رفض عملاء Innertube الحديثة */
async function getYouTubeVisitorData(timeoutMs = MEDIA_STEP_TIMEOUT_MS): Promise<string> {
  if (cachedVisitorData && cachedVisitorData.exp > Date.now()) {
    return cachedVisitorData.id;
  }
  try {
    const res = await boundedFetch('https://www.youtube.com/sw.js_data', {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(timeoutMs)
    }, timeoutMs);
    if (res.ok) {
      const txt = await res.text();
      const m = txt.match(/"(Cgt[a-zA-Z0-9_\-%=]{12,})"/);
      if (m?.[1]) {
        cachedVisitorData = { id: m[1], exp: Date.now() + 2 * 3600_000 };
        return m[1];
      }
    }
  } catch {
    // fallback below
  }
  return '';
}

export function parseDurationSeconds(dur?: string): number {
  const parts = String(dur || '')
    .trim()
    .split(':')
    .map(p => parseInt(p, 10));
  if (parts.some(n => !Number.isFinite(n))) return 210;
  if (parts.length === 3) return Math.max(15, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  if (parts.length === 2) return Math.max(15, parts[0] * 60 + parts[1]);
  if (parts.length === 1 && parts[0] > 0) return Math.max(15, parts[0]);
  return 210;
}

interface CloudExtractResult {
  url: string;
  bytes?: Uint8Array;
  oversized?: boolean;
  sizeMB?: number;
  quality?: string;
  title?: string;
  ext: 'mp4' | 'm4a';
}

/** فك تشفير استجابة Savetube السحابية (AES-128-CBC عبر WebCrypto المدمج في Cloudflare Workers) وسحب ملف MP4/MP3 العام حتى لو تجاوز 50MB! */
type YoutDetail = (detail: string) => void;

async function extractViaSavetubeCloud(
  videoId: string,
  mode: 'video' | 'audio',
  customQualities?: string[],
  acceptAudio?: (bytes: Uint8Array) => boolean,
  deadline = Infinity,
  detail?: YoutDetail
): Promise<CloudExtractResult | null> {
  const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const keyHex = 'C5D58EF67A7584E4A29F6C35BBC4EB12';
  const keyBytes = new Uint8Array(keyHex.match(/.{1,2}/g)!.map(b => parseInt(b, 16)));

  const cdns: string[] = [];
  // Metadata and the media body share the same deadline; a failed CDN must
  // not turn a twelve-second fallback budget into several nine-second waits.
  const remaining = () => Number.isFinite(deadline)
    ? Math.max(0, Math.min(MEDIA_STEP_TIMEOUT_MS, deadline - Date.now())) : MEDIA_STEP_TIMEOUT_MS;
  const fetchStage = (target: string, init: RequestInit) => {
    const budget = Math.max(1, remaining());
    return boundedFetch(target, { ...init, signal: AbortSignal.timeout(budget) }, budget);
  };
  try {
    if (remaining() <= 0) return null;
    const cdnRes = await fetchStage('https://media.savetube.me/api/random-cdn', {
      headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' }
    });
    detail?.(`cdn HTTP ${cdnRes.status}`);
    if (cdnRes.ok) {
      const cj: any = await cdnRes.json();
      if (cj?.cdn) cdns.push(String(cj.cdn));
    }
  } catch {
    detail?.('cdn network-or-parse-error');
    // fallback cdns below
  }
  for (const fallbackCdn of ['cdn59.savetube.su', 'cdn54.savetube.su', 'cdn61.savetube.su']) {
    if (!cdns.includes(fallbackCdn)) cdns.push(fallbackCdn);
  }

  let bestOversized: CloudExtractResult | null = null;

  for (const cdn of cdns.slice(0, 3)) {
    if (Date.now() >= deadline) break;
    try {
      const infoRes = await fetchStage(`https://${cdn}/v2/info`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': BROWSER_UA,
          Origin: 'https://yt.savetube.me',
          Referer: 'https://yt.savetube.me/'
        },
        body: JSON.stringify({ url: ytUrl })
      });
      detail?.(`info HTTP ${infoRes.status}`);
      if (!infoRes.ok) continue;
      const infoJson: any = await infoRes.json();
      const b64 = String(infoJson?.data || '').replace(/\s+/g, '');
      if (!b64) continue;

      const rawBin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      if (rawBin.byteLength <= 16) continue;
      const iv = rawBin.slice(0, 16);
      const encrypted = rawBin.slice(16);

      const cryptoKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['decrypt']);
      const plainBuf = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, cryptoKey, encrypted);
      const parsed: any = JSON.parse(new TextDecoder().decode(plainBuf));
      const dlKey = parsed?.key;
      if (!dlKey) continue;

      // ترتيب تنازلي ذكي: إذا كانت 360p أكبر من 49MB نحفظ رابطها المباشر الكامل ونفحص 240p ثم 144p لرفع نسخة تعمل داخل تيليجرام أيضاً!
      const qualities = customQualities || (mode === 'audio' ? ['128'] : ['360', '240', '144']);
      for (const q of qualities) {
        if (Date.now() >= deadline) break;
        const dlRes = await fetchStage(`https://${cdn}/download`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': BROWSER_UA,
            Origin: 'https://yt.savetube.me',
            Referer: 'https://yt.savetube.me/'
          },
          body: JSON.stringify({
            downloadType: mode === 'audio' ? 'audio' : 'video',
            quality: q,
            key: dlKey
          })
        });
        detail?.(`download HTTP ${dlRes.status}`);
        if (!dlRes.ok) continue;
        const dlJson: any = await dlRes.json();
        const fileUrl = dlJson?.data?.downloadUrl;
        if (fileUrl && String(fileUrl).startsWith('http')) {
          if (Date.now() >= deadline) break;
          const probed = await probeMediaStreamOrBytes(String(fileUrl), { 'User-Agent': BROWSER_UA }, 8_000, 'follow', undefined, 49 * 1024 * 1024,
            Math.max(1, Math.min(MEDIA_STREAM_TIMEOUT_MS, deadline - Date.now())));
          if (probed?.bytes && (mode !== 'audio' || !acceptAudio || acceptAudio(probed.bytes))) {
            return {
              url: probed.directUrl,
              bytes: probed.bytes,
              quality: q,
              title: parsed?.title ? String(parsed.title) : undefined,
              ext: mode === 'audio' ? 'm4a' : 'mp4'
            };
          }
          if (probed?.oversized && !bestOversized) {
            bestOversized = {
              url: probed.directUrl,
              oversized: true,
              sizeMB: probed.sizeMB,
              quality: q,
              title: parsed?.title ? String(parsed.title) : undefined,
              ext: mode === 'audio' ? 'm4a' : 'mp4'
            };
          }
        }
      }
      if (bestOversized) return bestOversized;
    } catch {
      detail?.('network-or-parse-error');
      continue;
    }
  }
  return bestOversized;
}

/** سحب الفيديو/الصوت عبر خادم OceanSaver السحابي (يعمل من أي IP على Cloudflare Workers ويدعم حتى الأحجام الأكبر من 50MB!) */
async function extractViaOceanSaverCloud(
  videoId: string,
  mode: 'video' | 'audio',
  preferredFormat?: string,
  acceptAudio?: (bytes: Uint8Array) => boolean,
  deadline = Infinity,
  detail?: YoutDetail
): Promise<CloudExtractResult | null> {
  try {
    const remaining = () => Number.isFinite(deadline)
      ? Math.max(0, Math.min(MEDIA_STEP_TIMEOUT_MS, deadline - Date.now())) : MEDIA_STEP_TIMEOUT_MS;
    const fetchStage = (target: string, init: RequestInit) => {
      const budget = Math.max(1, remaining());
      return boundedFetch(target, { ...init, signal: AbortSignal.timeout(budget) }, budget);
    };
    if (remaining() <= 0) return null;
    const ytUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const fmt = preferredFormat || (mode === 'audio' ? 'm4a' : '360');
    const startUrl =
      `https://p.oceansaver.in/ajax/download.php?copyright=0&format=${fmt}` +
      `&url=${encodeURIComponent(ytUrl)}&api=dfcb6d76f2f6a9894gjkege8a4ab232222`;
    const r = await fetchStage(startUrl, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json',
        Referer: 'https://y2down.cc/'
      }
    });
    detail?.(`job HTTP ${r.status}`);
    if (!r.ok) return null;
    const j: any = await r.json();
    const jobId = j?.id;
    if (!jobId) return null;

    for (let poll = 0; poll < 9 && Date.now() < deadline; poll++) {
      await new Promise(res => setTimeout(res, Math.min(remaining(), poll === 0 ? 500 : 900)));
      if (remaining() <= 0) break;
      const pr = await fetchStage(`https://p.oceansaver.in/ajax/progress.php?id=${encodeURIComponent(String(jobId))}`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' }
      });
      detail?.(`progress HTTP ${pr.status}`);
      if (!pr.ok) continue;
      const pj: any = await pr.json();
      if (pj?.download_url && String(pj.download_url).startsWith('http')) {
        if (remaining() <= 0) break;
        const probed = await probeMediaStreamOrBytes(String(pj.download_url), { 'User-Agent': BROWSER_UA }, 8_000, 'follow', undefined, 49 * 1024 * 1024,
          Math.max(1, Math.min(MEDIA_STREAM_TIMEOUT_MS, deadline - Date.now())));
        if (probed?.bytes && (mode !== 'audio' || !acceptAudio || acceptAudio(probed.bytes))) {
          return {
            url: probed.directUrl,
            bytes: probed.bytes,
            quality: fmt,
            title: j?.title ? String(j.title) : undefined,
            ext: mode === 'audio' ? 'm4a' : 'mp4'
          };
        }
        if (probed?.oversized) {
          return {
            url: probed.directUrl,
            oversized: true,
            sizeMB: probed.sizeMB,
            quality: fmt,
            title: j?.title ? String(j.title) : undefined,
            ext: mode === 'audio' ? 'm4a' : 'mp4'
          };
        }
        break;
      }
      if (pj?.success === 0 && Number(pj?.progress || 0) >= 1000) break;
    }
  } catch {
    detail?.('network-or-parse-error');
    return null;
  }
  return null;
}

interface YTClientProfile {
  name: string;
  version: string;
  ua: string;
  extraContext?: Record<string, any>;
}

const YT_NATIVE_CLIENTS: YTClientProfile[] = [
  {
    name: 'ANDROID_TESTSUITE',
    version: '1.9',
    ua: 'com.google.android.youtube/1.9 (Linux; U; Android 12; US) gzip',
    extraContext: { androidSdkVersion: 31, osName: 'Android', osVersion: '12' }
  },
  {
    name: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER',
    version: '2.0',
    ua: 'Mozilla/5.0 (PlayStation; PlayStation 4/11.52) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.4 Safari/605.1.15',
    extraContext: {}
  },
  {
    name: 'ANDROID_VR',
    version: '1.65.10',
    ua: 'com.google.android.apps.youtube.vr.oculus/1.65.10 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip',
    extraContext: { androidSdkVersion: 32, osName: 'Android', osVersion: '12L' }
  },
  {
    name: 'IOS',
    version: '20.10.4',
    ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    extraContext: { deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82' }
  },
  {
    name: 'VISIONOS',
    version: '0.1',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    extraContext: { deviceMake: 'Apple', deviceModel: 'RealityDevice14,1', osName: 'visionOS', osVersion: '2.1' }
  }
];

/** Pulls one embedded `ytInitialPlayerResponse` object out of a YouTube page. */
function extractPlayerResponseFromHtml(html: string): any | null {
  const marker = html.indexOf('ytInitialPlayerResponse');
  if (marker < 0) return null;
  const braceStart = html.indexOf('{', marker);
  if (braceStart < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = braceStart; i < html.length && i < braceStart + 4_000_000; i += 1) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(braceStart, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Last-resort YouTube path that does not need any third party: the public embed
 * page embeds the same player response the API returns. Datacenter IPs often get
 * a bot check here too, but when it works it is the fastest source available.
 */
async function extractViaYouTubeEmbedPage(
  videoId: string,
  mode: 'audio' | 'video',
  acceptAudio?: (bytes: Uint8Array) => boolean,
  deadline = Infinity,
  detail?: YoutDetail
): Promise<{ url: string; bytes?: Uint8Array; ua: string; ext: 'm4a' | 'mp4' } | null> {
  for (const pageUrl of [`https://www.youtube.com/embed/${videoId}`, `https://www.youtube.com/watch?v=${videoId}`]) {
    if (Date.now() >= deadline) break;
    try {
      const res = await boundedFetch(pageUrl, {
        headers: {
          'User-Agent': BROWSER_UA,
          'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8'
        }
      });
      detail?.(`page HTTP ${res.status}`);
      if (!res.ok) continue;
      const html = await res.text();
      const player = extractPlayerResponseFromHtml(html);
      if (!player) continue;
      if (String(player?.playabilityStatus?.status || '') !== 'OK') continue;
      const muxed: any[] = player?.streamingData?.formats || [];
      const adaptive: any[] = player?.streamingData?.adaptiveFormats || [];
      const candidates =
        mode === 'audio'
          ? adaptive.filter(f => String(f.mimeType || '').startsWith('audio/mp4') && f.url)
          : [...muxed.filter(f => f.itag === 18 && f.url), ...muxed.filter(f => f.url)];
      for (const format of candidates.slice(0, 3)) {
        if (Date.now() >= deadline) break;
        const verified = await tryFetchMediaBytes(String(format.url), { 'User-Agent': BROWSER_UA }, 10_000);
        if (verified && (mode !== 'audio' || !acceptAudio || acceptAudio(verified))) {
          return { url: String(format.url), bytes: verified, ua: BROWSER_UA, ext: mode === 'audio' ? 'm4a' : 'mp4' };
        }
      }
    } catch {
      detail?.('network-or-parse-error');
      continue;
    }
  }
  return null;
}

/** استخراج دفق الصوت أو الفيديو من YouTube Innertube مع إرفاق الـ User-Agent المطابق تماماً لتجنب خطأ 403 */
async function extractViaYouTubeNative(
  videoId: string,
  mode: 'audio' | 'video',
  acceptAudio?: (bytes: Uint8Array) => boolean,
  deadline = Infinity,
  includeMirrors = true,
  detail?: YoutDetail
): Promise<{ url: string; bytes?: Uint8Array; ua: string; ext: 'm4a' | 'mp4' } | null> {
  // A slow optional visitor lookup or early client must not consume the whole
  // Yout budget before later clients are attempted. Other media paths retain
  // their existing per-request limits when no deadline is supplied.
  const bounded = Number.isFinite(deadline);
  const visitorBudget = bounded ? Math.max(1, Math.min(700, deadline - Date.now())) : MEDIA_STEP_TIMEOUT_MS;
  const visitorData = await getYouTubeVisitorData(visitorBudget);

  for (const profile of YT_NATIVE_CLIENTS) {
    if (Date.now() >= deadline) break;
    try {
      const clientObj: Record<string, any> = {
        clientName: profile.name,
        clientVersion: profile.version,
        hl: 'ar',
        gl: 'US',
        ...(profile.extraContext || {})
      };
      if (visitorData) clientObj.visitorData = visitorData;

      const contextBody: Record<string, any> = { client: clientObj };
      if (profile.name === 'TVHTML5_SIMPLY_EMBEDDED_PLAYER') {
        contextBody.thirdParty = { embedUrl: 'https://www.youtube.com/' };
      }

      const clientIdHeader =
        profile.name === 'ANDROID_TESTSUITE'
          ? '30'
          : profile.name === 'IOS'
            ? '5'
            : profile.name === 'ANDROID_VR'
              ? '28'
              : profile.name === 'TVHTML5_SIMPLY_EMBEDDED_PLAYER'
                ? '85'
                : '101';

      const playerBudget = bounded ? Math.max(1, Math.min(2200, deadline - Date.now())) : MEDIA_STEP_TIMEOUT_MS;
      const playerRes = await boundedFetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        signal: AbortSignal.timeout(playerBudget),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': profile.ua,
          'X-YouTube-Client-Name': clientIdHeader,
          'X-YouTube-Client-Version': profile.version
        },
        body: JSON.stringify({
          videoId,
          contentCheckOk: true,
          racyCheckOk: true,
          context: contextBody
        })
      }, playerBudget);
      detail?.(`${profile.name.replaceAll("_", "-")} HTTP ${playerRes.status}`);
      if (!playerRes.ok) continue;
      const pJson: any = await playerRes.json();
      const playStatus = String(pJson?.playabilityStatus?.status || 'unknown');
      detail?.(`play ${/^[A-Z_]{1,32}$/.test(playStatus) ? playStatus.replaceAll('_','-') : 'unknown'}`);
      const adaptive: any[] = pJson?.streamingData?.adaptiveFormats || [];
      const muxed: any[] = pJson?.streamingData?.formats || [];

      if (mode === 'audio') {
        const candidates = adaptive.filter(f => f.url && (f.itag === 140 || String(f.mimeType || '').startsWith('audio/mp4')))
          .sort((a, b) => Number(b.itag === 140) - Number(a.itag === 140));
        detail?.(`audio candidates ${candidates.length}`);
        for (const audio of candidates.slice(0, 3)) {
          if (Date.now() >= deadline) break;
          const verified = await tryFetchMediaBytes(String(audio.url), { 'User-Agent': profile.ua }, 2000);
          if (verified && (!acceptAudio || acceptAudio(verified))) {
            return { url: String(audio.url), bytes: verified, ua: profile.ua, ext: 'm4a' };
          }
        }
      } else {
        // نرتّب الجودات المدمجة (صوت + صورة بملف MP4 واحد تحت سقف تيليجرام 50MB): itag 18 (360p مضمون دائماً بالحجم) ثم 22 (720p)
        const candidates = [
          ...muxed.filter(f => f.itag === 18 && f.url),
          ...muxed.filter(f => f.itag === 22 && f.url),
          ...muxed.filter(f => f.url)
        ];
        for (const vid of candidates) {
          const verified = await tryFetchMediaBytes(String(vid.url), { 'User-Agent': profile.ua }, 10_000);
          if (verified) {
            return { url: String(vid.url), bytes: verified, ua: profile.ua, ext: 'mp4' };
          }
        }

        // دعم إضافي لـ HLS المدمج (IOS hlsManifestUrl بدون أي حاجة لـ poToken!) للمقاطع القصيرة وShorts
        const hlsMaster = String(pJson?.streamingData?.hlsManifestUrl || '');
        if (hlsMaster.startsWith('http')) {
          try {
            const masterRes = await boundedFetch(hlsMaster, { headers: { 'User-Agent': profile.ua } });
            if (masterRes.ok) {
              const masterTxt = await masterRes.text();
              const variantUrls = masterTxt
                .split(/\r?\n/)
                .map(l => l.trim())
                .filter(l => l.startsWith('http'));
              const chosenVariant = variantUrls[Math.floor(variantUrls.length / 2)] || variantUrls[0];
              if (chosenVariant) {
                const plRes = await boundedFetch(chosenVariant, { headers: { 'User-Agent': profile.ua } });
                if (plRes.ok) {
                  const plTxt = await plRes.text();
                  const segs = plTxt
                    .split(/\r?\n/)
                    .map(l => l.trim())
                    .filter(l => l && !l.startsWith('#'))
                    .map(l => (l.startsWith('http') ? l : new URL(l, chosenVariant).toString()));
                  if (segs.length > 0 && segs.length <= 36) {
                    const chunks: Uint8Array[] = [];
                    for (let i = 0; i < segs.length; i += 9) {
                      const batch = segs.slice(i, i + 9);
                      const bufs = await Promise.all(
                        batch.map(async u => {
                          const r = await boundedFetch(u, { headers: { 'User-Agent': profile.ua } });
                          if (!r.ok) throw new Error('seg_err');
                          return new Uint8Array(await r.arrayBuffer());
                        })
                      );
                      chunks.push(...bufs);
                    }
                    const mergedTs = concatUint8Arrays(chunks);
                    if (mergedTs.byteLength > 15_000 && mergedTs.byteLength <= 48 * 1024 * 1024) {
                      return { url: chosenVariant, bytes: mergedTs, ua: profile.ua, ext: 'mp4' };
                    }
                  }
                }
              }
            }
          } catch {
            // continue
          }
        }
      }
    } catch {
      detail?.('network-or-parse-error');
      continue;
    }
  }

  // صفحة التضمين العامة — بدون وسيط خارجي (قد تنجح وقت يفشل نداء innertube)
  const embedPage = await extractViaYouTubeEmbedPage(videoId, mode, acceptAudio, deadline, detail);
  if (embedPage?.bytes) return embedPage;

  if (!includeMirrors) return null;
  return (await extractViaPiped(videoId, mode, acceptAudio, deadline)) ||
    (await extractViaInvidious(videoId, mode, acceptAudio, deadline));
}

/** Try the public YouTube Music player for the selected ID, not a new search.
 * Music search results can have a playable WEB_REMIX stream even when the
 * ordinary YouTube clients report UNPLAYABLE. No cookies, keys or PO token.
 * This path is best-effort: Music may still require login or block Workers. */
async function extractViaYouTubeMusicAudio(videoId: string, detail?: YoutDetail): Promise<ResolvedAudioPayload | null> {
  const version = '1.20250224.01.00';
  try {
    const response = await boundedFetch('https://music.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST', signal: AbortSignal.timeout(2500),
      headers: {
        'Content-Type': 'application/json', 'User-Agent': BROWSER_UA,
        'Origin': 'https://music.youtube.com', 'Referer': 'https://music.youtube.com/',
        'X-YouTube-Client-Name': '67', 'X-YouTube-Client-Version': version
      },
      body: JSON.stringify({ videoId, contentCheckOk: true, racyCheckOk: true,
        context: { client: { clientName: 'WEB_REMIX', clientVersion: version, hl: 'ar', gl: 'IQ' } } })
    }, 2500);
    detail?.(`WEB-REMIX HTTP ${response.status}`);
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); return null; }
    const player: any = await response.json();
    const status = String(player?.playabilityStatus?.status || 'unknown');
    detail?.(`play ${/^[A-Z_]{1,32}$/.test(status) ? status.replaceAll('_', '-') : 'unknown'}`);
    if (status !== 'OK' || player?.videoDetails?.videoId !== videoId) {
      if (status === 'OK') detail?.('video ID missing or mismatched');
      return null;
    }
    const formats: any[] = player?.streamingData?.adaptiveFormats || [];
    const candidates = formats.filter(f => f.url && (f.itag === 140 || String(f.mimeType || '').startsWith('audio/mp4')))
      .sort((a, b) => Number(b.itag === 140) - Number(a.itag === 140)).slice(0, 2);
    detail?.(`audio candidates ${candidates.length}`);
    for (const format of candidates) {
      // The player JSON is untrusted. Never fetch an arbitrary host supplied as a media URL.
      let url: URL;
      try { url = new URL(String(format.url)); } catch { continue; }
      if (url.protocol !== 'https:' || url.username || url.password ||
          !(url.hostname === 'googlevideo.com' || url.hostname.endsWith('.googlevideo.com'))) continue;
      const result = await probeMediaStreamOrBytes(url.toString(), { 'User-Agent': BROWSER_UA },
        2000, 'manual', undefined, 49 * 1024 * 1024, 7000);
      if (isYoutUploadableAudio(result?.bytes)) return { bytes: result!.bytes!, ext: 'm4a' };
    }
  } catch { detail?.('network-or-parse-error'); }
  return null;
}

/** Separate stages ensure a slow native client cannot consume all mirror time. */
async function extractViaPiped(
  videoId: string, mode: 'audio' | 'video', acceptAudio?: (bytes: Uint8Array) => boolean, deadline = Infinity,
  detail?: YoutDetail
): Promise<{ url: string; bytes?: Uint8Array; ua: string; ext: 'm4a' | 'mp4' } | null> {
  // بدائل Piped الموزّعة (تمرّر الصوت الحقيقي عبر بروكسيات خارج داتاسنتر Cloudflare مع فحص البايتات الفعلي!)
  const pipedNodes = [
    'https://api.piped.private.coffee',
    'https://pipedapi.kavin.rocks',
    'https://pipedapi.adminforge.de',
    'https://pipedapi.ducks.party'
  ];
  for (const pNode of pipedNodes) {
    if (Date.now() >= deadline) break;
    try {
      const pRes = await boundedFetch(`${pNode}/streams/${encodeURIComponent(videoId)}`, {
        headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' }
      }, Number.isFinite(deadline) ? Math.min(3500, Math.max(1, deadline - Date.now())) : MEDIA_STEP_TIMEOUT_MS);
      detail?.(`${new URL(pNode).hostname} HTTP ${pRes.status}`);
      if (!pRes.ok) continue;
      const pData: any = await pRes.json();
      if (mode === 'audio') {
        const aStreams: any[] = pData?.audioStreams || [];
        const candidates = aStreams.filter(s => String(s.mimeType || '').includes('mp4') && s.url).slice(0, 3);
        detail?.(`audio candidates ${candidates.length}`);
        for (const candidate of candidates) {
          if (Date.now() >= deadline) break;
          const verified = await tryFetchMediaBytes(String(candidate.url), { 'User-Agent': BROWSER_UA }, Number.isFinite(deadline) ? 2000 : 20_000);
          if (verified && (!acceptAudio || acceptAudio(verified))) {
            return { url: String(candidate.url), bytes: verified, ua: BROWSER_UA, ext: 'm4a' };
          }
        }
      } else {
        const vStreams: any[] = (pData?.videoStreams || []).filter((s: any) => !s.videoOnly && s.url);
        if (vStreams[0]?.url) {
          const verified = await tryFetchMediaBytes(String(vStreams[0].url), { 'User-Agent': BROWSER_UA }, 20_000);
          if (verified) {
            return { url: String(vStreams[0].url), bytes: verified, ua: BROWSER_UA, ext: 'mp4' };
          }
        }
      }
    } catch {
      detail?.('network-or-parse-error');
      continue;
    }
  }

  return null;
}

async function extractViaInvidious(
  videoId: string, mode: 'audio' | 'video', acceptAudio?: (bytes: Uint8Array) => boolean, deadline = Infinity,
  detail?: YoutDetail
): Promise<{ url: string; bytes?: Uint8Array; ua: string; ext: 'm4a' | 'mp4' } | null> {
  // بدائل Invidious (مقترنة إلزامياً بـ tryFetchMediaBytes حتى لا تمر أي صفحة HTML/Anubis أبداً!)
  const invidiousNodes = [
    'https://inv.nadeko.net',
    'https://invidious.nerdvpn.de',
    'https://invidious.tiekoetter.com',
    'https://yt.chocolatemoo53.com'
  ];
  for (const node of invidiousNodes) {
    if (Date.now() >= deadline) break;
    try {
      const apiRes = await boundedFetch(`${node}/api/v1/videos/${videoId}`, {
        headers: { 'User-Agent': BROWSER_UA }
      }, Number.isFinite(deadline) ? Math.min(3500, Math.max(1, deadline - Date.now())) : MEDIA_STEP_TIMEOUT_MS);
      detail?.(`${new URL(node).hostname} HTTP ${apiRes.status}`);
      if (!apiRes.ok) continue;
      const data: any = await apiRes.json();
      if (mode === 'audio') {
        const adaptive: any[] = data?.adaptiveFormats || [];
        const candidates = adaptive
          .filter(x => x.url && (String(x.itag) === '140' || String(x.type || '').startsWith('audio/mp4')))
          .sort((a,b) => Number(String(b.itag) === '140') - Number(String(a.itag) === '140'))
          .slice(0, 3);
        detail?.(`audio candidates ${candidates.length}`);
        for (const candidate of candidates) {
          if (Date.now() >= deadline) break;
          const proxied = `${node}/latest_version?id=${videoId}&itag=${candidate.itag || 140}&local=true`;
          for (const url of [proxied, String(candidate.url)]) {
            if (Date.now() >= deadline) break;
            const verified = await tryFetchMediaBytes(url, { 'User-Agent': BROWSER_UA }, Number.isFinite(deadline) ? 2000 : 20_000);
            if (verified && (!acceptAudio || acceptAudio(verified))) {
              return { url, bytes: verified, ua: BROWSER_UA, ext: 'm4a' };
            }
          }
        }
      } else {
        const formats: any[] = data?.formatStreams || [];
        const v = formats.find(x => x.url) || null;
        if (v?.url) {
          const proxied = `${node}/latest_version?id=${videoId}&itag=${v.itag || 18}&local=true`;
          const verified =
            (await tryFetchMediaBytes(proxied, { 'User-Agent': BROWSER_UA }, 20_000)) ||
            (await tryFetchMediaBytes(String(v.url), { 'User-Agent': BROWSER_UA }, 20_000));
          if (verified) {
            return { url: proxied, bytes: verified, ua: BROWSER_UA, ext: 'mp4' };
          }
        }
      }
    } catch {
      detail?.('network-or-parse-error');
      continue;
    }
  }

  return null;
}

/** Parse the absolute count only; approximate localized abbreviations are not treated as exact. */
export function parseSongViewCount(text: string): number | undefined {
  const normalized = String(text).replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0));
  const match = normalized.match(/([\d.,٬]+)\s*(billion|million|thousand|مليار|مليون|ألف|الف|[KMB])?/i);
  if (!match) return undefined;
  const unit = (match[2] || '').toLowerCase();
  const factor = /^(b|billion|مليار)$/.test(unit) ? 1e9 : /^(m|million|مليون)$/.test(unit) ? 1e6 : /^(k|thousand|ألف|الف)$/.test(unit) ? 1e3 : 1;
  const n = Number(factor === 1 ? match[1].replace(/[.,٬]/g, '') : match[1].replace(/[٬,]/g, ''));
  return Number.isFinite(n) ? n * factor : undefined;
}

function songTokens(text: string): string[] {
  return text.normalize('NFKD').toLowerCase().replace(/[\u064b-\u065f\u0670]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(x => x.length > 1 && !/^(اغنيه|اغنية|song|official|video|audio|lyrics|music|فيديو)$/.test(x));
}

/** Relevance dominates: popularity and official channels break ties, not unrelated titles. */
export function rankSongHits(query: string, hits: SongSearchHit[], limit = 5): SongSearchHit[] {
  const tokens = [...new Set(songTokens(query))];
  const seen = new Set<string>();
  return hits.map((hit, index) => {
    const words = songTokens(`${hit.title} ${hit.artist}`);
    const matched = tokens.filter(t => words.some(w => w === t || (t.length >= 4 && (w.includes(t) || t.includes(w))))).length;
    const coverage = tokens.length ? matched / tokens.length : 0;
    const score = coverage * 100 + (hit.official ? 8 : 0) + Math.min(10, Math.log10(Math.max(1, hit.views || 1))) + (hit.videoId.startsWith('yt:') ? 2 : 0);
    return { hit, index, coverage, score };
  }).filter(x => !tokens.length || x.coverage >= (tokens.length === 1 ? 1 : 0.5))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .filter(({ hit }) => { if (seen.has(hit.videoId)) return false; seen.add(hit.videoId); return true; })
    .slice(0, Math.max(0, limit)).map(x => x.hit);
}

/** Fallbacks must resemble the requested title; never silently send another song. */
export function songFallbackMatches(requested: SongSearchHit, candidate: SongSearchHit): boolean {
  const wanted = [...new Set(songTokens(requested.title))];
  const candidateWords = songTokens(candidate.title);
  if (!wanted.length) return false;
  const matched = wanted.filter(t => candidateWords.some(w => w === t || (t.length >= 4 && (w.includes(t) || t.includes(w))))).length;
  return matched / wanted.length >= 0.8;
}

/** البحث عن الأغاني من يوتيوب كطبقة ثانية مكمّلة */
async function searchYouTubeSongs(query: string, limit = 5): Promise<SongSearchHit[]> {
  const extractHitsFromYtJson = (json: any): SongSearchHit[] => {
    const contents =
      json?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const hits: SongSearchHit[] = [];
    for (const sec of contents) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const v = item?.videoRenderer;
        if (!v?.videoId) continue;
        const titleRaw = v?.title?.runs?.map((r: any) => r.text).join('') || '';
        const duration = v?.lengthText?.simpleText || '';
        if (!duration) continue;
        const artist =
          v?.ownerText?.runs?.[0]?.text ||
          v?.longBylineText?.runs?.[0]?.text ||
          'فنان';
        hits.push({
          videoId: `yt:${v.videoId}`,
          title: titleRaw.replace(/\s+/g, ' ').trim(),
          artist,
          duration,
          thumbnail: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          views: parseSongViewCount(v?.viewCountText?.simpleText || v?.shortViewCountText?.simpleText || ''),
          official: /official|vevo|rotana|مزيكا|روتانا|رسمي| - topic/i.test(`${artist} ${titleRaw}`) || Boolean(v?.ownerBadges?.some((b: any) => /verified|official/i.test(JSON.stringify(b))))
        });
        if (hits.length >= limit) return hits;
      }
    }
    return hits;
  };

  try {
    const apiRes = await boundedFetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': BROWSER_UA },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: '2.20250201.00.00', hl: 'ar', gl: 'IQ' } },
        query
      })
    });
    if (apiRes.ok) {
      const hits = extractHitsFromYtJson(await apiRes.json());
      if (hits.length) return hits;
    }
  } catch {
    // continue
  }

  try {
    const res = await boundedFetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=ar`,
      { headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8' } }
    );
    if (res.ok) {
      const html = await res.text();
      const match = html.match(/(?:var\s+ytInitialData|window\["ytInitialData"\])\s*=\s*(\{.+?\});<\/script>/s);
      if (match) {
        const hits = extractHitsFromYtJson(JSON.parse(match[1]));
        if (hits.length) return hits;
      }
    }
  } catch {
    // continue
  }

  return [];
}

/** محرك JioSaavn العالمي للأغاني الكاملة بجودة 320kbps مباشرة من Akamai CDN (بدون أي حظر على Cloudflare Workers!) */
async function searchSaavnSongs(query: string, limit = 5, signal?: AbortSignal): Promise<SongSearchHit[]> {
  const endpoints = [
    `https://saavn.dev/api/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`,
    `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(query)}&limit=${limit}`
  ];
  for (const ep of endpoints) {
    try {
      if (signal?.aborted) return [];
      const r = await boundedFetch(ep, { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' }, signal });
      if (!r.ok) continue;
      const j: any = await r.json();
      const results: any[] = j?.data?.results || j?.results || [];
      const out: SongSearchHit[] = [];
      for (const item of results) {
        const dlArr: any[] = Array.isArray(item?.downloadUrl) ? item.downloadUrl : [];
        const best =
          dlArr[dlArr.length - 1]?.url ||
          dlArr[dlArr.length - 1]?.link ||
          item?.download_url ||
          '';
        if (!best || !String(best).startsWith('http')) continue;
        const durSec = Number(item.duration || 0);
        if (durSec > 0 && durSec < 25) continue;
        const title = cleanSongTitle(String(item.name || item.title || query).replace(/&quot;/g, '"'));
        const artist =
          item?.artists?.primary?.map((a: any) => a.name).join(', ') ||
          String(item.primaryArtists || 'فنان');
        out.push({
          videoId: `sv:${item.id || out.length}`,
          title: title || query,
          artist,
          duration: durSec ? formatDurationSec(durSec) : '3:30',
          thumbnail: '',
          directAudioUrl: String(best),
          directExt: 'm4a'
        });
        if (out.length >= limit) break;
      }
      if (out.length) return out;
    } catch {
      continue;
    }
  }
  return [];
}

/** محرك Hearthis.at العام المفتوح للبث الصوتي المباشر بصيغة MP3 كاملة بدون أي حظر IP */
async function searchHearthisSongs(query: string, limit = 4, signal?: AbortSignal, downloadsOnly = false): Promise<SongSearchHit[]> {
  try {
    const r = await boundedFetch(
      `https://api-v2.hearthis.at/search/?t=${encodeURIComponent(query)}&page=1&count=${downloadsOnly ? Math.max(12, limit) : limit}`,
      { headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' }, signal }
    );
    if (!r.ok) return [];
    const arr: any[] = await r.json();
    if (!Array.isArray(arr)) return [];
    const out: SongSearchHit[] = [];
    for (const item of arr) {
      const streamUrl = downloadsOnly ? (String(item?.downloadable) === '1' ? item?.download_url : '') : item?.stream_url || item?.download_url;
      const durSec = Number(item?.duration || 0);
      if (!streamUrl || !String(streamUrl).startsWith('http') || durSec < 25 || durSec > 25 * 60) continue;
      out.push({
        videoId: `ht:${item.id || out.length}`,
        title: cleanSongTitle(String(item.title || query)),
        artist: String(item?.user?.username || 'فنان'),
        duration: formatDurationSec(durSec),
        thumbnail: String(item.thumb || ''),
        directAudioUrl: String(streamUrl),
        directExt: 'mp3'
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** البحث الموحّد والسريع عن الأغاني (يجمع SoundCloud المباشر + YouTube + Saavn CDN + Hearthis) */
export async function searchSongs(query: string, limit = 5): Promise<SongSearchHit[]> {
  const q = String(query || '').trim();
  if (!q) return [];

  const [scHits, ytHits, svHits, htHits] = await Promise.all([
    searchSoundCloudSongs(q, Math.max(15, limit * 3)).catch(() => []),
    searchYouTubeSongs(q, Math.max(25, limit * 5)).catch(() => []),
    searchSaavnSongs(q, 3).catch(() => []),
    searchHearthisSongs(q, 2).catch(() => [])
  ]);

  return rankSongHits(q, [...ytHits, ...scHits, ...svHits, ...htHits], limit);
}

/** Strict YouTube URL detection for the yout command. Never accept IDs from
 * unrelated hosts, and retain ID case. A malformed URL is not a search query. */
export function parseYoutQuery(query: string): {kind:'text'; text:string} | {kind:'video'; id:string} | {kind:'invalid-link'} {
  const text = String(query || '').trim();
  const bare = text.match(/(?:^|\s)((?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"'`]+)/i)?.[1];
  const raw = extractFirstUrl(text) || (bare ? `https://${bare.replace(/[),.;!?\]}]+$/, '')}` : null);
  if (!raw) return /(?:https?:\/\/|(?:youtu\.be|youtube\.com)\/)/i.test(text) ? {kind:'invalid-link'} : {kind:'text', text};
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return {kind:'invalid-link'};
    const host = url.hostname.toLowerCase();
    let id = '';
    if (host === 'youtu.be' || host === 'www.youtu.be') id = url.pathname.split('/')[1] || '';
    else if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(host)) {
      const segments = url.pathname.split('/').filter(Boolean);
      id = segments[0] === 'watch' ? (url.searchParams.get('v') || '') : ['shorts','embed','live','v'].includes(segments[0]) ? (segments[1] || '') : '';
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? {kind:'video',id} : {kind:'invalid-link'};
  } catch { return {kind:'invalid-link'}; }
}

/** oEmbed is only used for a label; never use its title to select a different video. */
export async function youtVideoHit(id: string): Promise<SongSearchHit> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) throw new Error('invalid YouTube ID');
  let title = 'الفيديو المحدد من يوتيوب', artist = 'YouTube';
  try {
    const res = await boundedFetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`, {}, 3500);
    if (res.ok) { const info:any = await res.json(); title = cleanSongTitle(String(info.title || title)).slice(0,200) || title; artist = String(info.author_name || artist).slice(0,120); }
  } catch { /* preserve the exact ID even when metadata is unavailable */ }
  return {videoId:`yt:${id}`, title, artist, duration:'', thumbnail:`https://i.ytimg.com/vi/${id}/hqdefault.jpg`};
}

/** Unofficial web music search; no user data, keys, or paid subscription.
 * Walk the response tree because YouTube changes its surrounding shelves. */
export function parseYouTubeMusicSearch(json: unknown, limit = 25): SongSearchHit[] {
  const hits: SongSearchHit[] = [], seen = new Set<string>();
  const visit = (node: any, depth: number) => {
    if (!node || depth > 30 || hits.length >= limit || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const value of node) visit(value, depth + 1); return; }
    const item = node.musicResponsiveListItemRenderer;
    if (item) {
      const columns = Array.isArray(item.flexColumns) ? item.flexColumns : [];
      const runs = (index:number) => columns[index]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
      const titleRuns = runs(0);
      const id = item?.playlistItemData?.videoId || item?.navigationEndpoint?.watchEndpoint?.videoId || titleRuns.find((r:any) => r?.navigationEndpoint?.watchEndpoint?.videoId)?.navigationEndpoint?.watchEndpoint?.videoId;
      const title = titleRuns.map((r:any) => r.text || '').join('').trim();
      const details = runs(1);
      const artist = details.find((r:any) => r?.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType === 'MUSIC_PAGE_TYPE_ARTIST')?.text || details.map((r:any)=>String(r.text || '')).join('').split('•').map((x:string)=>x.trim()).find((x:string)=>x && !/^(song|single|album|اغنية|أغنية)$/i.test(x)) || 'YouTube Music';
      const text = details.map((r:any)=>String(r.text || '')).join('');
      const duration = text.match(/\b\d{1,2}:\d{2}(?::\d{2})?\b/)?.[0] || '';
      const musicSong = details.some((r:any) => /^(song|أغنية|اغنية)$/iu.test(String(r?.text || '').trim())) &&
        details.some((r:any) => r?.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType === 'MUSIC_PAGE_TYPE_ARTIST');
      if (/^[A-Za-z0-9_-]{11}$/.test(String(id || '')) && title && !seen.has(String(id))) {
        seen.add(String(id)); hits.push({videoId:`yt:${id}`, title:title.replace(/\s+/g, ' ').trim(), artist:String(artist).slice(0,120), duration, thumbnail:`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, musicSong});
      }
    }
    for (const value of Object.values(node)) visit(value, depth + 1);
  };
  visit(json, 0); return hits;
}
async function searchYouTubeMusic(query:string, limit:number): Promise<SongSearchHit[]> {
  try {
    const response = await boundedFetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method:'POST', headers:{'Content-Type':'application/json','User-Agent':BROWSER_UA},
      body:JSON.stringify({context:{client:{clientName:'WEB_REMIX',clientVersion:'1.20250224.01.00',hl:'ar',gl:'IQ'}},query})
    }, 6000);
    return response.ok ? parseYouTubeMusicSearch(await response.json(), limit) : [];
  } catch { return []; }
}

/** Rank only title/artist matches here. Lyrics with no title match stay in the
 * provider's order below; neither ranking nor an official badge proves origin.
 * Avoid pushing an unrequested alternate version above an equally relevant
 * plain version, while preserving explicitly requested versions. */
export function rankYoutCandidates(query: string, hits: SongSearchHit[], limit = 5): SongSearchHit[] {
  const tokens = [...new Set(songTokens(query))];
  const versionPatterns = [
    /(?:^|[^\p{L}\p{N}])(?:remix|remixed|ريمكس|ريميكس)(?:$|[^\p{L}\p{N}])/iu,
    /(?:^|[^\p{L}\p{N}])(?:slowed|slow|sped\s*up|speed\s*up|بطيء|بطيئ|بطيي|مسرع|سريع)(?:$|[^\p{L}\p{N}])/iu,
    /(?:^|[^\p{L}\p{N}])(?:cover|karaoke|كفر|كاريوكي)(?:$|[^\p{L}\p{N}])/iu,
    /(?:^|[^\p{L}\p{N}])(?:live|concert|مباشر|حفله|حفل)(?:$|[^\p{L}\p{N}])/iu
  ];
  const normalized = (text: string) => text.normalize('NFKD').toLowerCase().replace(/[\u064b-\u065f\u0670]/g, '').replace(/[إأآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
  const wanted = normalized(query);
  const seen = new Set<string>();
  return hits.map((hit, index) => {
    const words = songTokens(`${hit.title} ${hit.artist}`);
    const matched = tokens.filter(t => words.some(w => w === t || (t.length >= 4 && (w.includes(t) || t.includes(w))))).length;
    const coverage = tokens.length ? matched / tokens.length : 0;
    const title = normalized(hit.title);
    const alternate = versionPatterns.filter(pattern => pattern.test(title) && !pattern.test(wanted)).length;
    // On a tie, "أنغام بكرة" should prefer a track actually titled "بكرة"
    // over a different song whose title merely starts with that word.
    const artistWords = new Set(songTokens(hit.artist));
    const querySongWords = tokens.filter(t => !artistWords.has(t));
    const titleWords = [...new Set(songTokens(hit.title).filter(t => !artistWords.has(t)))];
    const exactSongTitle = querySongWords.length > 0 && querySongWords.length === titleWords.length &&
      querySongWords.every(t => titleWords.includes(t));
    return {hit, index, coverage, alternate, exactSongTitle};
  }).filter(x => tokens.length > 0 && x.coverage >= (tokens.length === 1 ? 1 : 0.5))
    .sort((a,b) => b.coverage - a.coverage || a.alternate - b.alternate || Number(b.exactSongTitle) - Number(a.exactSongTitle) || Number(Boolean(b.hit.official)) - Number(Boolean(a.hit.official)) || a.index - b.index)
    .filter(({hit}) => { if (seen.has(hit.videoId)) return false; seen.add(hit.videoId); return true; })
    .slice(0, Math.max(0, limit)).map(x => x.hit);
}

/** Web search engines may associate lyrics with a song even when the words do
 * not appear in the title. Keep provider-ranked results as explicitly suggested
 * candidates, never silently assert the first one is the original. */
export async function searchYoutSongs(query:string, limit=5): Promise<SongSearchHit[]> {
  const q = query.trim(); if (!q) return [];
  // YouTube's exact-phrase search can surface a video whose *description*
  // contains the lyrics, even when its title does not. It is only another
  // suggestion, not proof of a match, an original version, or availability.
  // Do not quote an already-quoted search or short/very long queries.
  const tokens = [...new Set(songTokens(q))];
  const usePhraseSearch = tokens.length >= 3 && q.length <= 150 && !/["\n\r]/.test(q);
  const [music, youtube, phrase] = await Promise.all([
    searchYouTubeMusic(q, 20), searchYouTubeSongs(q, 25).catch(() => []),
    usePhraseSearch ? searchYouTubeSongs(`"${q}"`, 10).catch(() => []) : Promise.resolve([])
  ]);
  const candidates = [...youtube, ...music];
  const ranked = rankYoutCandidates(q, candidates, Math.max(limit, candidates.length));
  const matches = (t:string, w:string) => w === t || (t.length >= 4 && (w.includes(t) || t.includes(w)));
  const fullyMatchesTitle = (hit: SongSearchHit) => {
    const words = songTokens(`${hit.title} ${hit.artist}`);
    if (!tokens.length) return false;
    const missing=tokens.filter(t => !words.some(w => matches(t,w)));
    if (!missing.length) return true;
    // YouTube often spells the channel name in Latin while the search is in
    // Arabic (e.g. Angham / أنغام). Accept as a suggestion only when the
    // actual title matches the remaining query; this does not verify identity.
    return tokens.length===2 && missing.length===1 && /[\u0600-\u06ff]/.test(missing[0]) &&
      /^[\p{Script=Latin}\p{N}\s._-]+$/u.test(hit.artist) &&
      songTokens(hit.title).some(w => tokens.some(t => t!==missing[0] && matches(t,w)));
  };
  // A full title/artist match beats the phrase lookup. If none exists, keep
  // the phrase search provider's own order before weak title matches.
  const complete = ranked.filter(fullyMatchesTitle).sort((a,b) => {
    const exact = (hit:SongSearchHit) => { const words=songTokens(hit.title); return tokens.some(t=>words.length===1 && matches(t,words[0])); };
    return Number(exact(b))-Number(exact(a));
  });
  // Do not fill a strong title search with unrelated partial matches. For a
  // longer lyrics query, provider-ranked phrase suggestions remain available.
  const phraseRanked = [...phrase].map((hit, index) => {
    // A lyrics hit is only a suggestion. Prefer a plausible official upload
    // over an unrequested cover/remix without claiming either is the original.
    const alt = /(?:remix|ريميكس|ريمكس|cover|كفر|karaoke|كاريوكي|slowed|بطيء|live|حفلة)/iu.test(hit.title) &&
      !/(?:remix|ريميكس|ريمكس|cover|كفر|karaoke|كاريوكي|slowed|بطيء|live|حفلة)/iu.test(q);
    return { hit, index, alt, official: Boolean(hit.official) };
  }).sort((a, b) => Number(a.alt) - Number(b.alt) || Number(b.official) - Number(a.official) || a.index - b.index)
    .map(item => item.hit);
  const baseline = complete.length ? complete : usePhraseSearch ? (phraseRanked.length ? phraseRanked : candidates) : ranked;
  // A lyric video can contain every query word yet be a cover. Only promote a
  // shorter YouTube Music *Song* when a separate video result corroborates both
  // its song title and its named artist. Do not infer ownership from "Official"
  // in a title, popularity, or an uncorroborated Music recommendation.
  const corroborated = usePhraseSearch && tokens.length >= 4 ? music.filter(hit => {
    if (!hit.musicSong) return false;
    const titleWords = songTokens(hit.title);
    const artistWords = songTokens(hit.artist);
    if (!titleWords.some(t => t.length >= 4 && tokens.includes(t)) || !artistWords.length) return false;
    return [...phrase, ...youtube].some(other => {
      if (other.videoId === hit.videoId) return false;
      const otherTitle = songTokens(other.title);
      const otherIdentity = songTokens(`${other.title} ${other.artist}`);
      return titleWords.some(t => t.length >= 4 && otherTitle.includes(t)) &&
        artistWords.every(t => otherIdentity.includes(t));
    });
  }) : [];
  const ordered = [...corroborated, ...baseline];
  const seen = new Set<string>(), suggestions:SongSearchHit[] = [];
  for (const hit of ordered) {
    if (suggestions.length >= limit) break;
    if (!seen.has(hit.videoId)) { suggestions.push(hit); seen.add(hit.videoId); }
  }
  return suggestions;
}

/** Yout search uses only YouTube and YouTube Music; preserve exact IDs. */
export async function searchYoutChoices(query:string, limit=6): Promise<SongSearchHit[]> {
  const q=query.trim(); if (!q) return [];
  const count=Number.isFinite(limit) ? Math.max(0, Math.min(6, Math.floor(limit))) : 6;
  return count ? searchYoutSongs(q,count) : [];
}

export function youtChoiceLabel(hit:SongSearchHit):string {
  // Old saved non-YouTube buttons remain clearly labelled, never substituted.
  const source=hit.videoId.startsWith('sc:') ? 'SoundCloud' : hit.videoId.startsWith('sv:') ? 'JioSaavn' : hit.videoId.startsWith('ht:') ? 'hearthis.at' : '';
  const label=hit.artist && hit.artist !== 'YouTube' && hit.artist !== 'YouTube Music' && !hit.title.includes(hit.artist) ? `${hit.title} — ${hit.artist}` : hit.title;
  return `${source ? `[${source}] ` : ''}${label}`.slice(0, 90);
}

/** Only formats Telegram's sendAudio accepts; labels from mirrors aren't reliable. */
export function isYoutUploadableAudio(bytes: Uint8Array | undefined): boolean {
  return youtAudioFormat(bytes) !== null;
}
export type YoutDeliveryDecision = 'sent' | 'next' | 'stop';
export type YoutDeliveryOutcome = 'sent' | 'unavailable' | 'rejected' | 'uncertain';
export type YoutStage = {provider:string; result:'no-audio' | YoutDeliveryDecision; ms:number; details:string[]};

/** Public FAK Labs developer API. Requests are best effort, and shared-IP
 * limits may be hit sooner; never keep retrying 429. No user or Telegram data
 * is sent, only the exact selected public YouTube URL. */
const YOUT_FAK_ORIGIN = 'https://yt-dl-api.faizankhichi.me';
let fakAttempts:number[] = [];
let fakBusy = false;
let fakCooldownUntil = 0;
// A signed /dl 5xx can be specific to one video. Park that exact ID briefly,
// not every user's FAK requests; a good metadata response is not a media file.
const fakFileOutages = new Map<string, number>();
function fakFileOutageRemaining(videoId: string, now = Date.now()): number {
  for (const [id, until] of fakFileOutages) if (until <= now) fakFileOutages.delete(id);
  return Math.max(0, (fakFileOutages.get(videoId) || 0) - now);
}
function noteFakFileOutage(videoId: string): void {
  if (fakFileOutages.size >= 128) fakFileOutages.delete(fakFileOutages.keys().next().value!);
  fakFileOutages.set(videoId, Date.now() + 45_000);
}
function fakBackoff(headers:Headers):void {
  const value=headers.get('retry-after') || '';
  const seconds=Number(value);
  const until=Number.isFinite(seconds) && seconds>0 ? seconds*1000 : Math.max(0,Date.parse(value)-Date.now()) || 60_000;
  // Never retry before the provider's requested delay, even if it is long.
  fakCooldownUntil=Math.max(fakCooldownUntil,Math.min(Number.MAX_SAFE_INTEGER,Date.now()+Math.max(60_000,until)));
}

async function extractViaFakAudio(videoId:string, detail:YoutDetail, on503?:(notBefore:number)=>void):Promise<ResolvedAudioPayload | null> {
  const now=Date.now();
  if (fakFileOutageRemaining(videoId, now)) { detail('file 5xx cooldown for selected video'); return null; }
  fakAttempts=fakAttempts.filter(at => at > now - 3_600_000 && at <= now);
  // Below the documented fair-use limit (60/min and 300/hour). The Worker IP
  // may be shared with other clients, so 429 always overrides this local limit.
  if (fakBusy || now < fakCooldownUntil || fakAttempts.length >= 240 ||
      fakAttempts.filter(at => at > now-60_000).length >= 48) {
    detail('fair-use cooldown'); return null;
  }
  fakBusy=true; fakAttempts.push(now);
  try {
    const request=new URL('/', YOUT_FAK_ORIGIN);
    request.searchParams.set('url',`https://www.youtube.com/watch?v=${videoId}`);
    request.searchParams.set('format','mp3'); request.searchParams.set('quality','128');
    const response=await boundedFetch(request, {redirect:'manual', signal:AbortSignal.timeout(15_000), headers:{Accept:'application/json','User-Agent':BROWSER_UA}}, 15_000);
    detail(`api HTTP ${response.status}`);
    if (response.status===429) fakBackoff(response.headers);
    if (response.status===503 && on503) {
      const retryHeader=response.headers.get('retry-after')?.trim() || '';
      const retryAt=/^\d+$/.test(retryHeader) ? Date.now()+Number(retryHeader)*1000 : Date.parse(retryHeader);
      on503(Math.max(Date.now()+5000, Number.isNaN(retryAt) ? 0 : retryAt));
    }
    if (!response.ok || !response.body || Number(response.headers.get('content-length') || 0)>32_768) {
      await response.body?.cancel().catch(()=>undefined); return null;
    }
    const reader=response.body.getReader(); const chunks:Uint8Array[]=[]; let length=0;
    while (true) {
      const part=await reader.read(); if (part.done) break;
      length+=part.value.length;
      if (length>32_768) { await reader.cancel().catch(()=>undefined); return null; }
      chunks.push(part.value);
    }
    const body=JSON.parse(new TextDecoder().decode(concatUint8Arrays(chunks)));
    if (body?.success!==true || body.videoId!==videoId || body.format!=='mp3' || typeof body.downloadUrl!=='string') {
      detail('invalid metadata or video mismatch'); return null;
    }
    const url=new URL(body.downloadUrl);
    // Only the provider's documented signed file endpoint is allowed; never
    // follow a redirect to an arbitrary address from an untrusted response.
    if (url.origin!==YOUT_FAK_ORIGIN || url.username || url.password || url.pathname!=='/dl' ||
        url.searchParams.getAll('v').length!==1 || url.searchParams.get('v')!==videoId ||
        url.searchParams.getAll('f').length!==1 || url.searchParams.get('f')!=='mp3' ||
        url.searchParams.getAll('k').length!==1 || url.searchParams.get('k')!=='dl') {
      detail('unsafe or mismatched download link'); return null;
    }
    const probed=await probeMediaStreamOrBytes(url.toString(), {'User-Agent':BROWSER_UA}, 2000, 'manual', (status,headers) => {
      detail(`file HTTP ${status}`);
      const type=(headers.get('content-type') || '').toLowerCase();
      detail(`file content-type ${type.includes('json') ? 'json' : type.includes('html') ? 'html' : type.includes('mpeg') ? 'mpeg' : type.includes('mp4') ? 'mp4' : 'other'}`);
      if (status===429) fakBackoff(headers);
      if (status === 500 || status === 502 || status === 503 || status === 530) noteFakFileOutage(videoId);
    });
    if (!probed?.bytes) { detail(probed?.oversized ? 'file over limit' : 'file body rejected'); return null; }
    const format=youtAudioFormat(probed.bytes);
    detail(`file bytes ${probed.bytes.length} format ${format || 'unknown'}`);
    if (format==='mp3') return {url:url.toString(),bytes:probed.bytes,ext:'mp3'};
    // The API has returned a signed URL whose upstream name ends in .mp4
    // despite a requested MP3. If the *actual bytes* are a complete supported
    // MP4, remove video tracks without re-encoding; never send video as audio.
    // Limit the input because extraction makes a copy inside the Worker.
    if (format==='m4a' && probed.bytes.length<=20*1024*1024) {
      const audio=extractMp4Audio(probed.bytes) || extractFragmentedMp4Audio(probed.bytes);
      if (audio && youtAudioFormat(audio)==='m4a') {
        detail('extracted MP4 audio');
        return {bytes:audio,ext:'m4a'};
      }
      detail(`MP4 extraction unsupported (${mp4AudioLayout(probed.bytes)})`);
    }
    detail('invalid or incomplete MP3'); return null;
  } catch {
    detail('network-or-parse-error'); return null;
  } finally { fakBusy=false; }
}

/** KnightBot publishes a shared default key for bot integrations. The local
 * budget is deliberately conservative but cannot coordinate across isolates or
 * other users of the shared key. Only the selected public video URL is sent. */
const YOUT_KNIGHT_ORIGIN = 'https://knightbotapi.stream';
let knightAttempts:number[] = [];
let knightBusy = false;
let knightCooldownUntil = 0;
function knightBackoff(headers:Headers):void {
  const value=headers.get('retry-after') || '';
  const seconds=Number(value);
  const delay=Number.isFinite(seconds) && seconds>0 ? seconds*1000 : Math.max(0,Date.parse(value)-Date.now()) || 60_000;
  knightCooldownUntil=Math.max(knightCooldownUntil,Math.min(Number.MAX_SAFE_INTEGER,Date.now()+Math.max(60_000,delay)));
}
async function extractViaKnightAudio(videoId:string, detail:YoutDetail):Promise<ResolvedAudioPayload | null> {
  const now=Date.now();
  knightAttempts=knightAttempts.filter(at=>at>now-86_400_000 && at<=now);
  if (knightBusy || now<knightCooldownUntil || knightAttempts.length>=600 ||
      knightAttempts.filter(at=>at>now-3_600_000).length>=100 ||
      knightAttempts.filter(at=>at>now-60_000).length>=10) {
    detail('fair-use cooldown'); return null;
  }
  knightBusy=true; knightAttempts.push(now);
  try {
    const request=new URL('/api/download/ytaudio',YOUT_KNIGHT_ORIGIN);
    request.searchParams.set('url',`https://www.youtube.com/watch?v=${videoId}`);
    const response=await boundedFetch(request,{redirect:'manual',signal:AbortSignal.timeout(30_000),headers:{'X-API-Key':'knight','Accept':'application/json','User-Agent':BROWSER_UA}},30_000);
    detail(`api HTTP ${response.status}`);
    if (response.status===429) knightBackoff(response.headers);
    if (!response.ok || !response.body || Number(response.headers.get('content-length') || 0)>32_768) {
      await response.body?.cancel().catch(()=>undefined); return null;
    }
    const reader=response.body.getReader(), chunks:Uint8Array[]=[]; let length=0;
    while (true) {
      const part=await reader.read(); if (part.done) break;
      length+=part.value.length;
      if (length>32_768) {await reader.cancel().catch(()=>undefined); return null;}
      chunks.push(part.value);
    }
    const body=JSON.parse(new TextDecoder().decode(concatUint8Arrays(chunks)));
    const result=body?.result;
    const sourceUrl=typeof result?.url==='string' ? new URL(result.url) : null;
    const source=sourceUrl && sourceUrl.protocol==='https:' && !sourceUrl.username && !sourceUrl.password ? parseYoutQuery(sourceUrl.href) : null;
    if (body?.success!==true || source?.kind!=='video' || source.id!==videoId || typeof result?.download!=='string') {
      detail('invalid metadata or video mismatch'); return null;
    }
    const url=new URL(result.download,YOUT_KNIGHT_ORIGIN);
    // The provider's documented hosted files, never arbitrary hosts or redirects.
    if (url.origin!==YOUT_KNIGHT_ORIGIN || url.username || url.password || url.search || url.hash ||
        !/^\/files\/[0-9]{10,20}\.mp3$/.test(url.pathname)) {
      detail('unsafe download link'); return null;
    }
    const probed=await probeMediaStreamOrBytes(url.toString(),{'User-Agent':BROWSER_UA},2000,'manual',(status,headers)=>{
      detail(`file HTTP ${status}`);
      if (status===429) knightBackoff(headers);
    },20*1024*1024);
    if (!probed?.bytes) {detail(probed?.oversized ? 'file over limit' : 'file body rejected'); return null;}
    const format=youtAudioFormat(probed.bytes);
    detail(`file bytes ${probed.bytes.length} format ${format || 'unknown'}`);
    return format==='mp3' ? {bytes:probed.bytes,ext:'mp3'} : null;
  } catch {detail('network-or-parse-error'); return null;}
  finally {knightBusy=false;}
}

/** Each attempt uses the same YouTube ID. Stop after uncertain Telegram results:
 * a timeout may have delivered already, so retrying could duplicate the song. */
export async function deliverExactYouTubeAudio(
  hit: SongSearchHit,
  deliver: (payload: ResolvedAudioPayload) => Promise<YoutDeliveryDecision>,
  onStage?: (stage:YoutStage) => void
): Promise<YoutDeliveryOutcome> {
  const id = hit.videoId.startsWith('yt:') ? hit.videoId.slice(3) : '';
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return 'unavailable';
  let fakRetryAt: number | null = null;
  const providers: Array<{name:string; run:(detail:YoutDetail)=>Promise<ResolvedAudioPayload | null>}> = [
    {name:'native', run: async (detail): Promise<ResolvedAudioPayload | null> => {
      const result = await extractViaYouTubeNative(id, 'audio', isYoutUploadableAudio, Date.now() + 12_000, false, detail);
      return result?.bytes ? {url:result.url,bytes:result.bytes,headers:{'User-Agent':result.ua},ext:'m4a'} : null;
    }},
    {name:'music-player', run: async detail => extractViaYouTubeMusicAudio(id, detail)},
    {name:'fak-audio', run: async detail => extractViaFakAudio(id, detail, notBefore => { fakRetryAt=notBefore; })},
    {name:'knight-audio', run: async detail => extractViaKnightAudio(id, detail)},
    {name:'piped', run: async (detail): Promise<ResolvedAudioPayload | null> => {
      const result = await extractViaPiped(id, 'audio', isYoutUploadableAudio, Date.now() + 8_000, detail);
      return result?.bytes ? {url:result.url,bytes:result.bytes,headers:{'User-Agent':result.ua},ext:'m4a'} : null;
    }},
    {name:'invidious', run: async (detail): Promise<ResolvedAudioPayload | null> => {
      const result = await extractViaInvidious(id, 'audio', isYoutUploadableAudio, Date.now() + 8_000, detail);
      return result?.bytes ? {url:result.url,bytes:result.bytes,headers:{'User-Agent':result.ua},ext:'m4a'} : null;
    }},
    {name:'savetube', run: async (detail): Promise<ResolvedAudioPayload | null> => {
      const result = await extractViaSavetubeCloud(id, 'audio', undefined, isYoutUploadableAudio, Date.now() + 12_000, detail);
      return result?.bytes ? {url:result.url,bytes:result.bytes,headers:{'User-Agent':BROWSER_UA},ext:'m4a'} : null;
    }},
    {name:'oceansaver', run: async (detail): Promise<ResolvedAudioPayload | null> => {
      const result = await extractViaOceanSaverCloud(id, 'audio', undefined, isYoutUploadableAudio, Date.now() + 14_000, detail);
      return result?.bytes ? {url:result.url,bytes:result.bytes,headers:{'User-Agent':BROWSER_UA},ext:'m4a'} : null;
    }}
  ];
  let rejected = false;
  const stages: string[] = [];
  const finish = (outcome: YoutDeliveryOutcome): YoutDeliveryOutcome => {
    if (outcome !== 'sent') console.warn('YOUT_DELIVERY_FAILED', outcome, stages.join(','));
    return outcome;
  };
  type Prepared = { payload: ResolvedAudioPayload | null; started: number; details: string[] };
  const prepare = async (provider: typeof providers[number]): Promise<Prepared> => {
    const started = Date.now(), details: string[] = [];
    const payload = await provider.run(value => { if (details.length < 24) details.push(value); }).catch(() => null);
    return { payload, started, details };
  };
  // Launch independent sources only after the earlier tier fails. All requests
  // use the same selected ID; only one Telegram upload runs at a time, and a
  // successful/uncertain upload never tries another candidate.
  const use = async (provider: typeof providers[number], prepared: Prepared): Promise<'sent' | 'stop' | 'next'> => {
    const { payload, started, details } = prepared;
    if (!payload || !isYoutUploadableAudio(payload.bytes)) {
      stages.push(`${provider.name}:no-audio`);
      onStage?.({provider:provider.name,result:'no-audio',ms:Date.now()-started,details});
      return 'next';
    }
    const result = await deliver(payload).catch(() => 'stop' as const);
    stages.push(`${provider.name}:${result}`);
    onStage?.({provider:provider.name,result,ms:Date.now()-started,details});
    if (result === 'next') rejected = true;
    return result;
  };
  let prefetched: Array<Promise<Prepared>> | null = null;
  let independent: Array<Promise<Prepared>> | null = null;
  for (let index = 0; index < 6; index++) {
    const provider = providers[index];
    const prepared = index === 2 || index === 3
      ? await (prefetched ||= [prepare(providers[2]), prepare(providers[3])])[index - 2]
      : index === 4 || index === 5
        ? await (independent ||= [prepare(providers[4]), prepare(providers[5])])[index - 4]
        : await prepare(provider);
    const result = await use(provider, prepared);
    if (result === 'sent') return 'sent';
    if (result === 'stop') return finish('uncertain');
  }
  // Last two cloud providers can fail independently. Handle the first usable
  // result as soon as it is prepared rather than blocking on a dead SaveTube
  // before a ready OceanSaver file. A second file is never uploaded after a
  // successful or ambiguous Telegram response.
  const cloud = new Map([6, 7].map(index => [index,
    prepare(providers[index]).then(prepared => ({ index, prepared }))] as const));
  while (cloud.size) {
    const { index, prepared } = await Promise.race(cloud.values());
    cloud.delete(index);
    const result = await use(providers[index], prepared);
    if (result === 'sent') return 'sent';
    if (result === 'stop') return finish('uncertain');
  }
  // A 503 means this video could not be resolved right now. The provider
  // documents one later retry; other mirrors were tried in the meantime. Never
  // retry 429, an uncertain Telegram upload, or a different video ID. Do not
  // wait more than five additional seconds for a longer Retry-After value.
  if (fakRetryAt !== null) {
    const wait=Math.max(0,fakRetryAt-Date.now());
    if (wait<=5000) {
      if (wait) await new Promise(resolve=>setTimeout(resolve,wait));
      const started=Date.now(), details:string[]=[];
      const payload=await extractViaFakAudio(id, value=>{if(details.length<24) details.push(value);}).catch(()=>null);
      if (payload && isYoutUploadableAudio(payload.bytes)) {
        const result=await deliver(payload).catch(()=>'stop' as const);
        stages.push(`fak-audio-retry:${result}`);
        onStage?.({provider:'fak-audio-retry',result,ms:Date.now()-started,details});
        if (result==='sent') return 'sent';
        if (result==='stop') return finish('uncertain');
        rejected=true;
      } else {
        stages.push('fak-audio-retry:no-audio');
        onStage?.({provider:'fak-audio-retry',result:'no-audio',ms:Date.now()-started,details});
      }
    }
  }
  return finish(rejected ? 'rejected' : 'unavailable');
}

/** Compatibility helper for callers that only want the first valid candidate. */
export async function resolveExactYouTubeAudio(hit: SongSearchHit): Promise<ResolvedAudioPayload | null> {
  let candidate: ResolvedAudioPayload | null = null;
  await deliverExactYouTubeAudio(hit, async payload => { candidate = payload; return 'sent'; });
  return candidate;
}

/** Follow only a small number of HTTPS redirects within hearthis domains.
 * Download links returned by its API may redirect. Never forward credentials,
 * follow a link to another host, retry an error, or search for another track. */
async function fetchHearthisDownload(url: string): Promise<Uint8Array | null> {
  let current = url;
  const visited = new Set<string>();
  for (let hop = 0; hop < 4; hop++) {
    if (!trustedYoutSourceUrl(current, 'ht') || visited.has(current)) return null;
    visited.add(current);
    let location: string | null = null;
    let status = 0;
    const result = await probeMediaStreamOrBytes(current, undefined, 2000, 'manual', (code, headers) => {
      status = code;
      location = headers.get('location');
    });
    if (result?.bytes) return result.bytes;
    if (![301, 302, 303, 307, 308].includes(status) || !location) return null;
    try { current = new URL(location, current).toString(); } catch { return null; }
  }
  return null;
}

/** Resolve an older non-YouTube selection without searching for a similar song. */
export async function resolveSelectedLegacySong(hit: SongSearchHit, detail?: YoutDetail): Promise<ResolvedAudioPayload | null> {
  if (hit.videoId.startsWith('sc:')) return resolveSoundCloudAudio(hit.videoId.slice(3), true, detail);
  const source = hit.videoId.startsWith('sv:') ? 'sv' : hit.videoId.startsWith('ht:') ? 'ht' : null;
  if (!source || !trustedYoutSourceUrl(hit.directAudioUrl, source)) return null;
  const bytes = source === 'ht' ? await fetchHearthisDownload(hit.directAudioUrl!) :
    (await probeMediaStreamOrBytes(hit.directAudioUrl!, { 'User-Agent': BROWSER_UA }, 2000, 'manual'))?.bytes || null;
  if (!isYoutUploadableAudio(bytes || undefined)) return null;
  return {bytes: bytes!, url: hit.directAudioUrl, ext: hit.directExt || 'mp3', headers: {'User-Agent': BROWSER_UA}};
}

/** استخراج الصوت الكامل لأي نتيجة بحث (يفحص البايتات الثنائية الحقيقية عبر 6 محركات مستقلة 100%) */
export async function resolveSongAudioPayload(hit: SongSearchHit): Promise<ResolvedAudioPayload | null> {
  const rawId = String(hit.videoId || '');

  // 0) إذا النتيجة تحتوي رابط CDN مباشر (Saavn 320kbps أو Hearthis MP3)
  if (hit.directAudioUrl) {
    const verifiedDirect = await tryFetchMediaBytes(hit.directAudioUrl, { 'User-Agent': BROWSER_UA }, 20_000);
    if (verifiedDirect) {
      return {
        bytes: verifiedDirect,
        url: hit.directAudioUrl,
        ext: hit.directExt || 'mp3',
        headers: { 'User-Agent': BROWSER_UA }
      };
    }
  }

  // 1) إذا النتيجة من SoundCloud → سحب فوري من AWS CloudFront (Progressive أو HLS مع ترويسة MP4)
  if (rawId.startsWith('sc:')) {
    const scAudio = await resolveSoundCloudAudio(rawId.slice(3));
    if (scAudio) return scAudio;
  }

  const ytId = rawId.startsWith('yt:') ? rawId.slice(3) : rawId;
  const searchTerm = `${hit.title} ${hit.artist}`.trim();

  // 2) تشغيل SoundCloud + YouTube/Piped/Invidious + Saavn + Hearthis بالتوازي ثم اختبار كل بديل حتى نحصل على بايتات صوتية حقيقية 100%!
  const [scFallbackList, ytNative, svFallback, htFallback] = await Promise.all([
    searchSoundCloudSongs(searchTerm, 3).catch(() => []),
    ytId && !rawId.startsWith('sc:') && !rawId.startsWith('sv:') && !rawId.startsWith('ht:')
      ? extractViaYouTubeNative(ytId, 'audio').catch(() => null)
      : Promise.resolve(null),
    searchSaavnSongs(hit.title, 2).catch(() => []),
    searchHearthisSongs(hit.title, 2).catch(() => [])
  ]);

  if (ytNative?.bytes) {
    return {
      url: ytNative.url,
      bytes: ytNative.bytes,
      headers: { 'User-Agent': ytNative.ua },
      ext: 'm4a'
    };
  }

  for (const scItem of scFallbackList) {
    if (scItem.videoId.startsWith('sc:') && songFallbackMatches(hit, scItem)) {
      const scAudio = await resolveSoundCloudAudio(scItem.videoId.slice(3));
      if (scAudio) return scAudio;
    }
  }

  // إعادة محاولة البحث في SoundCloud بعنوان الأغنية وحده بدون اسم القناة
  if (!scFallbackList.length && hit.title) {
    const titleOnlySc = await searchSoundCloudSongs(hit.title, 3).catch(() => []);
    for (const scItem of titleOnlySc) {
      if (scItem.videoId.startsWith('sc:') && songFallbackMatches(hit, scItem)) {
        const scAudio = await resolveSoundCloudAudio(scItem.videoId.slice(3));
        if (scAudio) return scAudio;
      }
    }
  }

  for (const directItem of [...svFallback, ...htFallback]) {
    if (directItem.directAudioUrl && songFallbackMatches(hit, directItem)) {
      const verified = await tryFetchMediaBytes(directItem.directAudioUrl, { 'User-Agent': BROWSER_UA }, 20_000);
      if (verified) {
        return {
          bytes: verified,
          url: directItem.directAudioUrl,
          ext: directItem.directExt || 'm4a',
          headers: { 'User-Agent': BROWSER_UA }
        };
      }
    }
  }

  // خط دفاع إضافي للصوت عبر Savetube / OceanSaver إذا كان المعرّف من يوتيوب
  if (ytId && !rawId.startsWith('sc:') && !rawId.startsWith('sv:') && !rawId.startsWith('ht:')) {
    const stAudio = await extractViaSavetubeCloud(ytId, 'audio');
    if (stAudio?.bytes) {
      return { url: stAudio.url, bytes: stAudio.bytes, ext: 'm4a', headers: { 'User-Agent': BROWSER_UA } };
    }
    const ocAudio = await extractViaOceanSaverCloud(ytId, 'audio');
    if (ocAudio?.bytes) {
      return { url: ocAudio.url, bytes: ocAudio.bytes, ext: 'm4a', headers: { 'User-Agent': BROWSER_UA } };
    }
  }

  return null;
}

/** مساعدة إضافية: إذا فشل رفع رابط YouTube المباشر، يجلب فوراً النسخة المطابقة من SoundCloud CloudFront */
export async function resolveFallbackSongFromSoundCloud(hit: SongSearchHit): Promise<ResolvedAudioPayload | null> {
  const list = await searchSoundCloudSongs(`${hit.title} ${hit.artist}`.trim(), 3);
  for (const item of list) {
    if (item.videoId.startsWith('sc:') && songFallbackMatches(hit, item)) {
      const resolved = await resolveSoundCloudAudio(item.videoId.slice(3));
      if (resolved) return resolved;
    }
  }
  return null;
}

// =====================================================================
// 3) 📥 محرك التحميل من السوشيال ميديا (TikTok / Instagram / Pinterest / YouTube)
// =====================================================================

export type SocialPlatform = 'yt' | 'pin' | 'tt' | 'ig';

export interface DownloadedMediaItem {
  kind: 'video' | 'photo';
  url: string;
  bytes?: Uint8Array;
  oversized?: boolean;
  sizeMB?: number;
  quality?: string;
  headers?: Record<string, string>;
}

export interface SocialDownloadResult {
  ok: boolean;
  items: DownloadedMediaItem[];
  title?: string;
  videoId?: string;
  error?: string;
  /** Which mirrors were tried and whether the failure was infrastructure-side. */
  diagnostics?: {
    serviceDown: boolean;
    providers: string[];
    kinds: string[];
    elapsedMs: number;
    timedOut: boolean;
    /** Every network call this download made, so an owner can see the real cause. */
    trace?: TraceEntry[];
  };
}

export function socialPlatformLabel(platform: SocialPlatform): string {
  switch (platform) {
    case 'yt':
      return '▶️ يوتيوب (YouTube)';
    case 'pin':
      return '📌 بنترست (Pinterest)';
    case 'tt':
      return '🎵 تيك توك (TikTok)';
    case 'ig':
      return '📸 إنستغرام (Instagram)';
  }
}

export function extractYoutubeVideoId(url: string): string | null {
  const m =
    String(url || '').match(/(?:v=|youtu\.be\/|shorts\/|embed\/|music\.youtube\.com\/watch\?v=)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

/** جمع الكوكيز عبر سلسلة التحويلات اليدوية (ضروري لتحميل فيديو تيك توك مباشرة من CDN الأصلي بدون 403) */
// Instagram throttles by the outgoing Worker IP, not by a post's tracking query.
// Park only Instagram-owned hosts after 429; independent view mirrors remain usable.
const INSTAGRAM_PARK_MS = 2 * 60_000;
const INSTAGRAM_PARK_MAX_MS = 15 * 60_000;
let instagramParkedUntil = 0;

function isInstagramHost(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === 'instagram.com' || host.endsWith('.instagram.com');
  } catch { return false; }
}

function instagramCooldownRemainingMs(now = Date.now()): number {
  return Math.max(0, instagramParkedUntil - now);
}

function noteInstagramThrottle(raw: string, status: number, retryAfter?: string | null): boolean {
  if (status !== 429 || !isInstagramHost(raw)) return false;
  const seconds = Number(retryAfter || 0);
  const requested = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
  instagramParkedUntil = Math.max(instagramParkedUntil,
    Date.now() + Math.min(INSTAGRAM_PARK_MAX_MS, Math.max(INSTAGRAM_PARK_MS, requested)));
  return true;
}

async function fetchWithCookieChain(initialUrl: string, ua = BROWSER_UA, onHop?: (url: string) => void): Promise<{ finalUrl: string; html: string; cookies: string } | null> {
  let currentUrl = initialUrl;
  const cookieMap = new Map<string, string>();

  for (let hop = 0; hop < 6; hop++) {
    // A parked host is not asked again: every extra call renews the throttle.
    if (isTikTokHost(currentUrl) && tiktokCooldownRemainingMs() > 0) return null;
    if (isInstagramHost(currentUrl) && instagramCooldownRemainingMs() > 0) return null;
    const cookieHeader = Array.from(cookieMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    const headers: Record<string, string> = {
      'User-Agent': ua,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8'
    };
    if (cookieHeader) headers.Cookie = cookieHeader;

    onHop?.(currentUrl);
    const res = await boundedFetch(currentUrl, { redirect: 'manual', headers });
    if (noteInstagramThrottle(currentUrl, res.status, res.headers.get('retry-after'))) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    if (noteTikTokThrottle(currentUrl, res.status, res.headers.get('retry-after'))) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }

    // استخراج Set-Cookie في بيئة Cloudflare Workers
    const rawCookies: string[] =
      typeof (res.headers as any).getSetCookie === 'function'
        ? (res.headers as any).getSetCookie()
        : (res.headers.get('set-cookie') || '').split(/,(?=\s*[A-Za-z0-9_\-]+=)/);
    for (const c of rawCookies) {
      const pair = c.split(';')[0]?.trim();
      const eq = pair ? pair.indexOf('=') : -1;
      if (eq > 0) cookieMap.set(pair.slice(0, eq), pair.slice(eq + 1));
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) break;
      currentUrl = new URL(loc, currentUrl).toString();
      onHop?.(currentUrl);
      continue;
    }

    const html = await res.text();
    const finalCookies = Array.from(cookieMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
    return { finalUrl: currentUrl, html, cookies: finalCookies };
  }
  return null;
}

/** 🎵 تحميل من تيك توك بدون علامة مائية (5 طبقات مستقلة غير محجوبة من Cloudflare) */
/** Telegram (and users' phones) add a stray `www.` to short hosts; m./vt./vm.
 * all point at the same post, so normalise before asking any provider. */
function normalizeTikTokUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (host === 'www.vt.tiktok.com') parsed.hostname = 'vt.tiktok.com';
    else if (host === 'www.vm.tiktok.com') parsed.hostname = 'vm.tiktok.com';
    else if (host === 'm.tiktok.com' || host === 'www.m.tiktok.com') parsed.hostname = 'www.tiktok.com';
    else if (host === 'tiktok.com') parsed.hostname = 'www.tiktok.com';
    return parsed.toString();
  } catch {
    return raw;
  }
}

const TIKTOK_ID_RE = /\/(?:video|photo|v)\/(\d{15,22})/;

/**
 * Short links (vt. / vm. / /t/) carry no video id, and every reliable provider —
 * the app feed especially — is addressed by that id. Follow the redirect chain
 * with a small bounded budget and hand back the canonical URL.
 */
async function resolveTikTokShortLink(raw: string): Promise<{ url: string; awemeId: string } | null> {
  let current = raw;
  for (let hop = 0; hop < 4; hop += 1) {
    const direct = String(current).match(TIKTOK_ID_RE)?.[1];
    if (direct) return { url: current, awemeId: direct };
    let location = '';
    try {
      const r = await boundedFetch(current, {
        redirect: 'manual',
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8'
        }
      }, 5_000);
      location = r.headers.get('location') || '';
      await r.body?.cancel().catch(() => undefined);
    } catch {
      return null;
    }
    if (!location) return null;
    current = location.startsWith('http') ? location : new URL(location, current).toString();
    const id = String(current).match(TIKTOK_ID_RE)?.[1];
    if (id) return { url: current, awemeId: id };
  }
  return null;
}

const TIKTOK_APP_HOSTS = [
  'https://api16-normal-c-alisg.tiktokv.com',
  'https://api16-normal-c-useast1a.tiktokv.com',
  'https://api22-normal-c-alisg.tiktokv.com'
];

const TIKTOK_APP_UA = 'TikTok 26.2.0 rv:262018 (iPhone; iOS 16.5; ar_IQ) Cronet';

/**
 * TikTok's quota is per IP, and every tiktok.com / *.tiktokv.com host draws from
 * it. So one 429 parks the whole family: retrying the page, the embed and the
 * three app hosts right after a throttle is what turned one 429 into a wall of
 * them. While parked we go straight to the resolvers that do not share the quota.
 */
const TIKTOK_PARK_MS = 8 * 60_000;
const TIKTOK_PARK_MAX_MS = 30 * 60_000;
let tiktokParkedUntil = 0;

function isTikTokHost(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host === 'tiktok.com' || host.endsWith('.tiktok.com') || host.endsWith('.tiktokv.com');
  } catch {
    return false;
  }
}

/** True when TikTok just told us to back off (parks the family for a while). */
function noteTikTokThrottle(raw: string, status: number, retryAfterHeader?: string | null): boolean {
  if (status !== 429 || !isTikTokHost(raw)) return false;
  const retryAfter = Number(retryAfterHeader || 0);
  const asked = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 0;
  const wait = Math.min(TIKTOK_PARK_MAX_MS, Math.max(TIKTOK_PARK_MS, asked));
  tiktokParkedUntil = Math.max(tiktokParkedUntil, Date.now() + wait);
  return true;
}

/** How long TikTok asked us to stay away, in ms (0 = we are free to call it). */
export function tiktokCooldownRemainingMs(now = Date.now()): number {
  return Math.max(0, tiktokParkedUntil - now);
}

/** Clears the park (diagnostics and tests). */
export function resetTikTokCooldown(): void {
  tiktokParkedUntil = 0;
}

function tiktokFeedResult(json: any, awemeId: string): SocialDownloadResult | null {
  const aweme = (json?.aweme_list || []).find((a: any) => String(a?.aweme_id) === awemeId) || json?.aweme_list?.[0];
  if (!aweme) return null;
  const images: any[] = aweme?.image_post_info?.images || [];
  if (images.length > 0) {
    const items = images
      .map(img => img?.display_image?.url_list?.[0])
      .filter(Boolean)
      .map((url: string) => ({ kind: 'photo' as const, url }));
    return items.length ? { ok: true, title: aweme.desc || '', items } : null;
  }
  const videoUrl = aweme?.video?.play_addr?.url_list?.[0] || aweme?.video?.play_addr?.url_list?.[1];
  if (!videoUrl) return null;
  return { ok: true, title: aweme.desc || '', items: [{ kind: 'video' as const, url: String(videoUrl) }] };
}

/**
 * One request at a time to TikTok's app API. The app hosts share a single rate
 * limit per IP, so firing three in parallel is what produced the 429s; a
 * throttled host is skipped on the retry instead of being hit again.
 */
async function fetchTikTokAppFeed(awemeId: string): Promise<SocialDownloadResult | null> {
  const ordered = providerHealth.order(TIKTOK_APP_HOSTS.map(host => ({ name: host }))).map(item => item.name);
  if (tiktokCooldownRemainingMs() > 0) return null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    for (const host of ordered) {
      if (providerHealth.coolingDown(host)) continue;
      const apiUrl =
        `${host}/aweme/v1/feed/?aweme_id=${awemeId}&version_name=26.2.0&version_code=262018` +
        `&build_number=26.2.0&manifest_version_code=262018&update_version_code=262018&openudid=7154829104829104&uuid=3849201948201948`;
      try {
        const r = await boundedFetch(apiUrl, { headers: { 'User-Agent': TIKTOK_APP_UA } });
        if (r.status === 429) {
          providerHealth.record(host, false, 'http 429');
          await r.body?.cancel().catch(() => undefined);
          // The whole TikTok family shares one quota, so stop asking any of it.
          noteTikTokThrottle(apiUrl, 429, r.headers.get('retry-after'));
          return null;
        }
        if (!r.ok) {
          await r.body?.cancel().catch(() => undefined);
          continue;
        }
        const parsed = tiktokFeedResult(await r.json(), awemeId);
        if (parsed) return parsed;
      } catch {
        // truncated/blocked body: same quota problem, treat it as throttling
        continue;
      }
    }
  }
  return null;
}

/**
 * Mirror sites that render the same post from their own servers: they never use
 * TikTok's quota and, unlike the app feed, their HTML also carries an album's
 * frames as og:image tags.
 */
/** Records why a resolver gave up, so /dltest never shows a bare "HTTP 200". */
function traceMiss(provider: string, reason: string, started: number, status?: number): void {
  tracePush({ provider, ok: false, status, reason, ms: Date.now() - started, at: Date.now() });
}

/** Cloudflare's challenge page answers 200 but carries no media at all. */
function looksLikeChallenge(html: string): boolean {
  return /just a moment|checking your browser|cf-browser-verification|attention required|cf-chl/i.test(html.slice(0, 4000));
}

function tiktokProxyResolvers(url: string): Array<{ name: string; run: () => Promise<SocialDownloadResult | null> }> {
  const pathPart = (() => {
    try {
      const parsed = new URL(url);
      return parsed.pathname + parsed.search;
    } catch {
      return '';
    }
  })();
  if (!pathPart || pathPart.length <= 2) return [];
  return ['tnktok.com', 'vxtiktok.com', 'tiktxk.com'].map(proxyHost => ({
    name: proxyHost,
    run: async () => {
      const started = Date.now();
      const r = await boundedFetch(`https://${proxyHost}${pathPart}`, {
        headers: { 'User-Agent': TG_BOT_UA },
        redirect: 'follow'
      });
      if (!r.ok) return null;
      const html = await r.text();
      if (looksLikeChallenge(html)) {
        traceMiss(proxyHost, 'صفحة حماية', started, r.status);
        return null;
      }
      // Photo posts carry no og:video at all: their frames live in og:image.
      const ogImages = Array.from(
        html.matchAll(/property=["']og:image(?::secure_url)?["']\s+content=["']([^"']+)["']/gi)
      ).map(match => match[1].replace(/&amp;/g, '&'));
      const vidUrl =
        html.match(/property=["']og:video(?::secure_url)?["']\s+content=["']([^"']+)["']/i)?.[1] ||
        html.match(/content=["']([^"']+)["']\s+property=["']og:video["']/i)?.[1];
      if (!vidUrl || !vidUrl.startsWith('http')) {
        // A video mirror can expose only its cover as og:image. Accept those
        // tags only for a URL explicitly identifying a photo post.
        if (!/\/photo\//i.test(pathPart)) return null;
        const photos = ogImages
          .filter(photoUrl => photoUrl.startsWith('http'))
          .slice(0, 10)
          .map(photoUrl => ({ kind: 'photo' as const, url: photoUrl, headers: { 'User-Agent': TG_BOT_UA } }));
        if (photos.length) return { ok: true, items: photos };
        traceMiss(proxyHost, 'بلا وسائط', started, r.status);
        return null;
      }
      const cleanVid = vidUrl.replace(/&amp;/g, '&');
      const verified = await tryFetchMediaBytes(cleanVid, { 'User-Agent': BROWSER_UA }, 2000);
      if (!verified) {
        traceMiss(proxyHost, 'الرابط ما نزل', started, r.status);
        return null;
      }
      return {
        ok: true,
        items: [{ kind: 'video' as const, url: cleanVid, bytes: verified, headers: { 'User-Agent': BROWSER_UA } }]
      };
    }
  }));
}

/**
 * Public resolvers that keep their own quota, so they still answer while TikTok
 * itself is throttling us. Both understand photo albums as well as videos.
 */
function tiktokThirdPartyResolvers(url: string): Array<{ name: string; run: () => Promise<SocialDownloadResult | null> }> {
  const cancel = (res: Response) => res.body?.cancel().catch(() => undefined);
  return [
    {
      name: 'tikwm',
      run: async () => {
        const started = Date.now();
        const form = new URLSearchParams({ url, hd: '1' });
        const res = await boundedFetch('https://www.tikwm.com/api/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'User-Agent': BROWSER_UA },
          body: form.toString()
        });
        if (!res.ok) {
          await cancel(res);
          return null;
        }
        const json: any = await res.json().catch(() => null);
        const d = json?.data;
        if (json?.code !== 0 || !d) {
          traceMiss('tikwm', 'بلا بيانات', started, res.status);
          return null;
        }
        if (Array.isArray(d.images) && d.images.length > 0) {
          const photos = d.images
            .filter(Boolean)
            .slice(0, 10)
            .map((img: any) => ({ kind: 'photo' as const, url: String(typeof img === 'string' ? img : img?.url || '') }))
            .filter((item: any) => item.url.startsWith('http'));
          if (photos.length) return { ok: true, items: photos };
        }
        const rawVid = d.hdplay || d.play || d.wmplay;
        if (!rawVid) {
          traceMiss('tikwm', 'بلا رابط', started, res.status);
          return null;
        }
        const fullUrl = String(rawVid).startsWith('http') ? String(rawVid) : `https://www.tikwm.com${rawVid}`;
        return { ok: true, items: [{ kind: 'video' as const, url: fullUrl }] };
      }
    },
    {
      name: 'tiklydown',
      run: async () => {
        const started = Date.now();
        const res = await boundedFetch(`https://api.tiklydown.eu.org/api/download?url=${encodeURIComponent(url)}`, {
          headers: { 'User-Agent': BROWSER_UA, Accept: 'application/json' }
        });
        if (!res.ok) {
          await cancel(res);
          return null;
        }
        const json: any = await res.json().catch(() => null);
        const body = json?.data?.images ? json.data : json;
        const pics: any[] = Array.isArray(body?.images) ? body.images : [];
        const photos = pics
          .map((item: any) => (typeof item === 'string' ? item : item?.url))
          .filter((u: any) => typeof u === 'string' && u.startsWith('http'))
          .slice(0, 10)
          .map((u: string) => ({ kind: 'photo' as const, url: u }));
        if (photos.length) return { ok: true, items: photos };
        const vid = body?.video?.noWatermark || body?.video?.watermark || json?.video?.noWatermark || json?.url;
        if (typeof vid !== 'string' || !vid.startsWith('http')) {
          traceMiss('tiklydown', 'بلا بيانات', started, res.status);
          return null;
        }
        return { ok: true, items: [{ kind: 'video' as const, url: vid }] };
      }
    }
  ];
}

async function downloadTikTok(url: string): Promise<SocialDownloadResult> {
  const normalized = normalizeTikTokUrl(url);
  let resolvedUrl = normalized;
  let awemeId = normalized.match(TIKTOK_ID_RE)?.[1] || '';
  // Every TikTok-owned host shares one quota, so a single 429 parks them all.
  const tiktokFree = () => tiktokCooldownRemainingMs() === 0;

  // A short link has no id: resolve it first, otherwise the app feed — our most
  // reliable layer — cannot even be asked, and the mirrors get a dead path.
  if (!awemeId && tiktokFree()) {
    const short = await resolveTikTokShortLink(normalized).catch(() => null);
    if (short) {
      resolvedUrl = short.url;
      awemeId = short.awemeId;
    }
  }

  // الطبقة 1: المرايا والمزوّدون المستقلون — ما يلمسون حصة تيك توك، فيشتغلون
  // حتى وقت الحجب ويغطّون ألبومات الصور. نبدي بيهم لأنهم الأنجح عملياً.
  try {
    const independent = [...tiktokProxyResolvers(resolvedUrl), ...tiktokThirdPartyResolvers(resolvedUrl)];
    if (independent.length) {
      const raced = await raceProviders<SocialDownloadResult>(independent);
      if (raced.value) return raced.value;
    }
  } catch {
    // نكمل على الطبقات الرسمية
  }

  // الطبقة 2: السحب المباشر من صفحة TikTok الرسمية مع حفظ الكوكيز (tt_chain_token) + استخراج الفيديو الأصلي بدون علامة مائية!
  // سلسلة الكوكيز قد تقفز 6 مرات، فنسقّفها: إذا حجب تيك توك الـ Worker ننتقل للمرايا فوراً بدل حرق الميزانية.
  if (tiktokFree()) try {
    const chain = await withTimeout(() => fetchWithCookieChain(resolvedUrl, BROWSER_UA), 7_000, 'tiktok:page');
    if (chain) {
      resolvedUrl = chain.finalUrl || url;
      if (!awemeId) {
        awemeId = resolvedUrl.match(/\/(?:video|photo)\/(\d{15,22})/)?.[1] || '';
      }
      const cdnHeaders: Record<string, string> = {
        'User-Agent': BROWSER_UA,
        Referer: 'https://www.tiktok.com/'
      };
      if (chain.cookies) cdnHeaders.Cookie = chain.cookies;

      const rehydMatch = chain.html.match(
        /<script[^>]+id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]+?)<\/script>/i
      );
      if (rehydMatch?.[1]) {
        const json: any = JSON.parse(rehydMatch[1]);
        const scope = json?.__DEFAULT_SCOPE__ || {};
        const itemStruct =
          scope?.['webapp.video-detail']?.itemInfo?.itemStruct ||
          scope?.['webapp.ab-test']?.itemStruct;

        if (itemStruct) {
          // ألبوم صور تيك توك (Photo Mode)
          const imgs: any[] = itemStruct?.imagePost?.images || [];
          if (imgs.length > 0) {
            const photoItems: DownloadedMediaItem[] = imgs
              .map(im => im?.imageURL?.urlList?.[0])
              .filter(Boolean)
              .map((u: string) => ({ kind: 'photo' as const, url: u, headers: cdnHeaders }));
            if (photoItems.length) {
              return { ok: true, title: itemStruct.desc || '', items: photoItems };
            }
          }

          // فيديو تيك توك عالي الدقة بدون علامة مائية
          const bitrateUrl = itemStruct?.video?.bitrateInfo?.[0]?.PlayAddr?.UrlList?.[0];
          const playAddr =
            bitrateUrl ||
            itemStruct?.video?.playAddr ||
            itemStruct?.video?.PlayAddrStruct?.UrlList?.[0] ||
            itemStruct?.video?.downloadAddr;
            if (playAddr && String(playAddr).startsWith('http')) {
              const verified = await tryFetchMediaBytes(String(playAddr), cdnHeaders, 2000);
              if (verified) {
                return {
                  ok: true,
                  title: itemStruct.desc || '',
                  items: [{ kind: 'video', url: String(playAddr), bytes: verified, headers: cdnHeaders }]
                };
              }
            }
        }
      }
    }
  } catch {
    // ننتقل للطبقة التالية
  }

  // الطبقتان 2 و3 معاً: مرايا العرض العامة وواجهة تطبيق تيك توك تعطي نفس المنشور،
  // فتُجرّب كلها بنفس اللحظة وأول إجابة مفحوصة تفوز — بدل 6 انتظارات متتالية.
  try {
    const mirrors: Array<{ name: string; run: () => Promise<SocialDownloadResult | null> }> = [];
    // TikTok's own embed page is served to datacenter IPs far more often than the
    // main site, and it carries the same play/download addresses as the app feed.
    // The embed page lives on TikTok's own host: skip it while the family is parked.
    if (awemeId && tiktokFree()) {
      mirrors.push({
        name: 'tiktok:embed',
        run: async () => {
          const r = await boundedFetch(`https://www.tiktok.com/embed/v2/${awemeId}`, {
            headers: {
              'User-Agent': BROWSER_UA,
              Referer: 'https://www.tiktok.com/',
              'Accept-Language': 'en-US,en;q=0.9'
            }
          });
          if (!r.ok) return null;
          const html = await r.text();
          const raw =
            html.match(/"playAddr"\s*:\s*"([^"]+)"/)?.[1] ||
            html.match(/"play_addr"\s*:\s*\{"url_list"\s*:\s*\["([^"]+)"/)?.[1] ||
            html.match(/"downloadAddr"\s*:\s*"([^"]+)"/)?.[1] ||
            '';
          const mediaUrl = raw.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
          if (!mediaUrl.startsWith('http')) return null;
          const verified = await tryFetchMediaBytes(
            mediaUrl,
            { 'User-Agent': BROWSER_UA, Referer: 'https://www.tiktok.com/' },
            4_000
          );
          if (!verified) return null;
          return {
            ok: true,
            items: [
              { kind: 'video' as const, url: mediaUrl, bytes: verified, headers: { 'User-Agent': BROWSER_UA } }
            ]
          };
        }
      });
    }
    if (mirrors.length) {
      const raced = await raceProviders<SocialDownloadResult>(mirrors);
      if (raced.value) return raced.value;
    }
    // واجهة التطبيق تُجرَّب وحدها بعد المرايا: إطلاق 3 مضيفات بنفس اللحظة هو
    // السبب المباشر لخطأ 429 اللي كان يمنع التحميل بشكل متقطّع.
    if (awemeId && tiktokFree()) {
      const appFeed = await fetchTikTokAppFeed(awemeId);
      if (appFeed) return appFeed;
    }
  } catch {
    // ننتقل للطبقة التالية
  }

  return { ok: false, items: [], error: '⚠️ تعذّر تحميل منشور تيك توك — تأكد أن المنشور عام وصحيح.' };
}

/** Read a Pin ID only from Pinterest-owned redirect URLs or a canonical tag.
 * Never use an arbitrary /pin/ link from a page's recommendations. */
function pinterestPinIdFromUrl(raw: string): string {
  try {
    let value = raw;
    for (let depth = 0; depth < 3; depth++) {
      const url = new URL(value);
      if (!['pin.it', 'www.pin.it', 'pinterest.com', 'www.pinterest.com', 'api.pinterest.com', 'in.pinterest.com', 'm.pinterest.com'].includes(url.hostname.toLowerCase())) return '';
      const direct = url.pathname.match(/\/pin\/(?:[^/?#]*--)?(\d{8,24})(?:\/|$)/)?.[1];
      if (direct) return direct;
      // Some Pinterest share redirects carry the ID as a query parameter
      // rather than a canonical /pin/ path.
      const queryId = ['pin_id', 'pinId', 'pin'].map(key => url.searchParams.get(key)).find(value => /^\d{8,24}$/.test(value || ''));
      if (queryId) return queryId;
      const wrapped = ['url', 'redirect_url', 'target', 'link', 'u', 'source_url'].map(key => url.searchParams.get(key)).find(Boolean);
      if (!wrapped) return '';
      value = new URL(wrapped, url).toString();
    }
  } catch { /* not a trusted URL */ }
  return '';
}

function pinterestCanonicalPinId(html: string): string {
  const candidates = [
    html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1],
    html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i)?.[1],
    html.match(/<meta\b[^>]*property=["']og:url["'][^>]*content=["']([^"']+)/i)?.[1],
    html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:url["']/i)?.[1]
  ];
  for (const candidate of candidates) {
    const id = pinterestPinIdFromUrl(String(candidate || '').replace(/&amp;/g, '&'));
    if (id) return id;
  }
  return '';
}

function pinterestPageHasMedia(html: string): boolean {
  return /(?:<meta[^>]*property=["']og:image|<meta[^>]*name=["']twitter:image|pinimg\.com\/videos\/|"video_list"\s*:)/i.test(html);
}

/** Public PinResource response is tied to the resolved Pin ID, not arbitrary
 * page thumbnails. This is a best-effort fallback when Pinterest serves a JS
 * shell instead of post metadata; no credentials, scraping service or cover. */
async function pinterestResourceMedia(pinId: string): Promise<DownloadedMediaItem | null> {
  if (!/^\d{8,24}$/.test(pinId)) return null;
  const started = Date.now();
  try {
    const data = JSON.stringify({ options: { id: pinId, field_set_key: 'detailed' }, context: {} });
    const endpoint = new URL('https://www.pinterest.com/resource/PinResource/get/');
    endpoint.searchParams.set('source_url', `/pin/${pinId}/`);
    endpoint.searchParams.set('data', data);
    const response = await boundedFetch(endpoint.toString(), { headers: {
      'User-Agent': BROWSER_UA, Accept: 'application/json', Referer: `https://www.pinterest.com/pin/${pinId}/`
    } }, 6_000);
    if (!response.ok) return null;
    const result: any = await response.json();
    const pin = result?.resource_response?.data;
    if (String(pin?.id) !== pinId) {
      traceMiss('pinterest:resource', 'Pin ID mismatch or no Pin data', started);
      return null;
    }
    const videoList = pin?.videos?.video_list || pin?.video_list;
    if (videoList || pin?.is_video) {
      const urls = Object.values(videoList || {}).map((v: any) => String(v?.url || ''));
      for (const raw of urls.slice(0, 6)) {
        const url = raw.replace(/&amp;/g, '&');
        if (!/^https:\/\/v\d*\.pinimg\.com\/videos\/[^\s"']+\.mp4(?:\?|$)/i.test(url)) continue;
        const bytes = await tryFetchMediaBytes(url, { 'User-Agent': BROWSER_UA }, 4_000);
        if (bytes && bytes.length > 8 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp')
          return { kind: 'video', url, bytes, headers: { 'User-Agent': BROWSER_UA } };
      }
      traceMiss('pinterest:resource', 'video Pin has no verified MP4', started);
      return null; // never return a video cover as a photo
    }
    for (const image of [pin?.images?.orig?.url, pin?.images?.['736x']?.url]) {
      const url = String(image || '').replace(/&amp;/g, '&');
      if (!/^https:\/\/i\.pinimg\.com\/[^\s"']+\.(?:jpg|jpeg|png|webp)(?:\?|$)/i.test(url)) continue;
      const bytes = await tryFetchMediaBytes(url, { 'User-Agent': BROWSER_UA }, 2_000);
      if (bytes && (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ||
        bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 ||
        String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'))
        return { kind: 'photo', url, bytes, headers: { 'User-Agent': BROWSER_UA } };
    }
    traceMiss('pinterest:resource', 'Pin image URL rejected or incomplete', started);
  } catch { traceMiss('pinterest:resource', 'Pin resource unavailable', started); }
  return null;
}

/** 📌 تحميل من بنترست (يستخرج وسائط المنشور الحقيقية حصراً عبر بصمة المنشور نفسه دون التقاط صور واجهة بنترست الخلفية أبداً!) */
async function downloadPinterest(url: string): Promise<SocialDownloadResult> {
  let diagnosedPinId = '';
  try {
    let redirectPinId = pinterestPinIdFromUrl(url);
    const noteHop = (hop: string) => { redirectPinId ||= pinterestPinIdFromUrl(hop); };
    // The cookie chain and a plain browser request fail for different reasons
    // (cookies, redirects, soft blocks), so both run at once and the first real
    // page wins instead of waiting for a blocked hop to time out.
    const pinPageHeaders: Record<string, string> = {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,ar;q=0.8'
    };
    const racedPage = await raceProviders<{ finalUrl: string; html: string }>(
      [
        {
          name: 'pinterest:cookie-chain',
          run: async () => {
            const chain = await fetchWithCookieChain(url, BROWSER_UA, noteHop);
            if (!chain) return null;
            // Short pin.it links may resolve to a small but valid Pin page; keep
            // the canonical URL even when Pinterest sends only sparse metadata.
            if (!redirectPinId && !pinterestPinIdFromUrl(chain.finalUrl) && !pinterestCanonicalPinId(chain.html)) return null;
            return { finalUrl: chain.finalUrl || url, html: chain.html };
          }
        },
        {
          name: 'pinterest:plain-page',
          run: async () => {
            const r = await boundedFetch(url, { redirect: 'follow', headers: pinPageHeaders });
            if (!r.ok) return null;
            const html = await r.text();
            const finalUrl = r.url || url;
            noteHop(finalUrl);
            if (!redirectPinId && !pinterestPinIdFromUrl(finalUrl) && !pinterestCanonicalPinId(html)) return null;
            return { finalUrl, html };
          }
        }
      ],
      { timeoutMs: 12_000 }
    );
    const chain = racedPage.value;
    if (!chain) traceMiss('pinterest:page', redirectPinId ? 'redirect has Pin ID, but no media page' : 'redirects and HTML have no canonical Pin ID or media', Date.now());
    let finalUrl = chain?.finalUrl || url;
    let rawHtml = chain?.html || '';

    // إذا كان الرابط المختصر قد حوّل إلى مسار فرعي مثل /sent/ نجلب صفحة الـ Pin النقية مباشرة
    const pinId = pinterestPinIdFromUrl(finalUrl) || pinterestCanonicalPinId(rawHtml) || redirectPinId;
    diagnosedPinId = pinId;
    if (!pinterestPageHasMedia(rawHtml) && pinId) {
      const cleanPage = await fetchWithCookieChain(`https://www.pinterest.com/pin/${pinId}/`, BROWSER_UA);
      if (cleanPage?.html && pinterestPageHasMedia(cleanPage.html)) {
        finalUrl = cleanPage.finalUrl || finalUrl;
        rawHtml = cleanPage.html;
      }
    }

    // A pin.it /sent landing page can advertise its own og:image (site logo).
    // Only parse media from a page canonically bound to the selected Pin.
    if (rawHtml && pinId && (pinterestPinIdFromUrl(finalUrl) === pinId || pinterestCanonicalPinId(rawHtml) === pinId)) {
      const html = rawHtml.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');

      // 1) فحص مقاطع الفيديو الحقيقية الخاصة بالمنشور (MP4 مباشر مفحوص بالبايتات)
      const mp4Matches = Array.from(
        new Set(html.match(/https:\/\/v\d*\.pinimg\.com\/videos\/[^"'\s<>\\]+\.mp4/gi) || [])
      );
      if (mp4Matches.length > 0) {
        const orderedMp4 = [
          ...mp4Matches.filter(u => u.includes('720w') || u.includes('720p') || u.includes('expMp4')),
          ...mp4Matches
        ];
        for (const candidateMp4 of Array.from(new Set(orderedMp4)).slice(0, 4)) {
          const verifiedVid = await tryFetchMediaBytes(candidateMp4, { 'User-Agent': BROWSER_UA }, 4_000);
          if (verifiedVid) {
            return {
              ok: true,
              items: [{ kind: 'video', url: candidateMp4, bytes: verifiedVid, headers: { 'User-Agent': BROWSER_UA } }]
            };
          }
        }
      }

      // HLS segments are not necessarily MP4 and cannot be concatenated into one.
      // Never substitute the preview when the page identifies a video pin.
      const looksLikeVideo = mp4Matches.length > 0 || /(?:\.m3u8|"is_video"\s*:\s*true|"video_list"\s*:|property=["']og:video|"type"\s*:\s*"video")/i.test(html);
      if (looksLikeVideo) {
        traceMiss('pinterest:video', mp4Matches.length ? 'MP4 candidates rejected by CDN or incomplete' : 'video page has no downloadable MP4', Date.now());
        const resourceVideo = await pinterestResourceMedia(pinId);
        if (resourceVideo?.kind === 'video') return { ok: true, items: [resourceVideo] };
        return { ok: false, items: [], error: 'تعذّر تحميل الفيديو الأصلي من بنترست.' };
      }
      // 2) استخراج صورة المنشور الحقيقية حصراً عبر وسم المنشور نفسه (og:image / twitter:image) ثم ترقية نفس البصمة فقط إلى originals!
      // ⚠️ ممنوع تماماً التقاط أول رابط originals عشوائي بالصفحة لأن بنترست يضع صورة خلفية متدرجة ملونة بأعلى الصفحة!
      const pinMetaImg =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["'](https:\/\/i\.pinimg\.com\/[^"']+)["']/i)?.[1] ||
        html.match(/<meta[^>]+content=["'](https:\/\/i\.pinimg\.com\/[^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ||
        html.match(/<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["'](https:\/\/i\.pinimg\.com\/[^"']+)["']/i)?.[1] ||
        html.match(/<meta[^>]+content=["'](https:\/\/i\.pinimg\.com\/[^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i)?.[1] ||
        (pinId
          ? html
              .slice(Math.max(0, html.indexOf(`"id":"${pinId}"`) - 400), html.indexOf(`"id":"${pinId}"`) + 5000)
              .match(/https:\/\/i\.pinimg\.com\/originals\/[^"'\s<>\\]+\.(?:jpg|jpeg|png|webp)/i)?.[0]
          : undefined);

      if (pinMetaImg) {
        const candidatePhotos: string[] = [];
        // استخراج البصمة السداسية عشرية الدقيقة للمنشور (مثال: ab/cd/ef/abcdef123456) وترقيتها إلى النسخة الأصلية الكاملة بدون ضغط!
        const hashMatch = pinMetaImg.match(/i\.pinimg\.com\/[^/]+\/([0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{16,40})\.(jpg|jpeg|png|webp)/i);
        if (hashMatch) {
          const hashSubpath = hashMatch[1];
          const escapedHash = hashSubpath.replace(/\//g, '\\/');
          const exactOrigInHtml = html.match(
            new RegExp(`https:\\/\\/i\\.pinimg\\.com\\/originals\\/${escapedHash}\\.(?:jpg|jpeg|png|webp)`, 'i')
          )?.[0];
          if (exactOrigInHtml) candidatePhotos.push(exactOrigInHtml);
          candidatePhotos.push(`https://i.pinimg.com/originals/${hashSubpath}.${hashMatch[2]}`);
          candidatePhotos.push(`https://i.pinimg.com/originals/${hashSubpath}.jpg`);
          candidatePhotos.push(`https://i.pinimg.com/originals/${hashSubpath}.png`);
          candidatePhotos.push(`https://i.pinimg.com/736x/${hashSubpath}.jpg`);
        }
        candidatePhotos.push(pinMetaImg);

        for (const pUrl of Array.from(new Set(candidatePhotos))) {
          const verifiedImg = await tryFetchMediaBytes(pUrl, { 'User-Agent': BROWSER_UA }, 2_000);
          if (verifiedImg) {
            return {
              ok: true,
              items: [{ kind: 'photo', url: pUrl, bytes: verifiedImg, headers: { 'User-Agent': BROWSER_UA } }]
            };
          }
        }
        traceMiss('pinterest:image', 'Pin image candidates rejected by CDN or incomplete', Date.now());
      } else traceMiss('pinterest:image', 'Pin page has no original image metadata', Date.now());
    }
    const resource = await pinterestResourceMedia(pinId);
    if (resource) return { ok: true, items: [resource] };
  } catch {
    // ignore
  }

  // oEmbed thumbnails may be video covers, not the original media.
  return { ok: false, items: [], error: diagnosedPinId
    ? '⚠️ عرفنا رقم منشور بنترست، بس الصفحة والمصدر المباشر ما وفّروا ملف صالح هسه؛ مو دليل إن الرابط خطأ.'
    : '⚠️ بنترست رجّع صفحة بدون رقم منشور واضح بعد التحويلات؛ ما نكدر نجزم إن الرابط خطأ.' };
}

/** Instagram reels must be actual MP4 files, never thumbnails or an HTTP 200 HTML challenge. */
function isIgMp4(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 &&
    bytes[6] === 0x79 && bytes[7] === 0x70;
}

async function tryFetchIgVideo(url: string, headers?: Record<string, string>): Promise<Uint8Array | null> {
  const bytes = await tryFetchMediaBytes(url, headers, 4_000);
  if (bytes && isIgMp4(bytes)) return bytes;
  const host = (() => { try { return new URL(url).hostname; } catch { return 'invalid-media-url'; } })();
  tracePush({ provider: `ig:video:${host}`, ok: false, reason: bytes ? 'video is not MP4' : 'video URL did not return complete media bytes', ms: 0, at: Date.now() });
  return null;
}

/** The mirror itself can return the MP4, not an HTML page with og:video. */
async function readIgMirrorVideo(response: Response): Promise<Uint8Array | null> {
  const limit = 49 * 1024 * 1024;
  const length = Number(response.headers.get('content-length') || 0);
  if (response.status !== 200 || (length && length > limit) || !response.body) return null;
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  const signature = new Uint8Array(8);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.length) continue;
      if (size < 8) signature.set(value.subarray(0, 8 - size), size);
      size += value.length;
      if (size > limit || (size >= 8 && !isIgMp4(signature))) return null;
      parts.push(value);
    }
    if (size < 4_000 || (length && size !== length)) return null;
    return concatUint8Arrays(parts);
  } catch { return null; }
  finally { await reader.cancel().catch(() => undefined); }
}

/** 📸 تحميل من إنستغرام (5 طبقات مفحوصة بالبايتات: SSR Polaris JSON + Embed الرسمي + GraphQL الحي + وسطاء العرض الفعّالة) */
async function downloadInstagram(url: string): Promise<SocialDownloadResult> {
  let targetUrl = url;

  // فك روابط المشاركة الحديثة instagram.com/share/reel/... أو /share/p/... للحصول على الـ shortcode الحقيقي
  if (targetUrl.includes('/share/')) {
    try {
      const chain = await fetchWithCookieChain(targetUrl, MOBILE_SAFARI_UA);
      if (chain?.finalUrl) targetUrl = chain.finalUrl;
    } catch {
      // continue
    }
  }

  const scMatch = String(targetUrl).match(/instagram\.com\/(?:[^/?#]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  const shortcode = scMatch ? scMatch[2] : '';
  // المرايا تفصل بين الريل والصورة، فنبني نفس نوع المسار اللي أرسله المستخدم.
  const igPathKind = scMatch && /^(reel|reels|tv)$/i.test(scMatch[1]) ? 'reel' : 'p';
  if (!shortcode) {
    return { ok: false, items: [], error: '⚠️ تأكد من إرسال رابط منشور أو ريلز إنستغرام صحيح.' };
  }

  const igHeaders: Record<string, string> = {
    'User-Agent': BROWSER_UA,
    Referer: 'https://www.instagram.com/'
  };

  let liveLsd = 'AVqbxe3J_YA';
  let liveCookies = '';

  // الطبقة 1: السحب المباشر من صفحة إنستغرام الرسمية SSR (<script type="application/json"> Polaris video_versions / image_versions2) تماماً مثل طريقة تيك توك الشغّالة 100%!
  try {
    // Keep the original post type: Instagram can reject /reel/ for photo shortcodes.
    const pageChain = await fetchWithCookieChain(`https://www.instagram.com/${igPathKind}/${shortcode}/`, BROWSER_UA);
    if (pageChain?.html) {
      liveCookies = pageChain.cookies || '';
      const lsdMatch =
        pageChain.html.match(/"LSD"\s*,\s*\[[^\]]*\]\s*,\s*\{\s*"token"\s*:\s*"([^"]+)"/) ||
        pageChain.html.match(/"lsd"\s*:\s*"([^"]+)"/) ||
        pageChain.html.match(/name=["']lsd["'][^>]*value=["']([^"']+)["']/i) ||
        pageChain.html.match(/value=["']([^"']+)["'][^>]*name=["']lsd["']/i);
      if (lsdMatch?.[1]) liveLsd = lsdMatch[1];

      const unescaped = pageChain.html.replace(/\\\//g, '/').replace(/\\u0026/gi, '&').replace(/&amp;/g, '&');

      // أ) فحص روابط الفيديو المباشرة video_versions من CDN إنستغرام الرسمي
      const vidMatches = Array.from(
        unescaped.matchAll(/"video_versions"\s*:\s*\[\s*\{[^}]*?"url"\s*:\s*"(https:\/\/[^"]+)"/g)
      ).map(m => m[1]);
      if (vidMatches.length > 0) {
        const verifiedItems: DownloadedMediaItem[] = [];
        for (const vu of Array.from(new Set(vidMatches)).slice(0, 5)) {
          const b = await tryFetchIgVideo(vu, igHeaders);
          if (b) verifiedItems.push({ kind: 'video', url: vu, bytes: b, headers: igHeaders });
        }
        if (verifiedItems.length > 0) {
          return { ok: true, items: verifiedItems };
        }
      }

      // ب) فحص video_url المباشر داخل SSR JSON
      const directVid = unescaped.match(/"video_url"\s*:\s*"(https:\/\/[^"]+)"/)?.[1];
      if (directVid) {
        const b = await tryFetchIgVideo(directVid, igHeaders);
        if (b) return { ok: true, items: [{ kind: 'video', url: directVid, bytes: b, headers: igHeaders }] };
      }

      // ج) فحص الصور عالية الدقة display_url / image_versions2 للمنشورات المصوّرة
      const imgMatches = Array.from(
        unescaped.matchAll(/"display_url"\s*:\s*"(https:\/\/[^"]+)"/g)
      ).map(m => m[1]);
      if (imgMatches.length > 0 && !directVid && vidMatches.length === 0 && !/"is_video"\s*:\s*true|"__typename"\s*:\s*"GraphVideo"/i.test(unescaped) && !/\/(?:reel|tv)\//i.test(targetUrl)) {
        const verifiedPhotos: DownloadedMediaItem[] = [];
        for (const iu of Array.from(new Set(imgMatches)).slice(0, 5)) {
          const b = await tryFetchMediaBytes(iu, igHeaders, 3_000);
          if (b) verifiedPhotos.push({ kind: 'photo', url: iu, bytes: b, headers: igHeaders });
        }
        if (verifiedPhotos.length > 0) {
          return { ok: true, items: verifiedPhotos };
        }
      }
    }
  } catch {
    // ننتقل للطبقة التالية
  }

  // الطبقة 2: صفحة التضمين الرسمية Embed (تعمل بدون تسجيل دخول على جميع المنشورات العامة!)
  for (const embPath of [`https://www.instagram.com/p/${shortcode}/embed/captioned/`, `https://www.instagram.com/reel/${shortcode}/embed/`]) {
    if (instagramCooldownRemainingMs() > 0) break;
    try {
      const emb = await boundedFetch(embPath, {
        headers: {
          'User-Agent': MOBILE_SAFARI_UA,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9'
        }
      });
      if (noteInstagramThrottle(embPath, emb.status, emb.headers.get('retry-after'))) {
        await emb.body?.cancel().catch(() => undefined);
        break;
      }
      if (!emb.ok) continue;
      const rawHtml = await emb.text();
      const unescaped = rawHtml
        .replace(/\\\\"/g, '"')
        .replace(/\\\//g, '/')
        .replace(/\\u0026/gi, '&')
        .replace(/&amp;/g, '&');

      const vMatch = unescaped.match(/"video_url"\s*:\s*"(https:\/\/[^"]+)"/);
      if (vMatch?.[1]) {
        const b = await tryFetchIgVideo(vMatch[1], igHeaders);
        if (b) return { ok: true, items: [{ kind: 'video', url: vMatch[1], bytes: b, headers: igHeaders }] };
      }

      const imgMatch =
        rawHtml.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i)?.[1] ||
        unescaped.match(/"display_src"\s*:\s*"(https:\/\/[^"]+)"/)?.[1];
      if (imgMatch && !vMatch && !/\/(?:reel|tv)\//i.test(targetUrl) && !/"is_video"\s*:\s*true|GraphVideo/i.test(unescaped) && !imgMatch.includes('static.cdninstagram.com')) {
        const cleanImg = imgMatch.replace(/&amp;/g, '&');
        const b = await tryFetchMediaBytes(cleanImg, igHeaders, 3_000);
        if (b) return { ok: true, items: [{ kind: 'photo', url: cleanImg, bytes: b, headers: igHeaders }] };
      }
    } catch {
      continue;
    }
  }

  // الطبقة 3: GraphQL الرسمي لإنستغرام عبر كلا المسارين الرسميين (/api/graphql و /graphql/query) مع توكن LSD الحيّ
  for (const [gqlEndpoint, docId] of [
    ['https://www.instagram.com/api/graphql', '8845758582119845'],
    ['https://www.instagram.com/graphql/query', '10015901848480474']
  ] as const) {
    if (instagramCooldownRemainingMs() > 0) break;
    try {
      const form = new URLSearchParams({
        av: '0',
        __d: 'www',
        __user: '0',
        __a: '1',
        __req: '3',
        lsd: liveLsd,
        fb_api_caller_class: 'RelayModern',
        fb_api_req_friendly_name: 'PolarisPostActionLoadPostQueryQuery',
        variables: JSON.stringify({
          shortcode,
          fetch_comment_count: 2,
          fetch_related_profile_media_count: 0,
          parent_comment_count: 0,
          child_comment_count: 0,
          fetch_like_count: 10,
          fetch_tagged_user_count: null,
          fetch_preview_comment_count: 2,
          has_threaded_comments: true,
          hoisted_comment_id: null,
          hoisted_reply_id: null
        }),
        doc_id: docId
      });
      const gqlHeaders: Record<string, string> = {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': BROWSER_UA,
        'X-IG-App-ID': '936619743392459',
        'X-FB-LSD': liveLsd,
        'X-ASBD-ID': '129477',
        'Sec-Fetch-Site': 'same-origin',
        Origin: 'https://www.instagram.com',
        Referer: `https://www.instagram.com/p/${shortcode}/`
      };
      if (liveCookies) gqlHeaders.Cookie = liveCookies;

      const r = await boundedFetch(gqlEndpoint, {
        method: 'POST',
        headers: gqlHeaders,
        body: form.toString()
      });
      if (noteInstagramThrottle(gqlEndpoint, r.status, r.headers.get('retry-after'))) {
        await r.body?.cancel().catch(() => undefined);
        break;
      }
      if (!r.ok) continue;
      const j: any = await r.json();
      const media = j?.data?.xdt_shortcode_media;
      if (!media) continue;

      const edges: any[] = media?.edge_sidecar_to_children?.edges || [];
      if (edges.length > 0) {
        const verifiedItems: DownloadedMediaItem[] = [];
        for (const e of edges.slice(0, 5)) {
          const n = e?.node;
          if (!n) continue;
          const u = n.is_video ? String(n.video_url || '') : String(n.display_url || '');
          const kind: 'video' | 'photo' = n.is_video && n.video_url ? 'video' : 'photo';
          if (!u) continue;
          const b = await tryFetchMediaBytes(u, igHeaders, 3_000);
          if (b) verifiedItems.push({ kind, url: u, bytes: b, headers: igHeaders });
        }
        if (verifiedItems.length > 0) return { ok: true, items: verifiedItems };
      }

      if (media.is_video && media.video_url) {
        const b = await tryFetchIgVideo(String(media.video_url), igHeaders);
        if (b) return { ok: true, items: [{ kind: 'video', url: String(media.video_url), bytes: b, headers: igHeaders }] };
      }
      if (!media.is_video && media.display_url) {
        const b = await tryFetchMediaBytes(String(media.display_url), igHeaders, 3_000);
        if (b) return { ok: true, items: [{ kind: 'photo', url: String(media.display_url), bytes: b, headers: igHeaders }] };
      }
    } catch {
      continue;
    }
  }

  // الطبقة 4: وسطاء العرض المخصصة لبوتات تيليجرام مع فحص البايتات الفعلي إلزامياً (لا يُقبل أي رابط وهمي!)
  // Instagram's own embed page is public (that is how blogs embed posts) and is
  // not subject to the login wall that blocks the normal page.
  const igMirrors: Array<{ name: string; run: () => Promise<DownloadedMediaItem | null> }> = [
    {
      name: 'instagram:embed',
      run: async () => {
        if (instagramCooldownRemainingMs() > 0) return null;
        const embedUrl = `https://www.instagram.com/${igPathKind}/${shortcode}/embed/captioned/`;
        const r = await boundedFetch(embedUrl, {
          headers: {
            'User-Agent': BROWSER_UA,
            'Accept-Language': 'en-US,en;q=0.9',
            Referer: 'https://www.instagram.com/'
          }
        });
        if (noteInstagramThrottle(embedUrl, r.status, r.headers.get('retry-after'))) {
          await r.body?.cancel().catch(() => undefined);
          return null;
        }
        if (!r.ok) return null;
        const html = await r.text();
        const videoUrl =
          html.match(/"video_url"\s*:\s*"([^"]+)"/)?.[1] ||
          html.match(/video_url\s*[:=]\s*["']([^"']+)["']/)?.[1] ||
          '';
        const cleanVideo = videoUrl.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
        if (cleanVideo.startsWith('http')) {
          const verified = await tryFetchIgVideo(cleanVideo, { 'User-Agent': BROWSER_UA });
          if (verified) {
            return { kind: 'video' as const, url: cleanVideo, bytes: verified, headers: { 'User-Agent': BROWSER_UA } };
          }
        }
        const displayUrl = html.match(/"display_url"\s*:\s*"([^"]+)"/)?.[1] || '';
        const cleanPhoto = displayUrl.replace(/\\u002F/gi, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&');
        if (cleanPhoto.startsWith('http') && !cleanVideo && igPathKind !== 'reel' && !/"is_video"\s*:\s*true|GraphVideo/i.test(html)) {
          const verified = await tryFetchMediaBytes(cleanPhoto, { 'User-Agent': BROWSER_UA }, 3_000);
          if (verified) {
            return { kind: 'photo' as const, url: cleanPhoto, bytes: verified, headers: { 'User-Agent': BROWSER_UA } };
          }
        }
        return null;
      }
    }
  ];

  // The view mirrors all read the same public post: race them, verified bytes only.
  const racedIg = await raceProviders<DownloadedMediaItem>([
    ...igMirrors,
    ...['instagramez.com', 'kkinstagram.com', 'vxinstagram.com', 'eeinstagram.com', 'ddinstagram.com'].map(host => ({
      name: host,
      run: async () => {
        const started = Date.now();
        const r = await boundedFetch(`https://${host}/${igPathKind}/${shortcode}`, {
          headers: { 'User-Agent': TG_BOT_UA },
          signal: AbortSignal.timeout(MEDIA_STREAM_TIMEOUT_MS),
          redirect: 'follow'
        });
        if (!r.ok) { await r.body?.cancel().catch(() => undefined); return null; }
        const contentType = (r.headers.get('content-type') || '').toLowerCase();
        if (contentType.startsWith('video/')) {
          const bytes = await readIgMirrorVideo(r);
          if (bytes) return { kind: 'video' as const, url: r.url || `https://${host}/${igPathKind}/${shortcode}`, bytes, headers: { 'User-Agent': TG_BOT_UA } };
          traceMiss(`ig:mirror:${host}`, 'direct video response invalid or incomplete', started, r.status);
          return null;
        }
        if (contentType && !contentType.includes('html') && !contentType.includes('text/plain')) {
          traceMiss(`ig:mirror:${host}`, `non-video response (${contentType.slice(0, 60)})`, started, r.status);
          await r.body?.cancel().catch(() => undefined);
          return null;
        }
        const html = await r.text();
        const vidUrl =
          html.match(/property=["']og:video(?::secure_url)?["']\s+content=["']([^"']+)["']/i)?.[1] ||
          html.match(/content=["']([^"']+)["']\s+property=["']og:video["']/i)?.[1];
        if (vidUrl && vidUrl.startsWith('http')) {
          const cleanVid = vidUrl.replace(/&amp;/g, '&');
          const verified = await tryFetchIgVideo(cleanVid, { 'User-Agent': BROWSER_UA });
          if (verified) return { kind: 'video' as const, url: cleanVid, bytes: verified, headers: { 'User-Agent': BROWSER_UA } };
        }
        const imgUrl =
          html.match(/property=["']og:image["']\s+content=["']([^"']+)["']/i)?.[1] ||
          html.match(/content=["']([^"']+)["']\s+property=["']og:image["']/i)?.[1];
        if (imgUrl && imgUrl.startsWith('http') && !vidUrl && igPathKind !== 'reel' && !/"is_video"\s*:\s*true|GraphVideo/i.test(html) && !imgUrl.includes('logo')) {
          const cleanImg = imgUrl.replace(/&amp;/g, '&');
          const verified = await tryFetchMediaBytes(cleanImg, { 'User-Agent': BROWSER_UA }, 3000);
          if (verified) return { kind: 'photo' as const, url: cleanImg, bytes: verified, headers: { 'User-Agent': BROWSER_UA } };
        }
        traceMiss(`ig:mirror:${host}`,
          vidUrl ? 'og:video found but video bytes rejected' :
          imgUrl && igPathKind === 'reel' ? 'cover image only; no video' :
          'HTML has no usable video URL', started, r.status);
        return null;
      }
    }))
  ]);
  if (racedIg.value) return { ok: true, items: [racedIg.value] };

  return { ok: false, items: [], error: '⚠️ تعذّر تحميل منشور إنستغرام — تأكد أن الحساب عام والرابط صحيح.' };
}

/** ▶️ تحميل فيديو من يوتيوب (عادي أو Shorts) عبر 5 محركات سحابية مستقلة غير مقيدة بالـ IP + فحص كامل للبايتات */
async function downloadYouTube(url: string): Promise<SocialDownloadResult> {
  const vid = extractYoutubeVideoId(url);
  if (!vid) {
    return { ok: false, items: [], error: '⚠️ تأكد من إرسال رابط يوتيوب أو Shorts صحيح.' };
  }

  // الطبقة 1: العملاء الأصليون (ANDROID_TESTSUITE / TVHTML5 / IOS) — الطريق الرسمي:
  // أسرع وأخف من أي وسيط، ويفشل خلال ثانية أو ثانيتين إذا حجب يوتيوب عنوان الـ Worker.
  const native = await extractViaYouTubeNative(vid, 'video');
  if (native?.bytes) {
    return {
      ok: true,
      videoId: vid,
      items: [
        {
          kind: 'video',
          url: native.url,
          bytes: native.bytes,
          headers: { 'User-Agent': native.ua }
        }
      ]
    };
  }

  // الطبقة 2: وسيطان سحابيان مستقلان — يُجرّبان سوية لأن أحدهما قد يكون معطلاً،
  // ولا معنى لانتظار ميت قبل تجربة الحي.
  type CloudItem = Awaited<ReturnType<typeof extractViaSavetubeCloud>>;
  const racedCloud = await raceProviders<NonNullable<CloudItem>>([
    { name: 'savetube', run: async () => (await extractViaSavetubeCloud(vid, 'video')) as NonNullable<CloudItem> },
    { name: 'oceansaver', run: async () => (await extractViaOceanSaverCloud(vid, 'video')) as NonNullable<CloudItem> }
  ]);
  const cloud = racedCloud.value;
  if (cloud && (cloud.bytes || cloud.oversized)) {
    return {
      ok: true,
      videoId: vid,
      title: cloud.title,
      items: [
        {
          kind: 'video',
          url: cloud.url,
          bytes: cloud.bytes,
          oversized: cloud.oversized,
          sizeMB: cloud.sizeMB,
          quality: cloud.quality,
          headers: { 'User-Agent': BROWSER_UA }
        }
      ]
    };
  }

  // الطبقة 3: البث الممرّر عبر بروكسي Invidious المحلي (&local=true يتجاوز قفل ip= الخاص بـ googlevideo تماماً!)
  // From the official iv-org/documentation instance list (they must score 90%+
  // uptime to be listed), freshest first.
  const invLocalHosts = [
    'https://inv.nadeko.net',
    'https://invidious.nerdvpn.de',
    'https://invidious.tiekoetter.com',
    'https://yt.chocolatemoo53.com'
  ];
  // The instances mirror the same stream, so they run together and the first good one wins.
  const racedInvidious = await raceProviders<DownloadedMediaItem>(
    invLocalHosts.map(host => ({
      name: host,
      run: async () => {
        const proxiedUrl = `${host}/latest_version?id=${encodeURIComponent(vid)}&itag=18&local=true`;
        const probed = await probeMediaStreamOrBytes(proxiedUrl, { 'User-Agent': BROWSER_UA }, 10_000);
        if (!(probed?.bytes || probed?.oversized)) return null;
        return {
          kind: 'video' as const,
          url: probed.directUrl,
          bytes: probed.bytes,
          oversized: probed.oversized,
          sizeMB: probed.sizeMB,
          headers: { 'User-Agent': BROWSER_UA }
        };
      }
    }))
  );
  if (racedInvidious.value) return { ok: true, videoId: vid, items: [racedInvidious.value] };

  // الطبقة 5: عقد Cobalt السحابية كخط دفاع خامس مع دعم الأحجام الأكبر من 50MB
  // Community instances tracked by cobalt.directory (they are tested for API
  // support before being listed). Dead ones get parked by the health registry.
  const cobaltNodes = [
    'https://subito-c.meowing.de',
    'https://nuko-c.meowing.de',
    'https://cobalt-api.clxxped.lol',
    'https://nachos.imput.net',
    'https://sunny.imput.net',
    'https://cobalt-api.kwiatekmiki.com'
  ];
  const racedCobalt = await raceProviders<DownloadedMediaItem>(
    cobaltNodes.map(node => ({
      name: node,
      run: async () => {
        const r = await boundedFetch(node, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': BROWSER_UA
          },
          body: JSON.stringify({
            url: `https://www.youtube.com/watch?v=${vid}`,
            videoQuality: '480',
            filenameStyle: 'basic'
          })
        });
        if (!r.ok) return null;
        const j: any = await r.json();
        // cobalt v10 answers with a status: tunnel (proxied stream), redirect
        // (direct CDN link) or picker (an array of candidates).
        const status = String(j?.status || '');
        const picked =
          status === 'picker'
            ? j?.picker?.find((item: any) => item?.type === 'video') || j?.picker?.[0]
            : null;
        const dlUrl = picked?.url || j?.url;
        if (!dlUrl || !String(dlUrl).startsWith('http')) return null;
        const probed = await probeMediaStreamOrBytes(String(dlUrl), { 'User-Agent': BROWSER_UA }, 10_000);
        if (!(probed?.bytes || probed?.oversized)) return null;
        return {
          kind: 'video' as const,
          url: probed.directUrl,
          bytes: probed.bytes,
          oversized: probed.oversized,
          sizeMB: probed.sizeMB,
          headers: { 'User-Agent': BROWSER_UA }
        };
      }
    }))
  );
  if (racedCobalt.value) return { ok: true, videoId: vid, items: [racedCobalt.value] };

  return { ok: false, items: [], error: '⚠️ تعذّر تحميل الفيديو من يوتيوب — تأكد أن الفيديو عام ثم حاول مجدداً.' };
}

/** استخراج النسخة عالية الدقة (1080p / 720p HD) لزر «🎬 تحميل بدقة عالية HD» حتى لو تجاوزت 50MB */
async function extractHighDefinitionAttempt(videoId: string): Promise<SocialDownloadResult> {
  const savetubeHd = await extractViaSavetubeCloud(videoId, 'video', ['1080', '720', '480']);
  if (savetubeHd?.bytes || savetubeHd?.oversized) {
    return {
      ok: true,
      videoId,
      title: savetubeHd.title,
      items: [
        {
          kind: 'video',
          url: savetubeHd.url,
          bytes: savetubeHd.bytes,
          oversized: savetubeHd.oversized,
          sizeMB: savetubeHd.sizeMB,
          quality: savetubeHd.quality || 'HD',
          headers: { 'User-Agent': BROWSER_UA }
        }
      ]
    };
  }

  const oceanHd =
    (await extractViaOceanSaverCloud(videoId, 'video', '1080')) ||
    (await extractViaOceanSaverCloud(videoId, 'video', '720'));
  if (oceanHd?.bytes || oceanHd?.oversized) {
    return {
      ok: true,
      videoId,
      title: oceanHd.title,
      items: [
        {
          kind: 'video',
          url: oceanHd.url,
          bytes: oceanHd.bytes,
          oversized: oceanHd.oversized,
          sizeMB: oceanHd.sizeMB,
          quality: oceanHd.quality || 'HD',
          headers: { 'User-Agent': BROWSER_UA }
        }
      ]
    };
  }

  return {
    ok: false,
    items: [],
    error: '⚠️ تعذّر استخراج النسخة عالية الدقة (HD) لهذا الفيديو حالياً — حاول مجدداً بعد لحظات.'
  };
}

/**
 * HD is the least reliable path (both cloud transcoders cap at 720/1080 and one
 * of them is usually down), so it gets the same hard budget as a normal download.
 */
export async function extractYouTubeHighDefinition(videoId: string): Promise<SocialDownloadResult> {
  const started = Date.now();
  try {
    const result = await withTimeout(() => extractHighDefinitionAttempt(videoId), MEDIA_TOTAL_BUDGET_MS, 'yt:hd');
    if (result.ok) return result;
    const summary = summarizeFailures(attemptsSince(started), 'يوتيوب HD');
    return { ...result, error: summary.serviceDown ? summary.text : result.error || summary.text };
  } catch (error: any) {
    const summary = summarizeFailures(attemptsSince(started), 'يوتيوب HD');
    return {
      ok: false,
      items: [],
      error:
        error?.code === 'timeout'
          ? '⚠️ النسخة عالية الدقة تأخذ وقت طويل هالوقت — جرّب زر HD مرة ثانية أو نزّل النسخة العادية.'
          : summary.text
    };
  }
}

/** Same post reached through different tracking links must share one cache slot. */
function cacheKeyFor(platform: SocialPlatform, rawUrl: string): string {
  // YouTube watch URLs share the same /watch path: the video ID, including its
  // case, is essential or the next request can receive somebody else's video.
  if (platform === 'yt') {
    const videoId = extractYoutubeVideoId(rawUrl);
    if (videoId) return `yt:${videoId}`;
  }
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    return `${platform}:${host}${path}`;
  } catch {
    return `${platform}:${String(rawUrl).trim().toLowerCase()}`;
  }
}

/**
 * Rebuilds a cached post: the media links are reused, but the bytes are fetched
 * again (the caller empties them after sending), so nothing stale is delivered.
 */
async function reviveCachedResult(
  entry: { title?: string; videoId?: string; items: Array<Omit<DownloadedMediaItem, 'bytes'>> }
): Promise<SocialDownloadResult | null> {
  const items: DownloadedMediaItem[] = [];
  for (const item of entry.items) {
    if (item.oversized) {
      items.push({ ...item });
      continue;
    }
    const bytes = await tryFetchMediaBytes(item.url, item.headers, 3_000);
    if (!bytes) return null;
    items.push({ ...item, bytes });
  }
  return items.length ? { ok: true, items, title: entry.title, videoId: entry.videoId } : null;
}

/** Runs one platform's downloader; kept separate so the budget wrapper stays tiny. */
function runPlatformDownload(platform: SocialPlatform, url: string): Promise<SocialDownloadResult> {
  switch (platform) {
    case 'tt':
      return downloadTikTok(url);
    case 'pin':
      return downloadPinterest(url);
    case 'ig':
      return downloadInstagram(url);
    case 'yt':
      return downloadYouTube(url);
  }
}

/** Attempts made since `since`, so a failure can explain itself. */
function attemptsSince(since: number): ProviderAttempt[] {
  return providerHealth
    .snapshot()
    .filter(entry => entry.lastFailureAt >= since || entry.lastSuccessAt >= since)
    .map(entry => ({
      provider: entry.provider,
      ok: entry.lastSuccessAt >= entry.lastFailureAt,
      ms: 0,
      at: Math.max(entry.lastSuccessAt, entry.lastFailureAt),
      reason: entry.lastReason
    }));
}

/** How long the platform's own throttle still runs, so the message can say it. */
function cooldownFor(platform: SocialPlatform): number {
  return platform === 'tt' ? tiktokCooldownRemainingMs() : platform === 'ig' ? instagramCooldownRemainingMs() : 0;
}

function plainPlatformLabel(platform: SocialPlatform): string {
  return socialPlatformLabel(platform).replace(/^[^\p{L}]+/u, '').trim();
}

/**
 * Downloads one public post, with a hard time budget: the mirrors are third-party
 * services, so a dead one must never hang the bot or be blamed on the user's link.
 */
export async function downloadFromPlatform(platform: SocialPlatform, rawInput: string): Promise<SocialDownloadResult> {
  const extracted = extractFirstUrl(rawInput);
  if (!extracted) {
    return { ok: false, items: [], error: '⚠️ يرجى إرسال رابط صحيح يبدأ بـ https://' };
  }
  const label = plainPlatformLabel(platform);
  const started = Date.now();

  // Repeating the same link is the normal case (a retry tap, a friend asking for
  // the same video): serve it from memory and never touch TikTok's quota again.
  const cacheKey = cacheKeyFor(platform, extracted);
  const cached = cacheGet(cacheKey);
  if (cached) {
    const revived = await reviveCachedResult(cached).catch(() => null);
    if (revived) return revived;
    cacheDelete(cacheKey);
  }

  let result: SocialDownloadResult;
  let timedOut = false;
  try {
    result = await withTimeout(() => runPlatformDownload(platform, extracted), MEDIA_TOTAL_BUDGET_MS, `download:${platform}`);
  } catch (error: any) {
    timedOut = error?.code === 'timeout';
    const attempts = attemptsSince(started);
    const summary = summarizeFailures(attempts, label, { waitMs: cooldownFor(platform) });
    return {
      ok: false,
      items: [],
      error: timedOut
        ? `⚠️ خدمة التحميل من ${label} بطيئة جداً هالوقت — جرّب مرة ثانية أو منصة ثانية.`
        : summary.text,
      diagnostics: {
        serviceDown: timedOut || summary.serviceDown,
        providers: summary.providers,
        kinds: summary.kinds,
        elapsedMs: Date.now() - started,
        timedOut,
        trace: traceSnapshotSince(started)
      }
    };
  }
  if (result.ok) {
    cacheSet(cacheKey, {
      title: result.title,
      videoId: result.videoId,
      items: result.items.map(({ bytes: _bytes, ...rest }) => rest)
    });
    return result;
  }

  // A plain "make sure it is public" hides a blocked origin or broken mirrors.
  const attempts = attemptsSince(started);
  const summary = summarizeFailures(attempts, label, { waitMs: cooldownFor(platform) });
  const trace = traceSnapshotSince(started);
  const instagramBlocked = platform === 'ig' && (instagramCooldownRemainingMs() > 0 || trace.some(entry =>
    !entry.ok && /(^|\.)instagram\.com$/.test(entry.provider) && (entry.status === 403 || entry.status === 429)));
  const instagramStatuses = [...new Set(trace.filter(entry =>
    !entry.ok && /(^|\.)instagram\.com$/.test(entry.provider) && (entry.status === 403 || entry.status === 429))
    .map(entry => entry.status))];
  const instagramError = instagramBlocked
    ? `⚠️ إنستغرام رفض أو حدّد طلبات التحميل هسه (${instagramStatuses.length ? `HTTP ${instagramStatuses.join('/')}` : 'تقييد 429 مستمر من محاولة سابقة'})، والمصادر البديلة ما وفّرت ملف صالح. ما نكدر نجزم إن حساب المنشور خاص أو الرابط غلط. جرّب بعدين.`
    : undefined;
  return {
    ...result,
    error: instagramError || (summary.serviceDown ? summary.text : result.error || summary.text),
    diagnostics: {
      serviceDown: instagramBlocked || summary.serviceDown,
      providers: summary.providers,
      kinds: summary.kinds,
      elapsedMs: Date.now() - started,
      timedOut,
      trace: traceSnapshotSince(started)
    }
  };
}

/** One download together with the exact list of hosts it talked to (owner tools). */
export async function diagnoseDownload(platform: SocialPlatform, rawInput: string) {
  const started = Date.now();
  const result = await downloadFromPlatform(platform, rawInput);
  return {
    result,
    elapsedMs: Date.now() - started,
    build: MEDIA_ENGINE_BUILD,
    // Only this run's calls: the buffer is shared by every request in the worker.
    trace: traceSnapshotSince(started)
  };
}

/** Guesses the platform of a pasted link so /dltest can be a one-argument command. */
export function detectPlatformFromUrl(raw: string): SocialPlatform | null {
  const text = String(raw || '').toLowerCase();
  if (/tiktok\.com/.test(text)) return 'tt';
  if (/instagram\.com|instagr\.am/.test(text)) return 'ig';
  if (/pinterest\.|pin\.it/.test(text)) return 'pin';
  if (/youtube\.com|youtu\.be/.test(text)) return 'yt';
  return null;
}

/** Empties the short-lived post memory (used by the diagnostics script). */
export function clearMediaCache(): void {
  cacheClear();
}

/** Health of every mirror the downloaders touched (for /dlstatus and diagnostics). */
export function mediaProviderReport(now = Date.now()) {
  return providerHealth.snapshot(now).map(entry => ({
    ...entry,
    status: entry.coolingDown ? 'متعطلة مؤقتاً' : entry.consecutiveFailures > 0 ? 'متذبذبة' : entry.ok > 0 ? 'شغّالة' : 'ما مستخدمة'
  }));
}

/** Resets mirror health; used by tests and by /dlstatus reset. */
export function resetMediaProviders(): void {
  providerHealth.reset();
  resetTikTokCooldown();
  instagramParkedUntil = 0;
}

export {
  MEDIA_ENGINE_BUILD,
  MEDIA_PROBE_TIMEOUT_MS,
  MEDIA_STEP_TIMEOUT_MS,
  MEDIA_STREAM_TIMEOUT_MS,
  MEDIA_TOTAL_BUDGET_MS
};
