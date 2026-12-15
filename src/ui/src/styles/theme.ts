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
      '#f0eefb', '#ddd8f4', '#bdb2ea', '#9a8bdf', '#7765d3',
      '#5740c7', '#40318d', '#32266e', '#251b52', '#1a123c',
    ],
    gray: [
      '#f3edde', '#ece5d3', '#e2dac6', '#d3cab3', '#b8ad93',
      '#9a8f78', '#8b8270', '#6f6757', '#554e42', '#3b3628',
    ],
  },
});
