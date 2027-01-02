import React, { useState } from "react";
import axios from "axios";
import "./FasonSartnamePage.css";

const API = "http://localhost:5000/api/kolaybi-live/associates";
const EYLEM = { CREATE: "Yeni eklenecek", LINK: "Mevcut, yalnızca eşlenecek", SKIP: "Atlanacak" };
const mesaj = (e) => e.response?.data?.error || "Sunucuya ulaşılamadı.";

export default function KolaybiAlyaPage() {
  const [plan, setPlan] = useState(null);
  const [bilgi, setBilgi] = useState("");
  const [mesgul, setMesgul] = useState(false);
  const calistir = async (fn) => {
    setMesgul(true);
    setBilgi("");
    try { await fn(); } catch (e) { setBilgi(mesaj(e)); }
    setMesgul(false);
  };
  const onizle = () => calistir(async () => { setPlan(null); setPlan((await axios.get(`${API}/plan`)).data); });
  const aktar = () => window.confirm(`${plan.create} yeni cari eklenecek. Devam edilsin mi?`) && calistir(async () => {
    const r = await axios.post(`${API}/import`, { confirmation: "ALYA_CARI_IMPORT" });
    setPlan(null);
    setBilgi(r.data.message);
  });
  return (
    <div className="fs">
      <h2>KolayBi’den cari aktarımı (ALYA HOMES)</h2>
      <p>Yalnızca KolayBi’den veri okunur; KolayBi’ye hiçbir şey gönderilmez, mevcut cari bilgileriniz değiştirilmez. Üstten ALYA HOMES seçili olmalı.</p>
      <button type="button" onClick={onizle} disabled={mesgul}>{mesgul ? "Bekleyin…" : "Bağlan ve önizle"}</button>
      {bilgi && <p role="status"><strong>{bilgi}</strong></p>}
      {plan && (<>
        <p>KolayBi’de {plan.total} cari: <b>{plan.create}</b> yeni, <b>{plan.update}</b> mevcut, <b>{plan.skip}</b> atlanacak.</p>
        <button type="button" onClick={aktar} disabled={mesgul || plan.total === 0}>Aktar</button>
        <details open><summary>İlk {plan.rows.length} kayıt</summary>
          <table>
            <thead><tr><th>Ünvan</th><th>Vergi / TC no</th><th>Ne olacak</th></tr></thead>
            <tbody>{plan.rows.map((x, i) => <tr key={i}><td>{x.name}</td><td>{x.taxNo || x.tcNo}</td><td>{EYLEM[x.action]}{x.reason ? ` (${x.reason})` : ""}</td></tr>)}</tbody>
          </table>
        </details>
      </>)}
    </div>
  );
}
