const express = require('express');
const { createAuthMiddleware, requirePermission } = require('./security');
const { calculateNetProfit, validateSettings } = require('../marketplace-profit');

const MAX_ITEMS = 1000;
const fail = (res, e) => res.status(e.statusCode || 500).json({ success: false, error: e.message });
const httpError = (status, message) => Object.assign(new Error(message), { statusCode: status });

/*
 * POST /api/marketplace/profit-calc  (erp.read; veritabanına dokunmaz, yalnız hesaplar)
 * body: { settings:{ komisyonOrani, platformHizmetBedeli, platformHizmetBedeliKdvDahil, hizmetKdvOrani,
 *                    kargoTarifesi:[{desiMin,desiMax,ucret,fiyatMin?,fiyatMax?}], kargoUcretleriKdvDahil, maliyetKdvDahil },
 *         items:[{ ad?, sku?, satisFiyati(KDV dahil), kdvOrani, birimMaliyet, desi | kargoUcreti, komisyonOrani? }] }
 */
function createProfitCalcHandler() {
  return (req, res) => {
    try {
      const { items, settings = {} } = req.body || {};
      if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) throw httpError(400, `items 1 ile ${MAX_ITEMS} arasında kalem içermelidir.`);
      if (typeof settings !== 'object' || settings === null || Array.isArray(settings)) throw httpError(400, 'settings nesne olmalıdır.');
      const { errors } = validateSettings(settings);
      if (errors.length) throw httpError(400, errors.join(' '));
      const sonuclar = items.map((it, i) => ({ sira: i, ad: it?.ad ?? null, sku: it?.sku ?? null, ...calculateNetProfit(it || {}, settings) }));
      res.json({
        success: true,
        sonuclar,
        ozet: {
          kalemSayisi: sonuclar.length,
          hesaplanan: sonuclar.filter((x) => x.netKar !== null).length,
          eksikVeriliOlan: sonuclar.filter((x) => x.netKar === null).length,
          zarardaOlan: sonuclar.filter((x) => x.netKar !== null && x.netKar < 0).length
        }
      });
    } catch (e) { fail(res, e); }
  };
}

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  r.post('/profit-calc', requirePermission('erp.read'), createProfitCalcHandler());
  app.use('/api/marketplace', r);
};
module.exports.createProfitCalcHandler = createProfitCalcHandler;
