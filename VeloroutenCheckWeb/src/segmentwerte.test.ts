import { describe, it, expect } from 'vitest'
import { segmentWerte, segmentWerteAlle, weichtAb } from './segmentwerte'
import type { P } from './lv95'
import type { AvFlaeche } from './av'

const rechteck = (e0: number, n0: number, e1: number, n1: number): P[] => [[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]]
// Strasse 300 × 10 m mit Trottoir 2 m beidseits; Schutzinsel 2 × 8 m bei E 246…254 (nur im zweiten Segment)
const insel = rechteck(246, 4, 254, 6)
const av: AvFlaeche[] = [
  { art: 'Strasse_Weg', ringe: [rechteck(0, 0, 300, 10), insel] }, { art: 'Verkehrsinsel', ringe: [insel] },
  { art: 'Trottoir', ringe: [rechteck(0, 10, 300, 12)] }, { art: 'Trottoir', ringe: [rechteck(0, -2, 300, 0)] },
]

describe('AV-Werte je Segment (segmentwerte.ts)', () => {
  it('erstes Segment ohne Insel, zweites mit Insel; Fahrbahn und Trottoirs je Segment', () => {
    const s1 = segmentWerte([[0, 5], [200, 5]], av), s2 = segmentWerte([[200, 5], [300, 5]], av)
    expect(s1.fahrbahn).toBeCloseTo(10, 1)
    // seit 12.11.2026 (E8b) mit Grünstreifen je Seite (null = keiner); toEqual darum um gruenA/B ergänzt
    expect(s1.trottoir).toEqual({ a: 2, b: 2, gruenA: null, gruenB: null })
    expect(s1.insel).toBeNull()
    expect(s2.insel).toEqual({ breite: 2, laenge: 8, fahrbahn: 10, anzahl: 1 })
  })
  it('Insel an der Stossstelle zweier Segmente wird gefunden und zählt für beide Segmente (grenze; segmentWerteAlle)', () => {
    const stoss = rechteck(197, 4, 205, 6)   // 8 m lang, über die Grenze bei E 200 (Schwerpunkt knapp dahinter)
    const av2: AvFlaeche[] = [{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 300, 10), stoss, insel] }, { art: 'Verkehrsinsel', ringe: [stoss] }, { art: 'Verkehrsinsel', ringe: [insel] }]
    expect(segmentWerte([[0, 5], [200, 5]], av2).insel).toBeNull()   // erstes Segment allein: hinter seinem Ende, fällt weg
    const alle = segmentWerteAlle([[[0, 5], [200, 5]], [[200, 5], [300, 5]]], av2)
    expect(alle[0].insel).toEqual({ breite: 2, laenge: 8, fahrbahn: 10, anzahl: 1, grenze: true })   // reicht 3 m ins erste Segment
    expect(alle[1].insel).toEqual({ breite: 2, laenge: 8, fahrbahn: 10, anzahl: 2, grenze: true })   // die Grenz-Insel (gleich lang, zuerst) und die bei E 250
  })
  it('VC3/VC44: Einbahn gegen die Streckenrichtung (Segmente einzeln gedreht, Reihenfolge der Strecke): dieselben Werte je Segment', () => {
    const stoss = rechteck(197, 4, 205, 6)
    const av2: AvFlaeche[] = [{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 300, 10), stoss, insel] }, { art: 'Verkehrsinsel', ringe: [stoss] }, { art: 'Verkehrsinsel', ringe: [insel] }]
    const vor = segmentWerteAlle([[[0, 5], [200, 5]], [[200, 5], [300, 5]]], av2)
    const gegen = segmentWerteAlle([[[200, 5], [0, 5]], [[300, 5], [200, 5]]], av2)
    expect(gegen.map(w => [w.insel?.laenge, w.insel?.anzahl])).toEqual(vor.map(w => [w.insel?.laenge, w.insel?.anzahl]))
  })
  it('zu kurzes Segment: keine Fahrbahnbreite', () => {
    expect(segmentWerte([[100, 5], [110, 5]], av).fahrbahn).toBeUndefined()
  })
  it('Grünstreifen und Parkierung auf dem Trottoir je Segment, Lage auf der Achse (seit 12.11.2026, E8b)', () => {
    // Achse nach Osten: rechts (Süden) = Seite A, links (Norden) = Seite B. Erstes Segment: Trottoir 2 m beidseits, Parkfelder auf
    // dem Trottoir Süd; zweites Segment: im Norden Grünstreifen 1,5 m direkt hinter dem Bord, dahinter Trottoir 2 m
    const av3: AvFlaeche[] = [
      { art: 'Strasse_Weg', ringe: [rechteck(0, 0, 300, 10)] }, { art: 'Trottoir', ringe: [rechteck(0, -2, 300, 0)] },
      { art: 'Trottoir', ringe: [rechteck(0, 10, 200, 12)] },
      { art: 'Gartenanlage', ringe: [rechteck(200, 10, 300, 11.5)] }, { art: 'Trottoir', ringe: [rechteck(200, 11.5, 300, 13.5)] },
    ]
    const park = [{ ringe: [rechteck(20, -1.9, 180, -0.1)] }]
    const [s1, s2] = segmentWerteAlle([[[0, 5], [200, 5]], [[200, 5], [300, 5]]], av3, undefined, park)
    expect(s1.trottoir).toMatchObject({ gruenA: null, gruenB: null, parkA: true, parkB: false })
    expect(s1.trottoir?.a).toBeCloseTo(2, 1)
    expect(s2.trottoir).toMatchObject({ gruenA: null, parkA: false, parkB: false })
    expect(s2.trottoir?.gruenB).toBeCloseTo(1.5, 1)
    expect(s2.trottoir?.b).toBeCloseTo(2, 1)
    expect([s1.lage, s2.lage]).toEqual([{ s0: 0, s1: 200 }, { s0: 200, s1: 300 }])
    // ohne Parkfelder: Parkierung offen (Abschnittswert in segmentSection)
    expect(segmentWerteAlle([[[0, 5], [200, 5]]], av3)[0].trottoir?.parkA).toBeUndefined()
  })
  it('schmalste Stelle je Segment: Minimum und Station (seit 13.11.2026)', () => {
    // Fahrbahn 10 m, zwischen E 100 und 120 auf 8 m eingeengt (beidseits 1 m Vorsprung)
    const eng: P[] = [[0, 0], [100, 0], [100, 1], [120, 1], [120, 0], [300, 0], [300, 10], [120, 10], [120, 9], [100, 9], [100, 10], [0, 10], [0, 0]]
    // Seit 13.11.2026 (Plan AV-Geometrie A3, Messung am Bord) liegt auf den beiden Vorsprüngen Trottoir: ohne Fläche dahinter ist die
    // Kante für das Bordmodell offen («Rand unbekannt») und zählt weder für den Median noch für das Minimum; die Zahlen bleiben dieselben
    const av4: AvFlaeche[] = [{ art: 'Strasse_Weg', ringe: [eng] }, { art: 'Trottoir', ringe: [rechteck(0, 10, 300, 12)] }, { art: 'Trottoir', ringe: [rechteck(0, -2, 300, 0)] },
      { art: 'Trottoir', ringe: [rechteck(100, 0, 120, 1)] }, { art: 'Trottoir', ringe: [rechteck(100, 9, 120, 10)] }]
    const [s1, s2] = segmentWerteAlle([[[0, 5], [200, 5]], [[200, 5], [300, 5]]], av4)
    expect(s1.fahrbahn).toBeCloseTo(10, 1)
    expect(s1.fahrbahnMin).toBeCloseTo(8, 1)
    expect(s1.fahrbahnMinS).toBeGreaterThanOrEqual(100)
    expect(s1.fahrbahnMinS).toBeLessThanOrEqual(120)
    // ohne Engstelle: Minimum gleich dem Median
    expect(s2.fahrbahnMin).toBeCloseTo(10, 1)
    // zu kurzes Segment: kein Minimum
    expect(segmentWerte([[100, 5], [110, 5]], av).fahrbahnMin).toBeUndefined()
  })
  it('weichtAb: Schwelle, fehlende Werte', () => {
    expect(weichtAb(10.3, 10, 0.5)).toBe(false)
    expect(weichtAb(10.6, 10, 0.5)).toBe(true)
    expect(weichtAb(null, 2, 0.3)).toBe(true)     // Segment ohne Trottoir, Abschnitt mit
    expect(weichtAb(2, null, 0.3)).toBe(false)    // Abschnitt noch ohne Wert: nichts hervorheben
    expect(weichtAb(null, null, 0.3)).toBe(false)
  })
})

describe('Insel mit Handwert und Insel des Abschnitts', () => {
  it('inselMitHand: gestrichen, gesetzt, gemessen', async () => {
    const { inselMitHand, inselDesAbschnitts } = await import('./segmentwerte')
    const g = { breite: 2, laenge: 8, fahrbahn: 10, anzahl: 1 }
    expect(inselMitHand(g, undefined, 10)).toEqual(g)
    expect(inselMitHand(g, null, 10)).toBeNull()
    expect(inselMitHand(null, { breite: 1.5, laenge: 12 }, 9)).toEqual({ breite: 1.5, laenge: 12, fahrbahn: 10.5, anzahl: 1 })
    expect(inselMitHand(null, { breite: 1.5, laenge: 12 }, NaN)?.fahrbahn).toBeNaN()
    // Abschnitt: längste, Anzahl über alle; Grenz-Insel nur einmal; ohne Fahrbahnbreite (NaN) nicht
    expect(inselDesAbschnitts([{ ...g, grenze: true }, { ...g, grenze: true, anzahl: 2 }, null, { breite: 1, laenge: 20, fahrbahn: 9, anzahl: 1 }]))
      .toEqual({ breite: 1, laenge: 20, fahrbahn: 9, anzahl: 3 })
    expect(inselDesAbschnitts([inselMitHand(null, { breite: 1.5, laenge: 12 }, NaN)])).toBeNull()
  })
})
