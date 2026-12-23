// Runs in GitHub Actions (also when the office Mac is off). Reads the lw.sa stats page for the Power
// link and writes links.json: current totals plus the running total at the end of each day (Riyadh).
// The stats page answers differently on each load, so the "today" view is read several times and the
// highest number per field is kept; totals never go down. The key comes from the LWSA_KEY secret
// and is never printed or written.
import { readFileSync, writeFileSync } from "node:fs";

const URL_ = process.env.LWSA_URL, KEY = process.env.LWSA_KEY, CODE = "b";
if (!URL_ || !KEY) { console.log("links: secrets missing"); process.exit(0); }
const strip = (s) => s.replace(/<[^>]*>/g, "").trim();
const n = (v) => +String(v).replace(/[^\d]/g, "") || 0;
const rowOf = (html) => {
  const body = html.match(/<tbody>([\s\S]*?)<\/tbody>/); if (!body) return null;
  for (const r of body[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const c = [...r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => strip(m[1]));
    if (c.length >= 6 && c[1].split("/").pop() === CODE) return { android: n(c[2]), ios: n(c[3]), other: n(c[4]) };
  }
  return null;
};
const get = async (q) => { try { const r = await fetch(`${URL_}?${q}k=${encodeURIComponent(KEY)}`, { headers: { "User-Agent": "Mozilla/5.0" } }); return r.ok ? rowOf(await r.text()) : null; } catch { return null; } };
// Today's visits come from the page's "today" view (days=1), read 6 times; the highest reading wins
// and never goes down during the day. Running totals = totals at the end of 19 Dec (BASE) plus every
// day's visits since. Days up to 19 Dec were read from the all-period views before this change.
const BASE_DAY = "2026-12-19", F = ["android", "ios", "other"];
// The card total is the page's own "source" table (row "boor", 90-day view): steady between loads and the
// number the team sees there. It has no device split, so devices and days still come from the link table.
const SOURCE = "boor";
const source = async () => { try {
  const r = await fetch(`${URL_}?days=90&k=${encodeURIComponent(KEY)}`, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!r.ok) return 0;
  for (const x of (await r.text()).matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const c = [...x[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => strip(m[1]));
    if (c.length === 2 && c[0] === SOURCE) return n(c[1]);
  }
} catch {} return 0; };
const official = Math.max(...await Promise.all([source(), source(), source()]));
const rows = (await Promise.all(Array.from({ length: 6 }, () => get("days=1&")))).filter(Boolean);
if (!rows.length) { console.log("links: no reading this run"); process.exit(0); }

const file = "links.json";
const old = JSON.parse(readFileSync(file, "utf8"));
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
const visits = { ...(old.visits || {}) };
const t = { ...(visits[today] || { android: 0, ios: 0, other: 0 }) };
for (const r of rows) for (const k of F) t[k] = Math.max(t[k] || 0, r[k]);
t.total = t.android + t.ios + t.other;
visits[today] = t;
const days = { ...old.days }, base = days[BASE_DAY];
let run = { ...base };
for (const d of Object.keys(visits).sort()) { if (d <= BASE_DAY) continue;
  run = Object.fromEntries(F.map((k) => [k, run[k] + visits[d][k]])); run.total = run.android + run.ios + run.other; days[d] = { ...run }; }
const p = { ...days[Object.keys(days).sort().pop()] };
p.total = Math.max(official, old.power?.total || 0, p.total);
const out = { updatedAt: new Date().toISOString(), power: p, days, visits };
const before = JSON.stringify({ ...old, updatedAt: 0 }), after = JSON.stringify({ ...out, updatedAt: 0 });
if (before === after) { console.log("links: no change", p.total); process.exit(0); }
writeFileSync(file, JSON.stringify(out, null, 1) + "\n");
console.log("links: updated", p.total, "today", t.total);
