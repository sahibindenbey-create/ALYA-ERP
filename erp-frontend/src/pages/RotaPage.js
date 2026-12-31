import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { rotaLinkleri, DEPO } from "./rotaLinkleri";
import { cepTemizle, cepHatasi } from "../components/yetkiliKurallari";
import "./FasonSartnamePage.css";

const adresi = (s) => [s.Adres, s.Ilce, s.Il].filter(Boolean).join(", ");

export default function RotaPage() {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState("");
  const [gun, setGun] = useState("");
  const [rota, setRota] = useState([]);
  const [tel, setTel] = useState("");
  const yenile = useCallback(() => axios.get("http://localhost:5000/api/siparis-onay/rota").then((r) => { setListe(r.data); setHata(""); })
    .catch((e) => setHata(e.response?.data?.error || "Sunucuya ulaşılamadı.")), []);
  useEffect(() => { yenile(); }, [yenile]);
  const tasi = (i, y) => setRota((p) => { const n = [...p]; [n[i], n[i + y]] = [n[i + y], n[i]]; return n; });
  const secili = new Set(rota.map((s) => s.SiparisId));
  const linkler = rotaLinkleri(rota.map(adresi));
  const gonder = () => {
    const d = cepTemizle(tel);
    if (!d || cepHatasi(d)) return alert("05XX XXX XX XX biçiminde numara girin.");
    const metin = [...rota.map((s, i) => `${i + 1}. ${s.CariAdi} (${s.SiparisKodu}) - ${adresi(s)}`), ...linkler.map((l, i) => `Rota ${i + 1}: ${l}`)].join("\n");
    window.open(`https://wa.me/9${d}?text=${encodeURIComponent(metin)}`, "_blank", "noopener");
  };
  const gorunen = (liste || []).filter((s) => !gun || String(s.TeslimatTarihi || "").slice(0, 10) === gun);
  return (
    <div className="fs">
      <h2>Sevkiyat Rotası</h2>
      <p>Çıkış ve dönüş: {DEPO}</p>
      {hata && <p role="alert">{hata} <button type="button" onClick={yenile}>Yeniden dene</button></p>}
      <h3>Rota ({rota.length} durak)</h3>
      {rota.length === 0 && <p>Aşağıdan sipariş ekleyin, sonra oklarla sıralayın.</p>}
      <ol>{rota.map((s, i) => (
        <li key={s.SiparisId}>{s.CariAdi} · {adresi(s)}{" "}
          <button type="button" aria-label="Yukarı" disabled={i === 0} onClick={() => tasi(i, -1)}>↑</button>{" "}
          <button type="button" aria-label="Aşağı" disabled={i === rota.length - 1} onClick={() => tasi(i, 1)}>↓</button>{" "}
          <button type="button" onClick={() => setRota(rota.filter((x) => x.SiparisId !== s.SiparisId))}>Çıkar</button>
        </li>
      ))}</ol>
      {rota.length > 0 && (
        <p>
          {linkler.map((l, i) => <a key={l} href={l} target="_blank" rel="noreferrer" style={{ marginRight: 12 }}>Haritada aç {linkler.length > 1 ? i + 1 : ""}</a>)}
          <input type="tel" aria-label="Şoför numarası" placeholder="Şoför: 05XX XXX XX XX" value={tel} onChange={(e) => setTel(e.target.value)} />{" "}
          <button type="button" onClick={gonder}>WhatsApp ile gönder</button>
        </p>
      )}
      <h3>Onaylı siparişler</h3>
      <label>Teslim tarihi <input type="date" value={gun} onChange={(e) => setGun(e.target.value)} /></label>
      {!liste && !hata && <p>Yükleniyor…</p>}
      <table>
        <thead><tr>{["Sipariş", "Cari", "Teslim", "Adres", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{gorunen.map((s) => (
          <tr key={s.SiparisId}>
            <td>{s.SiparisKodu}</td><td>{s.CariAdi}</td><td>{s.TeslimatTarihi ? new Date(s.TeslimatTarihi).toLocaleDateString("tr-TR") : "—"}</td><td>{adresi(s) || "Adres yok"}</td>
            <td><button type="button" disabled={!s.Adres || secili.has(s.SiparisId)} onClick={() => setRota([...rota, s])}>{secili.has(s.SiparisId) ? "Eklendi" : "Rotaya ekle"}</button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
