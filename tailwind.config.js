/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/client/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F7F8FA',
        surface: '#FFFFFF',
        ink: '#0F172A',
        muted: '#475569',
        subtle: '#E2E8F0',
        primary: {
          DEFAULT: '#1E3A5F',
          hover: '#162C49',
          light: '#EFF4F9',
        },
        risk: {
          greenFg: '#0F766E',
          greenBg: '#F0FDFA',
          greenBorder: '#99F6E4',
          yellowFg: '#B45309',
          yellowBg: '#FFFBEB',
          yellowBorder: '#FDE68A',
          redFg: '#B91C1C',
          redBg: '#FEF2F2',
          redBorder: '#FECACA',
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'sans-serif'],
        sans: ['"DM Sans"', '"Noto Sans Devanagari"', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
};
