const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");

const copyFile = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};

const copyDir = (from, to) => {
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
};

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const file of ["app.js", "style.css", "portfolio.config.json", "portfolio-data.json"]) {
  const source = path.join(ROOT, file);
  if (fs.existsSync(source)) {
    copyFile(source, path.join(DIST, file));
  }
}

copyDir(path.join(ROOT, "assets"), path.join(DIST, "assets"));

const videoDir = path.join(ROOT, "assets", "videos");
if (fs.existsSync(videoDir)) {
  copyDir(videoDir, path.join(DIST, "assets", "videos"));
}

const escapeAttr = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Absolute site URL for og:image. Social crawlers need a full URL.
// SITE_URL wins, then portfolio.config.json "siteUrl", then Vercel's production domain.
const siteUrl = () => {
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(path.join(ROOT, "portfolio.config.json"), "utf8"));
  } catch {}
  const raw = process.env.SITE_URL || config.siteUrl || process.env.VERCEL_PROJECT_PRODUCTION_URL || "";
  if (!raw) return "";
  return (/^https?:\/\//.test(raw) ? raw : `https://${raw}`).replace(/\/+$/, "") + "/";
};

async function buildHtml() {
  let html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

  try {
    const { renderOgCard, renderFavicons, WIDTH, HEIGHT } = await import("./og-card/render.mjs");
    const { png, data, avatarSrc, stats } = await renderOgCard();
    fs.writeFileSync(path.join(DIST, "og.png"), png);

    // Favicon = current X profile picture (falls back to the files in assets/).
    const icons = await renderFavicons(avatarSrc);
    if (icons) {
      fs.writeFileSync(path.join(DIST, "assets", "favicon.png"), icons.favicon);
      fs.writeFileSync(path.join(DIST, "assets", "apple-touch-icon.png"), icons.appleTouchIcon);
      // Browsers cache favicons hard; bust it when the picture changes.
      const iconVersion = require("crypto").createHash("sha1").update(icons.favicon).digest("hex").slice(0, 8);
      html = html.replace('href="assets/favicon.png"', `href="assets/favicon.png?v=${iconVersion}"`);
    }


    const version = require("crypto").createHash("sha1").update(png).digest("hex").slice(0, 8);
    const base = siteUrl();
    const image = `${base}og.png?v=${version}`;
    const title = data.handle ? `${data.name} (@${data.handle})` : data.name;
    const description = data.bio.join(" · ");

    const tags = [
      `<meta name="description" content="${escapeAttr(description)}">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:title" content="${escapeAttr(title)}">`,
      `<meta property="og:description" content="${escapeAttr(description)}">`,
      base ? `<meta property="og:url" content="${escapeAttr(base)}">` : "",
      `<meta property="og:image" content="${escapeAttr(image)}">`,
      `<meta property="og:image:width" content="${WIDTH}">`,
      `<meta property="og:image:height" content="${HEIGHT}">`,
      `<meta property="og:image:alt" content="${escapeAttr(`${title}: ${description}`)}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
      data.handle ? `<meta name="twitter:creator" content="@${escapeAttr(data.handle)}">` : "",
      `<meta name="twitter:title" content="${escapeAttr(title)}">`,
      `<meta name="twitter:description" content="${escapeAttr(description)}">`,
      `<meta name="twitter:image" content="${escapeAttr(image)}">`,
      icons ? `<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">` : "",
    ].filter(Boolean);

    html = html
      .replace(/<title>[^<]*<\/title>/, `<title>${escapeAttr(data.handle ? `@${data.handle} — Portfolio` : "Portfolio")}</title>`)
      .replace("<!-- og:meta (filled in by scripts/build-vercel.js) -->", tags.join("\n  "));

    console.log(`Link preview card: dist/og.png (avatar ${stats.avatar ? "yes" : "no"}, ${stats.thumbs} posts, favicon ${icons ? "from profile picture" : "fallback"})${base ? "" : ", no site URL so og:image is relative"}`);
  } catch (error) {
    console.warn(`Skipped the link preview card: ${error.message}`);
  }

  fs.writeFileSync(path.join(DIST, "index.html"), html);
  console.log("Built static site in dist/");
}

buildHtml().catch((error) => {
  console.error(error);
  process.exit(1);
});
