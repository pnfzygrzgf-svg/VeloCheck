import { describe, it, expect } from 'vitest'
import { abschnitteNeuBilden, hatEigeneEingaben } from './neubildung'
import { candsToSections } from './strecke'
import type { Cand } from './VeloMap'

const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
// x wächst nach Westen (seit 12.11.2026, Strecken von Osten nach Westen): Reihenfolge wie vor der Regel
const pt = (xM: number) => ({ lat: 47, lon: 7.4 - xM * M_LON })
const cand = (id: number, x0: number, x1: number, extra: Partial<Cand> = {}): Cand =>
  ({ id, wayId: id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [pt(x0), pt(x1)], selected: true, ...extra })
const bern = (speed: number) => ({ dtv: 3000, speed, dtvGeprueft: true })
// Marienstrasse-Fall: ein Segment Tempo 50, danach vier mit Tempo 30 → zwei Abschnitte
const fuenf = (): Cand[] => [cand(1, 0, 59, { bern: bern(50) }), cand(2, 59, 150, { bern: bern(30) }), cand(3, 150, 315, { bern: bern(30) }),
  cand(4, 315, 520, { bern: bern(30) }), cand(5, 520, 754, { bern: bern(30) })]

describe('Abschnitte neu bilden, Eingaben behalten (neubildung.ts)', () => {
  it('Tempo am ersten Segment von Hand auf 30: aus zwei Abschnitten wird einer, die Eingaben des längeren bleiben', () => {
    const cands = fuenf()
    const alt = candsToSections(cands, 'bern')
    expect(alt).toHaveLength(2)
    alt[1] = { ...alt[1], breite: 1.8, quelle: { ...alt[1].quelle, breite: 'gemessen' }, haltestellentyp: 'Inselhaltestelle',
      aufteilung: { fahrbahn: 7, teile: [] }, fahrbahnbreite: 7.2, trottoirQuelle: 'manuell', trottoir: { a: 2, b: 2 } }
    alt[1].quelle.fahrbahnbreite = 'manuell'
    cands[0] = { ...cands[0], hand: { speed: 30 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections).toHaveLength(1)
    const s = r.sections[0]
    expect(s.candIds).toEqual([1, 2, 3, 4, 5])
    expect(s.id).toBe(alt[1].id)   // Kennung des Trägers bleibt
    expect([s.speed, s.quelle.speed]).toEqual([30, 'amtlich'])   // vom längsten Segment; die Hand am kurzen gleicht nur an
    expect([s.breite, s.quelle.breite]).toEqual([1.8, 'gemessen'])
    expect(s.haltestellentyp).toBe('Inselhaltestelle')
    expect(s.aufteilung).toEqual({ fahrbahn: 7, teile: [] })
    expect([s.fahrbahnbreite, s.trottoir]).toEqual([7.2, { a: 2, b: 2 }])
    expect(r.verloren).toEqual([])   // Abschnitt 1 hatte keine Eingaben
  })
  it('das Tempo von Hand am Segment des aufgehenden Abschnitts gilt nicht als verlorene Eingabe', () => {
    const cands = fuenf()
    cands[0] = { ...cands[0], hand: { speed: 50 } }   // Tempo 50 schon von Hand am Segment
    const alt = candsToSections(cands, 'bern')
    expect([alt.length, alt[0].quelle.speed]).toEqual([2, 'manuell'])
    cands[0] = { ...cands[0], hand: { speed: 30 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections).toHaveLength(1)
    expect(r.verloren).toEqual([])
  })
  it('eine Kopie aus einem früheren Zerfall gilt nicht als verlorene Eingabe', () => {
    const cands = fuenf()
    const alt = candsToSections(cands, 'bern')
    for (const i of [0, 1]) { alt[i] = { ...alt[i], fahrbahnbreite: 7.5, quelle: { ...alt[i].quelle, fahrbahnbreite: 'manuell' } } }
    cands[0] = { ...cands[0], hand: { speed: 30 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections).toHaveLength(1)
    expect(r.sections[0].fahrbahnbreite).toBe(7.5)
    expect(r.verloren).toEqual([])
  })
  it('verschmelzen zwei Abschnitte mit Eingaben, trägt der längere; die Eingaben des anderen werden gemeldet', () => {
    const cands = fuenf()
    const alt = candsToSections(cands, 'bern')
    alt[0] = { ...alt[0], breite: 1.5, quelle: { ...alt[0].quelle, breite: 'manuell' } }
    alt[1] = { ...alt[1], breite: 2.0, quelle: { ...alt[1].quelle, breite: 'manuell' } }
    cands[0] = { ...cands[0], hand: { speed: 30 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections[0].breite).toBe(2.0)
    expect(r.verloren).toEqual([{ nr: 1, label: alt[0].label }])
  })
  it('ein Abschnitt zerfällt: beide Teile behalten die Eingaben des alten', () => {
    const cands = fuenf().map(c => ({ ...c, bern: bern(30) }))
    const alt = candsToSections(cands, 'bern')
    expect(alt).toHaveLength(1)
    alt[0] = { ...alt[0], routentyp: 'Veloroute', quelle: { ...alt[0].quelle, routentyp: 'manuell' } }
    cands[4] = { ...cands[4], hand: { speed: 50 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections).toHaveLength(2)
    expect(r.sections.map(s => s.routentyp)).toEqual(['Veloroute', 'Veloroute'])
    expect(r.sections.map(s => s.speed)).toEqual([30, 50])
    // Kennung nur einmal (seit 14.11.2026): der längere Teil (Segmente 1–4) behält die des alten Abschnitts, der andere eine neue
    expect(r.sections[0].id).toBe(alt[0].id)
    expect(r.sections[1].id).not.toBe(alt[0].id)
    expect(new Set(r.sections.map(s => s.id)).size).toBe(2)
  })
  it('Segment dazugewählt («Geänderte Auswahl übernehmen»): Tempo von Hand am Abschnitt bleibt und gilt für den grösseren Abschnitt', () => {
    // Laubeggstrasse (Browserprüfung X8, 14.11.2026): erst ein Way mit Tempo 30 von Hand, dann der zweite dazu → bisher wieder 50
    const cands = [cand(1, 0, 124, { bern: bern(50) }), cand(2, 124, 150, { bern: bern(50), selected: false })]
    const alt = candsToSections(cands, 'bern')
    expect(alt.map(s => s.candIds)).toEqual([[1]])
    alt[0] = { ...alt[0], speed: 30, quelle: { ...alt[0].quelle, speed: 'manuell' } }
    const r = abschnitteNeuBilden(alt, cands.map(c => ({ ...c, selected: true })), 'bern')
    expect(r.sections.map(s => [s.candIds, s.speed, s.quelle.speed, s.id])).toEqual([[[1, 2], 30, 'manuell', alt[0].id]])
    expect(r.verloren).toEqual([])
  })
  it('Seite B von Hand bleibt; Abschnitte von Hand (ohne Segmente) bleiben am Ende', () => {
    const cands = fuenf()
    const alt = candsToSections(cands, 'bern')
    alt[1] = { ...alt[1], gegen: { ...alt[1], ist: 'Radstreifen', quelle: { ist: 'manuell' } } }
    const hand = { ...alt[0], id: 999, candIds: undefined, label: undefined }
    const r = abschnitteNeuBilden([...alt, hand], cands, 'bern')
    expect(r.sections).toHaveLength(3)
    expect(r.sections[1].gegen?.ist).toBe('Radstreifen')
    expect(r.sections[2].id).toBe(999)
  })
  it('hatEigeneEingaben erkennt nur Eingaben, nicht automatische Werte', () => {
    const [s] = candsToSections(fuenf().slice(0, 1), 'bern')
    expect(hatEigeneEingaben(s)).toBe(false)
    expect(hatEigeneEingaben({ ...s, haltestellentyp: 'Kaphaltestelle' })).toBe(true)
    expect(hatEigeneEingaben({ ...s, quelle: { ...s.quelle, dtv: 'bestaetigt' } })).toBe(true)
  })
})

// Abschnittsplanung E2 (seit 12.11.2026): die Planung je Segment gehört dem Segment und folgt ihm in den neuen Abschnitt
describe('Neubildung: Planung je Segment', () => {
  it('verschmelzen: die Wahl beider alten Abschnitte folgt ihren Segmenten, nichts geht verloren', () => {
    const cands = fuenf()
    const alt = candsToSections(cands, 'bern')
    alt[0] = { ...alt[0], segmentPlanung: { 1: { variante: 'Kernfahrbahn' } } }
    alt[1] = { ...alt[1], segmentPlanung: { 3: { variante: 'Velostreifen 1,50 m' } } }
    cands[0] = { ...cands[0], hand: { speed: 30 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections).toHaveLength(1)
    expect(r.sections[0].segmentPlanung).toEqual({ 1: { variante: 'Kernfahrbahn' }, 3: { variante: 'Velostreifen 1,50 m' } })
    expect(r.verloren).toEqual([])
  })
  it('zerfallen: jeder neue Abschnitt behält nur die Wahl seiner Segmente', () => {
    const cands = fuenf().map(c => ({ ...c, bern: bern(30) }))
    const alt = candsToSections(cands, 'bern')
    alt[0] = { ...alt[0], segmentPlanung: { 2: { variante: 'a' }, 5: { variante: 'b' } } }
    cands[4] = { ...cands[4], hand: { speed: 50 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections.map(s => s.segmentPlanung)).toEqual([{ 2: { variante: 'a' } }, { 5: { variante: 'b' } }])
    expect(r.verloren).toEqual([])
  })
  it('fremde Kennungen fallen weg', () => {
    const cands = fuenf()
    const alt = candsToSections(cands, 'bern')
    alt[1] = { ...alt[1], segmentPlanung: { 4: { variante: 'x' }, 999: { variante: 'fremd' } } }
    cands[0] = { ...cands[0], hand: { speed: 30 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections[0].segmentPlanung).toEqual({ 4: { variante: 'x' } })
  })
  it('hatEigeneEingaben: verloren nur, wenn das Segment in keinem neuen Abschnitt landet', () => {
    const s = { ...candsToSections(fuenf(), 'bern')[0], segmentPlanung: { 1: { variante: 'x' } } }
    expect(hatEigeneEingaben(s, undefined, undefined, new Set([1, 2]))).toBe(false)
    expect(hatEigeneEingaben(s, undefined, undefined, new Set([2]))).toBe(true)
    expect(hatEigeneEingaben(s, undefined, { ...s })).toBe(false)   // das Ziel trägt sie gleich
  })
})

// Codeprüfung 16.11.2026 (VC1, VC2): Seite A bleibt, wo der Abschnitt sie hatte (Fall wie Nachweis pl_15_richtung_kippt.ts)
import { candsToSections as c2s, ordneSegmente as ordne, seiteA as sA, tauscheSeiten as tausch, zeileImAbschnitt } from './strecke'
import { abschnitteNeuBilden as neuBilden } from './neubildung'
import type { Cand as Kand } from './VeloMap'
import type { Section as Abschnitt } from './strecke'
describe('Codeprüfung 16.11.2026: Seite A bei «Seiten tauschen» und Neubildung', () => {
  const M_LAT = 1 / 111320, M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
  const pt = (x: number, y: number) => ({ lat: 47 + y * M_LAT, lon: 7.4 + x * M_LON })
  const BERN = { speed: 30, dtv: 3000, dtvGeprueft: true, routentyp: 'Velohauptroute' as const }
  // S Nord → Süd (rechte Way-Seite = Westseite), T schliesst am Nordende an und läuft nach Westen
  const S: Kand = { id: 1, wayId: 1, ist: 'Mischverkehr', len: 100, name: 'Q', geom: [pt(0, 0), pt(0, -100)], selected: true, bern: BERN }
  const T: Kand = { id: 2, wayId: 2, ist: 'Mischverkehr', len: 200, name: 'Q', geom: [pt(0, 0), pt(-200, 0)], selected: false, bern: BERN }
  const gegen = (s: Abschnitt, id: number) => (s.candsGegenA ?? []).includes(id)
  it('VC2: wird T dazugewählt, behält S die Seite A des Trägers (Westseite), Konzept und Haltestelle bleiben dort', () => {
    let [sec] = c2s([S, T], 'bern')
    const teile = [{ art: 'Fahrspur' as const, breite: 3.25, richtung: 'B' as const }, { art: 'Fahrspur' as const, breite: 3.25, richtung: 'A' as const },
      { art: 'Velostreifen' as const, breite: 2 }]
    sec = { ...sec, haltestellentyp: 'Kaphaltestelle', aufteilung: { fahrbahn: 8.5, herkunft: 'hand', teile } }
    const vorher = gegen(sec, 1)
    const r = neuBilden([sec], [S, { ...T, selected: true }], 'bern')
    const neu = r.sections.find(s => s.candIds?.includes(1))!
    expect(gegen(neu, 1)).toBe(vorher)
    expect(sA(neu).haltestellentyp).toBe('Kaphaltestelle')
    expect(neu.aufteilung!.teile).toEqual(teile)
    // die Zeile von S in diesem Abschnitt hat dieselbe Way-Seite als Seite A wie vorher
    const z = zeileImAbschnitt(ordne([S, { ...T, selected: true }]).find(x => x.c.id === 1)!, neu)
    expect(z.aWay).toBe(vorher ? 'links' : 'rechts')
  })
  it('VC1: nach «Seiten tauschen» dreht die Segmentzeile mit (Way-Seite und Werte des Segments)', () => {
    const [sec] = c2s([S], 'bern'), z = ordne([S]).find(x => x.c.id === 1)!
    expect(zeileImAbschnitt(z, sec)).toBe(z)
    const zg = zeileImAbschnitt(z, tausch(sec))
    expect(zg.aWay).toBe(z.aWay === 'rechts' ? 'links' : 'rechts')
    expect(zg.sec.peilungA).toBe(tausch(z.sec).peilungA)
  })
})

// Codeprüfung 16.11.2026 (VC6, VC23)
describe('Neubildung mit den Segmenten vor der Änderung', () => {
  const basis = (extra: Partial<Cand> = {}) => cand(1, 0, 200, { ist: 'Radstreifen', bern: { speed: 50, dtv: 8000, dtvGeprueft: true, routentyp: 'Velohauptroute', oevHalt: true, oevBus: true, busPerH: 6 }, ...extra })
  const schritt = (alt: ReturnType<typeof candsToSections>, vorher: Cand, nachher: Cand) => abschnitteNeuBilden(alt, [nachher], 'bern', [vorher]).sections
  it('VC6: zweite Messung, zweiter Haltestellentyp und zurückgenommene Handwerte kommen im Abschnitt an', () => {
    const c0 = basis(), c1 = basis({ hand: { breite: { rechts: 1.5 }, breiteGemessen: { rechts: true } } }), c2 = basis({ hand: { breite: { rechts: 1.8 }, breiteGemessen: { rechts: true } } })
    let s = schritt(candsToSections([c0], 'bern'), c0, c1)
    s = schritt(s, c1, c2)
    expect(s[0].breite).toBe(1.8)
    const k = basis({ hand: { haltestellentyp: { rechts: 'Kaphaltestelle' } } }), i = basis({ hand: { haltestellentyp: { rechts: 'Inselhaltestelle' } } })
    let h = schritt(candsToSections([c0], 'bern'), c0, k)
    h = schritt(h, k, i)
    expect(h[0].haltestellentyp).toBe('Inselhaltestelle')
    h = schritt(h, i, c0)
    expect(h[0].haltestellentyp).toBe('keine')
    const t = basis({ hand: { speed: 30 } })
    let e = schritt(candsToSections([c0], 'bern'), c0, t)
    expect(e[0].speed).toBe(30)
    e = schritt(e, t, c0)
    expect([e[0].speed, e[0].quelle.speed]).toEqual([50, 'amtlich'])
  })
  it('VC6: eine Eingabe am Abschnitt bleibt', () => {
    const c0 = basis()
    const s = candsToSections([c0], 'bern').map(x => ({ ...x, speed: 30, quelle: { ...x.quelle, speed: 'manuell' as const } }))
    const c1 = basis({ hand: { ist: { rechts: 'Mischverkehr' } } })
    expect(schritt(s, c0, c1)[0].speed).toBe(30)
  })
  it('VC23: gleiche Segmente → die Werte der AV des Trägers bleiben', () => {
    const c0 = basis()
    const s = candsToSections([c0], 'bern').map(x => ({ ...x, fahrbahnbreite: 9.4, quelle: { ...x.quelle, fahrbahnbreite: 'av' as const }, trottoirQuelle: 'av' as const,
      trottoir: { a: 2.5, b: 3, wegB: true }, parkTiefe: { a: { tiefe: 5, anordnung: 'schraeg' } } as never }))
    const n = schritt(s, c0, basis({ hand: { speed: 30 } }))[0]
    expect([n.fahrbahnbreite, n.quelle.fahrbahnbreite, n.trottoirQuelle, n.trottoir?.wegB]).toEqual([9.4, 'av', 'av', true])
    expect(n.parkTiefe).toEqual(s[0].parkTiefe)
  })
})
