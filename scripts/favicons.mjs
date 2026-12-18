/**
 * Renders the raster favicons from public/favicon.svg, so every icon is the
 * same drawing: `node scripts/favicons.mjs`.
 *
 * The tab icons (favicon-96x96.png, favicon.ico) keep the SVG's rounded tile.
 * The home-screen icons (apple-touch-icon, the manifest's two) are the full
 * square: iOS and Android cut their own corners, and a rounded tile inside
 * their mask would show a sliver of the background at each corner.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const PUBLIC = new URL('../public/', import.meta.url)
const svg = readFileSync(new URL('favicon.svg', PUBLIC), 'utf8')
const square = svg.replace(/rx="\d+"/, 'rx="0"')
if (square === svg) throw new Error('favicon.svg has no rounded tile to square off')

async function png(source, size) {
  return sharp(Buffer.from(source), { density: 300 }).resize(size, size).png().toBuffer()
}

/** An .ico of PNG entries (Vista and later read these), smallest first. */
function ico(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(entries.length, 4)
  let offset = 6 + 16 * entries.length
  const dir = entries.map(({ size, data }) => {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0)
    e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(data.length, 8)
    e.writeUInt32LE(offset, 12)
    offset += data.length
    return e
  })
  return Buffer.concat([header, ...dir, ...entries.map((e) => e.data)])
}

const out = (name, data) => writeFileSync(new URL(name, PUBLIC), data)

out('favicon-96x96.png', await png(svg, 96))
out('favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(svg, size) })))))
out('apple-touch-icon.png', await png(square, 180))
out('web-app-manifest-192x192.png', await png(square, 192))
out('web-app-manifest-512x512.png', await png(square, 512))
console.log('favicons written')
