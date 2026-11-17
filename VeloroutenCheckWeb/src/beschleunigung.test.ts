// Beschleunigungen vom 17.11.2026: dieselben Ergebnisse wie vorher, nur weniger oft gerechnet
import { describe, expect, it } from 'vitest'
import { zeitText } from './datenstand'
import { bordkanten } from './breitenmessung'
import { alsKartenObjekt, avEbenenObjekt } from './ebenen'
import { zuLv95, zuWgs, type P } from './lv95'
import type { AvFlaeche } from './av'
import { vergleich, vergleichBasis, vergleichZahl, zahlDe } from './intl'

describe('Beschleunigungen ohne andere Ergebnisse', () => {
  it('Vergleicher und Zahlenformat wie localeCompare bzw. toLocaleString', () => {
    const w = ['Zürich', 'zug', 'Ägerten', 'Aare', 'Bern 10', 'Bern 9', 'öV-Linien', 'Ost', 'Ebene 2', 'ebene 10', 'É', 'e']
    const sig = (x: number) => Math.sign(x)
    for (const a of w) for (const b of w) {
      expect(sig(vergleich(a, b))).toBe(sig(a.localeCompare(b, 'de-CH')))
      expect(sig(vergleichZahl(a, b))).toBe(sig(a.localeCompare(b, 'de-CH', { numeric: true })))
      expect(sig(vergleichBasis(a, b))).toBe(sig(new Intl.Collator('de-CH', { sensitivity: 'base', numeric: true }).compare(a, b)))
    }
    for (const n of [0, 7, 1234, 8400, 12345678, -950, 3.5]) expect(zahlDe(n)).toBe(n.toLocaleString('de-CH'))
  })
  it('zeitText schreibt wie toLocaleString, auch bei ungültigem Datum', () => {
    const alt = (x: string | number) => new Date(x).toLocaleString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    for (const x of [0, 1794943468643, '2026-11-17T19:02:06.337Z', '2026-03-01', 'kein Datum', NaN]) expect(zeitText(x as string | number)).toBe(alt(x as string | number))
  })
  it('bordkanten: gleiche Liste gibt dasselbe Ergebnis, eine gewachsene Liste wird neu gerechnet', () => {
    const f = (art: string, r: P[]) => ({ art, ringe: [r] }) as unknown as AvFlaeche
    const av = [f('Strasse_Weg', [[0, 0], [20, 0], [20, 7], [0, 7], [0, 0]]), f('Trottoir', [[0, 7], [20, 7], [20, 9], [0, 9], [0, 7]])]
    const a = bordkanten(av)
    expect(bordkanten(av)).toBe(a)
    expect(bordkanten([...av])).toEqual(a)
    av.push(f('Strasse_Weg', [[20, 0], [40, 0], [40, 7], [20, 7], [20, 0]]))
    const b = bordkanten(av)
    expect(b).not.toBe(a)
    expect(b).toEqual(bordkanten([...av]))
  })
  it('AV-Fläche auf der Karte: die Originalkoordinaten; hin und zurück gerechnet wichen sie um rund 1 mm ab', () => {
    const ring: P[] = [[2600100.12, 1199900.34], [2600120.5, 1199900.9], [2600118.2, 1199912.7], [2600100.12, 1199900.34]]
    const fl = { art: 'Strasse_Weg', ringe: [ring] }
    const o = avEbenenObjekt(fl, 'Bern', 'av-strasse', 0.3)
    expect(avEbenenObjekt(fl, 'Bern', 'av-strasse', 0.3)).toBe(o)
    expect(avEbenenObjekt(fl, 'Luzern', 'av-strasse', 0.3).text).toContain('Stadt Luzern')
    const k = alsKartenObjekt(o)
    expect(alsKartenObjekt(o)).toBe(k)
    expect('ringeLv' in k).toBe(false)
    const zurueck = ring.map(p => { const w = zuWgs(p[0], p[1]); return zuLv95(w.lat, w.lon) })
    k.ringe![0].forEach((p, i) => { expect(Math.abs(p[0] - zurueck[i][0])).toBeLessThan(0.005); expect(Math.abs(p[1] - zurueck[i][1])).toBeLessThan(0.005); expect(p).toEqual(ring[i]) })
    expect(o.ringe![0][0].lat).toBeCloseTo(zuWgs(ring[0][0], ring[0][1]).lat, 12)
  })
})
