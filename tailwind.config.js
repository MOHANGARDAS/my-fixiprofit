/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Brand accent — refined emerald (stock = green tick).
        primary: {
          50: '#ecfdf5',
          100: '#d1fae5',
          200: '#a7f3d0',
          300: '#6ee7b7',
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
          800: '#065f46',
          900: '#064e3b',
          950: '#022c22',
        },
        // Neutral "ink" scale — cool blue-tinted greys, dark-first.
        // Small numbers are light text, big numbers are dark surfaces.
        dark: {
          50: '#f7fafd',
          100: '#eef3fa',
          200: '#e0e8f3',
          300: '#c8d4e3',
          400: '#a3b2c6',
          500: '#8595ab',
          600: '#4a5b70',
          700: '#22303f',
          800: '#131c27',
          900: '#0d141d',
          950: '#070b10',
        },
        // Status colours are semantic only — never decoration.
        accent: {
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.04em' }],
      },
      borderRadius: {
        lg: '10px',
        xl: '14px',
        '2xl': '18px',
        '3xl': '24px',
      },
      boxShadow: {
        card: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 18px 40px -28px rgba(0,0,0,0.9)',
        raised: '0 24px 60px -32px rgba(0,0,0,0.95)',
        glow: '0 10px 30px -12px rgba(16,185,129,0.45)',
      },
      spacing: {
        'safe': 'env(safe-area-inset-bottom)',
      },
      keyframes: {
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        popIn: {
          '0%': { opacity: '0', transform: 'scale(0.96)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      animation: {
        slideUp: 'slideUp 0.22s cubic-bezier(0.16, 1, 0.3, 1) both',
        fadeIn: 'fadeIn 0.18s ease-out both',
        popIn: 'popIn 0.18s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
      transitionTimingFunction: {
        smooth: 'cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
};
