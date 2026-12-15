import { localDate } from "./time.mjs";
import { normaliseForMatch } from "./normalize.mjs";

function tokens(value) {
  return new Set(normaliseForMatch(value).split(" ").filter(Boolean));
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const value of a) if (b.has(value)) shared++;
  return shared / (a.size + b.size - shared);
}

function venueCompatible(a, b) {
  const va = tokens(a.venue || a.area || "");
  const vb = tokens(b.venue || b.area || "");
  if (!va.size || !vb.size) return true;
  return jaccard(va, vb) >= 0.34 || [...va].some((token) => vb.has(token));
}

function likelySameEvent(a, b) {
  if (a.source === b.source && a.id === b.id) return true;
  if (localDate(a.start) !== localDate(b.start)) return false;
  const ta = tokens(a.name);
  const tb = tokens(b.name);
  const titleSim = jaccard(ta, tb);
  if (titleSim < 0.68) return false;
  if (!venueCompatible(a, b)) return false;
  const bothTimed = !a.allDay && !a.dateOnly && !b.allDay && !b.dateOnly;
  if (bothTimed && Math.abs(a.start - b.start) > 45 * 60) return false;
  return true;
}

function mergeInto(target, incoming) {
  const tags = new Set([...(target.tags || []), ...(incoming.tags || [])]);
  target.tags = [...tags].slice(0, 14);
  if (!target.url && incoming.url) target.url = incoming.url;
  if (!target.image && incoming.image) target.image = incoming.image;
  if ((!target.venue || target.venue === "Richmond") && incoming.venue) target.venue = incoming.venue;
  if ((!target.address || target.address === "") && incoming.address) target.address = incoming.address;
  if ((!target.description || target.description.length < 30) && incoming.description) target.description = incoming.description;
  if (target.area === "Richmond" && incoming.area !== "Richmond") target.area = incoming.area;
  target.sources = [...new Set([...(target.sources || []), target.source, incoming.source].filter(Boolean))];
  target.duplicateCount = (target.duplicateCount || 0) + 1;
}

/**
 * Merge duplicate events across sources. Highest sourcePriority wins, then earliest start.
 * Baseline curated events have priority 100, so live duplicates enrich rather than replace them.
 */
export function dedupeEvents(events) {
  const sorted = [...events].filter(Boolean).sort((a, b) => {
    const priority = (b.sourcePriority || 0) - (a.sourcePriority || 0);
    return priority || a.start - b.start || String(a.id).localeCompare(String(b.id));
  });
  const groups = [];
  for (const event of sorted) {
    const existing = groups.find((candidate) => likelySameEvent(candidate, event));
    if (existing) mergeInto(existing, event);
    else groups.push({ ...event, sources: event.sources || [event.source].filter(Boolean) });
  }
  return groups.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name));
}
