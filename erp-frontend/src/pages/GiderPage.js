import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { fisOku } from "./fisOku";
import "./FasonSartnamePage.css";

const API = "http://localhost:5000/api/genel-gider";
const KATEGORI = ["Akaryakıt", "Yemek", "Ulaşım", "Kargo", "Kırtasiye", "Kira", "Elektrik / Su / Doğalgaz", "İnternet / Telefon", "Bakım / Onarım", "Temizlik", "Temsil / Ağırlama", "Vergi / Harç", "Diğer"];
const ODEME = ["Nakit", "Şirket kredi kartı", "Banka / Havale", "Personel cebinden"];
const BELGE = ["Fiş", "Fatura", "Belgesiz", "Makbuz"];
const mesaj = (e) => e.response?.data?.error || "Sunucuya ulaşılamadı.";
const tl = (v) => `${Number(v || 0).toLocaleString("tr-TR", { minimumFractionDigits: 2 })} TL`;
const BOS = { Tarih: "", Satici: "", BelgeTuru: "Fiş", BelgeNo: "", Kategori: "", OdemeSekli: "Nakit", Tutar: "", Kdv: "", Aciklama: "" };
const formVerisi = (v, dosya) => {
  const f = new FormData();
  Object.entries(v).forEach(([k, x]) => f.append(k, x ?? ""));
  if (dosya) f.append("dosya", dosya);
  return f;
};

function Satir({ g, yenile }) {
  const [v, setV] = useState({ ...BOS, ...Object.fromEntries(Object.keys(BOS).map((k) => [k, g[k] ?? ""])), Tarih: String(g.Tarih || "").slice(0, 10) });
  const [mesgul, setMesgul] = useState(false);
  const yap = async (fn) => { setMesgul(true); try { await fn(); await yenile(); } catch (e) { alert(mesaj(e)); } setMesgul(false); };
  const alan = (k, tip, secenek) => (
    <td>{secenek
      ? <select aria-label={k} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })}><option value="">Seçin</option>{secenek.map((x) => <option key={x}>{x}</option>)}</select>
      : <input aria-label={k} type={tip} step="0.01" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}</td>
  );
  const ac = async () => {
    const pencere = window.open("", "_blank");
    try { const r = await axios.get(`http://localhost:5000${g.DosyaYolu}`, { responseType: "blob" }); if (pencere) pencere.location = URL.createObjectURL(r.data); }
    catch { pencere?.close(); alert("Dosya açılamadı."); }
  };
  return (
    <tr className={g.Durum === "Onaylı" ? "" : "yaklasti"}>
      <td>{g.DosyaYolu ? <button type="button" onClick={ac}>Fişi aç</button> : "—"}</td>
      {alan("Tarih", "date")}{alan("Satici", "text")}{alan("BelgeTuru", "", BELGE)}{alan("BelgeNo", "text")}{alan("Kategori", "", KATEGORI)}{alan("OdemeSekli", "", ODEME)}{alan("Tutar", "number")}{alan("Kdv", "number")}{alan("Aciklama", "text")}
      <td>
        <button type="button" disabled={mesgul} onClick={() => yap(() => axios.put(`${API}/${g.GiderId}`, { ...v, Durum: "Onaylı" }))}>{g.Durum === "Onaylı" ? "Güncelle" : "Onayla"}</button>
        {g.Durum !== "Onaylı" && <button type="button" disabled={mesgul} onClick={() => window.confirm("Taslak silinsin mi?") && yap(() => axios.delete(`${API}/${g.GiderId}`))}>Sil</button>}
      </td>
    </tr>
  );
}

export default function GiderPage() {
  const [ay, setAy] = useState(() => new Date().toLocaleDateString("sv-SE").slice(0, 7));
  const [liste, setListe] = useState(null);
  const [hata, setHata] = useState("");
  const [durum, setDurum] = useState("");
  const [yeni, setYeni] = useState(BOS);
  const [mesgul, setMesgul] = useState(false);
  const yenile = useCallback(() => axios.get(API, { params: { ay } }).then((r) => { setListe(r.data); setHata(""); }).catch((e) => setHata(mesaj(e))), [ay]);
  useEffect(() => { yenile(); }, [yenile]);

  const ekle = async (e) => {
    e.preventDefault();
    setMesgul(true);
    try { await axios.post(API, formVerisi({ ...yeni, Durum: "Onaylı" })); setYeni(BOS); await yenile(); } catch (err) { alert(mesaj(err)); }
    setMesgul(false);
  };
  const toplu = async (e) => {
    const dosyalar = Array.from(e.target.files);
    e.target.value = "";
    if (!dosyalar.length) return;
    setMesgul(true);
    const sorunlar = [];
    let okuyucu = null, eklenen = 0;
    try {
      const { createWorker } = await import("tesseract.js");
      okuyucu = await createWorker("tur");
    } catch { sorunlar.push("Otomatik okuma başlatılamadı (internet gerekir). Fişler boş taslak olarak ekleniyor."); }
    for (const [i, d] of dosyalar.entries()) {
      setDurum(`${i + 1} / ${dosyalar.length} okunuyor: ${d.name}`);
      let oneri = {};
      if (okuyucu && d.type.startsWith("image/")) {
        try { oneri = fisOku((await okuyucu.recognize(d)).data.text); } catch { sorunlar.push(`${d.name}: okunamadı, elle doldurun.`); }
      }
      try { await axios.post(API, formVerisi({ ...BOS, ...oneri }, d)); eklenen += 1; } catch (err) { sorunlar.push(`${d.name}: ${mesaj(err)}`); }
    }
    if (okuyucu) await okuyucu.terminate();
    setDurum([`${eklenen} fiş taslak olarak eklendi. Kontrol edip onaylayın.`, ...sorunlar].join("\n"));
    await yenile();
    setMesgul(false);
  };

  const onayli = (liste || []).filter((g) => g.Durum === "Onaylı");
  const toplam = (k) => onayli.reduce((s, g) => s + Number(g[k] || 0), 0);
  const kategoriler = KATEGORI.map((k) => [k, onayli.filter((g) => g.Kategori === k).reduce((s, g) => s + Number(g.Tutar), 0)]).filter(([, t]) => t > 0);
  const girdi = (k, ad, tip, secenek) => (
    <label>{ad}{secenek
      ? <select value={yeni[k]} required={k === "Kategori"} onChange={(e) => setYeni({ ...yeni, [k]: e.target.value })}><option value="">Seçin</option>{secenek.map((x) => <option key={x}>{x}</option>)}</select>
      : <input type={tip} step="0.01" required={k === "Tarih" || k === "Tutar"} value={yeni[k]} onChange={(e) => setYeni({ ...yeni, [k]: e.target.value })} />}</label>
  );
  return (
    <div className="fs">
      <header><h2>Genel Gider Yönetimi</h2><label>Ay <input type="month" value={ay} onChange={(e) => setAy(e.target.value)} /></label></header>
      <p>Bu ay onaylı gider: <b>{tl(toplam("Tutar"))}</b> (KDV {tl(toplam("Kdv"))}){kategoriler.length > 0 && ` · ${kategoriler.map(([k, t]) => `${k}: ${tl(t)}`).join(" · ")}`}</p>
      <div className="fs-form">
        <label>Fişleri toplu yükle (fotoğraf veya PDF)<input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" disabled={mesgul} onChange={toplu} /></label>
      </div>
      {durum && <p role="status" style={{ whiteSpace: "pre-line" }}>{durum}</p>}
      <form className="fs-form" onSubmit={ekle}>
        {girdi("Tarih", "Tarih *", "date")}{girdi("Satici", "Satıcı / yer", "text")}{girdi("BelgeTuru", "Belge", "", BELGE)}{girdi("BelgeNo", "Belge no", "text")}{girdi("Kategori", "Kategori *", "", KATEGORI)}{girdi("OdemeSekli", "Ödeme", "", ODEME)}{girdi("Tutar", "Tutar (KDV dahil) *", "number")}{girdi("Kdv", "KDV tutarı", "number")}{girdi("Aciklama", "Açıklama", "text")}
        <button type="submit" disabled={mesgul}>Gider ekle</button>
      </form>
      {hata && <p role="alert">{hata} <button type="button" onClick={yenile}>Yeniden dene</button></p>}
      {liste && (liste.length === 0 ? <p>Bu ay gider kaydı yok.</p> : (
        <details open><summary>{liste.length - onayli.length} taslak, {onayli.length} onaylı</summary>
          <table>
            <thead><tr>{["Fiş", "Tarih", "Satıcı", "Belge", "No", "Kategori", "Ödeme", "Tutar", "KDV", "Açıklama", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{liste.map((g) => <Satir key={g.GiderId} g={g} yenile={yenile} />)}</tbody>
          </table>
        </details>
      ))}
    </div>
  );
}
