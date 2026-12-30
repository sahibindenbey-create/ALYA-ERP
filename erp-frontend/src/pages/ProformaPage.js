import React, { useEffect, useState } from "react";
import axios from "axios";
import { useParams, useNavigate } from "react-router-dom";
import "./ProformaPage.css";

const L = {
  tr: { proforma: "PROFORMA FATURA", teklif: "TEKLİF", seller: "Satıcı bilgileri", sellerHint: "Firma unvanı, adres, vergi no, banka ve IBAN/SWIFT yazın", buyer: "Alıcı", no: "No", date: "Tarih", valid: "Geçerlilik", code: "Kod", desc: "Açıklama", qty: "Miktar", price: "Birim fiyat", disc: "İsk. %", vat: "KDV %", total: "Tutar", sub: "Ara toplam", vatTotal: "KDV", grand: "Genel toplam", pay: "Ödeme şekli", delivery: "Teslimat süresi", notes: "Notlar", locale: "tr-TR" },
  en: { proforma: "PROFORMA INVOICE", teklif: "QUOTATION", seller: "Seller", sellerHint: "Company name, address, tax no, bank and IBAN/SWIFT", buyer: "Buyer", no: "No", date: "Date", valid: "Valid until", code: "Code", desc: "Description", qty: "Quantity", price: "Unit price", disc: "Disc. %", vat: "VAT %", total: "Amount", sub: "Subtotal", vatTotal: "VAT", grand: "Grand total", pay: "Payment terms", delivery: "Delivery time", notes: "Notes", locale: "en-GB" },
};

export default function ProformaPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [t, setT] = useState(null);
  const [hata, setHata] = useState(false);
  const [dil, setDil] = useState("tr");
  const [tip, setTip] = useState("proforma");
  const [satici, setSatici] = useState(() => { try { return localStorage.getItem("proforma-satici") || ""; } catch { return ""; } });
  useEffect(() => { axios.get(`http://localhost:5000/api/teklifler/${id}`).then((r) => setT(r.data)).catch(() => setHata(true)); }, [id]);
  if (hata) return <p role="alert">Teklif alınamadı. Sunucuyu kontrol edip sayfayı yenileyin.</p>;
  if (!t) return <p>Yükleniyor…</p>;
  const s = L[dil];
  const kur = t.ParaBirimi === "TRY" || !t.ParaBirimi ? "TL" : t.ParaBirimi;
  const para = (v) => `${Number(v || 0).toLocaleString(s.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${dil === "en" && kur === "TL" ? "TRY" : kur}`;
  const gun = (d) => (d ? new Date(d).toLocaleDateString(s.locale) : "—");
  const saticiYaz = (v) => { setSatici(v); try { localStorage.setItem("proforma-satici", v); } catch { /* yalnızca bu oturum */ } };
  return (
    <div className="pf">
      <div className="pf-arac">
        <button type="button" onClick={() => navigate(-1)}>Geri</button>
        <select aria-label="Dil" value={dil} onChange={(e) => setDil(e.target.value)}><option value="tr">Türkçe</option><option value="en">English</option></select>
        <select aria-label="Belge türü" value={tip} onChange={(e) => setTip(e.target.value)}><option value="proforma">Proforma</option><option value="teklif">Teklif</option></select>
        <button type="button" onClick={() => window.print()}>Yazdır / PDF</button>
      </div>
      <article className="pf-belge" lang={dil}>
        <header><h1>{s[tip]}</h1><div>{s.no}: {t.TeklifKodu}<br />{s.date}: {gun(t.TeklifTarihi)}<br />{s.valid}: {gun(t.GecerlilikTarihi)}</div></header>
        <div className="pf-taraflar">
          <div><h3>{s.seller}</h3><textarea className="pf-satici" rows={5} placeholder={s.sellerHint} value={satici} onChange={(e) => saticiYaz(e.target.value)} /><div className="pf-satici-baski">{satici}</div></div>
          <div><h3>{s.buyer}</h3><p>{t.CariAdi}</p></div>
        </div>
        <table>
          <thead><tr>{["code", "desc", "qty", "price", "disc", "vat", "total"].map((k) => <th key={k}>{s[k]}</th>)}</tr></thead>
          <tbody>{t.items.map((i, n) => (
            <tr key={n}>
              <td>{i.UrunKodu}</td><td contentEditable suppressContentEditableWarning>{i.UrunAdi}</td><td>{Number(i.Miktar)} {i.Birim}</td>
              <td>{para(i.BirimFiyat)}</td><td>{Number(i.Iskonto ?? i.IskontoOrani ?? 0)}</td><td>{Number(i.KdvOrani || 0)}</td><td>{para(i.SatirToplam)}</td>
            </tr>
          ))}</tbody>
        </table>
        <div className="pf-toplam"><div>{s.sub}: {para(t.AraToplam)}</div><div>{s.vatTotal}: {para(t.KdvToplam)}</div><strong>{s.grand}: {para(t.GenelToplam)}</strong></div>
        <p><b>{s.pay}:</b> <span contentEditable suppressContentEditableWarning>{t.OdemeSekli || "—"}</span><br /><b>{s.delivery}:</b> <span contentEditable suppressContentEditableWarning>{t.TeslimatSuresi || "—"}</span></p>
        {t.Notlar && <p><b>{s.notes}:</b> <span contentEditable suppressContentEditableWarning>{t.Notlar}</span></p>}
      </article>
    </div>
  );
}
