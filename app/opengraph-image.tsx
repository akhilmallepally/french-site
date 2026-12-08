import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// The site-wide social image (Open Graph and, through the layout's twitter card, X). Built once at
// build time. Colours are the tokens in app/globals.css; the fonts are the site's own (Fraunces for
// headings, Inter for text), kept as .woff in assets/fonts because ImageResponse can't read woff2.

export const alt = "French Properly: Learn French properly, from A1 to C2";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CREAM = "#faf6ef";
const INK = "#1c2333";
const TERRACOTTA = "#c8432b";
const BORDER = "#e8dfd0";

// Read once when the module loads (as in the Next.js docs), so the image itself does no I/O.
const [fraunces, inter] = await Promise.all([
  readFile(join(process.cwd(), "assets/fonts/fraunces-latin-600.woff")),
  readFile(join(process.cwd(), "assets/fonts/inter-latin-400.woff")),
]);

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 96px",
          background: CREAM,
          borderBottom: `16px solid ${TERRACOTTA}`,
          color: INK,
        }}
      >
        <div style={{ display: "flex", fontFamily: "Fraunces", fontSize: 112, fontWeight: 600, letterSpacing: -2 }}>
          French Properly<span style={{ color: TERRACOTTA }}>.</span>
        </div>
        <div style={{ width: 120, height: 4, background: BORDER, margin: "36px 0" }} />
        <div style={{ fontFamily: "Inter", fontSize: 48, color: INK }}>Learn French properly, from A1 to C2</div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Fraunces", data: fraunces, style: "normal", weight: 600 },
        { name: "Inter", data: inter, style: "normal", weight: 400 },
      ],
    },
  );
}
