/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Public Sans', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        canvas: 'rgb(var(--bg-canvas) / <alpha-value>)',
        surface: 'rgb(var(--bg-surface) / <alpha-value>)',
        rail: 'rgb(var(--bg-rail) / <alpha-value>)',
        inset: 'rgb(var(--bg-inset) / <alpha-value>)',
        hovertint: 'rgb(var(--bg-hover) / <alpha-value>)',
        ink: {
          DEFAULT: 'rgb(var(--text-primary) / <alpha-value>)',
          secondary: 'rgb(var(--text-secondary) / <alpha-value>)',
          muted: 'rgb(var(--text-muted) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--accent-solid) / <alpha-value>)',
          hover: 'rgb(var(--accent-hover) / <alpha-value>)',
          ink: 'rgb(var(--accent-ink) / <alpha-value>)',
          text: 'rgb(var(--accent-text) / <alpha-value>)',
        },
        /* Temporary Graphite Vault bridge for untouched Phase 4 screens */
        obsidian: {
          950: '#111214',
          900: '#17191C',
          850: '#1C1F24',
          800: '#22262C',
          700: '#2C313A',
        },
      },
      borderColor: {
        hairline: 'var(--border-subtle)',
        strong: 'var(--border-strong)',
      },
      borderRadius: {
        control: '4px',
        panel: '6px',
      },
      boxShadow: {
        floating: '0 12px 32px -8px rgba(0, 0, 0, 0.32), 0 2px 8px -2px rgba(0, 0, 0, 0.16)',
      },
      transitionTimingFunction: {
        ledger: 'cubic-bezier(0.2, 0, 0, 1)',
      },
    },
  },
  plugins: [],
};
