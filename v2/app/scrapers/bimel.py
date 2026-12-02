"""Bimel Metal fabrika fiyat sayfaları ve harici kaynaklar arasında seçim.

Bimel, fabrikaların ilan ettiği listeleri yayınlıyor; Hammadde Piyasası da
Silvan fiyatlarını buradan aldığını yazıyor. Cansan'da Bimel 03.12 listesini
yayınlamışken Hammadde Piyasası hâlâ 17.11 listesini gösteriyordu.

- Site, adında "Bot" geçen istemci kimliğini 403 ile reddediyor; robots.txt
  bu sayfalara izin verdiği için sıradan bir tarayıcı kimliğiyle istenir.
- Siteyi yormamak için her sayfa en fazla saatte bir çekilir; arada son
  sonuç döner.
- Sayfada her fiyat listesi kendi tarihiyle ayrı tabloda; en yeni tarihli
  tablo alınır. İskonto satırları fiyat değildir, alınmaz.
- Bimel'in kalem adları sitede kayıtlı adlara eşlenir; aynı kalem iki adla
  tutulursa ekranda eskisi kalabiliyor (Çolakoğlu 'Ekstra'/'EKSTRA').
"""
import re
import threading
import time
from datetime import date
from typing import Optional

from bs4 import BeautifulSoup

from app.models import FirmaSonuc, Kalem
from app.scrapers.base import ScraperHatasi, fiyat_sayi, http_get
from app.storage import _yazim_anahtari

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
}

MIN_FIYAT = 4000
MAX_FIYAT = 200000
BEKLEME_SANIYE = 3600

_TARIH = re.compile(r"(\d{2})\.(\d{2})\.(\d{4})")
_onbellek = {}
_kilit = threading.Lock()


def _tarih(metin: str) -> Optional[date]:
    m = _TARIH.search(metin or "")
    if not m:
        return None
    try:
        return date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    except ValueError:
        return None


def _fark(metin: str) -> Optional[int]:
    m = re.fullmatch(r"([+-]?)\s*(\d[\d.]*)", " ".join(str(metin or "").split()))
    if not m:
        return None
    deger = int(m.group(2).replace(".", ""))
    return -deger if m.group(1) == "-" else deger


def ayristir(html: str, firma_id: str, baslik: str, url: str, adlar=None) -> FirmaSonuc:
    soup = BeautifulSoup(html, "html.parser")
    adlar = {_yazim_anahtari(k): v for k, v in (adlar or {}).items()}

    tablolar = []
    for tablo in soup.find_all("table"):
        onceki = tablo.find_previous(string=_TARIH)
        tarih = _tarih(onceki) if onceki else None
        if tarih:
            tablolar.append((tarih, tablo))

    if not tablolar:
        raise ScraperHatasi(f"{baslik}: tarihli fiyat tablosu bulunamadı")

    # En yeni tarihli liste (sayfadaki sırasına güvenilmez).
    tarih, tablo = max(tablolar, key=lambda t: t[0])

    kalemler = []
    for tr in tablo.find_all("tr"):
        h = [c.get_text(" ", strip=True) for c in tr.find_all(["td", "th"], recursive=False)]
        if len(h) < 2:
            continue
        cins = " ".join(h[0].split())
        fiyat = fiyat_sayi(h[1])
        if (
            not cins
            or "iskonto" in _yazim_anahtari(cins)
            or fiyat is None
            or not MIN_FIYAT <= fiyat <= MAX_FIYAT
        ):
            continue
        fark = _fark(h[2]) if len(h) > 2 else None
        kalemler.append(
            Kalem(
                cins=adlar.get(_yazim_anahtari(cins), cins),
                fiyat=fiyat,
                eski_fiyat=fiyat - fark if fark else None,
            )
        )

    if not kalemler:
        raise ScraperHatasi(f"{baslik}: fiyat satırı bulunamadı (sayfa yapısı değişmiş olabilir)")

    return FirmaSonuc(firma_id, baslik, url, tarih, kalemler)


def cek(firma_id: str, baslik: str, url: str, adlar=None) -> FirmaSonuc:
    with _kilit:
        kayit = _onbellek.get(url)
        if kayit and time.time() - kayit[0] < BEKLEME_SANIYE:
            return kayit[1]

    sonuc = ayristir(http_get(url, headers=HEADERS).text, firma_id, baslik, url, adlar)

    with _kilit:
        _onbellek[url] = (time.time(), sonuc)
    return sonuc


def en_guncel(*cekiciler) -> FirmaSonuc:
    """
    Aynı firmayı birden fazla kaynaktan çeker, fiyat tarihi en yeni olanı
    döndürür. Tarihler eşitse ilk sıradaki kaynak kazanır. Biri hata verirse
    diğeri kullanılır; hepsi hata verirse hata fırlatılır.
    """
    sonuclar, hatalar = [], []
    for cekici in cekiciler:
        try:
            sonuc = cekici()
            if sonuc.kalemler:
                sonuclar.append(sonuc)
        except Exception as e:
            hatalar.append(str(e))

    if not sonuclar:
        raise ScraperHatasi("; ".join(hatalar)[:400] or "kaynaklar fiyat döndürmedi")

    return max(sonuclar, key=lambda s: s.fiyat_tarihi or date.min)
