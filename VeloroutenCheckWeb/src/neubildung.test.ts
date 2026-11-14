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
