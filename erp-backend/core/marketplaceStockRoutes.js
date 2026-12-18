const express = require('express');
const { createAuthMiddleware, requirePermission } = require('./security');
const { buildStockPlan } = require('../marketplace-stock-plan');

const fail = (res, e) => res.status(e.statusCode || 500).json({ success: false, error: e.message });

/* GET /api/marketplace/stock-plan?channelId=  -> kanal için pazaryerine yayınlanacak stok planı (DRY-RUN, yazma yok) */
function createStockPlanHandler({ poolPromise, sql }) {
  return async (req, res) => {
    try {
      const channelId = Number(req.query?.channelId);
      if (!Number.isInteger(channelId) || channelId <= 0) {
        return res.status(400).json({ success: false, error: 'Geçerli channelId zorunludur.' });
      }
      const pool = await poolPromise;
      const ch = await pool.request().input('C', sql.Int, req.companyId).input('K', sql.BigInt, channelId)
        .query(`SELECT KanalId,KanalKodu,KanalAdi,StokPayiYuzde,IsActive,SonStokSenkronu FROM dbo.PazaryeriKanallariV2 WHERE CompanyId=@C AND KanalId=@K`);
      const channel = ch.recordset[0];
      if (!channel) return res.status(404).json({ success: false, error: 'Kanal bulunamadı.' });

      const map = await pool.request().input('C', sql.Int, req.companyId).input('K', sql.BigInt, channelId)
        .query(`SELECT e.HariciSku,e.UrunId,v.UrunKodu,v.UrunAdi,v.SatilabilirStok,v.RezerveStok,v.AcikSatisMiktari
                FROM dbo.PazaryeriUrunEslemeleriV2 e
                LEFT JOIN dbo.vw_SatilabilirStokV2 v ON v.CompanyId=e.CompanyId AND v.UrunId=e.UrunId
                WHERE e.CompanyId=@C AND e.KanalId=@K AND e.IsActive=1
                ORDER BY e.HariciSku`);
      const plan = buildStockPlan({ channel, rows: map.recordset });
      res.json({
        success: true,
        dryRun: true,
        channel: { KanalId: channel.KanalId, KanalKodu: channel.KanalKodu, KanalAdi: channel.KanalAdi, IsActive: !!channel.IsActive, SonStokSenkronu: channel.SonStokSenkronu },
        ...plan
      });
    } catch (e) { fail(res, e); }
  };
}

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  r.get('/stock-plan', requirePermission('erp.read'), createStockPlanHandler({ poolPromise, sql }));
  app.use('/api/marketplace', r);
};
module.exports.createStockPlanHandler = createStockPlanHandler;
