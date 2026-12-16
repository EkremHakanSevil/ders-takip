// Ekranlarin ortak parcalari: yoklama cetveli, cevap penceresi, donem formu.
import { addDays, formatDate, mondayOf, parseDate, sessionsOf, weekOf, weekStart } from "../core/calendar.js";
import { courseStatus, sessionState, statusText } from "../core/attendance.js";
import { field, fmtDate, fmtDay, fmtTime, form, h, sheet, toast } from "../ui.js";

export const STATE_TEXT = { yes: "Girdin", no: "Kaçırdın", off: "Yapılmadı" };

/** Bir dersin ekranda gereken her seyi */
export function courseView(app, id) {
  const { term, courses, answers, offWeeks } = app.state();
  const course = courses[id];
  const sessions = sessionsOf(id, course, term);
  const status = courseStatus(sessions, course.percent, answers, offWeeks, Date.now());
  return { id, course, sessions, status, text: statusText(status), stateOf: (s) => sessionState(s, answers, offWeeks) };
}

export const courseViews = (app) =>
  Object.keys(app.state().courses).map((id) => courseView(app, id)).sort((a, b) => a.course.name.localeCompare(b.course.name, "tr"));

/** Yoklama cetveli: sutunlar hafta, satirlar haftadaki gunler. */
export function register(app, view) {
  const { term } = app.state();
  const now = Date.now();
  const week = weekOf(term, now);
  const slots = [...view.course.slots].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const rows = new Map(slots.map((s, i) => [s.id, i + 1]));
  const { attended, missed, remaining } = view.status;
  const cells = view.sessions.map((s) => {
    const state = view.stateOf(s) ?? (s.endAt <= now ? "ask" : "next");
    return h("i", { class: `cell c-${state}`, style: { "grid-column": String(s.week), "grid-row": String(rows.get(s.slotId)) } });
  });
  const marker = week >= 1 && week <= term.weeks && h("i", { class: "this-week", style: { "grid-column": String(week), "grid-row": String(rows.size + 1) } });
  const label = `${attended} girdin, ${missed} kaçırdın, ${remaining} kaldı`;
  return h("div", { class: "register", role: "img", "aria-label": label, style: { "--weeks": String(term.weeks) } }, cells, marker);
}

const CALM = new Set(["ok", "safe", "empty"]);

/** Cevabi kaydeder; devamsizlik uyari dogurduysa sonucunu hemen gosterir. */
export function answer(app, keys, value) {
  app.set(Object.fromEntries(keys.map((k) => [`answer:${k}`, value])));
  if (value === null) return toast("Cevap silindi.");
  const { status, text, course } = courseView(app, keys[0].split(":")[0]);
  if (value !== "no" || CALM.has(status.level)) return toast(`${course.name}: ${text.text}`);
  sheet(course.name, (close) => [
    h("p", { class: `verdict lv-${status.level}` }, text.label),
    h("p", {}, text.text),
    h("button", { type: "button", class: "primary", onclick: close }, "Tamam"),
  ]);
}

export function answerButtons(app, session, current, before) {
  const pick = (value) => () => {
    before?.();
    answer(app, [session.key], value);
  };
  return h("div", { class: "answers" }, [["yes", "Girdim"], ["no", "Girmedim"], ["off", "Ders yapılmadı"]].map(([value, label]) =>
    h("button", { type: "button", class: `answer a-${value}`, "aria-pressed": String(current === value), onclick: pick(value) }, label)));
}

export function answerSheet(app, key) {
  const id = key.split(":")[0];
  if (!app.state().term || !app.state().courses[id]) return;
  const view = courseView(app, id);
  const session = view.sessions.find((s) => s.key === key);
  if (!session) return;
  sheet(view.course.name, (close) => [
    h("p", {}, `${session.week}. hafta, ${fmtDay(session.startAt)} ${fmtDate(session.startAt)}, ${fmtTime(session.startAt)}-${fmtTime(session.endAt)}`),
    h("p", { class: "ask" }, session.endAt <= Date.now() ? "Derse girdin mi?" : "Bu ders henüz bitmedi."),
    answerButtons(app, session, view.stateOf(session), close),
    app.state().answers[key] && h("button", { type: "button", class: "quiet", onclick: () => { close(); answer(app, [key], null); } }, "Cevabı sil"),
  ]);
}

export function termForm(app, action, done) {
  const { term } = app.state();
  const start = h("input", { name: "start", type: "date", value: term?.start ?? formatDate(mondayOf(new Date())) });
  const weeks = h("input", { name: "weeks", type: "number", inputmode: "numeric", min: 1, max: 52, value: term?.weeks ?? 14 });
  const info = h("p", { class: "hint", "aria-live": "polite" });
  const read = () => {
    const t = { start: start.value, weeks: Number(weeks.value) };
    if (!/^\d{4}-\d\d-\d\d$/.test(t.start)) throw new Error("Derslerin başladığı günü seç.");
    if (!Number.isInteger(t.weeks) || t.weeks < 1 || t.weeks > 52) throw new Error("Hafta sayısı 1 ile 52 arasında olmalı.");
    return t;
  };
  const describe = () => {
    try {
      const t = read();
      const end = fmtDate(addDays(weekStart(t, t.weeks), 6).getTime());
      const w = weekOf(t, Date.now());
      if (w < 1) info.textContent = `Dönem ${fmtDate(parseDate(t.start).getTime())} günü başlıyor, ${end} günü bitiyor.`;
      else if (w > t.weeks) info.textContent = `Bu dönem ${end} günü bitmiş. Başlangıç gününü kontrol et.`;
      else info.textContent = `Şu an ${w}. haftadasın, dönem ${end} günü bitiyor.`;
    } catch (e) {
      info.textContent = e.message;
    }
  };
  start.addEventListener("input", describe);
  weeks.addEventListener("input", describe);
  describe();
  return form(
    [field("Derslerin başladığı gün", start), field("Dönem kaç hafta?", weeks, "Vize ve tatil haftalarını da say, onları sonra kapatabilirsin."), info],
    action,
    async () => {
      app.set({ term: read() });
      done();
    },
  );
}
