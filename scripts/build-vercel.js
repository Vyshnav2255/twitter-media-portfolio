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

async function buildHtml() {
  let html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

  // Favicon = the X profile picture from the last sync (falls back to assets/favicon.png).
  try {
    const { renderFavicons } = await import("./favicon.mjs");
    const icons = await renderFavicons();
    if (icons) {
      fs.writeFileSync(path.join(DIST, "assets", "favicon.png"), icons.favicon);
      fs.writeFileSync(path.join(DIST, "assets", "apple-touch-icon.png"), icons.appleTouchIcon);
      // Browsers cache favicons hard; bust it when the picture changes.
      const version = require("crypto").createHash("sha1").update(icons.favicon).digest("hex").slice(0, 8);
      html = html
        .replace('href="assets/favicon.png"', `href="assets/favicon.png?v=${version}"`)
        .replace("<!-- icons (filled in by scripts/build-vercel.js) -->", '<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">');
      console.log("Favicon: from your X profile picture");
    } else {
      console.log("Favicon: kept assets/favicon.png (no profile picture)");
    }
  } catch (error) {
    console.warn(`Favicon: kept assets/favicon.png (${error.message})`);
  }

  html = html.replace(/[ \t]*<!-- icons \(filled in by scripts\/build-vercel\.js\) -->\r?\n/, "");
  fs.writeFileSync(path.join(DIST, "index.html"), html);
  console.log("Built static site in dist/");
}

buildHtml().catch((error) => {
  console.error(error);
  process.exit(1);
});
