const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const seed = require('../seed/pazaryeri-fiyat-calismasi.json');
const golden = require('./fixtures/pazaryeri-fiyat-golden.json');
const { calculateMarketplacePricing: calc, buildPricingTable } = require('../marketplace-pricing');
const { createHandlers, validateImport, IMPORT_CONFIRM } = require('../core/marketplacePricingRoutes');

const CH = { komisyonTabani: 'KDV_HARIC', stopajOrani: 1, iadeOrani: 7, hizmetKdvOrani: 20, platformUcreti: 10.99, platformUcretiKdvDahil: false, giderKdvIndirilebilir: false, ekKesintiler: [], kargoFirmasi: 'PTT' };
const ITEM = { satisFiyatiKdvDahil: 6000, kdvOrani: 20, komisyonOrani: 21, kargoTutariKdvHaric: 232.02 };

/* ---------------- motor ---------------- */
test('Trendyol örneği elle doğrulanmış: 6.000 TL, %21, stopaj %1, PTT 232,02, %7 iade', () => {
  const r = calc(ITEM, CH);
  assert.equal(r.satisFiyatiKdvHaric, 5000);
  assert.equal(r.komisyonKdvHaric, 1050);
  assert.equal(r.stopaj, 50);
  const base = 1050 + 10.99 + 232.02;
  assert.ok(Math.abs(r.giderToplamiKdvHaric - (base + 50) * 1.07) < 0.011);
  assert.ok(Math.abs(r.giderToplamiKdvDahil - (base * 1.07 * 1.2 + 50 * 1.07)) < 0.011);   // stopaja KDV YOK
  assert.ok(Math.abs(r.satistanKalanKdvHaric - (5000 - r.giderToplamiKdvDahil)) < 0.011);
});

test('eksik veri sıfır sayılmaz: komisyon tabanı belirsiz (N11) ve kargo yok', () => {
  const r = calc(ITEM, { ...CH, komisyonTabani: null });
  assert.ok(r.eksikVeri.includes('KOMISYON_TABANI')); assert.equal(r.satistanKalanKdvHaric, undefined); assert.equal(r.netKar, null);
  assert.ok(calc({ ...ITEM, kargoTutariKdvHaric: undefined }, CH).eksikVeri.includes('KARGO_TUTARI'));
  assert.ok(calc({ ...ITEM, satisFiyatiKdvDahil: 0 }, CH).eksikVeri.includes('SATIS_FIYATI'));
  assert.ok(calc(ITEM, { ...CH, komisyonTabani: 'KDV_DAHIL_YANLIS' }).eksikVeri.includes('KOMISYON_TABANI'));
});

test('maliyet yoksa çalışma sütunları hesaplanır ama net kâr null (maliyet uydurulmaz)', () => {
  const r = calc(ITEM, CH);
  assert.ok(r.satistanKalanKdvHaric > 0); assert.equal(r.netKar, null); assert.deepEqual(r.eksikVeri, ['BIRIM_MALIYET']); assert.equal(r.basabasFiyatiKdvDahil, null);
});

test('net kâr: gider KDV indirilemiyorsa (çalışma yöntemi) satıştan kalan - maliyet; indirilebiliyorsa KDV hariç giderler', () => {
  const a = calc({ ...ITEM, birimMaliyetKdvHaric: 2000 }, CH);
  assert.ok(Math.abs(a.netKar - (a.satistanKalanKdvHaric - 2000)) < 0.011);
  const b = calc({ ...ITEM, birimMaliyetKdvHaric: 2000 }, { ...CH, giderKdvIndirilebilir: true });
  assert.ok(Math.abs(b.netKar - (5000 - 2000 - b.giderToplamiKdvHaric)) < 0.011);
  assert.ok(b.netKar > a.netKar);
});

test('başabaş fiyatında net kâr ≈ 0 (her taban ve KDV yöntemi için)', () => {
  for (const tabani of ['KDV_HARIC', 'KDV_DAHIL']) for (const gk of [false, true]) {
    const ch = { ...CH, komisyonTabani: tabani, giderKdvIndirilebilir: gk, ekKesintiler: [{ ad: 'x', oran: 1 }] };
    const r = calc({ ...ITEM, birimMaliyetKdvHaric: 1500 }, ch);
    assert.ok(r.basabasFiyatiKdvDahil > 0);
    const b = calc({ ...ITEM, satisFiyatiKdvDahil: r.basabasFiyatiKdvDahil, birimMaliyetKdvHaric: 1500 }, ch);
    assert.ok(Math.abs(b.netKar) <= 0.05, `${tabani}/${gk}: ${b.netKar}`);
  }
});

test('zarar uyarısı ve platform ücreti KDV dahil seçeneği', () => {
  assert.ok(calc({ ...ITEM, birimMaliyetKdvHaric: 4900 }, CH).uyarilar.includes('ZARAR'));
  const a = calc(ITEM, CH), b = calc(ITEM, { ...CH, platformUcreti: 10.99, platformUcretiKdvDahil: true });
  assert.ok(Math.abs((a.platformUcretiKdvHaric - b.platformUcretiKdvHaric) - (10.99 - 10.99 / 1.2)) < 0.011);
});

/* ---------------- tohum verisiyle uçtan uca ---------------- */
const cargoMapFor = (kod) => { const m = new Map(); for (const u of seed.urunler.filter((x) => x.kanalKodu === kod)) m.set(u.urunKodu, u.kargo); return m; };
const chOf = (k) => ({ ...k });
const prodOf = (u) => ({ urunKodu: u.urunKodu, urunAdi: u.urunAdi, desi: u.desi, listeFiyatiKdvDahil: u.listeFiyatiKdvDahil, satisFiyatiKdvDahil: u.satisFiyatiKdvDahil, kdvOrani: u.kdvOrani, komisyonOrani: u.komisyonOrani });

test('tohum: 7 kanal, 140 ürün, 180 kargo tutarı; N11 tabanı belirsiz bırakılmış, Amazon %1', () => {
  assert.equal(seed.kanallar.length, 7); assert.equal(seed.urunler.length, 140);
  assert.equal(seed.urunler.reduce((a, u) => a + Object.keys(u.kargo).length, 0), 180);
  assert.equal(seed.kanallar.find((k) => k.kanalKodu === 'N11').komisyonTabani, null);
  assert.equal(seed.kanallar.find((k) => k.kanalKodu === 'HEPSIBURADA').komisyonTabani, 'KDV_DAHIL');
  assert.equal(seed.urunler.find((u) => u.kanalKodu === 'AMAZON').komisyonOrani, 1);
});

test('tohumdan üretilen tablo çalışmadaki "satıştan kalan" ile eşleşir (N11 hariç; N11 eksik veri döner)', () => {
  for (const k of seed.kanallar) {
    const t = buildPricingTable({ channel: chOf(k), products: seed.urunler.filter((u) => u.kanalKodu === k.kanalKodu).map(prodOf), cargoByProduct: cargoMapFor(k.kanalKodu) });
    assert.equal(t.satirlar.length, 20);
    if (k.kanalKodu === 'N11') { assert.equal(t.ozet.hesaplanan, 0); assert.deepEqual(t.ozet.kanalEksikVeri, ['KOMISYON_TABANI']); continue; }
    assert.equal(t.ozet.hesaplanan, 20, k.kanalKodu);
    for (const row of t.satirlar.filter((r) => r.kdvOrani === 20)) {
      const g = golden.find((x) => x.kanalKodu === k.kanalKodu && x.urunKodu === row.urunKodu);
      assert.ok(Math.abs(row.satistanKalanKdvHaric - g.beklenen.satistanKalanKdvHaric) <= 0.006, `${k.kanalKodu} ${row.urunKodu}`);
    }
  }
});

test('buildPricingTable: kargo firması ayardan seçilir; o firmanın tutarı yoksa eksik veri', () => {
  const k = chOf(seed.kanallar.find((x) => x.kanalKodu === 'TRENDYOL'));
  const prods = seed.urunler.filter((u) => u.kanalKodu === 'TRENDYOL').map(prodOf);
  const ptt = buildPricingTable({ channel: k, products: prods, cargoByProduct: cargoMapFor('TRENDYOL') });
  const tex = buildPricingTable({ channel: { ...k, kargoFirmasi: 'TEX' }, products: prods, cargoByProduct: cargoMapFor('TRENDYOL') });
  assert.notEqual(ptt.satirlar[0].kargoKdvHaric, tex.satirlar[0].kargoKdvHaric);
  const yok = buildPricingTable({ channel: { ...k, kargoFirmasi: 'ARAS' }, products: prods, cargoByProduct: cargoMapFor('TRENDYOL') });
  assert.equal(yok.ozet.hesaplanan, 0); assert.ok(yok.satirlar[0].eksikVeri.includes('KARGO_TUTARI'));
});

/* ---------------- sahte veritabanı ---------------- */
function makeDb({ channels = [], products = [], cargo = [] } = {}) {
  const calls = []; const audits = []; const state = { tx: { begin: 0, commit: 0, rollback: 0 }, failMerge: null };
  const sql = { Int: 1, Bit: 2, NVarChar: Object.assign(() => ({}), {}), Decimal: () => ({}), MAX: 'max' };
  class Req {
    constructor() { this.p = {}; }
    input(...a) { this.p[a[0]] = a.length === 2 ? a[1] : a[2]; return this; }
    async query(q) {
      calls.push({ q, p: { ...this.p } });
      if (/SELECT KanalKodu FROM dbo\.PazaryeriFiyatAyarlariV2/.test(q)) return { recordset: channels.map((c) => ({ KanalKodu: c.KanalKodu })) };
      if (/^\s*SELECT a\.\*,\(SELECT COUNT/.test(q)) return { recordset: channels.map((c) => ({ ...c, UrunSayisi: products.length })) };
      if (/^\s*SELECT \* FROM dbo\.PazaryeriFiyatAyarlariV2/.test(q)) return { recordset: channels.filter((c) => c.KanalKodu === this.p.K) };
      if (/FROM dbo\.PazaryeriFiyatUrunleriV2 WHERE CompanyId=@C AND KanalKodu=@K AND UrunKodu=@U/.test(q)) return { recordset: products.filter((x) => x.UrunKodu === this.p.U) };
      if (/FROM dbo\.PazaryeriFiyatUrunleriV2 WHERE CompanyId=@C AND KanalKodu=@K ORDER BY/.test(q)) return { recordset: products };
      if (/FROM dbo\.PazaryeriKargoTutarlariV2 WHERE/.test(q)) return { recordset: cargo };
      if (/^\s*UPDATE dbo\.PazaryeriFiyatAyarlariV2/.test(q)) { const c = channels.find((x) => x.KanalKodu === this.p.K); if (/KomisyonTabani=@p/.test(q)) c.KomisyonTabani = this.p.p0; return { recordset: [] }; }
      if (/^\s*UPDATE dbo\.PazaryeriFiyatUrunleriV2/.test(q)) { const x = products.find((r) => r.UrunKodu === this.p.U); if (/SatisFiyatiKdvDahil=@p0/.test(q)) x.SatisFiyatiKdvDahil = this.p.p0; return { recordset: [] }; }
      if (/MERGE dbo\.Pazaryeri/.test(q)) { if (state.failMerge && state.failMerge.test(q)) throw new Error('MERGE hatası'); return { recordset: [{ Islem: 'INSERT' }] }; }
      throw new Error('Beklenmeyen sorgu: ' + q.slice(0, 90));
    }
  }
  class Transaction { async begin() { state.tx.begin++; } async commit() { state.tx.commit++; } async rollback() { state.tx.rollback++; } }
  sql.Request = Req; sql.Transaction = Transaction;
  const pool = { request: () => new Req() };
  const h = createHandlers({ poolPromise: Promise.resolve(pool), sql, audit: async (a) => { audits.push(a); } });
  const res = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
  return { h, calls, audits, state, res };
}
const CHROW = { KanalKodu: 'TRENDYOL', KanalAdi: 'Trendyol', KomisyonTabani: 'KDV_HARIC', StopajOrani: 1, IadeOrani: 7, HizmetKdvOrani: 20, PlatformUcreti: 10.99, PlatformUcretiKdvDahil: 0, GiderKdvIndirilebilir: 0, KargoFirmasi: 'PTT', EkKesintilerJson: '[]', Notlar: null };
const PROW = { UrunKodu: 'AHBRD1301', UrunAdi: 'PROBOARD', Desi: 17, ListeFiyatiKdvDahil: 3149, SatisFiyatiKdvDahil: 5999.99, KdvOrani: 20, KomisyonOrani: 21, BirimMaliyetKdvHaric: null };
const req = (o = {}) => ({ companyId: 2, auth: { userId: 9 }, params: {}, body: {}, ...o });

test('getTable: ayar + ürün + kargo birleşir, çalışma değerini verir', async () => {
  const e = makeDb({ channels: [{ ...CHROW }], products: [{ ...PROW }], cargo: [{ UrunKodu: 'AHBRD1301', KargoFirmasi: 'PTT', TutarKdvHaric: 232.02 }, { UrunKodu: 'AHBRD1301', KargoFirmasi: 'TEX', TutarKdvHaric: 224.32 }] });
  const res = e.res(); await e.h.getTable(req({ params: { kanalKodu: 'trendyol' } }), res);
  assert.equal(res.body.success, true); assert.equal(res.body.satirlar.length, 1);
  const g = golden.find((x) => x.sayfa === 'TRENDYOL' && x.urunKodu === 'AHBRD1301');
  assert.ok(Math.abs(res.body.satirlar[0].satistanKalanKdvHaric - g.beklenen.satistanKalanKdvHaric) <= 0.006);
  assert.ok(e.calls.every((c) => c.p.C === 2));
  assert.ok(e.calls.every((c) => /^\s*SELECT/i.test(c.q)));
  assert.deepEqual(res.body.kargoFirmalari, ['PTT', 'TEX']);
  assert.equal(res.body.satirlar[0].birimMaliyetKdvHaric, null);
});

test('getTable: geçersiz kod 400, bilinmeyen kanal 404', async () => {
  const e = makeDb(); let res = e.res(); await e.h.getTable(req({ params: { kanalKodu: "x'; DROP" } }), res); assert.equal(res.statusCode, 400);
  res = e.res(); await e.h.getTable(req({ params: { kanalKodu: 'YOKKANAL' } }), res); assert.equal(res.statusCode, 404);
});

test('listChannels: şirket parametresiyle kanalları ve ürün sayısını döner', async () => {
  const e = makeDb({ channels: [{ ...CHROW }], products: [{ ...PROW }] }); const res = e.res();
  await e.h.listChannels(req(), res);
  assert.equal(res.body.kanallar[0].kanalKodu, 'TRENDYOL'); assert.equal(res.body.kanallar[0].urunSayisi, 1); assert.equal(res.body.kanallar[0].ekKesintiler.length, 0);
});

test('updateSettings: doğrulanmış alan güncellenir, önce/sonra denetim kaydına yazılır', async () => {
  const e = makeDb({ channels: [{ ...CHROW, KanalKodu: 'N11', KomisyonTabani: null }] }); const res = e.res();
  await e.h.updateSettings(req({ params: { kanalKodu: 'N11' }, body: { komisyonTabani: 'KDV_DAHIL' } }), res);
  assert.equal(res.statusCode, 200); assert.equal(res.body.kanal.komisyonTabani, 'KDV_DAHIL');
  assert.equal(e.audits.length, 1); assert.equal(e.audits[0].actionCode, 'PAZARYERI_FIYAT_AYAR_GUNCELLE');
  assert.equal(e.audits[0].before.komisyonTabani, null); assert.equal(e.audits[0].after.komisyonTabani, 'KDV_DAHIL');
});

test('updateSettings: geçersiz değer/bilinmeyen alan/boş gövde 400, kanal yoksa 404; SQL yalnız sabit kolonlardan kurulur', async () => {
  const bad = async (body) => { const e = makeDb({ channels: [{ ...CHROW }] }); const res = e.res(); await e.h.updateSettings(req({ params: { kanalKodu: 'TRENDYOL' }, body }), res); assert.ok(e.calls.every((c) => !/^\s*UPDATE/.test(c.q))); return res.statusCode; };
  assert.equal(await bad({ komisyonTabani: 'YANLIS' }), 400);
  assert.equal(await bad({ stopajOrani: 100 }), 400);
  assert.equal(await bad({ iadeOrani: -1 }), 400);
  assert.equal(await bad({ platformUcretiKdvDahil: 'evet' }), 400);
  assert.equal(await bad({ ekKesintiler: [{ ad: 'x' }] }), 400);
  assert.equal(await bad({ ekKesintiler: [{ ad: 'x', oran: 1, tutar: 2 }] }), 400);
  assert.equal(await bad({ KanalKodu: 'HACK', stopajOrani: 1 }), 400);
  assert.equal(await bad({}), 400);
  const e = makeDb(); const res = e.res(); await e.h.updateSettings(req({ params: { kanalKodu: 'YOK' }, body: { stopajOrani: 1 } }), res); assert.equal(res.statusCode, 404);
  const ok = makeDb({ channels: [{ ...CHROW }] }); await ok.h.updateSettings(req({ params: { kanalKodu: 'TRENDYOL' }, body: { stopajOrani: 1.5, iadeOrani: 5 } }), ok.res());
  const upd = ok.calls.find((c) => /^\s*UPDATE/.test(c.q)); assert.match(upd.q, /StopajOrani=@p0,IadeOrani=@p1,UpdatedAt=SYSUTCDATETIME\(\) WHERE CompanyId=@C AND KanalKodu=@K/);
});

test('updateProduct: fiyat güncellenir; geçersiz değerler 400; ürün yoksa 404', async () => {
  const e = makeDb({ products: [{ ...PROW }] }); const res = e.res();
  await e.h.updateProduct(req({ params: { kanalKodu: 'TRENDYOL', urunKodu: 'AHBRD1301' }, body: { satisFiyatiKdvDahil: 5499.99 } }), res);
  assert.equal(res.body.urun.satisFiyatiKdvDahil, 5499.99); assert.equal(e.audits[0].entityId, 'TRENDYOL/AHBRD1301');
  for (const body of [{ satisFiyatiKdvDahil: 0 }, { komisyonOrani: 100 }, { kdvOrani: 101 }, { birimMaliyetKdvHaric: -5 }, { baska: 1 }]) {
    const x = makeDb({ products: [{ ...PROW }] }); const r = x.res(); await x.h.updateProduct(req({ params: { kanalKodu: 'TRENDYOL', urunKodu: 'AHBRD1301' }, body }), r); assert.equal(r.statusCode, 400, JSON.stringify(body));
  }
  const y = makeDb(); const r2 = y.res(); await y.h.updateProduct(req({ params: { kanalKodu: 'TRENDYOL', urunKodu: 'YOK' }, body: { desi: 1 } }), r2); assert.equal(r2.statusCode, 404);
});

/* ---------------- içe aktarma ---------------- */
test('validateImport: gerçek tohum dosyası geçerli (7 kanal, 140 ürün, 180 kargo)', () => {
  const v = validateImport(seed);
  assert.deepEqual([v.channels.length, v.products.length, v.cargos.length], [7, 140, 180]);
  assert.equal(v.channels.find((c) => c.kanalKodu === 'N11').komisyonTabani, null);
});

test('validateImport: hatalı veri toplu hata verir', () => {
  const clone = () => JSON.parse(JSON.stringify(seed));
  let s = clone(); s.urunler[0].satisFiyatiKdvDahil = -1; assert.throws(() => validateImport(s), /urunler\[0\]/);
  s = clone(); s.urunler[1].kanalKodu = 'OLMAYAN'; assert.throws(() => validateImport(s), /kanallar listesinde yok/);
  s = clone(); s.urunler.push({ ...s.urunler[0] }); assert.throws(() => validateImport(s), /birden fazla/);
  s = clone(); s.kanallar[0].komisyonTabani = 'X'; assert.throws(() => validateImport(s), /komisyonTabani/);
  s = clone(); s.urunler[2].kargo = { PTT: -3 }; assert.throws(() => validateImport(s), /kargo\.PTT/);
  assert.throws(() => validateImport({ kanallar: [], urunler: [] }), /kanallar/);
});

test('import: varsayılan dry-run hiçbir şey yazmaz', async () => {
  const e = makeDb({ channels: [{ KanalKodu: 'TRENDYOL' }] }); const res = e.res();
  await e.h.importSeed(req({ body: seed }), res);
  assert.equal(res.body.dryRun, true); assert.deepEqual(res.body.mevcutKanallar, ['TRENDYOL']); assert.equal(res.body.yeniKanallar.length, 6);
  assert.ok(e.calls.every((c) => !/MERGE|INSERT|UPDATE/.test(c.q))); assert.equal(e.state.tx.begin, 0);
});

test('import: onay cümlesi olmadan uygulanmaz', async () => {
  const e = makeDb(); const res = e.res(); await e.h.importSeed(req({ body: { ...seed, dryRun: false } }), res);
  assert.equal(res.statusCode, 400); assert.equal(e.state.tx.begin, 0);
});

test('import: "ekle" modunda mevcut kayıtlar ezilmez (WHEN MATCHED yok), "guncelle"de güncellenir; tek transaction + denetim', async () => {
  const run = async (mod) => { const e = makeDb(); const res = e.res(); await e.h.importSeed(req({ body: { ...seed, dryRun: false, confirm: IMPORT_CONFIRM, mod } }), res); return { e, res }; };
  let { e, res } = await run('ekle');
  assert.equal(res.statusCode, 200); assert.equal(e.state.tx.commit, 1); assert.equal(e.state.tx.rollback, 0);
  const merges = e.calls.filter((c) => /MERGE/.test(c.q)); assert.equal(merges.length, 7 + 1 + 1);
  assert.ok(merges.every((c) => !/WHEN MATCHED/.test(c.q)));
  assert.equal(e.audits.length, 1); assert.equal(e.audits[0].actionCode, 'PAZARYERI_FIYAT_IMPORT');
  assert.ok(e.calls.filter((c) => /MERGE/.test(c.q)).every((c) => c.p.C === 2));
  ({ e } = await run('guncelle'));
  assert.ok(e.calls.filter((c) => /MERGE/.test(c.q)).every((c) => /WHEN MATCHED THEN UPDATE/.test(c.q)));
  // güncelleme, ürün maliyetini ve kullanıcının girdiği maliyeti ezmez
  assert.ok(!e.calls.some((c) => /BirimMaliyetKdvHaric=/.test(c.q)));
});

test('import: sorgu hatasında rollback ve hata döner, denetim yazılmaz', async () => {
  const e = makeDb(); e.state.failMerge = /PazaryeriKargoTutarlariV2/; const res = e.res();
  await e.h.importSeed(req({ body: { ...seed, dryRun: false, confirm: IMPORT_CONFIRM } }), res);
  assert.equal(res.statusCode, 500); assert.equal(e.state.tx.rollback, 1); assert.equal(e.state.tx.commit, 0); assert.equal(e.audits.length, 0);
});

/* ---------------- statik ---------------- */
test('052 migration: üç tablo, benzersizlik, kısıtlar, RLS; idempotent ve yıkıcı değil', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'sql', '052_PAZARYERI_FIYAT_CALISMASI.sql'), 'utf8');
  for (const t of ['PazaryeriFiyatAyarlariV2', 'PazaryeriFiyatUrunleriV2', 'PazaryeriKargoTutarlariV2']) {
    assert.match(s, new RegExp(`IF OBJECT_ID\\(N'dbo\\.${t}',N'U'\\) IS NULL`));
    assert.match(s, new RegExp(`ON dbo\\.${t} AFTER UPDATE`));
  }
  assert.match(s, /UNIQUE\(CompanyId,KanalKodu\)/); assert.match(s, /UNIQUE\(CompanyId,KanalKodu,UrunKodu\)/); assert.match(s, /UNIQUE\(CompanyId,KanalKodu,UrunKodu,KargoFirmasi\)/);
  assert.match(s, /KomisyonTabani IS NULL OR KomisyonTabani IN \(N'KDV_HARIC',N'KDV_DAHIL'\)/);
  assert.equal((s.match(/IF NOT EXISTS \(SELECT 1 FROM sys\.security_policies/g) || []).length, 3);
  assert.doesNotMatch(s, /\bDROP\b|\bTRUNCATE\b|\bDELETE\b/i);
});

test('rota yetkileri ve zincire kayıt', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'core', 'marketplacePricingRoutes.js'), 'utf8');
  assert.match(s, /r\.get\('\/pricing\/channels', requirePermission\('erp\.read'\)/);
  assert.match(s, /r\.get\('\/pricing\/:kanalKodu', requirePermission\('erp\.read'\)/);
  assert.match(s, /r\.put\('\/pricing\/:kanalKodu\/settings', requirePermission\('erp\.write'\)/);
  assert.match(s, /r\.put\('\/pricing\/:kanalKodu\/products\/:urunKodu', requirePermission\('erp\.write'\)/);
  assert.match(s, /r\.post\('\/pricing\/import', requirePermission\('core\.admin'\)/);
  assert.ok(s.indexOf("'/pricing/channels'") < s.indexOf("'/pricing/:kanalKodu'"));
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'core', 'costingFlowRoutes.js'), 'utf8'), /marketplacePricingRoutes/);
});
