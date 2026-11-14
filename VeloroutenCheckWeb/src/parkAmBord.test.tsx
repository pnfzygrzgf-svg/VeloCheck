// Parkierung aus den Feldern des Geoportals am AV-Bord (Plan AV-Geometrie A4, Abschnitt 2.4): Seite und «in der Fahrbahn» über die
// Bordpunkte, erfasste Feldtiefe und angesetzte Breite getrennt (auch nach Speichern und Laden), Parkierung im Plan ab der äusseren
// Feldkante mit der Planbreite. Synthetische AV in LV95 (relativ zu E 2 600 000 / N 1 200 000): Fahrbahn N −4 … 4 mit Trottoirs, Achse
// nach Osten; Seite A = rechts der Achse = Süden (Bord N −4). Gemessen an der fertig gezeichneten Linie im lagetreuen SVG.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { PlanSvg, planRahmen, Q_MAX, parkAussenKante, type PlanDaten, type PlanSegment } from './Bestandsplan'
import { abwicklung, fahrbahnraender, flaechenAbwickeln, lageAbbildung, parkAmQuerschnitt, parkfeldgruppen, parkInFahrbahn, parkSeite, type PlanFlaeche } from './bestand'
import { messungAbschnitt } from './messquerschnitt'
import { parkAmBord, parkAmBordText, parkFelderAmBord, parkMassText, parkRegelStadt, PARK_TROTTOIR_ABSTAND_M } from './parkAmBord'
import { parkierungAufTrottoir, parkierungTiefe, parkierungVersetzt } from './breitenmessung'
import { istFahrbahnTeil, parkFeldJeSeite, parkFeldText, startAufteilung, type Teil } from './aufteilung'
import { defaultSection, gegenVon, type Section } from './strecke'
import { fallLesen, fallText } from './fallDatei'
import { segmentWerteAlle } from './segmentwerte'
import { segmentSection } from './segmentplanung'
import { candToSection } from './strecke'
import type { SegmentZeile } from './SegmentTabelle'
import type { Cand } from './VeloMap'
import type { AvFlaecheLv, P } from './kartenbaustein/bordmodell'

const E0 = 2600000, N0 = 1200000
const pt = (e: number, n: number): P => [E0 + e, N0 + n]
const rechteck = (e0: number, e1: number, n0: number, n1: number): P[] => [pt(e0, n0), pt(e1, n0), pt(e1, n1), pt(e0, n1), pt(e0, n0)]
const fl = (art: string, ...ringe: P[][]): AvFlaecheLv => ({ art, ringe })
const AV = [fl('Strasse_Weg', rechteck(-50, 150, -4, 4)), fl('Trottoir', rechteck(-50, 150, 4, 7)), fl('Trottoir', rechteck(-50, 150, -7, -4))]
const GERADE: P[] = [pt(0, 0), pt(100, 0)]
const SCHIEF: P[] = [pt(0, -3.5), pt(100, 2.5)]   // OSM-Linie 3,4° schief, am Anfang 0,5 m neben dem Bord A
const SCHIEF_NAH: P[] = [pt(0, -3.9), pt(100, 2.1)]   // dieselbe Neigung, am Anfang nur 0,10 m neben dem Bord A
const REGEL = parkRegelStadt('bern')
const messung = (achse: P[]) => messungAbschnitt([achse], AV)!
const leer = { fgs: [], knoten: [], lsa: [], haltestellen: [] }
const t = (art: Teil['art'], breite: number, richtung?: 'A' | 'B'): Teil => ({ art, breite, ...(richtung ? { richtung } : {}) })

describe('Seite, Lage und Parkregel je Feld über die Bordpunkte (parkAmBord)', () => {
  it('Feld 1,80 m am Bord A: in der Fahrbahn, 1,80 m erfasst, 1,90 m angesetzt (zur Mitte ergänzt); Feld 2,00 m bleibt 2,00 m', () => {
    const m = messung(GERADE)
    const a = parkAmBord(rechteck(20, 40, -4, -2.2), m, REGEL)!
    expect(a).toMatchObject({ seite: 'A', lage: 'fahrbahn', aussen: 0, innen: 1.8 })
    expect(a.pruefung).toMatchObject({ status: 'ergaenzt', pruefBreite: 1.9, katasterBreite: expect.closeTo(1.8, 6) })
    expect(parkMassText(a.pruefung!.katasterBreite!, a.pruefung!.pruefBreite!)).toBe('1,80 m erfasst, 1,90 m angesetzt')
    expect(parkAmBordText(a)).toBe('Parkfeld Seite A, in der Fahrbahn: 1,80 m erfasst, 1,90 m angesetzt; um 0,10 m zur Fahrbahn hin ergänzt, '
      + 'der gegenüberliegende Rand bleibt erhalten (Rechenannahme, Regel 1,90 m, Stadt Bern)')
    const b = parkAmBord(rechteck(20, 40, -4, -2), m, REGEL)!
    expect(b.pruefung).toMatchObject({ status: 'unveraendert', pruefBreite: 2, katasterBreite: 2 })
    // Seite B (Norden)
    expect(parkAmBord(rechteck(20, 40, 2.2, 4), m, REGEL)).toMatchObject({ seite: 'B', lage: 'fahrbahn', aussen: 0, innen: 1.8 })
  })
  it('schiefe OSM-Achse: Feld nahe der Achse auf der falschen Vorzeichenseite, aber klar am Bord A → Seite A, in der Fahrbahn', () => {
    const ring = rechteck(1, 8, -4, -2.2)
    const ab = abwicklung([SCHIEF_NAH])
    // bisher: Schwerpunkt nördlich der OSM-Linie (q < 0, Seite B), das Feld kreuzt die Linie (parkSeite null), Tiefe auf Seite B
    const alt = flaechenAbwickeln([{ ringe: [ring] }], () => 'park', ab)[0]
    expect(ab.station(pt(4.5, -3.1)).q).toBeLessThan(0)
    expect(parkSeite(alt)).toBeNull()
    expect(parkierungTiefe([SCHIEF_NAH], [{ ringe: [ring] }])).toMatchObject({ links: { art: 'laengs' } })
    expect(parkierungTiefe([SCHIEF_NAH], [{ ringe: [ring] }]).rechts).toBeUndefined()
    // am Bord: Seite A, in der Fahrbahn, Tiefe 1,80 erfasst, 1,90 angesetzt, auf Seite A (rechts)
    const [mit] = parkFelderAmBord([{ ringe: [ring] }], messung(SCHIEF_NAH), REGEL)
    expect(mit.amBord).toMatchObject({ seite: 'A', lage: 'fahrbahn', aussen: 0, innen: 1.8 })
    const pf = flaechenAbwickeln([mit], () => 'park', ab)[0]
    expect([parkSeite(pf), parkInFahrbahn(pf, []), parkAmQuerschnitt(pf, [])]).toEqual(['A', true, true])
    expect(parkierungTiefe([SCHIEF_NAH], [mit])).toEqual({ links: undefined, rechts: { tiefe: 1.8, art: 'laengs', angesetzt: 1.9, bord: true } })
    // ein langes Feld (80 m) an derselben schiefen Achse: Seite A (senkrecht zum Bord gemessen, nicht entlang der Achsnormalen)
    expect(parkFelderAmBord([{ ringe: [rechteck(10, 90, -3.7, -1.7)] }], messung(SCHIEF), REGEL)[0].amBord).toMatchObject({ seite: 'A', lage: 'fahrbahn', aussen: 0.3, innen: 2.3 })
    expect(parkfeldgruppen([pf], 'A')).toHaveLength(1)
    expect(parkfeldgruppen([pf], 'B')).toHaveLength(0)
  })
  it('Feld auf Trottoirniveau (jenseits des Bords) bleibt ausserhalb der Fahrbahn; Feld in der Seitenstrasse ausserhalb des Querschnitts', () => {
    const m = messung(GERADE)
    const tr = parkAmBord(rechteck(50, 70, -6, -4.1), m, REGEL)!
    expect(tr).toMatchObject({ seite: 'A', lage: 'trottoir', aussen: -2, innen: -0.1 })
    expect(-tr.innen!).toBeLessThanOrEqual(PARK_TROTTOIR_ABSTAND_M)
    const seitenstrasse = parkAmBord(rechteck(60, 62, -20, -10), m, REGEL)!
    expect(seitenstrasse).toMatchObject({ seite: 'A', lage: 'ausserhalb' })
    expect(seitenstrasse.pruefung).toBeUndefined()
    // im Plan: nicht in der Fahrbahn; das Feld auf Trottoirniveau gehört zum Querschnitt (die Planung kann es aufheben), die Seitenstrasse nicht
    const ab = abwicklung([GERADE])
    const [pTr, pSs] = flaechenAbwickeln(parkFelderAmBord([{ ringe: [rechteck(50, 70, -6, -4.1)] }, { ringe: [rechteck(60, 62, -20, -10)] }], m, REGEL), () => 'park', ab)
    expect([parkInFahrbahn(pTr, []), parkAmQuerschnitt(pTr, []), parkInFahrbahn(pSs, []), parkAmQuerschnitt(pSs, [])]).toEqual([false, true, false, false])
    // Parkierung auf Trottoirniveau über den Bord: Seite A (rechts) ja; im Querschnitt von heute ausserhalb der Fahrbahn
    const felder = parkFelderAmBord([{ ringe: [rechteck(30, 90, -6, -4.1)] }], m, REGEL)
    const av = AV.map(f => ({ ...f })) as never
    expect(parkierungAufTrottoir([GERADE], av, felder)).toEqual({ links: false, rechts: true })
    const s: Section = { ...defaultSection(), ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 8, trottoir: { a: 3, b: 3, parkA: true },
      parkTiefe: { a: parkierungTiefe([GERADE], felder).rechts! }, gegen: { ...gegenVon(defaultSection()), ist: 'Mischverkehr', parkenRechts: 'nein' } }
    const park = startAufteilung(s, 'bern').teile.find(x => x.art === 'Parkierung')!
    expect(park).toMatchObject({ trottoirniveau: true, breite: 1.9 })
    expect(istFahrbahnTeil(park)).toBe(false)
    // ohne Bezug zum Bord (Feld hinter dem Ende des Abschnitts) keine Angabe
    expect(parkAmBord(rechteck(130, 140, -4, -2.2), m, REGEL)).toBeNull()
  })
  it('versetzte Parkierung mit den Seiten am Bord', () => {
    const m = messung(GERADE)
    const felder = parkFelderAmBord([{ ringe: [rechteck(0, 40, -4, -2.2)] }, { ringe: [rechteck(60, 100, 2.2, 4)] }], m, REGEL)
    expect(parkierungVersetzt([GERADE], felder)).not.toBeNull()
  })
})

describe('Erfasst und angesetzt getrennt gespeichert (Querschnitt von heute, Fall-Datei)', () => {
  const abschnitt = (pt0: Section['parkTiefe']): Section => ({ ...defaultSection(), candIds: [1], ist: 'Mischverkehr', parkenRechts: 'ja', fahrbahnbreite: 8,
    parkTiefe: pt0, gegen: { ...gegenVon(defaultSection()), ist: 'Mischverkehr', parkenRechts: 'nein' } })
  const cand = { id: 1, wayId: 5, name: 'Teststrasse', selected: true, len: 111, geom: [{ lat: 46.95, lon: 7.44 }, { lat: 46.951, lon: 7.44 }], tags: {} }
  const datei = (s: Section) => fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections: [s], cands: [cand] as never, quellen: [] })
  it('Feld 1,80 → im Querschnitt von heute 1,90 m, gespeichert und nach dem Laden «1,80 m erfasst, 1,90 m angesetzt»; Feld 2,00 → 2,00', () => {
    const felder = parkFelderAmBord([{ ringe: [rechteck(10, 90, -4, -2.2)] }], messung(GERADE), REGEL)
    const s = abschnitt({ a: parkierungTiefe([GERADE], felder).rechts! })
    expect(s.parkTiefe?.a).toEqual({ tiefe: 1.8, art: 'laengs', angesetzt: 1.9, bord: true })
    const p0 = startAufteilung(s, 'bern').teile.find(x => x.art === 'Parkierung')!
    expect(p0).toMatchObject({ breite: 1.9, parkFeld: { erfasst: 1.8, angesetzt: 1.9 } })
    const geladen = fallLesen(datei(s)).sections[0]
    expect(geladen.parkTiefe).toEqual(s.parkTiefe)
    const p1 = startAufteilung(geladen, 'bern').teile.find(x => x.art === 'Parkierung')!
    expect(p1).toEqual(p0)
    expect(parkFeldText(p1)).toBe('Parkfelder 1,80 m erfasst, 1,90 m angesetzt (0,10 m zur Fahrbahn hin ergänzt, Rechenannahme)')
    expect(parkFeldJeSeite(startAufteilung(geladen, 'bern').teile)).toEqual({ A: p1 })
    // die Planung behält die Angabe zu heute; mit anderer Planbreite heisst sie «heute»
    expect(parkFeldText({ ...p1, breite: 2.2 })).toBe('Parkfelder heute 1,80 m erfasst, 1,90 m angesetzt (0,10 m zur Fahrbahn hin ergänzt, Rechenannahme)')
    const mitPlanung = fallLesen(datei({ ...s, aufteilung: { fahrbahn: 8, teile: [{ ...p1, breite: 2.2 }, t('Fahrspur', 5.8)] } })).sections[0]
    expect(mitPlanung.aufteilung?.teile[0].parkFeld).toEqual({ erfasst: 1.8, angesetzt: 1.9 })
    // Feld 2,00 m: unverändert
    const zwei = parkierungTiefe([GERADE], parkFelderAmBord([{ ringe: [rechteck(10, 90, -4, -2)] }], messung(GERADE), REGEL)).rechts!
    expect(zwei).toEqual({ tiefe: 2, art: 'laengs', angesetzt: 2, bord: true })
    expect(startAufteilung(abschnitt({ a: zwei }), 'bern').teile.find(x => x.art === 'Parkierung')).toMatchObject({ breite: 2, parkFeld: { erfasst: 2, angesetzt: 2 } })
  })
  it('alter Fall ohne angesetzte Breite und ohne Parktiefe lädt (Vorgabe 1,90 m wie bisher); ungültige Werte werden abgelehnt', () => {
    const alt = fallLesen(datei(abschnitt({ a: { tiefe: 1.8, art: 'laengs' } }))).sections[0]
    expect(startAufteilung(alt, 'bern').teile.find(x => x.art === 'Parkierung')).toEqual({ art: 'Parkierung', breite: 1.9 })
    expect(() => fallLesen(datei(abschnitt(undefined)))).not.toThrow()
    expect(() => fallLesen(datei(abschnitt({ a: { tiefe: 5.25, art: 'schraeg', winkel: 60 } })))).not.toThrow()
    for (const falsch of [{ tiefe: 1.8, art: 'laengs', angesetzt: -1 }, { tiefe: 1.8, art: 'laengs', angesetzt: 1.7 }, { tiefe: 5, art: 'quer', angesetzt: 5 },
      { tiefe: 1.8, art: 'diagonal' }, { tiefe: 1.8, art: 'laengs', angesetzt: '1,90' }])
      expect(() => fallLesen(datei(abschnitt({ a: falsch as never })))).toThrow(/parkTiefe/)
    const teil = (parkFeld: unknown) => datei({ ...abschnitt(undefined), aufteilung: { fahrbahn: 8, teile: [{ art: 'Parkierung', breite: 1.9, parkFeld } as never] } })
    expect(() => fallLesen(teil({ erfasst: 1.8, angesetzt: 1.9 }))).not.toThrow()
    expect(() => fallLesen(teil({ erfasst: 'x', angesetzt: 1.9 }))).toThrow()
    expect(() => fallLesen(teil({ erfasst: 2, angesetzt: 1.9 }))).toThrow()
  })
})

describe('Je Segment (segmentWerteAlle, segmentSection)', () => {
  it('die Felder des Segments am Bord gehen der Parktiefe des Abschnitts vor; ohne Felder am Bord gilt die des Abschnitts', () => {
    const felder = parkFelderAmBord([{ ringe: [rechteck(10, 40, -4, -2.2)] }, { ringe: [rechteck(60, 90, -4, -2)] }], messung(GERADE), REGEL)
    const [w1, w2] = segmentWerteAlle([[pt(0, 0), pt(50, 0)], [pt(50, 0), pt(100, 0)]], AV as never, undefined, felder)
    expect(w1.park).toEqual({ a: { tiefe: 1.8, art: 'laengs', angesetzt: 1.9, bord: true } })
    expect(w2.park).toEqual({ a: { tiefe: 2, art: 'laengs', angesetzt: 2, bord: true } })
    const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
    const c: Cand = { id: 2, wayId: 2, ist: 'Mischverkehr', len: 50, name: 'T', geom: [{ lat: 47, lon: 7.4 }, { lat: 47, lon: 7.4 + 50 * M_LON }], selected: true }
    const z: SegmentZeile = { c, sec: candToSection(c, true), aWay: 'rechts' }
    const ab: Section = { ...candToSection({ ...c, id: 1 }, true), parkTiefe: { a: { tiefe: 1.8, art: 'laengs', angesetzt: 1.9, bord: true } } }
    expect(segmentSection(ab, z, w2).parkTiefe?.a).toEqual(w2.park!.a)
    expect(segmentSection(ab, z, { ...w2, park: { a: { tiefe: 2, art: 'laengs' } } }).parkTiefe?.a).toEqual(ab.parkTiefe!.a)
    expect(segmentSection(ab, z, undefined).parkTiefe?.a).toEqual(ab.parkTiefe!.a)
  })
})

// ── Plan: Parkierung ab der äusseren Feldkante, Planbreite zur Mitte bzw. zum Bord, Velostreifen schliesst an ──
const K = 50
function plan(felder: P[][], teile: Teil[], opt: { modus?: 'planung' | 'aenderung'; ohneBord?: boolean; ohneLv?: boolean; achse?: P[]; seg?: Partial<PlanSegment> } = {}): PlanDaten {
  const achse = opt.achse ?? GERADE
  const ab = abwicklung([achse])
  const flaechen0 = flaechenAbwickeln(AV, f => f.art, ab)
  const flaechen = opt.ohneLv ? flaechen0.map(({ lv: _lv, ...f }) => f) : flaechen0
  const raender = fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 1, 25, [])
  const park = flaechenAbwickeln(parkFelderAmBord(felder.map(r => ({ ringe: [r] })), opt.ohneBord ? null : messung(achse), REGEL), () => 'park', ab)
  const seg: PlanSegment = { id: 1, wayId: 1, name: 'T', s0: 0, s1: ab.laenge, nr: '1.1', ausgang: teile, ...opt.seg }
  return { ab, flaechen, park, raender, osm: leer, segmente: [seg], ...(opt.modus ? { modus: opt.modus, planung: true } : {}) }
}
// Velolinien im lagetreuen SVG zurück nach LV95 (relativ); Reihenfolge der Grenzen von Rand B nach Rand A
function veloLinien(d: PlanDaten): [number, number][][] {
  const abb = lageAbbildung(d.ab, 'lagetreu', Q_MAX), r = planRahmen(abb, K)
  const html = renderToStaticMarkup(<PlanSvg d={d} k={K} abb={abb} />)
  return [...html.matchAll(/class="plan-linie plan-linie-velo" points="([^"]+)"/g)].map(m => m[1].split(' ').map(p => {
    const [x, y] = p.split(',').map(Number), c = abb.inv((x - r.links) / K, (y - r.oben) / K)
    return [c[0] - E0, c[1] - N0] as [number, number]
  }))
}
const imBereich = (l: [number, number][], e0: number, e1: number) => l.filter(p => p[0] >= e0 && p[0] <= e1)
const maxAbw = (l: [number, number][], n: number) => Math.max(...l.map(p => Math.abs(p[1] - n)))
// Seite A: von Rand B nach Rand A Fahrspuren, Velostreifen 1,50 m, Parkierung am Bord A (Süden)
const QS = (park: number): Teil[] => [t('Fahrspur', 3, 'B'), t('Fahrspur', 3, 'A'), t('Velostreifen', 1.5), t('Parkierung', park)]
const FELD_200 = rechteck(10, 90, -4, -2)

describe('Plan: Parkierung ab der äusseren Feldkante (lagetreu gemessen, Toleranz 1 cm)', () => {
  it('Planbreite 2,20 bei Feld 2,00: innere Kante 0,20 m zur Mitte, äussere bleibt; Velostreifen schliesst an', () => {
    const [vsInnen, vsPark] = veloLinien(plan([FELD_200], QS(2.2), { modus: 'planung' }))
    expect(imBereich(vsPark, 12, 88).length).toBeGreaterThan(50)
    expect(maxAbw(imBereich(vsPark, 12, 88), -4 + 2.2)).toBeLessThan(0.01)       // innere Feldkante −2,00 → −1,80
    expect(maxAbw(imBereich(vsInnen, 12, 88), -4 + 2.2 + 1.5)).toBeLessThan(0.01)
  })
  it('Planbreite 1,80 bei Feld 2,00: innere Kante 0,20 m zum Bord hin', () => {
    const [vsInnen, vsPark] = veloLinien(plan([FELD_200], QS(1.8), { modus: 'planung' }))
    expect(maxAbw(imBereich(vsPark, 12, 88), -4 + 1.8)).toBeLessThan(0.01)       // −2,20
    expect(maxAbw(imBereich(vsInnen, 12, 88), -4 + 1.8 + 1.5)).toBeLessThan(0.01)
  })
  it('Feld nicht am Bord (äussere Kante 0,30 m innen): Parkierung beginnt dort, ausserhalb der Felder am Bord', () => {
    const feld = rechteck(10, 90, -3.7, -1.7)
    expect(parkAmBord(feld, messung(GERADE), REGEL)).toMatchObject({ seite: 'A', lage: 'fahrbahn', aussen: 0.3, innen: 2.3 })
    const [, vsPark] = veloLinien(plan([feld], QS(2.2), { modus: 'planung' }))
    expect(maxAbw(imBereich(vsPark, 12, 88), -3.7 + 2.2)).toBeLessThan(0.01)
    expect(maxAbw([...imBereich(vsPark, 0.5, 8), ...imBereich(vsPark, 92, 99.5)], -4 + 2.2)).toBeLessThan(0.01)   // neue Parkierung ohne Felder: ab Bord
    // Bestand: angesetzt 2,00 (Feld 2,00) ab der äusseren Feldkante = innere Feldkante
    const [, heute] = veloLinien(plan([feld], QS(2.0)))
    expect(maxAbw(imBereich(heute, 12, 88), -1.7)).toBeLessThan(0.01)
  })
  it('Bestand: Feld 1,80 m, angesetzt 1,90 m ab der äusseren Kante → Velostreifen 0,10 m innerhalb der inneren Feldkante; Tooltips', () => {
    const [, vsPark] = veloLinien(plan([rechteck(10, 90, -4, -2.2)], QS(1.9)))
    expect(maxAbw(imBereich(vsPark, 12, 88), -2.1)).toBeLessThan(0.01)
    // Tooltip am Feld und an der Stufe «P» der Masskette (Elemente 8,00 m wie die Fahrbahn, damit die Kette steht): erfasst und angesetzt
    const qs = [t('Fahrspur', 2.3, 'B'), t('Fahrspur', 2.3, 'A'), t('Velostreifen', 1.5), { ...t('Parkierung', 1.9), parkFeld: { erfasst: 1.8, angesetzt: 1.9 } }]
    const d = plan([rechteck(10, 90, -4, -2.2)], qs)
    const html = renderToStaticMarkup(<PlanSvg d={d} k={K} abb={lageAbbildung(d.ab, 'lagetreu', Q_MAX)} />)
    expect(html).toContain('<title>Parkfeld Seite A, in der Fahrbahn: 1,80 m erfasst, 1,90 m angesetzt; um 0,10 m zur Fahrbahn hin ergänzt')
    expect(html).toContain('Parkfelder 1,80 m erfasst, 1,90 m angesetzt (0,10 m zur Fahrbahn hin ergänzt, Rechenannahme)')
  })
  it('schiefe OSM-Achse: dieselbe Lage wie mit gerader Achse', () => {
    const feld = rechteck(10, 90, -3.7, -1.7)
    const [, vsPark] = veloLinien(plan([feld], QS(2.2), { modus: 'planung', achse: SCHIEF }))
    expect(maxAbw(imBereich(vsPark, 12, 88), -1.5)).toBeLessThan(0.01)
  })
  it('ohne Felder am Bord bzw. ohne Lage der AV-Flächen: wie bisher ab dem Bord', () => {
    const feld = rechteck(10, 90, -3.7, -1.7)
    const ohneFelder = veloLinien(plan([], QS(2.2), { modus: 'planung' }))
    const ohneBord = veloLinien(plan([feld], QS(2.2), { modus: 'planung', ohneBord: true }))
    expect(ohneBord).toEqual(ohneFelder)
    expect(maxAbw(ohneFelder[1], -1.8)).toBeLessThan(0.01)
    const ohneLv = veloLinien(plan([feld], QS(2.2), { modus: 'planung', ohneLv: true }))
    expect(ohneLv).toEqual(veloLinien(plan([], QS(2.2), { modus: 'planung', ohneLv: true })))
  })
  it('aufgehobene Felder: im Änderungsplan gelb-olive mit Tooltip, auch bei schiefer Achse (Seite am Bord)', () => {
    const feld = rechteck(1, 8, -4, -2.2)
    const weg = { A: [{ s0: 1, s1: 8, anzahl: 1, art: 'park' as const, text: '− 1 PP' }], B: [] }
    const heute = QS(1.9), neu = [t('Fahrspur', 3, 'B'), t('Fahrspur', 3, 'A'), t('Velostreifen', 2)]
    const d = plan([feld], neu, { modus: 'aenderung', achse: SCHIEF, seg: { ausgangHeute: heute, parkWeg: weg, aenderungen: [] } })
    const html = renderToStaticMarkup(<PlanSvg d={d} k={K} abb={lageAbbildung(d.ab, 'lagetreu', Q_MAX)} />)
    expect(html).toContain('class="plan-park-weg"')
    expect(html).toContain('<title>Aufgehoben: Parkfeld Seite A, in der Fahrbahn: 1,80 m erfasst, 1,90 m angesetzt')
    // ohne Lage am Bord (bisher): das Feld kreuzt die schiefe OSM-Linie, keine Seite, es bliebe
    const alt = plan([feld], neu, { modus: 'aenderung', achse: SCHIEF, ohneBord: true, seg: { ausgangHeute: heute, parkWeg: weg, aenderungen: [] } })
    expect(renderToStaticMarkup(<PlanSvg d={alt} k={K} abb={lageAbbildung(alt.ab, 'lagetreu', Q_MAX)} />)).not.toContain('plan-park-weg')
  })
  it('äussere Kante der Felder: über kurze Lücken linear, sonst keine', () => {
    const ab = abwicklung([GERADE])
    const pf: PlanFlaeche[] = flaechenAbwickeln([{ ringe: [rechteck(0, 10, -4, -2)] }, { ringe: [rechteck(11, 20, -4.2, -2.2)] }], () => 'park', ab)
    const k = parkAussenKante(pf, 'A')
    expect(k(5)).toBeCloseTo(4, 6)
    expect(k(10.5)).toBeCloseTo(4.1, 6)
    expect(k(25)).toBeNull()
  })
})
