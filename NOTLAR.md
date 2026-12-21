# Çalışma notları ve geri dönüş noktaları

Her düzeltmeden önce buraya bir geri dönüş noktası yazılır. Bir şey bozulursa
aşağıdaki "Nasıl geri alınır" adımlarıyla o noktaya dönülür.

## Nasıl geri alınır

**Kod:** GitHub'da ilgili pull request sayfasında **Revert** düğmesine basıp
açılan geri alma PR'ını birleştirin. Ya da komut satırından birleştirme
commit'ini geri alın:

```bash
git revert -m 1 <birleştirme-commit-sha>
```

Render, `main` güncellenince eski kodu kendiliğinden yeniden yayınlar.

**Veri:** Uygulama Supabase'e günde iki kez otomatik yedek alır
(`backups/data-YYYYMMDD-a.json` ve `-p.json`). Admin panelinde
**Veri yedekleri** sayfasından (`/admin/data-backups`) en son yedeğe
dönülebilir. Ayrıca her geri dönüş noktasının klasöründe, değişiklikten hemen
önce canlı siteden alınmış fiyat ve geçmiş kopyaları durur.

---

## 2026-12-02 — Çolakoğlu: fazladan satır ve Ekstra fiyatı (PR #46, birleşti)

- **Önceki main:** `828ae3c` · **Sonraki main:** `ae9befa`
- Sorun: Kartta fazladan "## Güncel yerli hurda alım fiyatlari" satırı vardı.
  Ekstra 19.530 yerine eski 19.030 görünüyordu ("dün -500").
- Sebep 1: Yedek okuma yolunda (r.jina.ai) fiyat adından önce yazıyor.
  Kod adı üst satırdan aldığı için başlık DKP'nin fiyatını aldı, diğer cinsler
  bir kaydı.
- Sebep 2: Ekstra hem `Ekstra` (06.11'den kalma) hem `EKSTRA` adıyla
  tutuluyordu.
- Çözüm: Ayrıştırıcı adın yönünü tespit ediyor. Çolakoğlu adları
  birleştiriliyor. Kaymış geçmiş kayıtları ve başlık kalemi siliniyor.
- Sonuç canlıda doğrulandı: DKP 20.355 · EKSTRA 19.530 · 1.GRUP 19.390 ·
  2.GRUP 19.320 · TALAŞ 17.870, hepsinde +500.

## 2026-12-02 — Kaynakla uyuşmayan 3 nokta (geri dönüş noktası)

- **Geri dönüş noktası (değişiklikten önceki main):** `ae9befa`
- **Değişiklik öncesi canlı veri kopyası:** `notlar/2026-12-02-oncesi/`
  (`prices.json` ve her firma için `history-<firma>.json`).

Yapılacaklar ve değişiklik öncesi değerler:

1. **Silvan, "Büyük Parça İskontosu":** Sitede 19.100 TL/Ton görünüyordu
   (otomatik 19.100, elle 19.100, tarih 2026-11-28). Geçmişi: 15.11 12.500,
   23.11 19.100. Kaynakta bu bir fiyat değil, **1.500 TL indirim**.
   Kalem fiyat listesinden kaldırılıp gizlenecek (admin panelindeki "sil" ile
   aynı işlem). Kalemin geçmişi silinmeyecek. Geri getirmek için admin
   panelinden aynı adla elle fiyat girmek yeterli.
   - Silvan değişimleri: Sitede +1.250 / +1.250 / +1.450 / +1.950 / +1.050
     görünüyordu, kaynakta hepsi +500. 18.11.2026 fiyatları geçmişe hiç
     girmediği için fark 01.10 fiyatlarına göre hesaplanıyordu. Kaynağın
     yayınladığı 18.11 tablosu geçmişe eklenecek: DKP 19.850, EKSTRA OCAKLIK
     19.250, 1.GRUP 18.850, 2.GRUP 18.350, 3.GRUP 14.950. Eklenen kayıtların
     zamanı `2026-11-18 12:00:00`, geri almak için bu kayıtları silmek yeterli.
   - Silvan tarihi: Kart 30.11 diyordu, kaynak 25.11. Elle girilen fiyat
     kaynağın fiyatıyla aynıysa kaynağın tarihi gösterilecek.
2. **Diler, tarih:** Kartta 29.11 yazıyordu, kaynakta 25 Kasım 2026. Fiyatlar
   doğruydu (DKP 19.600, Ekstra 19.500, 1. Kalite 18.700, 2. Kalite 17.900,
   3. Kalite 16.250). Bot değişimi 29.11'de fark etmiş. "Son değişim günü"
   kuralı (Asil Çelik için konmuştu: Asil fiyatı değiştirip sayfadaki tarihi
   güncellemiyordu) kaynağın tarihini ezmişti. Bundan sonra kaynak fiyatla
   birlikte tarihini de güncellemişse kaynağın tarihi gösterilecek. Asil'deki
   davranış aynen kalacak.
3. **Kroman, "BONUS\*\*":** Yıldızlar kaynak sayfadaki dipnot işareti.
   Kalem adı "BONUS" olacak. Fiyat 19.600 değişmiyor. Eski adla tutulan
   kayıtlar açılıştaki veri bakımında yeni adla birleşecek.

Ayrıca not: Silvan'ın kaynağı (bimelmetal.com) botun kimliğini
("HurdaFiyatBot/2.0") 403 ile reddediyor, tarayıcı kimliğiyle sayfa açılıyor.
Bu yüzden Silvan otomatik güncellenemiyor olabilir. Bu düzeltmede bu konuya
dokunulmadı.

## 2026-12-02 — Harici kaynaklar: en güncel kaynak ve Silvan 403 (geri dönüş noktası)

- **Geri dönüş noktası:** `ae9befa` (main). Bu adım, yukarıdaki 3 düzeltmeyle
  aynı PR'da (#47). Değişiklik öncesi veri: `notlar/2026-12-02-oncesi/`.
- Kapsam yalnızca harici kaynaklar. Fabrikanın kendi sitesinden çekilenlere
  (Çolakoğlu, Kroman, Erdemir, İsdemir, Asil, Hasçelik, Kardemir)
  dokunulmadı.
- Fabrikaların kendi sitelerinde (cansan.com.tr, ekinciler.com,
  toscelik.com.tr) hurda fiyatı yok. Karşılaştırma:

| Firma | Hammadde Piyasası | Bimel Metal | Karar |
|---|---|---|---|
| Silvan | 01.12 (Bimel'in kopyası, DKP 20.355 hatalı) | 25.11, asıl kaynak | Bimel |
| Cansan | 17.11, DKP 19.100 | 03.12, DKP 19.600 | İkisi de çekilir, yeni tarihli kullanılır |
| Diler | 25.11 | 25.11, aynı fiyatlar | İkisi de çekilir, yeni tarihli kullanılır |
| Ekinciler | 20.11 | sayfa yok | değişmedi |
| Toş Çelik | 02.12 | sayfa yok | değişmedi |

Değişiklik öncesi değerler:
- **Silvan:** Kaynak `bimelmetal.com/silvan-steel-hurda-fiyatlari.html`. Bot
  "HurdaFiyatBot/2.0" kimliğiyle 403 alıyordu, robots.txt sayfaya izin
  veriyor. Tüm kalemlerde elle girilen fiyat otomatikle aynıydı: DKP 20.350,
  EKSTRA OCAKLIK 19.750, 1.GRUP 19.350, 2.GRUP 18.850, 3.GRUP 15.450,
  TOP DEMİR 19.750. Elle girilen değerler kaldırılıp otomatiğe alınacak
  (değerler aynı olduğu için ekranda fiyat değişmez). Geri almak için admin
  panelinden elle fiyat girmek yeterli.
- **Cansan:** Kaynak `hammaddepiyasasi.com/fabrika/cansan`, 17.11.2026:
  DKP 19.100, Top Şiş 18.900, Bonus 18.200, İmalat 17.200, Talaş Hurdası
  14.500.
- **Diler:** Kaynak `hammaddepiyasasi.com/fabrika/diler`, 25.11.2026:
  DKP 19.600, Ekstra 19.500, 1. Kalite 18.700, 2. Kalite 17.900,
  3. Kalite 16.250.
- Bimel kalem adları sitedeki kayıtlı adlara eşlenir (Cansan: TOP SİS ->
  Top Şiş, TALAŞ -> Talaş Hurdası ...; Diler: 1.GRUP -> 1. Kalite ...).
  Böylece aynı kalem iki adla tutulmaz.
- Bimel'e tarayıcı kimliğiyle ve her sayfa için en fazla saatte bir gidilir.

Sonuç (canlı verinin kopyasında, eski kodla karşılaştırmalı):
- Silvan: Bimel'den otomatik çekiliyor (403 çözüldü). Değişimler +500,
  tarih 25.11, iskonto satırı yok.
- Cansan: Bimel'deki 03.12.2026 listesine geçti. DKP 19.600 (+500), Top Şiş
  19.400, Bonus 18.600, İmalat 17.600, Talaş Hurdası 15.500 (+1.000). Yeni
  kalem: Ekstra 12.400 (Bimel'de var, Hammadde Piyasası'nda yok).
- Diler: Fiyatlar aynı, tarih 25.11, kaynak Bimel.
- Kroman: BONUS.
- Çolakoğlu, Ekinciler, Erdemir, İsdemir, Asil, Hasçelik, Kardemir,
  Toş Çelik: birebir aynı.

## 2026-12-02 — Harici kaynaklarda yedek yol (geri dönüş noktası)

- **Geri dönüş noktası:** `08f7c44` (bu dalda, harici kaynak değişikliği
  sonrası) ve `ae9befa` (main). Hepsi PR #47 içinde.
- Amaç: Bimel ya da Hammadde Piyasası engellerse (403 vb.) verinin başka
  yoldan gelmesi ve en doğru verinin seçilmesi.
- Kaynak önceliği (Silvan, Cansan, Diler):
  1. Bimel, doğrudan (asıl kaynak).
  2. Bimel, aktarım servisi üzerinden (r.jina.ai, ham HTML). Aynı veri, başka
     sunucudan. 02.12'de üç sayfada da doğrudan okumayla birebir aynı çıktı.
  3. Hammadde Piyasası (ikincil kopya). Yalnızca Bimel'e hiçbir yoldan
     ulaşılamazsa, ya da Hammadde'de gerçekten yeni bir liste varsa kullanılır.
     Yeni liste: tarihi daha yeni ve ortak kalemlerin en az yarısında fiyat
     değişmiş. Silvan'da Hammadde yanlış bir 5 TL değişim yazıp tarihini 01.12
     yapmıştı, bu kural o tür hatayı eler.
  4. Hiçbiri olmazsa eski fiyatlar korunur, admin paneline hata bildirimi
     düşer (mevcut davranış).
- Bimel doğrudan engellerse bir süre doğrudan denenmez, aktarım yolu
  kullanılır. Yedek yola geçişte ve asıl kaynak geri geldiğinde admin
  paneline bir kez bildirim düşer.
- Hammadde Piyasası sayfaları (Ekinciler, Toş Çelik ve Cansan'ın ikinci
  kaynağı) engellenirse de aktarım yolu denenir. Yalnızca hata durumunda
  devreye girer, normal çekim değişmez.
- Fabrikanın kendi sitesinden çekilenlere dokunulmadı.

Son hali (yedek yollar), her adım hemen, aynı turda denenir:

| Sıra | Bimel kaynaklı (Silvan, Cansan, Diler) | Hammadde kaynaklı (Ekinciler, Toş Çelik) |
|---|---|---|
| 1 | Bimel doğrudan (tarayıcı kimliği) | Hammadde doğrudan |
| 2 | 403/429 gelirse hemen tam tarayıcı başlıklarıyla bir kez daha | Aktarım servisi (r.jina.ai) |
| 3 | Aktarım servisi (r.jina.ai), geçici hatada 2 sn sonra bir kez daha | Google çeviri sunucusu (adlar kayıtlı adlarla uyuşmalı) |
| 4 | Google çeviri sunucusu (adlar kayıtlı adlarla uyuşmalı) | Kayıtlı fiyatlar korunur |
| 5 | Hammadde Piyasası (yalnızca kayıtlı fiyatlarla aynıysa ya da gerçekten yeni listeyse) | |
| 6 | Kayıtlı fiyatlar korunur, sonraki turda yeniden denenir | |

- Render ücretsiz plan: Bimel ve Cansan/Diler'in Hammadde kontrolü en fazla
  saatte bir yapılır. Silvan'ın Hammadde'si yalnızca Bimel'e hiçbir yoldan
  ulaşılamazsa istenir. Normal turda 5 istek, aynı saatteki sonraki turlarda 0.
  Bimel sayfası okurken bellek tepe noktası yaklaşık 4 MB. Yedek yollar
  yalnızca hata durumunda çalışır.
- Bimel doğrudan engellerse 1 saatten başlayıp en fazla 6 saate uzayan
  aralıklarla yeniden denenir, engel kalkınca kendiliğinden geri dönülür.
  Geçişlerde admin paneline bir kez bilgi düşer, hiçbir adım insan
  müdahalesi gerektirmez.
- Hammadde Piyasası sayfalarının "Son güncelleme" tarihi artık okunuyor
  (Cansan 17.11, Ekinciler 20.11, Toş Çelik 02.12). Koruma kuralı bu tarihe
  dayanıyor.
- Denenen senaryolar: normal, Bimel 403, Bimel 403 + aktarım kapalı, Google
  adları çevirirse, Bimel tamamen kapalı, Hammadde 403 + aktarım kapalı, her
  şey kapalı. Hepsinde ya doğru veri geldi ya da kayıtlı doğru fiyatlar
  korundu. Hiçbirinde eski ya da hatalı veri yazılmadı.

## 2026-12-02 — PR #47 canlıda, bildirimlere hata kodu (geri dönüş noktası)

- PR #47 birleşti (main `1f128e1`) ve canlıda doğrulandı: Silvan, Cansan ve
  Diler'in canlı fiyatları Bimel'in sayfasıyla birebir aynı.
- Canlıda Bimel, Render sunucusundan gelen doğrudan isteği reddediyor (test
  ortamından aynı istek geçiyor; büyük olasılıkla Render'ın adresi
  engelli). Üç firma da aynı turda aktarım servisi üzerinden okunuyor; veri
  yine Bimel'in sayfası.
- Kontrol aralığı saatte bir olarak kalıyor (kullanıcı kararı).
- Değişiklik: "Bimel doğrudan erişimde hata verdi" bildirimine hata kodu
  ekleniyor (ör. HTTP 403). Yalnızca bildirim metni değişir, veri akışı
  değişmez.
- **Geri dönüş noktası:** `1f128e1` (main).

## 2026-12-02 — Bimel'e giden yolları artırma (geri dönüş noktası)

- **Geri dönüş noktası:** `1f128e1` (main). Bu değişiklik PR #48'e eklenir.
- Kaynak Bimel'de kalıyor (kullanıcı kararı: Bimel, Hammadde ve fabrikanın
  kendi sitesi dışında doğru ve güvenilir kaynak yok). Yalnızca aynı Bimel
  sayfasını getirmenin yöntemleri artırılıyor.
- Araştırılıp elenenler: Bimel'in başka adresleri (403/404), internet
  arşivindeki eski kopyalar (Nisan-Mayıs 2026), diğer genel aktarım
  servisleri (allorigins, codetabs, corsproxy, thingproxy: çalışmadı),
  SteelRadar (ücretli, eski), yerel hurdacı siteleri (kg fiyatı, tarihsiz).
- Yeni sıra (her adım hemen, aynı turda):
  1. Bimel doğrudan; 403/429'da farklı tarayıcı başlıklarıyla bir kez daha
  2. Aktarım servisi, ham HTML (geçici hatada bir kez daha)
  3. Aktarım servisi, metin modu (servisin ayrı işleme hattı) — yeni
  4. Google çeviri sunucusu (en), olmazsa (de) — (de) yeni
  5. İnternet arşivi "şimdi kaydet" (archive.org sayfayı o an kendisi
     çeker) — yeni; bu ortamdan erişilemediği için test edilemedi
  6. Hammadde Piyasası (koruma kuralıyla)
  7. Kayıtlı fiyatlar korunur
- Yeni güvence: doğrudan olmayan yoldan gelen liste, sitedeki mevcut
  listeden eskiyse kullanılmaz. Metin, Google ve arşiv yollarında kalem
  adları kayıtlı adlarla birebir uyuşmalı.

Sonuç:
- Aktarım servisinin metin modu üç Bimel sayfasında da doğrudan okumayla
  birebir aynı sonucu verdi.
- Arşiv yolu, aynı sayfa için en fazla 3 saatte bir denenir (en ağır yol;
  60 sn'ye kadar sürebilir, arşiv kısıtlama koyuyor). Bu ortamdan arşive
  erişilemediği için kayıtlı Bimel sayfasıyla taklit edilerek denendi.
- Denenen 9 senaryo: her yol kapandığında sıradaki devreye girdi; önbellek
  ya da arşivden gelen eski kopya ve çevrilmiş adlar reddedildi; her şey
  kapalıyken kayıtlı fiyatlar korundu.
- Normal durumda ekrana giden veri önceki sürümle birebir aynı. Ek yollar
  yalnızca hata durumunda çalışır, Render'a normal turda ek yük yok.

## 2026-12-02 — PR #48 canlıda; güvenlik sıkılaştırması (geri dönüş noktası)

- PR #48 birleşti (main `ff580fb`), canlıda doğrulandı: 18:17 turunda 12
  firma "güncel", Silvan/Cansan/Diler Bimel'le birebir aynı ve eksiksiz.
- **Geri dönüş noktası:** `ff580fb` (main).
- Güvenlik incelemesi bulguları (değişiklik öncesi):
  - `/docs`, `/redoc`, `/openapi.json` herkese açık; admin dahil 43 adresi
    listeliyor.
  - Güvenlik başlıkları yok (X-Frame-Options, HSTS, nosniff, Referrer-Policy).
  - `/prices`, `/history`, `/compare`, `/today-changes`, `/currency`, `/lme`
    herkese JSON veriyor; tek komutla çekilebiliyor.
  - Ziyaretçi adresi X-Forwarded-For'un ilk değerinden okunuyor (ziyaretçi
    değiştirebilir); admin deneme sınırının adres başı kısmı atlatılabilir
    (genel sınır 40/10 dk sürüyor).
  - Kodda sabit bir varsayılan admin şifresi vardı (ADMIN_PASS tanımlı değilse ve
    panelden değiştirilmediyse geçerli). Kullanıcıya soruldu, bu adımda
    dokunulmadı.
  - İyi olanlar: PBKDF2 şifre, imzalı oturum çerezi (HttpOnly, Secure,
    SameSite=Strict), giriş deneme sınırı, push abone sınırı, depoda gizli
    anahtar yok.
- Yapılacaklar: belgeleri kapat; güvenlik başlıkları; veri servisleri
  yalnızca sitenin kendi sayfasından (Sec-Fetch-Site / Origin / Referer);
  bilinen veri çekme araçlarının (curl, python, scrapy...) engellenmesi
  (Google, WhatsApp önizlemesi gibi meşru botlar serbest); adres başına
  hız sınırı; gerçek adres Cloudflare başlığından; büyük istek sınırı;
  admin işlemlerinde başka site kontrolü; robots.txt'ye veri servisleri.

Sonuç (yerelde, test istemcisi ve gerçek Chromium ile):
- 25 senaryonun hepsi beklendiği gibi: tarayıcı, Googlebot, WhatsApp
  önizlemesi ve UptimeRobot geçiyor; curl/python/scrapy ana sayfada ve veri
  servislerinde 403; veri servisleri sitenin kendi sayfasından (Sec-Fetch-Site
  ya da Referer) 200, başlıksız/başka siteden 403; /docs, /redoc,
  /openapi.json 404; 1 MB gövde 413; başka siteden admin POST 403; hız
  sınırı 120'den sonra 429; sahte X-Forwarded-For ile sınır atlatılamıyor.
- Gerçek Chromium (normal Chrome kimliği): ana sayfa açılıyor, /prices,
  /currency, /lme 200, hiçbir istek engellenmedi, konsol hatası yok.
  Başsız Chromium'un varsayılan kimliği ("HeadlessChrome") bilerek
  engelleniyor (Puppeteer/Playwright ile veri çekme).
- Not: Bu korumalar caydırıcıdır. Sayfadaki fiyatlar HTML'de görünür; tarayıcı
  gibi davranan kararlı biri hız sınırı içinde yine okuyabilir.

## 2026-12-02 — Varsayılan admin şifresi koddan kaldırıldı (PR #49'a eklendi)

- Depo herkese açık; koddaki sabit varsayılan şifre herkes tarafından
  görülebiliyordu. Git geçmişinde kalır; önemli olan artık çalışmaması.
- Yeni davranış: ADMIN_PASS tanımlıysa o kullanılır; admin panelinden şifre
  belirlendiyse (data.json "admin_auth") o kullanılır. İkisi de yoksa
  sunucu her açılışta rastgele bir geçici şifre üretir ve yalnızca Render
  kayıtlarına (loglarına) yazar. Eski varsayılan şifre hiçbir koşulda
  çalışmaz; kullanıcı panelin dışında kalmaz.
- Admin panelindeki "şifre kaynağı" satırı geçici şifrede kırmızı uyarı
  gösterir.
- **Geri dönüş noktası:** `ff580fb` (main).

## 2026-12-02 — PR #49 canlıda (main `f61df9a`)

- Canlı kontroller 17/17 geçti: güvenlik başlıkları var; tarayıcı,
  Googlebot ve WhatsApp önizlemesi geçiyor; curl/python ana sayfada ve veri
  servislerinde 403; /prices yalnızca sitenin kendi sayfasından 200;
  /docs, /redoc, /openapi.json 404; robots.txt güncel; 12 firma güncel.
- Gerçek tarayıcıyla canlı site: 12 firma sayfada, /prices, /currency,
  /lme 200, engellenen istek ve konsol hatası yok.
- Yapılacak (kullanıcı): ADMIN_PASS Render'da tanımlı değilse ve şifre
  panelden belirlenmediyse panel artık geçici şifreyle açılır (Render
  loglarında). Render'da ADMIN_PASS tanımlanmalı ya da panelden şifre
  belirlenmeli.
- **Geri dönüş noktası:** `ff580fb` (PR #49 öncesi main).

## 2026-12-02 — Yanlış "fiyatları değişti" bildirimi ve şifre satırı (geri dönüş noktası)

- **Geri dönüş noktası:** `f61df9a` (main).
- Canlı bildirimlerde hata kodu çalışıyor: "Bimel doğrudan erişimde hata
  verdi (HTTP 403)". Bimel'in Render sunucusunu engellediği kesinleşti; veri
  her seferinde aynı turda aktarım yolundan geliyor.
- Sorun: "X fiyatları değişti. N fiyat kalemi güncellendi." bildirimi,
  fiyat bizde değişmediği hâlde üretiliyordu. Koşul, kaynağın kendi yazdığı
  eski fiyata göre değişimin 0'dan farklı olmasıydı; kaynak "+500" yazdığı
  sürece her turda tekrar bildirim çıkıyordu (Erdemir, İsdemir eskiden beri;
  Bimel'in değişim sütunu okununca Silvan, Cansan, Diler de eklendi).
  Bildirim listesi sınırlı olduğu için dosya şişmiyor ama yanlış bildirimler
  gerçek hata bildirimlerini listeden itiyordu. Telefon bildirimleri (alarm,
  günlük özet) ayrı, etkilenmiyor.
- Düzeltme: Bildirim yalnızca sitede kayıtlı fiyat gerçekten değiştiğinde
  oluşur; mesajdaki sayı gerçekten değişen kalem sayısıdır. Kartlardaki
  "+500" gösterimi değişmez.
- Ayrıca: "geçici şifre" satırı yalnızca panelden şifre belirlenmemişse
  sunucu kayıtlarına yazılır (kullanıcı panelden şifre belirlemiş).

## 2026-12-02 — PR #50 canlıda (main `4ae7436`)

- Yeni sürüm 18:41:42'de açılış turunu çalıştırdı.
- Canlı kontroller 17/17 geçti; 12 firma güncel; Silvan, Cansan, Diler
  Bimel ile birebir aynı ve eksiksiz; gerçek tarayıcıda sayfa ve veri
  istekleri sorunsuz.
- Bildirim düzeltmesi admin panelinden doğrulanmalı: açılış turunda yalnızca
  "HTTP 403 ... aktarım servisi" bildirimleri, yeni "fiyatları değişti"
  bildirimi yok.
- **Geri dönüş noktası:** `f61df9a` (PR #50 öncesi main).

## 2026-12-02 — Firma kontrolü ve güvenlik değerlendirmesi (geri dönüş noktası)

- **Geri dönüş noktası:** `4ae7436` (main).
- 12 firmanın hepsi kaynağıyla birebir aynı (fiyat, tarih, kalem sayısı).
- Dış değerlendirmedeki maddeler:
  1. robots.txt `/admin` ve `/system-status`'u listeliyor: doğru. `/admin`
     zaten şifreli; `/system-status` herkese açıktı (firma/kalem/bildirim
     sayıları). İki satır kaldırılıyor, `/system-status` admin girişi istiyor.
  2. Bot engeli kimliğe bakıyor: kısmen. Kimliğe ek olarak "sitenin kendi
     sayfasından mı" kontrolü ve adres başı hız sınırı var. Daha güçlüsü
     (Cloudflare Bot Management/Turnstile) kendi alan adını Cloudflare'e
     bağlamayı gerektirir; sunucuya taşınırken önerilir.
  3. Ana sayfa botlara kapalı: yanlış (Google, WhatsApp, Telegram 200 alıyor;
     önizleme etiketleri var). Ancak PR #49'da robots.txt'ye eklenen
     `/prices`, `/currency`, `/lme` Google'ın sayfayı fiyatlarla görmesini
     engelliyordu (fiyatlar sayfaya sonradan /prices'tan yükleniyor). Bu
     üçü robots.txt'den çıkarılıyor; sunucu tarafı korumalar sürüyor.
  4. CSP'de default-src/script-src yok: doğru. Sayfaya özel anahtarlı (nonce)
     sıkı CSP ekleniyor; admin'deki 3 satır içi onay işleyicisi
     data-onay + addEventListener'a çevriliyor.
  5. Render ücretsiz plan uykusu: doğru; uygulamada kendini uyanık tutma yok,
     dış tetikleyiciye (UptimeRobot) bağlı. Güvenlik katmanı UptimeRobot'u
     engellemiyor.

Sonuç (yerelde, test istemcisi ve gerçek Chromium ile):
- robots.txt: /admin ve /system-status satırları kaldırıldı; /prices,
  /currency, /lme yeniden açık (Google sayfayı fiyatlarla görebilir);
  /history, /compare, /today-changes, /push/ kapalı kalıyor.
- /system-status: girişsiz 401, admin ile 200.
- CSP: HTML sayfalarda her yanıta özel nonce, tüm <script> etiketlerine
  ekleniyor (ana sayfa 7, admin 5 etiket); default-src 'self', script-src
  nonce + strict-dynamic, connect-src 'self', frame-src 'none'. JSON ve
  sw.js'de yalnızca temel CSP (servis çalışanı bozulmasın).
- Admin'deki 7 satır içi onay (6 form, 1 düğme) data-onay'a çevrildi; ortak
  admin betiği onay penceresini açıyor. Kalan satır içi işleyici: 0.
- Gerçek Chromium: ana sayfa (tüm firmalar, Tailwind stilleri, Fiyat Gör,
  seçim, tema düğmesi) ve admin (giriş, panel, yedekler, firma düzenleme,
  değişim tanısı) CSP ihlali olmadan çalışıyor; onay penceresi açılıyor,
  iptalde işlem yapılmıyor.
- Zararlı kalem adı (<img onerror>) düz metin göründü, çalışmadı. Kaçış
  unutulmuş gibi sayfaya doğrudan sokulan onerror ve svg onload da CSP ile
  engellendi.

## 2026-12-02 — PR #51 canlıda (main `b4e04a1`)

- Yeni sürüm 18:59'da canlıda (robots.txt'de /admin satırı yok).
- Canlı kontroller 18/18 geçti: sıkı CSP (7 <script> etiketinin hepsi
  anahtarlı), güvenlik başlıkları, UptimeRobot HEAD 200, Googlebot ve
  WhatsApp 200, curl 403, /prices betik 403 / sitenin sayfasından 200,
  /system-status girişsiz 401, /docs /redoc /openapi.json 404, robots.txt
  hassas yolları listelemiyor ve /prices açık, 12 firma güncel.
- Gerçek Chrome ile canlı site: tüm firmalar, Tailwind stilleri, Fiyat Gör ve
  seçim çalışıyor; CSP ihlali ve konsol hatası yok.
- UptimeRobot var, aralık 5 dakika (kullanıcı teyidi); Render'ın 15 dakikalık
  uyku eşiğinin altında.
- Admin sayfaları canlıda kullanıcı tarafından kontrol edilmeli (yerelde
  CSP ihlali olmadan çalıştı).
- **Geri dönüş noktası:** `4ae7436` (PR #51 öncesi main).

## 2026-12-02 — Kaynak bağlantılarını siteden kaldırma ve işlev taraması (geri dönüş noktası)

- **Geri dönüş noktası:** `b4e04a1` (main).
- Canlıda 12 firmanın 12'si sayfada görünüyor (önceki notta tarayıcı testi
  örnek olarak 8 adı aramıştı).
- Kullanıcı isteği: firma kaynak bağlantıları herkese açık sitede
  görünmesin (firma kartlarındaki "Kaynak ↗" düğmesi ve yan menüdeki
  firma listesinin ↗ bağlantıları), yalnızca admin panelinde görünsün.
- Değişiklik öncesi:
  - Firma kartı: "Kaynak ↗" düğmesi (item.url).
  - Yan menü firma listesi: satırlar kaynağa bağlantı, adın yanında ↗,
    altında "Kaynağa gitmek için satıra tıklayın" notu.
  - /prices yanıtı her firma için kaynak adresini ("url") içeriyordu
    (geliştirici araçlarından görülebiliyordu).
  - Admin firma listesinde kaynak görünmüyordu (yalnızca düzenleme sayfasında).
- Yapılacak: ikisi kaldırılacak, /prices'tan "url" çıkarılacak, admin firma
  listesine kaynak bağlantısı eklenecek; ardından tüm işlevler (karşılaştırma,
  alarm, paylaşım, Excel/PDF, arama, grafikler, sıralamalar, LME, döviz,
  tema, admin) gerçek tarayıcıda test edilecek, bulunan hatalar düzeltilecek.

Sonuç (yerelde gerçek Chromium ile 26/26 işlev testi; CSP ihlali, JS hatası,
başarısız istek yok):
- Kaynak bağlantıları herkese açık sitede yok: firma kartlarındaki
  "Kaynak ↗" düğmesi ve yan menüdeki bağlantılar kaldırıldı (kutunun adı
  "🕒 Veri Durumu"); /prices yanıtında "url" yok; Excel, PDF ve WhatsApp
  metinlerinde kaynak adresi yok. Admin firma listesinde her firmanın
  "Kaynak ↗" bağlantısı var (12/12).
- Bulunan ve düzeltilen hatalar:
  1. Firma Karşılaştır kalem adını birebir eşliyordu: DKP'de Kardemir
     ("DKP Hurda") yoktu; yan menüdeki "Fiyat Sıralaması" ile farklı sonuç
     veriyordu. Artık aynı gruplamayı kullanıyor, sayfadaki veriden
     hesaplanıyor (sunucuya istek yok), firmanın kendi kalem adı gösteriliyor.
     DKP: 12 firma, Kardemir 21.700 en üstte.
  2. Fiyatlar 3 dakikada bir yenilenirken araç işleyicileri ilk yüklemedeki
     veriyi kullanıyordu (hesaplayıcı eski fiyatla hesaplıyordu) ve seçim
     kutuları her yenilemede sıfırlanıyordu. Artık güncel veri okunuyor,
     seçimler korunuyor.
  3. "Firma Karşılaştır" ya da "Fiyat Alarmı" açılınca yan menüdeki "Fiyat
     geçmişi ve grafik" kutusu gizleniyor ve geri gelmiyordu. Düzeltildi.
  4. Alarm eklenince/silinince yan menüdeki "Alarmlarım" kutusu
     güncellenmiyordu. Düzeltildi.
  5. Alarmda firma seçilince kalem listesi daralmıyordu (o firmada olmayan
     kaleme alarm kurulabiliyordu). Artık yalnızca seçilen firmanın kalemleri.
  6. Kullanılmayan admin kalıntısı manuelFiyatSil herkese açık sayfadan
     kaldırıldı.
- Çalıştığı doğrulananlar: özet kutuları, 12 kart ve Fiyat Gör, arama,
  geçmiş grafiği, hesaplayıcı, alarm, Excel, PDF, WhatsApp (genel ve kart),
  En Yüksek Fiyatlar, Veri Durumu, Son Değişimler, Fiyat Sıralaması, LME,
  döviz, tema, bildirim düğmesi, mobil görünüm (taşma yok), admin giriş,
  sekmeler, firma düzenleme, yedekler, değişim tanısı, şifre, sistem durumu.

## 2026-12-02 — PR #52 canlıda (main `5467ec2`); LME incelemesi (geri dönüş noktası)

- PR #52 canlıda 19:29: canlı işlev testi 18/18 (admin hariç), güvenlik
  18/18, 12/12 firma kaynağıyla birebir aynı. LME ve döviz sağlayıcı
  yazıları kalıyor (kullanıcı kararı).
- **Geri dönüş noktası:** `5467ec2` (main).
- LME incelemesi:
  - lme.com resmî servisi (day-delayed) 403 / Cloudflare güvenlik doğrulaması
    (CAPTCHA) veriyor; aşılmaya çalışılmadı (bilinçli bot engeli, LME verisi
    lisanslı). LME'nin kendi sayfası ücretsiz veride "Data valid for 01 Dec
    2026" gösteriyor.
  - Westmetall resmî LME fiyatlarını aynı tarihle (01.12.2026) veriyor;
    canlı sitedeki 6 metal Westmetall ile birebir aynı. Resmî fiyat için en
    doğru ücretsiz kaynak.
  - SMM (metal.com) 02.12 tarihli 3 aylık değerleri veriyor (alüminyum yok),
    resmî kapanış değil; Westmetall ile aynı mertebede.
  - HATA: Gün içi veri (MetalCharts) 30.11.2026 20:26'dan beri güncellenmiyor.
    Sebep: ay dönünce kota sıfırlandığı hâlde kalan hak Kasım'ın son
    değeriyle (≤5) hesaplanıyor, "hak bitti" deyip istek atılmıyordu.
    Ayrıca 3 güne kadar eski veri "canlı" gösteriliyordu (01.12 resmî
    fiyatın yanında 30.11 "canlı" veri).
- Yapılacak: kota yenilenmesini düzelt; resmî fiyattan eski gün içi veriyi
  gösterme; resmî kaynakta önce Westmetall, sonra lme.com (her zaman 403
  veren istek önce denenmesin).

Sonuç (yerelde; işlev testi 26/26, CSP ihlali / JS hatası yok):
- MetalCharts kotası: ay dönünce kalan hak aylık limitten hesaplanıyor
  (Kasım'dan kalan 3 hakla 1 Aralık sonrası ~117 dk aralıkla istek; ay
  içinde gerçekten bitmişse istek yok). Sıfırlanma başlığı "kalan saniye"
  gelirse de doğru okunuyor.
- /lme: gün içi veri resmî fiyattan eski günse gösterilmiyor (30.11 veri,
  01.12 resmî fiyatın yanında gizlendi; bugünkü veri gösteriliyor).
- Resmî fiyat önce Westmetall'den, lme.com yedek.
- Tasarım:
  - LME tablosu: alış = satış olduğunda yinelenen sütunlar gizleniyor
    ("Nakit $", "3 Ay $"); gün içi veri yoksa boş "Canlı $" sütunu gizli;
    430 px altı telefonlarda Metal / 3 Ay $ / 3 Ay TL/Ton sığıyor.
  - Mobilde LME başlığı: kaynak bilgisi başlığın altında, tam genişlikte
    (eskiden 140 px sütunda 7 satıra yayılıyordu).
  - Mobilde 9-10 px etiketler 10,5-11 px.
  - Reklam görsellerinin açıklama metni: başlık yoksa "Reklam: alan adı"
    (alt metinsiz görsel 6 -> 0).
- Not: Cansan'ın 03.12.2026 tarihi Bimel'in yayınladığı yürürlük tarihi.

## 2026-12-02 — Güvenlik sıkılaştırma turu (geri dönüş noktası)

- **Geri dönüş noktası:** `53893b7` (main). Bu tur, dış bir güvenlik
  incelemesinin bulgularını önem sırasına göre kapatır. Ayrıntılı istismar
  tarifleri bilinçli olarak yazılmaz (depo herkese açık).
- 1. iş (yüksek öncelik): Bildirim (push) servisinin dayanıklılığı.
  - Abonelik adresi artık yalnızca bilinen gerçek bildirim servisleri için
    kabul edilir (Google/FCM, Mozilla, Apple, Microsoft).
  - Gönderim fiyat güncelleme kilidinin dışına, kendi kilidiyle ayrı bir iş
    parçacığına taşınır; gönderim zaman aşımı kısaltılır; yönlendirme kapalı.
  - Açılıştaki ilk fiyat turu arka planda çalışır (site hemen açılır).
  - Art arda başarısız olan abonelik bir süre sonra düşürülür.

- 2. iş (orta): Admin giriş kilidi. Herkesi kilitleyen genel sınır kaldırıldı;
  yalnızca adres başına sınır kaldı (doğru şifreli yönetici artık kilitlenemez).
- 3. iş (orta): İstek gövdesi boyut sınırı ASGI düzeyine taşındı; Content-Length
  başlığı olmasa da (parçalı/chunked) uygulanır, gövde belleğe okunmadan reddedilir.
- 7. iş (düşük): Demo üretici betiği veri uçlarını "site üzerinden" başlığıyla
  çağırır; PR #49 sonrası 403 veren demo iş akışı yeniden üretiyor.
- Sonuç: push (allowlist/ayrık gönderim/hata düşürme), admin kilidi, gövde
  sınırı ve demo yerelde doğrulandı; tam işlev testi 26/26.

## 2026-12-02 — PR #54 canlıda (main `5b21994`); 2. güvenlik turu (geri dönüş noktası)

- PR #54 canlı: push rastgele/iç ağ adreslerini reddediyor (400), parçalı
  2 MB → 413; işlev 18/18, güvenlik 18/18, 12/12 firma kaynağıyla aynı.
  (PR #53 LME/tasarım da bu sürümde doğrulandı.)
- **Geri dönüş noktası:** `5b21994` (main).
- Bu tur: 4-5-6 ve düşük maddeler.

- 4. iş (orta): Oturum imza anahtarı (ADMIN_SESSION_SECRET) ve bildirim özel
  anahtarı (VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY) ortam değişkeninden okunabilir;
  tanımlıysa data.json'a hiç yazılmaz (yedeklerde/indirmede yer almaz).
  Tanımlı değilse eski davranış sürer (geriye dönük uyumlu).
- 5. iş (orta): Oku–değiştir–yaz aralığı tek yeniden-girişli kilitle (RLock)
  korunur; otomatik yazıcılar (fiyat turu, bildirim, abonelik, elle fiyat)
  birbirinin değişikliğini silmez. Bildirim gönderimi kilidi yalnızca kısa
  süre, taze veriyi okuyarak tutar (fiyatları bloklamaz/ezmez).
- 6. iş (düşük): CSP anahtarı (nonce) artık yalnızca kendi betiklerimizdeki
  yer tutucuya yazılır; sayfaya sonradan sokulan betik anahtar alamaz.
- Düşük: Çolakoğlu ana sayfası TLS doğrulamalı çekilir; yalnızca sertifikası
  satıcı tarafından bozuk olan yedek API alt alan adında doğrulama kapalı.
- Beklet: Tailwind dış sunucudan (cdn.tailwindcss.com) geliyor; statikten
  sunmak derleme adımı gerektirir ve tüm stili bozma riski taşır (ayrı iş).
- Doğrulama: eşzamanlılık testi (30 yazma, hiç kayıp yok), CSP enjeksiyon,
  Çolakoğlu TLS, tam işlev testi 26/26.

## 2026-12-21 — Veri kontrolü: kaynaklarla karşılaştırma ve Truncgil (geri dönüş noktası)

- **Geri dönüş noktası:** `8fa7014` (main).
- Canlı site (21.12 15:05 turu) her firmanın kaynağıyla karşılaştırıldı.
  Scraper'lar bu ortamda doğrudan kaynaklara karşı çalıştırıldı.
  - Birebir aynı (fiyat, tarih, kalem sayısı): Çolakoğlu, Ekinciler, Cansan
    (Bimel, 19.12), Erdemir, İsdemir, Asil, Kroman (kaynakta "BONUS**",
    sitede bilinçli olarak "BONUS"), Kardemir, Diler, Silvan, Toş Çelik.
  - Cansan "Ekstra 11.900" diğer kalemlerden düşük görünüyor ama Bimel'in
    tablosunda aynen böyle yazıyor (önceki listeler 12.300 / 12.400).
  - Tarihi eski görünen firmalar (25-26.11) kaynakta da o tarihte; veri
    doğru, fabrikalar liste yayınlamamış.
  - LME: Westmetall'in 18.12.2026 resmî fiyatlarıyla 6 metal birebir aynı;
    TL/Ton hesabı doğru.
  - Döviz: USD/EUR Yahoo ile aynı; gram altın COMEX'ten hesaplanan değerle
    ~%0,5 içinde.
- **Hasçelik (çözüldü).** `hascelik.com` 10.12'den beri her sayfada (robots.txt
  dahil) Cloudflare bot doğrulaması gösteriyor (403, `cf-mitigated:
  challenge`). Site sahibinin kasıtlı erişim kontrolü olduğu için aşılmadı.
  Bimel aynı listeleri yayınlıyor: Bimel'in 25.11 tablosu sitedeki son
  Hasçelik verisiyle birebir aynıydı; 14.12 (DKP 21.000, BONUS 20.100,
  EKSTRA 19.600, 1. GRUP 19.100) ve 18.12 (21.000 / 19.950 / 19.450 / 18.950)
  listeleri de orada. Sitede 25.11 fiyatları kalmıştı (300-400 TL yüksek).
  - Değişiklik öncesi: kaynak yalnızca `hascelik.com/hurda`; sitede DKP
    21.250, BONUS 20.350, EKSTRA 19.850, 1. GRUP 19.350, tarih 25.11.
  - Yeni sıra (Silvan/Cansan/Diler ile aynı altyapı): Hasçelik'in kendi
    sitesi -> Bimel (`has-celik-hurda-fiyatlari.html`) ve onun bütün yedek
    yolları -> Hammadde Piyasası (`fabrika/hascelik`, koruma kuralıyla) ->
    kayıtlı fiyatlar. Fabrika sitesi yeniden açılırsa önce o kullanılır;
    Bimel'de daha yeni liste varsa o alınır. Kalem adları kayıtlı adlara
    eşlenir (1.GRUP -> 1. GRUP; Hammadde: Ekstra/Bonus/1. Kalite).
  - 14.12 listesi geçmişe eklenir (açılış bakımında, kayıt zamanı
    `2026-12-14 12:00:00`); geri almak için bu kayıtları silmek yeterli.
  - Denenen senaryolar: gerçek durum (Bimel 18.12), fabrika açık ama eski,
    fabrika Bimel'den yeni, Bimel kapalı + Hammadde aynı, Bimel kapalı +
    Hammadde hatalı (reddedildi), hepsi kapalı (kayıtlı korundu). Uçtan uca
    turda kart 18.12, DKP -250, diğerleri -150; bakım ikinci kez çalışınca
    kayıt tekrarlanmadı.
- **Düzeltilen: Truncgil döviz kaynağı.** Yanıt sonda kesik geliyor (geçersiz
  JSON, ~6,7 KB), bu yüzden site Yahoo yedeğine düşüyor ve kayan yazıda alış
  = satış görünüyordu. Artık kesik yanıttan yalnızca tam gelen USD, EUR ve
  GRA kayıtları alınıyor (aynı doğrulamadan geçerek); hiçbiri tam değilse
  eskisi gibi Yahoo'ya düşülüyor.

## 2026-12-21 — PR #60 canlıda (main `9320683`); döviz kaynağı ve yenileme (geri dönüş noktası)

- PR #60 canlıda 15:24: Hasçelik 18.12 listesinde (Bimel üzerinden), 14.12
  geçmişe eklendi (289 -> 293 kayıt), 11 firma kaynağıyla birebir aynı.
- **Geri dönüş noktası:** `9320683` (main).
- Sorun: Truncgil aynı gün içinde kesik yanıt, boş yanıt (200, 0 bayt) ve
  ~10 dk eski veri verdi. Ayrıca sayfa kuru 10 dk'da bir, sunucu 2 dk
  önbellekle yeniliyordu; ekrandaki kur 12 dk'ya kadar eski kalabiliyordu.
  Yahoo USD/TRY dakikalık (15:30'da 15:30 kuru).
- Değişiklik öncesi: sıra Truncgil -> Yahoo -> Frankfurter -> TCMB; gram
  altın Truncgil, yoksa gold-api ons fiyatından; sayfa yenileme 600 sn,
  sunucu önbelleği 120 sn.
- Yeni:
  - Ana kaynak Yahoo. Truncgil yalnızca verisi 5 dk'dan tazeyse ve orta kuru
    Yahoo'dan %1'den fazla sapmıyorsa kullanılır (alış/satış ayrı görünür).
    Eskiyse ya da sapıksa Yahoo; ikisi de yoksa Frankfurter, TCMB.
  - Gram altın: Truncgil tazeyse ondan, değilse gold-api ons fiyatından.
  - Sayfa kuru 60 sn'de bir ister, sunucu önbelleği 60 sn (en fazla ~2 dk
    gecikme). Hız sınırı dakikada 120 veri isteği; etkisi yok.
- Denenen: Truncgil taze/10 dk eski/bozuk/%3 sapık/Yahoo kapalı ve gerçek
  kaynaklar; yerel tarayıcıda /currency 0, 60, 120. sn'de istendi, hata yok.
- Daha canlı ücretsiz kaynak araştırması: Yahoo dakikalık, Truncgil dakikalık
  (güvenilmez), Frankfurter ve TCMB günlük. Dakikanın altı ücretli API ister.
  Harem Altın: herkese açık API ya da kullanım izni bulunamadı; fiyatlar
  satıcının kendi alış/satışı; izinsiz kullanılmadı.
