import { MantineProvider } from '@mantine/core';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { mantineTheme } from '../styles/theme';
import { queryClient } from '../data/queryClient';

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={mantineTheme}>{children}</MantineProvider>
    </QueryClientProvider>
  );
}
