const express = require('express');
const { createAuthMiddleware, requirePermission } = require('./security');

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  const request = async (req) => (await poolPromise).request()
    .input('CompanyId', sql.Int, req.companyId).input('UrunId', sql.Int, Number(req.params.urunId));
  const fail = (res, e) => res.status(500).json({ error: 'Sevk bilgisi işlenemedi (054 numaralı SQL çalıştırıldı mı?)', detail: e.message });

  r.get('/:urunId', requirePermission('erp.read'), async (req, res) => {
    try {
      const out = await (await request(req)).query('SELECT SevkSekli, AmbalajAdedi, IndirmeSekli FROM dbo.UrunSevk WHERE CompanyId=@CompanyId AND UrunId=@UrunId;');
      res.json(out.recordset[0] || null);
    } catch (e) { fail(res, e); }
  });

  r.put('/:urunId', requirePermission('erp.write'), async (req, res) => {
    const { SevkSekli, AmbalajAdedi, IndirmeSekli } = req.body || {};
    try {
      const x = (await request(req))
        .input('SevkSekli', sql.NVarChar(20), SevkSekli || null)
        .input('AmbalajAdedi', sql.Decimal(18, 2), AmbalajAdedi ? Number(AmbalajAdedi) : null)
        .input('IndirmeSekli', sql.NVarChar(20), IndirmeSekli || null);
      await x.query(`DELETE FROM dbo.UrunSevk WHERE CompanyId=@CompanyId AND UrunId=@UrunId;
        IF @SevkSekli IS NOT NULL
          INSERT INTO dbo.UrunSevk (CompanyId,UrunId,SevkSekli,AmbalajAdedi,IndirmeSekli)
          SELECT @CompanyId,@UrunId,@SevkSekli,@AmbalajAdedi,@IndirmeSekli FROM Urunler WHERE CompanyId=@CompanyId AND UrunId=@UrunId;`);
      res.json({ success: true });
    } catch (e) { fail(res, e); }
  });

  app.use('/api/urun-sevk', r);
};
