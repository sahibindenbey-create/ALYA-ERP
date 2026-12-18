const test = require('node:test');
const assert = require('node:assert/strict');
const golden = require('./fixtures/pazaryeri-fiyat-golden.json');
const { calculateMarketplacePricing: calc } = require('../marketplace-pricing');

const channelOf = (g) => ({ komisyonTabani: g.komisyonTabani, stopajOrani: g.stopajOrani, iadeOrani: g.iadeOrani, hizmetKdvOrani: 20, platformUcreti: g.platformUcreti, platformUcretiKdvDahil: false, giderKdvIndirilebilir: false, ekKesintiler: g.ekKesintiler });
const itemOf = (g) => ({ satisFiyatiKdvDahil: g.satisFiyati, kdvOrani: g.kdvOrani, komisyonOrani: g.komisyonOrani, kargoTutariKdvHaric: g.kargoUcreti });
const close = (a, b, label, tol = 0.006) => assert.ok(Math.abs(a - b) <= tol, `${label}: motor ${a} çalışma ${b}`);

test('fixture beklenen boyutta: 7 sayfa x 20 ürün', () => {
  assert.equal(golden.length, 140);
  assert.equal(new Set(golden.map((g) => g.sayfa)).size, 7);
});

test('çalışmadaki 20% KDV\'li 133 satırın tüm sütunları motorla birebir eşleşir', () => {
  const rows = golden.filter((g) => g.kdvOrani === 20);
  assert.equal(rows.length, 133);
  for (const g of rows) {
    const r = calc(itemOf(g), channelOf(g)); const e = g.beklenen; const id = `${g.sayfa} satır ${g.satir}`;
    assert.deepEqual(r.eksikVeri.filter((x) => x !== 'BIRIM_MALIYET'), [], id);
    close(r.komisyonKdvHaric, e.komisyonKdvHaric, id + ' komisyon');
    close(r.stopaj, e.stopaj, id + ' stopaj');
    close(r.giderToplamiKdvHaric, e.giderToplamiKdvHaric, id + ' P');
    close(r.giderToplamiKdvDahil, e.giderToplamiKdvDahil, id + ' Q');
    close(r.giderlerSonrasiUrunFiyati, e.giderlerSonrasiUrunFiyati, id + ' R');
    close(r.kdvTutari, e.kdvTutari, id + ' KDV');
    close(r.satistanKalanKdvHaric, e.satistanKalanKdvHaric, id + ' H');
  }
});

test('N11: 2. satır KDV_HARIC, 3-21. satırlar KDV_DAHIL formülüyle çalışmadaki değerleri verir', () => {
  const n11 = golden.filter((g) => g.sayfa === 'N11' && g.kdvOrani === 20);
  assert.ok(n11.some((g) => g.komisyonTabani === 'KDV_HARIC') && n11.some((g) => g.komisyonTabani === 'KDV_DAHIL'));
  for (const g of n11) close(calc(itemOf(g), channelOf(g)).satistanKalanKdvHaric, g.beklenen.satistanKalanKdvHaric, `N11 ${g.satir}`);
});

test('%10 KDV\'li ürün (AHBRD1303): ürünün kendi KDV oranı kullanılır, tutarlılık kimlikleri sağlanır', () => {
  const rows = golden.filter((g) => g.kdvOrani === 10);
  assert.equal(rows.length, 7);
  for (const g of rows) {
    const r = calc(itemOf(g), channelOf(g)); const id = `${g.sayfa} AHBRD1303`;
    const ex = g.satisFiyati / 1.1;
    close(r.satisFiyatiKdvHaric, ex, id + ' ex');
    close(r.kdvTutari, g.satisFiyati - ex, id + ' KDV');
    close(r.komisyonKdvHaric, g.komisyonTabani === 'KDV_DAHIL' ? (g.satisFiyati * g.komisyonOrani) / 100 : (ex * g.komisyonOrani) / 100, id + ' komisyon');
    close(r.stopaj, ex * 0.01, id + ' stopaj');
    const base = r.komisyonKdvHaric + r.platformUcretiKdvHaric + r.ekKesintilerKdvHaric + r.kargoKdvHaric;
    close(r.giderToplamiKdvHaric, (base + r.stopaj) * 1.07, id + ' P', 0.02);
    close(r.giderToplamiKdvDahil, base * 1.07 * 1.2 + r.stopaj * 1.07, id + ' Q', 0.02);
    close(r.satistanKalanKdvHaric, g.satisFiyati - r.giderToplamiKdvDahil - (g.satisFiyati - ex), id + ' H', 0.02);
  }
});
