// Shared helpers for M-Pesa Express (STK push) on a Buy Goods till.
// All secrets come from Netlify environment variables. Nothing secret is in this file.

export const TICKETS = {
  early:   { name: "Single",      price: 350,  admits: 1 },
  couple:  { name: "Duo / Couple", price: 650,  admits: 2 },
  group:   { name: "Squad of 5",  price: 1600, admits: 5 },
  group10: { name: "Group of 10", price: 3300, admits: 10 },
  vvip:    { name: "VIP",         price: 1000, admits: 1 },
};

// Flash sale: Single drops to 300 from 12pm Fri 18 Dec to 1am Sat 19 Dec (East Africa Time).
export const FLASH = {
  start: Date.parse("2026-12-18T12:00:00+03:00"),
  end:   Date.parse("2026-12-19T01:00:00+03:00"),
  prices: { early: 300 },
};
export const flashOn = (now = Date.now()) => now >= FLASH.start && now < FLASH.end;
export const priceOf = (id, now = Date.now()) =>
  flashOn(now) && FLASH.prices[id] != null ? FLASH.prices[id] : TICKETS[id].price;

const env = (k) => {
  // Trim spaces, line breaks and stray quotes that sneak in when keys are pasted.
  const v = String(process.env[k] || "").trim().replace(/^["']|["']$/g, "").trim();
  if (!v) throw new Error(`Missing environment variable ${k}`);
  return v;
};

export const BASE = () =>
  String(process.env.MPESA_ENV || "").trim().toLowerCase() === "sandbox"
    ? "https://sandbox.safaricom.co.ke"
    : "https://api.safaricom.co.ke";

export function normalisePhone(raw) {
  const m = String(raw || "").replace(/[\s-]/g, "").match(/^(?:\+?254|0)([17]\d{8})$/);
  return m ? "254" + m[1] : null;
}

export function timestamp() {
  // YYYYMMDDHHmmss in East Africa Time (UTC+3)
  return new Date(Date.now() + 3 * 3600e3).toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

export function password(ts) {
  return Buffer.from(env("MPESA_SHORTCODE") + env("MPESA_PASSKEY") + ts).toString("base64");
}

export async function accessToken() {
  const auth = Buffer.from(`${env("MPESA_CONSUMER_KEY")}:${env("MPESA_CONSUMER_SECRET")}`).toString("base64");
  const r = await fetch(`${BASE()}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!r.ok) {
    const detail = (await r.text().catch(() => "")).slice(0, 300);
    throw new Error(`Token request failed (${r.status}) ${BASE()} key length ${env("MPESA_CONSUMER_KEY").length}, secret length ${env("MPESA_CONSUMER_SECRET").length}: ${detail}`);
  }
  const j = await r.json();
  return j.access_token;
}

export async function stkPush({ amount, phone, callbackUrl }) {
  const ts = timestamp();
  const body = {
    BusinessShortCode: env("MPESA_SHORTCODE"),   // Store number
    Password: password(ts),
    Timestamp: ts,
    TransactionType: "CustomerBuyGoodsOnline",
    Amount: amount,
    PartyA: phone,
    PartyB: env("MPESA_TILL"),                    // Till number customers pay to
    PhoneNumber: phone,
    CallBackURL: callbackUrl,
    AccountReference: "KCFTickets",
    TransactionDesc: "Festival tickets",
  };
  const r = await fetch(`${BASE()}/mpesa/stkpush/v1/processrequest`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json();
}

export async function stkQuery(checkoutId) {
  const ts = timestamp();
  const r = await fetch(`${BASE()}/mpesa/stkpushquery/v1/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      BusinessShortCode: env("MPESA_SHORTCODE"),
      Password: password(ts),
      Timestamp: ts,
      CheckoutRequestID: checkoutId,
    }),
  });
  return r.json();
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
