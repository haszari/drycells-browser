import { createTheme } from '@mantine/core';

// Beige paper + soft C64, flat (D17). Tokens mirror index.scss.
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
      '#eef0f8', '#dfe3f0', '#c5cce4', '#a8b2d6', '#8b98c7',
      '#6f7fb8', '#5c6ba3', '#4a5787', '#3a446b', '#2c3350',
    ],
    gray: [
      '#f3edde', '#ece5d3', '#e2dac6', '#d3cab3', '#b8ad93',
      '#9a8f78', '#8b8270', '#6f6757', '#554e42', '#3b3628',
    ],
  },
});
