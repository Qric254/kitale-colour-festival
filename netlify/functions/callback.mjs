// Safaricom calls this URL with the result of each M-Pesa prompt.
import { getStore } from "@netlify/blobs";
import { json } from "../lib/mpesa.mjs";
import { emailOnce } from "../lib/email.mjs";

export default async (req) => {
  const k = new URL(req.url).searchParams.get("k");
  if (!process.env.CALLBACK_SECRET || k !== process.env.CALLBACK_SECRET) return json({ ResultCode: 1, ResultDesc: "Rejected" }, 403);

  let body;
  try { body = await req.json(); } catch { return json({ ResultCode: 1, ResultDesc: "Bad body" }, 400); }
  const cb = body?.Body?.stkCallback;
  if (!cb?.CheckoutRequestID) return json({ ResultCode: 1, ResultDesc: "No callback" }, 400);

  const orders = getStore("orders");
  const order = await orders.get(cb.CheckoutRequestID, { type: "json" });
  if (!order) return json({ ResultCode: 0, ResultDesc: "Unknown order" });

  if (cb.ResultCode === 0) {
    const meta = Object.fromEntries((cb.CallbackMetadata?.Item || []).map((i) => [i.Name, i.Value]));
    const paid = Number(meta.Amount || 0);
    if (paid < order.amount) {
      order.status = "underpaid";
    } else {
      order.status = "paid";
    }
    order.receipt = meta.MpesaReceiptNumber || null;
    order.ticket = "KCF-" + (order.receipt || cb.CheckoutRequestID.slice(-8)).toUpperCase();
    order.paidAt = Date.now();
  } else {
    order.status = "failed";
    order.reason = cb.ResultDesc || "Not completed";
  }
  await orders.setJSON(cb.CheckoutRequestID, order);
  await emailOnce(orders, cb.CheckoutRequestID, order);
  return json({ ResultCode: 0, ResultDesc: "Accepted" });
};
