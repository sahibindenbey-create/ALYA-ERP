/*
 * Pazaryeri net kâr hesaplayıcı (saf fonksiyonlar; veritabanı ve dış servis kullanmaz).
 *
 * Model (KDV mükellefi satıcı; tüm kalemler KDV HARİÇ hesaplanır, çünkü komisyon/hizmet/kargo/alış KDV'leri indirilecek KDV'dir):
 *   R       = satışFiyatıKdvDahil / (1 + kdv)                 (KDV hariç satış)
 *   komisyon= R * komisyonOrani                                (Trendyol komisyonu KDV HARİÇ fiyat üzerinden hesaplanır)
 *   net kâr = R - maliyet - komisyon - platformHizmetBedeli - kargo
 *   başabaş = ((maliyet + hizmet + kargo) / (1 - komisyonOrani)) * (1 + kdv)   [KDV dahil]
 *
 * Bilinmeyen veri ASLA sıfır sayılmaz: kargo, platform bedeli veya maliyet eksikse netKar=null ve eksikVeri listesi döner.
 * Kargo/hizmet tutarlarının KDV dahil mi hariç mi olduğu açıkça belirtilmelidir (varsayım yapılmaz).
 */
const DEFAULT_COMMISSION = 21;
const DEFAULT_SERVICE_VAT = 20;
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const toNum = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

/* Desi (yukarı yuvarlanır) ve KDV dahil satış fiyatına göre kargo tarifesinden satır seçer. */
function pickCargoTier(tariff, desi, priceInclVat) {
  if (!Array.isArray(tariff) || !isNum(desi) || desi < 0) return null;
  const d = Math.max(1, Math.ceil(desi - 1e-9));
  const hits = tariff.filter((t) => {
    const min = isNum(toNum(t.desiMin)) ? Number(t.desiMin) : 0;
    const max = isNum(toNum(t.desiMax)) ? Number(t.desiMax) : Infinity;
    if (d < min || d > max) return false;
    if (isNum(toNum(t.fiyatMin)) && priceInclVat < Number(t.fiyatMin)) return false;
    if (isNum(toNum(t.fiyatMax)) && priceInclVat >= Number(t.fiyatMax)) return false;
    return isNum(toNum(t.ucret));
  });
  if (hits.length === 0) return null;
  // en dar desi aralığı, sonra fiyat bandı tanımlı olan öncelikli
  hits.sort((a, b) => ((a.desiMax ?? Infinity) - (a.desiMin ?? 0)) - ((b.desiMax ?? Infinity) - (b.desiMin ?? 0)) || (b.fiyatMin != null || b.fiyatMax != null) - (a.fiyatMin != null || a.fiyatMax != null));
  return hits[0];
}

function validateSettings(s = {}) {
  const errors = [];
  const c = s.komisyonOrani === undefined ? DEFAULT_COMMISSION : Number(s.komisyonOrani);
  if (!isNum(c) || c < 0 || c >= 100) errors.push('komisyonOrani 0 ile 100 arasında olmalıdır.');
  const sv = s.hizmetKdvOrani === undefined ? DEFAULT_SERVICE_VAT : Number(s.hizmetKdvOrani);
  if (!isNum(sv) || sv < 0 || sv > 100) errors.push('hizmetKdvOrani 0 ile 100 arasında olmalıdır.');
  return { errors, commission: c, serviceVat: sv };
}

function calculateNetProfit(item, settings = {}) {
  const { commission: defaultCommission, serviceVat } = validateSettings(settings);
  const price = toNum(item.satisFiyati);          // KDV dahil
  const vat = toNum(item.kdvOrani);
  const rawCost = toNum(item.birimMaliyet);
  const desi = toNum(item.desi);
  const commissionRate = item.komisyonOrani === undefined || item.komisyonOrani === null ? defaultCommission : Number(item.komisyonOrani);

  const missing = []; const warnings = []; const assumptions = [];
  const costInclVat = settings.maliyetKdvDahil === true;
  const cost = isNum(rawCost) && costInclVat && isNum(vat) ? rawCost / (1 + vat / 100) : rawCost;
  if (!costInclVat) assumptions.push('MALIYET_KDV_HARIC_KABUL_EDILDI');
  if (settings.komisyonOrani === undefined && (item.komisyonOrani === undefined || item.komisyonOrani === null)) assumptions.push(`KOMISYON_VARSAYILAN_${DEFAULT_COMMISSION}`);
  if (!isNum(price) || price <= 0) missing.push('SATIS_FIYATI');
  if (!isNum(vat) || vat < 0) missing.push('KDV_ORANI');
  if (!isNum(rawCost) || rawCost < 0) missing.push('BIRIM_MALIYET');
  if (!isNum(commissionRate) || commissionRate < 0 || commissionRate >= 100) missing.push('KOMISYON_ORANI');

  // Platform hizmet bedeli
  const feeRaw = settings.platformHizmetBedeli;
  let fee = null;
  if (feeRaw === undefined || feeRaw === null || !isNum(Number(feeRaw))) missing.push('PLATFORM_HIZMET_BEDELI');
  else if (typeof settings.platformHizmetBedeliKdvDahil !== 'boolean') missing.push('PLATFORM_BEDELI_KDV_DURUMU');
  else fee = settings.platformHizmetBedeliKdvDahil ? Number(feeRaw) / (1 + serviceVat / 100) : Number(feeRaw);

  // Kargo
  let cargo = null; let cargoTier = null;
  if (item.kargoUcreti !== undefined && item.kargoUcreti !== null && isNum(Number(item.kargoUcreti))) {
    if (typeof settings.kargoUcretleriKdvDahil !== 'boolean') missing.push('KARGO_KDV_DURUMU');
    else cargo = settings.kargoUcretleriKdvDahil ? Number(item.kargoUcreti) / (1 + serviceVat / 100) : Number(item.kargoUcreti);
  } else if (!isNum(desi)) missing.push('DESI');
  else if (!Array.isArray(settings.kargoTarifesi) || settings.kargoTarifesi.length === 0) missing.push('KARGO_TARIFESI');
  else {
    cargoTier = isNum(price) ? pickCargoTier(settings.kargoTarifesi, desi, price) : null;
    if (!cargoTier) missing.push('KARGO_TARIFESINDE_DESI_YOK');
    else if (typeof settings.kargoUcretleriKdvDahil !== 'boolean') missing.push('KARGO_KDV_DURUMU');
    else cargo = settings.kargoUcretleriKdvDahil ? Number(cargoTier.ucret) / (1 + serviceVat / 100) : Number(cargoTier.ucret);
  }

  const out = { satisFiyatiKdvDahil: isNum(price) ? r2(price) : null, eksikVeri: [...new Set(missing)], uyarilar: warnings, varsayimlar: assumptions };
  if (isNum(price) && isNum(vat)) {
    const revenue = price / (1 + vat / 100);
    out.satisFiyatiKdvHaric = r2(revenue);
    out.hesaplananKdv = r2(price - revenue);
    if (isNum(commissionRate) && commissionRate >= 0 && commissionRate < 100) out.komisyon = r2(revenue * commissionRate / 100);
  }
  if (isNum(commissionRate)) out.komisyonOrani = commissionRate;
  if (fee !== null) out.platformHizmetBedeli = r2(fee);
  if (cargo !== null) out.kargo = r2(cargo);
  if (cargoTier) out.kargoTarifeSatiri = { desiMin: cargoTier.desiMin ?? null, desiMax: cargoTier.desiMax ?? null, ucret: Number(cargoTier.ucret) };
  if (isNum(cost)) out.maliyet = r2(cost);

  if (out.eksikVeri.length > 0) { out.netKar = null; out.netMarjYuzde = null; out.basabasFiyatiKdvDahil = null; return out; }

  const revenue = price / (1 + vat / 100);
  const commissionAmt = revenue * commissionRate / 100;
  const profit = revenue - cost - commissionAmt - fee - cargo;
  out.netKar = r2(profit);
  out.netMarjYuzde = revenue > 0 ? r2((profit / revenue) * 100) : null;
  out.basabasFiyatiKdvDahil = r2(((cost + fee + cargo) / (1 - commissionRate / 100)) * (1 + vat / 100));
  if (cargoTier) warnings.push('BASABAS_KARGO_MEVCUT_FIYATA_GORE');
  if (profit < 0) warnings.push('ZARAR');
  return out;
}

module.exports = { calculateNetProfit, pickCargoTier, validateSettings, DEFAULT_COMMISSION, DEFAULT_SERVICE_VAT };
