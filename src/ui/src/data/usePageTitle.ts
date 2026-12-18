import { useEffect } from 'react';

// Browser tab title: most specific first, then ancestors.
export function usePageTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
