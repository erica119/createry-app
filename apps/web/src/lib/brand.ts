// Creator brand colors drive buttons and headers that carry white text.
// A creator can pick any color, so darken it until white text on it stays readable (WCAG 4.5:1).

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

const toHex = (rgb: [number, number, number]) => '#' + rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')

/** The creator's color, darkened only as much as needed for white text to read on it. */
export function readableBrandColor(hex: string | null | undefined, fallback = '#B8401B'): string {
  let rgb = parseHex(hex || '') || parseHex(fallback)!
  for (let i = 0; i < 20 && (1.05 / (luminance(rgb) + 0.05)) < 4.5; i++) {
    rgb = rgb.map(c => c * 0.9) as [number, number, number]
  }
  return toHex(rgb)
}

/** A darker shade of a color, for hover states. */
export function darkerShade(hex: string, factor = 0.8): string {
  const rgb = parseHex(hex)
  return rgb ? toHex(rgb.map(c => c * factor) as [number, number, number]) : hex
}

/** A soft tint of a color, for backgrounds. */
export function tint(hex: string, alpha = 0.12): string {
  const rgb = parseHex(hex)
  return rgb ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})` : hex
}

/** Sets the app-wide brand CSS variables from a creator color. */
export function applyBrandColor(color: string | null | undefined) {
  const brand = readableBrandColor(color)
  const root = document.documentElement
  root.style.setProperty('--brand-color', brand)
  root.style.setProperty('--color-primary', brand)
  root.style.setProperty('--color-primary-dark', darkerShade(brand))
  root.style.setProperty('--color-primary-light', tint(brand, 0.15))
}
