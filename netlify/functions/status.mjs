// GET /.netlify/functions/status?id=<CheckoutRequestID>
// The ticket page polls this until the payment is paid or failed.
import { getStore } from "@netlify/blobs";
import { stkQuery, json } from "../lib/mpesa.mjs";
import { emailOnce } from "../lib/email.mjs";

export default async (req) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return json({ error: "Missing id" }, 400);
  const orders = getStore("orders");
  const order = await orders.get(id, { type: "json" });
  if (!order) return json({ status: "unknown" }, 404);

  // If Safaricom's callback is late, ask M-Pesa directly after 40 seconds.
  if (order.status === "pending" && Date.now() - order.created > 40000) {
    try {
      const q = await stkQuery(id);
      if (q.ResultCode === "0") {
        order.status = "paid";
        order.ticket = order.ticket || "KCF-" + id.slice(-8).toUpperCase();
        order.paidAt = Date.now();
        await orders.setJSON(id, order);
        await emailOnce(orders, id, order);
      } else if (q.ResultCode && q.ResultCode !== "0") {
        order.status = "failed";
        order.reason = q.ResultDesc;
        await orders.setJSON(id, order);
      }
    } catch (e) { /* still processing; keep pending */ }
  }

  const { name, items, admits, amount, status, ticket, receipt, reason } = order;
  const emailed = Boolean(order.emailed);
  return json({ status, name, items, admits, amount, ticket, receipt, reason, emailed });
};
