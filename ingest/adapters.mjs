import { fetchText, mapLimit } from "./lib/fetch.mjs";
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
    id: "valentine",
    name: "The Valentine",
    type: "jsonld",
    url: "https://thevalentine.org/events/",
    priority: 72,
    enabled: true,
  },
  {
    id: "lewisginter",
    name: "Lewis Ginter Botanical Garden",
    type: "tribe",
    url: "https://www.lewisginter.org/wp-json/tribe/events/v1/events",
    venue: "Lewis Ginter Botanical Garden",
    address: "1800 Lakeside Ave, Richmond, VA 23228",
    priority: 72,
    enabled: true,
  },
  {
    id: "acwm",
    name: "American Civil War Museum",
    type: "tribe",
    url: "https://acwm.org/wp-json/tribe/events/v1/events",
    venue: "American Civil War Museum",
    address: "500 Tredegar St, Richmond, VA 23219",
    priority: 72,
    enabled: true,
  },
  {
    id: "maymont",
    name: "Maymont",
    type: "tribe",
    url: "https://maymont.org/wp-json/tribe/events/v1/events",
    venue: "Maymont",
    address: "1700 Hampton St, Richmond, VA 23220",
    priority: 72,
    enabled: true,
  },
  {
    id: "richmondsymphony",
    name: "Richmond Symphony",
    type: "tribe",
    url: "https://www.richmondsymphony.com/wp-json/tribe/events/v1/events",
    venue: "Richmond Symphony",
    priority: 72,
    enabled: true,
  },
  {
    id: "camel",
    name: "The Camel",
    type: "camel",
    url: "https://www.thecamel.org/shows",
    priority: 65,
    enabled: true,
  },
  {
    id: "kickers",
    name: "Richmond Kickers",
    type: "ics",
    url: "https://calendar.google.com/calendar/ical/c_16s8n6vbu8m5228149djmeg2og%40group.calendar.google.com/public/basic.ics",
    venue: "Richmond Kickers",
    priority: 65,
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
  {
    id: "broadberry",
    name: "The Broadberry / Richmond Music Hall",
    type: "firecrawl",
    url: "https://thebroadberry.com/events/",
    priority: 65,
    enabled: true,
    needsKey: "FIRECRAWL_API_KEY",
  },
  {
    id: "ticketmaster",
    name: "Ticketmaster Discovery API (Richmond 40-mile radius)",
    type: "ticketmaster",
    priority: 85,
    enabled: true,
    needsKey: "TICKETMASTER_API_KEY",
  },
  {
    id: "seatgeek",
    name: "SeatGeek API (Richmond 40-mile radius)",
    type: "seatgeek",
    priority: 80,
    enabled: true,
    needsKey: "SEATGEEK_CLIENT_ID",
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

function decodeEntities(value) {
  return String(value || "")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function utcFromTribe(value) {
  if (!value) return null;
  return parseWhen(`${String(value).replace(" ", "T")}Z`);
}

async function fetchTribe(source) {
  const raw = [];
  for (let page = 1; page <= 3; page++) {
    const payload = JSON.parse(await fetchText(`${source.url}?per_page=100&page=${page}`));
    const entries = Array.isArray(payload?.events) ? payload.events : [];
    if (!entries.length) break;
    for (const event of entries) {
      if (event.status && event.status !== "publish") continue;
      const start = utcFromTribe(event.utc_start_date || event.start_date);
      if (!start) continue;
      const end = utcFromTribe(event.utc_end_date || event.end_date) || start;
      const categoryNames = Array.isArray(event.categories) ? event.categories.map((cat) => cat?.name).filter(Boolean) : [];
      const cost = String(event.cost || "");
      const priceMatch = /\d+(?:\.\d+)?/.exec(cost);
      raw.push({
        title: decodeEntities(event.title || ""),
        description: decodeEntities(event.description || ""),
        start: start.epoch,
        end: end.epoch,
        dateOnly: Boolean(event.all_day && start.dateOnly),
        allDay: Boolean(event.all_day) || start.allDay,
        venue: event.venue?.venue || source.venue || "",
        address: event.venue?.address || source.address || "",
        url: event.url || source.url,
        image: event.image?.url || event.image?.sizes?.large?.url || "",
        categories: categoryNames,
        isFree: /free/i.test(cost) || Boolean(event.cost_details?.values?.some((value) => Number(value) === 0)),
        price: priceMatch ? Number(priceMatch[0]) : null,
        sourceHint: source.id,
      });
    }
    if (entries.length < 100) break;
  }
  return { source, raw };
}

async function fetchIcs(source) {
  const ics = await fetchText(source.url);
  const events = parseIcs(ics, { url: source.url, venueFallback: source.venue || source.name, source: source.id });
  const raw = events.map((event) => ({
    ...event,
    venue: event.venue || source.venue || source.name,
    address: event.address || source.address || "",
    url: event.url || source.url,
    sourceHint: source.id,
  }));
  return { source, raw };
}

async function fetchCamel(source) {
  const html = await fetchText(source.url);
  const blocks = html.split('<div role="listitem" class="ec-col-item w-dyn-item">').slice(1);
  const raw = [];
  for (const block of blocks) {
    const title = /<div class="title"><div>([\s\S]*?)<\/div>/.exec(block)?.[1];
    const startText = /<div class="start-date"><div>([\s\S]*?)<\/div>/.exec(block)?.[1];
    const endText = /<div class="end-date"><div>([\s\S]*?)<\/div>/.exec(block)?.[1];
    const href = /<a href="(\/shows\/[^"]+)"/.exec(block)?.[1];
    if (!title || !startText || !href) continue;
    const start = parseWhen(decodeEntities(startText).trim());
    if (!start) continue;
    const end = parseWhen(decodeEntities(endText || startText).trim()) || start;
    raw.push({
      title: decodeEntities(title),
      start: start.epoch,
      end: end.epoch,
      dateOnly: true,
      allDay: true,
      venue: "The Camel",
      address: "1621 W Broad St, Richmond, VA 23220",
      url: new URL(href, "https://www.thecamel.org").toString(),
      categories: ["Music"],
      sourceHint: source.id,
    });
  }
  // The listing has dates only. Detail pages publish the show time; fetch them (bounded concurrency) so we do not show "Time TBA" for known sets.
  await mapLimit(raw, 4, async (event) => {
    try {
      const detail = await fetchText(event.url);
      const match = /Show:<\/div>[\s\S]{0,350}?(\d{1,2}:\d{2}\s*[ap]m)/i.exec(detail);
      if (!match) return;
      const datePart = localDate(event.start);
      const timeText = match[1].trim().toLowerCase();
      const timeMatch = /^(\d{1,2}):(\d{2})\s*(am|pm)$/.exec(timeText);
      if (!timeMatch) return;
      let hour = Number(timeMatch[1]) % 12;
      if (timeMatch[3] === "pm") hour += 12;
      const when = parseWhen(`${datePart}T${String(hour).padStart(2, "0")}:${timeMatch[2]}:00`);
      if (!when) return;
      event.start = when.epoch;
      event.end = event.start + 2 * 3600;
      event.dateOnly = false;
      event.allDay = false;
    } catch { /* keep date-only listing */ }
  });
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

function combineLocalDateTime(localDateText, localTimeText) {
  if (!localDateText) return null;
  if (localTimeText) {
    const time = String(localTimeText).replace(/^(\d{1,2}):/, (_, h) => `${String(h).padStart(2, "0")}:`);
    return parseWhen(`${localDateText}T${time}`);
  }
  return parseWhen(localDateText);
}

async function fetchTicketmaster(source, now) {
  const key = process.env[source.needsKey];
  const raw = [];
  const start = new Date(now * 1000).toISOString().slice(0, 19) + "Z";
  const end = new Date((now + 60 * 86400) * 1000).toISOString().slice(0, 19) + "Z";
  for (let page = 0; page < 3; page++) {
    const params = new URLSearchParams({
      apikey: key,
      latlong: "37.5407,-77.4360",
      radius: "40",
      unit: "miles",
      size: "100",
      sort: "date,asc",
      startDateTime: start,
      endDateTime: end,
      page: String(page),
    });
    const payload = JSON.parse(await fetchText(`https://app.ticketmaster.com/discovery/v2/events.json?${params}`));
    const events = payload?._embedded?.events || [];
    if (!events.length) break;
    for (const event of events) {
      const dates = event.dates || {};
      const startInfo = dates.start?.dateTime
        ? parseWhen(dates.start.dateTime)
        : combineLocalDateTime(dates.start?.localDate, dates.start?.localTime);
      if (!startInfo) continue;
      const endInfo = dates.end?.dateTime
        ? parseWhen(dates.end.dateTime)
        : combineLocalDateTime(dates.end?.localDate, dates.end?.localTime);
      const venue = event._embedded?.venues?.[0] || {};
      const images = Array.isArray(event.images) ? event.images : [];
      const image = images.find((img) => img.ratio === "16_9" && img.width >= 640)?.url || images[0]?.url || "";
      const classifications = event.classifications || [];
      const categories = classifications.flatMap((c) => [c?.segment?.name, c?.genre?.name]).filter((name) => name && name !== "Undefined");
      const prices = (event.priceRanges || []).map((range) => Number(range.min)).filter(Number.isFinite);
      raw.push({
        title: event.name || "",
        description: event.info || event.pleaseNote || "",
        start: startInfo.epoch,
        end: (endInfo || startInfo).epoch,
        dateOnly: startInfo.dateOnly,
        allDay: false,
        venue: venue.name || "",
        address: [venue.address?.line1, venue.city?.name, venue.state?.stateCode].filter(Boolean).join(", "),
        url: event.url || "",
        image,
        categories,
        isFree: prices.some((price) => price === 0),
        price: prices.length ? Math.min(...prices) : null,
        sourceHint: source.id,
      });
    }
    if (events.length < 100) break;
  }
  return { source, raw };
}

async function fetchSeatGeek(source, now) {
  const clientId = process.env[source.needsKey];
  const raw = [];
  for (let page = 1; page <= 3; page++) {
    const params = new URLSearchParams({
      client_id: clientId,
      lat: "37.5407",
      lon: "-77.4360",
      range: "40mi",
      per_page: "100",
      page: String(page),
      "datetime_utc.gte": new Date(now * 1000).toISOString().slice(0, 19),
      "datetime_utc.lte": new Date((now + 60 * 86400) * 1000).toISOString().slice(0, 19),
    });
    const payload = JSON.parse(await fetchText(`https://api.seatgeek.com/2/events?${params}`));
    const events = Array.isArray(payload?.events) ? payload.events : [];
    if (!events.length) break;
    for (const event of events) {
      const startInfo = parseWhen(event.datetime_utc || event.datetime_local);
      if (!startInfo) continue;
      const venue = event.venue || {};
      raw.push({
        title: event.title || event.short_title || "",
        description: event.description || "",
        start: startInfo.epoch,
        end: startInfo.epoch + 7200,
        dateOnly: false,
        allDay: false,
        venue: venue.name || "",
        address: [venue.address, venue.extended_address, venue.city, venue.state].filter(Boolean).join(", "),
        url: event.url || "",
        image: event.performers?.[0]?.image || "",
        categories: [event.type, ...(event.performers || []).flatMap((p) => p.genres || []).map((g) => g.name)].filter(Boolean),
        isFree: false,
        price: null,
        sourceHint: source.id,
      });
    }
    if (events.length < 100) break;
  }
  return { source, raw };
}

export async function runSource(source) {
  const started = Date.now();
  try {
    if (source.needsKey && !process.env[source.needsKey]) {
      return { source, raw: [], skipped: `missing ${source.needsKey}`, durationMs: Date.now() - started };
    }
    let result;
    if (source.type === "jsonld") result = await fetchJsonLdSource(source);
    else if (source.type === "libcal-ics") result = await fetchLibCal(source);
    else if (source.type === "localist") result = await fetchLocalist(source);
    else if (source.type === "tribe") result = await fetchTribe(source);
    else if (source.type === "ics") result = await fetchIcs(source);
    else if (source.type === "camel") result = await fetchCamel(source);
    else if (source.type === "ticketmaster") result = await fetchTicketmaster(source, Math.floor(Date.now() / 1000));
    else if (source.type === "seatgeek") result = await fetchSeatGeek(source, Math.floor(Date.now() / 1000));
    else if (source.type === "firecrawl") result = await firecrawlExtract(source);
    else throw new Error(`Unknown source type ${source.type}`);
    return { ...result, durationMs: Date.now() - started };
  } catch (error) {
    return { source, raw: [], error: String(error?.message || error), durationMs: Date.now() - started };
  }
}
