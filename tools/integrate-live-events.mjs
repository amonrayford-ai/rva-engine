#!/usr/bin/env node
/**
 * One-time / reproducible patcher for the built RVA app:
 *  - embeds the curated inline event snapshot as fallback
 *  - uses window.RVA_LIVE_DATA (events.js) when present
 *  - loads events.js + events-live.js
 *  - recomputes CSP inline-script hashes
 *  - refreshes sw.js asset hashes/version
 *
 * Run from the repo root: node tools/integrate-live-events.mjs
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const REPO = process.cwd();
const appPath = resolve(REPO, "app.html");
const swPath = resolve(REPO, "sw.js");

function sha256(text, encoding = "base64") {
  return createHash("sha256").update(text, "utf8").digest(encoding);
}

let html = await readFile(appPath, "utf8");

// 1) Keep the inline snapshot as a named fallback (idempotent).
if (html.includes("const RVA_LIVE_DATA = ")) {
  html = html.replace("const RVA_LIVE_DATA = ", "const RVA_LIVE_DATA_FALLBACK = ");
}
// 2) Prefer the live data loaded by events.js; fall back to the embedded snapshot.
const oldLiveLine = /const LIVE_EVENTS = \(typeof RVA_LIVE_DATA !== 'undefined' && Array\.isArray\(RVA_LIVE_DATA\.events\)\) \? RVA_LIVE_DATA\.events : \[\];/;
const newLiveLine = `const RVA_LIVE_FEED = (typeof window !== 'undefined' && window.RVA_LIVE_DATA && Array.isArray(window.RVA_LIVE_DATA.events)) ? window.RVA_LIVE_DATA : RVA_LIVE_DATA_FALLBACK;
const LIVE_EVENTS = (typeof RVA_LIVE_FEED !== 'undefined' && Array.isArray(RVA_LIVE_FEED.events)) ? RVA_LIVE_FEED.events : [];`;
if (oldLiveLine.test(html)) html = html.replace(oldLiveLine, newLiveLine);

// 3) Load the live feed and the refresh checker before the boot loader.
if (!html.includes('<script src="events.js"></script>')) {
  const marker = '<script>window.RVA_VERSION=';
  const idx = html.lastIndexOf(marker);
  if (idx < 0) throw new Error("Could not find the RVA boot script marker");
  html = html.slice(0, idx) + '<script src="events.js"></script>\n<script src="events-live.js" defer></script>\n' + html.slice(idx);
}
html = html.replace(/window\.RVA_VERSION="[^"]*";window\.RVA_BUILD="[^"]*";/, 'window.RVA_VERSION="2.1.2-live";window.RVA_BUILD="2321live";');

// 4) Recompute inline-script CSP hashes (all inline scripts, including text/rva templates and boot scripts).
const cspMatch = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
if (!cspMatch) throw new Error("Missing CSP meta tag");
const hashes = [];
for (const match of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)) {
  hashes.push(`'sha256-${sha256(match[2], "base64")}'`);
}
const uniqueHashes = [...new Set(hashes)];
const csp = cspMatch[1].replace(/script-src 'self' https:\/\/cdn\.jsdelivr\.net(?: 'sha256-[^']+')*/, `script-src 'self' https://cdn.jsdelivr.net ${uniqueHashes.join(" ")}`);
html = html.slice(0, cspMatch.index) + `<meta http-equiv="Content-Security-Policy" content="${csp}">` + html.slice(cspMatch.index + cspMatch[0].length);
await writeFile(appPath, html, "utf8");

// 5) Refresh service-worker asset hashes/version so the modified app is precached and old caches retire.
let sw = await readFile(swPath, "utf8");
const fileMap = new Map();
for (const match of sw.matchAll(/\{\s*"u":\s*"([^"]+)",\s*"h":\s*"([0-9a-f]+)"\s*\}/g)) fileMap.set(match[1], match[2]);
for (const url of fileMap.keys()) {
  if (url === "./") continue;
  try {
    const buf = await readFile(resolve(REPO, url));
    fileMap.set(url, createHash("sha256").update(buf).digest("hex").slice(0, 12));
  } catch { /* file not present; leave its hash */ }
}
sw = sw.replace(/\{\s*"u":\s*"([^"]+)",\s*"h":\s*"[0-9a-f]+"\s*\}/g, (_, url) => `{\n  "u": ${JSON.stringify(url)},\n  "h": ${JSON.stringify(fileMap.get(url))}\n }`);
const appHash = fileMap.get("app.html") || "2321live";
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '2.1.2-live-${appHash}';`);
await writeFile(swPath, sw, "utf8");

console.log(`patched app.html + sw.js · app hash ${appHash} · CSP hashes ${uniqueHashes.length}`);
