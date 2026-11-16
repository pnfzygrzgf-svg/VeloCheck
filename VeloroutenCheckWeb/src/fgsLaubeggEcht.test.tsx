// Nachtrag B (Plan AV-Geometrie, 14.11.2026), Befund S1: Fussgängerstreifen OSM 275422258 an der Laubeggstrasse mit dem ECHTEN Ausschnitt der
// Browserprüfung (testdaten/laubegg_275422258_*: Wege, Bestand-OSM und AV-Kacheln wie die App, abgerufen am 14.11.2026; © OpenStreetMap-
// Mitwirkende, ODbL; AV Kanton Bern über geodienste.ch). Ergänzt den vereinfachten Fall «Laubeggstrasse-ähnlich» in fgsAmBord.test.tsx
// (Fussweg-Mündung 3 m) um die echte Lücke von 11,3 m.
// Vor BK3 zeigte der Plan «7,8 + 5,3 m · Insel» (beide Fussweg-Öffnungen «Rand unbekannt», links ohne zweiten Anschlusspunkt, weil die
// Flächen am Abschnittsende endeten). Seit BK3 (Bordflucht über eine Öffnung, Bordmodell mit Achse und Flächen über die Abschnittsenden,
// Bezugspunkt in streifenEnden am Inselrand) enden beide äusseren Enden an der Bordflucht: «3,4 + 3,6 m · Insel». Soll fest in LV95
// (BORDECKEN/SOLL_T, vor der Korrektur bestimmt). Die 3,70 m im fgsCheck-Bericht des Nutzers stammen aus der bearbeiteten
// Luftbildgeometrie (Lage von Hand); der übernommene Luftbildstreifen geht der Rechnung weiter vor.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlanSvg, type PlanDaten } from './Bestandsplan'
import { abwicklung, fahrbahnraender, flaechenAbwickeln } from './bestand'
import { bestandAuswerten, bestandParsen } from './bestandOsm'
import { candsToSections } from './strecke'
import { zuLv95 } from './lv95'
import { avParsen } from './kartenbaustein/avDienst'
import { planBord, abzweigungenVon, ENDE_ZUGABE_M } from './planBord'
import { schnittBord, type P } from './kartenbaustein/bordmodell'
import { streifenEnden, RAND_ZUSCHLAG } from './kartenbaustein/streifenGeometrie'
import { LAGE_VON_HAND, type StreifenVonHand } from './kartenbaustein/streifenHand'
import { fgsHandSetzen, fgsSchluessel } from './fgsHand'
import { geradeSchnitte } from './kartenbaustein/geometrie'
import type { Cand } from './VeloMap'

// JSON über Vite (ohne node:fs, das Projekt hat keine Node-Typen; ohne Typableitung der grossen Dateien)
const DATEIEN = import.meta.glob('./testdaten/laubegg_275422258_*.json', { eager: true, import: 'default' }) as Record<string, unknown>
const lesen = (n: string): any => DATEIEN[`./testdaten/${n}`]
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
const kreuz = (a: P, b: P) => a[0] * b[1] - a[1] * b[0]
const WEGE = [1496518682, 1496518681]
const FGS = 275422258

// Abschnitt wie die App: Kandidaten = die beiden Wege (Tempo 30 von Hand wie im Nutzerfall), candsToSections, Achsen in Richtung A
const wege = lesen('laubegg_275422258_wege.json').elements as { id: number; tags: Record<string, string>; geometry: { lat: number; lon: number }[] }[]
const cands: Cand[] = WEGE.map(id => {
  const w = wege.find(x => x.id === id)!, l = w.geometry.map(p => zuLv95(p.lat, p.lon))
  let len = 0
  for (let i = 1; i < l.length; i++) len += dist(l[i - 1], l[i])
  return { id, wayId: id, ist: 'Mischverkehr', len, name: w.tags.name, geom: w.geometry, selected: true, bern: { dtv: 3000, speed: 30, dtvGeprueft: true } } as Cand
})
const sections = candsToSections(cands, 'bern')
const sec = sections[0]
const gegen = new Set(sec.candsGegenA ?? [])
const achsen: P[][] = (sec.candIds ?? []).map(id => { const l = cands.find(c => c.id === id)!.geom.map(p => zuLv95(p.lat, p.lon)); return gegen.has(id) ? l.reverse() : l })
const ab = abwicklung(achsen)
const flaechen = flaechenAbwickeln(avParsen(lesen('laubegg_275422258_av.json')), f => f.art, ab)
// wie die App (bestandLaden, seit BK3): AV für das Bordmodell bis ENDE_ZUGABE_M über die Abschnittsenden
const bordFlaechen = flaechenAbwickeln(avParsen(lesen('laubegg_275422258_av.json')), f => f.art, ab, 25, ENDE_ZUGABE_M)
const raender = fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 1, 25, flaechen.filter(f => f.art === 'Verkehrsinsel'))
const osm = bestandAuswerten(bestandParsen(lesen('laubegg_275422258_osm.json')), achsen)
const fgs = osm.fgs.find(f => f.id === FGS)!
const daten: PlanDaten = { ab, flaechen, bordFlaechen, park: [], raender, osm, segmente: [{ id: 1, wayId: WEGE[0], name: 'Laubeggstrasse', s0: 0, s1: ab.laenge, nr: '1.1',
  ausgang: [{ art: 'Fahrspur', breite: 4, richtung: 'B' }, { art: 'Fahrspur', breite: 4, richtung: 'A' }] }] }
const fgsText = (html: string) => html.match(new RegExp(`>FGS ${FGS} · ([^<]+)</text>`))?.[1] ?? null
// Bordmodell und Streifen wie Bestandsplan.tsx (planBordGemerkt ohne Haltestellen; fgsBord = schnittBord(…, 'rand') beider Seiten)
const pb = planBord(ab, bordFlaechen, abzweigungenVon(osm.knoten, ab), [])!
const m = pb.modell
const fgsBord = [...schnittBord(m, 'links', 'rand').teile, ...schnittBord(m, 'rechts', 'rand').teile]
const fahrbahnLv = flaechen.filter(f => f.art === 'Strasse_Weg' && f.lv?.length).map(f => f.lv!)
const inselnLv = flaechen.filter(f => f.art === 'Verkehrsinsel' && f.lv?.length).map(f => f.lv!)
const streifen = streifenEnden(fgs.p, ab.richtung(fgs.s), fahrbahnLv, inselnLv, fgs.linie && fgs.linie.length >= 2 ? fgs.linie : null,
  { breiteOsm: null, einbahn: false, bord: fgsBord })!
const n = streifen.achse, c = fgs.p
const punkt = (t: number): P => [c[0] + n[0] * t, c[1] + n[1] * t]
// Stationen der Abwicklung (das Bordmodell rechnet seit BK3 auf der um ENDE_ZUGABE_M verlängerten Achse, seine Stationen sind verschoben)
const sAb = (p: P) => (ab.stationFrei ?? ab.station)(p).s
const abwIn = (mm: typeof m, seite: 'links' | 'rechts') => mm.abweichungen.find(a => a.seite === seite && a.von && Math.abs(sAb(a.von) - 140) < 10)!
const abw = (seite: 'links' | 'rechts') => abwIn(m, seite)
/**
 * Soll der Streifenenden (Nachtrag B, BK3, festgehalten VOR der Korrektur, 14.11.2026): je Seite die letzte Ecke des Fahrbahnrands vor und
 * die erste nach der Fussweg-Mündung (Eckpunkte der AV-Fläche Strasse_Weg, dahinter Trottoir bzw. Grünfläche; Bord davor und danach
 * gleich gerichtet, je höchstens 2° zur Achse). Soll-Ende = Schnitt der Streifenachse mit der Geraden durch beide Ecken; Teilstreifen =
 * Abstand zur Insel (t −1,012 bzw. 1,212) minus zweimal RAND_ZUSCHLAG. Ergebnis: Seite A t −5,219 → 3,61 m, Seite B t 5,248 → 3,44 m.
 * Unabhängig davon, wie das Bordmodell die Mündung einstuft. Die Bilder des Nutzers (fgsCheck, Luftbildstreifen übernommen: beide
 * Hälften enden an dieser Bordflucht; automatisch: beide äusseren Enden in den Fusswegen) bestätigen die Lage.
 */
const BORDECKEN: Record<'A' | 'B', [P, P]> = {
  A: [[2602250.64, 1199502.35], [2602243.49, 1199505.10]],      // Seite A (Bordmodell rechts): Mündung 7,66 m, Nachbar uebrige_humusierte
  B: [[2602239.80, 1199496.02], [2602230.94, 1199499.43]],      // Seite B (Bordmodell links): Mündung 9,49 m, Nachbar Trottoir
}
const SOLL_T = { A: -5.219, B: 5.248 }
const sollT = (seite: 'A' | 'B') => {
  const [p1, p2] = BORDECKEN[seite], d: P = [p2[0] - p1[0], p2[1] - p1[1]]
  return kreuz([p1[0] - c[0], p1[1] - c[1]], d) / kreuz(n, d)
}
const teilA = streifen.abschnitte[0], teilB = streifen.abschnitte[streifen.abschnitte.length - 1]
const laenge = (t: { a: number; b: number }) => t.b - t.a - 2 * RAND_ZUSCHLAG

describe('S1 Laubeggstrasse FGS 275422258, echter Ausschnitt der Browserprüfung (B0)', () => {
  it('Abschnitt aus beiden Wegen, 150,49 m; FGS bei Station 144,12 auf der Insel, Querungsweg 41426172 (7 Punkte)', () => {
    expect(sections).toHaveLength(1)
    expect(sec.candIds).toEqual(WEGE)
    expect(ab.laenge).toBeCloseTo(150.49, 1)
    expect(fgs.s).toBeCloseTo(144.12, 1)
    expect(fgs.insel).toBe(true)
    expect(fgs.linie).toHaveLength(7)
  })
  it('der Plan zeigt «3,4 + 3,6 m · Insel» (vor BK3 «7,8 + 5,3 m · Insel», Befund der Browserprüfung)', () => {
    expect(fgsText(renderToStaticMarkup(<PlanSvg d={daten} k={10} />))).toBe('3,4 + 3,6 m · Insel')
  })
  it('Bordmodell (BK3): beide Fussweg-Öffnungen «oeffnung», verbunden, je mit beiden Anschlusspunkten in LV95 und der Herkunft der ' +
    'Verbindung (Bordflucht); vor BK3 «Rand unbekannt», links ohne zweiten Anschlusspunkt', () => {
    const r = abw('rechts'), l = abw('links')
    expect([r.art, r.verbunden, l.art, l.verbunden]).toEqual(['oeffnung', true, 'oeffnung', true])
    expect([sAb(r.von!), sAb(r.bis!)]).toEqual([expect.closeTo(134.41, 1), expect.closeTo(145.7, 1)])
    expect([sAb(l.von!), sAb(l.bis!)]).toEqual([expect.closeTo(144.14, 1), expect.closeTo(155.49, 1)])        // hinter dem Abschnittsende 150,49
    // Anschlusspunkte (Bordmodell, 2-m-Sonde: je eine Ecke weiter aussen als die Bordecken des Solls, auf derselben Flucht)
    const nahe = (p: P | null, q: P) => { expect(p).toBeTruthy(); expect(dist(p!, q)).toBeLessThan(0.01) }
    nahe(r.von, [2602252.40, 1199501.62]); nahe(r.bis, [2602241.86, 1199505.69])               // Seite A
    nahe(l.von, [2602239.80, 1199496.02]); nahe(l.bis, [2602229.20, 1199500.11])               // Seite B
    // seit der Codeprüfung 16.11.2026 (FB4, Kartenbaustein) zuerst gegen die Gerade des anderen Bords (wie vor Nachtrag C); gegen die Achse
    // (C4) nur noch, wo das nicht reicht
    expect(r.grund).toBe('Bordflucht über die Öffnung 11,3 m (Richtung 2,4°, Versatz 0,25 m)')
    expect(l.grund).toBe('Bordflucht über die Öffnung 11,4 m (Richtung 0,0°, Versatz 0,00 m)')
    // Herkunft je Streifenende: schnittBord (gemessener Rand) überbrückt genau diese Öffnung
    for (const [seite, a] of [['rechts', r], ['links', l]] as const)
      expect(schnittBord(m, seite, 'rand').ueberbrueckt.filter(x => dist(x.von, a.von!) < 0.01).map(x => x.grund)).toEqual([a.grund])
  })
  it('je Seite zwei Teilstreifen um die AV-Insel (t −1,01 … 1,21); beide äusseren Enden aus dem Bordmodell an der Bordflucht ' +
    '(t −5,18 bzw. 5,25), nicht mehr aus dem OSM-Fussweg bzw. in der Mündung (vorher −6,88 und 9,60)', () => {
    expect(streifen.abschnitte).toHaveLength(2)
    expect([teilA.a, teilA.b, teilB.a, teilB.b]).toEqual([expect.closeTo(-5.18, 1), expect.closeTo(-1.01, 1), expect.closeTo(1.21, 1), expect.closeTo(5.25, 1)])
    expect([laenge(teilA), laenge(teilB)]).toEqual([expect.closeTo(3.57, 1), expect.closeTo(3.44, 1)])
    expect([streifen.bordA, streifen.bordB, streifen.geklemmt, streifen.geschaetzt, streifen.achseText]).toEqual([true, true, false, false, 'fussweg'])
    expect(m.achse.station(punkt(-3)).q).toBeLessThan(0); expect(m.achse.station(punkt(3)).q).toBeGreaterThan(0)
    expect(geradeSchnitte(c, n, fgsBord).filter(t => Math.abs(t) <= 6)).toEqual([expect.closeTo(-5.18, 1), expect.closeTo(5.25, 1)])
  })
  it('Herleitung der Sollwerte: die vier Bordecken sind Eckpunkte der AV-Fläche Strasse_Weg; der Rand davor und danach ist gleich ' +
    'gerichtet (Bordflucht); Schnitt mit der Streifenachse t −5,219 (A) bzw. 5,248 (B): Teilstreifen 3,61 + 3,44 m', () => {
    const av = avParsen(lesen('laubegg_275422258_av.json'))
    const ecken = av.filter(f => f.art === 'Strasse_Weg').flatMap(f => f.ringe.flat())
    for (const p of [...BORDECKEN.A, ...BORDECKEN.B]) expect(Math.min(...ecken.map(q => dist(p, q)))).toBeLessThan(0.01)
    for (const k of ['A', 'B'] as const) expect(sollT(k)).toBeCloseTo(SOLL_T[k], 3)
    expect(-1.012 - SOLL_T.A - 2 * RAND_ZUSCHLAG).toBeCloseTo(3.61, 2)
    expect(SOLL_T.B - 1.212 - 2 * RAND_ZUSCHLAG).toBeCloseTo(3.44, 2)
    expect([teilA.b, teilB.a]).toEqual([expect.closeTo(-1.012, 2), expect.closeTo(1.212, 2)])        // Insel wie heute
    // die Anschlusspunkte des Bordmodells (2-m-Sonde, je eine Ecke weiter aussen) liegen auf derselben Flucht: Seite A t −5,18 statt −5,22
    const r = abw('rechts'), d: P = [r.bis![0] - r.von![0], r.bis![1] - r.von![1]]
    expect(kreuz([r.von![0] - c[0], r.von![1] - c[1]], d) / kreuz(n, d)).toBeCloseTo(-5.18, 1)
  })
  it('links findet das Bordmodell den zweiten Anschlusspunkt nur mit den Flächen hinter dem Abschnittsende (bordFlaechen, ENDE_ZUGABE_M): ' +
    'mit den Planflächen allein (bis 1 m nach dem Ende) bleibt links «Rand unbekannt»; die Ecke der Gartenanlage in der Mündung (q 7,4) ist ' +
    'seit Nachtrag C (C2) ein fremdes Randstück und kein Anschlusspunkt mehr; in der AV liegt dort Trottoir, die zweite Bordecke liegt auf dem gemessenen Rand', () => {
    const nur = planBord(ab, flaechen, abzweigungenVon(osm.knoten, ab), [])!.modell
    const g = abwIn(nur, 'links')
    expect([g.art, g.verbunden, g.bis]).toEqual(['unbekannt', false, null])
    expect(nur.rand.links.fremd.some(t => t.some(q => dist(q, [2602230.92, 1199496.76]) < 0.01))).toBe(true)
    const aufRand = (p: P) => m.rand.links.teile.some(t => t.some(q => dist(p, q) < 0.01))
    expect([aufRand(BORDECKEN.B[0]), aufRand(BORDECKEN.B[1])]).toEqual([true, true])
    expect(bordFlaechen.length).toBeGreaterThan(flaechen.length)
  })
  it('Soll (Nachtrag B, BK3): beide äusseren Enden an der Bordflucht über die Fussweg-Mündung (je 0,30 m von SOLL_T), Herkunft ' +
    'Bordmodell, Teilstreifen rund 3,4 + 3,6 m', () => {
    expect([streifen.bordA, streifen.bordB]).toEqual([true, true])
    expect(Math.abs(teilA.a - SOLL_T.A)).toBeLessThanOrEqual(0.3)
    expect(Math.abs(teilB.b - SOLL_T.B)).toBeLessThanOrEqual(0.3)
    expect(fgsText(renderToStaticMarkup(<PlanSvg d={daten} k={10} />))).toMatch(/^3,[3-7] \+ 3,[3-7] m · Insel$/)
  })
  it('der übernommene Luftbildstreifen (Streifen von Hand) geht der automatischen Rechnung vor (Vorgabe des Nutzers: diese Option ' +
    'bleibt immer)', () => {
    const t = (x: number): P => punkt(x)
    const hand: StreifenVonHand = { id: fgsSchluessel(fgs), breite: 3,
      teile: [{ p0: t(SOLL_T.A + RAND_ZUSCHLAG), p1: t(-1.012 - RAND_ZUSCHLAG) }, { p0: t(1.212 + RAND_ZUSCHLAG), p1: t(SOLL_T.B - RAND_ZUSCHLAG) }] }
    const html = renderToStaticMarkup(<PlanSvg d={{ ...daten, fgsHand: fgsHandSetzen(undefined, hand) }} k={10} />)
    expect(fgsText(html)).toMatch(new RegExp(`^3,[46] \\+ 3,[46] m · Insel · ${LAGE_VON_HAND}$`))
    expect(fgsText(renderToStaticMarkup(<PlanSvg d={daten} k={10} />))).toBe('3,4 + 3,6 m · Insel')         // ohne Hand: gerechnet
  })
})
