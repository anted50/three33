import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * tailwind-merge needs app.css's @theme names that it cannot infer, or it
 * puts them in the wrong group: `leading-cozy` would not replace
 * `leading-none`, and `font-system` would be read as a weight. T-shirt
 * sizes (`text-3xs`, `text-md`) and breakpoint prefixes it reads on its own.
 * utils.test.ts checks every name in app.css against this list.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      leading: ['tighter', 'cozy'],
      tracking: ['caps', 'caps-wide'],
      shadow: ['pop', 'card', 'card-hover', 'panel'],
      font: ['system', 'display'],
      container: ['page', 'copy'],
      ease: ['spring', 'out-expo'],
      animate: [
        'rise-in',
        'fade-in',
        'drawer-in',
        'drawer-in-left',
        'drawer-out-left',
        'fade-out',
        'menu-item-in',
        'close-in',
        'badge-pop',
        'copy-pop',
        'copy-draw',
        'menu-in',
        'burger-in',
        'blink',
        'shimmer',
      ],
    },
  },
})

/** Joins class names and lets a later utility win over an earlier one. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
