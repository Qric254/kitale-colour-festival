// POST /.netlify/functions/stk  { name, phone, items: {early, couple, group} }
// Works out the price on the server, sends the M-Pesa prompt, saves the order as pending.
import { getStore } from "@netlify/blobs";
import { TICKETS, priceOf, normalisePhone, stkPush, json } from "../lib/mpesa.mjs";
import { validEmail } from "../lib/email.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  let input;
  try { input = await req.json(); } catch { return json({ error: "Bad request" }, 400); }

  const name = String(input.name || "").trim().slice(0, 60);
  const phone = normalisePhone(input.phone);
  if (name.length < 2) return json({ error: "Enter your full name." }, 400);
  if (!phone) return json({ error: "Enter a valid Safaricom number, like 0712 345 678." }, 400);
  const email = String(input.email || "").trim().toLowerCase().slice(0, 120);
  if (!validEmail(email)) return json({ error: "Enter a valid email address so we can send your ticket." }, 400);

  const items = {};
  let amount = 0, admits = 0;
  for (const [id, t] of Object.entries(TICKETS)) {
    const q = Math.max(0, Math.min(20, parseInt(input.items?.[id], 10) || 0));
    if (q) { items[id] = q; amount += q * priceOf(id); admits += q * t.admits; }
  }
  if (!amount) return json({ error: "Add at least one ticket." }, 400);

  const site = process.env.URL;
  const callbackUrl = `${site}/.netlify/functions/callback?k=${encodeURIComponent(process.env.CALLBACK_SECRET || "")}`;

  let res;
  try { res = await stkPush({ amount, phone, callbackUrl }); }
  catch (e) { console.error(e); return json({ error: "Could not reach M-Pesa. Try again in a minute." }, 502); }

  if (res.ResponseCode !== "0") {
    console.error("STK rejected", res);
    return json({ error: res.errorMessage || res.ResponseDescription || "M-Pesa did not accept the request." }, 502);
  }

  const orders = getStore("orders");
  await orders.setJSON(res.CheckoutRequestID, {
    name, phone, email, items, amount, admits,
    status: "pending", created: Date.now(),
  });

  return json({ id: res.CheckoutRequestID, amount, admits });
};
