/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#D9584C',
          soft: '#FCEDEA',
          deep: '#B2413A',
        },
        // 暖灰阶：采用 Tailwind stone 系（中性偏暖，不泛黄），避免沙尘感
        gray: {
          50: '#FAFAF9',
          100: '#F5F5F4',
          200: '#E7E5E4',
          300: '#D6D3D1',
          400: '#A8A29E',
          500: '#78716C',
          600: '#57534E',
          700: '#44403C',
          800: '#292524',
          900: '#1C1917',
        },
        sun: {
          DEFAULT: '#F5A623',
          soft: '#FFF3DF',
        },
        muted: {
          DEFAULT: '#6B7280',
          soft: '#F3F4F6',
        },
        canvas: {
          light: '#F9FAFB',
          surface: '#FFFFFF',
          dark: '#111827',
          'surface-dark': '#1F2937',
        },
      },
      fontFamily: {
        sans: [
          'PingFang SC',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'Hiragino Sans GB',
          'Microsoft YaHei',
          'sans-serif',
        ],
      },
      boxShadow: {
        soft: '0 10px 32px -18px rgba(28, 25, 23, 0.14)',
        lift: '0 18px 48px -20px rgba(217, 88, 76, 0.26)',
      },
      borderRadius: {
        card: '0.875rem',
      },
      transitionDuration: {
        200: '200ms',
      },
    },
  },
  plugins: [],
}
