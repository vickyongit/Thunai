/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './index.html',
    './src/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#f0fdfa',
          100: '#ccfbf1',
          200: '#99f6e4',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
          800: '#115e59',
        },
        surface: {
          DEFAULT: '#ffffff',
          muted: '#f8fafc',
          subtle: '#f1f5f9',
        },
        status: {
          taken: {
            bg: '#dcfce7',
            border: '#86efac',
            text: '#166534',
          },
          pending: {
            bg: '#fef3c7',
            border: '#fcd34d',
            text: '#92400e',
          },
          missed: {
            bg: '#fee2e2',
            border: '#fca5a5',
            text: '#991b1b',
          },
        },
      },
      fontSize: {
        base: ['1rem', { lineHeight: '1.5' }],
      },
      minHeight: {
        touch: '48px',
      },
      minWidth: {
        touch: '48px',
      },
    },
  },
  plugins: [],
}
