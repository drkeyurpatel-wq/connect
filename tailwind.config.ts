import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#0f766e',
          fg: '#ffffff',
        },
        // The ground behind the network line and the wall screens.
        ink: { 950: '#04201f', 900: '#072b2a', 800: '#0c3b39', 700: '#155350', 600: '#22716c' },
        // Everything written or prepared by the AI layer wears the blue of the Health1 logo, and nothing else does.
        ai: { 50: '#f1f6fd', 100: '#dfeafa', 200: '#c3d8f4', 600: '#2563b8', 700: '#1d4f9c', 800: '#173f7d' },
        // One step darker than the usual grey, so that small grey text is readable on white, on the ground and on tinted rows (at least 4.9 : 1).
        slate: { 500: '#5b6b80' },
        line: '#e2e8ea',
        ground: '#f3f6f6',
      },
      // Fixed sizes for the dense work screens.
      fontSize: {
        tiny: ['11px', '15px'], grid: ['13px', '18px'], head: ['14px', '20px'], name: ['16px', '22px'], num: ['18px', '24px'],
        // The everyday sizes follow the device: roomy on a phone, dense on a computer (see .dense in globals.css).
        sm: ['var(--t-sm)', 'var(--l-sm)'], base: ['var(--t-base)', 'var(--l-base)'], lg: ['var(--t-lg)', 'var(--l-lg)'], '2xl': ['var(--t-2xl)', 'var(--l-2xl)'],
      },
      height: { 11: 'var(--tap-11)', 12: 'var(--tap-12)', 14: 'var(--tap-14)' },
      minHeight: { 11: 'var(--tap-11)', 12: 'var(--tap-12)', 14: 'var(--tap-14)' },
      width: { 11: 'var(--tap-11)', 12: 'var(--tap-12)', 14: 'var(--tap-14)' },
      minWidth: { 11: 'var(--tap-11)', 12: 'var(--tap-12)', 14: 'var(--tap-14)' },
    },
  },
  plugins: [],
};

export default config;
