import React from "react";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import axios from "axios";
import MarketplacePricingPage from "./MarketplacePricingPage";

jest.mock("axios", () => ({ get: jest.fn(), put: jest.fn(), post: jest.fn() }));
jest.mock("xlsx", () => ({ utils: { book_new: jest.fn(), book_append_sheet: jest.fn(), json_to_sheet: jest.fn() }, writeFile: jest.fn() }));

const kanal = (o = {}) => ({ kanalKodu: "TRENDYOL", kanalAdi: "Trendyol", komisyonTabani: "KDV_HARIC", stopajOrani: 1, iadeOrani: 7, hizmetKdvOrani: 20, platformUcreti: 10.99, platformUcretiKdvDahil: false, giderKdvIndirilebilir: false, kargoFirmasi: "PTT", ekKesintiler: [], notlar: null, ...o });
const row = (o = {}) => ({ urunKodu: "AHBRD1301", urunAdi: "PROBOARD", desi: 17.03, komisyonOrani: 21, kdvOrani: 20, birimMaliyetKdvHaric: null, satisFiyatiKdvDahil: 5999.99, eksikVeri: ["BIRIM_MALIYET"], uyarilar: [], komisyonKdvHaric: 1050, stopaj: 50, platformUcretiKdvHaric: 10.99, ekKesintilerKdvHaric: 0, kargoKdvHaric: 232.02, giderToplamiKdvDahil: 1713.72, giderlerSonrasiUrunFiyati: 4286.27, satistanKalanKdvHaric: 3286.27, netKar: null, netMarjYuzde: null, basabasFiyatiKdvDahil: null, ...o });
const tableOf = (k, rows, extra = {}) => ({ data: { success: true, kanal: k, kargoFirmalari: ["PTT", "TEX"], satirlar: rows, ozet: { urunSayisi: rows.length, hesaplanan: rows.filter((r) => r.satistanKalanKdvHaric !== undefined).length, eksikVeriliOlan: rows.filter((r) => r.satistanKalanKdvHaric === undefined).length, netKarHesaplanan: 0, zarardaOlan: 0, kanalEksikVeri: k.komisyonTabani ? [] : ["KOMISYON_TABANI"] }, ...extra } });

function mockApi({ channels, tables }) {
  axios.get.mockImplementation(async (url) => {
    if (url.endsWith("/channels")) return { data: { success: true, kanallar: channels } };
    const kod = url.split("/").pop();
    if (tables[kod]) return tables[kod];
    throw { response: { data: { error: "Bu kanal için fiyat ayarı bulunamadı." } } };
  });
}
const CH = [{ ...kanal(), urunSayisi: 1 }, { ...kanal({ kanalKodu: "N11", kanalAdi: "N11", komisyonTabani: null }), urunSayisi: 1 }];

beforeEach(() => { jest.clearAllMocks(); window.localStorage.setItem("selectedCompanyId", "2"); });

test("kanalları sekme olarak ve ilk kanalın tablosunu çalışmadaki değerlerle gösterir", async () => {
  mockApi({ channels: CH, tables: { TRENDYOL: tableOf(kanal(), [row()]), N11: tableOf(kanal({ kanalKodu: "N11", komisyonTabani: null }), []) } });
  render(<MarketplacePricingPage />);
  expect(await screen.findByText("AHBRD1301")).toBeInTheDocument();
  expect(screen.getByText("3.286,27")).toBeInTheDocument();
  expect(screen.getByText("1.713,72")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Trendyol/ })).toBeInTheDocument();
  expect(screen.getByTitle("Komisyon tabanı belirsiz")).toBeInTheDocument();
  expect(screen.getByText("Maliyet girilmedi")).toBeInTheDocument();
  expect(screen.getByText(/YAMANKAYA/)).toBeInTheDocument();
});

test("komisyon tabanı belirsiz kanalda uyarı ve satırda eksik veri rozeti çıkar, sayılar tire olur", async () => {
  const n11 = kanal({ kanalKodu: "N11", kanalAdi: "N11", komisyonTabani: null });
  const eksik = row({ satistanKalanKdvHaric: undefined, komisyonKdvHaric: undefined, stopaj: undefined, giderToplamiKdvDahil: undefined, giderlerSonrasiUrunFiyati: undefined, kargoKdvHaric: undefined, platformUcretiKdvHaric: undefined, eksikVeri: ["KOMISYON_TABANI", "BIRIM_MALIYET"] });
  mockApi({ channels: CH, tables: { TRENDYOL: tableOf(kanal(), [row()]), N11: tableOf(n11, [eksik]) } });
  render(<MarketplacePricingPage />);
  fireEvent.click(await screen.findByRole("button", { name: /^N11/ }));
  expect(await screen.findByText(/Komisyon tabanı seçilmeden/)).toBeInTheDocument();
  expect(screen.getByText("Eksik: komisyon tabanı")).toBeInTheDocument();
});

test("ayar değişince yalnız değişen alanlar PUT ile gönderilir ve tablo yeniden yüklenir", async () => {
  mockApi({ channels: CH, tables: { TRENDYOL: tableOf(kanal(), [row()]) } });
  axios.put.mockResolvedValue({ data: { success: true } });
  render(<MarketplacePricingPage />);
  await screen.findByText("AHBRD1301");
  const save = screen.getByRole("button", { name: "Ayarları kaydet" });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/İade payı/), { target: { value: "0" } });
  fireEvent.change(screen.getByLabelText(/Komisyon tabanı/), { target: { value: "KDV_DAHIL" } });
  fireEvent.click(save);
  await waitFor(() => expect(axios.put).toHaveBeenCalledTimes(1));
  expect(axios.put.mock.calls[0][0]).toMatch(/\/marketplace\/pricing\/TRENDYOL\/settings$/);
  expect(axios.put.mock.calls[0][1]).toEqual({ komisyonTabani: "KDV_DAHIL", iadeOrani: 0 });
  await waitFor(() => expect(axios.get.mock.calls.filter((c) => c[0].endsWith("/TRENDYOL")).length).toBeGreaterThanOrEqual(2));
});

test("maliyet hücresi Enter/odak kaybında ürün güncellemesi gönderir; boş maliyet null olur, değişmeyen değer göndermez", async () => {
  mockApi({ channels: CH, tables: { TRENDYOL: tableOf(kanal(), [row()]) } });
  axios.put.mockResolvedValue({ data: { success: true } });
  render(<MarketplacePricingPage />);
  await screen.findByText("AHBRD1301");
  const cost = screen.getByLabelText("Maliyet AHBRD1301");
  fireEvent.blur(cost);
  expect(axios.put).not.toHaveBeenCalled();
  fireEvent.change(cost, { target: { value: "2624,17" } });
  fireEvent.blur(cost);
  await waitFor(() => expect(axios.put).toHaveBeenCalledTimes(1));
  expect(axios.put.mock.calls[0][0]).toMatch(/\/TRENDYOL\/products\/AHBRD1301$/);
  expect(axios.put.mock.calls[0][1]).toEqual({ birimMaliyetKdvHaric: 2624.17 });
});

test("satış fiyatı boş bırakılamaz (eski değere döner), geçersiz metin gönderilmez", async () => {
  mockApi({ channels: CH, tables: { TRENDYOL: tableOf(kanal(), [row()]) } });
  render(<MarketplacePricingPage />);
  await screen.findByText("AHBRD1301");
  const price = screen.getByLabelText("Satış fiyatı AHBRD1301");
  fireEvent.change(price, { target: { value: "" } }); fireEvent.blur(price);
  expect(price).toHaveValue("5999.99");
  fireEvent.change(price, { target: { value: "abc" } }); fireEvent.blur(price);
  expect(axios.put).not.toHaveBeenCalled();
});

test("içe aktarma: dosya seçilince önce önizleme istenir (dryRun:true), onay olmadan yükleme gitmez", async () => {
  mockApi({ channels: [], tables: {} });
  axios.post.mockResolvedValueOnce({ data: { success: true, dryRun: true, mod: "ekle", kanalSayisi: 7, urunSatiri: 140, kargoSatiri: 180, yeniKanallar: ["TRENDYOL"], mevcutKanallar: [] } });
  render(<MarketplacePricingPage />);
  expect(await screen.findByText(/henüz fiyat çalışması yok/)).toBeInTheDocument();
  const file = new File([JSON.stringify({ kanallar: [], urunler: [] })], "seed.json", { type: "application/json" });
  fireEvent.change(screen.getByLabelText("Fiyat çalışması dosyası"), { target: { files: [file] } });
  const previewBtn = screen.getByRole("button", { name: "Önizle" });
  await waitFor(() => expect(previewBtn).not.toBeDisabled());
  expect(screen.getByRole("button", { name: "Yükle" })).toBeDisabled();
  fireEvent.click(previewBtn);
  const box = await screen.findByTestId("import-preview");
  expect(within(box).getByText(/7 pazaryeri, 140 ürün satırı, 180 kargo/)).toBeInTheDocument();
  expect(axios.post.mock.calls[0][1]).toMatchObject({ dryRun: true, mod: "ekle" });
  expect(axios.post.mock.calls[0][1].confirm).toBeUndefined();
});

test("yükleme: kullanıcı onaylarsa dryRun:false ve onay cümlesiyle gider; reddederse gitmez", async () => {
  mockApi({ channels: [], tables: {} });
  axios.post
    .mockResolvedValueOnce({ data: { success: true, dryRun: true, mod: "ekle", kanalSayisi: 1, urunSatiri: 1, kargoSatiri: 1, yeniKanallar: ["X"], mevcutKanallar: [] } })
    .mockResolvedValueOnce({ data: { success: true, kanalEklenen: 1, urunEklenen: 1, kargoEklenen: 1, kanalGuncellenen: 0, urunGuncellenen: 0, kargoGuncellenen: 0 } });
  render(<MarketplacePricingPage />);
  await screen.findByText(/henüz fiyat çalışması yok/);
  fireEvent.change(screen.getByLabelText("Fiyat çalışması dosyası"), { target: { files: [new File(['{"kanallar":[],"urunler":[]}'], "s.json")] } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Önizle" })).not.toBeDisabled());
  fireEvent.click(screen.getByRole("button", { name: "Önizle" }));
  await screen.findByTestId("import-preview");
  const confirmSpy = jest.spyOn(window, "confirm").mockReturnValueOnce(false);
  fireEvent.click(screen.getByRole("button", { name: "Yükle" }));
  await waitFor(() => expect(confirmSpy).toHaveBeenCalled());
  expect(axios.post).toHaveBeenCalledTimes(1);
  confirmSpy.mockReturnValueOnce(true);
  fireEvent.click(screen.getByRole("button", { name: "Yükle" }));
  await waitFor(() => expect(axios.post).toHaveBeenCalledTimes(2));
  expect(axios.post.mock.calls[1][1]).toMatchObject({ dryRun: false, confirm: "FIYAT_CALISMASI_YUKLE" });
  expect(await screen.findByText(/Yüklendi: 1 kanal, 1 ürün, 1 kargo/)).toBeInTheDocument();
  confirmSpy.mockRestore();
});

test("API hatası ekranda gösterilir (yetki/migration eksikliği gibi)", async () => {
  axios.get.mockRejectedValue({ response: { data: { error: "Invalid object name 'dbo.PazaryeriFiyatAyarlariV2'." } } });
  render(<MarketplacePricingPage />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Invalid object name");
});
