import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import LogoutIcon from "@mui/icons-material/Logout";
import NotificationBell from "../components/NotificationBell";
import CompanySelector from "../components/CompanySelector";
import { getCurrentUser, logoutUser } from "../auth";
import menuItems from "../data/menuItems";
import { resolveMenuUrl } from "../data/menuRouting";
import "./Dashboard.css";

const API_BASE = "http://localhost:5000/api";

const quickModules = [
  ["Ana Panel", "/dashboard"],
  ["Satış", "/dashboard/siparis-listesi"],
  ["Stok", "/dashboard/urun-stoklar"],
  ["Üretim", "/dashboard/uretim-yurutme"],
  ["Finans", "/dashboard/finans"],
  ["CRM", "/dashboard/satis-firsatlari"],
  ["İK", "/dashboard/personel"],
  ["Raporlama", "/dashboard/raporlar"],
];

const samePath = (a, b) => a.replace(/\/$/, "") === b.replace(/\/$/, "");

const formatCurrency = (val) => {
  const num = Number(val);
  if (Number.isNaN(num)) return "—";
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: 2,
  }).format(num);
};

const formatDate = (val) => {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  return d.toLocaleDateString("tr-TR");
};

const getStatusClass = (status = "") => {
  const s = String(status).toLocaleLowerCase("tr-TR");
  if (s.includes("sevk") || s.includes("tamam") || s.includes("onaylan") || s.includes("faturalan"))
    return "db-badge db-badge-success";
  if (s.includes("onay") || s.includes("yeni"))
    return "db-badge db-badge-info";
  if (s.includes("hazır") || s.includes("bekle"))
    return "db-badge db-badge-warning";
  if (s.includes("iptal") || s.includes("red"))
    return "db-badge db-badge-danger";
  return "db-badge db-badge-neutral";
};

export default function Dashboard() {
  const nav = useNavigate();
  const loc = useLocation();
  const user = getCurrentUser();
  const searchRef = useRef();

  const manager = ["Yönetici", "Admin", "ADMIN"].includes(user?.role);
  const groups = useMemo(
    () => menuItems.filter((g) => !g.adminOnly || manager),
    [manager]
  );
  const allItems = useMemo(
    () => groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group }))),
    [groups]
  );

  const active = allItems.find((i) =>
    samePath(resolveMenuUrl(i, i.group), loc.pathname)
  );
  const activeGroup = groups.find((g) =>
    g.items.some((i) => samePath(resolveMenuUrl(i, g.group), loc.pathname))
  );

  const [openGroup, setOpenGroup] = useState(activeGroup?.group || "Ana Panel");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (activeGroup) setOpenGroup(activeGroup.group);
  }, [loc.pathname, activeGroup]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const searchResults = search
    ? allItems
        .filter((i) =>
          `${i.name} ${i.group}`
            .toLocaleLowerCase("tr-TR")
            .includes(search.toLocaleLowerCase("tr-TR"))
        )
        .slice(0, 8)
    : [];

  const handleLogout = () => {
    logoutUser();
    nav("/login");
  };

  return (
    <div className="db-layout">
      {/* SOL MENÜ (240px Açık Kurumsal Akordeon Sidebar) */}
      <aside className="db-sidebar">
        <div className="db-logo" onClick={() => nav("/dashboard")}>
          <div className="db-logo-icon">A</div>
          <div>
            <div className="db-logo-title">ALYA ERP</div>
            <div className="db-logo-sub">Kurumsal Yönetim Sistemi</div>
          </div>
        </div>

        <nav className="db-nav">
          {groups.map((g) => {
            const isOpen = openGroup === g.group;
            return (
              <div className="db-nav-group" key={g.group}>
                <div
                  className="db-nav-item db-nav-parent-toggle"
                  onClick={() => setOpenGroup(isOpen ? "" : g.group)}
                >
                  <span className="db-nav-group-icon">{g.icon}</span>
                  <span className="db-nav-group-label">{g.group}</span>
                  <ExpandMoreIcon
                    className="db-nav-caret"
                    style={{ transform: isOpen ? "rotate(180deg)" : "none" }}
                  />
                </div>
                {isOpen && (
                  <div className="db-nav-children">
                    {g.items.map((item, idx) => {
                      const isActive =
                        active?.name === item.name && active?.group === g.group;
                      return (
                        <Link
                          key={`${item.name}-${idx}`}
                          to={resolveMenuUrl(item, g.group)}
                          className={`db-nav-item db-nav-child ${
                            isActive ? "active" : ""
                          }`}
                        >
                          <span>{item.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <button className="db-logout" onClick={handleLogout}>
          <LogoutIcon fontSize="small" />
          <span>Çıkış Yap</span>
        </button>
      </aside>

      {/* SAĞ ANA ALAN */}
      <div className="db-main">
        {/* Katman 1: Üst Bar */}
        <header className="db-topbar">
          <div className="db-breadcrumb">
            <span>{activeGroup?.group || "ALYA ERP"}</span>
            <span className="db-breadcrumb-sep">/</span>
            <strong>{active?.name || "Dashboard"}</strong>
          </div>

          <div className="db-topbar-search">
            <input
              ref={searchRef}
              placeholder="Arama (Menü, sayfa ara...)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd>Ctrl K</kbd>
            {search && (
              <div className="db-search-results">
                {searchResults.length > 0 ? (
                  searchResults.map((i, idx) => (
                    <div
                      key={`${i.group}-${i.name}-${idx}`}
                      className="db-search-result"
                      onMouseDown={() => {
                        nav(resolveMenuUrl(i, i.group));
                        setSearch("");
                      }}
                    >
                      <span className="db-search-result-label">{i.name}</span>
                      <span className="db-search-result-group">{i.group}</span>
                    </div>
                  ))
                ) : (
                  <div className="db-search-empty">Sonuç bulunamadı</div>
                )}
              </div>
            )}
          </div>

          <div className="db-topbar-right">
            <CompanySelector />
            <NotificationBell />
            <div className="db-avatar" title={user?.name || "Kullanıcı"}>
              {(user?.name || "K")[0]}
            </div>
          </div>
        </header>

        {/* Katman 2: Modül Sekme Çubuğu */}
        <div className="db-modules">
          {quickModules.map(([label, to]) => (
            <button
              key={to}
              className={`db-module ${
                samePath(loc.pathname, to) ? "active" : ""
              }`}
              onClick={() => nav(to)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* İÇERİK */}
        <div className="db-content">
          {samePath(loc.pathname, "/dashboard") ? (
            <Home user={user} nav={nav} />
          ) : (
            <Outlet />
          )}
        </div>
      </div>
    </div>
  );
}

function Home({ user, nav }) {
  const [loading, setLoading] = useState(true);
  const [cariler, setCariler] = useState([]);
  const [urunler, setUrunler] = useState([]);
  const [siparisler, setSiparisler] = useState([]);
  const [tableSearch, setTableSearch] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    const failed = () => { if (mounted) setLoadError(true); return []; };
    Promise.all([
      axios.get(`${API_BASE}/cariler`).then((r) => (Array.isArray(r.data) ? r.data : [])).catch(failed),
      axios.get(`${API_BASE}/urunler`).then((r) => (Array.isArray(r.data) ? r.data : [])).catch(failed),
      axios.get(`${API_BASE}/siparisler`).then((r) => (Array.isArray(r.data) ? r.data : [])).catch(failed),
    ]).then(([c, u, s]) => {
      if (!mounted) return;
      setCariler(c);
      setUrunler(u);
      setSiparisler(s);
      setLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Gerçek verilerden KPI hesaplamaları
  const acikSiparisler = useMemo(
    () =>
      siparisler.filter((x) => {
        const d = String(x.Durum || "").toLocaleUpperCase("tr-TR");
        return d === "YENİ" || d.includes("BEKL") || d.includes("HAZIR") || d.includes("ONAY BEK");
      }),
    [siparisler]
  );

  const acikSiparisToplam = useMemo(
    () =>
      acikSiparisler.reduce(
        (sum, x) => sum + Number(x.GenelToplam ?? x.ToplamTutar ?? x.Tutar ?? 0),
        0
      ),
    [acikSiparisler]
  );

  const kritikStokSayisi = useMemo(
    () =>
      urunler.filter((u) => {
        const stok = Number(u.StokMiktari ?? u.MevcutStok ?? u.Stok ?? NaN);
        const min = Number(u.KritikStokSeviyesi ?? u.KritikStok ?? u.MinStok ?? u.EmniyetStok ?? NaN);
        return !Number.isNaN(stok) && !Number.isNaN(min) && stok <= min;
      }).length,
    [urunler]
  );

  const toplamCiro = useMemo(
    () =>
      siparisler.reduce(
        (sum, x) => sum + Number(x.GenelToplam ?? x.ToplamTutar ?? x.Tutar ?? 0),
        0
      ),
    [siparisler]
  );

  // Tablo filtreleme
  const filteredOrders = useMemo(() => {
    const q = tableSearch.trim().toLocaleLowerCase("tr-TR");
    const list = !q
      ? siparisler
      : siparisler.filter((row) =>
          [
            row.SiparisKodu,
            row.BelgeNo,
            row.CariUnvan,
            row.CariAdi,
            row.Durum,
            row.Kanal,
          ]
            .filter(Boolean)
            .some((v) => String(v).toLocaleLowerCase("tr-TR").includes(q))
        );
    return list.slice(0, 8);
  }, [siparisler, tableSearch]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    const ids = filteredOrders.map((r, i) => r.SiparisId ?? r.SiparisKodu ?? i);
    if (selectedIds.length === ids.length && ids.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(ids);
    }
  };

  const tumOnayBekleyenler = useMemo(() => siparisler.filter((x) => x.OnayDurumu === "Bekliyor"), [siparisler]);
  const onayBekleyenler = tumOnayBekleyenler.slice(0, 5);

  const bugunStr = new Date().toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="db-home-wrap">
      {loadError && <p role="alert" style={{ color: "var(--erp-danger)", margin: 0 }}>Bazı veriler alınamadı, sayılar eksik olabilir. Sunucuyu kontrol edip sayfayı yenileyin.</p>}
      {/* ÜST 6'LI KOMPAKT KPI ŞERİDİ */}
      <div className="db-kpi-strip">
        <div className="db-kpi-card" onClick={() => nav("/dashboard/cari-listesi")}>
          <div className="db-kpi-label">Kayıtlı Cariler</div>
          <div className="db-kpi-value">{loading ? "—" : cariler.length.toLocaleString("tr-TR")}</div>
          <div className="db-kpi-sub">Cari listesini aç</div>
        </div>

        <div className="db-kpi-card" onClick={() => nav("/dashboard/urun-stoklar")}>
          <div className="db-kpi-label">Ürün &amp; Stok Kalemi</div>
          <div className="db-kpi-value">{loading ? "—" : urunler.length.toLocaleString("tr-TR")}</div>
          <div className="db-kpi-sub">Stok kartlarını görüntüle</div>
        </div>

        <div className="db-kpi-card" onClick={() => nav("/dashboard/siparis-listesi")}>
          <div className="db-kpi-label">Açık Siparişler</div>
          <div className="db-kpi-value">{loading ? "—" : acikSiparisler.length.toLocaleString("tr-TR")}</div>
          <div className="db-kpi-sub">
            {acikSiparisToplam > 0 ? formatCurrency(acikSiparisToplam) : "Aktif sipariş takibi"}
          </div>
        </div>

        <div className="db-kpi-card" onClick={() => nav("/dashboard/urun-stoklar")}>
          <div className="db-kpi-label">Kritik Stok Uyarıları</div>
          <div className={`db-kpi-value ${kritikStokSayisi > 0 ? "is-warning" : ""}`}>
            {loading ? "—" : kritikStokSayisi.toLocaleString("tr-TR")}
          </div>
          <div className="db-kpi-sub">Emniyet sınırı altı</div>
        </div>

        <div className="db-kpi-card" onClick={() => nav("/dashboard/siparis-listesi")}>
          <div className="db-kpi-label">Toplam Sipariş Hacmi</div>
          <div className="db-kpi-value is-compact">
            {loading ? "—" : formatCurrency(toplamCiro)}
          </div>
          <div className="db-kpi-sub is-positive">{siparisler.length} toplam kayıt</div>
        </div>

        <div className="db-kpi-card" onClick={() => nav("/dashboard/sistem-yonetimi")}>
          <div className="db-kpi-label">Sistem &amp; Bağlantı</div>
          <div className={`db-kpi-value ${loadError ? "is-warning" : "is-success"}`}>{loading ? "—" : loadError ? "Sorunlu" : "Aktif"}</div>
          <div className="db-kpi-sub">Hoş geldin, {(user?.name || "Kullanıcı").split(" ")[0]}</div>
        </div>
      </div>

      {/* ORTA 3 SÜTUNLU ANA ÇALIŞMA ALANI */}
      <div className="db-main-grid">
        {/* SOL GENİŞ PANEL: Bekleyen Siparişler & Sevkiyat İzleme */}
        <section className="db-panel">
          <div className="db-panel-header">
            <h2>Bekleyen Siparişler &amp; Sevkiyat İzleme</h2>
            <span className="db-panel-count">
              Gösterilen: {filteredOrders.length} / Toplam: {siparisler.length}
            </span>
          </div>

          <div className="db-table-toolbar">
            <div className="db-toolbar-left">
              <button
                className="db-btn db-btn-primary"
                onClick={() => nav("/dashboard/siparis-giris")}
              >
                + Yeni Sipariş
              </button>
              <button
                className="db-btn"
                onClick={() => nav("/dashboard/siparis-listesi")}
              >
                Tüm Liste
              </button>
            </div>
            <div className="db-toolbar-right">
              <input
                type="text"
                className="db-table-search"
                placeholder="Tabloda ara..."
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="db-table-wrap">
            <table className="db-table">
              <thead>
                <tr>
                  <th className="col-check">
                    <input
                      type="checkbox"
                      checked={
                        filteredOrders.length > 0 &&
                        selectedIds.length === filteredOrders.length
                      }
                      onChange={toggleAll}
                    />
                  </th>
                  <th>Belge No</th>
                  <th>Cari Ünvan</th>
                  <th>Tarih</th>
                  <th className="text-right">Tutar</th>
                  <th>Durum</th>
                  <th className="text-center">İşlem</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="db-empty-cell">
                      Veriler yükleniyor...
                    </td>
                  </tr>
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="db-empty-cell">
                      {tableSearch
                        ? "Aramanıza uygun sipariş bulunamadı."
                        : "Henüz kayıtlı sipariş bulunmuyor."}
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((row, i) => {
                    const rowId = row.SiparisId ?? row.SiparisKodu ?? i;
                    const docNo = row.SiparisKodu || `#${rowId}`;
                    const customer = row.CariUnvan || row.CariAdi || row.Musteri || "—";
                    const amount = row.GenelToplam ?? row.ToplamTutar ?? row.Tutar;
                    const date = row.SiparisTarihi || row.Tarih || row.CreatedAt;
                    const status = row.Durum || "Belirsiz";

                    return (
                      <tr key={rowId}>
                        <td className="col-check">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(rowId)}
                            onChange={() => toggleSelect(rowId)}
                          />
                        </td>
                        <td className="db-mono db-strong">{docNo}</td>
                        <td className="db-truncate" title={customer}>
                          {customer}
                        </td>
                        <td className="db-mono">{formatDate(date)}</td>
                        <td className="text-right db-mono">
                          {amount !== undefined && amount !== null
                            ? formatCurrency(amount)
                            : "—"}
                        </td>
                        <td>
                          <span className={getStatusClass(status)}>{status}</span>
                        </td>
                        <td className="text-center">
                          <button
                            className="db-icon-btn"
                            title="Siparişi aç"
                            onClick={() => nav("/dashboard/siparis-listesi")}
                          >
                            Aç
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* ORTA PANEL: Operasyonel Onay Havuzu & İş Listesi */}
        <section className="db-panel">
          <div className="db-panel-header">
            <h2>Operasyonel Onay Havuzu</h2>
            <span className="db-panel-count">{tumOnayBekleyenler.length} kayıt</span>
          </div>
          <div className="db-approval-list">
            {loading ? (
              <div className="db-empty-cell">Yükleniyor...</div>
            ) : onayBekleyenler.length === 0 ? (
              <div className="db-empty-cell">Bekleyen onay kaydı yok.</div>
            ) : (
              onayBekleyenler.map((item, i) => {
                const docNo = item.SiparisKodu || `#${item.SiparisId ?? i}`;
                const customer = item.CariUnvan || item.CariAdi || "Sipariş";
                const amount = item.GenelToplam ?? item.ToplamTutar ?? item.Tutar;
                return (
                  <div className="db-approval-item" key={item.SiparisId ?? i}>
                    <div className="db-approval-info">
                      <div className="db-approval-title">Sipariş {docNo}</div>
                      <div className="db-approval-sub">
                        {customer}
                        {amount !== undefined ? ` • ${formatCurrency(amount)}` : ""}
                      </div>
                    </div>
                    <button
                      className="db-btn db-btn-primary db-btn-xs"
                      onClick={() => nav("/dashboard/siparis-onay")}
                    >
                      İncele
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* SAĞ PANEL: Hızlı İşlem Kısayolları & Modüller */}
        <section className="db-panel">
          <div className="db-panel-header">
            <h2>Hızlı İşlem Kısayolları</h2>
          </div>
          <div className="db-shortcuts-grid">
            <button className="db-shortcut-btn" onClick={() => nav("/dashboard/cari-giris")}>
              + Cari Kart
            </button>
            <button className="db-shortcut-btn" onClick={() => nav("/dashboard/siparis-giris")}>
              + Satış Siparişi
            </button>
            <button className="db-shortcut-btn" onClick={() => nav("/dashboard/urun-giris")}>
              + Stok Kartı
            </button>
            <button className="db-shortcut-btn" onClick={() => nav("/dashboard/siparis-onay")}>
              + İş Emri
            </button>
            <button className="db-shortcut-btn" onClick={() => nav("/dashboard/finans")}>
              Finans
            </button>
            <button className="db-shortcut-btn" onClick={() => nav("/dashboard/butce")}>
              Bütçe
            </button>
            <button className="db-shortcut-btn" onClick={() => nav("/dashboard/sabit-kimyet")}>
              Sabit Kıymet
            </button>
            <button className="db-shortcut-btn" onClick={() => nav("/dashboard/personel")}>
              Personel / İK
            </button>
          </div>

          <div className="db-agenda-block">
            <div className="db-agenda-title">Modül Özeti ({bugunStr})</div>
            <ul className="db-agenda-list">
              <li onClick={() => nav("/dashboard/satis-firsatlari")}>
                <span className="db-dot blue" /> CRM &amp; Satış Fırsatları
              </li>
              <li onClick={() => nav("/dashboard/uretim-yurutme")}>
                <span className="db-dot green" /> Üretim Yürütme &amp; İş Emirleri
              </li>
              <li onClick={() => nav("/dashboard/raporlar")}>
                <span className="db-dot amber" /> Raporlar &amp; Analiz
              </li>
              <li onClick={() => nav("/dashboard/sistem-yonetimi")}>
                <span className="db-dot slate" /> Sistem Yönetimi
              </li>
            </ul>
          </div>
        </section>
      </div>

      {/* ALT PANEL: Finansal Durum & Hızlı Erişim Şeridi */}
      <section className="db-panel db-bottom-strip">
        <div className="db-panel-header">
          <h2>Finansal Özet &amp; Hızlı Erişim</h2>
          <button
            className="db-btn db-btn-xs"
            onClick={() => nav("/dashboard/finans")}
          >
            Finans Modülüne Git
          </button>
        </div>
        <div className="db-bottom-metrics">
          <div className="db-bottom-metric" onClick={() => nav("/dashboard/cari-listesi")}>
            <span className="db-dot blue" />
            <span className="db-bm-label">Kayıtlı Cari:</span>
            <strong className="db-mono">{cariler.length.toLocaleString("tr-TR")}</strong>
          </div>
          <div className="db-bottom-metric" onClick={() => nav("/dashboard/urun-stoklar")}>
            <span className="db-dot green" />
            <span className="db-bm-label">Ürün / Stok:</span>
            <strong className="db-mono">{urunler.length.toLocaleString("tr-TR")}</strong>
          </div>
          <div className="db-bottom-metric" onClick={() => nav("/dashboard/siparis-listesi")}>
            <span className="db-dot amber" />
            <span className="db-bm-label">Açık Sipariş:</span>
            <strong className="db-mono">{acikSiparisler.length.toLocaleString("tr-TR")}</strong>
          </div>
          <div className="db-bottom-metric" onClick={() => nav("/dashboard/siparis-listesi")}>
            <span className="db-dot slate" />
            <span className="db-bm-label">Sipariş Hacmi:</span>
            <strong className="db-mono">{formatCurrency(toplamCiro)}</strong>
          </div>
        </div>
      </section>
    </div>
  );
}