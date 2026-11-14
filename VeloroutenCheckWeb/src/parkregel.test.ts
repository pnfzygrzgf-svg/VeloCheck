// Parkregel aus dem Kartenbaustein (kartenbaustein/parkregel.ts, seit 14.11.2026; bis dahin örtliche Kopie src/parkregel.ts, Plan
// AV-Geometrie A4/A5): Feld schmaler als die Regelbreite → zur Fahrbahn hin ergänzt, äussere Kante fest; breitere Felder bleiben; keine
// Ergänzung bei unklarer Geometrie. Dieselben Fälle wie mit der Kopie, damit der VeloroutenCheck gleich rechnet. Koordinaten in LV95 (relativ).
import { describe, expect, it } from 'vitest'
import { huelle, parkFeldPruefen, parkMasse, parkRegel, PARK_BE_AUTO, PARK_GRUNDLAGE, PARK_HINWEIS } from './kartenbaustein/parkregel'
import type { P } from './kartenbaustein/geometrie'

const E0 = 2600000, N0 = 1200000
const pt = (e: number, n: number): P => [E0 + e, N0 + n]
const feld = (e0: number, e1: number, n0: number, n1: number): P[] => [pt(e0, n0), pt(e1, n0), pt(e1, n1), pt(e0, n1), pt(e0, n0)]
const BERN = parkRegel({ bern: true })
// Fahrbahnmitte bei N 0, Fahrbahn nach Osten; Feld am südlichen Bord N −4
const FAHRBAHN = { p: pt(15, 0), t: [1, 0] as P }
const nVon = (ring: P[]) => ring.map(p => p[1] - N0)

describe('Regelbreite nach Gebiet (parkRegel)', () => {
  it('Stadt Bern 1,90 m nach Bern baut C 2.10.22, Kanton Zürich 2,00 m, sonst 1,90 m nach SN 640 291a', () => {
    expect(BERN).toMatchObject({ breite: 1.9, gebiet: 'Stadt Bern', quellenId: 'norm.park.be.auto' })
    expect(BERN.grundlage).toBe(`${PARK_BE_AUTO}, Längspark- und Parkverbotsfelder: 1,90 m`)
    expect(parkRegel({ kanton: 'ZH' })).toMatchObject({ breite: 2, gebiet: 'Kanton Zürich' })
    expect(parkRegel({ kanton: 'LU' })).toMatchObject({ breite: 1.9, gebiet: 'Kanton LU', quellenId: 'norm.park.sn' })
    expect(PARK_GRUNDLAGE).toContain('Ohne bekannte Anordnung keine Ergänzung.')
  })
})

describe('Prüffläche eines Autoparkfelds (parkFeldPruefen, wie fgsCheck parkPruefflaechen)', () => {
  it('Feld 1,80 m: zur Fahrbahn hin auf 1,90 m ergänzt, die äussere Kante bleibt', () => {
    const r = parkFeldPruefen(feld(10, 20, -4, -2.2), BERN, FAHRBAHN)
    expect(r.pruefung.status).toBe('ergaenzt')
    expect(r.pruefung.katasterBreite).toBeCloseTo(1.8, 6)
    expect(r.pruefung.pruefBreite).toBe(1.9)
    expect(r.pruefung.ergaenzung).toBeCloseTo(0.1, 6)
    expect(r.pruefung.hinweis).toBe('Zur Fahrbahn hin ergänzt; der gegenüberliegende Rand bleibt erhalten.')
    // äussere Kante N −4 bleibt, innere Kante 0,10 m weiter zur Mitte (N −2,1); der Originalumriss bleibt gespeichert
    expect(Math.min(...nVon(r.ring))).toBeCloseTo(-4, 6)
    expect(Math.max(...nVon(r.ring))).toBeCloseTo(-2.1, 6)
    expect(Math.max(...nVon(r.pruefung.original))).toBeCloseTo(-2.2, 6)
    // auf der anderen Seite der Fahrbahn: zur Mitte heisst nach Süden
    const nord = parkFeldPruefen(feld(10, 20, 2.2, 4), BERN, FAHRBAHN)
    expect([Math.min(...nVon(nord.ring)), Math.max(...nVon(nord.ring))].map(x => Math.round(x * 1000) / 1000)).toEqual([2.1, 4])
  })
  it('Feld 2,00 m bleibt unverändert', () => {
    const r = parkFeldPruefen(feld(10, 20, -4, -2), BERN, FAHRBAHN)
    expect(r.pruefung).toMatchObject({ status: 'unveraendert', pruefBreite: 2, katasterBreite: 2, ergaenzung: 0, hinweis: '' })
    expect(nVon(r.ring)).toEqual(nVon(feld(10, 20, -4, -2)))
  })
  it('unklare Geometrie: keine Ergänzung (nicht länglich, quer zur Fahrbahn, Fahrbahnpunkt im Feld, ohne Bezug)', () => {
    expect(parkFeldPruefen(feld(10, 12.5, -4, -2.2), BERN, FAHRBAHN).pruefung).toMatchObject({ status: 'unklar', hinweis: PARK_HINWEIS.laenglich, pruefBreite: expect.closeTo(1.8, 6) })
    expect(parkFeldPruefen(feld(10, 20, -4, -2.2), BERN, { p: FAHRBAHN.p, t: [0, 1] }).pruefung).toMatchObject({ status: 'unklar', hinweis: PARK_HINWEIS.seite })
    expect(parkFeldPruefen(feld(10, 20, -4, -2.2), BERN, { p: pt(15, -3), t: [1, 0] }).pruefung).toMatchObject({ status: 'unklar', hinweis: PARK_HINWEIS.nahe })
    expect(parkFeldPruefen(feld(10, 20, -4, -2.2), BERN, null).pruefung).toMatchObject({ status: 'unklar', hinweis: PARK_HINWEIS.seite })
    expect(parkFeldPruefen([pt(0, 0), pt(1, 0)], BERN, FAHRBAHN).pruefung).toMatchObject({ status: 'unklar', hinweis: PARK_HINWEIS.geometrie, katasterBreite: null })
    // L-förmig (nicht konvex)
    const l = [pt(0, -4), pt(20, -4), pt(20, -2.2), pt(10, -2.2), pt(10, -3), pt(0, -3)]
    expect(parkFeldPruefen(l, BERN, FAHRBAHN).pruefung.status).toBe('unklar')
  })
  it('Masse und Hülle: kleinstes gedrehtes Rechteck, auch schräg; konvexe Hülle ohne Doppelpunkte', () => {
    const w = Math.PI / 12, u: P = [Math.cos(w), Math.sin(w)], n: P = [-u[1], u[0]]
    const r = [[0, 0], [10, 0], [10, 1.8], [0, 1.8]].map(([a, b]) => pt(a * u[0] + b * n[0], a * u[1] + b * n[1]))
    const m = parkMasse(r)!
    expect([m.breite, m.laenge, m.konvex]).toEqual([expect.closeTo(1.8, 6), expect.closeTo(10, 6), true])
    expect(huelle([pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1), pt(0.5, 0.5), pt(0, 0)])).toHaveLength(4)
  })
})
