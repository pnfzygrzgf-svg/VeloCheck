// Segmenttabelle mit Umfang (seit 13.11.2026, Plan «Zwei Grundansichten», Etappe Z3): in der Ansicht «Bewerten» nur die
// Zeilen der Bewertung, in «Planen» alle Zeilen samt Querschnitt. Ohne Browser (renderToStaticMarkup, rendert auch den
// Inhalt der zugeklappten Klappe).
import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SegmentTabelle, type SegmentZeile } from './SegmentTabelle'
import { candToSection } from './strecke'
import type { Cand } from './VeloMap'

const M_LON = 1 / (111320 * Math.cos((47 * Math.PI) / 180))
const pt = (xM: number) => ({ lat: 47, lon: 7.4 + xM * M_LON })
const cand = (id: number, x0: number, x1: number): Cand =>
  ({ id, wayId: 1000 + id, ist: 'Mischverkehr', len: x1 - x0, name: 'Teststrasse', geom: [pt(x0), pt(x1)], selected: true })
const zeilen: SegmentZeile[] = [cand(1, 0, 80), cand(2, 80, 200)].map(c => ({ c, sec: candToSection(c, true), aWay: 'rechts' }))
const abschnitte = [candToSection(cand(1, 0, 200), true)]
abschnitte[0].candIds = [1, 2]

const BEWERTUNG = ['Tempo [km/h]', 'DTV [Fz/Tag]', 'Routentyp', 'Fahrbahn [m]', 'LSA']
const SEITEN = ['Führungsform B', 'Breite B [m]', 'Parkierung B', 'Haltestelle B', 'Führungsform A', 'Breite A [m]', 'Parkierung A', 'Haltestelle A']
const NUR_ALLE = ['Trottoir B [m]', 'Spuren B', 'Mittelinsel', 'Spuren A', 'Trottoir A [m]']
// Zeilentitel stehen als eigenes div mit title-Attribut (Erläuterung) und dem Titel als Text
const titel = (html: string) => [...html.matchAll(/<div[^>]*title="[^"]*"[^>]*>([^<]+)<\/div>/g)].map(m => m[1])
const zeigen = (umfang?: 'bewertung' | 'alle') => renderToStaticMarkup(
  <SegmentTabelle zeilen={zeilen} abschnitte={abschnitte} city="bern" onHand={() => {}} onHover={() => {}} umfang={umfang} aufgeklappt={false} />)

describe('SegmentTabelle: Umfang der Zeilen', () => {
  it('«bewertung» zeigt 13 Zeilen: 5 der Bewertung, je 4 für Seite B und A, ohne Trottoir, Spuren, Mittelinsel', () => {
    const html = zeigen('bewertung')
    const t = titel(html).filter(x => [...BEWERTUNG, ...SEITEN, ...NUR_ALLE].includes(x))
    expect(t).toEqual([...BEWERTUNG, ...SEITEN])
    expect(t).toHaveLength(13)
    expect(html).not.toContain('Trottoir B [m]')
    expect(html).not.toContain('Querschnitt von oben')
    expect(html).toContain('>Seite B<'); expect(html).toContain('>Seite A<')
  })
  it('«alle» (Standard) zeigt alle 18 Zeilen mit dem Querschnitt von oben', () => {
    for (const html of [zeigen('alle'), zeigen()]) {
      const t = titel(html).filter(x => [...BEWERTUNG, ...SEITEN, ...NUR_ALLE].includes(x))
      expect(t).toHaveLength(18)
      expect(t).toContain('Trottoir B [m]'); expect(t).toContain('Mittelinsel')
      expect(html).toContain('Querschnitt von oben')
    }
  })
})

describe('SegmentTabelle: Übernehmen an der Tabelle (seit 13.11.2026)', () => {
  it('zeigt den Knopf mit dem Text und den Hinweis nur mit der Prop «uebernehmen»', () => {
    const mit = renderToStaticMarkup(
      <SegmentTabelle zeilen={zeilen} abschnitte={abschnitte} city="bern" onHand={() => {}} onHover={() => {}} aufgeklappt={false}
                      uebernehmen={{ text: 'Mit diesen Werten in Strecke übernehmen (2 Segmente)', onClick: () => {} }} />)
    expect(mit).toContain('Mit diesen Werten in Strecke übernehmen (2 Segmente)')
    expect(mit).toContain('Knopf unter der Tabelle')
    const ohne = zeigen('alle')
    expect(ohne).not.toContain('Mit diesen Werten')
    expect(ohne).not.toContain('Knopf unter der Tabelle')
  })
})
