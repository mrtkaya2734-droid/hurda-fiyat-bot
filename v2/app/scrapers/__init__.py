from functools import partial

from app.scrapers import (
    asil,
    bimel,
    colakoglu as colakoglu_modul,
    diler,
    erdemir,
    hascelik,
    kroman,
    kardemir,
)
from app.scrapers.generic import cek_url


EKINCILER_URL = "https://www.hammaddepiyasasi.com/fabrika/ekinciler"
CANSAN_URL = "https://www.hammaddepiyasasi.com/fabrika/cansan"


ekinciler = partial(
    cek_url,
    "ekinciler",
    "Ekinciler Demir Çelik",
    EKINCILER_URL,
)

cansan_hammadde = partial(
    cek_url,
    "cansan",
    "Cansan",
    CANSAN_URL,
)

# Harici kaynaklar: fabrikaların kendi sitelerinde hurda fiyatı yok.
# Asıl kaynak Bimel (Hammadde Piyasası Silvan'ı oradan aldığını yazıyor; Cansan'da
# Bimel 03.12'yi gösterirken Hammadde 17.11'deydi). Sıra: Bimel doğrudan ->
# Bimel aktarım servisi üzerinden -> Hammadde Piyasası (yalnızca Bimel'e
# ulaşılamazsa ya da orada gerçekten yeni liste varsa). Hepsi kendiliğinden
# çalışır; hiçbiri olmazsa mevcut fiyatlar korunur ve sonraki turda yeniden denenir.
SILVAN_BIMEL = "https://www.bimelmetal.com/silvan-steel-hurda-fiyatlari.html"
CANSAN_BIMEL = "https://www.bimelmetal.com/cansan_hurda_fiyatlari.html"
DILER_BIMEL = "https://www.bimelmetal.com/diler_demir_celik_hurda_fiyatlari.html"
SILVAN_HAMMADDE = "https://www.hammaddepiyasasi.com/fabrika/silvan"
# Hasçelik'in kendi sitesi 10.12.2026'dan beri Cloudflare bot doğrulaması
# gösteriyor (403). Bimel aynı listeleri yayınlıyor: 25.11 tablosu fabrikanın
# sitesinden okunanla birebir aynıydı, sonraki 14.12 ve 18.12 listeleri de orada.
HASCELIK_BIMEL = "https://www.bimelmetal.com/has-celik-hurda-fiyatlari.html"
HASCELIK_HAMMADDE = "https://www.hammaddepiyasasi.com/fabrika/hascelik"

# Kaynaktaki ad -> sitede kayıtlı ad (aynı kalem iki adla tutulmasın).
CANSAN_ADLARI = {
    "TOP SİS": "Top Şiş",
    "BONUS": "Bonus",
    "İMALAT": "İmalat",
    "EKSTRA": "Ekstra",
    "TALAŞ": "Talaş Hurdası",
}
DILER_ADLARI = {
    "EKSTRA": "Ekstra",
    "1.GRUP": "1. Kalite",
    "2.GRUP": "2. Kalite",
    "3.GRUP": "3. Kalite",
}
HASCELIK_ADLARI = {
    "1.GRUP": "1. GRUP",
}
HASCELIK_HAMMADDE_ADLARI = {
    "Bonus": "BONUS",
    "Ekstra": "EKSTRA",
    "1. Kalite": "1. GRUP",
}
SILVAN_HAMMADDE_ADLARI = {
    "Ekstra": "EKSTRA OCAKLIK",
    "1. Kalite": "1.GRUP",
    "2. Kalite": "2.GRUP",
    "3. Kalite": "3.GRUP",
}

# Silvan'da Hammadde, Bimel'in kopyası: yalnızca Bimel'e ulaşılamazsa istenir.
silvan = partial(
    bimel.en_dogru,
    partial(bimel.cek, "silvan", "Silvan Steel", SILVAN_BIMEL),
    bimel.saatlik(
        SILVAN_HAMMADDE,
        bimel.adlari_esle(
            partial(cek_url, "silvan", "Silvan Steel", SILVAN_HAMMADDE),
            SILVAN_HAMMADDE_ADLARI,
        ),
    ),
    firma_id="silvan",
    yeni_liste_bak=False,
)

# Cansan ve Diler'de Hammadde fabrika duyurusunu okuyor; orada gerçekten yeni
# liste çıkarsa o kullanılır. Bimel de Hammadde de en fazla saatte bir istenir.
cansan = partial(
    bimel.en_dogru,
    partial(bimel.cek, "cansan", "Cansan", CANSAN_BIMEL, CANSAN_ADLARI),
    bimel.saatlik(CANSAN_URL, cansan_hammadde),
    firma_id="cansan",
)

diler_en_dogru = partial(
    bimel.en_dogru,
    partial(bimel.cek, "diler", "Diler Demir Çelik", DILER_BIMEL, DILER_ADLARI),
    bimel.saatlik(diler.URL, diler.cek),
    firma_id="diler",
)

# Hasçelik: önce fabrikanın kendi sitesi. Açılmazsa (ya da Bimel'de gerçekten
# daha yeni liste varsa) Bimel ve onun bütün yedek yolları, en son Hammadde.
# Bimel ve Hammadde en fazla saatte bir istenir.
hascelik_en_dogru = partial(
    bimel.en_dogru,
    hascelik.cek,
    partial(bimel.cek, "hascelik", "Hasçelik", HASCELIK_BIMEL, HASCELIK_ADLARI),
    bimel.saatlik(
        HASCELIK_HAMMADDE,
        bimel.adlari_esle(
            partial(cek_url, "hascelik", "Hasçelik", HASCELIK_HAMMADDE),
            HASCELIK_HAMMADDE_ADLARI,
        ),
    ),
    firma_id="hascelik",
)


TUMU = [
    ("colakoglu", colakoglu_modul.cek),
    ("ekinciler", ekinciler),
    ("cansan", cansan),
    ("erdemir", erdemir.erdemir),
    ("isdemir", erdemir.isdemir),
    ("asil", asil.cek),
    ("kroman", kroman.cek),
    ("hascelik", hascelik_en_dogru),
    ("kardemir", kardemir.cek),
    ("diler", diler_en_dogru),
    ("silvan", silvan),
]