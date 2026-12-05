// Emails the QR ticket to the buyer once M-Pesa confirms payment.
// Sends from a Gmail account using an App Password (set in Netlify, never in this file):
//   GMAIL_USER          e.g. kitalecolourfest@gmail.com
//   GMAIL_APP_PASSWORD  16-character app password from myaccount.google.com/apppasswords
import nodemailer from "nodemailer";
import QRCode from "qrcode";
import { TICKETS } from "./mpesa.mjs";
import { PTG_LOGO_B64 } from "./ptglogo.mjs";

export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || "").trim());

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const kes = (n) => "KES " + Number(n).toLocaleString("en-KE");

// Same QR content as the ticket shown on the website.
export const qrData = (o) => ["KCF", o.ticket, o.name, o.admits, o.receipt || ""].join("|");

export async function sendTicketEmail(order, orderId) {
  if (!order.email) return false;
  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) throw new Error("GMAIL_USER or GMAIL_APP_PASSWORD is not set for Functions");

  const png = await QRCode.toBuffer(qrData(order), { width: 440, margin: 2, errorCorrectionLevel: "M" });
  const items = Object.entries(order.items || {}).map(([id, q]) => `${q} × ${TICKETS[id]?.name || id}`).join(", ");
  const link = `${process.env.URL || "https://kitalecolourfest.netlify.app"}/?t=${encodeURIComponent(orderId)}#tickets`;

  const html = `<!doctype html><html><body style="margin:0;background:#f4f1f8;font-family:Arial,Helvetica,sans-serif;color:#1C1430">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:linear-gradient(135deg,#E0147C,#140E22 55%,#00A3A3);background-color:#E0147C;padding:28px 28px 22px;color:#fff">
<div style="font-size:28px;font-weight:800;line-height:1.1">Kitale Colour Festival</div>
<div style="font-size:15px;margin-top:6px">#KutelezaEdition · Sun 20 Dec 2026 · 10am–8pm · Ndura Complex, Kitale</div>
</td></tr>
<tr><td align="center" style="padding:18px 28px 0">
<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#5D5570;font-weight:700">PTG Ticketing</div>
<img src="cid:ptglogo" width="180" height="73" alt="PTG – Get It Done" style="display:block;margin:8px auto 0">
<div style="font-size:12px;color:#5D5570;margin-top:6px">Official sponsor &amp; transport partner</div>
</td></tr>
<tr><td align="center" style="padding:26px 28px 8px">
<div style="font-size:16px">Hi ${esc(order.name)}, your payment is confirmed. This is your ticket.</div>
<img src="cid:ticketqr" width="220" height="220" alt="Ticket QR code" style="display:block;margin:20px auto 10px">
<div style="font-size:26px;font-weight:800;color:#E0147C">${esc(order.ticket)}</div>
<div style="font-size:18px;font-weight:700;margin-top:6px">${esc(order.name)}</div>
<div style="font-size:15px;margin-top:6px">${esc(items)} · ${kes(order.amount)}</div>
<div style="font-size:20px;font-weight:800;color:#00A3A3;margin-top:10px">ADMITS ${order.admits}</div>
<div style="font-size:13px;color:#5D5570;margin-top:8px">M-Pesa ${esc(order.receipt || "")} · One scan per ticket</div>
</td></tr>
<tr><td style="padding:18px 28px 26px;font-size:14px;line-height:1.5">
<p style="margin:0 0 10px">Show this QR code at the gate, on your phone or printed. Kids under 6 enter free.</p>
<p style="margin:0 0 10px"><a href="${esc(link)}" style="color:#E0147C;font-weight:700">Open your ticket online</a> to download it as an image.</p>
<p style="margin:0 0 10px;color:#5D5570">Questions? WhatsApp 0717 396 561.</p>
<p style="margin:0;color:#5D5570">Getting there? Ride with PTG: ptgtravels.com · 0709 801 000.</p>
</td></tr></table>
<div style="font-size:12px;color:#8a8299;margin-top:14px">PTG Ticketing · Bass House Ent &amp; PM Audio Events</div>
</td></tr></table></body></html>`;

  const text = [
    `Hi ${order.name}, your payment is confirmed.`,
    ``,
    `Ticket: ${order.ticket}`,
    `${items} · ${kes(order.amount)}`,
    `Admits ${order.admits}`,
    `M-Pesa receipt: ${order.receipt || ""}`,
    ``,
    `Kitale Colour Festival · Sun 20 Dec 2026 · 10am–8pm · Ndura Complex, Kitale`,
    `Show the attached QR code at the gate. Kids under 6 enter free.`,
    `Your ticket online: ${link}`,
    `Questions? WhatsApp 0717 396 561.`,
    ``,
    `PTG Ticketing · PTG is our official sponsor & transport partner (ptgtravels.com · 0709 801 000).`,
  ].join("\n");

  const transport = nodemailer.createTransport({
    service: "gmail",
    // App passwords are shown with spaces; Gmail wants the 16 letters only.
    auth: { user: String(process.env.GMAIL_USER).trim(), pass: String(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, "") },
  });
  await transport.sendMail({
    from: `"PTG Ticketing · Kitale Colour Fest" <${process.env.GMAIL_USER}>`,
    to: order.email,
    subject: `Your PTG ticket ${order.ticket} · Kitale Colour Festival`,
    text,
    html,
    attachments: [
      { filename: `${order.ticket}-qr.png`, content: png, cid: "ticketqr" },
      { filename: "ptg-logo.png", content: Buffer.from(PTG_LOGO_B64, "base64"), cid: "ptglogo" },
    ],
  });
  return true;
}

// Sends the email once per order and records the result on the order.
// Returns "" on success, or the error text.
export async function emailOnce(orders, id, order) {
  if (order.status !== "paid" || order.emailed || !order.email) return "";
  try {
    if (await sendTicketEmail(order, id)) {
      order.emailed = Date.now();
      await orders.setJSON(id, order);
    }
    return "";
  } catch (e) {
    const msg = String(e?.message || e);
    console.error("Ticket email failed", msg);
    return msg;
  }
}
