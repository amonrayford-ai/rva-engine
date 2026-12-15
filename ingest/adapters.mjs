import { fetchText } from "./lib/fetch.mjs";
import { extractJsonLdEvents, eventLocation, eventUrl, eventImage, eventDescription } from "./lib/jsonld.mjs";
import { parseIcs } from "./lib/ics.mjs";
import { parseWhen, parseDateOnly, localDate } from "./lib/time.mjs";

export const RPL_BRANCHES = [
  { cid: "7469", name: "Main" },
  { cid: "7752", name: "Belmont" },
  { cid: "7340", name: "Broad Rock" },
  { cid: "7753", name: "East End" },
  { cid: "7750", name: "Ginter Park" },
  { cid: "7405", name: "Hull Street" },
  { cid: "7402", name: "North Avenue" },
  { cid: "7751", name: "West End" },
  { cid: "7403", name: "Westover Hills" },
];

export const SOURCES = [
  {
    id: "eventbrite",
    name: "Eventbrite Richmond",
    type: "jsonld",
    url: "https://www.eventbrite.com/d/va--richmond/events/",
    priority: 60,
    enabled: true,
  },
  {
    id: "eventbrite-henrico",
    name: "Eventbrite Henrico",
    type: "jsonld",
    url: "https://www.eventbrite.com/d/va--henrico/events/",
    priority: 60,
    enabled: true,
  },
  {
    id: "eventbrite-chesterfield",
    name: "Eventbrite Chesterfield",
    type: "jsonld",
    url: "https://www.eventbrite.com/d/va--chesterfield/events/",
    priority: 60,
    enabled: true,
  },
  {
    id: "rictoday",
    name: "RICtoday",
    type: "jsonld",
    url: "https://6amcity.com/va/richmond/events",
    priority: 55,
    enabled: true,
  },
  {
    id: "visitrichmond",
    name: "Visit Richmond",
    type: "jsonld",
    url: "https://www.visitrichmondva.com/events/",
    priority: 70,
    enabled: true,
  },
  {
    id: "vcu",
    name: "VCU Events Calendar (Localist)",
    type: "localist",
    url: "https://calendar.vcu.edu/api/2/events",
    priority: 70,
    enabled: true,
  },
  {
    id: "henrico",
    name: "Henrico County Events",
    type: "jsonld",
    url: "https://henrico.gov/calendar/category/events/",
    priority: 75,
    enabled: true,
  },
  {
    id: "rpl",
    name: "Richmond Public Library (LibCal)",
    type: "libcal-ics",
    priority: 80,
    enabled: true,
  },
  {
    id: "styleweekly",
    name: "Style Weekly",
    type: "firecrawl",
    url: "https://styleweekly.com/events/",
    priority: 45,
    enabled: true,
    needsKey: "FIRECRAWL_API_KEY",
  },
];

function normalizeLdEvent(ld, { sourceId, sourceName, priority, pageUrl }) {
  const startRaw = ld.startDate;
  const endRaw = ld.endDate || ld.startDate;
  if (!startRaw) return null;
  const start = parseWhen(startRaw);
  if (!start) return null;
  let end = parseWhen(endRaw, start) || start;
  // Schema.org/Eventbrite often use an exclusive date-only endDate for one-day events.
  if (start.dateOnly && end.dateOnly) {
    const s = parseDateOnly(startRaw);
    const e = parseDateOnly(typeof endRaw === "string" ? endRaw : "");
    if (s && e) {
      const days = Math.round((Date.UTC(e.year, e.month - 1, e.day) - Date.UTC(s.year, s.month - 1, s.day)) / 86400000);
      end = { epoch: days <= 1 ? s.endOfDay : e.endOfDay, dateOnly: true, allDay: true };
    } else {
      end = { epoch: start.epoch + 86400, dateOnly: true, allDay: true };
    }
  }
  const loc = eventLocation(ld);
  const rawCategories = Array.isArray(ld.keywords)
    ? ld.keywords
    : typeof ld.keywords === "string"
      ? ld.keywords.split(",")
      : [];
  const offers = Array.isArray(ld.offers) ? ld.offers : ld.offers ? [ld.offers] : [];
  const prices = offers.map((offer) => Number(offer?.price)).filter((value) => Number.isFinite(value));
  const isFree = ld.isAccessibleForFree === true || prices.some((price) => price === 0) || /\bfree\b/i.test(String(ld.name || ""));
  return {
    title: ld.name,
    description: eventDescription(ld),
    start: start.epoch,
    end: end.epoch,
    dateOnly: start.dateOnly,
    allDay: start.allDay,
    venue: loc.venue,
    address: loc.address,
    lat: loc.lat,
    lng: loc.lng,
    url: eventUrl(ld, pageUrl),
    image: eventImage(ld),
    categories: rawCategories,
    isFree,
    price: prices.length ? Math.min(...prices) : null,
  };
}

async function fetchJsonLdSource(source) {
  const html = await fetchText(source.url);
  const raw = extractJsonLdEvents(html).map((ld) => normalizeLdEvent(ld, {
    sourceId: source.id,
    sourceName: source.name,
    priority: source.priority,
    pageUrl: source.url,
  })).filter(Boolean);
  return { source, raw };
}

async function fetchLibCal(source) {
  const raw = [];
  for (const branch of RPL_BRANCHES) {
    const url = `https://rvalibrary.libcal.com/ical_subscribe.php?src=p&cid=${branch.cid}`;
    const ics = await fetchText(url);
    const events = parseIcs(ics, { url, venueFallback: `Richmond Public Library — ${branch.name}`, source: source.id });
    for (const event of events) {
      raw.push({
        ...event,
        title: event.title,
        venue: event.venue || `Richmond Public Library — ${branch.name}`,
        address: `Richmond Public Library — ${branch.name}, Richmond, VA`,
        url: event.url || url,
        sourceHint: source.id,
      });
    }
  }
  return { source, raw };
}

async function fetchLocalist(source) {
  const raw = [];
  for (let page = 1; page <= 5; page++) {
    const url = `${source.url}?days=60&limit=100&page=${page}`;
    const payload = JSON.parse(await fetchText(url));
    const entries = Array.isArray(payload?.events) ? payload.events : [];
    if (!entries.length) break;
    for (const entry of entries) {
      const event = entry?.event;
      if (!event) continue;
      const instances = Array.isArray(event.event_instances) ? event.event_instances : [];
      const venues = event.location_name || event.location || "VCU";
      for (const instanceWrap of instances) {
        const instance = instanceWrap?.event_instance;
        if (!instance?.start) continue;
        const start = parseWhen(instance.start);
        if (!start) continue;
        const end = parseWhen(instance.end, start) || start;
        raw.push({
          title: event.title,
          description: event.description_text || event.description || "",
          start: start.epoch,
          end: end.epoch,
          dateOnly: start.dateOnly,
          allDay: Boolean(instance.all_day) || start.allDay,
          allDay: Boolean(instance.all_day),
          venue: venues,
          address: event.address || "VCU, Richmond, VA",
          url: event.localist_url || event.url || source.url,
          image: event.photo_url || "",
          categories: Array.isArray(event.tags) ? event.tags.filter((tag) => !/^-\s/.test(tag)) : [],
          isFree: event.free === true || event.ticket_cost === "Free",
          sourceHint: source.id,
        });
      }
    }
    if (entries.length < 100) break;
  }
  return { source, raw };
}

async function firecrawlExtract(source) {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) return { source, raw: [], skipped: `missing ${source.needsKey || "FIRECRAWL_API_KEY"}` };
  const schema = {
    type: "object",
    properties: {
      events: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            start: { type: "string" },
            end: { type: "string" },
            venue: { type: "string" },
            address: { type: "string" },
            url: { type: "string" },
            description: { type: "string" },
          },
          required: ["title"],
        },
      },
    },
    required: ["events"],
  };
  const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      url: source.url,
      onlyMainContent: true,
      waitFor: 2500,
      formats: [{ type: "json", schema }],
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Firecrawl HTTP ${response.status}`);
  const payload = await response.json();
  const data = payload?.data?.json ?? payload?.data?.extract ?? payload?.json ?? payload?.data ?? {};
  const events = Array.isArray(data.events) ? data.events : [];
  const raw = [];
  for (const event of events) {
    const start = parseWhen(event.start);
    if (!start) continue;
    const end = parseWhen(event.end, start) || start;
    raw.push({
      ...event,
      start: start.epoch,
      end: end.epoch,
      dateOnly: start.dateOnly,
      allDay: start.allDay,
      sourceHint: source.id,
      url: event.url || source.url,
    });
  }
  return { source, raw };
}

export async function runSource(source) {
  const started = Date.now();
  try {
    let result;
    if (source.type === "jsonld") result = await fetchJsonLdSource(source);
    else if (source.type === "libcal-ics") result = await fetchLibCal(source);
    else if (source.type === "localist") result = await fetchLocalist(source);
    else if (source.type === "firecrawl") result = await firecrawlExtract(source);
    else throw new Error(`Unknown source type ${source.type}`);
    return { ...result, durationMs: Date.now() - started };
  } catch (error) {
    return { source, raw: [], error: String(error?.message || error), durationMs: Date.now() - started };
  }
}
