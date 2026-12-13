/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F4F7FB',
        surface: '#FFFFFF',
        navy: '#0F172A',
        cobalt: {
          DEFAULT: '#2563EB',
          hover: '#1D4ED8',
          soft: '#EFF6FF',
        },
        cyan: {
          tech: '#06B6D4',
          soft: '#ECFEFF',
        },
        emerald: {
          tech: '#10B981',
          soft: '#ECFDF5',
        },
        slate: {
          border: '#E2E8F0',
          muted: '#64748B',
        },
      },
      fontFamily: {
        heading: ['"Plus Jakarta Sans"', 'sans-serif'],
        sans: ['"Inter"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
};
