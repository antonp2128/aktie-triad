const v = (n) => `rgb(var(--${n}) / <alpha-value>)`;
module.exports = {
  content: ['./web/**/*.{js,jsx}'],
  safelist: ['text-pass', 'text-warn', 'text-fail'],
  theme: {
    extend: {
      colors: { bg: v('bg'), card: v('card'), ink: v('ink'), muted: v('muted'), line: v('line'), primary: v('primary'), pass: v('pass'), warn: v('warn'), fail: v('fail') },
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
    },
  },
};
