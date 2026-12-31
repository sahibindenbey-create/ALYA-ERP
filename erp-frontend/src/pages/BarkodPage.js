import React, { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import JsBarcode from "jsbarcode";
import "./FasonSartnamePage.css";
import "./BarkodPage.css";

const API = "http://localhost:5000/api";
const ISLEMLER = [["URETIM", "Üretime çıkış", "OUT"], ["FASON", "Fasona gönderim", "OUT"], ["SEVK", "Sipariş gönderimi", "OUT"], ["KABUL", "Mal kabul", "IN"], ["FASON_DONUS", "Fasondan dönüş", "IN"]];
const mesaj = (e) => e.response?.data?.error || e.message;
const barkodu = (u) => String(u.Barkod || u.UrunKodu || "").trim();

export default function BarkodPage() {
  const [urunler, setUrunler] = useState([]);
  const [stok, setStok] = useState({ warehouses: [], locations: [] });
  const [kod, setKod] = useState("");
  const [urun, setUrun] = useState(null);
  const [adet, setAdet] = useState("1");
  const [secim, setSecim] = useState({ islem: "URETIM", depo: "", lokasyon: "", ref: "" });
  const [olcu, setOlcu] = useState({ en: 100, boy: 50, kopya: 1 });
  const [bilgi, setBilgi] = useState("");
  const [mesgul, setMesgul] = useState(false);
  const okut = useRef(null), svg = useRef(null), kilit = useRef(false);

  const yukle = useCallback(() => Promise.all([axios.get(`${API}/urunler`), axios.get(`${API}/stok/v2/overview`)])
    .then(([u, s]) => { setUrunler(u.data); setStok(s.data); })
    .catch((e) => setBilgi(`Veriler alınamadı: ${mesaj(e)}`)), []);
  useEffect(() => { yukle(); okut.current?.focus(); }, [yukle]);
  useEffect(() => {
    if (!urun || !svg.current) return;
    try { JsBarcode(svg.current, barkodu(urun), { format: "CODE128", height: 60, width: 2, fontSize: 16, margin: 4 }); }
    catch { setBilgi("Bu kod barkoda çevrilemiyor (Türkçe karakter olmamalı)."); }
  }, [urun]);

  const bul = (e) => {
    e.preventDefault();
    const aranan = kod.trim().toUpperCase();
    if (!aranan) return;
    const u = urunler.find((x) => [x.Barkod, x.UrunKodu].some((k) => String(k || "").trim().toUpperCase() === aranan));
    setUrun(u || null);
    setBilgi(u ? "" : `"${kod}" kodlu ürün bulunamadı.`);
    setKod("");
  };
  const lokasyonlar = stok.locations.filter((l) => String(l.DepoId) === secim.depo);
  const kaydet = async (e) => {
    e.preventDefault();
    if (kilit.current || !urun) return;
    if (!secim.depo || !secim.lokasyon) return setBilgi("Depo ve lokasyon seçin.");
    kilit.current = true;
    setMesgul(true);
    const [tip, ad, yon] = ISLEMLER.find((x) => x[0] === secim.islem);
    try {
      await axios.post(`${API}/stok/v2/movement`, { productId: urun.UrunId, warehouseId: Number(secim.depo), locationId: Number(secim.lokasyon), type: yon, quantity: Number(adet), referenceType: tip, note: [ad, secim.ref].filter(Boolean).join(" - ") });
      setBilgi(`Kaydedildi: ${urun.UrunAdi}, ${adet} ${urun.Birim || ""} (${ad})`);
      setUrun(null);
      setAdet("1");
      okut.current?.focus();
    } catch (err) { setBilgi(mesaj(err)); }
    kilit.current = false;
    setMesgul(false);
  };
  const sec = (k) => (e) => setSecim({ ...secim, [k]: e.target.value, ...(k === "depo" ? { lokasyon: "" } : {}) });

  return (
    <div className="fs brk">
      <h2>Barkod İşlemleri</h2>
      <div className="fs-form">
        <label>İşlem<select value={secim.islem} onChange={sec("islem")}>{ISLEMLER.map(([k, ad]) => <option key={k} value={k}>{ad}</option>)}</select></label>
        <label>Depo<select value={secim.depo} onChange={sec("depo")}><option value="">Seçiniz</option>{stok.warehouses.map((d) => <option key={d.DepoId} value={d.DepoId}>{d.DepoAdi}</option>)}</select></label>
        <label>Lokasyon<select value={secim.lokasyon} onChange={sec("lokasyon")}><option value="">Seçiniz</option>{lokasyonlar.map((l) => <option key={l.LokasyonId} value={l.LokasyonId}>{l.LokasyonAdi || l.LokasyonKodu}</option>)}</select></label>
        <label>İş emri / sipariş no<input value={secim.ref} onChange={sec("ref")} /></label>
      </div>
      <form onSubmit={bul}><input ref={okut} className="brk-okut" placeholder="Barkodu okutun veya ürün kodunu yazıp Enter'a basın" value={kod} onChange={(e) => setKod(e.target.value)} /></form>
      {bilgi && <p role="status"><strong>{bilgi}</strong></p>}
      {urun && (<>
        <form className="fs-form" onSubmit={kaydet}>
          <label>{urun.UrunKodu} · {urun.UrunAdi}<input type="number" min="0.01" step="any" required value={adet} onChange={(e) => setAdet(e.target.value)} /></label>
          <button type="submit" disabled={mesgul}>Stok hareketini kaydet</button>
        </form>
        <div className="fs-form">
          {[["en", "Etiket eni (mm)"], ["boy", "Etiket boyu (mm)"], ["kopya", "Kopya"]].map(([k, ad]) => <label key={k}>{ad}<input type="number" min="1" max="500" value={olcu[k]} onChange={(e) => setOlcu({ ...olcu, [k]: e.target.value })} /></label>)}
          <button type="button" onClick={() => window.print()}>Etiket yazdır</button>
        </div>
        <style>{`@media print{@page{size:${Number(olcu.en)}mm ${Number(olcu.boy)}mm;margin:0}.brk-etiket{width:${Number(olcu.en)}mm;height:${Number(olcu.boy) - 1}mm}}`}</style>
        <div className="brk-etiket"><strong>{urun.UrunAdi}</strong><svg ref={svg} /></div>
        {Array.from({ length: Math.min(Math.max(Number(olcu.kopya) - 1, 0), 499) }, (_, i) => <div key={i} className="brk-etiket kopya" dangerouslySetInnerHTML={{ __html: svg.current ? `<strong></strong>${svg.current.outerHTML}` : "" }} ref={(el) => { if (el?.firstChild) el.firstChild.textContent = urun.UrunAdi; }} />)}
      </>)}
    </div>
  );
}
