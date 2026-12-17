import { ImageResponse } from "next/og";
import { RadarMark } from "./components/RadarMark";

// Home-screen icon: the radar mark on the page's ink field. Rendered once at
// build time; it has no text, so it needs no fonts.

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#04070a",
        }}
      >
        <RadarMark size={140} />
      </div>
    ),
    size,
  );
}
