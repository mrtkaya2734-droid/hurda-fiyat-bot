"""Defter — veritabanı katmanı.

Tüm parasal tutarlar kuruş cinsinden tam sayı olarak saklanır (1 TL = 100).
Miktarlar ondalıklı olabilir (ör. 12,460 ton). Tarihler YYYY-AA-GG metnidir.

Cari bakiye işareti: pozitif = cari bize borçlu (alacağımız var),
negatif = biz cariye borçluyuz.
"""

import datetime as dt
import json
import math
import random
import sqlite3
import threading
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

SEMA_SURUMU = 1

SEMA = """
CREATE TABLE IF NOT EXISTS ayarlar (
  anahtar TEXT PRIMARY KEY,
  deger   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cariler (
  id            INTEGER PRIMARY KEY,
  ad            TEXT NOT NULL,
  tur           TEXT NOT NULL DEFAULT 'musteri'
                CHECK (tur IN ('musteri', 'tedarikci', 'her_ikisi')),
  yetkili       TEXT,
  telefon       TEXT,
  eposta        TEXT,
  adres         TEXT,
  vergi_dairesi TEXT,
  vergi_no      TEXT,
  acilis_bakiye INTEGER NOT NULL DEFAULT 0,
  notlar        TEXT,
  arsiv         INTEGER NOT NULL DEFAULT 0,
  olusturma     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE TABLE IF NOT EXISTS hesaplar (
  id            INTEGER PRIMARY KEY,
  ad            TEXT NOT NULL,
  tur           TEXT NOT NULL DEFAULT 'kasa' CHECK (tur IN ('kasa', 'banka')),
  banka         TEXT,
  iban          TEXT,
  acilis_bakiye INTEGER NOT NULL DEFAULT 0,
  arsiv         INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS kategoriler (
  id    INTEGER PRIMARY KEY,
  ad    TEXT NOT NULL,
  tur   TEXT NOT NULL CHECK (tur IN ('gelir', 'gider')),
  arsiv INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS urunler (
  id          INTEGER PRIMARY KEY,
  ad          TEXT NOT NULL,
  kod         TEXT,
  birim       TEXT NOT NULL DEFAULT 'kg',
  alis_fiyat  INTEGER NOT NULL DEFAULT 0,
  satis_fiyat INTEGER NOT NULL DEFAULT 0,
  kdv_orani   INTEGER NOT NULL DEFAULT 20,
  stok_takip  INTEGER NOT NULL DEFAULT 1,
  acilis_stok REAL NOT NULL DEFAULT 0,
  arsiv       INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS faturalar (
  id           INTEGER PRIMARY KEY,
  tur          TEXT NOT NULL CHECK (tur IN ('satis', 'alis')),
  no           TEXT NOT NULL,
  cari_id      INTEGER NOT NULL REFERENCES cariler(id),
  tarih        TEXT NOT NULL,
  vade         TEXT,
  aciklama     TEXT,
  tevkifat     INTEGER NOT NULL DEFAULT 0 CHECK (tevkifat BETWEEN 0 AND 10),
  ara_toplam   INTEGER NOT NULL DEFAULT 0,
  kdv_toplam   INTEGER NOT NULL DEFAULT 0,
  tevkif_tutar INTEGER NOT NULL DEFAULT 0,
  genel_toplam INTEGER NOT NULL DEFAULT 0,
  olusturma    TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE TABLE IF NOT EXISTS fatura_kalemleri (
  id          INTEGER PRIMARY KEY,
  fatura_id   INTEGER NOT NULL REFERENCES faturalar(id) ON DELETE CASCADE,
  sira        INTEGER NOT NULL DEFAULT 0,
  urun_id     INTEGER REFERENCES urunler(id),
  aciklama    TEXT NOT NULL,
  miktar      REAL NOT NULL,
  birim       TEXT NOT NULL DEFAULT 'adet',
  birim_fiyat INTEGER NOT NULL,
  kdv_orani   INTEGER NOT NULL DEFAULT 20,
  tutar       INTEGER NOT NULL,
  kdv_tutar   INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS hareketler (
  id             INTEGER PRIMARY KEY,
  tarih          TEXT NOT NULL,
  tur            TEXT NOT NULL
                 CHECK (tur IN ('tahsilat', 'odeme', 'gelir', 'gider', 'virman')),
  hesap_id       INTEGER NOT NULL REFERENCES hesaplar(id),
  hedef_hesap_id INTEGER REFERENCES hesaplar(id),
  tutar          INTEGER NOT NULL CHECK (tutar > 0),
  cari_id        INTEGER REFERENCES cariler(id),
  fatura_id      INTEGER REFERENCES faturalar(id) ON DELETE SET NULL,
  kategori_id    INTEGER REFERENCES kategoriler(id),
  aciklama       TEXT,
  belge_no       TEXT,
  olusturma      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
CREATE INDEX IF NOT EXISTS ix_fatura_cari   ON faturalar(cari_id);
CREATE INDEX IF NOT EXISTS ix_fatura_tarih  ON faturalar(tarih);
CREATE INDEX IF NOT EXISTS ix_kalem_fatura  ON fatura_kalemleri(fatura_id);
CREATE INDEX IF NOT EXISTS ix_kalem_urun    ON fatura_kalemleri(urun_id);
CREATE INDEX IF NOT EXISTS ix_hareket_hesap ON hareketler(hesap_id);
CREATE INDEX IF NOT EXISTS ix_hareket_hedef ON hareketler(hedef_hesap_id);
CREATE INDEX IF NOT EXISTS ix_hareket_cari  ON hareketler(cari_id);
CREATE INDEX IF NOT EXISTS ix_hareket_fat   ON hareketler(fatura_id);
CREATE INDEX IF NOT EXISTS ix_hareket_tarih ON hareketler(tarih);
"""

# Yedekten geri yüklerken ekleme sırası (yabancı anahtarlara uygun).
TABLOLAR = ["ayarlar", "cariler", "hesaplar", "kategoriler", "urunler",
            "faturalar", "fatura_kalemleri", "hareketler"]

VARSAYILAN_AYARLAR = {
    "firma_adi": "",
    "firma_adres": "",
    "firma_telefon": "",
    "firma_eposta": "",
    "firma_vergi_dairesi": "",
    "firma_vergi_no": "",
    "firma_iban": "",
    "satis_on_ek": "SAT",
    "alis_on_ek": "ALS",
    "varsayilan_kdv": "0",
    "varsayilan_vade_gun": "30",
    "fatura_notu": "",
    "istisna_notu": "KDV Kanunu 17/4-g maddesi gereğince KDV'den istisnadır.",
}

VARSAYILAN_KATEGORILER = [
    ("Faiz geliri", "gelir"), ("Kira geliri", "gelir"), ("Diğer gelir", "gelir"),
    ("Personel maaşları", "gider"), ("Kira", "gider"), ("Elektrik, su, doğalgaz", "gider"),
    ("Yakıt", "gider"), ("Nakliye", "gider"), ("Araç bakım", "gider"),
    ("Vergi ve SGK", "gider"), ("Banka masrafları", "gider"), ("Ofis ve kırtasiye", "gider"),
    ("Yemek", "gider"), ("Diğer gider", "gider"),
]

KDV_ORANLARI = (0, 1, 10, 20)
BIRIMLER = ("kg", "ton", "adet", "metre", "litre", "saat", "sefer", "paket")


class Hata(Exception):
    """Kullanıcıya gösterilecek hata. kod: HTTP durum kodu."""

    def __init__(self, mesaj, kod=400):
        super().__init__(mesaj)
        self.mesaj = mesaj
        self.kod = kod


# ---------------------------------------------------------------- doğrulama

def _metin(v, ad, zorunlu=False, uzunluk=500):
    if v is None:
        v = ""
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        v = str(v)
    if not isinstance(v, str):
        raise Hata(f"{ad} geçersiz.")
    v = v.strip()
    if zorunlu and not v:
        raise Hata(f"{ad} boş bırakılamaz.")
    if len(v) > uzunluk:
        raise Hata(f"{ad} en fazla {uzunluk} karakter olabilir.")
    return v


def _tamsayi(v, ad, en_az=None, en_cok=None, varsayilan=0):
    if v is None or v == "":
        return varsayilan
    if isinstance(v, bool):
        raise Hata(f"{ad} geçersiz.")
    if isinstance(v, float):
        if not v.is_integer():
            raise Hata(f"{ad} tam sayı olmalı.")
        v = int(v)
    try:
        n = int(v)
    except (TypeError, ValueError):
        raise Hata(f"{ad} geçersiz.") from None
    if en_az is not None and n < en_az:
        raise Hata(f"{ad} en az {en_az} olmalı.")
    if en_cok is not None and n > en_cok:
        raise Hata(f"{ad} çok büyük.")
    return n


def _para(v, ad, isaretli=False, sifir_olur=True):
    """Kuruş cinsinden tam sayı. 1 trilyon TL'ye kadar."""
    n = _tamsayi(v, ad, None if isaretli else 0, 10 ** 14)
    if isaretli and n < -(10 ** 14):
        raise Hata(f"{ad} çok küçük.")
    if not sifir_olur and n == 0:
        raise Hata(f"{ad} sıfır olamaz.")
    return n


def _ondalik(v, ad, en_az=None, varsayilan=0.0):
    if v is None or v == "":
        return varsayilan
    if isinstance(v, bool):
        raise Hata(f"{ad} geçersiz.")
    try:
        n = float(v)
    except (TypeError, ValueError):
        raise Hata(f"{ad} geçersiz.") from None
    if not math.isfinite(n) or abs(n) > 10 ** 12:
        raise Hata(f"{ad} geçersiz.")
    n = round(n, 3)
    if en_az is not None and n < en_az:
        raise Hata(f"{ad} en az {en_az} olmalı.")
    return n


def _tarih(v, ad, zorunlu=True):
    if v in (None, ""):
        if zorunlu:
            raise Hata(f"{ad} boş bırakılamaz.")
        return None
    try:
        return dt.date.fromisoformat(str(v)[:10]).isoformat()
    except ValueError:
        raise Hata(f"{ad} geçersiz bir tarih.") from None


def _secim(v, ad, secenekler, varsayilan=None):
    if v in (None, "") and varsayilan is not None:
        return varsayilan
    if v not in secenekler:
        raise Hata(f"{ad} geçersiz.")
    return v


def _bool(v):
    if isinstance(v, str):
        return 1 if v.lower() in ("1", "true", "evet", "on") else 0
    return 1 if v else 0


def _yuvarla(d):
    return int(Decimal(d).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def kalem_hesapla(miktar, birim_fiyat, kdv_orani):
    """(tutar, kdv_tutar) kuruş. Yuvarlama yarım yukarı."""
    tutar = _yuvarla(Decimal(str(miktar)) * Decimal(birim_fiyat))
    kdv = _yuvarla(Decimal(tutar) * Decimal(kdv_orani) / Decimal(100))
    return tutar, kdv


def tevkif_hesapla(kdv_toplam, tevkifat):
    return _yuvarla(Decimal(kdv_toplam) * Decimal(tevkifat) / Decimal(10))


def fatura_durumu(genel, odenen, vade, bugun=None):
    bugun = bugun or dt.date.today().isoformat()
    kalan = genel - odenen
    if genel > 0 and kalan <= 0:
        return "odendi"
    if vade and vade < bugun:
        return "gecikti"
    if odenen > 0:
        return "kismi"
    return "bekliyor"


def _satir(r):
    return dict(r) if r is not None else None


def _ay_ekle(tarih, ay):
    yil = tarih.year + (tarih.month - 1 + ay) // 12
    a = (tarih.month - 1 + ay) % 12 + 1
    return dt.date(yil, a, 1)


# ------------------------------------------------------------- varlık tanımı
# Basit kayıt türleri için alanlar: (alan, tür, etiket, ek)

VARLIKLAR = {
    "cariler": [
        ("ad", "metin*", "Cari adı", 200),
        ("tur", "secim", "Cari türü", ("musteri", "tedarikci", "her_ikisi")),
        ("yetkili", "metin", "Yetkili", 120),
        ("telefon", "metin", "Telefon", 40),
        ("eposta", "metin", "E-posta", 120),
        ("adres", "metin", "Adres", 500),
        ("vergi_dairesi", "metin", "Vergi dairesi", 80),
        ("vergi_no", "metin", "Vergi/TC no", 20),
        ("acilis_bakiye", "para±", "Açılış bakiyesi", None),
        ("notlar", "metin", "Notlar", 2000),
        ("arsiv", "bool", "Arşiv", None),
    ],
    "hesaplar": [
        ("ad", "metin*", "Hesap adı", 120),
        ("tur", "secim", "Hesap türü", ("kasa", "banka")),
        ("banka", "metin", "Banka", 80),
        ("iban", "metin", "IBAN", 40),
        ("acilis_bakiye", "para±", "Açılış bakiyesi", None),
        ("arsiv", "bool", "Arşiv", None),
    ],
    "kategoriler": [
        ("ad", "metin*", "Kategori adı", 80),
        ("tur", "secim", "Kategori türü", ("gelir", "gider")),
        ("arsiv", "bool", "Arşiv", None),
    ],
    "urunler": [
        ("ad", "metin*", "Ürün adı", 200),
        ("kod", "metin", "Ürün kodu", 40),
        ("birim", "metin*", "Birim", 20),
        ("alis_fiyat", "para", "Alış fiyatı", None),
        ("satis_fiyat", "para", "Satış fiyatı", None),
        ("kdv_orani", "kdv", "KDV oranı", None),
        ("stok_takip", "bool", "Stok takibi", None),
        ("acilis_stok", "ondalik", "Açılış stoku", None),
        ("arsiv", "bool", "Arşiv", None),
    ],
}

VARSAYILANLAR = {
    "cariler": {"tur": "musteri", "acilis_bakiye": 0, "arsiv": 0},
    "hesaplar": {"tur": "kasa", "acilis_bakiye": 0, "arsiv": 0},
    "kategoriler": {"arsiv": 0},
    "urunler": {"birim": "kg", "alis_fiyat": 0, "satis_fiyat": 0, "kdv_orani": 20,
                "stok_takip": 1, "acilis_stok": 0, "arsiv": 0},
}


def _alanlari_oku(tablo, veri):
    sonuc = {}
    for alan, tur, etiket, ek in VARLIKLAR[tablo]:
        v = veri.get(alan)
        if tur == "metin*":
            sonuc[alan] = _metin(v, etiket, True, ek)
        elif tur == "metin":
            sonuc[alan] = _metin(v, etiket, False, ek) or None
        elif tur == "secim":
            sonuc[alan] = _secim(v, etiket, ek)
        elif tur == "para":
            sonuc[alan] = _para(v, etiket)
        elif tur == "para±":
            sonuc[alan] = _para(v, etiket, isaretli=True)
        elif tur == "kdv":
            sonuc[alan] = _secim(_tamsayi(v, etiket, 0, 100, 20), etiket, KDV_ORANLARI)
        elif tur == "ondalik":
            sonuc[alan] = _ondalik(v, etiket)
        elif tur == "bool":
            sonuc[alan] = _bool(v)
    return sonuc


# ------------------------------------------------------------------- uygulama

class Muhasebe:
    def __init__(self, yol):
        self.yol = Path(yol)
        self.yol.parent.mkdir(parents=True, exist_ok=True)
        self.kilit = threading.RLock()
        self.db = sqlite3.connect(str(self.yol), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA foreign_keys = ON")
        self.db.execute("PRAGMA journal_mode = WAL")
        self._kur()

    # ---- kurulum

    def _kur(self):
        with self.kilit, self.db:
            self.db.executescript(SEMA)
            for k, v in VARSAYILAN_AYARLAR.items():
                self.db.execute("INSERT OR IGNORE INTO ayarlar VALUES (?, ?)", (k, v))
            ilk = self.db.execute(
                "SELECT deger FROM ayarlar WHERE anahtar = 'sema_surumu'").fetchone()
            if ilk is None:
                self.db.execute("INSERT INTO ayarlar VALUES ('sema_surumu', ?)",
                                (str(SEMA_SURUMU),))
                self._varsayilan_kayitlar()

    def _varsayilan_kayitlar(self):
        if not self.db.execute("SELECT 1 FROM kategoriler LIMIT 1").fetchone():
            self.db.executemany("INSERT INTO kategoriler (ad, tur) VALUES (?, ?)",
                                VARSAYILAN_KATEGORILER)
        if not self.db.execute("SELECT 1 FROM hesaplar LIMIT 1").fetchone():
            self.db.execute("INSERT INTO hesaplar (ad, tur) VALUES ('Merkez Kasa', 'kasa')")
            self.db.execute("INSERT INTO hesaplar (ad, tur) VALUES ('Banka Hesabı', 'banka')")

    def kapat(self):
        with self.kilit:
            self.db.close()

    def gunluk_yedek(self, klasor, sakla=30):
        """Günde bir kez veritabanının kopyasını alır, en yeni `sakla` kopyayı tutar."""
        klasor = Path(klasor)
        klasor.mkdir(parents=True, exist_ok=True)
        hedef = klasor / f"defter-{dt.date.today().isoformat()}.db"
        if not hedef.exists():
            with self.kilit:
                hedef_db = sqlite3.connect(str(hedef))
                try:
                    self.db.backup(hedef_db)
                finally:
                    hedef_db.close()
        kopyalar = sorted(klasor.glob("defter-*.db"))
        for eski in kopyalar[:-sakla]:
            eski.unlink(missing_ok=True)
        return hedef

    # ---- yardımcılar

    def _bir(self, sql, *p):
        return _satir(self.db.execute(sql, p).fetchone())

    def _hepsi(self, sql, *p):
        return [dict(r) for r in self.db.execute(sql, p).fetchall()]

    def _var_mi(self, tablo, kid, etiket, zorunlu=True):
        if kid in (None, ""):
            if zorunlu:
                raise Hata(f"{etiket} seçilmedi.")
            return None
        kid = _tamsayi(kid, etiket, 1)
        if not self.db.execute(f"SELECT 1 FROM {tablo} WHERE id = ?", (kid,)).fetchone():
            raise Hata(f"{etiket} bulunamadı.")
        return kid

    # ---- ayarlar

    def ayarlar(self):
        with self.kilit:
            return {r["anahtar"]: r["deger"]
                    for r in self.db.execute("SELECT * FROM ayarlar")
                    if r["anahtar"] in VARSAYILAN_AYARLAR}

    def ayarlari_kaydet(self, veri):
        if not isinstance(veri, dict):
            raise Hata("Geçersiz istek.")
        temiz = {}
        for k in VARSAYILAN_AYARLAR:
            if k in veri:
                temiz[k] = _metin(veri[k], k, uzunluk=1000)
        if "varsayilan_kdv" in temiz:
            _secim(_tamsayi(temiz["varsayilan_kdv"], "Varsayılan KDV", 0, 100),
                   "Varsayılan KDV", KDV_ORANLARI)
        if "varsayilan_vade_gun" in temiz:
            _tamsayi(temiz["varsayilan_vade_gun"], "Varsayılan vade", 0, 3650)
        for k in ("satis_on_ek", "alis_on_ek"):
            if k in temiz and len(temiz[k]) > 6:
                raise Hata("Fatura ön eki en fazla 6 karakter olabilir.")
        with self.kilit, self.db:
            for k, v in temiz.items():
                self.db.execute("INSERT OR REPLACE INTO ayarlar VALUES (?, ?)", (k, v))
        return self.ayarlar()

    # ---- basit kayıtlar (cari, hesap, kategori, ürün)

    def listele(self, tablo, sorgu=None):
        sorgu = sorgu or {}
        with self.kilit:
            if tablo == "cariler":
                satirlar = self._hepsi(f"""
                    SELECT c.*, {self._cari_bakiye_sql('c')} AS bakiye,
                      (SELECT MAX(t) FROM (
                         SELECT MAX(tarih) t FROM faturalar WHERE cari_id = c.id
                         UNION ALL SELECT MAX(tarih) FROM hareketler WHERE cari_id = c.id
                      )) AS son_islem,
                      (SELECT COUNT(*) FROM faturalar WHERE cari_id = c.id) AS fatura_sayisi
                    FROM cariler c ORDER BY c.ad COLLATE NOCASE""")
            elif tablo == "hesaplar":
                satirlar = self._hepsi(f"""
                    SELECT h.*, {self._hesap_bakiye_sql('h')} AS bakiye,
                      (SELECT COUNT(*) FROM hareketler x
                        WHERE x.hesap_id = h.id OR x.hedef_hesap_id = h.id) AS hareket_sayisi
                    FROM hesaplar h ORDER BY h.tur, h.id""")
            elif tablo == "kategoriler":
                satirlar = self._hepsi("""
                    SELECT k.*, (SELECT COUNT(*) FROM hareketler WHERE kategori_id = k.id)
                      AS kullanim,
                      COALESCE((SELECT SUM(tutar) FROM hareketler WHERE kategori_id = k.id), 0)
                      AS toplam
                    FROM kategoriler k ORDER BY k.tur, k.ad COLLATE NOCASE""")
            elif tablo == "urunler":
                satirlar = self._hepsi("""
                    SELECT u.*,
                      u.acilis_stok
                      + COALESCE((SELECT SUM(CASE WHEN f.tur = 'alis' THEN k.miktar
                                                  ELSE -k.miktar END)
                                  FROM fatura_kalemleri k JOIN faturalar f ON f.id = k.fatura_id
                                  WHERE k.urun_id = u.id), 0) AS stok,
                      (SELECT k.birim_fiyat FROM fatura_kalemleri k
                         JOIN faturalar f ON f.id = k.fatura_id
                        WHERE k.urun_id = u.id AND f.tur = 'alis'
                        ORDER BY f.tarih DESC, f.id DESC LIMIT 1) AS son_alis,
                      (SELECT k.birim_fiyat FROM fatura_kalemleri k
                         JOIN faturalar f ON f.id = k.fatura_id
                        WHERE k.urun_id = u.id AND f.tur = 'satis'
                        ORDER BY f.tarih DESC, f.id DESC LIMIT 1) AS son_satis
                    FROM urunler u ORDER BY u.ad COLLATE NOCASE""")
            else:
                raise Hata("Bulunamadı.", 404)
        if not _bool(sorgu.get("arsiv", "1")):
            satirlar = [s for s in satirlar if not s["arsiv"]]
        if tablo == "urunler":
            for s in satirlar:
                s["stok"] = round(s["stok"] or 0, 3) if s["stok_takip"] else None
        return satirlar

    def getir(self, tablo, kid):
        kid = _tamsayi(kid, "Kayıt", 1)
        for s in self.listele(tablo):
            if s["id"] == kid:
                return s
        raise Hata("Kayıt bulunamadı.", 404)

    def ekle(self, tablo, veri):
        if not isinstance(veri, dict):
            raise Hata("Geçersiz istek.")
        alanlar = _alanlari_oku(tablo, {**VARSAYILANLAR[tablo], **veri})
        with self.kilit, self.db:
            sutunlar = ", ".join(alanlar)
            yer = ", ".join("?" for _ in alanlar)
            cur = self.db.execute(f"INSERT INTO {tablo} ({sutunlar}) VALUES ({yer})",
                                  tuple(alanlar.values()))
            yeni = cur.lastrowid
        return self.getir(tablo, yeni)

    def guncelle(self, tablo, kid, veri):
        if not isinstance(veri, dict):
            raise Hata("Geçersiz istek.")
        mevcut = self.getir(tablo, kid)
        alanlar = _alanlari_oku(tablo, {**mevcut, **veri})
        if tablo == "kategoriler" and alanlar["tur"] != mevcut["tur"] and mevcut["kullanim"]:
            raise Hata("Kullanılmakta olan bir kategorinin türü değiştirilemez.")
        with self.kilit, self.db:
            atama = ", ".join(f"{k} = ?" for k in alanlar)
            self.db.execute(f"UPDATE {tablo} SET {atama} WHERE id = ?",
                            (*alanlar.values(), mevcut["id"]))
        return self.getir(tablo, mevcut["id"])

    def sil(self, tablo, kid):
        mevcut = self.getir(tablo, kid)
        try:
            with self.kilit, self.db:
                self.db.execute(f"DELETE FROM {tablo} WHERE id = ?", (mevcut["id"],))
        except sqlite3.IntegrityError:
            raise Hata("Bu kayda bağlı fatura veya hareketler var. Silmek yerine "
                       "arşivleyebilirsiniz.", 409) from None
        return {"silindi": mevcut["id"]}

    @staticmethod
    def _cari_bakiye_sql(t):
        return f"""({t}.acilis_bakiye
          + COALESCE((SELECT SUM(CASE WHEN f.tur = 'satis' THEN f.genel_toplam
                                      ELSE -f.genel_toplam END)
                      FROM faturalar f WHERE f.cari_id = {t}.id), 0)
          + COALESCE((SELECT SUM(CASE WHEN h.tur = 'odeme' THEN h.tutar
                                      WHEN h.tur = 'tahsilat' THEN -h.tutar ELSE 0 END)
                      FROM hareketler h WHERE h.cari_id = {t}.id), 0))"""

    @staticmethod
    def _hesap_bakiye_sql(t):
        return f"""({t}.acilis_bakiye
          + COALESCE((SELECT SUM(CASE WHEN x.tur IN ('tahsilat', 'gelir') THEN x.tutar
                                      ELSE -x.tutar END)
                      FROM hareketler x WHERE x.hesap_id = {t}.id), 0)
          + COALESCE((SELECT SUM(x.tutar) FROM hareketler x
                      WHERE x.tur = 'virman' AND x.hedef_hesap_id = {t}.id), 0))"""

    # ---- cari ekstre

    def cari_ekstre(self, kid):
        cari = self.getir("cariler", kid)
        with self.kilit:
            faturalar = self._hepsi(
                "SELECT * FROM faturalar WHERE cari_id = ? ORDER BY tarih, id", cari["id"])
            hareketler = self._hepsi("""
                SELECT h.*, s.ad AS hesap_ad, f.no AS fatura_no FROM hareketler h
                JOIN hesaplar s ON s.id = h.hesap_id
                LEFT JOIN faturalar f ON f.id = h.fatura_id
                WHERE h.cari_id = ? AND h.tur IN ('tahsilat', 'odeme')
                ORDER BY h.tarih, h.id""", cari["id"])
        satirlar = []
        for f in faturalar:
            satis = f["tur"] == "satis"
            satirlar.append({
                "tarih": f["tarih"], "sira": 0, "kaynak": "fatura", "id": f["id"],
                "tur": "satis_faturasi" if satis else "alis_faturasi",
                "belge": f["no"], "aciklama": f["aciklama"] or "", "vade": f["vade"],
                "borc": f["genel_toplam"] if satis else 0,
                "alacak": 0 if satis else f["genel_toplam"],
            })
        for h in hareketler:
            tah = h["tur"] == "tahsilat"
            ek = f" · {h['fatura_no']}" if h["fatura_no"] else ""
            satirlar.append({
                "tarih": h["tarih"], "sira": 1, "kaynak": "hareket", "id": h["id"],
                "tur": h["tur"], "belge": h["belge_no"] or "",
                "aciklama": (h["aciklama"] or "") + (f" ({h['hesap_ad']}{ek})"),
                "borc": 0 if tah else h["tutar"], "alacak": h["tutar"] if tah else 0,
            })
        satirlar.sort(key=lambda s: (s["tarih"], s["sira"], s["id"]))
        bakiye = cari["acilis_bakiye"]
        sonuc = []
        if bakiye:
            sonuc.append({"tarih": None, "kaynak": "acilis", "tur": "acilis", "belge": "",
                          "aciklama": "Açılış bakiyesi",
                          "borc": max(bakiye, 0), "alacak": max(-bakiye, 0), "bakiye": bakiye})
        for s in satirlar:
            bakiye += s["borc"] - s["alacak"]
            s["bakiye"] = bakiye
            sonuc.append(s)
        return {
            "cari": cari, "satirlar": sonuc,
            "toplam_borc": sum(s["borc"] for s in sonuc),
            "toplam_alacak": sum(s["alacak"] for s in sonuc),
            "bakiye": bakiye,
        }

    # ---- faturalar

    def sonraki_fatura_no(self, tur):
        tur = _secim(tur, "Fatura türü", ("satis", "alis"))
        ayar = self.ayarlar()
        on_ek = (ayar["satis_on_ek"] if tur == "satis" else ayar["alis_on_ek"]) or ""
        bas = f"{on_ek}{dt.date.today().year}"
        with self.kilit:
            nolar = [r[0] for r in self.db.execute(
                "SELECT no FROM faturalar WHERE tur = ? AND no LIKE ?", (tur, bas + "%"))]
        en_buyuk = 0
        for no in nolar:
            kuyruk = no[len(bas):]
            if kuyruk.isdigit():
                en_buyuk = max(en_buyuk, int(kuyruk))
        return {"no": f"{bas}{en_buyuk + 1:09d}"}

    def _fatura_satirlari(self, where="1 = 1", params=()):
        satirlar = self._hepsi(f"""
            SELECT f.*, c.ad AS cari_ad,
              COALESCE((SELECT SUM(tutar) FROM hareketler h WHERE h.fatura_id = f.id), 0)
                AS odenen,
              (SELECT COUNT(*) FROM fatura_kalemleri k WHERE k.fatura_id = f.id) AS kalem_sayisi
            FROM faturalar f JOIN cariler c ON c.id = f.cari_id
            WHERE {where}
            ORDER BY f.tarih DESC, f.id DESC""", *params)
        bugun = dt.date.today().isoformat()
        for s in satirlar:
            s["kalan"] = s["genel_toplam"] - s["odenen"]
            s["durum"] = fatura_durumu(s["genel_toplam"], s["odenen"], s["vade"], bugun)
        return satirlar

    def faturalar(self, sorgu):
        kosul, p = ["1 = 1"], []
        if sorgu.get("tur") in ("satis", "alis"):
            kosul.append("f.tur = ?")
            p.append(sorgu["tur"])
        if sorgu.get("cari_id"):
            kosul.append("f.cari_id = ?")
            p.append(_tamsayi(sorgu["cari_id"], "Cari", 1))
        if sorgu.get("bas"):
            kosul.append("f.tarih >= ?")
            p.append(_tarih(sorgu["bas"], "Başlangıç"))
        if sorgu.get("bit"):
            kosul.append("f.tarih <= ?")
            p.append(_tarih(sorgu["bit"], "Bitiş"))
        with self.kilit:
            satirlar = self._fatura_satirlari(" AND ".join(kosul), p)
        durum = sorgu.get("durum")
        if durum == "acik":
            satirlar = [s for s in satirlar if s["durum"] != "odendi"]
        elif durum:
            satirlar = [s for s in satirlar if s["durum"] == durum]
        return satirlar

    def fatura(self, kid):
        kid = _tamsayi(kid, "Fatura", 1)
        with self.kilit:
            satirlar = self._fatura_satirlari("f.id = ?", (kid,))
            if not satirlar:
                raise Hata("Fatura bulunamadı.", 404)
            f = satirlar[0]
            f["kalemler"] = self._hepsi(
                "SELECT * FROM fatura_kalemleri WHERE fatura_id = ? ORDER BY sira, id", kid)
            f["odemeler"] = self._hepsi("""
                SELECT h.*, s.ad AS hesap_ad FROM hareketler h
                JOIN hesaplar s ON s.id = h.hesap_id
                WHERE h.fatura_id = ? ORDER BY h.tarih, h.id""", kid)
            f["cari"] = self._bir("SELECT * FROM cariler WHERE id = ?", f["cari_id"])
        return f

    def _fatura_oku(self, veri, mevcut_id=None):
        if not isinstance(veri, dict):
            raise Hata("Geçersiz istek.")
        tur = _secim(veri.get("tur"), "Fatura türü", ("satis", "alis"))
        cari_id = self._var_mi("cariler", veri.get("cari_id"), "Cari")
        tarih = _tarih(veri.get("tarih"), "Fatura tarihi")
        vade = _tarih(veri.get("vade"), "Vade tarihi", zorunlu=False)
        if vade and vade < tarih:
            raise Hata("Vade tarihi fatura tarihinden önce olamaz.")
        no = _metin(veri.get("no"), "Fatura no", uzunluk=40)
        if not no:
            no = self.sonraki_fatura_no(tur)["no"]
        cakisan = self.db.execute(
            "SELECT id FROM faturalar WHERE tur = ? AND no = ? AND id IS NOT ?",
            (tur, no, mevcut_id)).fetchone()
        if cakisan:
            raise Hata(f"{no} numaralı bir fatura zaten var.")
        tevkifat = _tamsayi(veri.get("tevkifat"), "Tevkifat", 0, 10)
        ham_kalemler = veri.get("kalemler")
        if not isinstance(ham_kalemler, list) or not ham_kalemler:
            raise Hata("Faturada en az bir kalem olmalı.")
        if len(ham_kalemler) > 500:
            raise Hata("Bir faturada en fazla 500 kalem olabilir.")
        kalemler = []
        for i, k in enumerate(ham_kalemler, 1):
            if not isinstance(k, dict):
                raise Hata("Geçersiz kalem.")
            etiket = f"{i}. kalem"
            urun_id = self._var_mi("urunler", k.get("urun_id"), f"{etiket} ürünü", False)
            aciklama = _metin(k.get("aciklama"), f"{etiket} açıklaması", uzunluk=300)
            if not aciklama and urun_id:
                aciklama = self.db.execute(
                    "SELECT ad FROM urunler WHERE id = ?", (urun_id,)).fetchone()[0]
            if not aciklama:
                raise Hata(f"{etiket}: ürün seçin ya da açıklama yazın.")
            miktar = _ondalik(k.get("miktar"), f"{etiket} miktarı")
            if miktar <= 0:
                raise Hata(f"{etiket}: miktar sıfırdan büyük olmalı.")
            birim = _metin(k.get("birim"), f"{etiket} birimi", uzunluk=20) or "adet"
            fiyat = _para(k.get("birim_fiyat"), f"{etiket} birim fiyatı")
            kdv_orani = _tamsayi(k.get("kdv_orani"), f"{etiket} KDV oranı", 0, 100, 20)
            _secim(kdv_orani, f"{etiket} KDV oranı", KDV_ORANLARI)
            tutar, kdv = kalem_hesapla(miktar, fiyat, kdv_orani)
            kalemler.append({"sira": i, "urun_id": urun_id, "aciklama": aciklama,
                             "miktar": miktar, "birim": birim, "birim_fiyat": fiyat,
                             "kdv_orani": kdv_orani, "tutar": tutar, "kdv_tutar": kdv})
        ara = sum(k["tutar"] for k in kalemler)
        kdv_toplam = sum(k["kdv_tutar"] for k in kalemler)
        tevkif = tevkif_hesapla(kdv_toplam, tevkifat)
        return {
            "tur": tur, "no": no, "cari_id": cari_id, "tarih": tarih, "vade": vade,
            "aciklama": _metin(veri.get("aciklama"), "Açıklama", uzunluk=1000) or None,
            "tevkifat": tevkifat, "ara_toplam": ara, "kdv_toplam": kdv_toplam,
            "tevkif_tutar": tevkif, "genel_toplam": ara + kdv_toplam - tevkif,
        }, kalemler

    def _kalemleri_yaz(self, fatura_id, kalemler):
        self.db.execute("DELETE FROM fatura_kalemleri WHERE fatura_id = ?", (fatura_id,))
        for k in kalemler:
            self.db.execute("""
                INSERT INTO fatura_kalemleri (fatura_id, sira, urun_id, aciklama, miktar,
                  birim, birim_fiyat, kdv_orani, tutar, kdv_tutar)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (fatura_id, k["sira"], k["urun_id"], k["aciklama"], k["miktar"], k["birim"],
                 k["birim_fiyat"], k["kdv_orani"], k["tutar"], k["kdv_tutar"]))

    def fatura_ekle(self, veri):
        with self.kilit, self.db:
            f, kalemler = self._fatura_oku(veri)
            cur = self.db.execute("""
                INSERT INTO faturalar (tur, no, cari_id, tarih, vade, aciklama, tevkifat,
                  ara_toplam, kdv_toplam, tevkif_tutar, genel_toplam)
                VALUES (:tur, :no, :cari_id, :tarih, :vade, :aciklama, :tevkifat,
                  :ara_toplam, :kdv_toplam, :tevkif_tutar, :genel_toplam)""", f)
            fid = cur.lastrowid
            self._kalemleri_yaz(fid, kalemler)
            odeme = veri.get("odeme")
            if isinstance(odeme, dict) and odeme.get("hesap_id"):
                tutar = odeme.get("tutar") or f["genel_toplam"]
                if f["genel_toplam"] > 0:
                    self._hareket_yaz({
                        "tur": "tahsilat" if f["tur"] == "satis" else "odeme",
                        "tarih": odeme.get("tarih") or f["tarih"],
                        "hesap_id": odeme["hesap_id"], "tutar": tutar,
                        "cari_id": f["cari_id"], "fatura_id": fid,
                        "aciklama": f"{f['no']} nolu fatura",
                    })
        return self.fatura(fid)

    def fatura_guncelle(self, kid, veri):
        eski = self.fatura(kid)
        with self.kilit, self.db:
            f, kalemler = self._fatura_oku({**veri, "tur": eski["tur"]}, eski["id"])
            if f["genel_toplam"] < eski["odenen"]:
                raise Hata("Yeni fatura toplamı bu faturaya yapılmış ödemelerden az olamaz. "
                           "Önce ödemeleri düzenleyin.")
            if f["cari_id"] != eski["cari_id"] and eski["odemeler"]:
                raise Hata("Ödemesi olan bir faturanın carisi değiştirilemez.")
            self.db.execute("""
                UPDATE faturalar SET no = :no, cari_id = :cari_id, tarih = :tarih,
                  vade = :vade, aciklama = :aciklama, tevkifat = :tevkifat,
                  ara_toplam = :ara_toplam, kdv_toplam = :kdv_toplam,
                  tevkif_tutar = :tevkif_tutar, genel_toplam = :genel_toplam
                WHERE id = :id""", {**f, "id": eski["id"]})
            self._kalemleri_yaz(eski["id"], kalemler)
        return self.fatura(eski["id"])

    def fatura_sil(self, kid, odemelerle=False):
        f = self.fatura(kid)
        with self.kilit, self.db:
            if odemelerle:
                self.db.execute("DELETE FROM hareketler WHERE fatura_id = ?", (f["id"],))
            self.db.execute("DELETE FROM faturalar WHERE id = ?", (f["id"],))
        return {"silindi": f["id"]}

    # ---- kasa/banka hareketleri

    def hareketler(self, sorgu):
        kosul, p = ["1 = 1"], []
        hesap_id = None
        if sorgu.get("tur"):
            turler = [t for t in str(sorgu["tur"]).split(",")
                      if t in ("tahsilat", "odeme", "gelir", "gider", "virman")]
            if turler:
                kosul.append(f"h.tur IN ({','.join('?' for _ in turler)})")
                p += turler
        if sorgu.get("hesap_id"):
            hesap_id = _tamsayi(sorgu["hesap_id"], "Hesap", 1)
            kosul.append("(h.hesap_id = ? OR h.hedef_hesap_id = ?)")
            p += [hesap_id, hesap_id]
        for alan in ("cari_id", "kategori_id", "fatura_id"):
            if sorgu.get(alan):
                kosul.append(f"h.{alan} = ?")
                p.append(_tamsayi(sorgu[alan], alan, 1))
        if sorgu.get("bas"):
            kosul.append("h.tarih >= ?")
            p.append(_tarih(sorgu["bas"], "Başlangıç"))
        if sorgu.get("bit"):
            kosul.append("h.tarih <= ?")
            p.append(_tarih(sorgu["bit"], "Bitiş"))
        with self.kilit:
            satirlar = self._hepsi(f"""
                SELECT h.*, s.ad AS hesap_ad, s.tur AS hesap_tur, d.ad AS hedef_hesap_ad,
                  c.ad AS cari_ad, k.ad AS kategori_ad, f.no AS fatura_no
                FROM hareketler h
                JOIN hesaplar s ON s.id = h.hesap_id
                LEFT JOIN hesaplar d ON d.id = h.hedef_hesap_id
                LEFT JOIN cariler c ON c.id = h.cari_id
                LEFT JOIN kategoriler k ON k.id = h.kategori_id
                LEFT JOIN faturalar f ON f.id = h.fatura_id
                WHERE {' AND '.join(kosul)}
                ORDER BY h.tarih, h.id""", *p)
            acilis = 0
            if hesap_id:
                hesap = self._bir("SELECT * FROM hesaplar WHERE id = ?", hesap_id)
                acilis = hesap["acilis_bakiye"] if hesap else 0
                if sorgu.get("bas"):
                    # Başlangıçtan önceki hareketler devreden bakiyeye eklenir.
                    once = self._bir(f"""
                        SELECT COALESCE(SUM(CASE
                          WHEN x.hesap_id = ? AND x.tur IN ('tahsilat', 'gelir') THEN x.tutar
                          WHEN x.hesap_id = ? THEN -x.tutar
                          ELSE x.tutar END), 0) AS t
                        FROM hareketler x
                        WHERE (x.hesap_id = ? OR (x.tur = 'virman' AND x.hedef_hesap_id = ?))
                          AND x.tarih < ?""",
                        hesap_id, hesap_id, hesap_id, hesap_id, _tarih(sorgu["bas"], "Başlangıç"))
                    acilis += once["t"]
        for s in satirlar:
            if hesap_id:
                giris = (s["tur"] in ("tahsilat", "gelir") and s["hesap_id"] == hesap_id) or (
                    s["tur"] == "virman" and s["hedef_hesap_id"] == hesap_id)
            else:
                giris = s["tur"] in ("tahsilat", "gelir")
            s["yon"] = "giris" if giris else ("transfer" if s["tur"] == "virman"
                                              and not hesap_id else "cikis")
            if hesap_id:
                acilis += s["tutar"] if giris else -s["tutar"]
                s["bakiye"] = acilis
        satirlar.reverse()
        limit = _tamsayi(sorgu.get("limit"), "Limit", 1, 100000, 0)
        return satirlar[:limit] if limit else satirlar

    def hareket(self, kid):
        sonuc = self.hareketler({})
        kid = _tamsayi(kid, "Hareket", 1)
        for s in sonuc:
            if s["id"] == kid:
                return s
        raise Hata("Hareket bulunamadı.", 404)

    def _hareket_yaz(self, veri, mevcut=None):
        if not isinstance(veri, dict):
            raise Hata("Geçersiz istek.")
        tur = _secim(veri.get("tur"), "İşlem türü",
                     ("tahsilat", "odeme", "gelir", "gider", "virman"))
        tarih = _tarih(veri.get("tarih"), "Tarih")
        hesap_id = self._var_mi("hesaplar", veri.get("hesap_id"), "Kasa/banka hesabı")
        tutar = _para(veri.get("tutar"), "Tutar", sifir_olur=False)
        aciklama = _metin(veri.get("aciklama"), "Açıklama", uzunluk=500) or None
        belge_no = _metin(veri.get("belge_no"), "Belge no", uzunluk=40) or None
        hedef = cari_id = fatura_id = kategori_id = None
        if tur == "virman":
            hedef = self._var_mi("hesaplar", veri.get("hedef_hesap_id"), "Hedef hesap")
            if hedef == hesap_id:
                raise Hata("Kaynak ve hedef hesap aynı olamaz.")
        elif tur in ("tahsilat", "odeme"):
            fatura_id = self._var_mi("faturalar", veri.get("fatura_id"), "Fatura", False)
            if fatura_id:
                f = self._fatura_satirlari("f.id = ?", (fatura_id,))[0]
                beklenen = "satis" if tur == "tahsilat" else "alis"
                if f["tur"] != beklenen:
                    raise Hata("Tahsilat yalnızca satış, ödeme yalnızca alış faturasına "
                               "bağlanabilir.")
                kalan = f["kalan"] + (mevcut["tutar"] if mevcut and
                                      mevcut.get("fatura_id") == fatura_id else 0)
                if tutar > kalan:
                    raise Hata("Tutar faturanın kalan borcundan fazla olamaz.")
                cari_id = f["cari_id"]
            else:
                cari_id = self._var_mi("cariler", veri.get("cari_id"), "Cari")
        else:
            kategori_id = self._var_mi("kategoriler", veri.get("kategori_id"), "Kategori",
                                       False)
            if kategori_id:
                ktur = self.db.execute("SELECT tur FROM kategoriler WHERE id = ?",
                                       (kategori_id,)).fetchone()[0]
                if ktur != tur:
                    raise Hata("Kategori türü işlem türüyle uyuşmuyor.")
            cari_id = self._var_mi("cariler", veri.get("cari_id"), "Cari", False)
        alanlar = {"tarih": tarih, "tur": tur, "hesap_id": hesap_id, "hedef_hesap_id": hedef,
                   "tutar": tutar, "cari_id": cari_id, "fatura_id": fatura_id,
                   "kategori_id": kategori_id, "aciklama": aciklama, "belge_no": belge_no}
        if mevcut:
            atama = ", ".join(f"{k} = :{k}" for k in alanlar)
            self.db.execute(f"UPDATE hareketler SET {atama} WHERE id = :id",
                            {**alanlar, "id": mevcut["id"]})
            return mevcut["id"]
        sutun = ", ".join(alanlar)
        yer = ", ".join(f":{k}" for k in alanlar)
        return self.db.execute(f"INSERT INTO hareketler ({sutun}) VALUES ({yer})",
                               alanlar).lastrowid

    def hareket_ekle(self, veri):
        with self.kilit, self.db:
            kid = self._hareket_yaz(veri)
        return self.hareket(kid)

    def hareket_guncelle(self, kid, veri):
        mevcut = self.hareket(kid)
        with self.kilit, self.db:
            self._hareket_yaz(veri, mevcut)
        return self.hareket(mevcut["id"])

    def hareket_sil(self, kid):
        mevcut = self.hareket(kid)
        with self.kilit, self.db:
            self.db.execute("DELETE FROM hareketler WHERE id = ?", (mevcut["id"],))
        return {"silindi": mevcut["id"]}

    # ---- özet ve raporlar

    def _donem(self, bas, bit):
        """[bas, bit] aralığının toplamları (KDV hariç, tahakkuk esaslı)."""
        f = self._bir("""
            SELECT
              COALESCE(SUM(CASE WHEN tur = 'satis' THEN ara_toplam END), 0) AS satis,
              COALESCE(SUM(CASE WHEN tur = 'satis' THEN kdv_toplam END), 0) AS satis_kdv,
              COALESCE(SUM(CASE WHEN tur = 'satis' THEN tevkif_tutar END), 0) AS satis_tevkif,
              COALESCE(SUM(CASE WHEN tur = 'satis' THEN 1 END), 0) AS satis_adet,
              COALESCE(SUM(CASE WHEN tur = 'alis' THEN ara_toplam END), 0) AS alis,
              COALESCE(SUM(CASE WHEN tur = 'alis' THEN kdv_toplam END), 0) AS alis_kdv,
              COALESCE(SUM(CASE WHEN tur = 'alis' THEN tevkif_tutar END), 0) AS alis_tevkif,
              COALESCE(SUM(CASE WHEN tur = 'alis' THEN 1 END), 0) AS alis_adet
            FROM faturalar WHERE tarih BETWEEN ? AND ?""", bas, bit)
        h = self._bir("""
            SELECT
              COALESCE(SUM(CASE WHEN tur = 'gelir' THEN tutar END), 0) AS gelir,
              COALESCE(SUM(CASE WHEN tur = 'gider' THEN tutar END), 0) AS gider,
              COALESCE(SUM(CASE WHEN tur IN ('tahsilat', 'gelir') THEN tutar END), 0)
                AS nakit_giris,
              COALESCE(SUM(CASE WHEN tur IN ('odeme', 'gider') THEN tutar END), 0)
                AS nakit_cikis
            FROM hareketler WHERE tarih BETWEEN ? AND ?""", bas, bit)
        d = {**f, **h}
        d["toplam_gelir"] = d["satis"] + d["gelir"]
        d["toplam_gider"] = d["alis"] + d["gider"]
        d["net"] = d["toplam_gelir"] - d["toplam_gider"]
        return d

    def _aylik(self, bas_ay, ay_sayisi):
        bas = bas_ay.isoformat()
        bit = (_ay_ekle(bas_ay, ay_sayisi) - dt.timedelta(days=1)).isoformat()
        aylar = {}
        for i in range(ay_sayisi):
            a = _ay_ekle(bas_ay, i).isoformat()[:7]
            aylar[a] = {"ay": a, "satis": 0, "alis": 0, "gelir": 0, "gider": 0}
        for r in self.db.execute("""
                SELECT substr(tarih, 1, 7) AS ay, tur, SUM(ara_toplam) AS t
                FROM faturalar WHERE tarih BETWEEN ? AND ? GROUP BY ay, tur""", (bas, bit)):
            if r["ay"] in aylar:
                aylar[r["ay"]][r["tur"]] = r["t"]
        for r in self.db.execute("""
                SELECT substr(tarih, 1, 7) AS ay, tur, SUM(tutar) AS t
                FROM hareketler WHERE tur IN ('gelir', 'gider') AND tarih BETWEEN ? AND ?
                GROUP BY ay, tur""", (bas, bit)):
            if r["ay"] in aylar:
                aylar[r["ay"]][r["tur"]] = r["t"]
        sonuc = []
        for a in aylar.values():
            a["toplam_gelir"] = a["satis"] + a["gelir"]
            a["toplam_gider"] = a["alis"] + a["gider"]
            a["net"] = a["toplam_gelir"] - a["toplam_gider"]
            sonuc.append(a)
        return sonuc

    def _kategori_dagilimi(self, tur, bas, bit):
        return self._hepsi("""
            SELECT COALESCE(k.id, 0) AS id, COALESCE(k.ad, 'Kategorisiz') AS ad,
                   SUM(h.tutar) AS toplam, COUNT(*) AS adet
            FROM hareketler h LEFT JOIN kategoriler k ON k.id = h.kategori_id
            WHERE h.tur = ? AND h.tarih BETWEEN ? AND ?
            GROUP BY COALESCE(k.id, 0) ORDER BY toplam DESC""", tur, bas, bit)

    def ozet(self):
        bugun = dt.date.today()
        ay_bas = bugun.replace(day=1)
        onceki_bas = _ay_ekle(ay_bas, -1)
        onceki_bit = ay_bas - dt.timedelta(days=1)
        # Önceki ayın aynı gününe kadar olan kısım (adil karşılaştırma için).
        onceki_ayni_gun = min(onceki_bas.replace(day=1) + dt.timedelta(days=bugun.day - 1),
                              onceki_bit)
        hesaplar = self.listele("hesaplar", {"arsiv": "0"})
        cariler = self.listele("cariler")
        acik = self.faturalar({"durum": "acik"})
        with self.kilit:
            bu_ay = self._donem(ay_bas.isoformat(), bugun.isoformat())
            onceki = self._donem(onceki_bas.isoformat(), onceki_ayni_gun.isoformat())
            aylik = self._aylik(_ay_ekle(ay_bas, -11), 12)
            giderler = self._kategori_dagilimi("gider", ay_bas.isoformat(), bugun.isoformat())
        son = self.hareketler({"limit": 8})
        son_faturalar = self.faturalar({})[:8]
        olaylar = [{"tarih": f["tarih"], "olusturma": f["olusturma"], "kaynak": "fatura",
                    "id": f["id"], "tur": f["tur"], "baslik": f["cari_ad"],
                    "alt": f["no"], "tutar": f["genel_toplam"]} for f in son_faturalar]
        olaylar += [{"tarih": h["tarih"], "olusturma": h["olusturma"], "kaynak": "hareket",
                     "id": h["id"], "tur": h["tur"],
                     "baslik": h["cari_ad"] or h["kategori_ad"] or h["aciklama"] or
                     ("Virman" if h["tur"] == "virman" else "İşlem"),
                     "alt": h["hesap_ad"] + (f" → {h['hedef_hesap_ad']}"
                                             if h["hedef_hesap_ad"] else ""),
                     "tutar": h["tutar"]} for h in son]
        olaylar.sort(key=lambda o: (o["tarih"], o["olusturma"]), reverse=True)
        alacak = [f for f in acik if f["tur"] == "satis"]
        borc = [f for f in acik if f["tur"] == "alis"]
        return {
            "bugun": bugun.isoformat(),
            "nakit": sum(h["bakiye"] for h in hesaplar),
            "hesaplar": hesaplar,
            "bu_ay": bu_ay, "onceki_ay": onceki,
            "alacak_toplam": sum(c["bakiye"] for c in cariler if c["bakiye"] > 0),
            "borc_toplam": -sum(c["bakiye"] for c in cariler if c["bakiye"] < 0),
            "geciken_alacak": sum(f["kalan"] for f in alacak if f["durum"] == "gecikti"),
            "aylik": aylik,
            "gider_dagilimi": giderler,
            "acik_alacaklar": sorted(alacak, key=lambda f: f["vade"] or f["tarih"])[:6],
            "acik_borclar": sorted(borc, key=lambda f: f["vade"] or f["tarih"])[:6],
            "son_islemler": olaylar[:8],
            "bos": not cariler and not son and not son_faturalar,
        }

    def rapor(self, sorgu):
        bas = _tarih(sorgu.get("bas"), "Başlangıç")
        bit = _tarih(sorgu.get("bit"), "Bitiş")
        if bit < bas:
            raise Hata("Bitiş tarihi başlangıçtan önce olamaz.")
        bas_t = dt.date.fromisoformat(bas)
        bit_t = dt.date.fromisoformat(bit)
        ay_sayisi = (bit_t.year - bas_t.year) * 12 + bit_t.month - bas_t.month + 1
        with self.kilit:
            toplam = self._donem(bas, bit)
            aylik = self._aylik(bas_t.replace(day=1), min(ay_sayisi, 60))
            gelirler = self._kategori_dagilimi("gelir", bas, bit)
            giderler = self._kategori_dagilimi("gider", bas, bit)
            urunler = self._hepsi("""
                SELECT COALESCE(u.ad, k.aciklama) AS ad, k.birim,
                  SUM(CASE WHEN f.tur = 'alis' THEN k.miktar ELSE 0 END) AS alis_miktar,
                  SUM(CASE WHEN f.tur = 'alis' THEN k.tutar ELSE 0 END) AS alis_tutar,
                  SUM(CASE WHEN f.tur = 'satis' THEN k.miktar ELSE 0 END) AS satis_miktar,
                  SUM(CASE WHEN f.tur = 'satis' THEN k.tutar ELSE 0 END) AS satis_tutar
                FROM fatura_kalemleri k JOIN faturalar f ON f.id = k.fatura_id
                LEFT JOIN urunler u ON u.id = k.urun_id
                WHERE f.tarih BETWEEN ? AND ?
                GROUP BY COALESCE(u.ad, k.aciklama), k.birim
                ORDER BY satis_tutar + alis_tutar DESC""", bas, bit)
            musteriler = self._hepsi("""
                SELECT c.id, c.ad, SUM(f.ara_toplam) AS toplam, COUNT(*) AS adet
                FROM faturalar f JOIN cariler c ON c.id = f.cari_id
                WHERE f.tur = 'satis' AND f.tarih BETWEEN ? AND ?
                GROUP BY c.id ORDER BY toplam DESC LIMIT 10""", bas, bit)
            tedarikciler = self._hepsi("""
                SELECT c.id, c.ad, SUM(f.ara_toplam) AS toplam, COUNT(*) AS adet
                FROM faturalar f JOIN cariler c ON c.id = f.cari_id
                WHERE f.tur = 'alis' AND f.tarih BETWEEN ? AND ?
                GROUP BY c.id ORDER BY toplam DESC LIMIT 10""", bas, bit)
        for u in urunler:
            u["alis_miktar"] = round(u["alis_miktar"], 3)
            u["satis_miktar"] = round(u["satis_miktar"], 3)
        kdv = {
            "hesaplanan": toplam["satis_kdv"],
            "satista_tevkif": toplam["satis_tevkif"],
            "indirilecek": toplam["alis_kdv"],
            "alista_tevkif": toplam["alis_tevkif"],
        }
        kdv["fark"] = kdv["hesaplanan"] - kdv["satista_tevkif"] - kdv["indirilecek"]
        return {"bas": bas, "bit": bit, "toplam": toplam, "aylik": aylik,
                "gelirler": gelirler, "giderler": giderler, "urunler": urunler,
                "musteriler": musteriler, "tedarikciler": tedarikciler, "kdv": kdv}

    # ---- yedek, geri yükleme, sıfırlama

    def disa_aktar(self):
        with self.kilit:
            tablolar = {t: self._hepsi(f"SELECT * FROM {t}") for t in TABLOLAR}
        return {"uygulama": "defter", "surum": SEMA_SURUMU,
                "tarih": dt.datetime.now().isoformat(timespec="seconds"),
                "tablolar": tablolar}

    def ice_aktar(self, veri):
        if not isinstance(veri, dict) or veri.get("uygulama") != "defter" or \
                not isinstance(veri.get("tablolar"), dict):
            raise Hata("Bu dosya bir Defter yedeği değil.")
        with self.kilit:
            try:
                self.db.execute("BEGIN")
                for t in reversed(TABLOLAR):
                    self.db.execute(f"DELETE FROM {t}")
                for t in TABLOLAR:
                    satirlar = veri["tablolar"].get(t) or []
                    if not isinstance(satirlar, list):
                        raise Hata("Yedek dosyası bozuk.")
                    sutunlar = [r[1] for r in self.db.execute(f"PRAGMA table_info({t})")]
                    for s in satirlar:
                        if not isinstance(s, dict):
                            raise Hata("Yedek dosyası bozuk.")
                        alanlar = [k for k in s if k in sutunlar]
                        self.db.execute(
                            f"INSERT INTO {t} ({', '.join(alanlar)}) "
                            f"VALUES ({', '.join('?' for _ in alanlar)})",
                            [s[k] for k in alanlar])
                if self.db.execute("PRAGMA foreign_key_check").fetchone():
                    raise Hata("Yedek dosyasındaki kayıtlar birbiriyle tutarsız.")
                for k, v in VARSAYILAN_AYARLAR.items():
                    self.db.execute("INSERT OR IGNORE INTO ayarlar VALUES (?, ?)", (k, v))
                self.db.execute("INSERT OR REPLACE INTO ayarlar VALUES ('sema_surumu', ?)",
                                (str(SEMA_SURUMU),))
                self.db.execute("COMMIT")
            except sqlite3.Error as e:
                self.db.execute("ROLLBACK")
                raise Hata(f"Yedek yüklenemedi: {e}") from None
            except Exception:
                self.db.execute("ROLLBACK")
                raise
        return {"tamam": True}

    def sifirla(self):
        with self.kilit, self.db:
            for t in reversed(TABLOLAR):
                if t != "ayarlar":
                    self.db.execute(f"DELETE FROM {t}")
            self._varsayilan_kayitlar()
        return {"tamam": True}

    def yedek_kopyala(self, hedef):
        """Çalışan veritabanını dosyaya kopyalar (sıfırlama/geri yükleme öncesi)."""
        hedef = Path(hedef)
        hedef.parent.mkdir(parents=True, exist_ok=True)
        with self.kilit:
            h = sqlite3.connect(str(hedef))
            try:
                self.db.backup(h)
            finally:
                h.close()
        return hedef

    # ---- örnek veri

    def ornek_veri(self):
        with self.kilit:
            dolu = self.db.execute(
                "SELECT (SELECT COUNT(*) FROM cariler) + (SELECT COUNT(*) FROM faturalar)"
                " + (SELECT COUNT(*) FROM hareketler)").fetchone()[0]
        if dolu:
            raise Hata("Örnek veri yalnızca boş bir defterde yüklenebilir. Önce "
                       "Ayarlar'dan verileri sıfırlayın.", 409)
        with self.kilit, self.db:
            _ornek_doldur(self)
        return {"tamam": True}


# ---------------------------------------------------------------- örnek veri

def _ornek_doldur(m):
    """Bir hurda deposunun son 12 ayına benzeyen, tamamen hayali veriler."""
    db = m.db
    r = random.Random(2734)
    bugun = dt.date.today()

    db.execute("UPDATE ayarlar SET deger = ? WHERE anahtar = 'firma_adi'",
               ("Örnek Hurda Geri Dönüşüm Ltd. Şti.",))
    db.execute("UPDATE ayarlar SET deger = ? WHERE anahtar = 'firma_adres'",
               ("Organize Sanayi Bölgesi 4. Cadde No: 12",))
    db.execute("UPDATE ayarlar SET deger = ? WHERE anahtar = 'firma_vergi_no'",
               ("1234567890",))

    kasa, banka = [r[0] for r in db.execute("SELECT id FROM hesaplar ORDER BY id LIMIT 2")]
    db.execute("UPDATE hesaplar SET acilis_bakiye = 90000000 WHERE id = ?", (kasa,))
    db.execute("UPDATE hesaplar SET acilis_bakiye = 500000000, banka = 'Örnek Bankası' "
               "WHERE id = ?", (banka,))
    banka2 = db.execute("INSERT INTO hesaplar (ad, tur, banka, acilis_bakiye) "
                        "VALUES ('Ticari Hesap 2', 'banka', 'Deneme Bankası', 30000000)").lastrowid

    kat = {r["ad"]: r["id"] for r in db.execute("SELECT id, ad FROM kategoriler")}

    urunler = [  # ad, birim, satış fiyatı (TL), alış iskontosu
        ("DKP Hurda", "ton", 20355, 0.885), ("Ekstra Hurda", "ton", 19530, 0.885),
        ("1. Grup Hurda", "ton", 19390, 0.88), ("2. Grup Hurda", "ton", 19320, 0.88),
        ("Talaş", "ton", 17870, 0.87), ("Bakır Hurda", "kg", 385, 0.88),
        ("Alüminyum Hurda", "kg", 92, 0.86),
    ]
    urun_id = {}
    for ad, birim, fiyat, isk in urunler:
        urun_id[ad] = db.execute("""
            INSERT INTO urunler (ad, birim, alis_fiyat, satis_fiyat, kdv_orani, acilis_stok)
            VALUES (?, ?, ?, ?, 0, ?)""",
            (ad, birim, int(fiyat * isk * 100), fiyat * 100,
             25 if birim == "ton" else 400)).lastrowid
    nakliye = db.execute("""INSERT INTO urunler (ad, birim, satis_fiyat, kdv_orani, stok_takip)
                            VALUES ('Nakliye hizmeti', 'sefer', 850000, 20, 0)""").lastrowid

    def cari(ad, tur, **ek):
        return db.execute("""
            INSERT INTO cariler (ad, tur, yetkili, telefon, vergi_dairesi, vergi_no, adres,
              acilis_bakiye) VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (ad, tur, ek.get("yetkili"), ek.get("telefon"), ek.get("vd"), ek.get("vn"),
             ek.get("adres"), ek.get("acilis", 0))).lastrowid

    musteriler = [
        cari("Yıldırım Çelik Hadde San. A.Ş.", "musteri", yetkili="Selin Arı",
             telefon="0 (262) 555 01 10", vd="Kocaeli", vn="1111111111"),
        cari("Körfez Döküm ve Metal A.Ş.", "musteri", yetkili="Emre Kaplan",
             telefon="0 (232) 555 02 20", vd="İzmir", vn="2222222222", acilis=42000000),
        cari("Marmara Ergitme Tesisleri Ltd.", "musteri", yetkili="Ayşe Tan",
             telefon="0 (224) 555 03 30", vd="Bursa", vn="3333333333"),
        cari("Bakırkent Kablo San. Ltd. Şti.", "musteri", yetkili="Can Demir",
             telefon="0 (212) 555 04 40", vd="İstanbul", vn="4444444444"),
    ]
    tedarikciler = [
        cari("Aksoy Hurda Toplama", "tedarikci", yetkili="Hasan Aksoy",
             telefon="0 (532) 555 10 10"),
        cari("Güneş Söküm ve Yıkım Ltd.", "tedarikci", yetkili="Murat Güneş",
             telefon="0 (533) 555 20 20", vd="Gebze", vn="5555555555"),
        cari("Demirtaş Oto Hurda", "tedarikci", yetkili="Kemal Demirtaş",
             telefon="0 (535) 555 30 30", acilis=-6500000),
        cari("Kuzey Sanayi Atıkları A.Ş.", "tedarikci", yetkili="Derya Kuzey",
             telefon="0 (216) 555 40 40", vd="Kartal", vn="6666666666"),
        cari("Usta Metal Geri Kazanım", "her_ikisi", yetkili="Zeynep Usta",
             telefon="0 (536) 555 50 50"),
    ]

    sayac = {"satis": 0, "alis": 0}

    def fatura(tur, cari_id, tarih, kalemler, tevkifat=0, vade_gun=30, aciklama=None):
        sayac[tur] += 1
        on = "SAT" if tur == "satis" else "ALS"
        no = f"{on}{tarih.year}{sayac[tur]:09d}"
        hesaplanmis = []
        for urun, miktar, fiyat in kalemler:
            oran = 20 if urun == "Nakliye hizmeti" else 0  # hurda teslimi KDV'den istisna
            tutar, kdv = kalem_hesapla(miktar, fiyat, oran)
            hesaplanmis.append((urun, miktar, fiyat, tutar, kdv, oran))
        ara = sum(k[3] for k in hesaplanmis)
        kdv_t = sum(k[4] for k in hesaplanmis)
        tevkif = tevkif_hesapla(kdv_t, tevkifat)
        vade = (tarih + dt.timedelta(days=vade_gun)).isoformat()
        fid = db.execute("""
            INSERT INTO faturalar (tur, no, cari_id, tarih, vade, aciklama, tevkifat,
              ara_toplam, kdv_toplam, tevkif_tutar, genel_toplam)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (tur, no, cari_id, tarih.isoformat(), vade, aciklama, tevkifat, ara, kdv_t,
             tevkif, ara + kdv_t - tevkif)).lastrowid
        for i, (urun, miktar, fiyat, tutar, kdv, oran) in enumerate(hesaplanmis, 1):
            uid = urun_id.get(urun, nakliye if urun == "Nakliye hizmeti" else None)
            birim = next((b for a, b, *_ in urunler if a == urun), "sefer")
            db.execute("""
                INSERT INTO fatura_kalemleri (fatura_id, sira, urun_id, aciklama, miktar,
                  birim, birim_fiyat, kdv_orani, tutar, kdv_tutar)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (fid, i, uid, urun, miktar, birim, fiyat, oran, tutar, kdv))
        return fid, ara + kdv_t - tevkif, dt.date.fromisoformat(vade)

    def hareket(tur, tarih, hesap, tutar, **ek):
        if tarih > bugun or tutar <= 0:
            return
        db.execute("""
            INSERT INTO hareketler (tarih, tur, hesap_id, hedef_hesap_id, tutar, cari_id,
              fatura_id, kategori_id, aciklama) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (tarih.isoformat(), tur, hesap, ek.get("hedef"), tutar, ek.get("cari"),
             ek.get("fatura"), ek.get("kategori"), ek.get("aciklama")))

    stok = {ad: (25 if birim == "ton" else 400) for ad, birim, *_ in urunler}
    ay0 = _ay_ekle(bugun.replace(day=1), -11)
    for i in range(12):
        ay = _ay_ekle(ay0, i)
        son_gun = (_ay_ekle(ay, 1) - dt.timedelta(days=1)).day
        if ay > bugun:
            break
        artis = 0.86 + 0.14 * i / 11 + r.uniform(-0.015, 0.015)

        def gun():
            return ay.replace(day=r.randint(1, son_gun))

        # Alışlar: küçük tedarikçilerden, çoğu peşin ya da kısa vadeli.
        for _ in range(r.randint(7, 9)):
            tarih = gun()
            if tarih > bugun:
                continue
            kalemler = []
            for ad, birim, fiyat, isk in r.sample(urunler[:5], r.randint(1, 2)):
                miktar = round(r.uniform(8, 22), 3)
                kalemler.append((ad, miktar, int(fiyat * isk * artis * 100)))
                stok[ad] += miktar
            if r.random() < 0.35:
                ad, birim, fiyat, isk = urunler[r.choice([5, 6])]
                miktar = r.randint(300, 1500)
                kalemler.append((ad, miktar, int(fiyat * isk * artis * 100)))
                stok[ad] += miktar
            ted = r.choice(tedarikciler)
            fid, toplam, vade = fatura("alis", ted, tarih, kalemler,
                                       vade_gun=r.choice([0, 7, 15, 30]))
            if vade <= bugun - dt.timedelta(days=3) or r.random() < 0.5:
                hesap = kasa if toplam < 25000000 and r.random() < 0.7 else banka
                hareket("odeme", min(vade, bugun) if vade >= tarih else tarih, hesap, toplam,
                        cari=ted, fatura=fid, aciklama="Fatura ödemesi")

        # Satışlar: fabrikalara, tevkifatlı ve 30 gün vadeli; stoktan fazlası satılmaz.
        for _ in range(r.randint(5, 6)):
            tarih = gun()
            if tarih > bugun:
                continue
            kalemler = []
            eldeki = [u for u in urunler[:5] if stok[u[0]] >= 12]
            for ad, birim, fiyat, isk in r.sample(eldeki, min(len(eldeki), r.randint(1, 2))):
                miktar = round(min(r.uniform(22, 36), stok[ad] * 0.85), 3)
                kalemler.append((ad, miktar, int(fiyat * artis * 100)))
                stok[ad] -= miktar
            if not kalemler:
                continue
            mus = r.choice(musteriler[:3])
            if r.random() < 0.3:
                kalemler.append(("Nakliye hizmeti", r.randint(1, 3), 850000))
            fid, toplam, vade = fatura("satis", mus, tarih, kalemler)
            if vade <= bugun:
                if r.random() < 0.88:
                    hareket("tahsilat", vade, banka, toplam,
                            cari=mus, fatura=fid, aciklama="Havale ile tahsilat")
                else:
                    kismi = int(toplam * r.choice([0.4, 0.5, 0.6]))
                    hareket("tahsilat", vade, banka, kismi, cari=mus, fatura=fid,
                            aciklama="Kısmi tahsilat")
                    if r.random() < 0.6:
                        hareket("tahsilat", vade + dt.timedelta(days=30), banka,
                                toplam - kismi, cari=mus, fatura=fid,
                                aciklama="Kalan tutarın tahsilatı")
        tarih = gun()
        if tarih <= bugun and (stok["Bakır Hurda"] > 200 or stok["Alüminyum Hurda"] > 300):
            kalemler = []
            for ad, fiyat in (("Bakır Hurda", 385), ("Alüminyum Hurda", 92)):
                miktar = int(stok[ad] * r.uniform(0.6, 0.9))
                if miktar > 0:
                    kalemler.append((ad, miktar, int(fiyat * artis * 100)))
                    stok[ad] -= miktar
            fid, toplam, vade = fatura("satis", musteriler[3], tarih, kalemler, vade_gun=15)
            if vade <= bugun:
                hareket("tahsilat", vade, banka, toplam, cari=musteriler[3], fatura=fid,
                        aciklama="EFT")

        # Sabit giderler
        for ad, tutar, gun_no, hesap in [
                ("Kira", 4500000, 1, banka), ("Personel maaşları", 22000000, 5, banka),
                ("Vergi ve SGK", 8000000, 26, banka),
                ("Elektrik, su, doğalgaz", r.randint(900000, 1800000), 12, banka),
                ("Banka masrafları", r.randint(15000, 60000), 28, banka)]:
            hareket("gider", ay.replace(day=min(gun_no, son_gun)), hesap,
                    int(tutar * (0.9 + 0.1 * artis)), kategori=kat.get(ad), aciklama=ad)
        for _ in range(r.randint(3, 5)):
            hareket("gider", gun(), kasa, r.randint(250000, 900000), kategori=kat["Yakıt"],
                    aciklama="Kamyon yakıtı")
        for _ in range(r.randint(1, 3)):
            hareket("gider", gun(), kasa, r.randint(40000, 180000),
                    kategori=kat[r.choice(["Yemek", "Ofis ve kırtasiye", "Araç bakım"])],
                    aciklama=None)
        if r.random() < 0.5:
            hareket("gider", gun(), kasa, r.randint(600000, 2400000), kategori=kat["Nakliye"],
                    aciklama="Dış nakliye")
        hareket("gelir", ay.replace(day=min(28, son_gun)), banka, r.randint(80000, 260000),
                kategori=kat["Faiz geliri"], aciklama="Vadeli hesap faizi")
        hareket("virman", ay.replace(day=min(3, son_gun)), banka, 20000000, hedef=kasa,
                aciklama="Kasaya nakit çekimi")
        if r.random() < 0.3:
            hareket("virman", ay.replace(day=min(20, son_gun)), banka, 5000000, hedef=banka2,
                    aciklama="Hesaplar arası transfer")


def json_dok(veri):
    return json.dumps(veri, ensure_ascii=False, separators=(",", ":"))


__all__ = ["Muhasebe", "Hata", "kalem_hesapla", "tevkif_hesapla", "fatura_durumu",
           "json_dok", "BIRIMLER", "KDV_ORANLARI"]
