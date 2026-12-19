// Runs in GitHub Actions (also when the office Mac is off). Reads the lw.sa stats page for the Power
// link and writes links.json: current totals plus the running total at the end of each day (Riyadh).
// The stats page answers differently on each load and period, so it is read several times and the
// highest number per field is kept; totals never go down. The key comes from the LWSA_KEY secret
// and is never printed or written.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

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
const rows = (await Promise.all(["", "days=1&", "days=7&", "days=30&", "days=90&", "days=365&"].flatMap((q) => [get(q), get(q)]))).filter(Boolean);
if (!rows.length) { console.log("links: no reading this run"); process.exit(0); }

const file = "links.json";
const old = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { power: { android: 0, ios: 0, other: 0 }, days: {} };
const p = { ...old.power };
for (const r of rows) for (const k of ["android", "ios", "other"]) p[k] = Math.max(p[k] || 0, r[k]);
p.total = p.android + p.ios + p.other;
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());
const days = { ...old.days, [today]: { ...p } };
const changed = JSON.stringify(old.power) !== JSON.stringify(p) || JSON.stringify(old.days?.[today]) !== JSON.stringify(p);
if (!changed) { console.log("links: no change", p.total); process.exit(0); }
writeFileSync(file, JSON.stringify({ updatedAt: new Date().toISOString(), power: p, days }, null, 1) + "\n");
console.log("links: updated", p.total);
