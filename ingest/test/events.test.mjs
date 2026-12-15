import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

import { parseWhen, parseDateOnly, localDate, formatMetaDate } from "../lib/time.mjs";
import { extractJsonLdEvents, eventLocation } from "../lib/jsonld.mjs";
import { parseIcs } from "../lib/ics.mjs";
import { toRvaEvent, classifyCategory, inferArea, inferTags } from "../lib/normalize.mjs";
import { dedupeEvents } from "../lib/dedupe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..");

test("date-only and timed dates parse in America/New_York", () => {
  const dateOnly = parseWhen("2026-12-19");
  assert.equal(dateOnly.dateOnly, true);
  assert.equal(localDate(dateOnly.epoch), "2026-12-19");
  const timed = parseWhen("2026-12-19T19:30:00-05:00");
  assert.equal(timed.dateOnly, false);
  assert.match(formatMetaDate(timed.epoch, timed.epoch + 3600), /Dec 19/);
  const localWall = parseWhen("2026-12-16T20:00:00");
  assert.equal(localWall.epoch, Math.floor(Date.UTC(2026, 11, 17, 1, 0) / 1000), "timezone-less wall time is Richmond ET");
  const d = parseDateOnly("2026-12-19");
  assert.equal(d.endOfDay - d.noon > 36000, true);
});

test("regular and escaped React-flight JSON-LD Event lists are extracted", () => {
  const regular = `<script type="application/ld+json">${JSON.stringify({
    "@graph": [{ "@type": "ItemList", itemListElement: [{ item: { "@type": "Event", name: "A", startDate: "2026-12-19", url: "https://example.com/a", location: { name: "Venue", address: "1 Main St, Richmond, VA" } } }] }],
  })}</script>`;
  const events = extractJsonLdEvents(regular);
  assert.equal(events.length, 1);
  assert.equal(events[0].name, "A");
  assert.equal(eventLocation(events[0]).venue, "Venue");

  const payload = JSON.stringify({ "@context": "https://schema.org", "@type": "ItemList", itemListElement: [{ "@type": "ListItem", item: { "@type": "Event", name: "Another Event", startDate: "2026-12-20T19:00:00+00:00", url: "https://example.com/b" } }] });
  const escaped = "39:T30d6," + payload.replace(/"/g, '\\"') + "\n";
  const fromFlight = extractJsonLdEvents(`<script>${escaped}</script>`);
  assert.equal(fromFlight.length, 1);
  assert.equal(fromFlight[0].name, "Another Event");
});

test("LibCal ICS events parse summaries, UTC dates, locations and URLs", () => {
  const ics = `BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20261215T180000Z\nDTEND:20261215T200000Z\nSUMMARY:Book\\, Babies\nLOCATION:Main Library\nUID:LibCal-7469-1\nURL:https://rvalibrary.libcal.com/event/1\nCATEGORIES:Storytime,Children\nDESCRIPTION:Stories and songs\\nfor little ones.\nEND:VEVENT\nEND:VCALENDAR`;
  const events = parseIcs(ics, { url: "https://rvalibrary.libcal.com/", venueFallback: "Richmond Public Library — Main", source: "rpl" });
  assert.equal(events.length, 1);
  assert.equal(events[0].title, "Book, Babies");
  assert.equal(events[0].url, "https://rvalibrary.libcal.com/event/1");
  assert.equal(events[0].venue, "Main Library");
  assert.equal(events[0].start, Math.floor(Date.UTC(2026, 11, 15, 18, 0) / 1000));
});

test("normalization maps sources into the RVA app contract", () => {
  const event = toRvaEvent({
    title: "Farmers Market & Live Music",
    description: "Free outdoor market with local produce and a band.",
    start: Date.UTC(2026, 11, 19, 17, 0) / 1000,
    end: Date.UTC(2026, 11, 19, 21, 0) / 1000,
    venue: "South of the James Farmers Market",
    address: "Forest Hill Park, Richmond, VA",
    url: "https://example.com/event",
    isFree: true,
    categories: ["Market"],
  }, { now: Math.floor(Date.UTC(2026, 11, 15, 5, 0) / 1000), sourceId: "test", sourceName: "Test", sourcePriority: 10 });
  assert.ok(event);
  assert.match(event.id, /^[a-z0-9]{2,20}_[A-Za-z0-9_-]{1,50}$/);
  assert.equal(event.cat === "Food" || event.cat === "Outdoors", true);
  assert.ok(event.tags.includes("Free"));
  assert.ok(Array.isArray(event.tags));
  assert.ok(event.meta.includes(event.area));
  assert.equal(event.live, true);
  assert.equal(classifyCategory({ title: "Jazz Night" }), "Music");
  assert.equal(classifyCategory({ title: "Theatre: A Christmas Carol" }), "Arts");
  assert.equal(inferArea({ venue: "Altria Theater" }), "Downtown");
  assert.ok(inferTags({ title: "Free Family Movie", cat: "Arts", isFree: true }).includes("Family"));
});

test("dedupe keeps highest-priority event and merges provenance", () => {
  const base = { name: "Richmond Folk Festival", venue: "Brown's Island", start: 1797544800, end: 1797566400, allDay: false, dateOnly: false, tags: ["Music"], source: "baseline", sourcePriority: 100, id: "base_1", url: "", image: "", description: "Curated" };
  const live = { ...base, id: "eb_1", source: "eventbrite", sourcePriority: 60, tags: ["Festival", "Free"], url: "https://tickets.example/folk", description: "Live listing", sourceName: "Eventbrite" };
  const other = { ...base, id: "rpl_1", name: "A totally different library event", venue: "Main Library", source: "rpl", sourcePriority: 80, url: "https://library.example/1", description: "Other" };
  const out = dedupeEvents([live, base, other]);
  assert.equal(out.length, 2);
  const merged = out.find((event) => event.name === "Richmond Folk Festival");
  assert.equal(merged.id, "base_1");
  assert.equal(merged.url, "https://tickets.example/folk");
  assert.ok(merged.sources.includes("baseline"));
  assert.ok(merged.sources.includes("eventbrite"));
});

test("generated live feed, app integration and CSP are consistent", async () => {
  const app = await readFile(resolve(REPO, "app.html"), "utf8");
  assert.match(app, /const RVA_LIVE_DATA_FALLBACK = /);
  assert.match(app, /window\.RVA_LIVE_DATA/);
  assert.match(app, /<script src="events\.js"><\/script>/);
  assert.match(app, /<script src="events-live\.js" defer><\/script>/);
  for (const match of app.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    const hash = createHash("sha256").update(match[1], "utf8").digest("base64");
    assert.ok(app.includes(`'sha256-${hash}'`), "every inline script hash is present in CSP");
  }
  const sw = await readFile(resolve(REPO, "sw.js"), "utf8");
  assert.match(sw, /const VERSION = '2\.1\.2-live-[0-9a-f]+';/);
  const eventsJs = await readFile(resolve(REPO, "events.js"), "utf8");
  assert.match(eventsJs, /^window\.RVA_LIVE_DATA = \{/);
  assert.equal((await readFile(resolve(REPO, "events-live.js"), "utf8")).includes("New Richmond events are available"), true);
  const events = JSON.parse(await readFile(resolve(REPO, "events.json"), "utf8"));
  assert.ok(events.events.length >= 100, "live feed has a meaningful real event set");
  assert.equal(events.meta.window_days, 60);
  for (const source of ["vmfa", "smv", "varep", "lewisginter", "camel", "maymont"]) {
    assert.ok(events.events.some((event) => event.source === source), `expected events from ${source}`);
  }
  const allowedCats = new Set(["Music", "Food", "Arts", "Outdoors"]);
  const ids = new Set();
  for (const event of events.events) {
    assert.match(event.id, /^[a-z0-9]{2,20}_[A-Za-z0-9_-]{1,50}$/, event.id);
    assert.equal(ids.has(event.id), false, `duplicate id ${event.id}`);
    ids.add(event.id);
    assert.ok(allowedCats.has(event.cat), `${event.id} cat ${event.cat}`);
    assert.ok(Array.isArray(event.tags) && event.tags.length > 0, event.id);
    assert.equal(typeof event.start, "number");
    assert.ok(event.end >= event.start, event.id);
  }
});
