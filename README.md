# Ders Takip

[English](README.en.md)

Devamsızlıktan kalmamak için ders programı ve yoklama takibi; iPhone'da ana ekrana eklenen bir web uygulaması. Ders bitiş saatinde "girdin mi?" bildirimi gönderir, devam zorunluluğuna göre kalan derslerin kaçına gitmek gerektiğini hesaplar ve kalma riskini önceden haber verir.

Canlı sürümde (https://ders-takip.ders-takip.workers.dev) hesap açmak davet kodu ister. Bu nedenle ziyaretçiler uygulamayı incelemek için aşağıdaki ekran görüntülerine bakabilir.

## Ekran görüntüleri

Görüntülerdeki dersler ve kayıtlar örnektir.

<p>
<img src="docs/ekran/bugun.png" width="200" alt="Bugün ekranı">
<img src="docs/ekran/program.png" width="200" alt="Haftalık program ekranı">
<img src="docs/ekran/dersler.png" width="200" alt="Dersler ekranı">
<img src="docs/ekran/ders.png" width="200" alt="Ders detayı ve yoklama geçmişi ekranı">
</p>

## Özellikler

- Ders bitiş saatinde telefonun yerel saatine göre "derse girdin mi?" bildirimi gönderir; "Son hak" veya "Hak bitti" durumlarında dersten 1 saat önce uyarı verir.
- Her ders için devam yüzdesini, gitmesi gereken en az ders sayısını, kalan devamsızlık hakkını ve tempo uyarısını hesaplar.
- Haftalık çizelgede bir haftayı tek dokunuşla "ders yok" (tatil, vize) olarak işaretler; verilen cevaplar sonradan değiştirilebilir.
- İnternet olmadan açılır ve yoklama cevabı alır; bağlantı gelince kayıtları ve bildirim listesini eşitler.
- Kullanıcı adı ve şifreyle hesap açılır, e-posta istenmez; şifre unutulursa hesap açılırken bir kez gösterilen kurtarma kodu kullanılır. Kayıtlar cihazlar arasında eşitlenir.
- Ana ekrana eklenen web uygulaması olarak çalışır; App Store yayını veya haftalık yenileme istemez.

## Devamsızlık hesabı

Her ders için hesaplama şu formülle yapılır ("yapılmadı" işaretlenen dersler hariç tutulur):

- `N`: dönemdeki toplam ders sayısı
- `p`: devam zorunluluğu yüzdesi
- `R`: `yukarı yuvarla(N x p / 100)` (gidilmesi gereken toplam ders)
- `A`: girilen ders sayısı
- `M`: girilmeyen ders sayısı
- `K`: kalan ders sayısı (gelecek dersler ve cevap bekleyenler)
- Gitmesi gereken = en az 0 olacak şekilde `R - A`
- Kalan hak = `(N - R) - M`
- Şu anki devam = `A / (A + M)` (hiç cevap yoksa gösterilmez)

Örnek: 14 hafta, haftada 1 ders ve %60 zorunlulukta `R = 9` olur. 8. hafta sonunda `A = 5` ve `M = 3` ise devam oranı %63, kalan 6 dersin en az 4'üne gitmesi gerekir ve kalan hak 2'dir.

## Teknik kararlar

- **Cloudflare Worker + D1:** Uygulama dosyalarını, API'yi, dakikalık bildirim zamanlayıcısını ve veritabanını ücretsiz planda tek yerden çalıştırmak için seçildi.
- **Çalışma anında dış paket yok:** `package.json` yalnızca geliştirme bağımlılıkları içerir; Worker ve tarayıcı tarafı harici çalışma zamanı paketi olmadan çalışır.
- **Web Push şifrelemesi WebCrypto ile:** Dış pakete gerek kalmasın diye şifreleme ve VAPID imzası yerleşik `crypto.subtle` ile yazıldı; çıktı, RFC 8291'deki örnekle birebir karşılaştırılarak test edilir.
- **Cihazda PBKDF2:** Şifre türetme işlemi (PBKDF2-SHA-256, 600.000 tur) ücretsiz Worker planındaki 10 ms işlemci sınırını aşmamak için cihazda yapılır.
- **Çevrimdışı çalışma ve son değişiklik kazanır eşitleme:** Uygulama internetsiz ortamda da açılıp cevap alabilsin ve aynı kayıt iki cihazda değişirse en son yapılan değişiklik geçerli olsun diye kayıt bazlı eşitleme kullanılır.

## Klasör yapısı

- `public/core/`: takvim, devamsızlık hesabı ve bildirim listesi (saf mantık)
- `public/`: uygulama ekranları, cihazdaki kopya (`store.js`), çevrimdışı açılış ve bildirim (`sw.js`)
- `src/`: Cloudflare Worker (hesap, eşitleme ve dakikalık bildirim gönderimi)
- `migrations/`: D1 veritabanı tabloları
- `scripts/`: `make-keys.mjs` (VAPID anahtar üretimi) ve `stamp.mjs` (çevrimdışı saklanacak dosyaların listesi ve sürümü)
- `docs/`: tasarım ve kararlar

## Kendi kopyanı kurma

Node.js ve ücretsiz bir Cloudflare hesabı gerekir.

1. Bağımlılıkları kur:

```sh
npm install
```

2. VAPID anahtar çiftini üret (`.dev.vars` dosyasını oluşturur):

```sh
npm run keys
```

3. Oluşan `.dev.vars` dosyasının içine kendi davet kodunu ekle. Kodu büyük harfle yaz ve tahmin edilmesi zor bir şey seç; uygulama girilen kodu büyük harfe çevirip karşılaştırır:

```env
INVITE_CODE=SENIN-DAVET-KODUN
```

4. Cloudflare'e giriş yap ve kendi D1 veritabanını oluştur. Sonra `wrangler.jsonc` içindeki `database_id` değerini komutun verdiği kimlikle, `VAPID_SUBJECT` değerini kendi uygulamanın https adresiyle değiştir:

```sh
npx wrangler login
npx wrangler d1 create ders-takip
```

5. Yerel ve uzak veritabanı tablolarını kur:

```sh
npx wrangler d1 migrations apply ders-takip --local
npx wrangler d1 migrations apply ders-takip --remote
```

6. Yerelde çalıştır:

```sh
npm run dev
```

7. Gizli değişkenleri Cloudflare üzerine yükle ve uygulamayı yayınla:

```sh
npx wrangler secret bulk .dev.vars
npm run deploy
```

`.dev.vars` dosyasını paylaşma. `VAPID_*` anahtarlarını sonradan değiştirirsen kayıtlı telefonlar bildirim almayı bırakır.

## Testler

Testleri ve tip kontrolünü çalıştırmak için:

```sh
npm test
npm run check
```

`npm test` komutu Vitest ile birim testlerini (devamsızlık hesabı, takvim mantığı ve her isteğin yalnızca kendi hesabının verisine erişmesi dahil), `npm run check` ise TypeScript tip kontrolünü çalıştırır. `npm run deploy` komutu yayınlamadan önce bu iki kontrolü otomatik olarak çalıştırır.

## Lisans

[MIT](LICENSE)
