const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { createAuthMiddleware, requirePermission } = require('./security');

module.exports = function (app, poolPromise, sql, uploadRoot) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  const dir = path.join(uploadRoot, 'fason');
  fs.mkdirSync(dir, { recursive: true });
  const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
  const upload = multer({
    storage: multer.diskStorage({ destination: dir, filename: (q, f, cb) => cb(null, crypto.randomUUID() + EXT[f.mimetype]) }),
    limits: { fileSize: 10 * 1024 * 1024 }, fileFilter: (q, f, cb) => cb(null, Boolean(EXT[f.mimetype])),
  });
  const run = async (req, inputs, query) => {
    const x = (await poolPromise).request().input('CompanyId', sql.Int, req.companyId);
    for (const [n, t, v] of inputs) x.input(n, t, v);
    return x.query(query);
  };
  const handle = (fn) => async (req, res) => {
    try { await fn(req, res); }
    catch (e) { res.status(500).json({ error: 'İşlem yapılamadı (055 numaralı SQL çalıştırıldı mı?)', detail: e.message }); }
  };
  const txt = (n, v, len) => [n, sql.NVarChar(len), String(v || '').trim().slice(0, len) || null];
  const sid = (req) => ['SartnameId', sql.Int, Number(req.params.id)];

  r.get('/', requirePermission('erp.read'), handle(async (req, res) => {
    const s = await run(req, [], 'SELECT * FROM dbo.FasonSartname WHERE CompanyId=@CompanyId ORDER BY SartnameId DESC;');
    const t = await run(req, [], 'SELECT * FROM dbo.FasonTeklif WHERE CompanyId=@CompanyId ORDER BY TeklifTarihi DESC, TeklifId DESC;');
    res.json(s.recordset.map((x) => ({ ...x, teklifler: t.recordset.filter((y) => y.SartnameId === x.SartnameId) })));
  }));

  r.post('/', requirePermission('erp.write'), handle(async (req, res) => {
    const b = req.body || {};
    if (!b.Baslik || !b.Urun || !b.Islem || !(Number(b.Miktar) > 0)) return res.status(400).json({ error: 'Başlık, ürün, işlem ve miktar zorunlu' });
    await run(req, [txt('Baslik', b.Baslik, 150), txt('Urun', b.Urun, 200), txt('Islem', b.Islem, 300), ['Miktar', sql.Decimal(18, 2), Number(b.Miktar)],
      txt('Birim', b.Birim || 'Adet', 10), ['Termin', sql.Date, b.Termin || null], txt('GidisSekli', b.GidisSekli, 150), txt('DonusSekli', b.DonusSekli, 150),
      txt('OdemeTakvimi', b.OdemeTakvimi, 500), txt('Detay', b.Detay, 2000)],
    `INSERT INTO dbo.FasonSartname (CompanyId,Baslik,Urun,Islem,Miktar,Birim,Termin,GidisSekli,DonusSekli,OdemeTakvimi,Detay)
     VALUES (@CompanyId,@Baslik,@Urun,@Islem,@Miktar,@Birim,@Termin,@GidisSekli,@DonusSekli,@OdemeTakvimi,@Detay);`);
    res.status(201).json({ success: true });
  }));

  r.post('/:id/teklif', requirePermission('erp.write'), handle(async (req, res) => {
    const b = req.body || {};
    if (!b.Fasoncu || !(Number(b.BirimFiyat) > 0) || !b.TeklifTarihi) return res.status(400).json({ error: 'Fasoncu, fiyat ve tarih zorunlu' });
    await run(req, [sid(req), txt('Fasoncu', b.Fasoncu, 200), ['BirimFiyat', sql.Decimal(18, 4), Number(b.BirimFiyat)],
      txt('ParaBirimi', ['TL', 'USD', 'EUR'].includes(b.ParaBirimi) ? b.ParaBirimi : 'TL', 3), ['TeklifTarihi', sql.Date, b.TeklifTarihi],
      ['TeslimGun', sql.Int, b.TeslimGun ? parseInt(b.TeslimGun, 10) : null], txt('Notlar', b.Notlar, 500)],
    `INSERT INTO dbo.FasonTeklif (CompanyId,SartnameId,Fasoncu,BirimFiyat,ParaBirimi,TeklifTarihi,TeslimGun,Notlar)
     SELECT @CompanyId,@SartnameId,@Fasoncu,@BirimFiyat,@ParaBirimi,@TeklifTarihi,@TeslimGun,@Notlar
     FROM dbo.FasonSartname WHERE CompanyId=@CompanyId AND SartnameId=@SartnameId;`);
    res.status(201).json({ success: true });
  }));

  r.put('/:id/teklif/:teklifId/sec', requirePermission('erp.write'), handle(async (req, res) => {
    await run(req, [sid(req), ['TeklifId', sql.Int, Number(req.params.teklifId)]],
      'UPDATE dbo.FasonTeklif SET Secildi = CASE WHEN TeklifId=@TeklifId THEN 1 ELSE 0 END WHERE CompanyId=@CompanyId AND SartnameId=@SartnameId;');
    res.json({ success: true });
  }));

  r.post('/:id/resim/:tur', requirePermission('erp.write'), upload.single('resim'), handle(async (req, res) => {
    const kolon = { oncesi: 'OncesiDosya', sonrasi: 'SonrasiDosya' }[req.params.tur];
    if (!req.file || !kolon) return res.status(400).json({ error: 'JPG, PNG veya WEBP resim seçin' });
    await run(req, [sid(req), txt('Yol', `/uploads/fason/${req.file.filename}`, 300)],
      `UPDATE dbo.FasonSartname SET ${kolon}=@Yol WHERE CompanyId=@CompanyId AND SartnameId=@SartnameId;`);
    res.json({ success: true });
  }));

  app.use('/api/fason-sartname', r);
};
