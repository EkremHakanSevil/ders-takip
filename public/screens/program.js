import { addDays, DAYS, dayOf, SHORT_DAYS, weekOf, weekStart } from "../core/calendar.js";
import { confirmSheet, fmtDate, fmtTime, h, icon } from "../ui.js";
import { courseViews, STATE_TEXT } from "./parts.js";

const HOUR_PX = 54;
let shown = null; // Bakilan hafta; null: bu hafta

/** Ayni saate denk gelen dersleri yan yana dizer, kac sutun gerektigini dondurur. */
function setLanes(items) {
  const ends = [];
  for (const it of items) {
    let lane = ends.findIndex((end) => end <= it.from);
    if (lane < 0) lane = ends.length;
    ends[lane] = it.to;
    it.lane = lane;
  }
  return Math.max(1, ends.length);
}

const clock = (ms) => new Date(ms).getHours() + new Date(ms).getMinutes() / 60;
const hours = (hm) => Number(hm.slice(0, 2)) + Number(hm.slice(3)) / 60;

export function programScreen(app) {
  const { term, offWeeks, courses, answers } = app.state();
  const current = Math.min(Math.max(weekOf(term, Date.now()), 1), term.weeks);
  const week = Math.min(shown ?? current, term.weeks);
  const monday = weekStart(term, week);
  const off = offWeeks.has(week);
  const show = (w) => {
    shown = w;
    app.render();
  };

  const items = courseViews(app)
    .flatMap((v) => v.sessions.filter((s) => s.week === week).map((s) => ({ v, s, day: dayOf(new Date(s.startAt)), from: clock(s.startAt), to: clock(s.endAt) })))
    .sort((a, b) => a.from - b.from);
  const slots = Object.values(courses).flatMap((c) => c.slots);
  const first = Math.floor(Math.min(9, ...slots.map((s) => hours(s.start))));
  const last = Math.ceil(Math.max(first + 8, ...slots.map((s) => hours(s.end))));
  const dayCount = Math.max(5, ...slots.map((s) => s.day));
  const height = `${(last - first) * HOUR_PX}px`;

  /** Hafta kapaninca o haftanin cevaplari da silinir; yoksa hesapta kalirlardi. */
  const toggleOff = () => {
    if (off) return app.set({ [`offweek:${week}`]: null });
    const given = Object.keys(answers).filter((k) => k.endsWith(`:${week}`));
    const close = () => app.set({ [`offweek:${week}`]: true, ...Object.fromEntries(given.map((k) => [`answer:${k}`, null])) });
    if (!given.length) return close();
    confirmSheet(`${week}. hafta ders yok`, `Bu haftaya verdiğin ${given.length} cevap silinecek ve hafta devamsızlık hesabına girmeyecek.`, "Haftayı kapat", close);
  };

  const block = (it, lanes) => {
    const state = it.v.stateOf(it.s);
    const { name, color } = it.v.course;
    return h("button", {
      type: "button",
      class: `block${state ? ` b-${state}` : ""}`,
      "aria-label": `${name}, ${DAYS[it.day - 1]} ${fmtTime(it.s.startAt)}-${fmtTime(it.s.endAt)}${state ? `, ${STATE_TEXT[state]}` : ""}`,
      style: {
        "--chalk": `var(--k${color % 8})`,
        top: `${(it.from - first) * HOUR_PX}px`,
        height: `${(it.to - it.from) * HOUR_PX - 2}px`,
        left: `${(it.lane / lanes) * 100}%`,
        width: `${100 / lanes}%`,
      },
      onclick: () => app.openAnswer(it.s.key),
    }, h("span", {}, name));
  };
  const day = (_, i) => {
    const date = addDays(monday, i);
    const mine = items.filter((it) => it.day === i + 1);
    const lanes = setLanes(mine);
    return h("div", { class: `day${date.toDateString() === new Date().toDateString() ? " is-today" : ""}` },
      h("div", { class: "day-name" }, SHORT_DAYS[i], h("b", {}, String(date.getDate()))),
      h("div", { class: "day-body", style: { height, "--hour": `${HOUR_PX}px` } }, mine.map((it) => block(it, lanes))));
  };

  return [
    h("header", { class: "top week-nav" },
      h("button", { type: "button", class: "arrow", "aria-label": "Önceki hafta", disabled: week <= 1, onclick: () => show(week - 1) }, icon("geri")),
      h("div", {}, h("h1", {}, `${week}. hafta`), h("p", {}, `${fmtDate(monday.getTime())} - ${fmtDate(addDays(monday, 6).getTime())}`)),
      h("button", { type: "button", class: "arrow", "aria-label": "Sonraki hafta", disabled: week >= term.weeks, onclick: () => show(week + 1) }, icon("ileri"))),
    h("div", { class: `grid${off ? " grid-off" : ""}`, style: { "--days": String(dayCount) } },
      h("div", { class: "hours", style: { height } }, Array.from({ length: last - first }, (_, i) => h("span", { style: { top: `${i * HOUR_PX}px` } }, String(first + i).padStart(2, "0")))),
      Array.from({ length: dayCount }, day)),
    h("div", { class: "row" },
      week !== current && h("button", { type: "button", class: "plain", onclick: () => show(null) }, "Bu haftaya dön"),
      h("button", { type: "button", class: "plain", onclick: toggleOff }, off ? "Bu haftayı derslere aç" : "Bu hafta ders yok")),
    h("p", { class: "hint" }, off ? "Bu hafta devamsızlık hesabına girmiyor, bildirim de gelmeyecek. Yine de yapılan bir ders varsa dokunup cevapla." : "Tatil ve vize haftalarını kapatırsan devamsızlık hesabına girmez."),
  ];
}
