import { describe, it, expect } from 'vitest'
import { abwicklung, bordLinien, flaechenAbwickeln, fahrbahnraender, linieZwischen, parkfeldgruppen, randsteineAnLinie, type PlanFlaeche, type SQ } from './bestand'
import { bavKantenZuordnen, bestandAuswerten, bestandParsen, haltNameGleich, istUebergang, ueberAchsenende, type BestandRoh } from './bestandOsm'
import type { P } from './lv95'

const rechteck = (e0: number, n0: number, e1: number, n1: number): P[] => [[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]]

describe('Abwicklung des Abschnitts (bestand.ts)', () => {
  // Achse nach Osten, N = 5: rechts der Richtung ist Süden (q > 0 = Seite A)
  const ab = abwicklung([[[0, 5], [100, 5]], [[100, 5], [150, 5]]])
  it('Länge, Segmentgrenzen, Station und Querabstand', () => {
    expect(ab.laenge).toBe(150)
    expect(ab.grenzen).toEqual([0, 100, 150])
    expect(ab.station([40, 2])).toEqual({ s: 40, q: 3, d: 3 })     // südlich = rechts = Seite A
    expect(ab.station([120, 9])).toEqual({ s: 120, q: -4, d: 4 })  // nördlich = links = Seite B
    expect(ab.punkt(40, 3)).toEqual([40, 2])
  })
  it('Segmente in umgekehrter Reihenfolge (Seite A gegen die Strecke): Achse hängt trotzdem zusammen', () => {
    const r = abwicklung([[[100, 5], [0, 5]], [[150, 5], [100, 5]]])   // je gedreht (Richtung A nach Westen), Reihenfolge noch die der Strecke (nach Osten)
    expect(r.laenge).toBe(150)
    expect(r.grenzen).toEqual([0, 50, 150])   // zuerst das 50-m-Stück (150 → 100), dann das 100-m-Stück
    expect(r.station([120, 5]).s).toBe(30)
  })
  it('Flächen abwickeln und Fahrbahnränder je Station', () => {
    const fl = flaechenAbwickeln([{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 150, 10)] }, { art: 'Trottoir', ringe: [rechteck(0, 10, 150, 12)] },
      { art: 'Gebaeude', ringe: [rechteck(0, 200, 10, 210)] }], f => f.art, ab)
    expect(fl.map(f => f.art)).toEqual(['Strasse_Weg', 'Trottoir'])   // das Gebäude liegt zu weit weg
    const r = fahrbahnraender(fl.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 50)
    expect(r.map(x => [x.s, x.links, x.rechts])).toEqual([[0, -5, 5], [50, -5, 5], [100, -5, 5], [150, -5, 5]])
    // eine Insel als Loch in der Strassenfläche und eine zweite Strassenfläche daneben ändern den Rand nicht
    const mitInsel = flaechenAbwickeln([{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 80, 10), rechteck(40, 4, 60, 6)] }, { art: 'Strasse_Weg', ringe: [rechteck(80, 0, 150, 10)] }], f => f.art, ab)
    expect(fahrbahnraender(mitInsel, ab.laenge, 50).map(x => [x.links, x.rechts])).toEqual([[-5, 5], [-5, 5], [-5, 5], [-5, 5]])
  })
  it('Einmündung links (seit 12.11.2026): Rand läuft gerade durch, Station als Einmündung gekennzeichnet', () => {
    // Hauptstrasse 100 m, 10 m breit (Rand ±5); Seitenstrasse 6 m breit bei s 40–46 nach Norden (links), eigene AV-Fläche, die an
    // der Hauptstrasse hängt; das Trottoir fehlt dort. Ohne Glättung läge der linke Rand bei s 45 erst bei −20.
    const a1 = abwicklung([[[0, 5], [100, 5]]])
    const fl = flaechenAbwickeln([{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 100, 10)] }, { art: 'Strasse_Weg', ringe: [rechteck(40, 10, 46, 25)] }], f => f.art, a1)
    const r = fahrbahnraender(fl, a1.laenge)
    const bei = (s: number) => r.find(x => x.s === s)!
    expect(bei(40).links).toBeCloseTo(-5, 1)
    expect(bei(45).links).toBeCloseTo(-5, 1)
    expect(bei(45).einmuendung?.links).toBe(true)
    expect(bei(45).einmuendung?.rechts).toBeUndefined()
    expect(bei(45).rechts).toBe(5)
    expect(r.filter(x => x.s < 35 || x.s > 50).every(x => x.links === -5 && x.rechts === 5 && !x.einmuendung)).toBe(true)
  })
})

describe('Bestand aus OSM (bestandOsm.ts)', () => {
  it('istUebergang wie fgsCheck', () => {
    expect(istUebergang({ highway: 'crossing' })).toBe(true)
    expect(istUebergang({ crossing: 'no' })).toBe(false)
    expect(istUebergang({ 'crossing:markings': 'zebra' })).toBe(true)
    expect(istUebergang({ highway: 'traffic_signals' })).toBe(false)
  })
  it('FGS, Knoten mit Armen und LSA, Haltestelle auf einer Teststrasse', () => {
    // Strasse von West nach Ost (Knoten 1–4), Seitenstrasse nach Norden am Knoten 2, FGS-Knoten 3 mit LSA, Bus bei E 120
    const roh: BestandRoh = {
      wege: [
        { id: 10, tags: { highway: 'primary', name: 'Hauptstrasse' }, nodes: [1, 2, 3, 4], geom: [[0, 5], [50, 5], [100, 5], [150, 5]] },
        { id: 11, tags: { highway: 'residential', name: 'Seitengasse', oneway: 'yes' }, nodes: [2, 20, 21], geom: [[50, 5], [50, 30], [50, 60]] },
      ],
      uebergaenge: [{ id: 3, tags: { highway: 'crossing', crossing: 'traffic_signals', 'crossing:island': 'yes' }, p: [100, 5] }],
      ampeln: [{ id: 3, tags: { highway: 'traffic_signals' }, p: [100, 5] }, { id: 99, tags: { highway: 'traffic_signals' }, p: [52, 8] }],
      querungen: [{ id: 30, tags: { highway: 'footway', footway: 'crossing', crossing: 'zebra' }, nodes: [40, 41], geom: [[130, -3], [130, 14]] }],
      haltestellen: [{ id: 50, tags: { highway: 'bus_stop', name: 'Dorf' }, p: [120, 12] }],
    }
    const b = bestandAuswerten(roh, [[[0, 5], [150, 5]]])
    expect(b.fgs.map(f => [f.id, f.s, f.signal, f.markiert, f.insel, f.quelle])).toEqual([[3, 100, true, false, true, 'knoten'], [30, 130, false, true, false, 'weg']])
    expect(b.fgs.map(f => f.art)).toEqual(['offen', 'fgs'])   // Knoten 3 nur traffic_signals (Art offen), Weg 30 crossing=zebra (FGS)
    expect(b.knoten).toHaveLength(1)
    expect(b.knoten[0]).toMatchObject({ id: 2, s: 50, lsa: true, name: 'Seitengasse', armeTotal: 3 })
    expect(b.knoten[0].arme).toHaveLength(1)                   // nur der Arm nach Norden (links = q < 0); die Hauptstrasse ist der Plan
    expect(b.knoten[0].arme[0].richtung[1]).toBeLessThan(0)
    expect(b.knoten[0].arme[0].einbahn).toBe(true)
    expect(b.lsa.map(l => [l.id, l.fussgaenger])).toEqual([[3, true], [99, false]])   // 3 am FGS (50 m vom Knoten), 99 am Knoten
    expect(b.haltestellen).toHaveLength(1)
    expect(b.haltestellen[0]).toMatchObject({ id: 50, s: 120, q: -7, name: 'Dorf', tram: false, p: [120, 12] })
  })
  it('FGS auf der Seitenstrasse (seit 12.11.2026): mit Querungslinie, im Plan quer über die Seitenstrasse', async () => {
    // Hauptstrasse West–Ost; FGS-Knoten 7 auf der Seitenstrasse nach Norden bei q −12 mit Querungsweg 31 (8 m, entlang s);
    // FGS-Knoten 8 auf der Hauptstrasse bei q 0 wie bisher
    const roh: BestandRoh = {
      wege: [{ id: 10, tags: { highway: 'primary' }, nodes: [1, 2], geom: [[0, 5], [150, 5]] }],
      uebergaenge: [{ id: 7, tags: { highway: 'crossing', crossing: 'zebra' }, p: [60, 17] }, { id: 8, tags: { highway: 'crossing', crossing: 'zebra' }, p: [100, 5] }],
      ampeln: [],
      querungen: [{ id: 31, tags: { highway: 'footway', footway: 'crossing' }, nodes: [70, 7, 71], geom: [[56, 17], [60, 17], [64, 17]] }],
      haltestellen: [],
    }
    const b = bestandAuswerten(roh, [[[0, 5], [150, 5]]])
    expect(b.fgs.map(f => [f.id, f.s, f.q || 0, f.seitenstrasse])).toEqual([[7, 60, -12, true], [8, 100, 0, false]])   // q −0 auf der Achse wie 0 (VC43: Matcher stand im Kommentar)
    expect(b.fgs[0].laenge).toBe(8)
    expect(b.fgs[0].linieSQ).toEqual([[56, -12], [60, -12], [64, -12]])
    expect(b.fgs[1].linie).toBeUndefined()
    // Plan: Rand ±7 → FGS 7 auf der Seitenstrasse, FGS 8 über die Hauptfahrbahn; Band der Querung 4 m breit entlang s
    const { fgsAufSeitenstrasse, linienBand } = await import('./Bestandsplan')
    expect(fgsAufSeitenstrasse(b.fgs[0], -7, 7)).toBe(true)
    expect(fgsAufSeitenstrasse(b.fgs[1], -7, 7)).toBe(false)
    expect(fgsAufSeitenstrasse({ q: -7.5 }, -7, 7)).toBe(false)   // knapp am Bord: noch Hauptfahrbahn
    expect(linienBand([[56, -12], [64, -12]], 2)).toEqual([[56, -10], [64, -10], [64, -14], [56, -14]])
  })
  it('bestandParsen trennt Strassen, Querungen, Übergänge, Ampeln und Haltestellen', () => {
    const d = bestandParsen({ elements: [
      { type: 'way', id: 1, tags: { highway: 'residential' }, nodes: [1, 2], geometry: [{ lat: 46.9, lon: 7.4 }, { lat: 46.9001, lon: 7.4 }] },
      { type: 'way', id: 2, tags: { highway: 'footway', footway: 'crossing' }, nodes: [3, 4], geometry: [{ lat: 46.9, lon: 7.4 }, { lat: 46.9, lon: 7.4001 }] },
      { type: 'node', id: 5, tags: { highway: 'crossing', crossing: 'traffic_signals' }, lat: 46.9, lon: 7.4 },
      { type: 'node', id: 6, tags: { highway: 'traffic_signals' }, lat: 46.9, lon: 7.4 },
      { type: 'node', id: 7, tags: { highway: 'bus_stop' }, lat: 46.9, lon: 7.4 },
    ] })
    expect([d.wege.length, d.querungen.length, d.uebergaenge.length, d.ampeln.length, d.haltestellen.length]).toEqual([1, 1, 1, 1, 1])
  })
  it('bestandParsen: Plattformen als Weg (seit 13.11.2026 abends) getrennt', () => {
    const d = bestandParsen({ elements: [
      { type: 'way', id: 8, tags: { public_transport: 'platform', bus: 'yes' }, nodes: [1, 2], geometry: [{ lat: 46.9, lon: 7.4 }, { lat: 46.9001, lon: 7.4 }] },
      { type: 'way', id: 9, tags: { highway: 'platform' }, nodes: [3, 4], geometry: [{ lat: 46.9, lon: 7.4 }, { lat: 46.9, lon: 7.4001 }] },
    ] })
    expect(d.plattformen!.map(w => w.id)).toEqual([8, 9])
    expect(d.wege).toHaveLength(0)
  })
})

// BAV-Haltekanten und OSM-Plattformen (seit 13.11.2026 abends; Nutzerbefund Aegertenstrasse). Achse West → Ost bei N 5 (s = E),
// Norden ist q < 0 (Seite B), Süden q > 0 (Seite A)
describe('Haltestellen: BAV-Kante und OSM-Plattform', () => {
  const achse: [number, number][][] = [[[0, 5], [150, 5]]]
  const roh = (extra: Partial<BestandRoh> = {}): BestandRoh => ({ wege: [], uebergaenge: [], ampeln: [], querungen: [],
    haltestellen: [{ id: 50, tags: { highway: 'bus_stop', name: 'Aegertenstrasse' }, p: [100, 12] }], ...extra })
  const k = (id: string, name: string, bez: string, p: [number, number]) => ({ id, sloid: `ch:1:sloid:${id}`, name, bezeichnung: bez, p })
  it('haltNameGleich: Ort vorne, Akzente und Gross-/Kleinschreibung egal, Teilstring ab 3 Zeichen', () => {
    expect(haltNameGleich('Bern, Aegertenstrasse', 'Aegertenstrasse')).toBe(true)
    expect(haltNameGleich('Bern, Bärenplatz', 'baerenplatz')).toBe(false)   // ä ≠ ae (keine Umschrift)
    expect(haltNameGleich('Bern, Bärenplatz', 'Barenplatz')).toBe(true)
    expect(haltNameGleich('Bern, Bahnhof', 'Bubenbergplatz')).toBe(false)
    expect(haltNameGleich('Bern, Bahnhof', '')).toBe(true)                  // OSM ohne Namen passt zu jeder Kante
  })
  it('Zuordnung: nächste Kante gleichen Namens auf derselben Seite bis 60 m, übrige Kanten im Band ±15 m als eigene Haltestellen', () => {
    const osm = bestandAuswerten(roh(), achse)
    expect(osm.kantenBav).toBeUndefined()
    const b = bavKantenZuordnen(osm, [
      k('1', 'Bern, Aegertenstrasse', 'B', [110, 11]),    // s 110, q −6: gleiche Seite, 10 m → zugeordnet
      k('2', 'Bern, Aegertenstrasse', 'B', [60, 11]),     // gleiche Seite, 40 m: weiter weg, nicht zugeordnet → eigene Haltestelle
      k('3', 'Bern, Aegertenstrasse', 'A', [95, -1]),     // andere Seite → eigene Haltestelle
      k('4', 'Bern, Monbijou', 'B', [100, 10]),           // anderer Name → eigene Haltestelle
      k('5', 'Bern, Aegertenstrasse', 'C', [100, 40]),    // 35 m neben der Achse: nicht im Band
    ], achse)
    expect(b.kantenBav!.map(x => [x.id, x.s, x.q])).toEqual([['2', 60, -6], ['3', 95, 6], ['4', 100, -5], ['1', 110, -6]])
    const osmHalt = b.haltestellen.find(h => h.id === 50)!
    expect(osmHalt.kante?.id).toBe('1')
    const nurBav = b.haltestellen.filter(h => h.nurBav)
    expect(nurBav.map(h => [h.kante!.id, h.name, h.tram])).toEqual([['2', 'Aegertenstrasse', false], ['3', 'Aegertenstrasse', false], ['4', 'Monbijou', false]])
    // ein zweiter Aufruf ersetzt die Zuordnung, ohne die BAV-Haltestellen zu verdoppeln
    expect(bavKantenZuordnen(b, [k('1', 'Bern, Aegertenstrasse', 'B', [110, 11])], achse).haltestellen).toHaveLength(1)
  })
  it('Haltestellen und Kanten jenseits eines Achsenendes (mehr als 5 m) gehören zum Nachbarabschnitt, nicht an das Ende geklemmt', () => {
    // Kirchenfeldstrasse, way 91560374 allein (14.11.2026): «Aegertenstrasse» des Nachbarways 22 m hinter dem Ende kam bei s 0 mit q 22
    expect(ueberAchsenende(abwicklung(achse), [-22, 8])).toBeCloseTo(22, 6)
    expect(ueberAchsenende(abwicklung(achse), [50, 25])).toBe(0)
    expect(ueberAchsenende(abwicklung(achse), [154, 5])).toBeCloseTo(4, 6)
    const r = bestandAuswerten(roh({ haltestellen: [
      { id: 50, tags: { highway: 'bus_stop', name: 'Aegertenstrasse' }, p: [100, 12] },
      { id: 52, tags: { highway: 'bus_stop', name: 'Aegertenstrasse' }, p: [-22, 8] },    // 22 m vor dem Anfang
      { id: 53, tags: { highway: 'bus_stop', name: 'Monbijou' }, p: [153, 12] },          // 3 m hinter dem Ende: bleibt
    ] }), achse)
    expect(r.haltestellen.map(h => h.id).sort()).toEqual([50, 53])
    const b = bavKantenZuordnen(r, [k('9', 'Bern, Aegertenstrasse', 'D', [-12, 2])], achse)   // Kante 12 m vor dem Anfang
    expect(b.kantenBav).toEqual([])
  })
  it('über 60 m keine Zuordnung; bei offener OSM-Seite (Halteposition auf der Achse) jede Seite', () => {
    const weit = bavKantenZuordnen(bestandAuswerten(roh(), achse), [k('1', 'Bern, Aegertenstrasse', 'B', [40, 11])], achse)
    expect(weit.haltestellen.find(h => h.id === 50)!.kante).toBeUndefined()
    const offen = bestandAuswerten(roh({ haltestellen: [{ id: 51, tags: { public_transport: 'stop_position', bus: 'yes', name: 'Aegertenstrasse' }, p: [100, 5] }] }), achse)
    expect(offen.haltestellen[0].seiteOffen).toBe(true)
    const z = bavKantenZuordnen(offen, [k('1', 'Bern, Aegertenstrasse', 'A', [104, -1])], achse)
    expect(z.haltestellen.map(h => [h.id, h.kante?.id])).toEqual([[51, '1']])
  })
  it('OSM-Plattform als Linie bis 15 m auf derselben Seite: s0 … s1 entlang der Achse', () => {
    const b = bestandAuswerten(roh({ plattformen: [
      { id: 80, tags: { public_transport: 'platform' }, nodes: [1, 2], geom: [[78, 11], [102, 11]] },     // gleiche Seite, 1 m entfernt
      { id: 81, tags: { public_transport: 'platform' }, nodes: [3, 4], geom: [[90, -1], [110, -1]] },     // andere Seite
    ] }), achse)
    expect(b.haltestellen[0].plattform).toEqual({ id: 80, s0: 78, s1: 102, q: -6 })
    const fern = bestandAuswerten(roh({ plattformen: [{ id: 82, tags: { highway: 'platform' }, nodes: [1, 2], geom: [[130, 11], [150, 11]] }] }), achse)
    expect(fern.haltestellen[0].plattform).toBeUndefined()   // 28 m vom Haltestellenpunkt
  })
})

describe('markierungsPfad (Bodenmarkierung der Fahrspur im Plan)', () => {
  it('geradeaus: Schaft mit Spitze in Fahrtrichtung; dir −1 nach links (seit 12.11.2026 Seite A)', async () => {
    const { markierungsPfad } = await import('./Bestandsplan')
    const a = markierungsPfad(100, 50, 1, 'geradeaus', 20, 8)
    expect(a.startsWith('M80.0 50.0 L120.0 50.0')).toBe(true)
    expect(a).toContain('M120.0 50.0 l')   // Spitze am Ende
    const b = markierungsPfad(100, 50, -1, 'keine', 20, 8)
    expect(b.startsWith('M120.0 50.0 L80.0 50.0')).toBe(true)
  })
  it('rechts abbiegen: Ast rechts der Fahrtrichtung (nach rechts fahrend unten, nach links fahrend oben), ohne gerade Spitze', async () => {
    const { markierungsPfad } = await import('./Bestandsplan')
    const a = markierungsPfad(100, 50, 1, 'rechts', 20, 8)
    expect(a).toContain('L100.0 50.0')          // Schaft endet in der Mitte
    expect(a).toContain('L111.0 58.0')          // Ast nach unten (nach rechts fahrend = Seite B, unten)
    const b = markierungsPfad(100, 50, -1, 'geradeaus-rechts', 20, 8)
    expect(b).toContain('L80.0 50.0')           // gerade bis zur Spitze
    expect(b).toContain('L89.0 42.0')           // Ast nach oben (nach links fahrend = Seite A, oben)
  })
})

describe('Plan wie die Karte (seit 12.11.2026): Station 0 rechts, Seite A oben', () => {
  it('planAchsen: die Stationierung läuft von rechts nach links, Seite A (q > 0) liegt über Seite B', async () => {
    const { planAchsen, LINKS, OBEN, Q_MAX } = await import('./Bestandsplan')
    const { X, Y } = planAchsen(100, 5)
    expect([X(0), X(100)]).toEqual([LINKS + 500, LINKS])
    expect(X(30)).toBeGreaterThan(X(60))
    expect(Y(5)).toBeLessThan(Y(-5))
    expect([Y(Q_MAX), Y(-Q_MAX)]).toEqual([OBEN, OBEN + 2 * Q_MAX * 5])
    const f = planAchsen(300, 5)   // Blattschnitt: das Fenster füllt das Band von LINKS an
    expect([f.X(300), f.X(200)]).toEqual([LINKS, LINKS + 500])
  })
  it('Fahrspuren: Seite A fährt nach links, ihr Rechtsabbieger zeigt nach oben (weg von Seite B)', async () => {
    const { dirImPlan, markierungsPfad, planAchsen } = await import('./Bestandsplan')
    expect([dirImPlan('A'), dirImPlan('B')]).toEqual([-1, 1])
    const { Y } = planAchsen(100, 5)
    const d = markierungsPfad(100, 50, dirImPlan('A'), 'rechts', 20, 8)
    expect(d).toContain('L89.0 42.0')   // nach links und nach oben
    // rechts der Fahrtrichtung A ist q > 0 — im Plan oben, wie der Ast
    expect(Y(1)).toBeLessThan(Y(0))
  })
  it('Nordpfeil: Strasse nach Westen → Norden oben; nach Süden → Norden rechts', async () => {
    const { nordImPlan } = await import('./Bestandsplan')
    const r = (v: { x: number; y: number }) => [Math.round(v.x) + 0, Math.round(v.y) + 0]   // + 0: −0 → 0
    const w = nordImPlan(270), s = nordImPlan(180)
    expect(r(w)).toEqual([0, -1])
    expect(r(s)).toEqual([1, 0])
    const o = nordImPlan(90)   // Seiten von Hand getauscht: Seite A fährt nach Osten
    expect(r(o)).toEqual([0, 1])
  })
  it('Beschriftung der Lage', async () => {
    const { planAusrichtungText } = await import('./Bestandsplan')
    expect(planAusrichtungText(268)).toContain('Osten rechts, Norden oben (wie die Karte)')
    expect(planAusrichtungText(182)).toContain('Norden rechts, Osten unten')
    expect(planAusrichtungText(90)).toContain('Seiten getauscht')
    expect(planAusrichtungText(undefined)).toBe('Seite A oben, ihre Fahrtrichtung von rechts nach links.')
  })
})

// ── Lageabbildung (seit 13.11.2026): lagetreu oder abgewickelt ─────────────────────────────────────────────────────────
describe('Lageabbildung des Plans (bestand.lageAbbildung)', () => {
  const nah = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6))
  it('gerade Achse nach Westen: lagetreu = abgewickelt', async () => {
    const { lageAbbildung } = await import('./bestand')
    const ab = abwicklung([[[2600200, 1200000], [2600100, 1200000]], [[2600100, 1200000], [2600000, 1200000]]])
    const lt = lageAbbildung(ab, 'lagetreu', 22), aw = lageAbbildung(ab, 'abgewickelt', 22)
    expect(lt.winkel).toBeCloseTo(0, 9)
    for (const [s, q] of [[0, 0], [50, 10], [150, -22], [200, 22]]) nah(lt.p(s, q), aw.p(s, q))
    nah([lt.breite, lt.hoehe], [aw.breite, aw.hoehe])
    nah([lt.breite, lt.hoehe], [200, 44])
    nah(aw.p(0, 22), [200, 0])                     // Station 0 rechts, Seite A (q > 0) oben
    expect(lt.nord.y).toBeCloseTo(-1, 9)           // Norden oben
    nah(lt.inv(...lt.p(80, 5)), ab.punkt(80, 5))   // Umkehrung
  })
  it('Achse mit 90°-Knick: der zweite Schenkel liegt lagetreu senkrecht zum ersten, abgewickelt in Verlängerung', async () => {
    const { lageAbbildung } = await import('./bestand')
    // Seite A fährt 100 m nach Westen, dann 100 m nach Süden
    const ab = abwicklung([[[2600100, 1200100], [2600000, 1200100]], [[2600000, 1200100], [2600000, 1200000]]])
    const lt = lageAbbildung(ab, 'lagetreu', 22), aw = lageAbbildung(ab, 'abgewickelt', 22)
    const richtung = (abb: typeof lt, s0: number, s1: number) => { const a = abb.p(s0, 0), b = abb.p(s1, 0); const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
    const r1 = richtung(lt, 0, 100), r2 = richtung(lt, 100, 200)
    expect(r1[0] * r2[0] + r1[1] * r2[1]).toBeCloseTo(0, 9)                 // senkrecht
    const w1 = richtung(aw, 0, 100), w2 = richtung(aw, 100, 200)
    expect(w1[0] * w2[0] + w1[1] * w2[1]).toBeCloseTo(1, 9)                 // abgewickelt gerade
    // Sehne Ende → Anfang zeigt nach rechts: Anfang rechts vom Ende, auf derselben Höhe
    const a = lt.p(0, 0), e = lt.p(200, 0)
    expect(a[0]).toBeGreaterThan(e[0]); expect(a[1]).toBeCloseTo(e[1], 9)
    expect(lt.winkel).toBeCloseTo(45, 9)                                    // Sehne nach Nordosten
    expect(Math.hypot(e[0] - a[0], e[1] - a[1])).toBeCloseTo(100 * Math.SQRT2, 6)
    // Ausdehnung: höher als abgewickelt (44 m), weil der Knick in der Höhe liegt
    expect(lt.hoehe).toBeGreaterThan(aw.hoehe + 50)
    // alle Bandpunkte liegen in der Ausdehnung
    for (let s = 0; s <= 200; s += 10) for (const q of [-22, 0, 22]) {
      const [x, y] = lt.p(s, q)
      expect(x).toBeGreaterThanOrEqual(-1e-6); expect(y).toBeGreaterThanOrEqual(-1e-6)
      expect(x).toBeLessThanOrEqual(lt.breite + 1e-6); expect(y).toBeLessThanOrEqual(lt.hoehe + 1e-6)
    }
    nah(lt.inv(...lt.p(150, -7)), ab.punkt(150, -7))
    nah(lt.lv(ab.punkt(30, 4)), lt.p(30, 4))
  })
  it('Seite A oben: rechts der Fahrtrichtung A liegt im Plan rechts der Bewegung auf dem Bildschirm (y nach unten), auch nach dem Knick', async () => {
    const { lageAbbildung } = await import('./bestand')
    const ab = abwicklung([[[2600100, 1200100], [2600000, 1200100]], [[2600000, 1200100], [2600000, 1200000]]])
    const lt = lageAbbildung(ab, 'lagetreu', 22)
    for (const s of [50, 150]) {
      const a = lt.p(s - 1, 0), b = lt.p(s + 1, 0), d = [b[0] - a[0], b[1] - a[1]]
      const rechts = [-d[1], d[0]]                           // rechts der Bewegung auf dem Bildschirm (y nach unten)
      const pA = lt.p(s, 5), m = lt.p(s, 0)
      expect((pA[0] - m[0]) * rechts[0] + (pA[1] - m[1]) * rechts[1]).toBeGreaterThan(0)
    }
    // im Mittel (Sehne) fährt A nach links, Seite A liegt oben: auf dem ersten Schenkel ist q > 0 weiter oben als q < 0
    expect(lt.p(50, 5)[1]).toBeLessThan(lt.p(50, -5)[1])
  })
  it('planRahmen abgewickelt = planAchsen (pixelgleich wie bisher), lagetreu mit Rand', async () => {
    const { lageAbbildung } = await import('./bestand')
    const { planRahmen, planAchsen, planHoehe, RAND_LAGE, LINKS, RECHTS } = await import('./Bestandsplan')
    const ab = abwicklung([[[2600300, 1200000], [2600000, 1200000]]])
    const r = planRahmen(lageAbbildung(ab, 'abgewickelt', 22), 5, { von: 100, bis: 200 }), { X, Y } = planAchsen(200, 5)
    for (const [s, q] of [[100, 0], [150, 10], [200, -22]]) { expect(r.P(s, q)[0]).toBeCloseTo(X(s), 9); expect(r.P(s, q)[1]).toBeCloseTo(Y(q), 9) }
    expect([r.breite, r.hoehe]).toEqual([LINKS + 500 + RECHTS, planHoehe(5)])
    const l = planRahmen(lageAbbildung(ab, 'lagetreu', 22), 5)
    expect(l.breite).toBeCloseTo(LINKS + RECHTS + 2 * RAND_LAGE + 1500, 6)
    expect(l.hoehe).toBeCloseTo(planHoehe(5) + 2 * RAND_LAGE, 6)
  })
  it('Lagetext nennt die Darstellung; lagetreu gilt die Nordrichtung der Drehung', async () => {
    const { planAusrichtungText } = await import('./Bestandsplan')
    expect(planAusrichtungText(268, { modus: 'abgewickelt', nord: { x: 0, y: -1 } })).toContain('abgewickelt (Kurven gerade gezogen)')
    const t = planAusrichtungText(268, { modus: 'lagetreu', nord: { x: 1, y: 0 } })
    expect(t).toContain('Norden rechts'); expect(t).toContain('lagetreu')
  })
  it('Rollenhinweis: lagetreu zu hoch → abgewickelt oder 1:500', async () => {
    const { rollenHinweis } = await import('./BestandBericht')
    expect(rollenHinweis(true, 300, 'lagetreu')).toBe('')
    expect(rollenHinweis(false, 300, 'lagetreu')).toContain('600 mm wählen')
    expect(rollenHinweis(false, 600, 'lagetreu')).toContain('lagetreu zu hoch: abgewickelt wählen oder 1:500')
    expect(rollenHinweis(false, 600, 'abgewickelt')).toContain('1:500')
  })
})

// ── Luftbild-Kacheln (seit 13.11.2026): nur die berührten Kacheln statt der Bounding-Box ────────────────────────────────
describe('Luftbild-Kacheln des Bestandesplans (markierungen.kachelnBeruehrt)', () => {
  it('schräge Strecke von 450 m (45°): weit weniger Kacheln als die Bounding-Box, jeder Bandpunkt gedeckt', async () => {
    const { kachelnBeruehrt } = await import('./markierungen')
    const { bandRaster } = await import('./bestandLuftbild')
    const d = 450 / Math.SQRT2
    const ab = abwicklung([[[2600000 + d, 1200000 + d], [2600000, 1200000]]])   // nach Südwesten
    const pts = bandRaster(ab, 22)
    const t = kachelnBeruehrt(pts)
    const xs = t.map(k => k[0]), ys = t.map(k => k[1])
    const box = (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1)
    expect(t.length).toBeLessThan(box / 2)
    expect(t.length).toBeLessThanOrEqual(400)
    // ohne Nachbarregel weniger, mit ihr jede Kachel eines Punkts dabei
    const ohne = kachelnBeruehrt(pts, 0)
    expect(ohne.length).toBeLessThan(t.length)
    const menge = new Set(t.map(k => `${k[0]}/${k[1]}`))
    expect(ohne.every(k => menge.has(`${k[0]}/${k[1]}`))).toBe(true)
  })
})

describe('Parkfeldgruppen je Seite (bestand.ts, seit 13.11.2026)', () => {
  const feld = (s0: number, s1: number, q0: number, q1: number): [number, number][] => [[s0, q0], [s1, q0], [s1, q1], [s0, q1], [s0, q0]]
  const park = [
    { art: 'park', ringe: [feld(0, 5, 4, 6), feld(6.5, 11.5, 4, 6), feld(15, 20, 4, 6), feld(0, 5, -6, -4)] },
    { art: 'parkverbot', ringe: [feld(12, 14, 4, 6)] },
    { art: 'Trottoir', ringe: [feld(0, 50, 6, 8)] },   // keine Parkierung
  ]
  it('Seite A: nach Art getrennt, Lücke 1,5 m zusammengefasst, Lücke 3,5 m getrennt', () => {
    expect(parkfeldgruppen(park, 'A')).toEqual([
      { s0: 0, s1: 11.5, anzahl: 2, art: 'park', anzahlBekannt: false }, { s0: 12, s1: 14, anzahl: 1, art: 'parkverbot', anzahlBekannt: false }, { s0: 15, s1: 20, anzahl: 1, art: 'park', anzahlBekannt: false }])
    expect(parkfeldgruppen(park, 'A', 4)[0]).toEqual({ s0: 0, s1: 20, anzahl: 3, art: 'park', anzahlBekannt: false })   // grössere Lücke erlaubt
  })
  it('Seite B nach dem Schwerpunkt q < 0', () => {
    expect(parkfeldgruppen(park, 'B')).toEqual([{ s0: 0, s1: 5, anzahl: 1, art: 'park', anzahlBekannt: false }])
    // Felderzahl aus den Reihen (Bern ANZAHL_PARKFELDER): bekannt und summiert
    expect(parkfeldgruppen([{ art: 'park', ringe: [feld(0, 11, 4, 6)], anzahl: 2 }, { art: 'park', ringe: [feld(12, 17, 4, 6)], anzahl: 1 }], 'A')).toEqual([{ s0: 0, s1: 17, anzahl: 3, art: 'park', anzahlBekannt: true }])
  })
})

// ── Vermassung im Plan (seit 13.11.2026, Darstellungsplan D2) ─────────────────────────────────────────────────────────
describe('Massketten und Längsmasse im Plan (Bestandsplan.PlanSvg, D2)', () => {
  it('Textwinkel entlang der Linie: nie auf dem Kopf, senkrecht von unten nach oben (−90°)', async () => {
    const { textWinkel } = await import('./Bestandsplan')
    expect(textWinkel([0, 0], [10, 0])).toBeCloseTo(0, 9)
    expect(textWinkel([10, 0], [0, 0])).toBeCloseTo(0, 9)       // nach links: gedreht, nicht auf dem Kopf
    expect(textWinkel([0, 10], [0, 0])).toBe(-90)               // nach oben
    expect(textWinkel([0, 0], [0, 10])).toBe(-90)               // nach unten: ebenfalls von unten nach oben lesend
    expect(textWinkel([0, 0], [10, 10])).toBeCloseTo(45, 9)
    expect(textWinkel([10, 10], [0, 0])).toBeCloseTo(45, 9)
    expect(textWinkel([0, 0], [-10, 10])).toBeCloseTo(-45, 9)
  })
  it('Begrenzungsstrich 45°, Textseite und Pfeil im gedrehten Text', async () => {
    const { begrenzungsStrich, textSeite, pfeilImText } = await import('./Bestandsplan')
    const [u, v] = begrenzungsStrich([0, 0], [-10, 0], [10, 0], 6)
    expect([u[0], u[1], v[0], v[1]].map(x => Math.round(x * 100) / 100)).toEqual([-2.12, 2.12, 2.12, -2.12])   // unten links → oben rechts
    expect(Math.hypot(v[0] - u[0], v[1] - u[1])).toBeCloseTo(6, 9)
    const [a, b] = begrenzungsStrich([5, 5], [5, 20], [5, 0], 6)   // senkrechte Kette: der Strich steht ebenfalls 45° schräg
    expect(Math.abs(b[0] - a[0])).toBeCloseTo(Math.abs(b[1] - a[1]), 9)
    // −90°: lokal unten = Bildschirm rechts
    expect(textSeite(-90, [1, 0])).toBe(1)
    expect(textSeite(-90, [-1, 0])).toBe(-1)
    expect(textSeite(0, [0, 1])).toBe(1)
    expect(pfeilImText(-90, [-1, 0])).toBe('↑')
    expect(pfeilImText(-90, [1, 0])).toBe('↓')
    expect(pfeilImText(0, [1, 0])).toBe('→')
  })
  it('Lage der Längsmasse: Bord + Trottoir + 3 m, gedeckelt, damit drei Reihen im Band bleiben', async () => {
    const { laengsAussen, AUSSEN_MAX_M, Q_MAX } = await import('./Bestandsplan')
    const r = [{ s: 0, links: -5.5, rechts: 5.5 }, { s: 50, links: -6, rechts: 5 }]
    expect(laengsAussen(r, [{ av: { trottoir: { a: 2, b: 2.5 } } }, { av: { trottoir: { a: null, b: 1 } } }])).toEqual({ A: 10.5, B: -11.5 })
    expect(laengsAussen([{ s: 0, links: -16, rechts: 16 }], [])).toEqual({ A: AUSSEN_MAX_M, B: -AUSSEN_MAX_M })
    expect(AUSSEN_MAX_M + 4.5).toBeLessThanOrEqual(Q_MAX - 0.5)
  })
  it('Rendering: je Profil die Kette mit Zahlen und Kurzzeichen, keine Elementtexte im Band, Längsmass der Parkierung; Planung rot', async () => {
    const { createElement } = await import('react')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { PlanSvg, pxJeM } = await import('./Bestandsplan')
    const { feld } = { feld: (s0: number, s1: number, q0: number, q1: number): [number, number][] => [[s0, q0], [s1, q0], [s1, q1], [s0, q1], [s0, q0]] }
    // Achse nach Osten bei N 5, Fahrbahn ±5 (Seite A = Süden), zwei Segmente 0–100 und 100–150
    const ab = abwicklung([[[0, 5], [100, 5]], [[100, 5], [150, 5]]])
    const flaechen = flaechenAbwickeln([{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 150, 10)] }], f => f.art, ab)
    const raender = fahrbahnraender(flaechen, ab.laenge)
    const ausgang = [{ art: 'Trottoir', breite: 2 }, { art: 'Velostreifen', breite: 2 }, { art: 'Fahrspur', breite: 3, richtung: 'B' },
      { art: 'Fahrspur', breite: 3, richtung: 'A' }, { art: 'Velostreifen', breite: 2 }, { art: 'Trottoir', breite: 2 }] as import('./aufteilung').Teil[]
    const av = { trottoir: { a: 2, b: 2 } }
    const d = { ab, flaechen, park: [{ art: 'park', ringe: [feld(20, 25, 5, 7)], anzahl: 1 }, { art: 'park', ringe: [feld(26, 31, 5, 7)], anzahl: 1 }], raender,
      osm: { fgs: [], knoten: [], lsa: [], haltestellen: [] },
      segmente: [{ id: 1, wayId: 11, name: 'Teststrasse', s0: 0, s1: 100, nr: '3.1', av, ausgang }, { id: 2, wayId: 12, name: 'Teststrasse', s0: 100, s1: 150, nr: '3.2', av, ausgang }] }
    const html = renderToStaticMarkup(createElement(PlanSvg, { d, k: pxJeM(200) }))
    const anzahl = (muster: RegExp) => (html.match(muster) ?? []).length
    // Profile: nur die Segmentmitten 3.1 und 3.2 (Parkfeldkanten geben seit 13.11.2026 keine Profile mehr)
    expect(['Profil 3.1<', 'Profil 3.2<'].every(t => html.includes(t))).toBe(true)
    expect(html).not.toContain('Profil 3.1a')
    expect(anzahl(/class="plan-profil"/g)).toBe(2)
    // je Profil: Elemente 2,00 / 3,00 / 3,00 / 2,00, Bord–Bord «Fb 10,00», Trottoirs «Tr 2,00» und Gesamt «14,00»
    expect(anzahl(/>2,00</g)).toBe(4)
    expect(anzahl(/>3,00</g)).toBe(4)
    expect(anzahl(/>Fb 10,00</g)).toBe(2)
    expect(anzahl(/>Tr 2,00</g)).toBe(4)
    expect(anzahl(/>14,00</g)).toBe(2)
    expect(anzahl(/>VS</g)).toBe(4)
    expect(anzahl(/>FS ↓</g)).toBe(2)     // Seite B fährt im Plan nach rechts: in der senkrechten Kette (−90°) nach unten
    expect(anzahl(/>FS ↑</g)).toBe(2)
    expect(html).toContain('rotate(-90.0)')
    // die Elementtexte im Band und die alte Masslinie je Segment sind weg
    expect(html).not.toMatch(/Velostreifen 2,00|Fahrspur 3,00/)
    // Längsmass der Parkfeldgruppe auf Seite A, schwarz im Bestand
    expect(html).toContain('>11,00 · 2 PP<')
    expect(anzahl(/class="plan-laengsmass"/g)).toBe(1)
    expect(html).toMatch(/fill="#111827"[^>]*>Fb 10,00</)   // (#b91c1c kommt im Bestand nur als Bandfarbe der Velostreifen vor)
    expect(html).not.toMatch(/fill="#b91c1c"[^>]*>Fb 10,00</)
    // Planung: seit 13.11.2026 (Plan «Drei Pläne», P3) Masse schwarz wie ein neuer Bestand; rot nur noch im Änderungsplan
    const plan = renderToStaticMarkup(createElement(PlanSvg, { d: { ...d, planung: true }, k: pxJeM(200) }))
    expect(plan).toMatch(/fill="#111827"[^>]*>Fb 10,00</)
    expect(plan).not.toMatch(/fill="#b91c1c"[^>]*>Fb 10,00</)
  })
})

// ── Linienwerk und Beschriftung im Plan (seit 13.11.2026, Darstellungsplan D3/D4) ─────────────────────────────────────
describe('Linienwerk, Velo-Piktogramm und Strassenname (Bestandsplan.PlanSvg, D3/D4)', () => {
  it('veloPiktogramm: zwei Räder als Kreise, Vorderrad in Fahrtrichtung', async () => {
    const { veloPiktogramm } = await import('./Bestandsplan')
    const p = veloPiktogramm(100, 50, 1, 10)
    // je Rad ein Kreis aus zwei Halbbögen mit Radius 0,3 · Höhe
    expect((p.match(/a3\.0 3\.0 0 1 0/g) ?? []).length).toBe(4)
    const kreise = [...p.matchAll(/M(-?[\d.]+) (-?[\d.]+) a3\.0 3\.0 0 1 0 6\.0 0/g)].map(m => Number(m[1]) + 3)
    expect(kreise).toEqual([94.5, 105.5])          // hinten links, vorn rechts (dir +1)
    const links = veloPiktogramm(100, 50, -1, 10)
    expect([...links.matchAll(/M(-?[\d.]+) (-?[\d.]+) a3\.0/g)].map(m => Number(m[1]) + 3)).toEqual([105.5, 94.5])
  })
  it('grenzLinie: Velostreifen gelb, Mittellinie zwischen den Richtungen, Spurtrennlinie, keine Mittellinie in der Kernfahrbahn', async () => {
    const { grenzLinie } = await import('./Bestandsplan')
    expect(grenzLinie({ art: 'Velostreifen' }, { art: 'Fahrspur', richtung: 'B' })).toBe('velo')
    expect(grenzLinie({ art: 'Velostreifen' }, { art: 'Kernfahrbahn', richtung: 'beide' })).toBe('veloUnterbrochen')
    expect(grenzLinie({ art: 'Fahrspur', richtung: 'B' }, { art: 'Fahrspur', richtung: 'A' })).toBe('mitte')
    expect(grenzLinie({ art: 'Fahrspur', richtung: 'A' }, { art: 'Fahrspur', richtung: 'A' })).toBe('spur')
    expect(grenzLinie({ art: 'Fahrspur', richtung: 'A' }, { art: 'Trennstreifen' })).toBe('trenn')
    expect(grenzLinie({ art: 'Radweg' }, { art: 'Fahrspur', richtung: 'A' })).toBe('radweg')
    expect(grenzLinie({ art: 'Parkierung' }, { art: 'Fahrspur', richtung: 'A' })).toBeNull()
    expect(grenzLinie({ art: 'Velostrasse', richtung: 'beide' }, { art: 'Parkierung' })).toBeNull()
  })
  it('Rendering: gelbe Velostreifen-Linien, Mittellinie, Piktogramme, Bänder schaltbar, Strassenname je Segment über 40 m, Parkfeld «blau»', async () => {
    const { createElement } = await import('react')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { PlanSvg, pxJeM, VELO_GELB } = await import('./Bestandsplan')
    const feld = (s0: number, s1: number, q0: number, q1: number): [number, number][] => [[s0, q0], [s1, q0], [s1, q1], [s0, q1], [s0, q0]]
    // zwei Segmente 0–100 (100 m) und 100–130 (30 m, ohne Namen entlang der Achse)
    const ab = abwicklung([[[0, 5], [100, 5]], [[100, 5], [130, 5]]])
    const flaechen = flaechenAbwickeln([{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 130, 10)] }], f => f.art, ab)
    const raender = fahrbahnraender(flaechen, ab.laenge)
    const ausgang = [{ art: 'Velostreifen', breite: 1.5 }, { art: 'Fahrspur', breite: 3.5, richtung: 'B' },
      { art: 'Fahrspur', breite: 3.5, richtung: 'A' }, { art: 'Velostreifen', breite: 1.5 }] as import('./aufteilung').Teil[]
    const d = { ab, flaechen, park: [{ art: 'park', ringe: [feld(20, 30, 5, 7)], anzahl: 2 }], raender, osm: { fgs: [], knoten: [], lsa: [], haltestellen: [] },
      segmente: [{ id: 1, wayId: 11, name: 'Teststrasse', s0: 0, s1: 100, nr: '1.1', ausgang }, { id: 2, wayId: 12, name: 'Kurzweg', s0: 100, s1: 130, nr: '1.2', ausgang }] }
    const html = renderToStaticMarkup(createElement(PlanSvg, { d, k: pxJeM(200) }))
    const anzahl = (h: string, muster: RegExp) => (h.match(muster) ?? []).length
    // je Segment zwei gelbe Velostreifen-Linien (2 px, seit 13.11.2026 unterbrochen 1 m / 1 m: bei 1:200 18,9 px) und eine Mittellinie 1,5 m / 1,5 m
    expect(anzahl(html, new RegExp(`class="plan-linie plan-linie-velo"[^>]*stroke="${VELO_GELB}" stroke-width="2" stroke-dasharray="18.9 18.9"`, 'g'))).toBe(4)
    expect(anzahl(html, /class="plan-linie plan-linie-mitte"[^>]*stroke-dasharray="28.3 28.3"/g)).toBe(2)
    // Velo-Piktogramme im Raster 20 m, versetzt zu den Pfeilen: Segment 1 bei 20/40/60/80 m, Segment 2 bei 120 m; je Velostreifen
    expect(anzahl(html, /class="plan-velo"/g)).toBe(2 * (4 + 1))
    // seit 13.11.2026 um 90° gedreht: Seite B fährt im Plan nach rechts (+90°), Seite A nach links (−90°)
    expect(anzahl(html, /class="plan-velo"[^>]*transform="rotate\(90\.0 /g)).toBe(4 + 1)
    expect(anzahl(html, /class="plan-velo"[^>]*transform="rotate\(-90\.0 /g)).toBe(4 + 1)
    // Bänder: auf dem Bildschirm (Standard) als Hinterlegung 0,10, im Rollenblatt aus
    expect(html).toContain('fill-opacity="0.1"')
    const ohne = renderToStaticMarkup(createElement(PlanSvg, { d, k: pxJeM(200), baender: false }))
    expect(ohne).not.toContain('fill-opacity="0.1"')
    expect(anzahl(ohne, /class="plan-linie plan-linie-velo"/g)).toBe(4)   // das Linienwerk bleibt
    // Strassenname entlang der Achse: nur im Segment über 40 m, einmal
    expect(anzahl(html, /class="plan-strassenname"/g)).toBe(1)
    expect(html).toMatch(/class="plan-strassenname"[^>]*>Teststrasse</)
    // Parkfeld der blauen Zone beschriftet; kein Umriss der Parkierung (kein Parkierungs-Element)
    expect(html).toMatch(/class="plan-park-text"[^>]*>blau</)
  })
})

// Prüfung Änderungsplan (13.11.2026): Velo-Piktogramm gedreht, Elementkette nur wo sie passt und nie am FGS, Parkfeld in der Fahrbahn
describe('Piktogramm, Elementkette und Parkfeld in der Fahrbahn (seit 13.11.2026, Prüfung Änderungsplan)', () => {
  it('veloDrehung und veloHoehePx: Hochachse in Fahrtrichtung, Länge quer höchstens 0,8 · Breite', async () => {
    const { veloDrehung, veloHoehePx, VELO_LAENGE } = await import('./Bestandsplan')
    expect([veloDrehung(1), veloDrehung(-1), veloDrehung(1, 30)]).toEqual([90, -90, 120])
    expect(veloHoehePx(1.5, 10) * VELO_LAENGE).toBeCloseTo(0.8 * 1.5 * 10)
    expect(veloHoehePx(5, 10)).toBeCloseTo(16)   // höchstens 1,6 m hoch
  })
  it('parkInFahrbahn: Mitte bis 1 m hinter dem Bord ja, weiter draussen nein, über der Achse ja', async () => {
    const { parkInFahrbahn } = await import('./bestand')
    const raender = [{ s: 0, links: -5.5, rechts: 5.5 }, { s: 100, links: -5.5, rechts: 5.5 }]
    const feld = (q0: number, q1: number) => ({ ringe: [[[10, q0], [20, q0], [20, q1], [10, q1], [10, q0]] as [number, number][]] })
    expect(parkInFahrbahn(feld(3.6, 5.5), raender)).toBe(true)
    expect(parkInFahrbahn(feld(5.5, 7.5), raender)).toBe(true)     // Mitte 6,5 = Bord + 1
    expect(parkInFahrbahn(feld(8, 10), raender)).toBe(false)
    expect(parkInFahrbahn(feld(-10, -8), raender)).toBe(false)
    expect(parkInFahrbahn(feld(-1, 1), raender)).toBe(true)
  })
  // Seit der Browserprüfung 13.11.2026 (vermassung.profilOrt): an einer Verengung um die Segmentmitte rückt das Profil des Segments
  // an die nächste Stelle, an der der Bord passt; nur wo nirgends Platz ist (ganze Strasse schmaler), bleibt es ohne Elementkette
  it('Profile: am FGS und ohne passende Stelle nur Bord–Bord und Trottoirs, sonst mit Elementkette; kein «Rest»', async () => {
    const { createElement } = await import('react')
    const { renderToStaticMarkup } = await import('react-dom/server')
    const { PlanSvg, pxJeM } = await import('./Bestandsplan')
    // Achse nach Osten bei N 5, Segment 0–100 (Profil der Mitte bei 50), FGS bei 20; mitte: von 40 bis 60 nur 8,3 m Fahrbahn,
    // ganz: auf der ganzen Länge 8,3 m
    const ab = abwicklung([[[0, 5], [100, 5]]])
    const strasse = (eng: 'nein' | 'mitte' | 'ganz') => flaechenAbwickeln(eng === 'mitte'
      ? [{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 40, 10)] }, { art: 'Strasse_Weg', ringe: [rechteck(40, 1.7, 60, 10)] }, { art: 'Strasse_Weg', ringe: [rechteck(60, 0, 100, 10)] }]
      : [{ art: 'Strasse_Weg', ringe: [rechteck(0, eng === 'ganz' ? 1.7 : 0, 100, 10)] }], f => f.art, ab)
    const ausgang = [{ art: 'Velostreifen', breite: 1.5 }, { art: 'Fahrspur', breite: 3.5, richtung: 'B' },
      { art: 'Fahrspur', breite: 3.5, richtung: 'A' }, { art: 'Velostreifen', breite: 1.5 }] as import('./aufteilung').Teil[]
    const fgs = { id: 7, s: 20, q: 0, p: [20, 5] as P, signal: false, markiert: true, art: 'fgs' as const, insel: false, quelle: 'weg' as const, seitenstrasse: false }
    const plan = (eng: 'nein' | 'mitte' | 'ganz') => {
      const flaechen = strasse(eng)
      const d = { ab, flaechen, park: [], raender: fahrbahnraender(flaechen, ab.laenge), osm: { fgs: [fgs], knoten: [], lsa: [], haltestellen: [] },
        segmente: [{ id: 1, wayId: 11, name: 'Teststrasse', s0: 0, s1: 100, nr: '1.1', ausgang }] }
      return renderToStaticMarkup(createElement(PlanSvg, { d, k: pxJeM(200) }))
    }
    const breit = plan('nein'), mitte = plan('mitte'), eng = plan('ganz')
    const anzahl = (h: string, muster: RegExp) => (h.match(muster) ?? []).length
    for (const h of [breit, mitte, eng]) expect(['Profil 1.1<', 'Profil 1.1a<'].every(t => h.includes(t))).toBe(true)
    // breit: Elementkette nur am Segmentprofil (zwei «VS»), am FGS keine; Bord–Bord an beiden
    expect(anzahl(breit, />VS</g)).toBe(2)
    expect(anzahl(breit, />Fb 10,00</g)).toBe(2)
    // Station der Marke «Profil 1.1» (abgewickelt: x = 40 + (100 − s) · k)
    const profilS = (h: string) => 100 - (Number(h.match(/<text x="([\d.]+)"[^>]*>Profil 1\.1</)![1]) - 40) / pxJeM(200)
    expect(profilS(breit)).toBeCloseTo(50, 0)
    // Verengung um die Mitte: das Profil rückt an die nächste Stelle, an der der Bord auch 2 m davor und danach 10 m misst (62; die
    // Station 40 gehört zur Verengung, 60 nicht), und trägt die Elementkette; Bord–Bord dort 10,00, kein Rest
    expect(profilS(mitte)).toBeCloseTo(62, 0)
    expect(anzahl(mitte, />VS</g)).toBe(2)
    expect(anzahl(mitte, />Fb 10,00</g)).toBe(2)
    expect(mitte).not.toContain('Rest')
    // ganz schmal (keine passende Stelle, keine verfügbare Fahrbahn): auch am Segmentprofil keine Elementkette, kein Rest; Bord–Bord 8,30
    expect(profilS(eng)).toBeCloseTo(50, 0)
    expect(anzahl(eng, />VS</g)).toBe(0)
    expect(eng).not.toContain('Rest')
    expect(eng).toMatch(/>Fb 8,[23]\d</)
  })
})

describe('Querungsart nach OSM (bestandOsm.querungsArt, seit 13.11.2026)', () => {
  it('markiert = FGS, ausdrücklich unmarkiert = Querung, sonst offen', async () => {
    const { querungsArt } = await import('./bestandOsm')
    expect(querungsArt({ crossing: 'zebra' })).toBe('fgs')
    expect(querungsArt({ crossing: 'traffic_signals', 'crossing:markings': 'zebra' })).toBe('fgs')
    expect(querungsArt({ crossing: 'unmarked' })).toBe('querung')
    expect(querungsArt({ crossing: 'traffic_signals', 'crossing:markings': 'no' })).toBe('querung')
    expect(querungsArt({ crossing: 'traffic_signals' })).toBe('offen')
    expect(querungsArt({ highway: 'crossing' })).toBe('offen')
  })
})

// Seit 13.11.2026 abends (Nutzerbefund Jungfraustrasse: Segment mit «Segment teilen» vor einem FGS gekürzt, der FGS erschien am Ende
// als «Seitenstrasse»): FGS und Querungen nur von s 0,5 bis Länge − 0,5; Knoten wie bisher mit ±1 m
describe('FGS an den Enden des Abschnitts (bestandAuswerten)', () => {
  it('FGS 0,3 m hinter dem Ende und vor dem Anfang fällt weg, mit seinem Querungsweg; 1 m vor dem Ende bleibt', () => {
    const roh: BestandRoh = {
      wege: [{ id: 10, tags: { highway: 'primary' }, nodes: [1, 2, 3], geom: [[-20, 5], [150.3, 5], [200, 5]] }],
      uebergaenge: [
        { id: 5, tags: { highway: 'crossing', crossing: 'zebra' }, p: [150.3, 5] },   // 0,3 m hinter dem Ende
        { id: 6, tags: { highway: 'crossing', crossing: 'zebra' }, p: [-0.3, 5] },    // 0,3 m vor dem Anfang
        { id: 7, tags: { highway: 'crossing', crossing: 'zebra' }, p: [149, 5] },     // 1 m vor dem Ende
      ],
      ampeln: [],
      // Querungsweg des Knotens 5 (schneidet die gekürzte Achse nicht mehr) und ein Weg ohne Knoten 0,3 m hinter dem Ende
      querungen: [{ id: 31, tags: { highway: 'footway', footway: 'crossing', crossing: 'zebra' }, nodes: [70, 5, 71], geom: [[150.3, -1], [150.3, 5], [150.3, 11]] },
        { id: 32, tags: { highway: 'footway', footway: 'crossing', crossing: 'zebra' }, nodes: [72, 73], geom: [[150.3, 0], [150.3, 10]] }],
      haltestellen: [],
    }
    const b = bestandAuswerten(roh, [[[0, 5], [150, 5]]])
    expect(b.fgs.map(f => f.id)).toEqual([7])
  })
})

// Randsteine an der Querungslinie (seit 13.11.2026 abends, wie fgsCheck): Lauf auf der AV-Strassenfläche ab der Mitte
describe('randsteineAnLinie und linieZwischen (bestand.ts)', () => {
  const ring = (s0: number, s1: number, q0: number, q1: number): SQ[] => [[s0, q0], [s1, q0], [s1, q1], [s0, q1], [s0, q0]]
  it('Strasse q −4…4 mit Einmündung (q bis 12 bei s 45…55): Querungsweg q −8…8 bei s 40 → −4 und +4', () => {
    const strasse: PlanFlaeche[] = [{ art: 'Strasse_Weg', ringe: [ring(0, 100, -4, 4)] }, { art: 'Strasse_Weg', ringe: [ring(45, 55, 4, 12)] }]
    expect(randsteineAnLinie([[40, -8], [40, 8]], strasse, [40, 0])).toEqual([[40, -4], [40, 4]])
    // Mitte neben der Strasse: null; Trottoir zählt nicht
    expect(randsteineAnLinie([[40, -8], [40, 8]], strasse, [40, 6])).toBeNull()
    expect(randsteineAnLinie([[40, -8], [40, 8]], [{ art: 'Trottoir', ringe: [ring(0, 100, -4, 4)] }], [40, 0])).toBeNull()
    // Linie endet auf der Strasse: ihr Endpunkt
    expect(randsteineAnLinie([[40, -2], [40, 8]], strasse, [40, 0])).toEqual([[40, -2], [40, 4]])
  })
  it('Trottoirnase (bei s 48…52 nur q −3…4) → −3 und +4', () => {
    const nase: SQ[] = [[0, -4], [48, -4], [48, -3], [52, -3], [52, -4], [100, -4], [100, 4], [0, 4], [0, -4]]
    expect(randsteineAnLinie([[50, -8], [50, 8]], [{ art: 'Strasse_Weg', ringe: [nase] }], [50, 0])).toEqual([[50, -3], [50, 4]])
  })
  it('linieZwischen: Teil der Polylinie zwischen zwei Punkten', () => {
    expect(linieZwischen([[0, 0], [10, 0], [10, 10]], [5, 0], [10, 5])).toEqual([[5, 0], [10, 0], [10, 5]])
    expect(linieZwischen([[0, 0], [10, 0]], [8, 0], [2, 0])).toEqual([[2, 0], [8, 0]])
  })
})

// Plan AV-Geometrie A0 (13.11.2026, Befund Aegertenstrasse way 4862752, Teilstück 90 m einer langen Strasse): die Eckpunkte der
// AV-Strassenfläche liegen hinter den Enden der Achse. Bis dahin wurden sie auf s 0 bzw. die Länge geschoben (q = Abstand zum
// Endpunkt), die gerade Bordkante erschien schräg und der Rand lief gegen die Enden auseinander.
describe('Abwicklung über die verlängerte Achse (A0)', () => {
  const ab = abwicklung([[[0, 0], [90, 0]]])   // nach Osten: rechts (q > 0) = Süden
  it('stationFrei: hinter dem Anfang s < 0, hinter dem Ende s > Länge, q senkrecht; dazwischen wie station', () => {
    expect(ab.stationFrei!([-20, -4])).toMatchObject({ s: -20, q: 4, d: 4 })
    expect(ab.stationFrei!([130, 3])).toMatchObject({ s: 130, q: -3, d: 3 })
    expect(ab.stationFrei!([50, 2])).toEqual(ab.station([50, 2]))
    expect(ab.station([-20, -4]).s).toBe(0)   // station klemmt weiter (andere Aufrufer)
  })
  // Strassenfläche E −100 … 200, N −3,6 … 4,2: Bord links (Norden) q −4,2, rechts (Süden) q 3,6
  const lang = [{ art: 'Strasse_Weg', ringe: [[[-100, -3.6], [200, -3.6], [200, 4.2], [-100, 4.2], [-100, -3.6]]] as [number, number][][] }]
  it('Teilstück einer langen Fläche: der gerade Bord bleibt gerade, der Rand ist über die ganze Länge konstant', () => {
    const fl = flaechenAbwickeln(lang, f => f.art, ab)
    expect(fl).toHaveLength(1)
    const r = fahrbahnraender(fl, ab.laenge, 10)
    expect(r.map(x => [x.links, x.rechts])).toEqual(r.map(() => [-4.2, 3.6]))
  })
  it('keine künstliche Kante: kein Bord quer über die Fahrbahn im Abschnitt, keine Engstelle aus einer Schnittkante', () => {
    const fl = flaechenAbwickeln(lang, f => f.art, ab)
    // Liniensegmente prüfen, nicht nur Stützpunkte: eine Bordlinie könnte die Fahrbahn auch zwischen zwei Stützpunkten queren
    const quert = (a: SQ, b: SQ) => {
      const s0 = Math.min(a[0], b[0]), s1 = Math.max(a[0], b[0])
      if (s1 < 0 || s0 > ab.laenge) return false                       // ganz ausserhalb des Abschnitts
      const q0 = Math.min(a[1], b[1]), q1 = Math.max(a[1], b[1])
      return q0 < -4 && q1 > 3.4 || (q0 > -4.1 && q1 < 3.5 && q1 - q0 > 0.2)   // über die Fahrbahn bzw. in ihr quer
    }
    const segs = bordLinien(fl).flatMap(l => l.sq.slice(1).map((p, i) => [l.sq[i], p] as [SQ, SQ]))
    expect(segs.length).toBeGreaterThan(0)
    expect(segs.filter(([a, b]) => quert(a, b))).toEqual([])
    const r = fahrbahnraender(fl, ab.laenge, 1)
    expect(Math.min(...r.map(x => (x.rechts ?? NaN) - (x.links ?? NaN)))).toBeCloseTo(7.8, 6)
  })
  it('eine Fläche ganz hinter dem Ende gehört nicht dazu, eine über das Band reichende schon', () => {
    const hinten = [{ art: 'Strasse_Weg', ringe: [[[120, -3], [150, -3], [150, 3], [120, 3], [120, -3]]] as [number, number][][] }]
    expect(flaechenAbwickeln(hinten, f => f.art, ab)).toEqual([])
    expect(flaechenAbwickeln(lang, f => f.art, ab)[0].ringe[0].map(p => p[0])).toEqual([-100, 200, 200, -100, -100])
  })
})

// Codeprüfung 16.11.2026 (VC49): Parkreihe mit Loch zählt ihre Felder einmal
describe('parkfeldgruppen: Reihe mit Loch', () => {
  it('die Anzahl der Reihe gilt einmal je Fläche, das Loch ist kein Feld', () => {
    const aussen: [number, number][] = [[0, 3], [20, 3], [20, 5], [0, 5], [0, 3]]
    const loch: [number, number][] = [[5, 3.5], [6, 3.5], [6, 4.5], [5, 4.5], [5, 3.5]]
    const g = parkfeldgruppen([{ art: 'park', ringe: [aussen, loch], anzahl: 4 } as never], 'A')
    expect(g.map(x => [x.s0, x.s1, x.anzahl])).toEqual([[0, 20, 4]])
  })
})

// Hinweis des Nutzers 16.11.2026: Insel in einer Einmündung (Kirchenfeldstrasse / Thormannstrasse) lässt den Rand nicht ausbiegen
describe('fahrbahnraender: Inselspitze in einer Einmündung', () => {
  const r = (s0: number, q0: number, s1: number, q1: number): [number, number][] => [[s0, q0], [s1, q0], [s1, q1], [s0, q1], [s0, q0]]
  // Fahrbahn s 0–100, q −5…5; Einmündung rechts s 38–52 bis q 20; darin eine Insel (Loch) s 43–47 ab q 5,5
  const strasse = [{ art: 'Strasse_Weg', ringe: [[[0, -5], [100, -5], [100, 5], [52, 5], [52, 20], [38, 20], [38, 5], [0, 5], [0, -5]] as [number, number][], r(43, 5.5, 47, 10)] }]
  it('der Rand läuft an der Inselspitze gerade weiter', () => {
    const rd = fahrbahnraender(strasse as never, 100)
    const bei = (s: number) => rd.find(x => x.s === s)!
    expect(bei(45).rechts).toBeCloseTo(5, 1)
    expect(bei(45).einmuendung?.rechts).toBe(true)
    expect(bei(10).rechts).toBeCloseTo(5, 1)
  })
  it('eine kurze Bordstrecke in der Flucht (Ecke zwischen zwei Einfahrten) bleibt', () => {
    const zwei = [{ art: 'Strasse_Weg', ringe: [[[0, -5], [100, -5], [100, 5], [52, 5], [52, 20], [47, 20], [47, 5], [43, 5], [43, 20], [38, 20], [38, 5], [0, 5], [0, -5]] as [number, number][]] }]
    const rd = fahrbahnraender(zwei as never, 100)
    expect(rd.find(x => x.s === 45)!.einmuendung?.rechts).toBeUndefined()
  })
})

// Hinweis des Nutzers 16.11.2026: Ausrundungen am Rand einer Einmündung (unter 1 m breiter) zählen zu ihr
describe('fahrbahnraender: Ausrundung neben einer Einmündung', () => {
  it('die Ecken der Einmündung biegen den Rand nicht aus; ein schief laufender Rand bleibt', () => {
    // Rand rechts bei q 5; Einmündung s 45–55 bis q 20, davor und danach je 3 m Ausrundung auf q 5,5
    const ring = [[0, -5], [100, -5], [100, 5], [58, 5], [58, 5.5], [55, 5.5], [55, 20], [45, 20], [45, 5.5], [42, 5.5], [42, 5], [0, 5], [0, -5]] as [number, number][]
    const rd = fahrbahnraender([{ art: 'Strasse_Weg', ringe: [ring] }] as never, 100)
    for (const s of [43, 44, 56, 57]) expect(rd.find(x => x.s === s)!.rechts).toBeCloseTo(5, 1)
    // schief: Rand rechts von q 5 auf q 8 über 100 m, ohne Einmündung: unverändert
    const schief = fahrbahnraender([{ art: 'Strasse_Weg', ringe: [[[0, -5], [100, -5], [100, 8], [0, 5], [0, -5]]] }] as never, 100)
    expect(schief.find(x => x.s === 50)!.rechts).toBeCloseTo(6.5, 1)
    expect(schief.some(x => x.einmuendung)).toBe(false)
  })
})
