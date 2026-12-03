"""Defter — işletim sistemiyle ilgili yardımcılar: klasörler, uygulama penceresi,
masaüstü kısayolu ve uyarı kutusu. Yalnızca standart kütüphane kullanır."""

import os
import shutil
import subprocess
import sys
import webbrowser
from pathlib import Path

DONDURULMUS = getattr(sys, "frozen", False)  # PyInstaller ile derlenmiş .exe mi?
KAYNAK = Path(__file__).resolve().parent
KOK = Path(getattr(sys, "_MEIPASS", KAYNAK))  # arayüz dosyalarının bulunduğu yer
ARAYUZ = KOK / "arayuz"
SURUM = "1.1.0"
PENCERESIZ = 0x08000000 if os.name == "nt" else 0  # CREATE_NO_WINDOW


def isletim():
    if os.name == "nt":
        return "windows"
    return "mac" if sys.platform == "darwin" else "linux"


def veri_klasoru():
    """Verilerin tutulacağı klasör.

    Kaynaktan çalışırken `muhasebe/veri/defter.db` zaten varsa orası kullanılır
    (önceki sürümlerle uyum). Aksi halde kullanıcıya özel uygulama klasörü:
    Windows'ta %LOCALAPPDATA%\\Defter, macOS'ta ~/Library/Application Support/Defter,
    Linux'ta ~/.local/share/defter. Program klasörü güncellense de veriler korunur.
    """
    eski = KAYNAK / "veri"
    if not DONDURULMUS and (eski / "defter.db").exists():
        return eski
    ev = Path.home()
    if isletim() == "windows":
        return Path(os.environ.get("LOCALAPPDATA") or ev / "AppData" / "Local") / "Defter"
    if isletim() == "mac":
        return ev / "Library" / "Application Support" / "Defter"
    return Path(os.environ.get("XDG_DATA_HOME") or ev / ".local" / "share") / "defter"


def klasor_ac(yol):
    yol = str(yol)
    if isletim() == "windows":
        os.startfile(yol)  # noqa: S606 — yerel klasörü Gezgin'de açar
    elif isletim() == "mac":
        subprocess.Popen(["open", yol])
    else:
        subprocess.Popen(["xdg-open", yol])


def tarayici_bul():
    """Uygulama penceresi açabilen Chromium tabanlı bir tarayıcı (Edge, Chrome…)."""
    ozel = os.environ.get("DEFTER_TARAYICI")
    if ozel and Path(ozel).is_file():
        return ozel
    adaylar = []
    if isletim() == "windows":
        for kok in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles"),
                    os.environ.get("LOCALAPPDATA")):
            if kok:
                adaylar += [Path(kok) / "Microsoft/Edge/Application/msedge.exe",
                            Path(kok) / "Google/Chrome/Application/chrome.exe",
                            Path(kok) / "BraveSoftware/Brave-Browser/Application/brave.exe"]
    elif isletim() == "mac":
        for ad in ("Microsoft Edge", "Google Chrome", "Chromium", "Brave Browser"):
            adaylar.append(Path(f"/Applications/{ad}.app/Contents/MacOS/{ad}"))
    else:
        for ad in ("microsoft-edge", "google-chrome", "google-chrome-stable", "chromium",
                   "chromium-browser", "brave-browser"):
            yol = shutil.which(ad)
            if yol:
                adaylar.append(Path(yol))
    for a in adaylar:
        if a.is_file():
            return str(a)
    return None


def pencere_ac(adres, profil):
    """Adres çubuğu olmayan ayrı bir uygulama penceresi açar.

    Ayrı bir tarayıcı profili kullanılır; böylece pencere kendi görev çubuğu
    simgesiyle açılır ve kişisel tarayıcı oturumunuza karışmaz. Uygun tarayıcı
    yoksa varsayılan tarayıcıda açılır. Açılan yöntemi döndürür.
    """
    exe = tarayici_bul()
    if exe:
        Path(profil).mkdir(parents=True, exist_ok=True)
        try:
            subprocess.Popen(
                [exe, f"--app={adres}", f"--user-data-dir={profil}", "--no-first-run",
                 "--no-default-browser-check", "--disable-features=Translate",
                 "--window-size=1400,900"],
                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                close_fds=True)
            return "uygulama"
        except OSError:
            pass
    webbrowser.open(adres)
    return "tarayici"


def kisayol_hedefi():
    """(çalıştırılacak dosya, argümanlar, simge, çalışma klasörü)"""
    if DONDURULMUS:
        exe = Path(sys.executable)
        return str(exe), "", str(exe), str(exe.parent)
    python = Path(sys.executable)
    pythonw = python.with_name("pythonw.exe")
    hedef = pythonw if pythonw.is_file() else python
    return (str(hedef), f'"{KAYNAK / "defter.pyw"}"', str(ARAYUZ / "defter.ico"), str(KAYNAK))


def kisayol_olustur():
    """Masaüstüne ve Başlat menüsüne 'Defter' kısayolu ekler (yalnızca Windows)."""
    if isletim() != "windows":
        raise OSError("Kısayol oluşturma yalnızca Windows'ta desteklenir.")
    hedef, arg, ikon, klasor = kisayol_hedefi()
    betik = (
        "$w = New-Object -ComObject WScript.Shell; "
        "foreach ($k in @([Environment]::GetFolderPath('Desktop'), "
        "[Environment]::GetFolderPath('Programs'))) { "
        "$y = Join-Path $k 'Defter.lnk'; $s = $w.CreateShortcut($y); "
        "$s.TargetPath = $env:DEFTER_HEDEF; $s.Arguments = $env:DEFTER_ARG; "
        "$s.IconLocation = $env:DEFTER_IKON; $s.WorkingDirectory = $env:DEFTER_KLASOR; "
        "$s.Description = 'Defter - on muhasebe'; $s.Save(); Write-Output $y }")
    ortam = {**os.environ, "DEFTER_HEDEF": hedef, "DEFTER_ARG": arg,
             "DEFTER_IKON": ikon, "DEFTER_KLASOR": klasor}
    sonuc = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", betik],
        env=ortam, capture_output=True, text=True, timeout=30, creationflags=PENCERESIZ)
    if sonuc.returncode != 0:
        raise OSError((sonuc.stderr or "Kısayol oluşturulamadı.").strip()[:300])
    return [s for s in sonuc.stdout.splitlines() if s.strip()]


def uyari(baslik, metin):
    """Konsol olmadan çalışırken de görünen bir uyarı kutusu."""
    if isletim() == "windows":
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, metin, baslik, 0x10)
            return
        except Exception:  # noqa: BLE001
            pass
    print(f"{baslik}: {metin}", file=sys.stderr)
