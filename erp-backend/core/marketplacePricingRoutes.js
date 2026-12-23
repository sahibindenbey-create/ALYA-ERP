const express = require('express');
const { createAuthMiddleware, requirePermission } = require('./security');
const { writeAudit } = require('./coreService');
const { buildPricingTable, TABANLAR } = require('../marketplace-pricing');

const IMPORT_CONFIRM = 'FIYAT_CALISMASI_YUKLE';
const MAX_PRODUCTS = 5000;
const KANAL_RE = /^[A-Z0-9_]{2,40}$/;
const fail = (res, e) => res.status(e.statusCode || 500).json({ success: false, error: e.message });
const httpError = (status, message) => Object.assign(new Error(message), { statusCode: status });
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

function kanalKodu(v) {
  const k = String(v || '').toUpperCase();
  if (!KANAL_RE.test(k)) throw httpError(400, 'Geçersiz kanal kodu (A-Z, 0-9, _; 2-40 karakter).');
  return k;
}
const parseEk = (j) => { try { const a = JSON.parse(j || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const rowToChannel = (r) => ({
  kanalKodu: r.KanalKodu, kanalAdi: r.KanalAdi, komisyonTabani: r.KomisyonTabani ?? null, stopajOrani: Number(r.StopajOrani), iadeOrani: Number(r.IadeOrani),
  hizmetKdvOrani: Number(r.HizmetKdvOrani), platformUcreti: r.PlatformUcreti == null ? null : Number(r.PlatformUcreti), platformUcretiKdvDahil: !!r.PlatformUcretiKdvDahil,
  giderKdvIndirilebilir: !!r.GiderKdvIndirilebilir, kargoFirmasi: r.KargoFirmasi ?? null, ekKesintiler: parseEk(r.EkKesintilerJson), notlar: r.Notlar ?? null
});
const rowToProduct = (r) => ({
  urunKodu: r.UrunKodu, urunAdi: r.UrunAdi, desi: r.Desi == null ? null : Number(r.Desi), listeFiyatiKdvDahil: r.ListeFiyatiKdvDahil == null ? null : Number(r.ListeFiyatiKdvDahil),
  satisFiyatiKdvDahil: Number(r.SatisFiyatiKdvDahil), kdvOrani: Number(r.KdvOrani), komisyonOrani: Number(r.KomisyonOrani),
  birimMaliyetKdvHaric: r.BirimMaliyetKdvHaric == null ? null : Number(r.BirimMaliyetKdvHaric)
});

/* ---------- doğrulama ---------- */
const range = (v, min, max, name, { maxInclusive = true } = {}) => {
  if (!isNum(v) || v < min || (maxInclusive ? v > max : v >= max)) throw httpError(400, `${name} ${min} ile ${max} arasında bir sayı olmalıdır.`);
  return v;
};
function validateEk(list, name = 'ekKesintiler') {
  if (!Array.isArray(list) || list.length > 20) throw httpError(400, `${name} en fazla 20 kalemlik bir liste olmalıdır.`);
  return list.map((e, i) => {
    if (!e || typeof e !== 'object' || typeof e.ad !== 'string' || !e.ad.trim() || e.ad.length > 100) throw httpError(400, `${name}[${i}].ad zorunludur (en fazla 100 karakter).`);
    const hasOran = e.oran !== undefined && e.oran !== null, hasTutar = e.tutar !== undefined && e.tutar !== null;
    if (hasOran === hasTutar) throw httpError(400, `${name}[${i}] için yalnızca oran veya tutar verilmelidir.`);
    const out = { ad: e.ad.trim() };
    if (hasOran) out.oran = range(e.oran, 0, 100, `${name}[${i}].oran`); else out.tutar = range(e.tutar, 0, 1e9, `${name}[${i}].tutar`);
    if (e.kdvDahilMi !== undefined) { if (typeof e.kdvDahilMi !== 'boolean') throw httpError(400, `${name}[${i}].kdvDahilMi true/false olmalıdır.`); out.kdvDahilMi = e.kdvDahilMi; }
    return out;
  });
}
/* Ayar alanı -> { kolon, doğrulayıcı }. SQL yalnızca bu sabit kolon adlarından kurulur. */
const SETTING_FIELDS = {
  kanalAdi: ['KanalAdi', (v) => { if (v !== null && (typeof v !== 'string' || v.length > 100)) throw httpError(400, 'kanalAdi en fazla 100 karakter olmalıdır.'); return v; }],
  komisyonTabani: ['KomisyonTabani', (v) => { if (v !== null && !TABANLAR.includes(v)) throw httpError(400, 'komisyonTabani KDV_HARIC, KDV_DAHIL veya null olmalıdır.'); return v; }],
  stopajOrani: ['StopajOrani', (v) => range(v, 0, 100, 'stopajOrani', { maxInclusive: false })],
  iadeOrani: ['IadeOrani', (v) => range(v, 0, 100, 'iadeOrani')],
  hizmetKdvOrani: ['HizmetKdvOrani', (v) => range(v, 0, 100, 'hizmetKdvOrani')],
  platformUcreti: ['PlatformUcreti', (v) => (v === null ? null : range(v, 0, 1e9, 'platformUcreti'))],
  platformUcretiKdvDahil: ['PlatformUcretiKdvDahil', (v) => { if (typeof v !== 'boolean') throw httpError(400, 'platformUcretiKdvDahil true/false olmalıdır.'); return v; }],
  giderKdvIndirilebilir: ['GiderKdvIndirilebilir', (v) => { if (typeof v !== 'boolean') throw httpError(400, 'giderKdvIndirilebilir true/false olmalıdır.'); return v; }],
  kargoFirmasi: ['KargoFirmasi', (v) => { if (v !== null && (typeof v !== 'string' || !v.trim() || v.length > 60)) throw httpError(400, 'kargoFirmasi en fazla 60 karakter olmalıdır.'); return v; }],
  ekKesintiler: ['EkKesintilerJson', (v) => JSON.stringify(validateEk(v))],
  notlar: ['Notlar', (v) => { if (v !== null && (typeof v !== 'string' || v.length > 1000)) throw httpError(400, 'notlar en fazla 1000 karakter olmalıdır.'); return v; }]
};
const PRODUCT_FIELDS = {
  urunAdi: ['UrunAdi', (v) => { if (v !== null && (typeof v !== 'string' || v.length > 200)) throw httpError(400, 'urunAdi en fazla 200 karakter olmalıdır.'); return v; }],
  desi: ['Desi', (v) => (v === null ? null : range(v, 0, 100000, 'desi'))],
  listeFiyatiKdvDahil: ['ListeFiyatiKdvDahil', (v) => (v === null ? null : range(v, 0, 1e9, 'listeFiyatiKdvDahil'))],
  satisFiyatiKdvDahil: ['SatisFiyatiKdvDahil', (v) => { range(v, 0, 1e9, 'satisFiyatiKdvDahil'); if (v <= 0) throw httpError(400, 'satisFiyatiKdvDahil 0\'dan büyük olmalıdır.'); return v; }],
  kdvOrani: ['KdvOrani', (v) => range(v, 0, 100, 'kdvOrani')],
  komisyonOrani: ['KomisyonOrani', (v) => range(v, 0, 100, 'komisyonOrani', { maxInclusive: false })],
  birimMaliyetKdvHaric: ['BirimMaliyetKdvHaric', (v) => (v === null ? null : range(v, 0, 1e9, 'birimMaliyetKdvHaric'))]
};
function buildUpdate(body, fields) {
  const sets = []; const values = [];
  for (const [key, [col, check]] of Object.entries(fields)) {
    if (body[key] === undefined) continue;
    sets.push(col); values.push([col, check(body[key])]);
  }
  if (sets.length === 0) throw httpError(400, 'Güncellenecek alan verilmedi.');
  const unknown = Object.keys(body).filter((k) => !(k in fields));
  if (unknown.length) throw httpError(400, `Bilinmeyen alan(lar): ${unknown.join(', ')}`);
  return values;
}

/* ---------- veri erişimi ---------- */
async function loadChannel(pool, sql, companyId, kod) {
  const r = await pool.request().input('C', sql.Int, companyId).input('K', sql.NVarChar(40), kod)
    .query(`SELECT * FROM dbo.PazaryeriFiyatAyarlariV2 WHERE CompanyId=@C AND KanalKodu=@K`);
  return r.recordset[0] ? rowToChannel(r.recordset[0]) : null;
}

function createHandlers({ poolPromise, sql, audit }) {
  const doAudit = (req, actionCode, entityType, entityId, before, after) =>
    audit({ poolPromise, sql, companyId: req.companyId, userId: req.auth?.userId ?? null, actionCode, entityType, entityId, before, after, req });

  return {
    listChannels: async (req, res) => {
      try {
        const pool = await poolPromise;
        const r = await pool.request().input('C', sql.Int, req.companyId).query(
          `SELECT a.*,(SELECT COUNT(*) FROM dbo.PazaryeriFiyatUrunleriV2 u WHERE u.CompanyId=a.CompanyId AND u.KanalKodu=a.KanalKodu) AS UrunSayisi
           FROM dbo.PazaryeriFiyatAyarlariV2 a WHERE a.CompanyId=@C ORDER BY a.KanalKodu`);
        res.json({ success: true, kanallar: r.recordset.map((x) => ({ ...rowToChannel(x), urunSayisi: Number(x.UrunSayisi) })) });
      } catch (e) { fail(res, e); }
    },

    getTable: async (req, res) => {
      try {
        const kod = kanalKodu(req.params.kanalKodu);
        const pool = await poolPromise;
        const channel = await loadChannel(pool, sql, req.companyId, kod);
        if (!channel) throw httpError(404, 'Bu kanal için fiyat ayarı bulunamadı.');
        const prods = await pool.request().input('C', sql.Int, req.companyId).input('K', sql.NVarChar(40), kod)
          .query(`SELECT UrunKodu,UrunAdi,Desi,ListeFiyatiKdvDahil,SatisFiyatiKdvDahil,KdvOrani,KomisyonOrani,BirimMaliyetKdvHaric FROM dbo.PazaryeriFiyatUrunleriV2 WHERE CompanyId=@C AND KanalKodu=@K ORDER BY UrunKodu`);
        const cargo = await pool.request().input('C', sql.Int, req.companyId).input('K', sql.NVarChar(40), kod)
          .query(`SELECT UrunKodu,KargoFirmasi,TutarKdvHaric FROM dbo.PazaryeriKargoTutarlariV2 WHERE CompanyId=@C AND KanalKodu=@K`);
        const cargoByProduct = new Map();
        for (const c of cargo.recordset) { if (!cargoByProduct.has(c.UrunKodu)) cargoByProduct.set(c.UrunKodu, {}); cargoByProduct.get(c.UrunKodu)[c.KargoFirmasi] = Number(c.TutarKdvHaric); }
        const table = buildPricingTable({ channel, products: prods.recordset.map(rowToProduct), cargoByProduct });
        res.json({ success: true, kanal: channel, kargoFirmalari: [...new Set(cargo.recordset.map((c) => c.KargoFirmasi))].sort(), ...table });
      } catch (e) { fail(res, e); }
    },

    updateSettings: async (req, res) => {
      try {
        const kod = kanalKodu(req.params.kanalKodu);
        const values = buildUpdate(req.body || {}, SETTING_FIELDS);
        const pool = await poolPromise;
        const before = await loadChannel(pool, sql, req.companyId, kod);
        if (!before) throw httpError(404, 'Bu kanal için fiyat ayarı bulunamadı (önce içe aktarın).');
        const r = pool.request().input('C', sql.Int, req.companyId).input('K', sql.NVarChar(40), kod);
        values.forEach(([col, v], i) => r.input(`p${i}`, v));
        await r.query(`UPDATE dbo.PazaryeriFiyatAyarlariV2 SET ${values.map(([col], i) => `${col}=@p${i}`).join(',')},UpdatedAt=SYSUTCDATETIME() WHERE CompanyId=@C AND KanalKodu=@K`);
        const after = await loadChannel(pool, sql, req.companyId, kod);
        await doAudit(req, 'PAZARYERI_FIYAT_AYAR_GUNCELLE', 'PazaryeriFiyatAyarlariV2', kod, before, after);
        res.json({ success: true, kanal: after });
      } catch (e) { fail(res, e); }
    },

    updateProduct: async (req, res) => {
      try {
        const kod = kanalKodu(req.params.kanalKodu);
        const urunKodu = String(req.params.urunKodu || '').trim();
        if (!urunKodu || urunKodu.length > 60) throw httpError(400, 'Geçersiz ürün kodu.');
        const values = buildUpdate(req.body || {}, PRODUCT_FIELDS);
        const pool = await poolPromise;
        const sel = () => pool.request().input('C', sql.Int, req.companyId).input('K', sql.NVarChar(40), kod).input('U', sql.NVarChar(60), urunKodu)
          .query(`SELECT UrunKodu,UrunAdi,Desi,ListeFiyatiKdvDahil,SatisFiyatiKdvDahil,KdvOrani,KomisyonOrani,BirimMaliyetKdvHaric FROM dbo.PazaryeriFiyatUrunleriV2 WHERE CompanyId=@C AND KanalKodu=@K AND UrunKodu=@U`);
        const before = (await sel()).recordset[0];
        if (!before) throw httpError(404, 'Ürün bu kanalda bulunamadı.');
        const r = pool.request().input('C', sql.Int, req.companyId).input('K', sql.NVarChar(40), kod).input('U', sql.NVarChar(60), urunKodu);
        values.forEach(([col, v], i) => r.input(`p${i}`, v));
        await r.query(`UPDATE dbo.PazaryeriFiyatUrunleriV2 SET ${values.map(([col], i) => `${col}=@p${i}`).join(',')},UpdatedAt=SYSUTCDATETIME() WHERE CompanyId=@C AND KanalKodu=@K AND UrunKodu=@U`);
        const after = (await sel()).recordset[0];
        await doAudit(req, 'PAZARYERI_FIYAT_URUN_GUNCELLE', 'PazaryeriFiyatUrunleriV2', `${kod}/${urunKodu}`, rowToProduct(before), rowToProduct(after));
        res.json({ success: true, urun: rowToProduct(after) });
      } catch (e) { fail(res, e); }
    },

    importSeed: async (req, res) => {
      try {
        const body = req.body || {};
        const dryRun = body.dryRun !== false;
        const guncelle = body.mod === 'guncelle';
        const { channels, products, cargos } = validateImport(body);
        const pool = await poolPromise;
        const existing = await pool.request().input('C', sql.Int, req.companyId).query(`SELECT KanalKodu FROM dbo.PazaryeriFiyatAyarlariV2 WHERE CompanyId=@C`);
        const existingCodes = new Set(existing.recordset.map((x) => x.KanalKodu));
        const plan = {
          mod: guncelle ? 'guncelle' : 'ekle', kanalSayisi: channels.length, urunSatiri: products.length, kargoSatiri: cargos.length,
          yeniKanallar: channels.filter((c) => !existingCodes.has(c.kanalKodu)).map((c) => c.kanalKodu),
          mevcutKanallar: channels.filter((c) => existingCodes.has(c.kanalKodu)).map((c) => c.kanalKodu)
        };
        if (dryRun) return res.json({ success: true, dryRun: true, ...plan });
        if (body.confirm !== IMPORT_CONFIRM) throw httpError(400, `Uygulamak için confirm="${IMPORT_CONFIRM}" gerekir.`);

        const tx = new sql.Transaction(pool);
        await tx.begin();
        const counts = { kanalEklenen: 0, kanalGuncellenen: 0, urunEklenen: 0, urunGuncellenen: 0, kargoEklenen: 0, kargoGuncellenen: 0 };
        try {
          const rq = () => new sql.Request(tx);
          for (const c of channels) {
            const r = rq().input('C', sql.Int, req.companyId).input('K', sql.NVarChar(40), c.kanalKodu).input('N', sql.NVarChar(100), c.kanalAdi)
              .input('T', sql.NVarChar(10), c.komisyonTabani).input('S', sql.Decimal(9, 4), c.stopajOrani).input('I', sql.Decimal(9, 4), c.iadeOrani).input('H', sql.Decimal(9, 4), c.hizmetKdvOrani)
              .input('P', sql.Decimal(18, 4), c.platformUcreti).input('PK', sql.Bit, c.platformUcretiKdvDahil).input('G', sql.Bit, c.giderKdvIndirilebilir)
              .input('F', sql.NVarChar(60), c.kargoFirmasi).input('E', sql.NVarChar(sql.MAX), JSON.stringify(c.ekKesintiler)).input('NT', sql.NVarChar(1000), c.notlar);
            const out = await r.query(`MERGE dbo.PazaryeriFiyatAyarlariV2 WITH (HOLDLOCK) AS t USING (SELECT @C AS C,@K AS K) s ON t.CompanyId=s.C AND t.KanalKodu=s.K
              ${guncelle ? `WHEN MATCHED THEN UPDATE SET KanalAdi=@N,KomisyonTabani=@T,StopajOrani=@S,IadeOrani=@I,HizmetKdvOrani=@H,PlatformUcreti=@P,PlatformUcretiKdvDahil=@PK,GiderKdvIndirilebilir=@G,KargoFirmasi=@F,EkKesintilerJson=@E,Notlar=@NT,UpdatedAt=SYSUTCDATETIME()` : ''}
              WHEN NOT MATCHED THEN INSERT (CompanyId,KanalKodu,KanalAdi,KomisyonTabani,StopajOrani,IadeOrani,HizmetKdvOrani,PlatformUcreti,PlatformUcretiKdvDahil,GiderKdvIndirilebilir,KargoFirmasi,EkKesintilerJson,Notlar)
              VALUES (@C,@K,@N,@T,@S,@I,@H,@P,@PK,@G,@F,@E,@NT) OUTPUT $action AS Islem;`);
            for (const x of out.recordset) x.Islem === 'INSERT' ? counts.kanalEklenen++ : counts.kanalGuncellenen++;
          }
          for (const part of chunk(products, 500)) {
            const out = await rq().input('C', sql.Int, req.companyId).input('J', sql.NVarChar(sql.MAX), JSON.stringify(part)).query(
              `MERGE dbo.PazaryeriFiyatUrunleriV2 WITH (HOLDLOCK) AS t
               USING (SELECT * FROM OPENJSON(@J) WITH (k NVARCHAR(40) '$.k',u NVARCHAR(60) '$.u',a NVARCHAR(200) '$.a',d DECIMAL(12,4) '$.d',l DECIMAL(18,4) '$.l',s DECIMAL(18,4) '$.s',v DECIMAL(9,4) '$.v',c DECIMAL(9,4) '$.c')) s
               ON t.CompanyId=@C AND t.KanalKodu=s.k AND t.UrunKodu=s.u
               ${guncelle ? 'WHEN MATCHED THEN UPDATE SET UrunAdi=s.a,Desi=s.d,ListeFiyatiKdvDahil=s.l,SatisFiyatiKdvDahil=s.s,KdvOrani=s.v,KomisyonOrani=s.c,UpdatedAt=SYSUTCDATETIME()' : ''}
               WHEN NOT MATCHED THEN INSERT (CompanyId,KanalKodu,UrunKodu,UrunAdi,Desi,ListeFiyatiKdvDahil,SatisFiyatiKdvDahil,KdvOrani,KomisyonOrani) VALUES (@C,s.k,s.u,s.a,s.d,s.l,s.s,s.v,s.c) OUTPUT $action AS Islem;`);
            for (const x of out.recordset) x.Islem === 'INSERT' ? counts.urunEklenen++ : counts.urunGuncellenen++;
          }
          for (const part of chunk(cargos, 500)) {
            const out = await rq().input('C', sql.Int, req.companyId).input('J', sql.NVarChar(sql.MAX), JSON.stringify(part)).query(
              `MERGE dbo.PazaryeriKargoTutarlariV2 WITH (HOLDLOCK) AS t
               USING (SELECT * FROM OPENJSON(@J) WITH (k NVARCHAR(40) '$.k',u NVARCHAR(60) '$.u',f NVARCHAR(60) '$.f',t DECIMAL(18,4) '$.t')) s
               ON t.CompanyId=@C AND t.KanalKodu=s.k AND t.UrunKodu=s.u AND t.KargoFirmasi=s.f
               ${guncelle ? 'WHEN MATCHED THEN UPDATE SET TutarKdvHaric=s.t,UpdatedAt=SYSUTCDATETIME()' : ''}
               WHEN NOT MATCHED THEN INSERT (CompanyId,KanalKodu,UrunKodu,KargoFirmasi,TutarKdvHaric) VALUES (@C,s.k,s.u,s.f,s.t) OUTPUT $action AS Islem;`);
            for (const x of out.recordset) x.Islem === 'INSERT' ? counts.kargoEklenen++ : counts.kargoGuncellenen++;
          }
          await tx.commit();
        } catch (e) { try { await tx.rollback(); } catch (_) { /* yoksay */ } throw e; }
        await doAudit(req, 'PAZARYERI_FIYAT_IMPORT', 'PazaryeriFiyatAyarlariV2', null, null, { ...plan, ...counts });
        res.json({ success: true, dryRun: false, ...plan, ...counts });
      } catch (e) { fail(res, e); }
    }
  };
}

/* İçe aktarma gövdesini doğrular ve tablo satırlarına çevirir (hatalar toplu döner). */
function validateImport(body) {
  const errors = [];
  const guard = (fn, where) => { try { return fn(); } catch (e) { if (errors.length < 20) errors.push(`${where}: ${e.message}`); return null; } };
  if (!Array.isArray(body.kanallar) || body.kanallar.length === 0 || body.kanallar.length > 50) throw httpError(400, 'kanallar 1 ile 50 kayıt içermelidir.');
  if (!Array.isArray(body.urunler) || body.urunler.length > MAX_PRODUCTS) throw httpError(400, `urunler en fazla ${MAX_PRODUCTS} kayıt içerebilir.`);
  const channels = []; const products = []; const cargos = []; const seenC = new Set(); const seenP = new Set();
  body.kanallar.forEach((c, i) => guard(() => {
    const kod = kanalKodu(c?.kanalKodu);
    if (seenC.has(kod)) throw httpError(400, `${kod} birden fazla kez geçiyor.`);
    seenC.add(kod);
    const g = (key, def) => (c[key] === undefined ? def : SETTING_FIELDS[key][1](c[key]));
    channels.push({
      kanalKodu: kod, kanalAdi: g('kanalAdi', null), komisyonTabani: g('komisyonTabani', null), stopajOrani: g('stopajOrani', 0), iadeOrani: g('iadeOrani', 0), hizmetKdvOrani: g('hizmetKdvOrani', 20),
      platformUcreti: g('platformUcreti', null), platformUcretiKdvDahil: g('platformUcretiKdvDahil', false), giderKdvIndirilebilir: g('giderKdvIndirilebilir', false),
      kargoFirmasi: g('kargoFirmasi', null), ekKesintiler: validateEk(c.ekKesintiler ?? []), notlar: g('notlar', null)
    });
  }, `kanallar[${i}]`));
  body.urunler.forEach((u, i) => guard(() => {
    const k = kanalKodu(u?.kanalKodu); const code = String(u?.urunKodu || '').trim();
    if (!seenC.has(k)) throw httpError(400, `kanalKodu ${k} kanallar listesinde yok.`);
    if (!code || code.length > 60) throw httpError(400, 'urunKodu zorunludur (en fazla 60 karakter).');
    const key = `${k}|${code}`;
    if (seenP.has(key)) throw httpError(400, `${k}/${code} birden fazla kez geçiyor.`);
    seenP.add(key);
    const ok = (f) => PRODUCT_FIELDS[f][1](u[f]);
    products.push({ k, u: code, a: u.urunAdi === undefined ? null : ok('urunAdi'), d: u.desi === undefined ? null : ok('desi'), l: u.listeFiyatiKdvDahil === undefined ? null : ok('listeFiyatiKdvDahil'),
      s: ok('satisFiyatiKdvDahil'), v: ok('kdvOrani'), c: ok('komisyonOrani') });
    for (const [firma, tutar] of Object.entries(u.kargo || {})) {
      if (!firma || firma.length > 60) throw httpError(400, 'kargo firma adı geçersiz.');
      cargos.push({ k, u: code, f: firma, t: range(tutar, 0, 1e9, `kargo.${firma}`) });
    }
  }, `urunler[${i}]`));
  if (errors.length) throw httpError(400, `Doğrulama hataları: ${errors.join(' | ')}`);
  return { channels, products, cargos };
}

module.exports = function (app, poolPromise, sql) {
  const r = express.Router();
  const h = createHandlers({ poolPromise, sql, audit: writeAudit });
  r.use(createAuthMiddleware({ poolPromise, sql }));
  r.get('/pricing/channels', requirePermission('erp.read'), h.listChannels);
  r.get('/pricing/:kanalKodu', requirePermission('erp.read'), h.getTable);
  r.put('/pricing/:kanalKodu/settings', requirePermission('erp.write'), h.updateSettings);
  r.put('/pricing/:kanalKodu/products/:urunKodu', requirePermission('erp.write'), h.updateProduct);
  r.post('/pricing/import', requirePermission('core.admin'), h.importSeed);
  app.use('/api/marketplace', r);
};
module.exports.createHandlers = createHandlers;
module.exports.validateImport = validateImport;
module.exports.IMPORT_CONFIRM = IMPORT_CONFIRM;
