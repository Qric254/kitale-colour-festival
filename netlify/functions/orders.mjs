// GET /.netlify/functions/orders?key=<ADMIN_KEY>  → CSV of every order, for the gate list.
import { getStore } from "@netlify/blobs";
import { TICKETS } from "../lib/mpesa.mjs";

export default async (req) => {
  const key = new URL(req.url).searchParams.get("key");
  if (!process.env.ADMIN_KEY || key !== process.env.ADMIN_KEY) return new Response("Not allowed", { status: 403 });

  const orders = getStore("orders");
  const { blobs } = await orders.list();
  const rows = [["Ticket", "Name", "Phone", "Email", "Tickets", "Admits", "Amount", "M-Pesa receipt", "Status", "Time (EAT)"]];
  for (const b of blobs) {
    const o = await orders.get(b.key, { type: "json" });
    if (!o) continue;
    const desc = Object.entries(o.items || {}).map(([id, q]) => `${q} x ${TICKETS[id]?.name || id}`).join("; ");
    const when = new Date((o.paidAt || o.created) + 3 * 3600e3).toISOString().replace("T", " ").slice(0, 16);
    rows.push([o.ticket || "", o.name, "0" + String(o.phone).slice(3), o.email || "", desc, o.admits, o.amount, o.receipt || "", o.status, when]);
  }
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv", "Content-Disposition": "attachment; filename=kcf-orders.csv" } });
};
