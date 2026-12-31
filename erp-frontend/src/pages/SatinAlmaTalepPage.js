import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { Girdiler } from "./FasonSartnamePage";

const API = "http://localhost:5000/api/satinalma-talep";
const TALEP = [["Urun", "Ürün / hizmet *"], ["Miktar", "Miktar *", "number"], ["Birim", "Birim", ["Adet", "Kg", "Metre", "Koli", "Takım"]], ["TalepEden", "Talep eden *"], ["IhtiyacTarihi", "İhtiyaç tarihi", "date"], ["Gerekce", "Gerekçe", "area"]];
const TEKLIF = [["Tedarikci", "Tedarikçi *"], ["BirimFiyat", "Birim fiyat *", "number"], ["ParaBirimi", "Para birimi", ["TL", "USD", "EUR"]], ["TeslimGun", "Teslim (gün)", "number"], ["Notlar", "Not"]];
const mesaj = (e) => e.response?.data?.error || "Sunucuya ulaşılamadı.";

export default function SatinAlmaTalepPage() {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState("");
  const [yeni, setYeni] = useState(false);
  const yenile = useCallback(() => axios.get(API).then((r) => { setListe(r.data); setHata(""); }).catch((e) => setHata(mesaj(e))), []);
  useEffect(() => { yenile(); }, [yenile]);
  const put = async (yol, soru, veri) => {
    if (!window.confirm(soru)) return;
    try { await axios.put(`${API}/${yol}`, veri); } catch (e) { alert(mesaj(e)); }
    yenile();
  };
  return (
    <div className="fs">
      <header><h2>Satın Alma Talepleri</h2><button type="button" onClick={() => setYeni(!yeni)}>{yeni ? "Kapat" : "+ Yeni talep"}</button></header>
      {yeni && <Girdiler alanlar={TALEP} buton="Onaya gönder" gonder={async (v) => { await axios.post(API, v); setYeni(false); await yenile(); }} />}
      {hata && <p role="alert">{hata} <button type="button" onClick={yenile}>Yeniden dene</button></p>}
      {!liste && !hata && <p>Yükleniyor…</p>}
      {liste?.length === 0 && <p>Henüz talep yok.</p>}
      {liste?.map((t) => {
        const adet = new Set(t.teklifler.map((q) => q.Tedarikci.toLocaleLowerCase("tr-TR"))).size;
        const toplaniyor = t.Durum === "Teklif Toplanıyor";
        return (
          <details key={t.TalepId}>
            <summary><strong>{t.Urun}</strong> {Number(t.Miktar)} {t.Birim} · {t.TalepEden} · {t.Durum} · {adet}/3 teklif</summary>
            <p>{t.Gerekce}</p>
            {t.Durum === "Onay Bekliyor" && <p><button type="button" onClick={() => put(`${t.TalepId}/karar`, "Talep onaylansın mı?", { onay: true })}>Talebi onayla</button> <button type="button" onClick={() => put(`${t.TalepId}/karar`, "Talep reddedilsin mi?", { onay: false })}>Reddet</button></p>}
            {t.teklifler.length > 0 && (
              <table>
                <thead><tr><th>Tedarikçi</th><th>Birim fiyat</th><th>Toplam</th><th>Teslim</th><th>Not</th><th /></tr></thead>
                <tbody>{t.teklifler.map((q) => (
                  <tr key={q.TeklifId} className={t.SecilenTeklifId === q.TeklifId ? "secili" : ""}>
                    <td>{q.Tedarikci}</td><td>{Number(q.BirimFiyat).toLocaleString("tr-TR")} {q.ParaBirimi}</td>
                    <td>{(q.BirimFiyat * t.Miktar).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} {q.ParaBirimi}</td>
                    <td>{q.TeslimGun ? `${q.TeslimGun} gün` : "—"}</td><td>{q.Notlar}</td>
                    <td>{toplaniyor && <button type="button" disabled={adet < 3} title={adet < 3 ? "En az 3 teklif gerekir" : ""} onClick={() => put(`${t.TalepId}/satinal/${q.TeklifId}`, `${q.Tedarikci} teklifiyle satın alma onaylansın mı?`)}>Satın almayı onayla</button>}{t.SecilenTeklifId === q.TeklifId && "Seçildi"}</td>
                  </tr>
                ))}</tbody>
              </table>
            )}
            {toplaniyor && <Girdiler alanlar={TEKLIF} buton="Teklif ekle" gonder={async (v) => { await axios.post(`${API}/${t.TalepId}/teklif`, v); await yenile(); }} />}
            {t.Durum === "Satın Alma Onaylandı" && <p><button type="button" onClick={() => put(`${t.TalepId}/alindi`, "Satın alındı olarak işaretlensin mi?")}>Satın alındı</button></p>}
          </details>
        );
      })}
    </div>
  );
}
