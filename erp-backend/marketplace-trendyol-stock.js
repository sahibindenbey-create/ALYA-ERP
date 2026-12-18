/*
 * Trendyol stok gönderimi (updatePriceAndInventory) - istemci + seçim + çalıştırıcı.
 * Resmi dokümana göre (developers.trendyol.com):
 *  - POST {base}/integration/inventory/sellers/{sellerId}/products/price-and-inventory, body {items:[{barcode,quantity}]}
 *  - en fazla 1000 kalem / istek; stok en fazla 20.000; aynı istek 15 dk içinde tekrar atılırsa hata döner
 *  - cevap yalnız batchRequestId; sonuç GET {base}/integration/product/sellers/{sellerId}/products/batch-requests/{id}
 *    ile (4 saat boyunca) kalem bazında okunur
 * Yalnızca stok gönderilir; fiyat alanları HİÇ gönderilmez.
 */
const MAX_ITEMS_PER_REQUEST = 1000;
const MAX_STOCK = 20000;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 5000;
const DUPLICATE_MARK = '15 dakika';
const trunc = (s, n) => String(s ?? '').slice(0, n);

function createTrendyolInventoryClient({ env = process.env, fetchImpl = (...a) => fetch(...a) } = {}) {
  function config() {
    const sellerId = env.TRENDYOL_SELLER_ID, apiKey = env.TRENDYOL_API_KEY, apiSecret = env.TRENDYOL_API_SECRET;
    if (!sellerId || !apiKey || !apiSecret) {
      throw Object.assign(new Error('Trendyol API bilgileri .env içinde tanımlı değil.'), { statusCode: 503 });
    }
    return {
      sellerId,
      baseUrl: (env.TRENDYOL_BASE_URL || 'https://apigw.trendyol.com').replace(/\/$/, ''),
      auth: 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')
    };
  }
  async function call(method, url, auth, sellerId, body) {
    const response = await fetchImpl(url, {
      method,
      headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': `${sellerId} - ALYA-ERP` },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });
    const text = await response.text();
    let json; try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: trunc(text, 500) }; }
    if (!response.ok) {
      const message = json?.message || json?.errors?.[0]?.message || `Trendyol HTTP ${response.status}`;
      throw Object.assign(new Error(trunc(message, 400)), { statusCode: 502, upstreamStatus: response.status });
    }
    return json;
  }
  return {
    async pushInventory(items) {
      if (!Array.isArray(items) || items.length === 0) throw new Error('Gönderilecek kalem yok.');
      if (items.length > MAX_ITEMS_PER_REQUEST) throw new Error(`Bir istekte en fazla ${MAX_ITEMS_PER_REQUEST} kalem gönderilebilir.`);
      const c = config();
      const json = await call('POST', `${c.baseUrl}/integration/inventory/sellers/${encodeURIComponent(c.sellerId)}/products/price-and-inventory`, c.auth, c.sellerId,
        { items: items.map((i) => ({ barcode: String(i.barcode), quantity: Number(i.quantity) })) });
      if (!json.batchRequestId) throw Object.assign(new Error('Trendyol cevabında batchRequestId yok.'), { statusCode: 502 });
      return { batchRequestId: String(json.batchRequestId) };
    },
    async getBatchResult(batchRequestId) {
      const c = config();
      return call('GET', `${c.baseUrl}/integration/product/sellers/${encodeURIComponent(c.sellerId)}/products/batch-requests/${encodeURIComponent(batchRequestId)}`, c.auth, c.sellerId);
    }
  };
}

/* Plan kalemlerinden gerçekten gönderilecekleri seçer (saf fonksiyon). */
function selectChanges(items, stateByBarcode, { barcodes = null, limit = DEFAULT_LIMIT } = {}) {
  const wanted = barcodes ? new Set(barcodes.map((b) => String(b).trim())) : null;
  const barcodeOf = (it) => (it.HariciBarkod == null ? '' : String(it.HariciBarkod).trim());
  const count = new Map();
  for (const it of items) { const b = barcodeOf(it); if (b) count.set(b, (count.get(b) || 0) + 1); }

  const toSend = [];
  const skipped = { barkodYok: [], tekrarlananBarkod: [], anomali: [], degismedi: 0, filtreDisi: 0 };
  for (const it of items) {
    const b = barcodeOf(it);
    if (!b) { skipped.barkodYok.push(it.HariciSku); continue; }
    if (wanted && !wanted.has(b)) { skipped.filtreDisi++; continue; }
    if (count.get(b) > 1) { if (!skipped.tekrarlananBarkod.includes(b)) skipped.tekrarlananBarkod.push(b); continue; }
    const warn = it.Uyarilar || [];
    if (warn.includes('STOK_KAYDI_YOK') || warn.includes('NEGATIF_STOK')) { skipped.anomali.push(b); continue; }
    const quantity = Math.min(MAX_STOCK, Math.max(0, Math.trunc(Number(it.GonderilecekMiktar) || 0)));
    const st = stateByBarcode.get(b);
    if (st && st.GonderilenMiktar === quantity && (st.Durum === 'Gönderildi' || st.Durum === 'Başarılı')) { skipped.degismedi++; continue; }
    toSend.push({ barcode: b, quantity, hariciSku: it.HariciSku, kapatildi: Number(it.GonderilecekMiktar) > MAX_STOCK });
  }
  return { toSend: toSend.slice(0, limit), kalan: Math.max(0, toSend.length - limit), skipped };
}

const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
const err = (status, message) => Object.assign(new Error(message), { statusCode: status });

const UPSERT_STATE = `MERGE dbo.PazaryeriStokDurumuV2 WITH (HOLDLOCK) AS t
 USING (SELECT j.b AS HariciBarkod, j.q AS Miktar FROM OPENJSON(@J) WITH (b NVARCHAR(120) '$.b', q INT '$.q') j) AS s
 ON t.CompanyId=@C AND t.KanalId=@K AND t.HariciBarkod=s.HariciBarkod
 WHEN MATCHED THEN UPDATE SET GonderilenMiktar=s.Miktar,Durum=N'Gönderildi',BatchRequestId=@B,HataMesaji=NULL,GonderimTarihi=SYSUTCDATETIME(),UpdatedAt=SYSUTCDATETIME()
 WHEN NOT MATCHED THEN INSERT (CompanyId,KanalId,HariciBarkod,GonderilenMiktar,Durum,BatchRequestId) VALUES (@C,@K,s.HariciBarkod,s.Miktar,N'Gönderildi',@B);`;

async function runStockPush({ pool, sql, client, companyId, channel, planItems, options = {}, userId = null, operationKey }) {
  const { dryRun = true, barcodes = null, limit = DEFAULT_LIMIT } = options;
  const stateRs = await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channel.KanalId)
    .query(`SELECT HariciBarkod,GonderilenMiktar,Durum FROM dbo.PazaryeriStokDurumuV2 WHERE CompanyId=@C AND KanalId=@K`);
  const state = new Map(stateRs.recordset.map((r) => [String(r.HariciBarkod), r]));
  const sel = selectChanges(planItems, state, { barcodes, limit });
  const base = {
    dryRun, gonderilecek: sel.toSend.length, kalan: sel.kalan,
    atlanan: { barkodYok: sel.skipped.barkodYok.length, tekrarlananBarkod: sel.skipped.tekrarlananBarkod.length, anomali: sel.skipped.anomali.length, degismedi: sel.skipped.degismedi, filtreDisi: sel.skipped.filtreDisi },
    ornekler: sel.toSend.slice(0, 20).map(({ barcode, quantity, kapatildi }) => ({ barcode, quantity, ...(kapatildi ? { kapatildi: true } : {}) }))
  };
  if (dryRun || sel.toSend.length === 0) return { ...base, gonderilen: 0, hatalar: [] };

  const running = await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channel.KanalId)
    .query(`SELECT TOP 1 SenkronId FROM dbo.PazaryeriSenkronizasyonlariV2 WHERE CompanyId=@C AND KanalId=@K AND IslemTipi=N'STOK_GONDER' AND Durum=N'Çalışıyor' AND CreatedAt>DATEADD(MINUTE,-15,SYSUTCDATETIME())`);
  if (running.recordset.length) throw err(409, 'Bu kanal için çalışan bir stok gönderimi var (15 dakika içinde başlamış).');

  let syncId;
  try {
    const ins = await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channel.KanalId).input('I', sql.NVarChar(100), trunc(operationKey, 100)).input('U', sql.Int, userId)
      .query(`INSERT dbo.PazaryeriSenkronizasyonlariV2(CompanyId,KanalId,IslemTipi,Durum,IslemAnahtari,CreatedBy) OUTPUT INSERTED.SenkronId VALUES(@C,@K,N'STOK_GONDER',N'Çalışıyor',@I,@U)`);
    syncId = ins.recordset[0].SenkronId;
  } catch (e) {
    if (e.number === 2627 || e.number === 2601) throw err(409, 'Bu operationKey daha önce kullanılmış.');
    throw e;
  }

  const batches = []; const hatalar = []; let gonderilen = 0; let tekrarReddedilen = 0;
  for (const part of chunk(sel.toSend, MAX_ITEMS_PER_REQUEST)) {
    let batchRequestId;
    try {
      ({ batchRequestId } = await client.pushInventory(part));
    } catch (e) {
      if (String(e.message).includes(DUPLICATE_MARK)) { tekrarReddedilen += part.length; continue; }
      hatalar.push(trunc(e.message, 300)); break;
    }
    try {
      await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channel.KanalId).input('B', sql.NVarChar(100), batchRequestId)
        .input('J', sql.NVarChar(sql.MAX), JSON.stringify(part.map((p) => ({ b: p.barcode, q: p.quantity })))).query(UPSERT_STATE);
    } catch (e) {
      hatalar.push(`Trendyol'a gönderildi (batchRequestId=${batchRequestId}) ancak durum kaydı yazılamadı: ${trunc(e.message, 200)}`); batches.push(batchRequestId); gonderilen += part.length; break;
    }
    batches.push(batchRequestId); gonderilen += part.length;
  }

  const durum = hatalar.length === 0 ? 'Tamamlandı' : (gonderilen === 0 ? 'Hatalı' : 'Kısmi');
  await pool.request().input('S', sql.BigInt, syncId).input('D', sql.NVarChar(20), durum).input('N', sql.Int, gonderilen).input('H', sql.NVarChar(1000), hatalar.length ? trunc(hatalar.join(' | '), 1000) : null)
    .query(`UPDATE dbo.PazaryeriSenkronizasyonlariV2 SET Durum=@D,KayitSayisi=@N,HataMesaji=@H,CompletedAt=SYSUTCDATETIME() WHERE SenkronId=@S`);
  if (gonderilen > 0) {
    await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channel.KanalId)
      .query(`UPDATE dbo.PazaryeriKanallariV2 SET SonStokSenkronu=SYSUTCDATETIME() WHERE CompanyId=@C AND KanalId=@K`);
  }
  return { ...base, syncId, durum, gonderilen, tekrarReddedilen, batchRequestIds: batches, hatalar };
}

/* Gönderilmiş (Gönderildi) toplu işlemlerin sonucunu Trendyol'dan okuyup kalem durumlarını günceller. */
async function verifyBatches({ pool, sql, client, companyId, channelId, maxBatches = 10 }) {
  const pending = await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channelId).input('N', sql.Int, maxBatches)
    .query(`SELECT TOP (@N) BatchRequestId FROM dbo.PazaryeriStokDurumuV2 WHERE CompanyId=@C AND KanalId=@K AND Durum=N'Gönderildi' AND BatchRequestId IS NOT NULL GROUP BY BatchRequestId ORDER BY MIN(GonderimTarihi)`);
  const results = [];
  for (const { BatchRequestId } of pending.recordset) {
    let body;
    try { body = await client.getBatchResult(BatchRequestId); }
    catch (e) { results.push({ batchRequestId: BatchRequestId, durum: 'DOGRULANAMADI', mesaj: trunc(e.message, 200) }); continue; }
    const rows = (body.items || []).map((i) => ({
      b: String(i.requestItem?.barcode ?? i.requestItem?.product?.barcode ?? ''),
      s: String(i.status || '').toUpperCase(),
      m: trunc((i.failureReasons || []).join('; '), 900)
    })).filter((r) => r.b && (r.s === 'SUCCESS' || r.s === 'FAILED'));
    if (rows.length) {
      await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channelId).input('B', sql.NVarChar(100), BatchRequestId).input('J', sql.NVarChar(sql.MAX), JSON.stringify(rows))
        .query(`UPDATE t SET Durum=CASE WHEN s.s=N'SUCCESS' THEN N'Başarılı' ELSE N'Hatalı' END,HataMesaji=CASE WHEN s.s=N'SUCCESS' THEN NULL ELSE NULLIF(s.m,N'') END,UpdatedAt=SYSUTCDATETIME()
                FROM dbo.PazaryeriStokDurumuV2 t JOIN OPENJSON(@J) WITH (b NVARCHAR(120) '$.b', s NVARCHAR(30) '$.s', m NVARCHAR(1000) '$.m') s
                ON t.CompanyId=@C AND t.KanalId=@K AND t.HariciBarkod=s.b AND t.BatchRequestId=@B AND t.Durum=N'Gönderildi'`);
    }
    results.push({ batchRequestId: BatchRequestId, durum: 'OKUNDU', basarili: rows.filter((r) => r.s === 'SUCCESS').length, hatali: rows.filter((r) => r.s === 'FAILED').length, bekleyen: (body.items || []).length - rows.length });
  }
  return { batchSayisi: results.length, sonuclar: results };
}

module.exports = { createTrendyolInventoryClient, selectChanges, runStockPush, verifyBatches, MAX_ITEMS_PER_REQUEST, MAX_STOCK, DEFAULT_LIMIT, MAX_LIMIT };
