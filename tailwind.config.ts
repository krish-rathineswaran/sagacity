import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const config: Config = {
  darkMode: ['class'],
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  // The existing hand-written CSS already includes its own reset. Disabling
  // preflight keeps that UI intact while Tailwind utilities are added.
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        background: 'hsl(var(--sh-background) / <alpha-value>)',
        foreground: 'hsl(var(--sh-foreground) / <alpha-value>)',
        card: {
          DEFAULT: 'hsl(var(--sh-card) / <alpha-value>)',
          foreground: 'hsl(var(--sh-card-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'hsl(var(--sh-popover) / <alpha-value>)',
          foreground: 'hsl(var(--sh-popover-foreground) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'hsl(var(--sh-primary) / <alpha-value>)',
          foreground: 'hsl(var(--sh-primary-foreground) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'hsl(var(--sh-secondary) / <alpha-value>)',
          foreground: 'hsl(var(--sh-secondary-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'hsl(var(--sh-muted) / <alpha-value>)',
          foreground: 'hsl(var(--sh-muted-foreground) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'hsl(var(--sh-accent) / <alpha-value>)',
          foreground: 'hsl(var(--sh-accent-foreground) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'hsl(var(--sh-destructive) / <alpha-value>)',
          foreground: 'hsl(var(--sh-destructive-foreground) / <alpha-value>)',
        },
        border: 'hsl(var(--sh-border) / <alpha-value>)',
        input: 'hsl(var(--sh-input) / <alpha-value>)',
        ring: 'hsl(var(--sh-ring) / <alpha-value>)',
      },
      borderRadius: {
        lg: 'var(--sh-radius)',
        md: 'calc(var(--sh-radius) - 4px)',
        sm: 'calc(var(--sh-radius) - 8px)',
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  plugins: [animate],
};

export default config;
