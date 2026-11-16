// Massketten im Plan nach der Browserprüfung vom 13.11.2026: Profil des Segments dort, wo der Bord passt (Papiermühlestrasse),
// kein «Rest +0,01» beim automatischen Querschnitt und Tooltip an Bord–Bord (Laubeggstrasse), Seitenraum mit Grünstreifen in
// Ebene 2 (Greyerzstrasse). Ohne Browser (renderToStaticMarkup).
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { beschriftungsReihen, bordBreiteBei, PlanSvg, randBei, type PlanDaten, type PlanSegment } from './Bestandsplan'
import { abwicklung, type Rand } from './bestand'
import type { Teil } from './aufteilung'
import type { FgsBestand } from './bestandOsm'

// Achse 100 m nach Osten; abgewickelt bei k 10: x = 40 + (100 − s) · 10
const ab = abwicklung([[[2600000, 1200000], [2600100, 1200000]]])
const t = (art: Teil['art'], breite: number, extra: Partial<Teil> = {}): Teil => ({ art, breite, ...extra })
const raender = (breite: (s: number) => number): Rand[] => Array.from({ length: 101 }, (_, s) => ({ s, links: -5, rechts: -5 + breite(s) }))
const seg = (x: Partial<PlanSegment>): PlanSegment => ({ id: 1, wayId: 1, name: 'Teststrasse', s0: 0, s1: 100, nr: '1.1', ...x })
const daten = (segment: PlanSegment, r: Rand[], fgs: FgsBestand[] = [], planung = false): PlanDaten =>
  ({ ab, flaechen: [], park: [], raender: r, segmente: [segment], osm: { fgs, knoten: [], lsa: [], haltestellen: [] }, ...(planung ? { modus: 'planung' as const, planung: true } : {}) })
const svg = (d: PlanDaten) => renderToStaticMarkup(<PlanSvg d={d} k={10} />)
// Station der Marke «Profil 1.1»
const profilS = (html: string) => 100 - (Number(html.match(/<text x="([\d.]+)"[^>]*>Profil 1\.1</)![1]) - 40) / 10
// FGS mit Querungsweg von q0 bis q1 (Bord–Bord am FGS)
const fgs = (s: number, q0 = -5, q1 = 5): FgsBestand => ({ id: 1, s, q: 0, p: [2600000 + s, 1200000], signal: false, markiert: true, art: 'fgs', insel: false,
  quelle: 'knoten', seitenstrasse: false, laenge: q1 - q0, linieSQ: [[s, q0], [s, q1]] })
const anzahl = (html: string, muster: RegExp) => (html.match(muster) ?? []).length

// ── A: Papiermühlestrasse (way 160584263): Aufweitung um die Segmentmitte, FGS daneben ──
describe('Profil des Segments rückt an eine Stelle, an der der Bord passt (Papiermühlestrasse)', () => {
  // Elemente 1,50 + 3,50 + 3,50 + 1,50 = 10,00; AV 10,68 auf 35–65 (Aufweitung um die Mitte 50), sonst 10,00; FGS bei 30
  const teile = [t('Trottoir', 2), t('Velostreifen', 1.5), t('Fahrspur', 3.5, { richtung: 'B' }), t('Fahrspur', 3.5, { richtung: 'A' }), t('Velostreifen', 1.5), t('Trottoir', 2)]
  const av = { fahrbahn: 10, trottoir: { a: 2, b: 2 }, insel: null }
  const aufweitung = raender(s => (s >= 35 && s <= 65 ? 10.68 : 10))
  it('Bestand und Planung: Profil 1.1 bei 68 (nicht am FGS 30, nicht in der Aufweitung) mit Elementkette, ohne Rest', () => {
    for (const planung of [false, true]) {
      const html = svg(daten(seg({ ausgang: teile, av, verfuegbar: 10 }), aufweitung, [fgs(30)], planung))
      expect(profilS(html)).toBe(68)
      expect(html).toContain('>Profil 1.1a</text>')            // das Profil am FGS bleibt
      expect(anzahl(html, />3,50<\/text>/g)).toBe(2)            // die Fahrspuren der Elementkette (am FGS nie)
      expect(anzahl(html, />1,50<\/text>/g)).toBe(2)
      expect(html).toMatch(/>Fb 10,00<\/text>/)
      expect(html).not.toMatch(/Rest|Fehlmass/)
      expect(html).not.toContain('Fb 10,68')
    }
  })
  it('ohne passende Stelle: Profil in der Mitte, Elementkette gegen die verfügbare Fahrbahn mit Rest bzw. Fehlmass', () => {
    const breit = raender(() => 10.68)
    const html = svg(daten(seg({ ausgang: teile, av, verfuegbar: 10 }), breit))
    expect(profilS(html)).toBe(50)
    expect(anzahl(html, />3,50<\/text>/g)).toBe(2)
    expect(html).toMatch(/>Fb 10,68<\/text>/)                  // Bord–Bord bleibt örtlich
    expect(html).not.toMatch(/Rest|Fehlmass/)                    // Elemente 10,00 = verfügbar 10,00
    // verfügbar 9,50: Fehlmass 0,50 rot, gemessen gegen die verfügbare Fahrbahn
    expect(svg(daten(seg({ ausgang: teile, av, verfuegbar: 9.5 }), breit)))
      .toMatch(/<title>Elemente 10,00 m, verfügbare Fahrbahn des Segments 9,50 m<\/title>Fehlmass 0,50<\/text>/)
    // ohne verfügbare Fahrbahn und ohne passende Stelle wie bisher: keine Elementkette
    const ohne = svg(daten(seg({ ausgang: teile, av }), breit))
    expect(profilS(ohne)).toBe(50)
    expect(ohne).not.toContain('>3,50</text>')
    expect(ohne).not.toMatch(/Rest|Fehlmass/)
  })
})

// ── B: Laubeggstrasse: Bord 9,81 an der Station, verfügbar 9,80 (Median der AV) ──
describe('Kein «Rest +0,01» beim automatischen Querschnitt, Tooltip an Bord–Bord (Laubeggstrasse)', () => {
  const teile = [t('Trottoir', 2), t('Velostreifen', 1.6), t('Fahrspur', 3.3, { richtung: 'B' }), t('Fahrspur', 3.3, { richtung: 'A' }), t('Velostreifen', 1.6), t('Trottoir', 2)]
  const av = { fahrbahn: 9.8, trottoir: { a: 2, b: 2 }, insel: null }
  const r = raender(() => 9.81)
  it('automatisch: Elementkette ohne Rest, Fb 9,81 mit der verfügbaren Fahrbahn im Tooltip', () => {
    const html = svg(daten(seg({ ausgang: teile, av, verfuegbar: 9.8 }), r))
    expect(anzahl(html, />3,30<\/text>/g)).toBe(2)
    expect(html).not.toContain('Rest')
    // seit 13.11.2026 (Plan AV-Geometrie A3) nennt der Tooltip den Ort der Messung: hier ohne Messquerschnitte am Bord (SegmentAv ohne
    // querschnitte) aus den Rändern quer zur OSM-Achse, also «aus OSM geschätzt»; die Zahl bleibt 9,81
    expect(html).toContain('<title>Bord–Bord örtlich an dieser Stelle (AV quer zur OSM-Achse, aus OSM geschätzt); verfügbar im Segment 9,80 m (Median der AV)</title>Fb 9,81</text>')
  })
  it('Querschnitt von Hand: genau ab 0,005 m («Rest 0,01» gegen die verfügbare Fahrbahn 9,81)', () => {
    const hand = svg(daten(seg({ ausgang: teile, av, verfuegbar: 9.81, heuteVonHand: true }), r))
    expect(hand).toContain('>Rest 0,01</text>')
    expect(hand).toContain('verfügbar im Segment 9,81 m (Querschnitt von Hand)</title>Fb 9,81</text>')
    // dieselben Werte automatisch: kein Rest
    expect(svg(daten(seg({ ausgang: teile, av, verfuegbar: 9.81 }), r))).not.toContain('Rest')
  })
  it('Planung von Hand: genau; automatische Planung: ab 0,10 m', () => {
    const r2 = raender(() => 9.85)   // Bord 9,85, Elemente 9,80: 0,05
    expect(svg(daten(seg({ ausgang: teile, av, planVonHand: true, verfuegbar: 9.85, status: 'hand' }), r2, [], true))).toContain('>Rest 0,05</text>')
    expect(svg(daten(seg({ ausgang: teile, av, verfuegbar: 9.85, status: 'konzept' }), r2, [], true))).not.toContain('Rest')
  })
})

// ── C: Greyerzstrasse (way 46106674): Seite A Velostreifen, Grünstreifen 1,70, Trottoir 1,80 (AV) ──
describe('Ebene 2 mit dem ganzen Seitenraum (Greyerzstrasse)', () => {
  const teile = [t('Trottoir', 2.5), t('Velostreifen', 1.5), t('Fahrspur', 3, { richtung: 'B' }), t('Fahrspur', 3, { richtung: 'A' }), t('Velostreifen', 1.5),
    t('Gruen', 1.7), t('Trottoir', 1.85)]
  const av = { fahrbahn: 9, trottoir: { a: 1.8, b: 2.5, gruenA: 1.7, gruenB: null }, insel: null }
  const r = raender(() => 9)
  it('Bestand: «Grün 1,70» und «Tr 1,80» (AV) auf Seite A, «Tr 2,50» auf Seite B, gesamt 15,00', () => {
    const html = svg(daten(seg({ ausgang: teile, av, verfuegbar: 9 }), r))
    for (const x of ['>Grün 1,70</text>', '>Tr 1,80</text>', '>Tr 2,50</text>', '>15,00</text>']) expect(html).toContain(x)
    expect(html).not.toContain('>Tr 1,85</text>')
    // die Texte Grün und Tr träfen sich bei 10 px/m (17 bzw. 18 px Strecke, 49 bzw. 39 px Text): Tr eine Reihe weiter aussen
    const abstand = (text: string) => Math.abs(Number(html.match(new RegExp(`<text [^>]*y="(-?[\\d.]+)"[^>]*>${text}</text>`))![1]))
    expect([abstand('Grün 1,70'), abstand('Tr 1,80'), abstand('Tr 2,50')]).toEqual([4, 14, 4])
  })
  it('Planung: Trottoir aus den Teilen (1,85), gesamt 15,05; am FGS dieselbe äussere Kette, ohne Elementkette', () => {
    const html = svg(daten(seg({ ausgang: teile, av, verfuegbar: 9 }), r, [fgs(20, -5, 4)], true))
    expect(anzahl(html, />Grün 1,70<\/text>/g)).toBe(2)      // Segmentprofil und FGS
    expect(anzahl(html, />Tr 1,85<\/text>/g)).toBe(2)
    expect(anzahl(html, />15,05<\/text>/g)).toBe(2)
    expect(anzahl(html, />3,00<\/text>/g)).toBe(2)           // Elementkette nur am Segmentprofil
  })
})

describe('Hilfen der Kette (Bestandsplan.tsx)', () => {
  it('beschriftungsReihen: erste freie Reihe je Text', () => {
    expect(beschriftungsReihen([{ mitte: 0, breite: 45 }, { mitte: 13, breite: 45 }, { mitte: 60, breite: 45 }])).toEqual([0, 1, 0])
    expect(beschriftungsReihen([{ mitte: 0, breite: 45 }, { mitte: 13, breite: 45 }, { mitte: 26, breite: 45 }])).toEqual([0, 1, 2])
    expect(beschriftungsReihen([{ mitte: 0, breite: 20 }, { mitte: 30, breite: 20 }])).toEqual([0, 0])
  })
  it('bordBreiteBei: gleich randBei rechts − links, bei gleichem Abstand die frühere Station; ohne eine Seite null', () => {
    const r: Rand[] = [{ s: 0, links: -4, rechts: 4 }, { s: 10, links: -5, rechts: 5 }, { s: 20, links: null, rechts: 6 }]
    const b = bordBreiteBei(r)
    expect([b(4), b(5), b(6), b(-3), b(30)]).toEqual([8, 8, 10, 8, 11])
    for (const s of [0, 2.5, 5, 7, 12, 15, 18, 25]) expect(b(s)).toBe(randBei(r, s, 'rechts') - randBei(r, s, 'links'))
    expect(bordBreiteBei([{ s: 0, links: -4, rechts: null }])(0)).toBeNull()
  })
})

// Hinweis des Nutzers 16.11.2026: Spurpfeile in allen drei Planarten, auch auf Fahrspuren ohne Richtung (Planung aus dem Vorschlag,
// Einbahn, OSM ohne Richtungsspuren); Kern und gemeinsame Fahrbahn bleiben ohne Pfeil
describe('Spurpfeile in Bestand, Planung und Änderungen', () => {
  const pfeile = (html: string) => (html.match(/stroke="#111827" stroke-width="1.6"/g) ?? []).length
  const mitRichtung = [t('Trottoir', 2), t('Fahrspur', 3, { richtung: 'B' }), t('Fahrspur', 3, { richtung: 'A', markierung: 'links' }), t('Fahrspur', 2, { richtung: 'A' }), t('Trottoir', 2)]
  const ohneRichtung = [t('Trottoir', 2), t('Fahrspur', 4), t('Fahrspur', 4), t('Trottoir', 2)]
  it('ohne Richtung: Pfeile aus der Lage, wie mit Richtung', () => {
    const r = raender(() => 8)
    const a = pfeile(svg(daten(seg({ ausgang: mitRichtung.slice(0, 3).concat([t('Fahrspur', 2, { richtung: 'A' }), t('Trottoir', 2)]) }), r)))
    const b = pfeile(svg(daten(seg({ ausgang: ohneRichtung }), r)))
    expect(a).toBeGreaterThan(0)
    expect(b).toBeGreaterThan(0)
    for (const modus of ['planung', 'aenderung'] as const)
      expect(pfeile(svg({ ...daten(seg({ ausgang: ohneRichtung, ...(modus === 'aenderung' ? { ausgangHeute: mitRichtung, aenderungen: [] } : {}) }), r), modus, planung: true }))).toBeGreaterThan(0)
  })
  it('Kernfahrbahn ohne Pfeil', () => {
    expect(pfeile(svg(daten(seg({ ausgang: [t('Trottoir', 2), t('Velostreifen', 1.5), t('Kernfahrbahn', 5), t('Velostreifen', 1.5), t('Trottoir', 2)] }), raender(() => 8))))).toBe(0)
  })
})
