import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import * as XLSX from "xlsx";
import { DEFAULT_COMPANIES, getActiveCompanyId } from "../companyContext";
import "./MarketplacePricingPage.css";

const API = `${process.env.REACT_APP_API_URL || "http://localhost:5000/api"}/marketplace/pricing`;
const IMPORT_CONFIRM = "FIYAT_CALISMASI_YUKLE";

const TABAN_ETIKET = {
  "": "Belirsiz (seçilmeli)",
  KDV_HARIC: "KDV hariç fiyat × oran (üstüne KDV)",
  KDV_DAHIL: "KDV dahil fiyat × oran (üstüne KDV)"
};
const EKSIK_ETIKET = {
  SATIS_FIYATI: "satış fiyatı",
  KDV_ORANI: "KDV oranı",
  KOMISYON_ORANI: "komisyon oranı",
  KOMISYON_TABANI: "komisyon tabanı",
  KARGO_TUTARI: "kargo tutarı",
  BIRIM_MALIYET: "ürün maliyeti"
};

const money = (v) => (v === null || v === undefined ? "—" : Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const errText = (e) => e?.response?.data?.error || e?.message || "Beklenmeyen hata";

/* Hücre içi sayı düzenleme: odak kaybında veya Enter'da, değer değiştiyse kaydeder. */
function EditableNumber({ value, onCommit, nullable = false, label }) {
  const initial = value === null || value === undefined ? "" : String(value);
  const [text, setText] = useState(initial);
  useEffect(() => setText(initial), [initial]);
  const commit = () => {
    if (text === initial) return;
    if (text.trim() === "") {
      if (nullable) onCommit(null);
      else setText(initial);
      return;
    }
    const n = Number(text.replace(",", "."));
    if (!Number.isFinite(n)) { setText(initial); return; }
    onCommit(n);
  };
  return (
    <input
      className="fc-input"
      aria-label={label}
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
    />
  );
}

function statusOf(row) {
  const eksik = (row.eksikVeri || []).filter((x) => x !== "BIRIM_MALIYET");
  if (eksik.length) return { tone: "bad", text: `Eksik: ${eksik.map((x) => EKSIK_ETIKET[x] || x).join(", ")}` };
  if (row.netKar === null || row.netKar === undefined) return { tone: "muted", text: "Maliyet girilmedi" };
  if ((row.uyarilar || []).includes("ZARAR")) return { tone: "bad", text: "Zarar" };
  return { tone: "ok", text: "Tamam" };
}

export default function MarketplacePricingPage() {
  const [channels, setChannels] = useState([]);
  const [selected, setSelected] = useState("");
  const [table, setTable] = useState(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [seed, setSeed] = useState(null);
  const [seedName, setSeedName] = useState("");
  const [importMode, setImportMode] = useState("ekle");
  const [preview, setPreview] = useState(null);

  const company = DEFAULT_COMPANIES.find((c) => c.CompanyId === getActiveCompanyId());

  const loadChannels = useCallback(async () => {
    try {
      setError("");
      const { data } = await axios.get(`${API}/channels`);
      setChannels(data.kanallar || []);
      setSelected((cur) => (data.kanallar?.some((k) => k.kanalKodu === cur) ? cur : data.kanallar?.[0]?.kanalKodu || ""));
    } catch (e) { setError(errText(e)); }
  }, []);

  const loadTable = useCallback(async (kod) => {
    if (!kod) { setTable(null); return; }
    try {
      setError("");
      const { data } = await axios.get(`${API}/${kod}`);
      setTable(data);
      const k = data.kanal;
      setDraft({
        komisyonTabani: k.komisyonTabani || "",
        stopajOrani: String(k.stopajOrani),
        iadeOrani: String(k.iadeOrani),
        hizmetKdvOrani: String(k.hizmetKdvOrani),
        platformUcreti: k.platformUcreti === null ? "" : String(k.platformUcreti),
        platformUcretiKdvDahil: !!k.platformUcretiKdvDahil,
        giderKdvIndirilebilir: !!k.giderKdvIndirilebilir,
        kargoFirmasi: k.kargoFirmasi || ""
      });
    } catch (e) { setTable(null); setError(errText(e)); }
  }, []);

  useEffect(() => { loadChannels(); }, [loadChannels]);
  useEffect(() => { loadTable(selected); }, [selected, loadTable]);

  const run = async (fn) => {
    try { setBusy(true); setError(""); setNotice(""); await fn(); }
    catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  };

  /* ---- ayarlar ---- */
  const settingsChanges = useMemo(() => {
    if (!table || !draft) return {};
    const k = table.kanal; const out = {};
    const nOrNull = (s) => (s.trim() === "" ? null : Number(s.replace(",", ".")));
    if ((draft.komisyonTabani || null) !== (k.komisyonTabani || null)) out.komisyonTabani = draft.komisyonTabani || null;
    for (const f of ["stopajOrani", "iadeOrani", "hizmetKdvOrani"]) if (Number(draft[f].replace(",", ".")) !== Number(k[f])) out[f] = Number(draft[f].replace(",", "."));
    if (nOrNull(draft.platformUcreti) !== (k.platformUcreti ?? null)) out.platformUcreti = nOrNull(draft.platformUcreti);
    for (const f of ["platformUcretiKdvDahil", "giderKdvIndirilebilir"]) if (draft[f] !== !!k[f]) out[f] = draft[f];
    if ((draft.kargoFirmasi || null) !== (k.kargoFirmasi || null)) out.kargoFirmasi = draft.kargoFirmasi || null;
    return out;
  }, [table, draft]);

  const saveSettings = () => run(async () => {
    if (Object.keys(settingsChanges).length === 0) { setNotice("Değişiklik yok."); return; }
    await axios.put(`${API}/${selected}/settings`, settingsChanges);
    setNotice("Ayarlar kaydedildi.");
    await loadTable(selected);
    await loadChannels();
  });

  /* ---- ürün hücresi ---- */
  const saveProduct = (urunKodu, field, value) => run(async () => {
    await axios.put(`${API}/${selected}/products/${encodeURIComponent(urunKodu)}`, { [field]: value });
    setNotice(`${urunKodu} güncellendi.`);
    await loadTable(selected);
  });

  /* ---- içe aktarma ---- */
  const onFile = (e) => {
    const file = e.target.files?.[0];
    setPreview(null); setSeed(null); setSeedName("");
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { setSeed(JSON.parse(String(reader.result))); setSeedName(file.name); setError(""); }
      catch (_) { setError("Dosya geçerli bir JSON değil."); }
    };
    reader.readAsText(file, "utf-8");
  };
  const previewImport = () => run(async () => {
    const { data } = await axios.post(`${API}/import`, { ...seed, dryRun: true, mod: importMode });
    setPreview(data);
  });
  const applyImport = () => run(async () => {
    if (!window.confirm(`Bu şirkete (${company?.CompanyName || getActiveCompanyId()}) ${preview?.kanalSayisi ?? "?"} pazaryeri ve ${preview?.urunSatiri ?? "?"} ürün satırı yüklenecek. Devam edilsin mi?`)) return;
    const { data } = await axios.post(`${API}/import`, { ...seed, dryRun: false, confirm: IMPORT_CONFIRM, mod: importMode });
    setNotice(`Yüklendi: ${data.kanalEklenen} kanal, ${data.urunEklenen} ürün, ${data.kargoEklenen} kargo tutarı eklendi; ${data.kanalGuncellenen + data.urunGuncellenen + data.kargoGuncellenen} kayıt güncellendi.`);
    setPreview(null);
    await loadChannels();
    await loadTable(selected);
  });

  /* ---- Excel'e aktar ---- */
  const exportXlsx = () => {
    if (!table) return;
    const rows = table.satirlar.map((r) => ({
      "ÜRÜN KODU": r.urunKodu, "ÜRÜN İSMİ": r.urunAdi, "ÜRÜN DESİ": r.desi, "LİSTE SATIŞ FİYATI": r.listeFiyatiKdvDahil,
      "ÜRÜN SATIŞ FİYATI": r.satisFiyatiKdvDahil, "KOMİSYON ORANI": r.komisyonOrani, "KOMİSYON KDV HARİÇ": r.komisyonKdvHaric,
      "STOPAJ BEDELİ": r.stopaj, "PLATFORM ÜCRETİ": r.platformUcretiKdvHaric, "EK KESİNTİLER": r.ekKesintilerKdvHaric, "KARGO (KDV HARİÇ)": r.kargoKdvHaric,
      "GİDER TOPLAMI": r.giderToplamiKdvHaric, "KDV DAHİL GİDER TOPLAMI": r.giderToplamiKdvDahil,
      "GİDERLER SONRASI ÜRÜN FİYATI": r.giderlerSonrasiUrunFiyati, "SATIŞTAN KALAN TUTAR KDV HARİÇ": r.satistanKalanKdvHaric,
      "ÜRÜN MALİYETİ (KDV HARİÇ)": r.birimMaliyetKdvHaric, "NET KÂR": r.netKar, "NET MARJ %": r.netMarjYuzde, "BAŞABAŞ FİYATI": r.basabasFiyatiKdvDahil
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), selected.slice(0, 31));
    XLSX.writeFile(wb, `fiyat-calismasi-${selected}.xlsx`);
  };

  const set = (field) => (e) => setDraft((d) => ({ ...d, [field]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const ozet = table?.ozet;
  const kanal = table?.kanal;

  return (
    <section className="fc-page">
      <header className="fc-hero">
        <div>
          <small>PAZARYERİ · FİYAT ÇALIŞMASI</small>
          <h1>Pazaryeri Fiyat Çalışması</h1>
          <p>Komisyon, stopaj, platform ücreti, kargo ve iade payından sonra her pazaryerinde ürün başına kalan tutarı gösterir.</p>
          <p className="fc-company">Aktif şirket: <b>{company?.CompanyName || `#${getActiveCompanyId()}`}</b> (veriler şirket bazlıdır)</p>
        </div>
        <div className="fc-actions">
          <button onClick={() => { loadChannels(); loadTable(selected); }} disabled={busy}>Yenile</button>
          <button onClick={exportXlsx} disabled={!table || busy}>Excel'e aktar</button>
        </div>
      </header>

      {error && <div className="fc-error" role="alert">{error}</div>}
      {notice && <div className="fc-notice" role="status">{notice}</div>}

      <article className="fc-card">
        <h2>Çalışmayı yükle</h2>
        <p className="fc-help">Düzeltilmiş fiyat çalışması dosyasını seçin (<code>erp-backend/seed/pazaryeri-fiyat-calismasi.json</code>). Önce önizleme yapılır, hiçbir şey yazılmaz.</p>
        <div className="fc-row">
          <input type="file" accept=".json,application/json" onChange={onFile} aria-label="Fiyat çalışması dosyası" />
          <label>Mod
            <select value={importMode} onChange={(e) => { setImportMode(e.target.value); setPreview(null); }}>
              <option value="ekle">Yalnız eksikleri ekle (mevcutları ezme)</option>
              <option value="guncelle">Mevcutların üzerine yaz</option>
            </select>
          </label>
          <button disabled={!seed || busy} onClick={previewImport}>Önizle</button>
          <button disabled={!preview || busy} onClick={applyImport}>Yükle</button>
        </div>
        {seedName && <p className="fc-help">Seçilen dosya: {seedName}</p>}
        {preview && (
          <div className="fc-preview" data-testid="import-preview">
            <b>Önizleme ({preview.mod}):</b> {preview.kanalSayisi} pazaryeri, {preview.urunSatiri} ürün satırı, {preview.kargoSatiri} kargo tutarı.
            Yeni pazaryerleri: {preview.yeniKanallar.join(", ") || "yok"}. Mevcut: {preview.mevcutKanallar.join(", ") || "yok"}.
          </div>
        )}
      </article>

      {channels.length === 0 ? (
        <article className="fc-card"><p>Bu şirkette henüz fiyat çalışması yok. Yukarıdan dosyayı yükleyin.</p></article>
      ) : (
        <>
          <nav className="fc-tabs" aria-label="Pazaryerleri">
            {channels.map((c) => (
              <button key={c.kanalKodu} className={c.kanalKodu === selected ? "active" : ""} onClick={() => setSelected(c.kanalKodu)}>
                {c.kanalAdi || c.kanalKodu} <span>{c.urunSayisi}</span>{!c.komisyonTabani && <em title="Komisyon tabanı belirsiz">!</em>}
              </button>
            ))}
          </nav>

          {ozet && (
            <div className="fc-summary">
              <div><span>Ürün</span><b>{ozet.urunSayisi}</b></div>
              <div><span>Hesaplanan</span><b>{ozet.hesaplanan}</b></div>
              <div className={ozet.eksikVeriliOlan ? "warn" : ""}><span>Eksik veri</span><b>{ozet.eksikVeriliOlan}</b></div>
              <div><span>Net kâr hesaplanan</span><b>{ozet.netKarHesaplanan}</b></div>
              <div className={ozet.zarardaOlan ? "warn" : ""}><span>Zararda</span><b>{ozet.zarardaOlan}</b></div>
            </div>
          )}

          {kanal && draft && (
            <article className="fc-card">
              <h2>{kanal.kanalAdi || kanal.kanalKodu} ayarları</h2>
              {ozet?.kanalEksikVeri?.length > 0 && (
                <div className="fc-warn" role="alert">Komisyon tabanı seçilmeden bu pazaryerinde hesap yapılamaz. Pazaryerinin faturasına bakarak seçin.</div>
              )}
              {kanal.notlar && <p className="fc-help">Not: {kanal.notlar}</p>}
              <div className="fc-settings">
                <label>Komisyon tabanı
                  <select value={draft.komisyonTabani} onChange={set("komisyonTabani")}>
                    {Object.entries(TABAN_ETIKET).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </label>
                <label>Stopaj %<input value={draft.stopajOrani} onChange={set("stopajOrani")} inputMode="decimal" /></label>
                <label>İade payı %<input value={draft.iadeOrani} onChange={set("iadeOrani")} inputMode="decimal" /></label>
                <label>Hizmet KDV %<input value={draft.hizmetKdvOrani} onChange={set("hizmetKdvOrani")} inputMode="decimal" /></label>
                <label>Platform ücreti (boş = yok)<input value={draft.platformUcreti} onChange={set("platformUcreti")} inputMode="decimal" /></label>
                <label className="fc-check"><input type="checkbox" checked={draft.platformUcretiKdvDahil} onChange={set("platformUcretiKdvDahil")} />Platform ücreti KDV dahil</label>
                <label>Kargo firması
                  <select value={draft.kargoFirmasi} onChange={set("kargoFirmasi")}>
                    <option value="">Seçilmedi</option>
                    {(table.kargoFirmalari || []).map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
                <label className="fc-check"><input type="checkbox" checked={draft.giderKdvIndirilebilir} onChange={set("giderKdvIndirilebilir")} />Gider KDV'si indirilebilir (mahsup ediliyor)</label>
              </div>
              {(kanal.ekKesintiler || []).length > 0 && (
                <p className="fc-help">Ek kesintiler: {kanal.ekKesintiler.map((e) => `${e.ad} (${e.oran !== undefined ? `%${e.oran}` : `${e.tutar} ₺`})`).join(", ")}</p>
              )}
              <button disabled={busy || Object.keys(settingsChanges).length === 0} onClick={saveSettings}>Ayarları kaydet</button>
            </article>
          )}

          {table && (
            <article className="fc-card fc-tablecard">
              <h2>Ürün tablosu</h2>
              <p className="fc-help">Satış fiyatı, komisyon oranı ve maliyet hücrelerini değiştirip Enter'a basın; sonuç anında güncellenir. Tutarlar TL'dir.</p>
              <div className="fc-scroll">
                <table className="fc-table">
                  <thead>
                    <tr>
                      <th>Ürün</th><th>Desi</th><th>Satış fiyatı (KDV dahil)</th><th>Komisyon %</th><th>Komisyon (KDV hariç)</th><th>Stopaj</th>
                      <th>Platform + ek</th><th>Kargo</th><th>Gider toplamı (KDV dahil)</th><th>Giderler sonrası fiyat</th><th>Satıştan kalan (KDV hariç)</th>
                      <th>Maliyet (KDV hariç)</th><th>Net kâr</th><th>Marj %</th><th>Başabaş fiyat</th><th>Durum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.satirlar.map((r) => {
                      const st = statusOf(r);
                      return (
                        <tr key={r.urunKodu} className={st.tone === "bad" ? "bad" : ""}>
                          <td><b>{r.urunKodu}</b><br /><small>{r.urunAdi}</small></td>
                          <td>{r.desi ?? "—"}</td>
                          <td><EditableNumber label={`Satış fiyatı ${r.urunKodu}`} value={r.satisFiyatiKdvDahil} onCommit={(v) => saveProduct(r.urunKodu, "satisFiyatiKdvDahil", v)} /></td>
                          <td><EditableNumber label={`Komisyon ${r.urunKodu}`} value={r.komisyonOrani} onCommit={(v) => saveProduct(r.urunKodu, "komisyonOrani", v)} /></td>
                          <td>{money(r.komisyonKdvHaric)}</td>
                          <td>{money(r.stopaj)}</td>
                          <td>{r.platformUcretiKdvHaric === undefined ? "—" : money(r.platformUcretiKdvHaric + r.ekKesintilerKdvHaric)}</td>
                          <td>{money(r.kargoKdvHaric)}</td>
                          <td>{money(r.giderToplamiKdvDahil)}</td>
                          <td>{money(r.giderlerSonrasiUrunFiyati)}</td>
                          <td><b>{money(r.satistanKalanKdvHaric)}</b></td>
                          <td><EditableNumber nullable label={`Maliyet ${r.urunKodu}`} value={r.birimMaliyetKdvHaric} onCommit={(v) => saveProduct(r.urunKodu, "birimMaliyetKdvHaric", v)} /></td>
                          <td className={r.netKar < 0 ? "neg" : ""}>{money(r.netKar)}</td>
                          <td>{r.netMarjYuzde === null || r.netMarjYuzde === undefined ? "—" : `%${money(r.netMarjYuzde)}`}</td>
                          <td>{money(r.basabasFiyatiKdvDahil)}</td>
                          <td><span className={`fc-badge ${st.tone}`}>{st.text}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </article>
          )}
        </>
      )}
    </section>
  );
}
