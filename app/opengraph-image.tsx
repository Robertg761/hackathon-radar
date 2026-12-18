import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { SHARE_ALT, SHARE_SIZE, ShareImage } from "./components/ShareImage";

// The preview image for shared links. Nothing here depends on a request, so
// it is rendered once at build time and served as a static file. Fonts come
// from the repo (assets/fonts: small Latin cuts of the three faces the site
// uses), never from the network.

export const alt = SHARE_ALT;
export const size = SHARE_SIZE;
export const contentType = "image/png";

const font = (file: string) =>
  readFile(join(process.cwd(), "assets/fonts", file));
const [unbounded, mono, geist] = await Promise.all([
  font("Unbounded-Bold.ttf"),
  font("JetBrainsMono-Medium.ttf"),
  font("Geist-Regular.ttf"),
]);

export default function Image() {
  return new ImageResponse(<ShareImage />, {
    ...size,
    fonts: [
      { name: "Unbounded", data: unbounded, weight: 700, style: "normal" },
      { name: "JetBrains Mono", data: mono, weight: 500, style: "normal" },
      { name: "Geist", data: geist, weight: 400, style: "normal" },
    ],
  });
}
