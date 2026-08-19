/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ["Source Serif 4", "Georgia", "serif"],
        ui: ["IBM Plex Sans", "system-ui", "sans-serif"],
      },
      colors: {
        ink: "#1c1917",
        paper: "#f5f0e8",
        brass: "#9a7b4f",
      },
    },
  },
  plugins: [],
};
