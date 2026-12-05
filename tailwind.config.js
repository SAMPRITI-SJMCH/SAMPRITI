/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#F0F4F9',
          100: '#DCE5F1',
          200: '#B8CAE3',
          300: '#8BA8CE',
          400: '#5D82B4',
          500: '#395F95',
          600: '#274879',
          700: '#1B365D',
          800: '#122645',
          900: '#0B1A30',
          950: '#071121',
        },
        beige: {
          50: '#FCFBF8',
          100: '#F7F3EB',
          200: '#EFE7D8',
          300: '#E3D5BC',
          400: '#D1BC98',
          500: '#BC9E6F',
          600: '#A38252',
          700: '#85673F',
        },
      },
      fontFamily: {
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(11, 26, 48, 0.06), 0 1px 2px rgba(11, 26, 48, 0.04)',
        elevated: '0 10px 28px -6px rgba(11, 26, 48, 0.12), 0 4px 12px -4px rgba(11, 26, 48, 0.06)',
      },
    },
  },
  plugins: [],
};
