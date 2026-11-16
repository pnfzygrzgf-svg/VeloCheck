// ── AV-Werte je Segment (seit 11.11.2026, Segmenttabelle) ─────────────────────────────────────────────────
// Fahrbahnbreite, Trottoirs und Mittelinsel werden für den Abschnitt als Median über alle Segmente gemessen. Damit sichtbar
// wird, wo innerhalb eines Abschnitts der Querschnitt wechselt (Aufweitung, Schutzinsel an einer Querung, Trottoir
// endet), rechnet dieses Modul dieselben Messungen je Segment, mit den Flächen, die für den Abschnitt schon geladen sind.
// Achse in Richtung der Seite A (rechts = Seite A). Kurze Segmente (unter rund 25 m) liefern keine Fahrbahnbreite
// (weniger als drei Querschnitte) — dann bleibt der Wert leer.
// Seit 13.11.2026 (Plan AV-Geometrie A3) misst ein Segment am AV-Bord (messquerschnitt.ts): ein Bordmodell für den ganzen Abschnitt,
// je Segment dessen Messquerschnitte (alle 1 m, senkrecht zum Bord); verfügbar = Median, schmalste Stelle = Minimum der gezählten
// Stationen (ohne Einmündung, «Rand unbekannt» und Bucht; Trottoirnase zählt), Trottoir vom Bord senkrecht nach aussen, freie Breite
// an der Insel bis zum gemessenen Bord. Mit weniger als MESS_MIN_STATIONEN gezählten Stationen (kurzes Segment, kein Bord, Platz)
// wie bisher quer zur OSM-Achse (fahrbahnMessung 'osm', «aus OSM geschätzt»).
import type { AvFlaeche } from './av'
import type { P } from './lv95'
import { bordkanten, fahrbahnbreite, mittelinselnAlle, parkierungAufTrottoir, parkierungTiefe, trottoirbreiten, trottoirbreitenAusStrahlen, type Kante,
  type Mittelinsel, type ParkTiefe } from './breitenmessung'
import { fahrbahnAusQuerschnitten, inselBordBezug, messungAbschnitt, trottoirStrahlen, type MessOsm, type MessQuerschnitt } from './messquerschnitt'

// Freie Breite neben einer Insel je Seite A/B [m] und Zahl der gemessenen Querschnitte (seit 14.11.2026; breitenmessung.InselFrei)
export interface InselFreiAB { a: number; b: number; n: number }

export interface SegmentAv {
  fahrbahn?: number                 // Median der Querschnitte des Segments [m]
  // Schmalste Stelle (seit 13.11.2026): Minimum der Querschnitte des Segments [m, auf 0,1 m] und seine Station [m, ganze Meter]
  // ab dem Anfang des Segments in Richtung der Seite A. Die Platzprüfung der Planung je Segment rechnet damit (segmentplanung.ts,
  // fahrbahnImSegment): ein Konzept, das nur im Median Platz hat, passt an der Engstelle nicht. Fehlt ohne Fahrbahn.
  fahrbahnMin?: number
  fahrbahnMinS?: number
  // Seit 13.11.2026 (Plan AV-Geometrie A3): Grundlage von fahrbahn/fahrbahnMin/trottoir: 'bord' = Messquerschnitte am AV-Bord (fahrbahnMin
  // dann auf Zentimeter, wie die Klammer im Plan), 'osm' = Rückfall quer zur OSM-Achse (Raster 5 m, Median auf 0,1 m, Minimum auf 0,1 m).
  // querschnitte: die Messquerschnitte des Segments (nur mit 'bord'), Station an der Achse des Abschnitts (Abwicklung); daraus misst
  // der Plan Engstellen-Klammer, «Fb» der Masskette und den Ort des Profils
  fahrbahnMessung?: 'bord' | 'osm'
  querschnitte?: MessQuerschnitt[]
  // Trottoir je Seite [m], null = keines. Seit 12.11.2026 (E8b) auch je Segment: gruenA/B Grünstreifen zwischen Fahrbahn und
  // Trottoir [m] (null = keiner; trottoirbreiten), parkA/B Parkierung der Seite auf der Trottoirfläche (parkierungAufTrottoir,
  // nur wenn segmentWerteAlle die Parkfelder bekommt). Fehlt ein Feld (undefined), gilt in segmentSection der Wert des Abschnitts.
  trottoir?: { a: number | null | undefined; b: number | null | undefined; gruenA?: number | null; gruenB?: number | null; parkA?: boolean; parkB?: boolean }   // undefined = nicht messbar (VC16)
  insel?: (Mittelinsel & { grenze?: boolean }) | null   // Mittelinsel am Segment (längste, anzahl = alle am Segment), null = keine;
                                                         // grenze: sie liegt über der Grenze zum Nachbarsegment und zählt für beide
  inseln?: (Mittelinsel & { c: P; grenze?: boolean; frei?: InselFreiAB; station?: number })[]   // ALLE Inseln am Segment in Streckenrichtung mit Schwerpunkt (LV95): Tabelle «I1, I2», Karte, Plan (seit 12.11.2026)
  // je Insel seit 14.11.2026 (Plan Ablauf Bestand/Planung K1): frei = freie Breite Inselkante–Bord je Seite A/B (mittelinselnAlle,
  // Minimum aus Schwerpunkt und Inselenden; Achse in Richtung A: rechts = A, links = B), station = Schwerpunkt ab dem Anfang des
  // Segments in Richtung A [m, ganze Meter, auf das Segment begrenzt]; Grundlage der Engstelle an der Schutzinsel (segmentplanung.ts)
  // Lage des Segments auf der zusammenhängenden Achse (Station von–bis [m], seit 12.11.2026 E8b): dieselbe Stationierung wie
  // markierungenAbschnitt (Achsen hintereinander), damit segmentSection die Markierung je Segment nur aus den eigenen
  // Querschnitten nimmt (markierungImBereich)
  lage?: { s0: number; s1: number }
  // Parkierung je Seite A/B des Segments aus den Parkfeldern (seit 14.11.2026, Plan AV-Geometrie A4; parkierungTiefe mit den Feldern am
  // AV-Bord, amBord): Anordnung, erfasste Feldtiefe und bei Längsparkierung die angesetzte Breite nach der Parkregel. Nur wenn
  // segmentWerteAlle die Parkfelder bekommt und das Segment Felder hat; segmentSection nimmt eine Seite mit bord statt des Werts des
  // Abschnitts (Section.parkTiefe)
  park?: { a?: ParkTiefe; b?: ParkTiefe }
}

// Werte je Segment eines Abschnitts. achsen: die Segmente in Streckenrichtung, je in Richtung der Seite A, aneinander
// anschliessend. Fahrbahn und Trottoirs je Segment allein; die Inseln auf der ZUSAMMENHÄNGENDEN Achse des Abschnitts
// gesucht (eine Insel an der Stossstelle zweier Segmente läge sonst für beide «am Ende» und fiele weg; Kirchenfeldstrasse
// 307351477) und nach ihrer Lage ENTLANG der Strecke zugeordnet: Schwerpunkt ± halbe Länge; eine Insel, die über die
// Grenze zweier Segmente reicht, zählt für beide (grenze), damit sie an beiden Stellen sichtbar ist.
// park (seit 12.11.2026, E8b): Parkfelder ohne Velo-/Motorradfelder (wie in App «AV laden»); damit je Segment, ob die
// Parkierung einer Seite auf der Trottoirfläche liegt (parkA/B), und das Trottoir dort mit dem Zuschlag der Parktiefe gemessen
// wie für den Abschnitt (Neubrückstrasse). Ohne park bleiben parkA/B offen (Abschnittswert).
export function segmentWerteAlle(achsen: P[][], flaechen: AvFlaeche[], kanten: Kante[] = bordkanten(flaechen),
  park?: Parameters<typeof parkierungTiefe>[1], osm: MessOsm | null = null): SegmentAv[] {
  // zusammenhängende Achse und die Stationierung (Lage entlang der Strecke) der Segmentgrenzen. Codeprüfung 16.11.2026 (VC3): wie
  // bestand.abwicklung: läuft Seite A gegen die Streckenrichtung (Einbahn), sind die Segmente einzeln gedreht, ihre Reihenfolge aber die
  // der Strecke; dann in umgekehrter Reihenfolge verketten, sonst sprang die Achse zwischen den Segmenten (Station 224 m in 100 m)
  const dd = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const l0 = achsen[0], l1 = achsen[1]
  const umgekehrt = !!l0 && !!l1 && l0.length > 0 && l1.length > 0 && dd(l0[l0.length - 1], l1[0]) > dd(l0[0], l1[l1.length - 1])
  const folge = achsen.map((_, j) => j)
  if (umgekehrt) folge.reverse()
  const gesamt: P[] = [], bereich: [number, number][] = achsen.map(() => [0, 0])
  let st = 0
  for (const j of folge) {
    const s0 = st
    for (const p of achsen[j]) {
      const e = gesamt[gesamt.length - 1]
      if (!e) { gesamt.push(p); continue }
      const d = Math.hypot(e[0] - p[0], e[1] - p[1])
      if (d > 0.05) { gesamt.push(p); st += d }
    }
    bereich[j] = [s0, st]
  }
  // Messung am Bord für den ganzen Abschnitt (seit 13.11.2026, A3); die Inseln messen ihre freie Breite bis zum gemessenen Bord
  const mess = messungAbschnitt(achsen, flaechen, osm)
  const inseln = gesamt.length >= 2 ? mittelinselnAlle([gesamt], flaechen, kanten, mess ? inselBordBezug(mess) : undefined) : []
  // Lage je Segment an der Achse der Messung (Stationen der Abwicklung, unabhängig von der Reihenfolge der Segmente)
  const bereichMess = (l: P[]): [number, number] | null => {
    if (!mess || !l.length) return null
    const st = l.map(p => mess.ab.station(p).s)
    return [Math.min(...st), Math.max(...st)]
  }
  // Stationierung eines Punkts: Lage seines Fusspunkts auf der Achse
  const station = (c: P): number => {
    let best = Infinity, s = 0, bisher = 0
    for (let i = 1; i < gesamt.length; i++) {
      const a = gesamt[i - 1], b = gesamt[i], de = b[0] - a[0], dn = b[1] - a[1], ll = de * de + dn * dn, len = Math.sqrt(ll)
      const u = ll < 1e-6 ? 0 : Math.max(0, Math.min(1, ((c[0] - a[0]) * de + (c[1] - a[1]) * dn) / ll))
      const dist = Math.hypot(c[0] - a[0] - u * de, c[1] - a[1] - u * dn)
      if (dist < best) { best = dist; s = bisher + u * len }
      bisher += len
    }
    return s
  }
  const je = achsen.map(() => [] as (Mittelinsel & { c: P; s: number; grenze?: boolean; frei: InselFreiAB; station: number })[])
  for (const i of inseln) {
    const s = station(i.c), von = s - i.laenge / 2, bis = s + i.laenge / 2
    const treffer = achsen.map((_, j) => j).filter(j => Math.min(bis, bereich[j][1]) - Math.max(von, bereich[j][0]) >= 1)   // mindestens 1 m im Segment
    const mitte = (j: number) => (bereich[j][0] + bereich[j][1]) / 2
    const ziel = treffer.length ? treffer : [achsen.map((_, j) => j).reduce((b, j) => (Math.abs(s - mitte(j)) < Math.abs(s - mitte(b)) ? j : b), 0)]
    // Seite A rechts der Achse, B links (seit 14.11.2026)
    const frei: InselFreiAB = { a: i.frei.rechts, b: i.frei.links, n: i.frei.n }
    for (const j of ziel) je[j].push({ ...i, s, frei, station: Math.round(Math.min(bereich[j][1] - bereich[j][0], Math.max(0, s - bereich[j][0]))),
      ...(ziel.length > 1 ? { grenze: true } : {}) })
  }
  // Lage je Segment wie in markierungenAbschnitt: Punkte aller Achsen hintereinander, Länge aufsummiert (ohne Ausdünnen)
  // (VC3: in derselben Folge wie die Achse verkettet, je Segment von – bis)
  const lagen: [number, number][] = achsen.map(() => [0, 0])
  { let sum = 0, vorher: P | undefined
    for (const j of folge) { const s0 = Math.round(sum * 10) / 10; for (const p of achsen[j]) { if (vorher) sum += Math.hypot(p[0] - vorher[0], p[1] - vorher[1]); vorher = p }; lagen[j] = [s0, Math.round(sum * 10) / 10] } }
  return achsen.map((l, j) => {
    // am Bord (Messquerschnitte des Segments, Grenzstationen in beiden), sonst quer zur OSM-Achse wie bisher
    const b = bereichMess(l)
    const qsSeg = mess && b ? mess.qs.filter(q => q.s >= b[0] - 1e-6 && q.s <= b[1] + 1e-6) : []
    const fbBord = fahrbahnAusQuerschnitten(qsSeg)
    const fb = fbBord ?? fahrbahnbreite([l], flaechen, kanten)
    const pt = park ? parkierungAufTrottoir([l], flaechen, park) : null
    const tiefe = park ? parkierungTiefe([l], park) : null
    const zuschlag = pt ? { links: pt.links ? (tiefe?.links?.tiefe ?? 2) + 0.5 : 0, rechts: pt.rechts ? (tiefe?.rechts?.tiefe ?? 2) + 0.5 : 0 } : {}
    const tr = fbBord ? trottoirbreitenAusStrahlen(trottoirStrahlen(qsSeg), flaechen, zuschlag) : trottoirbreiten([l], flaechen, kanten, zuschlag)
    const liste = [...je[j]].sort((a, b) => a.s - b.s).map(({ s: _s, ...rest }) => rest)   // in Streckenrichtung: I1, I2, …
    const laengste = liste.length ? liste.reduce((a, b) => (b.laenge > a.laenge ? b : a)) : null
    const { c: _c, frei: _f, station: _st, ...ohneLage } = laengste ?? { c: undefined, frei: undefined, station: undefined }
    return {
      ...(fbBord && b ? { fahrbahn: Math.round(fbBord.median * 10) / 10, fahrbahnMin: Math.round(fbBord.min * 100) / 100,
        ...(fbBord.minS != null ? { fahrbahnMinS: Math.round(fbBord.minS - b[0]) } : {}), fahrbahnMessung: 'bord' as const, querschnitte: qsSeg }
        : fb ? { fahrbahn: Math.round(fb.median * 10) / 10, fahrbahnMin: Math.round(fb.min * 10) / 10,
        ...(fb.minS != null ? { fahrbahnMinS: Math.round(fb.minS) } : {}), fahrbahnMessung: 'osm' as const } : {}),
      trottoir: { a: tr.rechts, b: tr.links, gruenA: tr.gruen?.rechts ?? null, gruenB: tr.gruen?.links ?? null,
        ...(pt ? { parkA: pt.rechts && tr.rechts != null, parkB: pt.links && tr.links != null } : {}) },
      lage: { s0: lagen[j][0], s1: lagen[j][1] },
      ...(tiefe && (tiefe.links || tiefe.rechts) ? { park: { ...(tiefe.rechts ? { a: tiefe.rechts } : {}), ...(tiefe.links ? { b: tiefe.links } : {}) } } : {}),
      insel: laengste ? { ...(ohneLage as Mittelinsel & { grenze?: boolean }), anzahl: liste.length } : null,
      ...(liste.length ? { inseln: liste } : {}),
    }
  })
}
export const segmentWerte = (achseA: P[], flaechen: AvFlaeche[], kanten: Kante[] = bordkanten(flaechen)): SegmentAv =>
  segmentWerteAlle([achseA], flaechen, kanten)[0]

// Insel je Segment mit Handwert (SegmentHand.insel): null = keine, {breite, laenge} = von Hand (Fahrbahn an der Insel =
// Abschnitt + Insel, wenn die Fahrbahnbreite bekannt ist), undefined = die gemessene. Aus den Inseln aller Segmente die
// des Abschnitts: die längste, dazu die Anzahl (Grenz-Inseln einmal).
export function inselMitHand(gemessen: SegmentAv['insel'] | undefined, hand: { breite: number; laenge: number } | null | undefined, fahrbahnbreite: number): SegmentAv['insel'] | undefined {
  if (hand === undefined) return gemessen
  if (hand === null) return null
  return { breite: hand.breite, laenge: hand.laenge, fahrbahn: Number.isFinite(fahrbahnbreite) ? Math.round((fahrbahnbreite + hand.breite) * 10) / 10 : NaN, anzahl: 1 }
}
// Trottoir je Seite mit den Werten von Hand (SegmentHand.trottoir, je Way-Seite; aWay = Way-Seite der Seite A): ein Handwert
// (auch null = kein Trottoir) geht der AV vor; ohne Handwerte bleibt der AV-Wert
export function trottoirMitHand(av: SegmentAv | undefined, hand: { rechts?: number | null; links?: number | null } | undefined, aWay: 'rechts' | 'links'): SegmentAv | undefined {
  if (!hand || (hand.rechts === undefined && hand.links === undefined)) return av
  const bWay = aWay === 'rechts' ? 'links' : 'rechts'
  // Codeprüfung 16.11.2026 (VC29): ohne AV des Segments bleibt die andere Seite offen (undefined = Wert des Abschnitts), nicht «keines»
  const a = hand[aWay] !== undefined ? hand[aWay]! : av?.trottoir ? av.trottoir.a : undefined
  const b = hand[bWay] !== undefined ? hand[bWay]! : av?.trottoir ? av.trottoir.b : undefined
  return { ...(av ?? {}), trottoir: { ...(av?.trottoir ?? {}), a, b } }   // Grün/Parkierung des Segments bleiben (seit 12.11.2026)
}
// inselnJe (VC29): alle Inseln je Segment mit Schwerpunkt (SegmentAv.inseln; undefined bei Werten von Hand): eine Grenz-Insel, die schon beim
// Segment davor liegt (gleicher Schwerpunkt), zählt nur einmal, auch wenn sie in einem der beiden Segmente nicht die längste ist
export function inselDesAbschnitts(jeSegment: (SegmentAv['insel'] | undefined)[], inselnJe?: (SegmentAv['inseln'] | undefined)[]): Mittelinsel | null {
  const alle: Mittelinsel[] = []
  const nah = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5
  jeSegment.forEach((i, k) => {
    if (!i || !Number.isFinite(i.fahrbahn)) return
    const hier = inselnJe?.[k], davor = k > 0 ? inselnJe?.[k - 1] : undefined
    // dieselbe Grenz-Insel wie beim Segment davor: nur einmal zählen (die übrigen Inseln dieses Segments bleiben gezählt)
    const doppelt = hier && davor ? hier.filter(x => x.grenze && davor.some(y => y.grenze && nah(x.c, y.c))).length
      : !!i.grenze && k > 0 && !!jeSegment[k - 1]?.grenze && jeSegment[k - 1]!.laenge === i.laenge && jeSegment[k - 1]!.breite === i.breite ? 1 : 0
    const { grenze: _g, ...ohne } = i
    const anzahl = Math.max(1, i.anzahl) - doppelt
    if (anzahl > 0) alle.push({ ...ohne, anzahl })
  })
  if (!alle.length) return null
  const l = alle.reduce((a, b) => (b.laenge > a.laenge ? b : a))
  return { ...l, anzahl: alle.reduce((m, x) => m + x.anzahl, 0) }
}

// Abweichung vom Abschnittswert, die in der Tabelle hervorgehoben wird. Hat der Abschnitt (noch) keinen Wert — Trottoirs
// kommen erst mit der Planung —, wird nichts hervorgehoben; fehlt der Wert nur am Segment (kein Trottoir), schon.
export const FAHRBAHN_ABWEICHUNG_M = 0.5
export const TROTTOIR_ABWEICHUNG_M = 0.3
export const weichtAb = (segment: number | null | undefined, abschnitt: number | null | undefined, schwelle: number): boolean => {
  const s = segment ?? NaN, a = abschnitt ?? NaN
  if (!Number.isFinite(a)) return false
  if (!Number.isFinite(s)) return true
  return Math.abs(s - a) > schwelle + 1e-9
}
