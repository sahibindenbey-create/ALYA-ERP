/*
 * Pazaryeri fiyat çalışması hesabı (E-TİCARET_FİYAT_ÇALIŞMASI.xlsx yönteminin ERP karşılığı; saf fonksiyonlar).
 *
 * Çalışmadaki sütunlarla birebir:
 *   komisyonKdvHaric   : tabana göre (aşağıya bakın)
 *   stopaj             : KDV hariç satış x stopajOrani                (stopajın KDV'si yoktur)
 *   giderToplamiKdvHaric (P) = (komisyon + platform + ek kesintiler + kargo + stopaj) x (1 + iade)
 *   giderToplamiKdvDahil (Q) = (komisyon + platform + ek + kargo) x (1 + iade) x (1 + hizmetKdv) + stopaj x (1 + iade)
 *   giderlerSonrasiUrunFiyati (R) = satışFiyatıKdvDahil - Q
 *   satistanKalanKdvHaric (H)     = R - satış KDV tutarı
 *
 * Komisyon tabanı pazaryerine göre değişir ve AYARDIR, varsayılan yoktur (null => eksik veri):
 *   KDV_HARIC : komisyon = KDV hariç satış x oran   (Trendyol kuralı; KDV üstüne eklenir)
 *   KDV_DAHIL : komisyon = KDV dahil satış x oran   (Hepsiburada; kullanıcı faturalarına göre, KDV üstüne eklenir)
 * Not: çalışmada KDV hariç hesaplar sabit /1,2 ile yapılmıştı; burada ürünün kendi KDV oranı kullanılır
 * (yalnızca %10 KDV'li ürünlerde fark oluşur).
 *
 * giderKdvIndirilebilir=false  => net kâr = satıstanKalanKdvHaric - maliyet   (çalışmadaki yöntem: gider KDV'si maliyet sayılır)
 * giderKdvIndirilebilir=true   => net kâr = KDV hariç satış - maliyet - giderToplamiKdvHaric
 * Bilinmeyen veri sıfır sayılmaz: eksik alan eksikVeri listesine yazılır.
 */
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));
const TABANLAR = ['KDV_HARIC', 'KDV_DAHIL'];

function normalizeChannel(ch = {}) {
  const sv = ch.hizmetKdvOrani === undefined || ch.hizmetKdvOrani === null ? 20 : Number(ch.hizmetKdvOrani);
  return {
    komisyonTabani: ch.komisyonTabani === undefined ? null : ch.komisyonTabani,
    stopajOrani: ch.stopajOrani == null ? 0 : Number(ch.stopajOrani),
    iadeOrani: ch.iadeOrani == null ? 0 : Number(ch.iadeOrani),
    hizmetKdvOrani: sv,
    platformUcreti: ch.platformUcreti == null ? 0 : Number(ch.platformUcreti),
    platformUcretiKdvDahil: ch.platformUcretiKdvDahil === true,
    giderKdvIndirilebilir: ch.giderKdvIndirilebilir === true,
    ekKesintiler: Array.isArray(ch.ekKesintiler) ? ch.ekKesintiler : []
  };
}

/* Verilen fiyat için gider kalemlerini hesaplar (kargo sabit). Fiyata göre doğrusaldır. */
function expenses(P, v, c, cfg, cargoExVat) {
  const sv = cfg.hizmetKdvOrani / 100;
  const ex = P / (1 + v / 100);
  const kdvTutari = P - ex;
  const komisyon = cfg.komisyonTabani === 'KDV_DAHIL' ? (P * c) / 100 : (ex * c) / 100;
  const platform = cfg.platformUcretiKdvDahil ? cfg.platformUcreti / (1 + sv) : cfg.platformUcreti;
  const ekler = cfg.ekKesintiler.reduce((sum, e) => {
    const raw = isNum(num(e.tutar)) ? Number(e.tutar) : (P * Number(e.oran || 0)) / 100;
    return sum + (e.kdvDahilMi === true ? raw / (1 + sv) : raw);
  }, 0);
  const stopaj = (ex * cfg.stopajOrani) / 100;
  const iade = 1 + cfg.iadeOrani / 100;
  const base = komisyon + platform + ekler + cargoExVat;
  const P_ = (base + stopaj) * iade;
  const Q_ = base * iade * (1 + sv) + stopaj * iade;
  const R_ = P - Q_;
  return { ex, kdvTutari, komisyon, platform, ekler, stopaj, giderToplamiKdvHaric: P_, giderToplamiKdvDahil: Q_, giderlerSonrasi: R_, satistanKalan: R_ - kdvTutari };
}

const netProfit = (P, v, c, cfg, cargo, cost) => {
  const e = expenses(P, v, c, cfg, cargo);
  return cfg.giderKdvIndirilebilir ? e.ex - cost - e.giderToplamiKdvHaric : e.satistanKalan - cost;
};

function calculateMarketplacePricing(item = {}, channel = {}) {
  const cfg = normalizeChannel(channel);
  const P = num(item.satisFiyatiKdvDahil), v = num(item.kdvOrani), c = num(item.komisyonOrani);
  const cargo = num(item.kargoTutariKdvHaric), cost = num(item.birimMaliyetKdvHaric);
  const missing = [];
  if (!isNum(P) || P <= 0) missing.push('SATIS_FIYATI');
  if (!isNum(v) || v < 0 || v > 100) missing.push('KDV_ORANI');
  if (!isNum(c) || c < 0 || c >= 100) missing.push('KOMISYON_ORANI');
  if (!TABANLAR.includes(cfg.komisyonTabani)) missing.push('KOMISYON_TABANI');
  if (!isNum(cargo) || cargo < 0) missing.push('KARGO_TUTARI');
  const out = { satisFiyatiKdvDahil: isNum(P) ? r2(P) : null, eksikVeri: [...missing], uyarilar: [] };
  if (missing.length === 0) {
    const e = expenses(P, v, c, cfg, cargo);
    Object.assign(out, {
      satisFiyatiKdvHaric: r2(e.ex), kdvTutari: r2(e.kdvTutari), komisyonKdvHaric: r2(e.komisyon), stopaj: r2(e.stopaj),
      platformUcretiKdvHaric: r2(e.platform), ekKesintilerKdvHaric: r2(e.ekler), kargoKdvHaric: r2(cargo),
      giderToplamiKdvHaric: r2(e.giderToplamiKdvHaric), giderToplamiKdvDahil: r2(e.giderToplamiKdvDahil),
      giderlerSonrasiUrunFiyati: r2(e.giderlerSonrasi), satistanKalanKdvHaric: r2(e.satistanKalan)
    });
  }
  // Net kâr yalnızca maliyet de biliniyorsa
  if (!isNum(cost) || cost < 0) { out.eksikVeri.push('BIRIM_MALIYET'); out.netKar = null; out.netMarjYuzde = null; out.basabasFiyatiKdvDahil = null; return out; }
  if (missing.length > 0) { out.netKar = null; out.netMarjYuzde = null; out.basabasFiyatiKdvDahil = null; return out; }
  const profit = netProfit(P, v, c, cfg, cargo, cost);
  const ex = P / (1 + v / 100);
  out.maliyetKdvHaric = r2(cost);
  out.netKar = r2(profit);
  out.netMarjYuzde = ex > 0 ? r2((profit / ex) * 100) : null;
  // Başabaş: net kâr fiyata göre doğrusal (kargo sabit) -> iki noktadan çöz
  const p1 = 1000, p2 = 2000, f1 = netProfit(p1, v, c, cfg, cargo, cost), f2 = netProfit(p2, v, c, cfg, cargo, cost);
  out.basabasFiyatiKdvDahil = f2 !== f1 && (f2 - f1) / (p2 - p1) > 0 ? r2(p1 - (f1 * (p2 - p1)) / (f2 - f1)) : null;
  if (profit < 0) out.uyarilar.push('ZARAR');
  return out;
}

/* Kanal + ürün satırları + kargo tutarlarından tablo üretir. */
function buildPricingTable({ channel, products, cargoByProduct }) {
  const firm = channel?.kargoFirmasi;
  const rows = products.map((p) => {
    const cargo = cargoByProduct?.get?.(p.urunKodu)?.[firm];
    const r = calculateMarketplacePricing({ ...p, kargoTutariKdvHaric: cargo }, channel);
    return { urunKodu: p.urunKodu, urunAdi: p.urunAdi ?? null, desi: p.desi ?? null, listeFiyatiKdvDahil: p.listeFiyatiKdvDahil ?? null, komisyonOrani: p.komisyonOrani, kdvOrani: p.kdvOrani, birimMaliyetKdvHaric: p.birimMaliyetKdvHaric ?? null, kargoFirmasi: firm ?? null, ...r };
  });
  const channelMissing = [];
  if (!TABANLAR.includes(channel?.komisyonTabani)) channelMissing.push('KOMISYON_TABANI');
  return {
    satirlar: rows,
    ozet: {
      urunSayisi: rows.length,
      hesaplanan: rows.filter((r) => r.satistanKalanKdvHaric !== undefined).length,
      eksikVeriliOlan: rows.filter((r) => r.satistanKalanKdvHaric === undefined).length,
      netKarHesaplanan: rows.filter((r) => r.netKar !== null).length,
      zarardaOlan: rows.filter((r) => r.netKar !== null && r.netKar < 0).length,
      kanalEksikVeri: channelMissing
    }
  };
}

module.exports = { calculateMarketplacePricing, buildPricingTable, normalizeChannel, TABANLAR };
