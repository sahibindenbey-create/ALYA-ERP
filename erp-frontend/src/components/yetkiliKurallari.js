// Cep: 05XX XXX XX XX (11 hane). Veritabanında boşluksuz tutulur.
export const cepTemizle = (v) => {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("90")) d = d.slice(2);
  if (d.startsWith("5")) d = `0${d}`;
  return d.slice(0, 11);
};
export const cepBicimle = (d) => [d.slice(0, 4), d.slice(4, 7), d.slice(7, 9), d.slice(9, 11)].filter(Boolean).join(" ");
export const cepHatasi = (d) =>
  !d || (/^05[0-9]{9}$/.test(d) && !/^05(\d)\1{8}$/.test(d)) ? "" : "05XX XXX XX XX biçiminde gerçek bir cep numarası girin.";
export const mailHatasi = (m) =>
  !m || /^[A-Za-z0-9_%+-]+(\.[A-Za-z0-9_%+-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/.test(m.trim()) ? "" : "ad@firma.com biçiminde yazın (Türkçe karakter ve boşluk olmadan).";
export const adSoyadAyir = (tam) => {
  const p = String(tam || "").trim().split(/\s+/);
  return p.length > 1 ? [p.slice(0, -1).join(" "), p[p.length - 1]] : [p[0], ""];
};
export const yetkiliHatalari = (f) => [1, 2].flatMap((n) => {
  const isim = f[`yetkili${n}Isim`].trim(), soyisim = f[`yetkili${n}Soyisim`].trim();
  return [
    !isim !== !soyisim && "Ad ve soyadın ikisini de yazın.",
    cepHatasi(f[`yetkili${n}Cep`]),
    mailHatasi(f[`yetkili${n}Mail`]),
  ].filter(Boolean).map((h) => `Yetkili ${n}: ${h}`);
});
