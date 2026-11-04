// Baaz ™ fun/info HTTP helpers — one axios wrapper + every keyless API
// used by Phase 7 (nekos.best actions, truth/dare, translate, ip-api,
// urban dictionary, github search, nominatim geocode). Keyed services
// (Giphy, MapQuest) read their keys from config with graceful degradation.

const axios = require("axios");

const UA = "BaazBot/2.0 (+https://dsc.gg/rafff)";

async function fetchJson(url, { timeout = 10000, headers = {}, params = {} } = {}) {
  try {
    const res = await axios.get(url, {
      timeout,
      headers: { "User-Agent": UA, ...headers },
      params,
      validateStatus: () => true,
    });
    if (res.status >= 200 && res.status < 300) return { ok: true, data: res.data };
    return { ok: false, status: res.status };
  } catch (e) {
    return { ok: false, status: 0, error: e?.message };
  }
}

// ---- action GIFs (nekos.best primary, waifu.pics fallback) ----
async function nekosAction(action) {
  const r = await fetchJson(`https://nekos.best/api/v2/${action}?amount=1`);
  const url = r.ok && r.data?.results?.[0]?.url;
  if (url) return url;
  const f = await fetchJson(`https://api.waifu.pics/sfw/${action}`);
  return f.ok && f.data?.url ? f.data.url : null;
}

async function waifuAction(action) {
  const f = await fetchJson(`https://api.waifu.pics/sfw/${action}`);
  return f.ok && f.data?.url ? f.data.url : null;
}

// ---- truth / dare ----
async function truthDare(kind) {
  const r = await fetchJson(`https://api.truthordarebot.xyz/api/${kind === "dare" ? "dare" : "truth"}`);
  return r.ok && r.data?.question ? r.data.question : null;
}

// ---- giphy (needs key; returns { url } or { error }) ----
async function giphySearch(key, query) {
  if (!key) return { error: "nokey" };
  const r = await fetchJson("https://api.giphy.com/v1/gifs/search", {
    params: { api_key: key, q: query, limit: 10, rating: "pg-13" },
  });
  if (!r.ok) return { error: "down" };
  const list = (r.data?.data || []).map((g) => g?.images?.original?.url).filter(Boolean);
  if (!list.length) return { error: "none" };
  return { url: list[Math.floor(Math.random() * list.length)] };
}

// ---- translate (free google endpoint, auto-detect source) ----
// Long text is split at paragraph/sentence boundaries and re-joined, so the
// ENTIRE message is translated (the old 1000-char cap dropped content).
const TRANSLATE_CHUNK = 4000;

function splitText(text, size) {
  const chunks = [];
  let rest = String(text || "");
  while (rest.length > size) {
    let cut = rest.lastIndexOf("\n\n", size);
    if (cut < size * 0.5) cut = rest.lastIndexOf("\n", size);
    if (cut < size * 0.5) cut = rest.lastIndexOf(". ", size);
    if (cut < size * 0.5) cut = rest.lastIndexOf(" ", size);
    if (cut < 1) cut = size;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest.trim()) chunks.push(rest.trim());
  return chunks;
}

async function translateChunk(chunk, target) {
  const r = await fetchJson("https://translate.googleapis.com/translate_a/single", {
    params: { client: "gtx", sl: "auto", tl: target, dt: "t", q: chunk },
  });
  try {
    const out = r.ok && r.data?.[0]?.map((s) => s?.[0]).join("");
    return out || null;
  } catch { return null; }
}

async function translateText(text, target = "en") {
  const chunks = splitText(text, TRANSLATE_CHUNK);
  if (!chunks.length) return null;
  const parts = [];
  for (const chunk of chunks) {
    const out = await translateChunk(chunk, target);
    if (out === null) return null; // any chunk failed → whole translation fails honestly
    parts.push(out);
  }
  return parts.join("\n\n");
}

// ---- ip lookup (free, no key) ----
async function ipLookup(ip) {
  const r = await fetchJson(`http://ip-api.com/json/${encodeURIComponent(ip)}`, {
    params: { fields: "status,message,country,regionName,city,zip,lat,lon,timezone,isp,org,as,mobile,proxy,hosting,query" },
  });
  if (!r.ok || r.data?.status !== "success") return null;
  return r.data;
}

// ---- urban dictionary ----
async function urbanDef(term) {
  const r = await fetchJson("https://api.urbandictionary.com/v0/define", { params: { term } });
  const top = r.ok && r.data?.list?.[0];
  if (!top) return null;
  return {
    word: top.word,
    definition: String(top.definition || "").slice(0, 900),
    example: String(top.example || "").slice(0, 900),
    author: top.author || "unknown",
  };
}

// ---- github repo search (free, no key; low rate unauthenticated) ----
async function githubRepo(query) {
  const r = await fetchJson("https://api.github.com/search/repositories", {
    params: { q: query, per_page: 1 },
    headers: { Accept: "application/vnd.github+json" },
  });
  const item = r.ok && r.data?.items?.[0];
  if (!item) return null;
  return { url: item.html_url, name: item.full_name, desc: item.description, stars: item.stargazers_count };
}

// ---- geocode via nominatim (free, no key — be gentle: 1 req/s) ----
async function geocode(place) {
  const r = await fetchJson("https://nominatim.openstreetmap.org/search", {
    params: { q: place, format: "json", limit: 1 },
  });
  const hit = r.ok && r.data?.[0];
  if (!hit) return null;
  return { lat: hit.lat, lon: hit.lon, name: hit.display_name };
}

module.exports = {
  fetchJson,
  nekosAction,
  waifuAction,
  truthDare,
  giphySearch,
  translateText,
  splitText,
  translateChunk,
  ipLookup,
  urbanDef,
  githubRepo,
  geocode,
};
