"""Bimel Metal fabrika fiyat sayfaları ve harici kaynaklar arasında seçim.

Bimel, fabrikaların ilan ettiği listeleri yayınlıyor; Hammadde Piyasası da
Silvan fiyatlarını buradan aldığını yazıyor. Cansan'da Bimel 03.12 listesini
yayınlamışken Hammadde Piyasası hâlâ 17.11 listesini gösteriyordu.

Kaynak Bimel; yalnızca sayfayı getirme yöntemi değişir. Hepsi hemen, aynı
turda, sırayla denenir:
  1. Doğrudan (403/429'da farklı tarayıcı başlıklarıyla bir kez daha)
  2. Aktarım servisi, ham HTML (geçici hatada bir kez daha)
  3. Aktarım servisi, metin modu (ayrı işleme hattı)
  4. Google çeviri sunucusu (iki dil ayarıyla)
  5. İnternet arşivi "şimdi kaydet" (sayfa başına en fazla 3 saatte bir)
  6. Hammadde Piyasası (en_dogru: yalnızca kayıtlıyla aynıysa ya da gerçekten
     yeni listeyse)
  7. Hiçbiri olmazsa kayıtlı fiyatlar korunur, sonraki turda yeniden denenir.
Doğrudan olmayan yollardan sitedekinden eski liste kabul edilmez; metin,
Google ve arşiv yollarında kalem adları kayıtlı adlarla birebir uyuşmalı.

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

import requests
from bs4 import BeautifulSoup

from app.models import FirmaSonuc, Kalem
from app.scrapers.base import (
    ScraperHatasi,
    adlar_bilinen_mi,
    aktarim_ile_getir,
    aktarim_metin_getir,
    arsiv_ile_getir,
    ceviri_ile_getir,
    fiyat_sayi,
    http_get,
)
from app.storage import _yazim_anahtari

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
}

# İlk istek 403/429 alırsa hemen bu başlıklarla bir kez daha denenir.
TARAYICI_BASLIKLARI = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 "
        "(KHTML, like Gecko) Version/17.5 Safari/605.1.15"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
    "Referer": "https://www.bimelmetal.com/",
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


# Doğrudan erişimi engelleyen sayfalar bir süre doğrudan denenmez (her turda
# boşuna 403 almamak için); bu sürede aktarım yolu kullanılır.
_engel = {}

# Arşiv yolunun son denendiği zaman (sayfa başına).
_arsiv_son = {}
ARSIV_ARALIK_SANIYE = 3 * 3600


def _bildir(firma_id: str, mesaj: str) -> None:
    try:
        from app.storage import bildirim_ekle

        bildirim_ekle(firma_id=firma_id, tur="kaynak_durumu", mesaj=mesaj)
    except Exception as e:
        print(f"BİMEL BİLDİRİM HATASI: {type(e).__name__}: {e}")


def _hata_kodu(e: Exception) -> str:
    """Bildirim için kısa hata kodu: 'HTTP 403', yoksa hatanın türü."""
    kod = getattr(getattr(e, "response", None), "status_code", None)
    return f"HTTP {kod}" if kod else type(e).__name__


def _sayfayi_oku(firma_id: str, baslik: str, url: str, adlar) -> FirmaSonuc:
    hatalar = []
    engel = _engel.get(url)

    # 1) Doğrudan; 403/429 gelirse hemen tam tarayıcı başlıklarıyla bir kez daha
    if not engel or engel["sonraki"] <= time.time():
        try:
            try:
                html = http_get(url, headers=HEADERS).text
            except requests.HTTPError as e:
                kod = getattr(e.response, "status_code", None)
                if kod not in (403, 429):
                    raise
                html = http_get(url, headers=TARAYICI_BASLIKLARI).text
            sonuc = ayristir(html, firma_id, baslik, url, adlar)
            if _engel.pop(url, None):
                _bildir(firma_id, f"{baslik}: Bimel'e doğrudan erişim yeniden açıldı.")
            return sonuc
        except Exception as e:
            hatalar.append(f"doğrudan: {type(e).__name__}: {e}")
            engel = _engel.setdefault(url, {"hata": 0, "sonraki": 0.0})
            engel["hata"] += 1
            engel["sonraki"] = time.time() + min(6 * 3600, 3600 * engel["hata"])
            if engel["hata"] == 1:
                _bildir(
                    firma_id,
                    f"{baslik}: Bimel doğrudan erişimde hata verdi ({_hata_kodu(e)}); "
                    "aynı sayfa aktarım servisi üzerinden okunuyor.",
                )

    # 2..6) Aynı Bimel sayfası, başka sunucular üzerinden; hepsi hemen, sırayla.
    #   (ad, getir, ad_kontrolu): ad_kontrolu olan yollarda kalem adları
    #   sitedeki kayıtlı adlarla birebir uyuşmalı (çeviri/metin farkı yeni
    #   kalem açmasın). Hiçbir yoldan sitedekinden eski liste kabul edilmez
    #   (önbellekten ya da arşivden eski kopya gelebilir).
    def html_ile(getir):
        return lambda: ayristir(getir(), firma_id, baslik, url, adlar)

    def ikinci_deneme():
        time.sleep(2)
        return ayristir(aktarim_ile_getir(url), firma_id, baslik, url, adlar)

    yollar = [
        # Aktarım servisi: sayfayı kendi sunucusundan ister; bizim adresimizin
        # engellenmesi onu etkilemez. Geçici hatada 2 sn sonra bir kez daha.
        ("aktarım", html_ile(lambda: aktarim_ile_getir(url)), False),
        ("aktarım 2. deneme", ikinci_deneme, False),
        # Aynı servisin metin modu (ayrı işleme hattı).
        ("aktarım metin", lambda: ayristir_metin(aktarim_metin_getir(url), firma_id, baslik, url, adlar), True),
        # Google çeviri sunucusu (bağımsız altyapı), iki dil ayarıyla.
        ("google", html_ile(lambda: ceviri_ile_getir(url)), True),
        ("google 2", html_ile(lambda: ceviri_ile_getir(url, dil="de")), True),
    ]

    # İnternet arşivi sayfayı o an kendisi çeker (bağımsız altyapı). En ağır
    # yol (60 sn'ye kadar sürebilir, arşiv kısıtlama koyuyor): aynı sayfa için
    # en fazla 3 saatte bir denenir.
    if time.time() - _arsiv_son.get(url, 0.0) >= ARSIV_ARALIK_SANIYE:
        def arsiv():
            _arsiv_son[url] = time.time()
            return ayristir(arsiv_ile_getir(url), firma_id, baslik, url, adlar)

        yollar.append(("arşiv", arsiv, True))

    for ad, getir, ad_kontrolu in yollar:
        try:
            sonuc = getir()
        except Exception as e:
            hatalar.append(f"{ad}: {_hata_kodu(e)}")
            continue
        if ad_kontrolu and not adlar_bilinen_mi(firma_id, sonuc.kalemler):
            hatalar.append(f"{ad}: kalem adları kayıtlı adlarla uyuşmadı")
            continue
        if _sitedekinden_eski(firma_id, sonuc):
            hatalar.append(f"{ad}: liste sitedekinden eski ({sonuc.fiyat_tarihi})")
            continue
        return sonuc

    raise ScraperHatasi(f"{baslik}: Bimel okunamadı (" + "; ".join(hatalar)[:300] + ")")


def _sitedekinden_eski(firma_id: str, sonuc: FirmaSonuc) -> bool:
    onceki = _kayitli(firma_id)
    return bool(
        onceki
        and onceki.fiyat_tarihi
        and sonuc.fiyat_tarihi
        and sonuc.fiyat_tarihi < onceki.fiyat_tarihi
    )


# Aktarım servisinin metin modu: "... 25.11.2026" satırından sonra
# "DKP 20.350 TL+500" gibi satırlar.
_METIN_TARIH = re.compile(r"(\d{2}\.\d{2}\.\d{4})\s*$")
_METIN_SATIR = re.compile(
    r"^(?P<ad>.+?)\s+(?P<fiyat>\d{1,3}(?:\.\d{3})+|\d{4,6})\s*TL\s*(?P<fark>[+-]?\s*[\d.]+)?\s*$"
)


def ayristir_metin(metin: str, firma_id: str, baslik: str, url: str, adlar=None) -> FirmaSonuc:
    adlar = {_yazim_anahtari(k): v for k, v in (adlar or {}).items()}
    listeler = {}
    tarih = None

    for satir in str(metin or "").splitlines():
        satir = " ".join(satir.split())
        m = _METIN_TARIH.search(satir)
        if m:
            tarih = _tarih(m.group(1))
            continue
        m = _METIN_SATIR.match(satir)
        if not (tarih and m):
            continue
        cins = m.group("ad").strip(" |")
        fiyat = fiyat_sayi(m.group("fiyat"))
        if (
            "iskonto" in _yazim_anahtari(cins)
            or fiyat is None
            or not MIN_FIYAT <= fiyat <= MAX_FIYAT
        ):
            continue
        fark = _fark(m.group("fark")) if m.group("fark") else None
        listeler.setdefault(tarih, []).append(
            Kalem(
                cins=adlar.get(_yazim_anahtari(cins), cins),
                fiyat=fiyat,
                eski_fiyat=fiyat - fark if fark else None,
            )
        )

    if not listeler:
        raise ScraperHatasi(f"{baslik}: metinde tarihli fiyat listesi bulunamadı")

    en_yeni = max(listeler)
    return FirmaSonuc(firma_id, baslik, url, en_yeni, listeler[en_yeni])


def cek(firma_id: str, baslik: str, url: str, adlar=None) -> FirmaSonuc:
    with _kilit:
        kayit = _onbellek.get(url)
        if kayit and time.time() - kayit[0] < BEKLEME_SANIYE:
            return kayit[1]

    sonuc = _sayfayi_oku(firma_id, baslik, url, adlar)

    with _kilit:
        _onbellek[url] = (time.time(), sonuc)
    return sonuc


def saatlik(anahtar: str, cekici):
    """
    Başarılı sonucu bir saat saklar (Render ücretsiz planı: gereksiz istek ve
    ayrıştırma yapılmaz; hurda fiyatları günde en fazla bir kez değişiyor).
    """

    def _cek() -> FirmaSonuc:
        with _kilit:
            kayit = _onbellek.get(anahtar)
            if kayit and time.time() - kayit[0] < BEKLEME_SANIYE:
                return kayit[1]

        sonuc = cekici()

        with _kilit:
            _onbellek[anahtar] = (time.time(), sonuc)
        return sonuc

    return _cek


def adlari_esle(cekici, adlar):
    """Başka kaynağın kalem adlarını sitede kayıtlı adlara çevirir."""
    esleme = {_yazim_anahtari(k): v for k, v in adlar.items()}

    def _cek() -> FirmaSonuc:
        sonuc = cekici()
        for kalem in sonuc.kalemler:
            kalem.cins = esleme.get(_yazim_anahtari(kalem.cins), kalem.cins)
        return sonuc

    return _cek


def _yeni_liste_mi(asil: FirmaSonuc, diger: FirmaSonuc) -> bool:
    """
    İkincil kaynakta gerçekten daha yeni bir liste var mı? Tarihi yeni olmak
    yetmez: Hammadde Piyasası Silvan'da yanlış bir 5 TL değişim yazıp tarihini
    01.12 yapmıştı. Ortak kalemlerin en az yarısında fiyat değişmiş olmalı.
    """
    if not (asil.fiyat_tarihi and diger.fiyat_tarihi and diger.fiyat_tarihi > asil.fiyat_tarihi):
        return False

    asil_fiyat = {_yazim_anahtari(k.cins): k.fiyat for k in asil.kalemler}
    ortak = [
        (asil_fiyat[_yazim_anahtari(k.cins)], k.fiyat)
        for k in diger.kalemler
        if _yazim_anahtari(k.cins) in asil_fiyat
    ]
    degisen = sum(1 for a, d in ortak if a != d)
    return len(ortak) >= 2 and degisen * 2 >= len(ortak)


def _kayitli(firma_id: str) -> Optional[FirmaSonuc]:
    """Sitede şu an kayıtlı otomatik fiyatlar ve kaynak tarihi."""
    try:
        from app.storage import load_data

        data = load_data()
        fiyatlar = (data.get("prices") or {}).get(firma_id) or {}
        kalemler = [
            Kalem(cins=ad, fiyat=bilgi["otomatik_fiyat"])
            for ad, bilgi in fiyatlar.items()
            if bilgi.get("otomatik_fiyat") is not None
        ]
        if not kalemler:
            return None
        tarih_metni = str(
            ((data.get("firms") or {}).get(firma_id) or {}).get("kaynak_fiyat_tarihi") or ""
        )[:10]
        try:
            tarih = date.fromisoformat(tarih_metni) if tarih_metni else None
        except ValueError:
            tarih = None
        return FirmaSonuc(firma_id, "", "", tarih, kalemler)
    except Exception:
        return None


def _ayni_fiyatlar(onceki: FirmaSonuc, diger: FirmaSonuc) -> bool:
    eski = {_yazim_anahtari(k.cins): k.fiyat for k in onceki.kalemler}
    ortak = [(eski[_yazim_anahtari(k.cins)], k.fiyat) for k in diger.kalemler if _yazim_anahtari(k.cins) in eski]
    return bool(ortak) and all(a == d for a, d in ortak)


def en_dogru(asil, *ikinciller, firma_id: str, yeni_liste_bak=True) -> FirmaSonuc:
    """
    Asıl kaynak (Bimel: doğrudan, olmazsa aktarım üzerinden) kullanılır.
    İkincil kaynak (Hammadde Piyasası) yalnızca gerçekten yeni bir liste
    gösteriyorsa kullanılır. yeni_liste_bak=False: ikincil, asıl kaynağın
    kopyasıdır (Silvan); asıl kaynak çalışırken hiç istenmez.

    Asıl kaynağa hiçbir yoldan ulaşılamazsa ikincil yalnızca sitedeki kayıtlı
    fiyatlarla aynıysa ya da onlardan gerçekten yeni bir listeyse kabul edilir.
    Hammadde'de Cansan'ın eski 17.11 listesi ve Silvan'ın 5 TL hatalı DKP'si
    duruyordu; bunlar doğru fiyatların üzerine yazılmaz. Kabul edilmezse hata
    fırlatılır: kayıtlı fiyatlar korunur, sonraki turda yeniden denenir.
    """
    hatalar = []
    sonuc = None

    try:
        sonuc = asil()
    except Exception as e:
        hatalar.append(str(e))

    if sonuc is not None and not yeni_liste_bak:
        return sonuc

    onceki = None if sonuc is not None else _kayitli(firma_id)

    for ikincil in ikinciller:
        try:
            diger = ikincil()
        except Exception as e:
            hatalar.append(str(e))
            continue
        if not diger.kalemler:
            continue
        if sonuc is not None:
            if _yeni_liste_mi(sonuc, diger):
                return diger
        elif onceki is None or _ayni_fiyatlar(onceki, diger) or _yeni_liste_mi(onceki, diger):
            return diger
        else:
            hatalar.append(
                f"{diger.url}: kayıtlı fiyatlardan farklı ama daha yeni liste değil, kullanılmadı"
            )

    if sonuc is not None:
        return sonuc

    raise ScraperHatasi("; ".join(hatalar)[:400] or "kaynaklar fiyat döndürmedi")
