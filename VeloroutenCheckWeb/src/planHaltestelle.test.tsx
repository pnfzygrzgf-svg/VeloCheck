// Haltestellen im Plan (seit 13.11.2026 abends): Seite und Typ aus dem Segment (Nutzerbefund: in der Segmenttabelle gesetzt, der
// Plan schrieb weiter «Seite offen · Typ offen») und die Zickzacklinie SSV 6.21 (Normalie Stadt Bern 2.10.21: bis 20 m 4
// Diagonalen, darüber 6; Amplitude 1 m, Endstriche quer zum Bord)
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { haltestelleImPlan, PlanSvg, Zeichenerklaerung, zickzackPunkte, type PlanDaten, type PlanSegment } from './Bestandsplan'
import { abwicklung } from './bestand'
import type { HaltBestand } from './bestandOsm'
import { planHaltestelle } from './segmentplanung'
import { defaultSection } from './strecke'

// Gerade Achse 100 m, Borde ±5; abgewickelt bei k 10: x = 40 + (100 − s)·10, y = 64 + (22 − q)·10
const ab = abwicklung([[[2600000, 1200000], [2600100, 1200000]]])
const raender = Array.from({ length: 101 }, (_, s) => ({ s, links: -5, rechts: 5 }))
const halt = (x: Partial<HaltBestand>): HaltBestand => ({ id: 7, s: 50, q: 0, p: [2600050, 1200000], name: 'Aegertenstrasse', tram: false, ...x })
const seg = (haltestelle?: PlanSegment['haltestelle']): PlanSegment => ({ id: 1, wayId: 1, name: 'T', s0: 0, s1: 100, nr: '1.1', ...(haltestelle ? { haltestelle } : {}) })
const daten = (h: HaltBestand, sg: PlanSegment): PlanDaten => ({ ab, flaechen: [], park: [], raender, segmente: [sg],
  osm: { fgs: [], knoten: [], lsa: [], haltestellen: [h] }, hsTyp: { a: 'keine', b: 'keine' } })
const zickzack = (html: string) => {
  const m = html.match(/class="plan-zickzack" d="([^"]+)"/)
  return m ? m[1].split(/ (?=[ML])/) : null
}
const NUR_B: PlanSegment['haltestelle'] = { a: { typ: 'keine', ohne: false }, b: { typ: 'Kaphaltestelle', ohne: false }, vorhanden: true }

describe('Seite und Typ der Haltestelle aus dem Segment', () => {
  it('seiteOffen + Typ nur auf Seite B: Haltekante am Bord B, Text «Seite B · Kaphaltestelle», Zickzack am Bord B', () => {
    const html = renderToStaticMarkup(<PlanSvg d={daten(halt({ seiteOffen: true }), seg(NUR_B))} k={10} />)
    expect(html).toContain('Bus Aegertenstrasse · Seite B · Kaphaltestelle')
    expect(html).not.toContain('Seite offen')
    // Haltekante q −5 ± 0,4 → y 330 … 338, seit 13.11.2026 abends über die ganze Feldlänge (s 40 … 60 → x 440 … 640)
    expect(html).toContain('points="440.0,330.0 640.0,330.0 640.0,338.0 440.0,338.0"')
    expect(html).toContain('Bus Aegertenstrasse · Seite B · Kaphaltestelle · Lage OSM, Kante unbekannt')
    // Zickzack: Bord B (q −5, y 334), Amplitude 1 m in die Fahrbahn (q −4, y 324)
    const z = zickzack(html)!
    expect(z[0]).toBe('M640.0 334.0')
    expect(z[1]).toBe('L640.0 324.0')
  })
  it('seiteOffen ohne Angabe im Segment: «(Seite offen) · Typ offen», keine Zickzacklinie', () => {
    const html = renderToStaticMarkup(<PlanSvg d={daten(halt({ seiteOffen: true }), seg())} k={10} />)
    expect(html).toContain('Bus Aegertenstrasse (Seite offen) · Typ offen')
    expect(html).not.toContain('plan-zickzack')
  })
  it('OSM-Seite A, das Segment sagt «ohne» auf A und B hat die Haltestelle: Seite B', () => {
    const hs: PlanSegment['haltestelle'] = { a: { typ: 'keine', ohne: true }, b: { typ: 'keine', ohne: false }, vorhanden: true }
    expect(haltestelleImPlan(halt({ q: 4 }), seg(hs)).seite).toBe('b')
    // ohne Typ auf beiden Seiten, A «ohne»: bei offener Seite die Seite B; beide ohne Angabe: offen
    expect(haltestelleImPlan(halt({ seiteOffen: true }), seg(hs)).seite).toBe('b')
    expect(haltestelleImPlan(halt({ seiteOffen: true }), seg({ ...hs, a: { typ: 'keine', ohne: false } })).seite).toBeNull()
    // Typ auf beiden Seiten: offen
    expect(haltestelleImPlan(halt({ seiteOffen: true }), seg({ ...NUR_B!, a: { typ: 'Inselhaltestelle', ohne: false } })).seite).toBeNull()
    // Typ vom Segment, sonst vom Abschnitt
    expect(haltestelleImPlan(halt({ q: -4 }), seg(NUR_B), { a: 'keine', b: 'Busbucht' }).typ).toBe('Kaphaltestelle')
    expect(haltestelleImPlan(halt({ q: 4 }), seg(NUR_B), { a: 'Busbucht', b: 'keine' }).typ).toBe('Busbucht')
  })
  it('planHaltestelle: «ohne» von Hand am Segment, Typ dann keine; Einbahn nur A; Länge aus der Haltestelleninsel', () => {
    const sec = { ...defaultSection(), haltestellentyp: 'Kaphaltestelle' as const, oev: { oevHalt: true, oevTram: false, oevBus: true } }
    const hs = planHaltestelle(sec, { a: true })
    expect(hs.a).toEqual({ typ: 'keine', ohne: true })
    expect(hs.b).toEqual({ typ: 'Kaphaltestelle', ohne: false })
    expect(hs.vorhanden).toBe(true)
    const ein = planHaltestelle({ ...sec, richtung: 'eine', haltestelleninsel: { seite: 'a', insel: 2.5, aussen: 1.8, innen: 7, trottoir: 2, laenge: 30 } })
    expect(ein.b).toEqual({ typ: 'keine', ohne: true })
    expect(ein.a.typ).toBe('Kaphaltestelle')
    expect(ein.laenge).toBe(30)
    expect(ein.laengeSeite).toBe('a')
  })
})

describe('Zickzacklinie SSV 6.21', () => {
  it('zickzackPunkte: 20 m → 4 Diagonalen (7 Punkte), 30 m → 6 (9 Punkte)', () => {
    expect(zickzackPunkte(50, 20, -5, 1)).toEqual([[40, -5], [40, -4], [45, -5], [50, -4], [55, -5], [60, -4], [60, -5]])
    expect(zickzackPunkte(50, 30, 5, -1)).toHaveLength(9)
  })
  it('Haltestelle Seite A, Länge unbekannt: 20 m angenommen, 4 Diagonalen, gelb, Strich 0,15 m · k', () => {
    const html = renderToStaticMarkup(<PlanSvg d={daten(halt({ q: 4 }), seg())} k={10} />)
    expect(html).toContain('Bus Aegertenstrasse · Seite A · Typ offen')
    const z = zickzack(html)!
    expect(z).toHaveLength(7)
    // Bord A q +5 → y 234, Amplitude q +4 → y 244; s 40 → x 640, s 60 → x 440
    expect(z[0]).toBe('M640.0 234.0')
    expect(z[1]).toBe('L640.0 244.0')
    expect(z[6]).toBe('L440.0 234.0')
    expect(html).toMatch(/class="plan-zickzack"[^>]*stroke="#eab308" stroke-width="1.5"/)
    expect(html).toContain('Feldlänge 20,0 m (angenommen)')
  })
  it('Länge aus der Haltestelleninsel 30 m (> 20 m): 6 Diagonalen, nicht angenommen', () => {
    const hs: PlanSegment['haltestelle'] = { a: { typ: 'Inselhaltestelle', ohne: false }, b: { typ: 'keine', ohne: false }, vorhanden: true, laenge: 30, laengeSeite: 'a' }
    const html = renderToStaticMarkup(<PlanSvg d={daten(halt({ q: 4, tram: true }), seg(hs))} k={10} />)
    expect(html).toContain('Tram Aegertenstrasse · Seite A · Inselhaltestelle')
    expect(zickzack(html)).toHaveLength(9)
    expect(html).toContain('Feldlänge 30,0 m (Haltestelleninsel AV) · Lage aus OSM<')
  })
  it('Zeichenerklärung nennt Lage und Herkunft der Feldlänge', () => {
    expect(renderToStaticMarkup(<Zeichenerklaerung />)).toContain('Haltestelle: Haltekante und Zickzacklinie SSV 6.21; Lage an der BAV-Haltekante (vorderes Ende in Fahrtrichtung), sonst OSM; Feldlänge: von Hand, OSM-Plattform, sonst 20 m angenommen')
  })
})

// Seit 13.11.2026 abends (Nutzerbefund Aegertenstrasse): die BAV-Haltekante ist das vordere Ende des Felds in Fahrtrichtung der
// Seite (Seite A fährt in +s, Seite B in −s, Einbahn beide in +s); das Feld reicht um die Feldlänge nach hinten
describe('Feld hinter der BAV-Haltekante', () => {
  const kante = (s: number, q: number) => ({ id: 'bav:k:1', sloid: 'ch:1:sloid:7:1', name: 'Bern, Aegertenstrasse', bezeichnung: 'B', s, q, p: [2600000 + s, 1200000 + q] as [number, number] })
  it('Seite A: Feld s_K − 20 … s_K, Haltekante über die Feldlänge, Text «Kante B · Seite A · … · Lage BAV»', () => {
    const h = halt({ q: 4, kante: kante(50, 4.5) })
    const hp = haltestelleImPlan(h, seg())
    expect([hp.seite, hp.s0, hp.s1, hp.lage, hp.dir, hp.laengeQuelle]).toEqual(['a', 30, 50, 'bav', 1, 'annahme'])
    const html = renderToStaticMarkup(<PlanSvg d={daten(h, seg())} k={10} />)
    expect(html).toContain('Bus Aegertenstrasse, Kante B · Seite A · Typ offen · Lage BAV')
    // s 30 → x 740, s 50 → x 540; Bord A q +5 → y 234
    const z = zickzack(html)!
    expect(z[0]).toBe('M740.0 234.0')
    expect(z[6]).toBe('L540.0 234.0')
    expect(html).toContain('points="540.0,230.0 740.0,230.0 740.0,238.0 540.0,238.0"')
    expect(html).toContain('vorderes Ende an der BAV-Haltekante ch:1:sloid:7:1')
  })
  it('Seite B: Feld s_K … s_K + 20; Einbahn: auch Seite B in +s', () => {
    const h = halt({ q: -4, kante: kante(50, -4.5) })
    expect([haltestelleImPlan(h, seg()).s0, haltestelleImPlan(h, seg()).s1]).toEqual([50, 70])
    const ein = haltestelleImPlan(h, { ...seg(), einbahn: true })
    expect([ein.dir, ein.s0, ein.s1]).toEqual([1, 30, 50])
  })
  it('Seite der Kante gewinnt gegen «Seite offen» aus OSM; «ohne» von Hand am Segment gewinnt gegen die Kante', () => {
    const h = halt({ seiteOffen: true, kante: kante(50, -4.5) })
    expect(haltestelleImPlan(h, seg()).seite).toBe('b')
    const ohneB: PlanSegment['haltestelle'] = { a: { typ: 'Kaphaltestelle', ohne: false }, b: { typ: 'keine', ohne: true }, vorhanden: true }
    const hp = haltestelleImPlan(h, seg(ohneB))
    expect(hp.seite).toBe('a')
    expect(hp.lage).toBe('osm')          // die Kante liegt auf der anderen Seite: Feld wieder um den OSM-Punkt
    expect([hp.s0, hp.s1]).toEqual([40, 60])
  })
  it('Länge: von Hand > OSM-Plattform > Insel > 20 m; Plattform ohne Kante gibt auch das vordere Ende', () => {
    const pf = { id: 9, s0: 40, s1: 70, q: 4 }
    const mitPf = haltestelleImPlan(halt({ q: 4, plattform: pf }), seg())
    expect([mitPf.laenge, mitPf.laengeQuelle, mitPf.s0, mitPf.s1, mitPf.lage]).toEqual([30, 'plattform', 40, 70, 'osm'])
    const hs: PlanSegment['haltestelle'] = { a: { typ: 'keine', ohne: false }, b: { typ: 'keine', ohne: false }, vorhanden: true, laenge: 25, laengeSeite: 'a', laengeHand: { a: 15 } }
    const hand = haltestelleImPlan(halt({ q: 4, plattform: pf, kante: kante(50, 4.5) }), seg(hs))
    expect([hand.laenge, hand.laengeQuelle, hand.laengeAngenommen, hand.s0, hand.s1]).toEqual([15, 'hand', false, 35, 50])
    // Plattform vor Insel, Insel vor Annahme
    expect(haltestelleImPlan(halt({ q: 4, plattform: pf }), seg({ ...hs, laengeHand: undefined })).laengeQuelle).toBe('plattform')
    expect(haltestelleImPlan(halt({ q: 4 }), seg({ ...hs, laengeHand: undefined })).laengeQuelle).toBe('insel')
    // Länge von Hand im Plan: Tooltip nennt die Herkunft, kein «angenommen»
    const html = renderToStaticMarkup(<PlanSvg d={daten(halt({ q: 4, kante: kante(50, 4.5) }), seg(hs))} k={10} />)
    expect(html).toContain('Feldlänge 15,0 m (von Hand)')
  })
  it('Haltestelle nur aus dem BAV: «ÖV …, Kante B»', () => {
    const html = renderToStaticMarkup(<PlanSvg d={daten(halt({ id: -1, q: 4.5, kante: kante(50, 4.5), nurBav: true }), seg())} k={10} />)
    expect(html).toContain('ÖV Aegertenstrasse, Kante B · Seite A · Typ offen · Lage BAV')
  })
  it('planHaltestelle: Länge von Hand je Seite, auf der Einbahn nur A', () => {
    const sec = { ...defaultSection(), oev: { oevHalt: true, oevTram: false, oevBus: true } }
    expect(planHaltestelle(sec, undefined, { a: 18, b: 24 }).laengeHand).toEqual({ a: 18, b: 24 })
    expect(planHaltestelle({ ...sec, richtung: 'eine' }, undefined, { a: 18, b: 24 }).laengeHand).toEqual({ a: 18 })
    expect(planHaltestelle(sec).laengeHand).toBeUndefined()
  })
})
