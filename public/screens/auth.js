import { api, cleanRecovery, deriveKey, deviceLabel, makeRecovery, showRecovery } from "../api.js";
import { field, form, h, toast } from "../ui.js";

const userInput = () => h("input", { name: "username", autocomplete: "username", autocapitalize: "none", autocorrect: "off", spellcheck: "false" });
const passInput = (kind) => h("input", { name: "password", type: "password", autocomplete: `${kind}-password` });
const codeInput = (name) => h("input", { name, autocapitalize: "characters", autocomplete: "off", autocorrect: "off", spellcheck: "false" });

export function checkPassword(text) {
  if (text.length < 8) throw new Error("Şifre en az 8 karakter olmalı.");
}

/** Kurtarma kodu yalnizca bir kez gosterilir. */
export function recoveryCard(code, done) {
  const shown = showRecovery(code);
  const copy = () => navigator.clipboard.writeText(shown).then(() => toast("Kod kopyalandı."), () => toast("Kopyalanamadı, kodu elle yaz."));
  return [
    h("p", {}, "Şifreni unutursan hesabına bu kodla dönersin. Ekran görüntüsünü al ya da notlarına yapıştır; kod bir daha gösterilmez."),
    h("p", { class: "code" }, shown),
    h("div", { class: "row" },
      h("button", { type: "button", class: "plain", onclick: copy }, "Kodu kopyala"),
      h("button", { type: "button", class: "primary", onclick: done }, "Kaydettim")),
  ];
}

export function authScreen({ signedIn, notice }) {
  const root = h("main", { class: "auth" });
  const finish = (username, code) => {
    if (!code) return signedIn(username);
    root.replaceChildren(h("h1", {}, "Kurtarma kodun"), ...recoveryCard(code, () => signedIn(username)));
  };
  const link = (text, mode) => h("button", { type: "button", class: "quiet", onclick: () => draw(mode) }, text);
  const credentials = async (f) => {
    const username = f.get("username");
    return { username, key: await deriveKey(username, f.get("password")), label: deviceLabel() };
  };

  const modes = {
    login: () => [
      h("h1", {}, "Ders Takip"),
      h("p", {}, notice ?? "Programın ve yoklamaların hesabında durur, her cihazından açılır."),
      form([field("Kullanıcı adı", userInput()), field("Şifre", passInput("current"))], "Giriş yap", async (f) => {
        const r = await api("POST", "/api/login", await credentials(f));
        finish(r.username);
      }),
      h("div", { class: "links" }, link("Hesap aç", "signup"), link("Şifremi unuttum", "recover")),
    ],
    signup: () => [
      h("h1", {}, "Hesap aç"),
      form(
        [
          field("Davet kodu", codeInput("invite")),
          field("Kullanıcı adı", userInput(), "Küçük harf, rakam, nokta, tire. Türkçe harf kullanma."),
          field("Şifre", passInput("new"), "En az 8 karakter."),
        ],
        "Hesap aç",
        async (f) => {
          checkPassword(f.get("password"));
          const recovery = makeRecovery();
          const r = await api("POST", "/api/signup", { ...(await credentials(f)), invite: f.get("invite"), recovery });
          finish(r.username, recovery);
        },
      ),
      h("div", { class: "links" }, link("Zaten hesabım var", "login")),
    ],
    recover: () => [
      h("h1", {}, "Yeni şifre belirle"),
      h("p", {}, "Girişi açık başka bir cihazın varsa oradaki Ayarlar'dan da şifre değiştirebilirsin."),
      form(
        [
          field("Kullanıcı adı", userInput()),
          field("Kurtarma kodu", codeInput("recovery")),
          field("Yeni şifre", passInput("new"), "En az 8 karakter."),
        ],
        "Şifreyi değiştir",
        async (f) => {
          checkPassword(f.get("password"));
          const newRecovery = makeRecovery();
          const r = await api("POST", "/api/recover", { ...(await credentials(f)), recovery: cleanRecovery(f.get("recovery")), newRecovery });
          finish(r.username, newRecovery);
        },
      ),
      h("div", { class: "links" }, link("Girişe dön", "login")),
    ],
  };
  const draw = (mode) => root.replaceChildren(h("img", { src: "/icon-180.png", alt: "", width: 64, height: 64 }), ...modes[mode]());
  draw("login");
  return root;
}
