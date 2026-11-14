// Haltestellenmarkierung gemessen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5, Entscheid 8, Etappe X6): zwei Punkte im Luftbild,
// gefangen an der AV-Bordkante oder frei; Zuordnung zu OSM/BAV bis 30 m, sonst «Haltestelle (gemessen)»; Lage und Länge vor BAV,
// Plattform und Annahme in allen drei Plänen; Typ und «ohne» vom Segment an der Mitte; Neubildung; Fall-Datei. Ohne Browser.
import { describe, it, expect, vi } from 'vitest'
// HaltMessungListe zieht über ui.tsx VeloMap.tsx (Leaflet) nach; gebraucht werden nur die Farben
vi.mock('./VeloMap', () => ({ AV_FARBEN: {}, PARK_FARBE: '#000', PARKVERBOT_FARBE: '#000', ZWEIRAD_FARBE: '#000' }))
vi.mock('./Info', () => ({ default: () => null, infoText: (t: unknown) => t }))
import { renderToStaticMarkup } from 'react-dom/server'
import { achsenInRichtungA, haltMessungAus, haltMessungenAuswerten, haltMessungLage, haltMessungenVerteilen, haltPunktFangen, ohneKanteText, osmMitMessungen,
  HALT_GEMESSEN_NAME, HALT_MESSUNG_ZUORDNUNG_M, type HaltestelleGemessen, type HaltSegment } from './haltestelleGemessen'
import { haltestelleImPlan, haltText, PlanSvg, type PlanDaten, type PlanHaltestelle, type PlanSegment } from './Bestandsplan'
import { abwicklung } from './bestand'
import type { HaltBestand, KanteBav } from './bestandOsm'
import type { Kante } from './breitenmessung'
import { abschnitteNeuBilden } from './neubildung'
import { fallLesen, fallText } from './fallDatei'
import { candsToSections, defaultSection, ordneSegmente, type Section } from './strecke'
import { haltSegmente, heuteJeSegment, planDatenVon, type SegmentHeute } from './segmentplanung'
import { HaltMessungListe } from './HaltMessungListe'
import { SegmentTabelle } from './SegmentTabelle'
import { zuLv95, type P } from './lv95'
import type { Cand } from './VeloMap'

// ── Gerade Achse 150 m von West nach Ost, Bordkanten ±5 m; Segment 1.1 von 0 bis 60, 1.2 von 60 bis 150 ──
const ab = abwicklung([[[2600000, 1200000], [2600150, 1200000]]])
const pkt = (s: number, q: number): P => ab.punkt(s, q)
const kanten: Kante[] = [{ a: pkt(0, 5), b: pkt(150, 5) }, { a: pkt(0, -5), b: pkt(150, -5) }]
const hs = (a: string, b = 'keine', ohneA = false, ohneB = false): PlanHaltestelle =>
  ({ a: { typ: (ohneA ? 'keine' : a) as never, ohne: ohneA }, b: { typ: (ohneB ? 'keine' : b) as never, ohne: ohneB }, vorhanden: true })
const seg1: PlanSegment = { id: 1, wayId: 91560374, name: 'Kirchenfeldstrasse', s0: 0, s1: 60, nr: '1.1', haltestelle: hs('Kaphaltestelle') }
const seg2: PlanSegment = { id: 2, wayId: 307351477, name: 'Kirchenfeldstrasse', s0: 60, s1: 150, nr: '1.2', haltestelle: hs('Busbucht') }
const raender = Array.from({ length: 151 }, (_, s) => ({ s, links: -5, rechts: 5 }))
const daten = (haltestellen: HaltBestand[], segmente: PlanSegment[] = [seg1, seg2]): PlanDaten =>
  ({ ab, flaechen: [], park: [], raender, segmente, osm: { fgs: [], knoten: [], lsa: [], haltestellen }, hsTyp: { a: 'keine', b: 'keine' } })
// Messung von s0 bis s1 auf der Seite mit Querabstand q (Klick 0,3 m neben der Kante, gefangen bei Radius 3 m)
const messung = (s0: number, s1: number, q = 5.3, ks: Kante[] = kanten): HaltestelleGemessen =>
  haltMessungAus(haltPunktFangen(pkt(s0, q), ks, 3), haltPunktFangen(pkt(s1, q), ks, 3), `m${s0}`)
const kante = (s: number, q: number): KanteBav => ({ id: 'bav:k:1', sloid: 'ch:1:sloid:7:1', name: 'Bern, Aegertenstrasse', bezeichnung: 'B', s, q, p: pkt(s, q) })
const osmHalt = (x: Partial<HaltBestand>): HaltBestand => ({ id: 7, s: 60, q: 4, p: pkt(60, 4), name: 'Aegertenstrasse', tram: false, ...x })
const zickzacks = (html: string) => [...html.matchAll(/class="plan-zickzack" d="([^"]+)"/g)].map(m => m[1].split(/ (?=[ML])/))
// x im Plan (k 10, abgewickelt): Station 0 rechts, x = 40 + (150 − s)·10
const xVon = (s: number) => (40 + (150 - s) * 10).toFixed(1)

describe('Zwei Punkte → Haltestelle mit gemessener Lage und Länge', () => {
  it('Punkte an der AV-Kante gefangen; Seite A, Station 40–58,4, Länge 18,40 m; ohne OSM «Haltestelle (gemessen)», «Lage gemessen»', () => {
    const m = messung(40, 58.4)
    expect([m.aKante, m.bKante]).toEqual([true, true])
    expect(m.a).toEqual(pkt(40, 5))   // auf die Bordkante (q 5) gefangen
    expect(haltMessungLage(m, ab)).toMatchObject({ s0: 40, s1: 58.4, s: 49.2, q: 5, seite: 'a', laenge: 18.4 })
    const r = haltMessungenAuswerten([m], ab, [], [seg1, seg2])
    expect(r.haltestellen).toHaveLength(1)
    const h = r.haltestellen[0]
    expect([h.name, h.nurGemessen, h.s, h.gemessen?.id]).toEqual([HALT_GEMESSEN_NAME, true, 49.2, m.id])
    const hp = haltestelleImPlan(h, seg1)
    expect([hp.seite, hp.s0, hp.s1, hp.laenge, hp.laengeQuelle, hp.laengeAngenommen, hp.lage, hp.typ]).toEqual(['a', 40, 58.4, 18.4, 'gemessen', false, 'gemessen', 'Kaphaltestelle'])
    expect(haltText(h, hp)).toBe('Haltestelle (gemessen) · Seite A · Kaphaltestelle · Lage gemessen')
    const html = renderToStaticMarkup(<PlanSvg d={daten(r.haltestellen)} k={10} />)
    expect(html).toContain('Haltestelle (gemessen) · Seite A · Kaphaltestelle · Lage gemessen')
    expect(html).toContain('Feldlänge 18,4 m (Markierung gemessen) · Anfang und Ende gemessen (Haltestellenmarkierung im Luftbild)')
    // Zickzacklinie folgt der gemessenen Länge: von s 40 bis s 58,4 am Bord A (6 Diagonalen erst über 20 m: hier 4, also 7 Punkte)
    const z = zickzacks(html)[0]
    expect(z).toHaveLength(7)
    expect(z[0]).toBe(`M${xVon(40)} 234.0`)
    expect(z[6]).toBe(`L${xVon(58.4)} 234.0`)
    // Längsmass mit der gemessenen Länge
    expect(html).toContain('Haltestelle 18,40')
  })
  it('die Messung geht BAV-Kante, OSM-Plattform und Länge von Hand vor', () => {
    const h = osmHalt({ s: 65, q: 4.5, kante: kante(70, 4.5), plattform: { id: 9, s0: 60, s1: 80, q: 5 } })
    const ohne = haltestelleImPlan(h, seg2)
    expect([ohne.lage, ohne.s0, ohne.s1]).toEqual(['bav', 50, 70])   // ohne Messung: vorderes Ende an der BAV-Kante, Länge der Plattform
    const r = haltMessungenAuswerten([messung(45, 63)], ab, [h], [seg1, { ...seg2, haltestelle: { ...hs('Busbucht'), laengeHand: { a: 30 } } }])
    const hp = haltestelleImPlan(r.haltestellen[0], { ...seg1, haltestelle: { ...hs('Kaphaltestelle'), laengeHand: { a: 30 } } })
    expect([hp.lage, hp.s0, hp.s1, hp.laenge, hp.laengeQuelle]).toEqual(['gemessen', 45, 63, 18, 'gemessen'])
  })
})

describe('Mehrere Markierungen, Segmentgrenze, Zuordnung', () => {
  it('zwei Markierungen auf Seite A: zwei Haltestellen, zwei Zickzacklinien', () => {
    const r = haltMessungenAuswerten([messung(10, 28), messung(100, 118)], ab, [], [seg1, seg2])
    expect(r.haltestellen.map(h => [h.name, h.gemessen?.s0, h.gemessen?.s1])).toEqual([[HALT_GEMESSEN_NAME, 10, 28], [HALT_GEMESSEN_NAME, 100, 118]])
    expect(new Set(r.haltestellen.map(h => h.id)).size).toBe(2)
    const html = renderToStaticMarkup(<PlanSvg d={daten(r.haltestellen)} k={10} />)
    expect(zickzacks(html)).toHaveLength(2)
    expect(html).toContain('Haltestelle (gemessen) · Seite A · Kaphaltestelle · Lage gemessen')
    expect(html).toContain('Haltestelle (gemessen) · Seite A · Busbucht · Lage gemessen')
  })
  it('Markierung über die Segmentgrenze: Typ vom Segment an ihrer Mitte', () => {
    const r = haltMessungenAuswerten([messung(50, 75), messung(45, 66)], ab, [], [seg1, seg2])
    expect(r.messungen.map(x => [x.s, x.segment?.nr])).toEqual([[62.5, '1.2'], [55.5, '1.1']])
    const typ = (s: number) => { const h = r.haltestellen.find(x => x.s === s)!; return haltestelleImPlan(h, [seg1, seg2].find(g => s >= g.s0 && s <= g.s1)).typ }
    expect([typ(62.5), typ(55.5)]).toEqual(['Busbucht', 'Kaphaltestelle'])
    // im Plan: die Messung 50–75 steht als ein Feld über die Grenze
    const html = renderToStaticMarkup(<PlanSvg d={daten(r.haltestellen)} k={10} />)
    expect(zickzacks(html).map(z => [z[0].split(' ')[0], z[z.length - 1].split(' ')[0]])).toContainEqual([`M${xVon(50)}`, `L${xVon(75)}`])
  })
  it('ohne OSM-Objekt in der Nähe (andere Seite, zu weit): eigene «Haltestelle (gemessen)», die OSM-Haltestellen bleiben', () => {
    const andereSeite = osmHalt({ id: 1, s: 50, q: -4, p: pkt(50, -4) })
    const zuWeit = osmHalt({ id: 2, s: 58.4 + HALT_MESSUNG_ZUORDNUNG_M + 1, q: 4 })
    const r = haltMessungenAuswerten([messung(40, 58.4)], ab, [andereSeite, zuWeit], [seg1, seg2])
    expect(r.messungen[0].halt).toBeNull()
    expect(r.haltestellen.map(h => [h.id, h.name, !!h.gemessen])).toEqual([[-100000, HALT_GEMESSEN_NAME, true], [1, 'Aegertenstrasse', false], [2, 'Aegertenstrasse', false]])
  })
  it('OSM- bzw. BAV-Haltestelle derselben Seite bis 30 m: die Messung gehört zu ihr (Name, Kante); offene Seite passt zu jeder', () => {
    const h = osmHalt({ s: 70, q: 4.5, kante: kante(75, 4.5) })
    const r = haltMessungenAuswerten([messung(45, 63)], ab, [h], [seg1, seg2])
    expect(r.haltestellen).toHaveLength(1)
    const x = r.haltestellen[0]
    expect([x.id, x.name, x.s, x.kante?.sloid, x.nurGemessen]).toEqual([7, 'Aegertenstrasse', 54, 'ch:1:sloid:7:1', undefined])
    expect(r.messungen[0].halt?.id).toBe(7)
    expect(haltText(x, haltestelleImPlan(x, seg1))).toBe('Bus Aegertenstrasse, Kante B · Seite A · Kaphaltestelle · Lage gemessen')
    // Haltestelle nur aus dem BAV
    const bav: HaltBestand = { id: -1, s: 75, q: 4.5, p: pkt(75, 4.5), name: 'Aegertenstrasse', tram: false, kante: kante(75, 4.5), nurBav: true }
    const rb = haltMessungenAuswerten([messung(45, 63)], ab, [bav], [seg1, seg2])
    expect(haltText(rb.haltestellen[0], haltestelleImPlan(rb.haltestellen[0], seg1))).toBe('ÖV Aegertenstrasse, Kante B · Seite A · Kaphaltestelle · Lage gemessen')
    // Halteposition auf der Achse (Seite offen): zugeordnet, die Seite kommt aus der Messung
    const ro = haltMessungenAuswerten([messung(45, 63, -5.3)], ab, [osmHalt({ s: 54, q: 0.3, seiteOffen: true })], [seg1, seg2])
    expect([ro.haltestellen[0].seiteOffen, ro.haltestellen[0].gemessen?.seite, haltestelleImPlan(ro.haltestellen[0], seg1).seite]).toEqual([undefined, 'b', 'b'])
    // zwei Messungen bei derselben Haltestelle: die nähere gehört zu ihr, die andere wird eine eigene
    const r2 = haltMessungenAuswerten([messung(30, 45), messung(55, 70)], ab, [osmHalt({ s: 60, q: 4 })], [seg1, seg2])
    expect(r2.messungen.map(m => m.halt?.id ?? null)).toEqual([null, 7])
    expect(r2.haltestellen.map(h => h.name)).toEqual([HALT_GEMESSEN_NAME, 'Aegertenstrasse'])
  })
})

describe('Ohne AV-Kante und «ohne Haltestelle»', () => {
  it('Fangen schlägt fehl (zu weit von der Kante, keine AV): Punkt am Klick, aKante false, Vermerk «ohne AV-Kante»', () => {
    const frei = haltPunktFangen(pkt(40, 1), kanten, 3)
    expect(frei).toEqual({ p: pkt(40, 1), kante: false })
    const m = haltMessungAus(frei, haltPunktFangen(pkt(58, 5.4), kanten, 3), 'x')
    expect([m.aKante, m.bKante, ohneKanteText(m)]).toEqual([false, true, 'Anfang ohne AV-Kante'])
    // ohne AV-Daten (Stadt ohne avKanton): kein Fangen
    const ohneAv = haltMessungAus(haltPunktFangen(pkt(40, 5.3), [], 3), haltPunktFangen(pkt(58, 5.3), [], 3), 'y')
    expect([ohneAv.aKante, ohneAv.bKante, ohneKanteText(ohneAv), ohneAv.a]).toEqual([false, false, 'ohne AV-Kante', pkt(40, 5.3)])
    const r = haltMessungenAuswerten([m, { ...ohneAv, a: pkt(100, 5.3), b: pkt(118, 5.3) }], ab, [], [seg1, seg2])
    const html = renderToStaticMarkup(<PlanSvg d={daten(r.haltestellen)} k={10} />)
    expect(html).toContain('Kaphaltestelle · Lage gemessen, ein Punkt ohne AV-Kante')
    expect(html).toContain('Busbucht · Lage gemessen, ohne AV-Kante')
  })
  it('Segment an der Mitte sagt «ohne» auf dieser Seite: nicht im Plan, Hinweis in der Liste; eine OSM-Haltestelle bleibt wie ohne Messung', () => {
    const segOhne: PlanSegment = { ...seg2, haltestelle: hs('keine', 'Busbucht', true) }
    const h = osmHalt({ s: 80, q: 4 })
    const r = haltMessungenAuswerten([messung(70, 88)], ab, [h], [seg1, segOhne])
    expect([r.messungen[0].ohne, r.messungen[0].halt]).toEqual([true, null])
    expect(r.haltestellen).toEqual([h])
    const html = renderToStaticMarkup(<PlanSvg d={daten(r.haltestellen, [seg1, segOhne])} k={10} />)
    expect(html).not.toContain('Lage gemessen')
    const sec: Section = { ...defaultSection(), haltestellenGemessen: [messung(70, 88)] }
    const liste = renderToStaticMarkup(<HaltMessungListe section={sec} ab={ab} segmente={[seg1, segOhne]} haltestellen={[h]} onLoeschen={() => {}} onMessen={() => {}} />)
    expect(liste).toContain('Segment 1.2 sagt auf Seite A «ohne Haltestelle»: die Messung zählt nicht gegen diese Angabe')
    expect(liste).toContain('nicht im Plan')
    // Seite B einer Einbahn gilt in planHaltestelle als «ohne», ist aber keine Angabe des Nutzers: die Messung gilt
    const ein: HaltSegment = { ...seg2, einbahn: true, haltestelle: { a: { typ: 'Busbucht', ohne: false }, b: { typ: 'keine', ohne: true }, vorhanden: true } }
    expect(haltMessungenAuswerten([messung(70, 88, -5.3)], ab, [], [seg1, ein]).messungen[0].ohne).toBe(false)
  })
})

// ── Strasse aus zwei Segmenten (wie Kirchenfeldstrasse an der Haltestelle Aegertenstrasse, ways 91560374/307351477) ──
const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
const pt = (xM: number) => ({ lat: 47, lon: 7.4 + xM * M_LON })
const BERN = { speed: 30, dtv: 3000, dtvGeprueft: true, routentyp: 'Velohauptroute' as const }
const strasse: Cand[] = [
  { id: 91560374, wayId: 91560374, ist: 'Mischverkehr', len: 80, name: 'Kirchenfeldstrasse', geom: [pt(0), pt(80)], selected: true, bern: BERN,
    hand: { haltestellentyp: { rechts: 'Kaphaltestelle', links: 'Kaphaltestelle' } } },
  { id: 307351477, wayId: 307351477, ist: 'Mischverkehr', len: 120, name: 'Kirchenfeldstrasse', geom: [pt(80), pt(200)], selected: true, bern: BERN,
    hand: { haltestellentyp: { rechts: 'Busbucht', links: 'Busbucht' } } },
]

describe('Wirkung in allen drei Plänen, Liste und Segmenttabelle', () => {
  const sec0 = candsToSections(strasse, 'bern')
  const zeilen = ordneSegmente(strasse)
  const nummern = new Map([[91560374, '1.1'], [307351477, '1.2']])
  const abS = abwicklung(achsenInRichtungA(sec0[0], strasse))
  const rand = Array.from({ length: 201 }, (_, s) => ({ s, links: -5, rechts: 5 }))
  const ohneMessung = planDatenVon(sec0[0], { ab: abS, flaechen: [], park: [], raender: rand, osm: { fgs: [], knoten: [], lsa: [], haltestellen: [] } }, zeilen, undefined, nummern, 'bern')
  const g1 = ohneMessung.segmente.find(s => s.wayId === 91560374)!
  const s0 = g1.s0 + 20, s1 = g1.s0 + 38
  const m = haltMessungAus({ p: abS.punkt(s0, 5), kante: true }, { p: abS.punkt(s1, 5), kante: false }, 'hm1')
  const halt = osmHalt({ s: s0 + 12, q: 4, p: abS.punkt(s0 + 12, 4) })
  const sec: Section = { ...sec0[0], haltestellenGemessen: [m] }
  const bestand = { ab: abS, flaechen: [], park: [], raender: rand, osm: { fgs: [], knoten: [], lsa: [], haltestellen: [halt] } }
  it('ein Abschnitt aus beiden Segmenten', () => {
    expect(sec0).toHaveLength(1)
    expect([g1.s1 - g1.s0 > 70, s1 < g1.s1]).toEqual([true, true])
  })
  it.each(['bestand', 'planung', 'aenderung'] as const)('Plan «%s»: Haltestelle Aegertenstrasse mit gemessener Lage, Typ vom Segment 1.1', modus => {
    const d = planDatenVon(sec, bestand, zeilen, undefined, nummern, 'bern', modus)
    const h = d.osm!.haltestellen.find(x => x.gemessen)!
    expect([h.name, h.gemessen!.s0, h.gemessen!.s1, h.gemessen!.seite]).toEqual(['Aegertenstrasse', Math.round(s0 * 100) / 100, Math.round(s1 * 100) / 100, 'a'])
    const html = renderToStaticMarkup(<PlanSvg d={d} k={5} />)
    expect(html).toContain('Bus Aegertenstrasse · Seite A · Kaphaltestelle · Lage gemessen, ein Punkt ohne AV-Kante')
    // geladener Bestand unverändert (die Messung wirkt nur in den Plandaten)
    expect(bestand.osm.haltestellen[0].gemessen).toBeUndefined()
  })
  it('osmMitMessungen: ohne Messung derselbe Bestand, null bleibt null', () => {
    expect(osmMitMessungen(bestand.osm, undefined, abS, [])).toBe(bestand.osm)
    expect(osmMitMessungen(null, [m], abS, [])).toBeNull()
  })
  it('Liste im Reiter «Bestand»: Seite, Stationen, Länge mit zwei Dezimalen, Haltestelle, Vermerk, «neu messen», «löschen», Messknopf', () => {
    const sh: SegmentHeute[] = zeilen.map(z => ({ z, heute: heuteJeSegment(sec, z, undefined, 'bern') }))
    const html = renderToStaticMarkup(<HaltMessungListe section={sec} ab={abS} segmente={haltSegmente(sh, abS, nummern)} haltestellen={[halt]}
                                                         onLoeschen={() => {}} onMessen={() => {}} />)
    const nd = (v: number, n: number) => v.toFixed(n).replace('.', ',')
    expect(html).toContain(`<b>Seite A</b> · Station ${nd(s0, 1)}–${nd(s1, 1)} m · Länge 18,00 m · Bus Aegertenstrasse · Segment 1.1`)
    expect(html).toContain('Ende ohne AV-Kante')
    expect(html).toContain('>neu messen</button>')
    expect(html).toContain('>löschen</button>')
    expect(html).toContain('📏 Haltestellenmarkierung messen')
    // ohne geladenen Bestand: Zuordnung offen statt «Haltestelle (gemessen)»
    expect(renderToStaticMarkup(<HaltMessungListe section={sec} ab={abS} segmente={[]} haltestellen={null} onLoeschen={() => {}} />))
      .toContain('Zuordnung folgt mit dem Bestand')
  })
  it('Segmenttabelle: 📏 in den Zeilen «Haltestelle A/B»', () => {
    const html = renderToStaticMarkup(<SegmentTabelle zeilen={zeilen} abschnitte={sec0} city="bern" onHand={() => {}} onHover={() => {}} onHaltMessen={() => {}} />)
    expect(html).toContain('aria-label="Haltestellenmarkierung Seite A messen, way 91560374"')
    expect(html).toContain('aria-label="Haltestellenmarkierung Seite B messen, way 307351477"')
    expect(renderToStaticMarkup(<SegmentTabelle zeilen={zeilen} abschnitte={sec0} city="bern" onHand={() => {}} onHover={() => {}} />)).not.toContain('aria-label="Haltestellenmarkierung')
  })
  it('Segmenttabelle: nach der Messung steht ihre Länge im Feld neben 📏 (Herkunft «gem»), statt des leeren Felds der Länge von Hand', () => {
    // Nutzerbefund 14.11.2026: zwei Punkte gesetzt, der Wert erschien nicht im Feld; die Messung stand nur in der Liste im Reiter «Bestand»
    const mitHalt = zeilen.map((z, i) => (i === 0 ? { ...z, c: { ...z.c, hand: { ...(z.c.hand ?? {}), haltestelle: true } } } : z))
    const ohne = renderToStaticMarkup(<SegmentTabelle zeilen={mitHalt} abschnitte={sec0} city="bern" onHand={() => {}} onHover={() => {}} onHaltMessen={() => {}} />)
    const w = mitHalt[0].c.wayId
    expect(ohne).toContain(`aria-label="Länge [m] Haltestelle Seite A, way ${w}"`)
    const gem = new Map([[mitHalt[0].c.id, { A: [23.91] }]])
    const html = renderToStaticMarkup(<SegmentTabelle zeilen={mitHalt} abschnitte={sec0} city="bern" onHand={() => {}} onHover={() => {}} onHaltMessen={() => {}} haltGemessen={gem} />)
    expect(html).toContain(`aria-label="Länge [m] Haltestelle Seite A gemessen, way ${w}"`)
    expect(html).toMatch(/23,91<span[^>]*>gem<\/span>/)
    expect(html).not.toContain(`aria-label="Länge [m] Haltestelle Seite A, way ${w}"`)
  })
})

// ── Neubildung: Messungen gehen an den Abschnitt, dessen Achse ihre Mitte trägt (Fixture wie neubildung.test.ts) ──
describe('Neubildung behält die Messungen', () => {
  const lonW = (xM: number) => ({ lat: 47, lon: 7.4 - xM * M_LON })
  const cand = (id: number, x0: number, x1: number, speed: number): Cand =>
    ({ id, wayId: id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [lonW(x0), lonW(x1)], selected: true, bern: { dtv: 3000, speed, dtvGeprueft: true } })
  const fuenf = (speeds = [50, 30, 30, 30, 30]): Cand[] => [cand(1, 0, 59, speeds[0]), cand(2, 59, 150, speeds[1]), cand(3, 150, 315, speeds[2]),
    cand(4, 315, 520, speeds[3]), cand(5, 520, 754, speeds[4])]
  // Markierung von x0 bis x1, 6 m neben der Achse
  const bei = (x0: number, x1: number, id: string): HaltestelleGemessen => {
    const a = zuLv95(lonW(x0).lat, lonW(x0).lon), b = zuLv95(lonW(x1).lat, lonW(x1).lon)
    return { id, a: [a[0], a[1] + 6], b: [b[0], b[1] + 6], aKante: true, bKante: false }
  }
  it('anderes Tempo: aus zwei Abschnitten wird einer, beide Messungen bleiben (auch die des aufgehenden Abschnitts)', () => {
    const cands = fuenf()
    const alt = candsToSections(cands, 'bern')
    expect(alt).toHaveLength(2)
    alt[0] = { ...alt[0], haltestellenGemessen: [bei(20, 38, 'h1')] }
    alt[1] = { ...alt[1], haltestellenGemessen: [bei(200, 218, 'h2')] }
    cands[0] = { ...cands[0], hand: { speed: 30 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections).toHaveLength(1)
    expect(r.sections[0].haltestellenGemessen?.map(x => x.id).sort()).toEqual(['h1', 'h2'])
    expect(r.verloren).toEqual([])
  })
  it('Abschnitt zerfällt: jede Messung geht an den Teil, der ihre Mitte trägt; eine über die Grenze an den ihrer Mitte', () => {
    const cands = fuenf([30, 30, 30, 30, 30])
    const alt = candsToSections(cands, 'bern')
    expect(alt).toHaveLength(1)
    alt[0] = { ...alt[0], haltestellenGemessen: [bei(80, 98, 'vorn'), bei(600, 618, 'hinten'), bei(505, 530, 'grenze')] }
    cands[4] = { ...cands[4], hand: { speed: 50 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections).toHaveLength(2)
    const wo = (id: string) => r.sections.findIndex(s => s.haltestellenGemessen?.some(x => x.id === id))
    const mitSeg5 = r.sections.findIndex(s => s.candIds?.includes(5))
    expect([wo('vorn') !== mitSeg5, wo('hinten'), wo('grenze') !== mitSeg5]).toEqual([true, mitSeg5, true])   // Mitte 517,5 liegt im Segment 4
    expect(r.verloren).toEqual([])
  })
  it('trägt keine Achse die Mitte mehr, wird die Messung gemeldet (nicht still verworfen)', () => {
    const cands = fuenf([30, 30, 30, 30, 30])
    const alt = candsToSections(cands, 'bern')
    alt[0] = { ...alt[0], haltestellenGemessen: [bei(80, 98, 'da'), bei(1500, 1518, 'weg')] }
    cands[4] = { ...cands[4], hand: { speed: 50 } }
    const r = abschnitteNeuBilden(alt, cands, 'bern')
    expect(r.sections.flatMap(s => s.haltestellenGemessen ?? []).map(x => x.id)).toEqual(['da'])
    expect(r.verloren.map(v => v.nr)).toEqual([1])
    // dieselbe Rechnung direkt
    expect(haltMessungenVerteilen(alt, r.sections, cands).verloren).toEqual([1])
  })
})

describe('Fall-Datei', () => {
  const sections = candsToSections(strasse, 'bern')
  const m1 = haltMessungAus({ p: [2600040.123, 1199995.004], kante: true }, { p: [2600058.4, 1199995], kante: false }, 'hm1')
  const m2: HaltestelleGemessen = { id: 'hm2', a: [2600100, 1200005], b: [2600118, 1200005], aKante: false, bKante: false }
  const text = fallText({ standard: 'bern', gebiet: 'bern', strasse: 'Kirchenfeldstrasse', sections: [{ ...sections[0], haltestellenGemessen: [m1, m2] }], cands: strasse, quellen: [] })
  it('Hin- und Rückweg: die Messungen bleiben gleich (auf den Zentimeter)', () => {
    expect(m1.a).toEqual([2600040.12, 1199995])
    const f = fallLesen(text)
    expect(f.sections[0].haltestellenGemessen).toEqual([m1, m2])
    expect(fallLesen(fallText(f)).sections[0].haltestellenGemessen).toEqual([m1, m2])
  })
  it('ein Fall ohne das Feld lädt', () => {
    const f = fallLesen(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections, cands: strasse, quellen: [] }))
    expect(f.sections[0].haltestellenGemessen).toBeUndefined()
  })
  const mit = (aendern: (m: Record<string, unknown>) => void) => {
    const t = JSON.parse(text)
    aendern(t.sections[0].haltestellenGemessen[0])
    return JSON.stringify(t)
  }
  it.each([
    ['Punkt leer (NaN)', (m: Record<string, unknown>) => { m.a = [{ $zahl: 'leer' }, 1200000] }],
    ['Punkt mit drei Zahlen', (m: Record<string, unknown>) => { m.b = [1, 2, 3] }],
    ['Kennung keine Zeichenkette', (m: Record<string, unknown>) => { m.id = 5 }],
    ['Kante kein Boolean', (m: Record<string, unknown>) => { m.aKante = 'ja' }],
    ['unbekanntes Feld', (m: Record<string, unknown>) => { m.seite = 'a' }],
  ])('%s wird abgelehnt', (_n, f) => {
    expect(() => fallLesen(mit(f))).toThrow(/haltestellenGemessen/)
  })
})
