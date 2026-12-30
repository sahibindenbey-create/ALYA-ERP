import axios from "axios";
// Backend adresi: REACT_APP_API_URL varsa o, yoksa sayfanın açıldığı bilgisayarın 5000 portu.
export const API_ORIGIN = (process.env.REACT_APP_API_URL || `${window.location.protocol}//${window.location.hostname}:5000`).replace(/\/api\/?$/, "").replace(/\/$/, "");
export const toApiUrl = (url) => typeof url === "string" ? url.replace(/^http:\/\/localhost:5000/, API_ORIGIN) : url;
axios.interceptors.request.use((c) => { c.url = toApiUrl(c.url); if (c.baseURL) c.baseURL = toApiUrl(c.baseURL); return c; });
const nativeFetch = window.fetch;
if (nativeFetch) window.fetch = (input, init) => nativeFetch.call(window, toApiUrl(input), init);
