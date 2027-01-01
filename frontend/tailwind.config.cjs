/** @type {import('tailwindcss').Config} */
module.exports = {
  content: { relative: true, files: ['./src/components/**/*.tsx', './src/pages/**/*.tsx'] },
  corePlugins: { preflight: false },
  theme: {
    extend: {
      borderRadius: { control: 'var(--radius-control)', surface: 'var(--radius)' },
      colors: {
        background: 'var(--page)',
        foreground: 'var(--ink)',
        card: { DEFAULT: 'var(--card)', foreground: 'var(--ink)' },
        primary: { DEFAULT: 'var(--accent)', foreground: 'var(--on)' },
        secondary: { DEFAULT: 'var(--field)', foreground: 'var(--ink)' },
        accent: { DEFAULT: 'var(--active)', foreground: 'var(--accent)' },
        destructive: { DEFAULT: 'var(--err)', foreground: 'var(--bad)' },
        muted: { DEFAULT: 'var(--field)', foreground: 'var(--dim)' },
        input: 'var(--theme-control-track)',
        border: 'var(--rail)',
        ring: 'var(--accent)'
      }
    }
  }
};
