# Defter · Ön Muhasebe

Bilgisayarınızda çalışan, internet gerektirmeyen ön muhasebe programı. Hurda ve
metal ticaretine uygun (ton/kg birimleri, KDV istisnası, gerektiğinde KDV
tevkifatı) ama her küçük işletmede kullanılabilir.

**KDV:** Oran her ürün kartında ve her fatura kaleminde ayrı seçilir (%0, %1,
%10, %20). Hurda teslimleri için %0 seçin; varsayılan oran %0'dır ve
Ayarlar'dan değiştirilebilir. KDV'si %0 olan kalem içeren faturalara istisna
notu yazılır (varsayılan: "KDV Kanunu 17/4-g maddesi gereğince KDV'den
istisnadır.", Ayarlar'dan değiştirilebilir). Nakliye gibi KDV'li hizmetler
aynı faturada %20 ile yer alabilir.

## Kurulum ve açma

Defter, adres çubuğu ve sekmesi olmayan **kendi penceresinde** açılan bir
masaüstü uygulamasıdır. Görev çubuğunda kendi simgesi olur; pencereyi
kapatınca program da kapanır. Program zaten açıkken tekrar açarsanız yeni bir
kopya başlamaz, yeni bir pencere açılır. Pencere için bilgisayardaki Microsoft
Edge ya da Google Chrome kullanılır (Windows 10/11'de Edge hazır gelir); ikisi
de yoksa varsayılan tarayıcıda açılır.

**A) Defter.exe (Python gerekmez, Windows):**
GitHub'da **Actions → "Defter Windows uygulaması" → son başarılı çalışma →
Artifacts → Defter-Windows** dosyasını indirin, zip'ten çıkan `Defter.exe`'yi
istediğiniz klasöre koyup çift tıklayın. Açılınca Ayarlar → **Masaüstü ve Başlat
menüsü kısayolu oluştur** düğmesine basın. İlk açılışta Windows SmartScreen
"tanınmayan uygulama" uyarısı verebilir: **Ek bilgi → Yine de çalıştır**.

**B) Python ile (Windows, macOS, Linux):** Python 3.8 veya üstü yeterlidir.
- Windows: `Baslat.bat` ya da `defter.pyw` dosyasına çift tıklayın (konsol
  penceresi açılmaz). Sorun giderirken `Konsolda_Baslat.bat` kullanın.
- macOS / Linux: `baslat.command` dosyasına çift tıklayın ya da
  `python3 masaustu.py` yazın.

Gelişmiş: `python sunucu.py` programı konsolda, normal tarayıcıda açar
(`--port`, `--veri <klasör>`, `--tarayici-acma`).

## Neler var

| Bölüm | İçerik |
|---|---|
| Genel bakış | Kasa+banka toplamı, bu ayın satış/alış/giderleri, alacak ve borçlar, 12 aylık gelir-gider grafiği, gider dağılımı, vadesi yaklaşan ve geciken faturalar |
| Faturalar | Satış ve alış faturası, kalemler (ürün, miktar, birim, fiyat, kalem bazında KDV %0/1/10/20), istisna notu, isteğe bağlı KDV tevkifatı (2/10…10/10), vade, otomatik numara (SAT2026000000001), peşin tahsilat, yazdırma, ödeme durumu |
| Cariler | Müşteri/tedarikçi kartları, açılış bakiyesi, güncel bakiye, açık faturalar, borç/alacak ekstresi (yazdır, CSV) |
| Kasa ve banka | Hesaplar, bakiyeler, yürüyen bakiyeli hareket listesi, virman |
| Gelir ve gider | Fatura dışı gelir/giderler, kategoriye göre dağılım |
| Ürünler ve stok | Ürün kartları, alış/satış fiyatları, faturalardan otomatik stok, tahmini stok değeri |
| Raporlar | Dönem seçimi, gelir tablosu, KDV özeti (tevkifat dahil), aylık grafik, ürün bazında alım-satım ve ortalama fiyatlar, en çok çalışılan cariler, CSV |
| Ayarlar | Firma bilgileri, fatura ön ekleri, varsayılan KDV/vade, kategoriler, açık/koyu tema, yedekleme, örnek veri, sıfırlama |

İlk açılışta **Örnek verilerle dene** düğmesiyle hayali bir hurda firmasının
12 aylık kayıtlarını yükleyip programı gezebilirsiniz; sonra Ayarlar'dan
sıfırlayın.

## Veriler ve yedek

- Tüm veriler kullanıcı klasöründe tutulur; program güncellense ya da taşınsa
  da kaybolmaz: Windows'ta `%LOCALAPPDATA%\Defter`, macOS'ta
  `~/Library/Application Support/Defter`, Linux'ta `~/.local/share/defter`.
  Ayarlar → Uygulama → **Klasörü aç** ile açabilirsiniz. (Önceki sürümle
  `muhasebe/veri/defter.db` oluşmuşsa o kullanılmaya devam eder.)
- Her açılışta `yedekler/` klasörüne günlük kopya alınır (son 30 gün).
  Geri yükleme ve sıfırlamadan önce de otomatik kopya alınır.
- Ayarlar → **Yedek indir** ile tüm verileri tek bir `.json` dosyası olarak
  alıp USB bellekte saklayabilir, başka bilgisayarda **Yedekten geri yükle**
  ile açabilirsiniz.

## Güvenlik

Program yalnızca bu bilgisayardan (127.0.0.1) erişilebilir; ağdaki başka
cihazlar bağlanamaz. Başka sitelerin programa istek göndermesi engellenir.

## Önemli not

Rapor ve KDV özetindeki rakamlar tahminidir, beyanname yerine geçmez. Gelir
tablosu stok değişimini hesaba katmaz. Hurda teslimlerinde KDV istisnası ve
tevkifat oranları için mali müşavirinize danışın. Bu program e-Fatura / e-Arşiv
göndermez; faturaların resmî kaydı için GİB'e bağlı bir sistem kullanmanız
gerekir.

## Geliştiriciler için

```
muhasebe/
  masaustu.py        Masaüstü başlatıcı (pencere, tek kopya, kapanınca çıkış)
  defter.pyw         Windows'ta konsolsuz açılış
  sistem.py          Klasörler, uygulama penceresi, kısayol
  defter.spec        PyInstaller tarifi (Defter.exe)
  sunucu.py          HTTP sunucusu ve API rotaları (standart kütüphane)
  veritabani.py      Şema, doğrulama, hesaplar, raporlar, örnek veri
  arayuz/            Tek sayfalık arayüz (HTML, CSS, JS; dış bağımlılık yok)
  testler/           python -m unittest discover -s testler
```

Defter.exe'yi elle derlemek için (Windows'ta): `pip install pyinstaller` ve
`pyinstaller defter.spec` → `dist/Defter.exe`. `Defter.exe --kontrol` programın
açılıp yanıt verdiğini dener.

Tutarlar veritabanında kuruş cinsinden tam sayı olarak tutulur; yuvarlama yarım
yukarıdır.
