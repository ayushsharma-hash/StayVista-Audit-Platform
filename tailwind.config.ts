import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F6F2EA",
        sand: "#EFE9DD",
        line: "#E4DDCF",
        ink: "#1E2320",
        muted: "#5E645D",
        brand: { DEFAULT: "#1F4D3A", dark: "#163829", soft: "#E6EEE8" },
        pass: { DEFAULT: "#2F6B4A", soft: "#E3EFE7" },
        partial: { DEFAULT: "#9A6412", soft: "#F6ECD8" },
        fail: { DEFAULT: "#A63D2E", soft: "#F6E3DF" },
        na: { DEFAULT: "#5E645D", soft: "#ECEAE4" },
      },
      fontFamily: {
        serif: ["Iowan Old Style", "Palatino Linotype", "Palatino", "Georgia", "serif"],
        sans: ["ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
      },
      boxShadow: { card: "0 1px 2px rgba(30,35,32,0.04), 0 1px 1px rgba(30,35,32,0.03)" },
    },
  },
  plugins: [],
};
export default config;
