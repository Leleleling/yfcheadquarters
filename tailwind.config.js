/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#C96A5E',
          soft: '#F9EDE6',
          deep: '#A65146',
        },
        // 暖灰阶：整体替换冷灰，避免页面偏冷清
        gray: {
          50: '#FBF9F6',
          100: '#F5F1EB',
          200: '#E9E2D8',
          300: '#D8CEC0',
          400: '#B5A99B',
          500: '#968A7C',
          600: '#7B6F62',
          700: '#62584D',
          800: '#4C443B',
          900: '#352F29',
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
        soft: '0 10px 32px -18px rgba(107, 78, 58, 0.20)',
        lift: '0 18px 48px -20px rgba(201, 106, 94, 0.30)',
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
