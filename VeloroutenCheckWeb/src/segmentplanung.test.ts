import { describe, it, expect } from 'vitest'
import { abdeckung, heuteJeSegment, minVon, segmentBerichtDaten, konzeptVon, planDatenVon, planungAllerSegmente, planungJeSegment, querschnittInRichtungA, segmentSection, spurenUebertragen,
  querschnittSummen, segmentQuerschnittAus, segmentBereiche, segmentAnStation,
  vorschlagMitAbdeckung, zusatzText, ohneAbbiegespuren, type Konzept, type SegmentEingabe, type SegmentHandMitQuerschnitt, type SegmentQuerschnitt } from './segmentplanung'
import { masseFuer } from './vorschlag'
import { BREITEN_BASEL, BREITEN_ZUERICH, type Stadt } from './fuehrungsform'
import { candToSection, type Section } from './strecke'
import { startAufteilung, type Aufteilung, type Teil } from './aufteilung'
import type { SegmentZeile } from './SegmentTabelle'
import type { Cand } from './VeloMap'
import { abwicklung, flaechenAbwickeln, fahrbahnraender, parkSeite } from './bestand'
import { segmentWerteAlle } from './segmentwerte'
import { zuLv95, zuWgs, type P } from './lv95'
import type { AvFlaeche } from './av'

const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
const pt = (xM: number) => ({ lat: 47, lon: 7.4 + xM * M_LON })
const cand = (id: number, x0: number, x1: number, extra: Partial<Cand> = {}): Cand =>
  ({ id, wayId: id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [pt(x0), pt(x1)], selected: true, ...extra })
const zeile = (c: Cand): SegmentZeile => ({ c, sec: candToSection(c, true), aWay: 'rechts' })
// Abschnitt mit Velostreifen 1,50 m beidseits, DTV, Tempo und Routentyp (amtlich), Fahrbahn 10 m (Median)
const abschnitt = (extra: Partial<Section> = {}): Section => {
  const s = candToSection(cand(1, 0, 200, { ist: 'Radstreifen', breite: 1.5 }), true)
  return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 10,
    quelle: { ...s.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' }, ...extra }
}
const HSI: NonNullable<Section['haltestelleninsel']> = { seite: 'a', insel: 2.5, aussen: 1.8, innen: 7, trottoir: 2, laenge: 30 }

describe('Werte eines Segments im Abschnitt (segmentSection)', () => {
  it('DTV, Tempo und Routentyp bleiben vom Abschnitt, auch wenn das Segment sie leer hat; Form und Breite vom Segment', () => {
    const z = zeile(cand(2, 200, 300))   // ohne Geodaten: DTV/Tempo NaN, Routentyp leer, Mischverkehr
    expect([z.sec.dtv, z.sec.speed, z.sec.routentyp]).toEqual([NaN, NaN, ''])
    const sec = abschnitt(), s = segmentSection(sec, z, undefined)
    expect([s.dtv, s.speed, s.routentyp, s.quelle.dtv, s.quelle.speed]).toEqual([3000, 30, 'Velohauptroute', 'amtlich', 'amtlich'])
    expect([s.ist, s.breite]).toEqual(['Mischverkehr', NaN])
    expect(s.gegen).toBeUndefined()   // beide Seiten Mischverkehr
    expect(s.id).toBe(sec.id)
  })
  it('Form am Abschnitt von Hand: gilt auch im Segment (ausser das Segment hat selbst eine Hand)', () => {
    const sec = abschnitt({ ist: 'Radstreifen', breite: 1.8 })
    sec.quelle = { ...sec.quelle, ist: 'manuell', breite: 'gemessen' }
    const s = segmentSection(sec, zeile(cand(2, 200, 300)), undefined)
    expect([s.ist, s.breite, s.quelle.ist, s.quelle.breite]).toEqual(['Radstreifen', 1.8, 'manuell', 'gemessen'])
    // Hand am Segment geht vor
    const h = segmentSection(sec, zeile(cand(3, 200, 300, { hand: { ist: { rechts: 'Mischverkehr' } } })), undefined)
    expect([h.ist, h.quelle.ist]).toEqual(['Mischverkehr', 'manuell'])
    expect(h.breite).toBeNaN()   // Breite des Abschnitts passt nicht zur Form des Segments
  })
  it('Haltestellentyp nur von Hand am Segment, sonst der des Abschnitts', () => {
    const sec = abschnitt({ haltestellentyp: 'Kaphaltestelle' })
    expect(segmentSection(sec, zeile(cand(2, 200, 300)), undefined).haltestellentyp).toBe('Kaphaltestelle')
    const z = zeile(cand(3, 200, 300, { hand: { haltestelle: true, haltestellentyp: { rechts: 'Inselhaltestelle' } } }))
    expect(segmentSection(sec, z, undefined).haltestellentyp).toBe('Inselhaltestelle')
  })
  it('Haltestelleninsel und Haltestellenbereich nur im Segment mit Haltestelle', () => {
    const sec = abschnitt({ haltestelleninsel: HSI, haltestellenbereich: true })
    const mit = segmentSection(sec, zeile(cand(2, 200, 300, { bern: { oevHalt: true } as Cand['bern'] })), undefined)
    expect([mit.haltestelleninsel, mit.haltestellenbereich]).toEqual([HSI, true])
    const ohne = segmentSection(sec, zeile(cand(3, 300, 400)), undefined)
    expect([ohne.haltestelleninsel, ohne.haltestellenbereich]).toEqual([undefined, undefined])
    // Haltestelle von Hand gestrichen
    const weg = segmentSection(sec, zeile(cand(4, 400, 500, { bern: { oevHalt: true } as Cand['bern'], hand: { haltestelle: false } })), undefined)
    expect(weg.haltestelleninsel).toBeUndefined()
  })
  it('Fahrbahn, Trottoir und Mittelinsel aus der AV des Segments; Insel des Abschnitts nicht in jedem Segment', () => {
    const sec = abschnitt({ trottoir: { a: 3, b: 3, gruenA: 1 }, mittelinsel: { breite: 2, laenge: 8, fahrbahn: 12, anzahl: 1 } })
    const s = segmentSection(sec, zeile(cand(2, 200, 300)), { fahrbahn: 7.4, trottoir: { a: 2, b: null }, insel: null })
    expect([s.fahrbahnbreite, s.quelle.fahrbahnbreite]).toEqual([7.4, 'av'])
    expect(s.trottoir).toEqual({ a: 2, b: NaN, gruenA: 1 })   // Grünstreifen vom Abschnitt (Einschränkung bis E8)
    expect(s.mittelinsel).toBeNull()
    // AV nicht geladen: Insel offen, Trottoir und Fahrbahn vom Abschnitt
    const n = segmentSection(sec, zeile(cand(3, 300, 400)), undefined)
    expect([n.mittelinsel, n.trottoir, n.fahrbahnbreite]).toEqual([undefined, sec.trottoir, 10])
    // Insel von Hand am Segment
    const h = segmentSection(sec, zeile(cand(4, 400, 500, { hand: { insel: { breite: 1.5, laenge: 6 } } })), { fahrbahn: 8, insel: null })
    expect(h.mittelinsel).toEqual({ breite: 1.5, laenge: 6, fahrbahn: 9.5, anzahl: 1 })
  })
  it('Markierung aus dem Luftbild nur, wenn die Stückzahl zu den Fahrbahnelementen des Segments passt', () => {
    const markierung = { breiten: [1.5, 3.5, 3.5, 1.5], querschnitte: 3, stuecke: [4, 4, 4] }
    const sec = abschnitt({ markierung })
    // Segment mit Velostreifen beidseits: 4 Elemente (Velostreifen, Fahrspur, Fahrspur, Velostreifen)
    const vs = segmentSection(sec, zeile(cand(2, 200, 300, { ist: 'Radstreifen', breite: 1.5 })), { fahrbahn: 10 })
    expect(vs.markierung).toEqual(markierung)
    // Segment im Mischverkehr: 2 Fahrspuren, 4 Stücke passen nicht
    const mv = segmentSection(sec, zeile(cand(3, 300, 400)), { fahrbahn: 10 })
    expect(mv.markierung).toBeUndefined()
  })
})

describe('Markierung, Grün und Parkierung auf dem Trottoir je Segment (seit 12.11.2026, E8b)', () => {
  // Querschnitte bei Station 50 und 60 mit vier Stücken (Velostreifen, Spur, Spur, Velostreifen), bei 150 mit zwei (Mischverkehr)
  const markierung = { breiten: [1.5, 3.5, 3.5, 1.5], querschnitte: 2, stuecke: [4, 4, 2],
    alle: [[1.5, 3.5, 3.5, 1.5], [1.6, 3.4, 3.4, 1.6], [5, 5]], stationen: [50, 60, 150] }
  const vs = () => zeile(cand(2, 0, 100, { ist: 'Radstreifen', breite: 1.5 }))
  it('mit Lage: nur die eigenen Querschnitte (Median, Stückzahl geprüft); ohne Lage wie bisher der Abschnitt', () => {
    const sec = abschnitt({ markierung })
    expect(segmentSection(sec, vs(), { fahrbahn: 10 }, 'bern', undefined, { s0: 0, s1: 100 }).markierung)
      .toMatchObject({ breiten: [1.55, 3.45, 3.45, 1.55], querschnitte: 2, stuecke: [4, 4], stationen: [50, 60] })
    // eigene Querschnitte mit zwei Stücken passen nicht zu vier Elementen: keine Markierung (nicht die des Abschnitts)
    expect(segmentSection(sec, vs(), { fahrbahn: 10 }, 'bern', undefined, { s0: 100, s1: 200 }).markierung).toBeUndefined()
    // Mischverkehr (zwei Spuren) im zweiten Teil: die zwei Stücke dort passen
    expect(segmentSection(sec, zeile(cand(3, 100, 200)), { fahrbahn: 10 }, 'bern', undefined, { s0: 100, s1: 200 }).markierung)
      .toMatchObject({ breiten: [5, 5], querschnitte: 1 })
    // ohne Lage: Markierung des Abschnitts, Stückzahl geprüft (bisheriges Verhalten)
    expect(segmentSection(sec, vs(), { fahrbahn: 10 }).markierung).toEqual(markierung)
    // Lage aus der AV des Segments (segmentWerteAlle: lage)
    expect(segmentSection(sec, vs(), { fahrbahn: 10, lage: { s0: 0, s1: 100 } }).markierung?.stationen).toEqual([50, 60])
  })
  it('kein Querschnitt im Segment oder alte Markierung ohne Stationen: die des Abschnitts mit Prüfung der Stückzahl', () => {
    const sec = abschnitt({ markierung })
    expect(segmentSection(sec, vs(), { fahrbahn: 10 }, 'bern', undefined, { s0: 170, s1: 200 }).markierung).toEqual(markierung)
    const { stationen: _s, ...alt } = markierung
    const secAlt = abschnitt({ markierung: alt })
    expect(segmentSection(secAlt, vs(), { fahrbahn: 10 }, 'bern', undefined, { s0: 100, s1: 200 }).markierung).toEqual(alt)
  })
  it('Grünstreifen und Parkierung auf dem Trottoir aus der AV des Segments, fehlen sie dort, vom Abschnitt', () => {
    const sec = abschnitt({ trottoir: { a: 3, b: 3, gruenA: 1, parkB: true, wegA: true } })
    const s = segmentSection(sec, zeile(cand(2, 0, 100)), { fahrbahn: 10, trottoir: { a: 2, b: 2, gruenA: null, gruenB: 1.2, parkA: true, parkB: false } })
    expect(s.trottoir).toEqual({ a: 2, b: 2, gruenB: 1.2, parkA: true, wegA: true })
    // Segment-AV ohne Parkfelder (parkA/B offen): Parkierung vom Abschnitt, Grün aus dem Segment
    const o = segmentSection(sec, zeile(cand(3, 100, 200)), { fahrbahn: 10, trottoir: { a: 2, b: 2, gruenA: null, gruenB: null } })
    expect(o.trottoir).toEqual({ a: 2, b: 2, parkB: true, wegA: true })
    // Handwert des Trottoirs: Grün und Parkierung des Segments bleiben (trottoirMitHand)
    const h = segmentSection(sec, zeile(cand(4, 0, 100, { hand: { trottoir: { rechts: 2.5 } } })),
      { fahrbahn: 10, trottoir: { a: 2, b: 2, gruenA: 0.8, gruenB: null, parkA: false, parkB: false } })
    expect(h.trottoir).toEqual({ a: 2.5, b: 2, gruenA: 0.8, wegA: true })
  })
})

describe('Querschnitt von heute je Segment (heuteJeSegment, querschnittInRichtungA)', () => {
  const teile: Teil[] = [{ art: 'Parkierung', breite: 2 }, { art: 'Fahrspur', breite: 3.2, richtung: 'B' }, { art: 'Fahrspur', breite: 3.4, richtung: 'A' },
    { art: 'Velostreifen', breite: 1.5, richtung: 'beide' }]
  const q: SegmentQuerschnitt = { aWay: 'rechts', teile, fahrbahn: 10.1, seitenraum: 4 }
  it('querschnittInRichtungA: gleiche Seite A → Kopie; andere → Teile umgekehrt und Richtung A↔B getauscht', () => {
    const gleich = querschnittInRichtungA(q, 'rechts')
    expect(gleich).toEqual(q)   // gleiche Seite A: unverändert (strecke.ts gibt dasselbe Objekt zurück)
    const gedreht = querschnittInRichtungA(q, 'links')
    expect(gedreht.aWay).toBe('links')
    expect(gedreht.teile.map(t => [t.art, t.richtung])).toEqual([['Velostreifen', 'beide'], ['Fahrspur', 'B'], ['Fahrspur', 'A'], ['Parkierung', undefined]])
    expect(gedreht.teile.map(t => t.breite)).toEqual([1.5, 3.4, 3.2, 2])
    expect(teile[1].richtung).toBe('B')   // Vorlage unverändert
  })
  // seit 14.11.2026 (Plan Ablauf Bestand/Planung K3, Entscheid 6) ohne den Rückfall auf einen Querschnitt des Abschnitts
  it('Quelle: aus den Werten und der AV, sonst von Hand am Segment', () => {
    const z = zeile(cand(2, 200, 300, { ist: 'Radstreifen', breite: 1.5 }))
    const av = heuteJeSegment(abschnitt(), z, { fahrbahn: 9 }, 'bern')
    expect([av.quelle, av.fahrbahnAusAbschnitt, av.a0.fahrbahn]).toEqual(['av', false, 9])
    expect(av.a0.teile.map(t => t.art)).toEqual(['Velostreifen', 'Fahrspur', 'Fahrspur', 'Velostreifen'])

    const hand: SegmentHandMitQuerschnitt = { querschnitt: { ...q, aWay: 'links' } }
    const zh: SegmentZeile = { ...z, c: { ...z.c, hand } }
    const h = heuteJeSegment(abschnitt({ gesamtbreite: 20 }), zh, { fahrbahn: 9 }, 'bern')
    expect(h.quelle).toBe('hand')
    expect(h.a0.teile.map(t => t.art)).toEqual(['Velostreifen', 'Fahrspur', 'Fahrspur', 'Parkierung'])
    expect([h.a0.fahrbahn, h.a0.seitenraum]).toEqual([10.1, 4])   // die Gesamtbreite des Abschnitts übersteuert nicht
    expect(h.sec.querschnittHand?.teile).toEqual(h.a0.teile)
    // seit 14.11.2026: die verfügbare Fahrbahn des Querschnitts ist die Fahrbahnbreite des Segments (nicht die AV, nicht die Summe)
    expect([h.sec.fahrbahnbreite, h.fahrbahnAusAbschnitt]).toEqual([10.1, false])
  })
  it('kurzes Segment ohne AV-Fahrbahn: Fahrbahn vom Abschnitt, Kennzeichen gesetzt', () => {
    const z = zeile(cand(2, 200, 215))
    const r = heuteJeSegment(abschnitt(), z, { trottoir: { a: 2, b: 2 } }, 'bern')
    expect([r.sec.fahrbahnbreite, r.sec.quelle.fahrbahnbreite, r.fahrbahnAusAbschnitt, r.a0.fahrbahn]).toEqual([10, 'av', true, 10])
    expect(r.sec.trottoir).toEqual({ a: 2, b: 2 })
  })
})

// ── Konzept, Abdeckung, Planung je Segment (Etappe E3, seit 12.11.2026) ──
// Muster Marienstrasse (neubildung.test.ts): fünf Segmente 59, 91, 165, 205 und 234 m. Abschnitt Mischverkehr, DTV 3000,
// Tempo 30, Velohauptroute: Soll ist der Velostreifen (Bern 2,50 m, reduziert 1,80 m); Fahrbahn je Segment aus der AV.
describe('Planung über einen ganzen Abschnitt (konzeptVon, abdeckung, planungJeSegment)', () => {
  const LAENGEN = [[0, 59], [59, 150], [150, 315], [315, 520], [520, 754]]
  const abschnittMv = (extra: Partial<Section> = {}): Section => {
    const s = candToSection(cand(1, 0, 754), true)
    return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 11, trottoir: { a: 2, b: 2 },
      quelle: { ...s.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' }, ...extra }
  }
  // Segmente mit ihrer AV-Fahrbahn; anpassen: Werte des Segments ändern (danach Ausgangslage neu)
  const segmente = (sec: Section, fbs: number[], stadt: Stadt = 'bern', breiten?: typeof BREITEN_ZUERICH,
    anpassen: (i: number, s: Section) => Section = (_i, s) => s): SegmentEingabe[] =>
    fbs.map((fb, i) => {
      const [x0, x1] = LAENGEN[i % 5].map(x => x + 754 * Math.floor(i / 5))
      const c = cand(10 + i, x0, x1)
      const h = heuteJeSegment(sec, zeile(c), { fahrbahn: fb, trottoir: { a: 2, b: 2 }, insel: null }, stadt, breiten)
      const s2 = anpassen(i, h.sec)
      return { candId: c.id, len: c.len, sec: s2, a0: s2 === h.sec ? h.a0 : startAufteilung(s2, stadt, breiten) }
    })
  const vs = (b: number): Teil => ({ art: 'Velostreifen', breite: b })
  // seit 14.11.2026 (Plan Ablauf Bestand/Planung K4): ein übernommener Vorschlag (herkunft 'vorschlag'), der sich je Segment anpasst;
  // ohne Zustand gälte die Planung als eigene Planung (Konzept von Hand, wörtlich je Segment)
  const planVs = (b: number, fb = 11, mitte: Teil[] = [{ art: 'Fahrspur', breite: 3 }, { art: 'Fahrspur', breite: 3 }]): Aufteilung =>
    ({ fahrbahn: fb, teile: [{ art: 'Trottoir', breite: 2 }, vs(b), ...mitte, vs(b), { art: 'Trottoir', breite: 2 }], herkunft: 'vorschlag' })
  const arten = (a: Aufteilung | null) => a?.teile.map(t => `${t.art} ${t.breite}`)

  it('(a) konzeptVon liest Form, Breite, Tempo und Kern; Planung wie heute → kein Konzept', () => {
    const sec = abschnittMv()
    expect(konzeptVon(sec, planVs(2.5))).toEqual({ A: { ist: 'Radstreifen', breite: 2.5 }, B: { ist: 'Radstreifen', breite: 2.5 }, tempo: 30,
      route: 'Velohauptroute', kern: false, sich: { A: false, B: false }, hsUmbau: { A: false, B: false } })
    // Kernfahrbahn mit Tempo 30 auf einem Abschnitt mit Tempo 50; Velostreifen mit Pfosten = Radweg
    const kern = konzeptVon({ ...sec, speed: 50 }, { ...planVs(1.8, 9.6, [{ art: 'Kernfahrbahn', breite: 4.5 }]), tempo: 30 })!
    expect([kern.kern, kern.tempo, kern.A]).toEqual([true, 30, { ist: 'Radstreifen', breite: 1.8 }])
    const pf = konzeptVon(sec, { fahrbahn: 11, teile: [vs(2), { art: 'Pfosten', breite: 0.3 }, { art: 'Fahrspur', breite: 3 }, { art: 'Fahrspur', breite: 3 }] })!
    expect(pf.B?.ist).toBe('Radweg strassenbegleitend / Geschützter Radstreifen')
    expect(pf.A?.ist).toBe('Mischverkehr')
    expect(konzeptVon(sec, startAufteilung(sec))).toBeNull()
  })

  it('(b) das Konzept passt in allen Segmenten: alle «konzept», gleiche Form und Breite', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const sg = segmente(sec, [11, 11.2, 11, 11.5, 11])
    const K = konzeptVon(sec, sec.aufteilung!)!
    expect(abdeckung(sec, sg, K)).toEqual({ passt: [10, 11, 12, 13, 14], nicht: [], laengePasst: 754, laengeTotal: 754, zusatz: [] })
    const p = planungAllerSegmente(sec, sg)!
    expect(p.map(x => x.status)).toEqual(['konzept', 'konzept', 'konzept', 'konzept', 'konzept'])
    for (const x of p) {
      expect(x.text).toBe('Konzept: Velostreifen beidseitig 2,50 m')
      expect(x.aufteilung!.teile.filter(t => t.art === 'Velostreifen').map(t => t.breite)).toEqual([2.5, 2.5])
      expect(x.note).toBeGreaterThan(x.noteHeute!)
    }
    // die Fahrspuren nehmen den Rest der Fahrbahn des Segments
    expect(arten(p[3].aufteilung)).toEqual(['Trottoir 2', 'Velostreifen 2.5', 'Fahrspur 3.25', 'Fahrspur 3.25', 'Velostreifen 2.5', 'Trottoir 2'])
    // ohne Planung (oder wie heute) kein Konzept
    expect(planungAllerSegmente(abschnittMv(), sg)).toBeNull()
  })

  it('(c) ein Segment 1 m schmaler: Abweichung mit Abstand 1 (Velostreifen schmaler) und Grund', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const K = konzeptVon(sec, sec.aufteilung!)!
    const ab = abdeckung(sec, sg, K)
    expect([ab.passt, ab.nicht, ab.laengePasst]).toEqual([[10, 11, 13, 14], [12], 589])
    const p = planungJeSegment(sec, K, sg[2], undefined, 'bern', undefined, false)
    expect(p.status).toBe('abweichung')
    expect(p.grund).toBe('Konzept braucht 11,00 m, Fahrbahn 10,00 m')
    expect(p.text).toBe('Velostreifen markieren beidseitig 2,00 m')
    // seit E6 (12.11.2026) steht das Konzept selbst zuerst in der Liste (Abstand 0, hier ohne Platz «erzwungen»); die automatische
    // Wahl ist die erste Variante des Katalogs dahinter
    expect(p.varianten[0]).toMatchObject({ text: 'Konzept: Velostreifen beidseitig 2,50 m (erzwungen)', abstand: 0, konzept: true })
    expect(p.varianten[1]).toMatchObject({ text: p.text, abstand: 1 })
    expect(p.varianten.some(v => v.abstand === 2 && /Kernfahrbahn/.test(v.text))).toBe(true)
    expect(arten(p.aufteilung)).toEqual(['Trottoir 2', 'Velostreifen 2', 'Fahrspur 3', 'Fahrspur 3', 'Velostreifen 2', 'Trottoir 2'])
    expect(new Set(p.varianten.map(v => v.text)).size).toBe(p.varianten.length)   // kein Text doppelt
  })

  it('(d) Segment mit Parkierung: Konzept mit Parkierung weg, der Text nennt sie', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    // Parkierung beidseitig (1,90 m + Sicherheitsstreifen 0,80 m je Seite); Konzept 11,00 m
    const sg = segmente(sec, [11, 11, 14, 11.5, 11], 'bern', undefined, (i, s) => (i === 2 || i === 3 ? { ...s, parkenRechts: 'ja' } : s))
    expect(sg[2].a0.teile.filter(t => t.art === 'Parkierung')).toHaveLength(2)
    const p = planungAllerSegmente(sec, sg)!
    expect([p[2].status, p[3].status]).toEqual(['konzept', 'konzept'])
    expect(p[2].text).toBe('Konzept: Parkierung Seite A aufheben + Velostreifen beidseitig 2,50 m')   // 13,70 m passen in 14 m
    expect(p[2].aufteilung!.teile.filter(t => t.art === 'Parkierung')).toHaveLength(1)
    expect(p[3].text).toBe('Konzept: Parkierung beidseitig aufheben + Velostreifen beidseitig 2,50 m')
    expect(p[3].aufteilung!.teile.some(t => t.art === 'Parkierung')).toBe(false)
    // mit genug Platz bleibt die Parkierung, mit Sicherheitsstreifen neben dem Velostreifen
    const breit = segmente(sec, [16.5], 'bern', undefined, (_i, s) => ({ ...s, parkenRechts: 'ja' }))
    const q = planungAllerSegmente(sec, breit)![0]
    expect([q.status, q.text]).toEqual(['konzept', 'Konzept: Velostreifen beidseitig 2,50 m'])
    expect(q.aufteilung!.teile.map(t => t.art).slice(-4)).toEqual(['Velostreifen', 'Sicherheitsstreifen', 'Parkierung', 'Trottoir'])
  })

  it('(e) Segment mit drei Spuren behält sie mit ihren Pfeilen (spurenUebertragen)', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const [s0] = segmente(sec, [13])
    const spuren: Teil[] = [{ art: 'Fahrspur', breite: 3, richtung: 'B', markierung: 'geradeaus' },
      { art: 'Fahrspur', breite: 3, richtung: 'A', markierung: 'links' }, { art: 'Fahrspur', breite: 3.5, richtung: 'A', markierung: 'geradeaus-rechts', bild: 'bus' }]
    // seit 13.11.2026 zählt die Platzprüfung alle drei Spuren (je 3,00 m): 2 × 2,50 + 3 × 3,00 = 14,00 m. Bis dahin passte das Konzept
    // in 13 m und bekam drei Spuren von 2,65 m; darum hier 14,50 m (Spuren 3,15 m), der Fall mit 13 m steht in (e2)
    const seg: SegmentEingabe = { ...s0, a0: { ...s0.a0, fahrbahn: 14.5, teile: [{ art: 'Trottoir', breite: 2 }, vs(1.5), ...spuren, vs(1.5), { art: 'Trottoir', breite: 2 }] } }
    const p = planungJeSegment(sec, konzeptVon(sec, sec.aufteilung!)!, seg, undefined, 'bern', undefined, false)
    expect([p.status, p.text]).toEqual(['konzept', 'Konzept: Velostreifen beidseitig 2,50 m'])
    const mitte = p.aufteilung!.teile.filter(t => t.art === 'Fahrspur')
    expect(mitte.map(t => [t.breite, t.richtung, t.markierung, t.bild])).toEqual([[3.15, 'B', 'geradeaus', undefined], [3.15, 'A', 'links', undefined],
      [3.15, 'A', 'geradeaus-rechts', 'bus']])
    // Kernfahrbahn: die Mitte bleibt die der Planung
    const kern = planVs(2.5, 11, [{ art: 'Kernfahrbahn', breite: 5 }])
    expect(spurenUebertragen(kern, seg.a0)).toBe(kern)
  })

  it('(e2) drei Spuren ohne Platz: Abbiegespur aufheben + Konzept, zwei Spuren mit den Pfeilen der verbliebenen (seit 13.11.2026)', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const [s0] = segmente(sec, [13])
    const spuren: Teil[] = [{ art: 'Fahrspur', breite: 3, richtung: 'B', markierung: 'geradeaus' },
      { art: 'Fahrspur', breite: 3, richtung: 'A', markierung: 'links' }, { art: 'Fahrspur', breite: 3, richtung: 'A', markierung: 'geradeaus' }]
    const seg: SegmentEingabe = { ...s0, a0: { ...s0.a0, fahrbahn: 13, teile: [{ art: 'Trottoir', breite: 2 }, vs(1.5), ...spuren, vs(1.5), { art: 'Trottoir', breite: 2 }] } }
    const K = konzeptVon(sec, sec.aufteilung!)!
    // mit drei Spuren braucht das Konzept 14,00 m; ohne die Linksabbiegespur 11,00 m
    expect(abdeckung(sec, [seg], K).passt).toEqual([s0.candId])
    const p = planungJeSegment(sec, K, seg, undefined, 'bern', undefined, false)
    expect([p.status, p.text, p.konzeptPasst, p.grund]).toEqual(['konzept', 'Konzept: Abbiegespur Seite A aufheben + Velostreifen beidseitig 2,50 m', true, undefined])
    const mitte = p.aufteilung!.teile.filter(t => t.art === 'Fahrspur')
    expect(mitte.map(t => [t.breite, t.richtung, t.markierung])).toEqual([[4, 'B', 'geradeaus'], [4, 'A', 'links-geradeaus']])   // seit 16.11.2026: Pfeil der aufgehobenen Abbiegespur geht über
    expect(p.varianten[0]).toMatchObject({ text: p.text, abstand: 0, konzept: true })
    // zu schmal auch ohne Abbiegespur: Grund nennt die Spuren nicht mehr, aber den Versuch
    const eng: SegmentEingabe = { ...seg, a0: { ...seg.a0, fahrbahn: 10.5 } }
    const q = planungJeSegment(sec, K, eng, undefined, 'bern', undefined, false)
    expect(q.status).toBe('abweichung')
    expect(q.grund).toBe('Konzept braucht 11,00 m, Fahrbahn 10,50 m (auch ohne Abbiegespur Seite A)')
  })

  // seit 13.11.2026 abends (Entscheid des Nutzers): die Engstelle verhindert das Konzept nicht mehr, sie ist nur ein Hinweis
  it('(e3) schmalste Stelle: Platzprüfung nur im Normalquerschnitt, Engstelle als Hinweis (seit 13.11.2026 abends)', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const [s0] = segmente(sec, [11.5])
    const K = konzeptVon(sec, sec.aufteilung!)!
    // im Median passt das Konzept (11,00 m in 11,50 m), an der schmalsten Stelle (10,40 m bei 120 m) nicht
    expect(planungJeSegment(sec, K, s0, undefined, 'bern', undefined, false).status).toBe('konzept')
    const seg: SegmentEingabe = { ...s0, fahrbahnMin: 10.4, fahrbahnMinS: 120 }
    expect(abdeckung(sec, [seg], K).passt).toEqual([s0.candId])
    const p = planungJeSegment(sec, K, seg, undefined, 'bern', undefined, false)
    expect([p.status, p.konzeptPasst, p.grund]).toEqual(['konzept', true, undefined])
    expect(p.hinweis).toBe('schmalste Stelle 10,40 m (bei 120 m): Velostreifen 2,50 m beidseits dort ohne Platz (fehlen 0,60 m)')
    expect(p.engstelle).toEqual({ breite: 10.4, s: 120, bedarf: 11, fehlt: 0.6, element: 'Velostreifen 2,50 m beidseits', seite: 'A' })
    expect(p.schmalste).toEqual({ breite: 10.4, s: 120 })
    // die Aufteilung bleibt im Normalquerschnitt (11,50 m)
    const summe = p.aufteilung!.teile.filter(t => t.art !== 'Trottoir').reduce((m, t) => m + t.breite, 0)
    expect(summe).toBeCloseTo(11.5, 1)
    // Minimum nicht kleiner als das Mass: keine Änderung
    expect(planungJeSegment(sec, K, { ...s0, fahrbahnMin: 11.5 }, undefined, 'bern', undefined, false).schmalste).toBeUndefined()
    // heuteJeSegment gibt das Minimum der AV weiter
    const h = heuteJeSegment(sec, zeile(cand(50, 0, 200)), { fahrbahn: 11.5, fahrbahnMin: 10.4, fahrbahnMinS: 120, trottoir: { a: 2, b: 2 }, insel: null }, 'bern')
    expect([h.fahrbahnMin, h.fahrbahnMinS]).toEqual([10.4, 120])
  })

  // Nutzerbefund Jungfraustrasse (13.11.2026 abends): Einbahn, Fahrbahn 8,00 m, Parkierung 1,90 m beidseits, Fahrspur 4,20 m,
  // schmalste Stelle 6,30 m an einer Einmündung (dort ohne Parkierung). Bis dahin prüfte konzeptImSegment die Engstelle mit der
  // Parkierung von heute und hob darum die Parkierung beidseitig auf, obwohl der Vorschlag nur Seite A aufhebt.
  describe('(e4) Platzprüfung im Normalquerschnitt mit Parkierung, Engstelle ohne Parkierung nur Hinweis (seit 13.11.2026 abends)', () => {
    const einbahn = (): Section => abschnittMv({ richtung: 'eine', fahrbahnbreite: 8, parkenRechts: 'ja', parkAnteil: { a: 1, b: 1 } })
    const seg0 = (sec: Section): SegmentEingabe => {
      const a0: Aufteilung = { fahrbahn: 8, teile: [{ art: 'Trottoir', breite: 2 }, { art: 'Parkierung', breite: 1.9 }, { art: 'Fahrspur', breite: 4.2 },
        { art: 'Parkierung', breite: 1.9 }, { art: 'Trottoir', breite: 2 }] }
      return { candId: 31, len: 120, sec, a0 }
    }
    // Planung des Abschnitts (Teile von B nach A): Parkierung B, Fahrspur, Velostreifen A 2,50 m (wie der Vorschlag «Parkierung
    // Seite A aufheben + …»)
    const plan: Aufteilung = { fahrbahn: 8, teile: [{ art: 'Trottoir', breite: 2 }, { art: 'Parkierung', breite: 1.9 }, { art: 'Fahrspur', breite: 3.6 },
      vs(2.5), { art: 'Trottoir', breite: 2 }] }
    it('Nutzerfall: Konzept mit «Parkierung Seite A aufheben», nicht beidseitig; Abdeckung ohne Zusatz über die Variante hinaus', () => {
      const sec = { ...einbahn(), aufteilung: plan }
      const K = konzeptVon(sec, plan)!
      expect([K.A, K.B]).toEqual([{ ist: 'Radstreifen', breite: 2.5 }, null])
      const seg: SegmentEingabe = { ...seg0(sec), fahrbahnMin: 6.3, fahrbahnMinS: 15 }
      const p = planungJeSegment(sec, K, seg, undefined, 'bern', undefined, false)
      // normal: P B 1,90 + Fahrspur + VS 2,50 in 8,00 m; Engstelle ohne Parkierung: Fahrspur + VS 2,50 in 6,30 m
      expect([p.status, p.text, p.konzeptPasst, p.grund]).toEqual(['konzept', 'Konzept: Parkierung Seite A aufheben + Velostreifen 2,50 m', true, undefined])
      expect(p.aufteilung!.teile.filter(t => t.art === 'Parkierung')).toHaveLength(1)
      const ab = abdeckung(sec, [seg], K)
      expect(ab.passt).toEqual([31])
      expect(ab.zusatz).toEqual([{ candId: 31, text: 'Parkierung Seite A aufheben' }])
      // die Variante nennt die Massnahme schon: kein Zusatz in der Marke
      expect(zusatzText(ab, 'Parkierung Seite A aufheben + Velostreifen markieren Seite A 2,50 m', id => (id === 31 ? '1.1' : undefined))).toBe('')
      expect(zusatzText(ab, 'Velostreifen markieren Seite A 2,50 m', id => (id === 31 ? '1.1' : undefined))).toBe('1.1: zusätzlich Parkierung Seite A aufheben')
      // seit 13.11.2026 abends: die Katalogvariante mit derselben Aufteilung wie das Konzept steht nicht doppelt in der Liste
      // (Nutzer: «Konzept: … + Velostreifen 2,50 m» und «… + Velostreifen markieren Seite A 2,50 m» waren dieselbe Variante)
      const doppelt = 'Parkierung Seite A aufheben + Velostreifen markieren Seite A 2,50 m'
      expect(p.varianten.map(v => v.text)).not.toContain(doppelt)
      expect(p.varianten[0].konzept).toBe(true)
      // eine gespeicherte Wahl mit diesem Text gilt als Wahl des Konzepts
      const q = planungJeSegment(sec, K, seg, { variante: doppelt }, 'bern', undefined, false)
      expect([q.status, q.hinweis]).toEqual(['konzept', undefined])
    })
    // seit 13.11.2026 abends: auch ohne Parkierung zu schmal an der Engstelle bleibt es das Konzept, mit Hinweis
    it('Engstelle auch ohne Parkierung zu schmal: Konzept mit Hinweis «(fehlen 0,50 m)», Abdeckung zählt das Segment', () => {
      const sec = { ...einbahn(), aufteilung: plan }
      const K = konzeptVon(sec, plan)!
      const seg: SegmentEingabe = { ...seg0(sec), fahrbahnMin: 5, fahrbahnMinS: 15 }
      const p = planungJeSegment(sec, K, seg, undefined, 'bern', undefined, false)
      expect([p.status, p.text, p.konzeptPasst, p.grund]).toEqual(['konzept', 'Konzept: Parkierung Seite A aufheben + Velostreifen 2,50 m', true, undefined])
      expect(p.hinweis).toBe('schmalste Stelle 5,00 m (bei 15 m): Velostreifen 2,50 m dort ohne Platz (fehlen 0,50 m)')
      expect(p.engstelle).toMatchObject({ breite: 5, s: 15, bedarf: 5.5, fehlt: 0.5, seite: 'A' })
      expect(p.aufteilung!.teile.filter(t => t.art === 'Parkierung')).toHaveLength(1)
      expect(abdeckung(sec, [seg], K)).toMatchObject({ passt: [31], nicht: [], zusatz: [{ candId: 31, text: 'Parkierung Seite A aufheben' }] })
      // 6,30 m reichen ohne Parkierung: keine Engstelle, kein Hinweis
      const q = planungJeSegment(sec, K, { ...seg0(sec), fahrbahnMin: 6.3, fahrbahnMinS: 15 }, undefined, 'bern', undefined, false)
      expect([q.engstelle, q.hinweis]).toEqual([undefined, undefined])
    })
  })

  it('(e5) Abdeckung mit Zusatz: passt überall, aber in einem Segment nur ohne Parkierung beidseits', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const sg = segmente(sec, [11, 14, 11.5], 'bern', undefined, (i, s) => (i >= 1 ? { ...s, parkenRechts: 'ja' } : s))
    const K = konzeptVon(sec, sec.aufteilung!)!
    const ab = abdeckung(sec, sg, K)
    expect(ab.nicht).toEqual([])
    expect(ab.zusatz).toEqual([{ candId: 11, text: 'Parkierung Seite A aufheben' }, { candId: 12, text: 'Parkierung beidseitig aufheben' }])
    const nr = (id: number) => new Map([[10, '1.1'], [11, '1.2'], [12, '1.3']]).get(id)
    expect(zusatzText(ab, 'Velostreifen markieren beidseitig 2,50 m', nr))
      .toBe('1.2: zusätzlich Parkierung Seite A aufheben; 1.3: zusätzlich Parkierung beidseitig aufheben')
    expect(zusatzText(ab, 'Parkierung Seite A aufheben + Velostreifen markieren beidseitig 2,50 m', nr)).toBe('1.3: zusätzlich Parkierung beidseitig aufheben')
    expect(zusatzText(ab, 'x', () => undefined)).toBe('11: zusätzlich Parkierung Seite A aufheben; 12: zusätzlich Parkierung beidseitig aufheben')
  })

  it('(f) vorschlagMitAbdeckung wählt die erste Variante mit voller Abdeckung vor einer besseren ohne', () => {
    const sec = abschnittMv()
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const r = vorschlagMitAbdeckung(sec, sg, 11)
    // bisher: Velostreifen 2,50 m (Rang 1) – passt im Segment mit 10 m nicht; die Kernfahrbahn (Rang 2) passt überall
    expect(r.konzeptVoll).toBe(true)
    expect(r.v.text).toBe('Velostreifen markieren beidseitig 2,50 m als Kernfahrbahn (Kern 5,50 m)')
    expect(r.v.rang).toBe(2)
    expect(r.abdeckung.get('Velostreifen markieren beidseitig 2,50 m')?.nicht).toEqual([12])
    expect(r.abdeckung.get(r.v.text)?.nicht).toEqual([])
    expect(r.v.alternativen[0].text).toBe('Velostreifen markieren beidseitig 2,50 m')
    expect(r.v.vermerk).toContain('passt in 4 von 5 Segmenten (589 von 754 m)')
    // alle Segmente breit genug: der bisherige Vorschlag bleibt
    const breit = vorschlagMitAbdeckung(sec, segmente(sec, [11, 11, 11, 11, 11]), 11)
    expect([breit.v.text, breit.konzeptVoll]).toEqual(['Velostreifen markieren beidseitig 2,50 m', true])
    // die Kernfahrbahn als Konzept: im schmalen Segment ein schmalerer Kern, aber dieselbe Form
    const plan = planungAllerSegmente({ ...sec, aufteilung: planVs(2.5, 11, [{ art: 'Kernfahrbahn', breite: 5.5 }]) }, sg)!
    expect(plan.map(x => x.status)).toEqual(['konzept', 'konzept', 'konzept', 'konzept', 'konzept'])
    expect(plan[2].aufteilung!.teile.find(t => t.art === 'Kernfahrbahn')?.breite).toBe(5)
  })

  it('(g) Zürich und Basel: Masse der Stadt, Radspur in Basel', () => {
    // Zürich: Velostreifen 2,50 m, Fahrstreifen nach den Velostandards
    const zh = abschnittMv({ aufteilung: planVs(2.5) })
    const m = masseFuer('zurich', BREITEN_ZUERICH)
    const sgZ = segmente(zh, [m.miv + 5, m.miv + 4.5], 'zurich', BREITEN_ZUERICH)
    const pz = planungAllerSegmente(zh, sgZ, 'zurich', BREITEN_ZUERICH)!
    expect(pz[0].status).toBe('konzept')
    expect(pz[1].status).toBe('abweichung')
    expect(pz[1].grund).toBe(`Konzept braucht ${(m.miv + 5).toFixed(2).replace('.', ',')} m, Fahrbahn ${(m.miv + 4.5).toFixed(2).replace('.', ',')} m`)
    // Zürich reduziert 2,20 m: dieselbe Form schmaler (Abstand 1)
    expect(pz[1].varianten[0].konzept).toBe(true)   // seit E6 zuerst das Konzept selbst (Abstand 0)
    expect(pz[1].varianten[1].abstand).toBe(1)
    expect(pz[1].aufteilung!.teile.filter(t => t.art === 'Velostreifen').every(t => t.breite >= 2.2 - 1e-9 && t.breite < 2.5)).toBe(true)
    // Basel: Radspur aus dem Vorschlag; im Segment eine Radspur (Velostreifen 2,50 m in der Planung)
    const bs = abschnittMv({ aufteilung: { ...planVs(2.5), vorschlag: 'Radspur markieren (überbreiter Velostreifen) beidseitig 2,50 m' } })
    const K = konzeptVon(bs, bs.aufteilung!, 'basel', BREITEN_BASEL)!
    expect([K.A?.ist, K.B?.ist]).toEqual(['Radspur', 'Radspur'])
    const pb = planungAllerSegmente(bs, segmente(bs, [11, 11], 'basel', BREITEN_BASEL), 'basel', BREITEN_BASEL)!
    expect(pb.map(x => x.status)).toEqual(['konzept', 'konzept'])
    expect(pb[0].text).toBe('Konzept: Radspur (überbreiter Velostreifen) beidseitig 2,50 m')
    expect(pb[0].aufteilung!.teile.filter(t => t.art === 'Velostreifen').map(t => t.breite)).toEqual([2.5, 2.5])
  })

  it('(h) die Wahl des Nutzers (variante) gilt; eine unbekannte Variante → automatische Wahl mit Hinweis', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const K: Konzept = konzeptVon(sec, sec.aufteilung!)!
    const auto = planungJeSegment(sec, K, sg[2], undefined, 'bern', undefined, false)
    // varianten[0] ist seit E6 das Konzept, [1] die automatische Wahl; gewählt wird die nächste
    expect(auto.text).toBe(auto.varianten[1].text)
    const zweite = auto.varianten[2].text
    const gew = planungJeSegment(sec, K, sg[2], { variante: zweite }, 'bern', undefined, false)
    expect([gew.status, gew.text, gew.hinweis]).toEqual(['abweichung', zweite, undefined])
    const weg = planungJeSegment(sec, K, sg[2], { variante: 'gibt es nicht' }, 'bern', undefined, false)
    expect(weg.text).toBe(auto.text)
    expect(weg.hinweis).toMatch(/«gibt es nicht» gibt es in diesem Segment nicht mehr/)
    // über section.segmentPlanung
    const p = planungAllerSegmente({ ...sec, segmentPlanung: { 12: { variante: zweite } } }, sg)!
    expect(p[2].text).toBe(zweite)
    // von Hand geänderte Planung geht allem vor
    const hand = planungJeSegment(sec, K, sg[0], { aufteilung: planVs(1.8) }, 'bern', undefined, false)
    expect([hand.status, hand.aufteilung?.teile[1].breite]).toEqual(['hand', 1.8])
  })

  it('(i) seit E6: die Wahl gilt auch, wo das Konzept passt; die Liste enthält das Konzept, um zurückzukehren', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const K: Konzept = konzeptVon(sec, sec.aufteilung!)!
    const auto = planungJeSegment(sec, K, sg[0], undefined, 'bern', undefined, false)
    expect([auto.status, auto.text, auto.konzeptPasst, auto.erzwungen]).toEqual(['konzept', 'Konzept: Velostreifen beidseitig 2,50 m', true, undefined])
    // das Konzept steht als erster Eintrag (Abstand 0) in der Liste, dahinter der Katalog des Segments
    expect(auto.varianten[0]).toMatchObject({ text: auto.text, abstand: 0, konzept: true })
    expect(auto.varianten.length).toBeGreaterThan(1)
    const andere = auto.varianten.find(v => !v.konzept && /Kernfahrbahn/.test(v.text))!
    const gew = planungJeSegment(sec, K, sg[0], { variante: andere.text }, 'bern', undefined, false)
    expect([gew.status, gew.text, gew.konzeptPasst]).toEqual(['abweichung', andere.text, true])
    expect(gew.aufteilung!.teile.some(t => t.art === 'Kernfahrbahn')).toBe(true)
    expect(gew.grund).toBeUndefined()
    // zurück zum Konzept über seinen Eintrag
    const zurueck = planungJeSegment(sec, K, sg[0], { variante: gew.varianten[0].text }, 'bern', undefined, false)
    expect([zurueck.status, zurueck.text]).toEqual(['konzept', auto.text])
  })

  it('(j) Konzept erzwingen: Status «konzept», erzwungen, Fahrspuren mit dem Fehlmass (Bilanz rot)', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const K: Konzept = konzeptVon(sec, sec.aufteilung!)!
    const auto = planungJeSegment(sec, K, sg[2], undefined, 'bern', undefined, false)
    expect(auto.konzeptPasst).toBe(false)
    const k = auto.varianten[0]
    expect(k.konzept).toBe(true)
    const p = planungJeSegment(sec, K, sg[2], { variante: k.text }, 'bern', undefined, false)
    expect([p.status, p.erzwungen, p.fehlt, p.grund]).toEqual(['konzept', true, 1, 'Konzept braucht 11,00 m, Fahrbahn 10,00 m'])
    expect(arten(p.aufteilung)).toEqual(['Trottoir 2', 'Velostreifen 2.5', 'Fahrspur 3', 'Fahrspur 3', 'Velostreifen 2.5', 'Trottoir 2'])
    const fb = p.aufteilung!.teile.filter(t => t.art !== 'Trottoir').reduce((m, t) => m + t.breite, 0)
    expect(fb - p.aufteilung!.fahrbahn).toBeCloseTo(1, 6)   // 11 m Elemente auf 10 m Fahrbahn
    // eine gespeicherte Konzeptwahl mit anderem Vorsatz (Parkierung) findet das Konzept trotzdem
    const vorsatz = planungJeSegment(sec, K, sg[2], { variante: 'Parkierung Seite A aufheben + Konzept: Velostreifen beidseitig 2,50 m' }, 'bern', undefined, false)
    expect([vorsatz.status, vorsatz.erzwungen, vorsatz.hinweis]).toEqual(['konzept', true, undefined])
  })

  it('Laufzeit: neun Segmente mit Abweichungen', () => {
    const sec = abschnittMv({ aufteilung: planVs(2.5) })
    const sg = segmente(sec, [11, 10, 11.5, 9, 11, 10.5, 12, 8.5, 11], 'bern', undefined, (i, s) => (i % 3 === 0 ? { ...s, parkenRechts: 'ja' } : s))
    const t0 = performance.now()
    const p = planungAllerSegmente(sec, sg)!
    const ms = performance.now() - t0
    console.log(`planungAllerSegmente, 9 Segmente: ${ms.toFixed(1)} ms (${p.map(x => x.status).join(', ')})`)
    expect(p).toHaveLength(9)
    expect(ms).toBeLessThan(2000)
  })
})

// ── Daten des Übersichtsplans je Segment (planDatenVon, Etappe E4, seit 12.11.2026) ──
// Gerade Achse nach Osten in LV95 (Muster bestand.test.ts, abwicklung), zwei Segmente 0–200 m und 200–300 m; AV-Flächen wie
// segmentwerte.test.ts: Fahrbahn 11 m im ersten, 10 m im zweiten Segment, Trottoir 2 m beidseits.
describe('Übersichtsplan heute und Planung (planDatenVon)', () => {
  const E0 = 2600000, N0 = 1200000
  const lv = (x: number, q = 0): P => [E0 + x, N0 + q]
  const wgs = (x: number) => zuWgs(E0 + x, N0)
  const rechteck = (x0: number, q0: number, x1: number, q1: number): P[] => [lv(x0, q0), lv(x1, q0), lv(x1, q1), lv(x0, q1), lv(x0, q0)]
  const av: AvFlaeche[] = [
    { art: 'Strasse_Weg', ringe: [rechteck(0, -5.5, 200, 5.5)] }, { art: 'Strasse_Weg', ringe: [rechteck(200, -5, 300, 5)] },
    { art: 'Trottoir', ringe: [rechteck(0, 5.5, 200, 7.5)] }, { art: 'Trottoir', ringe: [rechteck(0, -7.5, 200, -5.5)] },
    { art: 'Trottoir', ringe: [rechteck(200, 5, 300, 7)] }, { art: 'Trottoir', ringe: [rechteck(200, -7, 300, -5)] },
  ]
  const c1: Cand = { id: 21, wayId: 21, ist: 'Mischverkehr', len: 200, name: 'Teststrasse', geom: [wgs(0), wgs(200)], selected: true }
  const c2: Cand = { id: 22, wayId: 22, ist: 'Mischverkehr', len: 100, name: 'Teststrasse', geom: [wgs(200), wgs(300)], selected: true }
  const zeilen = [zeile(c1), zeile(c2)]
  const achsen = zeilen.map(z => z.c.geom.map(p => zuLv95(p.lat, p.lon)))
  const ab = abwicklung(achsen)
  const flaechen = flaechenAbwickeln(av, f => f.art, ab)
  const bestand = { ab, flaechen, park: [], raender: fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge), osm: null }
  const werte = segmentWerteAlle(achsen, av)
  const segmentAv = new Map(zeilen.map((z, i) => [z.c.id, werte[i]]))
  const nummern = new Map([[21, '1.1'], [22, '1.2']])
  const abschnitt = (extra: Partial<Section> = {}): Section => {
    const s = candToSection(cand(1, 0, 300), true)
    return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 11, trottoir: { a: 2, b: 2 },
      quelle: { ...s.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' }, ...extra }
  }
  // herkunft 'vorschlag' seit 14.11.2026 (K4): übernommener Vorschlag, je Segment angepasst
  const planVs = (b: number): Aufteilung => ({ fahrbahn: 11, teile: [{ art: 'Trottoir', breite: 2 }, { art: 'Velostreifen', breite: b },
    { art: 'Fahrspur', breite: 3 }, { art: 'Fahrspur', breite: 3 }, { art: 'Velostreifen', breite: b }, { art: 'Trottoir', breite: 2 }], herkunft: 'vorschlag' })
  const velo = (t?: Teil[]) => t?.filter(x => x.art === 'Velostreifen').map(x => x.breite)

  it('AV je Segment: Fahrbahn 11 bzw. 10 m', () => {
    expect(werte.map(w => w.fahrbahn)).toEqual([11, 10])
  })
  it('heute: je Segment Lage, Nummer und der Querschnitt von heute dieses Segments, ohne Status', () => {
    const sec = abschnitt()
    const d = planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern')
    expect(d.planung).toBeUndefined()
    expect(d.segmente.map(sg => [sg.id, sg.nr, Math.round(sg.s0), Math.round(sg.s1)])).toEqual([[21, '1.1', 0, 200], [22, '1.2', 200, 300]])
    for (const [i, sg] of d.segmente.entries()) {
      expect(sg.ausgang).toEqual(heuteJeSegment(sec, zeilen[i], segmentAv.get(sg.id), 'bern').a0.teile)
      expect([sg.status, sg.planText, sg.note]).toEqual([undefined, undefined, undefined])
      expect(sg.spuren).toBeUndefined()   // Testsegmente ohne Spurangaben
    }
    expect(d.segmente[0].ausgang).not.toEqual(d.segmente[1].ausgang)   // eigene Fahrbahn je Segment (11 bzw. 10 m)
    expect(d.segmente[0].av?.fahrbahn).toBe(11)
  })
  it('Planung: Konzept im breiten Segment, Abweichung mit Grund im schmalen; Bänder je Segment', () => {
    const sec = abschnitt({ aufteilung: planVs(2.5) })
    const d = planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern', true)
    expect(d.planung).toBe(true)
    const [s1, s2] = d.segmente
    expect([s1.status, s2.status]).toEqual(['konzept', 'abweichung'])
    expect(s1.planText).toBe('Konzept: Velostreifen beidseitig 2,50 m')
    expect(velo(s1.ausgang)).toEqual([2.5, 2.5])
    expect(s2.planText).toBe('Konzept braucht 11,00 m, Fahrbahn 10,00 m → Velostreifen markieren beidseitig 2,00 m')
    expect(velo(s2.ausgang)).toEqual([2, 2])
    expect(s1.note).toBeGreaterThan(0)
    expect(s2.spuren).toBeUndefined()
    // dieselbe Planung wie planungAllerSegmente
    const p = planungAllerSegmente(sec, zeilen.map(z => { const h = heuteJeSegment(sec, z, segmentAv.get(z.c.id), 'bern')
      return { candId: z.c.id, len: z.c.len, sec: h.sec, a0: h.a0 } }), 'bern')!
    expect(d.segmente.map(sg => sg.ausgang)).toEqual(p.map(x => x.aufteilung!.teile))
    expect(d.segmente.map(sg => sg.note)).toEqual(p.map(x => x.note))
  })
  // Prüfung 13.11.2026 abends: die Pläne des Berichts übernehmen die Wahl je Segment (section.segmentPlanung)
  it('Planung mit Wahl je Segment: Bänder der gewählten Abweichung, gleich wie planungAllerSegmente', () => {
    const sec0 = abschnitt({ aufteilung: planVs(2.5) })
    const ein = (sec: Section) => zeilen.map(z => { const h = heuteJeSegment(sec, z, segmentAv.get(z.c.id), 'bern')
      return { candId: z.c.id, len: z.c.len, sec: h.sec, a0: h.a0, ...minVon(h) } })
    const p0 = planungAllerSegmente(sec0, ein(sec0), 'bern')!
    // im breiten Segment 1.1 (Konzept passt) eine Abweichung wählen, die nicht die automatische ist
    const w = p0[0].varianten.find(v => !v.konzept && v.abstand > 0)!
    expect(w).toBeDefined()
    const sec = { ...sec0, segmentPlanung: { 21: { variante: w.text } } }
    const p = planungAllerSegmente(sec, ein(sec), 'bern')!
    expect([p[0].status, p[0].text]).toEqual(['abweichung', w.text])
    for (const modus of ['planung', 'aenderung'] as const) {
      const d = planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern', modus)
      expect(d.segmente[0].status).toBe('abweichung')
      expect(d.segmente[0].planText).toBe(w.text)
      expect(d.segmente.map(sg => sg.ausgang)).toEqual(p.map(x => x.aufteilung!.teile))
      expect(d.segmente[0].ausgang).not.toEqual(p0[0].aufteilung!.teile)   // nicht mehr das Konzept
    }
  })
  it('Planung ohne Konzept (keine Planung bzw. wie heute): Bänder von heute, Status «offen» mit Hinweis', () => {
    const sec = abschnitt()
    const heute = planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern')
    const d = planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern', true)
    expect(d.segmente.map(sg => sg.status)).toEqual(['offen', 'offen'])
    expect(d.segmente[0].planText).toMatch(/kein Konzept/)
    expect(d.segmente.map(sg => sg.ausgang)).toEqual(heute.segmente.map(sg => sg.ausgang))
    expect(d.segmente.map(sg => sg.note)).toEqual([null, null])
  })
  // Drei Pläne (seit 13.11.2026, Plan «Drei Pläne», P2): Parkierung heute beidseits (von Hand), Konzept mit Velostreifen auf Seite B
  // (die Vorlage plB hat ihre Parkreihe am Rand A; die Parkierung des Konzepts gilt im Segment nicht, sie folgt dem Platz des Segments;
  // Codeprüfung 16.11.2026, VC45: der Kommentar nannte die Parkierung auf Seite B): im breiten Segment 1.1 hebt die Planung die
  // Parkierung A auf, im schmalen 1.2 beide Seiten
  describe('drei Pläne: Parkfelder im Plan der Planung und im Änderungsplan', () => {
    const hz = (c: Cand) => zeile({ ...c, hand: { parken: { rechts: true, links: true } } } as Cand)
    const zs = [hz(c1), hz(c2)]
    const plB: Aufteilung = { fahrbahn: 11, teile: [{ art: 'Trottoir', breite: 2 }, { art: 'Velostreifen', breite: 1.8 },
      { art: 'Fahrspur', breite: 3.2 }, { art: 'Fahrspur', breite: 3.2 }, { art: 'Parkierung', breite: 2 }, { art: 'Trottoir', breite: 2 }], herkunft: 'vorschlag' }
    const sec = abschnitt({ aufteilung: plB })
    // q wie in der Abwicklung (Seite A rechts der Achse nach Osten = Süden): darum hier im Rechteck in LV95 gespiegelt
    const feld = (x0: number, x1: number, q0: number, q1: number, anzahl?: number) => ({ art: 'park', ringe: [rechteck(x0, -q0, x1, -q1)], ...(anzahl != null ? { anzahl } : {}) })
    const park = flaechenAbwickeln([
      feld(20, 50, 3.6, 5.5, 5),      // 1.1 Seite A (aufgehoben)
      feld(20, 50, -5.5, -3.6, 5),    // 1.1 Seite B (bleibt)
      feld(60, 72, 3.6, 5.5, 2),      // 1.1 Seite A, zweite Gruppe (aufgehoben)
      feld(100, 106, -1, 1),          // über der Achse (bleibt immer)
      feld(195, 215, 3.6, 5.5, 3),    // über der Segmentgrenze, Mitte 205 → 1.2 Seite A (aufgehoben)
      feld(220, 250, -5.5, -3.6),     // 1.2 Seite B ohne Anzahl (aufgehoben)
      // seit 13.11.2026 (Prüfung Änderungsplan): Feld neben der Fahrbahn (Seitenstrasse, Mitte q 9 > Bord 5,5 + 1) bleibt
      feld(120, 140, 8, 10, 4),       // 1.1 Seite A, ausserhalb des Bords (bleibt)
    ], f => f.art, ab)
    const bestandP = { ...bestand, park }
    const sMitte = (f: { ringe: [number, number][][] }) => Math.round((Math.min(...f.ringe[0].map(p => p[0])) + Math.max(...f.ringe[0].map(p => p[0]))) / 2)
    it('Querschnitt heute mit Parkierung beidseits, Planung: 1.1 nur noch Parkierung B, 1.2 keine', () => {
      const d = planDatenVon(sec, bestandP, zs, segmentAv, nummern, 'bern', 'planung')
      const pk = (t?: Teil[]) => (t ?? []).filter(x => x.art === 'Parkierung').length
      expect(d.segmente.map(sg => pk(sg.ausgang))).toEqual([1, 0])
      expect([d.modus, d.planung]).toEqual(['planung', true])
    })
    it('Plan «Planung» ohne die Parkfelder der aufgehobenen Seite, mit denen der bleibenden und über der Achse', () => {
      const d = planDatenVon(sec, bestandP, zs, segmentAv, nummern, 'bern', 'planung')
      expect(d.park.map(sMitte)).toEqual([35, 103, 130])
      expect(d.park.map(f => parkSeite(f))).toEqual(['B', null, 'A'])
      // true wie bisher = 'planung'
      expect(planDatenVon(sec, bestandP, zs, segmentAv, nummern, 'bern', true).park).toEqual(d.park)
      // Bestand: alle Felder
      expect(planDatenVon(sec, bestandP, zs, segmentAv, nummern, 'bern').park).toHaveLength(7)
    })
    it('Plan «Änderungen»: alle Parkfelder, je Segment Änderungen, wegfallende Parkfelder und Kurzbilanz', () => {
      const d = planDatenVon(sec, bestandP, zs, segmentAv, nummern, 'bern', 'aenderung')
      expect([d.modus, d.planung]).toEqual(['aenderung', true])
      expect(d.park).toHaveLength(7)
      const [s1, s2] = d.segmente
      expect(s1.ausgangHeute).toEqual(heuteJeSegment(sec, zs[0], segmentAv.get(21), 'bern').a0.teile)
      expect(s1.aenderungen!.filter(a => a.status === 'entfernt').map(a => [a.teil.art, a.seite])).toEqual([['Parkierung', 'A']])
      expect(s1.aenderungen!.filter(a => a.status === 'neu').map(a => [a.teil.art, a.seite])).toEqual([['Sicherheitsstreifen', 'B'], ['Velostreifen', 'B']])
      expect(s1.parkWeg!.A.map(g => [Math.round(g.s0), Math.round(g.s1), g.text])).toEqual([[20, 50, '− 5 PP'], [60, 72, '− 2 PP']])
      expect(s1.parkWeg!.B).toEqual([])
      // das Feld neben der Fahrbahn (130 m, 4 PP) zählt nicht; Kurzbilanz seit 13.11.2026 mit Kurznamen und «alt → neu»
      expect(s1.kurzbilanz).toBe('− 7 PP A · + SS B 0,80 · + VS B 1,80 · FS B 3,60 → 3,25 · FS A 3,60 → 3,25 · − P A')
      expect(s2.parkWeg!.A.map(g => [Math.round(g.s0), Math.round(g.s1), g.text])).toEqual([[195, 215, '− 3 PP']])
      expect(s2.parkWeg!.B.map(g => g.text)).toEqual(['Parkierung aufgehoben'])
      expect(s2.kurzbilanz).toMatch(/^− mind\. 3 PP · \+ VS B 1,80/)   // beide Seiten: Summe, B ohne Zahl
    })
  })
  it('Segmente nach der Station geordnet, auch in umgekehrter Reihenfolge übergeben', () => {
    const d = planDatenVon(abschnitt(), bestand, [...zeilen].reverse(), segmentAv, nummern, 'bern')
    expect(d.segmente.map(sg => sg.id)).toEqual([21, 22])
  })
  // Planungsbericht (seit 12.11.2026, Etappe E7): dieselbe Rechnung wie planungAllerSegmente, mit Nummer, Lage und Fahrbahn
  const heuteListe = (sec: Section) => zeilen.map(z => ({ z, heute: heuteJeSegment(sec, z, segmentAv.get(z.c.id), 'bern') }))
  it('segmentBerichtDaten: Konzept und Abweichung je Segment, Nummer, Lage aus dem Plan, Fahrbahn des Segments, Noten', () => {
    const sec = abschnitt({ aufteilung: planVs(2.5) })
    const plan = planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern')
    const g = segmentBerichtDaten(sec, heuteListe(sec), 'bern', undefined, nummern, plan.segmente)
    expect(g.map(x => [x.nr, x.wayId, x.len, x.status, x.fahrbahn])).toEqual([['1.1', 21, 200, 'konzept', 11], ['1.2', 22, 100, 'abweichung', 10]])
    expect(g.map(x => [Math.round(x.s0!), Math.round(x.s1!)])).toEqual([[0, 200], [200, 300]])
    expect(g[0].text).toBe('Konzept: Velostreifen beidseitig 2,50 m')
    expect(g[1].grund).toBe('Konzept braucht 11,00 m, Fahrbahn 10,00 m')
    expect(velo(g[1].planung!)).toEqual([2, 2])
    const p = planungAllerSegmente(sec, heuteListe(sec).map(x => ({ candId: x.z.c.id, len: x.z.c.len, sec: x.heute.sec, a0: x.heute.a0 })), 'bern')!
    expect(g.map(x => x.planung)).toEqual(p.map(x => x.aufteilung!.teile))
    expect(g.map(x => [x.noteHeute, x.notePlan])).toEqual(p.map(x => [x.noteHeute, x.note]))
    expect(g.map(x => x.heute)).toEqual(heuteListe(sec).map(x => x.heute.a0.teile))
  })
  it('segmentBerichtDaten: ohne Konzept Status «offen», Planung null, Note heute je Segment; ohne Segmente leer; ohne Plan keine Lage', () => {
    const sec = abschnitt()
    const g = segmentBerichtDaten(sec, heuteListe(sec), 'bern')
    expect(g.map(x => [x.nr, x.status, x.planung, x.notePlan])).toEqual([['1', 'offen', null, null], ['2', 'offen', null, null]])
    expect(g[0].text).toMatch(/kein Konzept/)
    expect(g[0].noteHeute).not.toBeNull()
    expect(g[0].s0).toBeUndefined()
    expect(segmentBerichtDaten(sec, [], 'bern')).toEqual([])
  })
})

// Schritt 1 je Segment (seit 12.11.2026, Etappe E5): Summen aus den Teilen und Segment an einer Station (Querschnitt am Luftbild)
describe('Querschnitt von heute je Segment aus der Liste (querschnittSummen, segmentQuerschnittAus)', () => {
  const teile: Teil[] = [
    { art: 'Trottoir', breite: 2.4 }, { art: 'Parkierung', breite: 2 }, { art: 'Velostreifen', breite: 1.5 },
    { art: 'Fahrspur', breite: 3.25 }, { art: 'Fahrspur', breite: 3.25 }, { art: 'Velostreifen', breite: 1.5, angenommen: true },
    { art: 'Gruen', breite: 1.1 }, { art: 'Trottoir', breite: 2.35 },
  ]
  it('Fahrbahn = Summe der Fahrbahnteile, Seitenraum = Summe der übrigen, auf Zentimeter', () => {
    expect(querschnittSummen(teile)).toEqual({ fahrbahn: 11.5, seitenraum: 5.85 })
  })
  it('leere Breiten zählen nicht; ohne Teile null', () => {
    expect(querschnittSummen([{ art: 'Fahrspur', breite: NaN }, { art: 'Fahrspur', breite: 3.1 }, { art: 'Haltestelle', breite: NaN }]))
      .toEqual({ fahrbahn: 3.1, seitenraum: 0 })
    expect(querschnittSummen([])).toEqual({ fahrbahn: 0, seitenraum: 0 })
  })
  it('Querschnitt des Segments: aWay, Teile ohne «angenommen», Summen; die Liste selbst bleibt unverändert', () => {
    const q = segmentQuerschnittAus(teile, 'links')
    expect(q.aWay).toBe('links')
    expect([q.fahrbahn, q.seitenraum]).toEqual([11.5, 5.85])
    expect(q.teile.some(t => 'angenommen' in t)).toBe(false)
    expect(q.teile.map(t => t.breite)).toEqual(teile.map(t => t.breite))
    expect(teile[5].angenommen).toBe(true)
  })
  it('gelesen über heuteJeSegment: Teile, Fahrbahn und Seitenraum genau wie gesetzt (Herkunft «hand»)', () => {
    const c = cand(2, 200, 300)
    const z: SegmentZeile = { ...zeile(c), c: { ...c, hand: { querschnitt: segmentQuerschnittAus(teile, 'rechts') } } }
    const h = heuteJeSegment(abschnitt(), z, undefined, 'bern')
    expect(h.quelle).toBe('hand')
    expect([h.a0.fahrbahn, h.a0.seitenraum]).toEqual([11.5, 5.85])
    expect(h.a0.teile.map(t => t.art)).toEqual(teile.map(t => t.art))
  })
})

describe('Segment an einer Station (segmentBereiche, segmentAnStation)', () => {
  // drei Segmente 0–100, 100–160, 160–250 m entlang der x-Achse, Achse aus den Segmenten in Streckenrichtung
  const lv = (x: number): P => zuLv95(pt(x).lat, pt(x).lon)
  const segs = [{ id: 31, punkte: [lv(0), lv(100)] }, { id: 32, punkte: [lv(100), lv(160)] }, { id: 33, punkte: [lv(160), lv(250)] }]
  const ab = abwicklung(segs.map(x => x.punkte))
  const bereiche = segmentBereiche(ab, segs)
  it('Bereiche aus der Geometrie (Station von–bis)', () => {
    expect(bereiche.map(b => b.candId)).toEqual([31, 32, 33])
    expect(bereiche.map(b => [Math.round(b.s0), Math.round(b.s1)])).toEqual([[0, 100], [100, 160], [160, 250]])
  })
  it('Station im Segment → dieses; an der Grenze das erste; davor und dahinter das nächste', () => {
    expect(segmentAnStation(50, bereiche)).toBe(31)
    expect(segmentAnStation(130, bereiche)).toBe(32)
    expect(segmentAnStation(249, bereiche)).toBe(33)
    expect(segmentAnStation(bereiche[0].s1, bereiche)).toBe(31)
    expect(segmentAnStation(-5, bereiche)).toBe(31)
    expect(segmentAnStation(300, bereiche)).toBe(33)
    expect(segmentAnStation(10, [])).toBeNull()
  })
  it('Klickpunkt neben der Achse (quer über die Strasse): Station des Fusspunkts', () => {
    const p = zuLv95(pt(130).lat + 8 / 111320, pt(130).lon)   // 8 m nördlich der Achse bei x = 130 m
    expect(segmentAnStation(ab.station(p).s, bereiche)).toBe(32)
  })
  it('Segmente in umgekehrter Reihenfolge übergeben: dieselbe Zuordnung (aus der Geometrie, nicht aus der Reihenfolge)', () => {
    const r = segmentBereiche(ab, [...segs].reverse())
    expect(segmentAnStation(50, r)).toBe(31)
    expect(segmentAnStation(200, r)).toBe(33)
  })
  it('Segment ohne Geometrie fällt weg', () => {
    expect(segmentBereiche(ab, [{ id: 9, punkte: [] }, segs[0]]).map(b => b.candId)).toEqual([31])
  })
})

// Hinweis des Nutzers 16.11.2026: beim Spurabbau gehen die Pfeile der aufgehobenen Spur auf die verbleibende über
describe('ohneAbbiegespuren: Pfeile zusammenführen', () => {
  it('«geradeaus» und «links-geradeaus» → eine Spur «links-geradeaus»', () => {
    const a = { art: 'Fahrspur' as const, breite: 3, richtung: 'A' as const, markierung: 'geradeaus' as const }
    const b = { art: 'Fahrspur' as const, breite: 3, richtung: 'A' as const, markierung: 'links-geradeaus' as const }
    const z = new Map()
    const xs = ohneAbbiegespuren([a, b], 1, z)
    expect(xs.length).toBe(1)
    expect(z.get(xs[0])).toBe('links-geradeaus')
  })
  it('Abbiegespur «links» und Spur «geradeaus» → «links-geradeaus»; ohne Markierung bleibt ohne', () => {
    const g = { art: 'Fahrspur' as const, breite: 3, markierung: 'geradeaus' as const }, l = { art: 'Fahrspur' as const, breite: 3, markierung: 'links' as const }
    const z = new Map()
    expect(z.get(ohneAbbiegespuren([g, l], 1, z)[0])).toBe('links-geradeaus')
    const k = { art: 'Fahrspur' as const, breite: 3 }, z2 = new Map()
    expect(z2.get(ohneAbbiegespuren([k, l], 1, z2)[0])).toBeUndefined()
  })
})

// Hinweis des Nutzers 16.11.2026 (Kirchenfeldstrasse): mit Mittelinsel bekommen die Spuren der Planung Richtung und Pfeile von heute
describe('spurenUebertragen mit Mittelinsel', () => {
  const fs = (richtung: 'A' | 'B', markierung?: Teil['markierung']): Teil => ({ art: 'Fahrspur', breite: 3, richtung, ...(markierung ? { markierung } : {}) })
  const a0: Aufteilung = { fahrbahn: 12, teile: [fs('B', 'geradeaus'), fs('A', 'geradeaus'), fs('A', 'links-geradeaus')] }
  const plan: Aufteilung = { fahrbahn: 12, teile: [{ art: 'Velostreifen', breite: 2.5 }, { art: 'Fahrspur', breite: 3.5 }, { art: 'Mittelinsel', breite: 2 },
    { art: 'Fahrspur', breite: 3.5 }, { art: 'Velostreifen', breite: 2.5 }] }
  it('eine Spur je Richtung: die zwei Spuren A von heute gehen in eine «links-geradeaus» über', () => {
    const r = spurenUebertragen(plan, a0, { A: 1 })
    expect(r.teile.filter(t => t.art === 'Fahrspur').map(t => [t.richtung, t.markierung])).toEqual([['B', 'geradeaus'], ['A', 'links-geradeaus']])
    expect(r.teile.map(t => t.breite)).toEqual(plan.teile.map(t => t.breite))
  })
  it('ohne aufgehobene Spur ebenso (die Planung hat weniger Spuren als heute)', () => {
    const r = spurenUebertragen(plan, a0)
    expect(r.teile.filter(t => t.art === 'Fahrspur').map(t => t.markierung)).toEqual(['geradeaus', 'links-geradeaus'])
  })
})
