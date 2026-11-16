// Markierungen an der Führungslinie aus der AV (seit 13.11.2026, Plan AV-Geometrie A2): Bordmodell im Bestandesplan (planBord.ts,
// PlanSvg). Synthetische AV-Flächen in LV95 (mit Lage PlanFlaeche.lv, damit das Bordmodell greift), Koordinaten relativ zu
// E 2 600 000 / N 1 200 000. Gemessen wird an der fertig gezeichneten Linie: lagetreu über die Lageabbildung zurück nach LV95,
// abgewickelt in (s, q).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { INSEL_GRAU, lagenAnRaendern, LINKS, NEU_ROT, OBEN, PlanSvg, planRahmen, Q_MAX, type PlanDaten, type PlanSegment } from './Bestandsplan'
import { kurzbilanz, querschnittAenderungen } from './aenderungen'
import { abwicklung, fahrbahnraender, flaechenAbwickeln, lageAbbildung } from './bestand'
import { abzweigungenVon, bordSeite, planBord } from './planBord'
import type { Teil } from './aufteilung'
import type { AvFlaecheLv, P } from './kartenbaustein/bordmodell'
import type { HaltBestand, KnotenBestand } from './bestandOsm'

const E0 = 2600000, N0 = 1200000
const pt = (e: number, n: number): P => [E0 + e, N0 + n]
const rechteck = (e0: number, e1: number, n0: number, n1: number): P[] => [pt(e0, n0), pt(e1, n0), pt(e1, n1), pt(e0, n1)]
const fl = (art: string, ...ringe: P[][]): AvFlaecheLv => ({ art, ringe })
/** Bogen um (ce, cn) mit Radius r von w0 nach w1 [Grad], n Teilstrecken, ohne Anfangspunkt (wie bordmodell.test.ts) */
const bogen = (ce: number, cn: number, r: number, w0: number, w1: number, n = 8): P[] =>
  Array.from({ length: n }, (_, k) => { const w = (w0 + (w1 - w0) * (k + 1) / n) * Math.PI / 180; return pt(ce + r * Math.cos(w), cn + r * Math.sin(w)) })
const trottoirs = (e0 = -50, e1 = 150, b = 4) => [fl('Trottoir', rechteck(e0, e1, b, b + 3)), fl('Trottoir', rechteck(e0, e1, -b - 3, -b))]
const gerade = (e0 = -50, e1 = 150) => [fl('Strasse_Weg', rechteck(e0, e1, -4, 4)), ...trottoirs(e0, e1)]
const t = (art: Teil['art'], breite: number, richtung?: 'A' | 'B'): Teil => ({ art, breite, ...(richtung ? { richtung } : {}) })
const VS16 = [t('Velostreifen', 1.6), t('Fahrspur', 2.4, 'B'), t('Fahrspur', 2.4, 'A'), t('Velostreifen', 1.6)]
const leer = { fgs: [], knoten: [], lsa: [], haltestellen: [] }

// Plandaten wie App.bestandLaden: Flächen über die Abwicklung (mit lv), Ränder aus der Abtastung
function daten(av: AvFlaecheLv[], achse: P[], teile: Teil[], extra: Partial<PlanDaten> = {}, seg: Partial<PlanSegment> = {}): PlanDaten {
  const ab = abwicklung([achse])
  const flaechen = flaechenAbwickeln(av, f => f.art, ab)
  const raender = fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 1, 25, flaechen.filter(f => f.art === 'Verkehrsinsel'))
  return { ab, flaechen, park: [], raender, osm: leer, segmente: [{ id: 1, wayId: 1, name: 'T', s0: 0, s1: ab.laenge, nr: '1.1', ausgang: teile, ...seg }], ...extra }
}
const ohneLv = (d: PlanDaten): PlanDaten => ({ ...d, flaechen: d.flaechen.map(({ lv: _lv, ...f }) => f) })
// Linien einer Art im SVG als Pixelpunkte, in der Reihenfolge des Dokuments (Grenzen von Rand B nach Rand A, je Lauf ein Stück)
const linienPx = (html: string, art = 'velo'): [number, number][][] => [...html.matchAll(new RegExp(`class="plan-linie plan-linie-${art}" points="([^"]+)"`, 'g'))]
  .map(m => m[1].split(' ').map(p => p.split(',').map(Number) as [number, number]))
// lagetreu, 50 px/m (Rundung auf 0,1 px = 2 mm): Linien zurück nach LV95 (relativ)
const K = 50
function lagetreu(d: PlanDaten) {
  const abb = lageAbbildung(d.ab, 'lagetreu', Q_MAX), r = planRahmen(abb, K)
  const html = renderToStaticMarkup(<PlanSvg d={d} k={K} abb={abb} />)
  const zuLv = ([x, y]: [number, number]): [number, number] => { const c = abb.inv((x - r.links) / K, (y - r.oben) / K); return [c[0] - E0, c[1] - N0] }
  return { html, linien: (art = 'velo') => linienPx(html, art).map(l => l.map(zuLv)) }
}
// abgewickelt, 10 px/m: Pixel → (s, q) (planAchsen: x = LINKS + (L − s)·k, y = OBEN + (Q_MAX − q)·k)
function abgewickelt(d: PlanDaten, k = 10) {
  const html = renderToStaticMarkup(<PlanSvg d={d} k={k} />)
  const sq = ([x, y]: [number, number]): [number, number] => [d.ab.laenge - (x - LINKS) / k, Q_MAX - (y - OBEN) / k]
  return { html, linien: (art = 'velo') => linienPx(html, art).map(l => l.map(sq)), sq }
}
function abstandZurLinie(p: [number, number], l: [number, number][]): number {
  let m = Infinity
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
    const u = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
    m = Math.min(m, Math.hypot(a[0] + u * dx - p[0], a[1] + u * dy - p[1]))
  }
  return m
}
const maxAbw = (l: [number, number][], n: number) => Math.max(...l.map(p => Math.abs(p[1] - n)))

describe('Seiten an einer Stelle umgerechnet (bordSeite)', () => {
  it('Seite A = rechts, Seite B = links; einseitiger Velostreifen 1,80 m auf Seite A bei umgekehrter Achsrichtung bleibt auf Seite A', () => {
    expect([bordSeite('A'), bordSeite('B')]).toEqual(['rechts', 'links'])
    // Fahrbahn N −3 … +5 (unsymmetrisch), Achse von Osten nach Westen: Seite A (rechts der Fahrtrichtung A) ist der Norden, Bord N +5
    const av = [fl('Strasse_Weg', rechteck(-50, 150, -3, 5)), fl('Trottoir', rechteck(-50, 150, 5, 8)), fl('Trottoir', rechteck(-50, 150, -6, -3))]
    const d = daten(av, [pt(100, 0), pt(0, 0)], [t('Fahrspur', 3.1, 'B'), t('Fahrspur', 3.1, 'A'), t('Velostreifen', 1.8)])
    // die abgetasteten Ränder absichtlich falsch (±4): gezeichnet wird am AV-Bord
    const dd = { ...d, raender: d.raender.map(r => ({ ...r, links: -4, rechts: 4 })) }
    const velo = lagetreu(dd).linien()
    expect(velo).toHaveLength(1)
    expect(velo[0].length).toBeGreaterThan(50)
    expect(maxAbw(velo[0], 5 - 1.8)).toBeLessThan(0.01)          // gespiegelt läge sie bei N −3 + 1,80 = −1,20
    expect(Math.min(...velo[0].map(p => p[0]))).toBeCloseTo(0, 1)
    expect(Math.max(...velo[0].map(p => p[0]))).toBeCloseTo(100, 1)
    // im Plan Seite A oben: q +3,20
    expect(maxAbw(abgewickelt(dd).linien()[0], 3.2)).toBeLessThan(0.051)
    // Bordmodell: die Seite 'rechts' ist bei dieser Achse der Bord im Norden
    const pb = planBord(d.ab, d.flaechen)!
    expect(pb.modell.rand.rechts.teile.flat().every(p => Math.abs(p[1] - N0 - 5) < 1e-9)).toBe(true)
    expect(pb.kante('A', 50, 1.8)).toBeCloseTo(3.2, 9)
    expect(pb.kante('B', 50, 0)).toBeCloseTo(-3, 9)
  })
})

describe('Randelemente als Parallelen zum gemessenen Bord', () => {
  const teile = [t('Velostreifen', 1.6), t('Fahrspur', 2.3, 'B'), t('Fahrspur', 2.3, 'A'), t('Velostreifen', 1.8)]
  it('Borde 8,00 m auseinander, OSM-Achse 8° schräg über die Fahrbahn: innere Linien 1,60 bzw. 1,80 m senkrecht vom Bord, wie mit gerader Achse', () => {
    const gerade_ = lagetreu(daten(gerade(), [pt(-10, 0), pt(60, 0)], teile)).linien()
    const schraeg = lagetreu(daten(gerade(), [pt(0, 3.5), pt(50, -3.5)], teile)).linien()   // 7 m auf 50 m: 8,0°
    expect([gerade_.length, schraeg.length]).toEqual([2, 2])
    // Seite B (links der Fahrtrichtung, Norden): 4 − 1,60; Seite A (Süden): −4 + 1,80; Toleranz 1 cm, über die ganze Länge
    expect(schraeg[0].length).toBeGreaterThan(50)
    expect(maxAbw(schraeg[0], 2.4)).toBeLessThan(0.01)
    expect(maxAbw(schraeg[1], -2.2)).toBeLessThan(0.01)
    expect(maxAbw(gerade_[0], 2.4)).toBeLessThan(0.01)
    expect(maxAbw(gerade_[1], -2.2)).toBeLessThan(0.01)
    // dieselbe Linie auf dem inneren Teilstück E 10 … 40
    for (const j of [0, 1]) for (const p of schraeg[j].filter(p => p[0] >= 10 && p[0] <= 40)) expect(abstandZurLinie(p, gerade_[j])).toBeLessThan(0.01)
    // Gegenprobe ohne Lage der Flächen (Ränder quer zur schiefen Achse, wie bis A1): dort wächst der Abstand mit 1/cos bzw. schrumpft
    const alt = lagetreu(ohneLv(daten(gerade(), [pt(0, 3.5), pt(50, -3.5)], teile))).linien()
    expect(Math.max(maxAbw(alt[0], 2.4), maxAbw(alt[1], -2.2))).toBeGreaterThan(0.01)
  })
  it('Teilstück einer langen Fläche (Ecken E −300 und E 400, wie Aegertenstrasse): Abstand überall 1,60 m, von Station 0 bis zum Ende', () => {
    const v = lagetreu(daten(gerade(-300, 400), [pt(0, 0), pt(100, 0)], VS16)).linien()
    expect(v).toHaveLength(2)
    for (const [j, n] of [[0, 2.4], [1, -2.4]] as const) {
      expect(maxAbw(v[j], n)).toBeLessThan(0.01)
      expect(Math.min(...v[j].map(p => p[0]))).toBeCloseTo(0, 1)
      expect(Math.max(...v[j].map(p => p[0]))).toBeCloseTo(100, 1)
    }
  })
  it('Spurgruppe zwischen den inneren Kanten: Mittellinie in der Mitte, auch bei schiefer Achse', () => {
    const m = lagetreu(daten(gerade(), [pt(0, 3.5), pt(50, -3.5)], VS16)).linien('mitte')
    expect(m).toHaveLength(1)
    expect(maxAbw(m[0], 0)).toBeLessThan(0.01)
  })
})

describe('Haltestellenbucht: Velostreifen an der Führungslinie, Zickzack am Bord der Bucht', () => {
  // Bucht im Süden (Seite A, rechts der Achse nach Osten): Rampen E 40 … 49 und 61 … 70, Sohle N −7
  const bucht = [
    fl('Strasse_Weg', [pt(-50, -4), pt(40, -4), pt(49, -7), pt(61, -7), pt(70, -4), pt(150, -4), pt(150, 4), pt(-50, 4)]),
    fl('Trottoir', [pt(-50, -10), pt(150, -10), pt(150, -4), pt(70, -4), pt(61, -7), pt(49, -7), pt(40, -4), pt(-50, -4)]),
    fl('Trottoir', rechteck(-50, 150, 4, 7)),
  ]
  const halt: HaltBestand = { id: 7, s: 55, q: 8, p: pt(55, -8), name: 'Buchtweg', tram: false }
  const d = daten(bucht, [pt(0, 0), pt(100, 0)], VS16, { osm: { ...leer, haltestellen: [halt] } })
  it('Velostreifen A 1,60 m von der durchgehenden Führungslinie (gerade vorbei), ohne Lücke', () => {
    const v = lagetreu(d).linien()
    expect(v).toHaveLength(2)
    expect(maxAbw(v[1], -2.4)).toBeLessThan(0.01)
    expect(v[1].filter(p => p[0] > 49 && p[0] < 61).length).toBeGreaterThanOrEqual(10)
    const pb = planBord(d.ab, d.flaechen, [], [{ p: pt(55, -8), seite: 'A' }])!
    expect(pb.modell.abweichungen.map(a => [a.seite, a.art, a.verbunden])).toEqual([['rechts', 'bucht', true]])
  })
  it('Zickzack und Haltekante am gemessenen Rand in der Bucht (Sohle q 7), Amplitude 1 m zur Fahrbahn', () => {
    const { html, sq } = abgewickelt(d)
    const zz = html.match(/class="plan-zickzack" d="([^"]+)"/)![1].split(/ (?=[ML])/)
    expect(zz[0].startsWith('M')).toBe(true)
    const pts = zz.map(x => sq(x.slice(1).split(' ').map(Number) as [number, number]))
    // Feld 45 … 65 (Länge angenommen 20 m um den OSM-Punkt): Bord an 50 und 60 in der Sohle, Amplitude an 55
    const bei = (s: number) => pts.filter(p => Math.abs(p[0] - s) < 0.01).map(p => Math.round(p[1] * 100) / 100)
    expect(bei(50)).toEqual([7])
    expect(bei(60)).toEqual([7])
    expect(bei(55)).toEqual([6])
    expect(bei(45)).toEqual([5.67, 4.61])   // Rampe 1:3: Bord 4 + 3·5/9, Amplitude 1 m senkrecht zur Rampe (in q 1/cos 18,4° = 1,05)
    // Haltekante 0,80 m mittig auf dem Rand der Bucht
    const kante = [...html.matchAll(/<polygon points="([^"]+)" fill="#0f766e"/g)].flatMap(m => m[1].split(' ').map(p => sq(p.split(',').map(Number) as [number, number])))
    expect(kante.filter(p => Math.abs(p[0] - 55) < 0.01).map(p => Math.round(p[1] * 10) / 10).sort()).toEqual([6.6, 7.4])
    expect(html).toContain('Bus Buchtweg · Seite A')
  })
  it('dieselbe Ausbuchtung ohne Haltestelle: keine bestätigte Bucht, der Velostreifen folgt dem Bord', () => {
    const v = lagetreu(daten(bucht, [pt(0, 0), pt(100, 0)], VS16)).linien()
    const bei55 = v[1].filter(p => Math.abs(p[0] - 55) < 0.01)
    expect(bei55.length).toBe(1)
    expect(bei55[0][1]).toBeCloseTo(-7 + 1.6, 2)
  })
})

describe('Einmündung und offene Kante', () => {
  // Seitenstrasse im Norden (Seite B) E 47 … 53 bis N 40, Eckbögen r 3: der Umriss läuft ohne Unterbruch um die Ecke
  const einmuendung = (): AvFlaecheLv[] => [
    fl('Strasse_Weg', [pt(-50, -4), pt(150, -4), pt(150, 4), pt(56, 4), ...bogen(56, 7, 3, -90, -180), pt(53, 40), pt(47, 40), pt(47, 7),
      ...bogen(44, 7, 3, 0, -90), pt(-50, 4)]),
    fl('Trottoir', rechteck(-50, 47, 4, 40)), fl('Trottoir', rechteck(53, 150, 4, 40)), fl('Trottoir', rechteck(-50, 150, -7, -4)),
  ]
  const knoten: KnotenBestand = { id: 9, s: 50, q: 0, p: pt(50, 0), arme: [{ name: 'Seitengasse', hw: 'residential', richtung: [0, -1], einbahn: false }],
    armeTotal: 3, lsa: false, name: 'Seitengasse' }
  it('mit OSM-Abzweigung: Velostreifen B gerade über die Mündung (q −2,40), Führungslinie konstruiert, nie gemessener Bord', () => {
    const d = daten(einmuendung(), [pt(0, 0), pt(100, 0)], VS16, { osm: { ...leer, knoten: [knoten] } })
    const v = abgewickelt(d).linien()
    expect(v).toHaveLength(2)
    expect(maxAbw(v[0], -2.4)).toBeLessThan(0.051)
    expect(v[0].filter(p => p[0] > 44 && p[0] < 56).length).toBeGreaterThanOrEqual(10)
    expect(Math.min(...v[0].map(p => p[0]))).toBeCloseTo(0, 1)
    expect(Math.max(...v[0].map(p => p[0]))).toBeCloseTo(100, 1)
    // die Führungslinie geht gerade durch (kante −4), der gemessene Rand nicht (die Seitenstrasse hat an s 50 keinen Bord)
    const ab = d.ab, pb = planBord(ab, d.flaechen, [{ p: pt(50, 0), arm: pt(50, 10) }])!
    expect(pb.modell.fuehrung.links.verbindungen.map(x => x.art)).toEqual(['einmuendung'])
    expect(pb.kante('B', 50, 0)).toBeCloseTo(-4, 9)
    expect(pb.bordKante('B', 50, 0)).toBeNull()
  })
  it('ohne OSM-Abzweigung, Bord danach in derselben Flucht: Öffnung (Nachtrag B, BK3), Velostreifen B gerade darüber wie bei einer ' +
    'Einmündung; mit 1 m versetztem Bord danach bleibt «Rand unbekannt» und die Lücke in den Markierungen', () => {
    const v = abgewickelt(daten(einmuendung(), [pt(0, 0), pt(100, 0)], VS16)).linien()
    expect(v).toHaveLength(2)
    expect(maxAbw(v[0], -2.4)).toBeLessThan(0.051)
    expect(v[0].filter(p => p[0] > 44 && p[0] < 56).length).toBeGreaterThanOrEqual(10)
    // Gegenfall: Bord nach der Mündung 1 m weiter aussen (N 5)
    const versetzt = [fl('Strasse_Weg', [pt(-50, -4), pt(150, -4), pt(150, 5), pt(56, 5), pt(56, 40), pt(47, 40), pt(47, 7),
      ...bogen(44, 7, 3, 0, -90), pt(-50, 4)]), fl('Trottoir', rechteck(-50, 47, 4, 40)), fl('Trottoir', rechteck(56, 150, 5, 40)), fl('Trottoir', rechteck(-50, 150, -7, -4))]
    const w = abgewickelt(daten(versetzt, [pt(0, 0), pt(100, 0)], VS16)).linien()
    expect(w.length).toBe(3)                                     // Seite B in zwei Stücken, Seite A durchgehend
    expect(w.slice(0, 2).every(l => l.every(p => p[0] <= 44.01 || p[0] >= 55.99))).toBe(true)
    // der Velostreifen A hängt nur am Bord A: durchgehend, auch neben der Lücke der Seite B (grenzeOffen)
    expect(w[2].filter(p => p[0] > 44 && p[0] < 56).length).toBeGreaterThanOrEqual(10)
    expect(maxAbw(w[2], 2.4)).toBeLessThan(0.051)
  })
  it('Fussweg in der Fläche Strasse_Weg (offene Kante, Bord in der Flucht): Öffnung (BK3), Markierungen und Mittellinie gerade darüber', () => {
    const fussweg = [
      fl('Strasse_Weg', [pt(-50, -4), pt(150, -4), pt(150, 4), pt(51.5, 4), pt(51.5, 12), pt(48.5, 12), pt(48.5, 4), pt(-50, 4)]),
      fl('Trottoir', rechteck(-50, 48.5, 4, 7)), fl('Gartenanlage', rechteck(-50, 48.5, 7, 20)),
      fl('Trottoir', rechteck(51.5, 150, 4, 7)), fl('Gartenanlage', rechteck(51.5, 150, 7, 20)), fl('Trottoir', rechteck(-50, 150, -7, -4)),
    ]
    const { linien } = abgewickelt(daten(fussweg, [pt(0, 0), pt(100, 0)], VS16))
    const v = linien()
    expect(v).toHaveLength(2)
    expect(maxAbw(v[0], -2.4)).toBeLessThan(0.051)
    expect(v[0].filter(p => p[0] > 48.5 && p[0] < 51.5).length).toBeGreaterThanOrEqual(2)
    expect(linien('mitte')).toHaveLength(1)
  })
})

describe('Planung von Hand gegen den Bord aus der AV', () => {
  // Bord B N +4 (Norden, q −4), Bord A N −3,5 (q +3,5): 7,50 m; die abgetasteten Ränder absichtlich 10 m (±5)
  const av = [fl('Strasse_Weg', rechteck(-50, 150, -3.5, 4)), fl('Trottoir', rechteck(-50, 150, 4, 7)), fl('Trottoir', rechteck(-50, 150, -6.5, -3.5))]
  const plan = [t('Velostreifen', 1.5), t('Fahrspur', 5.5), t('Velostreifen', 1.5)]
  const d0 = daten(av, [pt(0, 0), pt(100, 0)], plan, { modus: 'planung', planung: true },
    { planVonHand: true, verfuegbar: 7.5, status: 'konzeptHand', planText: '' })
  const d = { ...d0, raender: d0.raender.map(r => ({ ...r, links: -5, rechts: 5 })) }
  const yVon = (q: number) => (64 + (22 - q) * 10).toFixed(1)
  it('Spur 5,50 m bei 4,50 m Platz: weiterhin 5,50 m, Fehlmass 1,00 m zwischen Spur und Velostreifen A', () => {
    const { html } = abgewickelt(d)
    const [lB, lA] = linienPx(html).map(l => l.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`))
    expect(lB).toContain(`540.0,${yVon(-2.5)}`)
    expect(lA).toContain(`540.0,${yVon(2)}`)
    const fehl = html.match(/class="plan-fehlmass" points="([^"]+)"/)
    expect(fehl).not.toBeNull()
    expect(new Set(fehl![1].split(' ').map(p => p.split(',')[1]))).toEqual(new Set([yVon(2), yVon(3)]))
    expect(html).toMatch(/class="plan-fehlmass-text"[^>]*><title>[^<]*<\/title>Fehlmass 1,00 m<\/text>/)
    // lagenAnRaendern mit Zahlen wie lagenExakt
    expect(lagenAnRaendern(plan, -4, 3.5, true).rest).toEqual({ q0: 2, q1: 3, wert: -1 })
  })
  it('ohne Lage der Flächen (lv): wie bisher an den abgetasteten Rändern (±5), Rest statt Fehlmass', () => {
    const { html } = abgewickelt(ohneLv(d))
    const [lB] = linienPx(html).map(l => l.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`))
    expect(lB).toContain(`540.0,${yVon(-3.5)}`)
    expect(html).not.toContain('class="plan-fehlmass"')
    expect(html).toContain('class="plan-rest"')
  })
})

describe('Nebenwirkungen mit Bordmodell: Trottoirnase, Änderungsplan, Engstellen- und Inselklammern', () => {
  // Fahrbahn N −5 … 5, Trottoirnase im Norden (Seite B) E 40 … 49 bis N 2,3: dort 7,30 m statt 10,00 m
  const av = [fl('Strasse_Weg', [pt(-50, -5), pt(150, -5), pt(150, 5), pt(49, 5), pt(49, 2.3), pt(40, 2.3), pt(40, 5), pt(-50, 5)]),
    fl('Trottoir', rechteck(-50, 150, 5, 8)), fl('Trottoir', rechteck(40, 49, 2.3, 5)), fl('Trottoir', rechteck(-50, 150, -8, -5))]
  const heute = [t('Parkierung', 2), t('Fahrspur', 3), t('Fahrspur', 3), t('Parkierung', 2)]
  const plan = [t('Parkierung', 2), t('Fahrspur', 3), t('Fahrspur', 2.5), t('Velostreifen', 2.5)]
  const aenderungen = querschnittAenderungen(heute, plan)
  const seg: Partial<PlanSegment> = { aenderungen, ausgangHeute: heute, kurzbilanz: kurzbilanz(aenderungen, { A: [], B: [] }), status: 'konzept', planText: 'Konzept: x',
    engstellen: [{ s0: 40, s1: 49, breite: 7.3, text: 'Engstelle 7,30 m · Konzept ohne Platz', seite: 'A' }],
    inselEngstellen: [{ s0: 70, s1: 77, text: 'Insel I1 · Richtung A: Fahrspur 3,20 m (Mindestmass 3,00 m)', unterMin: false, seite: 'A' }] }
  it('Planung und Änderungen: Parkierung B folgt der Nase (Restbreite), Velostreifen A gerade; Klammern bleiben; im Änderungsplan rot', () => {
    for (const modus of ['planung', 'aenderung'] as const) {
      const d = daten(av, [pt(0, 0), pt(100, 0)], plan, { modus, planung: true }, seg)
      const { html, linien } = abgewickelt(d)
      const v = linien()
      expect(v).toHaveLength(1)
      expect(maxAbw(v[0], 2.5)).toBeLessThan(0.051)                  // Bord A q 5 − 2,50
      if (modus === 'aenderung') expect(html).toMatch(new RegExp(`class="plan-linie plan-linie-velo"[^>]*stroke="${NEU_ROT}"`))
      // Umriss der Parkierung B (keine Parkfelder): an der Nase s 45 aussen am Bord q −2,30, innen −0,30; daneben −5 … −3
      const umriss = [...html.matchAll(/<polygon points="([^"]+)"[^>]*class="plan-park-umriss"/g)].flatMap(m => m[1].split(' '))
      expect(umriss).toEqual(expect.arrayContaining(['590.0,307.0', '590.0,287.0', '840.0,334.0', '840.0,314.0']))
      expect(html).toContain('class="plan-engstelle"')
      expect(html).toContain('<title>Engstelle 7,30 m · Konzept ohne Platz</title>')
      expect(html).toMatch(new RegExp(`class="plan-insel-engstelle"><title>[^<]*</title><polyline[^>]*stroke="${INSEL_GRAU}"`))
    }
  })
  it('Bestand: Bänder an der Nase schmaler, Spuren mit Pfeilen, kein Element ausserhalb des Bords', () => {
    const d = daten(av, [pt(0, 0), pt(100, 0)], [t('Parkierung', 2), t('Fahrspur', 3, 'B'), t('Fahrspur', 3, 'A'), t('Parkierung', 2)])
    const { html, linien } = abgewickelt(d)
    const m = linien('mitte')
    expect(m).toHaveLength(1)
    // Mitte der Spurgruppe: neben der Nase (−3 … 3) bei 0, an der Nase (−0,3 … 3) bei 1,35
    const bei = (s: number) => m[0].filter(p => Math.abs(p[0] - s) < 0.01).map(p => Math.round(p[1] * 100) / 100)
    expect(bei(20)).toEqual([0])
    expect(bei(45)).toEqual([1.35])
    expect(html).toContain('stroke-width="1.6" stroke-linecap="round"')   // Pfeile der Spuren
  })
})

describe('Laufzeit des Bordmodells', () => {
  it('600 m mit 24 Seitenstrassen, Trottoirs, Gärten und Gebäuden (rund 80 Flächen): Bordmodell und Plan', () => {
    const av: AvFlaecheLv[] = []
    const strasse: P[] = [pt(-50, -4)]
    const oben: P[] = []
    for (let i = 0; i < 12; i++) {
      const e = 25 + i * 50
      // unten (Süden) eine Seitenstrasse je 50 m, oben versetzt
      strasse.push(pt(e - 3, -4), pt(e - 3, -40), pt(e + 3, -40), pt(e + 3, -4))
      oben.unshift(pt(e + 28, 4), pt(e + 28, 40), pt(e + 22, 40), pt(e + 22, 4))
    }
    strasse.push(pt(650, -4), pt(650, 4), ...oben, pt(-50, 4))
    av.push(fl('Strasse_Weg', strasse))
    const kanten = [-50, ...Array.from({ length: 12 }, (_, i) => [25 + i * 50 - 3, 25 + i * 50 + 3]).flat(), 650]
    for (let j = 0; j + 1 < kanten.length; j += 2) {
      av.push(fl('Trottoir', rechteck(kanten[j], kanten[j + 1], -7, -4)), fl('Gartenanlage', rechteck(kanten[j], kanten[j + 1], -12, -7)),
        fl('Gebaeude', rechteck(kanten[j] + 2, kanten[j + 1] - 2, -25, -14)))
      av.push(fl('Trottoir', rechteck(kanten[j] + 25, kanten[j + 1] + 25, 4, 7)), fl('Gartenanlage', rechteck(kanten[j] + 25, kanten[j + 1] + 25, 7, 12)),
        fl('Gebaeude', rechteck(kanten[j] + 27, kanten[j + 1] + 23, 14, 25)))
    }
    const achse = Array.from({ length: 61 }, (_, i) => pt(i * 10, 0.4 * Math.sin(i / 3)))
    const d = daten(av, achse, VS16)
    const t0 = performance.now()
    const pb = planBord(d.ab, d.flaechen)!
    const t1 = performance.now()
    const html = renderToStaticMarkup(<PlanSvg d={d} k={5} />)
    const t2 = performance.now()
    console.log(`Bordmodell 600 m, ${av.length} Flächen, ${pb.modell.stuecke.length} Bordstücke: ${(t1 - t0).toFixed(0)} ms; Plan (SVG) ${(t2 - t1).toFixed(0)} ms`)
    expect(pb.hat.A && pb.hat.B).toBe(true)
    expect(html).toContain('plan-linie-velo')
    expect(t1 - t0).toBeLessThan(5000)
  })
})

// Einmündung am Abschnittsanfang in einer Kurve (seit 14.11.2026, Plan A5): die gestrichelte Linie folgt der Verbindung des Bordmodells
// (Verbindung.linie, entlang der Achskrümmung verlängert) statt gerade von «von» nach «bis». Geometrie wie bordmodell.test.ts, Nachtrag 6:
// Achse Radius 50 m um (0, 50), Borde R 46 innen und R 54 aussen, Seitenstrasse E −6 … 6 nach Süden am Anfang
describe('Verbindung entlang ihrer Linie in einer Kurve', () => {
  const MP = pt(0, 50)
  const kreis = (r: number, w0: number, w1: number, schritt = 0.25): P[] => {
    const n = Math.max(1, Math.round(Math.abs(w1 - w0) / schritt))
    return Array.from({ length: n + 1 }, (_, k) => { const w = (w0 + (w1 - w0) * k / n) * Math.PI / 180; return [MP[0] + r * Math.cos(w), MP[1] + r * Math.sin(w)] as P })
  }
  const w6 = -90 + Math.asin(6 / 54) * 180 / Math.PI
  const av = [fl('Strasse_Weg', [...kreis(54, 30, w6), pt(6, -30), pt(-6, -30), ...kreis(54, -180 - w6, -150), ...kreis(46, -150, 30)]),
    fl('Gartenanlage', rechteck(-100, 120, -60, 120))]
  // Knoten am Anfang mit Arm nach Süden: rechts der Achse (nach Osten) = Seite A, in (s, q) die Richtung (0, 1)
  const knoten: KnotenBestand = { id: 3, s: 0, q: 0, p: pt(0, 0), arme: [{ name: 'Südgasse', hw: 'residential', richtung: [0, 1], einbahn: false }],
    armeTotal: 3, lsa: false, name: 'Südgasse' }
  const d = daten(av, kreis(50, -90, -30, 0.5), [t('Fahrspur', 4, 'B'), t('Fahrspur', 4, 'A')], { osm: { ...leer, knoten: [knoten] } })
  it('lagetreu: die Linie auf Seite A liegt auf dem Bogen R 54 (höchstens 1 cm daneben), nicht auf der Sehne', () => {
    const abb = lageAbbildung(d.ab, 'lagetreu', Q_MAX), r = planRahmen(abb, K)
    const html = renderToStaticMarkup(<PlanSvg d={d} k={K} abb={abb} />)
    const l = [...html.matchAll(/class="plan-bord-einmuendung" points="([^"]+)"/g)].map(m => m[1].split(' ').map(x => {
      const [px, py] = x.split(',').map(Number), c = abb.inv((px - r.links) / K, (py - r.oben) / K)
      return [c[0], c[1]] as P
    }))
    expect(l).toHaveLength(1)
    expect(l[0].length).toBeGreaterThan(5)
    const radius = (p: P) => Math.hypot(p[0] - MP[0], p[1] - MP[1])
    expect(Math.max(...l[0].map(p => Math.abs(radius(p) - 54)))).toBeLessThan(0.01)
    // die gerade Verbindung der Enden läge in der Mitte deutlich innerhalb des Bogens
    const a = l[0][0], b = l[0][l[0].length - 1], m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    expect(54 - radius(m)).toBeGreaterThan(0.05)
  })
})

// Codeprüfung 16.11.2026 (FB3, FB11)
describe('Codeprüfung 16.11.2026: Bord für Streifenenden und Seiteninseln', () => {
  // Seiteninsel 9 m (E 45…54, N −7…−5) in der Fahrbahn N −14…5, OSM-Abzweigung dahinter: mit eigenem Rand ist die Inselkante fremd
  const ins = rechteck(45, 54, -7, -5)
  const av = [fl('Strasse_Weg', rechteck(-50, 150, -14, 5), ins.slice().reverse()), fl('Verkehrsinsel', ins),
    fl('Trottoir', rechteck(-50, 150, 5, 8)), fl('Trottoir', rechteck(-50, 150, -17, -14))]
  it('FB3: planBord mit eigenerRand false (Streifenenden am physischen Bord) entfernt keine Randstücke als fremd', () => {
    const d = daten(av, [pt(0, 0), pt(100, 0)], VS16)
    const z = [{ p: pt(40, -10), arm: pt(50, -10) }]
    expect(planBord(d.ab, d.flaechen, z)!.modell.rand.rechts.fremd.length).toBe(1)
    expect(planBord(d.ab, d.flaechen, z, [], { eigenerRand: false })!.modell.rand.rechts.fremd.length).toBe(0)
  })
  it('FB11: fast parallele Arme eines Knotens (inselArme) gehen als Abzweigung nurInsel ans Bordmodell, die Stummel wie bisher', () => {
    const d = daten(gerade(), [pt(0, 0), pt(100, 0)], VS16)
    const k = { id: 1, s: 50, q: 0, p: pt(50, 0), arme: [{ name: 'Quer', hw: 'residential', richtung: [0, 1] as [number, number], einbahn: false }],
      armeTotal: 3, lsa: false, name: 'Quer', inselArme: [[0.97, -0.24] as [number, number]] }
    const z = abzweigungenVon([k], d.ab)
    expect(z.map(x => x.nurInsel ?? false)).toEqual([false, true])
    expect(z[1].arm![0] - pt(50, 0)[0]).toBeCloseTo(9.7, 1)
  })
})
