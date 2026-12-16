// Devam zorunlulugu hesabi ve uyari esigi. Kurallar: docs/2026-12-16-ders-takip-tasarim.md

/** Oturumun durumu: "yes" | "no" | "off" | null. Acik cevap, tatil haftasindan once gelir. */
export function sessionState(session, answers, offWeeks) {
  return answers[session.key] ?? (offWeeks.has(session.week) ? "off" : null);
}

export function courseStatus(sessions, percent, answers, offWeeks, now) {
  let attended = 0;
  let missed = 0;
  let pending = 0;
  const open = [];
  for (const s of sessions) {
    const state = sessionState(s, answers, offWeeks);
    if (state === "yes") attended++;
    else if (state === "no") missed++;
    else if (state === null) {
      open.push(s);
      if (s.endAt <= now) pending++;
    }
  }
  const total = attended + missed + open.length;
  const required = Math.ceil((total * percent) / 100);
  const remaining = open.length;
  const need = Math.max(0, required - attended);
  const budget = total - required - missed;
  const answered = attended + missed;

  // Bu hizla hakkin kacinci kalan derste bitecegi
  const untilOut = missed >= 2 && budget > 0 ? Math.ceil((budget * answered) / missed) : Infinity;
  const exhaustWeek = open[untilOut - 1]?.week ?? null;

  let level = "ok";
  if (total === 0) level = "empty";
  else if (budget < 0) level = "over";
  else if (need === 0) level = "safe";
  else if (budget === 0) level = "none";
  else if (budget === 1 && missed >= 1) level = "last";
  else if (exhaustWeek !== null) level = "pace";

  return {
    level, total, required, attended, missed, remaining, pending, need, budget,
    percent: answered ? Math.round((attended / answered) * 100) : null,
    exhaustWeek: level === "pace" ? exhaustWeek : null,
  };
}

const ONES = ["", "'ine", "'sine", "'üne", "'üne", "'ine", "'sına", "'sine", "'ine", "'una"];
const TENS = ["", "'una", "'sine", "'una", "'ına", "'sine", "'ına", "'ine", "'ine", "'ına"];

/** "4'üne", "6'sına": sayinin okunusuna uygun ek */
export function toOfThem(n) {
  return n + (ONES[n % 10] || TENS[Math.floor(n / 10) % 10] || "'üne");
}

export function statusText(s) {
  const go = `Kalan ${s.remaining} dersin en az ${toOfThem(s.need)} git`;
  switch (s.level) {
    case "empty":
      return { label: "Ders yok", text: "Bu dönemde sayılacak ders görünmüyor." };
    case "over":
      return { label: "Sınırı aştın", text: `Bu hesaba göre ${-s.budget} devamsızlık fazlan var. Hocayla konuş ya da kayıtlarını kontrol et.` };
    case "safe":
      return { label: "Garantide", text: s.required === 0 ? "Bu derste devam zorunluluğu yok." : "Devam şartını doldurdun." };
    case "none":
      return { label: "Hakkın bitti", text: s.remaining === 1 ? "Kalan tek derse gitmen gerekiyor." : `Kalan ${s.remaining} dersin hepsine gitmen gerekiyor.` };
    case "last":
      return { label: "Son hakkın", text: `Bir kez daha kaçırabilirsin, sonrası yok. ${go}.` };
    case "pace":
      return { label: "Dikkat", text: `Bu hızla ${s.exhaustWeek}. haftada hakkın bitiyor. ${go}.` };
    default:
      return { label: "Rahat", text: `${go}, ${s.budget} kez kaçırabilirsin.` };
  }
}
