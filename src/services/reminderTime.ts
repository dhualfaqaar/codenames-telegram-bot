/** Time zone conversion without depending on the server's local time zone. */
export function validTimeZone(zone: string): boolean {
  if (zone.length > 100) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: zone }).format(); return true; } catch { return false; }
}
export function zonedParts(at: number, zone: string) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const parts = Object.fromEntries(f.formatToParts(at).filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: parts.minute };
}
/** Reject nonexistent local times at DST boundaries; ambiguous times resolve to one valid occurrence. */
export function localToUtc(p: { year: number; month: number; day: number; hour: number; minute: number }, zone: string): number | null {
  const target = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const sanity = new Date(target);
  if (sanity.getUTCFullYear() !== p.year || sanity.getUTCMonth() + 1 !== p.month || sanity.getUTCDate() !== p.day || p.hour > 23 || p.minute > 59 || p.hour < 0 || p.minute < 0) return null;
  let guess = target;
  for (let i = 0; i < 5; i++) {
    const actual = zonedParts(guess, zone);
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);
    const next = guess + target - actualAsUtc;
    if (next === guess) break;
    guess = next;
  }
  const actual = zonedParts(guess, zone);
  return Object.keys(p).every(k => actual[k as keyof typeof actual] === p[k as keyof typeof p]) ? guess : null;
}
export function parseReminderDate(text: string, zone: string): number | null {
  const digits = text.replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 0x6f0));
  const m = digits.trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s+(\d{1,2}):(\d{2})$/);
  return m ? localToUtc({ year: +m[1], month: +m[2], day: +m[3], hour: +m[4], minute: +m[5] }, zone) : null;
}
export function formatReminderDate(at: number, zone: string): string {
  const p = zonedParts(at, zone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)} (${zone})`;
}
/** Next chosen local weekday and clock time. Skip nonexistent DST local times. */
export function nextReminderOccurrence(after: number, zone: string, hour: number, minute: number, days: number[]): number | null {
  const p = zonedParts(after, zone);
  const day = Date.UTC(p.year, p.month - 1, p.day);
  for (let i = 0; i <= 14; i++) {
    const d = new Date(day + i * 86400000);
    if (!days.includes(d.getUTCDay())) continue;
    const value = localToUtc({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour, minute }, zone);
    if (value !== null && value > after) return value;
  }
  return null;
}
