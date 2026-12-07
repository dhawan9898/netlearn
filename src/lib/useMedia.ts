import { useSyncExternalStore } from 'react';

/** Live result of a CSS media query (false during SSR or when matchMedia is missing). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query) : null;
      m?.addEventListener('change', cb);
      return () => m?.removeEventListener('change', cb);
    },
    () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
    () => false,
  );
}

/** Phone-sized screen (either orientation). Matches the CSS breakpoint used for the mobile layout. */
export const PHONE_QUERY = '(max-width: 640px), (max-height: 500px) and (pointer: coarse)';
export const PORTRAIT_PHONE_QUERY = '(max-width: 640px) and (orientation: portrait)';
