import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import "./FasonSartnamePage.css";

const API = "http://localhost:5000/api/siparis-onay";
const tarih = (d) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");
const mesaj = (e) => e.response?.data?.error || "Sunucuya ulaşılamadı.";

export default function SiparisOnayPage() {
  const [veri, setVeri] = useState(null);
  const [hata, setHata] = useState("");
  const [mesgul, setMesgul] = useState(false);
  const yenile = useCallback(() => axios.get(API).then((r) => { setVeri(r.data); setHata(""); }).catch((e) => setHata(mesaj(e))), []);
  useEffect(() => { yenile(); }, [yenile]);
  const islem = async (fn) => {
    setMesgul(true);
    try { await fn(); } catch (e) { alert(mesaj(e)); }
    await yenile();
    setMesgul(false);
  };
  const karar = (s, onay) => window.confirm(`${s.SiparisKodu} ${onay ? "onaylansın ve iş emri açılsın" : "reddedilsin"} mi?`) && islem(() => axios.post(`${API}/${s.SiparisId}/karar`, { onay }));
  if (hata) return <div className="fs"><p role="alert">{hata} <button type="button" onClick={yenile}>Yeniden dene</button></p></div>;
  if (!veri) return <div className="fs"><p>Yükleniyor…</p></div>;
  return (
    <div className="fs">
      <h2>Onay bekleyen siparişler ({veri.bekleyen.length})</h2>
      {veri.bekleyen.length === 0 && <p>Onay bekleyen sipariş yok.</p>}
      {veri.bekleyen.map((s) => (
        <details key={s.SiparisId}>
          <summary><strong>{s.SiparisKodu}</strong> {s.CariAdi} · {s.SiparisTipi} · {s.SiparisVeren} · Teslim: {tarih(s.TeslimatTarihi)} · {Number(s.ToplamTutar || 0).toLocaleString("tr-TR")} TL</summary>
          <ul>{s.kalemler.map((k, i) => <li key={i}>{k.UrunAdi}: {Number(k.Miktar)} {k.Birim}</li>)}</ul>
          <button type="button" disabled={mesgul} onClick={() => karar(s, true)}>Onayla</button>{" "}
          <button type="button" disabled={mesgul} onClick={() => karar(s, false)}>Reddet</button>
        </details>
      ))}
      <h2>İş emirleri</h2>
      <details open><summary>{veri.emirler.length} kayıt</summary>
        <table>
          <thead><tr><th>Sipariş</th><th>Cari</th><th>Ürün</th><th>Miktar</th><th>Termin</th><th>Durum</th></tr></thead>
          <tbody>{veri.emirler.map((e) => (
            <tr key={e.IsEmriId} className={e.Durum === "Tamamlandı" ? "secili" : ""}>
              <td>{e.SiparisKodu}</td><td>{e.CariAdi}</td><td>{e.UrunAdi}</td><td>{Number(e.Miktar)} {e.Birim}</td><td>{tarih(e.Termin)}</td>
              <td><select value={e.Durum} disabled={mesgul} onChange={(ev) => islem(() => axios.put(`${API}/is-emri/${e.IsEmriId}`, { durum: ev.target.value }))}><option>Bekliyor</option><option>Üretimde</option><option>Tamamlandı</option></select></td>
            </tr>
          ))}</tbody>
        </table>
      </details>
    </div>
  );
}
