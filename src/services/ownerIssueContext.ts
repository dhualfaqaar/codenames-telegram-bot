// Only fixed labels and status codes reach the owner; never include message text,
// callback payloads, URLs, stack traces or provider response bodies.
const games: Record<string, string> = {
  chess: 'شطرنج', uno: 'أونو', gartic: 'رسم', poker: 'بوكر',
  sudoku: 'سودوكو', codenames: 'كودنيمز', amongus: 'أمونغ أس',
  quiz: 'أسئلة', 'who-knows': 'من يعرفني', drawing: 'رسم',
  rps: 'حجرة ورقة مقص', mafia: 'مافيا', wordle: 'ووردل',
  gq: 'أسئلة جماعية', wkj: 'من يعرفني', au: 'أمونغ أس',
  cn: 'كودنيمز', arx: 'لعبة جماعية'
};

export function ownerIssueContext(update: any): string {
  const text = String(update?.message?.text || update?.channel_post?.text || '').trim().toLowerCase();
  const callback = String(update?.callback_query?.data || '').toLowerCase();
  if (/^(yts:|\/?(?:يوت|yout)(?:\s|:|$))/.test(callback || text)) return 'بحث/إرسال أغنية يوت';
  if (/^(dl|social|svc:dl)/.test(callback) || /^(?:\/)?(?:تحميل|download)(?:\s|$)/.test(text)) return 'تحميل ميديا';
  for (const [key, name] of Object.entries(games)) {
    // Short game IDs only match a namespace, not random button tokens.
    if (callback === key || callback.startsWith(`${key}:`) || callback.startsWith(`${key}j:`) ||
        callback.startsWith(`hub:g:${key}`) || callback.startsWith(`hub:bot:${key}`) ||
        (text.startsWith('/') && (text.slice(1) === key || text.slice(1).startsWith(`${key} `)))) return `لعبة ${name}`;
  }
  if (callback.startsWith('rpsb:')) return 'لعبة حجرة ورقة مقص';
  if (callback.startsWith('wn:')) return 'لعبة من يعرفني';
  if (callback.startsWith('wh:') || text.startsWith('/whisper')) return 'همسات';
  return callback ? 'زر داخل البوت (اللعبة غير معروفة)' : text ? 'رسالة/أمر (القسم غير معروف)' : 'تحديث تيليگرام (القسم غير معروف)';
}

export function ownerIssueReason(error: unknown): string {
  const name = error && typeof error === 'object' ? String((error as any).name || '') : '';
  const message = error && typeof error === 'object' ? String((error as any).message || '') : '';
  if (/timeout|abort/i.test(name + message)) return 'انتهت مهلة العملية';
  const status = message.match(/\b(?:HTTP\s*|status\s*[:=]?\s*)([45]\d\d)\b/i);
  if (status) return `الخدمة رجعت HTTP ${status[1]}`;
  if (/quota|limit/i.test(message)) return 'تجاوز حد الخدمة';
  if (/fetch|network/i.test(name + message)) return 'خطأ شبكة';
  return `خطأ أثناء التنفيذ (${/^[A-Za-z]{1,40}Error$/.test(name) ? name : 'غير مصنّف'})`;
}

export function socialIssueReason(trace: Array<{ status?: number; reason?: string; ok?: boolean }> = []): string {
  const failures = trace.filter(item => !item.ok);
  const codes = [...new Set(failures.map(item => item.status).filter((n): n is number => typeof n === 'number' && n >= 400))];
  return codes.length ? `المصادر ردّت HTTP ${codes.slice(0, 5).join(' / ')}` :
    failures.some(item => /timeout/i.test(item.reason || '')) ? 'انتهت مهلة مزوّد التحميل' :
    'ما توفّر ملف صالح للإرسال؛ ما نكدر نجزم إن الرابط خطأ';
}
