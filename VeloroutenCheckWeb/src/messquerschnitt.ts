// ── Eine Messgrundlage aus dem AV-Bord (seit 13.11.2026, Plan AV-Geometrie A3) ────────────────────────────────────────────────
// Je Station (alle MESS_SCHRITT_M entlang der Achse des Abschnitts) ein Querschnitt-Datensatz (MessQuerschnitt) aus dem Bordmodell
// des Kartenbausteins: Bordpunkt links und rechts (LV95), Breite senkrecht zum Bord, die Enden der Masslinie auf dem Messquerschnitt,
// Herkunft und Art der Stelle je Seite. Er ist die einzige Quelle für
//   - die verfügbare Fahrbahn eines Segments (Median der gezählten Stationen, segmentwerte.ts) und des Abschnitts (fahrbahnbreiteAv),
//   - die Engstelle (Minimum und Station) im Kasten, im Bericht und als Klammer im Plan (segmentplanung.engstellenImPlan),
//   - «Fb» der Masskette am Profil (örtliche Breite) samt Lage der Masslinie (Bestandsplan.profilKette),
//   - das Trottoir (vom Bordpunkt senkrecht zum Bord nach aussen, trottoirStrahlen) und
//   - die freie Breite neben einer Insel (Inselkante bis gemessener Rand, senkrecht zum Bord, inselBordBezug).
// Örtliche Breite (eine Station) und Median (Segment) dürfen verschieden sein und heissen verschieden.
//
// Gezählt (Median und Minimum) wird eine Station nur, wenn beide Seiten einen Bordpunkt aus der AV haben und dort keine Abweichung
// ausser einer Trottoirnase liegt (gezaehlt). Annahme (Plan 2.5): Einmündung und «Rand unbekannt» zählen nicht, eine Bucht auch nicht
// (Haltestelle, nicht die durchgehende Fahrbahn); eine Trottoirnase zählt als reale Engstelle: sie senkt das Minimum, bei kurzer Nase
// aber kaum den Median.
//
// Seiten: 'links' und 'rechts' wie im Bordmodell (q positiv links der Achse). Die Aufrufer übergeben die Achse in Richtung der Seite A;
// dann ist 'rechts' Seite A und 'links' Seite B (wie planBord.bordSeite und segmentwerte: trottoir.a = rechts).
//
// Örtliche Korrekturen gegenüber dem Bordmodell (gefunden an der Aegertenstrasse, way 4862752, 13.11.2026; Kandidaten für den
// Baustein, dort nicht geändert):
//   K1 Bordpunkt = innerster Schnitt der Achsnormalen mit dem gemessenen Rand der Seite. Das Bordmodell überbrückt auf der Normalen
//      Lücken, die in einem Loch einer Strassenfläche liegen, als Verkehrsinsel; ein Häuserblock mit Trottoir ist aber oft ein Loch der
//      grossen Strassenfläche. Liegt dahinter eine weitere Fläche Strasse_Weg (Vorplatz, Einfahrt), traf es deren ferne Kante (Aegerten-
//      strasse Station 57–65: Bord links 9,7–14,3 m statt 3,8–4,0 m) oder fand keinen Bord (Station 53–56).
//   K2 Ein Teil des Rands, der an allen seinen Eckpunkten hinter einem anderen Teil derselben Seite liegt (verdeckt), zählt nicht, und
//      Abweichungen mit einem Anschlusspunkt auf ihm entfallen. Das Bordmodell setzte sonst wegen der überlappenden Teile «Rand
//      unbekannt» über 61–90 m, obwohl der Bord dort durchgeht.
// Ohne Strassenfläche, ohne Bord oder mit weniger als MESS_MIN_STATIONEN gezählten Stationen rechnen die Aufrufer wie bisher quer zur
// OSM-Achse (breitenmessung.ts, Rückfall «aus OSM geschätzt»).
import type { AvFlaeche } from './av'
import { abwicklung, type Abwicklung } from './bestand'
import { abzweigungenVon } from './planBord'
import type { BestandOsm } from './bestandOsm'
import { bordkanten, fahrbahnbreite, QUER_SCHRITT_M, trottoirbreiten, trottoirbreitenAusStrahlen, type Fahrbahnbreite, type InselBordBezug, type Kante,
  type Trottoirbreiten, type TrottoirStrahl } from './breitenmessung'
import { bordmodell, BAND_M, EINM_WINKEL_GRAD, NEBEN_M, RICHTUNG_SEHNE_M, type AbweichungArt, type AvFlaecheLv, type Bordmodell, type Seite,
  type StellenArt } from './kartenbaustein/bordmodell'
import { add, dist, dot, einheit, kreuz, links, sub, type P } from './kartenbaustein/geometrie'

// ── Annahmen (keine Normwerte) ──
/** Annahme: Abstand der Messquerschnitte entlang der Achse [m] (wie die Ränder des Plans) */
export const MESS_SCHRITT_M = 1
/** Annahme: ein Segment bzw. Abschnitt misst am Bord erst mit so vielen gezählten Stationen (1 m); sonst Rückfall quer zur OSM-Achse */
export const MESS_MIN_STATIONEN = 15
/** Annahme: ein Teil des gemessenen Rands ist verdeckt, wenn an jedem seiner Eckpunkte ein anderer Teil derselben Seite um mehr als so
 *  viel näher an der Fahrbahn liegt (K2) */
export const VERDECKT_TOL_M = 0.05
/** Annahme: ein Profil der Masskette nimmt den Messquerschnitt der nächsten Station, höchstens so weit entfernt [m] */
export const PROFIL_FANG_M = 0.6
/** Annahme: Richtung des Bords an einer Insel aus dem nächsten Messquerschnitt höchstens so weit entfernt [m] */
export const INSEL_RICHTUNG_FANG_M = 3

const GRAD = Math.PI / 180
const KURZ_M = 0.2   // getroffene Strecke kürzer: Richtung als Sehne
const VORRANG: Record<AbweichungArt, number> = { bucht: 3, einmuendung: 2, oeffnung: 1.5, unbekannt: 1, nase: 0 }   // wie im Bordmodell
const neg = (a: P): P => [-a[0], -a[1]]

// ── Typen ──
/** Eine Seite eines Messquerschnitts */
export interface MessSeite {
  punkt: P | null        // Bordpunkt: Schnitt der Achsnormalen mit dem gemessenen Rand der Seite (innerster, K1); null ohne Bord
  mess: P | null         // Ende der Masslinie auf dem Messquerschnitt (senkrecht zum Bord, durch die Mitte der Bordpunkte); null ohne Breite
  aussen: P | null       // Einheitsvektor senkrecht zum Bord der Seite nach aussen (Trottoir); null ohne Bord
  art: StellenArt        // 'normal', 'nase', 'einmuendung', 'oeffnung', 'bucht' oder 'unbekannt'
  herkunft: 'av' | 'unbekannt'
}
/**
 * Messquerschnitt an der Station s. Beispiel: Fahrbahn N −4…4 mit Trottoir beidseits, Achse 8° schief → Bordpunkte auf der schiefen
 * Normalen 8,08 m auseinander, breite 8,00; mess links (s, 4) und rechts (s, −4) auf derselben Senkrechten zum Bord (8,00 m).
 */
export interface MessQuerschnitt {
  s: number              // Station an der Achse des Abschnitts (dieselbe wie die Abwicklung) [m]
  achse: P               // Achspunkt (LV95)
  richtung: P | null     // örtliche Bordrichtung in Achsrichtung (Mittel beider Ränder); der Messquerschnitt steht senkrecht dazu
  links: MessSeite; rechts: MessSeite
  breite: number | null  // Bord–Bord senkrecht zum Bord [m]; null, wenn einer Seite der Bord fehlt
}
/** Messung eines Abschnitts: Abwicklung, Bordmodell, Querschnitte und der gemessene Rand je Seite ohne verdeckte Teile */
export interface Messung { ab: Abwicklung; modell: Bordmodell; qs: MessQuerschnitt[]; rand: Record<Seite, P[][]>; verdeckt: Record<Seite, number> }

/** Seite zählt: Bord aus der AV, Stelle normal oder Trottoirnase */
export const seiteGezaehlt = (x: Pick<MessSeite, 'art' | 'herkunft'>): boolean => x.herkunft === 'av' && (x.art === 'normal' || x.art === 'nase')
/** Station zählt für Median und Minimum (Annahme oben) */
export const gezaehlt = (q: MessQuerschnitt): boolean => q.breite != null && Number.isFinite(q.breite) && seiteGezaehlt(q.links) && seiteGezaehlt(q.rechts)

// ── Rand als Polylinie mit Bogenlänge ──
interface Teil { p: P[]; lam: number[] }
const teilVon = (p: P[]): Teil => { const lam = [0]; for (let i = 1; i < p.length; i++) lam.push(lam[i - 1] + dist(p[i - 1], p[i])); return { p, lam } }
function punktBei(T: Teil, l: number): P {
  const n = T.p.length
  if (l <= 0) return T.p[0]
  if (l >= T.lam[n - 1]) return T.p[n - 1]
  let i = 1
  while (i < n - 1 && T.lam[i] < l) i++
  const d = T.lam[i] - T.lam[i - 1]
  return d > 0 ? add(T.p[i - 1], sub(T.p[i], T.p[i - 1]), (l - T.lam[i - 1]) / d) : T.p[i]
}
/** Schnitte der Geraden o + t·n mit dem Teil, |t| ≤ maxT: t, Bogenlänge auf dem Teil und Richtung der getroffenen Strecke */
function schnitteMit(T: Teil, o: P, n: P, maxT: number): { t: number; lam: number; r: P }[] {
  const aus: { t: number; lam: number; r: P }[] = []
  for (let i = 1; i < T.p.length; i++) {
    const a = T.p[i - 1], e = sub(T.p[i], a), den = kreuz(n, e)
    if (Math.abs(den) < 1e-12) continue
    const w = sub(a, o), t = kreuz(w, e) / den, u = kreuz(w, n) / den
    if (u < -1e-9 || u > 1 + 1e-9 || Math.abs(t) > maxT) continue
    aus.push({ t, lam: T.lam[i - 1] + Math.max(0, Math.min(1, u)) * (T.lam[i] - T.lam[i - 1]), r: einheit(e) })
  }
  return aus
}
function abstandZu(T: Teil, p: P): number {
  let m = Infinity
  for (let i = 1; i < T.p.length; i++) {
    const a = T.p[i - 1], e = sub(T.p[i], a), l2 = dot(e, e)
    const u = l2 > 0 ? Math.max(0, Math.min(1, dot(sub(p, a), e) / l2)) : 0
    m = Math.min(m, dist(p, add(a, e, u)))
  }
  return m
}
/** Stationen 0, h, 2h, …, L (L immer dabei), wie im Bordmodell */
function stationen(L: number, h: number): number[] {
  const n = Math.floor(L / h + 1e-9), aus: number[] = []
  for (let i = 0; i <= n; i++) aus.push(i * h)
  if (!aus.length || L - aus[aus.length - 1] > 1e-6) aus.push(L)
  return aus
}

// K2: Teile, die an allen Eckpunkten (im Abschnitt) hinter einem anderen Teil derselben Seite liegen
function verdeckteTeile(m: Bordmodell, X: Seite, TT: Teil[]): boolean[] {
  if (TT.length < 2) return TT.map(() => false)
  const sg = X === 'links' ? 1 : -1, L = m.achse.laenge
  return TT.map((T, j) => {
    let geprueft = 0
    for (const v of T.p) {
      const { s, q } = m.achse.station(v)
      if (s < -1e-6 || s > L + 1e-6) continue
      geprueft++
      const o = m.achse.punkt(s), n = links(m.achse.richtung(s))
      const naeher = TT.some((U, i) => i !== j && schnitteMit(U, o, n, BAND_M).some(x => sg * x.t < sg * q - VERDECKT_TOL_M && sg * x.t > -NEBEN_M))
      if (!naeher) return false
    }
    return geprueft > 0
  })
}

/**
 * Messquerschnitte aus dem Bordmodell, alle schritt Meter von 0 bis zur Länge der Achse, mit den Korrekturen K1 und K2.
 * Beispiel: Fahrbahn N −4…4 mit Trottoir beidseits, Achse (0,0)–(100,0) → 101 Querschnitte, breite 8,00, Art 'normal', gezählt.
 */
export function messGrundlage(m: Bordmodell, schritt = MESS_SCHRITT_M): Pick<Messung, 'qs' | 'rand' | 'verdeckt'> {
  const L = m.achse.laenge
  const rand = {} as Record<Seite, Teil[]>, verdeckt = { links: 0, rechts: 0 } as Record<Seite, number>
  const verdeckteJe = {} as Record<Seite, Teil[]>
  for (const X of ['links', 'rechts'] as const) {
    const TT = m.rand[X].teile.filter(t => t.length >= 2).map(teilVon)
    const vd = verdeckteTeile(m, X, TT)
    rand[X] = TT.filter((_, i) => !vd[i]); verdeckteJe[X] = TT.filter((_, i) => vd[i]); verdeckt[X] = verdeckteJe[X].length
  }
  // Abweichungen ohne die mit einem Anschlusspunkt auf einem verdeckten Teil (K2)
  const aufVerdecktem = (p: P | null, X: Seite) => !!p && verdeckteJe[X].some(T => abstandZu(T, p) < 0.01) && !rand[X].some(T => abstandZu(T, p) < 0.01)
  const abw = m.abweichungen.filter(a => !aufVerdecktem(a.von, a.seite) && !aufVerdecktem(a.bis, a.seite))
  const artBei = (X: Seite, s: number): AbweichungArt | null => {
    let best: AbweichungArt | null = null
    for (const a of abw) if (a.seite === X && s >= a.s0 - 1e-6 && s <= a.s1 + 1e-6 && (best === null || VORRANG[a.art] > VORRANG[best])) best = a.art
    return best
  }
  const grenze = Math.cos(EINM_WINKEL_GRAD * GRAD)
  const qs: MessQuerschnitt[] = []
  if (L > 0) for (const s of stationen(L, schritt)) {
    const bq = m.querschnitt(s)
    const o = bq.achse, n = bq.normale, ra = m.achse.richtung(s)
    // Bezug zwischen den Seiten: die Achse, in das Fahrbahnstück des Bordmodells geschoben (Achse neben der Fahrbahn, NEBEN_M)
    let c = 0
    if (bq.rechts.quer != null) c = Math.max(c, bq.rechts.quer + 0.5)
    if (bq.links.quer != null) c = Math.min(c, bq.links.quer - 0.5)
    const suchen = bq.links.punkt != null || bq.rechts.punkt != null   // ohne jeden Bord des Bordmodells (Platz, Kreuzung): keiner
    // K1: innerster Schnitt mit dem gemessenen Rand der Seite. Richtung des Rands dort: die getroffene Strecke des AV-Umrisses (Stücke
    // höchstens 2 m); nur auf einer sehr kurzen Strecke die Sehne ±RICHTUNG_SEHNE_M wie im Bordmodell. Die Sehne neigt sich an einer
    // Ecke (Trottoirnase): die Breite senkrecht zum Mittel war dort bis 5 cm zu klein (9,95 statt 10,00 m an einer Nase von 1 m)
    const seiteBei = (X: Seite): { punkt: P; r: P | null } | null => {
      if (!suchen) return null
      let best: { t: number; T: Teil; lam: number; r: P } | null = null
      for (const T of rand[X]) for (const x of schnitteMit(T, o, n, BAND_M)) {
        if (X === 'links' ? x.t <= c : x.t >= c) continue
        if (!best || (X === 'links' ? x.t < best.t : x.t > best.t)) best = { ...x, T }
      }
      if (!best) return null
      const i = best.T.lam.findIndex(l => l >= best!.lam - 1e-9)
      const kurz = i > 0 && best.T.lam[i] - best.T.lam[i - 1] < KURZ_M
      const r = kurz ? einheit(sub(punktBei(best.T, best.lam + RICHTUNG_SEHNE_M), punktBei(best.T, best.lam - RICHTUNG_SEHNE_M))) : best.r
      return { punkt: add(o, n, best.t), r: r[0] || r[1] ? r : null }
    }
    const l = seiteBei('links'), r = seiteBei('rechts')
    const flach = (x: P | null): x is P => !!x && dot(x, ra) >= grenze      // keine Flanke
    let u: P | null = null, breite: number | null = null, mL: P | null = null, mR: P | null = null
    if (l && r) {
      // örtliche Randrichtung wie im Bordmodell: Mittel beider Ränder, soweit keine Flanke; Breite senkrecht dazu
      const us = [l.r, r.r].filter(flach)
      u = us.length ? einheit(us.reduce((acc, x) => add(acc, x), [0, 0] as P)) : ra
      breite = Math.abs(kreuz(u, sub(l.punkt, r.punkt)))
      // Masslinie auf dem Messquerschnitt: Senkrechte zum Bord durch die Mitte der Bordpunkte, bis zu den Bordgeraden
      const M: P = [(l.punkt[0] + r.punkt[0]) / 2, (l.punkt[1] + r.punkt[1]) / 2], nu = links(u)
      mL = add(M, nu, dot(sub(l.punkt, M), nu)); mR = add(M, nu, dot(sub(r.punkt, M), nu))
    }
    const seite = (X: Seite, x: { punkt: P; r: P | null } | null, mess: P | null): MessSeite => {
      const dir = x ? (flach(x.r) ? x.r : u ?? ra) : null
      return { punkt: x ? x.punkt : null, mess, aussen: dir ? (X === 'links' ? links(dir) : neg(links(dir))) : null,
        art: artBei(X, s) ?? (x ? 'normal' : 'unbekannt'), herkunft: x ? 'av' : 'unbekannt' }
    }
    qs.push({ s, achse: o, richtung: u, links: seite('links', l, mL), rechts: seite('rechts', r, mR), breite })
  }
  return { qs, rand: { links: rand.links.map(T => T.p), rechts: rand.rechts.map(T => T.p) }, verdeckt }
}

// Gemerkt je Flächenliste (dieselbe aus dem AV-Zwischenspeicher der App) und Achse: Segmentwerte, Abschnittsbreite, Trottoir und Insel
// rechnen dasselbe Bordmodell; für 600 m braucht es einige Dutzend Millisekunden
const GEMERKT = new WeakMap<readonly AvFlaecheLv[], Map<string, Messung | null>>()
/** OSM-Bestand des Abschnitts, soweit die Messung ihn braucht (Knoten mit Armen, Zufahrten; bestandOsm.BestandOsm) */
export type MessOsm = Pick<BestandOsm, 'knoten'> & { zufahrten?: BestandOsm['zufahrten'] }
/**
 * Messung eines Abschnitts aus seinen Achsen (in Richtung der Seite A, wie App.avAchsen(s, true); Achse zusammenhängend über
 * bestand.abwicklung) und den AV-Flächen in LV95; null ohne Strassenfläche oder ohne Achse.
 */
export function messungAbschnitt(achsen: P[][], flaechen: readonly AvFlaecheLv[], osm: MessOsm | null = null): Messung | null {
  if (!achsen.length || !flaechen.some(f => f.art === 'Strasse_Weg')) return null
  const ab = abwicklung(achsen)
  if (ab.achse.length < 2 || !(ab.laenge > 0)) return null
  // Codeprüfung 16.11.2026 (FB10): dieselben OSM-Abzweigungen wie der Plan (planBord.abzweigungenVon), damit die Seiteninsel (C1) auch in
  // der Messung wirkt; die App lädt den OSM-Bestand vor der Messung (App.osmVorMessung)
  const abzweigungen = osm ? abzweigungenVon(osm.knoten, ab, osm.zufahrten ?? []) : []
  const schluessel = ab.achse.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(';') + '|' +
    abzweigungen.map(z => `${z.p[0].toFixed(2)},${z.p[1].toFixed(2)}>${z.arm ? `${z.arm[0].toFixed(2)},${z.arm[1].toFixed(2)}` : ''}${z.nurInsel ? 'i' : ''}${z.zufahrt ? 'z' : ''}`).join(';')
  let je = GEMERKT.get(flaechen)
  if (!je) { je = new Map(); GEMERKT.set(flaechen, je) }
  if (je.has(schluessel)) return je.get(schluessel)!
  // Querschnitte des Bordmodells selbst braucht es nicht (ein Schritt über die ganze Länge rechnet nur die Enden)
  const modell = bordmodell({ flaechen, achse: ab.achse, schrittM: Math.max(1, ab.laenge), abzweigungen })
  const x: Messung = { ab, modell, ...messGrundlage(modell) }
  if (je.size >= 8) je.clear()
  je.set(schluessel, x)
  return x
}

function median(w: number[]): number {
  const s = [...w].sort((a, b) => a - b), m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
/**
 * Fahrbahn aus Messquerschnitten: Median, Minimum mit seiner Station (minS, Station der Querschnitte; die erste bei gleichen Werten),
 * Maximum und Zahl der gezählten Stationen; null unter minN gezählten Stationen. Ungerundet.
 * Beispiel: 100 Stationen 10,00 m, an 40–45 eine Trottoirnase 8,00 m → median 10, min 8, minS 40.
 */
export function fahrbahnAusQuerschnitten(qs: readonly MessQuerschnitt[], minN = MESS_MIN_STATIONEN): Fahrbahnbreite | null {
  const z = qs.filter(gezaehlt)
  if (!z.length || z.length < minN) return null
  let iMin = 0
  z.forEach((q, i) => { if (q.breite! < z[iMin].breite! - 1e-9) iMin = i })
  const w = z.map(q => q.breite!)
  return { median: median(w), min: w[iMin], max: Math.max(...w), n: z.length, minS: z[iMin].s, messung: 'bord' }
}

/** Fahrbahnbreite eines Abschnitts: am Bord (messung 'bord'), sonst wie bisher quer zur OSM-Achse (messung 'osm') */
export function fahrbahnbreiteAv(achsen: P[][], flaechen: AvFlaeche[], kanten?: Kante[], osm: MessOsm | null = null): Fahrbahnbreite | null {
  const m = messungAbschnitt(achsen, flaechen, osm)
  const fb = m ? fahrbahnAusQuerschnitten(m.qs) : null
  if (fb) return fb
  const alt = fahrbahnbreite(achsen, flaechen, kanten ?? bordkanten(flaechen))
  return alt && { ...alt, messung: 'osm' }
}

/** Strahlen für das Trottoir: an den Stationen im Raster (wie bisher alle QUER_SCHRITT_M) je gezählte Seite vom Bordpunkt senkrecht
 *  zum Bord nach aussen */
export function trottoirStrahlen(qs: readonly MessQuerschnitt[], raster = QUER_SCHRITT_M): TrottoirStrahl[] {
  const je = (x: MessSeite) => (seiteGezaehlt(x) && x.punkt && x.aussen ? { bord: x.punkt, d: x.aussen } : null)
  return qs.filter(q => Math.abs(q.s / raster - Math.round(q.s / raster)) < 1e-6).map(q => ({ links: je(q.links), rechts: je(q.rechts) }))
}
/** Trottoirbreiten eines Abschnitts: am Bord, wenn die Fahrbahn dort misst; sonst wie bisher quer zur OSM-Achse */
export function trottoirbreitenAv(achsen: P[][], flaechen: AvFlaeche[], kanten?: Kante[], zuschlag: { links?: number; rechts?: number } = {},
  osm: MessOsm | null = null): Trottoirbreiten {
  const m = messungAbschnitt(achsen, flaechen, osm)
  if (m && fahrbahnAusQuerschnitten(m.qs)) return trottoirbreitenAusStrahlen(trottoirStrahlen(m.qs), flaechen, zuschlag)
  return trottoirbreiten(achsen, flaechen, kanten ?? bordkanten(flaechen), zuschlag)
}

/** Bezug der Inselmessung zum gemessenen Bord (breitenmessung.mittelinselnAlle): Richtung aus dem nächsten Messquerschnitt, Abstand bis
 *  zum gemessenen Rand der Seite entlang einer Richtung (höchstens BAND_M) */
export function inselBordBezug(x: Pick<Messung, 'modell' | 'qs' | 'rand'>): InselBordBezug {
  const teile = { links: x.rand.links.map(teilVon), rechts: x.rand.rechts.map(teilVon) }
  return {
    richtung: c => {
      const { s } = x.modell.achse.station(c)
      let best: MessQuerschnitt | null = null
      for (const q of x.qs) if (q.richtung && Math.abs(q.s - s) <= INSEL_RICHTUNG_FANG_M && (!best || Math.abs(q.s - s) < Math.abs(best.s - s))) best = q
      return best?.richtung ?? null
    },
    bisBord: (p, d, seite) => {
      let t = Infinity
      for (const T of teile[seite]) for (const y of schnitteMit(T, p, d, BAND_M)) if (y.t > 1e-6 && y.t < t) t = y.t
      return t
    },
  }
}

/** Messquerschnitt an der Station s (nächster, höchstens fang entfernt; stationen: Station je Querschnitt, aufsteigend) */
export function messQuerschnittBei<T extends { s: number }>(liste: readonly T[], s: number, fang = PROFIL_FANG_M): T | null {
  let lo = 0, hi = liste.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (liste[m].s < s) lo = m + 1; else hi = m }
  let best: T | null = null
  for (const i of [lo - 1, lo]) if (i >= 0 && i < liste.length && Math.abs(liste[i].s - s) <= fang + 1e-9 && (!best || Math.abs(liste[i].s - s) < Math.abs(best.s - s))) best = liste[i]
  return best
}
