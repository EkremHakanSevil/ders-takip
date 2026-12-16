# Aşama 1: Deneme Bildirimi Uygulama Planı

**Hedef:** Ana ekrana eklenmiş uygulamaya, uygulama kapalıyken, seçilen saatte bildirim düştüğünü gerçek iPhone'da görmek.

**Mimari:** Tek Cloudflare Worker hem uygulama dosyalarını (`public/`) hem küçük API'yi sunar. Telefon bildirim listesini gönderir, D1'de tutulur, dakikalık zamanlayıcı zamanı gelenleri Web Push ile yollar.

**Teknoloji:** TypeScript, Wrangler, D1, Vitest. Web Push şifrelemesi WebCrypto ile yazılır, çalışma anında dış paket yoktur.

**Tasarım:** `docs/2026-12-16-ders-takip-tasarim.md`

**Yürütme:** Bu oturumda, sırayla. Aşama 2 ve sonrası için plan, deneme telefonda başarılı olunca yazılır. Git deposu ve commit, kullanıcı isterse.

## Genel kurallar
- Dosya adları ASCII, ekrandaki metinler Türkçe.
- Gizli anahtar yalnızca `.dev.vars` (yerel, `.gitignore` içinde) ve Cloudflare secret'ında durur; ekrana yazılmaz.
- VAPID `sub` alanı uygulamanın kendi https adresidir, kişisel e-posta kullanılmaz.
- Cloudflare ücretsiz plan sınırları: çağrı başına 50 alt istek, 10 ms CPU.

## Öncelikli riskler (her biri bir testle bağlanır)
1. Telefon uzun süre çevrimdışı: bildirim 4 saat geçerli kalır (`TTL: 14400`).
2. Push servisi geçici hata verir: kayıt silinmez, sonraki dakika tekrar denenir, 2 saatten eskiyse bırakılır.
3. Abonelik ölmüş (404/410): cihaz ve listesi silinir.
4. Liste yeniden gönderilir: eskisinin yerine geçer, çift bildirim olmaz.
5. Yabancı bir adrese istek attırma: yalnızca bilinen push sunucuları kabul edilir.

## Görev 1: Web Push gönderimi
**Dosyalar:** `package.json`, `tsconfig.json`, `.gitignore`, `src/webpush.ts`, `test/webpush.test.ts`

**Arayüz:**
- `encryptPayload(plain: Uint8Array, sub: PushSub, opts?: { salt; serverKeys }): Promise<Uint8Array>` (RFC 8291, aes128gcm)
- `vapidHeader(endpoint: string, keys: VapidKeys, nowMs: number): Promise<string>` (RFC 8292, süre 12 saat)
- `sendPush(sub: PushSub, payload: object, keys: VapidKeys, nowMs: number, fetcher?): Promise<number>` HTTP durumunu döndürür
- `PushSub = { endpoint: string; p256dh: string; auth: string }`
- `VapidKeys = { publicKey: string; privateKey: string; subject: string }`

- [ ] Testler: RFC 8291 Ek A örneği birebir aynı çıktıyı verir; VAPID imzası açık anahtarla doğrulanır, `aud` push sunucusunun kökenidir; istekte `TTL: 14400` ve `Content-Encoding: aes128gcm` vardır.
- [ ] Testler kalır, kod yazılır, `npm test` geçer.

## Görev 2: Liste saklama ve zamanlayıcı
**Dosyalar:** `wrangler.jsonc`, `migrations/0001_init.sql`, `src/api.ts`, `src/dispatch.ts`, `src/index.ts`, `test/api.test.ts`, `test/dispatch.test.ts`

**Arayüz:**
- `GET /api/key` → `{ publicKey }`
- `PUT /api/devices/:id` gövde `{ subscription, reminders: { at: number; title: string; body: string; url: string }[] }` → 204. `id` 32 onaltılık karakter; en çok 500 hatırlatma.
- `parseSync(body: unknown): SyncInput | null` doğrulama
- `dispatchDue(db: Store, send, nowMs): Promise<void>`; tek çağrıda en çok 20 bildirim
- Tablolar: `devices(id, endpoint, p256dh, auth)`, `reminders(id, device_id, at, title, body, url)`

- [ ] Testler: zamanı gelen gönderilir ve silinir, gelecekteki bekler; 500 yanıtında kayıt kalır; 2 saatten eski kayıt gönderilmeden silinir; 410'da cihaz silinir; ikinci eşitleme ilk listenin yerine geçer; `https://example.com` uç noktası reddedilir.
- [ ] Testler kalır, kod yazılır, `npm test` geçer.

## Görev 3: Deneme ekranı
**Dosyalar:** `public/index.html`, `public/app.js`, `public/sw.js`, `public/manifest.webmanifest`, `public/icon-180.png`, `public/icon-512.png`

- [ ] Safari'de açılınca ana ekrana ekleme adımlarını, ana ekrandan açılınca "Bildirimlere izin ver" düğmesini gösterir; izin verilince "1 dakika sonra bildirim gönder" çıkar.
- [ ] Bildirim metni: "Fizik bitti" / "Derse girdin mi?". Dokununca uygulama açılır, "Bildirim çalışıyor" yazar.
- [ ] İzin reddedilmişse Ayarlar yolunu yazar.

## Görev 4: Doğrulama
- [ ] `npx wrangler dev --test-scheduled` ile yerelde: sayfa açılır, eşitleme kaydedilir, `/__scheduled` çağrısı zamanı gelen kaydı işler.
- [ ] Kullanıcı Cloudflare hesabını açıp `npx wrangler login` ile giriş yapar.
- [ ] D1 oluşturulur, göç uygulanır, secret yüklenir, `npx wrangler deploy`.
- [ ] iPhone'da: ana ekrana ekle, izin ver, düğmeye bas, telefonu kilitle. Bildirim 1-2 dakikada gelirse aşama tamam; gelmezse dur ve 2. yolu konuş.
