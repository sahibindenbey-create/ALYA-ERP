// Geri alım durumu: gecikti / 3 gün içinde / beklemede / alındı
export const numuneDurumu = (s, bugun = new Date()) => {
  if (s.GeriAlinmaTarihi) return { sinif: "secili", metin: "Geri alındı", uyari: false };
  if (!s.BeklenenTarih) return { sinif: "", metin: "Tarih girilmedi", uyari: false };
  const yerel = `${bugun.getFullYear()}-${String(bugun.getMonth() + 1).padStart(2, "0")}-${String(bugun.getDate()).padStart(2, "0")}`;
  const kalan = Math.round((Date.parse(String(s.BeklenenTarih).slice(0, 10)) - Date.parse(yerel)) / 86400000);
  if (kalan < 0) return { sinif: "gecikti", metin: `${-kalan} gün gecikti`, uyari: true };
  return { sinif: kalan <= 3 ? "yaklasti" : "", metin: kalan === 0 ? "Bugün alınacak" : `${kalan} gün kaldı`, uyari: kalan <= 3 };
};
