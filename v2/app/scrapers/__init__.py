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
# Bimel asıl kaynak (Hammadde Piyasası Silvan'ı oradan aldığını yazıyor);
# Cansan ve Diler iki kaynaktan da çekilir, fiyat tarihi yeni olan kullanılır.
SILVAN_BIMEL = "https://www.bimelmetal.com/silvan-steel-hurda-fiyatlari.html"
CANSAN_BIMEL = "https://www.bimelmetal.com/cansan_hurda_fiyatlari.html"
DILER_BIMEL = "https://www.bimelmetal.com/diler_demir_celik_hurda_fiyatlari.html"

# Bimel adı -> sitede kayıtlı ad (aynı kalem iki adla tutulmasın).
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

silvan = partial(bimel.cek, "silvan", "Silvan Steel", SILVAN_BIMEL)

cansan = partial(
    bimel.en_guncel,
    partial(bimel.cek, "cansan", "Cansan", CANSAN_BIMEL, CANSAN_ADLARI),
    cansan_hammadde,
)

diler_en_guncel = partial(
    bimel.en_guncel,
    partial(bimel.cek, "diler", "Diler Demir Çelik", DILER_BIMEL, DILER_ADLARI),
    diler.cek,
)


TUMU = [
    ("colakoglu", colakoglu_modul.cek),
    ("ekinciler", ekinciler),
    ("cansan", cansan),
    ("erdemir", erdemir.erdemir),
    ("isdemir", erdemir.isdemir),
    ("asil", asil.cek),
    ("kroman", kroman.cek),
    ("hascelik", hascelik.cek),
    ("kardemir", kardemir.cek),
    ("diler", diler_en_guncel),
    ("silvan", silvan),
]