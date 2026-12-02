import re
import time
from datetime import date
from typing import Optional
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import threading

import requests
from requests.adapters import HTTPAdapter

USER_AGENT = "HurdaFiyatBot/2.0"
_HEADERS = {"User-Agent": USER_AGENT, "Accept-Language": "tr-TR,tr;q=0.9"}
_robots_onbellek = {}


class ScraperHatasi(Exception):
    pass


_ROBOTS_BASARILI_SANIYE = 6 * 3600
_ROBOTS_HATA_SANIYE = 300


def izin_var(url: str) -> bool:
    """Sitenin robots.txt dosyasına bakar.

    - 200: kurallar uygulanır (6 saat önbellek).
    - 4xx: kural yok, serbest.
    - 5xx: temkinli davranılır ama yalnızca 5 dakika hatırlanır.
    - Ağ hatası/zaman aşımı: robots.txt okunamadı demektir; çekim denenir
      ve sonuç önbelleğe alınmaz (geçici bir hata siteyi kalıcı
      engellemesin).
    """
    p = urlparse(url)
    kok = f"{p.scheme}://{p.netloc}"
    simdi = time.time()

    kayit = _robots_onbellek.get(kok)
    if kayit and kayit[1] > simdi:
        return kayit[0].can_fetch(USER_AGENT, url)

    rp = RobotFileParser()
    sure = _ROBOTS_BASARILI_SANIYE

    try:
        r = oturum().get(kok + "/robots.txt", timeout=(4, 6))
        if r.status_code == 200:
            rp.parse(r.text.splitlines())
        elif 400 <= r.status_code < 500:
            rp.allow_all = True
        else:
            rp.disallow_all = True
            sure = _ROBOTS_HATA_SANIYE
    except requests.RequestException:
        return True

    _robots_onbellek[kok] = (rp, simdi + sure)
    return rp.can_fetch(USER_AGENT, url)


_yerel = threading.local()

# (bağlantı, okuma) saniye: ölü siteyi uzun beklemeden bırak.
ZAMAN_ASIMI = (5, 12)


def oturum() -> requests.Session:
    """Her iş parçacığı için bağlantıları yeniden kullanan oturum."""
    s = getattr(_yerel, "oturum", None)

    if s is None:
        s = requests.Session()
        adaptor = HTTPAdapter(pool_connections=8, pool_maxsize=8, max_retries=0)
        s.mount("https://", adaptor)
        s.mount("http://", adaptor)
        s.headers.update(_HEADERS)
        _yerel.oturum = s

    return s


def http_get(url: str, timeout=ZAMAN_ASIMI, robots: bool = True, headers: dict = None) -> requests.Response:
    if robots and not izin_var(url):
        raise ScraperHatasi(f"robots.txt bu adrese izin vermiyor: {url}")

    r = oturum().get(url, headers=headers, timeout=timeout)
    r.raise_for_status()
    return r


AKTARIM = "https://r.jina.ai/"


def aktarim_ile_getir(url: str, timeout=(5, 30)) -> str:
    """
    Kaynak bizi engellerse (403 vb.) aynı sayfanın ham HTML'ini aktarım
    servisinden alır; servis sayfayı kendi sunucusundan ister. Asıl sitenin
    robots.txt kuralı yine uygulanır.
    """
    if not izin_var(url):
        raise ScraperHatasi(f"robots.txt bu adrese izin vermiyor: {url}")

    r = oturum().get(
        AKTARIM + url,
        headers={"X-Return-Format": "html"},
        timeout=timeout,
    )
    r.raise_for_status()
    return r.text


def aktarim_metin_getir(url: str, timeout=(5, 30)) -> str:
    """
    Aktarım servisinin metin modu: sayfayı HTML yerine düz metin olarak verir
    (servisin ayrı işleme hattı; HTML modu bozulursa yedek).
    """
    if not izin_var(url):
        raise ScraperHatasi(f"robots.txt bu adrese izin vermiyor: {url}")

    r = oturum().get(AKTARIM + url, timeout=timeout)
    r.raise_for_status()
    return r.text


def arsiv_ile_getir(url: str, timeout=(5, 60)) -> str:
    """
    İnternet arşivinin "şimdi kaydet" özelliği: archive.org sayfayı o an
    kendi sunucusundan çeker (tamamen bağımsız altyapı). Arşiv bazen eski
    bir kopyaya yönlendirebilir; sonucu kullanan kod tarihi kontrol etmelidir.
    """
    if not izin_var(url):
        raise ScraperHatasi(f"robots.txt bu adrese izin vermiyor: {url}")

    r = oturum().get(
        "https://web.archive.org/save/" + url,
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
        timeout=timeout,
    )
    r.raise_for_status()
    return r.text


def ceviri_ile_getir(url: str, timeout=(5, 30), dil: str = "en") -> str:
    """
    Google'ın çeviri sunucusu sayfayı kendi adına getirir (r.jina.ai'den
    bağımsız altyapı). Sunucu özgün HTML'i döndürür, çeviri tarayıcıda
    yapılır; yine de sonucu kullanan kod kalem adlarını kayıtlı adlarla
    karşılaştırmalıdır (adlar_bilinen_mi). Kaynakla aynı dil verilemez (400).
    """
    if not izin_var(url):
        raise ScraperHatasi(f"robots.txt bu adrese izin vermiyor: {url}")

    p = urlparse(url)
    host = p.netloc.replace("-", "--").replace(".", "-")
    sorgu = (p.query + "&" if p.query else "") + f"_x_tr_sl=tr&_x_tr_tl={dil}&_x_tr_hl=tr"
    r = oturum().get(
        f"https://{host}.translate.goog{p.path or '/'}?{sorgu}",
        headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
        timeout=timeout,
    )
    r.raise_for_status()
    return r.text


def adlar_bilinen_mi(firma_id: str, kalemler) -> bool:
    """Kalem adlarının hepsi sitede kayıtlı mı? (Çevrilmiş ad yeni kalem açmasın.)"""
    try:
        from app.storage import kalem_adi_temizle, load_data

        kayitli = {
            (kalem_adi_temizle(ad) or ad).casefold()
            for ad in ((load_data().get("prices") or {}).get(firma_id) or {})
        }
    except Exception:
        return False

    if not kayitli:
        return True

    return all(
        (kalem_adi_temizle(k.cins) or k.cins).casefold() in kayitli
        for k in kalemler
    )


def fiyat_sayi(metin: str) -> Optional[int]:
    """'19.100,00 TL' -> 19100 | '18.605 ₺/ton' -> 18605 | '19450 (TL/ton)' -> 19450"""
    m = re.search(r"\d[\d.,]*", metin or "")
    if not m:
        return None
    s = m.group().split(",")[0].replace(".", "")
    return int(s) if s.isdigit() else None


def tarih_bul(metin: str, once: str = "") -> Optional[date]:
    """Metindeki ilk gg.aa.yyyy tarihini bulur. 'once' verilirse o kelimeden sonrakini arar."""
    kalip = r"(\d{2})\.(\d{2})\.(\d{4})"
    if once:
        m = re.search(once + r"\s*" + kalip, metin)
    else:
        m = re.search(kalip, metin)
    if not m:
        return None
    g, a, y = (int(x) for x in m.groups()[-3:])
    try:
        return date(y, a, g)
    except ValueError:
        return None