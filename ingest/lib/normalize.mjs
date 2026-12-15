import { createHash } from "node:crypto";
import { formatMetaDate, localDate } from "./time.mjs";

const CATEGORY_WORDS = [
  ["Music", /\b(concert|music|band|dj|jazz|rock|hip[- ]?hop|rap|symphony|orchestra|choir|opera|gig|open mic|karaoke|album|tour|singer|songwriter|bluegrass|country|r&b|soul|funk|punk|metal|indie|tribute)\b/i],
  ["Food", /\b(food|brunch|dinner|lunch|breakfast|tasting|wine|beer|brewery|taproom|chef|restaurant|coffee|bake|cook|market|farmers|food truck|pizza|taco|barbecue|bbq|whiskey|cocktail)\b/i],
  ["Outdoors", /\b(park|hike|hiking|walk|walking|river|garden|outdoor|trail|kayak|paddle|bike|cycling|run|5k|marathon|nature|farm|garden|picnic|festival)\b/i],
  ["Arts", /\b(art|gallery|museum|theater|theatre|comedy|film|movie|exhibit|exhibition|show|dance|ballet|poetry|book|author|workshop|class|history|lecture|science|family|kids|children|craft|maker|storytime|story time)\b/i],
];

const RAW_CATEGORY_MAP = [
  [/music|concert/i, "Music"],
  [/food|drink|culinary/i, "Food"],
  [/outdoor|nature|recreation|park/i, "Outdoors"],
  [/art|theatre|theater|film|history|lecture|culture|family|kids|craft/i, "Arts"],
];

const AREA_RULES = [
  [/altria|monroe park|dominion energy center|carpenter theatre|the national|richmond live|convention center|main library|library - main|coalition theater|valentine|hippodrome|quirk|golden cross|tredegar|acwm|american civil war museum|november theatre|theatre gym|va-rep/i, "Downtown"],
  [/byrd|carytown|the fan\b|fan district|monument ave|vcu\b|the camel|visual arts center/i, "The Fan"],
  [/broadberry|scott'?s addition|hardywood|hofheimer|circuit|veil brewing|the answer|strangeways|three notchd|ardent|bingo beer/i, "Scott's Addition"],
  [/vmfa|virginia museum of fine arts|museum district|science museum|smv\b|branch museum|vmhc|virginia museum of history|maymont|cochrane atrium|cheek theater|pauley center|smurfit|newmarket gallery|altria group gallery/i, "Museum District"],
  [/lewis ginter|ginter park|northside|lakeside|belmont|north avenue/i, "Northside"],
  [/church hill|libby hill|st\.?\s*john|richmond hill|east end|chimborazo/i, "Church Hill"],
  [/shockoe|canal walk|poe museum|17th street|main street station|south of the james/i, "Shockoe Bottom"],
  [/manchester|hull street|forest hill|westover hills|southside/i, "Manchester"],
];

const LIBRARY_BRANCH_AREAS = [
  [/main/i, "Downtown"],
  [/belmont/i, "Northside"],
  [/broad rock/i, "Richmond"],
  [/east end/i, "Church Hill"],
  [/ginter park/i, "Northside"],
  [/hull street/i, "Manchester"],
  [/north avenue/i, "Northside"],
  [/west end/i, "Richmond"],
  [/westover hills/i, "Richmond"],
];

const ART_BY_CATEGORY = {
  Music: "🎵",
  Food: "🍽️",
  Outdoors: "🌳",
  Arts: "🎨",
};

export function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function stripHtml(value) {
  return normalizeText(String(value || "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"'));
}

export function classifyCategory({ title = "", description = "", rawCategories = [] } = {}) {
  const raw = rawCategories.map((item) => String(item || "")).join(" ");
  // Library storytimes / book programs often mention music or film in their descriptions; classify by the program itself.
  if (/\b(story ?time|book babies|toddler time|preschool|baby|book club|author|poetry|writing|craft|gallery|film|movie|theater|theatre)\b/i.test(title)
    && !/\b(concert|live music|band|jazz|symphony|open mic|karaoke|sing[- ]?along)\b/i.test(title)) return "Arts";
  for (const [pattern, category] of RAW_CATEGORY_MAP) if (pattern.test(raw)) return category;
  const text = `${title} ${description}`;
  let best = "Arts";
  let bestScore = 0;
  for (const [category, pattern] of CATEGORY_WORDS) {
    const hits = (text.match(new RegExp(pattern.source, "gi")) || []).length;
    if (hits > bestScore) { best = category; bestScore = hits; }
  }
  return best;
}

export function inferArea({ venue = "", address = "", title = "", description = "", source = "" } = {}) {
  const haystack = `${venue} ${address} ${title} ${description}`;
  for (const [pattern, area] of AREA_RULES) if (pattern.test(haystack)) return area;
  if (source === "rpl") {
    for (const [pattern, area] of LIBRARY_BRANCH_AREAS) if (pattern.test(`${venue} ${address}`)) return area;
  }
  return "Richmond";
}

export function inferLocality({ address = "", venue = "" } = {}) {
  const text = `${address} ${venue}`;
  if (/\b(hanover|ashland|mechanicsville)\b/i.test(text)) return "Hanover";
  if (/\b(henrico|glen allen|short pump|innsbrook|tuckahoe|sandston|highland springs)\b/i.test(text)) return "Henrico";
  if (/\b(chesterfield|midlothian|chester|bon air|north chesterfield)\b/i.test(text)) return "Chesterfield";
  return "Richmond";
}

export function inferTags({ title = "", description = "", cat, isFree = false, rawCategories = [] } = {}) {
  const text = `${title} ${description} ${rawCategories.join(" ")}`;
  const tags = new Set([cat]);
  const add = (tag, pattern) => { if (pattern.test(text)) tags.add(tag); };
  add("Live", /\b(live|concert|band|show|performance|stage|tour)\b/i);
  add("Free", /\bfree\b|no cost|zero cost/i);
  if (isFree === true) tags.add("Free");
  add("Film", /\b(film|movie|cinema|screening)\b/i);
  add("Theater", /\b(theater|theatre|play|musical|broadway|stage)\b/i);
  add("Comedy", /\b(comedy|stand[- ]?up|improv|sketch)\b/i);
  add("Market", /\b(market|bazaar|craft fair|farmers)\b/i);
  add("Family", /\b(family|kids|children|story ?time|all ages)\b/i);
  add("21+", /\b(21\+|bar crawl|brewery|taproom|wine tasting|cocktail)\b/i);
  add("History", /\b(history|historic|heritage|museum tour)\b/i);
  add("Museum", /\b(museum|gallery|exhibit|exhibition)\b/i);
  add("Art", /\b(art|artist|gallery|paint|craft|maker)\b/i);
  add("Outdoors", /\b(outdoor|park|river|walk|hike|trail|garden|bike|kayak)\b/i);
  add("Sports", /\b(sports?|game|vs\.?|match|race|run|5k|marathon|baseball|soccer|basketball)\b/i);
  add("Festival", /\b(festival|fest|fair|carnival|celebration)\b/i);
  add("Workshop", /\b(workshop|class|class series|training|learn|craft)\b/i);
  add("Holiday", /\b(holiday|christmas|nye|new year|halloween|thanksgiving|hanukkah|kwanzaa)\b/i);
  add("Science", /\b(science|planetarium|laser|tech|coding|robot)\b/i);
  add("Writing", /\b(book|author|poetry|writing|story|reading)\b/i);
  add("Dance", /\b(dance|ballet|salsa|swing|tango)\b/i);
  add("Health", /\b(wellness|yoga|meditation|health|fitness)\b/i);
  return [...tags].slice(0, 12);
}

function safeUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) ? url.toString() : "";
  } catch { return ""; }
}

function stableId(source, title, start, venue) {
  const hash = createHash("sha1").update(`${source}|${title}|${start}|${venue}`).digest("hex").slice(0, 24);
  const prefix = String(source).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20) || "src";
  return `${prefix}_${hash}`;
}

const SENSORY_BY_CAT = { Music: "high", Food: "med", Outdoors: "low", Arts: "med" };
const CROWD_BY_CAT = { Music: "med", Food: "med", Outdoors: "low", Arts: "med" };

/**
 * Normalize a raw source event into the RVA Engine live-event shape.
 * Required: title, start (epoch seconds). End defaults to start + 2 hours.
 */
export function toRvaEvent(raw, { now = Math.floor(Date.now() / 1000), sourceId = "src", sourceName = "", sourcePriority = 50 } = {}) {
  const title = normalizeText(raw.title || "");
  if (!title) return null;
  const start = Math.floor(Number(raw.start));
  if (!Number.isFinite(start)) return null;
  let end = Math.floor(Number(raw.end));
  if (!Number.isFinite(end) || end <= start) end = start + 7200;
  const description = stripHtml(raw.description || "");
  const venue = normalizeText(raw.venue || "");
  const address = normalizeText(raw.address || "");
  const rawCategories = (raw.categories || []).map((item) => normalizeText(item)).filter(Boolean);
  const cat = classifyCategory({ title, description, rawCategories });
  const locality = raw.locality || inferLocality({ address, venue });
  const inferredArea = raw.area || inferArea({ venue, address, title, description, source: raw.sourceHint || sourceId });
  const area = inferredArea === "Richmond" && locality !== "Richmond" ? locality : inferredArea;
  const dateOnly = Boolean(raw.dateOnly);
  const allDay = Boolean(raw.allDay || raw.dateOnly);
  const isFree = raw.isFree === true || raw.price === 0 || /\bfree\b/i.test(title);
  const tags = inferTags({ title, description, cat, isFree, rawCategories });
  const whenText = formatMetaDate(start, end, { dateOnly, allDay });
  const metaParts = [area, whenText];
  if (isFree) metaParts.push("Free");
  const url = safeUrl(raw.url);
  const image = safeUrl(raw.image);
  const id = raw.id && /^[a-z0-9]{2,20}_[A-Za-z0-9_-]{1,50}$/i.test(raw.id) ? raw.id : stableId(sourceId, title, start, venue);
  return {
    id,
    art: raw.art || ART_BY_CATEGORY[cat] || "✨",
    name: title.length > 140 ? title.slice(0, 137).trimEnd() + "…" : title,
    meta: metaParts.join(" · "),
    start,
    end,
    tags,
    cat,
    area,
    sensory: raw.sensory || SENSORY_BY_CAT[cat] || "med",
    crowd: raw.crowd || CROWD_BY_CAT[cat] || "med",
    terrain: raw.terrain || (cat === "Outdoors" ? "paved" : "paved"),
    seating: raw.seating ?? cat !== "Music",
    live: true,
    url,
    // Extra provenance/data fields used by the feed and future UI; the existing app safely ignores them.
    source: sourceId,
    sourceName: sourceName || raw.sourceName || sourceId,
    sourcePriority,
    venue,
    address,
    locality,
    description,
    image,
    allDay,
    dateOnly,
    price: raw.price ?? null,
    isFree,
    eventDates: localDate(start),
  };
}

export function normaliseForMatch(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/&[a-z]+;/g, " ")
    .replace(/\b(20\d{2})\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 1 && !["the", "and", "for", "with", "at", "of", "in", "to", "a", "an", "presents", "presented", "by", "feat", "ft"].includes(token))
    .join(" ");
}
