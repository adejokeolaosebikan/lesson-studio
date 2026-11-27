import type { Metadata, Viewport } from "next";
import { Inter, Lato, Merriweather, Montserrat, Nunito, Open_Sans, Plus_Jakarta_Sans, Playfair_Display, Poppins, Raleway, Roboto } from "next/font/google";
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
// More slide fonts a template can choose (lib/theme.ts lists them). Each is loaded by the app so the video maker has it too.
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], weight: ["400", "700"] });
const poppins = Poppins({ variable: "--font-poppins", subsets: ["latin"], weight: ["400", "700"] });
const lato = Lato({ variable: "--font-lato", subsets: ["latin"], weight: ["400", "700"] });
const roboto = Roboto({ variable: "--font-roboto", subsets: ["latin"], weight: ["400", "700"] });
const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"], weight: ["400", "700"] });
const raleway = Raleway({ variable: "--font-raleway", subsets: ["latin"], weight: ["400", "700"] });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], weight: ["400", "700"] });
const merriweather = Merriweather({ variable: "--font-merriweather", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  title: "Lesson Studio",
  description: "Turn an idea into a narrated micro-lesson video.",
};

export const viewport: Viewport = {
  themeColor: "#3f73ec",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${montserrat.variable} ${openSans.variable} ${inter.variable} ${poppins.variable} ${lato.variable} ${roboto.variable} ${nunito.variable} ${raleway.variable} ${playfair.variable} ${merriweather.variable} h-full antialiased`}>
      <body className="relative min-h-full overflow-x-hidden">
        <Backdrop />
        {children}
      </body>
    </html>
  );
}
