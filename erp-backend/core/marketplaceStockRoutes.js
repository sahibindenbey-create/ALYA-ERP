const express = require('express');
const crypto = require('crypto');
const { createAuthMiddleware, requirePermission } = require('./security');
const { buildStockPlan } = require('../marketplace-stock-plan');
const { createTrendyolInventoryClient, runStockPush, verifyBatches, DEFAULT_LIMIT, MAX_LIMIT } = require('../marketplace-trendyol-stock');

const CONFIRM_PHRASE = 'TRENDYOL_STOK_GONDER';
const fail = (res, e) => res.status(e.statusCode || 500).json({ success: false, error: e.message });
const httpError = (status, message) => Object.assign(new Error(message), { statusCode: status });

/* Kanalı ve aktif eşlemelerinin stok planını okur (yalnız SELECT). */
async function loadChannelPlan({ pool, sql, companyId, channelId }) {
  const ch = await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channelId)
    .query(`SELECT KanalId,KanalKodu,KanalAdi,StokPayiYuzde,IsActive,SonStokSenkronu FROM dbo.PazaryeriKanallariV2 WHERE CompanyId=@C AND KanalId=@K`);
  const channel = ch.recordset[0];
  if (!channel) throw httpError(404, 'Kanal bulunamadı.');
  const map = await pool.request().input('C', sql.Int, companyId).input('K', sql.BigInt, channelId)
    .query(`SELECT e.HariciSku,e.HariciBarkod,e.UrunId,v.UrunKodu,v.UrunAdi,v.SatilabilirStok,v.RezerveStok,v.AcikSatisMiktari
            FROM dbo.PazaryeriUrunEslemeleriV2 e
            LEFT JOIN dbo.vw_SatilabilirStokV2 v ON v.CompanyId=e.CompanyId AND v.UrunId=e.UrunId
            WHERE e.CompanyId=@C AND e.KanalId=@K AND e.IsActive=1
            ORDER BY e.HariciSku`);
  return { channel, plan: buildStockPlan({ channel, rows: map.recordset }) };
}

const parseChannelId = (v) => {
  const id = Number(v);
  if (!Number.isInteger(id) || id <= 0) throw httpError(400, 'Geçerli channelId zorunludur.');
  return id;
};

/* GET /api/marketplace/stock-plan?channelId=  -> DRY-RUN, yazma yok */
function createStockPlanHandler({ poolPromise, sql }) {
  return async (req, res) => {
    try {
      const channelId = parseChannelId(req.query?.channelId);
      const { channel, plan } = await loadChannelPlan({ pool: await poolPromise, sql, companyId: req.companyId, channelId });
      res.json({
        success: true, dryRun: true,
        channel: { KanalId: channel.KanalId, KanalKodu: channel.KanalKodu, KanalAdi: channel.KanalAdi, IsActive: !!channel.IsActive, SonStokSenkronu: channel.SonStokSenkronu },
        ...plan
      });
    } catch (e) { fail(res, e); }
  };
}

/*
 * POST /api/marketplace/stock-push
 * Varsayılan DRY-RUN'dır (dryRun:false verilmedikçe Trendyol'a hiçbir şey gitmez).
 * Canlı gönderim için hepsi gerekir: TRENDYOL_STOCK_PUSH_ENABLED=true, TRENDYOL_COMPANY_ID=<bu şirket>,
 * aktif TRENDYOL kanalı, confirm='TRENDYOL_STOK_GONDER', core.admin yetkisi.
 */
function createStockPushHandler({ poolPromise, sql, client, env = process.env }) {
  return async (req, res) => {
    try {
      const body = req.body || {};
      const channelId = parseChannelId(body.channelId);
      const dryRun = body.dryRun !== false;
      const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(body.limit, 10) || DEFAULT_LIMIT));
      const barcodes = Array.isArray(body.barcodes) && body.barcodes.length ? body.barcodes.map(String).slice(0, 1000) : null;
      const pool = await poolPromise;
      const { channel, plan } = await loadChannelPlan({ pool, sql, companyId: req.companyId, channelId });
      if (channel.KanalKodu !== 'TRENDYOL') throw httpError(400, 'Stok gönderimi şu an yalnızca TRENDYOL kanalı için desteklenir.');
      if (!dryRun) {
        if (env.TRENDYOL_STOCK_PUSH_ENABLED !== 'true') throw httpError(403, 'Canlı stok gönderimi kapalı (TRENDYOL_STOCK_PUSH_ENABLED=true gerekir).');
        if (String(env.TRENDYOL_COMPANY_ID || '') !== String(req.companyId)) throw httpError(403, 'Trendyol API bilgileri bu şirkete tanımlı değil (TRENDYOL_COMPANY_ID).');
        if (!channel.IsActive) throw httpError(409, 'Kanal pasif.');
        if (body.confirm !== CONFIRM_PHRASE) throw httpError(400, `Canlı gönderim için confirm="${CONFIRM_PHRASE}" gerekir.`);
      }
      const operationKey = String(body.operationKey || crypto.randomUUID());
      const out = await runStockPush({
        pool, sql, client, companyId: req.companyId, channel, planItems: plan.items,
        options: { dryRun, barcodes, limit }, userId: req.auth?.userId ?? null, operationKey
      });
      res.json({ success: true, ...out });
    } catch (e) { fail(res, e); }
  };
}

/* POST /api/marketplace/stock-push/verify  -> gönderilmiş toplu işlemlerin sonucunu okur, kalem durumunu günceller */
function createStockVerifyHandler({ poolPromise, sql, client, env = process.env }) {
  return async (req, res) => {
    try {
      const channelId = parseChannelId(req.body?.channelId);
      const pool = await poolPromise;
      const { channel } = await loadChannelPlan({ pool, sql, companyId: req.companyId, channelId });
      if (channel.KanalKodu !== 'TRENDYOL') throw httpError(400, 'Yalnızca TRENDYOL kanalı için desteklenir.');
      if (String(env.TRENDYOL_COMPANY_ID || '') !== String(req.companyId)) throw httpError(403, 'Trendyol API bilgileri bu şirkete tanımlı değil (TRENDYOL_COMPANY_ID).');
      const out = await verifyBatches({ pool, sql, client, companyId: req.companyId, channelId });
      res.json({ success: true, ...out });
    } catch (e) { fail(res, e); }
  };
}

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  const client = createTrendyolInventoryClient();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  r.get('/stock-plan', requirePermission('erp.read'), createStockPlanHandler({ poolPromise, sql }));
  r.post('/stock-push', requirePermission('core.admin'), createStockPushHandler({ poolPromise, sql, client }));
  r.post('/stock-push/verify', requirePermission('core.admin'), createStockVerifyHandler({ poolPromise, sql, client }));
  app.use('/api/marketplace', r);
};
module.exports.createStockPlanHandler = createStockPlanHandler;
module.exports.createStockPushHandler = createStockPushHandler;
module.exports.createStockVerifyHandler = createStockVerifyHandler;
