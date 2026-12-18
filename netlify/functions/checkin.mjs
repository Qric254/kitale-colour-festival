// Gate check-in, shared by every scanning phone.
// POST /.netlify/functions/checkin  {key, code}            → admit once, or say when it was already used
// POST /.netlify/functions/checkin  {key, stats:true}      → how many tickets and people are inside
// Ticket QR format (all sites and the team ticket maker): KCF|<ticket no>|<name>|<admits>|<M-Pesa code>
import { getStore } from "@netlify/blobs";
import { json } from "../lib/mpesa.mjs";

const clean = (s, n = 80) => String(s || "").trim().slice(0, n);

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  let input = {};
  try { input = await req.json(); } catch {}
  if (!process.env.ADMIN_KEY || input.key !== process.env.ADMIN_KEY) return json({ error: "Wrong gate password" }, 403);

  const store = getStore({ name: "checkins", consistency: "strong" });

  if (input.stats) {
    const { blobs } = await store.list();
    let people = 0;
    for (const b of blobs) {
      const r = await store.get(b.key, { type: "json" });
      people += Number(r?.admits) || 0;
    }
    return json({ tickets: blobs.length, people });
  }

  const raw = clean(input.code, 400);
  const parts = raw.split("|");
  if (parts[0] !== "KCF" || parts.length < 4) return json({ result: "invalid", message: "Not a Kitale Colour Festival ticket" });

  const ticket = clean(parts[1], 40).toUpperCase();
  const name = clean(parts[2]);
  const admits = Math.max(1, Math.min(50, parseInt(parts[3], 10) || 1));
  const receipt = clean(parts[4], 40).toUpperCase().replace(/[^A-Z0-9]/g, "");
  // M-Pesa codes are unique. Without one, use ticket number + name (team-made tickets restart at KCF-001 on each phone).
  const id = (receipt ? "R-" + receipt : "T-" + ticket + "-" + name.toUpperCase()).replace(/[^A-Z0-9-]/g, "_").slice(0, 120);

  const existing = await store.get(id, { type: "json" });
  if (existing) return json({ result: "used", ticket: existing.ticket || ticket, name: existing.name || name, admits: existing.admits || admits, usedAt: existing.at, gate: existing.gate || "" });

  const rec = { at: new Date().toISOString(), ticket, name, admits, receipt, gate: clean(input.gate, 30) };
  await store.setJSON(id, rec);
  return json({ result: "admit", ticket, name, admits });
};
