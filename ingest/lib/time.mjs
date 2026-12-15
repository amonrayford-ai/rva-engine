const TZ = "America/New_York";

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const weekdayFormatter = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" });
const monthDayFormatter = new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" });
const timeFormatter = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

export function parts(epochSeconds) {
  const values = Object.fromEntries(
    partsFormatter.formatToParts(new Date(epochSeconds * 1000)).map((p) => [p.type, p.value]),
  );
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

export function localDate(epochSeconds) {
  const p = parts(epochSeconds);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Convert a wall-clock time in America/New_York to epoch seconds (handles EST/EDT). */
export function zonedToEpoch(year, month, day, hour = 0, minute = 0) {
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let candidate = wanted;
  for (let i = 0; i < 4; i++) {
    const p = parts(Math.floor(candidate / 1000));
    const actual = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    candidate += wanted - actual;
  }
  return Math.floor(candidate / 1000);
}

export function parseDateOnly(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return { year, month, day, noon: zonedToEpoch(year, month, day, 12, 0), endOfDay: zonedToEpoch(year, month, day, 23, 59) };
}

/**
 * Parse a date/time string. Returns epoch seconds or null.
 * Date-only strings are interpreted as all-day (noon local) with a flag.
 */
export function parseWhen(value, fallback = null) {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  const dateOnly = parseDateOnly(raw);
  if (dateOnly) return { epoch: dateOnly.noon, dateOnly: true, allDay: true, date: `${dateOnly.year}-${String(dateOnly.month).padStart(2, "0")}-${String(dateOnly.day).padStart(2, "0")}` };
  // Timezone-less wall-clock strings are Richmond local time, not the server's timezone.
  const localWall = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(raw);
  if (localWall) {
    const epoch = zonedToEpoch(Number(localWall[1]), Number(localWall[2]), Number(localWall[3]), Number(localWall[4]), Number(localWall[5]));
    const p = parts(epoch);
    return { epoch, dateOnly: false, allDay: p.hour === 0 && p.minute === 0, date: localDate(epoch) };
  }
  const ms = Date.parse(raw);
  if (Number.isFinite(ms)) {
    const epoch = Math.floor(ms / 1000);
    const p = parts(epoch);
    return {
      epoch,
      dateOnly: false,
      allDay: p.hour === 0 && p.minute === 0,
      date: localDate(epoch),
    };
  }
  return fallback;
}

export function formatWeekday(epoch) {
  return weekdayFormatter.format(new Date(epoch * 1000));
}

export function formatMonthDay(epoch) {
  return monthDayFormatter.format(new Date(epoch * 1000));
}

export function formatTime(epoch) {
  return timeFormatter.format(new Date(epoch * 1000));
}

export function formatMetaDate(start, end, { dateOnly = false, allDay = false } = {}) {
  const startDay = localDate(start);
  const endDay = localDate(end);
  if (startDay !== endDay) {
    return `${formatMonthDay(start)} – ${formatMonthDay(end)}${allDay ? " · All day" : ` · ${formatTime(start)}`}`;
  }
  const date = `${formatWeekday(start)} ${formatMonthDay(start)}`;
  if (dateOnly) return `${date} · Time TBA`;
  if (allDay) return `${date} · All day`;
  return `${date} · ${formatTime(start)}`;
}

export { TZ };
