// Donem ve ders saatleri. Butun hesaplar cihazin yerel saatiyle yapilir.

/** @typedef {{ start: string, weeks: number }} Term */
/** @typedef {{ id: string, day: number, start: string, end: string }} Slot  day: 1 Pazartesi .. 7 Pazar */
/** @typedef {{ name: string, percent: number, color: number, slots: Slot[] }} Course */
/** @typedef {{ key: string, courseId: string, slotId: string, week: number, startAt: number, endAt: number }} Session */

export const DAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
export const SHORT_DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

export function parseDate(text) {
  const [y, m, d] = text.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function formatDate(date) {
  const two = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Yaz saati gecislerinden etkilenmesin diye milisaniye degil takvim gunu ekler. */
export const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);

export const dayOf = (date) => date.getDay() || 7;

export const mondayOf = (date) => addDays(date, 1 - dayOf(date));

const dayNumber = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;

/** Kacinci hafta; donem baslamadiysa 0 veya eksi, bittiyse weeks'ten buyuk. */
export function weekOf(term, now) {
  return Math.floor((dayNumber(new Date(now)) - dayNumber(mondayOf(parseDate(term.start)))) / 7) + 1;
}

export const weekStart = (term, week) => addDays(mondayOf(parseDate(term.start)), (week - 1) * 7);

/** @returns {Session[]} dersin donem boyunca butun oturumlari, zaman sirasiyla */
export function sessionsOf(courseId, course, term) {
  const first = parseDate(term.start);
  const list = [];
  for (let week = 1; week <= term.weeks; week++) {
    for (const slot of course.slots) {
      const date = addDays(weekStart(term, week), slot.day - 1);
      if (date < first) continue;
      const time = (hm) => {
        const [h, m] = hm.split(":").map(Number);
        return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m).getTime();
      };
      list.push({ key: `${courseId}:${slot.id}:${week}`, courseId, slotId: slot.id, week, startAt: time(slot.start), endAt: time(slot.end) });
    }
  }
  return list.sort((a, b) => a.startAt - b.startAt);
}
