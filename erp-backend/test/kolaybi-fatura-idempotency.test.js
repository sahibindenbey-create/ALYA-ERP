const test = require('node:test');
const assert = require('node:assert/strict');
const { upsertInvoice } = require('../kolaybi-fatura-sync');

/* Bellek içi sahte mssql: yalnız upsertInvoice'ın kullandığı sorguları taklit eder. */
function makeFake({ withExternalColumn = true, faturalar = [], failOnDetail = false } = {}) {
  const db = { faturalar: faturalar.map((x) => ({ ...x })), detay: [], nextId: 100, commits: 0, rollbacks: 0 };
  const snapshot = () => JSON.parse(JSON.stringify({ f: db.faturalar, d: db.detay }));
  let saved = null;

  class Request {
    constructor() { this.p = {}; }
    input(name, _type, value) { this.p[name] = value; return this; }
    async query(q) {
      const p = this.p;
      if (/COL_LENGTH/.test(q)) return { recordset: [{ ColLen: withExternalColumn ? 510 : null }] };
      if (/^\s*SELECT TOP 1 FaturaId/.test(q)) {
        let list = db.faturalar.filter((f) => f.CompanyId === p.CompanyId);
        if (/KolaybiExternalId=@ExternalId/.test(q)) list = list.filter((f) => f.KolaybiExternalId === p.ExternalId);
        else {
          list = list.filter((f) => f.FaturaKodu === p.FaturaKodu);
          if (/KolaybiExternalId IS NULL/.test(q)) list = list.filter((f) => f.KolaybiExternalId == null);
        }
        const hit = list.sort((a, b) => b.FaturaId - a.FaturaId)[0];
        return { recordset: hit ? [{ FaturaId: hit.FaturaId }] : [] };
      }
      if (/^\s*UPDATE dbo\.Faturalar/.test(q)) {
        const f = db.faturalar.find((x) => x.FaturaId === p.FaturaId);
        Object.assign(f, { FaturaKodu: p.FaturaKodu, GenelToplam: p.GenelToplam, Yon: p.Yon });
        if (/KolaybiExternalId=@ExternalId/.test(q)) f.KolaybiExternalId = p.ExternalId;
        return { recordset: [] };
      }
      if (/DELETE FROM dbo\.FaturaDetay/.test(q)) {
        db.detay = db.detay.filter((d) => d.FaturaId !== p.FaturaId);
        return { recordset: [] };
      }
      if (/INSERT INTO dbo\.Faturalar/.test(q)) {
        const row = { FaturaId: db.nextId++, CompanyId: p.CompanyId, FaturaKodu: p.FaturaKodu, GenelToplam: p.GenelToplam, Yon: p.Yon };
        if (/KolaybiExternalId/.test(q)) row.KolaybiExternalId = p.ExternalId;
        db.faturalar.push(row);
        return { recordset: [{ FaturaId: row.FaturaId }] };
      }
      if (/INSERT INTO dbo\.FaturaDetay/.test(q)) {
        if (failOnDetail && p.UrunKodu === 'BOZUK') throw new Error('satır hatası');
        db.detay.push({ FaturaId: p.FaturaId, UrunKodu: p.UrunKodu });
        return { recordset: [] };
      }
      throw new Error('Beklenmeyen sorgu: ' + q.slice(0, 80));
    }
  }

  class Transaction {
    async begin() { saved = snapshot(); }
    async commit() { db.commits++; saved = null; }
    async rollback() {
      db.rollbacks++;
      if (saved) { db.faturalar = saved.f; db.detay = saved.d; saved = null; }
    }
  }

  const fn = () => ({});
  const sql = { Int: fn, DateTime2: fn, NVarChar: Object.assign(() => ({}), {}), Decimal: () => ({}), Request, Transaction };
  const pool = { request: () => new Request() };
  return { db, sql, pool };
}

const row = (over = {}) => ({
  id: 'kb-1', document_number: 'ABC2026000001', type: 'sale_invoice', grand_total: 120, subtotal: 100, vat_total: 20,
  products: [{ code: 'U1', name: 'Ürün 1', quantity: 1, unit_price: 100 }, { code: 'U2', name: 'Ürün 2', quantity: 2, unit_price: 5 }],
  ...over
});

test('aynı belge tekrar çekilince çoğalmaz, satırlar yeniden yazılır', async () => {
  const { db, sql, pool } = makeFake();
  const a = await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  const b = await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  assert.deepEqual([a.created, a.updated], [1, 0]);
  assert.deepEqual([b.created, b.updated], [0, 1]);
  assert.equal(db.faturalar.length, 1);
  assert.equal(db.detay.length, 2);
  assert.equal(db.commits, 2);
});

test('belge numarası değişse bile KolayBi kimliğiyle aynı kayıt güncellenir', async () => {
  const { db, sql, pool } = makeFake();
  await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  await upsertInvoice(pool, sql, 2, 'sale_invoice', row({ document_number: 'ABC2026000099' }));
  assert.equal(db.faturalar.length, 1);
  assert.equal(db.faturalar[0].FaturaKodu, 'ABC2026000099');
});

test('external id taşımayan eski kayıt numarayla bulunur ve işaretlenir', async () => {
  const legacy = [{ FaturaId: 7, CompanyId: 2, FaturaKodu: 'ABC2026000001', KolaybiExternalId: null }];
  const { db, sql, pool } = makeFake({ faturalar: legacy });
  const r = await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  assert.equal(r.updated, 1);
  assert.equal(db.faturalar.length, 1);
  assert.equal(db.faturalar[0].KolaybiExternalId, 'kb-1');
});

test('aynı numaralı ama başka KolayBi kimlikli belge ezilmez', async () => {
  const mevcut = [{ FaturaId: 7, CompanyId: 2, FaturaKodu: 'ABC2026000001', KolaybiExternalId: 'baska' }];
  const { db, sql, pool } = makeFake({ faturalar: mevcut });
  const r = await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  assert.equal(r.created, 1);
  assert.equal(db.faturalar.length, 2);
  assert.equal(db.faturalar.find((f) => f.FaturaId === 7).KolaybiExternalId, 'baska');
});

test('şirketler birbirinden izole kalır', async () => {
  const { db, sql, pool } = makeFake();
  await upsertInvoice(pool, sql, 1, 'sale_invoice', row());
  await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  assert.equal(db.faturalar.length, 2);
  assert.deepEqual(db.faturalar.map((f) => f.CompanyId).sort(), [1, 2]);
});

test('satır yazımı patlarsa fatura ve eski satırlar geri alınır', async () => {
  const { db, sql, pool } = makeFake({ failOnDetail: true });
  await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  const before = JSON.stringify([db.faturalar, db.detay]);
  const bozuk = row({ grand_total: 999, products: [{ code: 'U1', quantity: 1, unit_price: 1 }, { code: 'BOZUK', quantity: 1, unit_price: 1 }] });
  await assert.rejects(() => upsertInvoice(pool, sql, 2, 'sale_invoice', bozuk), /satır hatası/);
  assert.equal(JSON.stringify([db.faturalar, db.detay]), before);
  assert.equal(db.rollbacks, 1);
});

test('KolaybiExternalId kolonu olmayan veritabanında eski davranışla (numara) çalışır', async () => {
  const { db, sql, pool } = makeFake({ withExternalColumn: false });
  await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  await upsertInvoice(pool, sql, 2, 'sale_invoice', row());
  assert.equal(db.faturalar.length, 1);
  assert.equal(db.faturalar[0].KolaybiExternalId, undefined);
});

test('kimliği veya numarası olmayan belge atlanır', async () => {
  const { db, sql, pool } = makeFake();
  const r = await upsertInvoice(pool, sql, 2, 'sale_invoice', { products: [] });
  assert.equal(r.skipped, 1);
  assert.equal(db.faturalar.length, 0);
  assert.equal(db.commits, 0);
});
