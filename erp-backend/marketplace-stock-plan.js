/*
 * Pazaryeri stok yayın planı (salt okunur hesap; pazaryerine HİÇBİR ŞEY göndermez).
 *
 * Formül (muhafazakâr, fazla satışı önlemek için):
 *   uygun   = max(0, SatilabilirStok - max(0, AcikSatisMiktari - RezerveStok))
 *   yayın   = floor(uygun * StokPayiYuzde / 100 / aynı ürüne bağlı aktif SKU sayısı)
 *
 * - SatilabilirStok = fiziksel - rezerve - bloke (vw_SatilabilirStokV2). Açık satış siparişleri rezerve
 *   EDİLMEMİŞSE bu değere yansımaz (pazaryeri siparişleri RezervasyonDurumu='Yok' ile açılır); bu yüzden
 *   rezerve edilmemiş açık satış talebi düşülür. Rezerve edilen kısım zaten SatilabilirStok'tan düşmüştür.
 * - Beklenen girişler (satın alma/üretim) yayına DAHİL EDİLMEZ.
 * - Aynı kanalda bir ürüne birden fazla aktif SKU bağlıysa stok SKU'lar arasında eşit bölünür (aşağı yuvarlanarak).
 */
const EPS = 1e-9;
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round4 = (n) => Math.round(n * 10000) / 10000;
const clampShare = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 100; };

function buildStockPlan({ channel, rows }) {
  const share = clampShare(channel?.StokPayiYuzde);
  const skuCountByProduct = new Map();
  for (const r of rows) skuCountByProduct.set(r.UrunId, (skuCountByProduct.get(r.UrunId) || 0) + 1);

  const items = rows.map((r) => {
    const hasStockRecord = r.SatilabilirStok !== null && r.SatilabilirStok !== undefined;
    const sellable = num(r.SatilabilirStok);
    const reserved = num(r.RezerveStok);
    const openSales = num(r.AcikSatisMiktari);
    const unreservedDemand = Math.max(0, openSales - reserved);
    const available = Math.max(0, sellable - unreservedDemand);
    const skuCount = skuCountByProduct.get(r.UrunId) || 1;
    const quantity = Math.floor((available * share) / 100 / skuCount + EPS);

    const warnings = [];
    if (!hasStockRecord) warnings.push('STOK_KAYDI_YOK');
    if (sellable < 0) warnings.push('NEGATIF_STOK');
    if (unreservedDemand > 0) warnings.push('REZERVESIZ_ACIK_SATIS_DUSULDU');
    if (skuCount > 1) warnings.push('AYNI_URUN_COKLU_SKU');

    return {
      HariciSku: r.HariciSku,
      HariciBarkod: r.HariciBarkod ?? null,
      UrunId: r.UrunId,
      UrunKodu: r.UrunKodu ?? null,
      UrunAdi: r.UrunAdi ?? null,
      SatilabilirStok: round4(sellable),
      RezerveStok: round4(reserved),
      AcikSatisMiktari: round4(openSales),
      UygunStok: round4(available),
      GonderilecekMiktar: quantity,
      Uyarilar: warnings
    };
  });

  return {
    stokPayiYuzde: share,
    items,
    summary: {
      skuSayisi: items.length,
      toplamGonderilecek: items.reduce((a, x) => a + x.GonderilecekMiktar, 0),
      sifirStoklu: items.filter((x) => x.GonderilecekMiktar === 0).length,
      uyarili: items.filter((x) => x.Uyarilar.length > 0).length
    }
  };
}

module.exports = { buildStockPlan };
