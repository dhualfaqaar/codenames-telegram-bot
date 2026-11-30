// Telegram names and usernames are untrusted text, not markup or URLs.
export function escapeTelegramHtml(value: string): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function telegramDisplayName(value: string, fallback = 'مستخدم'): string {
  const plain = String(value || '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim() || fallback;
  return escapeTelegramHtml(Array.from(plain).slice(0, 100).join(''));
}

export function telegramUserLink(id: string | number | undefined, name: string, fallback = 'مستخدم'): string {
  const label = telegramDisplayName(name, fallback);
  const uid = String(id || '');
  // Old persisted games can lack a valid player ID; never put arbitrary data in an href.
  return /^[1-9]\d{0,19}$/.test(uid) ? `<a href="tg://user?id=${uid}">${label}</a>` : label;
}

export function telegramUsername(username?: string): string {
  return username && /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(username) ? `@${username}` : 'ما متوفر';
}
