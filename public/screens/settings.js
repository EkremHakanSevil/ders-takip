import { api, deriveKey, makeRecovery } from "../api.js";
import { parseDate } from "../core/calendar.js";
import { confirmSheet, field, fmtDate, form, h, sheet, toast } from "../ui.js";
import { permission } from "../push.js";
import { checkPassword, recoveryCard } from "./auth.js";
import { termForm } from "./parts.js";

const NOTIFY = {
  granted: "Açık. Deneme bildirimi göndermek için dokun.",
  default: "Kapalı. Açmak için dokun.",
  denied: "Telefonun Ayarlar'ından kapatılmış.",
  unsupported: "Bu cihaz desteklemiyor.",
};

const setting = (title, detail, onclick) => h("button", { type: "button", class: "setting", onclick }, h("strong", {}, title), detail && h("span", {}, detail));

/** Dugme isleri: hata olursa ekranda gosterir. */
const guard = (work) => async () => {
  try {
    await work();
  } catch (e) {
    toast(e.message);
  }
};

function passwordSheet(username) {
  sheet("Şifre değiştir", (close) => {
    const box = h("div", { class: "stack" });
    const change = async (f) => {
      checkPassword(f.get("password"));
      const newRecovery = makeRecovery();
      await api("POST", "/api/password", { key: await deriveKey(username, f.get("password")), newRecovery });
      box.replaceChildren(h("h3", {}, "Yeni kurtarma kodun"), ...recoveryCard(newRecovery, close));
    };
    box.append(
      h("p", {}, "Diğer cihazlarından çıkış yapılır ve yeni bir kurtarma kodu verilir."),
      form([field("Yeni şifre", h("input", { name: "password", type: "password", autocomplete: "new-password" }), "En az 8 karakter.")], "Şifreyi değiştir", change),
    );
    return box;
  });
}

async function devicesSheet() {
  const { sessions } = await api("GET", "/api/me");
  sheet("Bağlı cihazlar", (close) => h("ul", { class: "devices" }, sessions.map((s) => h("li", {},
    h("span", {}, h("strong", {}, s.label), h("small", {}, s.current ? "Bu cihaz" : `Son açılış ${fmtDate(s.lastSeen)}`)),
    !s.current && h("button", { type: "button", class: "quiet", onclick: guard(async () => {
      await api("DELETE", `/api/sessions/${s.id}`);
      close();
      toast(`${s.label} çıkarıldı.`);
    }) }, "Çıkış yaptır")))));
}

function logoutSheet(app) {
  const n = app.store.waiting();
  const text = n ? `${n} değişiklik henüz hesabına gönderilmedi. Bu cihazda tekrar giriş yapınca gönderilir.` : "Kayıtların hesabında durur, tekrar girince geri gelir.";
  confirmSheet("Çıkış yap", text, "Çıkış yap", guard(app.logout));
}

function removeSheet(app, username) {
  sheet("Hesabı sil", (close) => [
    h("p", {}, "Programın, yoklamaların ve hesabın bütün cihazlardan kalıcı olarak silinir. Geri alınamaz."),
    form([field("Şifren", h("input", { name: "password", type: "password", autocomplete: "current-password" }))], "Hesabı kalıcı olarak sil", async (f) => {
      await api("DELETE", "/api/account", { key: await deriveKey(username, f.get("password")) });
      close();
      app.accountDeleted();
    }),
  ]);
}

function termSheet(app) {
  sheet("Dönem", (close) => termForm(app, "Kaydet", () => {
    close();
    toast("Dönem kaydedildi.");
  }));
}

export function settingsScreen(app) {
  const { term } = app.state();
  const username = app.store.username();
  return [
    h("header", { class: "top" }, h("h1", {}, "Ayarlar"), h("p", {}, `${username}. ${app.syncText()}`)),
    h("div", { class: "settings" },
      setting("Bildirimler", NOTIFY[permission()], guard(permission() === "granted" ? app.testNotification : app.askPermission)),
      setting("Dönem", `${fmtDate(parseDate(term.start).getTime())} başlangıç, ${term.weeks} hafta`, () => termSheet(app)),
      setting("Bağlı cihazlar", "Giriş yaptığın telefon ve bilgisayarlar", guard(devicesSheet)),
      setting("Şifre değiştir", "Yeni kurtarma kodu da alırsın", () => passwordSheet(username)),
      setting("Çıkış yap", null, () => logoutSheet(app)),
      setting("Hesabı sil", null, () => removeSheet(app, username))),
  ];
}
