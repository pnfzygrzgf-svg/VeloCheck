// Schutzinsel als punktuelle Engstelle (seit 14.11.2026, Plan Ablauf Bestand/Planung K1, Entscheide 1, 2 und 13; Abnahmetest 4 aus
// K7): Inseln bis 12 m gehören nicht zum Normalquerschnitt; je Segment die Restbreite der Fahrbahn neben jeder Insel je Richtung aus
// der gemessenen freien Breite (Schwerpunkt und Inselenden, Minimum), als Hinweis im Kasten und Bericht und als Klammer im Plan
import { describe, expect, it, vi } from 'vitest'
// SegmentPlanKasten zieht über Planung/VeloMap Leaflet nach (ohne Browser nicht ladbar); gebraucht werden nur die Farben
vi.mock('./VeloMap', () => ({ AV_FARBEN: {}, PARK_FARBE: '#000', PARKVERBOT_FARBE: '#000', ZWEIRAD_FARBE: '#000' }))
vi.mock('./Info', () => ({ default: () => null, infoText: (t: unknown) => t }))
import { renderToStaticMarkup } from 'react-dom/server'
import { mittelinselnAlle, mittelinsel } from './breitenmessung'
import { segmentWerteAlle, inselDesAbschnitts, type SegmentAv } from './segmentwerte'
import { heuteJeSegment, inselEngstellen, inselKurzText, minVon, planDatenVon, planungAllerSegmente, planungJeSegment, segmentBerichtDaten, vorschlagMitAbdeckung,
  konzeptVon, type SegmentEingabe, type SegmentInsel } from './segmentplanung'
import { aufteilungAusVorschlag, eingabenVon } from './vorschlag'
import { SCHUTZINSEL_MAX_M, startAufteilung, type Aufteilung, type Teil } from './aufteilung'
import { INSEL_GRAU, NEU_ROT, PlanSvg, Zeichenerklaerung, type PlanDaten } from './Bestandsplan'
import { SegmentPlanKasten } from './SegmentPlanKasten'
import { abwicklung, flaechenAbwickeln, fahrbahnraender, type Rand } from './bestand'
import { candToSection, type Section } from './strecke'
import { zuLv95, zuWgs, type P } from './lv95'
import type { AvFlaeche } from './av'
import type { Cand } from './VeloMap'
import type { SegmentZeile } from './SegmentTabelle'

// ── Laubeggstrasse (Befund 1.1): way 1496518682 ohne Insel (150 m), way 1496518681 mit einer Insel 2,10 × 7 m (100 m). Fahrbahn
// 9,80 m; an der Insel 10,10 m: Seite A (rechts, Süden) frei 4,02, Insel 2,10, Seite B (Norden) frei 3,98. Achse nach Osten.
const E0 = 2600000, N0 = 1200000
const lv = (x: number, q = 0): P => [E0 + x, N0 + q]
const wgs = (x: number) => zuWgs(E0 + x, N0)
const ring = (pts: [number, number][]): P[] => [...pts, pts[0]].map(([x, q]) => lv(x, q))
const inselRing = ring([[200, -1.0], [207, -1.0], [207, 1.1], [200, 1.1]])
const strasseRing = ring([[0, -4.9], [195, -4.9], [195, -5.02], [212, -5.02], [212, -4.9], [250, -4.9], [250, 4.9], [212, 4.9], [212, 5.08],
  [195, 5.08], [195, 4.9], [0, 4.9]])
const av: AvFlaeche[] = [{ art: 'Strasse_Weg', ringe: [strasseRing, inselRing] }, { art: 'Verkehrsinsel', ringe: [inselRing] }]
const cand = (id: number, x0: number, x1: number): Cand =>
  ({ id, wayId: id, ist: 'Radstreifen', breite: 1.5, len: x1 - x0, name: 'Laubeggstrasse', geom: [wgs(x0), wgs(x1)], selected: true })
const zeile = (c: Cand): SegmentZeile => ({ c, sec: candToSection(c, true), aWay: 'rechts' })
const zA = zeile(cand(1496518682, 0, 150)), zB = zeile(cand(1496518681, 150, 250))
const achsen = [zA, zB].map(z => z.c.geom.map(p => zuLv95(p.lat, p.lon)))
const werte = segmentWerteAlle(achsen, av)
const segmentAv = new Map([[zA.c.id, werte[0]], [zB.c.id, werte[1]]])
const s0 = candToSection(cand(1, 0, 250), true)
// Tempo 30, Velostreifen beidseits 1,50 m, zweirichtig, Velohauptroute
const laubegg = (zs: SegmentZeile[]): Section => ({ ...s0, dtv: 4000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 9.8, candIds: zs.map(z => z.c.id),
  mittelinsel: inselDesAbschnitts(zs.map(z => segmentAv.get(z.c.id)!.insel)), quelle: { ...s0.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' } })
const eingabe = (sec: Section, zs: SegmentZeile[]): SegmentEingabe[] => zs.map(z => {
  const h = heuteJeSegment(sec, z, segmentAv.get(z.c.id), 'bern')
  return { candId: z.c.id, len: z.c.len, sec: h.sec, a0: h.a0, ...minVon(h) }
})

describe('Laubeggstrasse in der Bedienfolge des Nutzers (Abnahmetest 4)', () => {
  it('Messung: Insel nur im zweiten Segment, freie Breite je Seite A/B, Station im Segment', () => {
    expect(werte[0].insel).toBeNull()
    expect(werte[1].insel).toEqual({ breite: 2.1, laenge: 7, fahrbahn: 10.1, anzahl: 1 })   // die längste ohne frei/Lage (wie bisher)
    expect(werte[1].inseln?.[0]).toMatchObject({ frei: { a: 4.02, b: 3.98, n: 3 } })
    expect(werte[1].inseln?.[0].station).toBeGreaterThanOrEqual(50)
    expect(werte[1].inseln?.[0].station).toBeLessThanOrEqual(57)
  })
  it('zuerst nur way 1496518682: Vorschlag; dann way 1496518681 mit der Insel dazu: Vorschlag bleibt, Engstelle am zweiten Way', () => {
    const sec1 = laubegg([zA])
    expect(sec1.mittelinsel).toBeNull()
    const r1 = vorschlagMitAbdeckung(sec1, eingabe(sec1, [zA]), 9.8)
    expect(r1.v.erreicht).toBe(true)
    expect(r1.konzeptVoll).toBe(true)
    // Segment mit der Insel dazu: der Abschnitt kennt die Insel, rechnet aber im Normalquerschnitt (bis 13.11.2026: 8,00 m, kein Vorschlag)
    const sec2 = laubegg([zA, zB])
    expect(sec2.mittelinsel).toMatchObject({ breite: 2.1, laenge: 7 })
    expect(sec2.mittelinsel!.laenge).toBeLessThanOrEqual(SCHUTZINSEL_MAX_M)
    expect([eingabenVon(sec2).insel, eingabenVon(sec2).fahrbahn]).toEqual([0, 9.8])
    const seg = eingabe(sec2, [zA, zB])
    expect(seg[1].a0.teile.some(t => t.art === 'Mittelinsel')).toBe(false)
    expect(seg[1].a0.fahrbahn).toBe(9.8)
    const r2 = vorschlagMitAbdeckung(sec2, seg, 9.8)
    expect(r2.v.erreicht).toBe(true)
    expect(r2.v.text).toBe(r1.v.text)
    expect(r2.konzeptVoll).toBe(true)
    expect(r2.abdeckung.get(r2.v.text)?.nicht).toEqual([])
    // Vorschlag übernehmen → Planung je Segment: im zweiten Segment Konzept mit der Restbreite je Richtung neben der Insel
    const aufteilung = aufteilungAusVorschlag(sec2, startAufteilung(sec2), r2.v, null)!
    expect(aufteilung.teile.some(t => t.art === 'Mittelinsel')).toBe(false)
    const sec = { ...sec2, aufteilung }
    const p = planungAllerSegmente(sec, seg)!
    expect(p.map(x => x.status)).toEqual(['konzept', 'konzept'])
    expect(p[0].inseln).toBeUndefined()
    const i = p[1].inseln![0]
    // Planung: Velostreifen 1,80 je Seite → Restfahrbahn neben der Insel 4,02 − 1,80 und 3,98 − 1,80; mit dem befahrbaren Velostreifen
    // 4,02 bzw. 3,98 m, über dem Mindestmass 3,00 (Regel des Nutzers 14.11.2026): keine rote Klammer
    expect(p[1].aufteilung!.teile.filter(t => t.art === 'Velostreifen').map(t => t.breite)).toEqual([1.8, 1.8])
    expect(i).toMatchObject({ nr: 'I1', laenge: 7, breite: 2.1, frei: { a: 4.02, b: 3.98 }, rest: { a: 2.22, b: 2.18 }, spuren: { a: 1, b: 1 },
      mindest: { a: 3, b: 3 }, velo: { a: 1.8, b: 1.8 }, durchfahrt: { a: 4.02, b: 3.98 }, unterMin: { a: false, b: false }, querschnitte: 3 })
    expect(p[1].hinweis).toBe(`Insel I1 2,10 × 7 m bei ${i.s} m: Velostreifen läuft weiter, Autos dürfen ihn befahren; Restfahrbahn neben der Insel Richtung A 2,22 m, befahrbar mit Velostreifen 4,02 m; `
      + 'Richtung B 2,18 m, befahrbar mit Velostreifen 3,98 m (Mindestmass 3,00 m; örtlich gemessen an drei Querschnitten)')
    // Bericht: derselbe Hinweis je Segment
    const bericht = segmentBerichtDaten(sec, [zA, zB].map(z => ({ z, heute: heuteJeSegment(sec, z, segmentAv.get(z.c.id), 'bern') })), 'bern')
    expect(bericht[1].hinweis).toBe(p[1].hinweis)
    expect(bericht[0].hinweis).toBeUndefined()
    // Kasten «Planung je Segment»: Hinweis beim Status Konzept
    const html = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={seg} plaene={p} city="bern" massstabCm={1500} rA={null} rB={null} />)
    expect(html).toContain('Velostreifen läuft weiter, Autos dürfen ihn befahren; Restfahrbahn neben der Insel Richtung A 2,22 m, befahrbar mit Velostreifen 4,02 m; Richtung B 2,18 m')
    expect(html.match(/vrc-sp-chip konzept/g)).toHaveLength(2)
  })
  it('Plan der Planung und der Änderungen: Klammer je Seite über die Insellänge, grau (mit dem Velostreifen über dem Mindestmass); Bestand ohne', () => {
    const sec2 = laubegg([zA, zB])
    const seg = eingabe(sec2, [zA, zB])
    const v = vorschlagMitAbdeckung(sec2, seg, 9.8).v
    const sec = { ...sec2, aufteilung: aufteilungAusVorschlag(sec2, startAufteilung(sec2), v, null)! }
    const ab = abwicklung(achsen)
    const flaechen = flaechenAbwickeln(av, f => f.art, ab)
    const bestand = { ab, flaechen, park: [], raender: fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge), osm: null }
    for (const modus of ['planung', 'aenderung'] as const) {
      const d = planDatenVon(sec, bestand, [zA, zB], segmentAv, undefined, 'bern', modus)
      const sg = d.segmente.find(x => x.id === zB.c.id)!
      expect(d.segmente.find(x => x.id === zA.c.id)!.inselEngstellen).toBeUndefined()
      expect(sg.inselEngstellen).toHaveLength(2)
      const [a, b] = sg.inselEngstellen!
      expect(a).toMatchObject({ seite: 'A', unterMin: false, text: 'Insel I1 · Richtung A: Restfahrbahn 2,22 m, mit Velostreifen 4,02 m (Mindestmass 3,00 m)' })
      expect(b).toMatchObject({ seite: 'B', unterMin: false, text: 'Insel I1 · Richtung B: Restfahrbahn 2,18 m, mit Velostreifen 3,98 m (Mindestmass 3,00 m)' })
      expect(a.s1 - a.s0).toBeCloseTo(7, 5)
      const st = ab.station(werte[1].inseln![0].c).s
      expect((a.s0 + a.s1) / 2).toBeCloseTo(st, 1)
      const html = renderToStaticMarkup(<PlanSvg d={d} k={5} />)
      expect(html.match(/class="plan-insel-engstelle"/g)).toHaveLength(2)
      expect(html).toContain('Insel I1 · Richtung A: Restfahrbahn 2,22 m, mit Velostreifen 4,02 m (Mindestmass 3,00 m)')
      expect(html).toMatch(new RegExp(`class="plan-insel-engstelle"><title>Insel I1 2,10 × 7 m[^<]*</title><polyline[^>]*stroke="${INSEL_GRAU}"`))
      expect(html).not.toMatch(new RegExp(`class="plan-insel-engstelle"><title>[^<]*</title><polyline[^>]*stroke="${NEU_ROT}"`))
    }
    const bestandPlan = planDatenVon(sec, bestand, [zA, zB], segmentAv, undefined, 'bern')
    expect(bestandPlan.segmente.every(x => !x.inselEngstellen)).toBe(true)
    expect(renderToStaticMarkup(<PlanSvg d={bestandPlan} k={5} />)).not.toContain('plan-insel-engstelle')
  })
})

// Segment aus Werten (ohne Geometrie): Fahrbahn 10 m, Velostreifen 1,50 m beidseits, Tempo 30
const c9 = cand(900, 0, 100)
const sec9 = (extra: Partial<Section> = {}): Section => ({ ...laubegg([]), fahrbahnbreite: 10, candIds: [900], mittelinsel: null, ...extra })
const insel = (x: Partial<NonNullable<SegmentAv['inseln']>[number]> = {}): NonNullable<SegmentAv['inseln']>[number] =>
  ({ breite: 2, laenge: 7, fahrbahn: 12, anzahl: 0, c: lv(50), frei: { a: 5, b: 2.5, n: 3 }, station: 50, ...x })
const plan9 = (av9: SegmentAv, hand?: Cand['hand'], sec = sec9()) => {
  const z = zeile({ ...c9, ...(hand ? { hand } : {}) })
  const h = heuteJeSegment(sec, z, av9, 'bern')
  const seg: SegmentEingabe = { candId: 900, len: 100, sec: h.sec, a0: h.a0, ...minVon(h) }
  const vs: Aufteilung = { fahrbahn: 10, teile: [{ art: 'Velostreifen', breite: 1.8 }, { art: 'Fahrspur', breite: 3.2 }, { art: 'Fahrspur', breite: 3.2 },
    { art: 'Velostreifen', breite: 1.8 }] }
  const s = { ...sec, aufteilung: vs }
  return { h, seg, p: planungJeSegment(s, konzeptVon(s, vs)!, seg, undefined, 'bern', undefined, false) }
}

describe('Schutzinseln je Segment', () => {
  it('asymmetrische Insel: Restbreite je Richtung aus der wirklichen Lage, nicht pauschal halbiert', () => {
    const { p } = plan9({ fahrbahn: 10, insel: { breite: 2, laenge: 7, fahrbahn: 12, anzahl: 1 }, inseln: [insel()] })
    expect(p.status).toBe('konzept')
    expect(p.inseln).toHaveLength(1)
    // B: frei 2,50 − Velostreifen 1,80 = Restfahrbahn 0,70; auch mit dem Velostreifen nur 2,50 m befahrbar, unter 3,00 → rot
    expect(p.inseln![0]).toMatchObject({ frei: { a: 5, b: 2.5 }, rest: { a: 3.2, b: 0.7 }, durchfahrt: { a: 5, b: 2.5 }, unterMin: { a: false, b: true } })
    expect(p.hinweis).toBe('Insel I1 2,00 × 7 m bei 50 m: Velostreifen läuft weiter, Autos dürfen ihn befahren; Restfahrbahn neben der Insel Richtung A 3,20 m, befahrbar mit Velostreifen 5,00 m; '
      + 'Richtung B 0,70 m, befahrbar mit Velostreifen 2,50 m (Mindestmass 3,00 m; örtlich gemessen an drei Querschnitten)')
  })
  it('zwei Inseln im Segment: beide als Engstelle, Nummern wie Tabelle und Plan; die Aufteilung bleibt', () => {
    const av9: SegmentAv = { fahrbahn: 10, insel: { breite: 2.4, laenge: 9, fahrbahn: 12, anzahl: 2 },
      inseln: [insel({ station: 20 }), insel({ breite: 2.4, laenge: 9, c: lv(80), frei: { a: 3.6, b: 3.5, n: 2 }, station: 80 })] }
    const { h, p } = plan9(av9)
    expect(h.inseln?.map(i => i.nr)).toEqual(['I1', 'I2'])
    expect(p.inseln?.map(i => [i.rest.a, i.rest.b])).toEqual([[3.2, 0.7], [1.8, 1.7]])
    expect(p.hinweis).toContain('Insel I1 2,00 × 7 m bei 20 m: ')
    expect(p.hinweis).toContain(' · Insel I2 2,40 × 9 m bei 80 m: Velostreifen läuft weiter, Autos dürfen ihn befahren; Restfahrbahn neben der Insel Richtung A 1,80 m, befahrbar mit Velostreifen 3,60 m; '
      + 'Richtung B 1,70 m, befahrbar mit Velostreifen 3,50 m (Mindestmass 3,00 m; örtlich gemessen an zwei Querschnitten)')
    expect(p.aufteilung!.teile.map(t => t.breite)).toEqual([1.8, 3.2, 3.2, 1.8])
  })
  it('Insel über 12 m (20 m) bleibt im Querschnitt wie bisher: Element «Mittelinsel», keine Engstelle', () => {
    const lang = { breite: 2, laenge: 20, fahrbahn: 12, anzahl: 1 }
    const { h, p } = plan9({ fahrbahn: 10, insel: lang, inseln: [insel({ laenge: 20 })] })
    expect(h.inseln).toBeUndefined()
    expect(h.a0.teile.some(t => t.art === 'Mittelinsel')).toBe(true)
    expect(h.a0.fahrbahn).toBe(12)
    expect(eingabenVon(h.sec).insel).toBe(2)
    expect(p.inseln).toBeUndefined()
    expect(p.hinweis ?? '').not.toContain('Insel')
    // daneben eine kurze Insel im selben Segment: die Planung führt die lange als Element, darum auch für die kurze keine Engstelle
    const beide = plan9({ fahrbahn: 10, insel: lang, inseln: [insel({ laenge: 20 }), insel({ c: lv(80), station: 80 })] })
    expect(beide.h.inseln?.map(i => i.nr)).toEqual(['I2'])
    expect(beide.p.aufteilung?.teile.some(t => t.art === 'Mittelinsel')).toBe(true)
    expect(beide.p.inseln).toBeUndefined()
  })
  it('Insel von Hand ohne Lage: mittig angenommen, frei je Seite die halbe Fahrbahn; keine Klammer im Plan', () => {
    const { h, p } = plan9({ fahrbahn: 10, insel: null }, { insel: { breite: 1.5, laenge: 6 } })
    expect(h.inseln).toEqual([{ nr: 'I1', laenge: 6, breite: 1.5, frei: { a: 5, b: 5 }, lageAngenommen: true }])
    expect(p.inseln![0]).toMatchObject({ lageAngenommen: true, rest: { a: 3.2, b: 3.2 }, unterMin: { a: false, b: false } })
    expect(p.hinweis).toBe('Insel I1 1,50 × 6 m: Velostreifen läuft weiter, Autos dürfen ihn befahren; Restfahrbahn neben der Insel Richtung A 3,20 m, befahrbar mit Velostreifen 5,00 m; '
      + 'Richtung B 3,20 m, befahrbar mit Velostreifen 5,00 m (Mindestmass 3,00 m; Lage der Insel angenommen: mittig)')
    // von Hand gestrichen: keine Engstelle, auch wenn die AV eine kennt
    expect(plan9({ fahrbahn: 10, insel: { breite: 2, laenge: 7, fahrbahn: 12, anzahl: 1 }, inseln: [insel()] }, { insel: null }).p.inseln).toBeUndefined()
    // längere Insel von Hand: im Querschnitt wie bisher
    expect(plan9({ fahrbahn: 10, insel: null }, { insel: { breite: 1.5, laenge: 15 } }).h.inseln).toBeUndefined()
  })
  it('Restbreite: Parkierung zählt an der Insel nicht, Sicherheitsstreifen schon; zwei Spuren einer Richtung zusammen; Randstein rückt den Bord', () => {
    const x: SegmentInsel = { nr: 'I1', s: 30, laenge: 8, breite: 2, frei: { a: 7, b: 4.5 }, querschnitte: 3 }
    const T = (art: Teil['art'], breite: number, richtung?: 'A' | 'B'): Teil => ({ art, breite, ...(richtung ? { richtung } : {}) })
    const plan = [T('Trottoir', 2.5), T('Parkierung', 2), T('Sicherheitsstreifen', 0.5), T('Velostreifen', 1.5), T('Fahrspur', 3, 'B'),
      T('Fahrspur', 3, 'A'), T('Fahrspur', 3, 'A'), T('Velostreifen', 1.5), T('Trottoir', 2)]
    const [e] = inselEngstellen(plan, { A: 2, B: 2.15 }, [x], false)   // Trottoir heute A 2,00, B 2,15
    // B: 4,50 − 0,35 (Trottoir 2,15 → 2,50) − 0,50 − 1,50 = 2,15; A: 7,00 − 1,50 = 5,50 für zwei Spuren. Mit dem befahrbaren
    // Velostreifen 1,50 (nicht dem Sicherheitsstreifen): A 7,00 ≥ 6,00, B 3,65 ≥ 3,00 → nicht unter dem Mindestmass
    expect(e).toMatchObject({ rest: { a: 5.5, b: 2.15 }, spuren: { a: 2, b: 1 }, mindest: { a: 6, b: 3 }, velo: { a: 1.5, b: 1.5 },
      durchfahrt: { a: 7, b: 3.65 }, unterMin: { a: false, b: false } })
    expect(e.text).toBe('Insel I1 2,00 × 8 m bei 30 m: Velostreifen läuft weiter, Autos dürfen ihn befahren; Restfahrbahn neben der Insel Richtung A 2 Fahrspuren zusammen 5,50 m, befahrbar mit Velostreifen 7,00 m; '
      + 'Richtung B Fahrspur 2,15 m, befahrbar mit Velostreifen 3,65 m (Mindestmass Richtung A 6,00 m, Richtung B 3,00 m; örtlich gemessen an drei Querschnitten)')
    // Regel des Nutzers (14.11.2026): Velostreifen 1,80 läuft weiter, frei 3,20 → Restfahrbahn 1,40; Autos dürfen den Velostreifen
    // befahren, 3,20 m befahrbar ≥ 3,00 → kein Mangel. Ohne Velostreifen (Mischverkehr) zählt die Fahrspur allein
    const regel: SegmentInsel = { nr: 'I1', laenge: 6, breite: 2, frei: { a: 3.2, b: 3.2 }, querschnitte: 3 }
    const r = inselEngstellen([T('Velostreifen', 1.8), T('Fahrspur', 3, 'B'), T('Fahrspur', 3, 'A'), T('Velostreifen', 1.8)], {}, [regel], false)[0]
    expect([r.rest, r.durchfahrt, r.unterMin]).toEqual([{ a: 1.4, b: 1.4 }, { a: 3.2, b: 3.2 }, { a: false, b: false }])
    expect(inselKurzText(r, 'A')).toBe('Insel I1 · Richtung A: Restfahrbahn 1,40 m, mit Velostreifen 3,20 m (Mindestmass 3,00 m)')
    const misch = inselEngstellen([T('Fahrspur', 3, 'B'), T('Fahrspur', 3, 'A')], {}, [{ ...regel, frei: { a: 2.8, b: 3.2 } }], false)[0]
    expect([misch.durchfahrt, misch.unterMin]).toEqual([{ a: 2.8, b: 3.2 }, { a: true, b: false }])
    expect(misch.text).toContain('Fahrspur neben der Insel Richtung A 2,80 m, Richtung B 3,20 m')
    // Kernfahrbahn: die Insel teilt sie in je eine Spur; Einbahn: «Seite» statt «Richtung»
    const kern = inselEngstellen([T('Velostreifen', 1.8), T('Kernfahrbahn', 4.5), T('Velostreifen', 1.8)], {}, [x], false)[0]
    expect([kern.spuren, kern.rest]).toEqual([{ a: 1, b: 1 }, { a: 5.2, b: 2.7 }])
    expect(inselEngstellen([T('Fahrspur', 3), T('Fahrspur', 3), T('Velostreifen', 1.5)], {}, [x], true)[0].text)
      .toContain('Velostreifen läuft weiter, Autos dürfen ihn befahren; Restfahrbahn neben der Insel Seite A 5,50 m, befahrbar mit Velostreifen 7,00 m; Seite B Fahrspur 4,50 m')
    // Insel als Element der Planung: keine eigene Engstelle
    expect(inselEngstellen([T('Fahrspur', 3), T('Mittelinsel', 2), T('Fahrspur', 3)], {}, [x], false)).toEqual([])
  })
})

describe('Plan: Mittellinie über der Insel unterbrochen, Klammer mit Text', () => {
  // Gerade Achse 100 m, Bord ±5 m; Insel 7 m lang mit dem Schwerpunkt bei s 50 (Lücke der Mittellinie 45,5 bis 54,5)
  const abP = abwicklung([[[2600000, 1200000], [2600100, 1200000]]])
  const raender: Rand[] = Array.from({ length: 101 }, (_, s) => ({ s, links: -5, rechts: 5 }))
  const teile: Teil[] = [{ art: 'Velostreifen', breite: 1.8 }, { art: 'Fahrspur', breite: 3.2, richtung: 'B' }, { art: 'Fahrspur', breite: 3.2, richtung: 'A' },
    { art: 'Velostreifen', breite: 1.8 }]
  const avP = (inseln: NonNullable<SegmentAv['inseln']>): SegmentAv => ({ fahrbahn: 10, insel: inseln[0] ?? null, inseln })
  const daten = (modus: PlanDaten['modus'], mitInsel = true): PlanDaten => ({
    ab: abP, flaechen: [], park: [], raender, osm: null, modus, planung: modus !== 'bestand',
    segmente: [{ id: 1, wayId: 1, name: 'Teststrasse', s0: 0, s1: 100, nr: '1.1', ausgang: teile, status: 'konzept', planText: 'Konzept: Velostreifen beidseitig 1,80 m',
      av: avP(mitInsel ? [insel({ c: [2600050, 1200000] })] : []),
      ...(mitInsel ? { inselEngstellen: [
        { s0: 46.5, s1: 53.5, seite: 'A' as const, unterMin: false, text: 'Insel I1 · Richtung A: Fahrspur 3,20 m (Mindestmass 3,00 m)', titel: 'Insel I1 ganz' },
        { s0: 46.5, s1: 53.5, seite: 'B' as const, unterMin: true, text: 'Insel I1 · Richtung B: Fahrspur 0,70 m (Mindestmass 3,00 m)', titel: 'Insel I1 ganz' }] } : {}) }],
  })
  // x-Bereiche der Stücke der Mittellinie (SVG-Koordinaten)
  const mitte = (html: string) => [...html.matchAll(/class="plan-linie plan-linie-mitte" points="([^"]+)"/g)]
    .map(m => m[1].split(' ').map(p => +p.split(',')[0])).map(xs => [Math.min(...xs), Math.max(...xs)]).sort((a, b) => a[0] - b[0])
  it('Mittellinie: ohne Insel ein Stück, mit Insel zwei mit der Lücke Insellänge + 2 m (alle Pläne)', () => {
    expect(mitte(renderToStaticMarkup(<PlanSvg d={daten('planung', false)} k={5} />))).toHaveLength(1)
    for (const modus of ['bestand', 'planung', 'aenderung'] as const) {
      const st = mitte(renderToStaticMarkup(<PlanSvg d={daten(modus)} k={5} />))
      expect(st).toHaveLength(2)
      expect(st[1][0] - st[0][1]).toBeCloseTo(9 * 5, 0)   // (7 + 2) m bei 5 px/m
    }
  })
  it('Klammer je Seite: unter dem Mindestmass rot, sonst grau; ganzer Hinweis im Tooltip; nur Planung und Änderungen', () => {
    const html = renderToStaticMarkup(<PlanSvg d={daten('planung')} k={5} />)
    expect(html.match(/class="plan-insel-engstelle"/g)).toHaveLength(2)
    expect(html).toMatch(new RegExp(`class="plan-insel-engstelle"><title>Insel I1 ganz</title><polyline[^>]*stroke="${INSEL_GRAU}"`))
    expect(html).toMatch(new RegExp(`class="plan-insel-engstelle"><title>Insel I1 ganz</title><polyline[^>]*stroke="${NEU_ROT}"`))
    expect(html).toContain('Insel I1 · Richtung B: Fahrspur 0,70 m (Mindestmass 3,00 m)</text>')
    expect(renderToStaticMarkup(<PlanSvg d={daten('bestand')} k={5} />)).not.toContain('plan-insel-engstelle')
    expect(renderToStaticMarkup(<Zeichenerklaerung modus="planung" />)).toContain('Schutzinsel (Klammer)')
    expect(renderToStaticMarkup(<Zeichenerklaerung modus="bestand" />)).not.toContain('Schutzinsel')
  })
})

describe('Messung der freien Breite neben der Insel (mittelinselnAlle)', () => {
  const rechteck = (e0: number, n0: number, e1: number, n1: number): P[] => [[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]]
  const achse: P[] = [[0, 5], [100, 5]]   // nach Osten: links = Norden (Seite B), rechts = Süden (Seite A)
  it('gerade Insel: an allen drei Querschnitten gleich', () => {
    const r = rechteck(46, 4, 54, 6)
    const [i] = mittelinselnAlle([achse], [{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 100, 10), r] }, { art: 'Verkehrsinsel', ringe: [r] }])
    expect(i.frei).toEqual({ links: 4, rechts: 4, n: 3 })
    expect(mittelinsel([achse], [{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 100, 10), r] }, { art: 'Verkehrsinsel', ringe: [r] }]))
      .toEqual({ breite: 2, laenge: 8, fahrbahn: 10, anzahl: 1 })   // ohne frei, wie bisher
  })
  it('schräge, asymmetrische Insel: Minimum je Seite aus Schwerpunkt und beiden Enden (je 0,5 m innerhalb)', () => {
    // Parallelogramm E 46…54, im Westen N 4…6, im Osten N 7…9; Schwerpunkt (50; 6,5). Die Querschnitte an den Enden (E 46,5 und
    // 53,5) auf der Geraden durch den Schwerpunkt treffen die Insel nicht: gemessen wird die Sehne auf der Querlinie.
    //   Schwerpunkt: Insel N 5,5…7,5 → links 2,50, rechts 5,50; E 46,5: N 4,19…6,19 → 3,81 / 4,19; E 53,5: N 6,81…8,81 → 1,19 / 6,81
    const p: P[] = [[46, 4], [54, 7], [54, 9], [46, 6]]
    const [i] = mittelinselnAlle([achse], [{ art: 'Strasse_Weg', ringe: [rechteck(0, 0, 100, 10), p] }, { art: 'Verkehrsinsel', ringe: [p] }])
    expect(i).toMatchObject({ breite: 2, laenge: 8, fahrbahn: 10 })   // am Schwerpunkt wie bisher
    expect(i.frei).toEqual({ links: 1.19, rechts: 4.19, n: 3 })
    // Trottoirnase im Norden bei E 52–53 bis N 8 (2,00 m frei): liegt zwischen den Querschnitten, die Messung ist örtlich
    const q: P[] = [[46, 4], [54, 4], [54, 6], [46, 6]]
    const nase: P[] = [[0, 0], [100, 0], [100, 10], [53, 10], [53, 8], [52, 8], [52, 10], [0, 10]]
    const [j] = mittelinselnAlle([achse], [{ art: 'Strasse_Weg', ringe: [nase, q] }, { art: 'Verkehrsinsel', ringe: [q] }])
    expect(j.frei).toEqual({ links: 4, rechts: 4, n: 3 })
    // am Ostende reicht der Bord bis an die Insel (keine Strasse hinter der Inselkante): dieser Querschnitt zählt nicht
    const dicht: P[] = [[0, 0], [100, 0], [100, 10], [54, 10], [54, 6], [53, 6], [53, 10], [0, 10]]
    const [k] = mittelinselnAlle([achse], [{ art: 'Strasse_Weg', ringe: [dicht, q] }, { art: 'Verkehrsinsel', ringe: [q] }])
    expect(k.frei).toEqual({ links: 4, rechts: 4, n: 2 })
  })
})
