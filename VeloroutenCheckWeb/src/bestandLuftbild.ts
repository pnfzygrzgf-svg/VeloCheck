// ── Bestandesplan: Luftbild als Hintergrund, abgewickelt (seit 12.11.2026) ───────────────────────────────────────────
// Das Orthofoto wird entlang der Achse abgewickelt wie die Flächen (bestand.ts): für jeden Bildpunkt des Plans (s, q) der
// Punkt in LV95, daraus der Pixel der Web-Mercator-Kacheln (Stufe 20, SWISSIMAGE bzw. Orthofoto Bern), Farbe übernommen.
// In Kurven verzerrt das Bild wie die Flächen. Ergebnis ist eine PNG-Data-URL für ein <image> im Plan. Nur im Browser
// (Canvas); die Kacheln kommen aus markierungen.ts (kachelnLaden).
// Seit 13.11.2026 auch lagetreu (luftbildFuer): je Bildpunkt des Plans (x, y) die Umkehrung der Lageabbildung (eine Drehung)
// nach LV95; das Bild deckt die ganze Ausdehnung des Plans, der Plan schneidet es auf das Band zu.
import { zuWgs, type P } from './lv95'
import type { Abwicklung, LageAbbildung, PlanModus } from './bestand'
import { kachelnLaden, mercPx, KACHEL_PX, type Kachelfeld, type LuftbildQuelle } from './markierungen'

// modus: für welche Darstellung das Bild gerechnet ist (abgewickelt: s nach rechts, q nach unten, im Plan um 180° gedreht;
// lagetreu: in Planmetern wie lageAbbildung.p, ohne Drehung); fehlend: Kacheln, die nicht kamen (leer gelassen)
export interface LuftbildAbgewickelt { url: string; breitePx: number; hoehePx: number; quelle: LuftbildQuelle; modus?: PlanModus; fehlend?: number }

// pxJeM: Pixel je Meter des Plans; qMax: halbe Bandbreite [m]. Das Bild wird höchstens mit MAX_PX_JE_M gerechnet und
// im Plan gestreckt (bei 1:200 wäre das Orthofoto mit 10 cm Pixeln ohnehin die Grenze).
// MAX_KACHELN seit 13.11.2026 400 statt 220: gezählt werden nur noch die Kacheln, die das Band berühren (kachelnLaden mit
// nurBeruehrte), nicht die Bounding-Box. MAX_BILDPUNKTE begrenzt das lagetreue Bild (eine lange gekrümmte Strecke hat eine
// grosse, meist leere Ausdehnung): darüber wird mit weniger Pixeln je Meter gerechnet.
const MAX_PX_JE_M = 10, MAX_KACHELN = 400, MAX_BILDPUNKTE = 24e6
// Raster der Punkte, deren Kacheln geladen werden [m]: dichter als die Nachbarregel von kachelnBeruehrt (2 m), damit jeder
// Bildpunkt des Bands in einer geladenen Kachel liegt (höchstens 2,5·√2/2 = 1,8 m zum nächsten Rasterpunkt)
const RASTER_M = 2.5

// Punkte des Bands |q| ≤ qMax im Raster (LV95), für die Kacheln
export function bandRaster(ab: Abwicklung, qMax: number, schritt = RASTER_M): P[] {
  const pts: P[] = []
  const ss: number[] = [], qs: number[] = []
  for (let s = 0; s < ab.laenge; s += schritt) ss.push(s)
  ss.push(ab.laenge)
  for (let q = -qMax; q < qMax; q += schritt) qs.push(q)
  qs.push(qMax)
  for (const s of ss) for (const q of qs) pts.push(ab.punkt(s, q))
  // Codeprüfung 16.11.2026 (VC42): an jedem Knick der Achse deckt das Raster die Aussenseite nicht (zwischen den Normalen beider Teilstrecken
  // liegt ein Keil ohne Punkte); dort Punkte im Keil um den Achspunkt bis qMax ergänzen
  const A = ab.achse
  for (let i = 1; i + 1 < A.length; i++) {
    const v0 = [A[i][0] - A[i - 1][0], A[i][1] - A[i - 1][1]], v1 = [A[i + 1][0] - A[i][0], A[i + 1][1] - A[i][1]]
    const l0 = Math.hypot(v0[0], v0[1]), l1 = Math.hypot(v1[0], v1[1])
    if (l0 < 1e-9 || l1 < 1e-9) continue
    const w0 = Math.atan2(v0[1], v0[0]), w1 = Math.atan2(v1[1], v1[0])
    let dw = w1 - w0
    while (dw > Math.PI) dw -= 2 * Math.PI
    while (dw < -Math.PI) dw += 2 * Math.PI
    if (Math.abs(dw) < 0.05) continue
    const n = Math.ceil(Math.abs(dw) * qMax / schritt)
    for (const seite of [1, -1]) for (let k = 0; k <= n; k++) {
      const w = w0 + dw * k / n + seite * Math.PI / 2
      for (let r = schritt; r < qMax + schritt; r += schritt) {
        const rr = Math.min(r, qMax)
        pts.push([A[i][0] + Math.cos(w) * rr, A[i][1] + Math.sin(w) * rr])
      }
    }
  }
  return pts
}

// Farbe eines Bildpunkts aus dem Kachelfeld (LV95 → Web-Mercator); ausserhalb oder leere Kachel: Alpha 0
function farbe(feld: Kachelfeld, e: number, n: number, out: Uint8ClampedArray, o: number) {
  const g = zuWgs(e, n), m = mercPx(g.lat, g.lon)
  const ix = Math.floor(m[0] - feld.x0 * KACHEL_PX), iy = Math.floor(m[1] - feld.y0 * KACHEL_PX)
  if (ix < 0 || iy < 0 || ix >= feld.w || iy >= feld.h) { out[o + 3] = 0; return }
  const i = (iy * feld.w + ix) * 4
  out[o] = feld.daten[i]; out[o + 1] = feld.daten[i + 1]; out[o + 2] = feld.daten[i + 2]; out[o + 3] = feld.daten[i + 3]
}
// JPEG ist klein, kennt aber keine Transparenz (leere Kacheln würden schwarz): mit fehlenden Kacheln PNG. Lagetreu liegen auch
// die Ecken ausserhalb des Bands im Bild (ungeladen = schwarz), der Plan schneidet sie weg; darum dort ebenfalls JPEG.
const alsUrl = (c: HTMLCanvasElement, fehlend: number) => (fehlend > 0 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.85))

export async function luftbildAbwickeln(ab: Abwicklung, qMax: number, pxJeM: number, quelle: LuftbildQuelle): Promise<LuftbildAbgewickelt> {
  const k = Math.min(pxJeM, MAX_PX_JE_M)
  const w = Math.ceil(ab.laenge * k), h = Math.ceil(2 * qMax * k)
  const feld = await kachelnLaden(bandRaster(ab, qMax), quelle, MAX_KACHELN, { nurBeruehrte: true, lueckenErlaubt: true })
  const ziel = document.createElement('canvas'); ziel.width = w; ziel.height = h
  const ctx = ziel.getContext('2d')!
  const bild = ctx.createImageData(w, h), out = bild.data
  for (let x = 0; x < w; x++) {
    // Spalte: Fusspunkt auf der Achse und die Querrichtung einmal je Spalte, dann linear in q
    const s = (x + 0.5) / k
    const p0 = ab.punkt(s, 0), p1 = ab.punkt(s, 1)
    const ne = p1[0] - p0[0], nn = p1[1] - p0[1]
    for (let y = 0; y < h; y++) {
      const q = (y + 0.5) / k - qMax
      farbe(feld, p0[0] + q * ne, p0[1] + q * nn, out, (y * w + x) * 4)
    }
  }
  ctx.putImageData(bild, 0, 0)
  const fehlend = feld.fehlend ?? 0
  return { url: alsUrl(ziel, fehlend), breitePx: w, hoehePx: h, quelle: feld.quelle, modus: 'abgewickelt', fehlend }
}

// Luftbild für eine Lageabbildung (seit 13.11.2026): abgewickelt wie bisher (luftbildAbwickeln), lagetreu je Bildpunkt (x, y)
// über abb.inv nach LV95. Das Bild deckt die Ausdehnung abb.breite × abb.hoehe; Pixel ausserhalb der geladenen Kacheln sind
// durchsichtig, der Plan schneidet das Bild auf das Band zu (clipPath).
// Beispiel: Knick von 45° → das Bild zeigt den Knick wie die Karte, nur gedreht (Sehne Ende → Anfang waagrecht).
export async function luftbildFuer(ab: Abwicklung, abb: LageAbbildung, pxJeM: number, quelle: LuftbildQuelle): Promise<LuftbildAbgewickelt> {
  if (abb.modus === 'abgewickelt') return luftbildAbwickeln(ab, abb.qMax, pxJeM, quelle)
  let k = Math.min(pxJeM, MAX_PX_JE_M)
  if (abb.breite * abb.hoehe * k * k > MAX_BILDPUNKTE) k = Math.sqrt(MAX_BILDPUNKTE / (abb.breite * abb.hoehe))
  const w = Math.max(1, Math.ceil(abb.breite * k)), h = Math.max(1, Math.ceil(abb.hoehe * k))
  const feld = await kachelnLaden(bandRaster(ab, abb.qMax), quelle, MAX_KACHELN, { nurBeruehrte: true, lueckenErlaubt: true })
  const ziel = document.createElement('canvas'); ziel.width = w; ziel.height = h
  const ctx = ziel.getContext('2d')!
  const bild = ctx.createImageData(w, h), out = bild.data
  // die Umkehrung ist eine Drehung (linear): Ursprung und die beiden Schritte je Pixel einmal rechnen
  const o0 = abb.inv(0, 0), ox = abb.inv(1 / k, 0), oy = abb.inv(0, 1 / k)
  const xe = ox[0] - o0[0], xn = ox[1] - o0[1], ye = oy[0] - o0[0], yn = oy[1] - o0[1]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const fx = x + 0.5, fy = y + 0.5
      farbe(feld, o0[0] + fx * xe + fy * ye, o0[1] + fx * xn + fy * yn, out, (y * w + x) * 4)
    }
  }
  ctx.putImageData(bild, 0, 0)
  const fehlend = feld.fehlend ?? 0
  return { url: alsUrl(ziel, fehlend), breitePx: w, hoehePx: h, quelle: feld.quelle, modus: 'lagetreu', fehlend }
}
