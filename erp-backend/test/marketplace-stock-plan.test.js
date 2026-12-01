const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildStockPlan } = require('../marketplace-stock-plan');
const { createStockPlanHandler } = require('../core/marketplaceStockRoutes');

const row = (o = {}) => ({ HariciSku: 'SKU1', UrunId: 1, UrunKodu: 'U1', UrunAdi: 'Ürün 1', SatilabilirStok: 10, RezerveStok: 0, AcikSatisMiktari: 0, ...o });
const plan = (rows, share = 100) => buildStockPlan({ channel: { StokPayiYuzde: share }, rows });

test('stok payı uygulanır ve aşağı yuvarlanır', () => {
  assert.equal(plan([row({ SatilabilirStok: 10 })], 50).items[0].GonderilecekMiktar, 5);
  assert.equal(plan([row({ SatilabilirStok: 9 })], 50).items[0].GonderilecekMiktar, 4);
  assert.equal(plan([row({ SatilabilirStok: 10.9 })], 100).items[0].GonderilecekMiktar, 10);
});

test('kayan nokta hatası bir adedi eksik göstermez (0.29*100 durumu)', () => {
  assert.equal(plan([row({ SatilabilirStok: 29 })], 100).items[0].GonderilecekMiktar, 29);
  assert.equal(plan([row({ SatilabilirStok: 58 })], 50).items[0].GonderilecekMiktar, 29);
});

test('rezerve edilmemiş açık satış talebi düşülür, rezerve olan iki kez düşülmez', () => {
  // 10 satılabilir, 4 açık satış, hiç rezerve yok -> 6
  const a = plan([row({ SatilabilirStok: 10, AcikSatisMiktari: 4, RezerveStok: 0 })]).items[0];
  assert.equal(a.GonderilecekMiktar, 6);
  assert.ok(a.Uyarilar.includes('REZERVESIZ_ACIK_SATIS_DUSULDU'));
  // 10 satılabilir (rezerve zaten düşülmüş), 4 açık satış, 4 rezerve -> talep zaten rezerve, tekrar düşülmez
  const b = plan([row({ SatilabilirStok: 10, AcikSatisMiktari: 4, RezerveStok: 4 })]).items[0];
  assert.equal(b.GonderilecekMiktar, 10);
  assert.deepEqual(b.Uyarilar, []);
});

test('negatif ve eksik stok 0 gönderir, uyarı verir', () => {
  const neg = plan([row({ SatilabilirStok: -3 })]).items[0];
  assert.equal(neg.GonderilecekMiktar, 0);
  assert.ok(neg.Uyarilar.includes('NEGATIF_STOK'));
  const yok = plan([row({ SatilabilirStok: null, UrunKodu: null })]).items[0];
  assert.equal(yok.GonderilecekMiktar, 0);
  assert.ok(yok.Uyarilar.includes('STOK_KAYDI_YOK'));
});

test('aynı ürüne bağlı birden fazla SKU stoğu paylaşır (fazla satış önlenir)', () => {
  const p = plan([row({ HariciSku: 'A', SatilabilirStok: 10 }), row({ HariciSku: 'B', SatilabilirStok: 10 }), row({ HariciSku: 'C', UrunId: 2, SatilabilirStok: 10 })]);
  assert.deepEqual(p.items.map((x) => x.GonderilecekMiktar), [5, 5, 10]);
  assert.ok(p.items[0].Uyarilar.includes('AYNI_URUN_COKLU_SKU'));
  assert.equal(p.items[2].Uyarilar.length, 0);
  assert.equal(p.summary.toplamGonderilecek, 20);
});

test('stok payı sınırlanır (0-100), geçersiz değer %100 sayılır', () => {
  assert.equal(plan([row()], 250).items[0].GonderilecekMiktar, 10);
  assert.equal(plan([row()], -5).items[0].GonderilecekMiktar, 0);
  assert.equal(buildStockPlan({ channel: {}, rows: [row()] }).stokPayiYuzde, 100);
});

test('özet sayıları doğru', () => {
  const p = plan([row({ SatilabilirStok: 10 }), row({ HariciSku: 'B', UrunId: 2, SatilabilirStok: 0 }), row({ HariciSku: 'C', UrunId: 3, SatilabilirStok: null })]);
  assert.deepEqual(p.summary, { skuSayisi: 3, toplamGonderilecek: 10, sifirStoklu: 2, uyarili: 1 });
});

/* ---- handler ---- */
function fakeEnv({ channel = { KanalId: 7, KanalKodu: 'TRENDYOL', KanalAdi: 'Trendyol', StokPayiYuzde: 80, IsActive: true, SonStokSenkronu: null }, mappings = [] } = {}) {
  const calls = [];
  const sql = { Int: 1, BigInt: 2 };
  const pool = { request: () => { const p = {}; return { input(n, _t, v) { p[n] = v; return this; }, async query(q) { calls.push({ q, p: { ...p } }); return { recordset: /FROM dbo\.PazaryeriKanallariV2/.test(q) ? (channel ? [channel] : []) : mappings }; } }; } };
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  return { handler: createStockPlanHandler({ poolPromise: Promise.resolve(pool), sql }), calls, res };
}

test('handler: kanal planı döner, şirket ve kanal parametreleri sorguya geçer, yalnız SELECT çalışır', async () => {
  const { handler, calls, res } = fakeEnv({ mappings: [row({ SatilabilirStok: 10 })] });
  await handler({ companyId: 2, query: { channelId: '7' } }, res);
  assert.equal(res.body.success, true);
  assert.equal(res.body.dryRun, true);
  assert.equal(res.body.items[0].GonderilecekMiktar, 8);
  assert.ok(calls.every((c) => c.p.C === 2 && c.p.K === 7));
  assert.ok(calls.every((c) => /^\s*SELECT/i.test(c.q) && !/\b(INSERT|UPDATE|DELETE|MERGE)\b/i.test(c.q)));
  assert.match(calls[1].q, /e\.IsActive=1/);
});

test('handler: geçersiz channelId 400, bulunamayan kanal 404', async () => {
  const a = fakeEnv(); await a.handler({ companyId: 1, query: { channelId: 'abc' } }, a.res); assert.equal(a.res.statusCode, 400);
  const b = fakeEnv(); await b.handler({ companyId: 1, query: {} }, b.res); assert.equal(b.res.statusCode, 400);
  const c = fakeEnv({ channel: null }); await c.handler({ companyId: 1, query: { channelId: '9' } }, c.res); assert.equal(c.res.statusCode, 404);
});

test('rota auth + erp.read ile kayıtlı ve zincire bağlı', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'core', 'marketplaceStockRoutes.js'), 'utf8');
  assert.match(s, /createAuthMiddleware/);
  assert.match(s, /requirePermission\('erp\.read'\)/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'core', 'costingFlowRoutes.js'), 'utf8'), /marketplaceStockRoutes/);
});
