import { describe, it, expect } from 'vitest'
import { vorschlagRechnen, aufteilungAusVorschlag, trottoirAnpassung, fahrbahnMitRandstein, vorschlagMitRandstein, velostrasse, eingabenVon, randsteinZeile, ZIEL } from './vorschlag'
import { bewerteAufteilung, bilanz, istFahrbahnTeil, pruefeTeil, startAufteilung, teilName, type Aufteilung } from './aufteilung'
import { defaultSection, gegenVon, type Section } from './strecke'
import { erfuellungsgrad } from './fuehrungsform'
// Die Tests des Katalogs rechnen mit dem bisherigen Ziel 4,5 (die Logik der Ränge ist unabhängig vom Ziel; seit 24.10.2026 online 5,5)
const vorschlag45 = (...a: Parameters<typeof vorschlagRechnen>) => vorschlagRechnen(a[0], a[1], a[2], a[3], 4.5)

// Massnahmenvorschlag (Bern), Portierung des lokalen Zielbild-Rechners; abgeglichen am 17.10.2026
const abschnitt = (x: Partial<Section>): Section => ({ ...defaultSection(), routentyp: 'Veloroute', ...x })
const planNote = (s: Section, a: Aufteilung) => bewerteAufteilung(s, a, 'bern').note

describe('vorschlagRechnen', () => {
  it('Note schon erreicht: keine Massnahme', () => {
    const v = vorschlag45(abschnitt({ dtv: 1500, speed: 30, ist: 'Mischverkehr', fahrbahnbreite: 6 }))
    expect(v).toMatchObject({ erreicht: true, rang: 0 })
  })
  it('Parkierung beidseitig, zu schmal für Radstreifen: eine Reihe weg + Kernfahrbahn', () => {
    const s = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 11 })
    const v = vorschlag45(s)
    expect(v.rang).toBe(3)
    expect(v.text).toMatch(/^Parkierung Seite [AB] aufheben \+ Velostreifen markieren beidseitig 1,80 m als Kernfahrbahn \(Kern 4,70 m\)/)
    expect(v.noteNach).toBeGreaterThanOrEqual(4.5)
    const a = aufteilungAusVorschlag(s, startAufteilung(s), v, null)!
    expect(a.teile.filter(t => t.art === 'Parkierung')).toHaveLength(1)
    expect(a.teile.find(t => t.art === 'Kernfahrbahn')?.breite).toBe(4.7)
    expect(planNote(s, a)).toBe(v.noteNach)
    expect(bilanz(a).fahrbahnSumme).toBeLessThanOrEqual(11 + 1e-9)
  })
  it('Kernfahrbahn nur mit belegtem DTV (nicht bei «≤ 2000 angenommen»)', () => {
    const s = abschnitt({ dtvGeprueft: true, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 8, routentyp: 'Velohauptroute' })
    expect(vorschlag45(s).text).not.toMatch(/Kernfahrbahn/)
  })
  it('Tempo 30 nur, wenn sonst nichts reicht; die Planung trägt das Tempo', () => {
    const s = abschnitt({ dtv: 1500, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 6 })
    const v = vorschlag45(s)
    expect(v.rang).toBe(7)
    expect(v.text.startsWith('Tempo 30')).toBe(true)
    const a = aufteilungAusVorschlag(s, startAufteilung(s), v, null)!
    expect(a.tempo).toBe(30)
    expect(planNote(s, a)).toBe(v.noteNach)
  })
  it('ohne Ist-Breite trotzdem ein Vorschlag, die Breite als angenommen vermerkt', () => {
    const v = vorschlag45(abschnitt({ dtv: 6000, speed: 50, ist: 'Radstreifen', fahrbahnbreite: 10 }))
    expect(v.blocker).toBe('')
    expect(v.vermerk).toMatch(/^Ist nicht vollständig erfasst: Breite Seite A \(Velostreifen\) mit der Vorgabe 1,80 m angenommen/)
    expect(v.erreicht).not.toBeNull()
  })
  it('Alternativen tragen ihre Eingaben zum Übernehmen', () => {
    const s = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 11 })
    const v = vorschlag45(s)
    for (const alt of v.alternativen) {
      const a = aufteilungAusVorschlag(s, startAufteilung(s), { ...v, text: alt.text, noteNach: alt.noteNach, k: alt.k }, null)!
      expect(planNote(s, a)).toBe(alt.noteNach)
    }
  })
})

describe('Randsteinanpassung', () => {
  const s = abschnitt({ dtv: 8000, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 8.5, routentyp: 'Velohauptroute',
    trottoir: { a: 4.5, b: 4.5 } })
  const a0: Aufteilung = { ...startAufteilung(s), fussnetz: 'basis' }
  it('Trottoirs gegen die Vorgabe des Fussverkehrsnetzes', () => {
    expect(trottoirAnpassung(s, a0)).toMatchObject({ vorgabe: 2.5, frei: { A: 2, B: 2 }, fehlt: { A: 0, B: 0 } })
    expect(trottoirAnpassung(s, { ...a0, fussnetz: undefined })).toBeNull()
  })
  it('breitere Trottoirs: nur so viel schmaler wie nötig, nie unter die Vorgabe', () => {
    const ta = trottoirAnpassung(s, a0)!
    const v = vorschlag45(s, fahrbahnMitRandstein(8.5, ta))
    expect(v.rang).toBe(1)
    expect(v.text).toBe('Velostreifen markieren beidseitig 2,50 m')
    const a = aufteilungAusVorschlag(s, a0, v, ta)!
    expect(a.teile.filter(t => t.art === 'Trottoir').map(t => t.breite)).toEqual([3.25, 3.25])
    expect(Math.abs(bilanz({ ...a, seitenraum: 9 }).rest)).toBeLessThan(0.051)
    expect(planNote(s, a)).toBe(v.noteNach)
    expect(a.vorschlag).toMatch(/mit Randsteinanpassung/)
  })
  it('ohne Randsteinanpassung bleibt es beim Rang dahinter', () => {
    expect(vorschlag45(s).rang ?? 9).toBeGreaterThan(1)
  })
  it('schmalere Trottoirs kommen auf die Vorgabe, zulasten der Fahrbahn (Beispiel Kirchenfeldstrasse)', () => {
    const s2 = abschnitt({ dtv: 1500, speed: 30, ist: 'Mischverkehr', fahrbahnbreite: 9, trottoir: { a: 1.8, b: 2.2 } })
    const a2: Aufteilung = { ...startAufteilung(s2), fussnetz: 'basis' }
    const ta = trottoirAnpassung(s2, a2)!
    expect(ta.fehlt).toEqual({ A: 0.7, B: 0.3 })
    expect(fahrbahnMitRandstein(9, ta)).toBe(8)
  })
  it('Bilanz geht auf: Trottoirs auf 5 cm wie der Seitenraum (Beispiel Jungfraustrasse, 0,01 m Fehlmass)', () => {
    const s3 = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 11, trottoir: { a: 3.02, b: 3.04 } })
    const v = vorschlag45(s3)
    const a = aufteilungAusVorschlag(s3, startAufteilung(s3), v, null)!
    expect(bilanz(a).rest).toBeGreaterThanOrEqual(-0.001)
  })
})

describe('Einbahn', () => {
  it('Ausgangslage: links kein Velostreifen, Parkierung links nur nach den Parkfeldern', () => {
    const s = abschnitt({ richtung: 'eine', ist: 'Radstreifen', breite: 1.5, parkenRechts: 'ja', fahrbahnbreite: 8 })
    expect(startAufteilung(s).teile.map(t => t.art)).toEqual(['Fahrspur', 'Velostreifen', 'Parkierung'])
    expect(startAufteilung({ ...s, parkAnteil: { a: 1, b: 0.8 } }).teile.map(t => t.art))
      .toEqual(['Parkierung', 'Fahrspur', 'Velostreifen', 'Parkierung'])
  })
  it('Gegenrichtung als Seite B bleibt unberührt', () => {
    const s = abschnitt({ ist: 'Radstreifen', breite: 1.8, fahrbahnbreite: 8, gegen: { ...gegenVon(defaultSection()), ist: 'Mischverkehr' } })
    expect(startAufteilung(s).teile.map(t => t.art)).toEqual(['Fahrspur', 'Fahrspur', 'Velostreifen'])
  })
})

describe('ohne Lösung', () => {
  // Seit 14.11.2026 (Plan Ablauf Bestand/Planung K2): mit der Zusammensetzung des Bedarfs, alle Masse mit zwei Stellen; «auch ohne
  // Parkierung» nur, wo heute eine steht. Bis dahin: «auch ohne Parkierung fehlen 1,50 m für einen Velostreifen (6,0 von 7,50 m)»
  it('Fahrbahn zu schmal: fehlende Meter für die knappste Veloanlage', () => {
    const v = vorschlag45(abschnitt({ dtv: 3000, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 6 }))
    expect(v.erreicht).toBe(false)
    expect(v.blocker).toBe('Fahrbahn zu schmal: für einen Velostreifen fehlen 1,50 m (verfügbar 6,00 m, nötig 7,50 m = 2 × Velostreifen 1,50 + Kernfahrbahn 4,50)')
  })
})

describe('Texte des Vorschlags (seit 14.11.2026, Plan Ablauf Bestand/Planung K2)', () => {
  // Velohauptroute mit Tram (keine Kernfahrbahn): Velostreifen 1,80 + zwei Fahrspuren 3,00 = 9,60 m
  const tram = (x: Partial<Section> = {}) => abschnitt({ dtv: 8000, speed: 50, tram: true, routentyp: 'Velohauptroute', ist: 'Radstreifen', breite: 1.52,
    fahrbahnbreite: 8, gegen: { ...gegenVon(defaultSection()), ist: 'Radstreifen', breite: 1.47 }, ...x })
  it('Velostreifen heute je Seite: zwei Aussagen, vorhanden mit Zielbreite und Bedarf des ganzen Zielquerschnitts', () => {
    const v = vorschlagRechnen(tram())
    expect(v.erreicht).toBe(false)
    expect(v.blocker).toBe('Velostreifen vorhanden (A 1,52 m, B 1,47 m), Zielbreite je Seite 1,80 m. Für den ganzen Zielquerschnitt fehlen 1,60 m: '
      + 'verfügbar 8,00 m, nötig 9,60 m = 2 × Velostreifen 1,80 + 2 × Fahrspur 3,00')
    // nur eine Seite mit Velostreifen: nur diese als vorhanden
    const b = vorschlagRechnen(tram({ gegen: { ...gegenVon(defaultSection()), ist: 'Mischverkehr' } }))
    expect(b.blocker).toMatch(/^Velostreifen vorhanden \(A 1,52 m\), Zielbreite je Seite 1,80 m\. Für den ganzen Zielquerschnitt fehlen /)
  })
  it('Bedarfstext: Parkierung heute «auch ohne Parkierung», lange Mittelinsel im Querschnitt beim verfügbaren Mass', () => {
    expect(vorschlagRechnen(tram({ parkenRechts: 'ja', fahrbahnbreite: 9 })).blocker)
      .toMatch(/Für den ganzen Zielquerschnitt fehlen auch ohne Parkierung 0,60 m: verfügbar 9,00 m, nötig 9,60 m = 2 × Velostreifen 1,80 \+ 2 × Fahrspur 3,00$/)
    // Laubeggstrasse mit einer Insel über SCHUTZINSEL_MAX_M (bleibt im Querschnitt): die Fahrbahn ist ohne sie, keine Kernfahrbahn
    const lb = abschnitt({ dtv: 4000, speed: 30, routentyp: 'Velohauptroute', ist: 'Radstreifen', breite: 1.52, fahrbahnbreite: 9.8,
      gegen: { ...gegenVon(defaultSection()), ist: 'Radstreifen', breite: 1.47 }, mittelinsel: { breite: 2.1, laenge: 20, fahrbahn: 10.1, anzahl: 1 } })
    expect(vorschlagRechnen(lb).blocker).toBe('Velostreifen vorhanden (A 1,52 m, B 1,47 m), Zielbreite je Seite 1,80 m. Für den ganzen Zielquerschnitt '
      + 'fehlen 1,60 m: verfügbar 8,00 m ohne Mittelinsel 2,10 m, nötig 9,60 m = 2 × Velostreifen 1,80 + 2 × Fahrspur 3,00')
    // Radweg: mit Trennstreifen und den Spuren neben dem Radweg
    expect(vorschlag45(abschnitt({ dtv: 12000, speed: 30, routentyp: 'Velohauptroute', ist: 'Mischverkehr', fahrbahnbreite: 8 })).blocker)
      .toBe('Fahrbahn zu schmal: für einen Radweg fehlen 2,40 m (verfügbar 8,00 m, nötig 10,40 m = 2 × Radweg 1,80 + 2 × Trennstreifen 0,15 + 2 × Fahrspur 3,25)')
  })
  it('gleiche Genauigkeit: alle Masse mit zwei Stellen; Einbahn mit angenommener Breite', () => {
    const e = vorschlagRechnen(abschnitt({ dtv: 8000, speed: 50, richtung: 'eine', routentyp: 'Velohauptroute', ist: 'Radstreifen', fahrbahnbreite: 4 }))
    expect(e.blocker).toBe('Velostreifen vorhanden (A 2,50 m angenommen), Zielbreite 1,80 m. Für den ganzen Zielquerschnitt fehlen 0,80 m: '
      + 'verfügbar 4,00 m, nötig 4,80 m = Velostreifen 1,80 + Fahrspur 3,00')
    for (const t of [e.blocker, vorschlagRechnen(tram({ fahrbahnbreite: 8.04 })).blocker, vorschlag45(abschnitt({ dtv: 3000, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 6.1 })).blocker]) {
      const zahlen = t.match(/\d+(,\d+)?/g)!
      expect(zahlen.length).toBeGreaterThan(4)
      for (const z of zahlen.filter(x => x !== '2' && x !== '5')) expect(z).toMatch(/^\d+,\d{2}$/)   // Anzahl «2 ×» ohne Stellen
    }
  })
  it('Randsteinanpassung: je Seite, was das Trottoir kostet oder gibt, und die Summe für den Vorschlag (randsteinZeile)', () => {
    const ta = { vorgabe: 2.5, ist: { A: 2.65, B: 2.15 }, frei: { A: 0.15, B: 0 }, fehlt: { A: 0, B: 0.35 } }
    expect(randsteinZeile(ta)).toBe('Trottoirs auf die Vorgabe: Seite A 2,65 m, bis 2,50 m schmaler möglich: bis +0,15 m Fahrbahn · '
      + 'Seite B 2,15 → 2,50 m: −0,35 m Fahrbahn; für den Vorschlag zusammen −0,20 m Fahrbahn')
    expect(fahrbahnMitRandstein(8.3, ta)).toBe(8.1)   // dieselbe Summe wie die Rechnung
    // nur teilweise verbreitert (vorschlagMitRandstein)
    expect(randsteinZeile({ ...ta, fehlt: { A: 0, B: 0.25 }, verfehlt: { A: 0, B: 0.1 } })).toBe('Trottoirs so weit wie möglich: Seite A 2,65 m, bis 2,50 m '
      + 'schmaler möglich: bis +0,15 m Fahrbahn · Seite B 2,15 → 2,40 m: −0,25 m Fahrbahn (Vorgabe 2,50 m um 0,10 m verfehlt); für den Vorschlag zusammen −0,10 m Fahrbahn')
    // eine Seite ohne Trottoir, die andere wie die Vorgabe: keine Summe
    expect(randsteinZeile({ vorgabe: 2.5, ist: { A: 2.5, B: NaN }, frei: { A: 0, B: 0 }, fehlt: { A: 0, B: 0 } })).toBe('Trottoirs auf die Vorgabe: Seite A 2,50 m wie die Vorgabe')
  })
})

describe('Wege ohne Fahrbahn (Beispiel Familienspaziergang)', () => {
  const weg = (x: Partial<Section>) => abschnitt({ ist: 'Fussweg Velo gestattet', ohneFahrbahn: true, ...x })
  it('Ausgangslage: nur der Weg, mit der gemessenen Breite', () => {
    const a = startAufteilung(weg({ fahrbahnbreite: 2.8 }))
    expect(a.teile).toEqual([{ art: 'FusswegVelo', breite: 2.8 }])
    expect(a.fahrbahn).toBe(0)
  })
  it('kein «Velo in die Fahrbahn»; zu schmal: verbreitern, Trennen als Alternative', () => {
    const s = weg({ fahrbahnbreite: 2.8, dtv: 1000, speed: 30 })
    const v = vorschlag45(s)
    expect(v.text).toBe('Fuss-/Radweg auf 3,50 m verbreitern (Q 11)')
    expect(v.vermerk).toMatch(/Platz neben dem Weg nicht geprüft/)
    expect(v.alternativen.map(x => x.text)).toEqual(['Fuss- und Veloverkehr trennen: Zweirichtungsradweg 3,20 m + Fussweg 2,00 m'])
    const a = aufteilungAusVorschlag(s, startAufteilung(s), v, null)!
    expect(a.teile).toEqual([{ art: 'FussRadweg', breite: 3.5 }])
    expect(planNote(s, a)).toBe(v.noteNach)
  })
  it('breit genug: als Fuss-/Radweg signalisieren (Rang 1)', () => {
    const v = vorschlag45(weg({ fahrbahnbreite: 3.6, dtv: 1000, speed: 30 }))
    expect(v).toMatchObject({ rang: 1, text: 'Als Fuss-/Radweg signalisieren (Q 11)' })
  })
  it('ohne DTV und Tempo: ohne Motorfahrzeugverkehr gerechnet', () => {
    const v = vorschlag45(weg({ fahrbahnbreite: 2.8 }))
    expect(v.erreicht).toBe(true)
    expect(v.vermerk).toMatch(/ohne Motorfahrzeugverkehr/)
  })
  it('getrennt: Zweirichtungsradweg und Fussweg nebeneinander', () => {
    const s = weg({ fahrbahnbreite: 2.8, dtv: 1000, speed: 30 })
    const v = vorschlag45(s), alt = v.alternativen[0]
    const a = aufteilungAusVorschlag(s, startAufteilung(s), { ...v, text: alt.text, noteNach: alt.noteNach, k: alt.k }, null)!
    expect(a.teile.map(t => t.art)).toEqual(['Zweirichtungsradweg', 'Trottoir'])
    expect(planNote(s, a)).toBe(alt.noteNach)
  })
})

describe('Schräg- und Querparkierung (Beispiel Egghölzlistrasse)', () => {
  const s = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 16,
    parkTiefe: { a: { tiefe: 5.05, art: 'tief' }, b: { tiefe: 5.25, art: 'tief' } } })
  it('Ausgangslage mit der gemessenen Tiefe, ohne Längs-Vorgabe', () => {
    const p = startAufteilung(s).teile.filter(t => t.art === 'Parkierung')
    expect(p.map(t => [t.breite, t.parkart])).toEqual([[5.25, 'tief'], [5.05, 'tief']])
    expect(teilName(p[0])).toBe('Schräg- oder Senkrechtparkierung (Autos)')
    expect(pruefeTeil(p[0], 'Veloroute').status).toBe('keine Vorgabe')
  })
  it('der Vorschlag rechnet mit der Tiefe', () => {
    const v = vorschlag45(s)
    const a = aufteilungAusVorschlag(s, startAufteilung(s), v, null)!
    expect(bilanz(a).fahrbahnSumme).toBeLessThanOrEqual(16 + 1e-9)
    expect(planNote(s, a)).toBe(v.noteNach)
  })
})

describe('Mittelinsel in Ausgangslage und Vorschlag', () => {
  // seit 14.11.2026 (Plan Ablauf Bestand/Planung K1): nur eine Insel über SCHUTZINSEL_MAX_M bleibt im Querschnitt; die Fixture
  // dieser Tests darum mit 20 statt 8 m Länge (eine 8 m lange Schutzinsel: Test unten)
  const s = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 9, routentyp: 'Velohauptroute',
    mittelinsel: { breite: 2, laenge: 20, fahrbahn: 12, anzahl: 1 } })
  it('Schutzinsel bis 12 m (seit 14.11.2026): nicht im Normalquerschnitt; Fahrbahn = Median, Kernfahrbahn erlaubt', () => {
    const sch = { ...s, mittelinsel: { breite: 2, laenge: 8, fahrbahn: 12, anzahl: 1 } }
    const a = startAufteilung(sch)
    expect(a.fahrbahn).toBe(9)
    expect(a.teile.some(t => t.art === 'Mittelinsel')).toBe(false)
    const e = eingabenVon(sch)
    expect([e.insel, e.fahrbahn]).toEqual([0, 9])
    expect([eingabenVon({ ...sch, mittelinsel: { ...sch.mittelinsel, laenge: 12 } }).insel, eingabenVon({ ...sch, mittelinsel: { ...sch.mittelinsel, laenge: 13 } }).insel]).toEqual([0, 2])
    // von Hand aufgenommener Querschnitt mit der Insel als Element: bleibt wie aufgenommen
    const q = { fahrbahn: 12, seitenraum: 0, teile: [{ art: 'Fahrspur' as const, breite: 5 }, { art: 'Mittelinsel' as const, breite: 2 }, { art: 'Fahrspur' as const, breite: 5 }] }
    expect(eingabenVon({ ...sch, querschnittHand: q }).insel).toBe(2)   // seit 14.11.2026 Querschnitt des Segments (querschnittHand)
    const v = vorschlag45(sch)
    const plan = aufteilungAusVorschlag(sch, startAufteilung(sch), v, null)
    if (plan) expect(plan.teile.some(t => t.art === 'Mittelinsel')).toBe(false)
  })
  it('Ausgangslage: Spuren beidseits der Insel, Fahrbahn samt Insel', () => {
    const a = startAufteilung(s)
    expect(a.fahrbahn).toBe(12)
    expect(a.teile).toEqual([{ art: 'Fahrspur', breite: 5 }, { art: 'Mittelinsel', breite: 2 }, { art: 'Fahrspur', breite: 5 }])
  })
  it('Insel an einer Verzweigung (Aargauerstalden): Fahrbahn an der Insel viel breiter als im Abschnitt → nicht in der Ausgangslage', () => {
    const v = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 10, routentyp: 'Velohauptroute',
      mittelinsel: { breite: 1.25, laenge: 12, fahrbahn: 23.2, anzahl: 1 } })
    const a = startAufteilung(v)
    expect(a.fahrbahn).toBe(10)
    expect(a.teile.some(t => t.art === 'Mittelinsel')).toBe(false)
  })
  it('Vorschlag: keine Kernfahrbahn, die Insel bleibt in der Planung', () => {
    const v = vorschlag45(s, 12)
    expect(v.text).not.toMatch(/Kernfahrbahn/)
    const a = aufteilungAusVorschlag(s, startAufteilung(s), v, null)
    if (a) {
      expect(a.teile.some(t => t.art === 'Mittelinsel')).toBe(true)
      expect(bilanz(a).fahrbahnSumme).toBeLessThanOrEqual(12 + 1e-9)
      expect(planNote(s, a)).toBe(v.noteNach)
    }
  })
})

describe('Vorschlag mit versetzter Parkierung (abwechselnd Seite A und B, seit 20.10.2026)', () => {
  const s = abschnitt({ dtv: 3000, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 10.55, routentyp: 'Velohauptroute', parkenRechts: 'ja',
    parkTiefe: { a: { tiefe: 5.25, art: 'schraeg', winkel: 60 } }, parkVersetzt: 'b',
    gegen: { ...gegenVon(defaultSection()), ist: 'Mischverkehr', parkenRechts: 'ja' } })
  it('die versetzte Seite braucht keinen Platz; die Planung behält sie als versetzt', () => {
    const v = vorschlag45(s)
    expect(v.k?.parkVersetzt).toBe('B')
    const a = aufteilungAusVorschlag(s, startAufteilung(s), v, null)
    if (!a) return
    expect(bilanz(a).rest).toBeGreaterThanOrEqual(-0.005)
    const parkB = a.teile.filter(t => t.art === 'Parkierung' && t.versetzt)
    expect(parkB.length).toBeLessThanOrEqual(1)
  })
})

describe('Vorschlag in Zürich, Basel und Luzern (seit 20.10.2026): dieselbe Rangfolge, Note und Masse der Stadt', () => {
  const s = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', fahrbahnbreite: 11, routentyp: 'Velohauptroute', parkenRechts: 'nein' })
  it('Zürich: Radstreifen nach den Velostandards, Kern ohne Obergrenze, ohne Pilot, Ersatz Bern im Vermerk', async () => {
    const { BREITEN_ZUERICH } = await import('./fuehrungsform')
    const v = vorschlag45(s, 11, 'zurich', BREITEN_ZUERICH)
    expect(v.text).toBe('Velostreifen markieren beidseitig 2,50 m')
    expect(v.alternative).toContain('Kern 6,00 m')
    expect(v.vermerk).toContain('Masse nach Velostandards Stadt Zürich; Ersatz Bern')
    expect(v.vermerk).toContain('Fahrstreifen')
    const eng = vorschlag45(abschnitt({ ...s, fahrbahnbreite: 9, parkenRechts: 'ja' }), 9, 'zurich', BREITEN_ZUERICH)
    expect([eng.text, eng.alternative].join(' ')).not.toContain('Pilot')
  })
  it('Basel: Velostrasse auf der siedlungsorientierten Velohauptroute, ohne Hinweis auf die Berner Querschnittsblätter', async () => {
    const { BREITEN_BASEL } = await import('./fuehrungsform')
    const b = abschnitt({ dtv: 1500, speed: 30, ist: 'Mischverkehr', fahrbahnbreite: 7.5, routentyp: 'Velohauptroute', parkenRechts: 'ja',
      strassentyp: 'siedlungsorientiert', tempoRegime: 'dauerhaft', gegen: { ...gegenVon(defaultSection()), ist: 'Mischverkehr', parkenRechts: 'ja' } })
    const v = vorschlag45(b, 7.5, 'basel', BREITEN_BASEL)
    expect(v.text).toBe('Parkierung Seite A aufheben + Velostrasse signalisieren')
  })
  it('Bern unverändert mit Q-Hinweis', () => {
    const b = abschnitt({ dtv: 1500, speed: 30, ist: 'Mischverkehr', fahrbahnbreite: 6, routentyp: 'Velohauptroute', parkenRechts: 'nein' })
    const v = vorschlag45(b, 6)
    if (v.rang === 4) expect(v.text).toContain('(Q 9)')
    expect(v.vermerk).not.toContain('Ersatz Bern')
  })
})

describe('Ziel 5,5 «vollständig erfüllt» (online seit 24.10.2026)', () => {
  it('Standard ist 5,5', () => expect(ZIEL).toBe(5.5))
  it('derselbe Abschnitt: mit 4,5 eine Reihe Parkierung weg + Kernfahrbahn (5,0), mit 5,5 beide Reihen weg + Radweg (6,0)', () => {
    const s = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 11 })
    const v45 = vorschlag45(s), v55 = vorschlagRechnen(s)
    expect([v45.rang, v45.noteNach]).toEqual([3, 5])
    expect(v55).toMatchObject({ erreicht: true, rang: 6, text: 'Parkierung beidseitig aufheben + Radweg bauen (Q 2a/2b) beidseitig 1,80 m' })
    expect(v55.noteNach).toBeGreaterThanOrEqual(5.5)
  })
  it('heute schon 6: keine Massnahme; ohne passende Massnahme nennt der Grund 5,5', () => {
    expect(vorschlagRechnen(abschnitt({ dtv: 1500, speed: 30, ist: 'Mischverkehr', fahrbahnbreite: 6 }))).toMatchObject({ erreicht: true, rang: 0 })
    const eng = vorschlagRechnen(abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 6.5 }))
    // seit 14.11.2026 nennt der Grund die Zusammensetzung («Kernfahrbahn 4,50»): geprüft wird das Ziel «auf 4,5», nicht jede 4,5
    if (!eng.erreicht) expect(eng.blocker).not.toMatch(/auf 4,5(?!\d)/)
  })
  it('kein Vorschlag erreicht 5,5: die bestmögliche Verbesserung mit ihrer Note, «teilweise», mit Grund', () => {
    // Mischverkehr mit Tram in der Fahrbahn: höchstens 3 (Tram-Deckel); ein Radstreifen hebt den Deckel auf
    const s = abschnitt({ dtv: 8000, speed: 50, ist: 'Mischverkehr', tram: true, oevAngebot: 'tram', parkenRechts: 'nein', fahrbahnbreite: 9 })
    const v = vorschlagRechnen(s)
    if (v.erreicht) return                                   // erreicht 5,5 doch: nichts zu prüfen
    if (!v.teilweise) { expect(v.text).toBe(''); return }    // keine Verbesserung möglich: wie bisher kein Vorschlag
    expect(v.erreicht).toBe(false)
    expect(v.noteNach!).toBeGreaterThan(v.noteVor!)
    expect(v.noteNach!).toBeLessThan(5.5)
    expect(v.blocker).toMatch(/5,5|fehlt|zu schmal|Umweltspur/)
    expect(aufteilungAusVorschlag(s, startAufteilung(s), v, null)).not.toBeNull()
  })
  it('bestmögliche Verbesserung mit Zusatzzeilen: «im Pilot» nur wenn sie mehr bringt; alle Varianten heben den Erfüllungsgrad', () => {
    for (const s of [abschnitt({ dtv: 8000, speed: 50, ist: 'Mischverkehr', tram: true, oevAngebot: 'tram', parkenRechts: 'nein', fahrbahnbreite: 9 }),
      abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 9.4, routentyp: 'Velohauptroute' }),
      abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 6.5 })]) {
      const v = vorschlagRechnen(s)
      if (!v.teilweise) continue
      const p = v.alternativen.find(a => a.art === 'pilot')
      for (const x of v.alle ?? []) expect(erfuellungsgrad(x.noteNach)).not.toBe(erfuellungsgrad(v.noteVor!))   // nicht 1,0 → 2,0
      const noten = (v.alle ?? []).map(x => x.noteNach)
      expect(noten).toEqual([...noten].sort((x, y) => y - x))                                                    // nach Note
      expect(new Set((v.alle ?? []).map(x => `${x.rang}|${x.weg}|${x.pilot}`)).size).toBe(v.alle?.length ?? 0)  // je Gruppe eine
      if (p) { expect(p.text).toMatch(/\(Pilot\)/); expect(p.noteNach).toBeGreaterThan(v.noteNach!) }
      if (/\(Pilot\)/.test(v.text)) { expect(p).toBeUndefined(); expect(v.vermerk).toMatch(/Pilot: schmaler Kern/) }
    }
  })
  it('alle Varianten (Aargauerstalden, Fahrbahn 10,0 m): der Vorschlag mit Parkierung und die Variante mit Abbau, je eine je Gruppe', () => {
    const a = { ...defaultSection(), dtv: 5818, speed: 50, routentyp: 'Veloroute' as const, ist: 'Mischverkehr' as const, parkenRechts: 'ja' as const, fahrbahnbreite: 10 }
    const s = { ...a, gegen: { ...gegenVon(a), parkenRechts: 'nein' as const } }
    const v = vorschlagRechnen(s, 10)
    expect(v.text).toMatch(/^Parkierung Seite A bleibt/)
    expect(v.alle?.some(x => x.text === v.text)).toBe(true)
    const pa = v.alle?.find(x => x.weg > 0 && !x.pilot && x.rang === 3)
    expect(pa?.text).toMatch(/^Parkierung Seite A aufheben \+ Velostreifen markieren beidseitig 1,80 m als Kernfahrbahn/)
    expect(pa?.noteNach).toBe(v.noteNach)
    expect(v.alle!.map(x => x.text)).toEqual([v.text, pa!.text])           // statt 32 verbessernder Varianten; ohne Tempo 30 und Pilot mit gleicher Note
  })
  it('Pilot als Vorschlag, wenn ohne Pilot nichts den Erfüllungsgrad hebt (Aargauerstalden, Fahrbahn 7,0 m)', () => {
    const a = { ...defaultSection(), dtv: 5818, speed: 50, routentyp: 'Veloroute' as const, ist: 'Mischverkehr' as const, parkenRechts: 'ja' as const, fahrbahnbreite: 7 }
    const s = { ...a, gegen: { ...gegenVon(a), parkenRechts: 'nein' as const } }
    const v = vorschlagRechnen(s, 7)
    expect(v.text).toMatch(/schmalem Kern .*\(Pilot\)/)
    expect(v.noteNach).toBe(5)
    expect(v.teilweise).toBe(true)
    expect(v.alternativen).toEqual([])
    expect(v.vermerk).toMatch(/ohne Pilot höchstens Note 2,0 \(«Gar nicht erfüllt», Parkierung Seite A aufheben\)/)
    expect(aufteilungAusVorschlag(s, startAufteilung(s), v, null)).not.toBeNull()
  })
})

describe('Randsteinanpassung so weit wie möglich (Kirchenfeldstrasse 307351482, 24.10.2026)', () => {
  // DTV 13 200, Tempo 50, Velohauptroute, Radstreifen beidseitig, Fahrbahn 11,10 m, Trottoirs 1,45 und 1,40 m, Basisnetz 2,50 m
  const s = abschnitt({ dtv: 13174, speed: 50, routentyp: 'Velohauptroute', ist: 'Radstreifen', fahrbahnbreite: 11.1, parkenRechts: 'nein',
    trottoir: { a: 1.45, b: 1.4 } })
  const a: Aufteilung = { ...startAufteilung(s), fussnetz: 'basis' }
  const ta = trottoirAnpassung(s, a)!
  it('Trottoirs ganz auf 2,50 m: kein Platz für den Radweg (8,90 von 10,40 m)', () => {
    expect(ta.fehlt).toEqual({ A: 1.05, B: 1.1 })
    expect(vorschlagRechnen(s, fahrbahnMitRandstein(11.1, ta)).erreicht).toBe(false)
  })
  it('so weit wie möglich: Radweg mit 10,40 m Fahrbahn, die Trottoirs teilen sich 0,70 m im Verhältnis des Fehlenden', () => {
    const { v, ta: t } = vorschlagMitRandstein(s, 11.1, ta)
    expect(v.erreicht).toBe(true)
    expect(v.text).toMatch(/Radweg bauen/)
    expect(fahrbahnMitRandstein(11.1, t)).toBeGreaterThanOrEqual(10.4 - 1e-9)
    expect(t.fehlt.A + t.fehlt.B).toBeCloseTo(0.7, 6)
    expect(t.verfehlt).toEqual({ A: r(1.05 - t.fehlt.A), B: r(1.1 - t.fehlt.B) })
    expect(v.vermerk).toMatch(/^Trottoirs nur teilweise auf die Vorgabe 2,50 m: Seite A 1,45 m → .* unter der Vorgabe/)
    const plan = aufteilungAusVorschlag(s, a, v, t)!
    const tr = plan.teile.filter(x => x.art === 'Trottoir').map(x => x.breite)
    expect(tr.reduce((m, x) => m + x, 0)).toBeCloseTo(1.45 + 1.4 + 0.7, 6)
    // Feld «Verfügbare Fahrbahnbreite ohne Randsteinanpassung» bleibt 11,10; die Fahrbahnelemente brauchen 10,40, der Rest geht an die Trottoirs
    expect(plan.teile.filter(istFahrbahnTeil).reduce((m, x) => m + x.breite, 0)).toBeCloseTo(10.4, 6)
    expect(plan.teile.reduce((m, x) => m + x.breite, 0)).toBeCloseTo(11.1 + 1.45 + 1.4, 6)
  })
  it('passt alles: unverändert die volle Anpassung, ohne verfehlt', () => {
    const breit = abschnitt({ ...s, fahrbahnbreite: 13 })
    const t0 = trottoirAnpassung(breit, { ...startAufteilung(breit), fussnetz: 'basis' })!
    const { v, ta: t } = vorschlagMitRandstein(breit, 13, t0)
    expect(v.erreicht).toBe(true); expect(t.verfehlt).toBeUndefined(); expect(t).toBe(t0)
  })
})
const r = (x: number) => Math.round(x * 100) / 100

describe('Velostrasse nur auf Quartierstrassen (Strassenhierarchie Bern, seit 01.11.2026)', () => {
  // Fall wie in Basel (Soll Velostrasse/Mischverkehr, Tempo 30, Fahrbahn netto im Band); geprüft an der Variante selbst
  const b = abschnitt({ dtv: 1500, speed: 30, ist: 'Mischverkehr', fahrbahnbreite: 5.5, routentyp: 'Velohauptroute', parkenRechts: 'nein',
    gegen: { ...gegenVon(defaultSection()), ist: 'Mischverkehr', parkenRechts: 'nein' } })
  const mit = (h?: string) => velostrasse(eingabenVon(h ? { ...b, hierarchie: h } : b)) != null
  it('ohne Hierarchie und auf der Quartierstrasse möglich, auf Basisnetz und Quartierverbindungsstrasse nicht', () => {
    expect([mit(), mit('Quartierstrasse'), mit('Basisnetz'), mit('Quartierverbindungsstrasse')]).toEqual([true, true, false, false])
  })
  it('die Hierarchie kommt aus dem Abschnitt in die Eingaben', () => {
    expect(eingabenVon({ ...b, hierarchie: 'Basisnetz' }).hierarchie).toBe('Basisnetz')
  })
})

describe('Katalog und Konzept (seit 12.11.2026, Etappe E3)', () => {
  const s = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 11 })
  it('der Katalog enthält den Vorschlag und alle Zeilen von «alle»; die Auswahl setzt darauf auf', async () => {
    const { katalog, alleVarianten } = await import('./vorschlag')
    const kat = katalog(s, 11)
    const v = vorschlagRechnen(s, 11)
    const texte = kat.liste.map(c => c.text)
    expect(texte).toContain(v.text)
    for (const x of v.alle ?? []) expect(texte).toContain(x.text)
    expect(v.varianten).toBe(kat.varianten)
    expect(kat.liste.every(c => c.n != null)).toBe(true)
    // ausser Bern ohne Hinweis auf die Berner Querschnittsblätter
    expect(alleVarianten(s, 11, 'zurich').liste.some(c => /\(Q /.test(c.text))).toBe(false)
    expect(katalog(abschnitt({ ist: '' }), 11).blocker).toBe('keine Führungsform erfasst')
  })
  it('konzeptAnwenden setzt Form, Breite, Tempo; konzeptPasst rechnet den Bedarf gegen die Fahrbahn', async () => {
    const { konzeptAnwenden, konzeptPasst } = await import('./vorschlag')
    const K = { A: { ist: 'Radstreifen' as const, breite: 1.8 }, B: { ist: 'Radstreifen' as const, breite: 1.8 }, tempo: 30, route: 'Veloroute' as const,
      kern: false, sich: { A: false, B: false }, hsUmbau: { A: false, B: false } }
    const e = { ...eingabenVon(s), fahrbahn: 11 }
    const k = konzeptAnwenden(e, K)
    expect([k.ist, k.geg, k.breite.A, k.kmh, k.route, k.sich.A, k.sich.B]).toEqual(['Radstreifen', 'Radstreifen', 1.8, 30, 'Veloroute', true, true])
    // 6,00 + 2 × 1,80 + 2 × (1,90 + 0,80) = 15,00 m
    expect(konzeptPasst(k, K, e)).toMatchObject({ passt: false, fehlt: 4, bedarf: 15 })
    expect(konzeptPasst({ ...k, fahrbahn: null }, K, e)).toMatchObject({ passt: true, fehlt: 0 })
  })
})

describe('Abbiegespur aufheben (Rang 3, seit 13.11.2026)', () => {
  // Velostreifen-Soll (DTV 6000, Tempo 50), ohne Parkierung, Fahrbahn 11 m
  const s = abschnitt({ dtv: 6000, speed: 50, ist: 'Mischverkehr', parkenRechts: 'nein', fahrbahnbreite: 11 })
  it('nur mit mehr Spuren als eine je Richtung: «Abbiegespur Seite A aufheben + …» mit Rang 3', async () => {
    const { katalog } = await import('./vorschlag')
    const mit = katalog({ ...s, spuren: { a: ['links', 'geradeaus'], b: ['keine'] } }, 11)
    const ab = mit.liste.filter(c => c.text.startsWith('Abbiegespur Seite A aufheben + '))
    expect(ab.length).toBeGreaterThan(0)
    expect(ab.every(c => c.rang === 3 && c.k.spurWeg?.A === 1)).toBe(true)
    expect(mit.liste.some(c => /Abbiegespur Seite B/.test(c.text))).toBe(false)
    // dieselbe Note wie die Markierung allein (bedarf und passt rechnen ohnehin mit einer Spur je Richtung)
    for (const c of ab) {
      const allein = mit.liste.find(x => x.text === c.text.replace('Abbiegespur Seite A aufheben + ', ''))
      if (allein) expect(c.n).toBe(allein.n)
    }
    expect(ab.some(c => /Velostreifen markieren/.test(c.text) && mit.liste.some(x => x.text === c.text.replace('Abbiegespur Seite A aufheben + ', '')))).toBe(true)
    // eine Spur je Richtung, OSM ohne Spuren: keine solche Variante
    expect(katalog({ ...s, spuren: { a: ['geradeaus'], b: ['keine'] } }, 11).liste.some(c => /Abbiegespur/.test(c.text))).toBe(false)
    expect(katalog(s, 11).liste.some(c => /Abbiegespur/.test(c.text))).toBe(false)
  })
  it('Spuren je Richtung in den Eingaben; konzeptPasst zählt alle Spuren', async () => {
    const { konzeptAnwenden, konzeptPasst, spurOptionen } = await import('./vorschlag')
    const e = { ...eingabenVon({ ...s, spuren: { a: ['links', 'geradeaus'], b: ['geradeaus'] } }), fahrbahn: 13 }
    expect(e.spuren).toEqual({ A: 2, B: 1 })
    const K = { A: { ist: 'Radstreifen' as const, breite: 2.5 }, B: { ist: 'Radstreifen' as const, breite: 2.5 }, tempo: 50, route: 'Velohauptroute' as const,
      kern: false, sich: { A: false, B: false }, hsUmbau: { A: false, B: false } }
    // 3 × 3,00 + 2 × 2,50 = 14,00 m
    expect(konzeptPasst(konzeptAnwenden(e, K), K, e)).toMatchObject({ passt: false, fehlt: 1, bedarf: 14,
      grund: 'Konzept braucht 14,00 m mit 3 Fahrspuren, Fahrbahn 13,00 m' })
    const [[text, ohne]] = spurOptionen(e)
    expect(text).toBe('Abbiegespur Seite A aufheben')
    expect(konzeptPasst(konzeptAnwenden(ohne, K), K, e)).toMatchObject({ passt: true, bedarf: 11 })
    expect(spurOptionen(ohne)).toEqual([])
  })
})

// Plan AV-Geometrie A4 (14.11.2026): Längsparkierung mit Feldern am AV-Bord rechnet im Vorschlag mit der angesetzten Breite
describe('Vorschlag: Längsparkierung am Bord mit der angesetzten Feldbreite', () => {
  const mitPark = (a: Partial<NonNullable<NonNullable<Section['parkTiefe']>['a']>>) => abschnitt({ ist: 'Radstreifen', breite: 1.5, fahrbahnbreite: 12,
    parkenRechts: 'ja', parkTiefe: { a: { tiefe: 2, art: 'laengs', ...a } } })
  it('Feld 2,00 m am Bord: 2,00; Feld 1,80 m am Bord: angesetzt 1,90; ohne Bord oder ohne Feld: 1,90', () => {
    expect(eingabenVon(mitPark({ angesetzt: 2, bord: true })).parkTiefe.A).toBe(2)
    expect(eingabenVon(mitPark({ tiefe: 1.8, angesetzt: 1.9, bord: true })).parkTiefe.A).toBe(1.9)
    expect(eingabenVon(mitPark({})).parkTiefe.A).toBe(1.9)
    expect(eingabenVon(abschnitt({ ist: 'Radstreifen', breite: 1.5, fahrbahnbreite: 12, parkenRechts: 'ja' })).parkTiefe.A).toBe(1.9)
  })
})
