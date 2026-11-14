// ── Parkfelder am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4, Abschnitt 2.4) ─────────────────────────────────────────────────
// Je Parkfeld des Geoportals (lagetreu, LV95) Seite, Lage und Masse über die Bordpunkte der Messquerschnitte (messquerschnitt.ts) statt
// über das Vorzeichen quer zur OSM-Achse. Eine schiefe oder neben der Fahrbahn liegende OSM-Linie ändert daran nichts.
//   seite     nach der Fahrbahnmitte: je Eckpunkt der Abstand von der Mitte zwischen den Bordpunkten links und rechts des nächsten
//             Messquerschnitts, senkrecht zur örtlichen Bordrichtung (nicht entlang der schiefen Achsnormalen: ein langes Feld reichte
//             sonst scheinbar über die Mitte); A = rechts der Achse in Richtung A (MessQuerschnitt.rechts, wie planBord.bordSeite).
//             Reicht das Feld über die Fahrbahnmitte, keine Seite (null; wie bisher ein Feld über der Achse, bestand.parkSeite)
//   lage      'fahrbahn': Schwerpunkt zwischen Bord und Fahrbahnmitte (in der Fahrbahn);
//             'trottoir': Schwerpunkt jenseits des Bords, innere Kante höchstens PARK_TROTTOIR_ABSTAND_M hinter dem Bord und das Feld
//             parallel zum Bord (Parkierung auf Trottoirniveau, ausserhalb der Fahrbahn);
//             'ausserhalb': weiter draussen oder quer zum Bord (Seitenstrasse, Platz, Vorplatz)
//   aussen,   Abstand der äusseren bzw. inneren Feldkante vom gemessenen Bord der Seite [m], positiv zur Fahrbahn hin (Feld am Bord:
//   innen     aussen 0, innen 1,80); je Eckpunkt am örtlichen Bord (nächster Messquerschnitt), das Grösste bzw. Kleinste
//   pruefung  Parkregel (kartenbaustein/parkregel.ts) für Autoparkfelder (park, Parkverbot; keine Symbole): erfasste Feldtiefe katasterBreite (quer
//             zur Längsrichtung des Felds; die Regel verlangt das Feld höchstens 20° schräg zum Bord, die Breite liegt also senkrecht
//             zum Bord), angesetzte Breite pruefBreite (Feld schmaler als die Regelbreite: zur Fahrbahn hin auf sie ergänzt, die
//             äussere Kante bleibt), Status und Hinweis. Bezug der Regel (seit 14.11.2026, Plan A5): der Bordpunkt der Seite und die
//             Normale zur Fahrbahn hin ({ bord, innen }); ohne Bordpunkt der Seite Fahrbahnmitte und Bordrichtung des Messquerschnitts.
// Ohne Messung, ohne Messquerschnitt mit beiden Bordpunkten bis PARK_BORD_FANG_M von der Station oder mit dem Feld hinter den Enden
// des Abschnitts: keine Angabe (null). Die Aufrufer rechnen dann wie bisher quer zur OSM-Achse (bestand.parkSeite, parkInFahrbahn,
// breitenmessung.parkierungTiefe usw.), die Regel greift nicht («ohne AV-Bord wie heute»).
import type { MessQuerschnitt, Messung } from './messquerschnitt'
import { seiteGezaehlt } from './messquerschnitt'
import { parkFeldPruefen, parkMasse, parkRegel, type ParkBezug, type ParkPruefung, type ParkRegel } from './kartenbaustein/parkregel'
import { dot, einheit, links, sub, type P } from './kartenbaustein/geometrie'

// ── Annahmen (keine Normwerte) ──
/** Annahme: der Messquerschnitt für Seite und Fahrbahnmitte liegt höchstens so weit von der Station des Felds [m] */
export const PARK_BORD_FANG_M = 3
/** Annahme: ein Feld jenseits des Bords mit der inneren Kante höchstens so weit hinter dem Bord steht auf Trottoirniveau [m] (wie die
 *  Zugabe von bestand.parkInFahrbahn ohne Bord) */
export const PARK_TROTTOIR_ABSTAND_M = 1.0
/** Annahme: ein Feld auf Trottoirniveau liegt höchstens so schräg zum Bord [Grad] (wie die Parkregel, 20°); kurze, fast quadratische
 *  Felder (Länge unter PARK_LAENGLICH × Breite, z. B. Zweiradfelder) prüft das nicht */
export const PARK_PARALLEL_GRAD = 20
export const PARK_LAENGLICH = 1.5

export type ParkLage = 'fahrbahn' | 'trottoir' | 'ausserhalb'
export interface ParkAmBord {
  seite: 'A' | 'B' | null
  lage: ParkLage
  aussen: number | null
  innen: number | null
  pruefung?: ParkPruefung
}

// nächster Messquerschnitt zur Station s (Liste nach s aufsteigend), der die Bedingung erfüllt, höchstens fang entfernt
function naechster(qs: readonly MessQuerschnitt[], s: number, ok: (q: MessQuerschnitt) => boolean, fang: number): MessQuerschnitt | null {
  let lo = 0, hi = qs.length
  while (lo < hi) { const m = (lo + hi) >> 1; if (qs[m].s < s) lo = m + 1; else hi = m }
  let best: MessQuerschnitt | null = null
  for (let i = lo - 1; i >= 0 && s - qs[i].s <= fang + 1e-9; i--) if (ok(qs[i])) { best = qs[i]; break }
  for (let i = lo; i < qs.length && qs[i].s - s <= fang + 1e-9; i++) if (ok(qs[i])) { if (!best || qs[i].s - s < s - best.s) best = qs[i]; break }
  return best
}

/**
 * Seite, Lage, Kanten und Parkregel eines Felds am AV-Bord (Kopf). ring: Umriss des Felds in LV95 (äusserer Ring); mess: Messung des
 * Abschnitts (messquerschnitt.messungAbschnitt, Achse in Richtung der Seite A); regel: Regelbreite, nur für Autoparkfelder.
 * Beispiel: Fahrbahn N −4 … 4 mit Trottoirs, Achse nach Osten, Feld E 10 … 20 / N −4 … −2,2 → Seite A, 'fahrbahn', aussen 0,
 * innen 1,80, mit Regel 1,90 m: 1,80 m erfasst, 1,90 m angesetzt.
 */
export function parkAmBord(ring: readonly P[], mess: Pick<Messung, 'ab' | 'qs'>, regel?: ParkRegel & { breite: number }): ParkAmBord | null {
  const pts = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : [...ring]
  if (pts.length < 3 || !mess.qs.length) return null
  const station = (p: P) => (mess.ab.stationFrei ?? mess.ab.station)(p).s
  const c: P = [pts.reduce((m, p) => m + p[0], 0) / pts.length, pts.reduce((m, p) => m + p[1], 0) / pts.length]
  const sc = station(c)
  if (sc < -PARK_BORD_FANG_M || sc > mess.ab.laenge + PARK_BORD_FANG_M) return null
  // Fahrbahnmitte: Messquerschnitt mit beiden Bordpunkten, gezählte Stellen zuerst (an einer Einmündung liegt der Bordpunkt in der
  // Seitenstrasse)
  const beide = (q: MessQuerschnitt) => !!q.links.punkt && !!q.rechts.punkt
  const q = naechster(mess.qs, sc, x => beide(x) && seiteGezaehlt(x.links) && seiteGezaehlt(x.rechts), PARK_BORD_FANG_M)
    ?? naechster(mess.qs, sc, beide, PARK_BORD_FANG_M)
  if (!q) return null
  // Fahrbahnmitte und Richtung zur Seite A eines Messquerschnitts: rechts der örtlichen Bordrichtung (ohne Richtung die Bordpunkte)
  const mitteVon = (x: MessQuerschnitt): { m: P; n: P } => {
    const L = x.links.punkt!, R = x.rechts.punkt!, quer = sub(R, L)
    let n: P = x.richtung ? [x.richtung[1], -x.richtung[0]] : einheit(quer)
    if (dot(n, quer) < 0) n = [-n[0], -n[1]]
    return { m: [(L[0] + R[0]) / 2, (L[1] + R[1]) / 2], n }
  }
  const mitteBei = (s: number) => mitteVon(naechster(mess.qs, s, x => beide(x) && seiteGezaehlt(x.links) && seiteGezaehlt(x.rechts), PARK_BORD_FANG_M)
    ?? naechster(mess.qs, s, beide, PARK_BORD_FANG_M) ?? q)
  const w = pts.map(p => { const x = mitteBei(station(p)); return dot(sub(p, x.m), x.n) })
  if (Math.min(...w) < 0 && Math.max(...w) > 0) return { seite: null, lage: 'fahrbahn', aussen: null, innen: null }
  const mitte = mitteVon(q).m
  const seite: 'A' | 'B' = w.reduce((m, x) => m + x, 0) > 0 ? 'A' : 'B', X = seite === 'A' ? 'rechts' : 'links'
  // Abstand vom Bord der Seite nach aussen, am örtlichen Bord (nächster Messquerschnitt mit Bordpunkt der Seite, gezählte zuerst)
  const mitBord = (x: MessQuerschnitt) => !!x[X].punkt && !!x[X].aussen
  const bordBei = (s: number) => naechster(mess.qs, s, x => mitBord(x) && seiteGezaehlt(x[X]), PARK_BORD_FANG_M) ?? naechster(mess.qs, s, mitBord, PARK_BORD_FANG_M) ?? q
  const nachAussen = (p: P) => { const b = bordBei(station(p))[X]; return dot(sub(p, b.punkt!), b.aussen!) }
  const ts = pts.map(nachAussen), tc = nachAussen(c)
  const aussenT = Math.max(...ts), innenT = Math.min(...ts)
  // Bordrichtung: örtliche Richtung des Messquerschnitts, sonst senkrecht zur Richtung nach aussen
  const richtung: P = q.richtung ?? links(q[X].aussen!)
  const m = parkMasse(pts)
  const parallel = !m || m.laenge < PARK_LAENGLICH * m.breite || Math.abs(dot(m.achse, einheit(richtung))) >= Math.cos(PARK_PARALLEL_GRAD * Math.PI / 180)
  const lage: ParkLage = tc <= 0 ? 'fahrbahn' : innenT <= PARK_TROTTOIR_ABSTAND_M && parallel ? 'trottoir' : 'ausserhalb'
  const r2 = (x: number) => Math.round(x * 100) / 100 + 0   // ohne −0
  const aus: ParkAmBord = { seite, lage, aussen: r2(-aussenT), innen: r2(-innenT) }
  // Bezug der Regel am Bord (seit 14.11.2026, Parkregel aus dem Baustein): Bordpunkt der Seite und Normale zur Fahrbahn hin; ergänzt wird
  // in Richtung innen, auch für ein Feld auf Trottoirniveau. Ohne Bordpunkt der Seite wie bisher Fahrbahnmitte und Bordrichtung
  const b = bordBei(sc)[X]
  const bezug: ParkBezug = b.punkt && b.aussen ? { bord: b.punkt, innen: [-b.aussen[0], -b.aussen[1]] } : { p: mitte, t: richtung }
  if (regel && lage !== 'ausserhalb') aus.pruefung = parkFeldPruefen(ring, regel, bezug).pruefung
  return aus
}

/** Regelbreite für die Parkfelder einer Stadt des VeloroutenCheck (cityConfig.parkierung): Bern Stadt Bern 1,90 m, Zürich 2,00 m,
 *  sonst 1,90 m (kartenbaustein/parkregel.parkRegel) */
export const parkRegelStadt = (stadt?: string): ParkRegel & { breite: number } =>
  parkRegel(stadt === 'bern' ? { bern: true } : { kanton: stadt === 'zurich' ? 'ZH' : stadt === 'luzern' ? 'LU' : stadt === 'basel' ? 'BS' : undefined })

/**
 * Parkfelder mit ihrer Lage am Bord (amBord, parkAmBord); ohne Messung bzw. ohne Angabe unverändert (dann wie bisher). Die Regel gilt
 * für Autoparkfelder, nicht für Zweiradfelder (zweirad) und Zürcher Symbole (symbol: Linien bzw. Punkte, keine Feldgeometrie).
 */
export function parkFelderAmBord<T extends { ringe: P[][]; symbol?: boolean; zweirad?: unknown }>(felder: readonly T[], mess: Pick<Messung, 'ab' | 'qs'> | null,
  regel?: ParkRegel & { breite: number }): (T & { amBord?: ParkAmBord })[] {
  if (!mess) return [...felder]
  return felder.map(f => {
    const r = f.ringe[0]
    const x = r ? parkAmBord(r, mess, f.symbol || f.zweirad ? undefined : regel) : null
    return x ? { ...f, amBord: x } : f
  })
}

const m2 = (x: number) => x.toFixed(2).replace('.', ',')
/** «1,80 m erfasst, 1,90 m angesetzt» (erfasste Feldtiefe und angesetzte Breite, getrennt) */
export const parkMassText = (erfasst: number, angesetzt: number): string => `${m2(erfasst)} m erfasst, ${m2(angesetzt)} m angesetzt`
const LAGE_TEXT: Record<ParkLage, string> = { fahrbahn: 'in der Fahrbahn', trottoir: 'auf Trottoirniveau (ausserhalb der Fahrbahn)', ausserhalb: 'ausserhalb des Querschnitts (Seitenstrasse, Platz)' }
/**
 * Text eines Felds am Bord für den Plan (Tooltip): Seite, Lage, Masse und Regel. Beispiel «Parkfeld Seite A, in der Fahrbahn: 1,80 m
 * erfasst, 1,90 m angesetzt; um 0,10 m zur Fahrbahn hin ergänzt, der gegenüberliegende Rand bleibt erhalten (Rechenannahme, Regel
 * 1,90 m, Stadt Bern)».
 */
export function parkAmBordText(b: ParkAmBord, art = 'Parkfeld'): string {
  const kopf = `${art}${b.seite ? ` Seite ${b.seite}` : ' über der Fahrbahnmitte'}, ${LAGE_TEXT[b.lage]}`
  const p = b.pruefung
  if (!p) return `${kopf}${b.aussen != null && Math.abs(b.aussen) >= 0.05 ? `; äussere Kante ${m2(Math.abs(b.aussen))} m ${b.aussen > 0 ? 'vor' : 'hinter'} dem Bord` : ''}`
  const regel = p.regel.breite != null ? `Regel ${m2(p.regel.breite)} m, ${p.regel.gebiet}` : p.regel.gebiet
  const mass = p.katasterBreite != null && p.pruefBreite != null ? parkMassText(p.katasterBreite, p.pruefBreite) : 'Feldtiefe nicht bestimmbar'
  const zusatz = p.status === 'ergaenzt' ? `; um ${m2(p.ergaenzung)} m zur Fahrbahn hin ergänzt, der gegenüberliegende Rand bleibt erhalten (Rechenannahme, ${regel})`
    : p.status === 'unklar' ? `; ${p.hinweis} (${regel})` : ` (Originalumriss unverändert, ${regel})`
  return `${kopf}: ${mass}${zusatz}`
}
