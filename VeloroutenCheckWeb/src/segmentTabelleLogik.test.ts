// Codeprüfung 16.11.2026 (VC44): Entscheidungen der Segmenttabelle beim Verlassen eines Felds (VC14) und bei der Haltestellenwahl (VC15)
import { describe, it, expect } from 'vitest'
import { breiteAusFeld, haltestelleWahl, trottoirAusFeld, zahlAusFeld } from './segmentTabelleLogik'
import { handSetzen } from './querschnittHand'

const ctx = { stadt: 'bern' as const, routentyp: 'Velohauptroute' as const }

describe('VC14: Feld verlassen ohne Änderung setzt keinen Wert von Hand', () => {
  it('Breite: der angezeigte, gerundete Wert ist keine Änderung', () => {
    expect(breiteAusFeld('1,47', 1.4699999, 'rechts')).toEqual({ patch: null })
    expect(breiteAusFeld('1,80', 1.47, 'rechts')).toEqual({ patch: { breite: { rechts: 1.8 } } })
    expect(breiteAusFeld('', NaN, 'links')).toEqual({ patch: null })
  })
  it('Breite ausserhalb 0–10 m ist ungültig (VC5)', () => {
    expect(breiteAusFeld('12', 1.5, 'rechts')).toEqual({ ungueltig: true })
    expect(breiteAusFeld('-1', 1.5, 'rechts')).toEqual({ ungueltig: true })
  })
  it('Trottoir: unverändert nichts; leer nur mit Wert von Hand zurück zur AV; 0 = keines', () => {
    expect(trottoirAusFeld('2,35', 2.3456, false, 'rechts')).toEqual({ patch: null })
    expect(trottoirAusFeld('', 2.3, false, 'rechts')).toEqual({ patch: null })
    expect(trottoirAusFeld('', 2.3, true, 'rechts')).toEqual({ patch: { trottoir: { rechts: undefined } } })
    expect(trottoirAusFeld('0', 2.3, false, 'links')).toEqual({ patch: { trottoir: { links: null } } })
    expect(trottoirAusFeld('25', 2.3, false, 'links')).toEqual({ ungueltig: true })
  })
  it('Zahlen mit Komma und Tausendertrennzeichen', () => {
    expect(zahlAusFeld('1,5')).toBe(1.5)
    expect(zahlAusFeld("1'200")).toBe(1200)
    expect(zahlAusFeld('  ')).toBeUndefined()
  })
})

describe('VC15: «nein» auf einer Seite lässt die Haltestelle der anderen', () => {
  it('Haltestelle von Hand (ohne Geoportal), Seite rechts «nein»: Seite links behält sie', () => {
    const h0 = handSetzen(undefined, { haltestelle: true, haltestellentyp: { links: 'Kaphaltestelle' } }, ctx)
    const p = haltestelleWahl('nein', 'rechts', h0, false, undefined)
    expect(p).not.toHaveProperty('haltestelle')
    const h1 = handSetzen(h0, p, ctx)
    expect(h1?.haltestelle).toBe(true)
    expect(h1?.haltestellentyp).toEqual({ links: 'Kaphaltestelle' })
    expect(h1?.ohneHaltestelle).toEqual({ rechts: true })
  })
  it('die letzte Seite «nein» streicht die Haltestelle am Segment (Geoportal: false, sonst zurück)', () => {
    const h0 = { haltestelle: true, ohneHaltestelle: { links: true } }
    expect(haltestelleWahl('nein', 'rechts', h0, false, true)).toMatchObject({ haltestelle: false })
    expect(haltestelleWahl('nein', 'rechts', h0, false, undefined)).toMatchObject({ haltestelle: undefined })
    expect(haltestelleWahl('nein', 'rechts', undefined, true, true)).toMatchObject({ haltestelle: false })   // Einbahn: eine Seite
  })
  it('«ja» und ein Typ heben «nein» der Seite auf', () => {
    expect(haltestelleWahl('ja', 'links', { ohneHaltestelle: { links: true } }, false, true))
      .toEqual({ haltestellentyp: { links: undefined }, ohneHaltestelle: { links: undefined }, haltestelle: undefined })
    expect(haltestelleWahl('Kaphaltestelle', 'links', undefined, false, undefined))
      .toEqual({ haltestellentyp: { links: 'Kaphaltestelle' }, ohneHaltestelle: { links: undefined }, haltestelle: true })
  })
})
