// Planung von Hand (seit 14.11.2026, Plan Ablauf Bestand/Planung, Etappe X5: K4, K8, Entscheide 5, 7, 16, 17, 20, 21) mit den
// automatisierten Abnahmetests 1, 3 und 5 aus K7 und dem Planungs-Teil des Abnahmefalls Greyerzstrasse. Ohne Browser (renderToStaticMarkup).
import { describe, it, expect, vi } from 'vitest'
// Planung.tsx zieht über VeloMap.tsx Leaflet nach (ohne Browser nicht ladbar); gebraucht werden nur die Farben
vi.mock('./VeloMap', () => ({ AV_FARBEN: {}, PARK_FARBE: '#000', PARKVERBOT_FARBE: '#000', ZWEIRAD_FARBE: '#000' }))
vi.mock('./Info', () => ({ default: () => null, infoText: (t: unknown) => t }))
import { renderToStaticMarkup } from 'react-dom/server'
import { eigenePlanung, eigenePlanungPatch, heuteJeSegment, KONZEPT_HAND, konzeptVon, minVon, musterStart, planDatenVon, planungAllerSegmente, planungNachBestand,
  segmentBerichtDaten, segmentQuerschnittAus, type SegmentEingabe, type SegmentHeute } from './segmentplanung'
import { herkunftVon, startAufteilung, type Aufteilung, type Teil } from './aufteilung'
import { candToSection, candsToSections, ordneSegmente, type Section } from './strecke'
import { fallLesen, fallText } from './fallDatei'
import { SegmentPlanKasten, auswahlFeld } from './SegmentPlanKasten'
import { AufteilungPlanen } from './Planung'
import { BerichtSeite, konzeptZeile } from './Bericht'
import { lagenExakt, PlanSvg, type PlanDaten } from './Bestandsplan'
import { FEHLMASS_ROT } from './vermassung'
import { abwicklung, flaechenAbwickeln, fahrbahnraender, type Rand } from './bestand'
import { segmentWerteAlle, type SegmentAv } from './segmentwerte'
import { bewerteAbschnitt, type AbschnittErgebnis } from './bewertung'
import { zuLv95, zuWgs, type P } from './lv95'
import type { SegmentZeile } from './SegmentTabelle'
import type { Cand } from './VeloMap'
import type { AvFlaeche } from './av'

const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
const pt = (xM: number) => ({ lat: 47, lon: 7.4 + xM * M_LON })
const cand = (id: number, x0: number, x1: number, extra: Partial<Cand> = {}): Cand =>
  ({ id, wayId: id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [pt(x0), pt(x1)], selected: true, ...extra })
const zeile = (c: Cand): SegmentZeile => ({ c, sec: candToSection(c, true), aWay: 'rechts' })
const t = (art: Teil['art'], breite: number, extra: Partial<Teil> = {}): Teil => ({ art, breite, ...extra })
const breiten = (teile?: Teil[] | null) => (teile ?? []).map(x => `${x.art} ${x.breite}`)
const leer = { note: null } as unknown as AbschnittErgebnis
const BERN = { speed: 30, dtv: 3000, dtvGeprueft: true, routentyp: 'Velohauptroute' as const }

// Marienstrasse wie segmentPlanKasten.test.tsx: fünf Segmente, Fahrbahn je Segment aus der AV
const LAENGEN = [[0, 59], [59, 150], [150, 315], [315, 520], [520, 754]]
const abschnitt = (extra: Partial<Section> = {}): Section => {
  const s = candToSection(cand(1, 0, 754), true)
  return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 11, trottoir: { a: 2, b: 2 }, heuteBestaetigt: true,
    quelle: { ...s.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' }, ...extra }
}
const segHeute = (sec: Section, fbs: number[]): SegmentHeute[] => fbs.map((fb, i) => {
  const c = cand(10 + i, LAENGEN[i][0], LAENGEN[i][1])
  return { z: zeile(c), heute: heuteJeSegment(sec, zeile(c), { fahrbahn: fb, trottoir: { a: 2, b: 2 }, insel: null }, 'bern'), avGeladen: true }
})
const ein = (sh: SegmentHeute[]): SegmentEingabe[] => sh.map(x => ({ candId: x.z.c.id, len: x.z.c.len, sec: x.heute.sec, a0: x.heute.a0, ...minVon(x.heute) }))
const nummern5 = new Map([10, 11, 12, 13, 14].map((id, i) => [id, `1.${i + 1}`] as [number, string]))
// eigene Planung: Velostreifen 2,00, Trennstreifen 0,30 zur Fahrspur, zwei Fahrspuren 3,20 (11,00 m Fahrbahn)
const eigen: Teil[] = [t('Trottoir', 2), t('Velostreifen', 2), t('Trennstreifen', 0.3), t('Fahrspur', 3.2, { richtung: 'B' }), t('Fahrspur', 3.2, { richtung: 'A' }),
  t('Velostreifen', 2), t('Trottoir', 2)]
const planHand = (teile = eigen): Aufteilung => ({ fahrbahn: 11, teile, herkunft: 'hand' })

// ── A: Zustand Aufteilung.herkunft ──
describe('Zustand der Planung (Aufteilung.herkunft)', () => {
  const start: Aufteilung = { fahrbahn: 11, teile: [t('Trottoir', 2), t('Fahrspur', 5.5), t('Fahrspur', 5.5), t('Trottoir', 2)] }
  it('herkunftVon: das Feld gilt; ohne Feld «vorschlag» mit Vorschlag, «start» gleich dem Muster, sonst «hand»', () => {
    expect(herkunftVon({ ...start, herkunft: 'hand' }, start)).toBe('hand')
    expect(herkunftVon({ ...start, vorschlag: 'Velostreifen markieren beidseitig 2,50 m' }, start)).toBe('vorschlag')
    expect(herkunftVon(start, start)).toBe('start')
    expect(herkunftVon({ ...start, teile: eigen }, start)).toBe('hand')
    expect(herkunftVon(start)).toBe('hand')   // ohne Muster kein Vergleich
  })
  it('Fall-Datei: herkunft bleibt nach Speichern und Laden; ein unbekannter Wert scheitert mit Meldung', () => {
    const c = cand(1, 0, 100)
    const s = { ...candsToSections([c])[0], aufteilung: planHand() }
    const f = fallLesen(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections: [s], cands: [c], quellen: [] }))
    expect(f.sections[0].aufteilung?.herkunft).toBe('hand')
    const falsch = JSON.parse(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'x', sections: [s], cands: [c], quellen: [] }))
    falsch.sections[0].aufteilung.herkunft = 'irgendwie'
    expect(() => fallLesen(JSON.stringify(falsch))).toThrow(/aufteilung\.herkunft/)
  })
  it('planungNachBestand (Entscheid 16): ersetzt nur «start»; «vorschlag» und «hand» bleiben, auch gleich wie heute', () => {
    const neu: Aufteilung = { fahrbahn: 10.5, teile: [t('Trottoir', 2), t('Fahrspur', 5.25), t('Fahrspur', 5.25), t('Trottoir', 2)], seitenraum: 4 }
    const st = planungNachBestand({ ...start, herkunft: 'start', fussnetz: 'basis' }, start, () => neu)!
    expect([st.fahrbahn, breiten(st.teile), st.herkunft, st.fussnetz]).toEqual([10.5, breiten(neu.teile), 'start', 'basis'])
    const hand = { ...start, herkunft: 'hand' as const }
    expect(planungNachBestand(hand, start, () => neu)).toBe(hand)
    const vs = { ...start, herkunft: 'vorschlag' as const }
    expect(planungNachBestand(vs, start, () => neu)).toBe(vs)
    // ältere Daten ohne Feld: gleich dem alten Start → ersetzt, sonst nicht
    expect(planungNachBestand(start, start, () => neu)!.fahrbahn).toBe(10.5)
    expect(planungNachBestand({ ...start, teile: eigen }, start, () => neu)!.teile).toBe(eigen)
    expect(planungNachBestand(undefined, start, () => neu)).toBeUndefined()
  })
})

// ── B: Konzept und Planung je Segment (Entscheide 5 und 7) ──
describe('Konzept von Hand: wörtlich je Segment', () => {
  const sec0 = abschnitt()
  const sh = segHeute(sec0, [11, 11, 10, 11, 11])
  it('konzeptVon: «hand» gibt ein Konzept auch gleich wie heute; «start» und ältere Daten wie heute keines', () => {
    const heute = startAufteilung(sec0)
    expect(konzeptVon(sec0, { ...heute, herkunft: 'hand' })).not.toBeNull()
    expect(konzeptVon(sec0, { ...heute, herkunft: 'start' })).toBeNull()
    expect(konzeptVon(sec0, heute)).toBeNull()
    expect(konzeptVon(sec0, { ...heute, teile: eigen, herkunft: 'start' })).toBeNull()
  })
  it('jedes Segment bekommt genau die Teile (auch Fahrspuren und Trennstreifen), mit der Fahrbahn des Segments; Fehlmass statt Abweichung', () => {
    const sec = { ...sec0, aufteilung: planHand() }
    const p = planungAllerSegmente(sec, ein(sh))!
    expect(p.map(x => x.status)).toEqual(['konzeptHand', 'konzeptHand', 'konzeptHand', 'konzeptHand', 'konzeptHand'])
    for (const x of p) expect(x.aufteilung!.teile).toEqual(eigen)
    expect(p.map(x => x.aufteilung!.fahrbahn)).toEqual([11, 11, 10, 11, 11])
    // 11,00 m Elemente auf 10,00 m: Fehlmass 1,00, getrennt Fahrbahn und Seitenraum (Trottoirs 2 + 2 wie heute)
    expect(p[2].planRest).toEqual({ fahrbahn: { verfuegbar: 10, elemente: 10.7, rest: -0.7 }, seitenraum: { verfuegbar: 4, elemente: 4, rest: 0 } })
    expect(p[0].planRest!.fahrbahn.rest).toBe(0.3)
    expect(p[2].text).toBe(KONZEPT_HAND)
    expect(p[2].varianten[0]).toMatchObject({ text: KONZEPT_HAND, konzept: true, hand: true, abstand: 0 })
    expect(p[2].varianten.length).toBeGreaterThan(1)   // der Katalog des Segments bleibt zum Wählen
    // derselbe Querschnitt als übernommener Vorschlag passt sich an: das Konzept (Form und Breite je Seite) wird je Segment neu
    // aufgeteilt, der Trennstreifen und die Spurbreiten der Planung gelten nicht
    const vs = planungAllerSegmente({ ...sec0, aufteilung: { ...planHand(), herkunft: 'vorschlag' } }, ein(sh))!
    expect(vs.map(x => x.status)).not.toContain('konzeptHand')
    expect(vs[2].aufteilung!.teile).not.toEqual(eigen)
    expect(vs[2].planRest).toBeUndefined()
  })
  it('Wahl je Segment bleibt vorrangig: Variante (Abweichung) und Planung des Segments von Hand', () => {
    const sec = { ...sec0, aufteilung: planHand() }
    const p0 = planungAllerSegmente(sec, ein(sh))!
    const v = p0[2].varianten.find(x => !x.konzept)!
    const segHand: Aufteilung = { fahrbahn: 10, teile: [t('Trottoir', 2), t('Velostreifen', 1.5), t('Fahrspur', 3.5), t('Fahrspur', 3.5), t('Velostreifen', 1.5), t('Trottoir', 2)] }
    const p = planungAllerSegmente({ ...sec, segmentPlanung: { 12: { variante: v.text }, 13: { aufteilung: segHand } } }, ein(sh))!
    expect([p[2].status, p[2].text]).toEqual(['abweichung', v.text])
    expect([p[3].status, breiten(p[3].aufteilung?.teile)]).toEqual(['hand', breiten(segHand.teile)])
    expect(p[3].planRest!.fahrbahn).toEqual({ verfuegbar: 10, elemente: 10, rest: 0 })
    // «Konzept von Hand» wählen löscht die Wahl (ohne Wahl gilt das Konzept); eine verschwundene Variante → Konzept mit Hinweis
    expect(auswahlFeld(p0[2], {})!.wert).toBe('konzept')
    expect(auswahlFeld(p0[0], {})!.eintraege[0].text).toMatch(/^Konzept von Hand · Note \d,\d$/)
    expect(auswahlFeld(p0[2], {})!.eintraege[0].text).toMatch(/^Konzept von Hand · Note \d,\d · Fehlmass Fahrbahn 0,70 m$/)
    const weg = planungAllerSegmente({ ...sec, segmentPlanung: { 12: { variante: 'gibt es nicht' } } }, ein(sh))!
    expect([weg[2].status, weg[2].hinweis]).toEqual(['konzeptHand', 'Die gewählte Variante «gibt es nicht» gibt es in diesem Segment nicht mehr; es gilt das Konzept von Hand'])
  })
  it('Schutzinsel als Engstelle gilt auch beim Konzept von Hand', () => {
    const sec = { ...sec0, aufteilung: planHand() }
    const sg = ein(sh)
    sg[1] = { ...sg[1], inseln: [{ nr: 'I1', s: 40, laenge: 7, breite: 2.1, frei: { a: 4.4, b: 4.4 }, querschnitte: 3 }] }
    const p = planungAllerSegmente(sec, sg)!
    expect(p[1].status).toBe('konzeptHand')
    expect(p[1].inseln).toHaveLength(1)
    // frei 4,40 je Seite, davon Velostreifen 2,00 (Seite B zusätzlich Trennstreifen 0,30): Fahrspur neben der Insel A 2,40, B 2,10
    expect(p[1].inseln![0].rest).toEqual({ a: 2.4, b: 2.1 })
    expect(p[1].hinweis).toMatch(/^Insel I1 2,10 × 7 m bei 40 m/)
  })
})

// ── C/E/F mit Bestand (Plan): zwei Segmente, AV wie segmentplanung.test.ts (11 bzw. 10 m) ──
const E0 = 2600000, N0 = 1200000
const lv = (x: number, q = 0): P => [E0 + x, N0 + q]
const wgs = (x: number) => zuWgs(E0 + x, N0)
const rechteck = (x0: number, q0: number, x1: number, q1: number): P[] => [lv(x0, q0), lv(x1, q0), lv(x1, q1), lv(x0, q1), lv(x0, q0)]
const av: AvFlaeche[] = [
  { art: 'Strasse_Weg', ringe: [rechteck(0, -5.5, 200, 5.5)] }, { art: 'Strasse_Weg', ringe: [rechteck(200, -5, 300, 5)] },
  { art: 'Trottoir', ringe: [rechteck(0, 5.5, 200, 7.5)] }, { art: 'Trottoir', ringe: [rechteck(0, -7.5, 200, -5.5)] },
  { art: 'Trottoir', ringe: [rechteck(200, 5, 300, 7)] }, { art: 'Trottoir', ringe: [rechteck(200, -7, 300, -5)] },
]
const c1: Cand = { id: 21, wayId: 21, ist: 'Mischverkehr', len: 200, name: 'Teststrasse', geom: [wgs(0), wgs(200)], selected: true }
const c2: Cand = { id: 22, wayId: 22, ist: 'Mischverkehr', len: 100, name: 'Teststrasse', geom: [wgs(200), wgs(300)], selected: true }
const zeilen = [zeile(c1), zeile(c2)]
const achsen = zeilen.map(z => z.c.geom.map(p => zuLv95(p.lat, p.lon)))
const ab = abwicklung(achsen)
const flaechen = flaechenAbwickeln(av, f => f.art, ab)
const bestand = { ab, flaechen, park: [], raender: fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge), osm: null }
const segmentAv = new Map(zeilen.map((z, i) => [z.c.id, segmentWerteAlle(achsen, av)[i]]))
const nummern = new Map([[21, '1.1'], [22, '1.2']])
const abschnitt2 = (extra: Partial<Section> = {}): Section => {
  const s = candToSection(cand(1, 0, 300), true)
  return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 11, trottoir: { a: 2, b: 2 }, candIds: [21, 22], heuteBestaetigt: true,
    quelle: { ...s.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' }, ...extra }
}
const heute2 = (sec: Section, zs = zeilen): SegmentHeute[] => zs.map(z => ({ z, heute: heuteJeSegment(sec, z, segmentAv.get(z.c.id), 'bern'), avGeladen: true }))

// ── C: Test 3 (K7): Planung von Hand, danach treffen erkannte Markierungen ein ──
describe('Test 3: Planung von Hand (gleich heute), danach erkannte Markierungen', () => {
  const sec0 = abschnitt2()
  const sh0 = heute2(sec0)
  const start0 = musterStart(sec0, sh0, 'bern')
  const plan = eigenePlanung(sec0, sh0, 'bern')
  // Markierungen im Luftbild: zwei Fahrspuren 5,50 / 5,40 m (Stückzahl passt zu den zwei Fahrbahnelementen des Segments 1.1; der Rest
  // 0,10 m bis 11,00 m geht an die breitere: 5,60 / 5,40)
  const markierung = { breiten: [5.5, 5.4], querschnitte: 1, stuecke: [2] }
  const sec1 = { ...sec0, markierung, aufteilung: planungNachBestand(plan, start0, () => musterStart({ ...sec0, markierung }, heute2({ ...sec0, markierung }), 'bern')) }
  const sh1 = heute2(sec1)
  it('die Markierungen ändern heute; die eigene Planung (Zustand «hand») bleibt, eine im Zustand «start» folgt', () => {
    expect([plan.herkunft, breiten(plan.teile)]).toEqual(['hand', breiten(start0.teile)])   // eigene Planung gleich wie heute
    const start1 = musterStart(sec1, sh1, 'bern')
    expect(breiten(start1.teile)).not.toEqual(breiten(start0.teile))
    expect(start1.teile.filter(x => x.art === 'Fahrspur').map(x => x.breite)).toEqual([5.6, 5.4])
    expect(sec1.aufteilung).toBe(plan)
    const st = planungNachBestand({ ...start0, herkunft: 'start' }, start0, () => start1)!
    expect(breiten(st.teile)).toEqual(breiten(start1.teile))
  })
  it('Kasten, segmentBerichtDaten und planDatenVon (Planung, Änderungen) zeigen die Planung unverändert', () => {
    const p = planungAllerSegmente(sec1, ein(sh1))!
    expect(p.map(x => x.status)).toEqual(['konzeptHand', 'konzeptHand'])
    for (const x of p) expect(x.aufteilung!.teile).toEqual(plan.teile)
    const html = renderToStaticMarkup(<SegmentPlanKasten section={sec1} segmente={ein(sh1)} plaene={p} nummern={nummern} city="bern" massstabCm={1500} rA={null} rB={null}
      aufgeklappt={[21, 22]} />)
    expect(html.match(/vrc-sp-chip konzeptHand/g)).toHaveLength(2)
    expect(html.match(/>Konzept von Hand</g)?.length).toBeGreaterThanOrEqual(2)
    const g = segmentBerichtDaten(sec1, sh1, 'bern', undefined, nummern)
    expect(g.map(x => x.planung)).toEqual([plan.teile, plan.teile])
    expect(g.map(x => [x.status, x.planVonHand])).toEqual([['konzeptHand', true], ['konzeptHand', true]])
    for (const modus of ['planung', 'aenderung'] as const) {
      const d = planDatenVon(sec1, bestand, zeilen, segmentAv, nummern, 'bern', modus)
      expect(d.segmente.map(sg => sg.ausgang)).toEqual([plan.teile, plan.teile])
      expect(d.segmente.map(sg => sg.planVonHand)).toEqual([true, true])
    }
    // Änderungsplan: die Fahrspuren von heute (aus den Markierungen) werden zur Planung (wie vor den Markierungen)
    const dA = planDatenVon(sec1, bestand, zeilen, segmentAv, nummern, 'bern', 'aenderung')
    expect(dA.segmente[0].kurzbilanz).toMatch(/FS . 5,60 → 5,50/)
  })
})

// ── D: «Von Hand anpassen» auch ohne gerechnete Segmentplanung; «Eigene Planung erstellen» ──
describe('Von Hand anpassen ohne Konzept, Eigene Planung erstellen', () => {
  const sec0 = abschnitt()
  const sh = segHeute(sec0, [11, 11, 10, 11, 11])
  const startSec = { ...sec0, aufteilung: { ...musterStart(sec0, sh, 'bern'), herkunft: 'start' as const } }
  it('ohne Konzept: Kasten mit je Segment «Von Hand anpassen …»; Planung eines Segments von Hand gilt dann trotzdem', () => {
    expect(planungAllerSegmente(startSec, ein(sh))).toBeNull()
    const html = renderToStaticMarkup(<SegmentPlanKasten section={startSec} segmente={ein(sh)} plaene={null} nummern={nummern5} city="bern" massstabCm={1500}
      rA={null} rB={null} onPlanungPatch={() => {}} onHandAnpassen={() => {}} aufgeklappt={[12]} />)
    expect(html).toContain('Vorschlag übernehmen oder eigene Planung erstellen')
    expect(html.match(/<option value="hand">Von Hand anpassen …</g)).toHaveLength(5)
    expect(html).toContain('>Von Hand anpassen</button>')
    expect(html).toContain('Mit dem Querschnitt von heute dieses Segments beginnen')
    // ohne Rückrufe (Bericht) nur der Hinweis
    const ohne = renderToStaticMarkup(<SegmentPlanKasten section={startSec} segmente={ein(sh)} plaene={null} city="bern" massstabCm={1500} rA={null} rB={null} />)
    expect(ohne).not.toContain('vrc-sp-zeile')
    // eine Planung von Hand für Segment 1.3 (Start: sein Querschnitt von heute) → dieses «von Hand», die übrigen «offen»
    const p = planungAllerSegmente({ ...startSec, segmentPlanung: { 12: { aufteilung: structuredClone(sh[2].heute.a0) } } }, ein(sh))!
    expect(p.map(x => x.status)).toEqual(['offen', 'offen', 'hand', 'offen', 'offen'])
    expect(p[2].aufteilung!.teile).toEqual(sh[2].heute.a0.teile)
    expect(p[0].hinweis).toMatch(/kein Konzept/)
    // Bericht: kein Konzept, ein Segment von Hand
    const mitHand = { ...startSec, segmentPlanung: { 12: { aufteilung: structuredClone(sh[2].heute.a0) } } }
    expect(konzeptZeile(mitHand.aufteilung, segmentBerichtDaten(mitHand, sh, 'bern', undefined, nummern5)))
      .toBe('Kein Konzept: die Planung des Abschnitts ist wie heute · von Hand in Segment 1.3')
  })
  it('«Eigene Planung erstellen»: Musterquerschnitt als Planung von Hand, zugleich «Heute stimmt»; Knopf in Schritt 1 und in der Planung', () => {
    const patch = eigenePlanungPatch({ ...startSec, heuteBestaetigt: false }, sh, 'bern')
    expect(patch.aufteilung!.herkunft).toBe('hand')
    expect(patch.aufteilung!.teile).toEqual(musterStart(sec0, sh, 'bern').teile)
    expect(patch.heuteBestaetigt).toBe(true)
    expect(Object.keys(patch.heuteStand!)).toHaveLength(5)
    expect('segmentPlanung' in patch).toBe(true)
    expect(eigenePlanungPatch(startSec, sh, 'bern').heuteBestaetigt).toBeUndefined()   // schon bestätigt: bleibt
    const props = { heute: leer, city: 'bern' as const, rA: null, rB: null, onChange: () => {}, onHeuteBestaetigt: () => {}, onPlanungPatch: () => {}, segmente: sh, segmentNummern: nummern5 }
    const schritt1 = renderToStaticMarkup(<AufteilungPlanen {...props} section={{ ...startSec, heuteBestaetigt: false }} />)
    expect(schritt1).toContain('Schritt 1 von 2')
    expect(schritt1).toContain('>Eigene Planung erstellen</button>')
    const planen = renderToStaticMarkup(<AufteilungPlanen {...props} section={startSec} />)
    expect(planen).toContain('>Eigene Planung erstellen</button>')
    expect(planen).toContain('Noch keine Planung:')
    const hand = renderToStaticMarkup(<AufteilungPlanen {...props} section={{ ...startSec, aufteilung: { ...startSec.aufteilung, herkunft: 'hand' } }} />)
    expect(hand).toContain('Konzept von Hand:</strong>')
    expect(hand).toContain('Konzept von Hand, gleich wie heute (keine Änderungen).')
    // das Muster (11 m) auf dem Segment 1.3 mit 10 m: Fehlmass statt Abweichung
    expect(hand).toMatch(/Fehlmass: <span><button type="button" class="vrc-sp-sprung"[^>]*>1\.3<\/button>/)
    expect(hand).not.toContain('Abweichungen:')
    const passt = renderToStaticMarkup(<AufteilungPlanen {...props} section={{ ...startSec, aufteilung: { ...startSec.aufteilung, herkunft: 'hand', fahrbahn: 10,
      teile: startSec.aufteilung.teile.map(x => (x.art === 'Fahrspur' ? { ...x, breite: 5 } : x)) } }} />)
    expect(passt).toContain('Das Konzept von Hand gilt wörtlich in allen 5 Segmenten.')
  })
})

// ── E: Zeichnung mit Planbreiten (K8, Entscheide 17, 20, 21) ──
describe('Zeichnung einer Planung von Hand', () => {
  it('lagenExakt: Planbreiten, Stapel an beiden Borden, Rest bzw. Fehlmass zwischen den Spuren und dem Stapel an Rand A', () => {
    const r = (x: { q0: number; q1: number }[]) => x.map(l => [Math.round(l.q0 * 100) / 100, Math.round(l.q1 * 100) / 100])
    const plan = [t('Fahrspur', 5.5), t('Velostreifen', 2.5)]
    const eng = lagenExakt(plan, -4, 3)
    expect(r(eng.lagen)).toEqual([[-4, 1.5], [0.5, 3]])
    expect(eng.rest).toEqual({ q0: 0.5, q1: 1.5, wert: -1 })
    const weit = lagenExakt(plan, -4, 6)
    expect(r(weit.lagen)).toEqual([[-4, 1.5], [3.5, 6]])
    expect(weit.rest).toEqual({ q0: 1.5, q1: 3.5, wert: 2 })
    const mitPark = [t('Parkierung', 2), t('Fahrspur', 3), t('Mittelinsel', 1), t('Fahrspur', 3), t('Velostreifen', 1.5)]
    expect(r(lagenExakt(mitPark, -5, 5.5).lagen)).toEqual([[-5, -3], [-3, 0], [0, 1], [1, 4], [4, 5.5]])
    // ohne Spur ab Rand B, Rest bis Rand A
    expect(lagenExakt([t('Velostreifen', 2), t('Parkierung', 2)], -3, 3).rest).toEqual({ q0: 1, q1: 3, wert: 2 })
  })

  // Achse 100 m nach Osten (wie planEinbahn.test.tsx); abgewickelt: x = 40 + (100 − s)·10, y = 64 + (22 − q)·10
  const ab100 = abwicklung([[[2600000, 1200000], [2600100, 1200000]]])
  const verengung: Rand[] = Array.from({ length: 101 }, (_, s) => ({ s, links: -4, rechts: 3.5 }))   // Bord–Bord 7,50 m
  const plan: Teil[] = [t('Velostreifen', 1.5), t('Fahrspur', 5.5), t('Velostreifen', 1.5)]   // 8,50 m: anteilig bliebe die Spur 4,50 m
  const seg = (extra: Partial<PlanDaten['segmente'][number]> = {}): PlanDaten['segmente'][number] => ({ id: 1, wayId: 1, name: 'T', s0: 0, s1: 100, nr: '1.1', ausgang: plan,
    av: { fahrbahn: 7.5, trottoir: { a: null, b: null, gruenA: null, gruenB: null, parkA: null, parkB: null }, insel: null, inseln: [], lage: 'av' } as never,
    status: 'konzeptHand', planText: '', note: 4.5, ...extra })
  const dv = (s: PlanDaten['segmente'][number], modus: 'planung' | 'aenderung' = 'planung'): PlanDaten =>
    ({ ab: ab100, flaechen: [], park: [], raender: verengung, osm: { fgs: [], knoten: [], lsa: [], haltestellen: [] }, modus, planung: true, segmente: [s] })
  const yVon = (q: number) => (64 + (22 - q) * 10).toFixed(1)
  const linien = (html: string) => [...html.matchAll(/class="plan-linie plan-linie-velo" points="([^"]+)"/g)].map(m => m[1].split(' '))

  it('Test 1: Fahrspur 5,50 m an einer Verengung auf 4,50 m: im SVG 5,50 m breit, «Fehlmass 1,00» an der Masskette und an der Fläche', () => {
    const html = renderToStaticMarkup(<PlanSvg d={dv(seg({ planVonHand: true, verfuegbar: 7.5 }))} k={10} />)
    // Velostreifen B an Rand B (−4 … −2,5), Velostreifen A an Rand A (2,0 … 3,5): Linien bei q −2,5 und 2,0 (s 50: x 540)
    const [lB, lA] = linien(html)
    expect(lB).toContain(`540.0,${yVon(-2.5)}`)
    expect(lA).toContain(`540.0,${yVon(2)}`)
    // die Spur reicht mit ihrer Planbreite bis q 3,0 (−2,5 + 5,5): die rot schraffierte Fläche geht vom Velostreifen A (2,0) bis 3,0
    const fehl = html.match(/class="plan-fehlmass" points="([^"]+)"/)
    expect(fehl).not.toBeNull()
    const ys = new Set(fehl![1].split(' ').map(p => p.split(',')[1]))
    expect(ys).toEqual(new Set([yVon(2), yVon(3)]))
    const spurBreite = (Number(yVon(-2.5)) - Number(yVon(3))) / 10
    expect(spurBreite).toBeCloseTo(5.5, 6)
    // Beschriftung der Fläche und Masskette (rot, nicht ausgeblendet)
    expect(html).toMatch(/class="plan-fehlmass-text"[^>]*><title>[^<]*<\/title>Fehlmass 1,00 m<\/text>/)
    expect(html).toMatch(new RegExp(`fill="${FEHLMASS_ROT}"[^>]*><title>Elemente 8,50 m, verfügbare Fahrbahn des Segments 7,50 m</title>Fehlmass 1,00</text>`))
    expect(html).toContain('>5,50</text>')
    // Kopfzeile: Marke «Konzept von Hand»
    expect(html).toContain('>Konzept von Hand · Note 4,5</text>')
  })
  it('dasselbe Segment ohne Planung von Hand (automatische Planung): anteilig, Spur 4,50 m, Kette ausgeblendet', () => {
    const html = renderToStaticMarkup(<PlanSvg d={dv(seg({ status: 'konzept', planText: 'Konzept: x' }))} k={10} />)
    const [lB, lA] = linien(html)
    expect(lB).toContain(`540.0,${yVon(-2.5)}`)
    expect(lA).toContain(`540.0,${yVon(2)}`)
    expect(html).not.toContain('class="plan-fehlmass"')
    expect(html).not.toContain('Fehlmass')
    expect(html).not.toContain('>5,50</text>')
  })
  it('Rest statt Fehlmass: graue Fläche «Rest 0,50 m»; ohne verfügbare Fahrbahn misst die Kette am Bord', () => {
    const breit = verengung.map(r => ({ ...r, rechts: 5 }))   // Bord–Bord 9,00 m = 8,50 + 0,50
    const d = { ...dv(seg({ planVonHand: true, verfuegbar: 9 })), raender: breit }
    const html = renderToStaticMarkup(<PlanSvg d={d} k={10} />)
    expect(html).toContain('class="plan-rest"')
    expect(html).toMatch(/class="plan-rest-text"[^>]*><title>[^<]*<\/title>Rest 0,50 m<\/text>/)
    expect(html).toMatch(/>Rest 0,50<\/text>/)
    const ohneV = renderToStaticMarkup(<PlanSvg d={{ ...d, segmente: [seg({ planVonHand: true })] }} k={10} />)
    expect(ohneV).toMatch(/>Rest 0,50<\/text>/)
  })
  it('Änderungsplan: Marke vor der Kurzbilanz', () => {
    const html = renderToStaticMarkup(<PlanSvg d={dv(seg({ planVonHand: true, verfuegbar: 7.5, kurzbilanz: 'keine Änderungen', aenderungen: [], ausgangHeute: plan }), 'aenderung')} k={10} />)
    expect(html).toContain('>Konzept von Hand · keine Änderungen</text>')
  })

  // Test 5: zwei Segmente, Konzept aus dem Vorschlag, nur Segment 1.2 von Hand
  it('Test 5: Segment von Hand exakt, das Segment mit dem Konzept anteilig; nach Speichern und Laden gleich', () => {
    const konzept: Aufteilung = { fahrbahn: 11, vorschlag: 'Velostreifen markieren beidseitig 2,50 m', herkunft: 'vorschlag',
      teile: [t('Trottoir', 2), t('Velostreifen', 2.5), t('Fahrspur', 3), t('Fahrspur', 3), t('Velostreifen', 2.5), t('Trottoir', 2)] }
    const hand2: Aufteilung = { fahrbahn: 10, teile: [t('Trottoir', 2), t('Velostreifen', 1.5), t('Fahrspur', 3, { richtung: 'B' }), t('Fahrspur', 3, { richtung: 'A' }),
      t('Velostreifen', 1.5), t('Trottoir', 2)] }
    const sec = abschnitt2({ aufteilung: konzept, segmentPlanung: { 22: { aufteilung: hand2 } } })
    // je Richtung eine Spur (Werte von Hand am Segment), damit die Mittellinie gezeichnet wird (Gegenverkehr)
    const cs = [c1, c2].map(c => ({ ...c, hand: { spuren: { vor: ['keine' as const], rueck: ['keine' as const] } } }))
    const zs = cs.map(zeile)
    // Bord–Bord im Segment 1.1 11,50 m (die Elemente des Konzepts 11,00 m), im Segment 1.2 10,00 m (Elemente 9,00 m)
    const raender: Rand[] = Array.from({ length: 301 }, (_, s) => (s < 200 ? { s, links: -5.75, rechts: 5.75 } : { s, links: -5, rechts: 5 }))
    const b2 = { ...bestand, raender }
    const svg = (s: Section, zs: SegmentZeile[]) => {
      const d = planDatenVon(s, b2, zs, segmentAv, nummern, 'bern', 'planung')
      return { d, html: renderToStaticMarkup(<PlanSvg d={d} k={5} />) }
    }
    const { d, html } = svg(sec, zs)
    expect(d.segmente.map(sg => [sg.status, !!sg.planVonHand])).toEqual([['konzept', false], ['hand', true]])
    expect(d.segmente[1].ausgang).toEqual(hand2.teile)
    expect(d.segmente[1].verfuegbar).toBe(10)
    expect(d.segmente[0].ausgang!.filter(x => x.art === 'Fahrspur').map(x => [x.breite, x.richtung])).toEqual([[3, 'B'], [3, 'A']])
    // abgewickelt k 5: x = 40 + (300 − s)·5, y = 64 + (22 − q)·5. Segment 1.2 (s 250, x 290): Mittellinie bei q −0,5 (−5 + 1,5 + 3,0), exakt;
    // Segment 1.1 (s 100, x 1040): Spuren anteilig je 3,25 m, Mittellinie bei q 0
    const mitte = [...html.matchAll(/class="plan-linie plan-linie-mitte" points="([^"]+)"/g)].flatMap(m => m[1].split(' '))
    expect(mitte).toContain('290.0,176.5')
    expect(mitte).not.toContain('290.0,174.0')
    expect(mitte).toContain('1040.0,174.0')
    expect(mitte).not.toContain('1040.0,175.3')   // exakt wäre q −0,25
    expect(html).toMatch(/class="plan-rest-text"[^>]*><title>[^<]*<\/title>Rest 1,00 m<\/text>/)
    expect(html.match(/class="plan-hand-rest"/g)).toHaveLength(1)   // nur Segment 1.2
    // Speichern und Laden: dieselben Plandaten und dasselbe SVG
    const f = fallLesen(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'Teststrasse', sections: [sec], cands: cs, quellen: [] }))
    expect(f.sections[0].segmentPlanung).toEqual({ 22: { aufteilung: hand2 } })
    const nach = svg(f.sections[0], f.cands.map(zeile))
    expect(nach.d.segmente.map(sg => sg.ausgang)).toEqual(d.segmente.map(sg => sg.ausgang))
    expect(nach.html).toBe(html)
  })
})

// ── F: Marke «Konzept von Hand» im Bericht (Musterquerschnitt und Segmentpaare) ──
describe('Bericht mit Konzept von Hand', () => {
  const sec = abschnitt2({ aufteilung: { fahrbahn: 11, herkunft: 'hand', teile: [t('Trottoir', 2), t('Velostreifen', 1.8), t('Fahrspur', 3.6), t('Fahrspur', 3.6), t('Velostreifen', 1.8), t('Trottoir', 2)] } })
  const g = segmentBerichtDaten(sec, heute2(sec), 'bern', undefined, nummern)
  it('Konzeptzeile, Querschnitt des Abschnitts und Segmentpaare: dieselben Teile, Marke und Rest bzw. Fehlmass', () => {
    expect(g.map(x => x.status)).toEqual(['konzeptHand', 'konzeptHand'])
    expect(g.map(x => x.planung)).toEqual([sec.aufteilung!.teile, sec.aufteilung!.teile])
    expect(konzeptZeile(sec.aufteilung!, g)).toBe('Konzept von Hand · gilt wörtlich in allen 2 Segmenten · Fehlmass in Segment 1.2')
    const html = renderToStaticMarkup(<BerichtSeite section={sec as Section & { aufteilung: Aufteilung }} nr={1} heute={bewerteAbschnitt(sec, 'bern')} city="bern" stadtName="Bern"
      rA="Ost" rB="West" achsen={[]} av={[]} park={[]} quellen={[]} bez="" onBild={() => {}} basis="/" segmente={g} />)
    expect(html).toContain('Querschnitt des Abschnitts (Konzept von Hand), Muster: Segment 1.1')
    expect(html).toContain('Planung · Konzept von Hand')
    expect(html).toContain('«Planung» ist das Konzept von Hand, in jedem Segment mit genau denselben Elementen und Breiten')
    expect(html).toContain('Konzept von Hand, wörtlich: Fahrbahn verfügbar 11,00 · Elemente 10,80 · Rest 0,20')
    expect(html).toContain('Konzept von Hand, wörtlich: Fahrbahn verfügbar 10,00 · Elemente 10,80 · Fehlmass 0,80')
    expect(html).toContain('Eigene Planung (Konzept von Hand)')
  })
})

// ── G: Abnahmefall Greyerzstrasse, Planungs-Teil ──
describe('Abnahmefall Greyerzstrasse: eigene Planung ohne Vorschlag (Fahrspuren 3,40, Velostreifen 1,50 auf 8,00 m)', () => {
  // wie bestandHeute.test.tsx: ein Segment, AV 8,80 m, verfügbar 8,00 m gemessen, Fahrspuren von Hand auf 4,10 m
  const greyerz: Cand = { ...cand(46106674, 0, 180, { bern: BERN }), name: 'Greyerzstrasse' }
  const avG: SegmentAv = { fahrbahn: 8.8, trottoir: { a: 2.5, b: 2.5 }, insel: null }
  const avMap = new Map([[greyerz.id, avG]])
  const nr = new Map([[greyerz.id, '1.1']])
  const z0 = ordneSegmente([greyerz])[0]
  const sec0 = candsToSections([greyerz])[0]
  const h0 = heuteJeSegment(sec0, z0, avG, 'bern')
  const q1 = segmentQuerschnittAus(h0.a0.teile, z0.aWay, 8)
  const q2 = segmentQuerschnittAus(q1.teile.map(x => (x.art === 'Fahrspur' ? { ...x, breite: 4.1 } : x)), z0.aWay, 8)
  const cands = [{ ...greyerz, hand: { querschnitt: q2 } }]
  const zs = ordneSegmente(cands)
  const sections = candsToSections(cands)
  const heuteG = (s: Section, zz = zs): SegmentHeute[] => zz.map(z => ({ z, heute: heuteJeSegment(s, z, avG, 'bern'), avGeladen: true }))
  const ab180 = abwicklung([greyerz.geom.map(p => zuLv95(p.lat, p.lon))])
  const raenderG: Rand[] = Array.from({ length: 181 }, (_, s) => ({ s, links: -4.4, rechts: 4.4 }))
  const bestandG = { ab: ab180, flaechen: [], park: [], raender: raenderG, osm: null }
  // Bedienfolge: «Eigene Planung erstellen», dann in der Liste die Fahrspuren auf 3,40 und je ein Velostreifen 1,50 innen an die Trottoirs
  const sh = heuteG(sections[0])
  const patch = eigenePlanungPatch({ ...sections[0], heuteBestaetigt: false }, sh, 'bern')
  const start = patch.aufteilung!
  const teile = start.teile.flatMap((x, i): Teil[] => x.art === 'Fahrspur' ? [{ ...x, breite: 3.4 }]
    : x.art === 'Trottoir' && i === 0 ? [x, t('Velostreifen', 1.5)] : x.art === 'Trottoir' ? [t('Velostreifen', 1.5), x] : [x])
  const sec: Section = { ...sections[0], ...patch, aufteilung: { ...start, teile, herkunft: 'hand' } }
  const erwartet = ['Trottoir 2.5', 'Velostreifen 1.5', 'Fahrspur 3.4', 'Fahrspur 3.4', 'Velostreifen 1.5', 'Trottoir 2.5']

  it('Start der eigenen Planung: der Querschnitt von heute (4,10/4,10 auf verfügbar 8,00), Zustand «hand», heute bestätigt', () => {
    expect([start.herkunft, start.fahrbahn, patch.heuteBestaetigt]).toEqual(['hand', 8, true])
    expect(breiten(start.teile)).toEqual(['Trottoir 2.5', 'Fahrspur 4.1', 'Fahrspur 4.1', 'Trottoir 2.5'])
    expect(breiten(sec.aufteilung!.teile)).toEqual(erwartet)
  })
  it('Kasten: Konzept von Hand mit Fehlmass 1,80 (verfügbar 8,00, Elemente 9,80)', () => {
    const p = planungAllerSegmente(sec, ein(heuteG(sec)))!
    expect([p[0].status, breiten(p[0].aufteilung!.teile)]).toEqual(['konzeptHand', erwartet])
    expect(p[0].planRest!.fahrbahn).toEqual({ verfuegbar: 8, elemente: 9.8, rest: -1.8 })
    const html = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={ein(heuteG(sec))} plaene={p} nummern={nr} city="bern" massstabCm={1500} rA={null} rB={null}
      aufgeklappt={[greyerz.id]} onPlanungPatch={() => {}} onHandAnpassen={() => {}} />)
    expect(html).toContain('vrc-sp-chip konzeptHand')
    expect(html).toContain('Fahrbahn: Fehlmass 1,80 m (verfügbar 8,00 m, Elemente 9,80 m)')
    expect(html).toContain('Konzept von Hand, wörtlich: Fahrbahn verfügbar 8,00 · Elemente 9,80 · Fehlmass 1,80')
    expect(html).toContain('<option value="konzept" selected="">Konzept von Hand · Note')
    expect(html).toContain('Fehlmass Fahrbahn 1,80 m</option>')
  })
  it('Bericht (segmentBerichtDaten) und Pläne (Planung, Änderungen, SVG): genau diese Breiten und das Fehlmass', () => {
    const g = segmentBerichtDaten(sec, heuteG(sec), 'bern', undefined, nr)[0]
    expect([g.status, g.planVonHand, breiten(g.planung), g.planRest?.fahrbahn.rest]).toEqual(['konzeptHand', true, erwartet, -1.8])
    // Bericht: ein Segment → der Querschnitt des Abschnitts (Planung) und das Segmentpaar zeigen dieselben Teile
    expect(g.planung).toEqual(sec.aufteilung!.teile)
    const bericht = renderToStaticMarkup(<BerichtSeite section={sec as Section & { aufteilung: Aufteilung }} nr={1} heute={bewerteAbschnitt(sec, 'bern')} city="bern"
      stadtName="Bern" rA={null} rB={null} achsen={[]} av={[]} park={[]} quellen={[]} bez="Greyerzstrasse" onBild={() => {}} basis="/" segmente={[g]} />)
    expect(bericht).toContain('Querschnitt des Abschnitts (Konzept von Hand)')
    expect(bericht).toContain('Konzept von Hand · gilt wörtlich im Segment · Fehlmass in Segment 1.1')
    expect(bericht).toContain('Konzept von Hand, wörtlich: Fahrbahn verfügbar 8,00 · Elemente 9,80 · Fehlmass 1,80')
    for (const modus of ['planung', 'aenderung'] as const) {
      const d = planDatenVon(sec, bestandG, zs, avMap, nr, 'bern', modus)
      expect([breiten(d.segmente[0].ausgang), d.segmente[0].planVonHand, d.segmente[0].verfuegbar, d.segmente[0].status]).toEqual([erwartet, true, 8, 'konzeptHand'])
      const html = renderToStaticMarkup(<PlanSvg d={d} k={5} />)
      // Masskette gegen die verfügbare Fahrbahn (8,00), nicht gegen die AV-Ränder (8,80); dieselbe Zahl an der Fläche
      expect(html).toMatch(new RegExp(`fill="${FEHLMASS_ROT}"[^>]*><title>Elemente 9,80 m, verfügbare Fahrbahn des Segments 8,00 m</title>Fehlmass 1,80</text>`))
      expect(html).toMatch(/class="plan-fehlmass-text"[^>]*><title>[^<]*<\/title>Fehlmass 1,80 m<\/text>/)
      expect(html).toContain('>3,40</text>')
      expect(html).toContain('>1,50</text>')
      expect(html).toContain('Konzept von Hand')
    }
    const dA = planDatenVon(sec, bestandG, zs, avMap, nr, 'bern', 'aenderung')
    expect(dA.segmente[0].kurzbilanz).toBe('+ VS B 1,50 · + VS A 1,50 · FS B 4,10 → 3,40 · FS A 4,10 → 3,40')
  })
  it('nach Speichern und Laden gleich (Kasten, Bericht, Pläne)', () => {
    const f = fallLesen(fallText({ standard: 'bern', gebiet: 'bern', strasse: 'Greyerzstrasse', sections: [sec], cands, quellen: [] }))
    const s2 = f.sections[0], zz = ordneSegmente(f.cands)
    expect(s2.aufteilung).toEqual(sec.aufteilung)
    const p = planungAllerSegmente(s2, ein(heuteG(s2, zz)))!
    expect([p[0].status, breiten(p[0].aufteilung!.teile), p[0].planRest!.fahrbahn.rest]).toEqual(['konzeptHand', erwartet, -1.8])
    expect(segmentBerichtDaten(s2, heuteG(s2, zz), 'bern', undefined, nr)[0].planung).toEqual(segmentBerichtDaten(sec, heuteG(sec), 'bern', undefined, nr)[0].planung)
    for (const modus of ['planung', 'aenderung'] as const)
      expect(renderToStaticMarkup(<PlanSvg d={planDatenVon(s2, bestandG, zz, avMap, nr, 'bern', modus)} k={5} />))
        .toBe(renderToStaticMarkup(<PlanSvg d={planDatenVon(sec, bestandG, zs, avMap, nr, 'bern', modus)} k={5} />))
  })
  it('eigene Planung gleich wie heute: bleibt Planung, Änderungsplan «keine Änderungen»', () => {
    const gleich: Section = { ...sections[0], ...patch }
    const p = planungAllerSegmente(gleich, ein(heuteG(gleich)))!
    expect([p[0].status, breiten(p[0].aufteilung!.teile)]).toEqual(['konzeptHand', ['Trottoir 2.5', 'Fahrspur 4.1', 'Fahrspur 4.1', 'Trottoir 2.5']])
    expect(p[0].planRest!.fahrbahn.rest).toBe(-0.2)   // wie heute: Fehlmass 0,20 (Abnahmetest 2)
    const d = planDatenVon(gleich, bestandG, zs, avMap, nr, 'bern', 'aenderung')
    expect(d.segmente[0].kurzbilanz).toBe('keine Änderungen')
    expect(renderToStaticMarkup(<PlanSvg d={d} k={5} />)).toContain('>Konzept von Hand · keine Änderungen</text>')
    expect(konzeptZeile(gleich.aufteilung!, segmentBerichtDaten(gleich, heuteG(gleich), 'bern', undefined, nr))).toBe('Konzept von Hand · gilt wörtlich im Segment · Fehlmass in Segment 1.1')
  })
})

// Codeprüfung 16.11.2026 (VC13): unberührte Kopie aus einem älteren Fall (Spuren ohne Richtung) gilt als Start
describe('herkunftVon: ältere Planungen ohne Feld herkunft', () => {
  it('vergleicht nach Art und Breite', () => {
    const start = { teile: [{ art: 'Trottoir' as const, breite: 2 }, { art: 'Fahrspur' as const, breite: 4.5, richtung: 'B' as const }, { art: 'Fahrspur' as const, breite: 4.5, richtung: 'A' as const }, { art: 'Trottoir' as const, breite: 2 }] }
    const alt = { teile: [{ art: 'Trottoir' as const, breite: 2 }, { art: 'Fahrspur' as const, breite: 4.5 }, { art: 'Fahrspur' as const, breite: 4.5 }, { art: 'Trottoir' as const, breite: 2 }] }
    expect(herkunftVon(alt, start)).toBe('start')
    expect(herkunftVon({ teile: [...alt.teile.slice(0, 3), { art: 'Trottoir' as const, breite: 2.5 }] }, start)).toBe('hand')
  })
})
