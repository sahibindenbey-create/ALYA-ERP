import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { useParams, useNavigate } from "react-router-dom";
import { TAX_OFFICES } from "../data/taxOffices";
import * as LocationSource from "../data/turkiyeIlIlce"; 
import ExportToolbar from "./ExportToolbar";
import CariEvrakYonetimi, { evrakYukle } from "./CariEvrakYonetimi";
import PostaKoduSecici from "./PostaKoduSecici";
import YetkiliAlanlari from "./YetkiliAlanlari";
import CariKartSekmeleri, { SEKMELER } from "./CariKartSekmeleri";
import AdresHarita from "./AdresHarita";
import { adSoyadAyir, cepTemizle, yetkiliHatalari } from "./yetkiliKurallari";
import "./CariForm.css";

const CariForm = ({ mode = "giris" }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const source = LocationSource.ilIlceData || [];
  const illerListesi = Array.isArray(source) ? source : (source.cities || source.iller || []);

  const [formData, setFormData] = useState({
    companyId: 1,
    cariKodu: "", cariTipi: "", musteriTuru: "", cariAdi: "", segment: "",
    vergiDairesi: "", vergiNo: "", tcNo: "", faturaIl: "", faturaIlce: "",
    faturaAdresDetay: "", faturaPostaKodu: "", sevkiyatIl: "", sevkiyatIlce: "", sevkiyatAdresDetay: "", sevkiyatPostaKodu: "",
    yetkili1Isim: "", yetkili1Soyisim: "", yetkili1Gorev: "", yetkili1Cep: "", yetkili1Mail: "",
    yetkili2Isim: "", yetkili2Soyisim: "", yetkili2Gorev: "", yetkili2Cep: "", yetkili2Mail: "",
    dosyalar: [], riskLimiti: "0", vadeGunu: "0", paraBirimi: "TL",
    iletisim: "", notlar: ""
  });

  const [savedData, setSavedData] = useState([]);
  const [listSearch, setListSearch] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [ayniAdres, setAyniAdres] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [ekstreCari, setEkstreCari] = useState(null);
  const dropdownRef = useRef(null);

  const emptyForm = {
    companyId: 1,
    cariKodu: "", cariTipi: "", musteriTuru: "", cariAdi: "", segment: "",
    vergiDairesi: "", vergiNo: "", tcNo: "", faturaIl: "", faturaIlce: "",
    faturaAdresDetay: "", faturaPostaKodu: "", sevkiyatIl: "", sevkiyatIlce: "", sevkiyatAdresDetay: "", sevkiyatPostaKodu: "",
    yetkili1Isim: "", yetkili1Soyisim: "", yetkili1Gorev: "", yetkili1Cep: "", yetkili1Mail: "",
    yetkili2Isim: "", yetkili2Soyisim: "", yetkili2Gorev: "", yetkili2Cep: "", yetkili2Mail: "",
    dosyalar: [], riskLimiti: "0", vadeGunu: "0", paraBirimi: "TL",
    iletisim: "", notlar: ""
  };

  const cariTipiToLabel = (val) => (val === 1 ? "Müşteri" : val === 2 ? "Tedarikçi" : "Her İkisi");

  const handleEdit = (item) => { setBekleyenEvrak([]);
    setEditingId(item.CariId);
    setFormData({
      companyId: item.CompanyId || 1,
      cariKodu: item.CariKodu || "",
      cariTipi: cariTipiToLabel(item.CariTipi),
      musteriTuru: item.MusteriTuru || "",
      cariAdi: item.CariAdi || "",
      segment: item.Segment || "",
      vergiDairesi: item.VergiDairesi || "",
      vergiNo: item.VergiNo || "",
      tcNo: item.TCNo || "",
      faturaIl: item.FaturaIl || "",
      faturaIlce: item.FaturaIlce || "",
      faturaAdresDetay: item.FaturaAdresDetay || "",
      faturaPostaKodu: item.FaturaPostaKodu || "",
      sevkiyatIl: item.SevkiyatIl || "",
      sevkiyatIlce: item.SevkiyatIlce || "",
      sevkiyatAdresDetay: item.SevkiyatAdresDetay || "",
      sevkiyatPostaKodu: item.SevkiyatPostaKodu || "",
      yetkili1Isim: adSoyadAyir(item.Yetkili1Ad)[0],
      yetkili1Soyisim: adSoyadAyir(item.Yetkili1Ad)[1],
      yetkili1Gorev: item.Yetkili1Gorev || "",
      yetkili1Cep: cepTemizle(item.Yetkili1Cep),
      yetkili1Mail: item.Yetkili1Mail || "",
      yetkili2Isim: adSoyadAyir(item.Yetkili2Ad)[0],
      yetkili2Soyisim: adSoyadAyir(item.Yetkili2Ad)[1],
      yetkili2Gorev: item.Yetkili2Gorev || "",
      yetkili2Cep: cepTemizle(item.Yetkili2Cep),
      yetkili2Mail: item.Yetkili2Mail || "",
      dosyalar: [],
      riskLimiti: String(item.RiskLimiti ?? "0"),
      vadeGunu: String(item.VadeGunu ?? "0"),
      paraBirimi: item.ParaBirimi || "TL",
      iletisim: item.Iletisim || "",
      notlar: item.Notlar || ""
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCancelEdit = () => { setBekleyenEvrak([]);
    setEditingId(null);
    setFormData(emptyForm);
  };

  const fetchCariler = async () => {
    try {
      const response = await axios.get("http://localhost:5000/api/cariler");
      setSavedData(response.data);
    } catch (err) {
      console.error("Veri çekme hatası:", err);
    }
  };

  useEffect(() => {
    fetchCariler();
  }, []);

  // Liste sayfasindan bir kaydi duzenlemek icin /cari-giris/:id ile gelindiyse
  // ilgili kaydi bulup forma yukle
  useEffect(() => {
    if (mode === "giris" && id && savedData.length > 0) {
      const found = savedData.find(x => String(x.CariId) === String(id));
      if (found) handleEdit(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, id, savedData]);

  // Liste modunda Duzenle'ye basinca Giris sayfasina yonlendir
  const handleEditClick = (item) => {
    if (mode === "liste") {
      navigate(`/dashboard/cari-giris/${item.CariId}`);
    } else {
      handleEdit(item);
    }
  };

  // Gerçek Kişi seçilince vergi alanlarını temizle; tüzel kişide TC'yi temizle
  useEffect(() => {
    if (formData.musteriTuru === "Gerçek Kişi") {
      setFormData(f => (f.vergiDairesi || f.vergiNo) ? { ...f, vergiDairesi: "", vergiNo: "" } : f);
    } else if (formData.musteriTuru && formData.musteriTuru !== "Gerçek Kişi") {
      setFormData(f => f.tcNo ? { ...f, tcNo: "" } : f);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.musteriTuru]);

  useEffect(() => {
    if (editingId) return; // düzenleme modunda kodu otomatik değiştirme
    if (formData.cariTipi) {
      const prefix = formData.cariTipi.substring(0, 3).toUpperCase();
      const usedNumbers = savedData
        .filter(item => (item.CariKodu || "").startsWith(prefix))
        .map(item => parseInt((item.CariKodu).split("-")[1]))
        .filter(num => !isNaN(num)).sort((a, b) => a - b);
      
      let nextNum = 1001;
      for (let i = 0; i < usedNumbers.length; i++) {
        if (usedNumbers[i] === nextNum) nextNum++;
        else if (usedNumbers[i] > nextNum) break;
      }
      setFormData(prev => ({ ...prev, cariKodu: `${prefix}-${nextNum}` }));
    } else {
      setFormData(prev => ({ ...prev, cariKodu: "" }));
    }
  }, [formData.cariTipi, savedData, editingId]);

  const handleChange = (e) => {
    // Kullanıcı il/ilçe değiştirirse eski posta kodu geçersizdir
    const adres = /^(fatura|sevkiyat)(Il|Ilce)$/.exec(e.target.name);
    if (adres) setFormData(prev => ({ ...prev, [`${adres[1]}PostaKodu`]: "" }));
    const { name, value } = e.target;
    if (["tcNo", "vergiNo", "yetkili1Cep", "yetkili2Cep", "riskLimiti", "vadeGunu"].includes(name)) {
      if (!/^\d*$/.test(value)) return;
    }
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  useEffect(() => {
    if (ayniAdres) {
      setFormData(prev => ({
        ...prev,
        sevkiyatIl: prev.faturaIl,
        sevkiyatIlce: prev.faturaIlce,
        sevkiyatAdresDetay: prev.faturaAdresDetay,
        sevkiyatPostaKodu: prev.faturaPostaKodu
      }));
    }
  }, [ayniAdres, formData.faturaIl, formData.faturaIlce, formData.faturaAdresDetay, formData.faturaPostaKodu]);

  const buildPayload = () => ({
    CompanyId: formData.companyId,
    CariKodu: formData.cariKodu,
    CariAdi: formData.cariAdi,
    CariTipi: formData.cariTipi === "Müşteri" ? 1 : formData.cariTipi === "Tedarikçi" ? 2 : 3,
    MusteriTuru: formData.musteriTuru,
    Segment: formData.segment,
    VergiDairesi: formData.vergiDairesi,
    VergiNo: formData.vergiNo,
    TCNo: formData.tcNo,
    FaturaIl: formData.faturaIl,
    FaturaIlce: formData.faturaIlce,
    FaturaAdresDetay: formData.faturaAdresDetay,
    FaturaPostaKodu: formData.faturaPostaKodu,
    SevkiyatIl: ayniAdres ? formData.faturaIl : formData.sevkiyatIl,
    SevkiyatIlce: ayniAdres ? formData.faturaIlce : formData.sevkiyatIlce,
    SevkiyatAdresDetay: ayniAdres ? formData.faturaAdresDetay : formData.sevkiyatAdresDetay,
    SevkiyatPostaKodu: ayniAdres ? formData.faturaPostaKodu : formData.sevkiyatPostaKodu,
    Yetkili1Ad: `${formData.yetkili1Isim} ${formData.yetkili1Soyisim}`.trim(),
    Yetkili1Gorev: formData.yetkili1Gorev,
    Yetkili1Cep: formData.yetkili1Cep,
    Yetkili1Mail: formData.yetkili1Mail,
    Yetkili2Ad: `${formData.yetkili2Isim} ${formData.yetkili2Soyisim}`.trim(),
    Yetkili2Gorev: formData.yetkili2Gorev,
    Yetkili2Cep: formData.yetkili2Cep,
    Yetkili2Mail: formData.yetkili2Mail,
    RiskLimiti: formData.riskLimiti,
    VadeGunu: formData.vadeGunu,
    ParaBirimi: formData.paraBirimi,
    Iletisim: formData.iletisim,
    Notlar: formData.notlar
  });

  const [saving, setSaving] = useState(false);
  const [bekleyenEvrak, setBekleyenEvrak] = useState([]);
  const [sekme, setSekme] = useState("bilgiler");
  const savingRef = React.useRef(false);

  const handleSave = async () => {
    if (savingRef.current) return;
    if (!formData.cariTipi || !formData.cariAdi || !formData.musteriTuru) {
      return alert("Lütfen Cari Türü, Müşteri Türü ve Ünvanı doldurunuz!");
    }
    const hatalar = yetkiliHatalari(formData);
    if (hatalar.length) return alert(hatalar.join("\n"));

    const identityValue = formData.musteriTuru === "Gerçek Kişi" ? formData.tcNo : formData.vergiNo;
    const isDuplicate = savedData.some(item =>
      item.CariId !== editingId &&
      (item.MusteriTuru === "Gerçek Kişi" ? item.TCNo : item.VergiNo) === identityValue && identityValue !== ""
    );
    // TC bilinmediğinde girilen 11111111111 mükerrer sayılmaz
    if (isDuplicate && !(formData.musteriTuru === "Gerçek Kişi" && identityValue === "11111111111")) return alert(`HATA: ${identityValue} numaralı kayıt zaten mevcut!`);

    savingRef.current = true;
    setSaving(true);
    try {
      if (editingId) {
        await axios.put(`http://localhost:5000/api/cariler/${editingId}`, buildPayload());
        alert("Cari güncellendi.");
      } else {
        const { data } = await axios.post("http://localhost:5000/api/cariler", buildPayload());
        const yeniId = data?.data?.CariId;
        const kalan = [];
        for (const e of bekleyenEvrak) {
          try { await evrakYukle(yeniId, e); } catch { kalan.push(e); }
        }
        if (kalan.length) {
          // Cari kaydedildi; tekrar kayıt açılmaması için düzenleme moduna geç
          setBekleyenEvrak([]);
          setEditingId(yeniId);
          fetchCariler();
          alert(`Cari kaydedildi ancak şu evraklar yüklenemedi, lütfen tekrar seçin:\n${kalan.map(e => e.file.name).join("\n")}`);
          return;
        }
        setBekleyenEvrak([]);
        alert("Cari SQL Server'a Kaydedildi.");
      }
      setEditingId(null);
      setFormData(emptyForm);
      fetchCariler();
    } catch (error) {
      console.error("SQL Kayıt Hatası:", error);
      alert("Kayıt sırasında bir hata oluştu:\n" + (error.response?.data?.error || error.response?.data?.detail || error.message));
      console.error("Detay:", error.response?.data || error);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (cariId) => {
    if (!window.confirm("Bu cariyi silmek istediğinizden emin misiniz?")) return;
    
    try {
      await axios.delete(`http://localhost:5000/api/cariler/${cariId}`);
      alert("Cari silindi!");
      fetchCariler();
    } catch (error) {
      console.error("Silme hatası:", error);
      alert("Silme sırasında bir hata oluştu.");
    }
  };

  const normalizeTr = (s) => (s || "").toLocaleLowerCase("tr-TR");
  const searchNormalized = normalizeTr(listSearch);
  const filteredList = savedData.filter(item =>
    normalizeTr(item.CariAdi).includes(searchNormalized) ||
    normalizeTr(item.VergiNo || item.TCNo || item.CariKodu).includes(searchNormalized)
  );

  return (
    <div className="cari-master-container">
      {mode === "liste" && <div className="dashboard-summary">
        <div className="summary-card">
          <span className="summary-label">Toplam Cari</span>
          <span className="summary-value">{savedData.length}</span>
        </div>
        <div className="summary-card">
          <span className="summary-label">Müşteri</span>
          <span className="summary-value">{savedData.filter(x => x.CariTipi === 1).length}</span>
        </div>
        <div className="summary-card">
          <span className="summary-label">Tedarikçi</span>
          <span className="summary-value">{savedData.filter(x => x.CariTipi === 2).length}</span>
        </div>
        <div className="summary-card highlight">
          <span className="summary-label">Toplam Risk</span>
          <span className="summary-value">
            {savedData.reduce((acc, curr) => acc + Number(curr.RiskLimiti || 0), 0).toLocaleString()} TL
          </span>
        </div>
      </div>}

      {mode === "liste" && (
      <div className="top-search-section">
        <div className="search-wrapper">
          <input 
            type="text" 
            placeholder="Kayıtlı carilerde ara..." 
            value={listSearch} 
            onChange={(e) => setListSearch(e.target.value)} 
          />
          <span className="search-count">Filtrelenen: {filteredList.length}</span>
        </div>
      </div>
      )}

      {mode === "giris" && (
      <div className="cari-card">
        <div className="cari-header">
          <div className="header-left">
            <h2>Cari Kart Tanımlama</h2>
            <div className="code-display-box">
               <span className="code-label">Cari Kodu:</span>
               <span className="code-value">{formData.cariKodu || "SEÇİM BEKLENİYOR..."}</span>
            </div>
          </div>
          <div className="header-right">
             <select name="cariTipi" value={formData.cariTipi} onChange={handleChange} className="type-select">
                <option value="">Cari Türü Seçiniz...</option>
                <option value="Müşteri">Müşteri</option>
                <option value="Tedarikçi">Tedarikçi</option>
                <option value="Her İkisi">Müşteri + Tedarikçi</option>
             </select>
          </div>
        </div>

        <div className="cari-sekmeler" role="tablist">
          {SEKMELER.map(([k, ad]) => <button type="button" role="tab" aria-selected={sekme === k} key={k} onClick={() => setSekme(k)}>{ad}</button>)}
        </div>
        <div className="cari-body" data-sekme={sekme}>
          <CariKartSekmeleri key={editingId || "yeni"} cariId={editingId} sekme={sekme} />
          <section className="form-section">
            <h3 className="section-title">Kimlik Bilgileri</h3>
            <div className="grid-2">
              <div className="field">
                <label>Müşteri Türü</label>
                <select name="musteriTuru" value={formData.musteriTuru} onChange={handleChange}>
                  <option value="">Seçiniz...</option>
                  <option value="Gerçek Kişi">Gerçek Kişi</option>
                  <option value="Tüzel Kişi">Tüzel Kişi</option>
                  <option value="Kamu Kurumu">Kamu Kurumu</option>
                  <option value="Yurtdışı Müşteri">Yurtdışı Müşteri</option>
                </select>
              </div>
              <div className="field">
                <label>Segment</label>
                <select name="segment" value={formData.segment} onChange={handleChange}>
                  <option value="">Seçiniz</option>
                  <option value="Küçük">Küçük</option>
                  <option value="Orta">Orta</option>
                  <option value="Büyük">Büyük</option>
                  <option value="Trendyol Müşteri">Trendyol Müşteri</option>
                  <option value="Hepsiburada Müşteri">Hepsiburada Müşteri</option>
                  <option value="Amazon Müşteri">Amazon Müşteri</option>
                  <option value="N11 Müşteri">N11 Müşteri</option>
                  <option value="ÇiçekSepeti Müşteri">ÇiçekSepeti Müşteri</option>
                  <option value="Pazarama Müşteri">Pazarama Müşteri</option>
                  <option value="PttAVM Müşteri">PttAVM Müşteri</option>
                  <option value="Perakende Müşteri">Perakende Müşteri</option>
                </select>
              </div>
            </div>
            <div className="field full">
              <label>Cari Ünvanı</label>
              <input name="cariAdi" value={formData.cariAdi} onChange={handleChange} placeholder="Örn: Teknoloji Ltd. Şti." />
            </div>
            <div className="grid-3">
              <div className="field">
                <label>Vergi No</label>
                <input name="vergiNo" value={formData.vergiNo} maxLength={10} disabled={formData.musteriTuru === "Gerçek Kişi"} onChange={handleChange} />
              </div>
              <div className="field">
                <label>TC No</label>
                <input name="tcNo" value={formData.tcNo} maxLength={11} disabled={formData.musteriTuru !== "Gerçek Kişi"} onChange={handleChange} />
                {formData.musteriTuru === "Gerçek Kişi" && !formData.tcNo && (
                  <button type="button" className="tc-bilinmiyor" onClick={() => setFormData(f => ({ ...f, tcNo: "11111111111" }))}>TC bilinmiyor (11 tane 1 yaz)</button>
                )}
              </div>
              <div className="field search-container" ref={dropdownRef}>
                <label>Vergi Dairesi</label>
                <div
                  className="custom-input"
                  onClick={() => { if (formData.musteriTuru !== "Gerçek Kişi") setIsDropdownOpen(!isDropdownOpen); }}
                  style={formData.musteriTuru === "Gerçek Kişi" ? { background: "#f0f0f0", color: "#999", cursor: "not-allowed" } : undefined}
                >
                  {formData.musteriTuru === "Gerçek Kişi" ? "Gerçek kişide gerekmez" : (formData.vergiDairesi || "Daire Seç...")}
                </div>
                {isDropdownOpen && formData.musteriTuru !== "Gerçek Kişi" && (
                  <div className="dropdown-list">
                    <input type="text" placeholder="Ara..." onChange={(e) => setSearchTerm(e.target.value)} />
                    <div className="scroll-area">
                      {TAX_OFFICES.filter(x => x.toLowerCase().includes(searchTerm.toLowerCase())).slice(0, 30).map(office => (
                        <div key={office} className="item" onClick={() => { setFormData({...formData, vergiDairesi: office}); setIsDropdownOpen(false); }}>{office}</div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="form-section sek-adres">
            <h3 className="section-title">Adres Bilgileri</h3>
            {["fatura", "sevkiyat"].map((t) => sekme === "adresler" && (
              <AdresHarita key={t} baslik={t === "fatura" ? "Fatura adresi" : "Sevkiyat adresi"}
                adres={formData[`${t}Il`] && [formData[`${t}Adres`], formData[`${t}Ilce`], formData[`${t}Il`]].filter(Boolean).join(", ")} />
            ))}
            <div className="grid-2">
              <select name="faturaIl" value={formData.faturaIl} onChange={handleChange}>
                <option value="">Fatura İli</option>
                {illerListesi.map(il => <option key={il.name} value={il.name}>{il.name}</option>)}
              </select>
              <select name="faturaIlce" value={formData.faturaIlce} onChange={handleChange}>
                <option value="">Fatura İlçesi</option>
                {(illerListesi.find(x => x.name === formData.faturaIl)?.districts || []).map(ilce => <option key={ilce} value={ilce}>{ilce}</option>)}
              </select>
            </div>
            <div className="posta-satir">
              <PostaKoduSecici il={formData.faturaIl} ilce={formData.faturaIlce} onSec={(kod) => setFormData(f => ({ ...f, faturaPostaKodu: kod }))} />
              <input name="faturaPostaKodu" value={formData.faturaPostaKodu} onChange={handleChange} placeholder="Posta Kodu" maxLength={10} />
            </div>
            <textarea name="faturaAdresDetay" value={formData.faturaAdresDetay} onChange={handleChange} placeholder="Fatura Adresi..." className="mt-10" />
            <label className="ayni-adres">
              <input type="checkbox" checked={ayniAdres} onChange={(e) => setAyniAdres(e.target.checked)} />
              <span>Sevkiyat adresi fatura adresiyle aynı</span>
            </label>
            {!ayniAdres && (
              <div className="address-sub-card">
                <div className="grid-2">
                  <select name="sevkiyatIl" value={formData.sevkiyatIl} onChange={handleChange}>
                    <option value="">Sevkiyat İli</option>
                    {illerListesi.map(il => <option key={il.name} value={il.name}>{il.name}</option>)}
                  </select>
                  <select name="sevkiyatIlce" value={formData.sevkiyatIlce} onChange={handleChange}>
                    <option value="">Sevkiyat İlçesi</option>
                    {(illerListesi.find(x => x.name === formData.sevkiyatIl)?.districts || []).map(ilce => <option key={ilce} value={ilce}>{ilce}</option>)}
                  </select>
                </div>
                <div className="posta-satir">
                  <PostaKoduSecici il={formData.sevkiyatIl} ilce={formData.sevkiyatIlce} onSec={(kod) => setFormData(f => ({ ...f, sevkiyatPostaKodu: kod }))} />
                  <input name="sevkiyatPostaKodu" value={formData.sevkiyatPostaKodu} onChange={handleChange} placeholder="Posta Kodu" maxLength={10} />
                </div>
                <textarea name="sevkiyatAdresDetay" value={formData.sevkiyatAdresDetay} onChange={handleChange} placeholder="Sevkiyat Adresi..." className="mt-10" />
              </div>
            )}
          </section>

          <section className="form-section">
            <h3 className="section-title">Yetkililer</h3>
            <div className="grid-2">
              <YetkiliAlanlari no={1} form={formData} setForm={setFormData} />
              <YetkiliAlanlari no={2} form={formData} setForm={setFormData} />
            </div>
          </section>

          <section className="form-section">
            <h3 className="section-title">Finansal Parametreler</h3>
            <div className="grid-3">
              <div className="field"><label>Risk Limiti</label><input name="riskLimiti" value={formData.riskLimiti} onChange={handleChange} /></div>
              <div className="field"><label>Vade Günü</label><input name="vadeGunu" value={formData.vadeGunu} onChange={handleChange} /></div>
              <div className="field">
                <label>Para Birimi</label>
                <select name="paraBirimi" value={formData.paraBirimi} onChange={handleChange}>
                  <option value="TL">TL (₺)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option>
                </select>
              </div>
            </div>
          </section>

          <section className="form-section sek-not">
            <h3 className="section-title">İletişim ve Notlar</h3>
            <div className="grid-2">
              <div className="field">
                <label>İletişim (genel)</label>
                <input name="iletisim" value={formData.iletisim} onChange={handleChange} placeholder="Telefon, web sitesi vb." />
              </div>
            </div>
            <div className="field full">
              <label>Notlar</label>
              <textarea name="notlar" value={formData.notlar} onChange={handleChange} rows={3} placeholder="Bu cari ile ilgili serbest notlar..." />
            </div>
          </section>

          <CariEvrakYonetimi key={editingId || "yeni"} cariId={editingId} bekleyen={bekleyenEvrak} setBekleyen={setBekleyenEvrak} />
        </div>

        <div className="cari-footer">
          {editingId && (
            <span style={{ marginRight: 12, color: "#d35400", fontWeight: "bold" }}>
              ✏️ Düzenleme modu: {formData.cariKodu}
            </span>
          )}
          <button className="btn-save" onClick={handleSave} disabled={saving}>
            {saving ? "Kaydediliyor…" : editingId ? "Değişiklikleri Kaydet" : "Cariyi Kaydet"}
          </button>
          <button
            type="button"
            onClick={handleCancelEdit}
            style={{ marginLeft: 10, padding: "8px 16px", borderRadius: 6, border: "1px solid #ccc", background: "#fff", cursor: "pointer" }}
          >
            🧹 Temizle
          </button>
        </div>
      </div>
      )}

      {mode === "liste" && savedData.length > 0 && (
        <div className="cari-list-section mt-20">
          <ExportToolbar
            data={filteredList}
            columns={[
              { key: "CariKodu", label: "Kod" }, { key: "CariAdi", label: "Ünvan" },
              { key: "VergiNo", label: "Vergi No" }, { key: "TCNo", label: "TC No" },
              { key: "FaturaIl", label: "İl" }, { key: "VadeGunu", label: "Vade Günü" }
            ]}
            filename="cari-listesi"
          />
          <table className="modern-table cari-tablo">
            <thead>
              <tr><th>Kod</th><th>Ünvan</th><th>TC/Vergi</th><th>Tür</th><th>İşlem</th></tr>
            </thead>
            <tbody>
              {filteredList.map((item) => (
                <tr key={item.CariId} onClick={() => handleEditClick(item)} title="Düzenlemek için tıklayın">
                  <td><strong>{item.CariKodu}</strong></td>
                  <td>{item.CariAdi}</td>
                  <td>{item.VergiNo || item.TCNo}</td>
                  <td>{item.CariTipi === 1 ? 'Müşteri' : item.CariTipi === 2 ? 'Tedarikçi' : 'Her İkisi'}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <button className="btn-edit" onClick={() => handleEditClick(item)} style={{ marginRight: 6 }}>Düzenle</button>
                    <button className="btn-edit" onClick={() => setEkstreCari(item)} style={{ marginRight: 6 }}>Ekstre</button>
                    <button className="btn-del" onClick={() => handleDelete(item.CariId)}>Sil</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ekstreCari && (
        <CariEkstreModal cari={ekstreCari} onClose={() => setEkstreCari(null)} />
      )}
    </div>
  );
};

export default CariForm;

const CariEkstreModal = ({ cari, onClose }) => {
  const [ekstre, setEkstre] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`http://localhost:5000/api/cari-ekstre/${cari.CariKodu}`)
      .then(res => setEkstre(res.data))
      .catch(() => setEkstre(null))
      .finally(() => setLoading(false));
  }, [cari.CariKodu]);

  return (
    <div className="cari-ekstre-backdrop" onClick={onClose}>
      <div className="cari-ekstre-modal" onClick={e => e.stopPropagation()}>
        <div className="cari-ekstre-header">
          <div>
            <h2>{cari.CariAdi}</h2>
            <span>{cari.CariKodu} — Cari Ekstre</span>
          </div>
          <button onClick={onClose}>✕</button>
        </div>

        {loading ? <p style={{ padding: 20 }}>Yükleniyor...</p> : !ekstre ? <p style={{ padding: 20 }}>Ekstre alınamadı. Sunucuyu kontrol edip pencereyi yeniden açın.</p> : (
          <>
            <div className="cari-ekstre-summary">
              <div><label>Toplam Borç (Cari'nin bize borcu)</label><div className="green">{ekstre.toplamBorc.toLocaleString()} ₺</div></div>
              <div><label>Toplam Alacak (Bizim cariye borcumuz)</label><div className="red">{ekstre.toplamAlacak.toLocaleString()} ₺</div></div>
              <div><label>Bakiye</label><div className={ekstre.bakiye >= 0 ? "green" : "red"}>{ekstre.bakiye.toLocaleString()} ₺ {ekstre.bakiye >= 0 ? "(Cari bize borçlu)" : "(Biz cariye borçluyuz)"}</div></div>
            </div>
            <table className="cari-ekstre-table">
              <thead><tr><th>Tarih</th><th>Tip</th><th>Açıklama</th><th>Kaynak</th><th>Tutar</th></tr></thead>
              <tbody>
                {ekstre.hareketler.map(h => (
                  <tr key={h.HareketId}>
                    <td>{new Date(h.Tarih).toLocaleDateString("tr-TR")}</td>
                    <td><span className={`erp-badge ${h.Tip === "Borç" ? "green" : "orange"}`}>{h.Tip}</span></td>
                    <td>{h.Aciklama}</td>
                    <td>{h.Kaynak}</td>
                    <td style={{ fontWeight: 700 }}>{Number(h.Tutar).toLocaleString()} ₺</td>
                  </tr>
                ))}
                {ekstre.hareketler.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: "center", color: "#999", padding: 16 }}>Henüz hareket yok</td></tr>
                )}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
};
