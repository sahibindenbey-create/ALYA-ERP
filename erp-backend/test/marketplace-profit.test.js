const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { calculateNetProfit: calc, pickCargoTier } = require('../marketplace-profit');
const { createProfitCalcHandler } = require('../core/marketplaceProfitRoutes');

const TARIFF = [{ desiMin: 0, desiMax: 1, ucret: 60 }, { desiMin: 2, desiMax: 3, ucret: 90 }, { desiMin: 4, ucret: 150 }];
const S = { komisyonOrani: 20, platformHizmetBedeli: 10.19, platformHizmetBedeliKdvDahil: true, kargoUcretleriKdvDahil: false, kargoTarifesi: TARIFF };
const ITEM = { satisFiyati: 600, kdvOrani: 20, birimMaliyet: 200, desi: 1 };

test('temel hesap elle doğrulanmış rakamlarla eşleşir (komisyon KDV HARİÇ fiyattan)', () => {
  const r = calc(ITEM, S);
  assert.equal(r.satisFiyatiKdvHaric, 500);
  assert.equal(r.komisyon, 100);               // 500 x %20, 600 x %20 (=120) değil
  assert.equal(r.platformHizmetBedeli, 8.49);  // 10,19 / 1,20
  assert.equal(r.kargo, 60);
  assert.equal(r.netKar, 131.51);              // 500 - 200 - 100 - 8,49 - 60
  assert.equal(r.netMarjYuzde, 26.3);
  assert.equal(r.basabasFiyatiKdvDahil, 402.74);
  assert.deepEqual(r.eksikVeri, []);
});

test('başabaş fiyatında net kâr yaklaşık sıfırdır', () => {
  const r = calc(ITEM, S);
  const b = calc({ ...ITEM, satisFiyati: r.basabasFiyatiKdvDahil }, S);
  assert.ok(Math.abs(b.netKar) <= 0.02, String(b.netKar));
});

test('varsayılan komisyon %21 uygulanır ve varsayım olarak bildirilir', () => {
  const { komisyonOrani, ...rest } = S;
  const r = calc(ITEM, rest);
  assert.equal(r.komisyonOrani, 21);
  assert.equal(r.komisyon, 105);
  assert.ok(r.varsayimlar.includes('KOMISYON_VARSAYILAN_21'));
  assert.equal(calc({ ...ITEM, komisyonOrani: 15 }, rest).komisyon, 75);
});

test('eksik veri sıfır sayılmaz: kâr null ve eksik alanlar listelenir', () => {
  assert.deepEqual(calc(ITEM, {}).eksikVeri, ['PLATFORM_HIZMET_BEDELI', 'KARGO_TARIFESI']);
  const r = calc(ITEM, {}); assert.equal(r.netKar, null); assert.equal(r.basabasFiyatiKdvDahil, null);
  assert.ok(calc({ ...ITEM, desi: undefined }, S).eksikVeri.includes('DESI'));
  assert.ok(calc({ ...ITEM, birimMaliyet: null }, S).eksikVeri.includes('BIRIM_MALIYET'));
  assert.ok(calc({ ...ITEM, satisFiyati: 0 }, S).eksikVeri.includes('SATIS_FIYATI'));
});

test('KDV durumu belirtilmeyen kargo/hizmet bedeli için varsayım yapılmaz', () => {
  const { kargoUcretleriKdvDahil, platformHizmetBedeliKdvDahil, ...rest } = S;
  const r = calc(ITEM, rest);
  assert.ok(r.eksikVeri.includes('PLATFORM_BEDELI_KDV_DURUMU'));
  assert.ok(r.eksikVeri.includes('KARGO_KDV_DURUMU'));
  assert.equal(r.netKar, null);
});

test('KDV dahil kargo ve hizmet bedeli KDV hariça çevrilir', () => {
  const r = calc(ITEM, { ...S, kargoUcretleriKdvDahil: true, platformHizmetBedeliKdvDahil: false, platformHizmetBedeli: 8.49 });
  assert.equal(r.kargo, 50);            // 60 / 1,20
  assert.equal(r.platformHizmetBedeli, 8.49);
});

test('kargo tarifesi: desi yukarı yuvarlanır, boşluktaki ve üst sınırsız aralık doğru seçilir', () => {
  assert.equal(pickCargoTier(TARIFF, 0.4, 100).ucret, 60);
  assert.equal(pickCargoTier(TARIFF, 1, 100).ucret, 60);
  assert.equal(pickCargoTier(TARIFF, 1.2, 100).ucret, 90);   // 2 desi
  assert.equal(pickCargoTier(TARIFF, 3, 100).ucret, 90);
  assert.equal(pickCargoTier(TARIFF, 12, 100).ucret, 150);   // üst sınırsız
  assert.equal(pickCargoTier([{ desiMin: 2, desiMax: 3, ucret: 90 }], 1, 100), null);
  const r = calc({ ...ITEM, desi: 1 }, { ...S, kargoTarifesi: [{ desiMin: 2, desiMax: 3, ucret: 90 }] });
  assert.ok(r.eksikVeri.includes('KARGO_TARIFESINDE_DESI_YOK')); assert.equal(r.netKar, null);
});

test('kargo tarifesi: fiyat bandı tanımlıysa fiyata göre seçilir (barem)', () => {
  const t = [{ desiMin: 0, desiMax: 3, fiyatMax: 150, ucret: 40 }, { desiMin: 0, desiMax: 3, fiyatMin: 150, ucret: 70 }];
  assert.equal(pickCargoTier(t, 1, 149.99).ucret, 40);
  assert.equal(pickCargoTier(t, 1, 150).ucret, 70);
});

test('kalem bazında kargoUcreti verilirse tarife gerekmez', () => {
  const { kargoTarifesi, ...rest } = S;
  const r = calc({ ...ITEM, desi: undefined, kargoUcreti: 72 }, rest);
  assert.equal(r.kargo, 72); assert.equal(r.netKar, 119.51);
});

test('zarar uyarısı ve maliyet KDV dahil seçeneği', () => {
  const z = calc({ ...ITEM, birimMaliyet: 450 }, S);
  assert.ok(z.netKar < 0); assert.ok(z.uyarilar.includes('ZARAR'));
  const k = calc({ ...ITEM, birimMaliyet: 240 }, { ...S, maliyetKdvDahil: true });
  assert.equal(k.maliyet, 200); assert.equal(k.netKar, 131.51);
  assert.ok(calc(ITEM, S).varsayimlar.includes('MALIYET_KDV_HARIC_KABUL_EDILDI'));
});

test('KDV oranı %0 ve %10 doğru işlenir', () => {
  assert.equal(calc({ ...ITEM, kdvOrani: 0 }, S).satisFiyatiKdvHaric, 600);
  assert.equal(calc({ ...ITEM, satisFiyati: 110, kdvOrani: 10 }, S).satisFiyatiKdvHaric, 100);
});

/* ---- handler ---- */
const run = (body) => { const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } }; createProfitCalcHandler()({ body }, res); return res; };

test('handler: sonuç ve özet döner, eksik veriliyi ayrı sayar', () => {
  const res = run({ settings: S, items: [{ ad: 'A', sku: 'S1', ...ITEM }, { ad: 'B', ...ITEM, birimMaliyet: 500 }, { ad: 'C', satisFiyati: 100, kdvOrani: 20 }] });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.ozet, { kalemSayisi: 3, hesaplanan: 2, eksikVeriliOlan: 1, zarardaOlan: 1 });
  assert.equal(res.body.sonuclar[0].sku, 'S1');
});

test('handler: geçersiz girdi 400', () => {
  assert.equal(run({}).statusCode, 400);
  assert.equal(run({ items: [] }).statusCode, 400);
  assert.equal(run({ items: Array.from({ length: 1001 }, () => ITEM) }).statusCode, 400);
  assert.equal(run({ items: [ITEM], settings: { komisyonOrani: 120 } }).statusCode, 400);
  assert.equal(run({ items: [ITEM], settings: [] }).statusCode, 400);
});

test('rota auth + erp.read ile kayıtlı ve zincire bağlı; veritabanı kullanmaz', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'core', 'marketplaceProfitRoutes.js'), 'utf8');
  assert.match(s, /requirePermission\('erp\.read'\)/);
  assert.doesNotMatch(s, /poolPromise\)?\s*\.|\.request\(|\.query\(/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'core', 'costingFlowRoutes.js'), 'utf8'), /marketplaceProfitRoutes/);
});
