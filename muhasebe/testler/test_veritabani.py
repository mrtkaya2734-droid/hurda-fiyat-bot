"""Defter arka uç testleri:  python -m unittest discover -s testler"""

import datetime as dt
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from veritabani import Hata, Muhasebe, fatura_durumu, kalem_hesapla, tevkif_hesapla  # noqa: E402

BUGUN = dt.date.today().isoformat()


class Temel(unittest.TestCase):
    def setUp(self):
        self.klasor = tempfile.TemporaryDirectory()
        self.m = Muhasebe(Path(self.klasor.name) / "test.db")
        self.kasa = self.m.listele("hesaplar")[0]["id"]
        self.musteri = self.m.ekle("cariler", {"ad": "Deneme Çelik", "tur": "musteri"})["id"]
        self.tedarikci = self.m.ekle("cariler", {"ad": "Hurdacı", "tur": "tedarikci"})["id"]
        self.urun = self.m.ekle("urunler", {"ad": "DKP", "birim": "ton", "satis_fiyat": 2035500,
                                            "acilis_stok": 10})["id"]

    def tearDown(self):
        self.m.kapat()
        self.klasor.cleanup()

    def satis(self, **ek):
        veri = {"tur": "satis", "cari_id": self.musteri, "tarih": BUGUN,
                "kalemler": [{"urun_id": self.urun, "miktar": 12.5, "birim": "ton",
                              "birim_fiyat": 2035500, "kdv_orani": 20}]}
        veri.update(ek)
        return self.m.fatura_ekle(veri)


class Hesaplama(unittest.TestCase):
    def test_kalem_yuvarlama(self):
        self.assertEqual(kalem_hesapla(12.5, 2035500, 20), (25443750, 5088750))
        self.assertEqual(kalem_hesapla(0.005, 100, 20), (1, 0))  # 0,5 kuruş yukarı yuvarlanır

    def test_tevkifat(self):
        self.assertEqual(tevkif_hesapla(5258750, 7), 3681125)

    def test_durum(self):
        self.assertEqual(fatura_durumu(100, 100, None), "odendi")
        self.assertEqual(fatura_durumu(100, 40, "2999-01-01"), "kismi")
        self.assertEqual(fatura_durumu(100, 0, "2000-01-01"), "gecikti")
        self.assertEqual(fatura_durumu(100, 0, None), "bekliyor")


class Faturalar(Temel):
    def test_satis_toplamlari_ve_bakiye(self):
        f = self.satis(tevkifat=7)
        self.assertEqual(f["ara_toplam"], 25443750)
        self.assertEqual(f["kdv_toplam"], 5088750)
        self.assertEqual(f["tevkif_tutar"], 3562125)
        self.assertEqual(f["genel_toplam"], 25443750 + 5088750 - 3562125)
        self.assertTrue(f["no"].startswith("SAT" + BUGUN[:4]))
        cari = self.m.getir("cariler", self.musteri)
        self.assertEqual(cari["bakiye"], f["genel_toplam"])
        self.assertEqual(self.m.getir("urunler", self.urun)["stok"], -2.5)

    def test_numara_artar_ve_tekrar_edemez(self):
        a = self.satis()
        b = self.satis()
        self.assertEqual(int(b["no"][-9:]), int(a["no"][-9:]) + 1)
        with self.assertRaises(Hata):
            self.satis(no=a["no"])

    def test_pesin_tahsilat_ve_kismi_odeme(self):
        f = self.satis(odeme={"hesap_id": self.kasa})
        self.assertEqual(f["durum"], "odendi")
        self.assertEqual(self.m.getir("hesaplar", self.kasa)["bakiye"], f["genel_toplam"])
        self.assertEqual(self.m.getir("cariler", self.musteri)["bakiye"], 0)

        g = self.satis()
        self.m.hareket_ekle({"tur": "tahsilat", "tarih": BUGUN, "hesap_id": self.kasa,
                             "tutar": 1000, "fatura_id": g["id"]})
        self.assertEqual(self.m.fatura(g["id"])["durum"], "kismi")
        with self.assertRaises(Hata):  # kalandan fazla tahsilat
            self.m.hareket_ekle({"tur": "tahsilat", "tarih": BUGUN, "hesap_id": self.kasa,
                                 "tutar": g["genel_toplam"], "fatura_id": g["id"]})

    def test_odemeli_fatura_toplami_dusurulemez(self):
        f = self.satis()
        self.m.hareket_ekle({"tur": "tahsilat", "tarih": BUGUN, "hesap_id": self.kasa,
                             "tutar": f["genel_toplam"], "fatura_id": f["id"]})
        with self.assertRaises(Hata):
            self.m.fatura_guncelle(f["id"], {"cari_id": self.musteri, "tarih": BUGUN,
                                             "no": f["no"], "kalemler": [
                                                 {"aciklama": "x", "miktar": 1, "birim_fiyat": 1}]})

    def test_fatura_silinince_odeme_cariye_kalir(self):
        f = self.satis()
        self.m.hareket_ekle({"tur": "tahsilat", "tarih": BUGUN, "hesap_id": self.kasa,
                             "tutar": 500, "fatura_id": f["id"]})
        self.m.fatura_sil(f["id"])
        self.assertEqual(self.m.getir("cariler", self.musteri)["bakiye"], -500)
        self.assertEqual(len(self.m.hareketler({})), 1)

    def test_gecersiz_girdiler(self):
        with self.assertRaises(Hata):
            self.satis(kalemler=[])
        with self.assertRaises(Hata):
            self.satis(kalemler=[{"aciklama": "x", "miktar": 0, "birim_fiyat": 1}])
        with self.assertRaises(Hata):
            self.satis(kalemler=[{"aciklama": "x", "miktar": 1, "birim_fiyat": 1, "kdv_orani": 18}])
        with self.assertRaises(Hata):
            self.satis(vade="2000-01-01")
        with self.assertRaises(Hata):
            self.satis(cari_id=9999)


class Hareketler(Temel):
    def test_virman_ve_hesap_bakiyeleri(self):
        banka = self.m.ekle("hesaplar", {"ad": "Banka", "tur": "banka", "acilis_bakiye": 100000})["id"]
        self.m.hareket_ekle({"tur": "virman", "tarih": BUGUN, "hesap_id": banka,
                             "hedef_hesap_id": self.kasa, "tutar": 30000})
        self.assertEqual(self.m.getir("hesaplar", banka)["bakiye"], 70000)
        self.assertEqual(self.m.getir("hesaplar", self.kasa)["bakiye"], 30000)
        satirlar = self.m.hareketler({"hesap_id": banka})
        self.assertEqual(satirlar[0]["bakiye"], 70000)
        with self.assertRaises(Hata):
            self.m.hareket_ekle({"tur": "virman", "tarih": BUGUN, "hesap_id": banka,
                                 "hedef_hesap_id": banka, "tutar": 1})

    def test_gider_kategori_turu_uyusmali(self):
        gelir_kat = next(k for k in self.m.listele("kategoriler") if k["tur"] == "gelir")
        with self.assertRaises(Hata):
            self.m.hareket_ekle({"tur": "gider", "tarih": BUGUN, "hesap_id": self.kasa,
                                 "tutar": 100, "kategori_id": gelir_kat["id"]})

    def test_ekstre_bakiyesi(self):
        f = self.satis()
        self.m.hareket_ekle({"tur": "tahsilat", "tarih": BUGUN, "hesap_id": self.kasa,
                             "tutar": 1000, "cari_id": self.musteri})
        e = self.m.cari_ekstre(self.musteri)
        self.assertEqual(e["bakiye"], f["genel_toplam"] - 1000)
        self.assertEqual(e["satirlar"][-1]["bakiye"], e["bakiye"])

    def test_bagli_kayit_silinemez(self):
        self.satis()
        with self.assertRaises(Hata) as h:
            self.m.sil("cariler", self.musteri)
        self.assertEqual(h.exception.kod, 409)


class RaporVeYedek(Temel):
    def test_rapor_ve_kdv(self):
        self.satis(tevkifat=7)
        self.m.fatura_ekle({"tur": "alis", "cari_id": self.tedarikci, "tarih": BUGUN,
                            "kalemler": [{"aciklama": "Hurda", "miktar": 1, "birim_fiyat": 100000}]})
        r = self.m.rapor({"bas": BUGUN, "bit": BUGUN})
        self.assertEqual(r["toplam"]["satis"], 25443750)
        self.assertEqual(r["toplam"]["alis"], 100000)
        self.assertEqual(r["kdv"]["fark"], 5088750 - 3562125 - 20000)

    def test_yedek_geri_yukleme(self):
        self.satis()
        yedek = self.m.disa_aktar()
        self.m.sifirla()
        self.assertEqual(self.m.faturalar({}), [])
        self.m.ice_aktar(yedek)
        self.assertEqual(len(self.m.faturalar({})), 1)
        with self.assertRaises(Hata):
            self.m.ice_aktar({"uygulama": "baska"})

    def test_ornek_veri(self):
        with self.assertRaises(Hata):  # dolu defterde çalışmaz
            self.m.ornek_veri()
        self.m.sifirla()
        self.m.ornek_veri()
        o = self.m.ozet()
        self.assertGreater(len(o["aylik"]), 0)
        self.assertFalse(o["bos"])


if __name__ == "__main__":
    unittest.main()
