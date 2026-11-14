// Planungsbericht über einen ganzen Abschnitt (seit 12.11.2026, Etappe E7; Umsetzungsplan Abschnitt 7): Konzeptzeile, Übersichtsleiste
// mit Segmentnummern, je Segment ein Paar Heute/Planung auf eigener Seite (Seitenumbruch), Noten je Segment; ohne Segmente wie bisher
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { BerichtSeite, konzeptZeile } from './Bericht'
import { heuteJeSegment, planDatenVon, segmentBerichtDaten, type SegmentBericht } from './segmentplanung'
import { candToSection, type Section } from './strecke'
import type { Aufteilung } from './aufteilung'
import { bewerteAbschnitt } from './bewertung'
import type { SegmentZeile } from './SegmentTabelle'
import type { Cand } from './VeloMap'
import { abwicklung, flaechenAbwickeln, fahrbahnraender } from './bestand'
import { segmentWerteAlle } from './segmentwerte'
import { zuLv95, zuWgs, type P } from './lv95'
import type { AvFlaeche } from './av'

// Zwei Segmente: 200 m mit Fahrbahn 11 m (Konzept passt), 100 m mit 10 m (Abweichung)
const E0 = 2600000, N0 = 1200000
const lv = (x: number, q = 0): P => [E0 + x, N0 + q]
const wgs = (x: number) => zuWgs(E0 + x, N0)
const rechteck = (x0: number, q0: number, x1: number, q1: number): P[] => [lv(x0, q0), lv(x1, q0), lv(x1, q1), lv(x0, q1), lv(x0, q0)]
const av: AvFlaeche[] = [
  { art: 'Strasse_Weg', ringe: [rechteck(0, -5.5, 200, 5.5)] }, { art: 'Strasse_Weg', ringe: [rechteck(200, -5, 300, 5)] },
  { art: 'Trottoir', ringe: [rechteck(0, 5.5, 200, 7.5)] }, { art: 'Trottoir', ringe: [rechteck(0, -7.5, 200, -5.5)] },
  { art: 'Trottoir', ringe: [rechteck(200, 5, 300, 7)] }, { art: 'Trottoir', ringe: [rechteck(200, -7, 300, -5)] },
]
const cand = (id: number, x0: number, x1: number): Cand => ({ id, wayId: id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [wgs(x0), wgs(x1)], selected: true })
const zeilen: SegmentZeile[] = [cand(21, 0, 200), cand(22, 200, 300)].map(c => ({ c, sec: candToSection(c, true), aWay: 'rechts' }))
const achsen = zeilen.map(z => z.c.geom.map(p => zuLv95(p.lat, p.lon)))
const ab = abwicklung(achsen)
const flaechen = flaechenAbwickeln(av, f => f.art, ab)
const bestand = { ab, flaechen, park: [], raender: fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge), osm: null }
const werte = segmentWerteAlle(achsen, av)
const segmentAv = new Map(zeilen.map((z, i) => [z.c.id, werte[i]]))
const nummern = new Map([[21, '3.1'], [22, '3.2']])
const planVs = (b: number): Aufteilung => ({ fahrbahn: 11, vorschlag: 'Velostreifen beidseitig 2,50 m', teile: [{ art: 'Trottoir', breite: 2 }, { art: 'Velostreifen', breite: b },
  { art: 'Fahrspur', breite: 3 }, { art: 'Fahrspur', breite: 3 }, { art: 'Velostreifen', breite: b }, { art: 'Trottoir', breite: 2 }] })
const abschnitt = (extra: Partial<Section> = {}): Section => {
  const s = candToSection(cand(1, 0, 300), true)
  return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 11, trottoir: { a: 2, b: 2 }, candIds: [21, 22],
    quelle: { ...s.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' }, ...extra }
}

function seite(sec: Section & { aufteilung: Aufteilung }, segmente?: SegmentBericht[], mitPlan = true): string {
  const plan = mitPlan ? planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern') : undefined
  return renderToStaticMarkup(
    <BerichtSeite section={sec} nr={3} heute={bewerteAbschnitt(sec, 'bern')} city="bern" stadtName="Bern" rA="Ost" rB="West" achsen={[]} av={[]} park={[]}
      quellen={[]} bez="" onBild={() => {}} basis="/" segmente={segmente} plan={plan} />)
}
const daten = (sec: Section) => segmentBerichtDaten(sec, zeilen.map(z => ({ z, heute: heuteJeSegment(sec, z, segmentAv.get(z.c.id), 'bern') })), 'bern', undefined, nummern,
  planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern').segmente)
const anzahl = (html: string, muster: RegExp) => (html.match(muster) ?? []).length

describe('Planungsbericht je Segment (BerichtSeite mit segmente)', () => {
  const sec = { ...abschnitt(), aufteilung: planVs(2.5) }
  const g = daten(sec)

  it('Konzeptzeile: Konzept und Abweichungen; alle im Konzept; ohne Konzept', () => {
    expect(konzeptZeile(sec.aufteilung, g)).toBe('Konzept: Velostreifen beidseitig 2,50 m · Abweichungen in Segment 3.2')
    expect(konzeptZeile(sec.aufteilung, g.map(x => ({ ...x, status: 'konzept' as const })))).toBe('Konzept: Velostreifen beidseitig 2,50 m · gilt in allen 2 Segmenten')
    expect(konzeptZeile(sec.aufteilung, g.map(x => ({ ...x, status: 'offen' as const, planung: null })))).toMatch(/^Kein Konzept/)
    expect(konzeptZeile(sec.aufteilung, [])).toBe('')
  })

  it('je Segment ein Paar Heute/Planung auf eigener Seite, mit Untertitel, Elementen und Prüfung', () => {
    const html = seite(sec, g)
    expect(html).toContain('Konzept: Velostreifen beidseitig 2,50 m · Abweichungen in Segment 3.2')
    expect(html).toContain('Querschnitte je Segment')
    // je Segment ein Abschnitt mit Seitenumbruch
    expect(anzahl(html, /class="bericht-block bericht-segment bericht-neue-seite"/g)).toBe(2)
    // Skizzen: Abschnitt (Heute/Planung) + je Segment zwei
    expect(html).toContain('Heute · 3.1')
    expect(html).toContain('Planung · 3.1')
    expect(html).toContain('Heute · 3.2')
    expect(html).toContain('Planung · 3.2')
    // seit 13.11.2026 (Plan AV-Geometrie A3) heisst der Median «verfügbar … (Median)», die örtliche Breite im Plan «Fb»; die Zahlen bleiben
    expect(html).toContain('Segment 3.1 · way 21 · 200 m · Fahrbahn verfügbar 11,0 m (Median)')
    expect(html).toContain('Segment 3.2 · way 22 · 100 m · Fahrbahn verfügbar 10,0 m (Median)')
    expect(html).toContain('Abweichung: Velostreifen markieren beidseitig 2,00 m (Konzept braucht 11,00 m, Fahrbahn 10,00 m)')
    expect(html).toMatch(/Note heute \d,\d → \d,\d/)
    // Elementtabellen: Abschnitt + zwei Segmente
    expect(anzahl(html, /<th>Element<\/th>/g)).toBe(3)
    // Bewertung je Segment (nur Information) und die Übersichtsleiste mit Segmentnummern
    expect(html).toContain('Je Segment (nur Information)')
    expect(html).toContain('bericht-segmentnoten')
    expect(html).toContain('uebersicht-nummern')
    expect(html).toMatch(/>3\.1<\/span>/)
    expect(html).toContain('Rollenblätter')
  })

  it('ein gemeinsamer Massstab über Abschnitt und Segmente', () => {
    // alle SkizzeSvg mit derselben viewBox-Breite: der Massstab hängt nicht vom Segment ab
    const html = seite(sec, g)
    const breiten = [...html.matchAll(/<svg viewBox="0 0 (\d+(?:\.\d+)?) [^"]*"[^>]*role="img"/g)].map(m => m[1])
    expect(breiten.length).toBeGreaterThanOrEqual(6)
    expect(new Set(breiten).size).toBe(1)
  })

  it('ohne Plan: Segmentliste statt Leiste; ohne Segmente wie bisher (kein Teil je Segment)', () => {
    const ohnePlan = seite(sec, g, false)
    expect(ohnePlan).not.toContain('uebersicht-nummern')
    expect(ohnePlan).toContain('2 Segmente: 3.1 (200 m), 3.2 (100 m)')
    const alt = seite(sec, undefined)
    expect(alt).not.toContain('Querschnitte je Segment')
    expect(alt).not.toContain('bericht-segment')
    expect(alt).not.toContain('Je Segment (nur Information)')
    expect(anzahl(alt, /bericht-neue-seite/g)).toBe(1)
  })
})

// Rollenblatt (seit 13.11.2026, Darstellungsplan D4): Titelblock links mit Zeichenerklärung, Blattlänge mit Titelblock
describe('Titelblock des Rollenblatts (Bestandsplan.PlanTitelblock)', () => {
  it('Titelblock mit Plantitel, Massstab, Datum, Version, Quellen und Legende mit «Velostreifen»', async () => {
    const { PlanTitelblock, planQuellenKurz } = await import('./Bestandsplan')
    const plan = planDatenVon({ ...abschnitt(), aufteilung: planVs(2.5) }, bestand, zeilen, segmentAv, nummern, 'bern')
    const quellen = planQuellenKurz(['Abschnittsdaten: Stadt Bern', 'Bodenbedeckung: AV Kanton Bern', 'Parkfelder: Geodaten Stadt Bern'], 'SWISSIMAGE (swisstopo)')
    expect(quellen).toEqual(['AV: AV Kanton Bern', 'Parkfelder: Geodaten Stadt Bern', 'OpenStreetMap (ODbL)', 'Luftbild: SWISSIMAGE (swisstopo)'])
    expect(planQuellenKurz([], undefined, 'BE')[0]).toBe('AV Kanton BE')
    const html = renderToStaticMarkup(<PlanTitelblock plantitel="Bestandesplan" titel="Abschnitt 3 · Teststrasse" d={plan} massstab={200} datum="13.11.2026" quellen={quellen} lage="Osten rechts" />)
    expect(html).toContain('class="plan-titelblock"')
    expect(html).toContain('>Bestandesplan<')
    expect(html).toContain('<dt>Massstab</dt><dd>1:200 (Druck 100 %)</dd>')
    expect(html).toContain('<dt>Datum</dt><dd>13.11.2026</dd>')
    expect(html).toContain('Bestand · 2 Segmente (3.1 – 3.2) · 300 m')
    expect(html).toMatch(/<dt>Version<\/dt><dd>v\d/)
    expect(html).toContain('class="plan-legende"')
    expect(html).toContain('Velostreifen (gelb, unterbrochen 1/1 m, mit Velo-Piktogramm)')   // seit 13.11.2026 (Prüfung Änderungsplan) 1/1 m
  })
  it('Blattlänge: Plan + 186 mm Titelblock + Rand', async () => {
    const { planblattBreiteMm } = await import('./BestandBericht')
    const { pxJeM, LINKS, RECHTS } = await import('./Bestandsplan')
    // 450 m bei 1:500 abgewickelt: Plan 40 + 450 · 7,56 + 40 px = 921 mm; bisher 942 mm, mit Titelblock 1128 mm
    const planPx = LINKS + 450 * pxJeM(500) + RECHTS
    expect(Math.ceil(planPx / (96 / 25.4) + 20)).toBe(942)
    expect(planblattBreiteMm(planPx)).toBe(1128)
  })
})

// Drei Pläne (seit 13.11.2026, Plan «Drei Pläne», P5): der Planungsbericht hat drei Rollenblätter hintereinander, je mit eigenem
// Auftrag, Knopf und Dateinamen; das dritte ist der Änderungsplan
describe('Rollenblätter des Planungsberichts (Bericht.Planblaetter)', () => {
  it('drei Planblätter: heute, Planung, Änderungen; Titel «Änderungsplan» im dritten', async () => {
    const { Planblaetter, PLANBLAETTER } = await import('./Bericht')
    const { pxJeM } = await import('./Bestandsplan')
    const sec = { ...abschnitt(), aufteilung: planVs(2.5) }
    const d = (m: 'bestand' | 'planung' | 'aenderung') => planDatenVon(sec, bestand, zeilen, segmentAv, nummern, 'bern', m)
    const html = renderToStaticMarkup(<Planblaetter nr={3} titel="Teststrasse" massstab={500} datum="13.11.2026" quellen={['OpenStreetMap (ODbL)']} k={pxJeM(500)} breitePx={2000} luftbild={null}
      blaetter={[{ auftrag: 'planHeute', d: d('bestand') }, { auftrag: 'planPlanung', d: d('planung') }, { auftrag: 'planAenderung', d: d('aenderung') }]} />)
    expect(anzahl(html, /bestand-planblatt/g)).toBe(3)
    const teile = html.split('<article').slice(1)
    expect(teile[0]).toContain('planblatt-heute')
    expect(teile[1]).toContain('planblatt-planung')
    expect(teile[1]).toContain('>Übersichtsplan der Planung<')
    expect(teile[2]).toContain('planblatt-aenderung')
    expect(teile[2]).toContain('>Änderungsplan<')
    expect(teile[2]).toContain('id="bericht-plan-aenderung-')
    expect(PLANBLAETTER.map(b => b.knopf)).toEqual(['Plan heute', 'Plan Planung', 'Plan Änderungen'])
    expect(PLANBLAETTER.map(b => b.datei)).toEqual(['Plan-heute', 'Plan-Planung', 'Plan-Aenderungen'])
  })
  it('Dateinamen der Einzelpläne (BestandBericht.PLAN_DATEI)', async () => {
    const { PLAN_DATEI } = await import('./BestandBericht')
    expect(PLAN_DATEI).toEqual({ bestand: 'Plan-Bestand', planung: 'Plan-Planung', aenderung: 'Plan-Aenderungen' })
  })
})
