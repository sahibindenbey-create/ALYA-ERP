import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { numuneDurumu } from "./numuneDurumu";
import "./FasonSartnamePage.css";

const API = "http://localhost:5000/api/numune-takip";
const gun = (d) => (d ? String(d).slice(0, 10) : "");
const mesaj = (e) => e.response?.data?.error || "Sunucuya ulaşılamadı.";

function Satir({ s, yenile }) {
  const [v, setV] = useState({ VerilmeTarihi: gun(s.VerilmeTarihi), BeklenenTarih: gun(s.BeklenenTarih), GeriAlinmaTarihi: gun(s.GeriAlinmaTarihi), Notlar: s.Notlar || "" });
  const [mesgul, setMesgul] = useState(false);
  const kaydet = async () => {
    setMesgul(true);
    try { await axios.put(`${API}/${s.SiparisId}`, v); await yenile(); } catch (e) { alert(mesaj(e)); }
    setMesgul(false);
  };
  const girdi = (ad, etiket, tip = "date") => <td><input type={tip} aria-label={etiket} value={v[ad]} onChange={(e) => setV({ ...v, [ad]: e.target.value })} /></td>;
  const d = numuneDurumu(s);
  return (
    <tr className={d.sinif}>
      <td>{s.SiparisKodu}</td><td>{s.CariAdi}</td><td>{s.Urunler}</td>
      {girdi("VerilmeTarihi", "Verildiği tarih")}{girdi("BeklenenTarih", "Geri alınacağı tarih")}{girdi("GeriAlinmaTarihi", "Geri alındığı tarih")}{girdi("Notlar", "Not", "text")}
      <td>{d.metin}</td><td><button type="button" onClick={kaydet} disabled={mesgul}>Kaydet</button></td>
    </tr>
  );
}

export default function NumuneTakipPage() {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState("");
  const yenile = useCallback(() => axios.get(API).then((r) => { setListe(r.data); setHata(""); }).catch((e) => setHata(mesaj(e))), []);
  useEffect(() => { yenile(); }, [yenile]);
  return (
    <div className="fs">
      <header><h2>Numune Takibi</h2><Link to="/dashboard/numuneler-eski">Eski numune kayıtları</Link></header>
      <p>Numuneler, sipariş tipi “NUMUNE” seçilen siparişlerden gelir.</p>
      {hata && <p role="alert">{hata} <button type="button" onClick={yenile}>Yeniden dene</button></p>}
      {!liste && !hata && <p>Yükleniyor…</p>}
      {liste && (liste.length === 0 ? <p>Numune siparişi yok.</p> : (
        <details open><summary>{liste.length} numune</summary>
          <table>
            <thead><tr>{["Sipariş", "Cari", "Ürünler", "Verildi", "Geri alınacak", "Geri alındı", "Not", "Durum", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{liste.map((s) => <Satir key={s.SiparisId} s={s} yenile={yenile} />)}</tbody>
          </table>
        </details>
      ))}
    </div>
  );
}
