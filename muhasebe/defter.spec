# PyInstaller tarifi: Windows için tek dosyalık Defter.exe
#   pip install pyinstaller && pyinstaller defter.spec
# -*- mode: python ; coding: utf-8 -*-

a = Analysis(
    ["masaustu.py"],
    pathex=[],
    datas=[("arayuz", "arayuz")],
    hiddenimports=["sunucu", "veritabani", "sistem"],
    excludes=["tkinter"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="Defter",
    icon="arayuz/defter.ico",
    version="surum.txt",
    console=False,
    upx=False,
    debug=False,
    strip=False,
)
