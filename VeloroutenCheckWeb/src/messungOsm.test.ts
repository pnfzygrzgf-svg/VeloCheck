// Codeprüfung 16.11.2026 (FB10, Entscheid Nutzer «Messung wartet auf OSM»): die Messung rechnet mit denselben OSM-Abzweigungen wie der
// Plan (Seiteninsel C1). Anordnung wie der Kerntest «C1» des Bordmodells: Fahrbahn N −14…5, Insel E 20…80 / N −7…−5, fast parallele Strasse
// dahinter (Knoten auf der Achse bei E 10, Arm 20° nach rechts; in (s, q) von abzweigungenVon ist q rechts positiv).
import { describe, expect, it } from 'vitest'
import { messungAbschnitt } from './messquerschnitt'
import { abwicklung, flaechenAbwickeln } from './bestand'
import { abzweigungenVon, planBord } from './planBord'

const E0 = 2600000, N0 = 1200000
const pk = (e: number, n: number): [number, number] => [E0 + e, N0 + n]
const re = (e0: number, e1: number, n0: number, n1: number): [number, number][] => [pk(e0, n0), pk(e1, n0), pk(e1, n1), pk(e0, n1)]
const ins = re(20, 80, -7, -5)
const fl = [{ art: 'Strasse_Weg', ringe: [re(-50, 150, -14, 5), ins.slice().reverse()] }, { art: 'Verkehrsinsel', ringe: [ins] },
  { art: 'Trottoir', ringe: [re(-50, 150, 5, 8)] }, { art: 'Trottoir', ringe: [re(-50, 150, -17, -14)] }]
const achsen = [[pk(0, 0), pk(100, 0)]]
const w = 20 * Math.PI / 180
const osm = { knoten: [{ id: 1, s: 10, q: 0, p: pk(10, 0), arme: [{ name: '', hw: 'residential', richtung: [Math.cos(w), Math.sin(w)] as [number, number], einbahn: false }],
  armeTotal: 3, lsa: false, name: '' }] }

describe('FB10: Messung mit den OSM-Abzweigungen', () => {
  it('ohne OSM der Bord hinter der Insel (N −14), mit OSM die Inselkante (N −5) wie im Plan', () => {
    const n = (m: ReturnType<typeof messungAbschnitt>) => m!.qs.find(q => q.s === 50)!.rechts.punkt![1] - N0
    expect(n(messungAbschnitt(achsen, fl as never))).toBeCloseTo(-14, 6)
    expect(n(messungAbschnitt(achsen, fl as never, osm))).toBeCloseTo(-5, 6)
    const ab = abwicklung(achsen)
    const pb = planBord(ab, flaechenAbwickeln(fl, f => f.art, ab, 25, 30), abzweigungenVon(osm.knoten, ab), [])!
    expect(pb.bordKante('A', 50, 0)).toBeCloseTo(5, 6)   // Plan: Seite A (rechts) an der Inselkante, q 5
  })
  it('gemerkte Messung unterscheidet mit und ohne OSM', () => {
    const a = messungAbschnitt(achsen, fl as never), b = messungAbschnitt(achsen, fl as never, osm)
    expect(a).not.toBe(b)
    expect(messungAbschnitt(achsen, fl as never, osm)).toBe(b)
  })
})
