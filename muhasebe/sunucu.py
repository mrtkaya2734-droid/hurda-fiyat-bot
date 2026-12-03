"""Defter — yerel ön muhasebe programı.

Çalıştırma:  python sunucu.py           (tarayıcıda kendiliğinden açılır)
Seçenekler:  --port 8765  --veri <klasör>  --tarayici-acma

Yalnızca bu bilgisayardan (127.0.0.1) erişilebilir. Ek kurulum gerekmez:
Python 3.8+ standart kütüphanesi yeterlidir.
"""

import argparse
import datetime as dt
import json
import mimetypes
import re
import sys
import threading
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from veritabani import Hata, Muhasebe, json_dok

KOK = Path(__file__).resolve().parent
ARAYUZ = KOK / "arayuz"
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
    yedek_klasoru = None
    izinli_hostlar = set()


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


def baslat(port=8765, veri_klasoru=None, tarayici=True, deneme=10):
    veri = Path(veri_klasoru) if veri_klasoru else KOK / "veri"
    veri.mkdir(parents=True, exist_ok=True)
    SUNUCU.uygulama = Muhasebe(veri / "defter.db")
    SUNUCU.yedek_klasoru = veri / "yedekler"
    try:
        SUNUCU.uygulama.gunluk_yedek(SUNUCU.yedek_klasoru)
    except OSError as h:
        print(f"Uyarı: günlük yedek alınamadı ({h}).", file=sys.stderr)

    sunucu = None
    for p in range(port, port + deneme):
        try:
            sunucu = ThreadingHTTPServer(("127.0.0.1", p), Isleyici)
            break
        except OSError:
            continue
    if sunucu is None:
        sys.exit(f"{port}-{port + deneme - 1} aralığında boş port bulunamadı.")
    port = sunucu.server_address[1]
    SUNUCU.izinli_hostlar = {f"127.0.0.1:{port}", f"localhost:{port}"}
    adres = f"http://127.0.0.1:{port}/"
    print("─" * 52)
    print("  Defter · Ön Muhasebe çalışıyor")
    print(f"  Adres : {adres}")
    print(f"  Veri  : {veri / 'defter.db'}")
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
    a = argparse.ArgumentParser(description="Defter · yerel ön muhasebe")
    a.add_argument("--port", type=int, default=8765)
    a.add_argument("--veri", help="Veri klasörü (varsayılan: ./veri)")
    a.add_argument("--tarayici-acma", action="store_true",
                   help="Tarayıcıyı kendiliğinden açma")
    g = a.parse_args()
    baslat(g.port, g.veri, not g.tarayici_acma)


if __name__ == "__main__":
    main()
