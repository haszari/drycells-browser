import { createTheme } from '@mantine/core';

// Beige paper + C64 primaries, flat (D17). Tokens mirror index.scss.
export const mantineTheme = createTheme({
  fontFamily: 'system-ui, Avenir, Helvetica, Arial, sans-serif',
  fontFamilyMonospace:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  headings: { fontFamily: 'system-ui, Avenir, Helvetica, Arial, sans-serif' },
  primaryColor: 'accent',
  defaultRadius: 4,
  white: '#f3edde',
  black: '#3b3628',
  colors: {
    accent: [
      '#f5f0e6', '#e7dfcf', '#d0c4a9', '#b3a383', '#93825f',
      '#74623f', '#2e2a22', '#262219', '#1c1915', '#14120e',
    ],
    gray: [
      '#f3edde', '#ece5d3', '#e2dac6', '#d3cab3', '#b8ad93',
      '#9a8f78', '#8b8270', '#6f6757', '#554e42', '#3b3628',
    ],
  },
});
