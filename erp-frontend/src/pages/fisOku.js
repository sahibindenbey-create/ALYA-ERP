// Fiş metninden öneri çıkarır; kullanıcı her zaman kontrol edip onaylar.
const sayi = (s) => Number(s.replace(/\s/g, "").replace(/[.,](?=\d{3}(\D|$))/g, "").replace(",", "."));
const TUTAR = "[*#xX₺\\s:]*(\\d{1,3}(?:[.\\s]?\\d{3})*\\s?[.,]\\s?\\d{2})";

export const fisOku = (metin) => {
  const satirlar = String(metin || "").split("\n").map((x) => x.trim()).filter(Boolean);
  const ust = satirlar.join("\n").toLocaleUpperCase("tr-TR");
  const bul = (etiket) => {
    const m = [...ust.matchAll(new RegExp(`(?:^|\\n)\\s*(?:${etiket})${TUTAR}`, "g"))].pop();
    return m ? sayi(m[1]) : "";
  };
  const t = ust.match(/\b(\d{2})[./-](\d{2})[./-](20\d{2})\b/);
  const gecerli = t && +t[1] >= 1 && +t[1] <= 31 && +t[2] >= 1 && +t[2] <= 12;
  return {
    Tarih: gecerli ? `${t[3]}-${t[2]}-${t[1]}` : "",
    Tutar: bul("GENEL TOPLAM|TOPLAM|TOP(?!KDV)"),
    Kdv: bul("TOPLAM KDV|TOPKDV|KDV TOPLAM[Iİ]?"),
    BelgeNo: (ust.match(/F[İI]Ş\s*NO\s*[:#]?\s*(\d+)/) || [])[1] || "",
    Satici: (satirlar[0] || "").slice(0, 200),
  };
};
