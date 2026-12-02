import { Cormorant_Garamond, Dancing_Script, Great_Vibes } from "next/font/google";

const dancingScript = Dancing_Script({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  display: "swap",
  preload: false,
  variable: "--font-dancing-script",
  fallback: ["Brush Script MT", "cursive"],
});

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  style: ["normal", "italic"],
  display: "swap",
  preload: false,
  variable: "--font-cormorant",
  fallback: ["Georgia", "serif"],
});

const greatVibes = Great_Vibes({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  preload: false,
  variable: "--font-great-vibes",
  fallback: ["cursive"],
});

/** CSS variables for the wedding faces. The files download only where a page uses them. */
export const weddingFontVariables = `${dancingScript.variable} ${cormorant.variable} ${greatVibes.variable}`;
