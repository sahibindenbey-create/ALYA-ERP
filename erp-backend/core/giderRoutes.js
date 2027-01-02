const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { createAuthMiddleware, requirePermission } = require('./security');

module.exports = function (app, poolPromise, sql, uploadRoot) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  const dir = path.join(uploadRoot, 'gider');
  fs.mkdirSync(dir, { recursive: true });
  const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'application/pdf': '.pdf' };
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
    catch (e) { res.status(500).json({ error: 'İşlem yapılamadı (059 numaralı SQL çalıştırıldı mı?)', detail: e.message }); }
  };
  const txt = (n, v, len) => [n, sql.NVarChar(len), String(v || '').trim().slice(0, len) || null];
  const alanlar = (b) => [['Tarih', sql.Date, b.Tarih || null], txt('Satici', b.Satici, 200), txt('BelgeTuru', b.BelgeTuru || 'Fiş', 20), txt('BelgeNo', b.BelgeNo, 60),
    txt('Kategori', b.Kategori, 60), txt('OdemeSekli', b.OdemeSekli, 30), ['Tutar', sql.Decimal(18, 2), Number(b.Tutar) || null], ['Kdv', sql.Decimal(18, 2), Number(b.Kdv) || null], txt('Aciklama', b.Aciklama, 500)];
  const eksik = (b) => b.Durum === 'Onaylı' && (!b.Tarih || !b.Kategori || !(Number(b.Tutar) > 0) || Number(b.Kdv || 0) > Number(b.Tutar));

  r.get('/', requirePermission('erp.read'), handle(async (req, res) => {
    const ay = /^\d{4}-\d{2}$/.test(req.query.ay) ? `${req.query.ay}-01` : null;
    const out = await run(req, [['Ay', sql.Date, ay]], `SELECT * FROM dbo.GenelGider WHERE CompanyId=@CompanyId
      AND (Durum=N'Taslak' OR @Ay IS NULL OR (Tarih>=@Ay AND Tarih<DATEADD(MONTH,1,@Ay))) ORDER BY Durum DESC, Tarih DESC, GiderId DESC;`);
    res.json(out.recordset);
  }));

  r.post('/', requirePermission('erp.write'), upload.single('dosya'), handle(async (req, res) => {
    const b = req.body || {};
    const ozet = req.file ? crypto.createHash('sha256').update(fs.readFileSync(req.file.path)).digest('hex') : null;
    if (ozet) {
      const v = await run(req, [['Ozet', sql.Char(64), ozet]], 'SELECT TOP 1 GiderId FROM dbo.GenelGider WHERE CompanyId=@CompanyId AND DosyaOzeti=@Ozet;');
      if (v.recordset.length) { fs.unlinkSync(req.file.path); return res.status(409).json({ error: 'Bu fiş daha önce yüklenmiş' }); }
    }
    if (eksik(b)) return res.status(400).json({ error: 'Onay için tarih, kategori ve tutar gerekli; KDV tutarı aşamaz' });
    await run(req, [...alanlar(b), txt('Yol', req.file && `/uploads/gider/${req.file.filename}`, 300),
      txt('Ad', req.file && Buffer.from(req.file.originalname, 'latin1').toString('utf8'), 200), ['Ozet', sql.Char(64), ozet], txt('Durum', b.Durum === 'Onaylı' ? 'Onaylı' : 'Taslak', 12)],
    `INSERT INTO dbo.GenelGider (CompanyId,Tarih,Satici,BelgeTuru,BelgeNo,Kategori,OdemeSekli,Tutar,Kdv,Aciklama,DosyaYolu,DosyaAdi,DosyaOzeti,Durum)
     VALUES (@CompanyId,@Tarih,@Satici,@BelgeTuru,@BelgeNo,@Kategori,@OdemeSekli,@Tutar,@Kdv,@Aciklama,@Yol,@Ad,@Ozet,@Durum);`);
    res.status(201).json({ success: true });
  }));

  r.put('/:id', requirePermission('erp.write'), handle(async (req, res) => {
    const b = req.body || {};
    if (eksik(b)) return res.status(400).json({ error: 'Onay için tarih, kategori ve tutar gerekli; KDV tutarı aşamaz' });
    await run(req, [...alanlar(b), ['Id', sql.Int, Number(req.params.id)], txt('Durum', b.Durum === 'Onaylı' ? 'Onaylı' : 'Taslak', 12)],
      `UPDATE dbo.GenelGider SET Tarih=@Tarih,Satici=@Satici,BelgeTuru=@BelgeTuru,BelgeNo=@BelgeNo,Kategori=@Kategori,OdemeSekli=@OdemeSekli,
       Tutar=@Tutar,Kdv=@Kdv,Aciklama=@Aciklama,Durum=@Durum WHERE CompanyId=@CompanyId AND GiderId=@Id;`);
    res.json({ success: true });
  }));

  r.delete('/:id', requirePermission('erp.write'), handle(async (req, res) => {
    const out = await run(req, [['Id', sql.Int, Number(req.params.id)]],
      "DELETE FROM dbo.GenelGider OUTPUT DELETED.DosyaYolu WHERE CompanyId=@CompanyId AND GiderId=@Id AND Durum=N'Taslak';");
    if (!out.recordset.length) return res.status(409).json({ error: 'Yalnızca taslak gider silinebilir' });
    const yol = out.recordset[0].DosyaYolu;
    if (yol) fs.rm(path.join(dir, path.basename(yol)), { force: true }, () => {});
    res.json({ success: true });
  }));

  app.use('/api/genel-gider', r);
};
