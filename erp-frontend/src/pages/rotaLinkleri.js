export const DEPO = "Cevizli Mah. Tugay Yolu Cad. Maltepe Park AVM No:67 B4-18/19 Maltepe, İstanbul";

// Telefonda Google Haritalar bağlantısı en fazla 3 ara durak alır: her parçada en çok 4 nokta.
export const rotaLinkleri = (adresler, baslangic = DEPO) => {
  if (!adresler.length) return [];
  const noktalar = [...adresler, baslangic];
  const linkler = [];
  let origin = baslangic;
  for (let i = 0; i < noktalar.length; i += 4) {
    const parca = noktalar.slice(i, i + 4);
    const p = new URLSearchParams({ api: "1", origin, destination: parca[parca.length - 1], travelmode: "driving" });
    if (parca.length > 1) p.set("waypoints", parca.slice(0, -1).join("|"));
    linkler.push(`https://www.google.com/maps/dir/?${p}`);
    origin = parca[parca.length - 1];
  }
  return linkler;
};
