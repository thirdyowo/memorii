import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const OUT = resolve('public/icons')
mkdirSync(OUT, { recursive: true })

const ACCENT = [100, 122, 112]
const WHITE = [255, 255, 255]

function crc32(buf) {
  let crc = 0xffffffff
  for (const byte of buf) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const name = Buffer.from(type, 'ascii')
  const body = Buffer.concat([name, data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

function writePng(path, size, pixels) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 4
      const dst = row + 1 + x * 4
      raw[dst] = pixels[src]
      raw[dst + 1] = pixels[src + 1]
      raw[dst + 2] = pixels[src + 2]
      raw[dst + 3] = pixels[src + 3]
    }
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
  writeFileSync(path, png)
}

function inRoundedRect(x, y, size, radius) {
  const cx = Math.min(Math.max(x, radius), size - radius)
  const cy = Math.min(Math.max(y, radius), size - radius)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= radius * radius
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2))
  const x = ax + t * dx
  const y = ay + t * dy
  return Math.hypot(px - x, py - y)
}

function buildIcon(size, { rounded = true, safe = 1 } = {}) {
  const pixels = Buffer.alloc(size * size * 4)
  const radius = rounded ? size * 0.225 : 0
  const inset = size * (1 - safe) * 0.5
  const scale = size * safe
  const pts = [
    [0.26, 0.70],
    [0.26, 0.31],
    [0.50, 0.57],
    [0.74, 0.31],
    [0.74, 0.70],
  ].map(([x, y]) => [inset + x * scale, inset + y * scale])
  const stroke = scale * 0.085
  const samples = 4

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bg = 0
      let glyph = 0
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = x + (sx + 0.5) / samples
          const py = y + (sy + 0.5) / samples
          if (!rounded || inRoundedRect(px, py, size, radius)) bg++
          let inside = false
          for (let i = 0; i < pts.length - 1; i++) {
            if (distToSegment(px, py, ...pts[i], ...pts[i + 1]) <= stroke) {
              inside = true
              break
            }
          }
          if (inside) glyph++
        }
      }
      const total = samples * samples
      const bgA = bg / total
      const glyphA = glyph / total
      const out = []
      for (let c = 0; c < 3; c++) {
        const base = ACCENT[c] * bgA
        out.push(Math.round(base * (1 - glyphA) + WHITE[c] * glyphA))
      }
      const idx = (y * size + x) * 4
      pixels[idx] = out[0]
      pixels[idx + 1] = out[1]
      pixels[idx + 2] = out[2]
      pixels[idx + 3] = Math.round(bgA * 255)
    }
  }
  return pixels
}

writePng(resolve(OUT, 'icon-192.png'), 192, buildIcon(192))
writePng(resolve(OUT, 'icon-512.png'), 512, buildIcon(512))
writePng(resolve(OUT, 'maskable-192.png'), 192, buildIcon(192, { rounded: false, safe: 0.72 }))
writePng(resolve(OUT, 'maskable-512.png'), 512, buildIcon(512, { rounded: false, safe: 0.72 }))
writePng(resolve(OUT, 'apple-touch-icon.png'), 180, buildIcon(180, { rounded: false, safe: 0.86 }))

writeFileSync(
  resolve('public', 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#647A70"/><path d="M16 45V20l16 15 16-15v25" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`,
)

console.log('Generated icons in public/icons')
