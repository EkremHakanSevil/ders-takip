// Kucuk arayuz yardimcilari. Metinler hep metin olarak eklenir, HTML olarak degil.

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style") for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  if (tag === "select" && props?.value !== undefined) el.value = props.value;
  return el;
}

const PATHS = {
  bugun: "M5 5h14v15H5zM5 9.5h14M9 3v4M15 3v4M9 14.5l2.2 2.2 4-4.4",
  program: "M4 5h16v14H4zM4 10h16M4 14.5h16M9.3 5v14M14.7 5v14",
  dersler: "M6 4h12v16H6zM9.5 8.5h5M9.5 12h5M9.5 15.5h3",
  ayarlar: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4",
  geri: "M14.5 5l-7 7 7 7",
  ileri: "M9.5 5l7 7-7 7",
};

export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}

/** Alttan acilan pencere. `build(close)` icerigi dondurur. */
export function sheet(title, build) {
  const dialog = h("dialog", {
    tabindex: -1,
    class: "sheet",
    "aria-label": title,
    onclose: () => dialog.remove(),
    onclick: (e) => e.target === dialog && dialog.close(),
  });
  const close = () => dialog.close();
  dialog.append(
    h("div", { class: "sheet-inner" },
      h("header", { class: "sheet-head" }, h("h2", {}, title), h("button", { class: "quiet", type: "button", onclick: close }, "Kapat")),
      h("div", { class: "sheet-body" }, build(close))),
  );
  document.body.append(dialog);
  dialog.showModal();
  dialog.focus(); // Yoksa tarayici ilk dugmeyi (Kapat) secili gosterir
}

export function confirmSheet(title, text, action, work) {
  sheet(title, (close) => [
    h("p", {}, text),
    h("button", { class: "danger", type: "button", onclick: () => { close(); work(); } }, action),
  ]);
}

let toastTimer;
export function toast(text) {
  const box = document.getElementById("toast");
  box.textContent = text;
  box.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("on"), 4500);
}

export const field = (label, input, hint) => h("label", { class: "field" }, h("span", {}, label), input, hint && h("small", {}, hint));

/** Gonderilirken dugmeyi kilitleyen, hatayi altina yazan form. */
export function form(kids, action, onSubmit) {
  const error = h("p", { class: "error", role: "alert" });
  const button = h("button", { class: "primary" }, action);
  const submit = async (e) => {
    e.preventDefault();
    error.textContent = "";
    button.disabled = true;
    try {
      await onSubmit(new FormData(e.target));
    } catch (err) {
      error.textContent = err.message;
    }
    button.disabled = false;
  };
  return h("form", { novalidate: true, onsubmit: submit }, kids, error, button);
}

export const fmtTime = (ms) => new Date(ms).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
export const fmtDate = (ms) => new Date(ms).toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
export const fmtDay = (ms) => new Date(ms).toLocaleDateString("tr-TR", { weekday: "long" });
