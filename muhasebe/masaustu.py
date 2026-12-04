"""Defter — masaüstü uygulaması olarak başlatıcı.

Sunucuyu arka planda başlatır ve programı adres çubuğu olmayan ayrı bir
pencerede açar. Pencere(ler) kapanınca program da kapanır. Program zaten
çalışıyorsa yeni bir kopya başlatmaz, açık olana yeni bir pencere açar.

    pythonw defter.pyw            (Windows, konsolsuz)
    python3 masaustu.py           (macOS / Linux)
    Defter.exe                    (derlenmiş sürüm)

Seçenekler: --veri <klasör>, --pencere-acma (test için), --kontrol (kendini dener)
"""

import argparse
import json
import os
import sys
import tempfile
import traceback
import urllib.request
from pathlib import Path

import sistem

DENEME = 10
KAYIT = "calisiyor.json"  # çalışan kopyanın portu ve kimliği (veri klasöründe)


def _calisan_defter(veri):
    """Aynı veri klasörüyle çalışan bir Defter varsa adresini döndürür.

    Başka programların portlarını yoklamaz: yalnızca Defter'in kendi yazdığı
    kayıttaki porta sorar ve yanıt veren sunucunun kimliği tutuyorsa onu kullanır.
    """
    try:
        kayit = json.loads((Path(veri) / KAYIT).read_text("utf-8"))
        adres = f"http://127.0.0.1:{int(kayit['port'])}/"
        with urllib.request.urlopen(adres + "api/sistem", timeout=1.5) as y:
            bilgi = json.loads(y.read().decode("utf-8"))
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if bilgi.get("uygulama") == "defter" and bilgi.get("kimlik") == kayit.get("kimlik"):
        return adres
    return None


def _kayit_yaz(veri, port, kimlik):
    try:
        (Path(veri) / KAYIT).write_text(
            json.dumps({"port": port, "kimlik": kimlik, "pid": os.getpid()}), "utf-8")
    except OSError:
        pass


def _kayit_sil(veri, kimlik):
    yol = Path(veri) / KAYIT
    try:
        if json.loads(yol.read_text("utf-8")).get("kimlik") == kimlik:
            yol.unlink()
    except (OSError, ValueError):
        pass


def _gunluk(veri, metin):
    try:
        with open(Path(veri) / "defter.log", "a", encoding="utf-8") as f:
            f.write(metin.rstrip() + "\n")
    except OSError:
        pass


def kontrol():
    """Derlenmiş programın açılıp yanıt verdiğini doğrular (CI için)."""
    import threading

    import sunucu
    cikti = Path(tempfile.gettempdir()) / "defter-kontrol.txt"
    try:
        with tempfile.TemporaryDirectory() as gecici:
            s = sunucu.sunucu_kur(sunucu.VARSAYILAN_PORT + 50, gecici)
            threading.Thread(target=s.serve_forever, daemon=True).start()
            adres = f"http://127.0.0.1:{s.server_address[1]}/"
            with urllib.request.urlopen(adres + "api/sistem", timeout=5) as y:
                bilgi = json.loads(y.read())
            with urllib.request.urlopen(adres, timeout=5) as y:
                sayfa = y.read().decode("utf-8")
            for dosya in ("cekirdek.js", "uygulama.js", "stil.css", "ikon-192.png"):
                with urllib.request.urlopen(adres + dosya, timeout=5) as y:
                    assert y.status == 200 and y.read(), dosya
            istek = urllib.request.Request(adres + "api/ornek-veri", data=b"{}", method="POST",
                                           headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(istek, timeout=30) as y:
                assert json.loads(y.read())["tamam"]
            with urllib.request.urlopen(adres + "api/ozet", timeout=10) as y:
                ozet = json.loads(y.read())
            assert bilgi["kimlik"] == sunucu.SUNUCU.kimlik, "port başka bir programda"
            assert bilgi["uygulama"] == "defter" and "Defter" in sayfa and not ozet["bos"]
            s.shutdown()
            s.server_close()
            sunucu.SUNUCU.uygulama.kapat()
        cikti.write_text(f"TAMAM surum={bilgi['surum']} nakit={ozet['nakit']}\n", "utf-8")
        return 0
    except Exception:  # noqa: BLE001
        cikti.write_text("HATA\n" + traceback.format_exc(), "utf-8")
        return 1


def main(argv=None):
    a = argparse.ArgumentParser(description="Defter · masaüstü")
    a.add_argument("--veri", help="Veri klasörü")
    a.add_argument("--pencere-acma", action="store_true", help="Pencere açma (test için)")
    a.add_argument("--kontrol", action="store_true", help="Açılıp yanıt verdiğini dene")
    g = a.parse_args(argv)
    if g.kontrol:
        return kontrol()

    veri = Path(g.veri) if g.veri else sistem.veri_klasoru()
    profil = veri / "pencere"

    acik = _calisan_defter(veri)
    if acik:
        if not g.pencere_acma:
            sistem.pencere_ac(acik, profil)
        return 0

    import sunucu
    try:
        s = sunucu.sunucu_kur(sunucu.VARSAYILAN_PORT, veri, DENEME)
    except Exception as h:  # noqa: BLE001
        _gunluk(veri, traceback.format_exc())
        sistem.uyari("Defter açılamadı", f"Program başlatılamadı:\n\n{h}")
        return 1
    sunucu.SUNUCU.pencereler = sunucu.Pencereler(s.shutdown)
    adres = f"http://127.0.0.1:{s.server_address[1]}/"
    _kayit_yaz(veri, s.server_address[1], sunucu.SUNUCU.kimlik)
    print(f"Defter çalışıyor: {adres}  (veri: {veri})")
    if not g.pencere_acma:
        sistem.pencere_ac(adres, profil)
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        pass
    except Exception:  # noqa: BLE001
        _gunluk(veri, traceback.format_exc())
    finally:
        _kayit_sil(veri, sunucu.SUNUCU.kimlik)
        s.server_close()
        sunucu.SUNUCU.uygulama.kapat()
    return 0


if __name__ == "__main__":
    sys.exit(main())
