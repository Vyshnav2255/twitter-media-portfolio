// Favicon from the X profile picture in portfolio-data.json.
//
// Made at build time, so it follows the last sync for whoever uses this repo.
// Returns null when there is no avatar or it can't be downloaded; the build
// then keeps assets/favicon.png.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const FETCH_TIMEOUT_MS = 8000;

function readAvatarUrl() {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(ROOT, "portfolio-data.json"), "utf8"));
    const url = data?.profile?.avatar || "";
    return url.replace(/_normal\./, "_400x400.");
  } catch {
    return "";
  }
}

async function fetchDataUri(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "image/jpeg").split(";")[0];
    if (!/^image\/(jpeg|png)$/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// A round favicon and a square Apple touch icon (iOS rounds it itself).
export async function renderFavicons() {
  const url = readAvatarUrl();
  if (!url) return null;
  const avatarSrc = await fetchDataUri(url);
  if (!avatarSrc) return null;

  const { Resvg } = await import("@resvg/resvg-js");
  const draw = (size, round) => {
    const clip = round ? `<clipPath id="c"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></clipPath>` : "";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}">${clip}<image ${round ? 'clip-path="url(#c)"' : ""} width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" xlink:href="${avatarSrc}"/></svg>`;
    return new Resvg(svg).render().asPng();
  };
  return { favicon: draw(64, true), appleTouchIcon: draw(180, false) };
}
