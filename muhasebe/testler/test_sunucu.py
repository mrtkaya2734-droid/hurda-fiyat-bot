import socket
import sys
import types
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import sunucu  # noqa: E402


class PortTesti(unittest.TestCase):
    def _dinleyici(self):
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        s.listen(5)
        self.addCleanup(s.close)
        return s

    def test_kendi_portu_dogrulanir(self):
        s = self._dinleyici()
        self.assertTrue(sunucu._port_bizim_mi(
            types.SimpleNamespace(socket=s, server_address=s.getsockname())))

    def test_baska_programin_portu_reddedilir(self):
        # Windows'taki SO_REUSEADDR durumu: bağlandığımızı sanıyoruz ama
        # o porta gelen bağlantıları başka bir program alıyor.
        baska, biz = self._dinleyici(), self._dinleyici()
        sahte = types.SimpleNamespace(socket=biz, server_address=baska.getsockname())
        self.assertFalse(sunucu._port_bizim_mi(sahte))

    def test_dolu_port_atlanir(self):
        dolu = self._dinleyici()
        port = dolu.getsockname()[1]
        import tempfile
        with tempfile.TemporaryDirectory() as d:
            s = sunucu.sunucu_kur(port, d, deneme=3)
            try:
                self.assertNotEqual(s.server_address[1], port)
            finally:
                s.server_close()
                sunucu.SUNUCU.uygulama.kapat()


if __name__ == "__main__":
    unittest.main()
