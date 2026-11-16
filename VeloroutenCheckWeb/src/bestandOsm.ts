// ── Bestandesplan: Objekte aus OpenStreetMap (seit 12.11.2026) ───────────────────────────────────────────
// Eine Overpass-Abfrage im Umkreis der Segmente, nach dem Muster von fgsCheck (src/daten/osm.ts) und SichtweitenCheck
// (rechner/knoten.ts): Strassen mit ihren Knoten, Übergangsknoten (ist_uebergang), Lichtsignale, Querungswege und
// Haltestellen. Daraus für den Abschnitt:
//   • Fussgängerstreifen (FGS): Übergangsknoten auf den Segmenten oder ein Querungsweg (footway=crossing), der die Achse
//     schneidet; mit Lichtsignal, Markierung (gelbe Balken), Schutzinsel. Dieselben OSM-Kennungen wie im fgsCheck. Seit 12.11.2026 auch FGS
//     auf Seitenstrassen nahe der Einmündung, mit Querungslinie (der Plan zeichnet sie quer über die Seitenstrasse).
//   • Knoten: OSM-Knoten auf den Segmenten mit drei und mehr Strassenarmen (MFZ_HW ohne service, wie SichtweitenCheck
//     strassenArme), mit den Armen (Richtung, Name, Klasse) und ob eine LSA am Knoten steht (istLsaKnoten, vereinfacht).
//   • Lichtsignale und Haltestellen als Punkte.
// Keine Sichtweiten, keine Rechnung: nur der Bestand für Plan und Tabelle.
import { overpassFetch } from './overpass'
import { zuLv95, zuWgs, type P } from './lv95'
import { ladeBav } from './e5/daten/anbieter/gemeinsam/bav'
import { abwicklung, type Abwicklung, type SQ } from './bestand'

export const MFZ_HW = new Set(['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary',
  'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street', 'road'])
const HW_ALLE = [...MFZ_HW, 'service', 'pedestrian', 'busway']

export interface OsmWegRoh { id: number; tags: Record<string, string>; nodes: number[]; geom: P[] }   // geom in LV95
export interface OsmPunkt { id: number; tags: Record<string, string>; p: P }
// plattformen (seit 13.11.2026 abends): Haltestellenkanten als Linie oder Fläche (public_transport=platform bzw. highway=platform
// als Weg); ihre Länge entlang der Achse ist die Feldlänge der Haltestelle (bestandAuswerten, HaltBestand.plattform)
export interface BestandRoh { wege: OsmWegRoh[]; uebergaenge: OsmPunkt[]; ampeln: OsmPunkt[]; querungen: OsmWegRoh[]; haltestellen: OsmPunkt[]; plattformen?: OsmWegRoh[] }

/** fgs_netz.ist_uebergang: highway=crossing, crossing=* (ausser no), crossing_ref oder crossing:markings */
export const istUebergang = (t: Record<string, string>): boolean =>
  t.crossing !== 'no' && (t.highway === 'crossing' || !!(t.crossing || t.crossing_ref || t['crossing:markings']))

export function bestandAbfrage(geom: { lat: number; lon: number }[], padM = 40): string {
  const pad = padM / 111320
  const s = Math.min(...geom.map(p => p.lat)) - pad, n = Math.max(...geom.map(p => p.lat)) + pad
  const w = Math.min(...geom.map(p => p.lon)) - pad / Math.cos((s * Math.PI) / 180), e = Math.max(...geom.map(p => p.lon)) + pad / Math.cos((s * Math.PI) / 180)
  const bb = `${s},${w},${n},${e}`
  return `[out:json][timeout:25];(way(${bb})["highway"~"^(${HW_ALLE.join('|')})$"];)->.w;` +
    `(node(${bb})["highway"="crossing"];node(${bb})["crossing"];node(${bb})["crossing_ref"];node(${bb})["crossing:markings"];` +
    `node(${bb})["highway"="traffic_signals"];)->.n;` +
    `(way(${bb})["footway"="crossing"];way(${bb})["cycleway"="crossing"];)->.f;` +
    `(node(${bb})["highway"="bus_stop"];node(${bb})["railway"="tram_stop"];` +
    `node(${bb})["public_transport"~"^(platform|stop_position)$"][~"^(bus|trolleybus|tram)$"~"^yes$"];)->.h;` +
    // Plattformen als Linie oder Fläche (seit 13.11.2026 abends): Länge der Haltestelle
    `(way(${bb})["public_transport"="platform"];way(${bb})["highway"="platform"];)->.p;` +
    `.w out body geom;.n out body;.f out body geom;.h out body;.p out body geom;`
}

interface Roh { type: string; id: number; tags?: Record<string, string>; nodes?: number[]; geometry?: ({ lat: number; lon: number } | null)[]; lat?: number; lon?: number }
export function bestandParsen(data: { elements?: Roh[] }): BestandRoh {
  const aus: BestandRoh = { wege: [], uebergaenge: [], ampeln: [], querungen: [], haltestellen: [], plattformen: [] }
  for (const el of data.elements ?? []) {
    const t = el.tags ?? {}
    if (el.type === 'way' && el.nodes && el.geometry) {
      const geom = el.geometry.map(g => (g ? zuLv95(g.lat, g.lon) : null))
      if (geom.some(g => !g)) continue
      const weg: OsmWegRoh = { id: el.id, tags: t, nodes: el.nodes, geom: geom as P[] }
      if (t.public_transport === 'platform' || t.highway === 'platform') {
        aus.plattformen!.push(weg)
        if (HW_ALLE.includes(t.highway ?? '')) aus.wege.push(weg)   // eine Plattform als Fussgängerzone bleibt auch Strasse
      } else if (t.footway === 'crossing' || t.cycleway === 'crossing') aus.querungen.push(weg)
      else aus.wege.push(weg)
    } else if (el.type === 'node' && el.lat != null && el.lon != null) {
      const pt: OsmPunkt = { id: el.id, tags: t, p: zuLv95(el.lat, el.lon) }
      if (t.highway === 'traffic_signals') aus.ampeln.push(pt)
      if (istUebergang(t)) aus.uebergaenge.push(pt)
      if (t.highway === 'bus_stop' || t.railway === 'tram_stop' || t.public_transport) aus.haltestellen.push(pt)
    }
  }
  return aus
}

export async function ladeBestandOsm(geom: { lat: number; lon: number }[]): Promise<BestandRoh> {
  if (!geom.length) return { wege: [], uebergaenge: [], ampeln: [], querungen: [], haltestellen: [], plattformen: [] }
  return bestandParsen(await overpassFetch(bestandAbfrage(geom)) as { elements?: Roh[] })
}

// ── Auswertung für einen Abschnitt ───────────────────────────────────────────────────────────────────────
// Art der Querung nach OSM (seit 13.11.2026, Nutzerbefund Alpenstrasse: nicht jede Querung ist ein Fussgängerstreifen):
//   fgs       markiert (crossing=zebra|marked|uncontrolled oder crossing:markings ausser no) → gelbe Balken
//   querung   ausdrücklich ohne Markierung (crossing=unmarked|informal oder crossing:markings=no) → nur Umriss, «Querung»
//   offen     OSM nennt die Art nicht (z. B. nur crossing=traffic_signals oder highway=crossing ohne crossing=*) → «Querung, Art offen»
export type QuerungsArt = 'fgs' | 'querung' | 'offen'
export function querungsArt(t: Record<string, string>): QuerungsArt {
  const m = t['crossing:markings']
  if (['zebra', 'marked', 'uncontrolled'].includes(t.crossing) || (!!m && m !== 'no')) return 'fgs'
  if (['unmarked', 'informal'].includes(t.crossing) || m === 'no') return 'querung'
  return 'offen'
}
export const QUERUNG_TEXT: Record<QuerungsArt, string> = { fgs: 'Fussgängerstreifen', querung: 'Querung ohne Markierung', offen: 'Querung, Art in OSM offen' }
export interface FgsBestand { id: number; s: number; q: number; p: P; signal: boolean; markiert: boolean; art: QuerungsArt; insel: boolean; quelle: 'knoten' | 'weg'
  // Seitenstrasse (seit 12.11.2026): Vorentscheid ohne Fahrbahnränder: die Querungslinie schneidet die Achse nicht (ohne Linie:
  // Punkt weiter als FGS_M von der Achse). Ob der FGS ausserhalb der Hauptfahrbahn liegt, entscheidet der Plan mit dem Rand
  // (Bestandsplan.fgsAufSeitenstrasse). linie/laenge/linieSQ: der Querungsweg (footway=crossing) in LV95, seine Länge [m] und
  // abgewickelt in (s, q), damit der Plan auch eine schräge Einmündung richtig zeichnet.
  seitenstrasse: boolean; linie?: P[]; laenge?: number; linieSQ?: SQ[] }
/** FB11 (Codeprüfung 16.11.2026): so weit muss ein fast paralleler Arm rund 10 m nach dem Knoten neben der Achse liegen, damit er nicht die Achse selbst ist */
export const INSEL_ARM_WEG_M = 1
export interface ArmBestand { name: string; hw: string; richtung: [number, number]; einbahn: boolean }   // richtung: Einheitsvektor in (s, q)
export interface KnotenBestand { id: number; s: number; q: number; p: P; arme: ArmBestand[]; armeTotal: number; lsa: boolean; name: string   // arme: nur die Stummel abseits der Achse; armeTotal: alle Strassenarme
  /** Codeprüfung 16.11.2026 (FB11): fast parallele Arme (unter rund 17,5° zur Achse), die nicht die Achse selbst sind: nur für die
   *  Seiteninsel des Bordmodells (Abzweigung nurInsel), nicht als Stummel. Fehlt in älteren Ständen */
  inselArme?: [number, number][] }
export interface LsaBestand { id: number; s: number; q: number; p: P; fussgaenger: boolean }
export interface HaltBestand { id: number; s: number; q: number; p: P; name: string; tram: boolean; seiteOffen?: boolean; bucht?: boolean   // seiteOffen: nur Halteposition auf der Achse, Seite unbekannt; bucht: OSM bus_bay
  // Seit 13.11.2026 abends (Nutzerbefund Aegertenstrasse: der OSM-Punkt liegt in der Mitte des Zickzackfelds, die BAV-Haltekante am
  // vorderen Ende in Fahrtrichtung): kante = zugeordnete BAV-Haltekante (bavKantenZuordnen), ihr s ist das vordere Ende des Felds;
  // plattform = OSM-Plattform als Linie/Fläche (s0 … s1 entlang der Achse, q Mitte), ihre Länge die Feldlänge; nurBav = Haltestelle
  // nur aus der BAV-Kante (kein OSM-Halt dazu), Verkehrsmittel unbekannt («ÖV»)
  kante?: KanteBav; plattform?: { id: number; s0: number; s1: number; q: number }; nurBav?: boolean
  // Seit 14.11.2026 (Plan Ablauf Bestand/Planung K5): gemessen = Haltestellenmarkierung aus dem Luftbild (haltestelleGemessen.ts,
  // osmMitMessungen); Seite, Feld s0 … s1 und Länge gehen dann BAV, Plattform und der Annahme 20 m vor. nurGemessen = Haltestelle nur aus
  // der Messung (keine OSM- oder BAV-Haltestelle derselben Seite bis 30 m), Name «Haltestelle (gemessen)». Nie im geladenen Bestand
  // (bestandOsmRef), nur in den Plandaten (segmentplanung.planDatenVon)
  gemessen?: HaltGemessen; nurGemessen?: boolean }
// Gemessene Haltestellenmarkierung in der Abwicklung (seit 14.11.2026): Kennung der Messung (Section.haltestellenGemessen), Feld
// s0 < s1, Querabstand q (Mittel der beiden Punkte), Seite aus q, je Punkt an der AV-Bordkante gefangen oder nicht
export interface HaltGemessen { id: string; s0: number; s1: number; q: number; seite: 'a' | 'b'; aKante: boolean; bKante: boolean }
// BAV-Haltekante im Band des Abschnitts (seit 13.11.2026 abends; e5/.../bav.ts bavKanten): Kennung, SLOID, Name der Haltestelle
// («Bern, Aegertenstrasse»), Bezeichnung der Kante («B»), Lage abgewickelt (s, q) und in LV95
export interface KanteBav { id: string; sloid: string; name: string; bezeichnung: string; s: number; q: number; p: P }
// kantenBav (seit 13.11.2026 abends): alle BAV-Kanten im Band ±KANTE_BAND_M; fehlt, solange der BAV nicht geladen ist (oder ausfiel)
export interface BestandOsm { fgs: FgsBestand[]; knoten: KnotenBestand[]; lsa: LsaBestand[]; haltestellen: HaltBestand[]; kantenBav?: KanteBav[]
  /** Nachtrag C (C4, 14.11.2026): Zufahrten auf der Achse (Knoten, an dem ein Weg highway=service von einer Strasse abgeht), je mit dem
   *  Punkt ZUFAHRT_ARM_M auf dem Weg; nur für das Bordmodell (Einmündung statt Lücke), nicht als Knoten im Plan */
  zufahrten?: { p: P; arm: P }[] }

const AUF_ACHSE_M = 1.5      // ein Knoten liegt auf dem Abschnitt, wenn er so nahe an der Achse ist
const ZUFAHRT_ARM_M = 10     // Nachtrag C (C4): Armpunkt einer Zufahrt so weit auf dem service-Weg (wie ABZW_ARM_M im fgsCheck)
const FGS_M = 6              // Übergangsknoten bis so weit von der Achse (fgsCheck VERL_2)
const FGS_SEITE_M = 15       // seit 12.11.2026: Übergangsknoten und Querungswege auf Seitenstrassen nahe der Einmündung bis so weit
const LSA_KNOTEN_M = 30      // Lichtsignal bis so weit vom Knoten: LSA-Knoten (SichtweitenCheck LSA_ARM_M)
const HALT_M = 25
const PLATTFORM_M = 15       // seit 13.11.2026 abends: OSM-Plattform bis so weit vom Haltestellenpunkt (kürzester Abstand zur Linie)
export const KANTE_BAND_M = 15        // seit 13.11.2026 abends: BAV-Kanten bis so weit von der Achse gehören zum Abschnitt
// Seit 14.11.2026 (Browserprüfung X8): Haltestellen und BAV-Kanten höchstens so weit über ein Achsenende hinaus. Die Stationierung
// klemmt s auf 0 … Länge; ohne diese Grenze kamen über das Band (25 bzw. 15 m) die Haltestellen des Nachbarabschnitts mit, an das
// Ende geklemmt und mit dem Abstand zum Ende als q (Kirchenfeldstrasse, way 91560374 allein: «Aegertenstrasse» des Ways 307351477
// bei s 0 und q +23,7 bzw. −22,4, als zweite Haltestelle auf jeder Seite)
export const HALT_UEBER_ENDE_M = 5
// Wie weit ein Punkt über ein Ende der Achse hinaus liegt (Projektion auf die Verlängerung der Achse am Anfang bzw. Ende), 0 dazwischen.
// Beispiel: Achse von (0, 0) nach (100, 0); Punkt (−22, 3) → 22, Punkt (50, 20) → 0, Punkt (104, 0) → 4
export function ueberAchsenende(ab: Pick<Abwicklung, 'laenge' | 'punkt'>, p: P): number {
  const L = ab.laenge
  if (!(L > 0.1)) return 0
  const t = Math.min(1, L / 2)
  const vor = (o: P, r: P) => { const dx = o[0] - r[0], dy = o[1] - r[1], l = Math.hypot(dx, dy) || 1; return ((p[0] - o[0]) * dx + (p[1] - o[1]) * dy) / l }
  return Math.max(0, vor(ab.punkt(0, 0), ab.punkt(t, 0)), vor(ab.punkt(L, 0), ab.punkt(L - t, 0)))
}
export const KANTE_ZUORDNUNG_M = 60   // seit 13.11.2026 abends: BAV-Kante zu einer OSM-Haltestelle gleichen Namens bis so weit
const FGS_ENDE_M = 0.5    // seit 13.11.2026 abends: FGS und Querungen mindestens so weit innerhalb der Enden des Abschnitts

function schnittMitAchse(weg: P[], ab: Abwicklung): P | null {
  // erster Schnittpunkt des Wegs mit der Achse (Segmentschnitt in LV95)
  const A = ab.achse
  for (let i = 1; i < weg.length; i++) for (let j = 1; j < A.length; j++) {
    const p = weg[i - 1], r = [weg[i][0] - p[0], weg[i][1] - p[1]], q = A[j - 1], s = [A[j][0] - q[0], A[j][1] - q[1]]
    const den = r[0] * s[1] - r[1] * s[0]
    if (Math.abs(den) < 1e-9) continue
    const t = ((q[0] - p[0]) * s[1] - (q[1] - p[1]) * s[0]) / den, u = ((q[0] - p[0]) * r[1] - (q[1] - p[1]) * r[0]) / den
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [p[0] + t * r[0], p[1] + t * r[1]]
  }
  return null
}

export function bestandAuswerten(roh: BestandRoh, achsen: P[][]): BestandOsm {
  const ab = abwicklung(achsen)
  const imBand = (x: { s: number; d: number }, maxD: number) => x.d <= maxD && x.s >= -1 && x.s <= ab.laenge + 1
  // FGS und Querungen (seit 13.11.2026 abends; Nutzerbefund Jungfraustrasse: das Segment wurde mit «Segment teilen» vor einem FGS
  // gekürzt, der FGS kam über die Zugabe ±1 m trotzdem mit und erschien am Ende als «Seitenstrasse», weil sein Querungsweg die
  // gekürzte Achse nicht mehr schneidet): nur von s 0,5 bis Länge − 0,5. Knoten, LSA und Haltestellen wie bisher mit ±1 m.
  const imFgsBand = (x: { s: number; d: number }, maxD: number) => x.d <= maxD && x.s >= FGS_ENDE_M && x.s <= ab.laenge - FGS_ENDE_M
  const signalNah = (p: P, m: number) => roh.ampeln.some(a => Math.hypot(a.p[0] - p[0], a.p[1] - p[1]) <= m)
  // Fussgängerstreifen: Übergangsknoten, dann Querungswege ohne Knoten in der Nähe. Seit 12.11.2026 auch FGS auf
  // Seitenstrassen nahe der Einmündung (bis FGS_SEITE_M von der Achse), mit ihrer Querungslinie: der Plan zeichnet sie quer
  // über die Seitenstrasse statt quer über die Hauptfahrbahn. Ein Querungsweg, an dem ein Übergangsknoten liegt, gehört zu
  // diesem Knoten und zählt nicht nochmals.
  const fgs: FgsBestand[] = []
  const wegLaenge = (g: P[]) => g.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - g[i - 1][0], p[1] - g[i - 1][1]) : 0), 0)
  const linieVon = (g: P[]) => ({ linie: g, laenge: Math.round(wegLaenge(g) * 10) / 10,
    linieSQ: g.map(p => { const y = ab.station(p); return [Math.round(y.s * 100) / 100, Math.round(y.q * 100) / 100] as SQ }) })
  const verbraucht = new Set<number>()
  for (const u of roh.uebergaenge) {
    const x = ab.station(u.p)
    if (x.d > FGS_SEITE_M) continue
    // Querungswege am Knoten; oft am Knoten in zwei Hälften geteilt (Trottoir → Knoten → Trottoir): dann zusammengesetzt
    const ws = roh.querungen.filter(q => q.nodes.includes(u.id) && q.geom.length >= 2)
    ws.forEach(w => verbraucht.add(w.id))
    // ausserhalb der Enden: der Knoten entfällt mit seinen Querungswegen (sie zählen nicht nochmals als eigene Querung)
    if (!imFgsBand(x, FGS_SEITE_M)) continue
    let g: P[] | null = ws.length ? ws[0].geom : null
    if (ws.length >= 2) {
      const [a, b] = ws, ia = a.nodes.indexOf(u.id), ib = b.nodes.indexOf(u.id)
      if ((ia === 0 || ia === a.nodes.length - 1) && (ib === 0 || ib === b.nodes.length - 1)) {
        const ga = ia === 0 ? [...a.geom].reverse() : a.geom, gb = ib === 0 ? b.geom : [...b.geom].reverse()
        g = [...ga, ...gb.slice(1)]
      }
    }
    // Seitenstrasse: kein Querungsweg des Knotens schneidet die Achse und der Knoten liegt nicht auf ihr; ohne Weg: weiter als FGS_M
    const seitenstrasse = ws.length ? x.d > AUF_ACHSE_M && !ws.some(w => schnittMitAchse(w.geom, ab)) : x.d > FGS_M
    if (!ws.length && seitenstrasse) continue   // ohne Linie und weiter als FGS_M: zu unsicher (Parallelstrasse?)
    const t = u.tags
    fgs.push({ id: u.id, s: x.s, q: x.q, p: u.p, quelle: 'knoten', seitenstrasse, ...(g ? linieVon(g) : {}),
      signal: t.crossing === 'traffic_signals' || t['crossing:signals'] === 'yes' || signalNah(u.p, 5),
      markiert: querungsArt(t) === 'fgs', art: querungsArt(t),
      insel: t['crossing:island'] === 'yes' })
  }
  for (const w of roh.querungen) {
    if (verbraucht.has(w.id) || w.geom.length < 2) continue
    const p = schnittMitAchse(w.geom, ab)
    let x: { s: number; q: number; d: number }, pp: P
    if (p) {
      x = { ...ab.station(p), q: 0 }; pp = p
      if (!imFgsBand(x, FGS_SEITE_M)) continue
      if (fgs.some(f => !f.seitenstrasse && Math.abs(f.s - x.s) <= FGS_M)) continue
    } else {
      // Querungsweg auf einer Seitenstrasse: Lage = Mitte des Wegs (halbe Länge)
      let rest = wegLaenge(w.geom) / 2, i = 1
      while (i < w.geom.length - 1 && rest > Math.hypot(w.geom[i][0] - w.geom[i - 1][0], w.geom[i][1] - w.geom[i - 1][1])) { rest -= Math.hypot(w.geom[i][0] - w.geom[i - 1][0], w.geom[i][1] - w.geom[i - 1][1]); i++ }
      const a = w.geom[i - 1], b = w.geom[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      pp = [a[0] + ((b[0] - a[0]) * rest) / l, a[1] + ((b[1] - a[1]) * rest) / l]
      x = ab.station(pp)
      if (!imFgsBand(x, FGS_SEITE_M) || fgs.some(f => Math.hypot(f.s - x.s, f.q - x.q) <= FGS_M)) continue
    }
    const t = w.tags
    fgs.push({ id: w.id, s: x.s, q: x.q, p: pp, quelle: 'weg', seitenstrasse: !p, ...linieVon(w.geom), signal: t.crossing === 'traffic_signals' || signalNah(pp, 8),
      markiert: querungsArt(t) === 'fgs', art: querungsArt(t),
      insel: t['crossing:island'] === 'yes' })
  }
  fgs.sort((a, b) => a.s - b.s)
  // Knoten: OSM-Knoten der Strassen auf der Achse mit drei und mehr Strassenarmen
  const an = new Map<number, { w: OsmWegRoh; i: number }[]>()
  for (const w of roh.wege) w.nodes.forEach((n, i) => { if (!an.has(n)) an.set(n, []); an.get(n)!.push({ w, i }) })
  const knoten: KnotenBestand[] = []
  for (const [n, liste] of an) {
    const strasse = liste.filter(x => MFZ_HW.has(x.w.tags.highway ?? ''))
    const armeZahl = strasse.reduce((m, x) => m + (x.i > 0 ? 1 : 0) + (x.i < x.w.nodes.length - 1 ? 1 : 0), 0)
    if (armeZahl < 3) continue
    const p = liste[0].w.geom[liste[0].i]
    const x = ab.station(p)
    if (!imBand(x, AUF_ACHSE_M)) continue
    const arme: ArmBestand[] = [], inselArme: [number, number][] = []
    for (const { w, i } of strasse) for (const sd of [-1, 1]) {
      const j = i + sd
      if (j < 0 || j >= w.nodes.length) continue
      // Richtung des Arms: Sehne bis 10 m vom Knoten weg, in (s, q)
      let k = j, weit = 0, ziel = w.geom[j]
      while (weit < 10 && k + sd >= 0 && k + sd < w.nodes.length) { weit = Math.hypot(w.geom[k][0] - p[0], w.geom[k][1] - p[1]); if (weit >= 10) break; k += sd; ziel = w.geom[k] }
      const z = (ab.stationFrei ?? ab.station)(ziel), ds = z.s - x.s, dq = z.q - x.q, l = Math.hypot(ds, dq) || 1   // VC22: hinter dem Ende nicht geklemmt
      // Arme entlang der Achse selbst (der Abschnitt) nicht als Stummel: sie sind der Plan. FB11: ein fast paralleler Arm, dessen Punkt
      // rund 10 m weiter mehr als INSEL_ARM_WEG_M neben der Achse liegt, ist ein eigener Arm (nur für die Seiteninsel)
      if (Math.abs(dq) / l < 0.3) { if (Math.abs(dq) > INSEL_ARM_WEG_M) inselArme.push([ds / l, dq / l]); continue }
      const ow = w.tags.oneway === 'yes' || w.tags.oneway === '-1'
      arme.push({ name: w.tags.name ?? '', hw: w.tags.highway ?? '', richtung: [ds / l, dq / l], einbahn: ow })
    }
    const name = [...new Set(arme.map(a => a.name).filter(Boolean))].join(' / ')
    knoten.push({ id: n, s: x.s, q: x.q, p, arme, armeTotal: armeZahl, lsa: signalNah(p, 3) || signalNah(p, LSA_KNOTEN_M), name,
      ...(inselArme.length ? { inselArme } : {}) })
  }
  knoten.sort((a, b) => a.s - b.s)
  const lsa: LsaBestand[] = roh.ampeln.map(a => ({ a, x: ab.station(a.p) })).filter(({ x }) => imBand(x, 15))
    .map(({ a, x }) => ({ id: a.id, s: x.s, q: x.q, p: a.p, fussgaenger: !knoten.some(k => Math.hypot(k.s - x.s, k.q - x.q) <= LSA_KNOTEN_M) }))
  // Haltestellen: OSM führt je Kante Plattform und Halteposition; gleicher Name auf derselben Seite innert 40 m zählt einmal
  const haltestellen: HaltBestand[] = []
  // Reihenfolge: Plattformen und bus_stop (am Fahrbahnrand) vor Haltepositionen (auf der Achse, Seite unbekannt)
  const rang = (t: Record<string, string>) => (t.public_transport === 'stop_position' ? 1 : 0)
  for (const { h, x } of roh.haltestellen.map(h => ({ h, x: ab.station(h.p) })).filter(({ h, x }) => imBand(x, HALT_M) && ueberAchsenende(ab, h.p) <= HALT_UEBER_ENDE_M).sort((a, b) => rang(a.h.tags) - rang(b.h.tags) || b.x.d - a.x.d)) {
    const name = h.tags.name ?? ''
    const offen = Math.abs(x.q) < 1.5   // Halteposition auf der Achse: nur, wenn keine Plattform des Namens in der Nähe ist
    if (haltestellen.some(v => v.name === name && Math.abs(v.s - x.s) <= 40 && (offen || (v.q < 0) === (x.q < 0)))) continue
    haltestellen.push({ id: h.id, s: x.s, q: x.q, p: h.p, name, tram: h.tags.railway === 'tram_stop' || h.tags.tram === 'yes', ...(offen ? { seiteOffen: true } : {}),
      ...(h.tags.bus_bay && h.tags.bus_bay !== 'no' ? { bucht: true } : {}) })
  }
  // OSM-Plattformen als Linie oder Fläche (seit 13.11.2026 abends): die nächste Plattform bis PLATTFORM_M vom Haltestellenpunkt
  // auf derselben Seite (Vorzeichen q der Mitte; bei offener Seite jede); s0 … s1 = Bereich der Stützpunkte entlang der Achse
  // (bei einer Linie die Projektion der Endpunkte, bei einer Fläche ihr Umfang), mindestens 2 m lang. Jede Plattform einmal.
  const plattformen = (roh.plattformen ?? []).filter(w => w.geom.length >= 2).map(w => {
    const sq = w.geom.map(p => ab.station(p))
    return { w, s0: Math.min(...sq.map(x => x.s)), s1: Math.max(...sq.map(x => x.s)), q: sq.reduce((m, x) => m + x.q, 0) / sq.length }
  }).filter(x => x.s1 - x.s0 >= 2)
  const belegt = new Set<number>()
  for (const h of haltestellen) {
    let best: (typeof plattformen)[number] | null = null, bestD = Infinity
    for (const x of plattformen) {
      if (belegt.has(x.w.id) || (!h.seiteOffen && (x.q < 0) !== (h.q < 0))) continue
      const d = abstandZurLinie(h.p, x.w.geom)
      if (d <= PLATTFORM_M && d < bestD) { best = x; bestD = d }
    }
    if (best) { belegt.add(best.w.id); h.plattform = { id: best.w.id, s0: r2(best.s0), s1: r2(best.s1), q: r2(best.q) } }
  }
  // Nachtrag C (C4, 14.11.2026): Zufahrten (service) an Knoten auf der Achse, die an einer Strasse hängen; Armpunkt ZUFAHRT_ARM_M auf dem Weg
  const zufahrten: { p: P; arm: P }[] = []
  for (const [, liste] of an) {
    const svc = liste.filter(x => x.w.tags.highway === 'service')
    if (!svc.length || !liste.some(x => MFZ_HW.has(x.w.tags.highway ?? ''))) continue
    const p = liste[0].w.geom[liste[0].i], x = ab.station(p)
    if (!imBand(x, AUF_ACHSE_M)) continue
    for (const { w, i } of svc) for (const sd of [-1, 1]) {
      if (i + sd < 0 || i + sd >= w.nodes.length) continue
      let k = i + sd, ziel = w.geom[k]
      while (Math.hypot(ziel[0] - p[0], ziel[1] - p[1]) < ZUFAHRT_ARM_M && k + sd >= 0 && k + sd < w.nodes.length) { k += sd; ziel = w.geom[k] }
      const l = Math.hypot(ziel[0] - p[0], ziel[1] - p[1])
      // wie bei den Knotenarmen: ein Weg entlang der Achse ist keine Zufahrt (Codeprüfung 14.11.2026: Abschnitt auf einem service-Weg)
      const z = (ab.stationFrei ?? ab.station)(ziel), ds = z.s - x.s, dq = z.q - x.q   // VC22
      if (Math.abs(dq) / (Math.hypot(ds, dq) || 1) < 0.3) continue
      if (l > 1e-6) zufahrten.push({ p: [p[0], p[1]], arm: [p[0] + (ziel[0] - p[0]) * ZUFAHRT_ARM_M / l, p[1] + (ziel[1] - p[1]) * ZUFAHRT_ARM_M / l] })
    }
  }
  return { fgs, knoten, lsa, haltestellen, zufahrten }
}
const r2 = (v: number) => Math.round(v * 100) / 100
function abstandZurLinie(p: P, g: P[]): number {
  let m = Infinity
  for (let i = 1; i < g.length; i++) {
    const a = g[i - 1], b = g[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
    m = Math.min(m, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy))
  }
  return m
}

// ── BAV-Haltekanten (seit 13.11.2026 abends) ───────────────────────────────────────────────────────────────────────
// Name tolerant verglichen: Kleinschreibung, ohne Akzente, nur Buchstaben/Ziffern; gleich, wenn einer im anderen enthalten ist
// (mindestens 3 Zeichen), sodass «Bern, Aegertenstrasse» (BAV) zu «Aegertenstrasse» (OSM) passt. Ein OSM-Halt ohne Namen passt
// zu jeder Kante. Beispiel: haltNameGleich('Bern, Aegertenstrasse', 'Aegertenstrasse') → true; ('Bern, Bahnhof', 'Bubenberg') → false.
export const haltNameNorm = (n: string): string =>
  n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function haltNameGleich(bav: string, osm: string): boolean {
  const a = haltNameNorm(bav), b = haltNameNorm(osm)
  if (!b) return true
  if (!a) return false
  const [kurz, lang] = a.length <= b.length ? [a, b] : [b, a]
  return kurz.length >= 3 && lang.includes(kurz)
}
// Name der Haltestelle ohne Ort («Bern, Aegertenstrasse» → «Aegertenstrasse»)
export const haltNameKurz = (n: string): string => (n.includes(',') ? n.slice(n.indexOf(',') + 1).trim() : n.trim())

// BAV-Kanten für den Ausschnitt eines Abschnitts laden (seit 13.11.2026 abends): Rechteck um die Achsen (Mitte, halbe grössere
// Seite + KANTE_BAND_M + 5 m) über ladeBav (geo.admin, Ebene «Haltestellen und Haltekanten»). Fehler wirft die Funktion weiter;
// der Aufrufer fängt sie ab, ohne Kanten bleibt der Bestand wie bisher.
export async function ladeKantenBav(achsen: P[][]): Promise<{ id: string; sloid: string; name: string; bezeichnung: string; p: P }[]> {
  const ps = achsen.flat()
  if (!ps.length) return []
  const e0 = Math.min(...ps.map(p => p[0])), e1 = Math.max(...ps.map(p => p[0])), n0 = Math.min(...ps.map(p => p[1])), n1 = Math.max(...ps.map(p => p[1]))
  const { lat, lon } = zuWgs((e0 + e1) / 2, (n0 + n1) / 2)
  const r = Math.max(e1 - e0, n1 - n0) / 2 + KANTE_BAND_M + 5
  const d = await ladeBav(lat, lon, r)
  return (d.daten.kanten ?? []).map(k => ({ id: k.id, sloid: k.sloid, name: k.name, bezeichnung: k.bezeichnung, p: [k.p[0], k.p[1]] as P }))
}

// BAV-Kanten dem Bestand des Abschnitts zuordnen: Kanten im Band ±KANTE_BAND_M um die Achse (s −1 … Länge +1) kommen als
// kantenBav dazu; jede OSM-Haltestelle erhält die nächste Kante gleichen Namens (haltNameGleich) auf derselben Seite (Vorzeichen q;
// bei offener OSM-Seite jede) bis KANTE_ZUORDNUNG_M (Abstand in s, q), je Kante höchstens eine Haltestelle, die nächsten Paare
// zuerst. Kanten ohne OSM-Halt werden eigene Haltestellen (nurBav, Name ohne Ort, Kennung negativ). Rein, ohne Netz.
export function bavKantenZuordnen(osm: BestandOsm, kanten: readonly { id: string; sloid: string; name: string; bezeichnung: string; p: readonly [number, number] }[], achsen: P[][]): BestandOsm {
  const ab = abwicklung(achsen)
  const kb: KanteBav[] = kanten.map(k => ({ k, x: ab.station([k.p[0], k.p[1]]) }))
    .filter(({ k, x }) => x.d <= KANTE_BAND_M && x.s >= -1 && x.s <= ab.laenge + 1 && ueberAchsenende(ab, [k.p[0], k.p[1]]) <= HALT_UEBER_ENDE_M)
    .map(({ k, x }) => ({ id: k.id, sloid: k.sloid, name: k.name, bezeichnung: k.bezeichnung, s: r2(x.s), q: r2(x.q), p: [k.p[0], k.p[1]] as P }))
    .sort((a, b) => a.s - b.s || a.id.localeCompare(b.id))
  // ein zweiter Aufruf ersetzt die Zuordnung (Haltestellen nur aus dem BAV fallen zuerst weg)
  const osmHalte = osm.haltestellen.filter(h => !h.nurBav).map(h => { const { kante: _alt, ...rest } = h; void _alt; return rest as HaltBestand })
  const paare: { i: number; j: number; d: number }[] = []
  osmHalte.forEach((h, i) => kb.forEach((k, j) => {
    if (!haltNameGleich(k.name, h.name)) return
    if (!h.seiteOffen && (k.q < 0) !== (h.q < 0)) return
    const d = Math.hypot(k.s - h.s, k.q - h.q)
    if (d <= KANTE_ZUORDNUNG_M) paare.push({ i, j, d })
  }))
  paare.sort((a, b) => a.d - b.d)
  const hZu = new Map<number, number>(), kVergeben = new Set<number>()
  for (const { i, j } of paare) if (!hZu.has(i) && !kVergeben.has(j)) { hZu.set(i, j); kVergeben.add(j) }
  const haltestellen: HaltBestand[] = osmHalte.map((h, i) => (hZu.has(i) ? { ...h, kante: kb[hZu.get(i)!] } : h))
  kb.forEach((k, j) => {
    if (kVergeben.has(j)) return
    haltestellen.push({ id: -(j + 1), s: k.s, q: k.q, p: k.p, name: haltNameKurz(k.name), tram: false, kante: k, nurBav: true })
  })
  haltestellen.sort((a, b) => a.s - b.s)
  return { ...osm, haltestellen, kantenBav: kb }
}
