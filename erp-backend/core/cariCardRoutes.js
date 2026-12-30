const express = require('express');
const { createAuthMiddleware, requirePermission } = require('./security');

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));

  const run = async (req, inputs, query) => {
    const x = (await poolPromise).request().input('CompanyId', sql.Int, req.companyId);
    for (const [name, type, value] of inputs) x.input(name, type, value);
    return x.query(`EXEC sys.sp_set_session_context @key=N'CompanyId',@value=@CompanyId;
      BEGIN TRY ${query} EXEC sys.sp_set_session_context @key=N'CompanyId',@value=NULL; END TRY
      BEGIN CATCH EXEC sys.sp_set_session_context @key=N'CompanyId',@value=NULL; THROW; END CATCH;`);
  };
  const id = (v) => [ 'CariId', sql.Int, Number(v) ];
  const fail = (res, e) => res.status(500).json({ error: 'İşlem yapılamadı (053 numaralı SQL çalıştırıldı mı?)', detail: e.message });

  r.get('/:cariId', requirePermission('erp.read'), async (req, res) => {
    try {
      const kayit = await run(req, [id(req.params.cariId)],
        'SELECT * FROM dbo.CariKartKayit WHERE CompanyId=@CompanyId AND CariId=@CariId ORDER BY KayitId DESC;');
      const geciken = await run(req, [id(req.params.cariId)],
        `SELECT f.FaturaKodu, f.VadeTarihi, f.GenelToplam, DATEDIFF(DAY, f.VadeTarihi, GETDATE()) AS Gun
         FROM Faturalar f JOIN CariListesi c ON c.CariKodu = f.CariKodu
         WHERE c.CompanyId=@CompanyId AND f.CompanyId=@CompanyId AND c.CariId=@CariId AND f.Yon=N'Satış' AND f.IsActive=1 AND f.Durum IN (N'Bekliyor', N'Gecikti')
           AND f.VadeTarihi < CAST(GETDATE() AS DATE) ORDER BY f.VadeTarihi;`);
      res.json({ kayitlar: kayit.recordset, geciken: geciken.recordset });
    } catch (e) { fail(res, e); }
  });

  r.post('/:cariId', requirePermission('erp.write'), async (req, res) => {
    const b = req.body || {};
    const metin = (v, n) => String(v || '').trim().slice(0, n) || null;
    if (!['Banka', 'Kart', 'Çek', 'Not'].includes(b.Tur)) return res.status(400).json({ error: 'Geçersiz tür' });
    // Tam kart numarası hiçbir alana yazılamaz (IBAN yalnızca banka kaydında)
    const serbest = [b.BankaAdi, b.Sahibi, b.Aciklama, b.Tur === 'Banka' ? '' : b.Bilgi];
    if (serbest.some((v) => /(\d[ .-]?){13,19}/.test(String(v || '')))) return res.status(400).json({ error: 'Kart numarası kaydedilemez, yalnızca son 4 hane.' });
    if (b.SonDort && !/^\d{4}$/.test(b.SonDort)) return res.status(400).json({ error: 'Son 4 hane 4 rakam olmalı' });
    try {
      const out = await run(req, [
        id(req.params.cariId), ['Tur', sql.NVarChar(10), b.Tur], ['BankaAdi', sql.NVarChar(100), metin(b.BankaAdi, 100)],
        ['Bilgi', sql.NVarChar(100), metin(b.Bilgi, 100)], ['SonDort', sql.Char(4), b.SonDort || null],
        ['Sahibi', sql.NVarChar(120), metin(b.Sahibi, 120)], ['Tutar', sql.Decimal(18, 2), b.Tutar ? Number(b.Tutar) : null],
        ['VadeTarihi', sql.Date, b.VadeTarihi || null], ['Aciklama', sql.NVarChar(500), metin(b.Aciklama, 500)],
      ], `INSERT INTO dbo.CariKartKayit (CompanyId,CariId,Tur,BankaAdi,Bilgi,SonDort,Sahibi,Tutar,VadeTarihi,Aciklama)
          SELECT @CompanyId,@CariId,@Tur,@BankaAdi,@Bilgi,@SonDort,@Sahibi,@Tutar,@VadeTarihi,@Aciklama
          FROM CariListesi WHERE CompanyId=@CompanyId AND CariId=@CariId;`);
      if (!out.rowsAffected.some((n) => n > 0)) return res.status(404).json({ error: 'Cari bulunamadı' });
      res.status(201).json({ success: true });
    } catch (e) { fail(res, e); }
  });

  r.delete('/:cariId/:kayitId', requirePermission('erp.write'), async (req, res) => {
    try {
      await run(req, [id(req.params.cariId), ['KayitId', sql.Int, Number(req.params.kayitId)]],
        'DELETE FROM dbo.CariKartKayit WHERE CompanyId=@CompanyId AND CariId=@CariId AND KayitId=@KayitId;');
      res.json({ success: true });
    } catch (e) { fail(res, e); }
  });

  app.use('/api/cari-kart', r);
};
