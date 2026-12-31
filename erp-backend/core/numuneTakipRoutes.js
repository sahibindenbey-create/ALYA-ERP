const express = require('express');
const { createAuthMiddleware, requirePermission } = require('./security');

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  const run = async (req, inputs, query) => {
    const x = (await poolPromise).request().input('CompanyId', sql.Int, req.companyId);
    for (const [n, t, v] of inputs) x.input(n, t, v);
    return x.query(`EXEC sys.sp_set_session_context @key=N'CompanyId',@value=@CompanyId;
      BEGIN TRY ${query} EXEC sys.sp_set_session_context @key=N'CompanyId',@value=NULL; END TRY
      BEGIN CATCH EXEC sys.sp_set_session_context @key=N'CompanyId',@value=NULL; THROW; END CATCH;`);
  };
  const handle = (fn) => async (req, res) => {
    try { await fn(req, res); }
    catch (e) { res.status(500).json({ error: 'İşlem yapılamadı (058 numaralı SQL çalıştırıldı mı?)', detail: e.message }); }
  };

  r.get('/', requirePermission('erp.read'), handle(async (req, res) => {
    const out = await run(req, [], `SELECT s.SiparisId, s.SiparisKodu, s.SiparisTarihi, s.CariAdi, s.SiparisVeren,
        (SELECT STUFF((SELECT N', ' + d.UrunAdi + N' x ' + CONVERT(NVARCHAR(30), d.Miktar) FROM SiparisDetay d WHERE d.SiparisId=s.SiparisId FOR XML PATH(''), TYPE).value('.', 'NVARCHAR(MAX)'), 1, 2, N'')) AS Urunler,
        t.VerilmeTarihi, t.BeklenenTarih, t.GeriAlinmaTarihi, t.Notlar
      FROM Siparisler s LEFT JOIN dbo.NumuneTakip t ON t.CompanyId=@CompanyId AND t.SiparisId=s.SiparisId
      WHERE s.CompanyId=@CompanyId AND s.SiparisTipi=N'NUMUNE' ORDER BY s.SiparisId DESC;`);
    res.json(out.recordset);
  }));

  r.put('/:id', requirePermission('erp.write'), handle(async (req, res) => {
    const b = req.body || {};
    await run(req, [['Id', sql.Int, Number(req.params.id)], ['V', sql.Date, b.VerilmeTarihi || null], ['B', sql.Date, b.BeklenenTarih || null],
      ['G', sql.Date, b.GeriAlinmaTarihi || null], ['N', sql.NVarChar(500), String(b.Notlar || '').slice(0, 500) || null]],
    `DELETE FROM dbo.NumuneTakip WHERE CompanyId=@CompanyId AND SiparisId=@Id;
     INSERT INTO dbo.NumuneTakip (CompanyId,SiparisId,VerilmeTarihi,BeklenenTarih,GeriAlinmaTarihi,Notlar)
     SELECT @CompanyId,@Id,@V,@B,@G,@N FROM Siparisler WHERE CompanyId=@CompanyId AND SiparisId=@Id AND SiparisTipi=N'NUMUNE';`);
    res.json({ success: true });
  }));

  app.use('/api/numune-takip', r);
};
