const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { upsertWaybill } = require('../kolaybi-waybill-sync');

function makeFake({ withExternalColumn = true, irsaliyeler = [], failOnDetail = false } = {}) {
  const db = { irs: irsaliyeler.map((x) => ({ ...x })), detay: [], nextId: 100, commits: 0, rollbacks: 0 };
  let saved = null;
  class Request {
    constructor() { this.p = {}; }
    input(n, _t, v) { this.p[n] = v; return this; }
    async query(q) {
      const p = this.p;
      if (/COL_LENGTH/.test(q)) return { recordset: [{ ColLen: withExternalColumn ? 510 : null }] };
      if (/^\s*SELECT TOP 1 IrsaliyeId/.test(q)) {
        let list = db.irs.filter((x) => x.CompanyId === p.CompanyId);
        if (/KolaybiExternalId=@ExternalId/.test(q)) list = list.filter((x) => x.KolaybiExternalId === p.ExternalId);
        else {
          list = list.filter((x) => x.IrsaliyeKodu === p.IrsaliyeKodu);
          if (/KolaybiExternalId IS NULL/.test(q)) list = list.filter((x) => x.KolaybiExternalId == null);
        }
        const hit = list.sort((a, b) => b.IrsaliyeId - a.IrsaliyeId)[0];
        return { recordset: hit ? [{ IrsaliyeId: hit.IrsaliyeId }] : [] };
      }
      if (/^\s*UPDATE dbo\.Irsaliyeler/.test(q)) {
        const x = db.irs.find((r) => r.IrsaliyeId === p.IrsaliyeId);
        x.IrsaliyeKodu = p.IrsaliyeKodu; x.ToplamTutar = p.ToplamTutar;
        if (/KolaybiExternalId=@ExternalId/.test(q)) x.KolaybiExternalId = p.ExternalId;
        return { recordset: [] };
      }
      if (/DELETE FROM dbo\.IrsaliyeDetay/.test(q)) { db.detay = db.detay.filter((d) => d.IrsaliyeId !== p.IrsaliyeId); return { recordset: [] }; }
      if (/INSERT INTO dbo\.Irsaliyeler/.test(q)) {
        const r = { IrsaliyeId: db.nextId++, CompanyId: p.CompanyId, IrsaliyeKodu: p.IrsaliyeKodu, ToplamTutar: p.ToplamTutar };
        if (/KolaybiExternalId/.test(q)) r.KolaybiExternalId = p.ExternalId;
        db.irs.push(r);
        return { recordset: [{ IrsaliyeId: r.IrsaliyeId }] };
      }
      if (/INSERT INTO dbo\.IrsaliyeDetay/.test(q)) {
        if (failOnDetail && p.UrunKodu === 'BOZUK') throw new Error('satır hatası');
        db.detay.push({ IrsaliyeId: p.IrsaliyeId, UrunKodu: p.UrunKodu });
        return { recordset: [] };
      }
      throw new Error('Beklenmeyen sorgu: ' + q.slice(0, 80));
    }
  }
  class Transaction {
    async begin() { saved = JSON.parse(JSON.stringify({ i: db.irs, d: db.detay })); }
    async commit() { db.commits++; saved = null; }
    async rollback() { db.rollbacks++; if (saved) { db.irs = saved.i; db.detay = saved.d; saved = null; } }
  }
  const fn = () => ({});
  const sql = { Int: fn, DateTime2: fn, NVarChar: () => ({}), Decimal: () => ({}), Request, Transaction };
  return { db, sql, pool: { request: () => new Request() } };
}

const row = (over = {}) => ({
  commercial_doc_id: 'kb-w1', document_number: 'IRS2026000001', total: { grand_total: 50 },
  products: [{ code: 'U1', name: 'Ürün 1', quantity: 1, unit_price: 50 }, { code: 'U2', name: 'Ürün 2', quantity: 1, unit_price: 0 }],
  ...over
});

test('aynı irsaliye tekrar çekilince çoğalmaz, satırlar yeniden yazılır', async () => {
  const { db, sql, pool } = makeFake();
  const a = await upsertWaybill(pool, sql, 2, 'sale_waybill', row());
  const b = await upsertWaybill(pool, sql, 2, 'sale_waybill', row());
  assert.deepEqual([a.created, b.updated], [1, 1]);
  assert.equal(db.irs.length, 1);
  assert.equal(db.detay.length, 2);
});

test('numara değişse bile KolayBi kimliğiyle aynı irsaliye güncellenir', async () => {
  const { db, sql, pool } = makeFake();
  await upsertWaybill(pool, sql, 2, 'sale_waybill', row());
  await upsertWaybill(pool, sql, 2, 'sale_waybill', row({ document_number: 'IRS2026000042' }));
  assert.equal(db.irs.length, 1);
  assert.equal(db.irs[0].IrsaliyeKodu, 'IRS2026000042');
});

test('kimliksiz eski kayıt numarayla bulunup işaretlenir; başka kimlikli kayıt ezilmez', async () => {
  const mevcut = [
    { IrsaliyeId: 7, CompanyId: 2, IrsaliyeKodu: 'IRS2026000001', KolaybiExternalId: null },
    { IrsaliyeId: 8, CompanyId: 2, IrsaliyeKodu: 'IRS2026000002', KolaybiExternalId: 'baska' }
  ];
  const { db, sql, pool } = makeFake({ irsaliyeler: mevcut });
  await upsertWaybill(pool, sql, 2, 'sale_waybill', row());
  assert.equal(db.irs.find((x) => x.IrsaliyeId === 7).KolaybiExternalId, 'kb-w1');
  await upsertWaybill(pool, sql, 2, 'sale_waybill', row({ commercial_doc_id: 'kb-w2', document_number: 'IRS2026000002' }));
  assert.equal(db.irs.length, 3);
  assert.equal(db.irs.find((x) => x.IrsaliyeId === 8).KolaybiExternalId, 'baska');
});

test('şirketler izole kalır', async () => {
  const { db, sql, pool } = makeFake();
  await upsertWaybill(pool, sql, 1, 'sale_waybill', row());
  await upsertWaybill(pool, sql, 2, 'sale_waybill', row());
  assert.equal(db.irs.length, 2);
});

test('satır yazımı patlarsa irsaliye ve eski satırlar geri alınır', async () => {
  const { db, sql, pool } = makeFake({ failOnDetail: true });
  await upsertWaybill(pool, sql, 2, 'sale_waybill', row());
  const before = JSON.stringify([db.irs, db.detay]);
  const bozuk = row({ total: { grand_total: 999 }, products: [{ code: 'U1', quantity: 1 }, { code: 'BOZUK', quantity: 1 }] });
  await assert.rejects(() => upsertWaybill(pool, sql, 2, 'sale_waybill', bozuk), /satır hatası/);
  assert.equal(JSON.stringify([db.irs, db.detay]), before);
  assert.equal(db.rollbacks, 1);
});

test('KolaybiExternalId kolonu olmayan veritabanında numarayla çalışır', async () => {
  const { db, sql, pool } = makeFake({ withExternalColumn: false });
  await upsertWaybill(pool, sql, 2, 'sale_waybill', row());
  await upsertWaybill(pool, sql, 2, 'sale_waybill', row());
  assert.equal(db.irs.length, 1);
});

test('050 migration: kolonlar ve filtreli unique indeks idempotent kurulur, veri silmez', () => {
  const sqlText = fs.readFileSync(path.join(__dirname, '..', 'sql', '050_KOLAYBI_IRSALIYE_EXTERNAL_ID_FATURA_IADE.sql'), 'utf8');
  assert.match(sqlText, /COL_LENGTH\(N'dbo\.Irsaliyeler',N'KolaybiExternalId'\) IS NULL/);
  assert.match(sqlText, /COL_LENGTH\(N'dbo\.Faturalar',N'IadeMi'\) IS NULL/);
  assert.match(sqlText, /UNIQUE INDEX UX_Irsaliyeler_Company_KolaybiExternal[\s\S]*WHERE KolaybiExternalId IS NOT NULL/);
  assert.match(sqlText, /IF NOT EXISTS \(SELECT 1 FROM sys\.indexes/);
  assert.doesNotMatch(sqlText, /\b(DROP|DELETE|TRUNCATE)\b(?!\s+FROM\s+dbo\.IrsaliyeDetay)/i);
});
