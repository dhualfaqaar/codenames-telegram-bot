import { nextReminderOccurrence, validTimeZone, zonedParts } from './reminderTime';

/** Server-owned study clocks. No client-supplied user ID or elapsed time is trusted. */
export interface StudyStore { get<T = unknown>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void>; }
export interface StudyIdentity { id: string; name: string; }
export interface StudySession {
  phase: 'study' | 'break' | 'finished'; paused: boolean; phaseEnd: number;
  accountedAt: number; remainingMs: number; studyMs: number; breakMs: number;
  completed: number; count: number; subject: string; goal: string;
}
interface StudyTask { id: string; text: string; done: boolean; }
interface StudyUser {
  id: string; zone: string; roomId?: string; session?: StudySession;
  totalMs: number; days: Record<string, number>; subjects: Record<string, number>; tasks: StudyTask[]; notes?: string;
}
interface StudyPlayer { id: string; name: string; seat: number; mood: string; preview?: StudySession; }
interface StudyRoom { id: string; hostId: string; name: string; players: StudyPlayer[]; blocked: string[]; chatOpen: boolean; messages: Array<{ name: string; text: string; at: number }>; createdAt: number; }
const USER_KEY = (id: string) => `study:user:${id}`;
const ROOM_KEY = (id: string) => `study:room:${id}`;
const DAYS = [0, 1, 2, 3, 4, 5, 6];
const MOODS = ['🙂','😄','😴','😤','😎','🥰','😌','🤓','😔','🔥','💪','☕'];
const clean = (x: unknown, n: number) => String(x || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
function idCode(length = 12): string { const bytes = new Uint8Array(length); crypto.getRandomValues(bytes); const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; return [...bytes].map(x => alphabet[x % alphabet.length]).join(''); }
function dayKey(at: number, zone: string): string { const p = zonedParts(at, zone); return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`; }
function blank(id: string): StudyUser { return { id, zone: 'Asia/Baghdad', totalMs: 0, days: {}, subjects: {}, tasks: [] }; }

/** Split actual study time at local midnight; periods are server-generated, never provided by the browser. */
function addTime(user: StudyUser, start: number, end: number, subject: string) {
  if (end <= start) return;
  user.totalMs += end - start;
  user.subjects[subject] = (user.subjects[subject] || 0) + end - start;
  let t = start;
  while (t < end) {
    const midnight = nextReminderOccurrence(t, user.zone, 0, 0, DAYS) || end;
    const until = Math.min(end, Math.max(t + 1, midnight));
    const key = dayKey(t, user.zone); user.days[key] = (user.days[key] || 0) + until - t; t = until;
  }
}
/** Advance through study/break cycles and count study periods even after a disconnect/restart. */
export function advanceStudy(user: StudyUser, now: number): void {
  const s = user.session;
  if (!s || s.paused || s.phase === 'finished') return;
  while (true) {
    const end = Math.min(now, s.phaseEnd);
    if (s.phase === 'study' && end > s.accountedAt) addTime(user, s.accountedAt, end, s.subject);
    s.accountedAt = end;
    if (now < s.phaseEnd) break;
    if (s.phase === 'study') {
      s.completed++;
      if (s.completed >= s.count) { s.phase = 'finished'; s.remainingMs = 0; break; }
      if (s.breakMs > 0) { s.phase = 'break'; s.phaseEnd += s.breakMs; }
      else { s.phase = 'study'; s.phaseEnd += s.studyMs; }
    } else { s.phase = 'study'; s.phaseEnd += s.studyMs; }
  }
}
function viewSession(session: StudySession | undefined, zone: string, now: number): StudySession | undefined {
  if (!session) return undefined;
  const temp = blank('preview'); temp.zone = zone; temp.session = structuredClone(session); advanceStudy(temp, now); return temp.session;
}

/** Every operation is serialized, so seat selection and accumulated intervals cannot race. */
export class StudyRooms {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private store: StudyStore, private now: () => number = Date.now) {}
  handle(identity: StudyIdentity, method: string, body: any = {}): Promise<{ status: number; data: any }> {
    const work = this.queue.then(() => this.run(identity, method, body));
    this.queue = work.catch(() => {}); return work;
  }
  private async run(identity: StudyIdentity, method: string, body: any): Promise<{ status: number; data: any }> {
    const fail = (status: number, error: string) => ({ status, data: { error } });
    const uid = String(identity.id || '');
    if (!/^\d{1,16}$/.test(uid)) return fail(401, 'افتح الصفحة من البوت بالخاص.');
    const now = this.now();
    const original = await this.store.get<StudyUser>(USER_KEY(uid));
    const user = original ? structuredClone(original) : blank(uid);
    advanceStudy(user, now);
    const action = method === 'GET' ? 'snapshot' : clean(body.action, 30);
    const roomId = clean(body.roomId || user.roomId, 12).toUpperCase();
    let room = /^[A-Z0-9]{12}$/.test(roomId) ? await this.store.get<StudyRoom>(ROOM_KEY(roomId)) : undefined;
    const own = room?.players.find(p => p.id === uid);
    const name = clean(identity.name, 40) || 'طالب';
    const saveUser = () => this.store.put(USER_KEY(uid), user);
    const updatePreview = async () => {
      if (!user.roomId) return;
      const r = user.roomId === room?.id ? room : await this.store.get<StudyRoom>(ROOM_KEY(user.roomId));
      const player = r?.players.find(p => p.id === uid);
      if (r && player) { player.preview = user.session ? structuredClone(user.session) : undefined; await this.store.put(ROOM_KEY(r.id), r); }
    };
    const roomView = (r?: StudyRoom) => !r || !r.players.some(p => p.id === uid) ? null : ({
      id: r.id, name: r.name, hostId: r.hostId, isHost: r.hostId === uid, chatOpen: r.chatOpen,
      messages: r.messages, players: r.players.map(p => ({ id: p.id, name: p.name, seat: p.seat, mood: p.mood, session: (() => { const session = viewSession(p.preview, 'Asia/Baghdad', now); return session ? { phase: session.phase, paused: session.paused, phaseEnd: session.phaseEnd } : null; })() }))
    });
    if (action === 'snapshot') {
      // Read-only snapshots compute virtual progress; no writes are needed on polling.
      if (user.roomId && room?.id !== user.roomId) room = await this.store.get<StudyRoom>(ROOM_KEY(user.roomId));
      const todayParts = zonedParts(now, user.zone); const previousDay = new Date(Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day) - 86400000);
      const previous = `${previousDay.getUTCFullYear()}-${String(previousDay.getUTCMonth() + 1).padStart(2,'0')}-${String(previousDay.getUTCDate()).padStart(2,'0')}`;
      return { status: 200, data: { now, user: { id: uid, name, zone: user.zone, session: user.session || null, tasks: user.tasks, notes: user.notes || '', totalMs: user.totalMs, todayMs: user.days[dayKey(now, user.zone)] || 0, yesterdayMs: user.days[previous] || 0, subjects: user.subjects }, room: roomView(room) } };
    }
    if (method !== 'POST') return fail(405, 'طلب غير صالح.');
    if (action === 'create') {
      const code = idCode();
      if (await this.store.get(ROOM_KEY(code))) return fail(409, 'تعذر إنشاء رمز الغرفة، حاول مرة ثانية.');
      if (user.roomId) {
        const old = await this.store.get<StudyRoom>(ROOM_KEY(user.roomId));
        if (old) { old.players = old.players.filter(p => p.id !== uid); if (old.hostId === uid && old.players.length) old.hostId = old.players[0].id; await this.store.put(ROOM_KEY(old.id), old); }
      }
      room = { id: code, hostId: uid, name: clean(body.name, 50) || 'صف الدراسة', players: [{ id: uid, name, seat: 0, mood: '🙂', preview: user.session }], blocked: [], chatOpen: true, messages: [], createdAt: now };
      user.roomId = code; await this.store.put(ROOM_KEY(code), room); await saveUser();
      return { status: 200, data: { room: roomView(room) } };
    }
    if (action === 'join') {
      if (!room) return fail(404, 'الغرفة غير موجودة.');
      if (room.blocked.includes(uid)) return fail(403, 'صاحب الغرفة منع دخولك.');
      let player = room.players.find(p => p.id === uid);
      if (!player && room.players.length >= 12) return fail(409, 'الصف ممتلئ.');
      if (user.roomId && user.roomId !== room.id) {
        const old = await this.store.get<StudyRoom>(ROOM_KEY(user.roomId));
        if (old) { old.players = old.players.filter(p => p.id !== uid); if (old.hostId === uid && old.players.length) old.hostId = old.players[0].id; await this.store.put(ROOM_KEY(old.id), old); }
      }
      if (!player) { const used = new Set(room.players.map(p => p.seat)); const seat = Array.from({length:12}, (_,i) => i).find(i => !used.has(i)); player = {id:uid,name,seat:seat!,mood:'🙂'}; room.players.push(player); }
      player.name = name; player.preview = user.session; user.roomId = room.id;
      await this.store.put(ROOM_KEY(room.id), room); await saveUser(); return { status: 200, data: { room: roomView(room) } };
    }
    if (action === 'start') {
      if (user.session && user.session.phase !== 'finished') return fail(409, 'عندك جلسة شغالة. انهيها أولاً.');
      const minutes = Number(body.minutes), breaks = Number(body.breakMinutes), count = Number(body.count);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180 || !Number.isInteger(breaks) || breaks < 0 || breaks > 60 || !Number.isInteger(count) || count < 1 || count > 12) return fail(400, 'اختار دراسة ١–١٨٠ دقيقة، استراحة ٠–٦٠ وعدد جلسات ١–١٢.');
      const subject = clean(body.subject, 40) || 'دراسة عامة'; const goal = clean(body.goal, 160);
      if (['__proto__','constructor','prototype'].includes(subject) || (!Object.hasOwn(user.subjects, subject) && Object.keys(user.subjects).length >= 100)) return fail(400, 'اسم المادة غير صالح أو وصلت حد المواد.');
      user.session = { phase:'study', paused:false, phaseEnd:now + minutes * 60000, accountedAt:now, remainingMs:0, studyMs:minutes * 60000, breakMs:breaks * 60000, completed:0, count, subject, goal };
      await saveUser(); await updatePreview(); return { status:200, data:{ ok:true } };
    }
    if (action === 'pause' || action === 'resume' || action === 'finish') {
      const s = user.session; if (!s || s.phase === 'finished') return fail(409, 'ما عندك جلسة فعالة.');
      if (action === 'pause') { if (s.paused) return fail(409, 'الجلسة متوقفة بالفعل.'); s.remainingMs = Math.max(0, s.phaseEnd - now); s.paused = true; }
      if (action === 'resume') { if (!s.paused) return fail(409, 'الجلسة شغالة بالفعل.'); s.phaseEnd = now + s.remainingMs; s.accountedAt = now; s.paused = false; }
      if (action === 'finish') { s.phase = 'finished'; s.paused = false; s.remainingMs = 0; }
      await saveUser(); await updatePreview(); return { status:200, data:{ok:true} };
    }
    if (action === 'zone') {
      const zone = clean(body.zone, 100); if (!validTimeZone(zone)) return fail(400, 'المنطقة الزمنية غير صالحة.');
      user.zone = zone; await saveUser(); return {status:200,data:{ok:true}};
    }
    if (action === 'notesSave') {
      if (typeof body.text !== 'string' || body.text.length > 4000) return fail(400, 'الملاحظات لازم تكون نص لحد ٤٠٠٠ حرف.');
      user.notes = body.text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '');
      await saveUser(); return {status:200,data:{ok:true}};
    }
    if (action === 'taskAdd') {
      const text = clean(body.text, 180); if (!text) return fail(400, 'اكتب المهمة أولاً.'); if (user.tasks.length >= 40) return fail(409, 'الحد ٤٠ مهمة.');
      user.tasks.push({ id:idCode(10),text,done:false }); await saveUser(); return {status:200,data:{ok:true}};
    }
    if (action === 'taskToggle' || action === 'taskDelete') {
      const index = user.tasks.findIndex(t => t.id === body.id); if (index < 0) return fail(404, 'المهمة غير موجودة.');
      if (action === 'taskDelete') user.tasks.splice(index, 1); else user.tasks[index].done = !user.tasks[index].done;
      await saveUser(); return {status:200,data:{ok:true}};
    }
    if (!room || !own || user.roomId !== room.id) return fail(403, 'لازم تنضم للغرفة أولاً.');
    if (action === 'seat') {
      const seat = Number(body.seat); if (!Number.isInteger(seat) || seat < 0 || seat >= 12) return fail(400, 'المكان غير صالح.');
      if (room.players.some(p => p.id !== uid && p.seat === seat)) return fail(409, 'هاي الرحلة محجوزة.'); own.seat = seat;
    } else if (action === 'mood') {
      if (!MOODS.includes(String(body.mood))) return fail(400, 'الحالة غير صالحة.'); own.mood = String(body.mood);
    } else if (action === 'chat') {
      const text = clean(body.text, 300); if (!room.chatOpen) return fail(403, 'المحادثة مقفولة.'); if (!text) return fail(400, 'اكتب رسالة.');
      room.messages.push({name,text,at:now}); room.messages = room.messages.slice(-50);
    } else if (action === 'chatToggle') {
      if (room.hostId !== uid) return fail(403, 'فقط صاحب الغرفة.'); room.chatOpen = !room.chatOpen;
    } else if (action === 'kick') {
      if (room.hostId !== uid) return fail(403, 'فقط صاحب الغرفة.'); const target = String(body.userId || ''); if (target === uid || !room.players.some(p => p.id === target)) return fail(400, 'العضو غير موجود.');
      room.players = room.players.filter(p => p.id !== target); if (!room.blocked.includes(target)) room.blocked.push(target);
    } else if (action === 'leave') {
      room.players = room.players.filter(p => p.id !== uid); user.roomId = undefined;
      if (room.hostId === uid && room.players.length) room.hostId = room.players[0].id;
      await saveUser();
    } else return fail(400, 'الطلب غير معروف.');
    await this.store.put(ROOM_KEY(room.id), room);
    return { status:200, data:{ok:true,room:roomView(room)} };
  }
}
