const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { hasIadeColumn, signedTotal, excludeReturns, resetIadeColumnCache } = require('../invoice-sign');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const poolWith = (colLen, calls = { n: 0 }) => ({ request: () => ({ query: async () => { calls.n++; if (colLen instanceof Error) throw colLen; return { recordset: [{ ColLen: colLen }] }; } }) });

test('signedTotal: kolon varsa iade negatif, yoksa eski ifade', () => {
  assert.equal(signedTotal(true), 'CASE WHEN ISNULL(IadeMi,0)=1 THEN -GenelToplam ELSE GenelToplam END');
  assert.equal(signedTotal(true, 'f.'), 'CASE WHEN ISNULL(f.IadeMi,0)=1 THEN -f.GenelToplam ELSE f.GenelToplam END');
  assert.equal(signedTotal(false), 'GenelToplam');
  assert.equal(signedTotal(false, 'f.'), 'f.GenelToplam');
});

test('excludeReturns: kolon varsa filtre, yoksa boş', () => {
  assert.equal(excludeReturns(true, 'f.'), ' AND ISNULL(f.IadeMi,0)=0');
  assert.equal(excludeReturns(false, 'f.'), '');
});

test('hasIadeColumn: kolon varsa true ve kalıcı önbelleğe alınır', async () => {
  resetIadeColumnCache();
  const calls = { n: 0 };
  const pool = poolWith(1, calls);
  assert.equal(await hasIadeColumn(pool), true);
  assert.equal(await hasIadeColumn(pool), true);
  assert.equal(calls.n, 1);
});

test('hasIadeColumn: kolon yoksa false; kısa süre önbellekte kalır, migration sonrası yeniden denenir', async (t) => {
  resetIadeColumnCache();
  const calls = { n: 0 };
  assert.equal(await hasIadeColumn(poolWith(null, calls)), false);
  assert.equal(await hasIadeColumn(poolWith(null, calls)), false);
  assert.equal(calls.n, 1);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 61 * 1000 });
  assert.equal(await hasIadeColumn(poolWith(1, calls)), true);
  assert.equal(calls.n, 2);
  t.mock.timers.reset();
  resetIadeColumnCache();
});

test('hasIadeColumn: sorgu hatasında false döner, rapor bozulmaz ve hata önbelleğe yazılmaz', async () => {
  resetIadeColumnCache();
  const calls = { n: 0 };
  assert.equal(await hasIadeColumn(poolWith(new Error('bağlantı'), calls)), false);
  assert.equal(await hasIadeColumn(poolWith(1, calls)), true);
  resetIadeColumnCache();
});

test('server.js raporları net (iade düşülmüş) tutar kullanır', () => {
  const s = read('server.js');
  for (const route of ['/api/raporlar/vadesi-gecmis', '/api/raporlar/yaslandirma', '/api/raporlar/aylik-trend']) {
    const i = s.indexOf(`app.get('${route}'`);
    assert.ok(i > 0, route);
    const body = s.slice(i, i + 900);
    assert.match(body, /hasIadeColumn\(pool\)/, route);
    assert.match(body, /signedTotal\(useIade\)/, route);
  }
  assert.match(s, /signedTotal\(useIadeDash\)\} AS GenelToplam,\s*\n\s*DATEDIFF/);
  assert.doesNotMatch(s, /SUM\(GenelToplam\) AS Toplam/);
});

test('alacak listesi ve nakit tahmini iade faturalarını tahsil edilecek alacak saymaz', () => {
  assert.match(read('core/financeFlowRoutes.js'), /f\.IsActive=1\$\{excludeReturns\(useIade,'f\.'\)\} ORDER BY f\.FaturaId DESC/);
  assert.match(read('core/budgetForecastRoutes.js'), /f\.IsActive=1\$\{excludeReturns\(useIade,'f\.'\)\} AND f\.GenelToplam>f\.TahsilEdilenTutar/);
});

test('nakit tahmini rotasında değişkenler yerel (örtük global yok)', () => {
  const s = read('core/budgetForecastRoutes.js');
  assert.match(s, /end\.setDate\(end\.getDate\(\)\+days\);const key=/);
  assert.doesNotMatch(s, /\);\s*key=|,\s*key=String/);
});
