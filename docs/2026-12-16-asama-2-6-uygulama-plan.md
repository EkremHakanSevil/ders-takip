# Aşama 2-6 Uygulama Planı

**Hedef:** Hesaplı, çok cihazlı, çevrimdışı açılan ders programı ve devamsızlık takibi.

**Mimari:** `public/core/` saf mantık (takvim, devamsızlık, bildirim listesi), ekrandan ve sunucudan bağımsız. `public/store.js` cihazdaki kopya ve eşitleme. `src/` hesap ve veri API'si. Derleme adımı yok; tarayıcı modülleri doğrudan yüklenir.

**Tasarım:** `docs/2026-12-16-ders-takip-tasarim.md`. Aşama 1 telefonda doğrulandı (2026-12-16).

## Veri
Kayıtlar hesap başına `anahtar -> JSON, değişme anı`:
- `term`: `{ start: "YYYY-MM-DD", weeks }`. 1. hafta, başlangıç tarihini içeren Pazartesi haftasıdır; başlangıçtan önceki günler sayılmaz.
- `course:<id>`: `{ name, percent, color, slots: [{ id, day: 1..7, start: "14:00", end: "16:00" }] }`, silinince `null`
- `answer:<dersId>:<slotId>:<hafta>`: `"yes" | "no" | "off" | null`. Gün veya saat düzenlenince cevaplar korunur.
- `offweek:<hafta>`: `true | null`

## Arayüzler
- `core/calendar.js`: `mondayOf`, `weekOf(term, now)`, `sessionsOf(course, courseId, term)` → `{ key, courseId, slotId, week, startAt, endAt }[]`
- `core/attendance.js`: `courseStatus(sessions, percent, answers, offWeeks, now)` → `{ level, total, required, attended, missed, remaining, pending, need, budget, percent, exhaustWeek }`; `level`: `empty | over | safe | none | last | pace | ok`
- `core/reminders.js`: `buildReminders(state, now)` → `{ at, title, body, url }[]`, en yakın 500
- `src/auth.ts`: hesap aç, giriş, kurtarma, şifre, çıkış, cihazlar, hesabı sil
- `src/sync.ts`: `POST /api/sync { since, changes }` → `{ cursor, changes }`
- `src/devices.ts`: `PUT /api/device`, `PUT /api/reminders`

## Öncelikli riskler
1. Dönem ortasında kurulum: onlarca geçmiş ders tek tek sorulmaz, toplu işaretlenir.
2. Bir hesabın isteği başka hesabın verisine dokunamaz.
3. İki cihaz aynı kaydı değiştirir: son değişiklik kalır, gönderim sırasında yapılan değişiklik ezilmez.
4. Yaz/kış saati geçişi ve başka saat dilimi: ders saati yerel saatte sabit kalır.
5. İnternet yokken verilen cevap kaybolmaz.

## Yapım
Her parçada önce test, sonra kod. En sonda iki ayrı tarayıcı oturumuyla: hesap aç, ders ekle, ikinci cihazda gör, cevapla, bildirim listesini kontrol et. Sonra yükle.
