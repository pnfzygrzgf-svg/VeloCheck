// ── Änderungen je Segment: Querschnitt heute gegen Planung (seit 13.11.2026, Plan «Drei Pläne», P1) ─────────────────────
// Zweck: der Änderungsplan (Plan 3, Bestandsplan.PlanSvg im Modus 'aenderung') zeigt wie das Berner Plandossier, was bleibt
// (schwarz), was neu ist (rot) und was entfernt wird (gelb-olive). Dafür hier der Vergleich Element für Element, die
// Parkfeldgruppen, die mit der Planung wegfallen, und eine Kurzbilanz für die Kopfzeile je Segment. Reine Rechnung ohne
// React (aenderungen.test.ts).
import { linksDerMitte, TEIL_LABEL, type Teil, type TeilArt } from './aufteilung'
import { parkfeldgruppen, parkSeite, type ParkGruppe, type PlanFlaeche } from './bestand'
import { numDE } from './csv'
import { TEIL_KURZ } from './vermassung'

export type AenderungStatus = 'gleich' | 'neu' | 'entfernt' | 'breite'
// teil: das Element der Planung (gleich, neu, breite) bzw. das von heute (entfernt); alt: das Element von heute bei gleich
// und breite; seite: A (rechts der Mitte), B (links), M (Mittelinsel, Spuren mit Gegenverkehr ohne Mittellinie);
// index: Lage des Teils in seiner Liste (Planung bzw. heute bei entfernt)
export interface Aenderung { teil: Teil; status: AenderungStatus; alt?: Teil; seite: 'A' | 'B' | 'M'; index?: number }

// Toleranz für «gleiche Breite» [m]: bis 5 cm Unterschied gilt die Breite als unverändert (Rundung der Messung)
// Codeprüfung 16.11.2026 (VC32): Vergleich in ganzen Zentimetern, genau 5 cm gilt immer als gleich (vorher je nach Gleitkommarest)
export const BREITE_TOLERANZ_M = 0.05
const SPUR = new Set<TeilArt>(['Fahrspur', 'Tram', 'Umweltspur', 'Gemeinsam', 'Kernfahrbahn', 'Velostrasse'])

// Teile mit Gegenverkehr ohne Mittellinie: ohne eigene Richtung gelten sie für beide Seiten (M)
const BEIDE = new Set<TeilArt>(['Gemeinsam', 'Kernfahrbahn', 'Velostrasse'])
// Seite eines Teils: Spuren nach ihrer Fahrtrichtung (A fährt auf Seite A; Gegenverkehr in einem Teil → M); Spuren ohne
// Richtung nach ihrer Reihenfolge (die erste Hälfte von Rand B her Seite B, die zweite Seite A, die mittlere bei ungerader
// Zahl nach der Lage), weil sich die Mitte mit neuen Elementen verschiebt (Prüfung 13.11.2026: neuer Velostreifen B schob
// beide Spuren rechts der Mitte); alles andere nach der Lage zur Fahrbahnmitte (linksDerMitte → Seite B); Mittelinsel M.
// Einbahn: alle Spuren Richtung A → Seite A.
function seiten(teile: Teil[]): ('A' | 'B' | 'M')[] {
  const links = linksDerMitte(teile)
  const ohneRichtung = teile.map((t, i) => (SPUR.has(t.art) && !BEIDE.has(t.art) && !t.richtung ? i : -1)).filter(i => i >= 0)
  const mitte = (ohneRichtung.length - 1) / 2
  return teile.map((t, i) => {
    if (t.art === 'Mittelinsel') return 'M'
    if (SPUR.has(t.art) && t.richtung) return t.richtung === 'beide' ? 'M' : t.richtung
    if (BEIDE.has(t.art)) return 'M'
    const k = ohneRichtung.indexOf(i)
    // die mittlere Spur bei ungerader Zahl (eine Spur für beide Richtungen) → M, nicht nach der Lage: ihre Mitte wandert mit
    // neuen Elementen (Prüfung 13.11.2026, Marienstrasse 2.3: eine Fahrspur 4,20 → 5,35 erschien als «− Fahrspur A · + Fahrspur B»)
    if (k >= 0) return k < mitte ? 'B' : k > mitte ? 'A' : 'M'
    return links[i] ? 'B' : 'A'
  })
}
// Schlüssel der Zuordnung: Art, bei Spuren mit Richtung (eine Spur weniger je Richtung → «entfernt»)
const schluessel = (t: Teil) => (SPUR.has(t.art) && t.richtung ? `${t.art}|${t.richtung}` : t.art)
const gleicheBreite = (a: number, b: number) =>
  (!Number.isFinite(a) && !Number.isFinite(b)) || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(Math.round(a * 100) - Math.round(b * 100)) <= Math.round(BREITE_TOLERANZ_M * 100))

// Vergleich heute → Planung. Zuordnung je Seite und Art in der Reihenfolge von Rand B nach Rand A: das n-te Element einer Art
// auf einer Seite heute gehört zum n-ten derselben Art und Seite in der Planung (getauschte Reihenfolge verschiedener Arten,
// z. B. Velostreifen innen statt aussen der Parkierung, bleibt so «gleich»). Ergebnis: die Elemente der Planung in ihrer
// Reihenfolge (gleich, breite, neu), danach die entfernten von heute in ihrer Reihenfolge.
// Beispiel: heute P 2,0 · FS 3 · FS 3 · P 2,0, Planung VS 1,8 · FS 3 · FS 3 · P 2,0 → VS neu (B), FS gleich, FS gleich,
// P gleich (A), P entfernt (B).
export function querschnittAenderungen(heute: Teil[], plan: Teil[]): Aenderung[] {
  const sh = seiten(heute), sp = seiten(plan)
  const frei = new Map<string, number[]>()   // Seite + Schlüssel → Indizes heute, noch nicht zugeordnet
  heute.forEach((t, i) => { const k = `${sh[i]}#${schluessel(t)}`; frei.set(k, [...(frei.get(k) ?? []), i]) })
  const benutzt = new Set<number>()
  const aus: Aenderung[] = plan.map((t, i) => {
    const k = `${sp[i]}#${schluessel(t)}`, liste = frei.get(k)
    const j = liste?.shift()
    if (j == null) return { teil: t, status: 'neu', seite: sp[i], index: i }
    benutzt.add(j)
    const alt = heute[j]
    return { teil: t, status: gleicheBreite(t.breite, alt.breite) ? 'gleich' : 'breite', alt, seite: sp[i], index: i }
  })
  // Zweiter Durchgang für Spuren (seit 13.11.2026, Prüfung Marienstrasse 2.2): eine Spur der Planung ohne Richtung (M) gegen
  // zwei Richtungsspuren von heute (B, A) ergab «+ FS 5,45 · − FS B · − FS A»; richtig ist eine geänderte Spur und eine
  // entfernte («FS 4,10 → 5,45 · − FS B»). Darum eine noch freie Spur gleicher Art über die Seite hinweg zuordnen (A vor B vor M).
  for (const a of aus) {
    if (a.status !== 'neu' || !SPUR.has(a.teil.art)) continue
    const j = (['A', 'B', 'M'] as const).map(se => heute.findIndex((t, i) => !benutzt.has(i) && t.art === a.teil.art && sh[i] === se)).find(i => i >= 0)
    if (j == null) continue
    benutzt.add(j)
    const alt = heute[j]
    a.status = gleicheBreite(a.teil.breite, alt.breite) ? 'gleich' : 'breite'
    a.alt = alt
  }
  heute.forEach((t, i) => { if (!benutzt.has(i)) aus.push({ teil: t, status: 'entfernt', seite: sh[i], index: i }) })
  return aus
}

// Hat der Querschnitt auf der Seite eine Parkierung (Element 'Parkierung', auch auf Trottoirniveau oder versetzt)?
export function hatParkierung(teile: Teil[], seite: 'A' | 'B'): boolean {
  const s = seiten(teile)
  return teile.some((t, i) => t.art === 'Parkierung' && s[i] === seite)
}
// Hebt die Planung die Parkierung der Seite auf? Nur, wenn heute dort eine ist und die Planung keine mehr hat (Entscheid
// 13.11.2026: AV-Parkfelder auf einer Seite, die schon heute keine Parkierung im Querschnitt hat, gehören nicht zum
// Querschnitt, z. B. Felder auf einem Platz; die Planung ändert sie nicht).
export function parkierungAufgehoben(heute: Teil[], plan: Teil[], seite: 'A' | 'B'): boolean {
  return hatParkierung(heute, seite) && !hatParkierung(plan, seite)
}

// Parkfeldgruppe, die mit der Planung wegfällt, mit dem Text des Längsmasses: «− 5 PP» (Felderzahl nur, wenn bekannt),
// sonst «Parkierung aufgehoben»; Parkverbot und Zweirad mit ihrem Namen
export interface ParkWeg extends ParkGruppe { text: string }
// Die Parkfeldgruppen der Seite, die wegfallen (weg = die Planung hebt die Parkierung der Seite auf); park: die Parkfelder
// im Bereich (Segment). Felder über die Achse (parkSeite null) bleiben. Ohne weg leer.
// Beispiel: 5 Felder mit Anzahl auf Seite A, weg → [{ s0, s1, anzahl 5, text «− 5 PP» }].
export function parkbilanz(park: PlanFlaeche[], seite: 'A' | 'B', weg: boolean): ParkWeg[] {
  if (!weg) return []
  const felder = park.filter(f => parkSeite(f) === seite)
  return parkfeldgruppen(felder, seite).map(g => ({
    ...g,
    text: g.art === 'park' ? (g.anzahlBekannt ? `− ${g.anzahl} PP` : 'Parkierung aufgehoben')
      : g.art === 'parkverbot' ? 'Parkverbot aufgehoben' : 'Zweirad aufgehoben',
  }))
}

// Kurzname eines Elements für die Kurzbilanz (seit 13.11.2026, Prüfung Änderungsplan: Kürzel wie an der Masskette, TEIL_KURZ,
// damit die Kopfzeile in schmale Segmente passt): VS, FS, P, Tr, RW, SS (Sicherheitsstreifen), TS, I (Mittelinsel) …
const KURZNAME: Partial<Record<TeilArt, string>> = { Sicherheitsstreifen: 'SS', Mittelinsel: 'I' }
export const kurzName = (art: TeilArt) => KURZNAME[art] ?? TEIL_KURZ[art] ?? TEIL_LABEL[art]
const m2 = (x: number) => numDE(x, 2)

// Kurzbilanz für die Kopfzeile je Segment (seit 13.11.2026, Prüfung Änderungsplan, kürzer): zuerst die Parkfelder, die
// wegfallen («− 56 PP» als Summe, wenn beide Seiten Felder verlieren, sonst «− 5 PP A»; mit unbekannter Felderzahl «− mind. n PP»,
// ganz ohne Zahl «− Parkfelder A»), dann neue Elemente mit Breite («+ VS A 2,50»), geänderte Breiten «alt → neu»
// («FS 4,20 → 5,50»), entfernte Elemente («− P A»). Ohne Änderung «keine Änderungen» (seit 14.11.2026, Plan Ablauf Bestand/Planung K4:
// eine Planung von Hand gleich wie heute ist eine Planung; bis dahin «keine Änderung»).
// Beispiel: Parkierung A (5 Felder) wird Velostreifen 1,80 → «− 5 PP A · + VS A 1,80 · − P A».
export function kurzbilanz(aenderungen: Aenderung[], parkWeg: { A: ParkGruppe[]; B: ParkGruppe[] }): string {
  const teile: string[] = []
  const pp = (['A', 'B'] as const).map(seite => {
    const gs = parkWeg[seite].filter(g => g.art === 'park')
    return { seite, da: gs.length > 0, n: gs.reduce((s, g) => s + (g.anzahlBekannt ? g.anzahl : 0), 0), alle: gs.every(g => g.anzahlBekannt) }
  }).filter(x => x.da)
  const ppText = (n: number, alle: boolean, seite: string) => (n > 0 ? `− ${alle ? '' : 'mind. '}${n} PP${seite}` : `− Parkfelder${seite}`)
  if (pp.length === 2) teile.push(ppText(pp[0].n + pp[1].n, pp[0].alle && pp[1].alle, ''))
  else for (const x of pp) teile.push(ppText(x.n, x.alle, ` ${x.seite}`))
  const mitSeite = (a: Aenderung) => `${kurzName(a.teil.art)}${a.seite === 'M' ? '' : ` ${a.seite}`}`
  const zahl = (x: number | undefined) => (x != null && Number.isFinite(x) ? m2(x) : '–')
  for (const a of aenderungen) if (a.status === 'neu') teile.push(`+ ${mitSeite(a)}${Number.isFinite(a.teil.breite) ? ` ${m2(a.teil.breite)}` : ''}`)
  for (const a of aenderungen) if (a.status === 'breite') teile.push(`${mitSeite(a)} ${zahl(a.alt?.breite)} → ${zahl(a.teil.breite)}`)
  for (const a of aenderungen) if (a.status === 'entfernt') teile.push(`− ${mitSeite(a)}`)
  return teile.length ? teile.join(' · ') : 'keine Änderungen'
}
