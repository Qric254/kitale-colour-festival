// GET /.netlify/functions/orders?key=<ADMIN_KEY>  → CSV of every order, for the gate list.
import { getStore } from "@netlify/blobs";
import { TICKETS } from "../lib/mpesa.mjs";
import { emailOnce } from "../lib/email.mjs";

export default async (req) => {
  const key = new URL(req.url).searchParams.get("key");
  if (!process.env.ADMIN_KEY || key !== process.env.ADMIN_KEY) return new Response("Not allowed", { status: 403 });

  const orders = getStore("orders");
  const { blobs } = await orders.list();

  // ?resend=1 re-sends the ticket email to every paid order that has not received it yet.
  if (new URL(req.url).searchParams.get("resend")) {
    const results = [];
    for (const b of blobs) {
      const o = await orders.get(b.key, { type: "json" });
      if (!o || o.status !== "paid" || o.emailed || !o.email) continue;
      const error = await emailOnce(orders, b.key, o);
      const u = String(process.env.GMAIL_USER || "");
      results.push({ ticket: o.ticket, email: o.email, sent: Boolean(o.emailed), error: error || undefined,
        from: u.replace(/^(.{3}).*(@.*)$/, "$1***$2"), passwordLength: String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "").length });
    }
    return new Response(JSON.stringify({ checked: results.length, results }, null, 2), { headers: { "Content-Type": "application/json" } });
  }
  const rows = [["Ticket", "Name", "Phone", "Email", "Tickets", "Admits", "Amount", "M-Pesa receipt", "Status", "Emailed", "Time (EAT)"]];
  for (const b of blobs) {
    const o = await orders.get(b.key, { type: "json" });
    if (!o) continue;
    const desc = Object.entries(o.items || {}).map(([id, q]) => `${q} x ${TICKETS[id]?.name || id}`).join("; ");
    const when = new Date((o.paidAt || o.created) + 3 * 3600e3).toISOString().replace("T", " ").slice(0, 16);
    rows.push([o.ticket || "", o.name, "0" + String(o.phone).slice(3), o.email || "", desc, o.admits, o.amount, o.receipt || "", o.status, o.emailed ? "yes" : "no", when]);
  }
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=kcf-orders.csv" } });
};
