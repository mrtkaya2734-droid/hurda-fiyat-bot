/* Defter — sayfalar ve akışlar. cekirdek.js'ten sonra yüklenir. */
'use strict';

// ------------------------------------------------------------------ sabitler

const MENU = [
  ['panel', 'Genel bakış', 'panel'],
  ['faturalar', 'Faturalar', 'fatura'],
  ['cariler', 'Cariler', 'cari'],
  ['kasa', 'Kasa ve banka', 'cuzdan'],
  ['gelir-gider', 'Gelir ve gider', 'gelirgider'],
  ['urunler', 'Ürünler ve stok', 'urun'],
  ['grup', 'Analiz'],
  ['raporlar', 'Raporlar', 'rapor'],
  ['ayarlar', 'Ayarlar', 'ayar'],
];
const HAREKET = {
  tahsilat: { ad: 'Tahsilat', ikon: 'giris', renk: 'yesil', yeni: 'Tahsilat al' },
  odeme: { ad: 'Ödeme', ikon: 'cikis', renk: 'kirmizi', yeni: 'Ödeme yap' },
  gelir: { ad: 'Gelir', ikon: 'giris', renk: 'yesil', yeni: 'Gelir ekle' },
  gider: { ad: 'Gider', ikon: 'cikis', renk: 'kirmizi', yeni: 'Gider ekle' },
  virman: { ad: 'Virman', ikon: 'transfer', renk: 'mavi', yeni: 'Virman yap' },
};
const DURUMLAR = {
  odendi: { ad: 'Ödendi', renk: 'yesil', ikon: 'tamam' },
  kismi: { ad: 'Kısmi', renk: 'sari', ikon: 'saat' },
  bekliyor: { ad: 'Bekliyor', renk: '', ikon: 'saat' },
  gecikti: { ad: 'Gecikti', renk: 'kirmizi', ikon: 'uyari' },
};
const CARI_TUR = { musteri: 'Müşteri', tedarikci: 'Tedarikçi', her_ikisi: 'Müşteri ve tedarikçi' };
const FATURA_TUR = { satis: 'Satış faturası', alis: 'Alış faturası' };
const BIRIMLER = ['kg', 'ton', 'adet', 'metre', 'litre', 'saat', 'sefer', 'paket'];
const KDV_ORANLARI = [0, 1, 10, 20];
const TEVKIFATLAR = [0, 2, 3, 4, 5, 7, 9, 10];

const VERI = {
  async yukle(...adlar) {
    const s = await Promise.all(adlar.map((a) => api(a)));
    adlar.forEach((a, i) => { this[a] = s[i]; });
    return this;
  },
};

// ------------------------------------------------------------- küçük parçalar

function durumHap(durum) {
  const d = DURUMLAR[durum] || DURUMLAR.bekliyor;
  return h`<span class="etiket-hap ${d.renk}">${ikon(d.ikon)}${d.ad}</span>`;
}
function hareketHap(tur) {
  const t = HAREKET[tur];
  return h`<span class="etiket-hap ${t.renk}">${ikon(t.ikon)}${t.ad}</span>`;
}
function faturaTurHap(tur) {
  return h`<span class="etiket-hap yalin ${tur === 'satis' ? 'mavi' : ''}">${tur === 'satis' ? 'Satış' : 'Alış'}</span>`;
}
function bakiyeHucre(k) {
  if (!k) return h`<span class="soluk">${para(0)}</span>`;
  return h`${para(Math.abs(k))} <span class="etiket-hap yalin ${k > 0 ? 'mavi' : 'sari'}" title="${k > 0 ? 'Cari size borçlu' : 'Siz cariye borçlusunuz'}">${k > 0 ? 'Alacak' : 'Borç'}</span>`;
}
function bakiyeBA(k) {
  if (!k) return para(0);
  return `${para(Math.abs(k))} (${k > 0 ? 'B' : 'A'})`;
}
function degisimYaz(simdi, onceki, artisIyi = true) {
  if (!onceki) return '';
  const oran = (simdi - onceki) / Math.abs(onceki);
  if (Math.abs(oran) < 0.005) return h`<span class="degisim notr">Değişmedi</span>`;
  const artis = oran > 0;
  const sinif = artis === artisIyi ? 'iyi' : 'kotu';
  return h`<span class="degisim ${sinif}">${ikon(artis ? 'cikis' : 'giris')}${yuzde(Math.abs(oran))}</span>`;
}
function hesapSecenekleri(secili, { haric } = {}) {
  return secenekler(VERI.hesaplar.filter((x) => !x.arsiv && x.id !== haric || x.id === Number(secili))
    .map((x) => ({ deger: x.id, ad: `${x.ad} · ${para(x.bakiye)}` })), secili);
}
function cariSecenekleri(secili, { oncelik } = {}) {
  const aktif = VERI.cariler.filter((c) => !c.arsiv || c.id === Number(secili));
  const grup = (ad, liste) => liste.length ? h`<optgroup label="${ad}">${liste.map((c) =>
    h`<option value="${c.id}" ${c.id === Number(secili) ? ham('selected') : ''}>${c.ad}</option>`)}</optgroup>` : '';
  const musteri = aktif.filter((c) => c.tur !== 'tedarikci');
  const tedarikci = aktif.filter((c) => c.tur === 'tedarikci');
  const once = oncelik === 'tedarikci'
    ? [grup('Tedarikçiler', tedarikci), grup('Müşteriler', musteri)]
    : [grup('Müşteriler', musteri), grup('Tedarikçiler', tedarikci)];
  return h`<option value="">Cari seçin…</option>${once}`;
}
function kategoriSecenekleri(tur, secili) {
  return secenekler(VERI.kategoriler.filter((k) => k.tur === tur && (!k.arsiv || k.id === Number(secili)))
    .map((k) => ({ deger: k.id, ad: k.ad })), secili, { bos: 'Kategorisiz' });
}
function selamla() {
  const s = new Date().getHours();
  return s < 5 ? 'İyi geceler' : s < 12 ? 'Günaydın' : s < 18 ? 'İyi günler' : 'İyi akşamlar';
}

// ---------------------------------------------------------------- sayfa başı

let acikMenu = null;
function yeniMenusu() {
  return h`<div class="acilir" id="yeni-menu">
    <button class="dugme birincil" type="button" data-ac aria-haspopup="menu">${ikon('arti')} Yeni ${ikon('asagi')}</button>
    <div class="acilir-menu" role="menu">
      <a href="#/faturalar/yeni/satis" role="menuitem">${ikon('fatura')} Satış faturası</a>
      <a href="#/faturalar/yeni/alis" role="menuitem">${ikon('fatura')} Alış faturası</a>
      <hr>
      ${Object.entries(HAREKET).map(([k, t]) => h`<button type="button" data-hareket="${k}" role="menuitem">${ikon(t.ikon)} ${t.ad}</button>`)}
      <hr>
      <button type="button" data-yeni-cari role="menuitem">${ikon('cari')} Cari hesap</button>
      <button type="button" data-yeni-urun role="menuitem">${ikon('urun')} Ürün</button>
    </div></div>`;
}
function sayfaBasi({ baslik, belge, alt = '', kirinti = '', eylemler = '', yeni = true }) {
  ciz($('#baslik'), baslik);
  ciz($('#alt-baslik'), alt);
  ciz($('#kirinti'), kirinti);
  ciz($('#eylemler'), h`${eylemler}${yeni ? yeniMenusu() : ''}`);
  document.title = `${belge || (typeof baslik === 'string' ? baslik : 'Defter')} · Defter`;
}
document.addEventListener('click', async (e) => {
  const ac = e.target.closest('.acilir [data-ac]');
  if (ac) {
    const kap = ac.closest('.acilir');
    const acikMi = kap.classList.contains('acik');
    $$('.acilir.acik').forEach((x) => x.classList.remove('acik'));
    if (!acikMi) { kap.classList.add('acik'); acikMenu = kap; }
    return;
  }
  if (!e.target.closest('.acilir-menu')) $$('.acilir.acik').forEach((x) => x.classList.remove('acik'));
  const oge = e.target.closest('.acilir-menu [data-hareket], .acilir-menu [data-yeni-cari], .acilir-menu [data-yeni-urun], .acilir-menu a');
  if (oge) {
    oge.closest('.acilir').classList.remove('acik');
    if (oge.dataset.hareket) {
      const v = oge.closest('[data-varsayilan]')?.dataset.varsayilan;
      if (await hareketModal({ tur: oge.dataset.hareket, varsayilan: v ? JSON.parse(v) : {} })) yenile();
    }
    if (oge.hasAttribute('data-yeni-cari')) { const c = await cariModal(); if (c) location.hash = `#/cariler/${c.id}`; }
    if (oge.hasAttribute('data-yeni-urun')) { if (await urunModal()) yenile(); }
  }
});

// ------------------------------------------------------------------ modallar

async function hareketModal({ tur = 'tahsilat', kayit = null, varsayilan = {} } = {}) {
  await VERI.yukle('hesaplar', 'cariler', 'kategoriler');
  if (!VERI.hesaplar.some((x) => !x.arsiv)) {
    bildir('Önce Kasa ve banka sayfasından bir hesap açın.', 'hata');
    return null;
  }
  let aktif = kayit ? kayit.tur : tur;
  const d = {
    tarih: bugun(), hesap_id: VERI.hesaplar.find((x) => !x.arsiv)?.id, tutar: '', aciklama: '',
    belge_no: '', cari_id: '', fatura_id: '', kategori_id: '', hedef_hesap_id: '',
    ...varsayilan, ...(kayit || {}),
  };
  if (typeof d.tutar === 'number') d.tutar = paraSade(d.tutar);
  let otomatikTutar = '';

  const govde = (kutu) => {
    const ciz_ = () => {
      const t = HAREKET[aktif];
      const turSekme = kayit ? '' : h`<div class="sekmeler" role="tablist">${Object.entries(HAREKET).map(([k, x]) =>
        h`<button type="button" data-tur="${k}" class="${k === aktif ? 'secili' : ''}">${x.ad}</button>`)}</div>`;
      const ortak = h`
        ${alan('Tarih', h`<input class="girdi" type="date" name="tarih" value="${d.tarih}" required>`)}
        ${alan('Tutar', h`<div class="para-girdi"><input class="girdi" name="tutar" inputmode="decimal" autocomplete="off" value="${d.tutar}" placeholder="0,00"></div>`)}`;
      let ozel;
      if (aktif === 'virman') {
        ozel = h`
          ${alan('Kaynak hesap', h`<select class="girdi" name="hesap_id">${hesapSecenekleri(d.hesap_id)}</select>`)}
          ${alan('Hedef hesap', h`<select class="girdi" name="hedef_hesap_id">${secenekler(VERI.hesaplar.filter((x) => !x.arsiv).map((x) => ({ deger: x.id, ad: x.ad })), d.hedef_hesap_id, { bos: 'Seçin…' })}</select>`)}
          ${ortak}`;
      } else if (aktif === 'tahsilat' || aktif === 'odeme') {
        ozel = h`
          ${alan('Cari', h`<select class="girdi" name="cari_id">${cariSecenekleri(d.cari_id, { oncelik: aktif === 'odeme' ? 'tedarikci' : 'musteri' })}</select>`, { tam: true })}
          ${alan('Fatura', h`<select class="girdi" name="fatura_id"><option value="">Faturasız (cari hesaba)</option></select>`, { tam: true, yardim: 'Bir faturaya bağlarsanız faturanın kalan borcu düşer.' })}
          ${alan(aktif === 'tahsilat' ? 'Paranın girdiği hesap' : 'Paranın çıktığı hesap', h`<select class="girdi" name="hesap_id">${hesapSecenekleri(d.hesap_id)}</select>`, { tam: true })}
          ${ortak}`;
      } else {
        ozel = h`
          ${alan('Kategori', h`<select class="girdi" name="kategori_id">${kategoriSecenekleri(aktif, d.kategori_id)}</select>`)}
          ${alan('Hesap', h`<select class="girdi" name="hesap_id">${hesapSecenekleri(d.hesap_id)}</select>`)}
          ${ortak}
          ${alan('Cari (isteğe bağlı)', h`<select class="girdi" name="cari_id">${cariSecenekleri(d.cari_id)}</select>`, { tam: true, yardim: 'Gelir/gider kaydı cari bakiyesini değiştirmez.' })}`;
      }
      ciz(kutu, h`${turSekme}
        <p style="margin:-4px 0 14px;color:var(--metin-2);font-size:13px">${{
          tahsilat: 'Müşteriden alınan para. Cari bakiyesi azalır, kasa/banka artar.',
          odeme: 'Tedarikçiye ödenen para. Borcunuz azalır, kasa/banka azalır.',
          gelir: 'Fatura dışı gelirler: faiz, kira, prim vb.',
          gider: 'Fatura dışı giderler: maaş, kira, yakıt, vergi vb.',
          virman: 'Kendi hesaplarınız arasında para transferi.',
        }[aktif]}</p>
        <div class="form-izgara">${ozel}
          ${alan('Açıklama', h`<input class="girdi" name="aciklama" value="${d.aciklama || ''}" maxlength="500" placeholder="${t.ad} açıklaması">`, { tam: aktif !== 'virman' && aktif !== 'gelir' && aktif !== 'gider' })}
          ${aktif === 'virman' || aktif === 'gelir' || aktif === 'gider' ? alan('Belge no', h`<input class="girdi" name="belge_no" value="${d.belge_no || ''}" maxlength="40">`) : ''}
        </div>`);
      $$('[data-tur]', kutu).forEach((b) => b.addEventListener('click', () => {
        Object.assign(d, formOku(kutu.closest('form')));
        aktif = b.dataset.tur;
        if (aktif !== 'tahsilat' && aktif !== 'odeme') d.fatura_id = '';
        ciz_();
        const baslik = kutu.closest('.modal').querySelector('.modal-ust h3');
        baslik.textContent = HAREKET[aktif].yeni;
      }));
      const cariSec = $('select[name=cari_id]', kutu);
      const faturaSec = $('select[name=fatura_id]', kutu);
      const tutarGir = $('input[name=tutar]', kutu);
      if (faturaSec) {
        const faturalariYukle = async () => {
          const cid = cariSec.value;
          if (!cid) { ciz(faturaSec, h`<option value="">Faturasız (cari hesaba)</option>`); return; }
          const ftur = aktif === 'tahsilat' ? 'satis' : 'alis';
          const liste = await api(`faturalar${sorguYap({ cari_id: cid, tur: ftur, durum: 'acik' })}`);
          if (kayit?.fatura_id && !liste.some((f) => f.id === kayit.fatura_id)) {
            try { liste.unshift(await api(`faturalar/${kayit.fatura_id}`)); } catch { /* silinmiş olabilir */ }
          }
          ciz(faturaSec, h`<option value="">Faturasız (cari hesaba)</option>${liste.map((f) => {
            const kalan = f.kalan + (kayit && kayit.fatura_id === f.id ? kayit.tutar : 0);
            return h`<option value="${f.id}" data-kalan="${kalan}" ${f.id === Number(d.fatura_id) ? ham('selected') : ''}>${f.no} · ${tarihYaz(f.tarih)} · kalan ${para(kalan)}</option>`;
          })}`);
        };
        cariSec.addEventListener('change', () => { d.fatura_id = ''; faturalariYukle(); });
        faturaSec.addEventListener('change', () => {
          const k = faturaSec.selectedOptions[0]?.dataset.kalan;
          if (k && (!tutarGir.value || tutarGir.value === otomatikTutar)) {
            tutarGir.value = otomatikTutar = paraSade(Number(k));
          }
        });
        faturalariYukle();
      }
    };
    ciz_();
  };

  return modalAc({
    baslik: kayit ? `${HAREKET[aktif].ad} kaydını düzenle` : HAREKET[aktif].yeni,
    govde,
    kaydetEtiketi: kayit ? 'Kaydet' : 'Ekle',
    kaydet: async (v) => {
      const govde_ = {
        tur: aktif, tarih: v.tarih, hesap_id: v.hesap_id,
        tutar: tutarAl(v, 'tutar', 'Tutar'),
        aciklama: v.aciklama, belge_no: v.belge_no || '',
      };
      if (aktif === 'virman') govde_.hedef_hesap_id = v.hedef_hesap_id;
      if (aktif === 'tahsilat' || aktif === 'odeme') { govde_.cari_id = v.cari_id; govde_.fatura_id = v.fatura_id || null; }
      if (aktif === 'gelir' || aktif === 'gider') { govde_.kategori_id = v.kategori_id || null; govde_.cari_id = v.cari_id || null; }
      const sonuc = kayit
        ? await api(`hareketler/${kayit.id}`, { yontem: 'PUT', govde: govde_ })
        : await api('hareketler', { yontem: 'POST', govde: govde_ });
      bildir(kayit ? 'İşlem güncellendi.' : `${HAREKET[aktif].ad} kaydedildi.`);
      return sonuc;
    },
    sil: kayit ? async () => {
      if (!await onayla({ baslik: 'İşlem silinsin mi?', mesaj: `${tarihYaz(kayit.tarih)} tarihli ${para(kayit.tutar)} tutarındaki ${HAREKET[kayit.tur].ad.toLocaleLowerCase('tr-TR')} kaydı silinecek. Bakiyeler buna göre güncellenir.` })) return false;
      await api(`hareketler/${kayit.id}`, { yontem: 'DELETE' });
      bildir('İşlem silindi.');
      return true;
    } : null,
  });
}

async function cariModal(kayit = null, varsayilan = {}) {
  const c = { tur: 'musteri', acilis_bakiye: 0, ...varsayilan, ...(kayit || {}) };
  const yon = c.acilis_bakiye < 0 ? 'borc' : 'alacak';
  return modalAc({
    baslik: kayit ? 'Cariyi düzenle' : 'Yeni cari hesap',
    genislik: 'genis',
    govde: h`<div class="form-izgara">
      ${alan('Cari adı / unvan', h`<input class="girdi" name="ad" value="${c.ad || ''}" maxlength="200" autofocus>`, { tam: true })}
      ${alan('Türü', h`<select class="girdi" name="tur">${secenekler(Object.entries(CARI_TUR).map(([k, a]) => ({ deger: k, ad: a })), c.tur)}</select>`)}
      ${alan('Yetkili kişi', h`<input class="girdi" name="yetkili" value="${c.yetkili || ''}" maxlength="120">`)}
      ${alan('Telefon', h`<input class="girdi" name="telefon" value="${c.telefon || ''}" maxlength="40" inputmode="tel">`)}
      ${alan('E-posta', h`<input class="girdi" name="eposta" value="${c.eposta || ''}" maxlength="120" type="email">`)}
      ${alan('Vergi dairesi', h`<input class="girdi" name="vergi_dairesi" value="${c.vergi_dairesi || ''}" maxlength="80">`)}
      ${alan('Vergi no / TC kimlik no', h`<input class="girdi" name="vergi_no" value="${c.vergi_no || ''}" maxlength="20" inputmode="numeric">`)}
      ${alan('Adres', h`<textarea class="girdi" name="adres" rows="2" maxlength="500">${c.adres || ''}</textarea>`, { tam: true })}
      ${alan('Açılış bakiyesi', paraGirdi('acilis', Math.abs(c.acilis_bakiye) || null, 'placeholder="0,00"'), { yardim: 'Programa geçmeden önceki bakiye.' })}
      ${alan('Bakiye yönü', h`<select class="girdi" name="yon">${secenekler([{ deger: 'alacak', ad: 'Cari bize borçlu (alacağımız)' }, { deger: 'borc', ad: 'Biz cariye borçluyuz' }], yon)}</select>`)}
      ${alan('Notlar', h`<textarea class="girdi" name="notlar" rows="2" maxlength="2000">${c.notlar || ''}</textarea>`, { tam: true })}
    </div>`,
    kaydet: async (v) => {
      const acilis = tutarAl(v, 'acilis', 'Açılış bakiyesi', { zorunlu: false, sifirOlur: true });
      const govde = { ...v, acilis_bakiye: v.yon === 'borc' ? -acilis : acilis };
      delete govde.acilis; delete govde.yon;
      const sonuc = kayit
        ? await api(`cariler/${kayit.id}`, { yontem: 'PUT', govde })
        : await api('cariler', { yontem: 'POST', govde });
      bildir(kayit ? 'Cari güncellendi.' : 'Cari eklendi.');
      return sonuc;
    },
  });
}

async function hesapModal(kayit = null) {
  const x = { tur: 'kasa', acilis_bakiye: 0, ...(kayit || {}) };
  return modalAc({
    baslik: kayit ? 'Hesabı düzenle' : 'Yeni kasa / banka hesabı',
    govde: h`<div class="form-izgara">
      ${alan('Hesap adı', h`<input class="girdi" name="ad" value="${x.ad || ''}" maxlength="120" autofocus placeholder="Örn. Merkez Kasa">`, { tam: true })}
      ${alan('Türü', h`<select class="girdi" name="tur">${secenekler([{ deger: 'kasa', ad: 'Nakit kasa' }, { deger: 'banka', ad: 'Banka hesabı' }], x.tur)}</select>`)}
      ${alan('Banka', h`<input class="girdi" name="banka" value="${x.banka || ''}" maxlength="80">`)}
      ${alan('IBAN', h`<input class="girdi" name="iban" value="${x.iban || ''}" maxlength="40" placeholder="TR00 0000 …">`, { tam: true })}
      ${alan('Açılış bakiyesi', paraGirdi('acilis_bakiye', x.acilis_bakiye || null, 'placeholder="0,00"'), { yardim: 'Eksi bakiye için başına - koyun.' })}
      ${kayit ? alan('Durum', h`<label class="onay-kutu"><input type="checkbox" name="arsiv" ${x.arsiv ? ham('checked') : ''}> Arşivlendi (listelerde gösterme)</label>`) : ''}
    </div>`,
    kaydet: async (v) => {
      const govde = { ...v, acilis_bakiye: tutarAl(v, 'acilis_bakiye', 'Açılış bakiyesi', { zorunlu: false, sifirOlur: true, isaretli: true }) };
      const sonuc = kayit
        ? await api(`hesaplar/${kayit.id}`, { yontem: 'PUT', govde })
        : await api('hesaplar', { yontem: 'POST', govde });
      bildir('Hesap kaydedildi.');
      return sonuc;
    },
    sil: kayit && !kayit.hareket_sayisi ? async () => {
      if (!await onayla({ baslik: 'Hesap silinsin mi?', mesaj: `${kayit.ad} silinecek.` })) return false;
      await api(`hesaplar/${kayit.id}`, { yontem: 'DELETE' });
      bildir('Hesap silindi.');
      return true;
    } : null,
  });
}

async function urunModal(kayit = null) {
  const ayar = await api('ayarlar');
  const u = { birim: 'kg', kdv_orani: Number(ayar.varsayilan_kdv || 20), stok_takip: 1, ...(kayit || {}) };
  return modalAc({
    baslik: kayit ? 'Ürünü düzenle' : 'Yeni ürün / hizmet',
    govde: h`<div class="form-izgara">
      ${alan('Ürün adı', h`<input class="girdi" name="ad" value="${u.ad || ''}" maxlength="200" autofocus placeholder="Örn. DKP Hurda">`, { tam: true })}
      ${alan('Ürün kodu', h`<input class="girdi" name="kod" value="${u.kod || ''}" maxlength="40">`)}
      ${alan('Birim', h`<input class="girdi" name="birim" value="${u.birim}" list="birimler" maxlength="20"><datalist id="birimler">${BIRIMLER.map((b) => h`<option value="${b}">`)}</datalist>`)}
      ${alan('Alış fiyatı (birim)', paraGirdi('alis_fiyat', u.alis_fiyat || null, 'placeholder="0,00"'))}
      ${alan('Satış fiyatı (birim)', paraGirdi('satis_fiyat', u.satis_fiyat || null, 'placeholder="0,00"'))}
      ${alan('KDV oranı', h`<select class="girdi" name="kdv_orani">${secenekler(KDV_ORANLARI.map((k) => ({ deger: k, ad: k ? `%${k}` : '%0 (istisna, ör. hurda)' })), u.kdv_orani)}</select>`)}
      ${alan('Açılış stoku', h`<input class="girdi sag" name="acilis_stok" data-miktar inputmode="decimal" value="${u.acilis_stok ? miktarYaz(u.acilis_stok) : ''}" placeholder="0">`)}
      <div class="alan tam"><label class="onay-kutu"><input type="checkbox" name="stok_takip" ${u.stok_takip ? ham('checked') : ''}> Stok takibi yap (hizmetlerde kapatın)</label></div>
      ${kayit ? h`<div class="alan tam"><label class="onay-kutu"><input type="checkbox" name="arsiv" ${u.arsiv ? ham('checked') : ''}> Arşivlendi (fatura formunda gösterme)</label></div>` : ''}
    </div>`,
    kaydet: async (v) => {
      const stok = v.acilis_stok.trim() ? sayiOku(v.acilis_stok) : 0;
      if (Number.isNaN(stok)) throw new Error('Açılış stoku geçerli bir sayı değil.');
      const govde = {
        ...v, acilis_stok: stok,
        alis_fiyat: tutarAl(v, 'alis_fiyat', 'Alış fiyatı', { zorunlu: false, sifirOlur: true }),
        satis_fiyat: tutarAl(v, 'satis_fiyat', 'Satış fiyatı', { zorunlu: false, sifirOlur: true }),
      };
      const sonuc = kayit
        ? await api(`urunler/${kayit.id}`, { yontem: 'PUT', govde })
        : await api('urunler', { yontem: 'POST', govde });
      bildir('Ürün kaydedildi.');
      return sonuc;
    },
    sil: kayit ? async () => {
      if (!await onayla({ baslik: 'Ürün silinsin mi?', mesaj: `${kayit.ad} silinecek. Faturalarda kullanıldıysa silinemez; arşivleyebilirsiniz.` })) return false;
      await api(`urunler/${kayit.id}`, { yontem: 'DELETE' });
      bildir('Ürün silindi.');
      return true;
    } : null,
  });
}

async function kategoriModal(kayit = null, tur = 'gider') {
  const k = { tur, ...(kayit || {}) };
  return modalAc({
    baslik: kayit ? 'Kategoriyi düzenle' : 'Yeni kategori',
    genislik: 'dar',
    govde: h`<div class="form-izgara">
      ${alan('Kategori adı', h`<input class="girdi" name="ad" value="${k.ad || ''}" maxlength="80" autofocus>`, { tam: true })}
      ${alan('Türü', h`<select class="girdi" name="tur" ${kayit?.kullanim ? ham('disabled') : ''}>${secenekler([{ deger: 'gider', ad: 'Gider' }, { deger: 'gelir', ad: 'Gelir' }], k.tur)}</select>`, { tam: true })}
      ${kayit ? h`<div class="alan tam"><label class="onay-kutu"><input type="checkbox" name="arsiv" ${k.arsiv ? ham('checked') : ''}> Arşivlendi</label></div>` : ''}
    </div>`,
    kaydet: async (v) => {
      const govde = { ...v, tur: v.tur || k.tur };
      const sonuc = kayit
        ? await api(`kategoriler/${kayit.id}`, { yontem: 'PUT', govde })
        : await api('kategoriler', { yontem: 'POST', govde });
      bildir('Kategori kaydedildi.');
      return sonuc;
    },
    sil: kayit && !kayit.kullanim ? async () => {
      await api(`kategoriler/${kayit.id}`, { yontem: 'DELETE' });
      bildir('Kategori silindi.');
      return true;
    } : null,
  });
}

// --------------------------------------------------------------- yazdırma

function yazdir(baslik, el) {
  $('#yazdir-alani')?.remove();
  const alan_ = document.createElement('div');
  alan_.id = 'yazdir-alani';
  if (baslik) {
    const b = document.createElement('h2');
    b.textContent = baslik;
    b.style.margin = '0 0 12px';
    alan_.append(b);
  }
  alan_.append(el.cloneNode(true));
  document.body.append(alan_);
  document.body.classList.add('yazdir-tek');
  const bitir = () => { document.body.classList.remove('yazdir-tek'); alan_.remove(); };
  window.addEventListener('afterprint', bitir, { once: true });
  window.print();
}

// ================================================================ SAYFALAR

// ------------------------------------------------------------- genel bakış

async function sayfaPanel() {
  const [o, ayar] = await Promise.all([api('ozet'), api('ayarlar')]);
  sayfaBasi({
    baslik: selamla(), belge: 'Genel bakış',
    alt: `${tarihUzun(o.bugun)}${ayar.firma_adi ? ' · ' + ayar.firma_adi : ''}`,
    eylemler: h`<a class="dugme" href="#/faturalar/yeni/alis">Alış faturası</a><a class="dugme" href="#/faturalar/yeni/satis">Satış faturası</a>`,
  });
  const sayfa = $('#sayfa');
  if (o.bos) {
    ciz(sayfa, h`<div class="kart hosgeldin">
      <div>
        <span class="rozet-ikon" style="margin-bottom:14px">${ikon('sihir')}</span>
        <h2>Defter'e hoş geldiniz</h2>
        <p>Faturalarınızı, cari hesaplarınızı, kasa ve bankanızı tek yerden takip edin. Tüm veriler bu bilgisayarda saklanır; internet gerekmez.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="dugme birincil" id="ornek-yukle">${ikon('sihir')} Örnek verilerle dene</button>
          <a class="dugme" href="#/ayarlar">Firma bilgilerini gir</a>
        </div>
        <p style="margin-top:14px;font-size:12.5px;color:var(--metin-3)">Örnek veriler hayalidir. Denedikten sonra Ayarlar → Verileri sıfırla ile temizleyebilirsiniz.</p>
      </div>
      <div class="adimlar">
        ${SISTEM.kisayol && !localStorage.getItem('defter-kisayol') ? h`<button class="adim" type="button" id="kisayol-adim" style="text-align:left;font:inherit;cursor:pointer"><span class="no">${ikon('yildiz')}</span><span>Masaüstüne kısayol ekleyin<small>Defter'i masaüstündeki simgesine çift tıklayarak açın</small></span></button>` : ''}
        <a class="adim" href="#/ayarlar"><span class="no">1</span><span>Firma bilgilerinizi girin<small>Faturalarda görünecek unvan, adres ve vergi bilgileri</small></span></a>
        <a class="adim" href="#/kasa"><span class="no">2</span><span>Kasa ve banka açılış bakiyeleri<small>Bugünkü nakit ve banka bakiyelerinizi yazın</small></span></a>
        <a class="adim" href="#/cariler"><span class="no">3</span><span>Cari hesaplarınızı ekleyin<small>Müşteriler, tedarikçiler ve açılış bakiyeleri</small></span></a>
        <a class="adim" href="#/faturalar/yeni/satis"><span class="no">4</span><span>İlk faturanızı kesin<small>Satış ya da alış faturası</small></span></a>
      </div></div>`);
    $('#kisayol-adim')?.addEventListener('click', async (e) => {
      if (await kisayolOlustur(e.currentTarget)) e.currentTarget.remove();
    });
    $('#ornek-yukle').addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        await api('ornek-veri', { yontem: 'POST', govde: {} });
        bildir('Örnek veriler yüklendi.');
        yenile();
      } catch (err) { bildir(err.message, 'hata'); e.currentTarget.disabled = false; }
    });
    return;
  }

  const [lira, kurus] = paraParca(o.nakit);
  const ba = o.bu_ay;
  const oa = o.onceki_ay;
  const gosterge = (etiket, ik, deger, not, href) => h`
    <a class="kart gosterge" href="${href}" style="color:inherit;text-decoration:none">
      <span class="etiket">${ikon(ik)}${etiket}</span>
      <span class="deger">${deger}</span>
      <span class="not">${not}</span></a>`;
  const gecenAy = h`<span>geçen ayın aynı dönemine göre</span>`;

  ciz(sayfa, h`
    <div class="izgara s-1-2">
      <div class="kart kahraman">
        <span class="etiket">Kasa ve banka toplamı</span>
        <div class="buyuk">${lira}<span class="kurus">${kurus}</span></div>
        <span class="soluk" style="font-size:13px">${o.hesaplar.length} hesap · bugün itibarıyla</span>
        <div class="hesap-listesi">${o.hesaplar.map((x) => h`
          <a class="hesap-satir" href="#/kasa/${x.id}">
            <span class="rozet-ikon ${x.tur === 'kasa' ? 'yesil' : ''}">${ikon(x.tur === 'kasa' ? 'kasa' : 'banka')}</span>
            <span class="ad">${x.ad}</span><span class="tutar ${x.bakiye < 0 ? 'negatif' : ''}">${para(x.bakiye)}</span></a>`)}
        </div>
      </div>
      <div class="izgara s3">
        ${gosterge('Bu ay satışlar', 'fatura', para(ba.satis), h`${degisimYaz(ba.satis, oa.satis, true)} ${oa.satis ? gecenAy : h`<span>${ba.satis_adet} fatura · KDV hariç</span>`}`, '#/faturalar?tur=satis&donem=bu-ay')}
        ${gosterge('Bu ay alışlar', 'urun', para(ba.alis), h`${degisimYaz(ba.alis, oa.alis, false)} ${oa.alis ? gecenAy : h`<span>${ba.alis_adet} fatura · KDV hariç</span>`}`, '#/faturalar?tur=alis&donem=bu-ay')}
        ${gosterge('Bu ay giderler', 'gelirgider', para(ba.gider), h`${degisimYaz(ba.gider, oa.gider, false)} ${oa.gider ? gecenAy : h`<span>fatura dışı giderler</span>`}`, '#/gelir-gider?tur=gider&donem=bu-ay')}
        ${gosterge('Tahsil edilecek', 'giris', para(o.alacak_toplam), o.geciken_alacak ? h`<span class="etiket-hap kirmizi">${ikon('uyari')}${para(o.geciken_alacak)} gecikmiş</span>` : h`<span>carilerden alacaklarınız</span>`, '#/cariler?sirala=bakiye')}
        ${gosterge('Ödenecek', 'cikis', para(o.borc_toplam), h`<span>carilere borçlarınız</span>`, '#/cariler?sirala=borc')}
        ${gosterge('Bu ay net sonuç', 'rapor', h`<span class="${ba.net < 0 ? 'negatif' : ''}">${para(ba.net)}</span>`, h`<span>gelirler − alışlar − giderler</span>`, '#/raporlar?donem=bu-ay')}
      </div>
    </div>

    <div class="izgara s-2-1">
      <div class="kart">
        <div class="kart-ust"><div><h2>Gelir ve gider</h2><div class="alt">Son 12 ay · KDV hariç · gelir = satışlar + diğer gelirler</div></div>
          <div class="sag"><div class="lejant"><span><i style="background:${seriRenk(0)}"></i>Gelir</span><span><i style="background:${seriRenk(1)}"></i>Gider</span></div>
          <button class="ikon-dugme" id="tablo-gec" title="Tablo olarak göster" aria-pressed="false">${ikon('tablo')}</button></div></div>
        <div class="kart-govde"><div id="aylik-grafik"></div><div id="aylik-tablo" class="gizli"></div></div>
      </div>
      <div class="kart">
        <div class="kart-ust"><div><h2>Bu ayın giderleri</h2><div class="alt">Fatura dışı giderler, kategoriye göre</div></div></div>
        <div class="kart-govde" id="gider-dagilim"></div>
      </div>
    </div>

    <div class="izgara s3">
      ${acikFaturaKarti('Tahsil edilecek faturalar', o.acik_alacaklar, '#/faturalar?tur=satis&durum=acik', 'Vadesi gelen satış faturası yok.')}
      ${acikFaturaKarti('Ödenecek faturalar', o.acik_borclar, '#/faturalar?tur=alis&durum=acik', 'Ödenmemiş alış faturası yok.')}
      <div class="kart">
        <div class="kart-ust"><h2>Son işlemler</h2></div>
        <div class="kart-govde sifir"><div class="liste">${o.son_islemler.length ? o.son_islemler.map(sonIslemSatiri) : bosDurum({ ikon: 'saat', baslik: 'Henüz işlem yok' })}</div></div>
      </div>
    </div>`);

  const aylik = o.aylik.map((a) => ({ etiket: ayAdi(a.ay, true), baslik: ayAdi(a.ay), degerler: [a.toplam_gelir, a.toplam_gider], net: a.net }));
  sutunGrafik($('#aylik-grafik'), aylik, [{ ad: 'Gelir', renk: seriRenk(0) }, { ad: 'Gider', renk: seriRenk(1) }], {
    ekSatirlar: (i) => [{ ad: 'Net', deger: para(aylik[i].net), ayrac: true }],
  });
  ciz($('#aylik-tablo'), aylikTablo(o.aylik));
  $('#tablo-gec').addEventListener('click', (e) => {
    const b = e.currentTarget;
    const tablo = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', tablo);
    b.title = tablo ? 'Grafik olarak göster' : 'Tablo olarak göster';
    ciz(b, ikon(tablo ? 'grafik' : 'tablo'));
    $('#aylik-grafik').classList.toggle('gizli', tablo);
    $('#aylik-tablo').classList.toggle('gizli', !tablo);
  });

  const dagilim = $('#gider-dagilim');
  if (o.gider_dagilimi.length) parcaliCubuk(dagilim, dagilimParcalari(o.gider_dagilimi));
  else ciz(dagilim, bosDurum({ ikon: 'gelirgider', baslik: 'Bu ay gider yok', metin: 'Kira, maaş, yakıt gibi giderleri ekledikçe burada dağılımı görünür.' }));
}

function aylikTablo(aylik) {
  return h`<div class="tablo-kap"><table class="tablo siki"><thead><tr><th>Ay</th><th class="sag">Gelir</th><th class="sag">Gider</th><th class="sag">Net</th></tr></thead>
    <tbody>${aylik.map((a) => h`<tr><td>${ayAdi(a.ay)}</td><td class="sag">${para(a.toplam_gelir)}</td><td class="sag">${para(a.toplam_gider)}</td><td class="sag ${a.net < 0 ? 'negatif' : ''}">${para(a.net)}</td></tr>`)}</tbody></table></div>`;
}

/** Kategoriler: renk kategori sırasına göre (sıralamaya göre değil); 7'den fazlası "Diğer". */
function dagilimParcalari(liste) {
  const buyukten = [...liste].sort((a, b) => b.toplam - a.toplam);
  const ana = buyukten.slice(0, 7);
  const kalan = buyukten.slice(7);
  const renkSira = new Map([...ana].sort((a, b) => a.id - b.id).map((k, i) => [k.id, i]));
  const parcalar = ana.map((k) => ({ ad: k.ad, deger: k.toplam, renk: seriRenk(renkSira.get(k.id)), koyuYazi: renkSira.get(k.id) === 3 }));
  if (kalan.length) parcalar.push({ ad: `Diğer (${kalan.length} kategori)`, deger: kalan.reduce((t, k) => t + k.toplam, 0), renk: 'var(--seri-diger)' });
  return parcalar;
}

function acikFaturaKarti(baslik, liste, href, bosMetin) {
  return h`<div class="kart">
    <div class="kart-ust"><h2>${baslik}</h2><div class="sag"><a href="${href}" style="font-size:13px">Tümü</a></div></div>
    <div class="kart-govde sifir"><div class="liste">${liste.length ? liste.map((f) => h`
      <a class="liste-satir" href="#/faturalar/${f.id}">
        ${avatar(f.cari_ad, f.cari_id)}
        <div class="orta"><div class="bas">${f.cari_ad}</div>
          <div class="alt">${f.no}</div></div>
        <div class="sagda"><div class="tutar">${para(f.kalan)}</div>${f.durum === 'gecikti' ? h`<span class="etiket-hap kirmizi">${ikon('uyari')}${goreceTarih(f.vade)}</span>` : h`<div class="alt soluk" style="font-size:12px">vade ${f.vade ? goreceTarih(f.vade) : 'yok'}</div>`}</div>
      </a>`) : bosDurum({ ikon: 'tamam', baslik: 'Her şey yolunda', metin: bosMetin })}</div></div></div>`;
}

function sonIslemSatiri(o) {
  if (o.kaynak === 'fatura') {
    return h`<a class="liste-satir" href="#/faturalar/${o.id}">
      <span class="rozet-ikon ${o.tur === 'satis' ? '' : 'gri'}">${ikon('fatura')}</span>
      <div class="orta"><div class="bas">${o.baslik}</div><div class="alt">${FATURA_TUR[o.tur]} · ${tarihYaz(o.tarih)}</div></div>
      <div class="sagda tutar">${para(o.tutar)}</div></a>`;
  }
  const t = HAREKET[o.tur];
  const isaret = o.tur === 'tahsilat' || o.tur === 'gelir' ? '+' : o.tur === 'virman' ? '' : '−';
  return h`<button class="liste-satir" type="button" data-hareket-ac="${o.id}">
    <span class="rozet-ikon ${t.renk === 'mavi' ? '' : t.renk}">${ikon(t.ikon)}</span>
    <div class="orta"><div class="bas">${o.baslik}</div><div class="alt">${t.ad} · ${tarihYaz(o.tarih)} · ${o.alt}</div></div>
    <div class="sagda tutar ${isaret === '+' ? 'pozitif' : ''}">${isaret}${para(o.tutar)}</div></button>`;
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-hareket-ac]');
  if (!b) return;
  try {
    const kayit = await api(`hareketler/${b.dataset.hareketAc}`);
    if (await hareketModal({ kayit })) yenile();
  } catch (err) { bildir(err.message, 'hata'); }
});

// ----------------------------------------------------------------- faturalar

async function sayfaFaturalar(_, sorgu) {
  const f = { tur: sorgu.tur || '', durum: sorgu.durum || '', donem: sorgu.donem || 'tumu', ara: sorgu.ara || '' };
  const liste = await api('faturalar');
  sayfaBasi({
    baslik: 'Faturalar',
    alt: 'Satış ve alış faturalarınız, ödeme durumlarıyla',
    eylemler: h`<button class="dugme hayalet" id="csv">${ikon('indir')} CSV</button><a class="dugme" href="#/faturalar/yeni/alis">Alış faturası</a><a class="dugme" href="#/faturalar/yeni/satis">Satış faturası</a>`,
  });
  ciz($('#sayfa'), h`
    <div class="filtreler">
      <div class="sekmeler" id="tur-sekme">${[['', 'Tümü'], ['satis', 'Satış'], ['alis', 'Alış']].map(([k, a]) => h`<button data-k="${k}" class="${f.tur === k ? 'secili' : ''}">${a}</button>`)}</div>
      <div class="sekmeler" id="durum-sekme">${[['', 'Tüm durumlar'], ['acik', 'Açık'], ['gecikti', 'Gecikmiş'], ['odendi', 'Ödendi']].map(([k, a]) => h`<button data-k="${k}" class="${f.durum === k ? 'secili' : ''}">${a}</button>`)}</div>
      ${donemSecici(f.donem)}
      <div class="arama">${ikon('ara')}<input class="girdi" id="ara" placeholder="Cari, fatura no veya açıklama ara" value="${f.ara}"></div>
    </div>
    <div class="kart"><div id="fatura-ozet"></div><div class="tablo-kap" id="fatura-tablo"></div></div>`);

  let gorunen = [];
  const listeCiz = () => {
    const d = donemAraligi(f.donem);
    gorunen = liste.filter((x) => (!f.tur || x.tur === f.tur)
      && (!f.durum || (f.durum === 'acik' ? x.durum !== 'odendi' : x.durum === f.durum))
      && (!d.bas || (x.tarih >= d.bas && x.tarih <= d.bit))
      && eslesir(f.ara, x.cari_ad, x.no, x.aciklama));
    const t = (a) => gorunen.reduce((s, x) => s + x[a], 0);
    ciz($('#fatura-ozet'), gorunen.length ? h`<div class="ozet-serit">
      <div><span>Fatura</span><b>${gorunen.length}</b></div>
      <div><span>Toplam (KDV dahil)</span><b>${para(t('genel_toplam'))}</b></div>
      <div><span>Ödenen</span><b>${para(t('odenen'))}</b></div>
      <div><span>Kalan</span><b>${para(t('kalan'))}</b></div></div>` : '');
    ciz($('#fatura-tablo'), gorunen.length ? h`<table class="tablo"><thead><tr>
        <th>Tarih</th><th>Fatura no</th><th>Cari</th><th>Tür</th><th>Vade</th><th class="sag">Tutar</th><th class="sag">Kalan</th><th>Durum</th></tr></thead>
      <tbody>${gorunen.map((x) => h`<tr class="tiklanir" data-href="#/faturalar/${x.id}">
        <td class="dar">${tarihYaz(x.tarih)}</td>
        <td class="dar"><a href="#/faturalar/${x.id}">${x.no}</a></td>
        <td><div class="cari-ad">${avatar(x.cari_ad, x.cari_id)}<span class="ad">${x.cari_ad}</span></div></td>
        <td class="dar">${faturaTurHap(x.tur)}</td>
        <td class="dar">${x.vade ? tarihYaz(x.vade) : h`<span class="soluk">—</span>`}</td>
        <td class="sag kalin">${para(x.genel_toplam)}</td>
        <td class="sag">${x.kalan ? para(x.kalan) : h`<span class="soluk">—</span>`}</td>
        <td class="dar">${durumHap(x.durum)}</td></tr>`)}</tbody></table>`
      : bosDurum({
        ikon: 'fatura', baslik: liste.length ? 'Bu filtreye uyan fatura yok' : 'Henüz fatura yok',
        metin: liste.length ? 'Filtreleri değiştirmeyi deneyin.' : 'İlk satış ya da alış faturanızı oluşturun.',
        eylem: liste.length ? '' : h`<a class="dugme birincil" href="#/faturalar/yeni/satis">${ikon('arti')} Satış faturası</a>`,
      }));
    history.replaceState(null, '', '#/faturalar' + sorguYap({ tur: f.tur, durum: f.durum, donem: f.donem === 'tumu' ? '' : f.donem }));
  };
  const sekmeBagla = (id, alan_) => $$(`#${id} button`).forEach((b) => b.addEventListener('click', () => {
    f[alan_] = b.dataset.k;
    $$(`#${id} button`).forEach((x) => x.classList.toggle('secili', x === b));
    listeCiz();
  }));
  sekmeBagla('tur-sekme', 'tur');
  sekmeBagla('durum-sekme', 'durum');
  $('#donem').addEventListener('change', (e) => { f.donem = e.target.value; listeCiz(); });
  $('#ara').addEventListener('input', (e) => { f.ara = e.target.value; listeCiz(); });
  $('#csv').addEventListener('click', () => csvIndir(`faturalar-${bugun()}.csv`,
    ['Tarih', 'Fatura no', 'Tür', 'Cari', 'Vade', 'Ara toplam', 'KDV', 'Tevkifat', 'Genel toplam', 'Ödenen', 'Kalan', 'Durum', 'Açıklama'],
    gorunen.map((x) => [tarihYaz(x.tarih), x.no, FATURA_TUR[x.tur], x.cari_ad, x.vade ? tarihYaz(x.vade) : '', csvPara(x.ara_toplam), csvPara(x.kdv_toplam), csvPara(x.tevkif_tutar), csvPara(x.genel_toplam), csvPara(x.odenen), csvPara(x.kalan), DURUMLAR[x.durum].ad, x.aciklama || ''])));
  listeCiz();
}
document.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-href]');
  if (tr && !e.target.closest('a, button')) location.hash = tr.dataset.href;
});

// ------------------------------------------------------------- fatura formu

let aktifKaydet = null;

async function sayfaFaturaFormu([parametre], sorgu, duzenleme = false) {
  await VERI.yukle('cariler', 'urunler', 'hesaplar', 'ayarlar');
  const mevcut = duzenleme ? await api(`faturalar/${parametre}`) : null;
  const tur = mevcut ? mevcut.tur : parametre;
  const satis = tur === 'satis';
  const ayar = VERI.ayarlar;
  const vkdv = Number(ayar.varsayilan_kdv || 20);
  const durum = {
    cari_id: mevcut?.cari_id || sorgu.cari_id || '',
    no: mevcut?.no || (await api(`faturalar/sonraki-no?tur=${tur}`)).no,
    tarih: mevcut?.tarih || bugun(),
    vade: mevcut ? (mevcut.vade || '') : gunEkle(bugun(), Number(ayar.varsayilan_vade_gun || 0)),
    aciklama: mevcut?.aciklama || '',
    tevkifat: mevcut?.tevkifat || 0,
    kalemler: mevcut ? mevcut.kalemler.map((k) => ({ ...k })) : [],
  };
  const bosKalem = () => ({ urun_id: '', aciklama: '', miktar: '', birim: 'adet', birim_fiyat: null, kdv_orani: vkdv });
  if (!durum.kalemler.length) durum.kalemler.push(bosKalem());
  let vadeGun = mevcut ? null : Number(ayar.varsayilan_vade_gun || 0);
  const urunler = VERI.urunler.filter((u) => !u.arsiv || durum.kalemler.some((k) => k.urun_id === u.id));

  sayfaBasi({
    baslik: mevcut ? `${mevcut.no} düzenleniyor` : `Yeni ${FATURA_TUR[tur].toLocaleLowerCase('tr-TR')}`,
    kirinti: h`<a href="#/faturalar">Faturalar</a> /`,
    alt: satis ? 'Müşterinize kestiğiniz fatura. Cari bakiyesi artar.' : 'Tedarikçinizden aldığınız fatura. Borcunuz artar.',
    yeni: false,
    eylemler: h`<a class="dugme hayalet" href="${mevcut ? `#/faturalar/${mevcut.id}` : '#/faturalar'}">Vazgeç</a>`,
  });

  ciz($('#sayfa'), h`<div class="fatura-duzen">
    <div>
      <div class="kart"><div class="kart-govde">
        <div class="form-izgara" style="grid-template-columns:2fr 1fr">
          <div class="alan"><label for="f-cari">${satis ? 'Müşteri' : 'Tedarikçi'}</label>
            <div style="display:flex;gap:8px"><select class="girdi" id="f-cari">${cariSecenekleri(durum.cari_id, { oncelik: satis ? 'musteri' : 'tedarikci' })}</select>
            <button type="button" class="dugme" id="yeni-cari" title="Yeni cari ekle">${ikon('arti')}</button></div></div>
          ${alan('Fatura no', h`<input class="girdi" id="f-no" value="${durum.no}" maxlength="40">`)}
        </div>
        <div class="form-izgara" style="grid-template-columns:1fr 1fr 2fr;margin-top:14px">
          ${alan('Fatura tarihi', h`<input class="girdi" type="date" id="f-tarih" value="${durum.tarih}">`)}
          ${alan('Vade tarihi', h`<input class="girdi" type="date" id="f-vade" value="${durum.vade}">`)}
          <div class="alan"><span class="etiket">Hızlı vade</span><div class="cipler" id="vade-cip">${[0, 15, 30, 45, 60, 90].map((g) => h`<button type="button" class="cip ${vadeGun === g ? 'secili' : ''}" data-gun="${g}">${g ? `${g} gün` : 'Peşin'}</button>`)}</div></div>
        </div>
      </div></div>

      <div class="kart"><div class="kart-ust"><h2>Kalemler</h2><div class="alt">Fiyatlar KDV hariç</div></div>
        <div class="kart-govde"><div class="tablo-kap"><table class="kalemler" style="min-width:640px"><thead><tr>
          <th>Ürün / açıklama</th><th style="width:104px">Miktar</th><th style="width:88px">Birim</th><th style="width:132px">Birim fiyat</th><th style="width:78px">KDV</th><th style="width:118px" class="sag">Tutar</th><th style="width:36px"></th></tr></thead>
          <tbody id="kalem-govde"></tbody></table></div>
          <button type="button" class="dugme kalem-ekle" id="kalem-ekle">${ikon('arti')} Kalem ekle</button>
          <datalist id="birim-liste">${BIRIMLER.map((b) => h`<option value="${b}">`)}</datalist>
        </div></div>

      <div class="kart"><div class="kart-govde">
        ${alan('Açıklama / not', h`<textarea class="girdi" id="f-aciklama" rows="2" maxlength="1000" placeholder="Faturada görünecek not (isteğe bağlı)">${durum.aciklama}</textarea>`)}
      </div></div>
    </div>

    <div class="yapiskan">
      <div class="kart"><div class="kart-ust"><h2>Toplam</h2></div><div class="kart-govde">
        <div class="toplamlar" id="toplamlar"></div>
        <div class="alan" style="margin-top:16px"><label for="f-tevkifat">KDV tevkifatı</label>
          <select class="girdi" id="f-tevkifat">${TEVKIFATLAR.map((t) => h`<option value="${t}" ${t === durum.tevkifat ? ham('selected') : ''}>${t ? `${t}/10` : 'Yok'}</option>`)}</select>
          <span class="yardim">Yalnızca KDV'li faturalarda geçerlidir. KDV'den istisna hurda teslimlerinde "Yok" kalır; emin değilseniz mali müşavirinize danışın.</span></div>
        ${mevcut ? '' : h`<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--cizgi)">
          <label class="onay-kutu"><input type="checkbox" id="f-odendi"> ${satis ? 'Tutar tahsil edildi' : 'Tutar ödendi'}</label>
          <div class="alan gizli" id="odeme-hesap" style="margin-top:10px"><label for="f-hesap">${satis ? 'Paranın girdiği hesap' : 'Paranın çıktığı hesap'}</label>
            <select class="girdi" id="f-hesap">${hesapSecenekleri(VERI.hesaplar.find((x) => !x.arsiv)?.id)}</select></div></div>`}
        <div class="form-hata gizli" id="f-hata" style="margin:16px 0 0"></div>
        <button type="button" class="dugme birincil" id="kaydet" style="width:100%;margin-top:16px;height:42px">${ikon('tamam')} ${mevcut ? 'Değişiklikleri kaydet' : 'Faturayı kaydet'}</button>
        <div style="text-align:center;margin-top:8px;font-size:12px;color:var(--metin-3)"><span class="tus">Ctrl</span> + <span class="tus">Enter</span> ile kaydet</div>
      </div></div>
    </div></div>`);

  const govde = $('#kalem-govde');
  const kalemSatiri = (k, i) => h`<tr data-i="${i}">
    <td><select class="girdi" data-alan="urun_id" aria-label="Ürün"><option value="">Serbest kalem (ürün yok)</option>${urunler.map((u) => h`<option value="${u.id}" ${u.id === Number(k.urun_id) ? ham('selected') : ''}>${u.ad}</option>`)}</select>
      <input class="girdi kalem-aciklama" data-alan="aciklama" value="${k.aciklama}" maxlength="300" placeholder="Açıklama" aria-label="Açıklama"></td>
    <td><input class="girdi sag" data-alan="miktar" data-miktar inputmode="decimal" value="${k.miktar === '' ? '' : miktarYaz(k.miktar)}" placeholder="0"></td>
    <td><input class="girdi" data-alan="birim" value="${k.birim}" list="birim-liste" maxlength="20"></td>
    <td><div class="para-girdi"><input class="girdi" data-alan="birim_fiyat" inputmode="decimal" value="${k.birim_fiyat == null ? '' : paraSade(k.birim_fiyat)}" placeholder="0,00"></div></td>
    <td><select class="girdi" data-alan="kdv_orani">${KDV_ORANLARI.map((o) => h`<option value="${o}" ${o === Number(k.kdv_orani) ? ham('selected') : ''}>%${o}</option>`)}</select></td>
    <td class="tutar-hucre" data-tutar>—</td>
    <td><button type="button" class="ikon-dugme tehlikeli" data-kaldir title="Kalemi kaldır" aria-label="Kalemi kaldır">${ikon('cop')}</button></td></tr>`;

  const hesapla = () => {
    let ara = 0;
    let kdv = 0;
    const oranlar = {};
    durum.kalemler.forEach((k, i) => {
      const m = typeof k.miktar === 'number' ? k.miktar : NaN;
      const hucre = $(`tr[data-i="${i}"] [data-tutar]`, govde);
      if (Number.isFinite(m) && k.birim_fiyat != null && !Number.isNaN(k.birim_fiyat)) {
        const r = kalemHesapla(m, k.birim_fiyat, Number(k.kdv_orani));
        ara += r.tutar;
        kdv += r.kdv;
        oranlar[k.kdv_orani] = (oranlar[k.kdv_orani] || 0) + r.kdv;
        if (hucre) hucre.textContent = para(r.tutar);
      } else if (hucre) hucre.textContent = '—';
    });
    const tevkif = yuvarla(kdv * durum.tevkifat / 10);
    ciz($('#toplamlar'), h`
      <div class="satir"><span>Ara toplam</span><b>${para(ara)}</b></div>
      ${Object.entries(oranlar).filter(([o]) => Number(o) > 0).map(([o, t]) => h`<div class="satir"><span>KDV %${o}</span><b>${para(t)}</b></div>`)}
      ${'0' in oranlar ? h`<div class="satir"><span>KDV %0 (istisna)</span><b>${para(0)}</b></div>` : ''}
      ${durum.tevkifat ? h`<div class="satir"><span>Tevkif edilen KDV (${durum.tevkifat}/10)</span><b>−${para(tevkif)}</b></div>` : ''}
      <div class="satir genel"><span>${durum.tevkifat ? 'Ödenecek tutar' : 'Genel toplam'}</span><b>${para(ara + kdv - tevkif)}</b></div>`);
  };
  const tabloCiz = () => {
    ciz(govde, durum.kalemler.map(kalemSatiri));
    hesapla();
  };
  govde.addEventListener('input', (e) => {
    const tr = e.target.closest('tr[data-i]');
    const alanAdi = e.target.dataset.alan;
    if (!tr || !alanAdi) return;
    const k = durum.kalemler[Number(tr.dataset.i)];
    const v = e.target.value;
    if (alanAdi === 'miktar') k.miktar = v.trim() ? sayiOku(v) : '';
    else if (alanAdi === 'birim_fiyat') k.birim_fiyat = paraOku(v);
    else k[alanAdi] = v;
    hesapla();
  });
  govde.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]');
    if (!tr) return;
    const i = Number(tr.dataset.i);
    const k = durum.kalemler[i];
    if (e.target.dataset.alan === 'kdv_orani') { k.kdv_orani = Number(e.target.value); hesapla(); }
    if (e.target.dataset.alan === 'urun_id') {
      const onceki = urunler.find((u) => u.id === Number(k.urun_id));
      k.urun_id = e.target.value;
      const u = urunler.find((x) => x.id === Number(e.target.value));
      if (u) {
        if (!k.aciklama || (onceki && k.aciklama === onceki.ad)) k.aciklama = u.ad;
        k.birim = u.birim;
        k.kdv_orani = u.kdv_orani;
        const fiyat = satis ? (u.satis_fiyat || u.son_satis) : (u.alis_fiyat || u.son_alis);
        if (fiyat) k.birim_fiyat = fiyat;
      }
      tr.outerHTML = kalemSatiri(k, i).s;
      hesapla();
      $(`tr[data-i="${i}"] [data-alan=miktar]`, govde)?.focus();
    }
  });
  govde.addEventListener('click', (e) => {
    const b = e.target.closest('[data-kaldir]');
    if (!b) return;
    durum.kalemler.splice(Number(b.closest('tr').dataset.i), 1);
    if (!durum.kalemler.length) durum.kalemler.push(bosKalem());
    tabloCiz();
  });
  $('#kalem-ekle').addEventListener('click', () => {
    durum.kalemler.push(bosKalem());
    tabloCiz();
    $(`tr[data-i="${durum.kalemler.length - 1}"] select`, govde).focus();
  });
  $('#f-tevkifat').addEventListener('change', (e) => { durum.tevkifat = Number(e.target.value); hesapla(); });
  const vadeGuncelle = () => {
    if (vadeGun != null && $('#f-tarih').value) $('#f-vade').value = gunEkle($('#f-tarih').value, vadeGun);
    $$('#vade-cip .cip').forEach((c) => c.classList.toggle('secili', Number(c.dataset.gun) === vadeGun));
  };
  $$('#vade-cip .cip').forEach((c) => c.addEventListener('click', () => { vadeGun = Number(c.dataset.gun); vadeGuncelle(); }));
  $('#f-tarih').addEventListener('change', vadeGuncelle);
  $('#f-vade').addEventListener('input', () => { vadeGun = null; vadeGuncelle(); });
  $('#f-odendi')?.addEventListener('change', (e) => $('#odeme-hesap').classList.toggle('gizli', !e.target.checked));
  $('#yeni-cari').addEventListener('click', async () => {
    const c = await cariModal(null, { tur: satis ? 'musteri' : 'tedarikci' });
    if (!c) return;
    await VERI.yukle('cariler');
    ciz($('#f-cari'), cariSecenekleri(c.id, { oncelik: satis ? 'musteri' : 'tedarikci' }));
  });

  const kaydet = async () => {
    const hata = $('#f-hata');
    hata.classList.add('gizli');
    const dugme = $('#kaydet');
    try {
      const kalemler = [];
      durum.kalemler.forEach((k, i) => {
        const bos = !k.urun_id && !k.aciklama.trim() && k.miktar === '' && k.birim_fiyat == null;
        if (bos) return;
        const n = i + 1;
        if (!k.urun_id && !k.aciklama.trim()) throw new Error(`${n}. kalem: ürün seçin ya da açıklama yazın.`);
        if (typeof k.miktar !== 'number' || Number.isNaN(k.miktar) || k.miktar <= 0) throw new Error(`${n}. kalem: miktar girin.`);
        if (k.birim_fiyat == null || Number.isNaN(k.birim_fiyat) || k.birim_fiyat < 0) throw new Error(`${n}. kalem: geçerli bir birim fiyat girin.`);
        kalemler.push({ urun_id: k.urun_id || null, aciklama: k.aciklama, miktar: k.miktar, birim: k.birim, birim_fiyat: k.birim_fiyat, kdv_orani: Number(k.kdv_orani) });
      });
      if (!$('#f-cari').value) throw new Error(`${satis ? 'Müşteri' : 'Tedarikçi'} seçin.`);
      if (!kalemler.length) throw new Error('En az bir kalem ekleyin.');
      const govde_ = {
        tur, cari_id: $('#f-cari').value, no: $('#f-no').value, tarih: $('#f-tarih').value,
        vade: $('#f-vade').value, aciklama: $('#f-aciklama').value, tevkifat: durum.tevkifat, kalemler,
      };
      if ($('#f-odendi')?.checked) govde_.odeme = { hesap_id: $('#f-hesap').value };
      dugme.disabled = true;
      const sonuc = mevcut
        ? await api(`faturalar/${mevcut.id}`, { yontem: 'PUT', govde: govde_ })
        : await api('faturalar', { yontem: 'POST', govde: govde_ });
      bildir(mevcut ? 'Fatura güncellendi.' : 'Fatura kaydedildi.');
      aktifKaydet = null;
      location.hash = `#/faturalar/${sonuc.id}`;
    } catch (err) {
      ciz(hata, h`${ikon('uyari')}<span>${err.message}</span>`);
      hata.classList.remove('gizli');
    } finally {
      dugme.disabled = false;
    }
  };
  $('#kaydet').addEventListener('click', kaydet);
  aktifKaydet = kaydet;
  tabloCiz();
  if (!durum.cari_id) $('#f-cari').focus();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && aktifKaydet && !$('#modal-kok').children.length) {
    e.preventDefault();
    aktifKaydet();
  }
});

// ------------------------------------------------------------- fatura görünümü

async function sayfaFaturaGoster([id]) {
  const [f, ayar] = await Promise.all([api(`faturalar/${id}`), api('ayarlar')]);
  const satis = f.tur === 'satis';
  const c = f.cari;
  sayfaBasi({
    baslik: h`${f.no} ${durumHap(f.durum)}`, belge: f.no,
    kirinti: h`<a href="#/faturalar">Faturalar</a> / ${FATURA_TUR[f.tur]}`,
    alt: h`<a href="#/cariler/${c.id}">${c.ad}</a> · ${tarihUzun(f.tarih)}`,
    eylemler: h`
      <button class="dugme hayalet tehlikeli" id="sil">${ikon('cop')} Sil</button>
      <button class="dugme" id="yazdir">${ikon('yazici')} Yazdır</button>
      <a class="dugme" href="#/faturalar/${f.id}/duzenle">${ikon('kalem')} Düzenle</a>
      ${f.kalan > 0 ? h`<button class="dugme birincil" id="odeme">${ikon(satis ? 'giris' : 'cikis')} ${satis ? 'Tahsilat ekle' : 'Ödeme ekle'}</button>` : ''}`,
    yeni: false,
  });
  const oran = f.genel_toplam ? Math.min(1, f.odenen / f.genel_toplam) : 0;
  const kdvOranlari = {};
  f.kalemler.forEach((k) => { if (k.kdv_orani) kdvOranlari[k.kdv_orani] = (kdvOranlari[k.kdv_orani] || 0) + k.kdv_tutar; });
  const istisnaVar = f.kalemler.some((k) => !k.kdv_orani);
  ciz($('#sayfa'), h`<div class="izgara s-2-1">
    <div class="kart belge-kart"><div class="belge" id="belge">
      <div class="belge-ust">
        <div class="belge-firma">
          ${satis ? h`<h2>${ayar.firma_adi || 'Firma adınız'}</h2>
            ${ayar.firma_adres ? h`<div>${ayar.firma_adres}</div>` : ''}
            ${ayar.firma_vergi_dairesi || ayar.firma_vergi_no ? h`<div>${ayar.firma_vergi_dairesi} ${ayar.firma_vergi_no ? `VKN: ${ayar.firma_vergi_no}` : ''}</div>` : ''}
            ${ayar.firma_telefon || ayar.firma_eposta ? h`<div>${[ayar.firma_telefon, ayar.firma_eposta].filter(Boolean).join(' · ')}</div>` : ''}`
          : h`<h2>${c.ad}</h2>${c.adres ? h`<div>${c.adres}</div>` : ''}${c.vergi_no ? h`<div>${c.vergi_dairesi || ''} VKN/TCKN: ${c.vergi_no}</div>` : ''}`}
        </div>
        <div class="belge-baslik"><div class="tur">${FATURA_TUR[f.tur]}</div><div class="no">${f.no}</div>
          <dl><dt>Tarih</dt><dd>${tarihYaz(f.tarih)}</dd><dt>Vade</dt><dd>${tarihYaz(f.vade)}</dd></dl></div>
      </div>
      <div class="belge-cari"><div class="k">${satis ? 'Sayın' : 'Alıcı'}</div>
        ${satis ? h`<b>${c.ad}</b>${c.adres ? h`<div>${c.adres}</div>` : ''}${c.vergi_no ? h`<div>${c.vergi_dairesi || ''} VKN/TCKN: ${c.vergi_no}</div>` : ''}`
          : h`<b>${ayar.firma_adi || 'Firmanız'}</b>${ayar.firma_adres ? h`<div>${ayar.firma_adres}</div>` : ''}`}
      </div>
      <div class="tablo-kap"><table class="tablo"><thead><tr><th>#</th><th>Açıklama</th><th class="sag">Miktar</th><th class="sag">Birim fiyat</th><th class="sag">KDV</th><th class="sag">Tutar</th></tr></thead>
        <tbody>${f.kalemler.map((k, i) => h`<tr><td class="dar soluk">${i + 1}</td><td>${k.aciklama}</td><td class="sag">${miktarYaz(k.miktar)} ${k.birim}</td><td class="sag">${para(k.birim_fiyat)}</td><td class="sag">%${k.kdv_orani}</td><td class="sag kalin">${para(k.tutar)}</td></tr>`)}</tbody></table></div>
      <div class="belge-alt">
        <div class="belge-not">${istisnaVar && ayar.istisna_notu ? h`<div style="margin-bottom:10px"><b>${ayar.istisna_notu}</b></div>` : ''}${f.aciklama ? h`<div style="margin-bottom:10px">${f.aciklama}</div>` : ''}${satis && ayar.fatura_notu ? h`<div style="margin-bottom:10px">${ayar.fatura_notu}</div>` : ''}${satis && ayar.firma_iban ? h`<div><b>IBAN:</b> ${ayar.firma_iban}</div>` : ''}</div>
        <div class="belge-toplam toplamlar">
          <div class="satir"><span>Ara toplam</span><b>${para(f.ara_toplam)}</b></div>
          ${Object.entries(kdvOranlari).map(([o, t]) => h`<div class="satir"><span>KDV %${o}</span><b>${para(t)}</b></div>`)}
          ${istisnaVar ? h`<div class="satir"><span>KDV %0 (istisna)</span><b>${para(0)}</b></div>` : ''}
          ${f.tevkifat ? h`<div class="satir"><span>KDV tevkifatı (${f.tevkifat}/10)</span><b>−${para(f.tevkif_tutar)}</b></div>` : ''}
          <div class="satir genel"><span>${f.tevkifat ? 'Ödenecek tutar' : 'Genel toplam'}</span><b>${para(f.genel_toplam)}</b></div>
        </div>
      </div>
    </div></div>

    <div class="izgara" style="align-content:start">
      <div class="kart"><div class="kart-ust"><h2>Ödeme durumu</h2><div class="sag">${durumHap(f.durum)}</div></div>
        <div class="kart-govde">
          <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">
            <span class="soluk">${satis ? 'Tahsil edilen' : 'Ödenen'}</span><b>${para(f.odenen)} <span class="soluk" style="font-weight:400">/ ${para(f.genel_toplam)}</span></b></div>
          <div class="ilerleme ${oran >= 1 ? 'tamam' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(oran * 100)}" aria-label="Ödenen oran"><div style="width:${(oran * 100).toFixed(1)}%"></div></div>
          <div style="display:flex;justify-content:space-between;margin-top:14px"><span class="soluk">Kalan</span><b style="font-size:18px">${para(f.kalan)}</b></div>
          ${f.vade && f.kalan > 0 ? h`<div class="soluk" style="font-size:12.5px;margin-top:4px;text-align:right">Vade ${goreceTarih(f.vade)}</div>` : ''}
        </div>
        <div class="liste" style="border-top:1px solid var(--cizgi)">${f.odemeler.length ? f.odemeler.map((o) => h`
          <button class="liste-satir" type="button" data-hareket-ac="${o.id}">
            <span class="rozet-ikon ${satis ? 'yesil' : 'kirmizi'}">${ikon(satis ? 'giris' : 'cikis')}</span>
            <div class="orta"><div class="bas">${tarihYaz(o.tarih)}</div><div class="alt">${o.hesap_ad}${o.aciklama ? ' · ' + o.aciklama : ''}</div></div>
            <div class="sagda tutar">${para(o.tutar)}</div></button>`)
          : h`<div class="kart-alt" style="border:0">Henüz ${satis ? 'tahsilat' : 'ödeme'} yok.</div>`}</div>
      </div>
      <div class="kart"><div class="kart-govde" style="display:flex;gap:12px;align-items:center">
        ${avatar(c.ad, c.id)}<div style="min-width:0;flex:1"><a href="#/cariler/${c.id}" style="font-weight:600">${c.ad}</a>
        <div class="soluk" style="font-size:12.5px">${[CARI_TUR[c.tur], c.telefon].filter(Boolean).join(' · ')}</div></div>
        <a class="dugme kucuk" href="#/cariler/${c.id}">Ekstre</a></div></div>
    </div></div>`);

  $('#yazdir').addEventListener('click', () => yazdir('', $('#belge')));
  $('#odeme')?.addEventListener('click', async () => {
    if (await hareketModal({ tur: satis ? 'tahsilat' : 'odeme', varsayilan: { cari_id: f.cari_id, fatura_id: f.id, tutar: f.kalan } })) yenile();
  });
  $('#sil').addEventListener('click', async () => {
    let odemelerle = false;
    const tamam = await modalAc({
      baslik: 'Fatura silinsin mi?', genislik: 'dar', kaydetEtiketi: 'Faturayı sil', tehlikeli: true,
      govde: h`<p style="margin:0 0 12px;color:var(--metin-2)">${f.no} numaralı fatura kalıcı olarak silinecek.</p>
        ${f.odemeler.length ? h`<div class="alan"><label class="onay-kutu"><input type="radio" name="secim" value="tek" checked> Yalnızca faturayı sil<br></label>
          <span class="yardim" style="margin:-4px 0 6px 25px">${f.odemeler.length} ${satis ? 'tahsilat' : 'ödeme'} kaydı cari hesapta faturasız olarak kalır.</span>
          <label class="onay-kutu"><input type="radio" name="secim" value="hepsi"> Bağlı ${satis ? 'tahsilatları' : 'ödemeleri'} de sil</label></div>` : ''}`,
      kaydet: async (v) => { odemelerle = v.secim === 'hepsi'; return true; },
    });
    if (!tamam) return;
    try {
      await api(`faturalar/${f.id}${odemelerle ? '?odemelerle=1' : ''}`, { yontem: 'DELETE' });
      bildir('Fatura silindi.');
      location.hash = '#/faturalar';
    } catch (err) { bildir(err.message, 'hata'); }
  });
}

// ------------------------------------------------------------------- cariler

async function sayfaCariler(_, sorgu) {
  const liste = await api('cariler');
  const f = { tur: sorgu.tur || '', ara: '', arsiv: false, sirala: sorgu.sirala || 'ad' };
  const aktif = liste.filter((c) => !c.arsiv);
  const alacak = aktif.reduce((t, c) => t + Math.max(c.bakiye, 0), 0);
  const borc = aktif.reduce((t, c) => t + Math.max(-c.bakiye, 0), 0);
  sayfaBasi({
    baslik: 'Cariler', alt: 'Müşteri ve tedarikçi hesapları, güncel bakiyeleriyle',
    eylemler: h`<button class="dugme hayalet" id="csv">${ikon('indir')} CSV</button><button class="dugme" id="yeni">${ikon('arti')} Yeni cari</button>`,
  });
  ciz($('#sayfa'), h`
    <div class="izgara s3">
      <div class="kart gosterge"><span class="etiket">${ikon('giris')}Toplam alacak</span><span class="deger">${para(alacak)}</span><span class="not">${aktif.filter((c) => c.bakiye > 0).length} cari size borçlu</span></div>
      <div class="kart gosterge"><span class="etiket">${ikon('cikis')}Toplam borç</span><span class="deger">${para(borc)}</span><span class="not">${aktif.filter((c) => c.bakiye < 0).length} cariye borçlusunuz</span></div>
      <div class="kart gosterge"><span class="etiket">${ikon('cari')}Aktif cari</span><span class="deger">${aktif.length}</span><span class="not">${aktif.filter((c) => c.tur !== 'tedarikci').length} müşteri · ${aktif.filter((c) => c.tur !== 'musteri').length} tedarikçi</span></div>
    </div>
    <div class="filtreler" style="margin-top:16px">
      <div class="sekmeler" id="tur-sekme">${[['', 'Tümü'], ['musteri', 'Müşteriler'], ['tedarikci', 'Tedarikçiler']].map(([k, a]) => h`<button data-k="${k}" class="${f.tur === k ? 'secili' : ''}">${a}</button>`)}</div>
      <select class="girdi" id="sirala" aria-label="Sıralama">${secenekler([{ deger: 'ad', ad: 'Ada göre' }, { deger: 'bakiye', ad: 'En çok alacak' }, { deger: 'borc', ad: 'En çok borç' }, { deger: 'son', ad: 'Son işleme göre' }], f.sirala)}</select>
      <div class="arama">${ikon('ara')}<input class="girdi" id="ara" placeholder="Ad, yetkili, telefon veya vergi no ara"></div>
      <label class="onay-kutu" style="font-size:13px;color:var(--metin-2)"><input type="checkbox" id="arsiv"> Arşivdekileri göster</label>
    </div>
    <div class="kart"><div class="tablo-kap" id="cari-tablo"></div></div>`);

  let gorunen = [];
  const ciz_ = () => {
    gorunen = liste.filter((c) => (f.arsiv || !c.arsiv)
      && (!f.tur || c.tur === f.tur || c.tur === 'her_ikisi')
      && eslesir(f.ara, c.ad, c.yetkili, c.telefon, c.vergi_no, c.eposta));
    const sira = {
      ad: (a, b) => a.ad.localeCompare(b.ad, 'tr'),
      bakiye: (a, b) => b.bakiye - a.bakiye,
      borc: (a, b) => a.bakiye - b.bakiye,
      son: (a, b) => (b.son_islem || '').localeCompare(a.son_islem || ''),
    }[f.sirala];
    gorunen.sort(sira);
    ciz($('#cari-tablo'), gorunen.length ? h`<table class="tablo"><thead><tr><th>Cari</th><th>Tür</th><th>Telefon</th><th>Son işlem</th><th class="sag">Bakiye</th></tr></thead>
      <tbody>${gorunen.map((c) => h`<tr class="tiklanir" data-href="#/cariler/${c.id}">
        <td><div class="cari-ad">${avatar(c.ad, c.id)}<div style="min-width:0"><div class="ad">${c.ad}${c.arsiv ? h` <span class="etiket-hap yalin">Arşiv</span>` : ''}</div>${c.yetkili ? h`<div class="ikincil">${c.yetkili}</div>` : ''}</div></div></td>
        <td class="dar">${CARI_TUR[c.tur]}</td>
        <td class="dar">${c.telefon || h`<span class="soluk">—</span>`}</td>
        <td class="dar">${c.son_islem ? tarihYaz(c.son_islem) : h`<span class="soluk">—</span>`}</td>
        <td class="sag bakiye-sutun">${bakiyeHucre(c.bakiye)}</td></tr>`)}</tbody></table>`
      : bosDurum({
        ikon: 'cari', baslik: liste.length ? 'Aramaya uyan cari yok' : 'Henüz cari yok',
        metin: liste.length ? '' : 'Müşteri ve tedarikçilerinizi ekleyerek başlayın.',
        eylem: liste.length ? '' : h`<button class="dugme birincil" data-yeni-cari-bos>${ikon('arti')} Yeni cari</button>`,
      }));
  };
  $$('#tur-sekme button').forEach((b) => b.addEventListener('click', () => {
    f.tur = b.dataset.k;
    $$('#tur-sekme button').forEach((x) => x.classList.toggle('secili', x === b));
    ciz_();
  }));
  $('#sirala').addEventListener('change', (e) => { f.sirala = e.target.value; ciz_(); });
  $('#ara').addEventListener('input', (e) => { f.ara = e.target.value; ciz_(); });
  $('#arsiv').addEventListener('change', (e) => { f.arsiv = e.target.checked; ciz_(); });
  const yeni = async () => { const c = await cariModal(); if (c) location.hash = `#/cariler/${c.id}`; };
  $('#yeni').addEventListener('click', yeni);
  $('#sayfa').addEventListener('click', (e) => { if (e.target.closest('[data-yeni-cari-bos]')) yeni(); });
  $('#csv').addEventListener('click', () => csvIndir(`cariler-${bugun()}.csv`,
    ['Cari', 'Tür', 'Yetkili', 'Telefon', 'E-posta', 'Vergi dairesi', 'Vergi no', 'Bakiye', 'Durum'],
    gorunen.map((c) => [c.ad, CARI_TUR[c.tur], c.yetkili || '', c.telefon || '', c.eposta || '', c.vergi_dairesi || '', c.vergi_no || '', csvPara(c.bakiye), c.bakiye > 0 ? 'Alacak' : c.bakiye < 0 ? 'Borç' : ''])));
  ciz_();
}

async function sayfaCari([id]) {
  const [e, acik] = await Promise.all([api(`cariler/${id}/ekstre`), api(`faturalar?cari_id=${id}&durum=acik`)]);
  const c = e.cari;
  const varsayilan = JSON.stringify({ cari_id: c.id });
  sayfaBasi({
    baslik: h`${c.ad}${c.arsiv ? h` <span class="etiket-hap">Arşiv</span>` : ''}`, belge: c.ad,
    kirinti: h`<a href="#/cariler">Cariler</a> / ${CARI_TUR[c.tur]}`,
    eylemler: h`
      <button class="dugme hayalet" id="duzenle">${ikon('kalem')} Düzenle</button>
      <div class="acilir" data-varsayilan="${varsayilan}">
        <button class="dugme birincil" type="button" data-ac>${ikon('arti')} İşlem ekle ${ikon('asagi')}</button>
        <div class="acilir-menu" role="menu">
          <a href="#/faturalar/yeni/satis?cari_id=${c.id}">${ikon('fatura')} Satış faturası</a>
          <a href="#/faturalar/yeni/alis?cari_id=${c.id}">${ikon('fatura')} Alış faturası</a><hr>
          <button type="button" data-hareket="tahsilat">${ikon('giris')} Tahsilat al</button>
          <button type="button" data-hareket="odeme">${ikon('cikis')} Ödeme yap</button>
        </div></div>`,
    yeni: false,
  });
  const b = e.bakiye;
  const bilgi = [
    ['kisi', 'Yetkili', c.yetkili], ['telefon', 'Telefon', c.telefon], ['eposta', 'E-posta', c.eposta],
    ['bina', 'Vergi', [c.vergi_dairesi, c.vergi_no].filter(Boolean).join(' · ')], ['konum', 'Adres', c.adres], ['not', 'Notlar', c.notlar],
  ].filter((x) => x[2]);
  ciz($('#sayfa'), h`
    <div class="izgara s-1-2">
      <div class="kart kahraman">
        <span class="etiket">Güncel bakiye</span>
        <div class="buyuk" style="font-size:36px">${para(Math.abs(b))}</div>
        <span>${b > 0 ? h`<span class="etiket-hap mavi">${ikon('giris')}Cari size borçlu</span>` : b < 0 ? h`<span class="etiket-hap sari">${ikon('cikis')}Siz cariye borçlusunuz</span>` : h`<span class="etiket-hap yesil">${ikon('tamam')}Hesap kapalı</span>`}</span>
        ${bilgi.length ? h`<dl class="bilgi" style="margin-top:20px;padding-top:16px;border-top:1px solid var(--cizgi)">${bilgi.map(([ik, ad, v]) => h`<dt>${ikon(ik)}${ad}</dt><dd>${v}</dd>`)}</dl>` : h`<p class="soluk" style="margin:18px 0 0;font-size:13px">İletişim bilgisi eklenmemiş. <a href="#" id="bilgi-ekle">Ekle</a></p>`}
      </div>
      <div class="kart">
        <div class="kart-ust"><h2>Açık faturalar</h2><div class="alt">${acik.length ? `${acik.length} fatura · ${para(acik.reduce((t, f) => t + f.kalan, 0))}` : ''}</div></div>
        <div class="kart-govde sifir">${acik.length ? h`<div class="tablo-kap"><table class="tablo siki"><thead><tr><th>Fatura</th><th>Tarih</th><th>Vade</th><th class="sag">Tutar</th><th class="sag">Kalan</th><th>Durum</th></tr></thead><tbody>${acik.map((f) => h`
          <tr class="tiklanir" data-href="#/faturalar/${f.id}"><td class="tek-satir">${faturaTurHap(f.tur)} <a href="#/faturalar/${f.id}">${f.no}</a></td><td class="dar">${tarihYaz(f.tarih)}</td><td class="dar">${tarihYaz(f.vade)}</td><td class="sag">${para(f.genel_toplam)}</td><td class="sag kalin">${para(f.kalan)}</td><td class="dar">${durumHap(f.durum)}</td></tr>`)}</tbody></table></div>`
          : bosDurum({ ikon: 'tamam', baslik: 'Açık fatura yok', metin: 'Bu carinin ödenmemiş faturası bulunmuyor.' })}</div>
      </div>
    </div>
    <div class="kart" id="ekstre-kart">
      <div class="kart-ust"><div><h2>Hesap ekstresi</h2><div class="alt">B: cari borçlu (alacağınız) · A: cari alacaklı (borcunuz)</div></div>
        <div class="sag yazdirma-yok"><button class="dugme kucuk hayalet" id="csv">${ikon('indir')} CSV</button><button class="dugme kucuk" id="yazdir">${ikon('yazici')} Yazdır</button></div></div>
      <div class="kart-govde sifir"><div class="tablo-kap" id="ekstre">${e.satirlar.length ? h`<table class="tablo"><thead><tr><th>Tarih</th><th>İşlem</th><th>Belge</th><th>Açıklama</th><th class="sag">Borç</th><th class="sag">Alacak</th><th class="sag">Bakiye</th></tr></thead>
        <tbody>${e.satirlar.map((s) => h`<tr class="${s.kaynak === 'acilis' ? '' : 'tiklanir'}" ${s.kaynak === 'fatura' ? ham(`data-href="#/faturalar/${s.id}"`) : s.kaynak === 'hareket' ? ham(`data-hareket-ac="${s.id}"`) : ''}>
          <td class="dar">${s.tarih ? tarihYaz(s.tarih) : '—'}</td>
          <td class="dar">${s.tur === 'satis_faturasi' ? 'Satış faturası' : s.tur === 'alis_faturasi' ? 'Alış faturası' : s.tur === 'acilis' ? 'Açılış' : HAREKET[s.tur].ad}</td>
          <td class="dar">${s.belge || h`<span class="soluk">—</span>`}</td>
          <td>${s.aciklama}</td>
          <td class="sag">${s.borc ? para(s.borc) : ''}</td>
          <td class="sag">${s.alacak ? para(s.alacak) : ''}</td>
          <td class="sag bakiye-sutun">${bakiyeBA(s.bakiye)}</td></tr>`)}</tbody>
        <tfoot><tr><td colspan="4">Toplam</td><td class="sag">${para(e.toplam_borc)}</td><td class="sag">${para(e.toplam_alacak)}</td><td class="sag">${bakiyeBA(e.bakiye)}</td></tr></tfoot></table>`
        : bosDurum({ ikon: 'not', baslik: 'Hareket yok', metin: 'Bu cariye ait fatura veya ödeme kaydı yok.' })}</div></div>
    </div>`);

  const duzenle = async () => { if (await cariModal(c)) yenile(); };
  $('#duzenle').addEventListener('click', duzenle);
  $('#bilgi-ekle')?.addEventListener('click', (ev) => { ev.preventDefault(); duzenle(); });
  $('#yazdir').addEventListener('click', () => {
    const kopya = document.createElement('div');
    const ust = document.createElement('p');
    ust.textContent = `${tarihUzun(bugun())} itibarıyla hesap ekstresi`;
    kopya.append(ust, $('#ekstre').cloneNode(true));
    yazdir(c.ad, kopya);
  });
  $('#csv').addEventListener('click', () => csvIndir(`ekstre-${sadelestir(c.ad).replace(/ /g, '-')}-${bugun()}.csv`,
    ['Tarih', 'İşlem', 'Belge', 'Açıklama', 'Borç', 'Alacak', 'Bakiye', 'B/A'],
    e.satirlar.map((s) => [s.tarih ? tarihYaz(s.tarih) : '', s.tur, s.belge, s.aciklama, csvPara(s.borc), csvPara(s.alacak), csvPara(Math.abs(s.bakiye)), s.bakiye > 0 ? 'B' : s.bakiye < 0 ? 'A' : ''])));
}

// ------------------------------------------------------------ kasa ve banka

async function sayfaKasa([id], sorgu) {
  await VERI.yukle('hesaplar');
  const hesaplar = VERI.hesaplar.filter((x) => !x.arsiv || x.id === Number(id));
  const secili = id ? Number(id) : null;
  const f = { donem: sorgu.donem || 'son-90', tur: '', ara: '' };
  sayfaBasi({
    baslik: 'Kasa ve banka', alt: 'Nakit ve banka hesaplarınızın bakiyeleri ve hareketleri',
    eylemler: h`<button class="dugme" id="yeni-hesap">${ikon('arti')} Yeni hesap</button>`,
  });
  const toplam = hesaplar.filter((x) => !x.arsiv).reduce((t, x) => t + x.bakiye, 0);
  const seciliHesap = hesaplar.find((x) => x.id === secili);
  ciz($('#sayfa'), h`
    <div class="hesap-kartlari">
      <a class="kart hesap-kart ${secili ? '' : 'secili'}" href="#/kasa" style="color:inherit;text-decoration:none">
        <div class="ust-satir"><span class="rozet-ikon">${ikon('cuzdan')}</span><div><div class="ad">Tüm hesaplar</div><div class="alt">${hesaplar.length} hesap</div></div></div>
        <div class="bakiye ${toplam < 0 ? 'negatif' : ''}">${para(toplam)}</div></a>
      ${hesaplar.map((x) => h`
      <a class="kart hesap-kart ${x.id === secili ? 'secili' : ''}" href="#/kasa/${x.id}" style="color:inherit;text-decoration:none">
        <div class="ust-satir"><span class="rozet-ikon ${x.tur === 'kasa' ? 'yesil' : ''}">${ikon(x.tur === 'kasa' ? 'kasa' : 'banka')}</span>
          <div style="min-width:0"><div class="ad">${x.ad}${x.arsiv ? ' (arşiv)' : ''}</div><div class="alt">${x.tur === 'kasa' ? 'Nakit kasa' : x.banka || 'Banka hesabı'}</div></div></div>
        <div class="bakiye ${x.bakiye < 0 ? 'negatif' : ''}">${para(x.bakiye)}</div>
        <button class="ikon-dugme duzenle" data-hesap-duzenle="${x.id}" title="Hesabı düzenle" aria-label="${x.ad} hesabını düzenle">${ikon('kalem')}</button></a>`)}
    </div>
    <div class="filtreler" style="margin-top:20px" data-varsayilan="${JSON.stringify({ hesap_id: secili || undefined })}">
      ${donemSecici(f.donem)}
      <select class="girdi" id="tur" aria-label="İşlem türü">${secenekler(Object.entries(HAREKET).map(([k, t]) => ({ deger: k, ad: t.ad })), '', { bos: 'Tüm işlemler' })}</select>
      <div class="arama">${ikon('ara')}<input class="girdi" id="ara" placeholder="Açıklama, cari veya kategori ara"></div>
      <div class="bosluk"></div>
      <div class="acilir"><button class="dugme" data-ac>${ikon('arti')} İşlem ${ikon('asagi')}</button>
        <div class="acilir-menu">${Object.entries(HAREKET).map(([k, t]) => h`<button type="button" data-hareket="${k}">${ikon(t.ikon)} ${t.yeni}</button>`)}</div></div>
    </div>
    <div class="kart">
      ${seciliHesap?.iban ? h`<div class="kart-alt" style="border-top:0;border-bottom:1px solid var(--cizgi)">IBAN: <b style="font-variant-numeric:tabular-nums">${seciliHesap.iban}</b></div>` : ''}
      <div class="tablo-kap" id="hareket-tablo"><div class="yukleme"><div class="donen"></div></div></div></div>`);

  let tumu = [];
  const yukle = async () => {
    const d = donemAraligi(f.donem);
    tumu = await api(`hareketler${sorguYap({ hesap_id: secili, bas: d.bas, bit: d.bit })}`);
    listeCiz();
  };
  const listeCiz = () => {
    const satirlar = tumu.filter((x) => (!f.tur || x.tur === f.tur) && eslesir(f.ara, x.aciklama, x.cari_ad, x.kategori_ad, x.hesap_ad, x.belge_no, x.fatura_no));
    const giris = satirlar.filter((x) => x.yon === 'giris').reduce((t, x) => t + x.tutar, 0);
    const cikis = satirlar.filter((x) => x.yon === 'cikis').reduce((t, x) => t + x.tutar, 0);
    ciz($('#hareket-tablo'), satirlar.length ? h`
      <div class="ozet-serit"><div><span>İşlem</span><b>${satirlar.length}</b></div><div><span>Giriş</span><b>${para(giris)}</b></div><div><span>Çıkış</span><b>${para(cikis)}</b></div><div><span>Fark</span><b class="${giris - cikis < 0 ? 'negatif' : ''}">${para(giris - cikis)}</b></div></div>
      <table class="tablo"><thead><tr><th>Tarih</th><th>İşlem</th><th>Açıklama</th>${secili ? '' : h`<th>Hesap</th>`}<th class="sag">Giriş</th><th class="sag">Çıkış</th>${secili ? h`<th class="sag">Bakiye</th>` : ''}</tr></thead>
      <tbody>${satirlar.map((x) => h`<tr class="tiklanir" data-hareket-ac="${x.id}">
        <td class="dar">${tarihYaz(x.tarih)}</td>
        <td class="dar">${hareketHap(x.tur)}</td>
        <td><div>${x.cari_ad || x.kategori_ad || (x.tur === 'virman' ? `${x.hesap_ad} → ${x.hedef_hesap_ad}` : '') || h`<span class="soluk">—</span>`}</div>
          ${x.aciklama || x.fatura_no ? h`<div class="ikincil">${[x.aciklama, x.fatura_no].filter(Boolean).join(' · ')}</div>` : ''}</td>
        ${secili ? '' : h`<td class="dar">${x.tur === 'virman' ? `${x.hesap_ad} → ${x.hedef_hesap_ad}` : x.hesap_ad}</td>`}
        <td class="sag pozitif">${x.yon === 'giris' ? para(x.tutar) : ''}</td>
        <td class="sag">${x.yon === 'cikis' ? para(x.tutar) : x.yon === 'transfer' ? h`<span class="soluk">${para(x.tutar)}</span>` : ''}</td>
        ${secili ? h`<td class="sag bakiye-sutun ${x.bakiye < 0 ? 'negatif' : ''}">${para(x.bakiye)}</td>` : ''}</tr>`)}</tbody></table>`
      : bosDurum({ ikon: 'cuzdan', baslik: 'Bu dönemde hareket yok', metin: 'Dönemi değiştirin ya da yeni bir işlem ekleyin.' }));
  };
  $('#donem').addEventListener('change', (e) => { f.donem = e.target.value; yukle(); });
  $('#tur').addEventListener('change', (e) => { f.tur = e.target.value; listeCiz(); });
  $('#ara').addEventListener('input', (e) => { f.ara = e.target.value; listeCiz(); });
  $('#yeni-hesap').addEventListener('click', async () => { const x = await hesapModal(); if (x) location.hash = `#/kasa/${x.id}`; });
  $$('[data-hesap-duzenle]').forEach((b) => b.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    const r = await hesapModal(hesaplar.find((x) => x.id === Number(b.dataset.hesapDuzenle)));
    if (r === 'silindi') location.hash = '#/kasa'; else if (r) yenile();
  }));
  await yukle();
}

// ------------------------------------------------------------- gelir ve gider

async function sayfaGelirGider(_, sorgu) {
  await VERI.yukle('kategoriler');
  const f = { tur: sorgu.tur || '', donem: sorgu.donem || 'bu-ay', kategori: '', ara: '' };
  sayfaBasi({
    baslik: 'Gelir ve gider', alt: 'Fatura dışındaki gelir ve giderleriniz',
    eylemler: h`<button class="dugme hayalet" id="csv">${ikon('indir')} CSV</button><button class="dugme" id="gelir">${ikon('giris')} Gelir ekle</button><button class="dugme" id="gider">${ikon('cikis')} Gider ekle</button>`,
  });
  ciz($('#sayfa'), h`
    <div class="filtreler">
      <div class="sekmeler" id="tur-sekme">${[['', 'Tümü'], ['gelir', 'Gelirler'], ['gider', 'Giderler']].map(([k, a]) => h`<button data-k="${k}" class="${f.tur === k ? 'secili' : ''}">${a}</button>`)}</div>
      ${donemSecici(f.donem)}
      <select class="girdi" id="kategori" aria-label="Kategori"><option value="">Tüm kategoriler</option>
        <optgroup label="Gider">${VERI.kategoriler.filter((k) => k.tur === 'gider').map((k) => h`<option value="${k.id}">${k.ad}</option>`)}</optgroup>
        <optgroup label="Gelir">${VERI.kategoriler.filter((k) => k.tur === 'gelir').map((k) => h`<option value="${k.id}">${k.ad}</option>`)}</optgroup></select>
      <div class="arama">${ikon('ara')}<input class="girdi" id="ara" placeholder="Açıklama ara"></div>
      <div class="bosluk"></div><a href="#/ayarlar" style="font-size:13px">Kategorileri yönet</a>
    </div>
    <div class="izgara s3" id="gg-ozet"></div>
    <div class="izgara s-2-1">
      <div class="kart"><div class="tablo-kap" id="gg-tablo"></div></div>
      <div class="kart"><div class="kart-ust"><h2 id="dagilim-baslik">Kategorilere göre</h2></div><div class="kart-govde" id="gg-dagilim"></div></div>
    </div>`);

  let tumu = [];
  let gorunen = [];
  const yukle = async () => {
    const d = donemAraligi(f.donem);
    tumu = await api(`hareketler${sorguYap({ tur: 'gelir,gider', bas: d.bas, bit: d.bit })}`);
    listeCiz();
  };
  const listeCiz = () => {
    gorunen = tumu.filter((x) => (!f.tur || x.tur === f.tur) && (!f.kategori || x.kategori_id === Number(f.kategori)) && eslesir(f.ara, x.aciklama, x.kategori_ad, x.cari_ad, x.belge_no));
    const gelir = gorunen.filter((x) => x.tur === 'gelir').reduce((t, x) => t + x.tutar, 0);
    const gider = gorunen.filter((x) => x.tur === 'gider').reduce((t, x) => t + x.tutar, 0);
    ciz($('#gg-ozet'), h`
      <div class="kart gosterge"><span class="etiket">${ikon('giris')}Gelirler</span><span class="deger">${para(gelir)}</span><span class="not">${gorunen.filter((x) => x.tur === 'gelir').length} kayıt</span></div>
      <div class="kart gosterge"><span class="etiket">${ikon('cikis')}Giderler</span><span class="deger">${para(gider)}</span><span class="not">${gorunen.filter((x) => x.tur === 'gider').length} kayıt</span></div>
      <div class="kart gosterge"><span class="etiket">${ikon('rapor')}Fark</span><span class="deger ${gelir - gider < 0 ? 'negatif' : ''}">${para(gelir - gider)}</span><span class="not">${donemAraligi(f.donem).ad}</span></div>`);
    ciz($('#gg-tablo'), gorunen.length ? h`<table class="tablo"><thead><tr><th>Tarih</th><th>Kategori</th><th>Açıklama</th><th>Hesap</th><th class="sag">Tutar</th></tr></thead>
      <tbody>${gorunen.map((x) => h`<tr class="tiklanir" data-hareket-ac="${x.id}">
        <td class="dar">${tarihYaz(x.tarih)}</td>
        <td><span class="etiket-hap ${x.tur === 'gelir' ? 'yesil' : ''}">${ikon(x.tur === 'gelir' ? 'giris' : 'cikis')}${x.kategori_ad || 'Kategorisiz'}</span></td>
        <td>${x.aciklama || h`<span class="soluk">—</span>`}${x.cari_ad ? h`<div class="ikincil">${x.cari_ad}</div>` : ''}</td>
        <td class="dar">${x.hesap_ad}</td>
        <td class="sag kalin ${x.tur === 'gelir' ? 'pozitif' : ''}">${x.tur === 'gelir' ? '+' : '−'}${para(x.tutar)}</td></tr>`)}</tbody></table>`
      : bosDurum({ ikon: 'gelirgider', baslik: 'Bu dönemde kayıt yok', metin: 'Kira, maaş, yakıt, faiz geliri gibi fatura dışı kalemleri buradan ekleyin.' }));
    const dagilimTur = f.tur || 'gider';
    $('#dagilim-baslik').textContent = dagilimTur === 'gelir' ? 'Gelirler, kategoriye göre' : 'Giderler, kategoriye göre';
    const toplamlar = new Map();
    gorunen.filter((x) => x.tur === dagilimTur).forEach((x) => {
      const ad = x.kategori_ad || 'Kategorisiz';
      toplamlar.set(ad, (toplamlar.get(ad) || 0) + x.tutar);
    });
    const satirlar = [...toplamlar].map(([ad, deger]) => ({ ad, deger })).sort((a, b) => b.deger - a.deger);
    ciz($('#gg-dagilim'), satirlar.length ? yatayCubuklar(satirlar) : h`<p class="soluk" style="margin:0">Bu dönemde ${dagilimTur} yok.</p>`);
  };
  $$('#tur-sekme button').forEach((b) => b.addEventListener('click', () => {
    f.tur = b.dataset.k;
    $$('#tur-sekme button').forEach((x) => x.classList.toggle('secili', x === b));
    listeCiz();
  }));
  $('#donem').addEventListener('change', (e) => { f.donem = e.target.value; yukle(); });
  $('#kategori').addEventListener('change', (e) => { f.kategori = e.target.value; listeCiz(); });
  $('#ara').addEventListener('input', (e) => { f.ara = e.target.value; listeCiz(); });
  $('#gelir').addEventListener('click', async () => { if (await hareketModal({ tur: 'gelir' })) yenile(); });
  $('#gider').addEventListener('click', async () => { if (await hareketModal({ tur: 'gider' })) yenile(); });
  $('#csv').addEventListener('click', () => csvIndir(`gelir-gider-${bugun()}.csv`,
    ['Tarih', 'Tür', 'Kategori', 'Açıklama', 'Hesap', 'Cari', 'Belge no', 'Tutar'],
    gorunen.map((x) => [tarihYaz(x.tarih), HAREKET[x.tur].ad, x.kategori_ad || '', x.aciklama || '', x.hesap_ad, x.cari_ad || '', x.belge_no || '', csvPara(x.tur === 'gelir' ? x.tutar : -x.tutar)])));
  await yukle();
}

// ------------------------------------------------------------------- ürünler

async function sayfaUrunler() {
  const liste = await api('urunler');
  const f = { ara: '', arsiv: false };
  sayfaBasi({
    baslik: 'Ürünler ve stok', alt: 'Stok, faturalardaki alış ve satış miktarlarından otomatik hesaplanır',
    eylemler: h`<button class="dugme hayalet" id="csv">${ikon('indir')} CSV</button><button class="dugme" id="yeni">${ikon('arti')} Yeni ürün</button>`,
  });
  const aktif = liste.filter((u) => !u.arsiv);
  const stokDegeri = aktif.filter((u) => u.stok_takip && u.stok > 0).reduce((t, u) => t + Math.round(u.stok * (u.son_alis || u.alis_fiyat || 0)), 0);
  const eksi = aktif.filter((u) => u.stok_takip && u.stok < 0);
  ciz($('#sayfa'), h`
    <div class="izgara s3">
      <div class="kart gosterge"><span class="etiket">${ikon('urun')}Ürün ve hizmet</span><span class="deger">${aktif.length}</span><span class="not">${aktif.filter((u) => u.stok_takip).length} ürün stok takibinde</span></div>
      <div class="kart gosterge"><span class="etiket">${ikon('kasa')}Tahmini stok değeri</span><span class="deger">${para(stokDegeri)}</span><span class="not">son alış fiyatlarıyla, KDV hariç</span></div>
      <div class="kart gosterge"><span class="etiket">${ikon('uyari')}Eksi stok</span><span class="deger">${eksi.length}</span><span class="not">${eksi.length ? h`<span class="etiket-hap kirmizi">${ikon('uyari')}Kontrol edin</span>` : 'Tüm stoklar yeterli'}</span></div>
    </div>
    <div class="filtreler" style="margin-top:16px">
      <div class="arama">${ikon('ara')}<input class="girdi" id="ara" placeholder="Ürün adı veya kodu ara"></div>
      <label class="onay-kutu" style="font-size:13px;color:var(--metin-2)"><input type="checkbox" id="arsiv"> Arşivdekileri göster</label>
    </div>
    <div class="kart"><div class="tablo-kap" id="urun-tablo"></div></div>`);
  let gorunen = [];
  const ciz_ = () => {
    gorunen = liste.filter((u) => (f.arsiv || !u.arsiv) && eslesir(f.ara, u.ad, u.kod));
    ciz($('#urun-tablo'), gorunen.length ? h`<table class="tablo"><thead><tr><th>Ürün</th><th>Birim</th><th class="sag">Alış fiyatı</th><th class="sag">Satış fiyatı</th><th class="sag">Son alış</th><th class="sag">Son satış</th><th class="sag">KDV</th><th class="sag">Stok</th></tr></thead>
      <tbody>${gorunen.map((u) => h`<tr class="tiklanir" data-urun="${u.id}">
        <td><div class="kalin">${u.ad}${u.arsiv ? h` <span class="etiket-hap yalin">Arşiv</span>` : ''}</div>${u.kod ? h`<div class="ikincil">${u.kod}</div>` : ''}</td>
        <td class="dar">${u.birim}</td>
        <td class="sag">${u.alis_fiyat ? para(u.alis_fiyat) : h`<span class="soluk">—</span>`}</td>
        <td class="sag">${u.satis_fiyat ? para(u.satis_fiyat) : h`<span class="soluk">—</span>`}</td>
        <td class="sag">${u.son_alis != null ? para(u.son_alis) : h`<span class="soluk">—</span>`}</td>
        <td class="sag">${u.son_satis != null ? para(u.son_satis) : h`<span class="soluk">—</span>`}</td>
        <td class="sag">%${u.kdv_orani}</td>
        <td class="sag kalin">${u.stok_takip ? h`<span class="${u.stok < 0 ? 'negatif' : ''}">${miktarYaz(u.stok)} ${u.birim}</span>` : h`<span class="soluk">Hizmet</span>`}</td></tr>`)}</tbody></table>`
      : bosDurum({
        ikon: 'urun', baslik: liste.length ? 'Aramaya uyan ürün yok' : 'Henüz ürün yok',
        metin: liste.length ? '' : 'Sattığınız ve aldığınız ürünleri (ör. DKP hurda, talaş, bakır) ekleyin; faturalarda fiyatlar otomatik gelir.',
      }));
  };
  $('#ara').addEventListener('input', (e) => { f.ara = e.target.value; ciz_(); });
  $('#arsiv').addEventListener('change', (e) => { f.arsiv = e.target.checked; ciz_(); });
  $('#yeni').addEventListener('click', async () => { if (await urunModal()) yenile(); });
  $('#urun-tablo').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-urun]');
    if (tr && await urunModal(liste.find((u) => u.id === Number(tr.dataset.urun)))) yenile();
  });
  $('#csv').addEventListener('click', () => csvIndir(`urunler-${bugun()}.csv`,
    ['Ürün', 'Kod', 'Birim', 'Alış fiyatı', 'Satış fiyatı', 'Son alış', 'Son satış', 'KDV', 'Stok'],
    gorunen.map((u) => [u.ad, u.kod || '', u.birim, csvPara(u.alis_fiyat), csvPara(u.satis_fiyat), u.son_alis != null ? csvPara(u.son_alis) : '', u.son_satis != null ? csvPara(u.son_satis) : '', u.kdv_orani, u.stok_takip ? String(u.stok).replace('.', ',') : ''])));
  ciz_();
}

// ------------------------------------------------------------------- raporlar

async function sayfaRaporlar(_, sorgu) {
  let donem = sorgu.donem || (sorgu.bas ? 'ozel' : 'bu-yil');
  let aralik = donem === 'ozel' ? { bas: sorgu.bas, bit: sorgu.bit, ad: 'Özel dönem' } : donemAraligi(donem);
  if (!aralik.bas) aralik = { bas: '2000-01-01', bit: gunEkle(bugun(), 3650), ad: 'Tüm zamanlar' };
  const r = await api(`rapor${sorguYap({ bas: aralik.bas, bit: aralik.bit })}`);
  const t = r.toplam;
  sayfaBasi({
    baslik: 'Raporlar', alt: `${aralik.ad}: ${tarihYaz(r.bas)} – ${tarihYaz(r.bit)}`,
    eylemler: h`<button class="dugme hayalet" id="csv">${ikon('indir')} CSV</button><button class="dugme" id="yazdir">${ikon('yazici')} Yazdır</button>`,
  });
  const secenek = ['bu-ay', 'gecen-ay', 'bu-ceyrek', 'bu-yil', 'gecen-yil', 'son-12', 'tumu'];
  const kalem = (ad, tutar, sinif = '') => h`<tr class="${sinif}"><td>${ad}</td><td>${para(tutar)}</td></tr>`;
  const gosterge = (etiket, ik, deger, not) => h`<div class="kart gosterge"><span class="etiket">${ikon(ik)}${etiket}</span><span class="deger">${deger}</span><span class="not">${not}</span></div>`;
  ciz($('#sayfa'), h`
    <div class="filtreler">
      <div class="cipler" id="donemler">${secenek.map((k) => h`<button class="cip ${k === donem ? 'secili' : ''}" data-k="${k}">${donemAraligi(k).ad}</button>`)}</div>
      <div class="bosluk"></div>
      <input class="girdi" type="date" id="bas" value="${r.bas}" style="width:auto" aria-label="Başlangıç">
      <span class="soluk">–</span>
      <input class="girdi" type="date" id="bit" value="${r.bit}" style="width:auto" aria-label="Bitiş">
      <button class="dugme" id="uygula">Uygula</button>
    </div>
    <div class="izgara s5" style="margin-top:16px">
      ${gosterge('Satışlar', 'fatura', para(t.satis), `${t.satis_adet} fatura · KDV hariç`)}
      ${gosterge('Alışlar', 'urun', para(t.alis), `${t.alis_adet} fatura · KDV hariç`)}
      ${gosterge('Diğer gelirler', 'giris', para(t.gelir), 'fatura dışı')}
      ${gosterge('Giderler', 'cikis', para(t.gider), 'fatura dışı')}
      ${gosterge('Net sonuç', 'rapor', h`<span class="${t.net < 0 ? 'negatif' : ''}">${para(t.net)}</span>`, t.toplam_gelir ? `net kâr marjı ${yuzde(t.net / t.toplam_gelir)}` : '—')}
    </div>
    <div class="izgara s-2-1">
      <div class="kart"><div class="kart-ust"><div><h2>Gelir tablosu</h2><div class="alt">Tahakkuk esaslı, KDV hariç</div></div></div>
        <div class="kart-govde"><table class="ozet-tablo"><tbody>
          ${kalem('Satışlar', t.satis)}
          ${kalem('Diğer gelirler', t.gelir)}
          ${r.gelirler.map((k) => kalem(k.ad, k.toplam, 'alt-kalem'))}
          ${kalem('Toplam gelir', t.toplam_gelir, 'ara')}
          ${kalem('Alışlar', -t.alis)}
          ${kalem('Giderler', -t.gider)}
          ${r.giderler.map((k) => kalem(k.ad, -k.toplam, 'alt-kalem'))}
          ${kalem('Toplam gider', -t.toplam_gider, 'ara')}
          <tr class="son"><td>Net sonuç</td><td class="${t.net < 0 ? 'negatif' : ''}">${para(t.net)}</td></tr>
        </tbody></table>
        <p class="soluk" style="font-size:12px;margin:12px 0 0">Dönem içindeki stok değişimi hesaba katılmaz; alınıp henüz satılmayan mal gider gibi görünür. Kesin kâr/zarar için mali müşavirinize danışın.</p></div></div>
      <div class="kart"><div class="kart-ust"><div><h2>KDV özeti</h2><div class="alt">Tahmini; beyanname yerine geçmez</div></div></div>
        <div class="kart-govde"><table class="ozet-tablo"><tbody>
          ${kalem('Hesaplanan KDV (satışlar)', r.kdv.hesaplanan)}
          ${kalem('Alıcının tevkif ettiği', -r.kdv.satista_tevkif, 'alt-kalem')}
          ${kalem('İndirilecek KDV (alışlar)', -r.kdv.indirilecek)}
          <tr class="son"><td>${r.kdv.fark >= 0 ? 'Ödenecek KDV' : 'Devreden KDV'}</td><td>${para(Math.abs(r.kdv.fark))}</td></tr>
        </tbody></table>
        ${r.kdv.alista_tevkif ? h`<div class="bilgi-kutu" style="margin-top:14px">${ikon('bilgi')}<span>Alışlarda tevkif ettiğiniz <b>${para(r.kdv.alista_tevkif)}</b> KDV'yi 2 No.lu KDV beyannamesiyle siz ödersiniz.</span></div>` : ''}</div></div>
    </div>
    <div class="kart" id="rapor-aylik-kart"><div class="kart-ust"><div><h2>Aylara göre</h2><div class="alt">KDV hariç</div></div>
      <div class="sag"><div class="lejant"><span><i style="background:${seriRenk(0)}"></i>Gelir</span><span><i style="background:${seriRenk(1)}"></i>Gider</span></div></div></div>
      <div class="kart-govde"><div id="rapor-grafik"></div><details style="margin-top:10px"><summary class="soluk" style="cursor:pointer;font-size:13px">Tablo olarak göster</summary>${aylikTablo(r.aylik)}</details></div></div>
    <div class="kart"><div class="kart-ust"><div><h2>Ürün bazında alım ve satım</h2><div class="alt">Faturalardaki kalemlerden</div></div></div>
      <div class="kart-govde sifir"><div class="tablo-kap">${r.urunler.length ? h`<table class="tablo"><thead><tr><th>Ürün</th><th class="sag">Alınan</th><th class="sag">Alış tutarı</th><th class="sag">Ort. alış</th><th class="sag">Satılan</th><th class="sag">Satış tutarı</th><th class="sag">Ort. satış</th></tr></thead>
        <tbody>${r.urunler.map((u) => h`<tr><td class="kalin">${u.ad}</td>
          <td class="sag">${u.alis_miktar ? `${miktarYaz(u.alis_miktar)} ${u.birim}` : '—'}</td><td class="sag">${u.alis_tutar ? para(u.alis_tutar) : '—'}</td><td class="sag soluk">${u.alis_miktar ? para(Math.round(u.alis_tutar / u.alis_miktar)) : '—'}</td>
          <td class="sag">${u.satis_miktar ? `${miktarYaz(u.satis_miktar)} ${u.birim}` : '—'}</td><td class="sag">${u.satis_tutar ? para(u.satis_tutar) : '—'}</td><td class="sag soluk">${u.satis_miktar ? para(Math.round(u.satis_tutar / u.satis_miktar)) : '—'}</td></tr>`)}</tbody></table>`
        : bosDurum({ ikon: 'urun', baslik: 'Bu dönemde fatura kalemi yok' })}</div></div></div>
    <div class="izgara s3">
      <div class="kart"><div class="kart-ust"><h2>En çok satış yapılanlar</h2></div><div class="kart-govde">${r.musteriler.length ? yatayCubuklar(r.musteriler.map((m) => ({ ad: m.ad, deger: m.toplam }))) : h`<p class="soluk" style="margin:0">Satış yok.</p>`}</div></div>
      <div class="kart"><div class="kart-ust"><h2>En çok alım yapılanlar</h2></div><div class="kart-govde">${r.tedarikciler.length ? yatayCubuklar(r.tedarikciler.map((m) => ({ ad: m.ad, deger: m.toplam }))) : h`<p class="soluk" style="margin:0">Alış yok.</p>`}</div></div>
      <div class="kart"><div class="kart-ust"><h2>Gider kategorileri</h2></div><div class="kart-govde" id="rapor-gider"></div></div>
    </div>`);

  if (r.aylik.length > 1) {
    const aylik = r.aylik.map((a) => ({ etiket: r.aylik.length > 12 ? `${ayAdi(a.ay, true)} ${a.ay.slice(2, 4)}` : ayAdi(a.ay, true), baslik: ayAdi(a.ay), degerler: [a.toplam_gelir, a.toplam_gider], net: a.net }));
    sutunGrafik($('#rapor-grafik'), aylik, [{ ad: 'Gelir', renk: seriRenk(0) }, { ad: 'Gider', renk: seriRenk(1) }], { ekSatirlar: (i) => [{ ad: 'Net', deger: para(aylik[i].net), ayrac: true }] });
  } else {
    $('#rapor-aylik-kart').classList.add('gizli');
  }
  if (r.giderler.length) parcaliCubuk($('#rapor-gider'), dagilimParcalari(r.giderler));
  else ciz($('#rapor-gider'), h`<p class="soluk" style="margin:0">Gider yok.</p>`);

  $$('#donemler .cip').forEach((c) => c.addEventListener('click', () => { location.hash = `#/raporlar?donem=${c.dataset.k}`; }));
  $('#uygula').addEventListener('click', () => {
    const bas = $('#bas').value;
    const bit = $('#bit').value;
    if (!bas || !bit) return bildir('Başlangıç ve bitiş tarihlerini seçin.', 'hata');
    location.hash = `#/raporlar${sorguYap({ bas, bit })}`;
  });
  $('#yazdir').addEventListener('click', () => window.print());
  $('#csv').addEventListener('click', () => {
    const s = [['Dönem', `${tarihYaz(r.bas)} - ${tarihYaz(r.bit)}`], [],
      ['Gelir tablosu', 'Tutar'], ['Satışlar', csvPara(t.satis)], ['Diğer gelirler', csvPara(t.gelir)],
      ...r.gelirler.map((k) => ['  ' + k.ad, csvPara(k.toplam)]), ['Toplam gelir', csvPara(t.toplam_gelir)],
      ['Alışlar', csvPara(-t.alis)], ['Giderler', csvPara(-t.gider)], ...r.giderler.map((k) => ['  ' + k.ad, csvPara(-k.toplam)]),
      ['Toplam gider', csvPara(-t.toplam_gider)], ['Net sonuç', csvPara(t.net)], [],
      ['KDV', ''], ['Hesaplanan KDV', csvPara(r.kdv.hesaplanan)], ['Alıcının tevkif ettiği', csvPara(-r.kdv.satista_tevkif)],
      ['İndirilecek KDV', csvPara(-r.kdv.indirilecek)], ['Fark', csvPara(r.kdv.fark)], ['Alışlarda tevkif edilen (2 No.lu)', csvPara(r.kdv.alista_tevkif)], [],
      ['Ay', 'Gelir', 'Gider', 'Net'], ...r.aylik.map((a) => [a.ay, csvPara(a.toplam_gelir), csvPara(a.toplam_gider), csvPara(a.net)]), [],
      ['Ürün', 'Birim', 'Alınan', 'Alış tutarı', 'Satılan', 'Satış tutarı'],
      ...r.urunler.map((u) => [u.ad, u.birim, String(u.alis_miktar).replace('.', ','), csvPara(u.alis_tutar), String(u.satis_miktar).replace('.', ','), csvPara(u.satis_tutar)])];
    csvIndir(`rapor-${r.bas}-${r.bit}.csv`, s[0], s.slice(1));
  });
}

// ------------------------------------------------------------------- ayarlar

async function sayfaAyarlar() {
  const [ayar, kategoriler] = await Promise.all([api('ayarlar'), api('kategoriler')]);
  sayfaBasi({ baslik: 'Ayarlar', alt: 'Firma bilgileri, fatura ayarları, kategoriler ve yedekleme' });
  const tema = localStorage.getItem('defter-tema') || 'sistem';
  const girdi = (ad, etiket, ek = {}) => alan(etiket, h`<input class="girdi" name="${ad}" value="${ayar[ad] || ''}" maxlength="${ek.max || 200}" ${ham(ek.attr || '')}>`, { tam: ek.tam, yardim: ek.yardim });
  ciz($('#sayfa'), h`<div class="kart"><div class="kart-govde" style="padding:8px 24px">
    <section class="ayar-bolum"><div><h2>Firma bilgileri</h2><p>Satış faturalarının üst kısmında görünür.</p></div>
      <form id="firma-form" class="form-izgara">
        ${girdi('firma_adi', 'Firma unvanı', { tam: true })}
        ${alan('Adres', h`<textarea class="girdi" name="firma_adres" rows="2" maxlength="500">${ayar.firma_adres}</textarea>`, { tam: true })}
        ${girdi('firma_vergi_dairesi', 'Vergi dairesi')}${girdi('firma_vergi_no', 'Vergi no', { attr: 'inputmode="numeric"' })}
        ${girdi('firma_telefon', 'Telefon')}${girdi('firma_eposta', 'E-posta')}
        ${girdi('firma_iban', 'IBAN', { tam: true, yardim: 'Satış faturalarının altında ödeme bilgisi olarak yazılır.' })}
        <div class="tam"><button class="dugme birincil" type="submit">Kaydet</button></div>
      </form></section>

    <section class="ayar-bolum"><div><h2>Fatura ayarları</h2><p>Numaralandırma ve varsayılan değerler.</p></div>
      <form id="fatura-form" class="form-izgara">
        ${girdi('satis_on_ek', 'Satış faturası ön eki', { max: 6, yardim: 'Örn. SAT → SAT2026000000001' })}
        ${girdi('alis_on_ek', 'Alış faturası ön eki', { max: 6 })}
        ${alan('Varsayılan KDV oranı', h`<select class="girdi" name="varsayilan_kdv">${secenekler(KDV_ORANLARI.map((k) => ({ deger: k, ad: k ? `%${k}` : '%0 (istisna)' })), ayar.varsayilan_kdv)}</select>`, { yardim: 'Ürün seçilmeyen serbest kalemlerde ve yeni ürünlerde kullanılır.' })}
        ${girdi('varsayilan_vade_gun', 'Varsayılan vade (gün)', { attr: 'inputmode="numeric"' })}
        ${alan('KDV istisna notu', h`<input class="girdi" name="istisna_notu" value="${ayar.istisna_notu || ''}" maxlength="300">`, { tam: true, yardim: 'KDV %0 olan kalem içeren faturalara yazılır (hurda teslimleri için).' })}
        ${alan('Fatura alt notu', h`<textarea class="girdi" name="fatura_notu" rows="2" maxlength="1000" placeholder="Örn. Ödemelerinizi IBAN'a açıklamaya fatura no yazarak yapınız.">${ayar.fatura_notu}</textarea>`, { tam: true })}
        <div class="tam"><button class="dugme birincil" type="submit">Kaydet</button></div>
      </form></section>

    <section class="ayar-bolum" id="kategoriler"><div><h2>Gelir ve gider kategorileri</h2><p>Fatura dışı gelir ve giderleri gruplamak için.</p>
      <div style="display:flex;gap:8px;margin-top:12px"><button class="dugme kucuk" data-kat-yeni="gider">${ikon('arti')} Gider kategorisi</button><button class="dugme kucuk" data-kat-yeni="gelir">${ikon('arti')} Gelir</button></div></div>
      <div class="kart" style="box-shadow:none"><table class="tablo siki"><thead><tr><th>Kategori</th><th>Tür</th><th class="sag">Kullanım</th><th class="sag">Toplam</th></tr></thead>
        <tbody>${kategoriler.map((k) => h`<tr class="tiklanir" data-kat="${k.id}"><td>${k.ad}${k.arsiv ? h` <span class="etiket-hap yalin">Arşiv</span>` : ''}</td><td class="dar"><span class="etiket-hap ${k.tur === 'gelir' ? 'yesil' : ''}">${k.tur === 'gelir' ? 'Gelir' : 'Gider'}</span></td><td class="sag dar">${k.kullanim}</td><td class="sag dar">${para(k.toplam)}</td></tr>`)}</tbody></table></div></section>

    <section class="ayar-bolum"><div><h2>Uygulama</h2><p>Defter ${SISTEM.surum ? `sürüm ${SISTEM.surum}` : ''}. ${SISTEM.masaustu ? 'Pencereyi kapattığınızda program da kapanır.' : ''}</p></div>
      <div style="display:flex;flex-direction:column;gap:12px;align-items:flex-start">
        ${SISTEM.veri_klasoru ? h`<div class="alan" style="width:100%"><span class="etiket">Veri klasörü</span>
          <div style="display:flex;gap:8px"><input class="girdi" readonly value="${SISTEM.veri_klasoru}" aria-label="Veri klasörü"><button class="dugme" id="klasor-ac" type="button">${ikon('arsiv')} Klasörü aç</button></div>
          <span class="yardim">defter.db dosyası ve günlük yedekler (yedekler klasörü) buradadır.</span></div>` : ''}
        ${SISTEM.kisayol ? h`<button class="dugme" id="kisayol" type="button">${ikon('yildiz')} Masaüstü ve Başlat menüsü kısayolu oluştur</button>` : ''}
      </div></section>

    <section class="ayar-bolum"><div><h2>Görünüm</h2><p>Açık, koyu ya da bilgisayarınızın ayarı.</p></div>
      <div><div class="sekmeler" id="tema-sec">${[['sistem', 'Sistem'], ['acik', 'Açık'], ['koyu', 'Koyu']].map(([k, a]) => h`<button data-k="${k}" class="${tema === k ? 'secili' : ''}">${a}</button>`)}</div></div></section>

    <section class="ayar-bolum"><div><h2>Yedekleme</h2><p>Program her açılışta günlük bir kopya alır (veri klasöründeki yedekler klasörü, son 30 gün). Ayrıca elle yedek alıp başka bir yere saklayabilirsiniz.</p></div>
      <div style="display:flex;flex-direction:column;gap:12px;align-items:flex-start">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="dugme" href="/api/yedek" download>${ikon('indir')} Yedek indir (.json)</a>
          <label class="dugme" for="yedek-dosya" tabindex="0">${ikon('yukle')} Yedekten geri yükle</label>
          <input type="file" id="yedek-dosya" accept=".json,application/json" class="gizli">
        </div>
        <div class="bilgi-kutu">${ikon('kalkan')}<span>Geri yüklemeden önce mevcut verinin bir kopyası otomatik alınır. Yedek dosyalarını USB bellek veya bulut klasöründe saklamanızı öneririz.</span></div>
      </div></section>

    <section class="ayar-bolum"><div><h2>Örnek veriler</h2><p>Programı denemek için hayali bir hurda firmasının 12 aylık kayıtları.</p></div>
      <div><button class="dugme" id="ornek">${ikon('sihir')} Örnek verileri yükle</button><p class="soluk" style="font-size:12.5px;margin:8px 0 0">Yalnızca boş bir defterde çalışır.</p></div></section>

    <section class="ayar-bolum"><div><h2 style="color:var(--tehlike)">Verileri sıfırla</h2><p>Tüm cari, fatura, ürün ve hareketleri siler. Firma bilgileri kalır.</p></div>
      <div><button class="dugme tehlikeli" id="sifirla">${ikon('cop')} Tüm verileri sil…</button></div></section>
  </div></div>`);

  const formKaydet = (id) => $(id).addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const v = formOku(e.target);
      await api('ayarlar', { yontem: 'PUT', govde: v });
      bildir('Ayarlar kaydedildi.');
      firmaAdiGuncelle();
    } catch (err) { bildir(err.message, 'hata'); }
  });
  $('#klasor-ac')?.addEventListener('click', async () => {
    try { await api('klasoru-ac', { yontem: 'POST', govde: {} }); } catch (err) { bildir(err.message, 'hata'); }
  });
  $('#kisayol')?.addEventListener('click', (e) => kisayolOlustur(e.currentTarget));
  formKaydet('#firma-form');
  formKaydet('#fatura-form');
  $$('[data-kat-yeni]').forEach((b) => b.addEventListener('click', async () => { if (await kategoriModal(null, b.dataset.katYeni)) yenile(); }));
  $$('[data-kat]').forEach((tr) => tr.addEventListener('click', async () => {
    if (await kategoriModal(kategoriler.find((k) => k.id === Number(tr.dataset.kat)))) yenile();
  }));
  $$('#tema-sec button').forEach((b) => b.addEventListener('click', () => {
    temaAyarla(b.dataset.k);
    $$('#tema-sec button').forEach((x) => x.classList.toggle('secili', x === b));
  }));
  $('label[for=yedek-dosya]').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#yedek-dosya').click(); } });
  $('#yedek-dosya').addEventListener('change', async (e) => {
    const dosya = e.target.files[0];
    e.target.value = '';
    if (!dosya) return;
    let veri;
    try { veri = JSON.parse(await dosya.text()); } catch { return bildir('Dosya okunamadı. Geçerli bir Defter yedeği seçin.', 'hata'); }
    const tarih = veri?.tarih ? tarihYaz(veri.tarih) + ' ' + veri.tarih.slice(11, 16) : 'bilinmiyor';
    if (!await onayla({ baslik: 'Yedek geri yüklensin mi?', mesaj: `Şu anki tüm veriler, ${tarih} tarihli yedekle değiştirilecek. Mevcut verinin kopyası yedekler klasörüne alınır.`, eylem: 'Geri yükle' })) return;
    try {
      await api('yedek', { yontem: 'POST', govde: veri });
      bildir('Yedek geri yüklendi.');
      firmaAdiGuncelle();
      location.hash = '#/panel';
    } catch (err) { bildir(err.message, 'hata'); }
  });
  $('#ornek').addEventListener('click', async () => {
    try {
      await api('ornek-veri', { yontem: 'POST', govde: {} });
      bildir('Örnek veriler yüklendi.');
      firmaAdiGuncelle();
      location.hash = '#/panel';
    } catch (err) { bildir(err.message, 'hata'); }
  });
  $('#sifirla').addEventListener('click', async () => {
    const tamam = await modalAc({
      baslik: 'Tüm veriler silinsin mi?', genislik: 'dar', kaydetEtiketi: 'Kalıcı olarak sil', tehlikeli: true,
      govde: h`<p style="margin:0 0 12px;color:var(--metin-2)">Bu işlem geri alınamaz (silmeden önce yedekler klasörüne bir kopya alınır). Onaylamak için aşağıya <b>SIFIRLA</b> yazın.</p>
        <input class="girdi" name="onay" autocomplete="off" autofocus>`,
      kaydet: async (v) => {
        if (v.onay.trim().toLocaleUpperCase('tr-TR') !== 'SIFIRLA') throw new Error('Onay metni hatalı. SIFIRLA yazın.');
        await api('sifirla', { yontem: 'POST', govde: { onay: 'SIFIRLA' } });
        return true;
      },
    });
    if (tamam) { bildir('Tüm veriler silindi.'); location.hash = '#/panel'; }
  });
}

// =============================================================== yönlendirme

const ROTALAR = [
  [/^(?:panel)?$/, sayfaPanel, 'panel'],
  [/^faturalar$/, sayfaFaturalar, 'faturalar'],
  [/^faturalar\/yeni\/(satis|alis)$/, (p, s) => sayfaFaturaFormu(p, s, false), 'faturalar'],
  [/^faturalar\/(\d+)\/duzenle$/, (p, s) => sayfaFaturaFormu(p, s, true), 'faturalar'],
  [/^faturalar\/(\d+)$/, sayfaFaturaGoster, 'faturalar'],
  [/^cariler$/, sayfaCariler, 'cariler'],
  [/^cariler\/(\d+)$/, sayfaCari, 'cariler'],
  [/^kasa(?:\/(\d+))?$/, sayfaKasa, 'kasa'],
  [/^gelir-gider$/, sayfaGelirGider, 'gelir-gider'],
  [/^urunler$/, sayfaUrunler, 'urunler'],
  [/^raporlar$/, sayfaRaporlar, 'raporlar'],
  [/^ayarlar$/, sayfaAyarlar, 'ayarlar'],
];

let gezinmeNo = 0;
async function git() {
  const no = ++gezinmeNo;
  const [yol, q = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const sorgu = Object.fromEntries(new URLSearchParams(q));
  aktifKaydet = null;
  ipucuGizle();
  document.body.classList.remove('menu-acik');
  const sayfa = $('#sayfa');
  for (const [desen, f, menu] of ROTALAR) {
    const e = yol.match(desen);
    if (!e) continue;
    $$('#menu a').forEach((a) => a.classList.toggle('aktif', a.dataset.menu === menu));
    sayfa.classList.add('yukleniyor');
    try {
      await f(e.slice(1), sorgu);
    } catch (err) {
      if (no !== gezinmeNo) return;
      sayfaBasi({ baslik: 'Bir sorun oluştu' });
      ciz(sayfa, h`<div class="kart">${bosDurum({ ikon: 'uyari', baslik: 'Sayfa yüklenemedi', metin: err.message, eylem: h`<button class="dugme" id="yeniden-dene">Yeniden dene</button>` })}</div>`);
      $('#yeniden-dene').addEventListener('click', () => location.reload());
    } finally {
      sayfa.classList.remove('yukleniyor');
    }
    return;
  }
  location.replace('#/panel');
}
function yenile() {
  const y = window.scrollY;
  git().then(() => window.scrollTo(0, y));
}

// --------------------------------------------------------------- tema, menü

function temaAyarla(secim) {
  localStorage.setItem('defter-tema', secim);
  const koyu = secim === 'koyu' || (secim === 'sistem' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = koyu ? 'dark' : 'light';
  temaDugmesi();
}
function temaDugmesi() {
  const s = localStorage.getItem('defter-tema') || 'sistem';
  const ad = { sistem: 'Sistem', acik: 'Açık', koyu: 'Koyu' }[s];
  ciz($('#tema-dugme'), h`${ikon(s === 'koyu' ? 'ay' : s === 'acik' ? 'gunes' : 'ekran')} Tema <span>${ad}</span>`);
}
async function firmaAdiGuncelle() {
  try {
    const a = await api('ayarlar');
    $('#firma-adi').textContent = a.firma_adi || '';
  } catch { /* sunucu kapalıysa sessiz geç */ }
}

let SISTEM = { masaustu: false, kisayol: false, veri_klasoru: '', surum: '' };

/** Masaüstü kipinde pencerenin açık olduğunu sunucuya bildirir; tüm pencereler kapanınca program kapanır. */
function nabizBaslat() {
  let id = sessionStorage.getItem('defter-pencere');
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2)).slice(0, 40);
    sessionStorage.setItem('defter-pencere', id);
  }
  const govde = JSON.stringify({ pencere: id });
  const gonder = () => fetch('/api/nabiz', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: govde, keepalive: true }).catch(() => {});
  gonder();
  setInterval(gonder, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) gonder(); });
  window.addEventListener('pagehide', () => navigator.sendBeacon('/api/kapaniyor', new Blob([govde], { type: 'application/json' })));
}

async function kisayolOlustur(dugme) {
  if (dugme) dugme.disabled = true;
  try {
    await api('kisayol', { yontem: 'POST', govde: {} });
    bildir('Masaüstüne ve Başlat menüsüne Defter kısayolu eklendi.');
    localStorage.setItem('defter-kisayol', '1');
    return true;
  } catch (err) {
    bildir(err.message, 'hata');
    return false;
  } finally {
    if (dugme) dugme.disabled = false;
  }
}

async function baslat() {
  try { SISTEM = await api('sistem'); } catch { /* eski sunucu */ }
  if (SISTEM.masaustu) nabizBaslat();
  ciz($('#menu'), MENU.map(([k, ad, ik]) => k === 'grup'
    ? h`<div class="grup">${ad}</div>`
    : h`<a href="#/${k}" data-menu="${k}">${ikon(ik)}<span>${ad}</span></a>`));
  ciz($('#menu-ac'), ikon('menu'));
  temaDugmesi();
  $('#tema-dugme').addEventListener('click', () => {
    const sira = ['sistem', 'acik', 'koyu'];
    const s = localStorage.getItem('defter-tema') || 'sistem';
    temaAyarla(sira[(sira.indexOf(s) + 1) % 3]);
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if ((localStorage.getItem('defter-tema') || 'sistem') === 'sistem') temaAyarla('sistem');
  });
  $('#menu-ac').addEventListener('click', () => document.body.classList.add('menu-acik'));
  $('#perde').addEventListener('click', () => document.body.classList.remove('menu-acik'));
  window.addEventListener('hashchange', git);
  firmaAdiGuncelle();
  git();
}
baslat();
