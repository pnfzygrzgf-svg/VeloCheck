import { describe, it, expect } from 'vitest'
import {
  busBand, candToSection, candsToSections, defaultSection, dtvAssumed, dtvEff, mergeSegs,
  oevAngebotAuto, sollVon, trenngrundVon, DTV_ANGENOMMEN, type Seg,
} from './strecke'
import type { Cand } from './VeloMap'

const M_LAT = 1 / 111320
const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
// x wächst nach WESTEN (seit 12.11.2026): Strecken laufen von Osten nach Westen (vorStrecke), mit x
// als Station ab dem Ostende bleiben Reihenfolge und Laufrichtung der Tests wie vor der Regel.
const pt = (xM: number, yM: number) => ({ lat: 47 + yM * M_LAT, lon: 7.4 - xM * M_LON })
// Kandidat entlang der x-Achse von x0 bis x1 (Länge = x1 − x0), nach Westen gezeichnet.
const cand = (id: number, x0: number, x1: number, extra: Partial<Cand> = {}): Cand =>
  ({ id, wayId: id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [pt(x0, 0), pt(x1, 0)], selected: true, ...extra })

describe('DTV-Annahme «≤ 2000» (nur Bern, nur nach erfolgreicher Abfrage)', () => {
  it('von Hand angelegter Abschnitt: KEINE Annahme — es wurde nie nachgesehen', () => {
    const s = { ...defaultSection(), speed: 30, ist: 'Mischverkehr' as const }
    expect(dtvAssumed(s, 'bern')).toBe(false)
    expect(dtvEff(s, 'bern')).toBeNaN()
  })
  it('Abschnitt aus einem geprüften Segment ohne Eintrag: Annahme gilt', () => {
    const s = candToSection(cand(1, 0, 100, { speed: 30, bern: { dtvGeprueft: true } }))
    expect(dtvAssumed(s, 'bern')).toBe(true)
    expect(dtvEff(s, 'bern')).toBe(DTV_ANGENOMMEN)
  })
  it('Segment VOR der Anreicherung übernommen (kein Prüfvermerk): keine Annahme', () =>
    expect(dtvAssumed(candToSection(cand(1, 0, 100, { speed: 30 })), 'bern')).toBe(false))
  it('Abfrage gescheitert (Werte da, aber kein Prüfvermerk): keine Annahme', () =>
    expect(dtvAssumed(candToSection(cand(1, 0, 100, { bern: { speed: 30 } })), 'bern')).toBe(false))
  it('andere Städte: nie', () => {
    const s = candToSection(cand(1, 0, 100, { speed: 30, bern: { dtvGeprueft: true } }))
    expect(dtvAssumed(s, 'zurich')).toBe(false)
  })
  it('ohne Tempo keine Annahme; ein amtlicher DTV geht vor', () => {
    expect(dtvAssumed(candToSection(cand(1, 0, 100, { bern: { dtvGeprueft: true } })), 'bern')).toBe(false)
    const s = candToSection(cand(1, 0, 100, { speed: 30, bern: { dtv: 8000, dtvGeprueft: true } }))
    expect(dtvAssumed(s, 'bern')).toBe(false)
    expect(dtvEff(s, 'bern')).toBe(8000)
  })
  it('zusammengefasster Abschnitt: geprüft nur, wenn JEDES Segment geprüft ist', () => {
    const [a] = candsToSections([
      cand(1, 0, 100, { speed: 30, bern: { dtvGeprueft: true } }),
      cand(2, 100, 180, { speed: 30 }),
    ], 'bern')
    expect(a.candIds).toEqual([1, 2])
    expect(a.dtvGeprueft).toBe(false)
    expect(dtvAssumed(a, 'bern')).toBe(false)
  })
})

describe('Zusammenfassen — zusammen bleibt, was gleich bewertet wird', () => {
  const bern = (dtv: number | undefined, routentyp?: 'Velohauptroute' | 'Veloroute') =>
    ({ speed: 30, dtvGeprueft: true, ...(dtv != null ? { dtv } : {}), ...(routentyp ? { routentyp } : {}) })

  it('gleiche Form, gleiches Tempo, gleiches Soll → ein Abschnitt', () => {
    const r = candsToSections([cand(1, 0, 100, { bern: bern(3000) }), cand(2, 100, 220, { bern: bern(4000) })], 'bern')
    expect(r).toHaveLength(1)
    expect(r[0].candIds).toEqual([1, 2])
  })
  it('DTV-Sprung über eine Soll-Grenze (4 000 → 12 000) trennt', () => {
    const r = candsToSections([cand(1, 0, 300, { bern: bern(4000) }), cand(2, 300, 400, { bern: bern(12000) })], 'bern')
    expect(r).toHaveLength(2)
    expect(r.map(s => s.dtv)).toEqual([4000, 12000])   // vorher: ein Abschnitt mit DTV 4 000
  })
  it('Wechsel des Routentyps trennt', () => {
    const r = candsToSections([
      cand(1, 0, 200, { bern: bern(3000, 'Veloroute') }),
      cand(2, 200, 320, { bern: bern(3000, 'Velohauptroute') }),
    ], 'bern')
    expect(r.map(s => s.routentyp)).toEqual(['Veloroute', 'Velohauptroute'])
  })
  it('unbestimmte Werte trennen NICHT; der fehlende DTV kommt vom Nachbarsegment', () => {
    // Zürich: DTV nur an der Zählstelle (kurzes Segment), das lange Segment hat keinen.
    const r = candsToSections([
      cand(1, 0, 300, { speed: 50, bern: { routentyp: 'Veloroute' } }),
      cand(2, 300, 380, { speed: 50, bern: { routentyp: 'Veloroute', dtv: 9000 } }),
    ], 'zurich')
    expect(r).toHaveLength(1)
    expect(r[0].dtv).toBe(9000)
    expect(r[0].quelle.dtv).toBe('amtlich')
  })
  it('Stummel (< 25 m) geht im Nachbarn auf, auch bei anderer Form', () => {
    const r = candsToSections([
      cand(1, 0, 200, { bern: bern(3000) }),
      cand(2, 200, 215, { ist: 'Radstreifen', bern: bern(3000) }),
      cand(3, 215, 400, { bern: bern(3000) }),
    ], 'bern')
    expect(r).toHaveLength(1)
    expect(r[0].ist).toBe('Mischverkehr')
  })
  it('Breite: die schmalste Stelle gleicher Form gilt, nicht die des längsten Segments', () => {
    const r = candsToSections([
      cand(1, 0, 300, { ist: 'Radstreifen', breite: 1.8, bern: bern(3000) }),
      cand(2, 300, 400, { ist: 'Radstreifen', breite: 1.5, bern: bern(3000) }),
    ], 'bern')
    expect(r).toHaveLength(1)
    expect(r[0].breite).toBe(1.5)
  })
  it('Umweltspur rechnet ohne Soll → DTV-Sprung trennt nicht', () => {
    const r = candsToSections([
      cand(1, 0, 200, { ist: 'Umweltspur', bern: bern(4000) }),
      cand(2, 200, 350, { ist: 'Umweltspur', bern: bern(12000) }),
    ], 'bern')
    expect(r).toHaveLength(1)
  })
  it('abgewählte Segmente bleiben draussen; die Reihenfolge folgt der Strasse', () => {
    const r = candsToSections([
      cand(3, 400, 500, { ist: 'Radstreifen' }), cand(1, 0, 200), cand(2, 200, 400, { selected: false }),
      cand(4, 500, 650, { ist: 'Radweg abgesetzt' }),
    ], 'bern')
    expect(r.map(s => s.candIds)).toEqual([[1], [3], [4]])
  })
  it('mergeSegs ohne Segmente → leer', () => expect(mergeSegs([] as Seg[], 'bern')).toEqual([]))
})

describe('sollVon', () => {
  it('Basel: ohne Strassentyp unbestimmt, mit Strassentyp auch ohne DTV bestimmt', () => {
    const s = { ...defaultSection(), speed: 30, ist: 'Mischverkehr' as const, routentyp: 'Veloroute' as const }
    expect(sollVon(s, 'basel')).toBeUndefined()
    // VRC-01: Tempo 30 auf nicht verkehrsorientierter Strasse braucht das Regime (zeitweise wäre durch Tab. 3 nicht abgedeckt)
    expect(sollVon({ ...s, strassentyp: 'siedlungsorientiert' }, 'basel')).toBeUndefined()
    expect(sollVon({ ...s, strassentyp: 'siedlungsorientiert', tempoRegime: 'dauerhaft' }, 'basel')).toBe('Mischverkehr')
  })
  it('Zürich: ohne Routentyp unbestimmt (das Soll hängt dort an ihm)', () => {
    const s = { ...defaultSection(), speed: 30, dtv: 3000, ist: 'Mischverkehr' as const }
    expect(sollVon(s, 'zurich')).toBeUndefined()
    expect(sollVon(s, 'bern')).toBe('Radstreifen')
  })
})

describe('ÖV-Angebot aus der Erkennung', () => {
  it('Frequenzbänder: 4/h = 15 Min, 12/h = 5 Min', () => {
    expect(busBand(4)).toBe('bus_ab15')
    expect(busBand(5)).toBe('bus_5_15')
    expect(busBand(12)).toBe('bus_5_15')
    expect(busBand(13)).toBe('bus_unter5')
  })
  it('Tram geht vor; Bus nur mit Takt; 0 Fahrten/h ist kein Angebot', () => {
    expect(oevAngebotAuto({ oevHalt: true, oevTram: true, oevBus: true, busPerH: 20 })).toBe('tram')
    expect(oevAngebotAuto({ oevHalt: true, oevTram: false, oevBus: true, busPerH: 8 })).toBe('bus_5_15')
    expect(oevAngebotAuto({ oevHalt: true, oevTram: false, oevBus: true })).toBeUndefined()
    expect(oevAngebotAuto({ oevHalt: true, oevTram: false, oevBus: true, busPerH: 0 })).toBeUndefined()
    expect(oevAngebotAuto({ oevHalt: false, oevTram: true, oevBus: false })).toBeUndefined()
  })
})

describe('candToSection — Herkunft je Feld', () => {
  it('amtlich vor OSM; Markierung stellt Form und Breite', () => {
    const s = candToSection(cand(7, 0, 120, { speed: 50, breite: 1.2,
      bern: { speed: 30, routentyp: 'Veloroute', radstreifen: { breite: 1.6 } } }))
    expect([s.speed, s.quelle.speed]).toEqual([30, 'amtlich'])
    expect([s.ist, s.quelle.ist]).toEqual(['Radstreifen', 'markierung'])
    expect([s.breite, s.quelle.breite]).toEqual([1.6, 'markierung'])
    expect(s.candIds).toEqual([7])
  })
  it('ohne Werte bleiben die Felder leer (keine erfundenen Defaults)', () => {
    const s = candToSection(cand(1, 0, 100))
    expect(s.speed).toBeNaN()
    expect(s.dtv).toBeNaN()
    expect(s.routentyp).toBe('')
  })
})

describe('Zusammenfassen — ein von Hand gesetzter Schnitt bleibt eine Grenze', () => {
  const teil = (id: number, x0: number, x1: number, nr: number, extra: Partial<Cand> = {}): Cand =>
    cand(id, x0, x1, { wayId: 500, teil: { nr, anzahl: 2, startM: x0 }, ...extra })
  const bern = { speed: 30, dtv: 3000, dtvGeprueft: true }

  it('zwei gleich bewertete Teile desselben Ways → zwei Abschnitte, mit Teil im Label', () => {
    const r = candsToSections([teil(-1, 0, 200, 1, { bern }), teil(-2, 200, 441, 2, { bern })], 'bern')
    expect(r.map(s => s.candIds)).toEqual([[-1], [-2]])
    expect(r[0].label).toBe('Teststrasse · 200 m · OSM way 500 · Teil 1/2')
  })
  it('ein kurzes Teil (< 25 m) ist kein Stummel und geht nicht im Nachbarteil auf', () => {
    const r = candsToSections([teil(-1, 0, 10, 1, { bern }), teil(-2, 10, 300, 2, { bern })], 'bern')
    expect(r).toHaveLength(2)
  })
  it('ein Teil darf mit dem gleich bewerteten Nachbar-Way zusammengehen', () => {
    const r = candsToSections([
      cand(9, -150, 0, { bern }), teil(-1, 0, 200, 1, { bern }), teil(-2, 200, 441, 2, { bern }),
    ], 'bern')
    expect(r.map(s => s.candIds)).toEqual([[9, -1], [-2]])
  })
})

import { ausrichtung, seiteA, seiteB, tauscheSeiten } from './strecke'
describe('candToSection — Seiten (Fahrtrichtungen)', () => {
  // Way nach Westen (x wächst nach Westen): rechts = Seite in Way-Richtung (Norden), links = Gegenrichtung.
  const einseitig = (extra: Partial<Cand> = {}) => cand(1, 0, 100, {
    ist: 'Radstreifen', seiten: { rechts: 'Radstreifen', links: 'Mischverkehr' }, breiteSeiten: { rechts: 1.5 }, ...extra })

  it('einseitiger Radstreifen: Seite A Radstreifen, Seite B Mischverkehr', () => {
    const s = candToSection(einseitig())
    expect([s.ist, s.breite, s.quelle.ist, s.quelle.breite]).toEqual(['Radstreifen', 1.5, 'osm', 'osm'])
    expect(s.gegen?.ist).toBe('Mischverkehr')
    expect(s.gegen?.breite).toBeNaN()
    expect(s.richtung).toBe('beide')
    expect(s.peilungA).toBeCloseTo(270, 0)
    expect(s.candsGegenA).toEqual([])
  })
  it('Way gegen die Strecke: Seiten vertauscht, Fahrtrichtung gedreht', () => {
    const s = candToSection(einseitig(), false)
    expect([s.ist, s.gegen?.ist]).toEqual(['Mischverkehr', 'Radstreifen'])
    expect(s.peilungA).toBeCloseTo(90, 0)
    expect(s.candsGegenA).toEqual([1])
  })
  it('beidseits gleich → keine Gegenseite («gleich wie Seite A»)', () =>
    expect(candToSection(cand(1, 0, 100, { seiten: { rechts: 'Radstreifen', links: 'Radstreifen' } })).gegen).toBeUndefined())
  it('Einbahn gegen die Way-Richtung: nur Seite A, und A ist die Fahrtrichtung', () => {
    const s = candToSection(cand(1, 0, 100, { einbahn: 'rueck', seiten: { rechts: 'Mischverkehr', links: 'Radstreifen' } }), true)
    expect([s.richtung, s.quelle.richtung, s.ist]).toEqual(['eine', 'osm', 'Radstreifen'])
    expect(s.peilungA).toBeCloseTo(90, 0)
    expect(s.osmVeloGegenverkehr).toBeUndefined()
  })
  it('Einbahn mit Velogegenverkehr → Hinweis, aber weiterhin nur Seite A', () => {
    const s = candToSection(cand(1, 0, 100, { einbahn: 'vor', veloGegenverkehr: true }))
    expect([s.richtung, s.osmVeloGegenverkehr]).toEqual(['eine', true])
  })
  it('Markierung nur rechts: A Radstreifen aus der Markierung, ein OSM-Radstreifen links wird Mischverkehr', () => {
    const s = candToSection(cand(1, 0, 100, { seiten: { rechts: 'Radstreifen', links: 'Radstreifen' },
      bern: { radstreifen: { breite: 1.6, rechts: { breite: 1.6 } } } }))
    expect([s.ist, s.breite, s.quelle.ist]).toEqual(['Radstreifen', 1.6, 'markierung'])
    expect([s.gegen?.ist, s.gegen?.quelle.ist]).toEqual(['Mischverkehr', 'markierung'])
  })
  it('Markierung nur rechts: ein OSM-Radweg links bleibt', () => {
    const s = candToSection(cand(1, 0, 100, {
      seiten: { rechts: 'Mischverkehr', links: 'Radweg strassenbegleitend / Geschützter Radstreifen' },
      bern: { radstreifen: { rechts: {} } } }))
    expect(s.ist).toBe('Radstreifen')
    expect(s.gegen?.ist).toBe('Radweg strassenbegleitend / Geschützter Radstreifen')
  })
  it('Markierung ohne erkannte Seite: gilt für beide Seiten', () => {
    const s = candToSection(cand(1, 0, 100, { seiten: { rechts: 'Mischverkehr', links: 'Mischverkehr' },
      bern: { radstreifen: { breite: 1.4 } } }))
    expect([s.ist, s.breite]).toEqual(['Radstreifen', 1.4])
    expect(s.gegen).toBeUndefined()
  })
  it('Velostrasse (Geoportal) gilt für beide Seiten; die Breite kommt nicht aus der Markierung', () => {
    const s = candToSection(cand(1, 0, 100, { breite: 5, seiten: { rechts: 'Radstreifen', links: 'Mischverkehr' },
      bern: { velostrasse: true, radstreifen: { breite: 1.5 } } }))
    expect([s.ist, s.breite, s.quelle.breite]).toEqual(['Velostrasse', 5, 'osm'])
    expect(s.gegen).toBeUndefined()
  })
})

describe('tauscheSeiten', () => {
  it('B wird A samt Herkunft; Fahrtrichtung und Karten-Pfeil drehen', () => {
    const s = { ...candToSection(cand(1, 0, 100, { ist: 'Radstreifen',
      seiten: { rechts: 'Radstreifen', links: 'Mischverkehr' }, breiteSeiten: { rechts: 1.5 } })), parkenRechts: 'ja' as const }
    const t = tauscheSeiten(s)
    expect([t.ist, t.quelle.ist, t.parkenRechts]).toEqual(['Mischverkehr', 'osm', 'egal'])
    expect(t.breite).toBeNaN()
    expect(t.quelle.breite).toBeUndefined()
    expect([t.gegen?.ist, t.gegen?.breite, t.gegen?.parkenRechts, t.gegen?.quelle.breite]).toEqual(['Radstreifen', 1.5, 'ja', 'osm'])
    expect(t.peilungA).toBeCloseTo(90, 0)
    expect(t.candsGegenA).toEqual([1])
    expect(tauscheSeiten(t).ist).toBe('Radstreifen')
  })
  it('gleiche Seiten: nur die Fahrtrichtung dreht', () => {
    const s = { ...defaultSection(), ist: 'Mischverkehr' as const, peilungA: 10 }
    const t = tauscheSeiten(s)
    expect(seiteA(t)).toEqual(seiteA(s))
    expect(t.gegen).toBeUndefined()
    expect(t.peilungA).toBe(190)
  })
})

describe('ausrichtung — Laufrichtung der geordneten Segmente', () => {
  const g = (x0: number, x1: number) => [pt(x0, 0), pt(x1, 0)]
  it('ein umgekehrt erfasster Way in der Kette wird erkannt', () =>
    expect(ausrichtung([g(0, 100), g(200, 100), g(200, 300)])).toEqual([true, false, true]))
  it('das erste Segment richtet sich nach dem zweiten', () =>
    expect(ausrichtung([g(100, 0), g(100, 200)])).toEqual([false, true]))
  it('ein einzelnes Segment läuft mit', () => expect(ausrichtung([g(0, 50)])).toEqual([true]))
})

describe('Zusammenfassen — Seiten', () => {
  const bern = { speed: 30, dtv: 3000, dtvGeprueft: true }
  // (Namen aus der Zeit vor dem 12.11.2026: «nachOsten» = in Richtung der Strecke, x wächst heute nach Westen)
  const nachOsten = { seiten: { rechts: 'Radstreifen', links: 'Mischverkehr' }, bern }
  // Gleiche Strassenseite (Norden), aber der Way ist gegen die Strecke (nach Osten) gezeichnet: dort ist es «links».
  const nachWesten = (id: number, x0: number, x1: number) =>
    ({ ...cand(id, x0, x1, { seiten: { rechts: 'Mischverkehr', links: 'Radstreifen' }, bern }), geom: [pt(x1, 0), pt(x0, 0)] })

  it('gegenläufig gezeichnete Ways mit Radstreifen auf derselben Strassenseite → ein Abschnitt', () => {
    const r = candsToSections([cand(1, 0, 200, nachOsten), nachWesten(2, 200, 400)], 'bern')
    expect(r).toHaveLength(1)
    expect([r[0].ist, r[0].gegen?.ist]).toEqual(['Radstreifen', 'Mischverkehr'])
    expect(r[0].candsGegenA).toEqual([2])
    expect(r[0].peilungA).toBeCloseTo(270, 0)
  })
  it('andere Form auf Seite B trennt', () => {
    const r = candsToSections([cand(1, 0, 200, nachOsten),
      cand(2, 200, 400, { seiten: { rechts: 'Radstreifen', links: 'Radstreifen' }, bern })], 'bern')
    expect(r.map(s => s.gegen?.ist)).toEqual(['Mischverkehr', undefined])
  })
  it('Einbahn und Zweirichtungsverkehr trennen', () => {
    const r = candsToSections([cand(1, 0, 200, { bern }), cand(2, 200, 400, { bern, einbahn: 'vor' })], 'bern')
    expect(r.map(s => s.richtung)).toEqual(['beide', 'eine'])
  })
  it('Einbahnen in entgegengesetzter Richtung trennen', () => {
    const r = candsToSections([cand(1, 0, 200, { bern, einbahn: 'vor' }), cand(2, 200, 400, { bern, einbahn: 'rueck' })], 'bern')
    expect(r).toHaveLength(2)
    expect(r.map(s => Math.round(s.peilungA!))).toEqual([270, 90])
  })
  it('Breite auf Seite B: die schmalste Stelle gleicher Form', () => {
    const beidseits = (b: number) => ({ seiten: { rechts: 'Radstreifen', links: 'Radstreifen' },
      breiteSeiten: { rechts: 1.8, links: b }, bern })
    const r = candsToSections([cand(1, 0, 200, beidseits(1.6)), cand(2, 200, 400, beidseits(1.3))], 'bern')
    expect(r).toHaveLength(1)
    expect([r[0].breite, r[0].gegen?.breite]).toEqual([1.8, 1.3])
  })
})

import { luftbildHinweis, luftbildUebernehmen } from './strecke'
describe('Luftbild-Hinweis je Seite', () => {
  const lb = (rechts: number, links: number) => ({ bern: { luftbild: { rechts, links } } })

  it('candToSection ordnet die Way-Seiten Seite A und B zu, auch bei umgekehrtem Way', () => {
    expect(candToSection(cand(1, 0, 100, lb(0.9, 0))).luftbild).toEqual({ a: 0.9, b: 0 })
    expect(candToSection(cand(1, 0, 100, lb(0.9, 0)), false).luftbild).toEqual({ a: 0, b: 0.9 })
  })
  it('Hinweis nur für offene oder Mischverkehr-Seiten ab der Schwelle', () => {
    const s = candToSection(cand(1, 0, 100, { ist: 'Mischverkehr', ...lb(0.8, 0.2) }))
    expect(luftbildHinweis(s, 0.3)).toEqual({ a: true, b: false })
    expect(luftbildHinweis({ ...s, ist: 'Umweltspur' }, 0.3).a).toBe(false)
    expect(luftbildHinweis({ ...s, richtung: 'eine', luftbild: { a: 0, b: 0.9 } }, 0.3).b).toBe(false)
  })
  it('Übernehmen auf einer von zwei gleichen Seiten macht die Seiten verschieden', () => {
    const s = candToSection(cand(1, 0, 100, { ist: 'Mischverkehr', ...lb(0.8, 0) }))
    const t = luftbildUebernehmen(s, { a: true, b: false })
    expect([t.ist, t.quelle.ist, t.gegen?.ist]).toEqual(['Radstreifen', 'luftbild', 'Mischverkehr'])
    expect(t.breite).toBeNaN()
  })
  it('Übernehmen nur auf Seite B: A bleibt, B wird Radstreifen', () => {
    const s = candToSection(cand(1, 0, 100, { ist: 'Mischverkehr', ...lb(0, 0.8) }))
    const t = luftbildUebernehmen(s, { a: false, b: true })
    expect([t.ist, t.gegen?.ist, t.gegen?.quelle.ist]).toEqual(['Mischverkehr', 'Radstreifen', 'luftbild'])
  })
  it('Übernehmen auf beiden gleichen Seiten: Seiten bleiben gleich', () => {
    const s = candToSection(cand(1, 0, 100, { ist: 'Mischverkehr', ...lb(0.8, 0.7) }))
    const t = luftbildUebernehmen(s, { a: true, b: true })
    expect([t.ist, t.gegen]).toEqual(['Radstreifen', undefined])
  })
  it('Seiten tauschen tauscht auch den Luftbild-Anteil', () =>
    expect(tauscheSeiten(candToSection(cand(1, 0, 100, lb(0.9, 0.1)))).luftbild).toEqual({ a: 0.1, b: 0.9 }))
  it('Zusammenfassen gewichtet den Anteil nach Länge', () => {
    const bern = { speed: 30, dtv: 3000, dtvGeprueft: true }
    const [r] = candsToSections([
      cand(1, 0, 300, { bern: { ...bern, luftbild: { rechts: 1, links: 0 } } }),
      cand(2, 300, 400, { bern: { ...bern, luftbild: { rechts: 0, links: 0 } } }),
    ], 'bern')
    expect(r.luftbild!.a).toBeCloseTo(0.75, 5)
    expect(r.luftbild!.b).toBe(0)
  })
})

import { setzeGemesseneBreite } from './strecke'
describe('Breite am Luftbild gemessen', () => {
  it('Seite A: Wert und Herkunft «gemessen»', () => {
    const s = { ...defaultSection(), ist: 'Radstreifen' as const, breite: 1.8, quelle: { breite: 'osm' as const } }
    const t = setzeGemesseneBreite(s, 'A', 1.62)
    expect([t.breite, t.quelle.breite]).toEqual([1.62, 'gemessen'])
    expect(t.gegen).toBeUndefined()
  })
  it('Seite B: nur die Gegenseite ändert sich', () => {
    const s = { ...defaultSection(), ist: 'Radstreifen' as const, breite: 1.8 }
    const t = setzeGemesseneBreite({ ...s, gegen: { ...seiteA(s), quelle: {} } }, 'B', 1.41)
    expect([t.breite, t.gegen?.breite, t.gegen?.quelle.breite]).toEqual([1.8, 1.41, 'gemessen'])
  })
})

describe('Parkierung je Seite aus amtlichen Parkfeldern', () => {
  const pk = (rechts: number, links: number) => ({ bern: { parken: { rechts, links } } })
  it('nur rechts: Seite A «ja», Seite B ungeprüft, Seiten werden verschieden', () => {
    const s = candToSection(cand(1, 0, 100, pk(0.8, 0)))
    expect([s.parkenRechts, s.quelle.parkenRechts]).toEqual(['ja', 'amtlich'])
    expect([s.gegen?.parkenRechts, s.gegen?.quelle.parkenRechts]).toEqual(['egal', undefined])
  })
  it('beidseits: beide «ja», keine Gegenseite', () => {
    const s = candToSection(cand(1, 0, 100, pk(0.5, 0.6)))
    expect(s.parkenRechts).toBe('ja')
    expect(s.gegen).toBeUndefined()
  })
  it('ohne Quelle bleibt «egal»', () => expect(candToSection(cand(1, 0, 100)).parkenRechts).toBe('egal'))
  it('Way gegen die Strecke: die Seiten tauschen auch bei der Parkierung', () =>
    expect(candToSection(cand(1, 0, 100, pk(0.8, 0)), false).parkenRechts).toBe('egal'))
  it('Zusammenfassen gewichtet nach Länge', () => {
    const bern = { speed: 30, dtv: 3000, dtvGeprueft: true }
    const [r] = candsToSections([
      cand(1, 0, 300, { bern: { ...bern, parken: { rechts: 0.2, links: 0 } } }),
      cand(2, 300, 400, { bern: { ...bern, parken: { rechts: 0.6, links: 0 } } }),
    ], 'bern')
    // (300 · 0,2 + 100 · 0,6) / 400 = 0,3 → ja
    expect(r.parkAnteil!.a).toBeCloseTo(0.3, 6)
    expect(r.parkenRechts).toBe('ja')
    expect(r.gegen?.parkenRechts).toBe('egal')
    expect(r.gegen?.quelle.parkenRechts).toBeUndefined()
  })
})

import { velostrasseGleich, velostrasseBreiteAusFahrbahn, gegenVon as gegenVon2, defaultSection as leer } from './strecke'
describe('Velostrasse: eine Breite für beide Richtungen (Militärstrasse, 23.10.2026)', () => {
  const s = () => { const a = { ...leer(), ist: 'Velostrasse' as const, parkenRechts: 'ja' as const, breite: NaN, quelle: { fahrbahnbreite: 'av' as const } }
    return { ...a, gegen: { ...gegenVon2(a), parkenRechts: 'nein' as const } } }
  it('gemessen auf der Seite A gilt auch für B, und umgekehrt', () => {
    const a = setzeGemesseneBreite(s(), 'A', 4.3)
    expect(a.gegen?.breite).toBe(4.3); expect(a.gegen?.quelle.breite).toBe('gemessen')
    const b = setzeGemesseneBreite(s(), 'B', 4.1)
    expect(b.breite).toBe(4.1); expect(b.quelle.breite).toBe('gemessen')
  })
  it('von Hand: velostrasseGleich spiegelt die Breite der geänderten Seite', () => {
    const v = velostrasseGleich({ ...s(), breite: 5, quelle: { breite: 'manuell' } }, 'A')
    expect(v.gegen?.breite).toBe(5)
    const r = { ...leer(), ist: 'Radstreifen' as const, breite: 1.5 }
    expect(velostrasseGleich({ ...r, gegen: gegenVon2(r) }, 'A')).toEqual({ ...r, gegen: gegenVon2(r) })   // nur bei Velostrasse
  })
  it('aus der AV: Fahrbahn minus Parkierung je Seite mit Parkierung, nur wo unbekannt', () => {
    const v = velostrasseBreiteAusFahrbahn(s(), 6.2, 1.9)
    expect(v.breite).toBe(4.3); expect(v.gegen?.breite).toBe(4.3); expect(v.quelle.breite).toBe('av')
    expect(velostrasseBreiteAusFahrbahn({ ...s(), breite: 5 }, 6.2, 1.9).breite).toBe(5)       // eingetragen bleibt
    // zuletzt abgeleitet («AV»): folgt der neuen Fahrbahnbreite bzw. Parkierung; Herkunft «manuell», wenn die Fahrbahn von Hand ist
    const ab = { ...v, quelle: { ...v.quelle, fahrbahnbreite: 'av' as const } }
    expect(velostrasseBreiteAusFahrbahn(ab, 7.0, 1.9).breite).toBe(5.1)
    expect(velostrasseBreiteAusFahrbahn({ ...ab, gegen: { ...ab.gegen!, parkenRechts: 'ja' } }, 7.0, 1.9).breite).toBe(3.2)
    expect(velostrasseBreiteAusFahrbahn({ ...s(), quelle: { fahrbahnbreite: 'manuell' } }, 6.2, 1.9).quelle.breite).toBe('manuell')
    expect(velostrasseBreiteAusFahrbahn({ ...leer(), ist: 'Mischverkehr' }, 6.2, 1.9).breite).toBeNaN()
  })
})

describe('Trenngrund (seit 11.11.2026): warum ein neuer Abschnitt beginnt (trenngrundVon)', () => {
  const bern = (dtv: number, speed = 50) => ({ dtv, speed, dtvGeprueft: true })
  it('Tempo-Wechsel wird genannt', () => {
    const r = candsToSections([cand(1, 0, 100, { bern: bern(3000, 50) }), cand(2, 100, 220, { bern: bern(3000, 30) })], 'bern')
    expect(r).toHaveLength(2)
    expect(trenngrundVon(r[0], r[1], 'bern')).toBe('Tempo 50 → 30')
  })
  it('Wechsel der Ist-Führungsform', () => {
    const r = candsToSections([cand(1, 0, 100, { bern: bern(3000) }), cand(2, 100, 220, { ist: 'Radstreifen', bern: bern(3000) })], 'bern')
    expect(trenngrundVon(r[0], r[1], 'bern')).toBe('Führungsform Mischverkehr → Velostreifen')
  })
  it('Wechsel der Soll-Führungsform (DTV 4000 → 12000 bei Tempo 50)', () => {
    const r = candsToSections([cand(1, 0, 300, { bern: bern(4000) }), cand(2, 300, 400, { bern: bern(12000) })], 'bern')
    expect(r).toHaveLength(2)
    expect(trenngrundVon(r[0], r[1], 'bern')).toMatch(/^Soll-Führungsform .+ → .+$/)
  })
  it('Schnitt geht vor; von Hand angelegte Abschnitte haben keinen Grund', () => {
    const r = candsToSections([cand(1, 0, 100, { bern: bern(3000) }), cand(2, 100, 220, { bern: bern(3000, 30) })], 'bern')
    expect(trenngrundVon(r[0], r[1], 'bern', true)).toBe('Schnitt aus «Segment teilen»')
    expect(trenngrundVon(defaultSection(), r[1], 'bern')).toBeUndefined()
  })
})

describe('Werte von Hand je Segment (seit 11.11.2026)', () => {
  const bern = (dtv: number, speed = 50) => ({ dtv, speed, dtvGeprueft: true })
  it('Tempo von Hand gleicht zwei Segmente an: aus zwei Abschnitten wird einer', () => {
    const zwei = candsToSections([cand(1, 0, 100, { bern: bern(3000, 50) }), cand(2, 100, 220, { bern: bern(3000, 30) })], 'bern')
    expect(zwei).toHaveLength(2)
    const eins = candsToSections([cand(1, 0, 100, { bern: bern(3000, 50), hand: { speed: 30 } }), cand(2, 100, 220, { bern: bern(3000, 30) })], 'bern')
    expect(eins).toHaveLength(1)
    expect(eins[0].speed).toBe(30)
  })
  it('Handwerte gehen den Quellen vor, mit Herkunft «manuell»', () => {
    const s = candToSection(cand(1, 0, 100, { bern: { ...bern(3000), routentyp: 'Veloroute' }, hand: { dtv: 8000, routentyp: 'Velohauptroute' } }))
    expect([s.dtv, s.quelle.dtv, s.routentyp, s.quelle.routentyp]).toEqual([8000, 'manuell', 'Velohauptroute', 'manuell'])
  })
  it('Form von Hand je Way-Seite: Seite A folgt der Richtung der Strecke', () => {
    const c = cand(1, 0, 100, { hand: { ist: { rechts: 'Radstreifen' } } })
    const vor = candToSection(c, true), rueck = candToSection(c, false)
    expect([vor.ist, vor.quelle.ist]).toEqual(['Radstreifen', 'manuell'])
    expect(vor.gegen?.ist).toBe('Mischverkehr')
    expect(rueck.ist).toBe('Mischverkehr')
    expect(rueck.gegen?.ist).toBe('Radstreifen')
  })
})

describe('Werte von Hand je Segment: Spuren, Parkierung, Haltestelle (seit 12.11.2026)', () => {
  it('Parkierung von Hand ersetzt den Anteil der Parkfelder, Herkunft «manuell»', () => {
    const c = cand(1, 0, 100, { bern: { parken: { rechts: 0.8, links: 0.1 } }, hand: { parken: { rechts: false, links: true } } })
    const s = candToSection(c, true)   // Seite A = rechts
    expect([s.parkenRechts, s.parkAnteil]).toEqual(['egal', { a: 0, b: 1 }])
    expect([s.gegen?.parkenRechts, s.gegen?.quelle.parkenRechts]).toEqual(['ja', 'manuell'])
  })
  it('Spuren von Hand: je Richtung die Spuren mit Pfeil, die andere Richtung bleibt aus OSM', () => {
    const c = cand(1, 0, 100, { spuren: { vor: ['links', 'geradeaus-rechts'], rueck: ['keine'] }, hand: { spuren: { vor: ['geradeaus-rechts'] } } })
    expect(candToSection(c, true).spuren).toEqual({ a: ['geradeaus-rechts'], b: ['keine'] })
    expect(candToSection(cand(2, 0, 100, { hand: { spuren: { rueck: ['keine', 'rechts'] } } }), true).spuren).toEqual({ a: ['keine'], b: ['keine', 'rechts'] })
  })
  it('Haltestelle gestrichen bzw. gesetzt', () => {
    const mit = cand(1, 0, 100, { bern: { oevHalt: true, oevHaltName: 'Thunplatz', oevBus: true, busPerH: 10 }, hand: { haltestelle: false } })
    expect(candToSection(mit).oev?.oevHalt).toBe(false)
    expect(candToSection(mit).oevAngebot).toBe('keine')
    const ohne = cand(2, 0, 100, { hand: { haltestelle: true } })
    expect(candToSection(ohne).oev).toMatchObject({ oevHalt: true, oevHaltQuelle: 'von Hand' })
  })
})

describe('Haltestellentyp je Segment und Seite (seit 12.11.2026)', () => {
  it('Typ von Hand setzt die Haltestelle und geht an die Seite; beim Zusammenfassen bleibt er erhalten', () => {
    const c = cand(1, 0, 100, { hand: { haltestellentyp: { rechts: 'Busbucht', links: 'Kaphaltestelle' } } })
    const s = candToSection(c, true)   // Seite A = rechts
    expect([s.haltestellentyp, s.gegen?.haltestellentyp, s.oev?.oevHalt]).toEqual(['Busbucht', 'Kaphaltestelle', true])
    const r = candsToSections([cand(2, 0, 200, { speed: 30 }), cand(3, 200, 240, { speed: 30, hand: { haltestellentyp: { rechts: 'Fahrbahnhaltestelle Bus' } } })], 'bern')
    expect(r).toHaveLength(1)
    expect(r[0].haltestellentyp).toBe('Fahrbahnhaltestelle Bus')
  })
  // seit 13.11.2026 abends: «nein» je Seite (SegmentHand.ohneHaltestelle), die andere Seite behält die Haltestelle
  it('Haltestelle nur auf einer Seite: ohneHaltestelle links → Seite B ohne, Seite A behält sie, Segment hat die Haltestelle', () => {
    const c = cand(1, 0, 100, { hand: { haltestellentyp: { rechts: 'Busbucht' }, ohneHaltestelle: { links: true } } })
    const s = candToSection(c, true)   // Seite A = rechts
    expect([s.haltestellentyp, s.ohneHaltestelle, s.oev?.oevHalt]).toEqual(['Busbucht', false, true])
    expect([s.gegen?.haltestellentyp, s.gegen?.ohneHaltestelle]).toEqual(['keine', true])
    const s2 = candToSection(cand(1, 0, 100, { hand: { haltestelle: true, ohneHaltestelle: { rechts: true } } }), true)
    expect([s2.ohneHaltestelle, s2.haltestellentyp, seiteB(s2).ohneHaltestelle]).toEqual([true, 'keine', false])
  })
})

// Seit 12.11.2026 (Abschnittsplanung E2): beim Umkehren einer Teil-Liste tauscht auch die Fahrtrichtung der Teile
import { querschnittInRichtungA, teileUmkehren } from './strecke'
import type { Teil } from './aufteilung'
describe('tauscheSeiten und Teil-Listen: Fahrtrichtung der Teile', () => {
  const teile: Teil[] = [{ art: 'Trottoir', breite: 2 }, { art: 'Fahrspur', breite: 3, richtung: 'B' },
    { art: 'Velostreifen', breite: 1.5, richtung: 'A' }, { art: 'Gemeinsam', breite: 4, richtung: 'beide' }]
  it('teileUmkehren kehrt die Reihenfolge um und tauscht A ↔ B, «beide» und ohne Richtung bleiben', () => {
    expect(teileUmkehren(teile).map(t => [t.art, t.richtung])).toEqual([['Gemeinsam', 'beide'], ['Velostreifen', 'B'], ['Fahrspur', 'A'], ['Trottoir', undefined]])
    expect(teileUmkehren(teileUmkehren(teile))).toEqual(teile)
  })
  // seit 14.11.2026 ohne den Querschnitt von heute des Abschnitts (querschnittHeute entfällt; je Segment dreht ihn querschnittInRichtungA)
  it('Aufteilung und Planung je Segment werden mitgespiegelt', () => {
    const s = { ...defaultSection(), aufteilung: { fahrbahn: 7, teile },
      segmentPlanung: { 4: { variante: 'Velostreifen 1,50 m' }, [-2]: { aufteilung: { fahrbahn: 6, teile } } } }
    const t = tauscheSeiten(s)
    const ri = (xs?: Teil[]) => xs?.map(x => x.richtung)
    expect(ri(t.aufteilung?.teile)).toEqual(['beide', 'B', 'A', undefined])
    expect(ri(t.segmentPlanung?.[-2].aufteilung?.teile)).toEqual(['beide', 'B', 'A', undefined])
    expect(t.segmentPlanung?.[4]).toEqual({ variante: 'Velostreifen 1,50 m' })
    expect(tauscheSeiten(t).segmentPlanung).toEqual(s.segmentPlanung)
    expect(s.aufteilung.teile[1].richtung).toBe('B')   // Vorlage unverändert
  })
  it('querschnittInRichtungA dreht nur, wenn heute die andere Way-Seite Seite A ist', () => {
    const q = { aWay: 'rechts' as const, teile, fahrbahn: 7, seitenraum: 2 }
    expect(querschnittInRichtungA(q, 'rechts')).toBe(q)
    const r = querschnittInRichtungA(q, 'links')
    expect([r.aWay, r.teile[0].art, r.teile[1].richtung, r.fahrbahn]).toEqual(['links', 'Gemeinsam', 'B', 7])
  })
})

import { ordneSegmente, orderAlongAxis, vorStrecke } from './strecke'
describe('Streckenrichtung (seit 12.11.2026): von Osten nach Westen, bei Nord–Süd-Strassen von Norden nach Süden', () => {
  // Punkte direkt in Metern nach Osten (ost) und Norden (nord) — unabhängig vom gespiegelten pt() oben.
  const p = (ost: number, nord: number) => ({ lat: 47 + nord * M_LAT, lon: 7.4 + ost * M_LON })
  const way = (id: number, von: [number, number], bis: [number, number], extra: Partial<Cand> = {}): Cand =>
    ({ id, wayId: id, ist: 'Mischverkehr', len: Math.hypot(bis[0] - von[0], bis[1] - von[1]), name: 'Teststrasse',
      geom: [p(...von), p(...bis)], selected: true, ...extra })
  const ids = (cs: Cand[]) => ordneSegmente(cs).map(x => x.id)
  const permutationen = <T,>(xs: T[]): T[][] =>
    xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutationen([...xs.slice(0, i), ...xs.slice(i + 1)]).map(r => [x, ...r]))

  it('Ost–West-Strasse, drei Segmente in jeder Auswahlreihenfolge und Zeichenrichtung → Osten zuerst, Seite A nach Westen', () => {
    // Beispiel Marienstrasse Bern: 221267748 (Osten) → 10903865 → 1410354368 (Westen)
    const ost = way(221267748, [200, 0], [300, 5]), mitte = way(10903865, [200, 0], [100, 3]), west = way(1410354368, [0, 0], [100, 3])
    for (const reihe of permutationen([ost, mitte, west])) {
      const r = ordneSegmente(reihe)
      expect(r.map(x => x.id)).toEqual([221267748, 10903865, 1410354368])
      for (const x of r) expect(Math.abs(x.sec.peilungA! - 270)).toBeLessThan(5)
    }
    const [a] = candsToSections([west, ost, mitte], 'bern')
    expect(a.candIds).toEqual([221267748, 10903865, 1410354368])
    expect(a.peilungA!).toBeCloseTo(270, -1)
  })
  it('zwei Segmente: nach der Lage der Mittelpunkte', () => {
    expect(ids([way(1, [0, 0], [100, 0]), way(2, [100, 0], [200, 0])])).toEqual([2, 1])
    expect(ids([way(2, [100, 0], [200, 0]), way(1, [0, 0], [100, 0])])).toEqual([2, 1])
    const r = ordneSegmente([way(1, [0, 0], [100, 0]), way(2, [100, 0], [200, 0])])
    expect(r.map(x => x.aWay)).toEqual(['links', 'links'])   // beide nach Osten gezeichnet: Seite A = linke Way-Seite
    expect(r.map(x => Math.round(x.sec.peilungA!))).toEqual([270, 270])
  })
  it('Nord–Süd-Strasse → Norden zuerst, Seite A nach Süden', () => {
    const n = way(1, [0, 200], [5, 300]), m = way(2, [0, 200], [3, 100]), s = way(3, [3, 100], [0, 0])
    for (const reihe of permutationen([n, m, s])) expect(ids(reihe)).toEqual([1, 2, 3])
    const [a] = candsToSections([s, n, m], 'bern')
    expect(a.peilungA!).toBeCloseTo(180, -1)
    expect(ids([way(5, [0, 0], [0, 100]), way(6, [0, 100], [0, 200])])).toEqual([6, 5])
  })
  it('Einzelsegment: nach Osten bzw. Norden gezeichnet läuft es gegen die Strecke (gleich = false)', () => {
    const [o] = ordneSegmente([way(1, [0, 0], [100, 0])])
    expect([o.gleich, o.aWay, Math.round(o.sec.peilungA!)]).toEqual([false, 'links', 270])
    const [w] = ordneSegmente([way(1, [100, 0], [0, 0])])
    expect([w.gleich, w.aWay, Math.round(w.sec.peilungA!)]).toEqual([true, 'rechts', 270])
    const [n] = ordneSegmente([way(1, [0, 0], [0, 100])])
    expect([n.gleich, Math.round(n.sec.peilungA!)]).toEqual([false, 180])
    const [s] = ordneSegmente([way(1, [0, 100], [0, 0])])
    expect([s.gleich, Math.round(s.sec.peilungA!)]).toEqual([true, 180])
  })
  it('Grenze 45°: eher Ost–West zählt die Längen-, eher Nord–Süd die Breitenrichtung', () => {
    expect(vorStrecke(p(100, 0), p(0, 90))).toBe(true)    // Achse 42° von Ost–West: Osten zuerst
    expect(vorStrecke(p(0, 90), p(100, 0))).toBe(false)
    expect(vorStrecke(p(0, 100), p(90, 0))).toBe(true)    // Achse 48° von Ost–West: Norden zuerst
    expect(vorStrecke(p(90, 0), p(0, 100))).toBe(false)
  })
  it('orderAlongAxis kehrt die Achse um, wenn das erste Segment im Westen liegt', () => {
    const m = (ost: number) => ({ mid: p(ost, 0), ost })
    expect(orderAlongAxis([m(0), m(200), m(100), m(300)]).map(x => x.ost)).toEqual([300, 200, 100, 0])
  })
  it('eine Einbahn nach Osten: Seite A bleibt die Fahrtrichtung, die Strecke läuft trotzdem nach Westen', () => {
    const r = ordneSegmente([way(1, [0, 0], [100, 0], { einbahn: 'vor' }), way(2, [100, 0], [200, 0], { einbahn: 'vor' })])
    expect(r.map(x => x.id)).toEqual([2, 1])
    expect(r.map(x => [x.aWay, x.achsGleich, Math.round(x.sec.peilungA!)])).toEqual([['rechts', false, 90], ['rechts', false, 90]])
  })
})
