/* Defter — çekirdek: biçimlendirme, API, ikonlar, modal, bildirim, grafikler */
'use strict';

// ------------------------------------------------------------- HTML güvenliği

class Ham { constructor(s) { this.s = s; } toString() { return this.s; } }
const ham = (s) => new Ham(String(s));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
function _yaz(v) {
  if (v == null || v === false) return '';
  if (v instanceof Ham) return v.s;
  if (Array.isArray(v)) return v.map(_yaz).join('');
  return esc(v);
}
/** Etiketli şablon: içine konan değerler otomatik kaçışlanır (ham() hariç). */
function h(parcalar, ...degerler) {
  let s = '';
  parcalar.forEach((p, i) => { s += p; if (i < degerler.length) s += _yaz(degerler[i]); });
  return new Ham(s);
}
const $ = (s, k = document) => k.querySelector(s);
const $$ = (s, k = document) => [...k.querySelectorAll(s)];
function ciz(el, icerik) { el.innerHTML = _yaz(icerik); return el; }
function eleman(html) {
  const t = document.createElement('template');
  t.innerHTML = _yaz(html).trim();
  return t.content.firstElementChild;
}

// ---------------------------------------------------------------- biçimlendirme

const _TL = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
const _SAYI2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const _MIKTAR = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });
const _KOMPAKT = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });
const _YUZDE = new Intl.NumberFormat('tr-TR', { style: 'percent', maximumFractionDigits: 0 });

const para = (k) => _TL.format((k || 0) / 100);
const paraSade = (k) => _SAYI2.format((k || 0) / 100);
const miktarYaz = (m) => _MIKTAR.format(m || 0);
const kompakt = (k) => _KOMPAKT.format((k || 0) / 100);
const yuzde = (o) => _YUZDE.format(o || 0);
/** Büyük tutarı lira ve kuruş olarak ayırır (kahraman rakam için). */
function paraParca(k) {
  const s = para(k);
  const i = s.lastIndexOf(',');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i)];
}

const AYLAR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos',
  'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const AY_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

function tarihYaz(iso) {
  if (!iso) return '—';
  const [y, a, g] = iso.slice(0, 10).split('-');
  return `${g}.${a}.${y}`;
}
function tarihUzun(iso) {
  if (!iso) return '—';
  const [y, a, g] = iso.slice(0, 10).split('-').map(Number);
  return `${g} ${AYLAR[a - 1]} ${y}`;
}
function ayAdi(ay, kisa = false) {
  const [y, a] = ay.split('-').map(Number);
  return kisa ? AY_KISA[a - 1] : `${AYLAR[a - 1]} ${y}`;
}
function isoYap(d) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
const bugun = () => isoYap(new Date());
function gunEkle(iso, n) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return isoYap(d);
}
function gunFarki(a, b) {
  return Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 86400000);
}
function goreceTarih(iso) {
  if (!iso) return '';
  const f = gunFarki(iso, bugun());
  if (f === 0) return 'bugün';
  if (f === 1) return 'yarın';
  if (f === -1) return 'dün';
  return f > 0 ? `${f} gün sonra` : `${-f} gün önce`;
}

/** Türkçe yazılmış sayıyı okur: "1.250,50" → 1250.5. Geçersizse NaN. */
function sayiOku(metin) {
  let s = String(metin ?? '').trim().replace(/\s|₺|TL/gi, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^-?\d*\.?\d+$/.test(s)) return NaN;
  return Number(s);
}
/** Tutarı kuruşa çevirir. Boşsa null, geçersizse NaN. */
function paraOku(metin) {
  if (String(metin ?? '').trim() === '') return null;
  const n = sayiOku(metin);
  return Number.isFinite(n) ? Math.round(n * 100 + (n >= 0 ? 1e-7 : -1e-7)) : NaN;
}
const yuvarla = (x) => Math.round(x + 1e-9);
function kalemHesapla(miktar, fiyat, kdv) {
  const tutar = yuvarla(Math.round(miktar * fiyat * 1000) / 1000);
  return { tutar, kdv: yuvarla(tutar * kdv / 100) };
}

function basHarfler(ad) {
  const kelimeler = String(ad || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').split(/\s+/).filter(Boolean);
  return ((kelimeler[0]?.[0] || '?') + (kelimeler[1]?.[0] || '')).toLocaleUpperCase('tr-TR');
}
const AVATAR_RENK = ['#4257d6', '#0f8a6c', '#b5532a', '#8a4bd1', '#b03a6b', '#2f7fb8', '#7a6a12', '#3d7a2a'];
function avatar(ad, id, buyuk = false) {
  const renk = AVATAR_RENK[(id || 0) % AVATAR_RENK.length];
  return h`<span class="avatar${buyuk ? ' buyuk' : ''}" style="background:${renk}" aria-hidden="true">${basHarfler(ad)}</span>`;
}
/** Türkçe büyük/küçük harf ve noktasız arama için sadeleştirir. */
function sadelestir(s) {
  return String(s || '').toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9]+/g, ' ').trim();
}
function eslesir(aranan, ...alanlar) {
  const a = sadelestir(aranan);
  if (!a) return true;
  const metin = sadelestir(alanlar.join(' '));
  return a.split(' ').every((k) => metin.includes(k));
}

// ----------------------------------------------------------------------- API

async function api(yol, { yontem = 'GET', govde } = {}) {
  const ayar = { method: yontem, headers: {} };
  if (govde !== undefined) {
    ayar.headers['Content-Type'] = 'application/json';
    ayar.body = JSON.stringify(govde);
  }
  if (yontem === 'DELETE') ayar.headers['X-Defter'] = '1';
  let yanit;
  try {
    yanit = await fetch('/api/' + yol, ayar);
  } catch {
    throw new Error('Program sunucusuna ulaşılamadı. Defter penceresi kapanmış olabilir; yeniden başlatın.');
  }
  const veri = await yanit.json().catch(() => ({}));
  if (!yanit.ok) throw new Error(veri.hata || 'İşlem yapılamadı.');
  return veri;
}
function sorguYap(nesne) {
  const p = new URLSearchParams();
  Object.entries(nesne).forEach(([k, v]) => { if (v != null && v !== '') p.set(k, v); });
  const s = p.toString();
  return s ? '?' + s : '';
}

// --------------------------------------------------------------------- ikonlar

const IKON_YOLLARI = {
  panel: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  fatura: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6M9 9h1"/>',
  cari: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.6a6.5 6.5 0 0 1 3.5 5.4"/>',
  cuzdan: '<path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5.5a2.5 2.5 0 0 0 0 5H19a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5.5A2.5 2.5 0 0 1 3 17.5v-11"/><circle cx="16.5" cy="14.5" r="1.2"/>',
  gelirgider: '<path d="M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4"/>',
  urun: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  rapor: '<path d="M3 21h18"/><rect x="5" y="11" width="3" height="7" rx="1"/><rect x="10.5" y="5" width="3" height="13" rx="1"/><rect x="16" y="14" width="3" height="4" rx="1"/>',
  ayar: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  arti: '<path d="M12 5v14M5 12h14"/>',
  ara: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  ay: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  gunes: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  ekran: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  yazici: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  kalem: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  cop: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  kapat: '<path d="M6 6l12 12M18 6 6 18"/>',
  tamam: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  uyari: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
  bilgi: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
  saat: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  giris: '<path d="M17 7 7 17M7 9v8h8"/>',
  cikis: '<path d="M7 17 17 7M9 7h8v8"/>',
  transfer: '<path d="M4 8h15l-3-3M20 16H5l3 3"/>',
  indir: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  yukle: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  geri: '<path d="M15 6l-6 6 6 6"/>',
  ileri: '<path d="M9 6l6 6-6 6"/>',
  asagi: '<path d="m7 10 5 5 5-5"/>',
  banka: '<path d="M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  kasa: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v5M18 9.5v5"/>',
  tablo: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
  grafik: '<path d="M3 21h18"/><rect x="5" y="11" width="3" height="7" rx="1"/><rect x="10.5" y="5" width="3" height="13" rx="1"/><rect x="16" y="14" width="3" height="4" rx="1"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  etiket: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  telefon: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  eposta: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  konum: '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  kisi: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  bina: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M3 21h18M8 7h4M8 11h4M8 15h4"/>',
  not: '<path d="M5 4h14v16H5zM9 8h6M9 12h6M9 16h3"/>',
  arsiv: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
  yildiz: '<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1-4.5-4.3 6.1-.8z"/>',
  sihir: '<path d="m4 20 10-10M14 4v3M12.5 5.5h3M19 9v3M17.5 10.5h3M18 3l.01.01"/>',
  kalkan: '<path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z"/>',
  yenile: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  dosya: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
};
function ikon(ad, sinif = '') {
  return ham(`<svg class="ikon ${sinif}" viewBox="0 0 24 24" aria-hidden="true">${IKON_YOLLARI[ad] || ''}</svg>`);
}

// ------------------------------------------------------------------- bildirim

function bildir(mesaj, tur = 'basari') {
  const el = eleman(h`<div class="bildirim ${tur}">${ikon(tur === 'hata' ? 'uyari' : 'tamam')}<span>${mesaj}</span></div>`);
  $('#bildirimler').append(el);
  setTimeout(() => { el.classList.add('gidiyor'); setTimeout(() => el.remove(), 250); },
    tur === 'hata' ? 6000 : 3200);
}

// --------------------------------------------------------------------- modal

/**
 * Modal pencere açar.
 * secenekler: baslik, govde (Ham | fn(kutu)), kaydet(form, kutu) → Promise,
 *   kaydetEtiketi, sil() → Promise, genislik ('genis' | 'dar'), hazir(kutu), ust (Ham)
 * Kaydet başarılı olursa modal kapanır ve kaydet'in döndürdüğü değerle çözülür.
 */
function modalAc(sec) {
  return new Promise((coz) => {
    const perde = eleman(h`
      <div class="modal-perde">
        <form class="modal ${sec.genislik || ''}" role="dialog" aria-modal="true" novalidate>
          <div class="modal-ust"><h3>${sec.baslik}</h3>
            <button type="button" class="ikon-dugme" data-kapat aria-label="Kapat">${ikon('kapat')}</button></div>
          <div class="modal-govde">${sec.ust || ''}<div class="form-hata gizli" role="alert"></div><div class="modal-icerik"></div></div>
          <div class="modal-alt">
            ${sec.sil ? h`<button type="button" class="dugme tehlikeli sol" data-sil>${ikon('cop')} Sil</button>` : ''}
            ${sec.kaydet ? h`<button type="button" class="dugme hayalet" data-kapat>Vazgeç</button>
              <button type="submit" class="dugme ${sec.tehlikeli ? 'tehlikeli-dolu' : 'birincil'}">${sec.kaydetEtiketi || 'Kaydet'}</button>`
              : h`<button type="button" class="dugme birincil" data-kapat>Tamam</button>`}
          </div>
        </form>
      </div>`);
    const form = $('form', perde);
    const icerik = $('.modal-icerik', perde);
    const hataKutu = $('.form-hata', perde);
    if (typeof sec.govde === 'function') sec.govde(icerik, form);
    else ciz(icerik, sec.govde || '');
    const oncekiOdak = document.activeElement;
    let bitti = false;
    const kapat = (deger) => {
      if (bitti) return;
      bitti = true;
      document.removeEventListener('keydown', tus, true);
      perde.remove();
      if (oncekiOdak && oncekiOdak.focus) oncekiOdak.focus();
      coz(deger);
    };
    const hataGoster = (e) => {
      ciz(hataKutu, h`${ikon('uyari')}<span>${e.message || e}</span>`);
      hataKutu.classList.remove('gizli');
      hataKutu.scrollIntoView({ block: 'nearest' });
    };
    const tus = (e) => {
      if (perde !== $('#modal-kok').lastElementChild) return;
      if (e.key === 'Escape') { e.preventDefault(); kapat(null); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
    };
    document.addEventListener('keydown', tus, true);
    perde.addEventListener('mousedown', (e) => { if (e.target === perde) kapat(null); });
    $$('[data-kapat]', perde).forEach((b) => b.addEventListener('click', () => kapat(null)));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!sec.kaydet) return kapat(true);
      const dugme = $('button[type=submit]', form);
      dugme.disabled = true;
      hataKutu.classList.add('gizli');
      try {
        const sonuc = await sec.kaydet(formOku(form), form);
        kapat(sonuc === undefined ? true : sonuc);
      } catch (err) {
        hataGoster(err);
      } finally {
        dugme.disabled = false;
      }
    });
    if (sec.sil) {
      $('[data-sil]', perde).addEventListener('click', async () => {
        try {
          const sonuc = await sec.sil();
          if (sonuc !== false) kapat('silindi');
        } catch (err) { hataGoster(err); }
      });
    }
    $('#modal-kok').append(perde);
    if (sec.hazir) sec.hazir(form);
    const ilk = $('[autofocus]', form) || $('.modal-icerik input:not([type=hidden]), .modal-icerik select, .modal-icerik textarea', form);
    (ilk || $('button[type=submit]', form) || form).focus();
  });
}
function formOku(form) {
  const veri = {};
  $$('[name]', form).forEach((el) => {
    if (el.type === 'checkbox') veri[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) veri[el.name] = el.value; }
    else veri[el.name] = el.value;
  });
  return veri;
}
function onayla({ baslik, mesaj, eylem = 'Sil', tehlikeli = true }) {
  return modalAc({
    baslik, genislik: 'dar', kaydetEtiketi: eylem, tehlikeli,
    govde: h`<p style="margin:0;color:var(--metin-2)">${mesaj}</p>`,
    kaydet: async () => true,
  }).then(Boolean);
}

// ----------------------------------------------------------------- form parçaları

function secenekler(liste, secili, { bos } = {}) {
  return h`${bos !== undefined ? h`<option value="">${bos}</option>` : ''}${liste.map((s) =>
    h`<option value="${s.deger}" ${String(s.deger) === String(secili ?? '') ? ham('selected') : ''}>${s.ad}</option>`)}`;
}
function alan(etiket, icerik, { tam = false, yardim = '' } = {}) {
  return h`<div class="alan${tam ? ' tam' : ''}"><label>${etiket}</label>${icerik}${yardim ? h`<span class="yardim">${yardim}</span>` : ''}</div>`;
}
function paraGirdi(ad, kurus, ekstra = '') {
  const deger = kurus == null || kurus === '' ? '' : paraSade(kurus);
  return h`<div class="para-girdi"><input class="girdi" name="${ad}" inputmode="decimal" autocomplete="off" value="${deger}" ${ham(ekstra)}></div>`;
}
/** Tutar alanları: odaktan çıkınca biçimlendir. */
document.addEventListener('focusout', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement)) return;
  if (el.closest('.para-girdi')) {
    const k = paraOku(el.value);
    if (k === null) return el.classList.remove('hatali');
    if (Number.isNaN(k)) return el.classList.add('hatali');
    el.classList.remove('hatali');
    el.value = paraSade(k);
  } else if (el.dataset.miktar !== undefined) {
    const m = sayiOku(el.value);
    if (el.value.trim() && Number.isNaN(m)) return el.classList.add('hatali');
    el.classList.remove('hatali');
    if (el.value.trim()) el.value = miktarYaz(m);
  }
});
function tutarAl(veri, ad, etiket, { zorunlu = true, sifirOlur = false, isaretli = false } = {}) {
  const k = paraOku(veri[ad]);
  if (k === null) { if (zorunlu) throw new Error(`${etiket} girin.`); return 0; }
  if (Number.isNaN(k)) throw new Error(`${etiket} geçerli bir tutar değil. Örnek: 1.250,50`);
  if (!isaretli && k < 0) throw new Error(`${etiket} eksi olamaz.`);
  if (!sifirOlur && k === 0 && zorunlu) throw new Error(`${etiket} sıfır olamaz.`);
  return k;
}

// ------------------------------------------------------------------ dönemler

function donemAraligi(kod) {
  const b = new Date();
  const y = b.getFullYear();
  const a = b.getMonth();
  const d = (yy, aa, gg) => isoYap(new Date(yy, aa, gg));
  switch (kod) {
    case 'bu-ay': return { bas: d(y, a, 1), bit: d(y, a + 1, 0), ad: 'Bu ay' };
    case 'gecen-ay': return { bas: d(y, a - 1, 1), bit: d(y, a, 0), ad: 'Geçen ay' };
    case 'son-30': return { bas: gunEkle(bugun(), -29), bit: bugun(), ad: 'Son 30 gün' };
    case 'son-90': return { bas: gunEkle(bugun(), -89), bit: bugun(), ad: 'Son 90 gün' };
    case 'bu-ceyrek': {
      const c = Math.floor(a / 3) * 3;
      return { bas: d(y, c, 1), bit: d(y, c + 3, 0), ad: 'Bu çeyrek' };
    }
    case 'bu-yil': return { bas: d(y, 0, 1), bit: d(y, 11, 31), ad: 'Bu yıl' };
    case 'gecen-yil': return { bas: d(y - 1, 0, 1), bit: d(y - 1, 11, 31), ad: 'Geçen yıl' };
    case 'son-12': return { bas: d(y, a - 11, 1), bit: d(y, a + 1, 0), ad: 'Son 12 ay' };
    default: return { bas: '', bit: '', ad: 'Tüm zamanlar' };
  }
}
const DONEMLER = ['bu-ay', 'gecen-ay', 'son-30', 'son-90', 'bu-ceyrek', 'bu-yil', 'gecen-yil', 'tumu'];
function donemSecici(secili, id = 'donem') {
  return h`<select class="girdi" id="${id}" aria-label="Dönem">${DONEMLER.map((k) =>
    h`<option value="${k}" ${k === secili ? ham('selected') : ''}>${donemAraligi(k).ad}</option>`)}</select>`;
}

// ------------------------------------------------------------------ CSV

function csvIndir(dosya, basliklar, satirlar) {
  const hucre = (v) => {
    const s = v == null ? '' : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const metin = [basliklar, ...satirlar].map((r) => r.map(hucre).join(';')).join('\r\n');
  const blob = new Blob(['﻿' + metin], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = dosya;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const csvPara = (k) => paraSade(k).replace(/\./g, '');

// ------------------------------------------------------------------ grafikler

const SERI_SAYISI = 8;
const seriRenk = (i) => `var(--seri-${i + 1})`;

function ipucuGoster(icerik, x, y) {
  const el = $('#ipucu');
  el.replaceChildren(icerik);
  el.hidden = false;
  const g = el.offsetWidth;
  const y2 = el.offsetHeight;
  let sol = x + 14;
  if (sol + g > window.innerWidth - 8) sol = x - g - 14;
  let ust = y - y2 / 2;
  ust = Math.max(8, Math.min(ust, window.innerHeight - y2 - 8));
  el.style.left = sol + 'px';
  el.style.top = ust + 'px';
}
function ipucuGizle() { $('#ipucu').hidden = true; }
/** İpucu içeriği DOM ile kurulur (etiketler textContent ile yazılır). */
function ipucuIcerik(baslik, satirlar) {
  const kap = document.createElement('div');
  const b = document.createElement('div');
  b.className = 'bas';
  b.textContent = baslik;
  kap.append(b);
  satirlar.forEach((s) => {
    const r = document.createElement('div');
    r.className = 's' + (s.ayrac ? ' ayrac' : '');
    if (s.renk) {
      const i = document.createElement('i');
      i.style.background = s.renk;
      r.append(i);
    }
    const ad = document.createElement('span');
    ad.textContent = s.ad;
    const deger = document.createElement('b');
    deger.textContent = s.deger;
    r.append(ad, deger);
    kap.append(r);
  });
  return kap;
}

function guzelAdim(maks, hedef = 4) {
  if (maks <= 0) return 1;
  const ham_ = maks / hedef;
  const us = Math.pow(10, Math.floor(Math.log10(ham_)));
  const oran = ham_ / us;
  const adim = oran <= 1 ? 1 : oran <= 2 ? 2 : oran <= 2.5 ? 2.5 : oran <= 5 ? 5 : 10;
  return adim * us;
}

/**
 * Gruplu sütun grafiği.
 * veri: [{etiket, baslik, degerler: [..]}], seriler: [{ad, renk}]
 * ekSatirlar(i): ipucuna eklenecek satırlar
 */
function sutunGrafik(kap, veri, seriler, { yukseklik = 250, ekSatirlar } = {}) {
  kap.classList.add('grafik');
  const ciz_ = () => {
    const G = kap.clientWidth;
    if (!G) return;
    const P = { sol: 48, sag: 6, ust: 10, alt: 26 };
    const cizimG = G - P.sol - P.sag;
    const cizimY = yukseklik - P.ust - P.alt;
    const maks = Math.max(1, ...veri.flatMap((v) => v.degerler));
    const adim = guzelAdim(maks);
    const ust = Math.ceil(maks / adim) * adim;
    const y = (v) => P.ust + cizimY - (v / ust) * cizimY;
    const bant = cizimG / veri.length;
    const n = seriler.length;
    const bosluk = 2;
    const cubuk = Math.max(3, Math.min(20, (bant * 0.62 - bosluk * (n - 1)) / n));
    const grupG = cubuk * n + bosluk * (n - 1);
    let s = '';
    for (let v = 0; v <= ust + 1e-9; v += adim) {
      const yy = Math.round(y(v)) + 0.5;
      s += `<line class="${v === 0 ? 'taban' : 'izgara-cizgi'}" x1="${P.sol}" x2="${G - P.sag}" y1="${yy}" y2="${yy}"/>`;
      s += `<text x="${P.sol - 8}" y="${yy + 4}" text-anchor="end">${esc(v === 0 ? '0' : kompakt(v))}</text>`;
    }
    veri.forEach((d, i) => {
      const x0 = P.sol + i * bant;
      s += `<rect class="bant" data-i="${i}" tabindex="0" x="${x0}" y="${P.ust}" width="${bant}" height="${cizimY}" rx="6" aria-label="${esc(d.baslik)}"></rect>`;
      const gx = x0 + (bant - grupG) / 2;
      d.degerler.forEach((deger, j) => {
        if (deger <= 0) return;
        const x = gx + j * (cubuk + bosluk);
        const yt = y(deger);
        const yuk = P.ust + cizimY - yt;
        const r = Math.min(4, yuk, cubuk / 2);
        const taban = P.ust + cizimY;
        s += `<path pointer-events="none" fill="${seriler[j].renk}" d="M${x},${taban}V${yt + r}Q${x},${yt} ${x + r},${yt}H${x + cubuk - r}Q${x + cubuk},${yt} ${x + cubuk},${yt + r}V${taban}Z"/>`;
      });
      const etiketGoster = veri.length <= 14 || i % Math.ceil(veri.length / 12) === 0;
      if (etiketGoster) {
        s += `<text x="${x0 + bant / 2}" y="${yukseklik - 6}" text-anchor="middle">${esc(d.etiket)}</text>`;
      }
    });
    kap.innerHTML = `<svg viewBox="0 0 ${G} ${yukseklik}" height="${yukseklik}" role="img" aria-label="${esc(seriler.map((x) => x.ad).join(' ve '))} grafiği">${s}</svg>`;
    $$('.bant', kap).forEach((el) => {
      const i = Number(el.dataset.i);
      const d = veri[i];
      const icerik = () => ipucuIcerik(d.baslik, [
        ...seriler.map((sr, j) => ({ ad: sr.ad, deger: para(d.degerler[j]), renk: sr.renk })),
        ...(ekSatirlar ? ekSatirlar(i) : []),
      ]);
      el.addEventListener('pointermove', (e) => ipucuGoster(icerik(), e.clientX, e.clientY));
      el.addEventListener('pointerleave', ipucuGizle);
      el.addEventListener('focus', () => {
        const r = el.getBoundingClientRect();
        ipucuGoster(icerik(), r.right, r.top + r.height / 2);
      });
      el.addEventListener('blur', ipucuGizle);
    });
  };
  ciz_();
  const g = new ResizeObserver(() => ciz_());
  g.observe(kap);
}

/** Bir bütünün parçaları: 28px'lik parçalı çubuk + lejant. */
function parcaliCubuk(kap, parcalar) {
  const toplam = parcalar.reduce((t, p) => t + p.deger, 0);
  if (!toplam) return;
  const cubuk = document.createElement('div');
  cubuk.className = 'parca-cubuk';
  cubuk.setAttribute('role', 'img');
  cubuk.setAttribute('aria-label', parcalar.map((p) => `${p.ad} ${para(p.deger)}`).join(', '));
  parcalar.forEach((p) => {
    if (p.deger <= 0) return;
    const oran = p.deger / toplam;
    const d = document.createElement('div');
    d.style.flex = `${oran} 1 0`;
    d.style.background = p.renk;
    d.tabIndex = 0;
    if (p.koyuYazi) d.classList.add('koyu-yazi');
    d.dataset.oran = yuzde(oran);
    const icerik = () => ipucuIcerik(p.ad, [{ ad: 'Tutar', deger: para(p.deger) },
      { ad: 'Pay', deger: yuzde(oran) }]);
    d.addEventListener('pointermove', (e) => ipucuGoster(icerik(), e.clientX, e.clientY));
    d.addEventListener('pointerleave', ipucuGizle);
    d.addEventListener('focus', () => { const r = d.getBoundingClientRect(); ipucuGoster(icerik(), r.left + r.width / 2, r.bottom + 30); });
    d.addEventListener('blur', ipucuGizle);
    cubuk.append(d);
  });
  const lejant = document.createElement('div');
  lejant.className = 'parca-lejant';
  parcalar.forEach((p) => {
    const s = document.createElement('div');
    s.className = 'satir';
    const i = document.createElement('i');
    i.style.background = p.renk;
    const ad = document.createElement('span');
    ad.className = 'ad';
    ad.textContent = p.ad;
    const t = document.createElement('span');
    t.className = 'tutar';
    t.textContent = para(p.deger);
    s.append(i, ad, t);
    lejant.append(s);
  });
  kap.replaceChildren(cubuk, lejant);
  // Yalnızca sığan parçalara yüzde yaz (taşan metin kırpılmaz, hiç yazılmaz).
  requestAnimationFrame(() => {
    $$('div', cubuk).forEach((d) => {
      const metin = d.dataset.oran;
      if (d.clientWidth >= metin.length * 7.5 + 16) d.textContent = metin;
    });
  });
}

/** Tek serili yatay çubuklar (sıralama). */
function yatayCubuklar(satirlar) {
  const maks = Math.max(1, ...satirlar.map((s) => s.deger));
  return h`<div class="yatay-cubuklar">${satirlar.map((s) => h`
    <div class="yatay-cubuk">
      <div class="ust-satir"><span>${s.ad}</span><b>${para(s.deger)}</b></div>
      <div class="iz"><div style="width:${(s.deger / maks * 100).toFixed(2)}%"></div></div>
    </div>`)}</div>`;
}

function bosDurum({ ikon: ik = 'dosya', baslik, metin, eylem }) {
  return h`<div class="bos"><span class="rozet-ikon gri">${ikon(ik)}</span><b>${baslik}</b>${metin ? h`<p>${metin}</p>` : ''}${eylem || ''}</div>`;
}
