const express = require('express');
const { createAuthMiddleware, requirePermission } = require('./security');

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  const run = async (req, inputs, query) => {
    const x = (await poolPromise).request().input('CompanyId', sql.Int, req.companyId);
    for (const [n, t, v] of inputs) x.input(n, t, v);
    return x.query(`SET XACT_ABORT ON; EXEC sys.sp_set_session_context @key=N'CompanyId',@value=@CompanyId;
      BEGIN TRY ${query} EXEC sys.sp_set_session_context @key=N'CompanyId',@value=NULL; END TRY
      BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK; EXEC sys.sp_set_session_context @key=N'CompanyId',@value=NULL; THROW; END CATCH;`);
  };
  const handle = (fn) => async (req, res) => {
    try { await fn(req, res); }
    catch (e) { res.status(500).json({ error: 'İşlem yapılamadı (056 numaralı SQL çalıştırıldı mı?)', detail: e.message }); }
  };

  r.get('/', requirePermission('erp.read'), handle(async (req, res) => {
    const bekleyen = await run(req, [], `SELECT TOP(200) SiparisId, SiparisKodu, SiparisTarihi, TeslimatTarihi, SiparisTipi, SiparisVeren, CariAdi, ToplamTutar
      FROM Siparisler WHERE CompanyId=@CompanyId AND OnayDurumu=N'Bekliyor' ORDER BY SiparisId DESC;`);
    const kalem = await run(req, [], `SELECT d.SiparisId, d.UrunAdi, d.Miktar, d.Birim FROM SiparisDetay d
      JOIN Siparisler s ON s.SiparisId=d.SiparisId WHERE s.CompanyId=@CompanyId AND s.OnayDurumu=N'Bekliyor';`);
    const emirler = await run(req, [], 'SELECT TOP(500) * FROM dbo.IsEmri WHERE CompanyId=@CompanyId ORDER BY IsEmriId DESC;');
    res.json({ bekleyen: bekleyen.recordset.map((s) => ({ ...s, kalemler: kalem.recordset.filter((k) => k.SiparisId === s.SiparisId) })), emirler: emirler.recordset });
  }));

  r.get('/rota', requirePermission('erp.read'), handle(async (req, res) => {
    const out = await run(req, [], `SELECT TOP(300) s.SiparisId, s.SiparisKodu, s.CariAdi, s.TeslimatTarihi, s.Durum,
        COALESCE(NULLIF(s.SevkiyatAdres, N''), c.SevkiyatAdresDetay) AS Adres,
        COALESCE(NULLIF(s.SevkiyatIlce, N''), c.SevkiyatIlce) AS Ilce,
        COALESCE(NULLIF(s.SevkiyatIl, N''), c.SevkiyatIl) AS Il
      FROM Siparisler s LEFT JOIN CariListesi c ON c.CompanyId=s.CompanyId AND c.CariKodu=s.CariKodu
      WHERE s.CompanyId=@CompanyId AND s.OnayDurumu=N'Onaylandı' ORDER BY s.TeslimatTarihi DESC, s.SiparisId DESC;`);
    res.json(out.recordset);
  }));

  r.post('/:id/karar', requirePermission('erp.approve'), handle(async (req, res) => {
    const onay = req.body?.onay === true;
    const out = await run(req, [['Id', sql.Int, Number(req.params.id)], ['Karar', sql.NVarChar(20), onay ? 'Onaylandı' : 'Reddedildi']],
      `DECLARE @n INT; BEGIN TRAN;
       UPDATE Siparisler SET OnayDurumu=@Karar WHERE CompanyId=@CompanyId AND SiparisId=@Id AND OnayDurumu=N'Bekliyor';
       SET @n=@@ROWCOUNT;
       IF @n=1 AND @Karar=N'Onaylandı'
         INSERT INTO dbo.IsEmri (CompanyId,SiparisId,SiparisKodu,CariAdi,UrunKodu,UrunAdi,Miktar,Birim,Termin)
         SELECT @CompanyId,s.SiparisId,s.SiparisKodu,s.CariAdi,d.UrunKodu,d.UrunAdi,d.Miktar,d.Birim,s.TeslimatTarihi
         FROM Siparisler s JOIN SiparisDetay d ON d.SiparisId=s.SiparisId WHERE s.CompanyId=@CompanyId AND s.SiparisId=@Id;
       COMMIT; SELECT @n AS n;`);
    if (!out.recordset?.[0]?.n) return res.status(409).json({ error: 'Sipariş daha önce karara bağlanmış' });
    res.json({ success: true });
  }));

  r.put('/is-emri/:id', requirePermission('erp.write'), handle(async (req, res) => {
    if (!['Bekliyor', 'Üretimde', 'Tamamlandı'].includes(req.body?.durum)) return res.status(400).json({ error: 'Geçersiz durum' });
    await run(req, [['Id', sql.Int, Number(req.params.id)], ['Durum', sql.NVarChar(20), req.body.durum]],
      'UPDATE dbo.IsEmri SET Durum=@Durum WHERE CompanyId=@CompanyId AND IsEmriId=@Id;');
    res.json({ success: true });
  }));

  app.use('/api/siparis-onay', r);
};
