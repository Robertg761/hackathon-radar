import type { Metadata, Viewport } from "next";
import { Geist, JetBrains_Mono, Unbounded } from "next/font/google";
import "./globals.css";
import { ConvexClientProvider } from "./ConvexClientProvider";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-jb-mono", subsets: ["latin"] });
const display = Unbounded({
  variable: "--font-unbounded",
  subsets: ["latin"],
  weight: ["500", "700", "800"],
});

const title = "Hackathon Radar";
const description =
  "Finds hackathons that fit you, explains every score, and shows new matches live.";
const pitch = "Hackathon Radar: hackathons that fit you, found live";

// The share image and the icons are files beside this one (opengraph-image,
// icon.svg, apple-icon, favicon.ico); Next.js adds their tags. `metadataBase`
// makes their URLs absolute, which link previews require.
export const metadata: Metadata = {
  metadataBase: new URL("https://hackathon-radar-six.vercel.app"),
  title,
  description,
  applicationName: title,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: title,
    title: pitch,
    description,
  },
  twitter: {
    card: "summary_large_image",
    title: pitch,
    description,
  },
};

export const viewport: Viewport = { themeColor: "#04070a" };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable} ${display.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-ink text-zinc-100">
        <ConvexClientProvider>{children}</ConvexClientProvider>
      </body>
    </html>
  );
}
