# Ders Takip: tasarım

Durum: onaylandı (2026-12-16). Aynı gün kullanıcının isteğiyle hesap ve cihazlar arası eşitleme eklendi.

## Amaç
Tek kişinin kendi iPhone'unda kullanacağı ders programı ve yoklama takibi. Ders bitince "girdin mi?" diye sorar, devam zorunluluğuna göre kalan derslerin kaçına gitmek gerektiğini söyler, kalma riskini önceden haber verir.

**Başarı:** Kullanıcı dönem boyunca yoklamadan kalma riskini sürprizle öğrenmez.

**Olmaması gerekenler:** Düzenli bakım istemesi (haftalık yenileme gibi), her gün gereksiz uyarı atması, cevaplanmayan dersi sessizce "gelmedi" sayması.

## Değerlendirilen yollar
1. **Ana ekrana eklenen web uygulaması + küçük bildirim sunucusu (kullanıcı bunu seçti).** Ücretsiz, süresi dolmaz. Bildirim internet ister, cevap uygulamanın içinde verilir.
2. Ücretsiz Apple hesabıyla yüklenen uygulama. İnternetsiz bildirim verir ama 7 günde bir yenilenmesi gerekir.
3. Ücretli Apple hesabı. Yılda bir yenilenir, yıllık 99 dolar. App Store'a yayın hiçbirinde yok.

## Kullanıcının istedikleri
- Kurulumda dönemin kaç hafta olduğu sorulur.
- Dersler ad, gün ve saatle eklenir; her derse devam zorunluluğu yüzdesi girilir.
- Ders bitiş saatinde, telefonun yerel saatine göre "derse girdin mi?" bildirimi gelir.
- Kalmamak için kalan derslerin kaçına gidilmesi gerektiği yazılır.
- Uyarı mesajı olur; eşiği tasarlamak bize bırakıldı.
- Hesap olur: cihaz değişince program ve kayıtlar kaybolmaz, birden çok cihazdan takip edilebilir. Veritabanı ücretsiz olmalı.

## Ekranlar
- **Giriş:** hesap aç (davet kodu, kullanıcı adı, şifre) veya giriş yap. Hesap açılınca kurtarma kodu bir kez gösterilir.
- **Kurulum:** dönem başlangıç tarihi, hafta sayısı, dersler. Bir dersin haftada birden çok günü olabilir. Zorunluluk alanı 70 ile dolu gelir.
- **Bugün:** günün dersleri ve cevap bekleyen dersler.
- **Program:** haftalık çizelge. Bir hafta tek dokunuşla "ders yok" (tatil, vize) yapılabilir.
- **Ders:** durum rengi, devam yüzdesi, gitmesi gereken ve kaçırabileceği ders sayısı, haftalık geçmiş. Her cevap sonradan değiştirilebilir.
- **Ayarlar:** dersleri ve dönemi düzenle, deneme bildirimi gönder, şifre değiştir, bağlı cihazlar, çıkış, hesabı sil.

Cevaplar: Girdim, Girmedim, Ders yapılmadı.

Dönem ortasında kurulursa geçmiş dersler listelenir; "hepsine girdim" denip kaçırılanlar tek tek işaretlenir.

## Hesap
Ders başına:
- N = dönemdeki toplam ders, "yapılmadı" olanlar hariç
- p = zorunluluk yüzdesi
- R = yukarı yuvarla(N x p / 100): gidilmesi gereken toplam
- A = girilen, M = girilmeyen, K = kalan (gelecek dersler + cevap bekleyenler)
- Gitmesi gereken = en az 0 olacak şekilde R - A
- Kalan hak = (N - R) - M
- Şu anki devam = A / (A + M); hiç cevap yoksa gösterilmez

Haftada iki gün olan derste her gün ayrı bir ders sayılır; süreye göre ağırlık yoktur. Cevap bekleyen ders, devamsızlık sayılmaz ama ekranda belirtilir.

Örnek: 14 hafta, haftada 1 ders, %60. R = 9. 8. hafta sonunda A = 5, M = 3: devam %63, kalan 6 dersin en az 4'üne gitmeli, kalan hak 2.

## Uyarı eşiği
Sabit sayı yerine kişinin temposuna bakılır. Yukarıdan aşağı ilk uyan geçerlidir:

| Durum | Koşul | Mesaj |
|---|---|---|
| Sınır aşıldı | Kalan hak < 0 | Bu hesaba göre sınırı aştın. Hocayla konuş ya da kayıtlarını kontrol et. |
| Garantide | Gitmesi gereken = 0 | Devam şartını doldurdun. |
| Hak bitti | Kalan hak = 0 | Kalan 4 dersin hepsine gitmen gerekiyor. |
| Son hak | Kalan hak = 1 ve M >= 1 | Bir kez daha kaçırabilirsin, sonrası yok. |
| Tempo | M >= 2 ve M + (M / (A + M)) x K >= N - R | Bu hızla 14. haftada hakkın bitiyor. |
| Rahat | Diğerleri | Kalan 6 dersin en az 4'üne git. |

Tempo haftası: hakkın bitmesi için gereken ders sayısı = yukarı yuvarla(kalan hak / (M / (A + M))); kalan derslerden o sıradakinin haftası.

**Ders öncesi uyarı:** Durum "Son hak" veya "Hak bitti" ise dersten 1 saat önce bildirim gelir. Uyarı, karar hâlâ değiştirilebilirken ulaşır. Diğer durumlarda ders öncesi bildirim yoktur. "Tempo" uyarısı cevap verildiği anda uygulamada gösterilir.

## Bildirim ve veri
- Program ve yoklama kayıtları hesapta (sunucudaki D1 veritabanı) tutulur; her cihazda bir kopyası bulunur. Bu, ilk tasarımdaki "kayıtlar yalnızca telefonda kalır" kararının yerine geçer.
- Eşitleme kayıt bazındadır (her ders ve her cevap ayrı). Aynı kayıt iki cihazda değişirse son yapılan değişiklik geçerlidir.
- Cihaz, gelecek bildirimlerin saatini ve hazır metnini sunucuya gönderir; liste hesaptaki bütün cihazlar için yenilenir. Bildirim, izin verilmiş her cihaza gider.
- Saatler telefonun saat dilimine göre hesaplanır; dilim değişirse uygulama açılınca liste yenilenir.
- Sunucu her dakika zamanı gelenleri gönderir. Gönderilen bildirim tekrar gönderilmez.
- Uygulama internetsiz açılır ve cevap alır; kayıtlar ve bildirim listesi internet gelince eşitlenir.
- Uygulamayı silmek kayıtları silmez; tekrar giriş yapınca geri gelir. Yalnızca henüz eşitlenmemiş cevaplar kaybolur.

## Hesap
- Kullanıcı adı + şifre. E-posta istenmez.
- Şifre unutulursa kurtarma koduyla veya açık olan başka bir cihazdan yenilenir. İkisi de yoksa hesap geri alınamaz; bu, hesap açılırken söylenir.
- Hesap açmak davet kodu ister; adresi bulan biri hesap açamaz.
- Şifre sunucuya düz gitmez: cihazda PBKDF2-SHA-256 ile (600.000 tur) türetilir, sunucu türetilen değerin tuzlu özetini saklar. Ağır hesabın cihazda yapılması ücretsiz planın 10 ms işlemci sınırı içindir.
- Yanlış denemeler sınırlanır (15 dakikada 10). Oturum anahtarının sunucuda yalnızca özeti durur.
- Her istek yalnızca kendi hesabının verisine erişir; bu testle kanıtlanır.

## Teknik seçimler (bizim kararımız)
- Tek Cloudflare Worker: uygulama dosyaları, küçük API, dakikalık zamanlayıcı; hesaplar, kayıtlar ve bildirim listesi için D1.
- TypeScript; hesap ve takvim mantığı ekrandan ayrı, testli modüllerde.

## Yapım sırası
1. Deneme bildirimi: boş uygulama + zamanlanmış tek bildirim, gerçek telefonda, hesapsız. Gelmezse dur ve 2. yolu konuş.
2. Devamsızlık hesabı ve takvim mantığı, testlerle.
3. Hesap, giriş ve eşitleme, testlerle.
4. Ekranlar.
5. Ders sonu ve ders öncesi bildirimler.
6. İki cihazda baştan sona kontrol.

## Kullanıcının yapacakları
Ücretsiz Cloudflare hesabı açmak ve giriş yapmak; uygulamayı Safari'den ana ekrana eklemek; bildirime izin vermek. Bilgisayara Node.js kurulması gerekir.

## Kapsam dışı
E-postayla şifre sıfırlama, Google/Apple ile giriş, App Store, not ve ödev takibi, süreye göre ağırlıklı devamsızlık.
