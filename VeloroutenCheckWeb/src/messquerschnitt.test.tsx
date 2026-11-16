// Eine Messgrundlage aus dem AV-Bord (seit 13.11.2026, Plan AV-Geometrie A3; messquerschnitt.ts): Messquerschnitte je Station aus dem
// Bordmodell als einzige Quelle für verfügbare Fahrbahn, Engstelle (Kasten, Bericht, Plan), «Fb» der Masskette, Trottoir und freie
// Breite an der Insel. Synthetische AV-Flächen in LV95, Koordinaten relativ zu E 2 600 000 / N 1 200 000.
import { describe, expect, it, vi } from 'vitest'
// SegmentPlanKasten zieht über Planung/VeloMap Leaflet nach (ohne Browser nicht ladbar); gebraucht werden nur die Farben
vi.mock('./VeloMap', () => ({ AV_FARBEN: {}, PARK_FARBE: '#000', PARKVERBOT_FARBE: '#000', ZWEIRAD_FARBE: '#000' }))
vi.mock('./Info', () => ({ default: () => null, infoText: (t: unknown) => t }))
import { renderToStaticMarkup } from 'react-dom/server'
import { fahrbahnAusQuerschnitten, fahrbahnbreiteAv, gezaehlt, messGrundlage, messungAbschnitt, MESS_MIN_STATIONEN } from './messquerschnitt'
import { segmentWerteAlle } from './segmentwerte'
import { fahrbahnbreite, mittelinselnAlle, trottoirbreiten } from './breitenmessung'
import { engstellenImPlan, fahrbahnHerkunftText, heuteJeSegment, minVon, planDatenVon, planungAllerSegmente, segmentBerichtDaten, type SegmentEingabe } from './segmentplanung'
import { SegmentPlanKasten } from './SegmentPlanKasten'
import { LINKS, OBEN, PlanSvg, planRahmen, Q_MAX, type PlanDaten } from './Bestandsplan'
import { abwicklung, fahrbahnraender, flaechenAbwickeln, lageAbbildung } from './bestand'
import { bordmodell } from './kartenbaustein/bordmodell'
import { candToSection, type Section } from './strecke'
import type { Aufteilung, Teil } from './aufteilung'
import { zuLv95, zuWgs, type P } from './lv95'
import type { AvFlaeche } from './av'
import type { Cand } from './VeloMap'
import type { SegmentZeile } from './SegmentTabelle'

const E0 = 2600000, N0 = 1200000
const lv = (x: number, q = 0): P => [E0 + x, N0 + q]
const ring = (pts: [number, number][]): P[] => [...pts, pts[0]].map(([x, q]) => lv(x, q))
const rechteck = (x0: number, q0: number, x1: number, q1: number): P[] => ring([[x0, q0], [x1, q0], [x1, q1], [x0, q1]])
const fl = (art: string, ...ringe: P[][]): AvFlaeche => ({ art, ringe })
// Fahrbahn N −b … +b mit Trottoir 3 m beidseits, E −50 … 250
const strasse = (b = 4, e0 = -50, e1 = 250): AvFlaeche[] => [fl('Strasse_Weg', rechteck(e0, -b, e1, b)), fl('Trottoir', rechteck(e0, b, e1, b + 3)), fl('Trottoir', rechteck(e0, -b - 3, e1, -b))]
const achse = (a: [number, number], b: [number, number]): P[] => [lv(a[0], a[1]), lv(b[0], b[1])]
const cand = (id: number, a: [number, number], b: [number, number]): Cand => ({ id, wayId: id, ist: 'Mischverkehr', len: Math.hypot(b[0] - a[0], b[1] - a[1]),
  name: 'Teststrasse', geom: [zuWgs(E0 + a[0], N0 + a[1]), zuWgs(E0 + b[0], N0 + b[1])], selected: true })
const achsenVon = (cs: Cand[]) => cs.map(c => c.geom.map(p => zuLv95(p.lat, p.lon)))
const t = (art: Teil['art'], breite: number, richtung?: 'A' | 'B'): Teil => ({ art, breite, ...(richtung ? { richtung } : {}) })

describe('verfügbare Fahrbahn: Median und Minimum der gezählten Stationen', () => {
  it('gerade Strasse 8,00 m: alle Stationen gezählt, Median 8,00, Herkunft am Bord; schiefe Achse (8°) ändert nichts', () => {
    for (const ax of [achse([0, 0], [100, 0]), achse([0, 3.5], [50, -3.5])]) {
      const m = messungAbschnitt([ax], strasse())!
      expect(m.qs.every(gezaehlt)).toBe(true)
      expect(m.qs.every(q => Math.abs(q.breite! - 8) < 1e-9)).toBe(true)
      expect(fahrbahnAusQuerschnitten(m.qs)).toMatchObject({ median: 8, min: 8, max: 8, messung: 'bord' })
    }
    // Gegenprobe: quer zur schiefen OSM-Achse (bisher) 8 / cos 8° = 8,08 m
    expect(fahrbahnbreite([achse([0, 3.5], [50, -3.5])], strasse())!.median).toBeCloseTo(8.08, 2)
  })
  it('Einmündung (Seitenstrasse Nord 12 m breit, ohne OSM-Abzweigung «Rand unbekannt»): zählt weder im Median noch im Minimum', () => {
    const av = [fl('Strasse_Weg', ring([[-50, -5], [250, -5], [250, 5], [112, 5], [112, 40], [100, 40], [100, 5], [-50, 5]])),
      fl('Trottoir', rechteck(-50, 5, 100, 8)), fl('Trottoir', rechteck(112, 5, 250, 8)), fl('Trottoir', rechteck(-50, -8, 250, -5))]
    const m = messungAbschnitt([achse([0, 0], [200, 0])], av)!
    const mitte = m.qs.find(q => q.s === 106)!
    expect(mitte.links.art).not.toBe('normal')
    expect(gezaehlt(mitte)).toBe(false)
    expect(m.qs.filter(q => q.s >= 101 && q.s <= 111).some(gezaehlt)).toBe(false)
    expect(fahrbahnAusQuerschnitten(m.qs)).toMatchObject({ median: 10, min: 10 })
  })
  it('Haltestellenbucht (3 m tief, 20 m lang) zählt nicht; mit bekannter Haltestelle heisst sie «bucht», ohne «Rand unbekannt»', () => {
    const av = [fl('Strasse_Weg', ring([[-50, -5], [80, -5], [84, -8], [100, -8], [104, -5], [250, -5], [250, 5], [-50, 5]])),
      fl('Trottoir', rechteck(-50, 5, 250, 8)), fl('Trottoir', ring([[-50, -8], [84, -8], [80, -5], [-50, -5]])), fl('Trottoir', rechteck(-50, -11, 250, -8)),
      fl('Trottoir', ring([[100, -8], [250, -8], [250, -5], [104, -5]]))]
    const ax = achse([0, 0], [200, 0])
    const m = messungAbschnitt([ax], av)!
    expect(m.qs.filter(q => q.s >= 85 && q.s <= 99).some(gezaehlt)).toBe(false)
    expect(fahrbahnAusQuerschnitten(m.qs)).toMatchObject({ median: 10, min: 10 })
    const mitHalt = messGrundlage(bordmodell({ flaechen: av, achse: ax, schrittM: 200, haltestellen: [{ p: lv(92, -7), seite: 'rechts' }] }))
    const q = mitHalt.qs.find(x => x.s === 92)!
    expect(q.rechts.art).toBe('bucht')
    expect(gezaehlt(q)).toBe(false)
  })
  it('Trottoirnase 6 m lang, 1,50 m tief: senkt das Minimum (8,50 bei 100 m), nicht den Median (10,00)', () => {
    const av = [fl('Strasse_Weg', ring([[-50, -5], [250, -5], [250, 5], [106, 5], [106, 3.5], [100, 3.5], [100, 5], [-50, 5]])),
      fl('Trottoir', rechteck(-50, 5, 250, 8)), fl('Trottoir', rechteck(100, 3.5, 106, 5)), fl('Trottoir', rechteck(-50, -8, 250, -5))]
    const m = messungAbschnitt([achse([0, 0], [200, 0])], av)!
    expect(m.qs.find(q => q.s === 103)!.links.art).toBe('nase')
    expect(fahrbahnAusQuerschnitten(m.qs)).toMatchObject({ median: 10, min: 8.5, minS: 100 })
  })
  it('zu wenige gezählte Stationen: keine Fahrbahn am Bord (Rückfall)', () => {
    const m = messungAbschnitt([achse([0, 0], [10, 0])], strasse())!
    expect(m.qs.filter(gezaehlt).length).toBeLessThan(MESS_MIN_STATIONEN)
    expect(fahrbahnAusQuerschnitten(m.qs)).toBeNull()
  })
})

// ── Aegertenstrasse (way 4862752, Teil 2/3, 90 m; Befund 13.11.2026): verfügbar 7,70 m statt rund 7,0 m ──────────────────────────
// Am echten Fall (AV von geodienste.ch, 13.11.2026) gemessen: die Querschnitte selbst stimmen (Achse und Bord fast parallel), Bord–Bord
// 7,02–7,09 m, an der Fahrbahnhaltestelle (Seite A, Station 31–56) 8,04 m. Der alte Median (Raster 5 m, je Ende 11,3 m weggelassen) nahm 13
// Querschnitte, davon 6 mit 8,04 m und 2 im Übergang (7,73 und 7,75 m): der Median fiel auf den Übergangswert 7,73 m. Das Bordmodell
// misst alle 1 m über die ganze Länge: 7,06 m. Dazu zwei Fehler des Bordmodells an derselben Stelle (Vorplatz hinter dem Trottoir als
// eigene Fläche Strasse_Weg im Häuserblock, der ein Loch der grossen Strassenfläche ist), die messquerschnitt.ts örtlich behebt (K1, K2).
describe('Aegertenstrasse nachgestellt: Ursache der 7,70 m und Bordpunkte hinter dem Trottoir', () => {
  // Fahrbahn 7,00 m (N −3,5 … 3,5); Seite A (Süden) an der Haltestelle E 32–58 auf N −4,5 (8,00 m), Übergänge E 27–32 und 58–63 (11°).
  // Die Strassenfläche umfährt einen Block (Loch E −40 … 130, N 3,5 … 32): Trottoir N 3,5 … 7, dahinter Garten mit einem Vorplatz
  // Strasse_Weg E 52 … 66, N 7 … 14
  const strasseRing = ring([[-50, -3.5], [27, -3.5], [32, -4.5], [58, -4.5], [63, -3.5], [140, -3.5], [140, 40], [-50, 40]])
  const block = ring([[-40, 3.5], [130, 3.5], [130, 32], [-40, 32]])
  const av: AvFlaeche[] = [
    fl('Strasse_Weg', strasseRing, block),
    fl('Trottoir', rechteck(-40, 3.5, 130, 7)),
    fl('Gartenanlage', rechteck(-40, 7, 130, 32), rechteck(52, 7, 66, 14)),
    fl('Strasse_Weg', rechteck(52, 7, 66, 14)),
    fl('Trottoir', ring([[-50, -6.5], [140, -6.5], [140, -3.5], [63, -3.5], [58, -4.5], [32, -4.5], [27, -3.5], [-50, -3.5]])),
  ]
  const ax = achse([0, 0], [90, 0])
  it('alte Messung: Median 7,60 auf einem Übergangswert (6 × 7,00, 2 × 7,60, 5 × 8,00); am Bord: 7,00', () => {
    const alt = fahrbahnbreite([ax], av)!
    expect(alt.n).toBe(13)
    expect(alt.median).toBeCloseTo(7.6, 6)
    const neu = fahrbahnbreiteAv([ax], av)!
    expect(neu.messung).toBe('bord')
    expect(neu.median).toBeCloseTo(7, 6)
    expect(neu.n).toBe(91)   // alle Stationen 0 … 90
  })
  // Seit den Baustein-Nachträgen K1/K2 (14.11.2026, im fgsCheck gepflegt) rechnet schon das Bordmodell allein richtig: kein verdeckter
  // Teil mehr nötig, Bord links am Trottoir (N 3,5) statt auf dem Vorplatz (N 14), bei s 80 normal statt «Rand unbekannt». Bis dahin
  // hielt dieser Test den Fehler des Bausteins fest, den messquerschnitt.ts örtlich korrigierte.
  it('Bordmodell allein (seit K1/K2 im Baustein): Bord links am Trottoir, kein «Rand unbekannt» bis zum Ende; die Messung stimmt damit überein', () => {
    const m = messungAbschnitt([ax], av)!
    expect(m.verdeckt).toEqual({ links: 0, rechts: 0 })
    const roh = m.modell.querschnitt(60)
    expect(roh.links.punkt?.[1]).toBeCloseTo(N0 + 3.5, 6)
    const q60 = m.qs.find(q => q.s === 60)!
    expect(q60.links.punkt![1]).toBeCloseTo(N0 + 3.5, 6)
    expect(m.modell.querschnitt(80).links.art).toBe('normal')
    expect(m.qs.filter(q => q.s >= 52 && q.s <= 90).every(gezaehlt)).toBe(true)
  })
})

// ── Engstelle: dieselbe Zahl am selben Ort in Kasten, Bericht und Plan, auch bei schiefer OSM-Achse ────────────────────────────────
describe('Engstelle aus den Messquerschnitten: Kasten = Bericht = Plan', () => {
  // Fahrbahn 11,00 m (N −5,5 … 5,5), Trottoirnase Nord E 40 … 46 auf N 4,5 (10,00 m); Achse von (0, 4) nach (100, −4), 4,6° schief
  const av: AvFlaeche[] = [fl('Strasse_Weg', ring([[-50, -5.5], [150, -5.5], [150, 5.5], [46, 5.5], [46, 4.5], [40, 4.5], [40, 5.5], [-50, 5.5]])),
    fl('Trottoir', rechteck(-50, 5.5, 150, 7.5)), fl('Trottoir', rechteck(40, 4.5, 46, 5.5)), fl('Trottoir', rechteck(-50, -7.5, 150, -5.5))]
  const c = cand(31, [0, 4], [100, -4])
  const z: SegmentZeile = { c, sec: candToSection(c, true), aWay: 'rechts' }
  const achsen = achsenVon([c])
  const werte = segmentWerteAlle(achsen, av)
  const segmentAv = new Map([[c.id, werte[0]]])
  const planVs: Aufteilung = { fahrbahn: 11, vorschlag: 'Velostreifen beidseitig 2,50 m', teile: [t('Trottoir', 2), t('Velostreifen', 2.5), t('Fahrspur', 3, 'B'),
    t('Fahrspur', 3, 'A'), t('Velostreifen', 2.5), t('Trottoir', 2)] }
  const s0 = candToSection(cand(1, [0, 4], [100, -4]), true)
  const sec: Section = { ...s0, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 11, trottoir: { a: 2, b: 2 }, candIds: [c.id], aufteilung: planVs,
    quelle: { ...s0.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' } }
  const h = heuteJeSegment(sec, z, werte[0], 'bern')
  const seg: SegmentEingabe[] = [{ candId: c.id, len: c.len, sec: h.sec, a0: h.a0, ...minVon(h) }]
  const ab = abwicklung(achsen)
  const flaechen = flaechenAbwickeln(av, f => f.art, ab)
  const bestand = { ab, flaechen, park: [], raender: fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 1, 25), osm: null }

  it('Segmentwerte: verfügbar 11,0 (Median), schmalste Stelle 10,00 bei 40 m, Messung am Bord', () => {
    expect(werte[0]).toMatchObject({ fahrbahn: 11, fahrbahnMin: 10, fahrbahnMinS: 40, fahrbahnMessung: 'bord' })
    expect(werte[0].querschnitte!.length).toBeGreaterThan(90)
  })
  it('Kasten, Bericht und Plan (Klammer): «10,00 m», Station 40 m im Segment liegt in der Klammer', () => {
    const p = planungAllerSegmente(sec, seg, 'bern')![0]
    expect(p.engstelle).toMatchObject({ breite: 10, s: 40 })
    const hinweis = 'schmalste Stelle 10,00 m (bei 40 m): Velostreifen 2,50 m beidseits dort ohne Platz (fehlen 1,00 m)'
    expect(p.hinweis).toContain(hinweis)
    // Kasten «Planung je Segment»
    const kasten = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={seg} plaene={[p]} city="bern" massstabCm={1500} rA={null} rB={null} />)
    expect(kasten).toContain(hinweis)
    // Bericht je Segment
    expect(segmentBerichtDaten(sec, [{ z, heute: h }], 'bern')[0].hinweis).toBe(p.hinweis)
    // Plan der Planung: eine Klammer mit derselben Zahl, über der Station 40 m des Segments
    const d = planDatenVon(sec, bestand, [z], segmentAv, undefined, 'bern', 'planung')
    const sg = d.segmente[0]
    expect(sg.engstellen).toHaveLength(1)
    const e = sg.engstellen![0]
    expect(e).toMatchObject({ breite: 10, text: 'Engstelle 10,00 m · Velostreifen 2,50 beidseits ohne Platz' })
    expect(e.s0).toBeLessThanOrEqual(sg.s0 + 40 + 1e-9)
    expect(e.s1).toBeGreaterThanOrEqual(sg.s0 + 40 - 1e-9)
    expect(renderToStaticMarkup(<PlanSvg d={d} k={5} />)).toContain('Engstelle 10,00 m')
    // Gegenprobe: aus den Rändern quer zur schiefen Achse (bis A3) eine andere Zahl
    expect(engstellenImPlan(bestand.raender, sg.s0, sg.s1, p.engstelle!)[0].breite).toBeGreaterThan(10.01)
  })
})

// ── Masskette: «Fb» und Masslinie auf dem Messquerschnitt (Plan 2.5a) ───────────────────────────────────────────────────────────────
describe('Masskette am Profil: örtliche Breite senkrecht zum Bord', () => {
  // Borde N ±4 (8,00 m), Achse 8° schief: auf der Achsnormalen lägen die Bordpunkte 8,08 m auseinander
  const c = cand(41, [0, 3.5], [50, -3.5])
  const achsen = achsenVon([c])
  const av = strasse(4, -50, 150)
  const werte = segmentWerteAlle(achsen, av)
  const teile = [t('Velostreifen', 1.6), t('Fahrspur', 2.4, 'B'), t('Fahrspur', 2.4, 'A'), t('Velostreifen', 1.6)]
  const daten = (mitBord: boolean): PlanDaten => {
    const ab = abwicklung(achsen)
    const flaechen = flaechenAbwickeln(av, f => f.art, ab)
    const raender = fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 1, 25)
    const sav = mitBord ? werte[0] : { ...werte[0], querschnitte: undefined, fahrbahnMessung: 'osm' as const }
    return { ab, flaechen, park: [], raender, osm: { fgs: [], knoten: [], lsa: [], haltestellen: [] },
      segmente: [{ id: c.id, wayId: c.id, name: 'T', s0: 0, s1: ab.laenge, nr: '1.1', ausgang: teile, av: sav, verfuegbar: 8 }] }
  }
  const K = 50
  const fbLinien = (d: PlanDaten) => {
    const abb = lageAbbildung(d.ab, 'lagetreu', Q_MAX), r = planRahmen(abb, K)
    const html = renderToStaticMarkup(<PlanSvg d={d} k={K} abb={abb} />)
    const zuLv = (x: number, y: number) => abb.inv((x - r.links) / K, (y - r.oben) / K)
    const linien = [...html.matchAll(/class="plan-mass plan-mass-fahrbahn" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
      .map(m => [zuLv(Number(m[1]), Number(m[2])), zuLv(Number(m[3]), Number(m[4]))])
    return { html, linien }
  }
  it('«Fb 8,00», gezeichnete Masslinie 8,00 m lang (Toleranz 1 cm) und senkrecht zu den Borden (Nord–Süd)', () => {
    expect(werte[0].fahrbahnMessung).toBe('bord')
    const { html, linien } = fbLinien(daten(true))
    expect(html).toContain('</title>Fb 8,00</text>')
    expect(html).toContain('Bord–Bord örtlich an dieser Stelle (AV, senkrecht zum Bord)')
    expect(linien.length).toBeGreaterThan(0)
    for (const [a, b] of linien) {
      expect(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 8)).toBeLessThan(0.01)
      expect(Math.abs(b[0] - a[0])).toBeLessThan(0.01)                 // senkrecht zum Bord (Bord Ost–West)
      expect(Math.abs(Math.abs(a[1] - N0) - 4)).toBeLessThan(0.01)   // von Bord zu Bord
      expect(Math.abs(Math.abs(b[1] - N0) - 4)).toBeLessThan(0.01)
    }
  })
  it('abgewickelt: dieselbe Länge 8,00 m', () => {
    const d = daten(true), k = 10
    const html = renderToStaticMarkup(<PlanSvg d={d} k={k} />)
    const m = [...html.matchAll(/class="plan-mass plan-mass-fahrbahn" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
    expect(m.length).toBeGreaterThan(0)
    for (const x of m) expect(Math.abs(Math.hypot(Number(x[3]) - Number(x[1]), Number(x[4]) - Number(x[2])) / k - 8)).toBeLessThan(0.02)
  })
  it('Rückfall ohne Messquerschnitte (wie bis A3): quer zur schiefen Achse 8,08 m, Tooltip «aus OSM geschätzt»', () => {
    const { html } = fbLinien(daten(false))
    expect(html).toContain('</title>Fb 8,08</text>')
    expect(html).toContain('(AV quer zur OSM-Achse, aus OSM geschätzt)')
  })
})

// ── Trottoir und Insel senkrecht zum Bord ───────────────────────────────────────────────────────────────────────────────────────────
describe('Trottoir und freie Breite an der Insel senkrecht zum Bord: eine schiefe Achse ändert nichts', () => {
  it('Trottoir 3,00 m beidseits mit gerader und 8° schiefer Achse; bisher quer zur schiefen Achse 3,03 m', () => {
    for (const ax of [[[0, 0], [60, 0]], [[0, 3.5], [50, -3.5]]] as [[number, number], [number, number]][]) {
      const w = segmentWerteAlle(achsenVon([cand(51, ax[0], ax[1])]), strasse())[0]
      expect(w.fahrbahnMessung).toBe('bord')
      expect(w.trottoir?.a).toBeCloseTo(3, 6)
      expect(w.trottoir?.b).toBeCloseTo(3, 6)
    }
    const alt = trottoirbreiten(achsenVon([cand(51, [0, 3.5], [50, -3.5])]), strasse())
    expect(alt.links).toBeCloseTo(3.03, 2)
  })
  it('Insel 2,00 × 8 m mitten in 8,00 m Fahrbahn: frei 3,00 m je Seite, auch mit 8° schiefer Achse; bisher 3,03 m', () => {
    const insel = rechteck(21, -1, 29, 1)
    const av = [fl('Strasse_Weg', rechteck(-50, -4, 150, 4), insel), fl('Verkehrsinsel', insel), fl('Trottoir', rechteck(-50, 4, 150, 7)), fl('Trottoir', rechteck(-50, -7, 150, -4))]
    for (const ax of [[[0, 0], [50, 0]], [[0, 3.5], [50, -3.5]]] as [[number, number], [number, number]][]) {
      const w = segmentWerteAlle(achsenVon([cand(61, ax[0], ax[1])]), av)[0]
      expect(w.inseln?.[0]).toMatchObject({ breite: 2, laenge: 8, fahrbahn: 8, frei: { a: 3, b: 3, n: 3 } })
    }
    const alt = mittelinselnAlle(achsenVon([cand(61, [0, 3.5], [50, -3.5])]), av)
    expect(alt[0].frei.links).toBeCloseTo(3.03, 2)
  })
  it('VC44: Insel ausser der Mitte: frei je Seite verschieden (2,00 / 4,00 m)', () => {
    const insel = rechteck(21, -2, 29, 0)
    const av = [fl('Strasse_Weg', rechteck(-50, -4, 150, 4), insel), fl('Verkehrsinsel', insel), fl('Trottoir', rechteck(-50, 4, 150, 7)), fl('Trottoir', rechteck(-50, -7, 150, -4))]
    const f = segmentWerteAlle(achsenVon([cand(61, [0, 0], [50, 0])]), av)[0].inseln?.[0]?.frei
    expect([f?.a, f?.b].sort()).toEqual([2, 4])
    expect(f?.a).not.toBe(f?.b)
  })
})

// ── Rückfall ohne Bord ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
describe('Rückfall ohne Bord: wie bisher quer zur OSM-Achse, «aus OSM geschätzt»', () => {
  it('nur die Strassenfläche (keine Fläche dahinter, Kanten offen): Fahrbahn wie bisher, ohne Messquerschnitte, Herkunft «AV, aus OSM geschätzt»', () => {
    const c = cand(71, [0, 0], [100, 0])
    const av = [fl('Strasse_Weg', rechteck(-50, -4, 150, 4))]
    const w = segmentWerteAlle(achsenVon([c]), av)[0]
    expect(w).toMatchObject({ fahrbahn: 8, fahrbahnMessung: 'osm' })
    expect(w.querschnitte).toBeUndefined()
    expect(fahrbahnbreiteAv(achsenVon([c]), av)?.messung).toBe('osm')
    const s = candToSection(c, true)
    const heute = heuteJeSegment(s, { c, sec: s, aWay: 'rechts' }, w, 'bern')
    expect(fahrbahnHerkunftText({ z: { c, sec: s, aWay: 'rechts' }, heute, avGeladen: true })).toBe('AV, aus OSM geschätzt')
  })
})

// ── Einmündungslinien im Plan aus den bestätigten Einmündungen des Bordmodells ─────────────────────────────────────────────────────
describe('Einmündungslinien im Plan aus dem Bordmodell', () => {
  // Seitenstrasse im Norden (Seite B) E 47 … 53 bis N 40, Eckbögen r 3 (wie planBord.test.tsx)
  const bogen = (ce: number, cn: number, r: number, w0: number, w1: number, n = 8): P[] =>
    Array.from({ length: n }, (_, k) => { const w = (w0 + (w1 - w0) * (k + 1) / n) * Math.PI / 180; return lv(ce + r * Math.cos(w), cn + r * Math.sin(w)) })
  const av: AvFlaeche[] = [
    fl('Strasse_Weg', [lv(-50, -4), lv(150, -4), lv(150, 4), lv(56, 4), ...bogen(56, 7, 3, -90, -180), lv(53, 40), lv(47, 40), lv(47, 7), ...bogen(44, 7, 3, 0, -90), lv(-50, 4)]),
    fl('Trottoir', rechteck(-50, 4, 47, 40)), fl('Trottoir', rechteck(53, 4, 150, 40)), fl('Trottoir', rechteck(-50, -7, 150, -4)),
  ]
  const knoten = { id: 9, s: 50, q: 0, p: lv(50, 0), arme: [{ name: 'Seitengasse', hw: 'residential', richtung: [0, -1] as [number, number], einbahn: false }],
    armeTotal: 3, lsa: false, name: 'Seitengasse' }
  const daten = (mitKnoten: boolean): PlanDaten => {
    const ab = abwicklung([achse([0, 0], [100, 0])])
    const flaechen = flaechenAbwickeln(av, f => f.art, ab)
    const raender = fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 1, 25)
    return { ab, flaechen, park: [], raender, osm: { fgs: [], knoten: mitKnoten ? [knoten] : [], lsa: [], haltestellen: [] },
      segmente: [{ id: 1, wayId: 1, name: 'T', s0: 0, s1: ab.laenge, nr: '1.1', ausgang: [t('Fahrspur', 4, 'B'), t('Fahrspur', 4, 'A')] }] }
  }
  // seit 14.11.2026 (Plan A5) als Linie entlang Verbindung.linie: erster und letzter Punkt
  const linien = (d: PlanDaten, k = 10) => [...renderToStaticMarkup(<PlanSvg d={d} k={k} />)
    .matchAll(/class="plan-bord-einmuendung" points="([^"]+)"/g)]
    .map(m => { const pts = m[1].split(' ').map(x => x.split(',').map(Number)); return [pts[0], pts[pts.length - 1]] })
    .map(l => l.map(([x, y]) => [d.ab.laenge - (x - LINKS) / k, Q_MAX - (y - OBEN) / k]))
  it('mit OSM-Abzweigung: eine gestrichelte Linie auf Seite B über die Mündung (vor und nach den Eckbögen), Seite A keine', () => {
    const l = linien(daten(true))
    expect(l).toHaveLength(1)
    const [a, b] = l[0]
    expect(Math.min(a[0], b[0])).toBeLessThanOrEqual(44.05)
    expect(Math.max(a[0], b[0])).toBeGreaterThanOrEqual(55.95)
    expect(Math.abs(a[1] + 4)).toBeLessThan(0.11)
    expect(Math.abs(b[1] + 4)).toBeLessThan(0.11)
  })
  it('ohne OSM-Abzweigung: der Bord läuft danach in derselben Flucht weiter → Öffnung (Nachtrag B, BK3), ebenso gestrichelt; eine ' +
    'Lücke «Rand unbekannt» bliebe offen (Gegenfälle im Baustein: versetzt, abgewinkelt, über 30 m)', () => {
    const l = linien(daten(false))
    expect(l).toHaveLength(1)
    expect(l[0].every(([, q]) => Math.abs(q + 4) < 0.11)).toBe(true)
  })
})

describe('Laufzeit der Messgrundlage', () => {
  it('600 m mit 24 Seitenstrassen (wie planBord.test.tsx): Messquerschnitte und Segmentwerte; Mündungen zählen nicht', () => {
    const r = (e0: number, e1: number, n0: number, n1: number) => rechteck(e0, n0, e1, n1)
    const av: AvFlaeche[] = []
    const str: P[] = [lv(-50, -4)], oben: P[] = []
    for (let i = 0; i < 12; i++) {
      const e = 25 + i * 50
      str.push(lv(e - 3, -4), lv(e - 3, -40), lv(e + 3, -40), lv(e + 3, -4))
      oben.unshift(lv(e + 28, 4), lv(e + 28, 40), lv(e + 22, 40), lv(e + 22, 4))
    }
    str.push(lv(650, -4), lv(650, 4), ...oben, lv(-50, 4))
    av.push(fl('Strasse_Weg', str))
    const kanten = [-50, ...Array.from({ length: 12 }, (_, i) => [25 + i * 50 - 3, 25 + i * 50 + 3]).flat(), 650]
    for (let j = 0; j + 1 < kanten.length; j += 2) {
      av.push(fl('Trottoir', r(kanten[j], kanten[j + 1], -7, -4)), fl('Gartenanlage', r(kanten[j], kanten[j + 1], -12, -7)), fl('Gebaeude', r(kanten[j] + 2, kanten[j + 1] - 2, -25, -14)))
      av.push(fl('Trottoir', r(kanten[j] + 25, kanten[j + 1] + 25, 4, 7)), fl('Gartenanlage', r(kanten[j] + 25, kanten[j + 1] + 25, 7, 12)),
        fl('Gebaeude', r(kanten[j] + 27, kanten[j + 1] + 23, 14, 25)))
    }
    const ax = Array.from({ length: 61 }, (_, i) => lv(i * 10, 0.4 * Math.sin(i / 3)))
    const t0 = performance.now()
    const m = messungAbschnitt([ax], av)!
    const t1 = performance.now()
    const w = segmentWerteAlle([ax], av)
    const t2 = performance.now()
    console.log(`Messgrundlage 600 m, ${av.length} Flächen: ${(t1 - t0).toFixed(0)} ms; Segmentwerte (gemerkt) ${(t2 - t1).toFixed(0)} ms`)
    expect(t1 - t0).toBeLessThan(5000)
    // an jeder Mündung (Süd bei E 22 … 28 + 50·i, Nord bei E 47 … 53 + 50·i) zählt die Station in der Mitte nicht
    for (let i = 0; i < 12; i++) for (const s of [25 + i * 50, 50 + i * 50]) if (s <= 600) expect(gezaehlt(m.qs.find(q => q.s === s)!)).toBe(false)
    expect(w[0]).toMatchObject({ fahrbahn: 8, fahrbahnMin: 8, fahrbahnMessung: 'bord' })
  })
})
