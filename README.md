# Ders Takip

Ders programı ve devamsızlık takibi. Adres: https://ders-takip.ders-takip.workers.dev

Tasarım ve kararlar: `docs/2026-12-16-ders-takip-tasarim.md`

## Yapı
- `public/core/`: takvim, devamsızlık hesabı, bildirim listesi (saf mantık)
- `public/`: uygulama ekranları, cihazdaki kopya (`store.js`), çevrimdışı açılış ve bildirim (`sw.js`)
- `src/`: Cloudflare Worker (hesap, eşitleme, dakikalık bildirim gönderimi)
- `migrations/`: D1 veritabanı tabloları

## Komutlar
- `npm test`: testler
- `npm run dev`: yerelde çalıştır
- `npm run deploy`: testleri geçerse internete yükler; telefonlar yeni sürümü kendiliğinden alır
- Yeni tablo eklenince önce: `npx wrangler d1 migrations apply ders-takip --remote`

## Gizli bilgiler
`.dev.vars` içindedir (bildirim anahtarları ve davet kodu), paylaşma. Davet kodunu değiştirmek için dosyada değiştirip `npx wrangler secret bulk .dev.vars` çalıştır.
Bildirim anahtarlarını (`VAPID_*`) değiştirme: kayıtlı telefonlar bildirim almayı bırakır.
