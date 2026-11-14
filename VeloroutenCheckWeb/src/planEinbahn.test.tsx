// Einbahn und Einmündung im Plan (seit 13.11.2026 abends, Nutzerbefunde Jungfraustrasse): Velo-Piktogramme nach der Lage im
// Querschnitt (nicht nach der AV-Fahrbahnmitte, die an einer Einmündung wandert), auf der Einbahn in Richtung A; FGS so lang wie
// der OSM-Querungsweg statt Bord–Bord der Einmündung; keine Achslinie mehr
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { lagenZwischen, PlanSvg, type PlanDaten } from './Bestandsplan'
import { abwicklung, type PlanFlaeche, type Rand } from './bestand'
import type { Teil } from './aufteilung'
// Einbahn, Velostreifen A als letztes Element; an s = 50 eine Einmündung: AV-Fahrbahn 20 m breit (Rand B −5, Rand A +15)
const ab = abwicklung([[[2600000, 1200000], [2600100, 1200000]]])
const raender = [{ s: 0, links: -5, rechts: 5 }, { s: 45, links: -5, rechts: 5 }, { s: 46, links: -5, rechts: 15 }, { s: 54, links: -5, rechts: 15 }, { s: 55, links: -5, rechts: 5 }, { s: 100, links: -5, rechts: 5 }]
const plan: Teil[] = [{ art: 'Fahrspur', breite: 5.5 }, { art: 'Velostreifen', breite: 2.5 }]
const fgs = { id: 1, s: 50, q: 0, p: [2600050, 1200000] as [number, number], signal: false, markiert: true, art: 'fgs' as const, insel: false, quelle: 'knoten' as const, seitenstrasse: false, linie: undefined, laenge: 8.2, linieSQ: [[50, -3.9], [50, 4.3]] as [number, number][] }
const d: PlanDaten = { ab, flaechen: [], park: [], raender, osm: { fgs: [fgs], knoten: [], lsa: [], haltestellen: [] }, modus: 'planung', planung: true,
  segmente: [{ id: 1, wayId: 1, name: 'T', s0: 0, s1: 100, nr: '1.1', ausgang: plan, einbahn: true, av: { fahrbahn: 8, trottoir: { a: null, b: null, gruenA: null, gruenB: null, parkA: null, parkB: null }, insel: null, inseln: [], lage: 'av' } as never }] }
it('Einbahn: alle Piktogramme in Richtung A (−90), auch neben der Einmündung; FGS 8,2 m lang statt 20 m; keine Achslinie', () => {
  const html = renderToStaticMarkup(<PlanSvg d={d} k={10} />)
  const winkel = [...html.matchAll(/class="plan-velo"[^>]*transform="rotate\(([-\d.]+)/g)].map(m => +m[1])
  expect(winkel.length).toBeGreaterThanOrEqual(2)
  expect(new Set(winkel)).toEqual(new Set([-90]))
  expect(html).toContain('FGS 1 · 8,2 m')   // Endpunkte des Querungswegs (−3,9 … 4,3 = 8,2 m), nicht Bord–Bord 20 m
  expect(html).not.toContain('stroke-dasharray="10 6"')
})

// Seit 13.11.2026 abends (Nutzerbefunde an den gedruckten Plänen, Jungfraustrasse): Bänder an beiden Borden verankert
// (lagenZwischen), FGS zwischen den Randsteinen (randsteineAnLinie), Knotenarme nur mit Namen
describe('Bänder an beiden Borden, FGS zwischen den Randsteinen, Knotenarme', () => {
  it('lagenZwischen: Stapel an Rand B und Rand A, Spuren teilen den Rest; Engstelle: Spuren 0, Stapel überlappen', () => {
    const r = (x: { q0: number; q1: number }[]) => x.map(l => [Math.round(l.q0 * 100) / 100, Math.round(l.q1 * 100) / 100])
    expect(r(lagenZwischen(plan, -4, 3))).toEqual([[-4, 0.5], [0.5, 3]])
    expect(r(lagenZwischen(plan, -4, 6))).toEqual([[-4, 3.5], [3.5, 6]])   // Verbreiterung: Velostreifen bleibt am Bord A
    const mitPark: Teil[] = [{ art: 'Parkierung', breite: 2 }, { art: 'Fahrspur', breite: 3 }, { art: 'Mittelinsel', breite: 1 }, { art: 'Fahrspur', breite: 3 }, { art: 'Velostreifen', breite: 1.5 }]
    expect(r(lagenZwischen(mitPark, -5, 5.5))).toEqual([[-5, -3], [-3, 0], [0, 1], [1, 4], [4, 5.5]])
    expect(r(lagenZwischen(mitPark, -2, 1))).toEqual([[-2, 0], [0, 0], [0, 0], [0, 0], [-0.5, 1]])   // Rest −0,5: überlappen
    // ohne Spur wie bisher ab Rand B
    expect(r(lagenZwischen([{ art: 'Velostreifen', breite: 2 }, { art: 'Parkierung', breite: 2 }], -3, 3))).toEqual([[-3, -1], [-1, 1]])
  })
  // Ränder B −4 / A +4, bei s 45…55 A +3 (Verengung); Plan Fahrspur 5,5 + Velostreifen 2,5; Engstelle 45–55 auf Seite A
  const rv: Rand[] = Array.from({ length: 101 }, (_, s) => ({ s, links: -4, rechts: s >= 45 && s <= 55 ? 3 : 4 }))
  const dv: PlanDaten = { ...d, raender: rv, osm: { fgs: [], knoten: [], lsa: [], haltestellen: [] },
    segmente: [{ ...d.segmente[0], engstellen: [{ s0: 45, s1: 55, breite: 7, text: 'Engstelle 7,00 m · Velostreifen 2,50 ohne Platz', seite: 'A' }] }] }
  it('Velostreifen-Grenzlinie folgt dem Bord A: bei s 50 auf q 0,5 (3 − 2,5), nicht 1,5; Engstellen-Klammer bleibt', () => {
    const html = renderToStaticMarkup(<PlanSvg d={dv} k={10} />)
    const linie = html.match(/class="plan-linie plan-linie-velo" points="([^"]+)"/)
    expect(linie).not.toBeNull()
    // abgewickelt: x = 40 + (100 − s)·10, y = 64 + (22 − q)·10 → s 50: x 540; q 0,5 → y 279; s 20 (Bord A +4): q 1,5 → y 269
    const pts = linie![1].split(' ')
    expect(pts).toContain('540.0,279.0')
    expect(pts).not.toContain('540.0,269.0')
    expect(pts).toContain('840.0,269.0')
    expect(html).toContain('class="plan-engstelle"')
    expect(html).toContain('<title>Engstelle 7,00 m · Velostreifen 2,50 ohne Platz</title>')
  })
  it('FGS-Text mit der Länge zwischen den Randsteinen (Querungsweg 12 m, Strasse ±3,15 → 6,3 m)', () => {
    const fl: PlanFlaeche[] = [{ art: 'Strasse_Weg', ringe: [[[0, -3.15], [100, -3.15], [100, 3.15], [0, 3.15], [0, -3.15]]] }]
    const f2 = { ...fgs, s: 30, laenge: 12, linieSQ: [[30, -6], [30, 6]] as [number, number][] }
    const html = renderToStaticMarkup(<PlanSvg d={{ ...dv, flaechen: fl, raender: rv.map(x => ({ ...x, links: -3.15, rechts: 3.15 })), osm: { fgs: [f2], knoten: [], lsa: [], haltestellen: [] } }} k={10} />)
    expect(html).toContain('FGS 1 · 6,3 m')
    expect(html).not.toContain('FGS 1 · 12,0 m')
  })
  it('Knotenarme: nur Name entlang des Arms und Kreis, keine graue Linie, keine Achslinie', () => {
    const knoten = [{ id: 9, s: 60, q: 0, p: [2600060, 1200000] as [number, number], arme: [{ name: 'Seitengasse', hw: 'residential', richtung: [0, 1] as [number, number], einbahn: false }], armeTotal: 3, lsa: false, name: 'Seitengasse' }]
    const html = renderToStaticMarkup(<PlanSvg d={{ ...dv, osm: { fgs: [], knoten, lsa: [], haltestellen: [] } }} k={10} />)
    expect(html).toMatch(/class="plan-arm-name" transform="translate\(440\.0 144\.0\) rotate\(-90\.0\)"[^>]*>Seitengasse</)
    expect(html).not.toContain('stroke-opacity="0.15"')
    expect(html).not.toContain('stroke-dasharray="6 4"')
    expect(html).toMatch(/<circle cx="440" cy="284" r="5"/)
  })
})

// Normalbord (seit 13.11.2026 abends, Nutzerbefunde Alpenstrasse/Dufourstrasse): Bänder laufen über eine Einmündung gerade durch,
// ein FGS endet dort am Normalbord statt an der Trottoirecke in der Mündung; eine Trottoirnase bleibt eine Verengung
it('Normalbord: Velostreifen-Linie bleibt über der Einmündung (Bord A +15 bei s 46…54) auf q 1,5; FGS in der Mündung endet am Normalbord', () => {
  // Ränder alle 1 m wie fahrbahnraender; Rand A springt bei s 46…54 auf +15 (Einmündung, nicht als solche markiert)
  const rm: Rand[] = Array.from({ length: 101 }, (_, s) => ({ s, links: -5, rechts: s >= 46 && s <= 54 ? 15 : 5 }))
  // AV-Fahrbahn des Segments passend zu den Rändern (10 m), sonst griffe die Regel der verlässlichen Seite
  const seg10 = { ...d.segmente[0], av: { ...(d.segmente[0].av as object), fahrbahn: 10 } as never }
  const html = renderToStaticMarkup(<PlanSvg d={{ ...d, raender: rm, segmente: [seg10] }} k={10} />)
  const linie = html.match(/class="plan-linie plan-linie-velo" points="([^"]+)"/)
  const pts = linie![1].split(' ')
  // Station s 46 (x 580): Normalbord A = Median (5) + 0,5 = 5,5 → q 3,0 → y 254; ungekappt wäre q 12,5 → y 159
  expect(pts).toContain('580.0,254.0')
  expect(pts).not.toContain('580.0,159.0')
  // FGS bei s 50 mit Querungsweg bis q 14 auf der Strassenfläche (Mündung): Enden am Normalbord ±(5,5 + 0,3), nicht 14
  const fl: PlanFlaeche[] = [{ art: 'Strasse_Weg', ringe: [[[0, -5], [100, -5], [100, 5], [54, 5], [54, 15], [46, 15], [46, 5], [0, 5], [0, -5]]] }]
  const f2 = { ...fgs, s: 50, laenge: 20, linieSQ: [[50, -6], [50, 14]] as [number, number][] }
  const h2 = renderToStaticMarkup(<PlanSvg d={{ ...d, raender: rm, segmente: [seg10], flaechen: fl, osm: { fgs: [f2], knoten: [], lsa: [], haltestellen: [] } }} k={10} />)
  expect(h2).toMatch(/FGS 1 · 10,[0-9] m/)
  expect(h2).not.toMatch(/FGS 1 · 1[89],[0-9] m/)
})

// Verlässliche Seite (seit 13.11.2026 abends, Nutzerbefund Jungfraustrasse): liegt der rechte AV-Rand auf dem ganzen Segment
// viel zu weit aussen (8 bis 11 m, eine weitere Strasse_Weg-Fläche schliesst an), während der linke stabil ist, hängen die Bänder
// an der stabilen Seite und die andere liegt um die AV-Fahrbahn (Median) daneben; ein FGS endet ebenfalls dort
it('stabile Seite: Rand A 8…11 m unbrauchbar, Rand B −4 stabil, AV-Fahrbahn 8 → Velostreifen bei q 1,5…4, FGS 8,3 m', () => {
  const rm: Rand[] = Array.from({ length: 101 }, (_, s) => ({ s, links: -4, rechts: 8 + 0.03 * s }))
  const seg = { ...d.segmente[0], av: { fahrbahn: 8, trottoir: { a: null, b: null, gruenA: null, gruenB: null, parkA: null, parkB: null }, insel: null, inseln: [], lage: 'av' } as never }
  const html = renderToStaticMarkup(<PlanSvg d={{ ...d, raender: rm, segmente: [seg] }} k={10} />)
  const pts = html.match(/class="plan-linie plan-linie-velo" points="([^"]+)"/)![1].split(' ')
  // s 50 (x 540): Velostreifen-Grenze bei q = −4 + 8 − 2,5 = 1,5 → y = 64 + (22 − 1,5)·10 = 269; ungekappt wäre q 7 → y 214
  expect(pts).toContain('540.0,269.0')
  expect(pts).not.toContain('540.0,214.0')
  const fl: PlanFlaeche[] = [{ art: 'Strasse_Weg', ringe: [[[0, -4], [100, -4], [100, 11], [0, 11], [0, -4]]] }]
  const f2 = { ...fgs, s: 50, laenge: 16, linieSQ: [[50, -5], [50, 11]] as [number, number][] }
  const h2 = renderToStaticMarkup(<PlanSvg d={{ ...d, raender: rm, segmente: [seg], flaechen: fl, osm: { fgs: [f2], knoten: [], lsa: [], haltestellen: [] } }} k={10} />)
  expect(h2).toMatch(/FGS 1 · 8,[0-9] m/)
})

// Seit 13.11.2026 abends: FGS aus dem Kartenbaustein (streifenGeometrie.streifenEnden, wie fgsCheck), wenn die Flächen ihre Lage in
// LV95 tragen (PlanFlaeche.lv): Enden 0,30 m vor der Bordkante, eine Trottoirnase (Loch der Strassenfläche) kürzt
describe('FGS aus der Streifengeometrie des fgsCheck', () => {
  const E = 2600000, N = 1200000
  const rv: Rand[] = Array.from({ length: 101 }, (_, s) => ({ s, links: -4, rechts: 4 }))
  const ohneLinie = { ...fgs, laenge: undefined, linieSQ: undefined, linie: undefined }
  const strasse = (mitNase: boolean): PlanFlaeche => ({ art: 'Strasse_Weg',
    // abgewickelt: q positiv rechts der Achse (Richtung Ost), also Süden
    ringe: [[[0, -4], [100, -4], [100, 4], [0, 4]], ...(mitNase ? [[[48, -4], [52, -4], [52, -1], [48, -1]] as [number, number][]] : [])],
    lv: [[[E, N - 4], [E + 100, N - 4], [E + 100, N + 4], [E, N + 4]], ...(mitNase ? [[[E + 48, N + 1], [E + 52, N + 1], [E + 52, N + 4], [E + 48, N + 4]] as [number, number][]] : [])] })
  const plan = (fl: PlanFlaeche[]) => renderToStaticMarkup(<PlanSvg d={{ ...d, raender: rv, flaechen: fl, osm: { fgs: [ohneLinie], knoten: [], lsa: [], haltestellen: [] } }} k={10} />)
  it('gerade Strasse N ±4: FGS 7,4 m (8 m − 2 × 0,30)', () => {
    expect(plan([strasse(false)])).toContain('FGS 1 · 7,4 m')
  })
  it('Trottoirnase als Loch (N 1…4 bei E 48…52): Fahrbahn −4…+1 = 5 m, FGS 4,4 m', () => {
    expect(plan([strasse(true)])).toContain('FGS 1 · 4,4 m')
  })
  it('FGS über eine Insel (Knoten auf der Insel, crossing:island): beide Teilstreifen als Balken, Text mit beiden Längen', () => {
    // Laubeggstrasse FGS 275422258 (Nutzerbefund 14.11.2026): bis dahin nur der Teil bis zur Insel. Strasse N ±6 mit einem Loch für
    // die Insel N −1 … +1 bei E 47 … 53; der Knoten liegt auf der Insel (Achse)
    const rv6: Rand[] = Array.from({ length: 101 }, (_, s) => ({ s, links: -6, rechts: 6 }))
    const fl: PlanFlaeche[] = [{ art: 'Strasse_Weg', ringe: [[[0, -6], [100, -6], [100, 6], [0, 6]], [[47, -1], [53, -1], [53, 1], [47, 1]]],
      lv: [[[E, N - 6], [E + 100, N - 6], [E + 100, N + 6], [E, N + 6]], [[E + 47, N - 1], [E + 53, N - 1], [E + 53, N + 1], [E + 47, N + 1]]] },
      { art: 'Verkehrsinsel', ringe: [[[47, -1], [53, -1], [53, 1], [47, 1]]], lv: [[[E + 47, N - 1], [E + 53, N - 1], [E + 53, N + 1], [E + 47, N + 1]]] }]
    const html = renderToStaticMarkup(<PlanSvg d={{ ...d, raender: rv6, flaechen: fl, osm: { fgs: [{ ...ohneLinie, insel: true }], knoten: [], lsa: [], haltestellen: [] } }} k={10} />)
    expect(html).toContain('FGS 1 · 4,4 + 4,4 m · Insel')
    expect((html.match(/<polygon points="[^"]*" fill="url\(#[^"]*-fgs[^"]*\)"/g) ?? []).length).toBe(2)   // je Teil ein gelber Balken
  })
  it('ohne Lage in LV95 (nur ringe) weiter über die Randsteine: 8,0 m', () => {
    const { lv: _lv, ...ohneLv } = strasse(false)
    expect(plan([ohneLv])).toContain('FGS 1 · 8,0 m')
  })
})
