// Sunucuyla konusma ve sifre turetme.

const MESSAGES = {
  "cevrimdisi": "İnternet bağlantısı yok. Bağlanınca tekrar dene.",
  "davet-kodu": "Davet kodu yanlış.",
  "kullanici-adi": "Kullanıcı adı 3-24 karakter olmalı; küçük harf (a-z), rakam, nokta, tire ve alt çizgi kullanabilirsin.",
  "kurtarma-kodu": "Kurtarma kodu 20 karakter olmalı.",
  "ad-alinmis": "Bu kullanıcı adı alınmış, başka bir tane dene.",
  "giris-hatali": "Kullanıcı adı veya şifre yanlış.",
  "kurtarma-hatali": "Kullanıcı adı veya kurtarma kodu yanlış.",
  "sifre-hatali": "Şifre yanlış.",
  "cok-deneme": "Çok fazla deneme yapıldı. 15 dakika sonra tekrar dene.",
  "oturum-yok": "Oturumun kapanmış. Tekrar giriş yap.",
};

export class ApiError extends Error {
  constructor(status, code) {
    super(MESSAGES[code] ?? "Sunucuda bir sorun çıktı. Biraz sonra tekrar dene.");
    this.status = status;
    this.code = code;
  }
}

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch {
    throw new ApiError(0, "cevrimdisi");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error);
  return data;
}

/** Sifre cihazdan cikmaz; sunucuya yalnizca bundan turetilen anahtar gider. */
export async function deriveKey(username, password) {
  const utf8 = (s) => new TextEncoder().encode(s);
  const base = await crypto.subtle.importKey("raw", utf8(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const salt = utf8(`ders-takip:v1:${username.trim().toLowerCase()}`);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 }, base, 256);
  return btoa(String.fromCharCode(...new Uint8Array(bits))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 32 harf; karisan I, O, 0, 1 yok

export const makeRecovery = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => LETTERS[b % 32]).join("");
export const showRecovery = (code) => code.match(/.{5}/g).join("-");
export const cleanRecovery = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function deviceLabel() {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Macintosh/.test(ua)) return "Mac";
  return /Windows/.test(ua) ? "Windows bilgisayar" : "Cihaz";
}
