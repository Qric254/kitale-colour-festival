// Serves the PTG logo at /ptg-logo.png for the website and the canvas ticket.
import { PTG_LOGO_B64 } from "../lib/ptglogo.mjs";

const png = Buffer.from(PTG_LOGO_B64, "base64");

export default async () =>
  new Response(png, {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
  });

export const config = { path: "/ptg-logo.png" };
