// Ein Querschnitt von heute, bearbeitet im Bestand (seit 14.11.2026, Plan Ablauf Bestand/Planung, Etappe X4: K3, K3a, K3b, Entscheide
// 3, 4, 6, 9, 11, 12, 14, 15, 19, 21, 22) mit den automatisierten Abnahmetests 2 und 6 aus K7 und dem Abnahmefall Greyerzstrasse.
// Ohne Browser (renderToStaticMarkup).
import { describe, it, expect, vi } from 'vitest'
// Planung.tsx zieht über VeloMap.tsx Leaflet nach (ohne Browser nicht ladbar); gebraucht werden nur die Farben
vi.mock('./VeloMap', () => ({ AV_FARBEN: {}, PARK_FARBE: '#000', PARKVERBOT_FARBE: '#000', ZWEIRAD_FARBE: '#000' }))
vi.mock('./Info', () => ({ default: () => null, infoText: (t: unknown) => t }))
import { renderToStaticMarkup } from 'react-dom/server'
import { besteAbdeckung, restText, restToleranz, heuteFingerabdruck, heuteGeaendert, heuteJeSegment, heuteRest, heuteRestZeile, heuteStandVon, musterSegment, musterStart, planDatenVon,
  segmentBerichtDaten, segmentQuerschnittAus, vorschlagMitAbdeckung, type SegmentEingabe, type SegmentHeute, type SegmentQuerschnitt } from './segmentplanung'
import { fahrbahnHerkunftText, fahrbahnQuelleVon } from './segmentplanung'
import { handSetzen, handWirksam, werteAusQuerschnitt, type TabellenKontext } from './querschnittHand'
import { candToSection, candsToSections, defaultSection, ordneSegmente, teileUmkehren, type Section, type SegmentHand } from './strecke'
import { abschnitteNeuBilden } from './neubildung'
import { bewerteAbschnitt, type AbschnittErgebnis } from './bewertung'
import { fallLesen, fallText } from './fallDatei'
import { SegmentTabelle, type SegmentZeile } from './SegmentTabelle'
import { BestandQuerschnitt } from './BestandQuerschnitt'
import { AufteilungPlanen } from './Planung'
import { PlanSvg } from './Bestandsplan'
import { masskette, FEHLMASS_ROT } from './vermassung'
import { abwicklung, type Rand } from './bestand'
import { zuLv95 } from './lv95'
import type { Teil } from './aufteilung'
import type { Cand } from './VeloMap'
import type { SegmentAv } from './segmentwerte'

const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
const pt = (xM: number) => ({ lat: 47, lon: 7.4 + xM * M_LON })
const cand = (id: number, x0: number, x1: number, extra: Partial<Cand> = {}): Cand =>
  ({ id, wayId: id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [pt(x0), pt(x1)], selected: true, ...extra })
const zeile = (c: Cand): SegmentZeile => ({ c, sec: candToSection(c, true), aWay: 'rechts' })
const BERN = { speed: 30, dtv: 3000, dtvGeprueft: true, routentyp: 'Velohauptroute' as const }
const t = (art: Teil['art'], breite: number, extra: Partial<Teil> = {}): Teil => ({ art, breite, ...extra })
const breiten = (teile: Teil[]) => teile.map(x => `${x.art} ${x.breite}`)
const ctx: TabellenKontext = { stadt: 'bern', routentyp: 'Velohauptroute' }

// ── A: verfügbare Fahrbahn bleibt beim Bearbeiten der Elemente (Entscheide 11 und 15) ──
describe('Verfügbare Fahrbahn getrennt von der Summe der Elemente', () => {
  const teile = [t('Trottoir', 2), t('Fahrspur', 4.1, { richtung: 'B' }), t('Fahrspur', 4.1, { richtung: 'A' }), t('Trottoir', 2)]
  it('segmentQuerschnittAus übernimmt die bestehende Fahrbahn; ohne sie die Summe', () => {
    expect(segmentQuerschnittAus(teile, 'rechts', 8)).toMatchObject({ fahrbahn: 8, seitenraum: 4 })
    expect(segmentQuerschnittAus(teile, 'rechts').fahrbahn).toBe(8.2)
    expect(segmentQuerschnittAus(teile, 'rechts', NaN).fahrbahn).toBe(8.2)
  })
  it('heuteRest: Rest bzw. Fehlmass gegenüber der verfügbaren Fahrbahn', () => {
    expect(heuteRest({ teile, fahrbahn: 8 })).toEqual({ verfuegbar: 8, elemente: 8.2, rest: -0.2 })
    expect(heuteRestZeile(heuteRest({ teile, fahrbahn: 8 }))).toBe('verfügbar 8,00 · Elemente 8,20 · Fehlmass 0,20')
    expect(heuteRestZeile(heuteRest({ teile, fahrbahn: 8.5 }))).toBe('verfügbar 8,50 · Elemente 8,20 · Rest 0,30')
    expect(heuteRestZeile(heuteRest({ teile, fahrbahn: 8.2 }))).toBe('verfügbar 8,20 · Elemente 8,20')
    expect(heuteRestZeile(heuteRest({ teile, fahrbahn: NaN }))).toBe('Elemente 8,20')
  })
  it('automatischer Querschnitt: die Rundung der Spuren auf 5 cm ist kein Fehlmass (erst ab 0,10 m); von Hand ab 1 cm', () => {
    expect(restText({ rest: -0.05 }, restToleranz('av'))).toBeNull()
    expect(restText({ rest: -0.15 }, restToleranz('av'))).toBe('Fehlmass 0,15')
    expect(restText({ rest: -0.05 }, restToleranz('hand'))).toBe('Fehlmass 0,05')
  })
  it('heuteJeSegment mit Querschnitt von Hand: verfügbare Fahrbahn = die des Querschnitts (nicht AV, nicht Summe)', () => {
    const q = segmentQuerschnittAus(teile, 'rechts', 8)
    const z = zeile(cand(1, 0, 200, { hand: { querschnitt: q } }))
    const h = heuteJeSegment({ ...defaultSection(), fahrbahnbreite: 9 }, z, { fahrbahn: 8.8 }, 'bern')
    expect([h.quelle, h.a0.fahrbahn, h.sec.fahrbahnbreite, heuteRest(h.a0).rest]).toEqual(['hand', 8, 8, -0.2])
  })
})

// ── D: Tabelle ↔ Querschnitt (K3a, Entscheide 4 und 11) ──
describe('Tabelle und Querschnitt sind dieselben Daten', () => {
  // Rand B → Rand A: Trottoir, Parkierung, Velostreifen, zwei Fahrspuren, Velostreifen, Trottoir; verfügbar 11,00 m
  const q0: SegmentQuerschnitt = { aWay: 'rechts', fahrbahn: 11, seitenraum: 4.5,
    teile: [t('Trottoir', 2), t('Parkierung', 2), t('Velostreifen', 1.5), t('Fahrspur', 3), t('Fahrspur', 3), t('Velostreifen', 1.5), t('Trottoir', 2.5)] }
  const hand0: SegmentHand = { querschnitt: q0 }
  it('Lesen: Form, Breite, Parkierung, Trottoir und Spuren je Way-Seite aus den Elementen (Kürzel «Q»)', () => {
    const w = werteAusQuerschnitt(q0)
    expect(w.form).toEqual({ rechts: { ist: 'Radstreifen', breite: 1.5 }, links: { ist: 'Radstreifen', breite: 1.5 } })
    expect(w.parken).toEqual({ rechts: false, links: true })
    expect(w.trottoir).toEqual({ rechts: 2.5, links: 2 })
    expect(w.spuren).toEqual({ vor: ['keine'], rueck: ['keine'] })
    const { hand, aus } = handWirksam(hand0)
    expect(hand?.parken).toEqual({ rechts: false, links: true })
    expect([...aus].sort()).toEqual(['breite.links', 'breite.rechts', 'ist.links', 'ist.rechts', 'parken.links', 'parken.rechts', 'spuren', 'trottoir.links', 'trottoir.rechts'])
    // Seite A ist die linke Way-Seite: Seiten getauscht
    expect(werteAusQuerschnitt({ ...q0, aWay: 'links' }).parken).toEqual({ rechts: true, links: false })
  })
  it('Note folgt dem Querschnitt: candToSection liest die Handwerte aus ihm', () => {
    const c = cand(1, 0, 200, { bern: BERN, hand: hand0 })
    const s = candToSection(c, true)
    expect([s.ist, s.breite, s.quelle.ist, s.gegen?.parkenRechts, s.gegen?.quelle.parkenRechts]).toEqual(['Radstreifen', 1.5, 'manuell', 'ja', 'manuell'])
    const vorher = bewerteAbschnitt(s, 'bern').note!
    // Elemente ändern (Velostreifen beidseits auf 2,50 m; die Note ist die der schlechteren Seite): Section und Note folgen
    const teile = q0.teile.map((x, i) => (i === 2 || i === 5 ? { ...x, breite: 2.5 } : x))
    const s2 = candToSection({ ...c, hand: { querschnitt: { ...q0, teile } } }, true)
    expect([s2.breite, s2.gegen?.breite ?? s2.breite]).toEqual([2.5, 2.5])
    expect(bewerteAbschnitt(s2, 'bern').note!).toBeGreaterThan(vorher)
  })
  it('Radspur und Velogegenverkehr der Quellen bleiben (der Querschnitt kennt sie nur als Velostreifen)', () => {
    const c = cand(1, 0, 200, { ist: 'Radspur', hand: hand0 })
    expect(candToSection(c, true).ist).toBe('Radspur')
    // VC44: auch der Velogegenverkehr (bis dahin nur im Titel)
    const g = cand(2, 0, 200, { ist: 'Einbahn Velogegenverkehr mit Markierung', einbahn: 'vor', veloGegenverkehr: true, hand: hand0 })
    expect(candToSection(g, true).ist).toBe('Einbahn Velogegenverkehr mit Markierung')
  })
  it('Schreiben: Form ersetzen, Breite setzen, Parkierung hinzufügen und entfernen; die verfügbare Fahrbahn bleibt', () => {
    const misch = handSetzen(hand0, { ist: { rechts: 'Mischverkehr' } }, ctx)!
    expect(breiten(misch.querschnitt!.teile)).toEqual(['Trottoir 2', 'Parkierung 2', 'Velostreifen 1.5', 'Fahrspur 3', 'Fahrspur 3', 'Trottoir 2.5'])
    expect(misch.ist).toEqual({ rechts: 'Mischverkehr' })
    expect(misch.querschnitt!.fahrbahn).toBe(11)
    // zurück zum Velostreifen: innen neben dem Trottoir, Breite nach der Vorgabe (Velohauptroute 2,50 m)
    const vs = handSetzen(misch, { ist: { rechts: 'Radstreifen' } }, ctx)!
    expect(breiten(vs.querschnitt!.teile).slice(-2)).toEqual(['Velostreifen 2.5', 'Trottoir 2.5'])
    const breit = handSetzen(hand0, { breite: { links: 1.8 } }, ctx)!
    expect(breit.querschnitt!.teile[2].breite).toBe(1.8)
    expect(breit.breite).toBeUndefined()   // nicht doppelt in den Werten von Hand
    const park = handSetzen(hand0, { parken: { rechts: true } }, ctx)!
    expect(breiten(park.querschnitt!.teile)).toEqual(['Trottoir 2', 'Parkierung 2', 'Velostreifen 1.5', 'Fahrspur 3', 'Fahrspur 3', 'Velostreifen 1.5', 'Parkierung 1.9', 'Trottoir 2.5'])
    expect(park.parken).toBeUndefined()
    expect([park.querschnitt!.fahrbahn, heuteRest(park.querschnitt!).rest]).toEqual([11, -1.9])   // breiter, aber nicht mehr Fahrbahn: Fehlmass
    expect(candToSection(cand(1, 0, 200, { hand: park }), true).parkenRechts).toBe('ja')
    const ohneB = handSetzen(hand0, { parken: { links: false } }, ctx)!
    expect(breiten(ohneB.querschnitt!.teile).slice(0, 2)).toEqual(['Trottoir 2', 'Velostreifen 1.5'])
    expect(heuteRest(ohneB.querschnitt!).rest).toBe(2)   // Rest
  })
  it('Schreiben: Trottoir setzen und entfernen, Spuren mit Pfeilen, Breite der Mittelinsel', () => {
    const tr = handSetzen(hand0, { trottoir: { rechts: 3, links: null } }, ctx)!
    expect(breiten(tr.querschnitt!.teile)).toEqual(['Parkierung 2', 'Velostreifen 1.5', 'Fahrspur 3', 'Fahrspur 3', 'Velostreifen 1.5', 'Trottoir 3'])
    expect(tr.trottoir).toEqual({ links: null })
    expect(handWirksam(tr).hand?.trottoir).toEqual({ links: null, rechts: 3 })
    const sp = handSetzen(hand0, { spuren: { vor: ['links', 'geradeaus'] } }, ctx)!
    expect(sp.querschnitt!.teile.filter(x => x.art === 'Fahrspur').map(x => [x.richtung ?? '', x.markierung ?? ''])).toEqual([['B', ''], ['A', 'links'], ['A', 'geradeaus']])   // VC19: Richtung festgeschrieben
    expect(werteAusQuerschnitt(sp.querschnitt!).spuren?.vor).toEqual(['links', 'geradeaus'])
    expect(sp.querschnitt!.fahrbahn).toBe(11)
    const mitInsel: SegmentHand = { querschnitt: { ...q0, teile: [...q0.teile.slice(0, 4), t('Mittelinsel', 2), ...q0.teile.slice(4)] } }
    const ib = handSetzen(mitInsel, { insel: { breite: 2.4, laenge: 8 } }, ctx)!
    expect(ib.querschnitt!.teile.find(x => x.art === 'Mittelinsel')?.breite).toBe(2.4)
    expect(handSetzen(mitInsel, { insel: null }, ctx)!.querschnitt!.teile.some(x => x.art === 'Mittelinsel')).toBe(false)
    // ohne Querschnitt von Hand wie bisher
    expect(handSetzen({ speed: 30 }, { parken: { rechts: true } }, ctx)).toEqual({ speed: 30, parken: { rechts: true } })
  })
  it('Neubildung: eine zweite Änderung am Segment kommt im Abschnitt an (bis 14.11.2026 blieb der erste Handwert)', () => {
    const c0 = cand(1, 0, 100, { bern: BERN })
    const aWay = ordneSegmente([c0])[0].aWay
    const r1 = abschnitteNeuBilden(candsToSections([c0]), [{ ...c0, hand: { ist: { [aWay]: 'Radstreifen' }, breite: { [aWay]: 1.5 } } }], 'bern')
    const ab = r1.sections[0]
    const r2 = abschnitteNeuBilden(r1.sections, [{ ...c0, hand: { ist: { [aWay]: 'Radstreifen' }, breite: { [aWay]: 2 } } }], 'bern')
    expect([ab.quelle.breite, r2.sections[0].breite]).toEqual(['manuell', 2])
  })
  it('SegmentTabelle zeigt die Werte aus dem Querschnitt mit «Q»', () => {
    const c = cand(1, 0, 200, { bern: BERN, hand: hand0 })
    const zs = ordneSegmente([c])
    const html = renderToStaticMarkup(<SegmentTabelle zeilen={zs} abschnitte={candsToSections([c])} city="bern" onHand={() => {}} onHover={() => {}} aufgeklappt={false} />)
    expect(html.match(/>Q</g)?.length).toBeGreaterThanOrEqual(8)
    expect(html).toContain('verfügbar 11,00 · Elemente 11,00')
    // die Way läuft nach Osten: Seite A ist die linke Way-Seite, Parkierung und Trottoir 2,00 der Way-Seite links stehen bei A
    expect(html).toMatch(/aria-label="Parkierung Seite A, way 1"[^>]*><option value="ja" selected="">/)
  })
})

// ── Abnahmefall Greyerzstrasse und Test 2 (K7): erst Bord–Bord, dann Element ──
describe('Abnahmefall Greyerzstrasse (Test 2: verfügbar 8,00 gemessen, Fahrspuren auf 8,20 geändert)', () => {
  const greyerz: Cand = { ...cand(46106674, 0, 180, { bern: BERN }), name: 'Greyerzstrasse' }
  const av: SegmentAv = { fahrbahn: 8.8, trottoir: { a: 2.5, b: 2.5 }, insel: null }
  const avMap = new Map([[greyerz.id, av]])
  const nummern = new Map([[greyerz.id, '1.1']])
  // Bedienfolge wie in der App: Messung Bord–Bord (segmentFahrbahnSetzen), dann die Fahrspuren in der Liste (segmentHeuteSetzen)
  const z0 = ordneSegmente([greyerz])[0]
  const sec0 = candsToSections([greyerz])[0]
  const h0 = heuteJeSegment(sec0, z0, av, 'bern')
  const q1 = segmentQuerschnittAus(h0.a0.teile, z0.aWay, 8)
  const h1 = heuteJeSegment(sec0, { ...z0, c: { ...greyerz, hand: { querschnitt: q1 } } }, av, 'bern')
  const q2 = segmentQuerschnittAus(h1.a0.teile.map(x => (x.art === 'Fahrspur' ? { ...x, breite: 4.1 } : x)), z0.aWay, h1.a0.fahrbahn)
  const cands = [{ ...greyerz, hand: { querschnitt: q2 } }]
  const zeilen = ordneSegmente(cands)
  const sections = candsToSections(cands)
  const heute = (s: Section, zs: SegmentZeile[]): SegmentHeute[] => zs.map(z => ({ z, heute: heuteJeSegment(s, z, av, 'bern'), avGeladen: true }))
  // Bestand: Achse 180 m, Ränder der AV ±4,40 (8,80 m): die Elementkette (8,20 m) passte nicht auf den Bord (kettePasst) und fiel weg
  const ab = abwicklung([greyerz.geom.map(p => zuLv95(p.lat, p.lon))])
  const raender: Rand[] = Array.from({ length: 181 }, (_, s) => ({ s, links: -4.4, rechts: 4.4 }))
  const bestand = { ab, flaechen: [], park: [], raender, osm: null }

  it('verfügbar bleibt 8,00; die Elemente ergeben 8,20', () => {
    expect([q1.fahrbahn, q2.fahrbahn]).toEqual([8, 8])
    expect(q2.teile.filter(x => x.art === 'Fahrspur').map(x => x.breite)).toEqual([4.1, 4.1])
    expect(heuteRest(q2)).toEqual({ verfuegbar: 8, elemente: 8.2, rest: -0.2 })
  })
  it('Tabelle: Zeile «Fahrbahn» verfügbar 8,00 · Elemente 8,20 · Fehlmass 0,20', () => {
    const html = renderToStaticMarkup(<SegmentTabelle zeilen={zeilen} abschnitte={sections} city="bern" onHand={() => {}} onHover={() => {}} av={avMap} aufgeklappt={false} />)
    expect(html).toContain('verfügbar 8,00 · Elemente 8,20 · Fehlmass 0,20')
  })
  it('Speichern (fallText) und Laden (fallLesen): derselbe Querschnitt, dieselbe verfügbare Fahrbahn', () => {
    const f = fallLesen(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'Greyerzstrasse', sections, cands, quellen: [] }))
    expect(f.cands[0].hand?.querschnitt).toEqual(q2)
    const zs = ordneSegmente(f.cands)
    const h = heuteJeSegment(f.sections[0], zs[0], av, 'bern')
    expect([h.a0.fahrbahn, heuteRest(h.a0).rest]).toEqual([8, -0.2])
    expect(h.a0.teile.filter(x => x.art === 'Fahrspur').map(x => x.breite)).toEqual([4.1, 4.1])
    const html = renderToStaticMarkup(<SegmentTabelle zeilen={zs} abschnitte={f.sections} city="bern" onHand={() => {}} onHover={() => {}} av={avMap} aufgeklappt={false} />)
    expect(html).toContain('verfügbar 8,00 · Elemente 8,20 · Fehlmass 0,20')
  })
  it('Bericht (segmentBerichtDaten) und Plan (planDatenVon «bestand»): 8,00 und die Handbreiten', () => {
    const s = sections[0]
    const g = segmentBerichtDaten(s, heute(s, zeilen), 'bern', undefined, nummern)[0]
    expect([g.fahrbahn, g.heuteVonHand]).toEqual([8, true])
    expect(g.heute.filter(x => x.art === 'Fahrspur').map(x => x.breite)).toEqual([4.1, 4.1])
    const d = planDatenVon(s, bestand, zeilen, avMap, nummern, 'bern')
    expect([d.segmente[0].heuteVonHand, d.segmente[0].verfuegbar]).toEqual([true, 8])
    expect(d.segmente[0].ausgang!.filter(x => x.art === 'Fahrspur').map(x => x.breite)).toEqual([4.1, 4.1])
  })
  it('Bestandesplan: «Fehlmass 0,20» rot an der Masskette des Profils (gegen die verfügbare Fahrbahn, nicht die AV-Ränder)', () => {
    const d = planDatenVon(sections[0], bestand, zeilen, avMap, nummern, 'bern')
    const html = renderToStaticMarkup(<PlanSvg d={d} k={5} />)
    expect(html).toMatch(new RegExp(`fill="${FEHLMASS_ROT}"[^>]*><title>Elemente 8,20 m, verfügbare Fahrbahn des Segments 8,00 m</title>Fehlmass 0,20</text>`))
    expect(html).toContain('>4,10</text>')   // die Elementkette steht (die AV-Ränder 8,80 m weichen um 0,60 m ab)
    // ohne Querschnitt von Hand weiter nur, wo die Kette auf den Bord passt
    const ohne = planDatenVon(sections[0], bestand, ordneSegmente([greyerz]), avMap, nummern, 'bern')
    expect(renderToStaticMarkup(<PlanSvg d={ohne} k={5} />)).not.toContain('Fehlmass')
  })
  it('masskette mit verfügbarer Fahrbahn: Rest bzw. Fehlmass ab Rand B', () => {
    const teile = [t('Fahrspur', 4.1), t('Fahrspur', 4.1)]
    expect(masskette(teile, -4.4, 4.4, undefined, undefined, 8).filter(x => x.art === 'fehlmass')).toMatchObject([{ q0: 3.6, q1: 3.8, text: 'Fehlmass 0,20' }])
    expect(masskette(teile, -4.4, 4.4, undefined, undefined, 8.5).filter(x => x.art === 'rest')).toMatchObject([{ q0: 3.8, q1: 4.1, text: 'Rest 0,30' }])
    expect(masskette(teile, -4.4, 4.4).filter(x => x.art === 'rest')).toMatchObject([{ text: 'Rest +0,60' }])   // ohne: wie bisher gegen den Bord
  })
  it('Liste im Reiter «Bestand»: Fahrbahn verfügbar, Fehlmass, 📏 je Element, «Fahrbahn = 8,20 m setzen»', () => {
    const html = renderToStaticMarkup(<BestandQuerschnitt section={sections[0]} segmente={heute(sections[0], zeilen)} nummern={nummern} city="bern" rA={null} rB={null}
      onTeile={() => {}} onFahrbahn={() => {}} onVerwerfen={() => {}} onMessen={() => {}} onQuerschnitt={() => {}} />)
    expect(html).toContain('Querschnitt von heute je Segment')
    expect(html).toContain('Fahrbahn: verfügbar 8,00 · Elemente 8,20 · Fehlmass 0,20 (verfügbar von Hand)')
    expect(html).toContain('Fahrbahn = 8,20 m setzen')
    expect(html).toContain('aria-label="Breite Element 2 (heute, Segment 1.1) am Luftbild messen"')
    expect(html).toContain('📐 Querschnitt am Luftbild aufnehmen (Segment 1.1)')
    expect(html).toContain('Heute wieder aus den Eingaben und der AV (Segment 1.1)')
  })
})

// ── B: kein Querschnitt von heute des Abschnitts mehr (Entscheid 6) ──
describe('Section.querschnittHeute entfällt ohne Übernahme', () => {
  const c = cand(1, 0, 100)
  const s = candsToSections([c])[0]
  it('eine alte Fall-Datei mit Querschnitt des Abschnitts lädt, das Feld fällt weg', () => {
    const alt = JSON.parse(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections: [s], cands: [c], quellen: [] }))
    alt.sections[0].querschnittHeute = { teile: [{ art: 'Fahrspur', breite: 6 }], fahrbahn: 6, seitenraum: 0 }
    const f = fallLesen(JSON.stringify(alt))
    expect('querschnittHeute' in f.sections[0]).toBe(false)
  })
  it('heuteStand wird gespeichert und geprüft', () => {
    const mit = { ...s, heuteBestaetigt: true, heuteStand: { 1: 'abcdef01' } }
    expect(fallLesen(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections: [mit], cands: [c], quellen: [] })).sections[0].heuteStand).toEqual({ 1: 'abcdef01' })
    const falsch = JSON.parse(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections: [mit], cands: [c], quellen: [] }))
    falsch.sections[0].heuteStand = { 1: 5 }
    expect(() => fallLesen(JSON.stringify(falsch))).toThrow(/heuteStand/)
  })
})

// ── E: Musterquerschnitt und Vorschlag mit Abdeckung (Entscheide 9, 12, 22; Test 6) ──
describe('Musterquerschnitt und Vorschlag über die Segmente', () => {
  const abschnitt = (): Section => {
    const s = candToSection(cand(1, 0, 400), true)
    return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 7, trottoir: { a: 2, b: 2 },
      quelle: { ...s.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' } }
  }
  const segH = (sec: Section, id: number, x0: number, x1: number, fb: number): SegmentHeute => {
    const z = zeile(cand(id, x0, x1))
    return { z, heute: heuteJeSegment(sec, z, { fahrbahn: fb, trottoir: { a: 2, b: 2 }, insel: null }, 'bern'), avGeladen: true }
  }
  const ein = (x: SegmentHeute): SegmentEingabe => ({ candId: x.z.c.id, len: x.z.c.len, sec: x.heute.sec, a0: x.heute.a0 })
  it('Muster = längstes Segment (bei gleicher Länge das erste); Start der Konzeptliste mit seinem Querschnitt und seiner Fahrbahn', () => {
    const sec = abschnitt()
    const sh = [segH(sec, 10, 0, 100, 7), segH(sec, 11, 100, 400, 11), segH(sec, 12, 400, 700, 9)]
    expect(musterSegment(sh)?.z.c.id).toBe(11)
    const m = musterStart(sec, sh, 'bern')
    expect([m.fahrbahn, breiten(m.teile)]).toEqual([11, breiten(sh[1].heute.a0.teile)])
    expect(musterStart(sec, [], 'bern').fahrbahn).toBe(7)   // ohne Segmente die Ausgangslage des Abschnitts
  })
  it('Abschnitt ohne Vorschlag, Segmente mit passender Variante → Vorschlag mit Abdeckung', () => {
    const sec = abschnitt()
    const r = vorschlagMitAbdeckung(sec, [segH(sec, 10, 0, 100, 7), segH(sec, 11, 100, 400, 11)].map(ein), 7)
    expect(r.v.text).toBe('Velostreifen markieren beidseitig 2,50 m')
    expect([r.v.erreicht, r.konzeptVoll]).toEqual([true, false])
    expect(r.v.vermerk).toContain('passt in 1 von 2 Segmenten (300 von 400 m)')
    expect(r.v.vermerk).toContain('der Abschnitt als Ganzes hat keine Variante mit Note 5,5')
    // alle Segmente breit: volle Abdeckung
    const voll = vorschlagMitAbdeckung(sec, [segH(sec, 10, 0, 100, 11), segH(sec, 11, 100, 400, 11)].map(ein), 7)
    expect([voll.v.text, voll.konzeptVoll]).toEqual(['Velostreifen markieren beidseitig 2,50 m', true])
    expect(voll.v.vermerk).toContain('Vorgeschlagen, weil in allen Segmenten möglich')
  })
  it('Test 6: dieselbe Strasse als ein Way und in zwei Ways geteilt → dieselbe Empfehlung', () => {
    const sec = abschnitt()
    const einWay = vorschlagMitAbdeckung(sec, [segH(sec, 10, 0, 100, 7), segH(sec, 11, 100, 400, 11)].map(ein), 7)
    const zweiWays = vorschlagMitAbdeckung(sec, [segH(sec, 10, 0, 100, 7), segH(sec, 11, 100, 250, 11), segH(sec, 12, 250, 400, 11)].map(ein), 7)
    expect(zweiWays.v.text).toBe(einWay.v.text)
    expect(zweiWays.abdeckung.get(zweiWays.v.text)?.laengePasst).toBe(einWay.abdeckung.get(einWay.v.text)?.laengePasst)
    expect(zweiWays.v.vermerk).toContain('passt in 2 von 3 Segmenten (300 von 400 m)')
  })
  it('Rangfolge: volle Abdeckung, dann abgedeckte Länge (nicht die Zahl der Segmente), dann die Reihenfolge', () => {
    const k = (text: string, nicht: number, laenge: number) => ({ text, a: { nicht: Array(nicht).fill(0), laengePasst: laenge } })
    // A passt in 1 von 2 Segmenten (300 m), B in 2 von 3 (200 m): A
    expect(besteAbdeckung([k('A', 1, 300), k('B', 1, 200)])?.text).toBe('A')
    expect(besteAbdeckung([k('B', 1, 200), k('A', 1, 300)])?.text).toBe('A')
    expect(besteAbdeckung([k('A', 1, 300), k('V', 0, 400), k('W', 0, 400)])?.text).toBe('V')
    expect(besteAbdeckung([k('A', 1, 300), k('B', 2, 300)])?.text).toBe('A')   // Gleichstand: die erste
    expect(besteAbdeckung([])).toBeUndefined()
  })
  it('Laubeggstrasse (Befund I): die verfügbare Fahrbahn des Musters ist der Median ohne Schutzinsel, nicht die Fahrbahn an der Insel', () => {
    const sec = { ...abschnitt(), fahrbahnbreite: 9.8, mittelinsel: { breite: 2.1, laenge: 7, fahrbahn: 10.1, anzahl: 1 } }
    const ohneInsel = segH(sec, 1496518682, 0, 80, 9.8)
    const z = zeile(cand(1496518681, 80, 230))
    const mitInsel: SegmentHeute = { z, avGeladen: true, heute: heuteJeSegment(sec, z, { fahrbahn: 9.8, trottoir: { a: 2, b: 2 },
      insel: { breite: 2.1, laenge: 7, fahrbahn: 10.1, anzahl: 1 } }, 'bern') }
    const m = musterStart(sec, [ohneInsel, mitInsel], 'bern')
    expect(musterSegment([ohneInsel, mitInsel])?.z.c.id).toBe(1496518681)
    expect([m.fahrbahn, m.teile.some(x => x.art === 'Mittelinsel')]).toEqual([9.8, false])
  })
})

// ── F: Bestand nach der Bestätigung geändert (K3b, Entscheid 14) ──
describe('Bestand nach der Bestätigung geändert', () => {
  const sec0 = (() => { const s = candToSection(cand(1, 0, 754), true)
    return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute' as const, fahrbahnbreite: 11, trottoir: { a: 2, b: 2 } } })()
  const L = [[0, 59], [59, 150], [150, 315]]
  const sh = (s: Section, hand?: SegmentHand): SegmentHeute[] => L.map(([x0, x1], i) => {
    const z = zeile(cand(10 + i, x0, x1, i === 2 && hand ? { hand } : {}))
    return { z, heute: heuteJeSegment(s, z, { fahrbahn: 11, trottoir: { a: 2, b: 2 }, insel: null }, 'bern'), avGeladen: true }
  })
  const nummern = new Map([[10, '1.1'], [11, '1.2'], [12, '1.3']])
  it('Fingerabdruck unabhängig von der Richtung; geändert nur, was abweicht; ohne AV unbekannt', () => {
    const a = sh(sec0)
    const fa = heuteFingerabdruck(a[2].heute, 'rechts')
    expect(heuteFingerabdruck({ a0: { ...a[2].heute.a0, teile: teileUmkehren(a[2].heute.a0.teile) } }, 'links')).toBe(fa)
    const stand = heuteStandVon(a)
    const s = { ...sec0, heuteBestaetigt: true, heuteStand: stand }
    expect(heuteGeaendert(s, a)).toEqual([])
    const q = segmentQuerschnittAus(a[2].heute.a0.teile.map(x => (x.art === 'Fahrspur' ? { ...x, breite: 3.5 } : x)), 'rechts', 11)
    const b = sh(s, { querschnitt: q })
    expect(heuteGeaendert(s, b)).toEqual([12])
    expect(heuteGeaendert({ ...s, heuteBestaetigt: false }, b)).toEqual([])
    expect(heuteGeaendert(s, b.map(x => ({ ...x, avGeladen: false, heute: { ...x.heute, quelle: 'av' as const } })))).toEqual([])
  })
  it('«Planen»: Hinweis über der Planung mit den Segmenten und «Heute stimmt»; die Planung bleibt sichtbar', () => {
    const a = sh(sec0)
    const s: Section = { ...sec0, heuteBestaetigt: true, heuteStand: heuteStandVon(a), aufteilung: musterStart(sec0, a, 'bern') }
    const q = segmentQuerschnittAus(a[2].heute.a0.teile.map(x => (x.art === 'Fahrspur' ? { ...x, breite: 3.5 } : x)), 'rechts', 11)
    const html = renderToStaticMarkup(<AufteilungPlanen section={s} heute={{ note: null } as unknown as AbschnittErgebnis} city="bern" rA={null} rB={null}
      onChange={() => {}} onHeuteBestaetigt={() => {}} onImBestand={() => {}} segmente={sh(s, { querschnitt: q })} segmentNummern={nummern} />)
    expect(html).toContain('Bestand nach der Bestätigung geändert (Segment 1.3).')
    expect(html).toMatch(/vrc-bestand-geaendert[\s\S]*>Heute stimmt<\/button>/)
    expect(html).toContain('Konzept für den Abschnitt')   // die Planung bleibt
    const ohne = renderToStaticMarkup(<AufteilungPlanen section={s} heute={{ note: null } as unknown as AbschnittErgebnis} city="bern" rA={null} rB={null}
      onChange={() => {}} onHeuteBestaetigt={() => {}} segmente={a} segmentNummern={nummern} />)
    expect(ohne).not.toContain('Bestand nach der Bestätigung geändert')
  })
  it('Schritt 1 in «Planen»: nur Skizzen zur Kontrolle, «Im Bestand bearbeiten» und «Heute stimmt», keine Elementliste', () => {
    const a = sh(sec0)
    const s: Section = { ...sec0, aufteilung: musterStart(sec0, a, 'bern') }
    const html = renderToStaticMarkup(<AufteilungPlanen section={s} heute={{ note: null } as unknown as AbschnittErgebnis} city="bern" rA={null} rB={null}
      onChange={() => {}} onHeuteBestaetigt={() => {}} onImBestand={() => {}} segmente={a} segmentNummern={nummern} />)
    expect(html).toContain('Schritt 1 von 2: Querschnitt von heute prüfen')
    expect(html).toContain('Querschnitt von heute je Segment (3, gleicher Massstab, zur Kontrolle)')
    expect(html).toContain('>Im Bestand bearbeiten<')
    expect(html).toContain('Heute stimmt: weiter zur Planung')
    expect(html).not.toMatch(/aria-label="Element 1"/)
    expect(html).not.toContain('Konzept für den Abschnitt')
  })
})

// ── Herkunft der verfügbaren Fahrbahn (seit 14.11.2026, Browserprüfung X8, Greyerzstrasse) ──
// Bis dahin hiess sie nach jeder Elementänderung «von Hand», weil sie der Herkunft des Querschnitts folgte, obwohl sie aus der AV kam
describe('Herkunft der verfügbaren Fahrbahn: eigene Angabe im Querschnitt von Hand', () => {
  const greyerz: Cand = { ...cand(46106674, 0, 180, { bern: BERN }), name: 'Greyerzstrasse' }
  const av: SegmentAv = { fahrbahn: 8.8, trottoir: { a: 2.5, b: 2.5 }, insel: null }
  const z0 = ordneSegmente([greyerz])[0]
  const sec0 = candsToSections([greyerz])[0]
  const mit = (q?: SegmentHand['querschnitt']): SegmentHeute => {
    const z = { ...z0, c: { ...greyerz, ...(q ? { hand: { querschnitt: q } } : {}) } }
    return { z, heute: heuteJeSegment(sec0, z, av, 'bern'), avGeladen: true }
  }
  const x0 = mit()
  const breiter = (x: SegmentHeute) => x.heute.a0.teile.map(t => (t.art === 'Fahrspur' ? { ...t, breite: t.breite + 0.1 } : t))
  it('nur Elemente geändert: verfügbar bleibt die der AV, Text «AV»', () => {
    expect([fahrbahnQuelleVon(x0), fahrbahnHerkunftText(x0)]).toEqual(['av', 'AV'])
    const q = segmentQuerschnittAus(breiter(x0), z0.aWay, x0.heute.a0.fahrbahn, fahrbahnQuelleVon(x0))
    const x1 = mit(q)
    expect([q.fahrbahn, q.fahrbahnQuelle, x1.heute.quelle, fahrbahnHerkunftText(x1)]).toEqual([8.8, 'av', 'hand', 'AV'])
  })
  it('Feld bzw. «Fahrbahn = x m setzen»: von Hand; Messung Bord–Bord: gemessen; die nächste Elementänderung behält sie', () => {
    const qh = segmentQuerschnittAus(x0.heute.a0.teile, z0.aWay, 8, 'hand')
    expect(fahrbahnHerkunftText(mit(qh))).toBe('von Hand')
    const qm = segmentQuerschnittAus(x0.heute.a0.teile, z0.aWay, 8.05, 'gemessen')
    const xm = mit(qm)
    expect(fahrbahnHerkunftText(xm)).toBe('gemessen')
    const q2 = segmentQuerschnittAus(breiter(xm), z0.aWay, xm.heute.a0.fahrbahn, fahrbahnQuelleVon(xm))
    expect([q2.fahrbahn, fahrbahnHerkunftText(mit(q2))]).toEqual([8.05, 'gemessen'])
  })
  it('älterer Querschnitt von Hand ohne Angabe: von Hand', () => {
    const q = segmentQuerschnittAus(x0.heute.a0.teile, z0.aWay, 8)
    expect(q.fahrbahnQuelle).toBeUndefined()
    expect(fahrbahnHerkunftText(mit(q))).toBe('von Hand')
  })
  it('Fall-Datei: die Angabe bleibt beim Speichern und Laden; ein unbekannter Wert wird abgewiesen', () => {
    const q = segmentQuerschnittAus(breiter(x0), z0.aWay, 8.8, 'av')
    const cands = [{ ...greyerz, hand: { querschnitt: q } }]
    const text = fallText({ standard: 'bern', gebiet: 'bern', strasse: 'Greyerzstrasse', sections: candsToSections(cands), cands, quellen: [] })
    expect(fallLesen(text).cands[0].hand?.querschnitt?.fahrbahnQuelle).toBe('av')
    const falsch = text.replace(/"fahrbahnQuelle":\s*"av"/, '"fahrbahnQuelle": "xyz"')
    expect(falsch).not.toBe(text)
    expect(() => fallLesen(falsch)).toThrow()
  })
})

// Codeprüfung 16.11.2026 (VC17–VC19)
describe('Querschnitt von Hand: Breite an Haltestelle und Gegenverkehr, Spuren ohne Richtung', () => {
  const ctx = { stadt: 'bern' as const, routentyp: 'Velohauptroute' as const }
  const t = (art: Teil['art'], breite: number, extra: Partial<Teil> = {}): Teil => ({ art, breite, ...extra })
  it('VC17: Breite einer Seite mit Haltestellenelement gilt', () => {
    const q = { aWay: 'rechts' as const, fahrbahn: 9, seitenraum: 7.1,
      teile: [t('Trottoir', 2), t('Velostreifen', 1.5), t('Fahrspur', 3, { richtung: 'B' }), t('Fahrspur', 3, { richtung: 'A' }), t('Velostreifen', 1.5), t('Haltestelle', 3.1), t('Trottoir', 2)] }
    const h = handSetzen({ querschnitt: q }, { breite: { rechts: 1.8 } }, ctx)
    expect(handWirksam(h).hand?.breite?.rechts).toBe(1.8)
    expect(handWirksam(h).hand?.ist?.rechts).toBeUndefined()
  })
  it('VC18: Velogegenverkehr mit dem Streifen an der Gegenseite behält die Breite', () => {
    const q = { aWay: 'rechts' as const, fahrbahn: 5, seitenraum: 4, teile: [t('Trottoir', 2), t('Velostreifen', 1.5, { richtung: 'B' }), t('Fahrspur', 3.5), t('Trottoir', 2)] }
    const ist = { rechts: 'Einbahn Velogegenverkehr mit Markierung' as const }
    const h = handSetzen({ ist, querschnitt: q }, { breite: { rechts: 1.6 } }, { ...ctx, einbahn: true })
    expect(h?.breite).toEqual({ rechts: 1.6 })
    expect(handWirksam(h, undefined, true).hand?.breite?.rechts).toBe(1.6)
    expect(handWirksam({ ist, querschnitt: q }, undefined, true).hand?.breite?.rechts).toBe(1.5)
  })
  it('VC19: mehr Spuren einer Richtung ändern die Gegenrichtung nicht', () => {
    const q = { aWay: 'rechts' as const, fahrbahn: 6, seitenraum: 4, teile: [t('Trottoir', 2), t('Fahrspur', 3), t('Fahrspur', 3), t('Trottoir', 2)] }
    const h = handSetzen({ querschnitt: q }, { spuren: { rueck: ['keine', 'keine'] } }, ctx)
    expect(werteAusQuerschnitt(h!.querschnitt!).spuren).toEqual({ vor: ['keine'], rueck: ['keine', 'keine'] })
    const park = { ...q, teile: [t('Trottoir', 2), t('Parkierung', 2), t('Sicherheitsstreifen', 0.8), t('Velostreifen', 1.5), t('Fahrspur', 3), t('Fahrspur', 3), t('Trottoir', 2)] }
    expect(werteAusQuerschnitt(park).spuren).toEqual({ vor: ['keine'], rueck: ['keine'] })
  })
})

// Codeprüfung 16.11.2026 (VC24, VC25, VC27)
describe('Querschnitt von Hand: Velostrasse, Herkunft gemessen, Trottoir der AV bei gedrehtem Querschnitt', () => {
  const ctx = { stadt: 'bern' as const, routentyp: 'Velohauptroute' as const }
  const t = (art: Teil['art'], breite: number, extra: Partial<Teil> = {}): Teil => ({ art, breite, ...extra })
  it('VC24: aus der Velostrasse wird eine Fahrbahn gleicher Breite, das Veloelement kommt dazu', () => {
    const q = { aWay: 'rechts' as const, fahrbahn: 7, seitenraum: 4, teile: [t('Trottoir', 2), t('Parkierung', 2), t('Velostrasse', 5), t('Trottoir', 2)] }
    const misch = handSetzen({ querschnitt: q }, { ist: { rechts: 'Mischverkehr' } }, ctx)!
    expect(misch.querschnitt!.teile.filter(x => x.art === 'Fahrspur').reduce((m, x) => m + x.breite, 0)).toBe(5)
    const rs = handSetzen({ querschnitt: q }, { ist: { rechts: 'Radstreifen' } }, ctx)!
    expect(rs.querschnitt!.teile.map(x => x.art)).toEqual(['Trottoir', 'Parkierung', 'Fahrspur', 'Fahrspur', 'Velostreifen', 'Trottoir'])
  })
  it('VC25: eine getippte Breite nimmt das Merkmal «gemessen» der Seite weg', () => {
    const h1 = handSetzen(undefined, { breite: { rechts: 1.47 }, breiteGemessen: { rechts: true } }, ctx)
    const h2 = handSetzen(h1, { breite: { rechts: 1.8 } }, ctx)
    expect(h2?.breiteGemessen).toBeUndefined()
  })
  it('VC27: «leer = zurück zur AV» nimmt die AV der Way-Seite, auch wenn der Querschnitt mit der anderen Seite A aufgenommen ist', () => {
    const q = { aWay: 'links' as const, fahrbahn: 7, seitenraum: 5, teile: [t('Trottoir', 3), t('Fahrspur', 3.5, { richtung: 'B' }), t('Fahrspur', 3.5, { richtung: 'A' }), t('Trottoir', 2)] }
    // heute ist Way-Seite rechts Seite A: AV a = rechts 2,20, b = links 3,30
    const h = handSetzen({ querschnitt: q, trottoir: { rechts: 3 } }, { trottoir: { rechts: undefined } }, { ...ctx, aWay: 'rechts', av: { trottoir: { a: 2.2, b: 3.3 } } })
    expect(handWirksam(h).hand?.trottoir?.rechts).toBe(2.2)
  })
})
