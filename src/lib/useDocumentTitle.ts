import { useEffect } from 'react';

export function useDocumentTitle(title?: string) {
  useEffect(() => {
    document.title = title ? `${title} · NetLearn` : 'NetLearn · Learn networking in depth';
  }, [title]);
}
