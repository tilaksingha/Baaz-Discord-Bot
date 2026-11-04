// Baaz ™ — local static map renderer (no API key required).
// Stitches OpenStreetMap tiles onto an 800×600 canvas and drops a teardrop
// marker at the center. Styles map to different public tile providers.
//
// Why: the previous MapQuest static-map URL failed silently (dead/quota-limited
// demo key) — Discord never rendered the image. This renderer depends only on
// tile servers (same OSM infra as the existing geocoder) and degrades to a
// text-only fallback embed if tiles are unreachable.

const { createCanvas, loadImage } = require("canvas");
const axios = require("axios");

const TILE = 256;
const WIDTH = 800;
const HEIGHT = 600;

const ATTRIBUTION = "© OpenStreetMap contributors";

const TILE_PROVIDERS = {
  map: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  topographic: (z, x, y) => `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
  cyclosm: (z, x, y) => `https://a.tile-cyclosm.openstreetmap.fr/cyclosm/${z}/${x}/${y}.png`,
};

const STYLE_LABELS = {
  map: "Standard",
  topographic: "Topographic",
  cyclosm: "Cyclosm",
};

const STYLE_KEYS = Object.keys(TILE_PROVIDERS);

function lonToTileX(lon, zoom) {
  const n = Math.pow(2, zoom);
  return Math.floor(((Number(lon) + 180) / 360) * n);
}

function latToTileY(lat, zoom) {
  const n = Math.pow(2, zoom);
  const rad = (Number(lat) * Math.PI) / 180;
  const v = (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
  return Math.floor(v * n);
}

// Fractional (pixel) position of a coordinate inside the zoom level's grid.
function pixelCoord(lon, lat, zoom) {
  const x = ((Number(lon) + 180) / 360) * TILE * Math.pow(2, zoom);
  const rad = (Number(lat) * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * TILE * Math.pow(2, zoom);
  return { x, y };
}

function gridBounds(centerPx) {
  const left = centerPx.x - WIDTH / 2;
  const top = centerPx.y - HEIGHT / 2;
  return { left, top, right: left + WIDTH, bottom: top + HEIGHT };
}

async function fetchTile(provider, z, x, y) {
  const url = TILE_PROVIDERS[provider] ? TILE_PROVIDERS[provider](z, x, y) : TILE_PROVIDERS.map(z, x, y);
  try {
    const res = await axios.get(url, {
      responseType: "arraybuffer",
      timeout: 8000,
      headers: { "User-Agent": "BaazBot/2.0 (+https://dsc.gg/rafff)" },
      validateStatus: () => true,
    });
    if (res.status >= 200 && res.status < 300 && res.data?.length > 100) return res.data;
    return null;
  } catch {
    return null;
  }
}

// Draw a teardrop pin: tip at (cx, tipY), body above.
function drawMarker(ctx, cx, tipY) {
  ctx.save();
  ctx.translate(cx, tipY);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-15, -13, -15, -32, 0, -32);
  ctx.bezierCurveTo(15, -32, 15, -13, 0, 0);
  ctx.closePath();
  ctx.fillStyle = "#ed4245";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -20, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
}

function drawAttribution(ctx) {
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.72)";
  ctx.fillRect(0, HEIGHT - 22, WIDTH, 22);
  ctx.fillStyle = "#ffffff";
  ctx.font = "11px sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText(ATTRIBUTION, 6, HEIGHT - 11);
  ctx.restore();
}

// Render the static map. Returns { buffer, fileName, width, height, style } or null on total failure.
async function renderStaticMap({ lat, lon, zoom, style }) {
  const z = Math.min(18, Math.max(1, Math.round(Number(zoom) || 13)));
  const provider = STYLE_KEYS.includes(style) ? style : "map";
  const center = pixelCoord(lon, lat, z);
  const bounds = gridBounds(center);

  const n = Math.pow(2, z);
  const x0 = Math.floor(bounds.left / TILE);
  const x1 = Math.floor(bounds.right / TILE);
  const y0 = Math.floor(bounds.top / TILE);
  const y1 = Math.floor(bounds.bottom / TILE);

  const jobs = [];
  for (let ty = y0; ty <= y1; ty++) {
    if (ty < 0 || ty >= n) continue; // skip poles
    for (let tx = x0; tx <= x1; tx++) {
      const wrapped = ((tx % n) + n) % n; // dateline wrap
      jobs.push({ tx: wrapped, ty, drawX: tx * TILE - bounds.left, drawY: ty * TILE - bounds.top });
    }
  }

  const tiles = await Promise.allSettled(jobs.map((j) => fetchTile(provider, z, j.tx, j.ty)));
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0d1117";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  let drew = 0;
  for (let i = 0; i < jobs.length; i++) {
    const buf = tiles[i]?.status === "fulfilled" ? tiles[i].value : null;
    if (!buf) continue;
    try {
      const img = await loadImage(buf);
      ctx.drawImage(img, jobs[i].drawX, jobs[i].drawY, TILE, TILE);
      drew++;
    } catch { /* skip corrupt tile */ }
  }
  if (drew === 0) return null; // every tile failed — caller falls back to links-only embed

  drawAttribution(ctx);
  drawMarker(ctx, WIDTH / 2, HEIGHT / 2 + 4);

  return { buffer: canvas.toBuffer("image/png"), fileName: "map.png", width: WIDTH, height: HEIGHT, style: provider };
}

module.exports = {
  TILE_PROVIDERS,
  STYLE_KEYS,
  STYLE_LABELS,
  lonToTileX,
  latToTileY,
  pixelCoord,
  gridBounds,
  renderStaticMap,
  ATTRIBUTION,
};
