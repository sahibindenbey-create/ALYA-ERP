import React from "react";
import { cepTemizle, cepBicimle, cepHatasi, mailHatasi } from "./yetkiliKurallari";

export default function YetkiliAlanlari({ no, form, setForm }) {
  const k = `yetkili${no}`;
  const yaz = (alan, v) => setForm((p) => ({ ...p, [k + alan]: v }));
  const cep = form[`${k}Cep`], mail = form[`${k}Mail`];
  const alan = (etiket, ad, props, hata) => (
    <div className="field">
      <label htmlFor={k + ad}>{etiket}</label>
      <input id={k + ad} value={form[k + ad]} onChange={(e) => yaz(ad, e.target.value)} {...props} />
      {hata && <small className="alan-hata" role="alert">{hata}</small>}
    </div>
  );
  return (
    <fieldset className="yetkili-box">
      <legend>Yetkili {no}</legend>
      <div className="yetkili-isim">
        {alan("Ad", "Isim", { autoComplete: "off" })}
        {alan("Soyad", "Soyisim", { autoComplete: "off" })}
      </div>
      {alan("Cep telefonu", "Cep", { type: "tel", inputMode: "numeric", placeholder: "05XX XXX XX XX", value: cepBicimle(cep), onChange: (e) => yaz("Cep", cepTemizle(e.target.value)) }, cep.length > 1 && cepHatasi(cep))}
      {alan("E-posta", "Mail", { type: "email", placeholder: "ad@firma.com" }, mail && mailHatasi(mail))}
    </fieldset>
  );
}
