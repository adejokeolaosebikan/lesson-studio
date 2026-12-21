import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "./studio.css";
import "@/components/accounts.css";
import "@/components/authoring.css";
import "@/components/review.css";

// Fonts are kept in app/fonts and loaded from there, not downloaded from Google when the page is built. A failed download used to
// leave a stand-in font and a faked bold, which looked blurry; this also means the video maker always has the same fonts.
// The slide fonts are the ones a template can choose (lib/theme.ts lists them).
const jakarta = localFont({
  variable: "--font-jakarta",
  display: "swap",
  src: [
    { path: "./fonts/plus-jakarta-sans-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/plus-jakarta-sans-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/plus-jakarta-sans-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/plus-jakarta-sans-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/plus-jakarta-sans-800.woff2", weight: "800", style: "normal" },
  ],
});

const montserrat = localFont({
  variable: "--font-montserrat",
  display: "swap",
  src: [
    { path: "./fonts/montserrat-300.woff2", weight: "300", style: "normal" },
    { path: "./fonts/montserrat-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/montserrat-700.woff2", weight: "700", style: "normal" },
  ],
});

const openSans = localFont({
  variable: "--font-opensans",
  display: "swap",
  src: [
    { path: "./fonts/open-sans-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/open-sans-700.woff2", weight: "700", style: "normal" },
  ],
});

const inter = localFont({
  variable: "--font-inter",
  display: "swap",
  src: [
    { path: "./fonts/inter-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/inter-700.woff2", weight: "700", style: "normal" },
  ],
});

const poppins = localFont({
  variable: "--font-poppins",
  display: "swap",
  src: [
    { path: "./fonts/poppins-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/poppins-700.woff2", weight: "700", style: "normal" },
  ],
});

const lato = localFont({
  variable: "--font-lato",
  display: "swap",
  src: [
    { path: "./fonts/lato-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/lato-700.woff2", weight: "700", style: "normal" },
  ],
});

const roboto = localFont({
  variable: "--font-roboto",
  display: "swap",
  src: [
    { path: "./fonts/roboto-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/roboto-700.woff2", weight: "700", style: "normal" },
  ],
});

const nunito = localFont({
  variable: "--font-nunito",
  display: "swap",
  src: [
    { path: "./fonts/nunito-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/nunito-700.woff2", weight: "700", style: "normal" },
  ],
});

const raleway = localFont({
  variable: "--font-raleway",
  display: "swap",
  src: [
    { path: "./fonts/raleway-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/raleway-700.woff2", weight: "700", style: "normal" },
  ],
});

const playfair = localFont({
  variable: "--font-playfair",
  display: "swap",
  src: [
    { path: "./fonts/playfair-display-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/playfair-display-700.woff2", weight: "700", style: "normal" },
  ],
});

const merriweather = localFont({
  variable: "--font-merriweather",
  display: "swap",
  src: [
    { path: "./fonts/merriweather-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/merriweather-700.woff2", weight: "700", style: "normal" },
  ],
});

export const metadata: Metadata = {
  title: "Lesson Studio",
  description: "Turn an idea into a narrated micro-lesson video.",
};

export const viewport: Viewport = {
  themeColor: "#15161a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${montserrat.variable} ${openSans.variable} ${inter.variable} ${poppins.variable} ${lato.variable} ${roboto.variable} ${nunito.variable} ${raleway.variable} ${playfair.variable} ${merriweather.variable} h-full antialiased`}>
      <body className="relative min-h-full">
        {children}
      </body>
    </html>
  );
}
