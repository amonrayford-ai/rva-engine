/** Extract schema.org Event objects from HTML (regular JSON-LD + escaped RSC payloads). */

function collect(value, out) {
  if (!value) return;
  if (Array.isArray(value)) {
    for (const item of value) collect(item, out);
    return;
  }
  if (typeof value !== "object") return;
  const type = value["@type"];
  const types = Array.isArray(type) ? type : [type];
  if (types.includes("Event")) {
    out.push(value);
    return;
  }
  if (types.includes("ItemList")) {
    for (const entry of value.itemListElement || []) {
      if (entry?.item) collect(entry.item, out);
      else collect(entry, out);
    }
    return;
  }
  if (value["@graph"]) collect(value["@graph"], out);
  if (value.item) collect(value.item, out);
  for (const key of ["mainEntity", "hasPart", "subEvent"]) {
    if (value[key]) collect(value[key], out);
  }
}

function parseBlocks(html) {
  const events = [];
  const blocks = [...String(html).matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const block of blocks) {
    try {
      collect(JSON.parse(block[1]), events);
    } catch {
      /* ignore malformed JSON-LD blocks */
    }
  }
  return events;
}

/** Extract escaped ItemList JSON-LD embedded in Next.js/React flight data. */
function parseEscapedItemLists(html) {
  const events = [];
  const raw = String(html);
  const escapedMarker = '{\\"@context\\":\\"https://schema.org\\",\\"@type\\":\\"ItemList\\"';
  let from = 0;
  while (true) {
    const start = raw.indexOf(escapedMarker, from);
    if (start < 0) break;
    // React flight text chunks are JSON-string escaped once. Find the matching closing brace
    // (structural braces are not backslash-escaped), then decode the escaped string layer.
    let depth = 0;
    let end = -1;
    for (let i = start; i < raw.length; i++) {
      const ch = raw[i];
      const escaped = i > start && raw[i - 1] === "\\";
      if (escaped) continue;
      if (ch === "{") depth++;
      else if (ch === "}") {
        depth--;
        if (depth === 0) { end = i + 1; break; }
      }
    }
    if (end < 0) break;
    const chunk = raw.slice(start, end);
    try {
      const decoded = JSON.parse(`"${chunk}"`);
      collect(JSON.parse(decoded), events);
    } catch {
      /* keep scanning */
    }
    from = end;
  }
  return events;
}

export function extractJsonLdEvents(html) {
  const regular = parseBlocks(html);
  if (regular.length) return dedupeEvents(regular);
  return dedupeEvents(parseEscapedItemLists(html));
}

function dedupeEvents(events) {
  const seen = new Set();
  const out = [];
  for (const event of events) {
    const key = event.url || event["@id"] || `${event.name}|${event.startDate}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(event);
  }
  return out;
}

export function eventLocation(event) {
  const location = event.location;
  if (!location) return { venue: "", address: "", lat: null, lng: null };
  if (Array.isArray(location)) return eventLocation({ ...event, location: location[0] });
  if (typeof location === "string") return { venue: location, address: "", lat: null, lng: null };
  const address = location.address;
  const parts = [];
  if (typeof address === "string") parts.push(address);
  else if (address) {
    for (const key of ["streetAddress", "addressLocality", "addressRegion", "postalCode"]) {
      if (address[key]) parts.push(address[key]);
    }
  }
  const geo = location.geo;
  const lat = geo ? Number(geo.latitude ?? geo?.["@latitude"]) : null;
  const lng = geo ? Number(geo.longitude ?? geo?.["@longitude"]) : null;
  return {
    venue: location.name || "",
    address: parts.join(", "),
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
  };
}

export function eventUrl(event, baseUrl) {
  const raw = event.url || event["@id"] || "";
  if (!raw) return baseUrl;
  try { return new URL(raw, baseUrl).toString(); } catch { return baseUrl; }
}

export function eventImage(event) {
  const image = event.image;
  if (!image) return "";
  if (typeof image === "string") return image;
  if (Array.isArray(image)) return eventImage({ image: image[0] });
  if (image.url) return image.url;
  return "";
}

export function eventDescription(event) {
  return typeof event.description === "string" ? event.description.replace(/\s+/g, " ").trim() : "";
}
