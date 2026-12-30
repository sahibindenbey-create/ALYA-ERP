import React, { useState } from "react";
import { cepTemizle, cepHatasi } from "./yetkiliKurallari";

export default function AdresHarita({ baslik, adres }) {
  const [tel, setTel] = useState("");
  if (!adres) return null;
  const q = encodeURIComponent(adres);
  const link = `https://www.google.com/maps/search/?api=1&query=${q}`;
  const gonder = () => {
    const d = cepTemizle(tel);
    if (!d || cepHatasi(d)) return alert("05XX XXX XX XX biçiminde numara girin.");
    window.open(`https://wa.me/9${d}?text=${encodeURIComponent(`${adres}\n${link}`)}`, "_blank", "noopener");
  };
  return (
    <div className="harita">
      <strong>{baslik}</strong>
      <iframe title={baslik} src={`https://maps.google.com/maps?q=${q}&output=embed`} loading="lazy" />
      <div className="kart-satir">
        <input type="tel" aria-label="WhatsApp numarası" placeholder="05XX XXX XX XX" value={tel} onChange={(e) => setTel(e.target.value)} />
        <button type="button" onClick={gonder}>WhatsApp ile gönder</button>
        <a href={link} target="_blank" rel="noreferrer">Haritada aç</a>
      </div>
    </div>
  );
}
