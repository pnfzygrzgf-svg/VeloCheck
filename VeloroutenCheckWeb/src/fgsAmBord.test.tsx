// Fussgängerstreifen am AV-Bord und Bearbeiter (seit 14.11.2026, Plan AV-Geometrie A5): Enden am gemessenen Rand aus dem Bordmodell,
// Richtung wie bisher (ein schräg erfasster Streifen bleibt schräg), Profil am FGS auf dem Streifen zwischen den Bordpunkten, Längsmass
// zum Knoten ab dem Bordpunkt; Streifen von Hand (Enden gezogen und am Bord gefangen) vor dem gerechneten, Speichern und Laden,
// Neubildung, zurücksetzen. Synthetische AV in LV95 relativ zu E 2 600 000 / N 1 200 000, ohne Browser.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LINKS, OBEN, PlanSvg, planRahmen, Q_MAX, type PlanDaten } from './Bestandsplan'
import { abwicklung, fahrbahnraender, flaechenAbwickeln, lageAbbildung } from './bestand'
import { planBord } from './planBord'
import type { Teil } from './aufteilung'
import type { FgsBestand } from './bestandOsm'
import { fgsFangLinien, fgsHandOhne, fgsHandSetzen, fgsHandVerteilen, fgsSchluessel, teilLaenge } from './fgsHand'
import { endeAmBordFangen, LAGE_VON_HAND, type StreifenVonHand, type TeilHand } from './kartenbaustein/streifenHand'
import type { AvFlaecheLv, P } from './kartenbaustein/bordmodell'
import { laengsmasse } from './vermassung'
import { abschnitteNeuBilden } from './neubildung'
import { fallLesen, fallText } from './fallDatei'
import { candsToSections } from './strecke'
import { zuLv95 } from './lv95'
import type { Cand } from './VeloMap'

const E0 = 2600000, N0 = 1200000
const pt = (e: number, n: number): P => [E0 + e, N0 + n]
const rechteck = (e0: number, e1: number, n0: number, n1: number): P[] => [pt(e0, n0), pt(e1, n0), pt(e1, n1), pt(e0, n1)]
const fl = (art: string, ...ringe: P[][]): AvFlaecheLv => ({ art, ringe })
const t = (art: Teil['art'], breite: number, richtung?: 'A' | 'B'): Teil => ({ art, breite, ...(richtung ? { richtung } : {}) })
const ZWEI = [t('Fahrspur', 4, 'B'), t('Fahrspur', 4, 'A')]
const m1 = (x: number) => x.toFixed(1).replace('.', ',')
const leer = { knoten: [], lsa: [], haltestellen: [] }

function daten(av: AvFlaecheLv[], achse: P[], fgs: FgsBestand[], extra: Partial<PlanDaten> = {}): PlanDaten {
  const ab = abwicklung([achse])
  const flaechen = flaechenAbwickeln(av, f => f.art, ab)
  const raender = fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 1, 25, flaechen.filter(f => f.art === 'Verkehrsinsel'))
  return { ab, flaechen, park: [], raender, osm: { ...leer, fgs }, segmente: [{ id: 1, wayId: 1, name: 'T', s0: 0, s1: ab.laenge, nr: '1.1', ausgang: ZWEI }], ...extra }
}
const fgsBei = (id: number, d: Pick<PlanDaten, 'ab'>, p: P, x: Partial<FgsBestand> = {}): FgsBestand => {
  const st = d.ab.station(p)
  return { id, s: st.s, q: st.q, p, signal: false, markiert: true, art: 'fgs', insel: false, quelle: 'knoten', seitenstrasse: false, ...x }
}
// Text unter dem FGS («FGS 1 · 3,7 + 3,7 m …»)
const fgsText = (html: string, id: number) => html.match(new RegExp(`>FGS ${id} · ([^<]+)</text>`))?.[1] ?? null
// Balken als Punkte (s, q), abgewickelt bei k 10
const balken = (html: string, d: PlanDaten, k = 10) => [...html.matchAll(/class="plan-fgs-balken" points="([^"]+)"/g)]
  .map(m => m[1].split(' ').map(x => { const [px, py] = x.split(',').map(Number); return [d.ab.laenge - (px - LINKS) / k, Q_MAX - (py - OBEN) / k] }))

// ── Laubeggstrasse-ähnlich (Nutzerbefund FGS 275422258): Fahrbahn N −5,3…5,3, Fusswege E 48,5…51,5 in der Fläche Strasse_Weg nach
// Norden und Süden, Insel N −1…1 bei E 47…53, Knoten auf der Insel ──
const insel = rechteck(47, 53, -1, 1)
const laubegg = (): AvFlaecheLv[] => [
  fl('Strasse_Weg', [pt(-50, -5.3), pt(48.5, -5.3), pt(48.5, -6.9), pt(51.5, -6.9), pt(51.5, -5.3), pt(150, -5.3), pt(150, 5.3), pt(51.5, 5.3),
    pt(51.5, 9.4), pt(48.5, 9.4), pt(48.5, 5.3), pt(-50, 5.3)], insel.slice().reverse()),
  fl('Verkehrsinsel', insel),
  fl('Trottoir', rechteck(-50, 48.5, 5.3, 8.3)), fl('Trottoir', rechteck(51.5, 150, 5.3, 8.3)), fl('Gartenanlage', rechteck(-50, 150, 9.4, 20)),
  fl('Gartenanlage', rechteck(-50, 48.5, 8.3, 9.4)), fl('Gartenanlage', rechteck(51.5, 150, 8.3, 9.4)),
  fl('Trottoir', rechteck(-50, 48.5, -8.3, -5.3)), fl('Trottoir', rechteck(51.5, 150, -8.3, -5.3)), fl('Trottoir', rechteck(48.5, 51.5, -8.3, -6.9)),
]
const ACHSE_L: P[] = [pt(-10, 0), pt(140, 0)]   // FGS bei Station 60, nicht in der Segmentmitte (dort gewönne das Segmentprofil)
const dL0 = daten(laubegg(), ACHSE_L, [])
const FGS_L = fgsBei(275422258, dL0, pt(50, 0), { insel: true })
const dL = (extra: Partial<PlanDaten> = {}) => daten(laubegg(), ACHSE_L, [FGS_L], extra)

describe('FGS am Bord: Laubeggstrasse-ähnlich', () => {
  it('zwei Teile je 3,70 m zwischen den Bordpunkten (statt 7,8 + 5,3 m bis zu den Enden der Fusswege)', () => {
    const d = dL(), html = renderToStaticMarkup(<PlanSvg d={d} k={10} />)
    expect(fgsText(html, 275422258)).toBe('3,7 + 3,7 m · Insel')
    const b = balken(html, d)
    expect(b).toHaveLength(2)
    // Ausdehnung quer (q) je Balken: Bord bis Insel, je 0,30 m davor
    const qs = b.map(e => e.map(x => x[1])).map(q => [Math.round(Math.min(...q) * 10) / 10, Math.round(Math.max(...q) * 10) / 10]).sort((x, y) => x[0] - y[0])
    expect(qs).toEqual([[-5, -1.3], [1.3, 5]])
  })
  it('Profil am FGS: Bord–Bord 10,60 m zwischen den äusseren Bordpunkten (über die Insel), im Tooltip als Querungslänge benannt', () => {
    const d = dL()
    expect(renderToStaticMarkup(<PlanSvg d={d} k={10} />)).toContain('>Fb 10,60</text>')
    d.segmente[0].verfuegbar = 10.6
    expect(renderToStaticMarkup(<PlanSvg d={d} k={10} />))
      .toContain('<title>Bord–Bord am Fussgängerstreifen (Querungslänge zwischen den Bordpunkten, entlang des Streifens); verfügbar im Segment 10,60 m (Median der AV)</title>Fb 10,60</text>')
  })
})

// ── schräg erfasster Streifen: Querungsweg 20° von der Senkrechten, Fahrbahn N −4…4, Fussweg (Fläche Strasse_Weg) nach Norden ──
const schraegAv = (): AvFlaecheLv[] => [
  fl('Strasse_Weg', [pt(-50, -4), pt(150, -4), pt(150, 4), pt(3.5, 4), pt(3.5, 8), pt(-0.5, 8), pt(-0.5, 4), pt(-50, 4)]),
  fl('Trottoir', rechteck(-50, -0.5, 4, 7)), fl('Trottoir', rechteck(3.5, 150, 4, 7)), fl('Trottoir', rechteck(-50, 150, -7, -4)),
  fl('Gartenanlage', rechteck(-0.5, 3.5, 8, 12)), fl('Gartenanlage', rechteck(-50, -0.5, 7, 12)), fl('Gartenanlage', rechteck(3.5, 150, 7, 12)),
]
const W = 20 * Math.PI / 180
const ACHSE_S: P[] = [pt(-50, 0), pt(100, 0)]
const dS0 = daten(schraegAv(), ACHSE_S, [])
const FGS_S = fgsBei(7, dS0, pt(0, 0), { linie: [pt(-10 * Math.sin(W), -10 * Math.cos(W)), pt(10 * Math.sin(W), 10 * Math.cos(W))] })
const dS = () => daten(schraegAv(), ACHSE_S, [FGS_S])

describe('FGS am Bord: schräg erfasster Streifen bleibt schräg', () => {
  it('Länge 8/cos 20° − 0,60 m (der Fussweg in der Fläche verlängert ihn nicht), Balken als Parallelogramm', () => {
    const d = dS(), html = renderToStaticMarkup(<PlanSvg d={d} k={10} />)
    expect(fgsText(html, 7)).toBe(`${m1(8 / Math.cos(W) - 0.6)} m`)
    const [e] = balken(html, d)
    // die beiden Kanten entlang der Fahrbahn liegen an den Stationen der Enden: Mitte oben gegen Mitte unten um 2 · 3,70 · tan 20° versetzt
    const mitte = (a: number[], b: number[]) => (a[0] + b[0]) / 2
    expect(Math.abs(mitte(e[0], e[1]) - mitte(e[2], e[3]))).toBeCloseTo(2 * 3.7 * Math.tan(W), 1)
  })
  it('Profil am FGS: «Fb» = Querungslänge 8/cos 20° = 8,51 m, die Masslinie liegt lagetreu auf der Streifenachse (20°)', () => {
    const d = dS(), K = 50
    const abb = lageAbbildung(d.ab, 'lagetreu', Q_MAX), r = planRahmen(abb, K)
    const html = renderToStaticMarkup(<PlanSvg d={d} k={K} abb={abb} />)
    expect(html).toContain('>Fb 8,51</text>')
    const zuLv = (x: number, y: number) => abb.inv((x - r.links) / K, (y - r.oben) / K)
    const fb = [...html.matchAll(/class="plan-mass plan-mass-fahrbahn" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
      .map(m => [zuLv(Number(m[1]), Number(m[2])), zuLv(Number(m[3]), Number(m[4]))])
    // am FGS (Station 50) die Linie mit 8,51 m; ihre Richtung 20° von Norden
    const amFgs = fb.find(([a, b]) => Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 8 / Math.cos(W)) < 0.01)
    expect(amFgs).toBeDefined()
    const [a, b] = amFgs!
    const winkel = Math.abs(Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI)
    expect(Math.min(winkel, 180 - winkel)).toBeCloseTo(20, 1)
  })
})

describe('Längsmass FGS–Knoten ab dem Bordpunkt der Seite B', () => {
  it('sBord gilt vor der Station des Knotens des FGS', () => {
    const lm = laengsmasse({ segmente: [], inseln: [], haltestellen: [], park: [], knoten: [{ s: 50 }], fgs: [{ s: 30, seitenstrasse: false, sBord: 31.5 }] })
    expect(lm.filter(m => m.grund === 'fgs-abstand').map(m => [m.s0, m.s1, m.text])).toEqual([[31.5, 50, '18,5 m zum Knoten']])
    const ohne = laengsmasse({ segmente: [], inseln: [], haltestellen: [], park: [], knoten: [{ s: 50 }], fgs: [{ s: 30, seitenstrasse: false }] })
    expect(ohne.filter(m => m.grund === 'fgs-abstand').map(m => m.text)).toEqual(['20,0 m zum Knoten'])
  })
})

// ── Bearbeiter: Enden ziehen, am Bord fangen, speichern, laden, Neubildung, zurücksetzen ──
describe('FGS von Hand', () => {
  const d0 = dL()
  const linien = fgsFangLinien(planBord(d0.ab, d0.flaechen))
  // gerechnete Teile (wie der Klick im Plan sie übergibt), dann das Nordende des Nordteils schräg über den Bord hinaus gezogen
  const start: TeilHand[] = [{ p0: pt(50, -5), p1: pt(50, -1.3) }, { p0: pt(50, 1.3), p1: pt(50, 5) }]
  const gefangen = endeAmBordFangen(pt(51, 5.6), start[1].p0, linien, 1.5)
  const hand: StreifenVonHand = { id: fgsSchluessel(FGS_L), teile: [start[0], { p0: start[1].p0, p1: gefangen.p }], breite: 3 }
  it('das gezogene Ende sitzt 0,30 m vor dem Bord N 5,3 auf der gezogenen Geraden', () => {
    expect(linien.length).toBeGreaterThan(0)
    expect(gefangen.bord![1] - N0).toBeCloseTo(5.3, 9)
    expect(Math.hypot(gefangen.bord![0] - gefangen.p[0], gefangen.bord![1] - gefangen.p[1])).toBeCloseTo(0.3, 9)
    // auf der Geraden vom anderen Ende durch den gezogenen Punkt
    const r = [1, 4.3], v = [gefangen.p[0] - start[1].p0[0], gefangen.p[1] - start[1].p0[1]]
    expect(r[0] * v[1] - r[1] * v[0]).toBeCloseTo(0, 6)
  })
  it('alle Pläne zeigen den Streifen von Hand mit «Lage von Hand angepasst», Breite von Hand; Bericht-Text ebenso', () => {
    const liste = fgsHandSetzen(undefined, hand)
    for (const modus of ['bestand', 'planung', 'aenderung'] as const) {
      const d = dL({ fgsHand: liste, ...(modus !== 'bestand' ? { modus, planung: true } : {}) })
      const html = renderToStaticMarkup(<PlanSvg d={d} k={10} />)
      const l = liste[0].teile.map(teilLaenge)
      expect(fgsText(html, 275422258)).toBe(`${m1(l[1])} + ${m1(l[0])} m · Insel · ${LAGE_VON_HAND}`)
      // Breite 3 m: der unveränderte (senkrechte) Teil ist entlang der Fahrbahn 3 m breit, der schräg gezogene breiter
      const ausdehnung = balken(html, d).map(e => { const ss = e.map(x => x[0]); return Math.max(...ss) - Math.min(...ss) })
      expect(Math.min(...ausdehnung)).toBeCloseTo(3, 1)
      expect(Math.max(...ausdehnung)).toBeGreaterThan(3.5)
    }
  })
  it('zurücksetzen: ohne Angabe von Hand wieder der gerechnete Streifen', () => {
    const liste = fgsHandOhne(fgsHandSetzen(undefined, hand), hand.id)
    expect(liste).toBeUndefined()
    expect(fgsText(renderToStaticMarkup(<PlanSvg d={dL({ fgsHand: liste })} k={10} />), 275422258)).toBe('3,7 + 3,7 m · Insel')
  })

  // Fall-Datei (Fixture wie haltestelleGemessen.test.tsx)
  const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
  const lonW = (xM: number) => ({ lat: 47, lon: 7.4 - xM * M_LON })
  const cand = (id: number, x0: number, x1: number, speed: number): Cand =>
    ({ id, wayId: id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [lonW(x0), lonW(x1)], selected: true, bern: { dtv: 3000, speed, dtvGeprueft: true } })
  const fuenf = (speeds = [50, 30, 30, 30, 30]): Cand[] => [cand(1, 0, 59, speeds[0]), cand(2, 59, 150, speeds[1]), cand(3, 150, 315, speeds[2]),
    cand(4, 315, 520, speeds[3]), cand(5, 520, 754, speeds[4])]
  // Streifen quer über die Achse bei x
  const bei = (x: number, id: string): StreifenVonHand => {
    const c = zuLv95(lonW(x).lat, lonW(x).lon)
    return { id, teile: [{ p0: [c[0], c[1] - 3.7], p1: [c[0], c[1] + 3.7] }] }
  }
  it('Speichern und Laden: gleich auf den Zentimeter; ein Fall ohne das Feld lädt; ungültige Angaben werden abgelehnt', () => {
    const cands = fuenf()
    const sections = candsToSections(cands, 'bern')
    const liste = fgsHandSetzen(undefined, { ...bei(20, '275422258'), breite: 3.5 })
    const text = fallText({ standard: 'bern', gebiet: 'bern', strasse: 'Teststrasse', sections: [{ ...sections[0], fgsHand: liste }, ...sections.slice(1)], cands, quellen: [] })
    const f = fallLesen(text)
    expect(f.sections[0].fgsHand).toEqual(liste)
    expect(fallLesen(fallText(f)).sections[0].fgsHand).toEqual(liste)
    expect(fallLesen(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections, cands, quellen: [] })).sections[0].fgsHand).toBeUndefined()
    const mit = (aendern: (h: Record<string, unknown>) => void) => { const x = JSON.parse(text); aendern(x.sections[0].fgsHand[0]); return JSON.stringify(x) }
    expect(() => fallLesen(mit(h => { h.breite = 40 }))).toThrow(/fgsHand/)
    expect(() => fallLesen(mit(h => { h.teile = [] }))).toThrow(/fgsHand/)
    expect(() => fallLesen(mit(h => { (h.teile as { p0: unknown }[])[0].p0 = [1, 2, 3] }))).toThrow(/fgsHand/)
    expect(() => fallLesen(mit(h => { h.farbe = 'gelb' }))).toThrow(/fgsHand/)
    const doppelt = JSON.parse(text); doppelt.sections[0].fgsHand.push(doppelt.sections[0].fgsHand[0])
    expect(() => fallLesen(JSON.stringify(doppelt))).toThrow(/zweites Mal/)
  })
  it('Neubildung: aus zwei Abschnitten wird einer, beide Streifen von Hand bleiben; zerfällt er, geht jeder an den Teil seiner Mitte', () => {
    const cands = fuenf()
    const alt = candsToSections(cands, 'bern')
    expect(alt).toHaveLength(2)
    alt[0] = { ...alt[0], fgsHand: [bei(20, 'a')] }
    alt[1] = { ...alt[1], fgsHand: [bei(200, 'b')] }
    cands[0] = { ...cands[0], hand: { speed: 30 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections).toHaveLength(1)
    expect(r.sections[0].fgsHand?.map(x => x.id).sort()).toEqual(['a', 'b'])
    expect(r.verloren).toEqual([])
    // zerfallen: Segment 5 bekommt ein anderes Tempo
    const c2 = fuenf([30, 30, 30, 30, 30])
    const eins = candsToSections(c2, 'bern')
    eins[0] = { ...eins[0], fgsHand: [bei(80, 'vorn'), bei(600, 'hinten'), bei(1500, 'weg')] }
    c2[4] = { ...c2[4], hand: { speed: 50 } }
    const z = abschnitteNeuBilden(eins, c2, 'bern')
    const wo = (id: string) => z.sections.findIndex(s => s.fgsHand?.some(x => x.id === id))
    const mitSeg5 = z.sections.findIndex(s => s.candIds?.includes(5))
    expect([wo('vorn') !== mitSeg5, wo('hinten'), wo('weg')]).toEqual([true, mitSeg5, -1])
    expect(z.verloren.map(v => v.nr)).toEqual([1])
    expect(fgsHandVerteilen(eins, z.sections, c2).verloren).toEqual([1])
  })
})
