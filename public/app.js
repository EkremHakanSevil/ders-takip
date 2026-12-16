import { api } from "./api.js";
import { buildReminders, readState } from "./core/reminders.js";
import * as push from "./push.js";
import { createStore } from "./store.js";
import { fmtTime, h, icon, toast } from "./ui.js";
import { authScreen } from "./screens/auth.js";
import { answerSheet, termForm } from "./screens/parts.js";
import { courseScreen, coursesScreen } from "./screens/courses.js";
import { programScreen } from "./screens/program.js";
import { settingsScreen } from "./screens/settings.js";
import { todayScreen } from "./screens/today.js";

const root = document.getElementById("app");
const store = createStore({ storage: localStorage, send: (body) => api("POST", "/api/sync", body) });
const TABS = [
  ["bugun", "Bugün", todayScreen],
  ["program", "Program", programScreen],
  ["dersler", "Dersler", coursesScreen],
  ["ayarlar", "Ayarlar", settingsScreen],
];

let tab = "bugun";
let courseId = null;
let lastSync = null;
let offline = false;
let inBrowser = false; // iPhone'da ana ekrana eklemeden devam
let cached = null;
let reloadWhenHidden = false;

const app = {
  store,
  state: () => (cached ??= readState(store.records())),
  render,

  set(changes) {
    store.set(changes);
    cached = null;
    render();
    scheduleSync();
  },
  go(name) {
    tab = name;
    courseId = null;
    render();
    scrollTo(0, 0);
  },
  openCourse(id) {
    if (!app.state().term || !app.state().courses[id]) return;
    tab = "dersler";
    courseId = id;
    render();
    scrollTo(0, 0);
  },
  openAnswer: (key) => answerSheet(app, key),

  syncText() {
    const n = store.waiting();
    if (offline) return n ? `İnternet yok, ${n} değişiklik bağlanınca gönderilecek.` : "İnternet yok.";
    return lastSync ? `Son eşitleme ${fmtTime(lastSync)}.` : "Eşitleniyor.";
  },
  async askPermission() {
    if (push.permission() === "unsupported") return toast("Bu cihaz bildirim desteklemiyor.");
    // Izin penceresi, dugmeye basildigi anda istenmezse iOS gostermez.
    const result = await Notification.requestPermission();
    render();
    if (result !== "granted") return toast("Bildirimlere izin verilmedi.");
    toast("Ders bitince bildirim gelecek.");
    await sync();
  },
  async testNotification() {
    const now = Date.now();
    const test = { at: now + 60_000, title: "Deneme bildirimi", body: "Bildirimler çalışıyor.", url: "/" };
    await push.updateReminders(buildReminders(app.state(), now), [test]);
    toast("Bir iki dakika içinde bildirim gelecek.");
  },
  async logout() {
    await api("POST", "/api/logout");
    signOut();
  },
  accountDeleted() {
    store.forget();
    signOut("Hesabın silindi.");
  },
};

function signOut(notice) {
  push.forgetDevice();
  if (store.username()) store.signOut();
  cached = null;
  lastSync = null;
  tab = "bugun";
  courseId = null;
  render(notice);
}

function render(notice) {
  if (push.isIos && !push.installed && !inBrowser) return root.replaceChildren(installScreen());
  if (!store.username()) return root.replaceChildren(authScreen({ signedIn, notice }));
  if (!app.state().term) return root.replaceChildren(h("main", { class: "auth" }, firstScreen()));
  if (courseId && !app.state().courses[courseId]) courseId = null;
  const screen = courseId ? courseScreen(app, courseId) : TABS.find(([id]) => id === tab)[2](app);
  root.replaceChildren(
    h("main", {}, screen),
    h("nav", { class: "tabs", "aria-label": "Bölümler" }, TABS.map(([id, label]) =>
      h("button", { type: "button", "aria-current": id === tab ? "page" : null, onclick: () => app.go(id) }, icon(id), label))),
  );
}

/** Donem yokken. Once esitleme beklenir ki hesaptaki donemin ustune yenisi yazilmasin. */
function firstScreen() {
  if (lastSync) return [h("h1", {}, "Dönemini kur"), termForm(app, "Devam et", () => app.go("dersler"))];
  if (!offline) return h("p", {}, "Programın yükleniyor…");
  return [h("p", {}, "Programını yüklemek için internet gerekiyor."), h("button", { type: "button", class: "primary", onclick: sync }, "Tekrar dene")];
}

function installScreen() {
  return h("main", { class: "auth" },
    h("img", { src: "/icon-180.png", alt: "", width: 64, height: 64 }),
    h("h1", {}, "Ana ekrana ekle"),
    h("p", {}, "iPhone, bildirimlere yalnızca ana ekrandaki uygulamada izin veriyor."),
    h("ol", {}, h("li", {}, "Safari'de Paylaş düğmesine bas."), h("li", {}, "Ana Ekrana Ekle'yi seç."), h("li", {}, "Ders Takip'i ana ekrandan aç.")),
    h("button", { type: "button", class: "quiet", onclick: () => { inBrowser = true; render(); } }, "Bildirim olmadan Safari'de devam et"));
}

async function signedIn(username) {
  push.forgetDevice();
  store.signIn(username);
  cached = null;
  lastSync = null;
  offline = false;
  render();
  await sync();
  openLink(location.href);
}

let queue = Promise.resolve();
function sync() {
  return (queue = queue.then(async () => {
    if (!store.username()) return;
    try {
      const changed = await store.sync();
      const first = !lastSync;
      offline = false;
      lastSync = Date.now();
      if (changed) cached = null;
      if (changed || (first && !app.state().term)) render();
      await push.updateReminders(buildReminders(app.state(), Date.now()));
    } catch (e) {
      if (e.status === 401) return signOut(e.message);
      if (e.status === 0) offline = true;
      else console.error(e);
      if (!app.state().term && !lastSync) render();
    }
    if (tab === "ayarlar") render();
  }));
}

let syncTimer;
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(sync, 600);
}

/** Bildirimden gelen adres: /?yanit=<oturum> veya /?ders=<ders> */
function openLink(href) {
  const { searchParams } = new URL(href, location.href);
  if (!store.username() || !app.state().term) return;
  if (searchParams.has("yanit")) app.openAnswer(searchParams.get("yanit"));
  else if (searchParams.has("ders")) app.openCourse(searchParams.get("ders"));
  else return;
  history.replaceState(null, "", "/");
}

/** Yarim kalmis bir form ya da acik pencere yokken ekran yenilenebilir. */
const idle = () => !document.querySelector("dialog[open]") && !root.querySelector("form");

push.register();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message", (e) => e.data?.url && openLink(e.data.url));
  // Yeni surum inince, kullanicinin isini bolmeden uygulama arkadayken yenilenir.
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => (reloadWhenHidden = true));
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (reloadWhenHidden && idle()) location.reload();
    return;
  }
  if (store.username() && idle()) render();
  sync();
});
addEventListener("online", sync);
setInterval(() => {
  if (document.hidden || !store.username()) return;
  if (idle()) render();
  if (!lastSync || Date.now() - lastSync > 120_000) sync();
}, 60_000);

render();
openLink(location.href);
sync();
