// Änderungen je Segment: heute gegen Planung (seit 13.11.2026, Plan «Drei Pläne», P1)
import { describe, expect, it } from 'vitest'
import { kurzbilanz, kurzName, parkbilanz, parkierungAufgehoben, querschnittAenderungen, type Aenderung } from './aenderungen'
import type { Teil } from './aufteilung'
import { parkSeite, type PlanFlaeche } from './bestand'

const T = (art: Teil['art'], breite: number, extra: Partial<Teil> = {}): Teil => ({ art, breite, ...extra })
const kurz = (xs: Aenderung[]) => xs.map(a => `${a.status} ${a.teil.art} ${a.seite}`)
// Parkfeld als Rechteck in (s, q); anzahl: Felder der Reihe (Bern)
const feld = (s0: number, s1: number, q0: number, q1: number, anzahl?: number, art = 'park'): PlanFlaeche =>
  ({ art, ringe: [[[s0, q0], [s1, q0], [s1, q1], [s0, q1], [s0, q0]]], ...(anzahl != null ? { anzahl } : {}) })

describe('querschnittAenderungen', () => {
  const heute = [T('Trottoir', 2), T('Parkierung', 2), T('Fahrspur', 3.5), T('Fahrspur', 3.5), T('Parkierung', 2), T('Trottoir', 2)]
  it('gleich, neu, entfernt je Seite: Parkierung A wird Velostreifen A', () => {
    const plan = [T('Trottoir', 2), T('Parkierung', 2), T('Fahrspur', 3.5), T('Fahrspur', 3.5), T('Velostreifen', 2), T('Trottoir', 2)]
    const a = querschnittAenderungen(heute, plan)
    expect(kurz(a)).toEqual(['gleich Trottoir B', 'gleich Parkierung B', 'gleich Fahrspur B', 'gleich Fahrspur A', 'neu Velostreifen A',
      'gleich Trottoir A', 'entfernt Parkierung A'])
    expect(a.find(x => x.status === 'entfernt')!.teil).toBe(heute[4])   // der Teil von heute
    expect(a[1].alt).toBe(heute[1])
  })
  it('Breite geändert ab 5 cm: «breite» mit dem alten Teil; unter 5 cm «gleich»', () => {
    const plan = [T('Trottoir', 2.03), T('Parkierung', 2), T('Fahrspur', 3), T('Fahrspur', 3), T('Parkierung', 2), T('Trottoir', 3)]
    const a = querschnittAenderungen(heute, plan)
    expect(a.map(x => x.status)).toEqual(['gleich', 'gleich', 'breite', 'breite', 'gleich', 'breite'])
    expect(a[2].alt!.breite).toBe(3.5)
    expect(a[5].seite).toBe('A')
  })
  it('getauschte Reihenfolge (Velostreifen innen statt aussen der Parkierung) bleibt gleich', () => {
    const h = [T('Velostreifen', 1.5), T('Parkierung', 2), T('Fahrspur', 3), T('Fahrspur', 3), T('Parkierung', 2), T('Velostreifen', 1.5)]
    const p = [T('Parkierung', 2), T('Velostreifen', 1.5), T('Fahrspur', 3), T('Fahrspur', 3), T('Velostreifen', 1.5), T('Parkierung', 2)]
    expect(querschnittAenderungen(h, p).every(x => x.status === 'gleich')).toBe(true)
  })
  it('eine Spur weniger je Richtung: die Abbiegespur der Seite A «entfernt»', () => {
    const h = [T('Fahrspur', 3, { richtung: 'B' }), T('Fahrspur', 3, { richtung: 'A', markierung: 'links' }), T('Fahrspur', 3, { richtung: 'A' })]
    const p = [T('Velostreifen', 1.5), T('Fahrspur', 3, { richtung: 'B' }), T('Fahrspur', 3, { richtung: 'A' }), T('Velostreifen', 1.5)]
    const a = querschnittAenderungen(h, p)
    expect(kurz(a)).toEqual(['neu Velostreifen B', 'gleich Fahrspur B', 'gleich Fahrspur A', 'neu Velostreifen A', 'entfernt Fahrspur A'])
    expect(a[4].teil).toBe(h[2])
  })
  it('Mittelinsel und Kernfahrbahn auf Seite M', () => {
    const h = [T('Fahrspur', 3), T('Fahrspur', 3)]
    const p = [T('Velostreifen', 1.5), T('Kernfahrbahn', 4.5), T('Mittelinsel', 2), T('Velostreifen', 1.5)]
    const a = querschnittAenderungen(h, p)
    expect(a.filter(x => x.seite === 'M').map(x => x.teil.art)).toEqual(['Kernfahrbahn', 'Mittelinsel'])
    expect(a.filter(x => x.status === 'entfernt').map(x => `${x.teil.art} ${x.seite}`)).toEqual(['Fahrspur B', 'Fahrspur A'])
  })
  it('Einbahn: alle Spuren Richtung A auf Seite A, ein neuer Velostreifen links davon auf Seite B', () => {
    const h = [T('Parkierung', 2), T('Fahrspur', 3.5, { richtung: 'A' })]
    const p = [T('Velostreifen', 1.8), T('Fahrspur', 3.5, { richtung: 'A' })]
    const a = querschnittAenderungen(h, p)
    expect(kurz(a)).toEqual(['neu Velostreifen B', 'gleich Fahrspur A', 'entfernt Parkierung B'])
    expect(parkierungAufgehoben(h, p, 'B')).toBe(true)
    expect(parkierungAufgehoben(h, p, 'A')).toBe(false)
  })
  it('leere Listen', () => {
    expect(querschnittAenderungen([], [])).toEqual([])
    expect(kurz(querschnittAenderungen([], [T('Fahrspur', 3)]))).toEqual(['neu Fahrspur M'])   // eine einzelne Spur ohne Richtung gilt für beide Richtungen (M)
    expect(querschnittAenderungen([T('Trottoir', 2)], []).map(x => x.status)).toEqual(['entfernt'])
    expect(kurzbilanz([], { A: [], B: [] })).toBe('keine Änderungen')   // seit 14.11.2026 Mehrzahl (Plan Ablauf Bestand/Planung K4)
  })
})

describe('parkbilanz und kurzbilanz', () => {
  const park = [feld(0, 12, 4, 6, 2), feld(12.5, 30, 4, 6, 3), feld(50, 56, 4, 6), feld(0, 20, -6, -4, 4), feld(40, 44, -1, 1)]
  it('Seite eines Parkfelds aus der Mitte von q; über der Achse keine', () => {
    expect(park.map(parkSeite)).toEqual(['A', 'A', 'A', 'B', null])
  })
  it('Parkierung Seite A weg: Gruppen mit «− n PP», ohne Anzahl «Parkierung aufgehoben»; ohne weg leer', () => {
    const a = parkbilanz(park, 'A', true)
    expect(a.map(g => [g.s0, g.s1, g.text])).toEqual([[0, 30, '− 5 PP'], [50, 56, 'Parkierung aufgehoben']])
    expect(parkbilanz(park, 'A', false)).toEqual([])
    expect(parkbilanz(park, 'B', true).map(g => g.text)).toEqual(['− 4 PP'])
    expect(parkbilanz([feld(0, 8, 4, 6, undefined, 'parkverbot')], 'A', true).map(g => g.text)).toEqual(['Parkverbot aufgehoben'])
  })
  // seit 13.11.2026 (Prüfung Änderungsplan) mit Kurznamen, Breite «alt → neu», PP beider Seiten als Summe
  it('Kurzbilanz: Parkfelder, neue, geänderte, entfernte Elemente', () => {
    const heute = [T('Parkierung', 2), T('Fahrspur', 3.5), T('Fahrspur', 3.5), T('Parkierung', 2)]
    const plan = [T('Velostreifen', 1.5), T('Fahrspur', 3.25), T('Fahrspur', 3.25), T('Velostreifen', 1.8)]
    const a = querschnittAenderungen(heute, plan)
    const weg = { A: parkbilanz([feld(0, 30, 4, 6, 5)], 'A', true), B: [] }
    expect(kurzbilanz(a, weg)).toBe('− 5 PP A · + VS B 1,50 · + VS A 1,80 · FS B 3,50 → 3,25 · FS A 3,50 → 3,25 · − P B · − P A')
    // beide Seiten verlieren Felder: eine Summe ohne Seite
    expect(kurzbilanz([], { A: parkbilanz([feld(0, 30, 4, 6, 30)], 'A', true), B: parkbilanz([feld(0, 30, -6, -4, 26)], 'B', true) })).toBe('− 56 PP')
    // Anzahl teils unbekannt: «mind.»; nur eine Seite ganz ohne Zahl: «− Parkfelder A»
    expect(kurzbilanz([], { A: parkbilanz([feld(0, 10, 4, 6, 2), feld(20, 30, 4, 6)], 'A', true), B: parkbilanz([feld(0, 10, -6, -4)], 'B', true) }))
      .toBe('− mind. 2 PP')
    expect(kurzbilanz([], { A: parkbilanz([feld(20, 30, 4, 6)], 'A', true), B: [] })).toBe('− Parkfelder A')
    // Kurznamen: Sicherheitsstreifen SS, Mittelinsel I, Trottoir Tr, Radweg RW
    expect([kurzName('Sicherheitsstreifen'), kurzName('Mittelinsel'), kurzName('Trottoir'), kurzName('Radweg'), kurzName('Trennstreifen')]).toEqual(['SS', 'I', 'Tr', 'RW', 'TS'])
  })
})

describe('Spuren über die Seite hinweg (seit 13.11.2026, Marienstrasse 2.2)', () => {
  it('eine Spur ohne Richtung gegen zwei Richtungsspuren: eine geändert, eine entfernt', async () => {
    const { querschnittAenderungen } = await import('./aenderungen')
    const t = (art: 'Fahrspur' | 'Parkierung' | 'Radweg' | 'Trennstreifen', breite: number, richtung?: 'A' | 'B') => ({ art, breite, ...(richtung ? { richtung } : {}) }) as Parameters<typeof querschnittAenderungen>[0][number]
    const heute = [t('Parkierung', 1.9), t('Fahrspur', 4.0, 'B'), t('Fahrspur', 4.1, 'A'), t('Parkierung', 1.9)]
    const plan = [t('Parkierung', 1.9), t('Fahrspur', 5.45), t('Trennstreifen', 0.15), t('Radweg', 2.5)]
    const a = querschnittAenderungen(heute, plan).map(x => `${x.status} ${x.teil.art} ${x.seite}${x.alt ? ` (${x.alt.breite})` : ''}`)
    expect(a).toContain('breite Fahrspur M (4.1)')
    expect(a).toContain('entfernt Fahrspur B')
    expect(a.filter(x => x.startsWith('neu Fahrspur'))).toHaveLength(0)
  })
})
