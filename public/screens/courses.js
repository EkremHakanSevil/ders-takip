import { DAYS } from "../core/calendar.js";
import { confirmSheet, field, fmtDate, fmtDay, fmtTime, form, h, icon, sheet, toast } from "../ui.js";
import { answer, courseView, courseViews, register, STATE_TEXT } from "./parts.js";

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
const slotText = (s) => `${DAYS[s.day - 1]} ${s.start}-${s.end}`;
const LEGEND = [["yes", "girdin"], ["no", "kaçırdın"], ["ask", "cevap bekliyor"], ["next", "gelecek"], ["off", "yapılmadı"]];

export function coursesScreen(app) {
  const views = courseViews(app);
  return [
    h("header", { class: "top" }, h("h1", {}, "Dersler"), !views.length && h("p", {}, "İlk dersini ekle: adı, günü, saati ve devam zorunluluğu.")),
    views.map((v) => h("button", { type: "button", class: "course", onclick: () => app.openCourse(v.id) },
      h("span", { class: "course-head" }, h("strong", {}, v.course.name), h("span", { class: `lv-${v.status.level}` }, v.text.label)),
      register(app, v),
      h("span", { class: "course-text" }, v.text.text))),
    views.length > 0 && h("p", { class: "legend" }, LEGEND.map(([c, t]) => h("span", {}, h("i", { class: `cell c-${c}` }), t))),
    h("button", { type: "button", class: "primary", onclick: () => courseEditor(app, null) }, "Ders ekle"),
  ];
}

export function courseScreen(app, id) {
  const v = courseView(app, id);
  const { status: s } = v;
  const now = Date.now();
  const open = v.sessions.filter((x) => x.endAt <= now && v.stateOf(x) === null);
  const facts = [["Girdiğin", s.attended], ["Kaçırdığın", s.missed], ["Kalan hakkın", Math.max(0, s.budget)], ["Devamın", s.percent === null ? "-" : `%${s.percent}`]];
  const past = (x) => {
    const state = v.stateOf(x) ?? (x.endAt <= now ? "ask" : "next");
    return h("li", {}, h("button", { type: "button", onclick: () => app.openAnswer(x.key) },
      h("i", { class: `cell c-${state}` }),
      h("span", {}, `${x.week}. hafta`, h("small", {}, `${fmtDay(x.startAt)} ${fmtDate(x.startAt)}, ${fmtTime(x.startAt)}`)),
      h("em", {}, STATE_TEXT[state] ?? (state === "ask" ? "Cevapla" : ""))));
  };
  return [
    h("header", { class: "top" },
      h("button", { type: "button", class: "back", onclick: () => app.go("dersler") }, icon("geri"), "Dersler"),
      h("h1", {}, v.course.name),
      h("p", {}, `${v.course.slots.map(slotText).join(", ")}. Zorunluluk %${v.course.percent}.`)),
    h("section", { class: "detail" },
      h("p", { class: `verdict lv-${s.level}` }, v.text.label),
      h("p", { class: "lead" }, v.text.text),
      register(app, v),
      h("dl", { class: "facts" }, facts.map(([t, n]) => h("div", {}, h("dt", {}, t), h("dd", {}, String(n))))),
      s.pending > 0 && h("p", { class: "hint" }, `${s.pending} ders cevap bekliyor, cevapladıkça bu hesap değişebilir.`)),
    open.length > 1 && h("button", { type: "button", class: "primary", onclick: () => answer(app, open.map((x) => x.key), "yes") }, `Cevapsız ${open.length} dersin hepsine girdim`),
    h("ul", { class: "history" }, v.sessions.map(past)),
    h("button", { type: "button", class: "plain", onclick: () => courseEditor(app, id) }, "Dersi düzenle"),
  ];
}

function readCourse(f, slots) {
  const name = f.get("name").trim();
  const percent = Number(f.get("percent"));
  if (!name) throw new Error("Dersin adını yaz.");
  for (const s of slots) {
    if (!s.start || !s.end) throw new Error("Başlangıç ve bitiş saatini seç.");
    if (s.end <= s.start) throw new Error("Bitiş saati başlangıçtan sonra olmalı.");
  }
  if (f.get("percent") === "" || !Number.isInteger(percent) || percent < 0 || percent > 100) throw new Error("Zorunluluk 0 ile 100 arasında tam sayı olmalı.");
  return { name, percent };
}

function courseEditor(app, id) {
  const { courses } = app.state();
  const old = id ? courses[id] : null;
  let slots = old ? old.slots.map((s) => ({ ...s })) : [{ id: newId(), day: 1, start: "09:00", end: "11:00" }];

  const list = h("div", { class: "slots" });
  const drawSlots = () => list.replaceChildren(...slots.map((s, i) => h("fieldset", { class: "slot" },
    h("legend", {}, slots.length > 1 ? `${i + 1}. gün` : "Gün ve saat"),
    h("select", { "aria-label": "Gün", value: String(s.day), onchange: (e) => (s.day = Number(e.target.value)) }, DAYS.map((d, n) => h("option", { value: String(n + 1) }, d))),
    h("input", { type: "time", "aria-label": "Başlangıç saati", value: s.start, oninput: (e) => (s.start = e.target.value) }),
    h("input", { type: "time", "aria-label": "Bitiş saati", value: s.end, oninput: (e) => (s.end = e.target.value) }),
    slots.length > 1 && h("button", { type: "button", class: "quiet", onclick: () => { slots = slots.filter((x) => x !== s); drawSlots(); } }, "Bu günü çıkar"))));
  const addSlot = () => {
    const prev = slots.at(-1);
    slots.push({ id: newId(), day: Math.min(7, prev.day + 1), start: prev.start, end: prev.end });
    drawSlots();
  };
  drawSlots();

  sheet(old ? "Dersi düzenle" : "Ders ekle", (close) => {
    const save = async (f) => {
      const course = { ...readCourse(f, slots), color: old?.color ?? Object.keys(courses).length % 8, slots };
      close();
      app.set({ [`course:${id ?? newId()}`]: course });
      toast(old ? "Ders kaydedildi." : `${course.name} eklendi.`);
    };
    const remove = () => confirmSheet("Dersi sil", `${old.name} ve yoklama kayıtları bütün cihazlarından silinecek.`, "Dersi sil", () => {
      close();
      app.set({ [`course:${id}`]: null });
      app.go("dersler");
    });
    return [
      form(
        [
          field("Dersin adı", h("input", { name: "name", maxlength: 60, autocomplete: "off", value: old?.name ?? "" })),
          list,
          h("button", { type: "button", class: "plain", onclick: addSlot }, "Haftada bir gün daha ekle"),
          field("Devam zorunluluğu (%)", h("input", { name: "percent", type: "number", inputmode: "numeric", min: 0, max: 100, value: old?.percent ?? 70 }), "Derslerin en az yüzde kaçına girmen gerekiyor?"),
          old && old.slots.length > 1 && h("p", { class: "hint" }, "Bir günü çıkarırsan o günün yoklamaları da hesaptan düşer."),
        ],
        "Kaydet",
        save,
      ),
      old && h("button", { type: "button", class: "quiet danger-text", onclick: remove }, "Dersi sil"),
    ];
  });
}
