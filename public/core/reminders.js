// Kayitlardan durum ve gonderilecek bildirimlerin listesi.
import { sessionsOf } from "./calendar.js";
import { courseStatus, sessionState } from "./attendance.js";

const MAX_REMINDERS = 500;
const HOUR = 3_600_000;

/** Duz kayitlari (anahtar -> deger) ekranin ve hesabin kullandigi yapiya cevirir. */
export function readState(records) {
  const state = { term: records.term ?? null, courses: {}, answers: {}, offWeeks: new Set() };
  for (const [key, value] of Object.entries(records)) {
    if (value === null) continue;
    const cut = key.indexOf(":");
    const id = key.slice(cut + 1);
    if (key.startsWith("course:")) state.courses[id] = value;
    else if (key.startsWith("answer:")) state.answers[id] = value;
    else if (key.startsWith("offweek:")) state.offWeeks.add(Number(id));
  }
  return state;
}

const WARN = {
  none: "Devamsızlık hakkın kalmadı, bu dersi kaçırma.",
  last: "Tek devamsızlık hakkın kaldı.",
};

export function buildReminders({ term, courses, answers, offWeeks }, now) {
  if (!term) return [];
  const list = [];
  for (const [id, course] of Object.entries(courses)) {
    const sessions = sessionsOf(id, course, term);
    const warn = WARN[courseStatus(sessions, course.percent, answers, offWeeks, now).level];
    for (const s of sessions) {
      if (sessionState(s, answers, offWeeks) !== null) continue;
      if (warn && s.startAt - HOUR > now) {
        list.push({ at: s.startAt - HOUR, title: `1 saat sonra ${course.name} var`, body: warn, url: `/?ders=${id}` });
      }
      if (s.endAt > now) list.push({ at: s.endAt, title: `${course.name} bitti`, body: "Derse girdin mi?", url: `/?yanit=${s.key}` });
    }
  }
  return list.sort((a, b) => a.at - b.at).slice(0, MAX_REMINDERS);
}
