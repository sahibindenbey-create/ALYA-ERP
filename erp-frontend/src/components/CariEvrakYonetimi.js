import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";

const API_URL = "http://localhost:5000/api";

// "Serbest" veritabanındaki mevcut değer; ekranda "Diğer" olarak görünür.
const TIPLER = [
  ["Vergi Levhası", "Vergi Levhası"],
  ["Ticaret Sicil Gazetesi", "Ticaret Sicil Gazetesi"],
  ["İmza Sirküleri", "İmza Sirküleri"],
  ["Faaliyet Belgesi", "Faaliyet Belgesi"],
  ["Serbest", "Diğer"],
];

export const evrakYukle = (cariId, { file, tip, baslik }) => {
  if (!cariId) return Promise.reject(new Error("Cari numarası yok"));
  const form = new FormData();
  form.append("EvrakTipi", tip);
  if (baslik) form.append("Baslik", baslik);
  form.append("dosya", file);
  return axios.post(`${API_URL}/cariler/${cariId}/evrak`, form);
};

export default function CariEvrakYonetimi({ cariId, bekleyen = [], setBekleyen }) {
  const [evraklar, setEvraklar] = useState([]);
  const [mesgul, setMesgul] = useState("");
  const [baslik, setBaslik] = useState("");

  const getir = useCallback(async () => {
    if (!cariId) return;
    try { setEvraklar((await axios.get(`${API_URL}/cariler/${cariId}/evrak`)).data); }
    catch { alert("Evraklar alınamadı."); }
  }, [cariId]);
  useEffect(() => { getir(); }, [getir]);

  const sec = async (e, tip) => {
    const files = Array.from(e.target.files);
    e.target.value = "";
    const buyuk = files.find((f) => f.size > 25 * 1024 * 1024);
    if (buyuk) return alert(`${buyuk.name} 25 MB sınırını aşıyor.`);
    const yeni = files.map((file) => ({ file, tip, baslik: tip === "Serbest" ? baslik : "" }));
    setBaslik("");
    if (!cariId) return setBekleyen((p) => [...p, ...yeni]);
    setMesgul(tip);
    try { for (const y of yeni) await evrakYukle(cariId, y); }
    catch (err) { alert("Dosya yüklenemedi: " + (err.response?.data?.error || err.message)); }
    finally { setMesgul(""); getir(); }
  };

  // /uploads oturum ister; düz bağlantı yerine dosyayı oturumla indirip açıyoruz.
  const ac = async (ev) => {
    const pencere = window.open("", "_blank");
    try {
      const { data } = await axios.get(`http://localhost:5000${encodeURI(ev.DosyaYolu)}`, { responseType: "blob" });
      const url = URL.createObjectURL(data);
      if (pencere) pencere.location = url;
    } catch { pencere?.close(); alert("Dosya açılamadı."); }
  };

  const sil = async (id) => {
    if (!window.confirm("Bu evrakı silmek istediğinize emin misiniz?")) return;
    try { await axios.delete(`${API_URL}/cariler/evrak/${id}`); getir(); }
    catch { alert("Evrak silinemedi."); }
  };

  return (
    <section className="form-section">
      <h3 className="section-title">Evrak Arşivi</h3>
      {!cariId && <p>Seçtiğiniz dosyalar cariyi kaydettiğinizde yüklenir.</p>}
      <div className="evrak-grid">
        {TIPLER.map(([tip, ad]) => (
          <div className="evrak-slot" key={tip}>
            <div className="evrak-slot-header">{ad}</div>
            {evraklar.filter((x) => x.EvrakTipi === tip).map((x) => (
              <div className="evrak-slot-dosya" key={x.EvrakId}>
                <button type="button" onClick={() => ac(x)}>{x.Baslik || x.DosyaAdi}</button>
                <button type="button" className="evrak-sil-btn" onClick={() => sil(x.EvrakId)}>Sil</button>
              </div>
            ))}
            {bekleyen.filter((x) => x.tip === tip).map((x, i) => (
              <div className="evrak-slot-dosya" key={i}>
                <span>{x.baslik || x.file.name} (kayıt bekliyor)</span>
                <button type="button" className="evrak-sil-btn" onClick={() => setBekleyen((p) => p.filter((y) => y !== x))}>Kaldır</button>
              </div>
            ))}
            {tip === "Serbest" && <input type="text" placeholder="Başlık (örn. Sözleşme)" value={baslik} onChange={(e) => setBaslik(e.target.value)} />}
            <label className="evrak-upload-label">
              {mesgul === tip ? "Yükleniyor…" : "+ Dosya seç"}
              <input type="file" multiple className="hidden-file-input" disabled={!!mesgul} onChange={(e) => sec(e, tip)} />
            </label>
          </div>
        ))}
      </div>
    </section>
  );
}
