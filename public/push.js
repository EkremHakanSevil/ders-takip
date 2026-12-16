// Bildirim izni, cihaz kaydi ve bildirim listesinin sunucuya gonderilmesi.
import { api } from "./api.js";

export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const permission = () => (supported ? Notification.permission : "unsupported");

const DEVICE = "ders-takip-cihaz";
const SENT = "ders-takip-liste";
const REFRESH_MS = 7 * 86_400_000;

let registration;
export function register() {
  if (!("serviceWorker" in navigator)) return;
  registration = navigator.serviceWorker.register("/sw.js");
  registration.catch((e) => console.warn("sw kaydi olmadi", e));
}

export function forgetDevice() {
  localStorage.removeItem(DEVICE);
  localStorage.removeItem(SENT);
}

const keyBytes = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function subscribe() {
  await registration; // Kayit basarisizsa burada hata verir; yalnizca ready beklenseydi takilirdi.
  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  const { publicKey } = await api("GET", "/api/key");
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
}

/** Izin varsa cihazi hesaba kaydeder. Yeni kaydedildiyse true doner. */
async function ensureDevice() {
  if (permission() !== "granted") return false;
  const { endpoint, keys } = (await subscribe()).toJSON();
  const known = JSON.parse(localStorage.getItem(DEVICE) ?? "null");
  if (known?.endpoint === endpoint && Date.now() - known.at < REFRESH_MS) return false;
  await api("PUT", "/api/device", { subscription: { endpoint, p256dh: keys.p256dh, auth: keys.auth } });
  localStorage.setItem(DEVICE, JSON.stringify({ endpoint, at: Date.now() }));
  return true;
}

/** Liste degistiyse (ya da cihaz yeni kaydolduysa) sunucudakini yeniler. */
export async function updateReminders(list, extra = []) {
  const isNew = await ensureDevice().catch((e) => {
    if (e.status === 401 || extra.length) throw e;
    console.warn("cihaz kaydedilemedi", e);
    return false;
  });
  const now = Date.now();
  const sent = JSON.parse(localStorage.getItem(SENT) ?? "null")?.filter((r) => r.at > now);
  if (!isNew && !extra.length && JSON.stringify(sent) === JSON.stringify(list)) return;
  await api("PUT", "/api/reminders", { reminders: [...extra, ...list].slice(0, 500) });
  localStorage.setItem(SENT, JSON.stringify(list));
}
