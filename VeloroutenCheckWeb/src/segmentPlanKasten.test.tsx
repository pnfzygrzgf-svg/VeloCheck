// Darstellung der Planung je Segment (seit 12.11.2026, Etappe E6): Kasten «Planung je Segment» und Abdeckung im Vorschlagskasten,
// ohne Browser (renderToStaticMarkup). Muster der Segmente wie segmentplanung.test.ts (Marienstrasse, fünf Segmente).
import { describe, it, expect, vi } from 'vitest'
// Planung.tsx zieht über VeloMap.tsx Leaflet nach, das ohne Browser (window) nicht lädt; gebraucht werden nur die Farben
vi.mock('./VeloMap', () => ({ AV_FARBEN: {}, PARK_FARBE: '#000', PARKVERBOT_FARBE: '#000', ZWEIRAD_FARBE: '#000' }))
// Info.tsx liest seinen Zustand mit useSyncExternalStore ohne Server-Schnappschuss; die Elementliste (AufteilungPlanen) braucht ihn nicht
vi.mock('./Info', () => ({ default: () => null, infoText: (t: unknown) => t }))
import { renderToStaticMarkup } from 'react-dom/server'
import { SegmentPlanKasten, auswahlAnwenden, auswahlFeld } from './SegmentPlanKasten'
import { AufteilungPlanen, VorschlagKasten } from './Planung'
import { heuteJeSegment, planungAllerSegmente, type SegmentEingabe, type SegmentHeute } from './segmentplanung'
import { candToSection, type Section } from './strecke'
import type { Aufteilung, Teil } from './aufteilung'
import type { SegmentZeile } from './SegmentTabelle'
import type { Cand } from './VeloMap'
import type { AbschnittErgebnis } from './bewertung'

const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
const pt = (xM: number) => ({ lat: 47, lon: 7.4 + xM * M_LON })
const cand = (id: number, x0: number, x1: number): Cand =>
  ({ id, wayId: 1000 + id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [pt(x0), pt(x1)], selected: true })
const zeile = (c: Cand): SegmentZeile => ({ c, sec: candToSection(c, true), aWay: 'rechts' })
const LAENGEN = [[0, 59], [59, 150], [150, 315], [315, 520], [520, 754]]
const abschnitt = (extra: Partial<Section> = {}): Section => {
  const s = candToSection(cand(1, 0, 754), true)
  return { ...s, dtv: 3000, speed: 30, routentyp: 'Velohauptroute', fahrbahnbreite: 11, trottoir: { a: 2, b: 2 }, heuteBestaetigt: true,
    quelle: { ...s.quelle, dtv: 'amtlich', speed: 'amtlich', routentyp: 'amtlich', fahrbahnbreite: 'av' }, ...extra }
}
const segmente = (sec: Section, fbs: number[]): SegmentEingabe[] => fbs.map((fb, i) => {
  const c = cand(10 + i, LAENGEN[i][0], LAENGEN[i][1])
  const h = heuteJeSegment(sec, zeile(c), { fahrbahn: fb, trottoir: { a: 2, b: 2 }, insel: null }, 'bern')
  return { candId: c.id, len: c.len, sec: h.sec, a0: h.a0 }
})
const vs = (b: number): Teil => ({ art: 'Velostreifen', breite: b })
// herkunft 'vorschlag' seit 14.11.2026 (Plan Ablauf Bestand/Planung K4): ein übernommener Vorschlag passt sich je Segment an
const planVs = (b: number): Aufteilung =>
  ({ fahrbahn: 11, teile: [{ art: 'Trottoir', breite: 2 }, vs(b), { art: 'Fahrspur', breite: 3 }, { art: 'Fahrspur', breite: 3 }, vs(b), { art: 'Trottoir', breite: 2 }], herkunft: 'vorschlag' })
const nummern = new Map([10, 11, 12, 13, 14].map((id, i) => [id, `1.${i + 1}`] as [number, string]))

describe('Kasten «Planung je Segment» (SegmentPlanKasten)', () => {
  it('je Segment eine Zeile mit Nummer, way, Status und Noten; die Abweichung nennt den Grund', () => {
    const sec = abschnitt({ aufteilung: planVs(2.5) })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const plaene = planungAllerSegmente(sec, sg)!
    const html = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={sg} plaene={plaene} nummern={nummern} city="bern"
      massstabCm={1500} wayIds={new Map(sg.map(x => [x.candId, 1000 + x.candId] as [number, number]))} rA={null} rB={null} />)
    expect(html).toContain('Planung je Segment (5)')
    expect(html.match(/vrc-sp-chip konzept/g)).toHaveLength(4)
    expect(html.match(/vrc-sp-chip abweichung/g)).toHaveLength(1)
    expect(html).toContain('way 1012')
    expect(html).toContain('Konzept braucht 11,00 m, Fahrbahn 10,00 m')
    expect(html).toContain('1.3')
  })
  it('ohne Konzept: Hinweis «Konzept wählen»', () => {
    const sec = abschnitt({ aufteilung: planVs(2.5) })
    const html = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={segmente(sec, [11])} plaene={null} city="bern"
      massstabCm={1500} rA={null} rB={null} />)
    expect(html).toContain('Konzept wählen')
  })
  it('Konzept erzwungen: eigener Chip', () => {
    const sec = abschnitt({ aufteilung: planVs(2.5), segmentPlanung: { 12: { variante: 'Konzept: Velostreifen beidseitig 2,50 m (erzwungen)' } } })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const html = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={sg} plaene={planungAllerSegmente(sec, sg)} city="bern"
      massstabCm={1500} rA={null} rB={null} />)
    expect(html).toContain('vrc-sp-chip erzwungen')
    expect(html).toContain('Konzept erzwungen')
  })
  it('aufgeklappt: Bilanz mit Fehlmass, Prüfung je Element, Varianten mit «Diese Variante» und «Automatisch»', () => {
    const sec = abschnitt({ aufteilung: planVs(2.5), segmentPlanung: { 12: { variante: 'Konzept: Velostreifen beidseitig 2,50 m (erzwungen)' } } })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const html = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={sg} plaene={planungAllerSegmente(sec, sg)} city="bern"
      massstabCm={1500} rA={null} rB={null} aufgeklappt={[12]} onPlanungPatch={() => {}} />)
    expect(html).toContain('Es fehlen 1,00 m Fahrbahn')
    expect(html).toContain('#fef2f2')   // Bilanz rot
    expect(html).toContain('Varianten dieses Segments')
    expect(html).toContain('Diese Variante')
    expect(html).toContain('Automatisch')
    expect(html).not.toContain('>Konzept erzwingen<')   // schon erzwungen
  })
})

describe('Vorschlagskasten mit Abdeckung je Zeile', () => {
  it('Vorschlag = erste Variante mit Platz in allen Segmenten, mit Hinweis auf die Rangfolge davor', () => {
    const sec = abschnitt({ aufteilung: { fahrbahn: 11, teile: [] } })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const html = renderToStaticMarkup(<VorschlagKasten section={sec} a={sec.aufteilung!} onChange={() => {}} city="bern" segmente={sg} />)
    expect(html).toContain('Konzept für den Abschnitt')
    expect(html).toContain('passt in allen Segmenten')
    expect(html).toContain('passt in 4 von 5 Segmenten (589 von 754 m)')
    expect(html).toContain('Vorgeschlagen, weil in allen Segmenten möglich; in der Rangfolge davor:')
  })
})

// Planung je Segment von Hand (seit 12.11.2026, Etappe E8): «Von Hand anpassen» im Segmentkasten, «Automatisch» löscht die
// Planung von Hand wieder; der Umschalter «Elemente bearbeiten» richtet die Elementliste auf das Konzept oder auf ein Segment.
describe('Planung je Segment von Hand', () => {
  const segHeute = (sec: Section, fbs: number[]): SegmentHeute[] => fbs.map((fb, i) => {
    const c = cand(10 + i, LAENGEN[i][0], LAENGEN[i][1])
    return { z: zeile(c), heute: heuteJeSegment(sec, zeile(c), { fahrbahn: fb, trottoir: { a: 2, b: 2 }, insel: null }, 'bern'), avGeladen: true }
  })
  const hand: Aufteilung = { fahrbahn: 10, teile: [{ art: 'Trottoir', breite: 2 }, vs(1.8), { art: 'Fahrspur', breite: 3.2 }, { art: 'Fahrspur', breite: 3.2 }, vs(1.8), { art: 'Trottoir', breite: 2 }] }
  const leer = { note: null } as unknown as AbschnittErgebnis

  it('Segmentkasten: «Von Hand anpassen» je Segment; mit Planung von Hand Status «von Hand» und «Automatisch»', () => {
    const sec = abschnitt({ aufteilung: planVs(2.5), segmentPlanung: { 12: { aufteilung: hand } } })
    const sg = segmente(sec, [11, 11, 10, 11, 11])
    const plaene = planungAllerSegmente(sec, sg)!
    const auf = { section: sec, segmente: sg, plaene, nummern, city: 'bern' as const, massstabCm: 1500, rA: null, rB: null,
      onPlanungPatch: () => {}, onHandAnpassen: () => {}, onAutomatisch: () => {} }
    const html = renderToStaticMarkup(<SegmentPlanKasten {...auf} aufgeklappt={[11, 12]} bearbeitet={12} />)
    expect(html.match(/vrc-sp-chip hand/g)).toHaveLength(1)
    expect(html.match(/>Von Hand anpassen</g)).toHaveLength(2)   // Segment 1.2 (Konzept) und 1.3 (von Hand)
    // nur beim Segment von Hand: Knopf in den Einzelheiten und Eintrag im Auswahlfeld der Zeile (seit 13.11.2026, Z4)
    expect(html.match(/<button[^>]*>Automatisch</g)).toHaveLength(1)
    expect(html.match(/<option value="automatisch">Automatisch</g)).toHaveLength(1)
    expect(html).toContain('Die Planung dieses Segments ist von Hand geändert.')
    expect(html).toContain('in der Liste oben')
    // ohne Rückruf kein Knopf (z. B. im Bericht)
    const ohne = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={sg} plaene={plaene} city="bern" massstabCm={1500} rA={null} rB={null} aufgeklappt={[11, 12]} />)
    expect(ohne).not.toContain('Von Hand anpassen')
    expect(ohne).not.toContain('>Automatisch<')
    expect(ohne).not.toContain('<select')
  })

  // seit 14.11.2026 (Plan Ablauf Bestand/Planung K3, Entscheid 3) ohne «Heute je Segment»: der Querschnitt von heute wird im Reiter «Bestand» bearbeitet
  it('Umschalter «Elemente bearbeiten»: Konzept und Segment von Hand; die Liste zeigt die Planung des Segments', () => {
    const sec = abschnitt({ aufteilung: planVs(2.5), segmentPlanung: { 12: { aufteilung: hand } } })
    const sh = segHeute(sec, [11, 11, 10, 11, 11])
    const props = { section: sec, heute: leer, city: 'bern' as const, rA: null, rB: null, onChange: () => {},
      onHeuteBestaetigt: () => {}, onPlanungPatch: () => {}, segmente: sh, segmentNummern: nummern }
    const konzept = renderToStaticMarkup(<AufteilungPlanen {...props} />)
    expect(konzept).toContain('Elemente bearbeiten:')
    expect(konzept).toMatch(/aria-pressed="true"[^>]*>Konzept \(Abschnitt\)</)
    expect(konzept).toMatch(/aria-pressed="false"[^>]*>Segment 1\.3 \(von Hand\)</)
    expect(konzept).not.toContain('Heute je Segment')
    const segment = renderToStaticMarkup(<AufteilungPlanen {...props} listeStart={{ candId: 12 }} />)
    expect(segment).toMatch(/aria-pressed="true"[^>]*>Segment 1\.3 \(von Hand\)</)
    expect(segment).toContain('Die Liste bearbeitet die Planung von Segment 1.3')
    expect(segment).toContain('Beide Skizzen zeigen Segment 1.3 (way 1012, 165 m)')   // die Skizzen selbst zeichnet erst der Browser
    expect(segment).toContain('Segment 1.3: ')            // Bilanz des Segments
    expect(segment).toMatch(/value="3,20?"/)              // Breite der Fahrspur aus der Planung von Hand
    // ohne Planung von Hand fällt die Liste aufs Konzept zurück und der Umschalter kennt kein Segment
    const zurueck = renderToStaticMarkup(<AufteilungPlanen {...props} section={{ ...sec, segmentPlanung: undefined }} listeStart={{ candId: 12 }} />)
    expect(zurueck).not.toContain('(von Hand)')
    // ohne Segment von Hand gibt es seit 14.11.2026 keinen Umschalter mehr (die Liste «heute» ist im Reiter «Bestand»)
    expect(zurueck).not.toContain('Elemente bearbeiten:')
    // «Heute» ist der Musterquerschnitt (längstes Segment 1.5, 234 m; Entscheid 9)
    expect(zurueck).toContain('«Heute» ist der Musterquerschnitt des Abschnitts: Segment 1.5 (way 1014, 234 m, das längste)')
  })

  // seit 14.11.2026 ohne Liste «heute» (ein Abschnitt von Hand hat keinen Querschnitt von heute von Hand mehr, Entscheid 6)
  it('Abschnitt von Hand (ohne Segmente): ohne Segmentleiste, Segmentkasten und Umschalter; die Liste bearbeitet die Planung', () => {
    const sec = { ...abschnitt({ aufteilung: planVs(2.5) }), candIds: undefined }
    const html = renderToStaticMarkup(<AufteilungPlanen section={sec} heute={leer} city="bern" rA={null} rB={null} onChange={() => {}}
      onHeuteBestaetigt={() => {}} onPlanungPatch={() => {}} listeStart={{ candId: 12 }} />)
    expect(html).toContain('Zuerst einen Abschnitt auf der Karte wählen')
    expect(html).not.toContain('Elemente bearbeiten:')
    expect(html).not.toContain('Heute (Ausgangslage)')
    expect(html).toMatch(/aria-label="Element 3"/)
    expect(html).not.toContain('Planung je Segment')
    expect(html).not.toContain('vrc-seg-leiste')
    expect(html).not.toContain('(von Hand)')
  })
})

// Variantenwahl sichtbar (seit 13.11.2026, Plan «Zwei Ansichten», Etappe Z4): Auswahlfeld in der Segmentzeile, Aufklappen von aussen.
// Ohne Browser (kein jsdom): das Auswahlfeld wird gerendert geprüft, die Wahl über auswahlAnwenden (derselbe Weg wie onChange).
describe('Auswahlfeld in der Segmentzeile', () => {
  const sec = abschnitt({ aufteilung: planVs(2.5) })
  const sg = segmente(sec, [11, 11, 10, 11, 11])
  const plaene = planungAllerSegmente(sec, sg)!
  const p12 = plaene.find(p => p.candId === 12)!   // Abweichung (Konzept ohne Platz)
  const p11 = plaene.find(p => p.candId === 11)!   // Konzept passt

  it('Kopf ist kein <button> mehr: Aufklapp-Knopf und Auswahlfeld nebeneinander, Konzept zuerst, Varianten mit Note', () => {
    const html = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={sg} plaene={plaene} nummern={nummern} city="bern"
      massstabCm={1500} rA={null} rB={null} onPlanungPatch={() => {}} onHandAnpassen={() => {}} />)
    expect(html).toContain('<div class="vrc-sp-kopf">')
    expect(html).toMatch(/<button type="button" class="vrc-sp-auf" aria-expanded="false"/)
    expect(html.match(/<select class="vrc-sp-wahl"/g)).toHaveLength(5)
    const sel = html.match(/<select[^>]*aria-label="Planung Segment 1\.3"[^>]*>(.*?)<\/select>/)
    expect(sel).not.toBeNull()
    const opts = [...sel![1].matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]])
    expect(opts[0][0]).toBe('konzept')
    expect(opts[0][1]).toMatch(/^Konzept: .* · Note \d,\d · ohne Platz, erzwingen$/)
    expect(opts[1][1]).toMatch(/ · Note \d,\d$/)
    expect(opts[opts.length - 1]).toEqual(['hand', 'Von Hand anpassen …'])
    // gewählt ist die automatische Abweichung (die erste Variante nach dem Konzept)
    const f = auswahlFeld(p12, { hand: true })!
    expect(f.wert).toBe('v1')
    expect(auswahlFeld(p11, {})!.wert).toBe('konzept')
    expect(auswahlFeld(p11, {})!.eintraege[0].text).not.toContain('ohne Platz')
  })

  it('Wahl einer Variante schreibt segmentPlanung[candId].variante', () => {
    const patch = vi.fn()
    const zweite = p12.varianten.findIndex((v, i) => i > 1 && !v.konzept)
    expect(zweite).toBeGreaterThan(1)
    auswahlAnwenden(sec, p12, `v${zweite}`, { onPlanungPatch: patch })
    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch.mock.calls[0][0].segmentPlanung[12].variante).toBe(p12.varianten[zweite].text)
  })

  it('Wahl «Konzept»: mit Platz löscht sie die Wahl, ohne Platz erzwingt sie das Konzept', () => {
    const mitWahl = { ...sec, segmentPlanung: { 11: { variante: p11.varianten[1].text } } }
    const p11w = planungAllerSegmente(mitWahl, sg)!.find(p => p.candId === 11)!
    expect(auswahlFeld(p11w, {})!.wert).toBe('v1')
    const patch = vi.fn()
    auswahlAnwenden(mitWahl, p11w, 'konzept', { onPlanungPatch: patch })
    expect(patch.mock.calls[0][0]).toEqual({ segmentPlanung: undefined })
    const patch2 = vi.fn()
    auswahlAnwenden(sec, p12, 'konzept', { onPlanungPatch: patch2 })
    expect(patch2.mock.calls[0][0].segmentPlanung[12].variante).toMatch(/\(erzwungen\)$/)
    // «Von Hand anpassen …» und «Automatisch» rufen die Rückrufe
    const hand = vi.fn(), auto = vi.fn()
    auswahlAnwenden(sec, p12, 'hand', { onHandAnpassen: hand, onAutomatisch: auto })
    auswahlAnwenden(sec, p12, 'automatisch', { onHandAnpassen: hand, onAutomatisch: auto })
    expect(hand).toHaveBeenCalledWith(12)
    expect(auto).toHaveBeenCalledWith(12)
  })

  it('aufklappen öffnet die Zeile des Segments', () => {
    const zu = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={sg} plaene={plaene} nummern={nummern} city="bern"
      massstabCm={1500} rA={null} rB={null} />)
    expect(zu).not.toContain('Heute · Segment 1.3')
    const auf = renderToStaticMarkup(<SegmentPlanKasten section={sec} segmente={sg} plaene={plaene} nummern={nummern} city="bern"
      massstabCm={1500} rA={null} rB={null} aufklappen={{ candId: 12, mal: 1 }} />)
    expect(auf.match(/aria-expanded="true"/g)).toHaveLength(1)
    expect(auf).toContain('Heute · Segment 1.3')
  })

  it('Zusammenfassung unter dem Konzept: Segmentnummern als Knöpfe, Kasten vor den Seitenzeilen, Erläuterung am Ende', () => {
    const segHeute = (s0: Section, fbs: number[]): SegmentHeute[] => fbs.map((fb, i) => {
      const c = cand(10 + i, LAENGEN[i][0], LAENGEN[i][1])
      return { z: zeile(c), heute: heuteJeSegment(s0, zeile(c), { fahrbahn: fb, trottoir: { a: 2, b: 2 }, insel: null }, 'bern'), avGeladen: true }
    })
    const html = renderToStaticMarkup(<AufteilungPlanen section={sec} heute={{ note: null } as unknown as AbschnittErgebnis} city="bern"
      rA={null} rB={null} onChange={() => {}} onHeuteBestaetigt={() => {}} onPlanungPatch={() => {}}
      segmente={segHeute(sec, [11, 11, 10, 11, 11])} segmentNummern={nummern} />)
    expect(html).toMatch(/Abweichungen: <span><button type="button" class="vrc-sp-sprung"[^>]*>1\.3<\/button>/)
    expect(html).toContain('Einzelheiten im Kasten darunter.')
    const iKasten = html.indexOf('Planung je Segment (5)'), iErl = html.indexOf('Was geprüft wird, Annahmen und Quellen')
    const iSeiten = html.indexOf('Beide Seiten:')
    expect(iKasten).toBeGreaterThan(html.indexOf('Einzelheiten im Kasten darunter.'))
    expect(iSeiten).toBeGreaterThan(iKasten)
    expect(iErl).toBeGreaterThan(iSeiten)
  })
})
