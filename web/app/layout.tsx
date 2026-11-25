import type { Metadata, Viewport } from "next";
import { Montserrat, Open_Sans, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import Backdrop from "@/components/Backdrop";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

// Slide fonts, from the Found42 template
const montserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], weight: ["300", "400", "700"] });
const openSans = Open_Sans({ variable: "--font-opensans", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Lesson Studio",
  description: "Turn an idea into a narrated micro-lesson video.",
};

export const viewport: Viewport = {
  themeColor: "#3f73ec",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${montserrat.variable} ${openSans.variable} h-full antialiased`}>
      <body className="relative min-h-full overflow-x-hidden">
        <Backdrop />
        {children}
      </body>
    </html>
  );
}
