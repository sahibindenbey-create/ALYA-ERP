import React, { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { useLocation, useNavigate } from "react-router-dom";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import { numuneDurumu } from "../pages/numuneDurumu";
import "./NotificationBell.css";

const GROUPS = [
  ["numuneler", "Geri alınacak numuneler", "/dashboard/numuneler", (x) => `${x.SiparisKodu} ${x.CariAdi}: ${numuneDurumu(x).metin}`],
  ["kritikStok", "Kritik stok", "/dashboard/urun-stoklar", (x) => `${x.UrunKodu} ${x.UrunAdi}: ${x.StokMiktari} kaldı`],
  ["vadesiGecmisFaturalar", "Vadesi geçen faturalar", "/dashboard/faturalar/liste", (x) => `${x.FaturaKodu} ${x.CariAdi}: ${x.GecikmeGunSayisi} gün gecikti`],
  ["sureBitenTeklifler", "Süresi dolan teklifler", "/dashboard/teklif/liste", (x) => `${x.TeklifKodu} ${x.CariAdi}`],
];

export default function NotificationBell() {
  const [data, setData] = useState(null), [error, setError] = useState(false), [open, setOpen] = useState(false);
  const ref = useRef(null), navigate = useNavigate(), { pathname } = useLocation();
  const load = useCallback(() => {
    setError(false);
    Promise.all([
      axios.get("http://localhost:5000/api/bildirimler"),
      axios.get("http://localhost:5000/api/numune-takip").catch(() => ({ data: [] })),
    ]).then(([b, n]) => {
      const numuneler = n.data.filter((x) => numuneDurumu(x).uyari);
      setData({ ...b.data, numuneler, toplamSayi: (b.data.toplamSayi || 0) + numuneler.length });
    }).catch(() => setError(true));
  }, []);
  useEffect(() => { setOpen(false); load(); }, [pathname, load]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === "Escape" || (e.type === "mousedown" && !ref.current.contains(e.target))) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const count = data?.toplamSayi || 0;
  return (
    <div className="nb" ref={ref}>
      <button type="button" className="db-icon-btn" aria-label={`Bildirimler (${count})`} aria-expanded={open} onClick={() => { if (!open) load(); setOpen(!open); }}>
        <NotificationsNoneIcon fontSize="small" />
        {count > 0 && <span className="db-bildirim-badge">{count > 99 ? "99+" : count}</span>}
      </button>
      {open && (
        <div className="nb-panel">
          {error ? <p>Bildirimler alınamadı. Sunucunun çalıştığını kontrol edip zile tekrar tıklayın.</p>
            : !data ? <p>Yükleniyor…</p>
            : count === 0 ? <p>Bekleyen bildirim yok.</p>
            : GROUPS.filter(([k]) => data[k]?.length).map(([k, title, to, text]) => (
              <section key={k}>
                <h4>{title} ({data[k].length})</h4>
                {data[k].slice(0, 5).map((x, i) => <button type="button" key={i} onClick={() => navigate(to)}>{text(x)}</button>)}
              </section>
            ))}
        </div>
      )}
    </div>
  );
}
