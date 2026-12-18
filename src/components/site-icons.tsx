/** Glyphs more than one part of the storefront draws. Inline SVG, stroked with currentColor. */

/**
 * Four tiles: the catalogue. The link page's "Үсний бүтээгдэхүүн" row and
 * the site menu's "Бүтээгдэхүүн" row show it in front of the words.
 */
export function ProductsIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="17.5"
      height="20"
      viewBox="0 0 21 24"
      fill="none"
      aria-hidden
    >
      <rect x="3" y="4.5" width="6" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="12" y="4.5" width="6" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3" y="13.5" width="6" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.8" />
      <rect x="12" y="13.5" width="6" height="6" rx="0.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/** Drawn here because lucide no longer ships brand marks. */
export function InstagramIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="16.8" cy="7.2" r="0.6" fill="currentColor" />
    </svg>
  )
}
