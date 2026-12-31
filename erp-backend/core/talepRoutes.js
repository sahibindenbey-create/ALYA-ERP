const express = require('express');
const { createAuthMiddleware, requirePermission } = require('./security');

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  r.use(createAuthMiddleware({ poolPromise, sql }));
  const run = async (req, inputs, query) => {
    const x = (await poolPromise).request().input('CompanyId', sql.Int, req.companyId);
    for (const [n, t, v] of inputs) x.input(n, t, v);
    return x.query(query);
  };
  const handle = (fn) => async (req, res) => {
    try { await fn(req, res); }
    catch (e) { res.status(500).json({ error: 'İşlem yapılamadı (057 numaralı SQL çalıştırıldı mı?)', detail: e.message }); }
  };
  const txt = (n, v, len) => [n, sql.NVarChar(len), String(v || '').trim().slice(0, len) || null];
  const num = (req, n, p) => [n, sql.Int, Number(req.params[p])];
  const done = (res, out, msg) => (out.rowsAffected.some((n) => n > 0) ? res.json({ success: true }) : res.status(409).json({ error: msg }));

  r.get('/', requirePermission('erp.read'), handle(async (req, res) => {
    const t = await run(req, [], 'SELECT * FROM dbo.TalepForm WHERE CompanyId=@CompanyId ORDER BY TalepId DESC;');
    const q = await run(req, [], 'SELECT * FROM dbo.TalepTeklif WHERE CompanyId=@CompanyId ORDER BY BirimFiyat;');
    res.json(t.recordset.map((x) => ({ ...x, teklifler: q.recordsets[0].filter((y) => y.TalepId === x.TalepId) })));
  }));

  r.post('/', requirePermission('erp.write'), handle(async (req, res) => {
    const b = req.body || {};
    if (!b.Urun || !b.TalepEden || !(Number(b.Miktar) > 0)) return res.status(400).json({ error: 'Ürün, miktar ve talep eden zorunlu' });
    await run(req, [txt('Urun', b.Urun, 250), ['Miktar', sql.Decimal(18, 2), Number(b.Miktar)], txt('Birim', b.Birim || 'Adet', 20),
      txt('TalepEden', b.TalepEden, 120), ['Tarih', sql.Date, b.IhtiyacTarihi || null], txt('Gerekce', b.Gerekce, 500)],
    'INSERT INTO dbo.TalepForm (CompanyId,Urun,Miktar,Birim,TalepEden,IhtiyacTarihi,Gerekce) VALUES (@CompanyId,@Urun,@Miktar,@Birim,@TalepEden,@Tarih,@Gerekce);');
    res.status(201).json({ success: true });
  }));

  r.put('/:id/karar', requirePermission('erp.approve'), handle(async (req, res) => {
    const out = await run(req, [num(req, 'Id', 'id'), txt('Durum', req.body?.onay === true ? 'Teklif Toplanıyor' : 'Reddedildi', 30)],
      "UPDATE dbo.TalepForm SET Durum=@Durum WHERE CompanyId=@CompanyId AND TalepId=@Id AND Durum=N'Onay Bekliyor';");
    done(res, out, 'Talep daha önce karara bağlanmış');
  }));

  r.post('/:id/teklif', requirePermission('erp.write'), handle(async (req, res) => {
    const b = req.body || {};
    if (!b.Tedarikci || !(Number(b.BirimFiyat) > 0)) return res.status(400).json({ error: 'Tedarikçi ve fiyat zorunlu' });
    const out = await run(req, [num(req, 'Id', 'id'), txt('Tedarikci', b.Tedarikci, 200), ['Fiyat', sql.Decimal(18, 4), Number(b.BirimFiyat)],
      txt('Para', ['TL', 'USD', 'EUR'].includes(b.ParaBirimi) ? b.ParaBirimi : 'TL', 3), ['Gun', sql.Int, parseInt(b.TeslimGun, 10) || null], txt('Notlar', b.Notlar, 500)],
    `INSERT INTO dbo.TalepTeklif (CompanyId,TalepId,Tedarikci,BirimFiyat,ParaBirimi,TeslimGun,Notlar)
     SELECT @CompanyId,@Id,@Tedarikci,@Fiyat,@Para,@Gun,@Notlar FROM dbo.TalepForm WHERE CompanyId=@CompanyId AND TalepId=@Id AND Durum=N'Teklif Toplanıyor';`);
    done(res, out, 'Bu talebe teklif eklenemez');
  }));

  r.put('/:id/satinal/:teklifId', requirePermission('erp.approve'), handle(async (req, res) => {
    const out = await run(req, [num(req, 'Id', 'id'), num(req, 'Teklif', 'teklifId')],
      `UPDATE dbo.TalepForm SET Durum=N'Satın Alma Onaylandı', SecilenTeklifId=@Teklif
       WHERE CompanyId=@CompanyId AND TalepId=@Id AND Durum=N'Teklif Toplanıyor'
       AND EXISTS(SELECT 1 FROM dbo.TalepTeklif WHERE CompanyId=@CompanyId AND TalepId=@Id AND TeklifId=@Teklif)
       AND (SELECT COUNT(DISTINCT LOWER(Tedarikci)) FROM dbo.TalepTeklif WHERE CompanyId=@CompanyId AND TalepId=@Id) >= 3;`);
    done(res, out, 'Satın alma onayı için en az 3 farklı tedarikçiden teklif gerekir');
  }));

  r.put('/:id/alindi', requirePermission('erp.write'), handle(async (req, res) => {
    const out = await run(req, [num(req, 'Id', 'id')],
      "UPDATE dbo.TalepForm SET Durum=N'Satın Alındı' WHERE CompanyId=@CompanyId AND TalepId=@Id AND Durum=N'Satın Alma Onaylandı';");
    done(res, out, 'Önce satın alma onayı gerekir');
  }));

  app.use('/api/satinalma-talep', r);
};
