import React, { useEffect, useState } from "react";

// İl/ilçe seçilince mahalle listesini getirir, mahalleye göre posta kodunu doldurur.
export default function PostaKoduSecici({ il, ilce, onSec }) {
  const [mahalleler, setMahalleler] = useState({});
  useEffect(() => {
    let iptal = false;
    setMahalleler({});
    if (!il || !ilce) return undefined;
    const sade = (a) => a.toLocaleLowerCase("tr-TR").replace(/ı/g, "i");
    const ayni = (a, b) => sade(a) === sade(b);
    fetch(`${process.env.PUBLIC_URL}/posta/${encodeURIComponent(il.toLocaleLowerCase("tr-TR"))}.json`)
      .then((r) => r.json())
      .then((data) => {
        if (iptal) return;
        const liste = data[Object.keys(data).find((k) => ayni(k, ilce))] || {};
        setMahalleler(liste);
      })
      .catch(() => {});
    return () => { iptal = true; };
  }, [il, ilce]);
  return (
    <select key={`${il}/${ilce}`} className="mt-10" defaultValue="" disabled={!Object.keys(mahalleler).length}
      onChange={(e) => e.target.value && onSec(mahalleler[e.target.value])}>
      <option value="">Mahalle seçin (posta kodu gelir)</option>
      {Object.keys(mahalleler).map((m) => <option key={m} value={m}>{m}</option>)}
    </select>
  );
}
