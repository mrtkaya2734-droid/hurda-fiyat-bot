"""Defter — yerel ön muhasebe programı (HTTP sunucusu ve API).

Masaüstü uygulaması olarak açmak için: defter.pyw (bkz. masaustu.py).
Konsolda çalıştırma:  python sunucu.py   (tarayıcıda açılır, Ctrl+C ile kapanır)
Seçenekler:  --port 27430  --veri <klasör>  --tarayici-acma

Yalnızca bu bilgisayardan (127.0.0.1) erişilebilir. Ek kurulum gerekmez:
Python 3.8+ standart kütüphanesi yeterlidir.
"""

import argparse
import datetime as dt
import json
import mimetypes
import os
import re
import secrets
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import sistem
from veritabani import Hata, Muhasebe, json_dok

ARAYUZ = sistem.ARAYUZ.resolve()
EN_BUYUK_GOVDE = 20 * 1024 * 1024  # yedek dosyaları için 20 MB

ROTALAR = []


def rota(yontem, desen):
    derlenmis = re.compile("^" + desen + "$")

    def kaydet(f):
        ROTALAR.append((yontem, derlenmis, f))
        return f
    return kaydet


# ------------------------------------------------------------------ rotalar
# Her işleyici (uygulama, eşleşme parametreleri, sorgu, gövde) alır.

BASIT = "(cariler|hesaplar|kategoriler|urunler)"


@rota("GET", "/api/sistem")
def _sistem(m, p, q, g):
    return {"uygulama": "defter", "surum": sistem.SURUM, "kimlik": SUNUCU.kimlik, "isletim": sistem.isletim(),
            "masaustu": SUNUCU.pencereler is not None,
            "veri_klasoru": str(SUNUCU.veri_klasoru),
            "kisayol": sistem.isletim() == "windows"}


@rota("POST", "/api/nabiz")
def _nabiz(m, p, q, g):
    if SUNUCU.pencereler:
        SUNUCU.pencereler.nabiz(_pencere_id(g))
    return {"tamam": True}


@rota("POST", "/api/kapaniyor")
def _kapaniyor(m, p, q, g):
    if SUNUCU.pencereler:
        SUNUCU.pencereler.kapandi(_pencere_id(g))
    return {"tamam": True}


@rota("POST", "/api/klasoru-ac")
def _klasoru_ac(m, p, q, g):
    try:
        sistem.klasor_ac(SUNUCU.veri_klasoru)
    except OSError as h:
        raise Hata(f"Klasör açılamadı: {h}") from None
    return {"tamam": True}


@rota("POST", "/api/kisayol")
def _kisayol(m, p, q, g):
    try:
        return {"kisayollar": sistem.kisayol_olustur()}
    except (OSError, subprocess.SubprocessError) as h:
        raise Hata(f"Kısayol oluşturulamadı: {h}") from None


def _pencere_id(g):
    pid = g.get("pencere") if isinstance(g, dict) else None
    if not isinstance(pid, str) or not 0 < len(pid) <= 64:
        raise Hata("Geçersiz pencere.")
    return pid


@rota("GET", "/api/ozet")
def _ozet(m, p, q, g):
    return m.ozet()


@rota("GET", "/api/ayarlar")
def _ayarlar(m, p, q, g):
    return m.ayarlar()


@rota("PUT", "/api/ayarlar")
def _ayarlar_kaydet(m, p, q, g):
    return m.ayarlari_kaydet(g)


@rota("GET", f"/api/{BASIT}")
def _listele(m, p, q, g):
    return m.listele(p[0], q)


@rota("POST", f"/api/{BASIT}")
def _ekle(m, p, q, g):
    return m.ekle(p[0], g)


@rota("GET", rf"/api/{BASIT}/(\d+)")
def _getir(m, p, q, g):
    return m.getir(p[0], p[1])


@rota("PUT", rf"/api/{BASIT}/(\d+)")
def _guncelle(m, p, q, g):
    return m.guncelle(p[0], p[1], g)


@rota("DELETE", rf"/api/{BASIT}/(\d+)")
def _sil(m, p, q, g):
    return m.sil(p[0], p[1])


@rota("GET", r"/api/cariler/(\d+)/ekstre")
def _ekstre(m, p, q, g):
    return m.cari_ekstre(p[0])


@rota("GET", "/api/faturalar")
def _faturalar(m, p, q, g):
    return m.faturalar(q)


@rota("GET", "/api/faturalar/sonraki-no")
def _sonraki_no(m, p, q, g):
    return m.sonraki_fatura_no(q.get("tur"))


@rota("GET", r"/api/faturalar/(\d+)")
def _fatura(m, p, q, g):
    return m.fatura(p[0])


@rota("POST", "/api/faturalar")
def _fatura_ekle(m, p, q, g):
    return m.fatura_ekle(g)


@rota("PUT", r"/api/faturalar/(\d+)")
def _fatura_guncelle(m, p, q, g):
    return m.fatura_guncelle(p[0], g)


@rota("DELETE", r"/api/faturalar/(\d+)")
def _fatura_sil(m, p, q, g):
    return m.fatura_sil(p[0], q.get("odemelerle") == "1")


@rota("GET", "/api/hareketler")
def _hareketler(m, p, q, g):
    return m.hareketler(q)


@rota("POST", "/api/hareketler")
def _hareket_ekle(m, p, q, g):
    return m.hareket_ekle(g)


@rota("GET", r"/api/hareketler/(\d+)")
def _hareket(m, p, q, g):
    return m.hareket(p[0])


@rota("PUT", r"/api/hareketler/(\d+)")
def _hareket_guncelle(m, p, q, g):
    return m.hareket_guncelle(p[0], g)


@rota("DELETE", r"/api/hareketler/(\d+)")
def _hareket_sil(m, p, q, g):
    return m.hareket_sil(p[0])


@rota("GET", "/api/rapor")
def _rapor(m, p, q, g):
    return m.rapor(q)


@rota("GET", "/api/yedek")
def _yedek(m, p, q, g):
    return m.disa_aktar()


@rota("POST", "/api/yedek")
def _yedek_yukle(m, p, q, g):
    m.yedek_kopyala(SUNUCU.yedek_klasoru / f"geri-yukleme-oncesi-{_zaman()}.db")
    return m.ice_aktar(g)


@rota("POST", "/api/ornek-veri")
def _ornek(m, p, q, g):
    return m.ornek_veri()


@rota("POST", "/api/sifirla")
def _sifirla(m, p, q, g):
    if not isinstance(g, dict) or g.get("onay") != "SIFIRLA":
        raise Hata("Onay metni eksik.")
    m.yedek_kopyala(SUNUCU.yedek_klasoru / f"sifirlama-oncesi-{_zaman()}.db")
    return m.sifirla()


def _zaman():
    return dt.datetime.now().strftime("%Y%m%d-%H%M%S")


# ------------------------------------------------------------------ sunucu

class SUNUCU:
    uygulama = None
    veri_klasoru = None
    yedek_klasoru = None
    izinli_hostlar = set()
    kimlik = secrets.token_hex(16)  # bu çalışmaya özel; başka programla karışmasın diye
    pencereler = None  # masaüstü kipinde açık pencereleri izler


class Pencereler:
    """Açık uygulama pencerelerini izler; hepsi kapanınca programı kapatır.

    Her pencere 15 saniyede bir nabız gönderir (simge durumundaki pencerelerde
    tarayıcı bunu dakikada bire indirebilir). Kapanan pencere haber verir;
    sayfa yenilenirse aynı kimlikle birkaç saniye içinde yeniden nabız gelir.
    """

    ZAMAN_ASIMI = 150    # bu kadar saniye ses vermeyen pencere kapanmış sayılır
    YENILEME_PAYI = 5    # kapanış haberinden sonra yeniden bağlanma süresi
    ILK_BEKLEME = 180    # hiç pencere bağlanmazsa bu süre sonunda kapan

    def __init__(self, kapat):
        self._kapat = kapat
        self._kilit = threading.Lock()
        self._son = {}
        self._baslangic = time.monotonic()
        self._goruldu = False
        self._bitti = False
        threading.Thread(target=self._bekci, daemon=True).start()

    def nabiz(self, pid):
        with self._kilit:
            self._son[pid] = time.monotonic()
            self._goruldu = True

    def kapandi(self, pid):
        with self._kilit:
            self._son.pop(pid, None)
        threading.Timer(self.YENILEME_PAYI, self._kontrol).start()

    def _kontrol(self):
        with self._kilit:
            simdi = time.monotonic()
            self._son = {k: v for k, v in self._son.items() if simdi - v < self.ZAMAN_ASIMI}
            bos = not self._son and (self._goruldu or
                                     simdi - self._baslangic > self.ILK_BEKLEME)
            if not bos or self._bitti:
                return
            self._bitti = True
        self._kapat()

    def _bekci(self):
        onceki = time.monotonic()
        while not self._bitti:
            time.sleep(10)
            simdi = time.monotonic()
            if simdi - onceki > 40:
                # Bilgisayar uykudan uyandı: pencerelere yeniden ses verme fırsatı tanı.
                with self._kilit:
                    self._son = {k: simdi for k in self._son}
            onceki = simdi
            self._kontrol()


GUVENLIK_BASLIKLARI = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; "
        "base-uri 'none'; form-action 'none'"),
}


class Isleyici(BaseHTTPRequestHandler):
    server_version = "Defter/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # sessiz çalış; yalnızca hataları yaz
        pass

    def do_GET(self):
        self._isle("GET")

    def do_POST(self):
        self._isle("POST")

    def do_PUT(self):
        self._isle("PUT")

    def do_DELETE(self):
        self._isle("DELETE")

    # -- yanıt yardımcıları

    def _gonder(self, kod, govde, tur="application/json; charset=utf-8", ek=None):
        if isinstance(govde, str):
            govde = govde.encode("utf-8")
        self.send_response(kod)
        self.send_header("Content-Type", tur)
        self.send_header("Content-Length", str(len(govde)))
        self.send_header("Cache-Control", "no-store")
        for k, v in GUVENLIK_BASLIKLARI.items():
            self.send_header(k, v)
        for k, v in (ek or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(govde)

    def _hata(self, kod, mesaj):
        self._gonder(kod, json_dok({"hata": mesaj}))

    # -- istek işleme

    def _isle(self, yontem):
        # DNS yeniden bağlama saldırılarına karşı yalnızca yerel adları kabul et.
        host = (self.headers.get("Host") or "").lower()
        if host not in SUNUCU.izinli_hostlar:
            return self._hata(403, "Bu adresten erişime izin verilmiyor.")
        adres = urllib.parse.urlsplit(self.path)
        yol = urllib.parse.unquote(adres.path)
        if not yol.startswith("/api/"):
            if yontem != "GET":
                return self._hata(405, "İzin verilmeyen yöntem.")
            return self._dosya(yol)

        govde = None
        if yontem in ("POST", "PUT"):
            # Başka sitelerin form göndermesini engellemek için JSON zorunlu.
            if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                return self._hata(415, "İstek JSON olmalı.")
            try:
                uzunluk = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                return self._hata(400, "Geçersiz istek.")
            if uzunluk > EN_BUYUK_GOVDE:
                return self._hata(413, "İstek çok büyük.")
            try:
                ham = self.rfile.read(uzunluk) if uzunluk else b"{}"
                govde = json.loads(ham.decode("utf-8"))
            except (ValueError, UnicodeDecodeError):
                return self._hata(400, "İstek okunamadı (geçersiz JSON).")
        elif yontem == "DELETE" and self.headers.get("X-Defter") != "1":
            return self._hata(403, "Geçersiz istek.")

        sorgu = {k: v[-1] for k, v in urllib.parse.parse_qs(adres.query).items()}
        yol_bulundu = False
        for r_yontem, desen, f in ROTALAR:
            e = desen.match(yol)
            if not e:
                continue
            yol_bulundu = True
            if r_yontem != yontem:
                continue
            try:
                sonuc = f(SUNUCU.uygulama, e.groups(), sorgu, govde)
            except Hata as h:
                return self._hata(h.kod, h.mesaj)
            except Exception as h:  # beklenmeyen hata: kaydı yaz, kullanıcıya kısa mesaj
                print(f"[hata] {yontem} {yol}: {h!r}", file=sys.stderr)
                return self._hata(500, "Beklenmeyen bir hata oluştu.")
            ek = None
            if yol == "/api/yedek" and yontem == "GET":
                ad = f"defter-yedek-{_zaman()}.json"
                ek = {"Content-Disposition": f'attachment; filename="{ad}"'}
            return self._gonder(200, json_dok(sonuc), ek=ek)
        return self._hata(405 if yol_bulundu else 404,
                          "İzin verilmeyen yöntem." if yol_bulundu else "Bulunamadı.")

    def _dosya(self, yol):
        if yol in ("", "/"):
            yol = "/index.html"
        hedef = (ARAYUZ / yol.lstrip("/")).resolve()
        if ARAYUZ not in hedef.parents or not hedef.is_file():
            hedef = ARAYUZ / "index.html"  # tek sayfa uygulaması
        tur = mimetypes.guess_type(hedef.name)[0] or "application/octet-stream"
        if tur.startswith("text/") or tur in ("application/javascript", "image/svg+xml"):
            tur += "; charset=utf-8"
        if hedef.suffix == ".js":
            tur = "text/javascript; charset=utf-8"
        self._gonder(200, hedef.read_bytes(), tur)


VARSAYILAN_PORT = 27430  # yaygın geliştirme portlarıyla (8000, 8080, 8765…) çakışmasın


class Sunucu(ThreadingHTTPServer):
    """Portu başka bir programla paylaşmayan sunucu.

    Python'un HTTP sunucusu SO_REUSEADDR kullanır; Windows'ta bu, başka bir
    programın dinlediği porta da "başarıyla" bağlanmaya izin verir ve tarayıcı
    o programı açar. Windows'ta bunun yerine portu tek başına alırız.
    """
    daemon_threads = True
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        if os.name == "nt" and hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        elif self.allow_reuse_address:
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.socket.bind(self.server_address)
        self.server_address = self.socket.getsockname()
        self.server_name, self.server_port = "127.0.0.1", self.server_address[1]


def _port_bizim_mi(sunucu):
    """127.0.0.1:port'a gelen bağlantının gerçekten bu sunucuya ulaştığını doğrular."""
    dinleyen = sunucu.socket
    dinleyen.settimeout(1.0)
    try:
        with socket.create_connection(("127.0.0.1", sunucu.server_address[1]), timeout=1.0) as c:
            beklenen = c.getsockname()[1]
            for _ in range(5):
                baglanti, uzak = dinleyen.accept()
                baglanti.close()
                if uzak[1] == beklenen:
                    return True
    except OSError:
        pass
    finally:
        dinleyen.settimeout(None)
    return False


def sunucu_kur(port=VARSAYILAN_PORT, veri_klasoru=None, deneme=10):
    """Veritabanını açar ve 127.0.0.1'de boş bir portta sunucuyu hazırlar."""
    veri = Path(veri_klasoru) if veri_klasoru else sistem.veri_klasoru()
    veri.mkdir(parents=True, exist_ok=True)
    SUNUCU.veri_klasoru = veri
    SUNUCU.uygulama = Muhasebe(veri / "defter.db")
    SUNUCU.yedek_klasoru = veri / "yedekler"
    try:
        SUNUCU.uygulama.gunluk_yedek(SUNUCU.yedek_klasoru)
    except OSError as h:
        print(f"Uyarı: günlük yedek alınamadı ({h}).", file=sys.stderr)
    sunucu = None
    for p in list(range(port, port + deneme)) + [0]:  # en son: işletim sisteminin seçtiği boş port
        try:
            aday = Sunucu(("127.0.0.1", p), Isleyici)
        except OSError:
            continue
        if _port_bizim_mi(aday):
            sunucu = aday
            break
        aday.server_close()
    if sunucu is None:
        SUNUCU.uygulama.kapat()
        raise OSError("Boş bir port bulunamadı.")
    port = sunucu.server_address[1]
    SUNUCU.izinli_hostlar = {f"127.0.0.1:{port}", f"localhost:{port}"}
    return sunucu


def baslat(port=VARSAYILAN_PORT, veri_klasoru=None, tarayici=True):
    """Konsol kipi: sunucu Ctrl+C'ye kadar çalışır."""
    try:
        sunucu = sunucu_kur(port, veri_klasoru)
    except OSError as h:
        sys.exit(str(h))
    adres = f"http://127.0.0.1:{sunucu.server_address[1]}/"
    print("─" * 52)
    print("  Defter · Ön Muhasebe çalışıyor")
    print(f"  Adres : {adres}")
    print(f"  Veri  : {SUNUCU.veri_klasoru / 'defter.db'}")
    print("  Kapatmak için bu pencerede Ctrl+C'ye basın.")
    print("─" * 52)
    if tarayici:
        threading.Timer(0.6, lambda: webbrowser.open(adres)).start()
    try:
        sunucu.serve_forever()
    except KeyboardInterrupt:
        print("\nKapatılıyor…")
    finally:
        sunucu.server_close()
        SUNUCU.uygulama.kapat()


def main():
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("image/svg+xml", ".svg")
    mimetypes.add_type("application/manifest+json", ".webmanifest")
    a = argparse.ArgumentParser(description="Defter · yerel ön muhasebe")
    a.add_argument("--port", type=int, default=VARSAYILAN_PORT)
    a.add_argument("--veri", help="Veri klasörü (varsayılan: kullanıcı uygulama klasörü)")
    a.add_argument("--tarayici-acma", action="store_true",
                   help="Tarayıcıyı kendiliğinden açma")
    g = a.parse_args()
    baslat(g.port, g.veri, not g.tarayici_acma)


if __name__ == "__main__":
    main()
