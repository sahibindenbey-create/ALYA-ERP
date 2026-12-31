import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import "./FasonSartnamePage.css";

const API = "http://localhost:5000/api/fason-sartname";
const SARTNAME = [["Baslik", "Şartname başlığı *"], ["Urun", "Gönderilecek ürün *"], ["Islem", "Yapılacak işlem *"], ["Miktar", "Miktar *", "number"], ["Birim", "Birim", ["Adet", "Kg", "Metre", "m²", "Takım"]], ["Termin", "Termin", "date"], ["GidisSekli", "Gidiş şekli (koli, palet…)"], ["DonusSekli", "Dönüş şekli"], ["OdemeTakvimi", "Ödeme takvimi"], ["Detay", "Teknik detaylar", "area"]];
const TEKLIF = [["Fasoncu", "Fasoncu *"], ["BirimFiyat", "Birim fiyat *", "number"], ["ParaBirimi", "Para birimi", ["TL", "USD", "EUR"]], ["TeklifTarihi", "Teklif tarihi *", "date"], ["TeslimGun", "Teslim (gün)", "number"], ["Notlar", "Not"]];
const tarih = (d) => (d ? new Date(d).toLocaleDateString("tr-TR") : "—");
const mesaj = (e) => e.response?.data?.error || "Sunucuya ulaşılamadı.";

export function Girdiler({ alanlar, gonder, buton }) {
  const [v, setV] = useState({});
  const [mesgul, setMesgul] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setMesgul(true);
    try { await gonder(v); setV({}); } catch (err) { alert(mesaj(err)); }
    setMesgul(false);
  };
  return (
    <form className="fs-form" onSubmit={submit}>
      {alanlar.map(([ad, etiket, tip]) => {
        const p = { value: v[ad] || "", onChange: (e) => setV({ ...v, [ad]: e.target.value }), required: etiket.endsWith("*") };
        return (
          <label key={ad} className={tip === "area" ? "genis" : ""}>{etiket}
            {Array.isArray(tip) ? <select {...p}>{tip.map((x) => <option key={x}>{x}</option>)}</select>
              : tip === "area" ? <textarea rows={3} {...p} />
              : <input type={tip || "text"} step={tip === "number" ? "any" : undefined} {...p} />}
          </label>
        );
      })}
      <button type="submit" disabled={mesgul}>{buton}</button>
    </form>
  );
}

function Resim({ sartname, tur, ad, yol, yenile }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let u = "", iptal = false;
    setUrl("");
    if (yol) axios.get(`http://localhost:5000${yol}`, { responseType: "blob" }).then((r) => { if (!iptal) { u = URL.createObjectURL(r.data); setUrl(u); } }).catch(() => {});
    return () => { iptal = true; if (u) URL.revokeObjectURL(u); };
  }, [yol]);
  const yukle = async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const f = new FormData();
    f.append("resim", file);
    try { await axios.post(`${API}/${sartname}/resim/${tur}`, f); yenile(); } catch (err) { alert(mesaj(err)); }
  };
  return (
    <label className="fs-resim">{ad}
      {url ? <img src={url} alt={ad} /> : <span>Resim seçin</span>}
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={yukle} />
    </label>
  );
}

export default function FasonSartnamePage() {
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState("");
  const [yeni, setYeni] = useState(false);
  const yenile = useCallback(() => axios.get(API).then((r) => { setListe(r.data); setHata(""); }).catch((e) => setHata(mesaj(e))), []);
  useEffect(() => { yenile(); }, [yenile]);
  const sec = async (s, t) => { try { await axios.put(`${API}/${s}/teklif/${t}/sec`); yenile(); } catch (e) { alert(mesaj(e)); } };
  return (
    <div className="fs">
      <header><h2>Fason Şartname ve Teklifler</h2><button type="button" onClick={() => setYeni(!yeni)}>{yeni ? "Kapat" : "+ Yeni şartname"}</button></header>
      {yeni && <Girdiler alanlar={SARTNAME} buton="Şartnameyi kaydet" gonder={async (v) => { await axios.post(API, v); setYeni(false); await yenile(); }} />}
      {hata && <p role="alert">{hata} <button type="button" onClick={yenile}>Yeniden dene</button></p>}
      {!liste && !hata && <p>Yükleniyor…</p>}
      {liste?.length === 0 && <p>Henüz şartname yok. “Yeni şartname” ile başlayın.</p>}
      {liste?.map((s) => (
        <details key={s.SartnameId}>
          <summary><strong>{s.Baslik}</strong> {s.Urun} · {Number(s.Miktar)} {s.Birim} · Termin: {tarih(s.Termin)} · {s.teklifler.length} teklif</summary>
          <p><b>İşlem:</b> {s.Islem}<br /><b>Gidiş:</b> {s.GidisSekli || "—"} · <b>Dönüş:</b> {s.DonusSekli || "—"}<br /><b>Ödeme:</b> {s.OdemeTakvimi || "—"}<br />{s.Detay}</p>
          <div className="fs-resimler">
            <Resim sartname={s.SartnameId} tur="oncesi" ad="İşlem öncesi" yol={s.OncesiDosya} yenile={yenile} />
            <Resim sartname={s.SartnameId} tur="sonrasi" ad="İşlem sonrası" yol={s.SonrasiDosya} yenile={yenile} />
          </div>
          <table>
            <thead><tr><th>Fasoncu</th><th>Tarih</th><th>Birim fiyat</th><th>Toplam</th><th>Teslim</th><th>Not</th><th /></tr></thead>
            <tbody>{s.teklifler.map((t) => (
              <tr key={t.TeklifId} className={t.Secildi ? "secili" : ""}>
                <td>{t.Fasoncu}</td><td>{tarih(t.TeklifTarihi)}</td><td>{Number(t.BirimFiyat).toLocaleString("tr-TR")} {t.ParaBirimi}</td>
                <td>{(t.BirimFiyat * s.Miktar).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} {t.ParaBirimi}</td>
                <td>{t.TeslimGun ? `${t.TeslimGun} gün` : "—"}</td><td>{t.Notlar}</td>
                <td>{t.Secildi ? "Seçildi" : <button type="button" onClick={() => sec(s.SartnameId, t.TeklifId)}>Seç</button>}</td>
              </tr>
            ))}</tbody>
          </table>
          <Girdiler alanlar={TEKLIF} buton="Teklif ekle" gonder={async (v) => { await axios.post(`${API}/${s.SartnameId}/teklif`, v); await yenile(); }} />
        </details>
      ))}
    </div>
  );
}
