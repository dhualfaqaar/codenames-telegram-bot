import { telegramDisplayName, telegramUserLink } from './telegramUserHtml';

// نسب ألعاب القياس عشوائية وليست نتائج حقيقية.
export const MEASUREMENT_GAMES = {
  kiss: 'قياس القبلة',
  longing: 'قياس الاشتياق',
  love: 'قياس الحب',
  friendship: 'قياس الصداقة',
  understanding: 'قياس التفاهم',
  trust: 'قياس الثقة',
  loyalty: 'قياس الوفاء',
  luck: 'قياس الحظ',
  patience: 'قياس الصبر',
  intelligence: 'قياس الذكاء',
  average: 'قياس معدل السادس',
  arabic: 'قياس العربي',
  english: 'قياس الإنكليزي',
  biology: 'قياس الأحياء',
  chemistry: 'قياس الكيمياء',
  physics: 'قياس الفيزياء',
  islamic: 'قياس الإسلامية',
  maths: 'قياس الرياضيات',
  generosity: 'قياس الكرم',
  messiness: 'قياس الوصخ',
  cunning: 'قياس اللواتة',
  cleanliness: 'قياس النظافة',
  helpfulness: 'قياس الفزعة',
  jealousy: 'قياس الغيرة',
  stubbornness: 'قياس العناد',
  curiosity: 'قياس الفضول',
  temper: 'قياس العصبية',
  study_delay: 'قياس التسخيت',
  drama: 'قياس الدراما',
  romance: 'قياس الرومانسية',
  honesty: 'قياس الصراحة',
  lying: 'قياس الچذب',
  attraction: 'قياس قوة الجذب',
  shyness: 'قياس الخجل',
  beauty: 'قياس الجمال',
  arrogance: 'قياس التكبر',
  fahawa: 'قياس الفهاوة',
  sourness: 'قياس الحموضة',
  dignity: 'قياس الكرامة'
} as const;

export type MeasurementKind = keyof typeof MEASUREMENT_GAMES;
export function isMeasurementKind(value: string): value is MeasurementKind {
  return Object.prototype.hasOwnProperty.call(MEASUREMENT_GAMES, value);
}

export const MEASUREMENT_GRID_SIZE = 36;
export const MEASUREMENT_META: Record<MeasurementKind, { emoji: string; label: string; mode: 'shared' | 'individual' }> = {
  kiss: { emoji: '💋', label: 'القبلة', mode: 'shared' },
  longing: { emoji: '💌', label: 'الاشتياق', mode: 'shared' },
  love: { emoji: '❤️', label: 'الحب', mode: 'shared' },
  friendship: { emoji: '🤝', label: 'الصداقة', mode: 'shared' },
  understanding: { emoji: '🫶', label: 'التفاهم', mode: 'shared' },
  trust: { emoji: '🔐', label: 'الثقة', mode: 'shared' },
  loyalty: { emoji: '🛡️', label: 'الوفاء', mode: 'individual' },
  luck: { emoji: '🍀', label: 'الحظ', mode: 'individual' },
  patience: { emoji: '⏳', label: 'الصبر', mode: 'individual' },
  intelligence: { emoji: '🧠', label: 'الذكاء', mode: 'individual' },
  average: { emoji: '💯', label: 'معدل السادس', mode: 'individual' },
  arabic: { emoji: '📚', label: 'العربي', mode: 'individual' },
  english: { emoji: '🔤', label: 'الإنكليزي', mode: 'individual' },
  biology: { emoji: '🧬', label: 'الأحياء', mode: 'individual' },
  chemistry: { emoji: '🧪', label: 'الكيمياء', mode: 'individual' },
  physics: { emoji: '⚛️', label: 'الفيزياء', mode: 'individual' },
  islamic: { emoji: '🕌', label: 'الإسلامية', mode: 'individual' },
  maths: { emoji: '📐', label: 'الرياضيات', mode: 'individual' },
  generosity: { emoji: '🎁', label: 'الكرم', mode: 'individual' },
  messiness: { emoji: '🦠', label: 'الوصخ', mode: 'individual' },
  cunning: { emoji: '😏', label: 'اللواتة', mode: 'individual' },
  cleanliness: { emoji: '🫧', label: 'النظافة', mode: 'individual' },
  helpfulness: { emoji: '🤝', label: 'الفزعة', mode: 'individual' },
  jealousy: { emoji: '💚', label: 'الغيرة', mode: 'individual' },
  stubbornness: { emoji: '😤', label: 'العناد', mode: 'individual' },
  curiosity: { emoji: '🔍', label: 'الفضول', mode: 'individual' },
  temper: { emoji: '😠', label: 'العصبية', mode: 'individual' },
  study_delay: { emoji: '📚', label: 'التسخيت', mode: 'individual' },
  drama: { emoji: '🎬', label: 'الدراما', mode: 'individual' },
  romance: { emoji: '🌹', label: 'الرومانسية', mode: 'individual' },
  honesty: { emoji: '🗣️', label: 'الصراحة', mode: 'individual' },
  lying: { emoji: '🤥', label: 'الچذب', mode: 'individual' },
  attraction: { emoji: '🧲', label: 'قوة الجذب', mode: 'shared' },
  shyness: { emoji: '😊', label: 'الخجل', mode: 'individual' },
  beauty: { emoji: '✨', label: 'الجمال', mode: 'individual' },
  arrogance: { emoji: '😎', label: 'التكبر', mode: 'individual' },
  fahawa: { emoji: '😶', label: 'الفهاوة', mode: 'individual' },
  sourness: { emoji: '🍋', label: 'الحموضة', mode: 'individual' },
  dignity: { emoji: '🫡', label: 'الكرامة', mode: 'individual' }
};

export interface MeasurementGame {
  kind: MeasurementKind;
  hostId: string;
  guestId?: string;
  // Names are optional so invitations accepted on the previous version still work.
  hostName?: string;
  guestName?: string;
  status: 'playing' | 'rejected' | 'finished';
  cells: Array<number | null>;
  result?: number[];
  // Chosen once alongside the result; optional for games saved by older versions.
  comments?: string[];
  updatedAt: number;
}

export function measurementKeyboard(game: MeasurementGame): any[][] {
  const rows: any[][] = [];
  // Old active games have 16 cells; keep their existing buttons usable after upgrade.
  const count = Math.min(MEASUREMENT_GRID_SIZE, game.cells.length);
  for (let i = 0; i < count; i += 6) {
    rows.push(game.cells.slice(i, Math.min(i + 6, count)).map((_value, offset) => ({
      text: MEASUREMENT_META[game.kind].emoji,
      callback_data: `measure:pick:${i + offset}`
    })));
  }
  return rows;
}

export function randomMeasurement(): number {
  return Math.floor(Math.random() * 101);
}

// New and old saved games both render safely; missing IDs remain plain text.
export function renderMeasurementInvitation(kind: MeasurementKind, hostId: string, hostName: string): string {
  const meta = MEASUREMENT_META[kind];
  const host = telegramUserLink(hostId, hostName, 'الناشر');
  return `يريد ${host} قياس نسبة ${meta.label} معك\nاضغط زر موافق للبدء ${meta.emoji}`;
}

export function renderMeasurementBoard(game: MeasurementGame): string {
  const meta = MEASUREMENT_META[game.kind];
  const host = telegramUserLink(game.hostId, game.hostName || '', 'الناشر');
  const guest = telegramUserLink(game.guestId, game.guestName || '', 'اللاعب الثاني');
  return `${meta.emoji} ${guest} انت الآن تختبر نسبة ${meta.label} مع ${host}\nاختار اي مربع من اللي جوا لعرض النسبة`;
}

export function renderMeasurementRejection(game: MeasurementGame): string {
  const meta = MEASUREMENT_META[game.kind];
  const host = telegramUserLink(game.hostId, game.hostName || '', 'الناشر');
  const guest = telegramUserLink(game.guestId, game.guestName || '', 'اللاعب الثاني');
  return `${meta.emoji} ${guest} رفض دعوة ${host} لقياس نسبة ${meta.label}`;
}

export function renderMeasurementResult(game: MeasurementGame): string {
  const meta = MEASUREMENT_META[game.kind];
  const host = telegramUserLink(game.hostId, game.hostName || '', 'الناشر');
  const guest = telegramUserLink(game.guestId, game.guestName || '', 'اللاعب الثاني');
  const values = game.result || [];
  const comment = (index: number) => game.comments?.[index] ? `\n${telegramDisplayName(game.comments[index])}` : '';
  if (meta.mode === 'shared') {
    return `${meta.emoji} نسبة ${meta.label} بين ${host} و ${guest}\n<b>${values[0]}%</b>${comment(0)}`;
  }
  // In an Arabic idafa the measured quality is indefinite: «نسبة وفاء علي».
  const individualLabel = meta.label.replace(/^ال/u, '');
  return `${meta.emoji} نسبة ${individualLabel} ${host}\n<b>${values[0]}%</b>${comment(0)}\n\n${meta.emoji} نسبة ${individualLabel} ${guest}\n<b>${values[1]}%</b>${comment(1)}`;
}
