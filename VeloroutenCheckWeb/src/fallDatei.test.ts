// Import der Fall-Datei: Quellenwahl und Masse (Prüfung 06.11.2026)
import { describe, expect, it } from 'vitest'
import { fallLesen, fallText } from './fallDatei'
import { defaultSection } from './strecke'
import { notenHerleitung } from './Bericht'
import type { NotenErgebnis } from './fuehrungsform'

const cand = { id: 1, wayId: 5, name: 'Teststrasse', selected: true, len: 111, geom: [{ lat: 46.95, lon: 7.44 }, { lat: 46.951, lon: 7.44 }], tags: {} }
const datei = (abw: Record<string, unknown> = {}, candAbw: Record<string, unknown> = {}) => {
  const t = JSON.parse(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections: [{ ...defaultSection(), candIds: [1] }] as never, cands: [cand] as never, quellen: [] }))
  Object.assign(t.sections[0], abw); Object.assign(t.cands[0], candAbw)
  return JSON.stringify(t)
}

describe('Fall-Datei: Quellenwahl', () => {
  it('gültige Wahl und fehlende Wahl bleiben lesbar, Rundlauf erhält die Wahl', () => {
    expect(() => fallLesen(datei())).not.toThrow()
    const f = fallLesen(datei({ feldAuswahl: { 'a.ist': 'luftbild', tram: 'x' } }))
    expect(f.sections[0].feldAuswahl).toEqual({ 'a.ist': 'luftbild', tram: 'x' })
    expect(fallLesen(fallText(f)).sections[0].feldAuswahl).toEqual({ 'a.ist': 'luftbild', tram: 'x' })
  })
  it.each([['Zeichenkette', 'abc'], ['Liste', ['x']], ['unbekanntes Feld', { 'a.unbekannt': 'q' }], ['Zahl als Quelle', { 'a.ist': 7 }]])('%s wird abgelehnt', (_n, wahl) => {
    expect(() => fallLesen(datei({ feldAuswahl: wahl }))).toThrow(/Quellenwahl/)
  })
})

describe('Fall-Datei: Masse', () => {
  it('Länge: nicht negativ und nicht leer', () => {
    expect(() => fallLesen(datei({}, { len: -1 }))).toThrow()
    expect(() => fallLesen(datei({}, { len: { $zahl: 'leer' } }))).toThrow()
    expect(() => fallLesen(datei({}, { len: 0 }))).not.toThrow()
  })
  it('Planung: leere Breiten bleiben erlaubt, negative nicht', () => {
    const plan = (fahrbahn: unknown, breite: unknown) => ({ aufteilung: { fahrbahn, teile: [{ art: 'Trottoir', breite }] } })
    expect(() => fallLesen(datei(plan({ $zahl: 'leer' }, { $zahl: 'leer' })))).not.toThrow()
    expect(() => fallLesen(datei(plan(8, -2)))).toThrow()
    expect(() => fallLesen(datei(plan(-3, 2)))).toThrow()
  })
})

describe('Bericht: Herleitung der Note', () => {
  const b = (x: Partial<NotenErgebnis>) => ({ soll: 'Radstreifen', ist: 'Mischverkehr', erfuellt: false, basisnote: 3, breitenabzug: 0, parkenAbzug: 1, haltestelleAbzug: 0, hsBreitenabzug: 0, ...x }) as NotenErgebnis
  it('Vorgabe, Ausgangswert und die angesetzten Abzüge', () => {
    expect(notenHerleitung(b({}))).toBe('Vorgabe Velostreifen, vorhanden Mischverkehr: 3,0; Parkierung rechts −1,0')
    expect(notenHerleitung(b({ ist: 'Radstreifen', erfuellt: true, basisnote: 6, parkenAbzug: 0 }))).toBe('Vorgabe Velostreifen erfüllt: 6,0')
    expect(notenHerleitung(b({ basisnote: 3.1, note: 2 }))).toBe('Vorgabe Velostreifen, vorhanden Mischverkehr: 3,1; Parkierung rechts −1,0; auf halbe Noten gerundet: 2,0')
    expect(notenHerleitung(b({ noteFix: true }))).toBe('Note nach Sonderregel')
    expect(notenHerleitung(b({ haltestellenbereich: true }))).toBe('')
  })
})

describe('Fall-Datei: Werte von Hand je Segment', () => {
  it('gültige Handwerte werden gelesen, ungültige abgewiesen', async () => {
    const { fallLesen, fallText } = await import('./fallDatei')
    const { defaultSection } = await import('./strecke')
    const c = { id: 1, wayId: 1, ist: 'Mischverkehr', len: 50, name: 'X', selected: true, geom: [{ lat: 46.9, lon: 7.4 }, { lat: 46.901, lon: 7.4 }] }
    const text = (hand: unknown) => fallText({ standard: 'bern', gebiet: 'bern', strasse: 'X', sections: [defaultSection()], cands: [{ ...c, hand } as never], quellen: [] })
    expect(fallLesen(text({ speed: 30, ist: { rechts: 'Radstreifen' } })).cands[0].hand).toEqual({ speed: 30, ist: { rechts: 'Radstreifen' } })
    expect(() => fallLesen(text({ speed: 500 }))).toThrow()
    expect(() => fallLesen(text({ farbe: 'rot' }))).toThrow()
    // Länge der Haltestelle je Way-Seite (seit 13.11.2026 abends): 2–60 m
    expect(fallLesen(text({ haltestelleLaenge: { rechts: 18.5 } })).cands[0].hand).toEqual({ haltestelleLaenge: { rechts: 18.5 } })
    expect(() => fallLesen(text({ haltestelleLaenge: { rechts: 1 } }))).toThrow()
    expect(() => fallLesen(text({ haltestelleLaenge: { links: 80 } }))).toThrow()
    expect(() => fallLesen(text({ haltestelleLaenge: { mitte: 20 } }))).toThrow()
  })
})

// Abschnittsplanung E2 (seit 12.11.2026): Querschnitt von heute je Segment und Planung je Segment in der Fall-Datei
describe('Fall-Datei: Querschnitt je Segment und Planung je Segment', () => {
  const teile = [{ art: 'Trottoir', breite: 2 }, { art: 'Fahrspur', breite: 3.2, richtung: 'A' }, { art: 'Velostreifen', breite: NaN }]
  const querschnitt = { aWay: 'links', teile, fahrbahn: 6.4, seitenraum: NaN }
  const zweiCands = (sec: Record<string, unknown>, hand?: unknown) => {
    const c2 = { ...cand, id: -3, wayId: 5, ...(hand ? { hand } : {}) }
    const t = JSON.parse(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections: [{ ...defaultSection(), candIds: [1, -3], ...sec }] as never, cands: [cand, c2] as never, quellen: [] }))
    return JSON.stringify(t)
  }
  it('Rundlauf: hand.querschnitt und segmentPlanung bleiben erhalten', () => {
    const plan = { 1: { variante: 'Velostreifen 1,50 m beidseitig' }, [-3]: { aufteilung: { fahrbahn: 7, teile } } }
    const f = fallLesen(zweiCands({ segmentPlanung: plan }, { querschnitt }))
    expect(f.cands[1].hand?.querschnitt?.aWay).toBe('links')
    expect(f.cands[1].hand?.querschnitt?.teile.map(t => t.art)).toEqual(['Trottoir', 'Fahrspur', 'Velostreifen'])
    expect(f.cands[1].hand?.querschnitt?.seitenraum).toBeNaN()
    expect(f.sections[0].segmentPlanung?.[1]).toEqual({ variante: 'Velostreifen 1,50 m beidseitig' })
    expect(f.sections[0].segmentPlanung?.[-3].aufteilung?.teile[1]).toEqual({ art: 'Fahrspur', breite: 3.2, richtung: 'A' })
    const g = fallLesen(fallText(f))
    expect(g.cands[1].hand).toEqual(f.cands[1].hand)
    expect(g.sections[0].segmentPlanung).toEqual(f.sections[0].segmentPlanung)
  })
  it('alte Dateien ohne die neuen Felder bleiben gültig', () => {
    const f = fallLesen(zweiCands({}))
    expect(f.sections[0].segmentPlanung).toBeUndefined()
  })
  it.each([
    ['falsche Way-Seite', { ...querschnitt, aWay: 'A' }],
    ['unbekannte Art', { ...querschnitt, teile: [{ art: 'Laterne', breite: 1 }] }],
    ['101 Teile', { ...querschnitt, teile: Array.from({ length: 101 }, () => ({ art: 'Fahrspur', breite: 3 })) }],
    ['negative Breite', { ...querschnitt, teile: [{ art: 'Fahrspur', breite: -1 }] }],
    ['negative Fahrbahn', { ...querschnitt, fahrbahn: -2 }],
    ['Fahrbahn als Text', { ...querschnitt, fahrbahn: '6' }],
  ])('hand.querschnitt mit %s wird abgewiesen', (_n, q) => {
    expect(() => fallLesen(zweiCands({}, { querschnitt: q }))).toThrow(/Werte von Hand/)
  })
  it.each([
    ['Variante zu lang', { 1: { variante: 'x'.repeat(301) } }],
    ['Variante als Zahl', { 1: { variante: 5 } }],
    ['unbekannte Art', { 1: { aufteilung: { fahrbahn: 7, teile: [{ art: 'Laterne', breite: 1 }] } } }],
    ['101 Teile', { 1: { aufteilung: { fahrbahn: 7, teile: Array.from({ length: 101 }, () => ({ art: 'Fahrspur', breite: 3 })) } } }],
    ['unbekanntes Feld', { 1: { farbe: 'rot' } }],
    ['Schlüssel ohne Zahl', { abc: { variante: 'x' } }],
    ['Liste statt Objekt', [{ variante: 'x' }]],
  ])('segmentPlanung mit %s wird abgewiesen', (_n, plan) => {
    expect(() => fallLesen(zweiCands({ segmentPlanung: plan }))).toThrow(/segmentPlanung/)
  })
  it('Einträge zu Segmenten ausserhalb des Abschnitts oder der Datei werden verworfen', () => {
    const f = fallLesen(zweiCands({ segmentPlanung: { 1: { variante: 'a' }, 99: { variante: 'fremd' } } }))
    expect(f.sections[0].segmentPlanung).toEqual({ 1: { variante: 'a' } })
    const g = fallLesen(zweiCands({ candIds: [1], segmentPlanung: { [-3]: { variante: 'anderer Abschnitt' } } }))
    expect(g.sections[0].segmentPlanung).toBeUndefined()
  })
})
