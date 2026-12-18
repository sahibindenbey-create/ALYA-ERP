/*
 * Fatura iade işareti (Faturalar.IadeMi, migration 050) için rapor yardımcıları.
 * İade faturaları (credit note) tutar olarak toplamlardan DÜŞER; alacak/borç, yaşlandırma ve trend toplamları net hesaplanır.
 * Migration henüz çalışmadıysa kolon yoktur: yardımcılar eski SQL'i üretir, rapor bozulmaz.
 * Kolon varlığı hata yakalayıp yeniden denemeyle değil, işlemden ÖNCE COL_LENGTH ile sorgulanır
 * (transaction içindeki bir hata sonrası yeniden deneme güvenli olmadığı için).
 */
const FALSE_TTL_MS = 60 * 1000;
let cache = { value: null, at: 0 };

async function hasIadeColumn(pool) {
  const now = Date.now();
  if (cache.value === true) return true;
  if (cache.value === false && now - cache.at < FALSE_TTL_MS) return false;
  try {
    const r = await pool.request().query(`SELECT COL_LENGTH(N'dbo.Faturalar',N'IadeMi') AS ColLen`);
    const exists = r.recordset?.[0]?.ColLen != null;
    cache = { value: exists, at: now };
    return exists;
  } catch (_) {
    return false;
  }
}

const signedTotal = (useIade, alias = '') =>
  useIade
    ? `CASE WHEN ISNULL(${alias}IadeMi,0)=1 THEN -${alias}GenelToplam ELSE ${alias}GenelToplam END`
    : `${alias}GenelToplam`;

const excludeReturns = (useIade, alias = '') => (useIade ? ` AND ISNULL(${alias}IadeMi,0)=0` : '');

const resetIadeColumnCache = () => { cache = { value: null, at: 0 }; };

module.exports = { hasIadeColumn, signedTotal, excludeReturns, resetIadeColumnCache };
