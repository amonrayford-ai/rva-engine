/** Minimal RFC 5545 VEVENT parser for LibCal / venue ICS calendars. */
import { parseWhen } from "./time.mjs";

function unfold(text) {
  return String(text).replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function unescapeText(value) {
  return String(value || "")
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

function parseLine(line) {
  const colon = line.indexOf(":");
  if (colon < 0) return null;
  const left = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const [name, ...params] = left.split(";");
  const parsedParams = {};
  for (const param of params) {
    const eq = param.indexOf("=");
    if (eq > 0) parsedParams[param.slice(0, eq).toUpperCase()] = param.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params: parsedParams, value };
}

function parseIcsDate(value, params = {}) {
  const raw = String(value || "").trim();
  if (params.VALUE === "DATE" || /^\d{8}$/.test(raw)) {
    const m = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
    if (!m) return null;
    const when = parseWhen(`${m[1]}-${m[2]}-${m[3]}`);
    return when ? { ...when, dateOnly: true, allDay: true } : null;
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(raw);
  if (!m) return parseWhen(raw);
  if (m[7] === "Z") {
    const epoch = Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000);
    return { epoch, dateOnly: false, allDay: false };
  }
  // Floating local dates are treated as America/New_York wall time.
  const when = parseWhen(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`);
  return when ? { ...when, dateOnly: false, allDay: false } : null;
}

export function parseIcs(text, { url, venueFallback = "", source = "ics" } = {}) {
  const unfolded = unfold(text);
  const blocks = [...unfolded.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/g)];
  const events = [];
  for (const block of blocks) {
    const props = {};
    let summary = "";
    let description = "";
    let location = "";
    let categories = "";
    let uid = "";
    let eventUrl = "";
    for (const rawLine of block[1].split("\n")) {
      const line = parseLine(rawLine.trimEnd());
      if (!line) continue;
      if (line.name === "SUMMARY") summary = unescapeText(line.value);
      else if (line.name === "DESCRIPTION") description = unescapeText(line.value);
      else if (line.name === "LOCATION") location = unescapeText(line.value);
      else if (line.name === "CATEGORIES") categories = unescapeText(line.value);
      else if (line.name === "UID") uid = line.value;
      else if (line.name === "URL") eventUrl = line.value;
      else if (line.name === "DTSTART" || line.name === "DTEND") props[line.name] = parseIcsDate(line.value, line.params);
    }
    if (!summary || !props.DTSTART) continue;
    const start = props.DTSTART.epoch;
    const end = props.DTEND?.epoch ?? start + 3600;
    events.push({
      id: uid || null,
      title: summary,
      description,
      start,
      end,
      dateOnly: Boolean(props.DTSTART.dateOnly),
      allDay: Boolean(props.DTSTART.allDay),
      venue: location || venueFallback,
      address: location || "",
      url: eventUrl || url,
      categories: categories ? categories.split(",").map((x) => x.trim()).filter(Boolean) : [],
      source,
    });
  }
  return events;
}
