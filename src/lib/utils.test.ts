import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cn } from './utils'

/*
 * utils.ts repeats app.css's custom @theme names for tailwind-merge by hand.
 * If the two drift, cn() quietly drops a class: `text-2xs` read as a colour
 * would override `text-ink`. So every scale is read from app.css here, and
 * each name is checked against a member of its own group (the later one
 * wins) and of a neighbouring group (both survive).
 */
const css = readFileSync(new URL('../styles/app.css', import.meta.url), 'utf8')

function themeNames(namespace: string): string[] {
  const pattern = new RegExp(`^\\s*--${namespace}-([a-z0-9-]+):`, 'gm')
  const names = [...css.matchAll(pattern)].map((match) => match[1] ?? '')
  // An empty scale means the pattern no longer matches app.css, not that
  // there is nothing to check.
  expect(names.length).toBeGreaterThan(0)
  expect(names).not.toContain('')
  return names
}

describe('cn() knows every @theme name in app.css', () => {
  it('reads text sizes as sizes, not colours', () => {
    for (const size of themeNames('text')) {
      expect(cn('text-sm', `text-${size}`)).toBe(`text-${size}`)
      expect(cn('text-ink', `text-${size}`)).toBe(`text-ink text-${size}`)
    }
  })

  it('reads leading, tracking and shadow names as their own groups', () => {
    for (const leading of themeNames('leading')) {
      expect(cn('leading-none', `leading-${leading}`)).toBe(`leading-${leading}`)
    }
    for (const tracking of themeNames('tracking')) {
      expect(cn('tracking-normal', `tracking-${tracking}`)).toBe(`tracking-${tracking}`)
    }
    for (const shadow of themeNames('shadow')) {
      expect(cn('shadow-pop', `shadow-${shadow}`)).toBe(`shadow-${shadow}`)
      expect(cn('shadow-ink', `shadow-${shadow}`)).toBe(`shadow-ink shadow-${shadow}`)
    }
  })

  it('reads font names as families, not weights', () => {
    for (const font of themeNames('font')) {
      expect(cn('font-sans', `font-${font}`)).toBe(`font-${font}`)
      expect(cn('font-semibold', `font-${font}`)).toBe(`font-semibold font-${font}`)
    }
  })

  it('reads container, ease and animate names as their own groups', () => {
    for (const container of themeNames('container')) {
      expect(cn('max-w-md', `max-w-${container}`)).toBe(`max-w-${container}`)
    }
    for (const ease of themeNames('ease')) {
      expect(cn('ease-linear', `ease-${ease}`)).toBe(`ease-${ease}`)
    }
    for (const animate of themeNames('animate')) {
      expect(cn('animate-none', `animate-${animate}`)).toBe(`animate-${animate}`)
    }
  })
})
