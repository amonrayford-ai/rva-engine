#!/usr/bin/env node
/**
 * RVA Engine live-events builder.
 *
 * Free, zero-dependency ingestion for the static GitHub Pages app:
 *   sources -> normalize -> merge curated baseline -> dedupe -> events.json + events.js
 *
 * Usage:
 *   node ingest/build-events.mjs
 *   node ingest/build-events.mjs --now=2026-12-15T05:00:00Z
 *   node ingest/build-events.mjs --no-write
 */
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES, runSource, RPL_BRANCHES } from "./adapters.mjs";
import { toRvaEvent, inferArea, inferLocality } from "./lib/normalize.mjs";
import { dedupeEvents } from "./lib/dedupe.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const WINDOW_DAYS = 60;

function arg(name, fallback = null) {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

async function atomicWrite(path, text) {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  await writeFile(tmp, text, "utf8");
  await rename(tmp, path);
}

function loadBaseline() {
  return readFile(resolve(HERE, "baseline-events.json"), "utf8")
    .then((text) => JSON.parse(text))
    .catch(() => ({ events: [] }));
}

export async function buildEvents({ now = Math.floor(Date.now() / 1000), sources = SOURCES, write = true, outDir = REPO } = {}) {
  const windowEnd = now + WINDOW_DAYS * 86400;
  const baseline = await loadBaseline();
  const baselineEvents = (baseline.events || [])
    .filter((event) => Number.isFinite(event?.start) && Number.isFinite(event?.end))
    .filter((event) => event.end >= now - 12 * 3600 && event.start <= windowEnd)
    .map((event) => ({
      ...event,
      live: true,
      source: event.source || "baseline",
      sourceName: event.sourceName || "RVA Engine curated snapshot",
      sourcePriority: 100,
      sources: ["baseline"],
      locality: event.locality || inferLocality({ address: event.address || "", venue: event.venue || "" }),
    }));

  const reports = [];
  const liveEvents = [];
  let liveSuccess = 0;

  for (const source of sources.filter((item) => item.enabled !== false)) {
    const result = await runSource(source);
    const normalized = (result.raw || []).map((raw) => toRvaEvent(raw, {
      now,
      sourceId: source.id,
      sourceName: source.name,
      sourcePriority: source.priority,
    })).filter(Boolean)
      .filter((event) => event.end >= now - 6 * 3600 && event.start <= windowEnd)
      // Drop stale multi-month listings (e.g. last season's market whose end date rolls a year forward).
      .filter((event) => !(event.start < now - 45 * 86400 && event.end - event.start > 120 * 86400));
    if (!result.error && !result.skipped) liveSuccess++;
    if (!result.error && !result.skipped) liveEvents.push(...normalized);
    reports.push({
      id: source.id,
      name: source.name,
      type: source.type,
      url: source.url || `LibCal ICS (${RPL_BRANCHES.length} branches)`,
      status: result.error ? "error" : result.skipped ? "skipped" : "ok",
      raw: (result.raw || []).length,
      kept: normalized.length,
      error: result.error || result.skipped || null,
      durationMs: result.durationMs ?? null,
    });
  }

  if (liveSuccess === 0 && sources.some((source) => source.enabled !== false && !source.needsKey)) {
    throw new Error("All free live sources failed; keeping existing events files untouched.");
  }

  const merged = dedupeEvents([...baselineEvents, ...liveEvents]);
  const data = {
    timestamp: now,
    iso_timestamp: new Date(now * 1000).toISOString(),
    transit_pulse: [],
    events: merged,
    meta: {
      generated_at: new Date(now * 1000).toISOString(),
      window_days: WINDOW_DAYS,
      source_count: reports.filter((report) => report.status === "ok").length,
      baseline_count: baselineEvents.length,
      live_count: liveEvents.length,
      total_events: merged.length,
      sources: reports.map(({ id, name, status, raw, kept, error }) => ({ id, name, status, raw, kept, error })),
    },
  };
  const report = {
    generated_at: data.iso_timestamp,
    total_events: merged.length,
    baseline_events: baselineEvents.length,
    live_events: liveEvents.length,
    deduped: baselineEvents.length + liveEvents.length - merged.length,
    sources: reports,
  };

  if (write) {
    await atomicWrite(resolve(outDir, "events.json"), JSON.stringify(data) + "\n");
    await atomicWrite(resolve(outDir, "events.js"), `window.RVA_LIVE_DATA = ${JSON.stringify(data)};\n`);
    await atomicWrite(resolve(HERE, "last-run.json"), JSON.stringify(report, null, 2) + "\n");
  }
  return { data, report };
}

async function main() {
  const nowArg = arg("now") || process.env.RVA_NOW;
  const now = nowArg ? Math.floor(new Date(nowArg).getTime() / 1000) : Math.floor(Date.now() / 1000);
  if (!Number.isFinite(now)) throw new Error("Invalid --now value");
  const write = !process.argv.includes("--no-write");
  const outDir = arg("out") ? resolve(arg("out")) : REPO;
  const { data, report } = await buildEvents({ now, write, outDir });
  console.log(`RVA events: ${report.total_events} total (${report.live_events} live, ${report.baseline_events} curated) · deduped ${report.deduped} · window ${WINDOW_DAYS} days`);
  for (const source of report.sources) {
    console.log(`  ${source.status.padEnd(7)} ${source.id.padEnd(14)} raw=${String(source.raw).padStart(4)} kept=${String(source.kept).padStart(4)}${source.error ? ` (${source.error})` : ""}`);
  }
  if (!write) console.log("(no files written; --no-write)");
  else console.log(`wrote ${data.meta.total_events} events to ${outDir}\\events.json and events.js`);
}

if (resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(String(error?.stack || error)); process.exit(1); });
}
