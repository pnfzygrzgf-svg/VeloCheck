// Bord entlang der AV-Kante und Engstellen im Plan (seit 13.11.2026 abends, Entscheid des Nutzers: eine kurze Engstelle verhindert
// das Konzept nicht, sie wird im Plan markiert und je Segment als Hinweis genannt)
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NEU_ROT, PlanSvg, Zeichenerklaerung, type PlanDaten } from './Bestandsplan'
import { abwicklung, bordLinien, fahrbahnraender, type PlanFlaeche, type Rand } from './bestand'
import { engstellenImPlan, type Engstelle } from './segmentplanung'
import type { Teil } from './aufteilung'

// Gerade Achse 100 m; Fahrbahn ±4,0 m (8,00 m), bei s 40–49 links nur −2,3 (6,30 m, Trottoirnase)
const ab = abwicklung([[[2600000, 1200000], [2600100, 1200000]]])
const raender: Rand[] = Array.from({ length: 101 }, (_, s) => ({ s, links: s >= 40 && s <= 49 ? -2.3 : -4, rechts: 4 }))
const plan: Teil[] = [{ art: 'Parkierung', breite: 1.9 }, { art: 'Fahrspur', breite: 3.6 }, { art: 'Velostreifen', breite: 2.5, richtung: 'A' }]
const eng: Engstelle = { breite: 6.3, s: 45, bedarf: 6.8, fehlt: 0.5, element: 'Velostreifen 2,50 m', seite: 'A' }
const daten = (modus: PlanDaten['modus'], flaechen: PlanFlaeche[] = []): PlanDaten => ({
  ab, flaechen, park: [], raender, osm: null, modus, planung: modus !== 'bestand',
  segmente: [{ id: 1, wayId: 1, name: 'Teststrasse', s0: 0, s1: 100, nr: '1.1', ausgang: plan, status: 'konzept', planText: 'Konzept: Velostreifen 2,50 m',
    engstellen: engstellenImPlan(raender, 0, 100, eng) }],
})

describe('Engstellen im Plan (engstellenImPlan, PlanSvg)', () => {
  it('Bereich aus den Rändern zu 1 m: 40–49 mit 6,30 m; Einmündung und genügend Breite unterbrechen', () => {
    expect(engstellenImPlan(raender, 0, 100, eng)).toEqual([{ s0: 40, s1: 49, breite: 6.3, text: 'Engstelle 6,30 m · Velostreifen 2,50 ohne Platz', seite: 'A' }])
    // nur innerhalb des Segments
    expect(engstellenImPlan(raender, 45, 100, eng)).toMatchObject([{ s0: 45, s1: 49 }])
    // eine Station an einer Einmündung trennt den Bereich
    const mitEinm = raender.map(r => (r.s === 44 ? { ...r, einmuendung: { links: true } } : r))
    expect(engstellenImPlan(mitEinm, 0, 100, eng).map(x => [x.s0, x.s1])).toEqual([[40, 43], [45, 49]])
    // Bedarf erfüllt: keine Engstelle; ohne Velo-Element «Konzept»
    expect(engstellenImPlan(raender, 0, 100, { ...eng, bedarf: 6.3 })).toEqual([])
    expect(engstellenImPlan(raender, 0, 100, { ...eng, element: undefined })[0].text).toBe('Engstelle 6,30 m · Konzept ohne Platz')
  })
  it('PlanSvg Planung und Änderungen: rote Klammer und Text mit Tooltip; Bestand ohne', () => {
    for (const modus of ['planung', 'aenderung'] as const) {
      const html = renderToStaticMarkup(<PlanSvg d={daten(modus)} k={5} />)
      expect(html).toContain('class="plan-engstelle"')
      expect(html).toContain('<title>Engstelle 6,30 m · Velostreifen 2,50 ohne Platz</title>')
      expect(html).toMatch(new RegExp(`class="plan-engstelle"><title>[^<]*</title><polyline[^>]*stroke="${NEU_ROT}"`))
    }
    const bestand = renderToStaticMarkup(<PlanSvg d={daten('bestand')} k={5} />)
    expect(bestand).not.toContain('plan-engstelle')
  })
  it('Zeichenerklärung: Engstelle nur in Planung und Änderungen', () => {
    expect(renderToStaticMarkup(<Zeichenerklaerung modus="planung" />)).toContain('Engstelle (rote Klammer): Konzept hat dort keinen Platz')
    expect(renderToStaticMarkup(<Zeichenerklaerung modus="aenderung" />)).toContain('Engstelle (rote Klammer)')
    expect(renderToStaticMarkup(<Zeichenerklaerung modus="bestand" />)).not.toContain('Engstelle')
  })
})

describe('Bord entlang der AV-Kante (bordLinien, PlanSvg)', () => {
  const ring = (s0: number, s1: number, q0: number, q1: number): [number, number][] => [[s0, q0], [s1, q0], [s1, q1], [s0, q1], [s0, q0]]
  it('Stossstelle zweier Strassenflächen entfällt, Kanten an einer Insel (Loch) bleiben', () => {
    const zwei: PlanFlaeche[] = [{ art: 'Strasse_Weg', ringe: [ring(0, 50, -4, 4)] }, { art: 'Strasse_Weg', ringe: [ring(50, 100, -4, 4)] }]
    const b = bordLinien(zwei)
    // keine Kante entlang s = 50 zwischen q −4 und 4
    const stoss = b.some(l => l.sq.some((p, i) => i > 0 && p[0] === 50 && l.sq[i - 1][0] === 50 && Math.abs(p[1] - l.sq[i - 1][1]) > 1))
    expect(stoss).toBe(false)
    expect(b.flatMap(l => l.sq).some(p => p[1] === 4)).toBe(true)
    const insel = bordLinien([{ art: 'Strasse_Weg', ringe: [ring(0, 100, -4, 4), ring(40, 60, -0.5, 0.5)] }])
    expect(insel.flatMap(l => l.sq).some(p => p[1] === 0.5)).toBe(true)
  })
  it('PlanSvg mit einer Strassenfläche: schwarzer Umrisspfad 1,2 px; die abgetasteten Ränder nur noch gestrichelt an Einmündungen', () => {
    const fl: PlanFlaeche[] = [{ art: 'Strasse_Weg', ringe: [ring(0, 100, -4, 4)] }]
    const html = renderToStaticMarkup(<PlanSvg d={daten('bestand', fl)} k={5} />)
    expect(html).toMatch(/<path class="plan-bord" d="M[^"]+" fill="none" stroke="#111827" stroke-width="1.2"/)
    expect(html).toContain('clip-path="url(#plan-bord)"')
    // ohne Einmündung keine abgetastete Randlinie mehr
    expect(html).not.toMatch(/<line[^>]*stroke="#111827" stroke-width="1.2" stroke-linecap="round"/)
    // ohne Strassenfläche wie bisher die abgetasteten Ränder
    const ohne = renderToStaticMarkup(<PlanSvg d={daten('bestand')} k={5} />)
    expect(ohne).not.toContain('plan-bord"')
    expect(ohne).toMatch(/<line[^>]*stroke="#111827" stroke-width="1.2"/)
  })
  it('Abtastung 1 m: Trottoirnase bleibt Engstelle, Einmündung wird erkannt', () => {
    // Achse nach Osten bei N 5: q = 5 − N (rechts = Süden); Hauptstrasse N 1–9 (±4), Nase links bei E 50–55 (N bis 7,3 → q −2,3),
    // Seitenstrasse links bei E 70–78 nach Norden
    const a1 = abwicklung([[[0, 5], [100, 5]]])
    const strasse: PlanFlaeche[] = [
      { art: 'Strasse_Weg', ringe: [[[0, -4], [100, -4], [100, 4], [55, 4], [55, 2.3], [50, 2.3], [50, 4], [0, 4], [0, -4]].map(([e, q]) => [e, -q] as [number, number])] },
      { art: 'Strasse_Weg', ringe: [[[70, -4], [78, -4], [78, -20], [70, -20], [70, -4]]] },
    ]
    const r = fahrbahnraender(strasse, a1.laenge)
    expect(r).toHaveLength(101)
    const bei = (s: number) => r.find(x => x.s === s)!
    expect(bei(52).links).toBeCloseTo(-2.3, 1)
    expect(bei(52).einmuendung).toBeUndefined()
    expect(bei(74).links).toBeCloseTo(-4, 1)
    expect(bei(74).einmuendung?.links).toBe(true)
    expect(bei(30).links).toBeCloseTo(-4, 1)
  })
})
