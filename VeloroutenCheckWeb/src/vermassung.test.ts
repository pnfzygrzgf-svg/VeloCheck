import { describe, it, expect } from 'vitest'
import { fbTitel, kettePasst, laengsmasse, masskette, profilOrt, profilStationen, REST_RUNDUNG_M, seitenraum, TEIL_KURZ, type VermassungEingabe } from './vermassung'
import type { PlanFlaeche, SQ } from './bestand'
import type { Teil } from './aufteilung'
import { RUNDUNG_TOLERANZ_M } from './segmentplanung'

// Parkfeld als Ring in (s, q): s0–s1, q0–q1 (geschlossen)
const feld = (s0: number, s1: number, q0: number, q1: number): SQ[] => [[s0, q0], [s1, q0], [s1, q1], [s0, q1], [s0, q0]]
const leer: VermassungEingabe = { segmente: [], inseln: [], haltestellen: [], fgs: [], knoten: [], park: [] }

describe('Masskette quer (vermassung.ts, seit 13.11.2026)', () => {
  it('3 Elemente VS 1,5 / FS 3 / VS 1,5 bei Bord ±3, Trottoirs 2 / 2,5: Stufen, Summen, Texte', () => {
    const teile: Teil[] = [{ art: 'Velostreifen', breite: 1.5 }, { art: 'Fahrspur', breite: 3 }, { art: 'Velostreifen', breite: 1.5 }]
    const k = masskette(teile, -3, 3, { b: 2, a: 2.5 })
    expect(k.filter(x => x.ebene === 0).map(x => [x.q0, x.q1, x.text, x.kurz])).toEqual([
      [-3, -1.5, '1,50', 'VS'], [-1.5, 1.5, '3,00', 'FS'], [1.5, 3, '1,50', 'VS']])
    expect(k.some(x => x.art === 'rest')).toBe(false)   // geht auf
    expect(k.filter(x => x.ebene === 1).map(x => [x.q0, x.q1, x.text])).toEqual([[-3, 3, '6,00']])
    expect(k.filter(x => x.ebene === 2).map(x => [x.q0, x.q1, x.text, x.kurz ?? x.art])).toEqual([
      [-5, -3, '2,00', 'Tr'], [3, 5.5, '2,50', 'Tr'], [-5, 5.5, '10,50', 'gesamt']])
  })
  it('7 Elemente mit Rest, Trottoir-Teile und versetzte Teile zählen nicht, ohne Trottoir keine Ebene 2', () => {
    const teile: Teil[] = [{ art: 'Trottoir', breite: 2 }, { art: 'Parkierung', breite: 2 }, { art: 'Sicherheitsstreifen', breite: 0.5 },
      { art: 'Velostreifen', breite: 1.5 }, { art: 'Kernfahrbahn', breite: 4.5 }, { art: 'Velostreifen', breite: 1.5, versetzt: true },
      { art: 'Velostreifen', breite: 1.5 }, { art: 'Trottoir', breite: 2 }]
    const k = masskette(teile, -5.4, 5.4)   // Bordweite 10,80, Elemente 2 + 0,5 + 1,5 + 4,5 + 1,5 = 10,00
    const e0 = k.filter(x => x.ebene === 0)
    expect(e0.map(x => x.kurz)).toEqual(['P', 'SiS', 'VS', 'Kern', 'VS', 'Rest'])
    expect(e0[0]).toMatchObject({ q0: -5.4, q1: -3.4 })
    expect(e0[5]).toMatchObject({ q0: 4.6, q1: 5.4, text: 'Rest +0,80', art: 'rest' })
    expect(k.filter(x => x.ebene === 2)).toEqual([])
    // Summe grösser als die Bordweite: Rest negativ, die Stufe läuft zurück
    const zuviel = masskette([{ art: 'Fahrspur', breite: 3.2 }, { art: 'Fahrspur', breite: 3.2 }], -3, 3)
    expect(zuviel.find(x => x.art === 'rest')).toMatchObject({ q0: 3.4, q1: 3, text: 'Rest −0,40' })
  })
  it('jede Teilart hat ein Kurzzeichen', () => {
    expect(Object.values(TEIL_KURZ).every(x => x.length > 0)).toBe(true)
  })
})

describe('Profilstationen (vermassung.ts)', () => {
  const d: VermassungEingabe = {
    ...leer,
    segmente: [{ id: 11, s0: 0, s1: 100, nr: '1.1' }, { id: 12, s0: 100, s1: 200, nr: '1.2' }],
    inseln: [{ s: 30, laenge: 10 }],                                      // 25–35 → Stationen 22, 30, 38
    fgs: [{ s: 120, seitenstrasse: false }, { s: 155, seitenstrasse: false }, { s: 60, seitenstrasse: true }],
    haltestellen: [{ s: 125, q: 4 }],                                     // 5 m vom FGS 120: fällt weg
    park: [{ art: 'park', ringe: [feld(170, 175, 4, 6), feld(176, 181, 4, 6), feld(182, 190, 4, 6)] }],   // eine Gruppe 170–190
  }
  const p = profilStationen(d, 200)
  it('Segmentmitten, Insel, FGS; Nummern je Segment (keine Profile an Parkfeldkanten)', () => {
    expect(p.map(x => [x.s, x.grund, x.nr])).toEqual([
      [22, 'insel', '1.1a'], [30, 'insel', '1.1b'], [38, 'insel', '1.1c'], [50, 'segment', '1.1'],
      [120, 'fgs', '1.2a'], [150, 'segment', '1.2']])   // Parkfeldkanten geben keine Profile mehr (seit 13.11.2026)
    expect(p.find(x => x.s === 120)!.segmentId).toBe(12)
  })
  it('Zusammenlegen unter 8 m: höherer Rang bleibt', () => {
    expect(p.some(x => x.s === 155)).toBe(false)   // FGS 5 m neben der Segmentmitte
    expect(p.some(x => x.s === 125)).toBe(false)   // Haltestelle 5 m neben dem FGS
    expect(p.some(x => x.s === 60)).toBe(false)    // FGS auf der Seitenstrasse
    // kurze Insel: Anfang und Ende liegen unter 8 m neben der Mitte, nur die Mitte bleibt
    const kurz = profilStationen({ ...leer, segmente: [{ id: 1, s0: 0, s1: 40 }], inseln: [{ s: 32, laenge: 2 }] }, 40)
    expect(kurz.map(x => [x.s, x.grund, x.nr])).toEqual([[20, 'segment', '1'], [32, 'insel', '1a']])
  })
})

describe('Längsmasse (vermassung.ts)', () => {
  it('Parkfeldgruppen: Lücke 1 m zusammengefasst, Lücke 3 m getrennt, PP-Zahl, Seite nach Vorzeichen', () => {
    const park: PlanFlaeche[] = [
      // Seite A: je Ring eine Reihe mit bekannter Felderzahl (Bern ANZAHL_PARKFELDER)
      { art: 'park', ringe: [feld(0, 5, 4, 6)], anzahl: 1 }, { art: 'park', ringe: [feld(6, 11, 4, 6)], anzahl: 1 }, { art: 'park', ringe: [feld(14, 19, 4, 6)], anzahl: 1 },
      { art: 'parkverbot', ringe: [feld(30, 38, -6, -4)] },                                // Seite B
      { art: 'zweirad', ringe: [feld(50, 54, 4, 6)] },
    ]
    const l = laengsmasse({ ...leer, park, aussen: { A: 10, B: -10 } })
    expect(l.map(x => [x.s0, x.s1, x.text, x.q])).toEqual([
      [0, 11, '11,00 · 2 PP', 11.5], [14, 19, '5,00 · 1 PP', 11.5], [30, 38, 'Parkverbot 8,00', -11.5], [50, 54, 'Zweirad 4,00', 11.5]])
    // ohne bekannte Felderzahl nur die Länge
    expect(laengsmasse({ ...leer, park: [{ art: 'park', ringe: [feld(0, 5, 4, 6), feld(6, 11, 4, 6)] }], aussen: { A: 10, B: -10 } })[0].text).toBe('11,00')
    expect(l.every(x => x.grund === 'parkierung')).toBe(true)
  })
  it('Insel, Haltestelle nur mit Länge, FGS-Abstand nur unter 30 m', () => {
    const l = laengsmasse({ ...leer, inseln: [{ s: 40, laenge: 14 }], haltestellen: [{ s: 80, q: -4, laenge: 20 }, { s: 120, q: 4 }],
      fgs: [{ s: 112.5, seitenstrasse: false }, { s: 160, seitenstrasse: false }, { s: 205, seitenstrasse: true }], knoten: [{ s: 100 }, { s: 200 }] })
    expect(l.find(x => x.grund === 'insel')).toMatchObject({ s0: 33, s1: 47, text: 'Insel 14,00' })
    expect(l.filter(x => x.grund === 'haltestelle')).toEqual([{ s0: 70, s1: 90, q: -15, text: 'Haltestelle 20,00', grund: 'haltestelle' }])
    expect(l.filter(x => x.grund === 'fgs-abstand').map(x => [x.s0, x.s1, x.text])).toEqual([[100, 112.5, '12,5 m zum Knoten']])   // 160: 40 m, 205: Seitenstrasse
  })
})

// Änderungsplan (seit 13.11.2026, Plan «Drei Pläne», P3): Farbe je Teil durchgereicht, altes Mass in Klammern, wegfallende Parkfelder
describe('Vermassung im Änderungsplan', () => {
  // seit 13.11.2026 (Prüfung Änderungsplan): das alte Mass nicht mehr in Klammern im Text, nur als alt an der Stufe (Tooltip)
  it('masskette: Farbe je Teil an der Stufe, Breite geändert mit alt (ohne Klammer im Text), ohne Zusatz wie bisher', () => {
    const vs: Teil = { art: 'Velostreifen', breite: 1.8 }, fs: Teil = { art: 'Fahrspur', breite: 3 }
    const k = masskette([vs, fs], -2.4, 2.4, undefined, t => (t === vs ? { farbe: '#b91c1c', alt: 1.5 } : undefined))
    expect(k.filter(x => x.ebene === 0).map(x => [x.text, x.farbe, x.alt])).toEqual([['1,80', '#b91c1c', 1.5], ['3,00', undefined, undefined]])
    expect(masskette([vs, fs], -2.4, 2.4).filter(x => x.ebene === 0).map(x => [x.text, x.farbe])).toEqual([['1,80', undefined], ['3,00', undefined]])
  })
  it('kettePasst: Elementkette nur, wenn die Summe der Fahrbahnelemente bis ±0,30 m auf Bord–Bord aufgeht', () => {
    const teile: Teil[] = [{ art: 'Trottoir', breite: 2 }, { art: 'Velostreifen', breite: 1.5 }, { art: 'Fahrspur', breite: 3 },
      { art: 'Fahrspur', breite: 3 }, { art: 'Velostreifen', breite: 1.5 }, { art: 'Trottoir', breite: 2 }]
    expect(kettePasst(teile, -4.5, 4.5)).toBe(true)            // 9,00 = 9,00
    expect(kettePasst(teile, -4.5, 4.8)).toBe(true)            // 0,30 daneben: noch
    expect(kettePasst(teile, -4.5, 4.85)).toBe(false)          // 0,35 daneben
    expect(kettePasst(teile, -4.5, 2.79)).toBe(false)          // Verengung: Rest −1,71
    expect(kettePasst(teile, -4.5, 2.79, 2)).toBe(true)        // eigene Toleranz
    expect(kettePasst([{ art: 'Trottoir', breite: 2 }], -4.5, 4.5)).toBe(false)   // ohne Fahrbahnelemente
  })
  it('laengsmasse: wegfallende Parkfelder in Reihe 1 mit «− n PP» und weg', () => {
    const pw: PlanFlaeche[] = [{ art: 'park', ringe: [feld(0, 36.5, 4, 6)], anzahl: 5 }, { art: 'park', ringe: [feld(50, 60, -6, -4)] }]
    const m = laengsmasse({ ...leer, aussen: { A: 10, B: -10 }, parkWeg: pw })
    expect(m.map(x => [x.text, x.q, x.weg])).toEqual([['36,50 · − 5 PP', 11.5, true], ['10,00 · aufgehoben', -11.5, true]])
  })
})

// ── Browserprüfung 13.11.2026: Profilort (Papiermühlestrasse), Rest unter 0,10 m (Laubeggstrasse), Seitenraum (Greyerzstrasse) ──
describe('Ort des Segmentprofils (profilOrt, seit der Browserprüfung 13.11.2026)', () => {
  // Segment 0–200, Ziel 10,00 m; Bord 10,68 m auf 73–127 (Aufweitung um die Mitte 100), sonst 10,00 m
  const auf = (s: number) => (s >= 73 && s <= 127 ? 10.68 : 10)
  const seg = { id: 1, s0: 0, s1: 200, nr: '1.1', ziel: 10 }
  const d = (x: Partial<VermassungEingabe> = {}): VermassungEingabe => ({ ...leer, segmente: [seg], bordBreite: auf, ...x })
  it('Mitte passt nicht, 30 m daneben passt: das Profil steht dort (Richtung Segmentanfang zuerst)', () => {
    expect(profilOrt(seg, d(), 200)).toBe(70)   // 70: Bord 68 … 72 passt; 71 läge mit 73 im Fenster ±2 m
    expect(profilStationen(d(), 200).map(x => [x.s, x.grund, x.nr])).toEqual([[70, 'segment', '1.1']])
  })
  it('FGS, Insel samt Vorlauf und Haltestelle in der Nähe werden gemieden', () => {
    // FGS 5 m neben 70: das Profil geht auf die andere Seite (130); das FGS-Profil bleibt
    const mitFgs = profilStationen(d({ fgs: [{ s: 65, seitenstrasse: false }] }), 200)
    expect(mitFgs.map(x => [x.s, x.grund, x.nr])).toEqual([[65, 'fgs', '1.1a'], [130, 'segment', '1.1']])
    // auch ein FGS auf einer Seitenstrasse (dort mündet eine Strasse ein) und ein Knoten
    expect(profilOrt(seg, d({ fgs: [{ s: 72, seitenstrasse: true }] }), 200)).toBe(130)
    expect(profilOrt(seg, d({ knoten: [{ s: 66 }] }), 200)).toBe(130)
    // Insel 55–65 (Vorlauf bis 52 bzw. 68): 70 liegt 2 m daneben; Haltestelle 130–140: 130 liegt im Feld → 148 (8 m nach dem Feld)
    const beide = d({ inseln: [{ s: 60, laenge: 10 }], haltestellen: [{ s: 135, q: 4, laenge: 10 }] })
    expect(profilOrt(seg, beide, 200)).toBe(148)
    expect(profilStationen(beide, 200).map(x => [x.s, x.grund])).toEqual([[52, 'insel'], [60, 'insel'], [68, 'insel'], [148, 'segment']])
    // Haltestelle ohne Länge: Punkt; 8 m Abstand genügen, 7 m nicht
    expect(profilOrt(seg, d({ haltestellen: [{ s: 62, q: 4 }] }), 200)).toBe(70)
    expect(profilOrt(seg, d({ haltestellen: [{ s: 63, q: 4 }] }), 200)).toBe(130)
    expect(profilOrt(seg, d({ haltestellen: [{ s: 63, q: 4 }, { s: 125, q: -4 }] }), 200)).toBe(133)
  })
  it('keine passende Stelle, Ränder des Segments, ohne Ziel: die Mitte', () => {
    expect(profilOrt(seg, d({ bordBreite: () => 10.68 }), 200)).toBe(100)
    // nur in den ersten bzw. letzten 4 m passt der Bord: näher als PROFIL_RAND_M an den Enden zählt nicht
    expect(profilOrt(seg, d({ bordBreite: s => (s < 4 || s > 196 ? 10 : 10.68) }), 200)).toBe(100)
    expect(profilOrt({ ...seg, ziel: undefined }, d(), 200)).toBe(100)
    expect(profilOrt(seg, { ...d(), bordBreite: undefined }, 200)).toBe(100)
    expect(profilOrt(seg, d({ bordBreite: () => null }), 200)).toBe(100)
  })
  it('passt schon die Mitte, bleibt sie, auch mit einem FGS daneben (wie bisher)', () => {
    const p = profilStationen(d({ bordBreite: () => 10.2, fgs: [{ s: 104, seitenstrasse: false }] }), 200)
    expect(p.map(x => [x.s, x.grund])).toEqual([[100, 'segment']])
  })
  it('Beispiel im Kommentar: Bord 10,68 auf 40–60 bei Segment 0–100 → 37', () => {
    expect(profilOrt({ s0: 0, s1: 100, ziel: 10 }, { ...leer, bordBreite: s => (s >= 40 && s <= 60 ? 10.68 : 10) }, 100)).toBe(37)
  })
})

describe('Rest unter 0,10 m und Tooltip Bord–Bord (seit der Browserprüfung 13.11.2026)', () => {
  const teile: Teil[] = [{ art: 'Velostreifen', breite: 1.6 }, { art: 'Fahrspur', breite: 3.3 }, { art: 'Fahrspur', breite: 3.3 }, { art: 'Velostreifen', breite: 1.6 }]   // 9,80
  const rest = (k: ReturnType<typeof masskette>) => k.filter(x => x.art === 'rest' || x.art === 'fehlmass').map(x => x.text)
  it('REST_RUNDUNG_M gleich segmentplanung.RUNDUNG_TOLERANZ_M', () => {
    expect(REST_RUNDUNG_M).toBe(RUNDUNG_TOLERANZ_M)
  })
  it('Laubeggstrasse: Bord 9,81, Elemente 9,80: automatisch kein «Rest +0,01», von Hand (Standard) genau', () => {
    expect(rest(masskette(teile, -4.9, 4.91, undefined, undefined, undefined, { restMin: REST_RUNDUNG_M }))).toEqual([])
    expect(rest(masskette(teile, -4.9, 4.91))).toEqual(['Rest +0,01'])
    // gegen die verfügbare Fahrbahn: 9,85 → Rest 0,05 nur von Hand; ab 0,10 auch automatisch
    expect(rest(masskette(teile, -4.9, 4.91, undefined, undefined, 9.85, { restMin: REST_RUNDUNG_M }))).toEqual([])
    expect(rest(masskette(teile, -4.9, 4.91, undefined, undefined, 9.85))).toEqual(['Rest 0,05'])
    expect(rest(masskette(teile, -4.9, 4.91, undefined, undefined, 9.7, { restMin: REST_RUNDUNG_M }))).toEqual(['Fehlmass 0,10'])
    expect(rest(masskette(teile, -5, 4.9, undefined, undefined, undefined, { restMin: REST_RUNDUNG_M }))).toEqual(['Rest +0,10'])
  })
  it('die Zahl Bord–Bord bleibt örtlich, die verfügbare Fahrbahn steht im Tooltip', () => {
    const t = fbTitel(9.8, 'Median der AV')
    expect(t).toBe('Bord–Bord örtlich an dieser Stelle (AV); verfügbar im Segment 9,80 m (Median der AV)')
    const fb = masskette(teile, -4.9, 4.91, undefined, undefined, undefined, { fbTitel: t }).find(x => x.ebene === 1)!
    expect([fb.text, fb.kurz, fb.titel]).toEqual(['9,81', 'Fb', t])
    expect(masskette(teile, -4.9, 4.91).find(x => x.ebene === 1)!.titel).toBeUndefined()
    expect(fbTitel(undefined)).toBeUndefined()
    expect(fbTitel(8, undefined, 'am Fussgängerstreifen')).toBe('Bord–Bord am Fussgängerstreifen; verfügbar im Segment 8,00 m')
  })
})

describe('Seitenraum in Ebene 2 (seitenraum, seit der Browserprüfung 13.11.2026)', () => {
  // Greyerzstrasse: Seite A von innen nach aussen Velostreifen, Grünstreifen 1,70, Trottoir (Teil 1,85, AV 1,80); Seite B Trottoir 2,50
  const greyerz: Teil[] = [{ art: 'Trottoir', breite: 2.5 }, { art: 'Velostreifen', breite: 1.5 }, { art: 'Fahrspur', breite: 3 },
    { art: 'Fahrspur', breite: 3 }, { art: 'Velostreifen', breite: 1.5 }, { art: 'Gruen', breite: 1.7 }, { art: 'Trottoir', breite: 1.85 }]
  const av = { a: 1.8, b: 2.5 }
  const kurz = (xs: { art: Teil['art']; breite: number }[]) => xs.map(e => `${TEIL_KURZ[e.art]} ${e.breite}`)
  it('Greyerzstrasse: Bestand mit Trottoir aus der AV, Planung aus den Teilen; Reihenfolge vom Bord nach aussen', () => {
    const be = seitenraum(greyerz, av, true), pl = seitenraum(greyerz, av, false)
    expect([kurz(be.b), kurz(be.a)]).toEqual([['Tr 2.5'], ['Grün 1.7', 'Tr 1.8']])
    expect([kurz(pl.b), kurz(pl.a)]).toEqual([['Tr 2.5'], ['Grün 1.7', 'Tr 1.85']])
  })
  it('masskette: Grünstreifen und Trottoir als zwei Stufen, Gesamt = Summe (rund 15,00 statt 13,30)', () => {
    const k = masskette(greyerz, -4.5, 4.5, seitenraum(greyerz, av, true))
    expect(k.filter(x => x.ebene === 2).map(x => [x.q0, x.q1, x.kurz ?? x.art, x.text])).toEqual([
      [-7, -4.5, 'Tr', '2,50'], [4.5, 6.2, 'Grün', '1,70'], [6.2, 8, 'Tr', '1,80'], [-7, 8, 'gesamt', '15,00']])
    // eine Zahl gilt wie bisher als Trottoir; eine leere Seite fehlt
    expect(masskette(greyerz, -4.5, 4.5, { b: [], a: 2 }).filter(x => x.ebene === 2).map(x => [x.q0, x.q1, x.kurz ?? x.art])).toEqual([
      [4.5, 6.5, 'Tr'], [-4.5, 6.5, 'gesamt']])
  })
  it('Parkierung auf dem Trottoir: die AV-Breite enthält sie, sie zählt nicht doppelt', () => {
    // startAufteilung: Trottoir = AV 3,50 − Parktiefe 2,00
    const teile: Teil[] = [{ art: 'Trottoir', breite: 1.5 }, { art: 'Parkierung', breite: 2, trottoirniveau: true }, { art: 'Velostreifen', breite: 1.5 },
      { art: 'Fahrspur', breite: 6 }, { art: 'Velostreifen', breite: 1.5 }]
    expect(kurz(seitenraum(teile, { a: null, b: 3.52 }, true).b)).toEqual(['P 2', 'Tr 1.52'])
    // Radweg abgesetzt neben dem Trottoir (nicht auf seiner Fläche): die AV ist das Trottoir allein
    const weg: Teil[] = [{ art: 'Trottoir', breite: 2 }, { art: 'RadwegAbgesetzt', breite: 1.8 }, { art: 'Fahrspur', breite: 6 }]
    expect(kurz(seitenraum(weg, { b: 2.03 }, true).b)).toEqual(['RWa 1.8', 'Tr 2.03'])
  })
  it('ohne Trottoir-Teil das Trottoir der AV aussen dazu, ausser die Haltestelle ersetzt es; versetzte Teile zählen nicht', () => {
    const ohne: Teil[] = [{ art: 'Gruen', breite: 1 }, { art: 'Fahrspur', breite: 6 }, { art: 'Velostreifen', breite: 1.5 }]
    expect([kurz(seitenraum(ohne, { a: 2, b: 2.2 }, true).b), kurz(seitenraum(ohne, { a: 2, b: 2.2 }, false).a)]).toEqual([['Grün 1', 'Tr 2.2'], ['Tr 2']])
    const hst: Teil[] = [{ art: 'Haltestelle', breite: 2.4 }, { art: 'Fahrspur', breite: 6 }]
    expect(kurz(seitenraum(hst, { b: 2.4 }, true).b)).toEqual(['Hst 2.4'])
    const versetzt: Teil[] = [{ art: 'Parkierung', breite: 2, trottoirniveau: true, versetzt: true }, { art: 'Fahrspur', breite: 6 }]
    expect(kurz(seitenraum(versetzt, undefined, true).b)).toEqual([])
    // ohne Fahrbahnelement keine Teile, nur die AV (wie bisher)
    expect(kurz(seitenraum([{ art: 'Trottoir', breite: 2 }], { a: 1.5, b: null }, true).a)).toEqual(['Tr 1.5'])
  })
})
