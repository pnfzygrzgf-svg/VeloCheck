// Änderungsplan im PlanSvg (seit 13.11.2026, Plan «Drei Pläne», P3; seit 13.11.2026, Prüfung Änderungsplan: nur Linien nach Status, Legende als Tabelle)
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { NEU_ROT, PlanSvg, WEG_OLIVE, Zeichenerklaerung, type PlanDaten } from './Bestandsplan'
import { abwicklung, type PlanFlaeche } from './bestand'
import { kurzbilanz, parkbilanz, querschnittAenderungen } from './aenderungen'
import type { Teil } from './aufteilung'

// Gerade Achse 100 m, Fahrbahn ±5 m; heute Parkierung beidseits, Planung: Parkierung A wird Velostreifen A 2,00, Spuren 3,00 → 3,00
const ab = abwicklung([[[2600000, 1200000], [2600100, 1200000]]])
const raender = [{ s: 0, links: -5, rechts: 5 }, { s: 100, links: -5, rechts: 5 }]
const heute: Teil[] = [{ art: 'Parkierung', breite: 2 }, { art: 'Fahrspur', breite: 3 }, { art: 'Fahrspur', breite: 3 }, { art: 'Parkierung', breite: 2 }]
const plan: Teil[] = [{ art: 'Parkierung', breite: 2 }, { art: 'Fahrspur', breite: 3 }, { art: 'Fahrspur', breite: 2.5 }, { art: 'Velostreifen', breite: 2.5 }]
const parkA: PlanFlaeche = { art: 'park', ringe: [[[20, 3], [50, 3], [50, 5], [20, 5], [20, 3]]], anzahl: 5 }
const parkB: PlanFlaeche = { art: 'park', ringe: [[[20, -5], [50, -5], [50, -3], [20, -3], [20, -5]]], anzahl: 5 }
// seit 13.11.2026 (Prüfung Änderungsplan): ein Feld der Seitenstrasse neben der Fahrbahn (Mitte q 13 > Bord 5 + 1) bleibt
const parkSeitenstr: PlanFlaeche = { art: 'park', ringe: [[[60, 12], [80, 12], [80, 14], [60, 14], [60, 12]]], anzahl: 4 }
const aenderungen = querschnittAenderungen(heute, plan)
const parkWeg = { A: parkbilanz([parkA, parkB], 'A', true), B: [] }
const daten = (modus?: PlanDaten['modus']): PlanDaten => ({
  ab, flaechen: [], park: [parkA, parkB, parkSeitenstr], raender, osm: null, ...(modus ? { modus, planung: modus !== 'bestand' } : {}),
  segmente: [{ id: 1, wayId: 1, name: 'Teststrasse', s0: 0, s1: 100, nr: '1.1', ausgang: modus ? plan : heute,
    ...(modus === 'aenderung' ? { aenderungen, ausgangHeute: heute, parkWeg, kurzbilanz: kurzbilanz(aenderungen, parkWeg) } : {}) }],
})

// Seit 13.11.2026 (Prüfung Änderungsplan): nur Linien nach Status, keine Flächen und keine Schraffur; aufgehobene Parkfelder als
// oliver Umriss; rote Stufen ohne Klammerwert (altes Mass im Tooltip); Kurzbilanz mit Kurznamen; Zeichenerklärung als Tabelle
const anzahl = (h: string, muster: RegExp) => (h.match(muster) ?? []).length
describe('PlanSvg im Modus «aenderung»', () => {
  const html = renderToStaticMarkup(<PlanSvg d={daten('aenderung')} k={5} />)
  it('keine Flächen: weder Schraffur noch rote oder gelb-olive Bänder, auch nicht mit dem Schalter «Bänder»', () => {
    expect(html).not.toContain('plan-weg"')
    expect(html).not.toContain('url(#plan-weg)')
    expect(html).not.toContain('plan-neu')
    expect(html).not.toContain('fill-opacity="0.1"')
    expect(html).not.toMatch(new RegExp(`<polygon[^>]*fill="${NEU_ROT}"`))
  })
  it('Linienwerk nach Status: Velostreifen-Linie neu rot (1/1 m), Grenze der entfernten Parkierung gelb-olive gestrichelt 3/3 m', () => {
    expect(html).toMatch(new RegExp(`class="plan-linie plan-linie-velo"[^>]*stroke="${NEU_ROT}"[^>]*stroke-dasharray="5.0 5.0"`))
    // seit 13.11.2026 abends keine Entfernen-Linie für die Parkierung (die Felder tragen das Entfernen); hier wird nur die Parkierung A entfernt
    expect(anzahl(html, new RegExp(`class="plan-weg-linie"[^>]*stroke="${WEG_OLIVE}"[^>]*stroke-dasharray="15.0 15.0"`, 'g'))).toBe(0)
    // Velo-Piktogramm des neuen Velostreifens rot
    expect(html).toMatch(new RegExp(`class="plan-velo"[^>]*stroke="${NEU_ROT}"`))
  })
  it('aufgehobene Parkfelder nur in der Fahrbahn: oliver Umriss ohne Füllung und ohne «blau»; Seitenstrasse bleibt', () => {
    expect(anzahl(html, /class="plan-park-weg"/g)).toBe(1)
    expect(html).toMatch(new RegExp(`class="plan-park-weg"[^>]*fill="none" stroke="${WEG_OLIVE}" stroke-width="0.8"`))
    expect(anzahl(html, /class="plan-park-text"[^>]*>blau</g)).toBe(2)   // Seite B und Seitenstrasse, nicht das aufgehobene Feld
  })
  it('Masse: Breite geändert rot ohne Klammerwert, altes Mass als Tooltip; Längsmass «30,00 · − 5 PP» gelb-olive', () => {
    expect(html).toMatch(new RegExp(`fill="${NEU_ROT}"[^>]*><title>heute 3,00 m, neu 2,50 m</title>2,50<`))
    expect(html).not.toContain('(3,00)')
    expect(html).toMatch(new RegExp(`fill="${WEG_OLIVE}"[^>]*>30,00 · − 5 PP<`))
    expect(html).toContain('>30,00 · 5 PP<')   // Seite B bleibt, schwarz wie heute
  })
  it('Kopfzeile mit der Kurzbilanz statt des Status', () => {
    expect(html).toContain('− 5 PP A · + VS A 2,50 · FS A 3,00 → 2,50 · − P A')
    expect(html).toContain('aria-label="Änderungsplan des Abschnitts von oben"')
  })
  it('Bestand und Planung: ohne Linien des Entfernens, ohne aufgehobene Felder und ohne rote Masse', () => {
    for (const m of [undefined, 'planung'] as const) {
      const h = renderToStaticMarkup(<PlanSvg d={daten(m)} k={5} />)
      expect(h).not.toContain('plan-weg-linie')
      expect(h).not.toContain('plan-park-weg')
      expect(h).not.toMatch(new RegExp(`<text[^>]*fill="${NEU_ROT}"`))
    }
  })
  it('Zeichenerklärung: im Änderungsplan eine Tabelle Bestehend / Neu / Entfernen × Linie, Parkfeld, Mass oben, sonst nicht', () => {
    const z = renderToStaticMarkup(<Zeichenerklaerung modus="aenderung" />)
    expect(z).toContain('class="plan-legende-tabelle"')
    expect(z).toMatch(/<th>Linie<\/th><th>Parkfeld<\/th><th>Mass<\/th>/)
    expect(z.indexOf('>Bestehend<')).toBeLessThan(z.indexOf('>Neu<'))
    expect(z.indexOf('>Neu<')).toBeLessThan(z.indexOf('>Entfernen<'))
    expect(z.indexOf('>Entfernen<')).toBeLessThan(z.indexOf('Linien'))
    expect(z).toMatch(new RegExp(`stroke="${WEG_OLIVE}"[^>]*stroke-dasharray="3 3"`))
    expect(z).not.toContain('legende-weg')
    expect(renderToStaticMarkup(<Zeichenerklaerung />)).not.toContain('Entfernen')
  })
})

// V1 (14.11.2026, Entscheide des Nutzers): Verbreiterung wie an der Laubeggstrasse, alle Elemente mit geänderter Breite. Die bestehende
// Linie, die wegfällt, gelb-olive gestrichelt, die neue rot; eine Linie, deren Lage gleich bleibt (unter 5 cm), nicht doppelt; die
// Breiten von heute als zweite, gelb-olive Kette an den Linien von heute (ohne Klammern)
describe('V1: Verbreiterung im Änderungsplan', () => {
  const raenderV = [{ s: 0, links: -4.9, rechts: 4.9 }, { s: 100, links: -4.9, rechts: 4.9 }]
  const heuteV: Teil[] = [{ art: 'Velostreifen', breite: 1.54 }, { art: 'Fahrspur', breite: 3.35, richtung: 'B' }, { art: 'Fahrspur', breite: 3.25, richtung: 'A' },
    { art: 'Velostreifen', breite: 1.6 }]
  const planV: Teil[] = [{ art: 'Velostreifen', breite: 1.8 }, { art: 'Fahrspur', breite: 3.1, richtung: 'B' }, { art: 'Fahrspur', breite: 3.1, richtung: 'A' },
    { art: 'Velostreifen', breite: 1.8 }]
  const aenV = querschnittAenderungen(heuteV, planV)
  const dV: PlanDaten = { ab, flaechen: [], park: [], raender: raenderV, osm: null, modus: 'aenderung', planung: true,
    segmente: [{ id: 1, wayId: 1, name: 'Laubeggstrasse', s0: 0, s1: 100, nr: '1.1', ausgang: planV, aenderungen: aenV, ausgangHeute: heuteV,
      parkWeg: { A: [], B: [] }, kurzbilanz: kurzbilanz(aenV, { A: [], B: [] }) }] }
  const h = renderToStaticMarkup(<PlanSvg d={dV} k={5} />)
  it('alle vier Elemente «breite»', () => expect(aenV.map(a => a.status)).toEqual(['breite', 'breite', 'breite', 'breite']))
  it('Linien von heute gelb-olive gestrichelt an den Grenzen Velostreifen–Fahrspur (q −3,36 und 3,24); die Mittellinie (−0,01 → 0,00) nicht doppelt', () => {
    expect(anzahl(h, new RegExp(`class="plan-weg-linie"[^>]*stroke="${WEG_OLIVE}"[^>]*stroke-dasharray="15.0 15.0"`, 'g'))).toBe(2)
    // die neuen Velostreifenlinien rot
    expect(anzahl(h, new RegExp(`class="plan-linie plan-linie-velo"[^>]*stroke="${NEU_ROT}"`, 'g'))).toBeGreaterThanOrEqual(2)
  })
  it('Masse von heute als gelb-olive Kette (1,54 · 3,35 · 3,25 · 1,60), die Kette der Planung rot (1,80 · 3,10 · 3,10 · 1,80)', () => {
    expect(anzahl(h, /class="plan-mass-heute"/g)).toBe(4)
    for (const z of ['1,54', '3,35', '3,25', '1,60']) expect(h).toMatch(new RegExp(`fill="${WEG_OLIVE}"[^>]*><title>heute ${z} m</title>${z}<`))
    expect(h).not.toContain('(1,54)')
    expect(h).toMatch(new RegExp(`fill="${NEU_ROT}"[^>]*><title>heute 1,54 m, neu 1,80 m</title>1,80<`))
  })
  it('ohne Änderung (Planung = heute) keine Kette von heute und keine Linien von heute', () => {
    const a0 = querschnittAenderungen(heuteV, heuteV)
    const h0 = renderToStaticMarkup(<PlanSvg d={{ ...dV, segmente: [{ ...dV.segmente[0], ausgang: heuteV, aenderungen: a0, kurzbilanz: kurzbilanz(a0, { A: [], B: [] }) }] }} k={5} />)
    expect(h0).not.toContain('plan-mass-heute')
    expect(h0).not.toContain('plan-weg-linie')
  })
})
