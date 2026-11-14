import { describe, expect, it } from 'vitest'
import { markierungenFinden, ohneRinne, type Profil } from './markierungen'

// Markierungen aus dem Profil (Probe 25.10.2026): Lage, Breite, durchgehend oder mehrere Striche, Pfeile verworfen
const profil = (felder: { von: number; bis: number; anteil: number; laeufe: number }[], pfeil: [number, number][] = []): Profil => {
  const t: number[] = [], anteil: number[] = [], laeufe: number[] = []
  for (let x = -5; x <= 5 + 1e-9; x += 0.05) {
    const tt = Math.round(x * 100) / 100, f = felder.find(f => tt >= f.von - 1e-9 && tt <= f.bis + 1e-9)
    t.push(tt); anteil.push(f?.anteil ?? 0); laeufe.push(f?.laeufe ?? 0)
  }
  return { t, anteil, laeufe, hell: t.map(() => 100), pfeil }
}
describe('markierungenFinden', () => {
  it('durchgehende Linie (ein Lauf, fast überall) und gestrichelte (mehrere Striche)', () => {
    const m = markierungenFinden(profil([{ von: -2.1, bis: -1.95, anteil: 0.95, laeufe: 1 }, { von: 1.5, bis: 1.65, anteil: 0.4, laeufe: 4 }]))
    expect(m.map(x => x.t)).toEqual([-2.02, 1.58])
    expect(m[1]).toMatchObject({ anteil: 0.4, laeufe: 4 })
  })
  it('ein einzelner Strich (ein Lauf, wenig Anteil) zählt nicht; zu breite helle Fläche auch nicht', () => {
    expect(markierungenFinden(profil([{ von: 0, bis: 0.15, anteil: 0.3, laeufe: 1 }]))).toEqual([])
    expect(markierungenFinden(profil([{ von: 0, bis: 0.8, anteil: 0.9, laeufe: 1 }]))).toEqual([])
  })
  it('Pfeil: breiter Fleck auf beiden Seiten des Schafts → verworfen; Autodach nur auf einer Seite → bleibt', () => {
    const schaft = [{ von: 1.15, bis: 1.3, anteil: 0.4, laeufe: 3 }]
    expect(markierungenFinden(profil(schaft, [[0.8, 1.7]]))).toEqual([])
    expect(markierungenFinden(profil(schaft, [[1.3, 2.8]])).map(x => x.t)).toEqual([1.22])
  })
})

import { startAufteilung, markierungPasst } from './aufteilung'
import { defaultSection, gegenVon, type Section } from './strecke'
describe('Breiten aus den Markierungen in der Ausgangslage (Kirchenfeldstrasse 44425592)', () => {
  // Radstreifen beidseitig, OSM: 1 Spur Richtung B, 2 Richtung A, Fahrbahn 14,00 m
  const basis = (): Section => {
    const a = { ...defaultSection(), ist: 'Radstreifen' as const, breite: 1.37, parkenRechts: 'nein' as const, fahrbahnbreite: 14,
      spuren: { a: ['keine', 'keine'] as never, b: ['keine'] as never }, quelle: { breite: 'gemessen' as const } }
    return { ...a, gegen: { ...gegenVon(a), breite: 1.8, quelle: { breite: 'gemessen' } } }
  }
  const fb = (s: Section) => startAufteilung(s).teile.filter(t => t.art !== 'Trottoir').map(t => `${t.art} ${t.breite}`)
  it('ohne Markierung: gleichmässig verteilt', () =>
    expect(fb(basis())).toEqual(['Velostreifen 1.8', 'Fahrspur 3.65', 'Fahrspur 3.6', 'Fahrspur 3.6', 'Velostreifen 1.37']))
  it('passende Zahl Stücke: Spuren aus dem Luftbild auf 5 cm; gemessene Velostreifen bleiben, der Rest bis 14,00 m geht an die breiteste Spur', () => {
    const s = { ...basis(), markierung: { breiten: [1.87, 4.52, 2.96, 3.28, 1.37], querschnitte: 2, stuecke: [5, 5, 4] } }
    expect(markierungPasst(s, startAufteilung(basis()))).toEqual({ passt: true, erkannt: 5, erwartet: 5, querschnitte: 1 })
    expect(fb(s)).toEqual(['Velostreifen 1.8', 'Fahrspur 4.58', 'Fahrspur 2.95', 'Fahrspur 3.3', 'Velostreifen 1.37'])
    expect(startAufteilung(s).teile.find(t => t.art === 'Fahrspur')?.ausLuftbild).toBe(true)
  })
  it('falsche Zahl Stücke (Linie im Schatten): bleibt gleichmässig, markierungPasst nennt erkannt und erwartet', () => {
    const s = { ...basis(), markierung: { breiten: [1.87, 4.52, 2.96, 4.65], querschnitte: 2, stuecke: [4, 4, 3] } }
    expect(fb(s)).toEqual(fb(basis()))
    expect(markierungPasst(s, startAufteilung(basis()))).toEqual({ passt: false, erkannt: 4, erwartet: 5, querschnitte: 0 })
  })
  it('alle Querschnitte: die mit passender Zahl zählen (einer mit fünf, zwei mit vier → der mit fünf)', () => {
    const s = { ...basis(), markierung: { breiten: [1.87, 4.52, 2.96, 4.65], querschnitte: 2, stuecke: [5, 4, 4],
      alle: [[1.87, 4.55, 2.93, 3.3, 1.35], [1.83, 4.59, 2.95, 4.63], [1.85, 4.52, 2.96, 4.67]] } }
    expect(markierungPasst(s, startAufteilung(basis()))).toMatchObject({ passt: true, querschnitte: 1 })
    expect(fb(s)).toEqual(['Velostreifen 1.8', 'Fahrspur 4.58', 'Fahrspur 2.95', 'Fahrspur 3.3', 'Velostreifen 1.37'])
  })
  it('Velostreifen aus dem Luftbild (nicht gemessen): das nächste übliche Mass (1,50 · 1,80 · 2,00 · 2,20 · 2,50 m)', () => {
    const ohneMessung = (): Section => { const b = basis(); return { ...b, quelle: {}, gegen: { ...b.gegen!, quelle: {} } } }
    const s = { ...ohneMessung(), markierung: { breiten: [1.87, 4.55, 2.93, 3.3, 1.35], querschnitte: 1, stuecke: [5] } }
    // 1,87 → 1,80 und 1,35 → 1,50; Spuren auf 5 cm; Rest −0,10 m an die breiteste Spur
    expect(fb(s)).toEqual(['Velostreifen 1.8', 'Fahrspur 4.45', 'Fahrspur 2.95', 'Fahrspur 3.3', 'Velostreifen 1.5'])
  })
  it('unplausibel (Velostreifen 3,26 m): bleibt gleichmässig, mit Grund', () => {
    const s = { ...basis(), markierung: { breiten: [3.26, 4, 3, 2, 1.4], querschnitte: 2, stuecke: [5, 5, 5] } }
    expect(fb(s)).toEqual(fb(basis()))
    expect(markierungPasst(s, startAufteilung(basis()))?.unplausibel).toBe('Velostreifen 3,26 m')
  })
})

describe('Parkierung am Rand ohne Randlinie (Aargauerstalden 585349949)', () => {
  // Mischverkehr beidseitig, Längsparkierung Seite A 1,90 m, Fahrbahn 10,00 m; erkannt nur die Mittellinie
  const basis = (): Section => {
    const a = { ...defaultSection(), ist: 'Mischverkehr' as const, parkenRechts: 'ja' as const, fahrbahnbreite: 10,
      spuren: { a: ['keine'] as never, b: ['keine'] as never } }
    return { ...a, gegen: { ...gegenVon(a), parkenRechts: 'nein' } }
  }
  const fb = (s: Section) => startAufteilung(s).teile.filter(t => t.art !== 'Trottoir').map(t => `${t.art} ${t.breite}`)
  it('ein Stück weniger: die Parkierung wird mit ihrer Breite vom Randstück abgezogen, unglaubhafte Querschnitte fallen weg', () => {
    expect(fb(basis())).toEqual(['Fahrspur 4.05', 'Fahrspur 4.05', 'Parkierung 1.9'])
    const s = { ...basis(), markierung: { breiten: [7.51, 5.61], querschnitte: 3, stuecke: [2, 2, 1, 2, 1, 1],
      alle: [[7.51, 2.38], [3.15, 6.74], [17.86], [12.25, 5.61], [10.06], [10.06]] } }
    expect(markierungPasst(s, startAufteilung(basis()))).toMatchObject({ passt: true, querschnitte: 1, parkOhneLinie: 'a' })
    expect(fb(s)).toEqual(['Fahrspur 3.15', 'Fahrspur 4.95', 'Parkierung 1.9'])   // Rest an die Spur neben der Parkierung
    // im Abschnitt des Nutzers 3,18: auf 5 cm 3,20, daneben 10,00 − 1,90 − 3,20 = 4,90 (von Hand gemessen 3,20 und 4,90)
    const s2 = { ...basis(), markierung: { breiten: [3.18, 6.72], querschnitte: 1, stuecke: [2], alle: [[3.18, 6.72]] } }
    expect(fb(s2)).toEqual(['Fahrspur 3.2', 'Fahrspur 4.9', 'Parkierung 1.9'])
  })
  it('mit Randlinie (gleich viele Stücke) bleibt es beim bisherigen Weg', () => {
    const s = { ...basis(), markierung: { breiten: [3.3, 4.7, 2.0], querschnitte: 1, stuecke: [3, 2], alle: [[3.3, 4.7, 2.0], [3.15, 6.74]] } }
    expect(markierungPasst(s, startAufteilung(basis()))?.parkOhneLinie).toBeUndefined()
    expect(fb(s)).toEqual(['Fahrspur 3.3', 'Fahrspur 4.7', 'Parkierung 2'])
  })
})

// Kante der Rinne am Bord ist keine Spurgrenze (Probe 27.10.2026 Bernastrasse, Stücke von 0,32 bis 0,43 m)
describe('ohneRinne', () => {
  const m = (t: number) => ({ t, breite: 0.15, anteil: 0.9, laeufe: 1 })
  it('verwirft Linien näher als 0,6 m am Bord, behält die übrigen', () => {
    expect(ohneRinne([m(-4.6), m(-3.2), m(0), m(4.45)], -5, 5).map(x => x.t)).toEqual([-3.2, 0])
    expect(ohneRinne([m(-4.4), m(4.4)], -5, 5).map(x => x.t)).toEqual([-4.4, 4.4])
  })
})

import { markierungImBereich, markierungZusammenfassen } from './markierungen'
describe('Markierungen je Segment (markierungImBereich, seit 12.11.2026 E8b)', () => {
  const m = { breiten: [1.5, 3.5, 3.5, 1.5], querschnitte: 2, stuecke: [4, 4, 2], alle: [[1.5, 3.5, 3.5, 1.5], [1.6, 3.4, 3.4, 1.6], [5, 5]],
    stationen: [50, 60, 150], luftbild: 'swissimage' as const }
  it('Zusammenfassung: häufigste Stückzahl, bei Gleichstand die grössere; je Stück der Median', () => {
    expect(markierungZusammenfassen(m.alle)).toEqual({ breiten: [1.55, 3.45, 3.45, 1.55], querschnitte: 2, stuecke: [4, 4, 2] })
    expect(markierungZusammenfassen([[5, 5], [1.5, 7, 1.5]])).toMatchObject({ breiten: [1.5, 7, 1.5], querschnitte: 1 })
    expect(markierungZusammenfassen([])).toEqual({ breiten: [], querschnitte: 0, stuecke: [] })
  })
  it('nur die Querschnitte im Bereich des Segments, mit ihren Stationen; Grenze eingeschlossen', () => {
    expect(markierungImBereich(m, 0, 100)).toEqual({ ...m, breiten: [1.55, 3.45, 3.45, 1.55], querschnitte: 2, stuecke: [4, 4],
      alle: [m.alle[0], m.alle[1]], stationen: [50, 60] })
    expect(markierungImBereich(m, 100, 200)).toMatchObject({ breiten: [5, 5], querschnitte: 1, stuecke: [2], stationen: [150] })
    expect(markierungImBereich(m, 150, 200)?.stationen).toEqual([150])
  })
  it('kein Querschnitt im Segment oder Markierung ohne Stationen (ältere Fall-Datei): undefined', () => {
    expect(markierungImBereich(m, 160, 200)).toBeUndefined()
    const { stationen: _s, ...alt } = m
    expect(markierungImBereich(alt, 0, 200)).toBeUndefined()
  })
})

import { querschnittStationen, segmentMitten } from './markierungen'
describe('Querschnitte: drei je Abschnitt plus Segmentmitten (seit 13.11.2026)', () => {
  it('Segmentmitten entlang der zusammenhängenden Achse; der Sprung zwischen Segmenten zählt zum folgenden', () => {
    expect(segmentMitten([[[0, 0], [100, 0]], [[100, 0], [140, 0]], [[140, 0], [200, 0]]])).toEqual([50, 120, 170])
    expect(segmentMitten([[[0, 0], [10, 0]], [[12, 0], [20, 0]]])).toEqual([5, 15])   // Lücke 2 m beim zweiten Segment
  })
  it('drei Abschnittspositionen und Segmentmitten, Doppelungen unter 5 m weg, nach Station sortiert', () => {
    // L = 200: Positionen 50, 100, 150; Mitten 50 (doppelt), 120, 170, 152 (unter 5 m an 150)
    expect(querschnittStationen(200, [50, 120, 170, 152])).toEqual([50, 100, 120, 150, 170])
    expect(querschnittStationen(200, [155])).toEqual([50, 100, 150, 155])   // genau 5 m: bleibt
  })
  it('ohne Zusatz wie bisher; Stationen ausserhalb des Abschnitts fallen weg', () => {
    expect(querschnittStationen(200)).toEqual([50, 100, 150])
    expect(querschnittStationen(200, [-10, 230, NaN])).toEqual([50, 100, 150])
  })
  it('neun Segmente: zwölf Querschnitte, jedes Segment hat mindestens einen eigenen', () => {
    const laengen = [30, 50, 40, 60, 20, 45, 35, 55, 25], grenzen = laengen.reduce((g, l) => [...g, g[g.length - 1] + l], [0])
    const achsen = laengen.map((_, i): [number, number][] => [[grenzen[i], 0], [grenzen[i + 1], 0]])
    const st = querschnittStationen(360, segmentMitten(achsen))
    expect(st).toEqual([15, 55, 90, 100, 150, 180, 190, 222.5, 262.5, 270, 307.5, 347.5])
    for (let i = 0; i < 9; i++) expect(st.some(s => s >= grenzen[i] && s <= grenzen[i + 1])).toBe(true)
  })
})
