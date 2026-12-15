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
    id: "vmfa",
    name: "Virginia Museum of Fine Arts",
    type: "vmfa",
    url: "https://www.vmfa.museum/calendar/",
    priority: 74,
    enabled: true,
  },
  {
    id: "smv",
    name: "Science Museum of Virginia",
    type: "smv",
    url: "https://smv.org/events/",
    priority: 74,
    enabled: true,
  },
  {
    id: "varep",
    name: "Virginia Rep",
    type: "varep",
    url: "https://va-rep.org/calendar/",
    priority: 74,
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
  let html;
  try {
    html = await fetchText(source.url);
  } catch (error) {
    if (!process.env.FIRECRAWL_API_KEY) throw error;
    html = await firecrawlRawHtml(source.url);
  }
  let events = extractJsonLdEvents(html);
  // Eventbrite blocks some data-center IPs (e.g. GitHub Actions) with HTTP 405; Firecrawl's raw HTML still carries the JSON-LD.
  if (!events.length && process.env.FIRECRAWL_API_KEY && source.id.startsWith("eventbrite")) {
    html = await firecrawlRawHtml(source.url);
    events = extractJsonLdEvents(html);
  }
  const raw = events.map((ld) => normalizeLdEvent(ld, {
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

const MONTH_NUM = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function yearForMonthDay(month, day, now) {
  const currentYear = Number(localDate(now).slice(0, 4));
  let when = parseWhen(`${currentYear}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  if (!when) return null;
  if (when.epoch < now - 14 * 86400) {
    when = parseWhen(`${currentYear + 1}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  return when;
}

function parseClockRange(text, dateText) {
  const cleaned = String(text || "").toLowerCase()
    .replace(/\u2013|\u2014/g, "-")
    .replace(/a\.?m\.?/g, "am")
    .replace(/p\.?m\.?/g, "pm")
    .replace(/\s+/g, " ")
    .trim();
  const range = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*-\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(cleaned);
  let startTime = null;
  let endTime = null;
  let single = null;
  if (range) {
    const meridiem = range[6] || range[3] || "pm";
    const firstMeridiem = range[3] || meridiem;
    const to24 = (hour, mer, fallbackMer) => {
      let h = Number(hour);
      const m = mer || fallbackMer;
      if (h === 12) h = 0;
      if (m === "pm") h += 12;
      return h;
    };
    const startHour = to24(range[1], firstMeridiem, meridiem);
    const endHour = to24(range[4], meridiem, meridiem);
    startTime = `${String(startHour).padStart(2, "0")}:${range[2] || "00"}`;
    endTime = `${String(endHour).padStart(2, "0")}:${range[5] || "00"}`;
  } else {
    single = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)/.exec(cleaned);
    if (single) {
      const meridiem = single[3] || "pm";
      let h = Number(single[1]);
      if (h === 12) h = 0;
      if (meridiem === "pm") h += 12;
      startTime = `${String(h).padStart(2, "0")}:${single[2] || "00"}`;
    }
  }
  if (!startTime) return { allDay: true, start: null, end: null };
  const start = parseWhen(`${dateText}T${startTime}:00`);
  if (!start) return { allDay: true, start: null, end: null };
  let end = null;
  if (endTime) end = parseWhen(`${dateText}T${endTime}:00`);
  if (!end || end.epoch <= start.epoch) end = { epoch: start.epoch + 90 * 60 };
  return { allDay: false, start: start.epoch, end: end.epoch };
}

async function fetchVmfa(source, now) {
  const calendar = await fetchText(source.url, { headers: { "user-agent": BROWSER_UA } });
  const links = [...new Set([...calendar.matchAll(/href="(https:\/\/www\.vmfa\.museum\/events\/[^"#?]+)"/g)].map((match) => match[1]))];
  const raw = [];
  await mapLimit(links, 4, async (url) => {
    try {
      const page = await fetchText(url, { headers: { "user-agent": BROWSER_UA } });
      const title = decodeEntities(/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(page)?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || "");
      const field = (label) => {
        const match = new RegExp(`>${label}<\\/span>\\s*<span[^>]*>([\\s\\S]*?)<\\/span>`, "i").exec(page);
        return match ? decodeEntities(match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()) : "";
      };
      const days = field("Days");
      const times = field("Times");
      const location = field("Location");
      const cost = field("Cost");
      const description = decodeEntities(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i.exec(page)?.[1] || "").replace(/\s+/g, " ").trim();
      const image = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(page)?.[1] || "";
      if (!title) return;
      const datePattern = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s*([^A-Z]*?)(?=(?:January|February|March|April|May|June|July|August|September|October|November|December)|$)/gi;
      const instances = [];
      if (days && times && !/multiple dates/i.test(times)) {
        const m = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})/i.exec(days);
        if (m) instances.push({ month: m[1], day: m[2], clock: times });
      } else if (times) {
        for (const match of times.matchAll(datePattern)) {
          instances.push({ month: match[1], day: match[2], clock: match[3] || "" });
        }
      }
      if (!instances.length && days) {
        const m = /(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})/i.exec(days);
        if (m) instances.push({ month: m[1], day: m[2], clock: times || "" });
      }
      for (const instance of instances.slice(0, 8)) {
        const month = MONTH_NUM[instance.month.slice(0, 3).toLowerCase()];
        const day = Number(instance.day);
        const when = yearForMonthDay(month, day, now);
        if (!when) continue;
        const dateText = localDate(when.epoch);
        const clock = parseClockRange(instance.clock, dateText);
        const start = clock.allDay ? when.epoch : clock.start;
        const end = clock.allDay ? when.epoch + 2 * 3600 : clock.end;
        raw.push({
          title,
          description,
          start,
          end,
          dateOnly: false,
          allDay: clock.allDay,
          venue: location || "VMFA",
          address: "200 N Arthur Ashe Blvd, Richmond, VA 23220",
          url,
          image,
          categories: ["Arts"],
          isFree: /^free$|member free/i.test(cost),
          price: /free/i.test(cost) ? 0 : null,
          sourceHint: source.id,
        });
      }
    } catch { /* skip one failed event page */ }
  });
  return { source, raw };
}

async function fetchSmv(source, now) {
  const html = await fetchText(source.url);
  const slugs = [...new Set([...html.matchAll(/href="(\/explore\/things-to-do\/[a-z0-9-]+\/)"/gi)].map((match) => match[1]))];
  const raw = [];
  for (const slug of slugs) {
    const index = html.indexOf(`href="${slug}"`);
    if (index < 0) continue;
    const afterHtml = html.slice(index, index + 1800);
    const title = decodeEntities(/<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(afterHtml)?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || "");
    if (!title) continue;
    const beforeText = html.slice(Math.max(0, index - 1800), index).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const dates = [...beforeText.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\b/g)].slice(-2);
    if (!dates.length) continue;
    const times = [...afterHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").matchAll(/\b(\d{1,2}(?::\d{2})?\s*[–-]\s*\d{1,2}(?::\d{2})?\s*[ap]\.?m\.?|\d{1,2}:\d{2}\s*[ap]\.?m\.?)/gi)].map((match) => match[1]);
    const description = decodeEntities(/name=["']description["'][^>]+content=["']([^"']*)["']/i.exec(html)?.[1] || "");
    const firstDate = dates[0];
    const month = MONTH_NUM[firstDate[1].toLowerCase()];
    const day = Number(firstDate[2]);
    const when = yearForMonthDay(month, day, now);
    if (!when) continue;
    let eventEnd = null;
    if (dates.length > 1 && dates[1][2] !== firstDate[2]) {
      const endMonth = MONTH_NUM[dates[1][1].toLowerCase()];
      const endDay = Number(dates[1][2]);
      const endWhen = yearForMonthDay(endMonth, endDay, now + 40 * 86400);
      if (endWhen && endWhen.epoch > when.epoch) eventEnd = endWhen.epoch;
    }
    const dateText = localDate(when.epoch);
    const clock = parseClockRange(String(times[0] || ""), dateText);
    const start = clock.allDay ? when.epoch : clock.start;
    const end = eventEnd || (clock.allDay ? when.epoch + 2 * 3600 : clock.end);
    raw.push({
      title,
      description,
      start,
      end,
      dateOnly: false,
      allDay: clock.allDay,
      venue: "Science Museum of Virginia",
      address: "2500 W Broad St, Richmond, VA 23220",
      url: new URL(slug, "https://smv.org").toString(),
      categories: ["Arts"],
      isFree: /free/i.test(title) || /free/i.test(description),
      price: null,
      sourceHint: source.id,
    });
  }
  return { source, raw };
}

async function fetchVarep(source, now) {
  const first = await fetchText(source.url);
  const monthLinks = [...new Set([...first.matchAll(/href="(https:\/\/va-rep\.org\/calendar\/\?month=[^"#]+)"/g)].map((match) => match[1].replace(/&#038;|&amp;/g, "&")))];
  const pages = [first];
  const seen = new Set();
  for (const link of monthLinks) {
    if (seen.has(link)) continue;
    const match = /month=([A-Za-z]+)\+(\d{4})/.exec(link);
    if (!match) continue;
    const linkMonth = MONTH_NUM[match[1].slice(0, 3).toLowerCase()];
    const linkYear = Number(match[2]);
    const linkEpoch = parseWhen(`${linkYear}-${String(linkMonth).padStart(2, "0")}-01T12:00:00`);
    if (!linkEpoch || linkEpoch.epoch < now - 31 * 86400 || linkEpoch.epoch > now + 75 * 86400) continue;
    seen.add(link);
    try { pages.push(await fetchText(link)); } catch { /* skip month */ }
  }
  const raw = [];
  for (const html of pages) {
    const dayStart = /<div id='day-(\d+)' class='[^']*'/g;
    const matches = [...html.matchAll(dayStart)];
    for (let index = 0; index < matches.length; index++) {
      const dayEpoch = Number(matches[index][1]);
      const segment = html.slice(matches[index].index, matches[index + 1]?.index ?? html.length);
      const dateText = localDate(dayEpoch);
      const eventBlocks = segment.split(/<li class="event\b/).slice(1);
      for (const block of eventBlocks) {
        const title = decodeEntities(/<p class="event__title">([\s\S]*?)<\/p>/.exec(block)?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || "");
        if (!title) continue;
        const eventPath = /<a href="(https:\/\/va-rep\.org\/events\/[^"]+)"/.exec(block)?.[1] || source.url;
        const venue = decodeEntities(/<p class="venue__title">([\s\S]*?)<\/p>/.exec(block)?.[1]?.replace(/<[^>]+>/g, " ").trim() || "Virginia Rep");
        const address = decodeEntities(/<p class="venue__address">([\s\S]*?)<\/p>/.exec(block)?.[1]?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || "");
        const performanceLinks = [...block.matchAll(/<a class="buy-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
        for (const perf of performanceLinks) {
          const timeText = decodeEntities(perf[2].replace(/<[^>]+>/g, " ").trim());
          const clock = parseClockRange(timeText, dateText);
          if (clock.allDay) continue;
          raw.push({
            title,
            description: "",
            start: clock.start,
            end: clock.end,
            dateOnly: false,
            allDay: false,
            venue,
            address,
            url: perf[1] || eventPath,
            categories: ["Arts"],
            isFree: false,
            price: null,
            sourceHint: source.id,
          });
        }
      }
    }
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
  let payload = null;
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          url: source.url,
          onlyMainContent: true,
          waitFor: 2500,
          formats: [{ type: "json", schema }],
        }),
        signal: AbortSignal.timeout(120000),
      });
      if (!response.ok) throw new Error(`Firecrawl HTTP ${response.status}`);
      payload = await response.json();
      break;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  if (!payload) throw lastError || new Error("Firecrawl request failed");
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

async function firecrawlRawHtml(url) {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) throw new Error("missing FIRECRAWL_API_KEY");
  const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ url, formats: ["rawHtml"], onlyMainContent: false }),
    signal: AbortSignal.timeout(90000),
  });
  if (!response.ok) throw new Error(`Firecrawl rawHtml HTTP ${response.status}`);
  const payload = await response.json();
  const html = payload?.data?.rawHtml ?? payload?.data?.html ?? "";
  if (!html) throw new Error("Firecrawl rawHtml response was empty");
  return html;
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
    else if (source.type === "vmfa") result = await fetchVmfa(source, Math.floor(Date.now() / 1000));
    else if (source.type === "smv") result = await fetchSmv(source, Math.floor(Date.now() / 1000));
    else if (source.type === "varep") result = await fetchVarep(source, Math.floor(Date.now() / 1000));
    else if (source.type === "ticketmaster") result = await fetchTicketmaster(source, Math.floor(Date.now() / 1000));
    else if (source.type === "seatgeek") result = await fetchSeatGeek(source, Math.floor(Date.now() / 1000));
    else if (source.type === "firecrawl") result = await firecrawlExtract(source);
    else throw new Error(`Unknown source type ${source.type}`);
    return { ...result, durationMs: Date.now() - started };
  } catch (error) {
    return { source, raw: [], error: String(error?.message || error), durationMs: Date.now() - started };
  }
}
