import { dayOf, weekOf } from "../core/calendar.js";
import { fmtDate, fmtDay, fmtTime, h } from "../ui.js";
import { installed, isIos, permission } from "../push.js";
import { answer, answerButtons, courseViews, STATE_TEXT } from "./parts.js";

const WARNING = ["over", "none", "last", "pace"];

function pendingBlock(app, view, now) {
  const open = view.sessions.filter((s) => s.endAt <= now && view.stateOf(s) === null);
  if (open.length < 3) {
    return open.map((s) => h("section", { class: "pending" },
      h("h3", {}, `${view.course.name} dersine girdin mi?`),
      h("p", {}, `${fmtDay(s.startAt)} ${fmtDate(s.startAt)}, ${fmtTime(s.startAt)}-${fmtTime(s.endAt)}`),
      answerButtons(app, s)));
  }
  return h("section", { class: "pending" },
    h("h3", {}, `${view.course.name}: ${open.length} ders cevap bekliyor`),
    h("p", {}, "Kaçırdıkların varsa önce onları işaretle, sonra kalanına toplu girdim de."),
    h("div", { class: "row" },
      h("button", { type: "button", class: "plain", onclick: () => app.openCourse(view.id) }, "Tek tek işaretle"),
      h("button", { type: "button", class: "primary", onclick: () => answer(app, open.map((s) => s.key), "yes") }, "Hepsine girdim")));
}

function notifyBanner(app) {
  const state = permission();
  if (state === "granted" || (isIos && !installed)) return null;
  if (state === "default") {
    return h("section", { class: "pending" },
      h("h3", {}, "Ders bitince sorayım mı?"),
      h("p", {}, "Bunun için bildirimlere izin ver."),
      h("button", { type: "button", class: "primary", onclick: app.askPermission }, "İzin ver"));
  }
  return h("p", { class: "hint" }, state === "denied"
    ? "Bildirimler kapalı. Telefonun Ayarlar'ında Bildirimler, Ders Takip yolundan açabilirsin."
    : "Bu cihaz bildirim desteklemiyor. iPhone'da iOS 16.4 veya üstü gerekiyor.");
}

function noteFor(view, session, now) {
  const state = view.stateOf(session);
  if (state) return STATE_TEXT[state];
  if (session.endAt <= now) return "Cevap bekliyor";
  if (view.status.level === "none") return "Hakkın yok, kaçırma";
  if (view.status.level === "last") return "Son hakkın";
  return session.startAt <= now ? "Şu an derste" : "";
}

export function todayScreen(app) {
  const now = Date.now();
  const date = new Date(now);
  const { term } = app.state();
  const views = courseViews(app);
  const week = weekOf(term, now);
  const all = views.flatMap((v) => v.sessions.map((s) => ({ v, s }))).sort((a, b) => a.s.startAt - b.s.startAt);
  const today = all.filter(({ s }) => new Date(s.startAt).toDateString() === date.toDateString());
  const next = all.find(({ v, s }) => s.startAt > now && v.stateOf(s) === null);
  const when = week < 1 ? "dönem başlamadı" : week > term.weeks ? "dönem bitti" : `${week}. hafta`;
  const warnings = views.filter((v) => WARNING.includes(v.status.level)).sort((a, b) => WARNING.indexOf(a.status.level) - WARNING.indexOf(b.status.level));

  const lesson = ({ v, s }) => {
    const note = noteFor(v, s, now);
    const live = s.startAt <= now && now < s.endAt;
    return h("li", {}, h("button", { type: "button", class: `lesson${live ? " live" : ""}`, onclick: () => app.openAnswer(s.key) },
      h("span", { class: "time" }, fmtTime(s.startAt), h("br"), fmtTime(s.endAt)),
      h("span", { class: "chalk", style: { "--chalk": `var(--k${v.course.color % 8})` } }),
      h("span", { class: "name" }, v.course.name, note && h("small", {}, note))));
  };
  const nothing = () => {
    if (!views.length) return h("button", { type: "button", class: "primary", onclick: () => app.go("dersler") }, "İlk dersini ekle");
    const nextText = next ? ` Sıradaki ders ${fmtDay(next.s.startAt)} ${fmtTime(next.s.startAt)}, ${next.v.course.name}.` : "";
    return h("p", { class: "empty" }, `${dayOf(date) > 5 ? "Hafta sonu, ders yok." : "Bugün ders yok."}${nextText}`);
  };

  return [
    h("header", { class: "top" }, h("h1", {}, fmtDay(now)), h("p", {}, `${fmtDate(now)}, ${when}`)),
    notifyBanner(app),
    views.map((v) => pendingBlock(app, v, now)),
    today.length ? h("ul", { class: "lessons" }, today.map(lesson)) : nothing(),
    warnings.length > 0 && h("section", { class: "warnings" },
      h("h2", {}, "Devamsızlığına dikkat et"),
      warnings.map((v) => h("button", { type: "button", class: "warning", onclick: () => app.openCourse(v.id) },
        h("strong", { class: `lv-${v.status.level}` }, `${v.course.name}: ${v.text.label.toLocaleLowerCase("tr")}`),
        h("span", {}, v.text.text)))),
  ];
}
