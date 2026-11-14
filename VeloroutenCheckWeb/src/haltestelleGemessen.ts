// ── Haltestellenmarkierung gemessen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5, Entscheid 8) ─────────────────────────────
// Anfang und Ende der Markierung einer Haltestelle (Zickzacklinie SSV 6.21 bzw. Haltekante) werden im Luftbild angeklickt. Liegt eine
// AV-Bordkante im Fangradius, sitzt der Punkt auf ihr (breitenmessung.fangeAnKante), sonst bleibt er am Klickpunkt und trägt den
// Vermerk «ohne AV-Kante». Gespeichert als Liste am Abschnitt (Section.haltestellenGemessen, LV95), damit eine Markierung auch über
// eine Segmentgrenze reichen und ohne OSM-Objekt bestehen kann; Seite und Stationen kommen aus der Abwicklung der Achse (bestand.ts).
//
// Wirkung (osmMitMessungen, aufgerufen in segmentplanung.planDatenVon, also in allen drei Plänen und in beiden Berichten): Liegt eine
// OSM- oder BAV-Haltestelle derselben Seite (bei offener Seite jede) bis HALT_MESSUNG_ZUORDNUNG_M vom gemessenen Feld, gehört die Messung
// zu ihr (Name und BAV-Kante bleiben); sonst entsteht eine eigene Haltestelle «Haltestelle (gemessen)». Lage und Länge des Felds gehen
// BAV-Kante, OSM-Plattform, Länge von Hand und der Annahme 20 m vor (Bestandsplan.haltestelleImPlan). Typ und «ohne Haltestelle» kommen
// vom Segment an der Mitte der Messung. Sagt dieses Segment auf der Seite der Messung ausdrücklich «ohne Haltestelle», gewinnt die
// Messung nicht: sie steht in der Liste mit Hinweis und fehlt im Plan (eine OSM-Haltestelle dort bleibt, wie sie ohne Messung wäre).
// Reine Rechnung ohne Browser (haltestelleGemessen.test.tsx).
import { zuLv95, type P } from './lv95'
import type { Abwicklung } from './bestand'
import { fangeAnKante, type Kante } from './breitenmessung'
import type { BestandOsm, HaltBestand, HaltGemessen } from './bestandOsm'
import type { PlanHaltestelle } from './Bestandsplan'
import type { Section } from './strecke'
import type { Cand } from './VeloMap'

export interface HaltestelleGemessen { id: string; a: P; b: P; aKante: boolean; bKante: boolean }

// Zuordnung zu einer OSM- bzw. BAV-Haltestelle derselben Seite: Abstand ihres Punkts (bzw. ihrer BAV-Kante, ihrer Plattform) zum
// gemessenen Feld entlang der Achse höchstens so weit (Plan K5)
export const HALT_MESSUNG_ZUORDNUNG_M = 30
export const HALT_GEMESSEN_NAME = 'Haltestelle (gemessen)'
// Neubildung: die Mitte einer Messung gehört zum Segment mit dem kleinsten Abstand, höchstens so weit (breite Strasse: Bord bis 15 m
// von der Achse, dazu etwas Spiel); weiter weg trägt keine Achse sie, sie geht verloren und wird gemeldet
export const HALT_MESSUNG_ACHSE_M = 25
const ID_START = -100000   // Kennungen der Haltestellen nur aus der Messung (OSM positiv, nur BAV −1, −2 …)

const r2 = (v: number) => Math.round(v * 100) / 100

// Punkt fangen: an der nächsten AV-Bordkante im Radius (ohne Lot auf einen ersten Punkt: beide Punkte liegen längs derselben Kante),
// sonst der Klickpunkt. Ohne AV (Stadt ohne avKanton, AV nicht erreichbar) kanten = [] → immer der Klickpunkt.
// Beispiel: Kante (0,0)–(100,0), Klick (50, 1,2), Radius 3 → (50, 0) mit kante true; Klick (50, 4) → (50, 4), kante false.
export function haltPunktFangen(p: P, kanten: readonly Kante[], radiusM: number): { p: P; kante: boolean } {
  const f = kanten.length ? fangeAnKante(p, kanten as Kante[], radiusM) : null
  return f ? { p: f, kante: true } : { p, kante: false }
}

let zaehler = 0
export const neueHaltMessungId = (): string => `hm${Date.now().toString(36)}${(zaehler++).toString(36)}`

// Messung aus zwei gefangenen Punkten (auf den Zentimeter gerundet); id: bei «neu messen» die Kennung der ersetzten Messung
export function haltMessungAus(a: { p: P; kante: boolean }, b: { p: P; kante: boolean }, id = neueHaltMessungId()): HaltestelleGemessen {
  const rund = (p: P): P => [r2(p[0]), r2(p[1])]
  return { id, a: rund(a.p), b: rund(b.p), aKante: a.kante, bKante: b.kante }
}

// Lage einer Messung in der Abwicklung: Stationen der beiden Punkte (s0 < s1), Mitte s, Querabstand q (Mittel der Punkte), Seite aus q
// (q < 0 Seite B), Länge = s1 − s0 (das Feld im Plan), Mitte in LV95
export interface HaltMessungLage { s0: number; s1: number; s: number; q: number; seite: 'a' | 'b'; laenge: number; mitte: P }
export function haltMessungLage(m: HaltestelleGemessen, ab: Pick<Abwicklung, 'station'>): HaltMessungLage {
  const x = ab.station(m.a), y = ab.station(m.b)
  const s0 = r2(Math.min(x.s, y.s)), s1 = r2(Math.max(x.s, y.s)), q = r2((x.q + y.q) / 2)
  return { s0, s1, s: r2((s0 + s1) / 2), q, seite: q < 0 ? 'b' : 'a', laenge: r2(s1 - s0), mitte: [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2] }
}

// Segment für Typ und «ohne» (PlanSegment erfüllt es): Bereich der Station, Haltestellenangaben, Einbahn
export interface HaltSegment { id: number; s0: number; s1: number; nr?: string; haltestelle?: PlanHaltestelle; einbahn?: boolean }
// Segment an einer Station: das, in dessen Bereich sie liegt (an der Grenze das erste), sonst das nächste (wie segmentAnStation)
export function segmentAnMitte<T extends HaltSegment>(s: number, segmente: readonly T[]): T | undefined {
  let best: T | undefined, bestD = Infinity
  for (const sg of segmente) {
    const d = s < sg.s0 ? sg.s0 - s : s > sg.s1 ? s - sg.s1 : 0
    if (d < bestD - 1e-9) { best = sg; bestD = d }
  }
  return best
}

// «ohne Haltestelle» ausdrücklich auf dieser Seite: am Segment (Segmenttabelle «nein») bzw. am Abschnitt. Die Seite B einer Einbahn
// gilt in planHaltestelle als «ohne», ist aber keine Angabe des Nutzers: dort gewinnt die Messung
export const haltOhne = (sg: HaltSegment | undefined, seite: 'a' | 'b'): boolean =>
  !!sg?.haltestelle?.[seite].ohne && !(seite === 'b' && sg.einbahn)

// Seite einer OSM- bzw. BAV-Haltestelle wie in haltestelleImPlan vor den Angaben des Segments: BAV-Kante, sonst OSM-Seite, sonst
// Plattform; null = offen (nur Halteposition auf der Achse)
const seiteVon = (q: number): 'a' | 'b' => (q < 0 ? 'b' : 'a')
export const haltSeite = (h: HaltBestand): 'a' | 'b' | null =>
  h.kante ? seiteVon(h.kante.q) : !h.seiteOffen ? seiteVon(h.q) : h.plattform ? seiteVon(h.plattform.q) : null

// Abstand einer Haltestelle zum gemessenen Feld entlang der Achse: der kleinste ihrer Bezugspunkte (OSM-Punkt, BAV-Kante, Enden der
// Plattform); 0, wenn einer im Feld liegt
function abstandZumFeld(h: HaltBestand, s0: number, s1: number): number {
  const refs = [h.s, h.kante?.s, h.plattform?.s0, h.plattform?.s1].filter((v): v is number => v != null && Number.isFinite(v))
  return Math.min(...refs.map(r => Math.max(0, s0 - r, r - s1)))
}

// Auswertung je Messung: Lage, Segment an der Mitte, ob dort «ohne» gilt, und die OSM- bzw. BAV-Haltestelle, zu der sie gehört (null =
// eigene Haltestelle «Haltestelle (gemessen)», bei «ohne» immer null)
export interface HaltMessungAuswertung extends HaltMessungLage { m: HaltestelleGemessen; segment?: HaltSegment; ohne: boolean; halt: HaltBestand | null }
export interface HaltMessungErgebnis { messungen: HaltMessungAuswertung[]; haltestellen: HaltBestand[] }

// Messungen mit den Haltestellen des Bestands verbinden. Zuordnung je Haltestelle höchstens eine Messung, die nächsten Paare zuerst
// (wie bavKantenZuordnen); eine zweite Messung bei derselben Haltestelle wird eine eigene «Haltestelle (gemessen)». Rückgabe:
// haltestellen = Bestand mit den Messungen (zugeordnete: s und q aus der Messung, Seite nicht mehr offen, gemessen gesetzt; dazu die
// eigenen), nach s sortiert; die Messungen mit «ohne» fehlen dort.
// Beispiel: OSM-Halt «Aegertenstrasse» s 60 Seite A, Messung Seite A von s 45 bis 63 → gehört zu ihr, s 54, Feld 45 … 63.
export function haltMessungenAuswerten(messungen: readonly HaltestelleGemessen[] | undefined, ab: Pick<Abwicklung, 'station'>,
  haltestellen: readonly HaltBestand[], segmente: readonly HaltSegment[]): HaltMessungErgebnis {
  const aus: HaltMessungAuswertung[] = (messungen ?? []).map(m => {
    const l = haltMessungLage(m, ab)
    const sg = segmentAnMitte(l.s, segmente)
    return { ...l, m, ...(sg ? { segment: sg } : {}), ohne: haltOhne(sg, l.seite), halt: null }
  })
  const paare: { i: number; j: number; d: number }[] = []
  aus.forEach((x, i) => {
    if (x.ohne) return
    haltestellen.forEach((h, j) => {
      if (h.gemessen) return
      const sh = haltSeite(h)
      if (sh && sh !== x.seite) return
      const d = abstandZumFeld(h, x.s0, x.s1)
      if (d <= HALT_MESSUNG_ZUORDNUNG_M) paare.push({ i, j, d })
    })
  })
  paare.sort((a, b) => a.d - b.d || a.i - b.i || a.j - b.j)
  const mZu = new Map<number, number>(), hVergeben = new Map<number, number>()
  for (const { i, j } of paare) if (!mZu.has(i) && !hVergeben.has(j)) { mZu.set(i, j); hVergeben.set(j, i) }
  const gem = (x: HaltMessungAuswertung): HaltGemessen =>
    ({ id: x.m.id, s0: x.s0, s1: x.s1, q: x.q, seite: x.seite, aKante: x.m.aKante, bKante: x.m.bKante })
  const neu: HaltBestand[] = haltestellen.map((h, j) => {
    const i = hVergeben.get(j)
    if (i == null) return h
    const x = aus[i]
    x.halt = h
    const { seiteOffen: _o, ...rest } = h; void _o
    return { ...rest, s: x.s, q: x.q, gemessen: gem(x) }
  })
  aus.forEach((x, i) => {
    if (x.ohne || mZu.has(i)) return
    neu.push({ id: ID_START - i, s: x.s, q: x.q, p: x.mitte, name: HALT_GEMESSEN_NAME, tram: false, gemessen: gem(x), nurGemessen: true })
  })
  neu.sort((a, b) => a.s - b.s)
  return { messungen: aus, haltestellen: neu }
}

// Bestand für den Plan mit den Messungen des Abschnitts (planDatenVon); ohne Messungen derselbe Bestand, null bleibt null (lädt noch)
export function osmMitMessungen(osm: BestandOsm | null, messungen: readonly HaltestelleGemessen[] | undefined, ab: Pick<Abwicklung, 'station'>,
  segmente: readonly HaltSegment[]): BestandOsm | null {
  if (!osm || !messungen?.length) return osm
  return { ...osm, haltestellen: haltMessungenAuswerten(messungen, ab, osm.haltestellen, segmente).haltestellen }
}

// Vermerk der AV-Kante je Messung: «ohne AV-Kante» (beide Punkte frei), «Anfang ohne AV-Kante» bzw. «Ende ohne AV-Kante», sonst ''
export function ohneKanteText(m: Pick<HaltestelleGemessen, 'aKante' | 'bKante'>): string {
  return !m.aKante && !m.bKante ? 'ohne AV-Kante' : !m.aKante ? 'Anfang ohne AV-Kante' : !m.bKante ? 'Ende ohne AV-Kante' : ''
}

// ── Neubildung der Abschnitte (neubildung.ts) ──────────────────────────────────────────────────────────────────────────────────
// Die Messungen aller alten Abschnitte gehen an den neuen Abschnitt, dessen Achse ihre Mitte trägt: das Segment (Cand eines neuen
// Abschnitts) mit dem kleinsten Abstand der Mitte zu seiner Linie, höchstens HALT_MESSUNG_ACHSE_M. Trägt keines sie (Segment nicht mehr
// in der Strecke), ist die Messung verloren; verloren nennt die Nummer (1-basiert in alt) des alten Abschnitts.
function abstandZurLinie(p: P, g: readonly P[]): number {
  if (g.length === 1) return Math.hypot(p[0] - g[0][0], p[1] - g[0][1])
  let m = Infinity
  for (let i = 1; i < g.length; i++) {
    const a = g[i - 1], b = g[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
    m = Math.min(m, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy))
  }
  return m
}
/**
 * Einträge aller alten Abschnitte an die neuen verteilen (Neubildung): je Eintrag der neue Abschnitt, dessen Segment (Cand) die Mitte am
 * nächsten trägt, höchstens maxM; sonst verloren (Nummer des alten Abschnitts, 1-basiert). Doppelte Kennungen nur einmal. Gemeinsam für
 * die gemessenen Haltestellenmarkierungen und die Fussgängerstreifen von Hand (seit 14.11.2026, Plan AV-Geometrie A5).
 */
export function nachAchseVerteilen<T>(alt: readonly Section[], neu: readonly Section[], cands: readonly Pick<Cand, 'id' | 'geom'>[],
  liste: (s: Section) => readonly T[] | undefined, mitteVon: (x: T) => P, idVon: (x: T) => string, maxM = HALT_MESSUNG_ACHSE_M): { je: T[][]; verloren: number[] } {
  const linie = new Map(cands.map(c => [c.id, c.geom.map(p => zuLv95(p.lat, p.lon))]))
  const je: T[][] = neu.map(() => [])
  const verloren = new Set<number>()
  alt.forEach((s, k) => {
    for (const m of liste(s) ?? []) {
      const mitte = mitteVon(m)
      let best = -1, bestD = maxM
      neu.forEach((n, i) => {
        for (const id of n.candIds ?? []) {
          const g = linie.get(id)
          if (!g?.length) continue
          const d = abstandZurLinie(mitte, g)
          if (d < bestD - 1e-9 || (best < 0 && d <= bestD)) { best = i; bestD = d }
        }
      })
      if (best >= 0) { if (!je[best].some(x => idVon(x) === idVon(m))) je[best].push(m) } else verloren.add(k + 1)
    }
  })
  return { je, verloren: [...verloren] }
}
export const haltMessungenVerteilen = (alt: readonly Section[], neu: readonly Section[], cands: readonly Pick<Cand, 'id' | 'geom'>[]):
  { je: HaltestelleGemessen[][]; verloren: number[] } =>
  nachAchseVerteilen(alt, neu, cands, s => s.haltestellenGemessen, m => [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2], m => m.id)

// Achsen eines Abschnitts in Richtung der Seite A (wie App.avAchsen(s, true)) für die Abwicklung ohne geladenen Bestand (Liste im
// Reiter «Bestand», Messleiste)
export function achsenInRichtungA(s: Pick<Section, 'candIds' | 'candsGegenA'>, cands: readonly Pick<Cand, 'id' | 'geom'>[]): P[][] {
  const byId = new Map(cands.map(c => [c.id, c]))
  const gegen = new Set(s.candsGegenA ?? [])
  return (s.candIds ?? []).map(id => byId.get(id)).filter((c): c is Pick<Cand, 'id' | 'geom'> => !!c)
    .map(c => { const l = c.geom.map(p => zuLv95(p.lat, p.lon)); return gegen.has(c.id) ? l.reverse() : l })
}
