export type RGB = readonly [number, number, number]
type Lab = readonly [number, number, number]

/** Aqua Splash: #85CED1 (confirmed by owner). */
export const TARGET: RGB = [133, 206, 209]
export const TARGET_HEX = "#85CED1"

const lin = (c: number) => {
  const v = c / 255
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

export function toLab([R, G, B]: RGB): Lab {
  const r = lin(R), g = lin(G), b = lin(B)
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047)
  const y = f(r * 0.2126 + g * 0.7152 + b * 0.0722)
  const z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

/** CIEDE2000 colour difference. */
export function deltaE([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const rad = Math.PI / 180
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)))
  const A1 = a1 * (1 + G), A2 = a2 * (1 + G)
  const c1 = Math.hypot(A1, b1), c2 = Math.hypot(A2, b2)
  let h1 = Math.atan2(b1, A1) / rad; if (h1 < 0) h1 += 360
  let h2 = Math.atan2(b2, A2) / rad; if (h2 < 0) h2 += 360
  const dL = L2 - L1, dC = c2 - c1
  let dh = h2 - h1
  if (c1 * c2 === 0) dh = 0
  else if (dh > 180) dh -= 360
  else if (dh < -180) dh += 360
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh * rad) / 2)
  const Lm = (L1 + L2) / 2, cm = (c1 + c2) / 2
  let hm = h1 + h2
  if (c1 * c2 !== 0) hm = Math.abs(h1 - h2) > 180 ? (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2 : (h1 + h2) / 2
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad)
  const dTh = 30 * Math.exp(-(((hm - 275) / 25) ** 2))
  const Rc = 2 * Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7))
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2)
  const SC = 1 + 0.045 * cm, SH = 1 + 0.015 * cm * T
  const RT = -Math.sin(2 * dTh * rad) * Rc
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH))
}

export const TARGET_LAB = toLab(TARGET)
export const scoreOf = (de: number) => Math.max(0, Math.round(100 - de * 3.3))
export const hex = (c: RGB) => "#" + c.map(v => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()

export function verdict(p: number) {
  if (p >= 92) return "Basically Aqua Splash"
  if (p >= 80) return "Splash sibling"
  if (p >= 65) return "Same pool, other end"
  if (p >= 45) return "Aqua-adjacent"
  if (p >= 25) return "Squint and maybe"
  return "Not even damp"
}

export function tips(c: RGB) {
  const [L, a, b] = toLab(c)
  const dL = L - TARGET_LAB[0], da = a - TARGET_LAB[1], db = b - TARGET_LAB[2]
  const t: string[] = []
  if (dL > 6) t.push("a bit too light"); else if (dL < -6) t.push("too dark")
  if (da > 6) t.push("too warm"); else if (da < -8) t.push("too green")
  if (db < -8) t.push("too blue"); else if (db > 6) t.push("too yellow or grey")
  return t.length ? `This spot is ${t.join(", ")}.` : "Lightness and hue are right on."
}

export type Grid = { w: number; h: number; rgb: RGB[]; de: Float32Array; best: number }

/** Downsample to ~160px, 3x3 average, score every cell. */
export function analyse(img: HTMLImageElement): Grid {
  const s = Math.min(1, 160 / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s))
  const cv = document.createElement("canvas")
  cv.width = w; cv.height = h
  const cx = cv.getContext("2d", { willReadFrequently: true })!
  cx.drawImage(img, 0, 0, w, h)
  const d = cx.getImageData(0, 0, w, h).data
  const rgb: RGB[] = new Array(w * h)
  const de = new Float32Array(w * h)
  let bestE = Infinity, best = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0, n = 0
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const X = x + i, Y = y + j
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue
      const k = (Y * w + X) * 4
      r += d[k]; g += d[k + 1]; b += d[k + 2]; n++
    }
    const c: RGB = [r / n, g / n, b / n], k = y * w + x, e = deltaE(TARGET_LAB, toLab(c))
    rgb[k] = c; de[k] = e
    if (e < bestE) { bestE = e; best = k }
  }
  return { w, h, rgb, de, best }
}
