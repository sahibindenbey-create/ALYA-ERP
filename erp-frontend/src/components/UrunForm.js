import React, { useState, useEffect } from "react";
import axios from "axios";
import { useParams, useNavigate } from "react-router-dom";
import ExportToolbar from "./ExportToolbar";
import UrunDosyaYonetimi from "./UrunDosyaYonetimi";
import "./UrunForm.css";

const API_URL = "http://localhost:5000/api";

const emptyForm = {
  urunKodu: "", urunAdi: "", tur: "Ürün", kategori: "", birim: "Adet",
  stokMiktari: "0", kritikStokSeviyesi: "0", desi: "0",
  alisFiyati: "0", listeFiyati: "0", kdvOrani: "20", aciklama: "",
  paraBirimi: "TL", alisBirimi: "", cevrimOrani: "1",
  barkod: "", gtipNo: "", mensei: ""
};

const KATEGORILER_URUN = ["Hammadde", "Yarı Mamul", "Mamul", "Demirbaş", "Bağlantı Elemanı", "Makine Parçası", "Ambalaj Malzemesi", "Diğer"];
const BOS_SEVK = { SevkSekli: "", AmbalajAdedi: "", IndirmeSekli: "" };
const KATEGORILER_FASON = ["Kesim", "Dikim", "Boya", "Kaplama", "Kaynak", "Montaj", "Diğer"];
const KATEGORILER_HIZMET = ["Danışmanlık", "Montaj", "Nakliye", "Bakım-Onarım", "Kurulum", "Diğer"];
const BIRIMLER = ["Adet", "Kg", "Gram", "Lt", "Metre", "Kutu", "Koli", "Saat", "Gün", "Proje"];
const PARA_BIRIMLERI = ["TL", "USD", "EUR"];

const UrunForm = ({ mode = "giris" }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [formData, setFormData] = useState(emptyForm);
  const [kalemler, setKalemler] = useState([]);
  const [stokOzetleri, setStokOzetleri] = useState({});
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState("");
  const [turFiltre, setTurFiltre] = useState("Hepsi");
  const [loading, setLoading] = useState(false);

  const fetchKalemler = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_URL}/urunler`);
      setKalemler(res.data);
    } catch (err) {
      console.error("Liste alınamadı:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStokOzetleri = async () => {
    try {
      const res = await axios.get(`${API_URL}/stok/v2/overview`);
      const balances = res.data?.balances || [];
      const grouped = {};
      balances.forEach((row) => {
        const key = String(row.UrunId);
        if (!grouped[key]) grouped[key] = { FizikselStok: 0, RezerveStok: 0, BlokeStok: 0, KullanilabilirStok: 0, YenidenSiparisNoktasi: 0 };
        grouped[key].FizikselStok += Number(row.Miktar || 0);
        grouped[key].RezerveStok += Number(row.RezerveMiktar || 0);
        grouped[key].BlokeStok += Number(row.BlokeMiktar || 0);
        grouped[key].KullanilabilirStok += Number(row.KullanilabilirStok || 0);
        grouped[key].YenidenSiparisNoktasi = Math.max(grouped[key].YenidenSiparisNoktasi, Number(row.YenidenSiparisNoktasi || 0));
      });
      setStokOzetleri(grouped);
    } catch (err) {
      console.error("Stok özeti alınamadı:", err);
    }
  };

  const refreshData = async () => Promise.all([fetchKalemler(), fetchStokOzetleri()]);

  useEffect(() => { refreshData(); }, []);

  useEffect(() => {
    if (mode === "giris" && id && kalemler.length > 0) {
      const found = kalemler.find(x => String(x.UrunId) === String(id));
      if (found) handleEdit(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, id, kalemler, stokOzetleri]);

  const handleEditClick = (item) => {
    if (mode === "liste") navigate(`/dashboard/urun-giris/${item.UrunId}`);
    else handleEdit(item);
  };

  useEffect(() => {
    if (editingId || formData.urunKodu) return;
    const prefix = { Hizmet: "HZM", Fason: "FSN" }[formData.tur] || "URN";
    const sira = kalemler.filter(k => k.Tur === formData.tur).length + 1;
    setFormData(f => ({ ...f, urunKodu: `${prefix}-${String(sira).padStart(4, "0")}` }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kalemler, formData.tur]);

  const handleChange = (field, value) => setFormData(f => ({ ...f, [field]: value }));
  const handleTurDegis = (tur) => setFormData(f => ({ ...f, tur, urunKodu: "", kategori: "" }));

  const handleEdit = (item) => {
    const stock = stokOzetleri[String(item.UrunId)];
    setEditingId(item.UrunId);
    setFormData({
      urunKodu: item.UrunKodu, urunAdi: item.UrunAdi, tur: item.Tur || "Ürün", kategori: item.Kategori || "",
      birim: item.Birim || "Adet", stokMiktari: String(stock?.FizikselStok ?? item.StokMiktari ?? "0"),
      kritikStokSeviyesi: String(item.KritikStokSeviyesi ?? "0"), desi: String(item.Desi ?? "0"),
      alisFiyati: String(item.AlisFiyati ?? "0"), listeFiyati: String(item.ListeFiyati ?? "0"),
      kdvOrani: String(item.KdvOrani ?? "20"), aciklama: item.Aciklama || "", paraBirimi: item.ParaBirimi || "TL",
      alisBirimi: item.AlisBirimi || "", cevrimOrani: String(item.CevrimOrani ?? "1"), barkod: item.Barkod || "",
      gtipNo: item.GtipNo || "", mensei: item.Mensei || ""
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCancel = () => { setEditingId(null); setFormData(emptyForm); };

  const handleDelete = async (id) => {
    if (!window.confirm("Bu kaydı silmek istediğinize emin misiniz?")) return;
    try { await axios.delete(`${API_URL}/urunler/${id}`); refreshData(); }
    catch (err) { alert("Silinirken hata oluştu."); }
  };

  const [sevk, setSevk] = useState(BOS_SEVK);
  useEffect(() => {
    let iptal = false;
    setSevk(BOS_SEVK);
    if (editingId) axios.get(`${API_URL}/urun-sevk/${editingId}`).then((r) => {
      if (!iptal && r.data) setSevk({ SevkSekli: r.data.SevkSekli, AmbalajAdedi: r.data.AmbalajAdedi ?? "", IndirmeSekli: r.data.IndirmeSekli || "" });
    }).catch(() => {});
    return () => { iptal = true; };
  }, [editingId]);
  const sevkKaydet = async (urunId) => {
    if (formData.tur !== "Ürün" || !urunId || (!editingId && !sevk.SevkSekli)) return;
    try { await axios.put(`${API_URL}/urun-sevk/${urunId}`, sevk); }
    catch (err) { alert("Ürün kaydedildi ancak sevk bilgisi kaydedilemedi: " + (err.response?.data?.error || err.message)); }
  };

  const handleSave = async () => {
    if (formData.tur === "Ürün" && ["Koli", "Çuval", "Palet"].includes(sevk.SevkSekli) && !(Number(sevk.AmbalajAdedi) > 0)) return alert(`${sevk.SevkSekli} içindeki adedi yazın.`);
    if (!formData.urunAdi || !formData.urunKodu) return alert("Kod ve ad zorunludur.");
    const payload = {
      UrunKodu: formData.urunKodu, UrunAdi: formData.urunAdi, Tur: formData.tur, Kategori: formData.kategori,
      Birim: formData.birim, StokMiktari: formData.tur !== "Ürün" ? 0 : formData.stokMiktari,
      KritikStokSeviyesi: formData.tur !== "Ürün" ? 0 : formData.kritikStokSeviyesi, Desi: formData.tur !== "Ürün" ? 0 : formData.desi,
      AlisFiyati: formData.alisFiyati, ListeFiyati: formData.listeFiyati, KdvOrani: formData.kdvOrani,
      Aciklama: formData.aciklama, ParaBirimi: formData.paraBirimi, AlisBirimi: formData.alisBirimi || null,
      CevrimOrani: formData.cevrimOrani || 1, Barkod: formData.barkod || null, GtipNo: formData.gtipNo || null, Mensei: formData.mensei || null
    };
    try {
      if (editingId) {
        await axios.put(`${API_URL}/urunler/${editingId}`, payload);
        await sevkKaydet(editingId);
        alert("Kayıt güncellendi.");
      } else {
        const created = await axios.post(`${API_URL}/urunler`, payload);
        const newProductId = created.data?.data?.UrunId;
        if (newProductId && formData.tur === "Ürün") {
          await axios.post(`${API_URL}/urunler/${newProductId}/stok/initialize`, { quantity: Number(formData.stokMiktari || 0) });
        }
        await sevkKaydet(newProductId);
        setSevk(BOS_SEVK);
        alert("Kayıt eklendi.");
      }
      setEditingId(null); setFormData(emptyForm); await refreshData();
    } catch (err) {
      console.error(err);
      alert("Kayıt sırasında bir hata oluştu: " + (err.response?.data?.error || err.message));
    }
  };

  const filtered = kalemler.filter(k => turFiltre === "Hepsi" || k.Tur === turFiltre).filter(k =>
    (k.UrunAdi || "").toLowerCase().includes(search.toLowerCase()) || (k.UrunKodu || "").toLowerCase().includes(search.toLowerCase())
  );
  const getStock = (item) => stokOzetleri[String(item.UrunId)] || null;
  const getPhysicalStock = (item) => Number(getStock(item)?.FizikselStok ?? item.StokMiktari ?? 0);
  const getAvailableStock = (item) => Number(getStock(item)?.KullanilabilirStok ?? item.StokMiktari ?? 0);
  const getReorderPoint = (item) => Number(getStock(item)?.YenidenSiparisNoktasi ?? item.KritikStokSeviyesi ?? 0);
  const urunSayisi = kalemler.filter(k => !["Hizmet", "Fason"].includes(k.Tur)).length;
  const hizmetSayisi = kalemler.filter(k => k.Tur === "Hizmet").length;
  const kritikSayisi = kalemler.filter(k => !["Hizmet", "Fason"].includes(k.Tur) && getAvailableStock(k) <= getReorderPoint(k)).length;
  const excelColumns = [
    { key: "UrunKodu", label: "Kod" }, { key: "UrunAdi", label: "Ad" }, { key: "Tur", label: "Tür" },
    { key: "Kategori", label: "Kategori" }, { key: "StokMiktari", label: "Stok" }, { key: "Birim", label: "Birim" },
    { key: "Desi", label: "Desi" }, { key: "ListeFiyati", label: "Liste Fiyatı" }, { key: "KdvOrani", label: "KDV %" },
    { key: "Barkod", label: "Barkod" }, { key: "GtipNo", label: "GTİP No" }, { key: "Mensei", label: "Menşei" }
  ];
  const editingStock = editingId ? stokOzetleri[String(editingId)] : null;

  return (
    <div className="urun-container">
      <div className="urun-summary">
        <div className="urun-summary-card"><div className="urun-summary-label">Ürün Sayısı</div><div className="urun-summary-value">{urunSayisi}</div></div>
        <div className="urun-summary-card"><div className="urun-summary-label">Hizmet Sayısı</div><div className="urun-summary-value">{hizmetSayisi}</div></div>
        <div className="urun-summary-card warn"><div className="urun-summary-label">Kritik Stok</div><div className="urun-summary-value">{kritikSayisi}</div></div>
      </div>

      {mode === "giris" && (<>
        <div className="urun-form-card">
          <div className="urun-form-header">{editingId ? `✏️ Kayıt Düzenle (${formData.urunKodu})` : "➕ Yeni Ürün / Hizmet Ekle"}</div>
          {formData.tur === "Ürün" && editingId && (
            <div className="urun-summary" style={{ margin: "12px 0" }}>
              <div className="urun-summary-card"><div className="urun-summary-label">Fiziksel Stok</div><div className="urun-summary-value">{Number(editingStock?.FizikselStok || 0).toLocaleString()}</div></div>
              <div className="urun-summary-card"><div className="urun-summary-label">Rezerve</div><div className="urun-summary-value">{Number(editingStock?.RezerveStok || 0).toLocaleString()}</div></div>
              <div className="urun-summary-card"><div className="urun-summary-label">Kullanılabilir</div><div className="urun-summary-value">{Number(editingStock?.KullanilabilirStok || 0).toLocaleString()}</div></div>
            </div>
          )}
          <div className="urun-tur-toggle">
            <button type="button" className={formData.tur === "Ürün" ? "active" : ""} onClick={() => handleTurDegis("Ürün")} disabled={!!editingId}>📦 Ürün</button>
            <button type="button" className={formData.tur === "Hizmet" ? "active" : ""} onClick={() => handleTurDegis("Hizmet")} disabled={!!editingId}>🔧 Hizmet</button>
            <button type="button" className={formData.tur === "Fason" ? "active" : ""} onClick={() => handleTurDegis("Fason")} disabled={!!editingId}>🏭 Fason</button>
          </div>
          <div className="urun-grid">
            <div className="urun-field"><label>{formData.tur} Kodu</label><input value={formData.urunKodu} onChange={e => handleChange("urunKodu", e.target.value)} readOnly={!!editingId} /></div>
            <div className="urun-field"><label>{formData.tur} Adı *</label><input value={formData.urunAdi} onChange={e => handleChange("urunAdi", e.target.value)} placeholder={formData.tur === "Hizmet" ? "Örn: Montaj Hizmeti" : "Örn: Ofis Sandalyesi"} /></div>
            <div className="urun-field"><label>Kategori</label><select value={formData.kategori} onChange={e => handleChange("kategori", e.target.value)}><option value="">Seçiniz</option>{[...new Set([...(formData.tur === "Hizmet" ? KATEGORILER_HIZMET : formData.tur === "Fason" ? KATEGORILER_FASON : KATEGORILER_URUN), formData.kategori].filter(Boolean))].map(k => <option key={k} value={k}>{k}</option>)}</select></div>
            <div className="urun-field"><label>Birim</label><select value={formData.birim} onChange={e => handleChange("birim", e.target.value)}>{BIRIMLER.map(b => <option key={b} value={b}>{b}</option>)}</select></div>
            {formData.tur === "Ürün" && (<>
              <div className="urun-field"><label>Stok Miktarı {editingId ? "(stok panelinden yönetilir)" : ""}</label><input type="number" value={formData.stokMiktari} onChange={e => handleChange("stokMiktari", e.target.value)} readOnly={!!editingId} /></div>
              <div className="urun-field"><label>Kritik Stok Seviyesi</label><input type="number" value={formData.kritikStokSeviyesi} onChange={e => handleChange("kritikStokSeviyesi", e.target.value)} /></div>
              <div className="urun-field"><label>Desi (En×Boy×Yükseklik / 3000)</label><input type="number" step="0.01" value={formData.desi} onChange={e => handleChange("desi", e.target.value)} placeholder="Örn: 12.5" /></div>
            </>)}
            <div className="urun-field"><label>Alış Fiyatı</label><input type="number" value={formData.alisFiyati} onChange={e => handleChange("alisFiyati", e.target.value)} /></div>
            <div className="urun-field"><label>Fiyat Para Birimi</label><select value={formData.paraBirimi} onChange={e => handleChange("paraBirimi", e.target.value)}>{PARA_BIRIMLERI.map(p => <option key={p} value={p}>{p}</option>)}</select></div>
            <div className="urun-field"><label>Liste (Satış) Fiyatı (₺)</label><input type="number" value={formData.listeFiyati} onChange={e => handleChange("listeFiyati", e.target.value)} /></div>
            <div className="urun-field"><label>KDV Oranı (%)</label><select value={formData.kdvOrani} onChange={e => handleChange("kdvOrani", e.target.value)}><option value="0">0</option><option value="1">1</option><option value="10">10</option><option value="20">20</option></select></div>
            {formData.tur === "Ürün" && (<>
              <div className="urun-field"><label>Alış Birimi (stok biriminden farklıysa)</label><select value={formData.alisBirimi} onChange={e => handleChange("alisBirimi", e.target.value)}><option value="">Aynı (fark yok)</option>{BIRIMLER.filter(b => b !== formData.birim).map(b => <option key={b} value={b}>{b}</option>)}</select></div>
              {formData.alisBirimi && <div className="urun-field"><label>Çevrim Oranı (1 {formData.alisBirimi} = ? {formData.birim})</label><input type="number" step="0.0001" value={formData.cevrimOrani} onChange={e => handleChange("cevrimOrani", e.target.value)} placeholder="Örn: 2.5" /><small className="urun-cevrim-hint">Örn: Alüminyumu "Adet" olarak sipariş ediyorsun ama "Kg" olarak faturalanıyor → Alış Birimi: Adet, Stok Birimi: Kg, Çevrim Oranı: 1 adet kaç kg geliyorsa (örn. 2.5)</small></div>}
            </>)}
            {formData.tur === "Ürün" && (<>
              <div className="urun-field"><label>Sevk Şekli</label><select value={sevk.SevkSekli} onChange={e => setSevk({ ...sevk, SevkSekli: e.target.value })}><option value="">Seçiniz</option>{["Dökme / Adet", "Koli", "Çuval", "Palet"].map(x => <option key={x}>{x}</option>)}</select></div>
              <div className="urun-field"><label>{["Koli", "Çuval", "Palet"].includes(sevk.SevkSekli) ? `1 ${sevk.SevkSekli} içindeki adet/miktar` : "Ambalaj içeriği"}</label><input type="number" min="0" value={sevk.AmbalajAdedi} disabled={!["Koli", "Çuval", "Palet"].includes(sevk.SevkSekli)} onChange={e => setSevk({ ...sevk, AmbalajAdedi: e.target.value })} /></div>
              <div className="urun-field"><label>İndirme Şekli</label><select value={sevk.IndirmeSekli} onChange={e => setSevk({ ...sevk, IndirmeSekli: e.target.value })}><option value="">Seçiniz</option>{["Elle", "Forklift", "Vinç"].map(x => <option key={x}>{x}</option>)}</select></div>
            </>)}
            <div className="urun-field"><label>Barkod</label><input value={formData.barkod} onChange={e => handleChange("barkod", e.target.value)} placeholder="Örn: 8680468049418" /></div>
            <div className="urun-field"><label>GTİP No</label><input value={formData.gtipNo} onChange={e => handleChange("gtipNo", e.target.value)} placeholder="Gümrük Tarife İstatistik Pozisyonu" /></div>
            <div className="urun-field"><label>Menşei</label><input value={formData.mensei} onChange={e => handleChange("mensei", e.target.value)} placeholder="Örn: Türkiye, Çin" /></div>
            <div className="urun-field" style={{ gridColumn: "1 / -1" }}><label>Açıklama</label><textarea value={formData.aciklama} onChange={e => handleChange("aciklama", e.target.value)} rows={2} /></div>
          </div>
          <div className="urun-form-footer"><button className="urun-btn-save" onClick={handleSave}>{editingId ? "Değişiklikleri Kaydet" : `${ { Hizmet: "Hizmeti", Fason: "Fason İşini" }[formData.tur] || "Ürünü"} Kaydet`}</button>{editingId && <button className="urun-btn-cancel" onClick={handleCancel}>İptal / Yeni Kayıt</button>}</div>
        </div>
        <UrunDosyaYonetimi urunId={editingId} />
      </>)}

      {mode === "liste" && (
        <div className="urun-list-card">
          <div className="urun-list-header"><h3>Kayıt Listesi ({filtered.length})</h3><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><select className="urun-search" style={{ minWidth: 130 }} value={turFiltre} onChange={e => setTurFiltre(e.target.value)}><option value="Hepsi">Hepsi</option><option value="Ürün">Sadece Ürün</option><option value="Hizmet">Sadece Hizmet</option><option value="Fason">Fason</option></select><input className="urun-search" placeholder="Kod veya ad ara..." value={search} onChange={e => setSearch(e.target.value)} /></div></div>
          <ExportToolbar data={filtered} columns={excelColumns} filename="urun-hizmet-listesi" />
          {loading ? <p style={{ color: "#888" }}>Yükleniyor...</p> : (
            <table className="urun-table"><thead><tr><th>Kod</th><th>Ad</th><th>Tür</th><th>Kategori</th><th>Kullanılabilir Stok</th><th>Birim</th><th>Barkod</th><th>Alış Fiyatı</th><th>Liste Fiyatı</th><th>İşlem</th></tr></thead><tbody>
              {filtered.map(item => <tr key={item.UrunId} className={!["Hizmet", "Fason"].includes(item.Tur) && getAvailableStock(item) <= getReorderPoint(item) ? "urun-row-critical" : ""}><td><strong>{item.UrunKodu}</strong></td><td>{item.UrunAdi}</td><td>{{ Hizmet: "🔧 Hizmet", Fason: "🏭 Fason" }[item.Tur] || "📦 Ürün"}</td><td>{item.Kategori}</td><td>{["Hizmet", "Fason"].includes(item.Tur) ? "—" : getAvailableStock(item)}</td><td>{item.Birim}{item.AlisBirimi && <div className="urun-cevrim-badge">Alış: {item.AlisBirimi} (1={item.CevrimOrani}{item.Birim})</div>}</td><td>{item.Barkod || "—"}</td><td>{Number(item.AlisFiyati || 0).toLocaleString()} {item.ParaBirimi || "TL"}</td><td>{Number(item.ListeFiyati || 0).toLocaleString()} ₺</td><td><button className="urun-btn-edit" onClick={() => handleEditClick(item)}>Düzenle</button><button className="urun-btn-del" onClick={() => handleDelete(item.UrunId)}>Sil</button></td></tr>)}
              {filtered.length === 0 && <tr><td colSpan={10} style={{ textAlign: "center", color: "#999", padding: 16 }}>Kayıt bulunamadı</td></tr>}
            </tbody></table>
          )}
        </div>
      )}
    </div>
  );
};

export default UrunForm;
