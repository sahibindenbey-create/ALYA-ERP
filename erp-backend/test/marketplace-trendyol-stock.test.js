const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createTrendyolInventoryClient, selectChanges, verifyBatches } = require('../marketplace-trendyol-stock');
const { createStockPushHandler, createStockVerifyHandler } = require('../core/marketplaceStockRoutes');

const ENV = { TRENDYOL_SELLER_ID: '1234', TRENDYOL_API_KEY: 'k', TRENDYOL_API_SECRET: 's', TRENDYOL_STOCK_PUSH_ENABLED: 'true', TRENDYOL_COMPANY_ID: '2' };
const CH = { KanalId: 7, KanalKodu: 'TRENDYOL', KanalAdi: 'Trendyol', StokPayiYuzde: 100, IsActive: true, SonStokSenkronu: null };
const item = (o = {}) => ({ HariciSku: 'S1', HariciBarkod: 'B1', GonderilecekMiktar: 5, Uyarilar: [], ...o });
const states = (...rows) => new Map(rows.map((r) => [r.HariciBarkod, r]));

/* ---------------- selectChanges ---------------- */
test('selectChanges: değişmeyen atlanır, hatalı olan yeniden gönderilir', () => {
  const st = states({ HariciBarkod: 'B1', GonderilenMiktar: 5, Durum: 'Başarılı' }, { HariciBarkod: 'B2', GonderilenMiktar: 5, Durum: 'Hatalı' }, { HariciBarkod: 'B3', GonderilenMiktar: 5, Durum: 'Gönderildi' }, { HariciBarkod: 'B4', GonderilenMiktar: 9, Durum: 'Başarılı' });
  const r = selectChanges([item(), item({ HariciSku: 'S2', HariciBarkod: 'B2' }), item({ HariciSku: 'S3', HariciBarkod: 'B3' }), item({ HariciSku: 'S4', HariciBarkod: 'B4' })], st);
  assert.deepEqual(r.toSend.map((x) => x.barcode), ['B2', 'B4']);
  assert.equal(r.skipped.degismedi, 2);
});

test('selectChanges: barkodsuz, tekrarlanan barkod ve anomali kalemler gönderilmez', () => {
  const r = selectChanges([
    item({ HariciBarkod: null, HariciSku: 'X' }), item({ HariciSku: 'D1', HariciBarkod: 'DUP' }), item({ HariciSku: 'D2', HariciBarkod: 'DUP' }),
    item({ HariciSku: 'A', HariciBarkod: 'BA', Uyarilar: ['STOK_KAYDI_YOK'], GonderilecekMiktar: 0 }), item({ HariciSku: 'N', HariciBarkod: 'BN', Uyarilar: ['NEGATIF_STOK'], GonderilecekMiktar: 0 }), item({ HariciSku: 'OK', HariciBarkod: 'BOK' })
  ], new Map());
  assert.deepEqual(r.toSend.map((x) => x.barcode), ['BOK']);
  assert.deepEqual(r.skipped.barkodYok, ['X']);
  assert.deepEqual(r.skipped.tekrarlananBarkod, ['DUP']);
  assert.deepEqual(r.skipped.anomali, ['BA', 'BN']);
});

test('selectChanges: 20.000 üst sınırı, limit/kalan ve barkod filtresi', () => {
  assert.deepEqual(selectChanges([item({ GonderilecekMiktar: 99999 })], new Map()).toSend[0], { barcode: 'B1', quantity: 20000, hariciSku: 'S1', kapatildi: true });
  const many = Array.from({ length: 5 }, (_, i) => item({ HariciSku: 'S' + i, HariciBarkod: 'B' + i }));
  const lim = selectChanges(many, new Map(), { limit: 2 });
  assert.equal(lim.toSend.length, 2); assert.equal(lim.kalan, 3);
  const f = selectChanges(many, new Map(), { barcodes: ['B3'] });
  assert.deepEqual(f.toSend.map((x) => x.barcode), ['B3']); assert.equal(f.skipped.filtreDisi, 4);
});

/* ---------------- istemci ---------------- */
test('istemci: doğru URL, POST, Basic auth, yalnız barcode+quantity (fiyat YOK)', async () => {
  const seen = [];
  const fetchImpl = async (url, opt) => { seen.push({ url, opt }); return { ok: true, status: 200, text: async () => JSON.stringify({ batchRequestId: 'abc-1' }) }; };
  const c = createTrendyolInventoryClient({ env: ENV, fetchImpl });
  const out = await c.pushInventory([{ barcode: 'B1', quantity: 5, extra: 'x', salePrice: 10 }]);
  assert.equal(out.batchRequestId, 'abc-1');
  assert.equal(seen[0].url, 'https://apigw.trendyol.com/integration/inventory/sellers/1234/products/price-and-inventory');
  assert.equal(seen[0].opt.method, 'POST');
  assert.equal(seen[0].opt.headers.Authorization, 'Basic ' + Buffer.from('k:s').toString('base64'));
  assert.equal(seen[0].opt.headers['User-Agent'], '1234 - ALYA-ERP');
  assert.deepEqual(JSON.parse(seen[0].opt.body), { items: [{ barcode: 'B1', quantity: 5 }] });
});

test('istemci: TRENDYOL_BASE_URL (stage) kullanılır, sonuç okuma URL\'si doğru, bilgi yoksa 503, 1000+ kalem reddedilir, sırlar hata mesajına sızmaz', async () => {
  const urls = [];
  const fetchImpl = async (url) => { urls.push(url); return { ok: false, status: 429, text: async () => JSON.stringify({ message: 'Çok fazla istek' }) }; };
  const c = createTrendyolInventoryClient({ env: { ...ENV, TRENDYOL_BASE_URL: 'https://stageapigw.trendyol.com/' }, fetchImpl });
  await assert.rejects(() => c.getBatchResult('b 1'), (e) => { assert.equal(e.statusCode, 502); assert.doesNotMatch(e.message, /k:s|Basic/); return true; });
  assert.equal(urls[0], 'https://stageapigw.trendyol.com/integration/product/sellers/1234/products/batch-requests/b%201');
  await assert.rejects(() => createTrendyolInventoryClient({ env: {}, fetchImpl }).pushInventory([{ barcode: 'x', quantity: 1 }]), (e) => e.statusCode === 503);
  await assert.rejects(() => c.pushInventory(Array.from({ length: 1001 }, (_, i) => ({ barcode: 'b' + i, quantity: 1 }))), /en fazla 1000/);
});

/* ---------------- sahte veritabanı ---------------- */
function makeEnv({ n = 3, state = [], running = false, insertDupKey = false, pending = [], channel = CH, clientImpl } = {}) {
  const calls = []; const merges = []; const jobUpdates = []; const verifyUpdates = []; let channelUpdates = 0; let inserts = 0;
  const mappings = Array.from({ length: n }, (_, i) => ({ HariciSku: 'S' + i, HariciBarkod: 'B' + i, UrunId: i + 1, UrunKodu: 'U' + i, UrunAdi: 'Ü' + i, SatilabilirStok: 10, RezerveStok: 0, AcikSatisMiktari: 0 }));
  class Req {
    constructor() { this.p = {}; }
    input(k, _t, v) { this.p[k] = v; return this; }
    async query(q) {
      const p = this.p; calls.push({ q, p: { ...p } });
      if (/^\s*SELECT KanalId/.test(q)) return { recordset: channel ? [channel] : [] };
      if (/FROM dbo\.PazaryeriUrunEslemeleriV2/.test(q)) return { recordset: mappings };
      if (/^\s*SELECT HariciBarkod,GonderilenMiktar/.test(q)) return { recordset: state };
      if (/Durum=N'Çalışıyor'/.test(q)) return { recordset: running ? [{ SenkronId: 1 }] : [] };
      if (/INSERT dbo\.PazaryeriSenkronizasyonlariV2/.test(q)) { if (insertDupKey) throw Object.assign(new Error('dup'), { number: 2627 }); inserts++; return { recordset: [{ SenkronId: 55 }] }; }
      if (/MERGE dbo\.PazaryeriStokDurumuV2/.test(q)) { merges.push({ b: p.B, items: JSON.parse(p.J) }); return { recordset: [] }; }
      if (/UPDATE dbo\.PazaryeriSenkronizasyonlariV2/.test(q)) { jobUpdates.push({ durum: p.D, n: p.N, h: p.H }); return { recordset: [] }; }
      if (/UPDATE dbo\.PazaryeriKanallariV2 SET SonStokSenkronu/.test(q)) { channelUpdates++; return { recordset: [] }; }
      if (/GROUP BY BatchRequestId/.test(q)) return { recordset: pending };
      if (/UPDATE t SET Durum=CASE/.test(q)) { verifyUpdates.push({ b: p.B, rows: JSON.parse(p.J) }); return { recordset: [] }; }
      throw new Error('Beklenmeyen sorgu: ' + q.slice(0, 90));
    }
  }
  const sql = { Int: 1, BigInt: 2, NVarChar: Object.assign(() => ({}), {}), MAX: 'max' };
  const pushes = [];
  const client = clientImpl || { async pushInventory(part) { pushes.push(part); return { batchRequestId: 'BR' + pushes.length }; }, async getBatchResult() { return { items: [] }; } };
  if (!clientImpl) client.pushes = pushes;
  const pool = { request: () => new Req() };
  const mk = (extra = {}) => ({ poolPromise: Promise.resolve(pool), sql, client, env: { ...ENV, ...extra } });
  const res = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
  return { mk, calls, merges, jobUpdates, verifyUpdates, pushes, client, res, get channelUpdates() { return channelUpdates; }, get inserts() { return inserts; } };
}
const post = (body, companyId = 2) => ({ companyId, auth: { userId: 9 }, body });

test('push varsayılan DRY-RUN: Trendyol çağrılmaz, hiçbir yazma sorgusu çalışmaz', async () => {
  const e = makeEnv({ n: 3 }); const res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7 }), res);
  assert.equal(res.body.dryRun, true); assert.equal(res.body.gonderilecek, 3); assert.equal(res.body.gonderilen, 0);
  assert.equal(e.pushes.length, 0);
  assert.ok(e.calls.every((c) => !/\b(INSERT|UPDATE|MERGE|DELETE)\b/i.test(c.q)));
});

test('canlı gönderim korumaları: kill-switch, şirket eşleşmesi, onay cümlesi, pasif kanal, kanal türü', async () => {
  const run = async (envExtra, body, opts = {}) => { const e = makeEnv(opts); const res = e.res(); await createStockPushHandler(e.mk(envExtra))(post({ channelId: 7, dryRun: false, ...body }), res); return { res, e }; };
  let r = await run({ TRENDYOL_STOCK_PUSH_ENABLED: 'false' }, { confirm: 'TRENDYOL_STOK_GONDER' }); assert.equal(r.res.statusCode, 403);
  r = await run({ TRENDYOL_COMPANY_ID: '5' }, { confirm: 'TRENDYOL_STOK_GONDER' }); assert.equal(r.res.statusCode, 403);
  r = await run({}, {}); assert.equal(r.res.statusCode, 400);
  r = await run({}, { confirm: 'evet' }); assert.equal(r.res.statusCode, 400);
  r = await run({}, { confirm: 'TRENDYOL_STOK_GONDER' }, { channel: { ...CH, IsActive: false } }); assert.equal(r.res.statusCode, 409);
  r = await run({}, { confirm: 'TRENDYOL_STOK_GONDER' }, { channel: { ...CH, KanalCodu: 'x', KanalKodu: 'N11' } }); assert.equal(r.res.statusCode, 400);
  r = await run({}, { confirm: 'TRENDYOL_STOK_GONDER' }, { channel: null }); assert.equal(r.res.statusCode, 404);
  for (const x of [r]) assert.equal(x.e.pushes.length, 0);
});

test('canlı gönderim: 2500 kalem 1000+1000+500 parçada gider, durum yazılır, iş tamamlanır', async () => {
  const e = makeEnv({ n: 2500 }); const res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7, dryRun: false, confirm: 'TRENDYOL_STOK_GONDER', limit: 5000 }), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(e.pushes.map((p) => p.length), [1000, 1000, 500]);
  assert.equal(e.merges.length, 3);
  assert.deepEqual(e.merges.map((m) => m.b), ['BR1', 'BR2', 'BR3']);
  assert.equal(e.merges[0].items[0].q, 10);
  assert.equal(res.body.durum, 'Tamamlandı'); assert.equal(res.body.gonderilen, 2500);
  assert.deepEqual(e.jobUpdates[0], { durum: 'Tamamlandı', n: 2500, h: null });
  assert.equal(e.channelUpdates, 1);
  assert.ok(e.calls.every((c) => c.p.C === undefined || c.p.C === 2), 'tüm sorgular şirket parametresiyle');
});

test('limit uygulanır: kalan sayısı raporlanır', async () => {
  const e = makeEnv({ n: 10 }); const res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7, dryRun: false, confirm: 'TRENDYOL_STOK_GONDER', limit: 4 }), res);
  assert.equal(res.body.gonderilen, 4); assert.equal(res.body.kalan, 6);
});

test('ikinci parça hata verirse durur: Kısmi, üçüncü parça denenmez', async () => {
  let k = 0; const pushes = [];
  const client = { async pushInventory(part) { pushes.push(part); k++; if (k === 2) throw new Error('Trendyol HTTP 500'); return { batchRequestId: 'BR' + k }; }, async getBatchResult() { return { items: [] }; } };
  const e = makeEnv({ n: 2500, clientImpl: client }); const res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7, dryRun: false, confirm: 'TRENDYOL_STOK_GONDER', limit: 5000 }), res);
  assert.equal(pushes.length, 2); assert.equal(res.body.durum, 'Kısmi'); assert.equal(res.body.gonderilen, 1000);
  assert.equal(e.jobUpdates[0].durum, 'Kısmi'); assert.match(e.jobUpdates[0].h, /HTTP 500/);
  assert.equal(e.merges.length, 1); assert.equal(e.channelUpdates, 1);
});

test('ilk parça hata verirse Hatalı ve kanal güncellenmez; aynı-istek (15 dk) reddi hata sayılmaz', async () => {
  const bad = { async pushInventory() { throw new Error('Trendyol HTTP 401'); } };
  let e = makeEnv({ n: 3, clientImpl: bad }); let res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7, dryRun: false, confirm: 'TRENDYOL_STOK_GONDER' }), res);
  assert.equal(res.body.durum, 'Hatalı'); assert.equal(e.channelUpdates, 0); assert.equal(e.merges.length, 0);
  const dup = { async pushInventory() { throw new Error('Aynı istek 15 dakika içinde tekrar gönderilemez (15 dakika)'); } };
  e = makeEnv({ n: 3, clientImpl: dup }); res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7, dryRun: false, confirm: 'TRENDYOL_STOK_GONDER' }), res);
  assert.equal(res.body.durum, 'Tamamlandı'); assert.equal(res.body.tekrarReddedilen, 3); assert.equal(res.body.gonderilen, 0); assert.equal(e.merges.length, 0);
});

test('çalışan iş varsa 409 ve iş satırı açılmaz; tekrar kullanılan operationKey 409', async () => {
  let e = makeEnv({ n: 3, running: true }); let res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7, dryRun: false, confirm: 'TRENDYOL_STOK_GONDER' }), res);
  assert.equal(res.statusCode, 409); assert.equal(e.inserts, 0); assert.equal(e.pushes.length, 0);
  e = makeEnv({ n: 3, insertDupKey: true }); res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7, dryRun: false, confirm: 'TRENDYOL_STOK_GONDER', operationKey: 'k1' }), res);
  assert.equal(res.statusCode, 409); assert.equal(e.pushes.length, 0);
});

test('zaten gönderilmiş ve değişmemiş stok tekrar gönderilmez', async () => {
  const st = [{ HariciBarkod: 'B0', GonderilenMiktar: 10, Durum: 'Başarılı' }, { HariciBarkod: 'B1', GonderilenMiktar: 10, Durum: 'Gönderildi' }];
  const e = makeEnv({ n: 3, state: st }); const res = e.res();
  await createStockPushHandler(e.mk())(post({ channelId: 7, dryRun: false, confirm: 'TRENDYOL_STOK_GONDER' }), res);
  assert.equal(e.pushes[0].length, 1); assert.equal(e.pushes[0][0].barcode, 'B2'); assert.equal(res.body.atlanan.degismedi, 2);
});

/* ---------------- doğrulama ---------------- */
test('verify: kalem durumları güncellenir, okunamayan batch DOGRULANAMADI olur, yetkisiz şirket 403', async () => {
  const client = { async getBatchResult(id) { if (id === 'BAD') throw new Error('404'); return { items: [
    { requestItem: { barcode: 'B0' }, status: 'SUCCESS', failureReasons: [] },
    { requestItem: { barcode: 'B1' }, status: 'FAILED', failureReasons: ['Barkod bulunamadı'] },
    { requestItem: { barcode: 'B2' }, status: 'PROCESSING', failureReasons: [] }] }; } };
  const e = makeEnv({ pending: [{ BatchRequestId: 'OK1' }, { BatchRequestId: 'BAD' }], clientImpl: client }); const res = e.res();
  await createStockVerifyHandler(e.mk())({ companyId: 2, body: { channelId: 7 } }, res);
  assert.deepEqual(res.body.sonuclar, [{ batchRequestId: 'OK1', durum: 'OKUNDU', basarili: 1, hatali: 1, bekleyen: 1 }, { batchRequestId: 'BAD', durum: 'DOGRULANAMADI', mesaj: '404' }]);
  assert.deepEqual(e.verifyUpdates[0].rows, [{ b: 'B0', s: 'SUCCESS', m: '' }, { b: 'B1', s: 'FAILED', m: 'Barkod bulunamadı' }]);
  const e2 = makeEnv({ clientImpl: client }); const r2 = e2.res();
  await createStockVerifyHandler(e2.mk({ TRENDYOL_COMPANY_ID: '9' }))({ companyId: 2, body: { channelId: 7 } }, r2);
  assert.equal(r2.statusCode, 403);
});

/* ---------------- statik ---------------- */
test('051 migration: tablo, benzersizlik, durum kısıtı, RLS politikası; idempotent ve yıkıcı değil', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'sql', '051_PAZARYERI_STOK_GONDERIM_DURUMU.sql'), 'utf8');
  assert.match(s, /IF OBJECT_ID\(N'dbo\.PazaryeriStokDurumuV2',N'U'\) IS NULL/);
  assert.match(s, /UNIQUE\(CompanyId,KanalId,HariciBarkod\)/);
  assert.match(s, /CHECK\(Durum IN \(N'Gönderildi',N'Başarılı',N'Hatalı'\)\)/);
  assert.match(s, /fn_CompanyIsolationPredicate\(CompanyId\) ON dbo\.PazaryeriStokDurumuV2 AFTER UPDATE/);
  assert.match(s, /IF NOT EXISTS \(SELECT 1 FROM sys\.security_policies/);
  assert.doesNotMatch(s, /\bDROP\b|\bTRUNCATE\b|\bDELETE\b/i);
});

test('rota yetkileri: push ve verify core.admin ister, plan erp.read', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'core', 'marketplaceStockRoutes.js'), 'utf8');
  assert.match(s, /r\.get\('\/stock-plan', requirePermission\('erp\.read'\)/);
  assert.match(s, /r\.post\('\/stock-push', requirePermission\('core\.admin'\)/);
  assert.match(s, /r\.post\('\/stock-push\/verify', requirePermission\('core\.admin'\)/);
});
