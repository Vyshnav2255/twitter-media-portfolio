// Link preview card (Open Graph / Twitter card), 1200×630.
//
// Rendered at build time from portfolio-data.json, so the name, handle,
// profile picture and the three newest posts always follow the last sync.
// Images come from pbs.twimg.com; anything that fails to download is skipped,
// and the avatar falls back to an initial.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..", "..");

export const WIDTH = 1200;
export const HEIGHT = 630;
const THUMBS = 3;
const FETCH_TIMEOUT_MS = 8000;

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
  } catch {
    return fallback;
  }
};

// "˗ˏˋ vyshnav ˊˎ˗" -> "vyshnav": keep letters, numbers and plain punctuation.
const cleanName = (name) =>
  String(name || "")
    .replace(/[\p{Lm}\p{Sk}]/gu, "")
    .replace(/[^\p{L}\p{N}\s.'’&-]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

// First line of the X bio, split on ✦ / · / | into short parts.
const bioParts = (bio) =>
  String(bio || "")
    .split("\n")[0]
    .replace(/https?:\/\/\S+/g, "")
    .split(/[✦·•|]/)
    .map((part) => part.replace(/[^\p{L}\p{N}\s.,'’@&/+-]/gu, "").trim())
    .filter(Boolean)
    .slice(0, 4);

const withSize = (url, name) => {
  const u = new URL(url);
  u.searchParams.set("format", "jpg");
  u.searchParams.set("name", name);
  return u.toString();
};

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

export function readCardData() {
  const data = readJson("portfolio-data.json", { profile: {}, posts: [] });
  const config = readJson("portfolio.config.json", {});
  // Same hide rules as the site: whole posts (hiddenIds) or single media items
  // (hiddenMediaIds, "<postId>-<index>").
  const hiddenPosts = new Set(config.hiddenIds || []);
  const hiddenMedia = new Set(config.hiddenMediaIds || []);
  const profile = data.profile || {};
  const handle = profile.handle || config.handle || "";

  const media = [];
  for (const post of data.posts || []) {
    if (hiddenPosts.has(post.id)) continue;
    (post.images || []).forEach((item, index) => {
      if (item?.url && !hiddenMedia.has(`${post.id}-${index}`)) media.push(item.url);
    });
  }

  return {
    name: cleanName(profile.name) || handle,
    handle,
    bio: bioParts(profile.bio),
    avatar: profile.avatar || "",
    media,
  };
}

// --- Layout (satori element tree, no JSX) ---

const h = (type, style = {}, ...children) => ({
  type,
  props: { style: { display: "flex", ...style }, children: children.flat().filter((c) => c != null && c !== false) },
});
const img = (src, style) => ({ type: "img", props: { src, style: { objectFit: "cover", ...style } } });

function avatar(src, name, size) {
  const style = { width: size, height: size, borderRadius: size, border: "1.5px solid rgba(255,255,255,.14)" };
  if (src) return img(src, style);
  return h(
    "div",
    { ...style, background: "#1c1c20", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,.75)", fontSize: size * 0.42, fontWeight: 500 },
    (name[0] || "?").toUpperCase(),
  );
}

// Centred identity on top, the three newest posts rising from the bottom edge
// and fading into the background.
function card({ name, handle, avatarSrc, thumbs }) {
  const tileW = 300;
  const gap = 20;
  const visible = 210; // how much of each tile shows above the bottom edge
  const tiles = thumbs.slice(0, 3);
  const rowW = tiles.length * tileW + Math.max(0, tiles.length - 1) * gap;

  return h(
    "div",
    { width: WIDTH, height: HEIGHT, background: "#0a0a0a", fontFamily: "Akt", color: "#fff", flexDirection: "column", alignItems: "center", position: "relative" },
    h(
      "div",
      { flexDirection: "column", alignItems: "center", marginTop: tiles.length ? 72 : 170 },
      avatar(avatarSrc, name, 104),
      h("div", { fontSize: 64, fontWeight: 500, letterSpacing: -1.6, marginTop: 26, lineHeight: 1.1 }, name),
      handle ? h("div", { fontFamily: "Mono", fontSize: 22, color: "rgba(255,255,255,.45)", marginTop: 10 }, `@${handle}`) : null,
    ),
    tiles.length
      ? h(
          "div",
          { position: "absolute", left: (WIDTH - rowW) / 2, top: HEIGHT - visible, gap },
          ...tiles.map((src) =>
            h(
              "div",
              { width: tileW, height: visible + 24, borderRadius: 16, overflow: "hidden", border: "1px solid rgba(255,255,255,.1)" },
              img(src, { width: tileW, height: visible + 24, objectPosition: "top" }),
            ),
          ),
        )
      : null,
    tiles.length
      ? h("div", { position: "absolute", left: 0, top: HEIGHT - visible, width: WIDTH, height: visible, background: "linear-gradient(180deg,rgba(10,10,10,0) 0%,rgba(10,10,10,0) 30%,rgba(10,10,10,.82) 100%)" })
      : null,
  );
}

// Renders the card and returns { png, data }. Throws if satori/resvg are missing.
export async function renderOgCard() {
  const [{ default: satori }, { Resvg }] = await Promise.all([import("satori"), import("@resvg/resvg-js")]);
  const data = readCardData();

  const avatarSrc = data.avatar ? await fetchDataUri(data.avatar.replace(/_normal\./, "_400x400.")) : null;

  // Try a few extra posts so a failed download doesn't leave a gap.
  const candidates = data.media.slice(0, THUMBS * 2).map((url) => withSize(url, "small"));
  const fetched = await Promise.all(candidates.map(fetchDataUri));
  const thumbs = fetched.filter(Boolean).slice(0, THUMBS);

  const font = (file) => fs.readFileSync(path.join(HERE, "fonts", file));
  const svg = await satori(card({ ...data, avatarSrc, thumbs }), {
    width: WIDTH,
    height: HEIGHT,
    fonts: [
      { name: "Akt", data: font("Akt-400.ttf"), weight: 400 },
      { name: "Akt", data: font("Akt-500.ttf"), weight: 500 },
      { name: "Mono", data: font("GeistMono-500.ttf"), weight: 500 },
    ],
  });
  const png = new Resvg(svg, { fitTo: { mode: "width", value: WIDTH } }).render().asPng();
  return { png, data, avatarSrc, stats: { avatar: Boolean(avatarSrc), thumbs: thumbs.length } };
}

// Profile picture as icons: a round favicon and a square Apple touch icon
// (iOS rounds it itself). Returns null without an avatar.
export async function renderFavicons(avatarSrc) {
  if (!avatarSrc) return null;
  const { Resvg } = await import("@resvg/resvg-js");
  const draw = (size, round) => {
    const clip = round ? `<clipPath id="c"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}"/></clipPath>` : "";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}">${clip}<image ${round ? 'clip-path="url(#c)"' : ""} width="${size}" height="${size}" preserveAspectRatio="xMidYMid slice" xlink:href="${avatarSrc}"/></svg>`;
    return new Resvg(svg).render().asPng();
  };
  return { favicon: draw(64, true), appleTouchIcon: draw(180, false) };
}
