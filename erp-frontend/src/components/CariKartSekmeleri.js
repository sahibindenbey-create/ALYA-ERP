import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";

export const SEKMELER = [["islemler", "İşlemler"], ["bilgiler", "Bilgiler"], ["adresler", "Adresler"], ["bankalar", "Bankalar"], ["notlar", "Notlar"]];

const FORMLAR = {
  bankalar: [
    ["Banka", "Banka hesabı", [["BankaAdi", "Banka"], ["Bilgi", "IBAN"], ["Sahibi", "Hesap sahibi"]]],
    ["Kart", "Kredi kartı (tam numara ve CVV yazılmaz)", [["BankaAdi", "Banka"], ["Bilgi", "Kart tipi (Visa, Troy…)"], ["SonDort", "Son 4 hane", { maxLength: 4, inputMode: "numeric" }], ["Sahibi", "Kart sahibi"]]],
    ["Çek", "Alınan çekler", [["BankaAdi", "Çekin bankası"], ["Bilgi", "Çek no"], ["Tutar", "Tutar", { type: "number", min: 0, step: "0.01" }], ["VadeTarihi", "Vade", { type: "date" }]]],
  ],
  islemler: [["Not", "Ödeme davranışı notları", [["Aciklama", "Örn: ödemeyi 10 gün geciktiriyor"]]]],
};

// Ana formun parçası olduğu için burada <form> kullanılmaz.
function KayitBolumu({ tur, baslik, alanlar, kayitlar, ekle, sil }) {
  const [v, setV] = useState({});
  const [mesgul, setMesgul] = useState(false);
  const gonder = async () => {
    if (!Object.values(v).some(Boolean)) return;
    setMesgul(true);
    if (await ekle({ ...v, Tur: tur })) setV({});
    setMesgul(false);
  };
  return (
    <div className="kart-bolum">
      <h4>{baslik}</h4>
      <div className="kart-satir">
        {alanlar.map(([ad, etiket, props]) => (
          <input key={ad} aria-label={etiket} placeholder={etiket} title={etiket} value={v[ad] || ""} {...props}
            onChange={(e) => setV({ ...v, [ad]: e.target.value })}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); gonder(); } }} />
        ))}
        <button type="button" onClick={gonder} disabled={mesgul}>Ekle</button>
      </div>
      {kayitlar.filter((k) => k.Tur === tur).map((k) => (
        <div className="kart-kayit" key={k.KayitId}>
          <span>{[k.BankaAdi, k.Bilgi, k.SonDort && `**** ${k.SonDort}`, k.Sahibi, k.Tutar != null && `${Number(k.Tutar).toLocaleString("tr-TR")} TL`, k.VadeTarihi && new Date(k.VadeTarihi).toLocaleDateString("tr-TR"), k.Aciklama].filter(Boolean).join(" · ")}</span>
          <button type="button" onClick={() => sil(k.KayitId)}>Sil</button>
        </div>
      ))}
    </div>
  );
}

export default function CariKartSekmeleri({ cariId, sekme }) {
  const [veri, setVeri] = useState(null);
  const [hata, setHata] = useState("");
  const url = `http://localhost:5000/api/cari-kart/${cariId}`;
  const mesaj = (e) => e.response?.data?.error || "Sunucuya ulaşılamadı.";
  const getir = useCallback(async () => {
    if (!cariId) return;
    try { setVeri((await axios.get(url)).data); setHata(""); } catch (e) { setHata(mesaj(e)); }
  }, [cariId, url]);
  useEffect(() => { getir(); }, [getir]);
  if (!FORMLAR[sekme]) return null;
  const ekle = async (b) => { try { await axios.post(url, b); await getir(); return true; } catch (e) { alert(mesaj(e)); return false; } };
  const sil = async (kid) => { if (!window.confirm("Kayıt silinsin mi?")) return; try { await axios.delete(`${url}/${kid}`); getir(); } catch (e) { alert(mesaj(e)); } };
  const enEski = veri?.geciken.length ? Math.max(...veri.geciken.map((f) => f.Gun)) : 0;
  return (
    <section className="form-section sek-kart">
      <h3 className="section-title">{sekme === "islemler" ? "Ödeme Durumu" : "Banka, Kart, Çek"}</h3>
      {!cariId ? <p>Bu sekme cariyi kaydettikten sonra açılır.</p> : hata ? <p className="alan-hata">{hata}</p> : !veri ? <p>Yükleniyor…</p> : (
        <div>
          {sekme === "islemler" && (
            <div className={veri.geciken.length ? "gecikme var" : "gecikme"}>
              <strong>{veri.geciken.length ? `${veri.geciken.length} vadesi geçmiş fatura, en eskisi ${enEski} gün` : "Vadesi geçmiş açık fatura yok"}</strong>
              {veri.geciken.map((f) => <div key={f.FaturaKodu}>{f.FaturaKodu}: {Number(f.GenelToplam).toLocaleString("tr-TR")} TL, {f.Gun} gün</div>)}
            </div>
          )}
          {FORMLAR[sekme].map(([tur, baslik, alanlar]) => <KayitBolumu key={tur} tur={tur} baslik={baslik} alanlar={alanlar} kayitlar={veri.kayitlar} ekle={ekle} sil={sil} />)}
        </div>
      )}
    </section>
  );
}
