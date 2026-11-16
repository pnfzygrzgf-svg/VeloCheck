// ── Querschnitt von heute je Segment und die Werte der Segmenttabelle (seit 14.11.2026, Plan Ablauf Bestand/Planung K3a) ──
//
// Entscheide 4 und 11: Tabelle und Querschnitt von heute sind dieselben Daten, der Querschnitt von Hand (SegmentHand.querschnitt) ist
// führend. Bis dahin waren die Werte der Tabelle (Führungsform, Breite, Parkierung, Trottoir) und die Elementliste unabhängig: eine
// Korrektur an der einen Stelle erschien nicht an der anderen, die Note las nur die Tabelle.
//
// Lesen (handWirksam): Hat das Segment einen Querschnitt von Hand, kommen die Werte von Hand je Way-Seite aus seinen Elementen:
//   Führungsform und Breite   Veloelement am Rand der Seite (aufteilung.formJeSeite, wie im Konzept); eine Seite mit Haltestellen-
//                             elementen behält ihre Form (wie abschnittMitAufteilung: der Querschnitt zeigt die Haltestelle)
//   Parkierung                ein Element «Parkierung» auf der Seite (auch auf Trottoirniveau oder versetzt)
//   Trottoir                  das äusserste Element «Trottoir» der Seite, dazu die Parkierung auf Trottoirniveau (die AV misst die
//                             Trottoirfläche samt ihr); ohne Trottoir-Element bleibt der Wert von Hand bzw. die AV
//   Spuren                    Anzahl, Richtung und Pfeile der Fahrspurelemente (nicht bei Kernfahrbahn, Fahrbahn ohne Mittellinie,
//                             Velostrasse: dort bleiben die Spuren der Tabelle)
// Die Mittelinsel liest segmentplanung.heuteJeSegment selbst (Element «Mittelinsel»); die Haltestelle bleibt in der Tabelle.
// Die Form der Quellen bzw. von Hand hält Formen, die der Querschnitt nicht unterscheidet (Radspur in Basel, Velogegenverkehr).
//
// Schreiben (handSetzen): Eine Änderung in der Tabelle an einem Segment mit Querschnitt von Hand ändert das Element: Form ersetzen,
// Breite setzen, Parkierung hinzufügen oder entfernen, Trottoirbreite, Spuren (Anzahl und Pfeile), Breite der Mittelinsel. Die
// verfügbare Fahrbahn (querschnitt.fahrbahn) bleibt (Entscheid 15); breitere Elemente ergeben ein Fehlmass, nicht mehr Fahrbahn.
// Ohne Querschnitt von Hand wie bis dahin (die automatische Ausgangslage folgt den Werten von Hand schon).

import { formJeSeite, istFahrbahnTeil, istWeg, linksDerMitte, vorgabe, WEG_TEIL, type Markierung, type Teil, type TeilArt } from './aufteilung'
import { GEGENVERKEHR_FORMEN, sollBreite, type BreitenSoll, type IstFuehrungsform, type Routentyp, type Stadt } from './fuehrungsform'
import type { SegmentHand, WaySeite } from './strecke'
import type { SegmentAv } from './segmentwerte'

type Q = NonNullable<SegmentHand['querschnitt']>
type AB = 'A' | 'B'
const RW: IstFuehrungsform = 'Radweg strassenbegleitend / Geschützter Radstreifen'
const RAND_AUSSEN = new Set<TeilArt>(['Trottoir', 'Haltestelle', 'HaltAbstand', 'HaltEinstieg', 'Gruen', 'Veloabstellplatz', 'Parklet'])
const HALT = new Set<TeilArt>(['Haltestelle', 'HaltEinstieg', 'HaltAbstand'])
const SPUR = new Set<TeilArt>(['Fahrspur', 'Tram'])
const MITTE = new Set<TeilArt>(['Fahrspur', 'Tram', 'Gemeinsam', 'Kernfahrbahn'])
const SPERRT_SPUREN = new Set<TeilArt>(['Gemeinsam', 'Kernfahrbahn', 'Velostrasse'])
const VELO = new Set<TeilArt>(['Velostreifen', 'Umweltspur', 'Velostrasse', 'Radweg'])
const r2 = (x: number) => Math.round(x * 100) / 100
const breiteVon = (t?: Teil) => (t && Number.isFinite(t.breite) ? t.breite : 0)

// Seite A/B des Querschnitts für eine Way-Seite (der Querschnitt ist in Richtung der Seite A zur Zeit der Aufnahme gespeichert)
const seiteDerWay = (q: Pick<Q, 'aWay'>, w: WaySeite): AB => (w === q.aWay ? 'A' : 'B')
// Indizes vom Rand der Seite nach innen (Seite B links, Seite A rechts)
const vomRand = (n: number, s: AB): number[] => { const xs = [...Array(n).keys()]; return s === 'B' ? xs : xs.reverse() }
// Seite jedes Elements: links der Fahrbahnmitte Seite B (wie Skizze und Plan)
const seiten = (teile: Teil[]): AB[] => linksDerMitte(teile).map(l => (l ? 'B' : 'A'))

// Fahrspuren je Seite in Fahrtrichtung der Seite (von innen nach aussen: Seite A in der Reihenfolge der Teile, Seite B umgekehrt; wie
// startAufteilung sie aus s.spuren legt). Ohne Richtung: nach der Lage, auf der Einbahn Seite A
function spurIndizes(teile: Teil[], einbahn: boolean): Record<AB, number[]> {
  // Codeprüfung 16.11.2026 (VC19): Spuren ohne Richtung nach ihrer Lage zur Mitte der FAHRSPUREN (nicht der ganzen Fahrbahn: einseitige
  // Parkierung oder ein Velostreifen verschob sie, und eine Spur von A wurde zu B)
  const x0: number[] = []
  { let x = 0; for (const t of teile) { x0.push(x); x += breiteVon(t) } }
  const spuren = teile.map((_t, i) => i).filter(i => SPUR.has(teile[i].art) && !teile[i].versetzt)
  const links = spuren.length ? Math.min(...spuren.map(i => x0[i])) : 0
  const rechts = spuren.length ? Math.max(...spuren.map(i => x0[i] + breiteVon(teile[i]))) : 0
  const mitte = (links + rechts) / 2
  const ab: Record<AB, number[]> = { A: [], B: [] }
  for (const i of spuren) {
    const t = teile[i]
    const r: AB = t.richtung === 'A' || t.richtung === 'B' ? t.richtung : einbahn ? 'A' : x0[i] + breiteVon(t) / 2 < mitte ? 'B' : 'A'
    ab[r].push(i)
  }
  return { A: ab.A, B: [...ab.B].reverse() }
}

// Werte aus den Elementen je Way-Seite (Lesen)
export interface WerteAusQuerschnitt {
  form: Partial<Record<WaySeite, { ist: IstFuehrungsform; breite: number }>>
  // Codeprüfung 16.11.2026 (VC17): Breite des Veloelements einer Seite mit Haltestellenelement (die Form bleibt, die Breite gilt)
  breiteHalt: Partial<Record<WaySeite, number>>
  // VC18: Breite des Veloelements der anderen Seite (der Streifen des Velogegenverkehrs liegt am Rand der Gegenseite)
  breiteGegenseite: Partial<Record<WaySeite, number>>
  parken: Record<WaySeite, boolean>
  trottoir: Partial<Record<WaySeite, number>>
  spuren?: { vor: Markierung[]; rueck: Markierung[] }
  insel?: number
}
export function werteAusQuerschnitt(q: Q, einbahn = false): WerteAusQuerschnitt {
  const teile = q.teile, s = seiten(teile)
  const aus: WerteAusQuerschnitt = { form: {}, breiteHalt: {}, breiteGegenseite: {}, parken: { rechts: false, links: false }, trottoir: {} }
  for (const w of ['rechts', 'links'] as const) {
    const seite = seiteDerWay(q, w)
    const meine = teile.filter((_, i) => s[i] === seite)
    const f = formJeSeite(teile, seite)
    if (!meine.some(t => HALT.has(t.art))) { if (f) aus.form[w] = { ist: f.ist, breite: f.breite } }
    else if (f && Number.isFinite(f.breite)) aus.breiteHalt[w] = f.breite
    const g = formJeSeite(teile, seite === 'A' ? 'B' : 'A')
    if (g && Number.isFinite(g.breite) && veloArt(g.ist) !== null) aus.breiteGegenseite[w] = g.breite
    aus.parken[w] = meine.some(t => t.art === 'Parkierung')
    // äusserstes Trottoir der Seite (vom Rand bis zur ersten Fahrbahnfläche) samt Parkierung auf Trottoirniveau
    for (const i of vomRand(teile.length, seite)) {
      const t = teile[i]
      // VC29: nur Elemente der eigenen Seite (ohne Fahrbahnelement las sonst jede Seite dasselbe Trottoir)
      if (istFahrbahnTeil(t) || s[i] !== seite) break
      if (t.art === 'Trottoir') {
        const park = meine.filter(x => x.art === 'Parkierung' && x.trottoirniveau).reduce((m, x) => m + breiteVon(x), 0)
        aus.trottoir[w] = r2(breiteVon(t) + park)
        break
      }
    }
  }
  if (!teile.some(t => SPERRT_SPUREN.has(t.art))) {
    const sp = spurIndizes(teile, einbahn)
    if (sp.A.length + sp.B.length > 0) {
      const mk = (xs: number[]) => xs.map(i => teile[i].markierung ?? 'keine')
      aus.spuren = q.aWay === 'rechts' ? { vor: mk(sp.A), rueck: mk(sp.B) } : { vor: mk(sp.B), rueck: mk(sp.A) }
    }
  }
  const insel = teile.find(t => t.art === 'Mittelinsel')
  if (insel) aus.insel = insel.breite
  return aus
}

// Form aus dem Querschnitt, mit der bisherigen (von Hand bzw. aus den Quellen) verträglich: der Querschnitt kennt die Radspur nur als
// Velostreifen und den Velogegenverkehr nur als Velostreifen, Fahrspur bzw. Radweg
export function formVertraeglich(ausQ: IstFuehrungsform, bisher?: IstFuehrungsform | ''): IstFuehrungsform {
  if (!bisher) return ausQ
  if (ausQ === 'Radstreifen' && bisher === 'Radspur') return 'Radspur'
  if (GEGENVERKEHR_FORMEN.includes(bisher) && (ausQ === 'Radstreifen' || ausQ === 'Mischverkehr' || ausQ === RW)) return bisher
  return ausQ
}

// Werte von Hand, wie sie gelten: mit Querschnitt von Hand die Werte aus seinen Elementen (siehe Kopf), sonst unverändert.
//   quelleIst: Form der Seite aus den Quellen (strecke.seiteAusQuellen) für die Verträglichkeit; einbahn: Spuren ohne Richtung = A
//   aus: welche Werte aus dem Querschnitt kommen («ist.rechts», «breite.links», «parken.rechts», «trottoir.links», «spuren»), für das
//   Herkunftskürzel «Q» der Tabelle
export function handWirksam(hand: SegmentHand | undefined, quelleIst?: (w: WaySeite) => IstFuehrungsform | '' | undefined,
  einbahn = false): { hand: SegmentHand | undefined; aus: Set<string> } {
  const q = hand?.querschnitt, aus = new Set<string>()
  if (!hand || !q || !q.teile.length) return { hand, aus }
  const x = werteAusQuerschnitt(q, einbahn)
  const h: SegmentHand = { ...hand }
  const br = { ...(hand.breite ?? {}) }, bg = { ...(hand.breiteGemessen ?? {}) }
  for (const w of ['rechts', 'links'] as const) {
    const f = x.form[w]
    if (f) {
      h.ist = { ...(h.ist ?? {}), [w]: formVertraeglich(f.ist, hand.ist?.[w] ?? quelleIst?.(w)) }
      aus.add(`ist.${w}`)
      delete bg[w]
      if (Number.isFinite(f.breite)) { br[w] = f.breite; aus.add(`breite.${w}`) }
      else if (GEGENVERKEHR_FORMEN.includes(h.ist[w]!)) {
        // VC18: Velogegenverkehr, auf der Seite selbst kein Streifen: der Handwert gilt, sonst der Streifen der Gegenseite
        if (!Number.isFinite(br[w] as number)) {
          const g = x.breiteGegenseite[w]
          if (g !== undefined && h.ist[w] === 'Einbahn Velogegenverkehr mit Markierung') { br[w] = g; aus.add(`breite.${w}`) } else delete br[w]
        }
      } else delete br[w]
    } else if (x.breiteHalt[w] !== undefined) { br[w] = x.breiteHalt[w]!; delete bg[w]; aus.add(`breite.${w}`) }
    h.parken = { ...(h.parken ?? {}), [w]: x.parken[w] }
    aus.add(`parken.${w}`)
    if (x.trottoir[w] !== undefined) { h.trottoir = { ...(h.trottoir ?? {}), [w]: x.trottoir[w]! }; aus.add(`trottoir.${w}`) }
  }
  if (Object.keys(br).length) h.breite = br; else delete h.breite
  if (Object.keys(bg).length) h.breiteGemessen = bg; else delete h.breiteGemessen
  if (x.spuren) { h.spuren = { vor: x.spuren.vor, rueck: x.spuren.rueck }; aus.add('spuren') }
  return { hand: h, aus }
}

// ── Schreiben ──

// Werte von Hand mit einer Änderung der Tabelle zusammenführen (bis zum 14.11.2026 in SegmentTabelle.setze): Teilobjekte je Seite
// mischen, undefined = «zurück zur Quelle» (Eintrag entfällt), leere Teilobjekte entfallen; ohne Werte undefined
const JE_SEITE = ['ist', 'spuren', 'parken', 'haltestellentyp', 'ohneHaltestelle', 'haltestelleLaenge', 'breite', 'trottoir'] as const
export function handMischen(hand: SegmentHand | undefined, patch: Partial<SegmentHand>): SegmentHand | undefined {
  const h: SegmentHand = { ...(hand ?? {}), ...patch }
  for (const k of JE_SEITE) if (patch[k]) (h as Record<string, unknown>)[k] = { ...((hand?.[k] as object | undefined) ?? {}), ...(patch[k] as object) }
  // Codeprüfung 16.11.2026 (VC25): eine Breite ohne Merkmal «gemessen» (getippt, zurück zur Quelle) nimmt das Merkmal der Seite weg
  if (patch.breite && !patch.breiteGemessen && hand?.breiteGemessen) {
    const bg = { ...hand.breiteGemessen }
    for (const w of Object.keys(patch.breite) as WaySeite[]) delete bg[w]
    h.breiteGemessen = Object.keys(bg).length ? bg : undefined
  }
  for (const k of Object.keys(h) as (keyof SegmentHand)[]) if (h[k] === undefined) delete h[k]
  for (const k of JE_SEITE) {
    const o = h[k] as Record<string, unknown> | undefined
    if (!o) continue
    for (const w of Object.keys(o)) if (o[w] === undefined) delete o[w]
    if (!Object.keys(o).length) delete h[k]
  }
  return Object.keys(h).length ? h : undefined
}

export interface TabellenKontext {
  stadt: Stadt; routentyp: Routentyp
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>
  av?: SegmentAv          // AV des Segments: «leer = zurück zur AV» beim Trottoir (a/b in Richtung der heutigen Seite A)
  einbahn?: boolean
  aWay?: WaySeite         // VC27: Way-Seite der heutigen Seite A (der Querschnitt kann mit einer anderen aufgenommen sein); ohne: wie q.aWay
}

// Element der Form (Lesen umgekehrt): null = keine eigene Velofläche (Mischverkehr, Velogegenverkehr ohne Markierung)
export function veloArt(f: IstFuehrungsform): TeilArt | null {
  if (f === 'Radstreifen' || f === 'Radspur' || f === 'Einbahn Velogegenverkehr mit Markierung') return 'Velostreifen'
  if (f === RW || f === 'Einbahn Velogegenverkehr mit baulicher Trennung') return 'Radweg'
  if (f === 'Umweltspur' || f === 'Velostrasse') return f
  return WEG_TEIL[f] ?? null
}
// Veloelement einer Seite wie formJeSeite: Index (−1 ohne) und die Stelle, an der ein neues Veloelement hingehört (innen neben
// Parkierung und Sicherheitsstreifen, aussen vor der ersten Fahrspur); wegStelle: gleich innerhalb von Trottoir, Grün, Haltestelle
function veloStelle(teile: Teil[], s: AB): { i: number; einfuegen: number; wegStelle: number } {
  let parken = false, einfuegen = s === 'B' ? 0 : teile.length, wegStelle = einfuegen, nurAussen = true
  const nach = (i: number) => (s === 'B' ? i + 1 : i)    // Stelle innen neben dem Element i
  const vor = (i: number) => (s === 'B' ? i : i + 1)     // Stelle aussen neben dem Element i
  for (const i of vomRand(teile.length, s)) {
    const t = teile[i]
    if (istWeg(t)) return { i, einfuegen, wegStelle }
    if (RAND_AUSSEN.has(t.art)) { einfuegen = nach(i); if (nurAussen) wegStelle = nach(i); continue }
    nurAussen = false
    if (t.art === 'Parkierung' && !parken) { parken = true; einfuegen = nach(i); continue }
    if (t.art === 'Sicherheitsstreifen' && parken) { einfuegen = nach(i); continue }
    if (VELO.has(t.art)) return { i, einfuegen, wegStelle }
    if (MITTE.has(t.art)) return { i: -1, einfuegen: vor(i), wegStelle }
    einfuegen = nach(i)
  }
  return { i: -1, einfuegen, wegStelle }
}
// Begleiter eines Veloelements nach innen: Pfosten am Velostreifen, Trennstreifen am Radweg
function begleiter(teile: Teil[], i: number, s: AB): number {
  const j = s === 'B' ? i + 1 : i - 1, t = teile[i], b = teile[j]
  return b && ((t.art === 'Velostreifen' && b.art === 'Pfosten') || (t.art === 'Radweg' && b.art === 'Trennstreifen')) ? j : -1
}
function formSetzen(teile0: Teil[], s: AB, f: IstFuehrungsform, ctx: TabellenKontext): Teil[] {
  const ziel = veloArt(f)
  // Codeprüfung 16.11.2026 (VC24): aus der Velostrasse wird zuerst eine Fahrbahn gleicher Breite (Fahrspuren), dann kommt das Veloelement
  // der gewählten Form dazu; vorher entfernte «Mischverkehr» die ganze Fahrbahn und «Radstreifen» machte sie zu einem 5-m-Velostreifen
  const iv = ziel === 'Velostrasse' ? -1 : teile0.findIndex(t => t.art === 'Velostrasse')
  let teile = [...teile0]
  if (iv >= 0) {
    const b = breiteVon(teile0[iv]), h = r2(b / 2)
    const spuren: Teil[] = ctx.einbahn ? [{ art: 'Fahrspur', breite: b }]
      : [{ art: 'Fahrspur', breite: h, richtung: 'B' }, { art: 'Fahrspur', breite: r2(b - h), richtung: 'A' }]
    teile = [...teile0.slice(0, iv), ...spuren, ...teile0.slice(iv + 1)]
  }
  const st = veloStelle(teile, s)
  const alt = st.i >= 0 ? teile[st.i] : null
  // Velostrasse: die ganze Fahrbahn zwischen den Rändern (Fahrspuren, Kern, Veloflächen beider Seiten in der Fahrbahn) wird eine Fläche
  if (ziel === 'Velostrasse') {
    const weg = teile.map((t, i) => (MITTE.has(t.art) || t.art === 'Velostreifen' || t.art === 'Umweltspur' || t.art === 'Pfosten' ? i : -1)).filter(i => i >= 0)
    if (!weg.length) return teile
    const breite = r2(weg.reduce((m, i) => m + breiteVon(teile[i]), 0))
    const vs: Teil = { art: 'Velostrasse', breite }
    return teile.flatMap((t, i) => (i === weg[0] ? [vs] : weg.includes(i) ? [] : [t]))
  }
  // Form ohne eigene Fläche: das Veloelement samt Begleiter entfällt
  if (!ziel) {
    if (!alt) return teile
    const b = begleiter(teile, st.i, s)
    return teile.filter((_, i) => i !== st.i && i !== b)
  }
  // Velostreifen mit Pfosten ist schon ein Radweg (geschützter Velostreifen)
  if (alt && ziel === 'Radweg' && alt.art === 'Velostreifen' && begleiter(teile, st.i, s) >= 0) return teile
  const breite = alt && Number.isFinite(alt.breite) ? alt.breite : sollBreite(f, ctx.routentyp, ctx.breiten?.[f]) ?? NaN
  const neu: Teil = { art: ziel, breite, ...(alt?.richtung && ziel !== 'Radweg' ? { richtung: alt.richtung } : {}) }
  const mitTrenn = ziel === 'Radweg' ? [{ art: 'Trennstreifen' as const, breite: vorgabe('Trennstreifen', ctx.stadt)!.wert }] : []
  const block = s === 'B' ? [neu, ...mitTrenn] : [...mitTrenn, neu]
  if (alt) {
    const b = begleiter(teile, st.i, s)
    const weg = new Set([st.i, ...(b >= 0 ? [b] : [])])
    const von = Math.min(...weg)
    return [...teile.slice(0, von), ...block, ...teile.slice(Math.max(...weg) + 1)]
  }
  // ein Weg liegt ausserhalb der Fahrbahn innerhalb von Trottoir und Grün, sonst innen neben Parkierung und Sicherheitsstreifen
  const an = WEG_TEIL[f] ? st.wegStelle : st.einfuegen
  return [...teile.slice(0, an), ...block, ...teile.slice(an)]
}
function breiteSetzen(teile: Teil[], s: AB, breite: number): Teil[] {
  const st = veloStelle(teile, s)
  return st.i < 0 ? teile : teile.map((t, i) => (i === st.i ? { ...t, breite, angenommen: undefined } : t))
}
function parkenSetzen(teile: Teil[], s: AB, ja: boolean, ctx: TabellenKontext): Teil[] {
  const se = seiten(teile)
  const hat = teile.some((t, i) => t.art === 'Parkierung' && se[i] === s)
  if (!ja) {
    if (!hat) return teile
    // Parkierung der Seite samt dem Sicherheitsstreifen daneben
    const weg = new Set<number>()
    teile.forEach((t, i) => {
      if (t.art !== 'Parkierung' || se[i] !== s) return
      weg.add(i)
      for (const j of [i - 1, i + 1]) if (teile[j]?.art === 'Sicherheitsstreifen' && se[j] === s) weg.add(j)
    })
    return teile.filter((_, i) => !weg.has(i))
  }
  if (hat) return teile
  // neu am Rand der Fahrbahn: innerhalb von Trottoir, Grün und Weg, vor dem Veloelement
  let an = s === 'B' ? 0 : teile.length
  for (const i of vomRand(teile.length, s)) {
    const t = teile[i]
    if (RAND_AUSSEN.has(t.art) || istWeg(t)) { an = s === 'B' ? i + 1 : i; continue }
    break
  }
  const p: Teil = { art: 'Parkierung', breite: vorgabe('Parkierung', ctx.stadt)!.wert }
  return [...teile.slice(0, an), p, ...teile.slice(an)]
}
// Trottoir einer Seite: Breite des äussersten Trottoirs (ohne die Parkierung auf Trottoirniveau, die die AV mitmisst), null entfernt es
function trottoirSetzen(teile: Teil[], s: AB, wert: number | null): Teil[] {
  const se = seiten(teile)
  let idx = -1
  for (const i of vomRand(teile.length, s)) {
    if (istFahrbahnTeil(teile[i])) break
    if (teile[i].art === 'Trottoir') { idx = i; break }
  }
  if (wert == null) return idx < 0 ? teile : teile.filter((_, i) => i !== idx)
  const park = teile.filter((t, i) => t.art === 'Parkierung' && t.trottoirniveau && se[i] === s).reduce((m, t) => m + breiteVon(t), 0)
  const breite = r2(Math.max(0, wert - park))
  if (idx >= 0) return teile.map((t, i) => (i === idx ? { ...t, breite, angenommen: undefined } : t))
  const tr: Teil = { art: 'Trottoir', breite }
  return s === 'B' ? [tr, ...teile] : [...teile, tr]
}
// Spuren einer Richtung (Liste in Fahrtrichtung, von innen nach aussen): Pfeile je Spur; mehr Spuren aussen angefügt (Breite der
// äussersten), weniger: die äussersten fallen weg (wie die Liste der Tabelle)
function spurenSetzen(teile0: Teil[], s: AB, liste: Markierung[], ctx: TabellenKontext): Teil[] {
  // VC19: vor dem Ändern die Richtung jeder Spur festschreiben, sonst verschob jede eingefügte Spur die Mitte und die Gegenrichtung änderte mit
  const fest = spurIndizes(teile0, !!ctx.einbahn)
  let teile = ctx.einbahn ? [...teile0] : teile0.map((t, i) => (SPUR.has(t.art) && !t.versetzt && t.richtung !== 'A' && t.richtung !== 'B'
    ? { ...t, richtung: (fest.A.includes(i) ? 'A' : 'B') as AB } : t))
  const sp = () => spurIndizes(teile, !!ctx.einbahn)[s]
  while (sp().length > liste.length && sp().length > 0) {
    const xs = sp(), weg = xs[xs.length - 1]
    teile = teile.filter((_, i) => i !== weg)
  }
  while (sp().length < liste.length) {
    const xs = sp()
    const aussen = xs.length ? teile[xs[xs.length - 1]] : undefined
    const neu: Teil = { art: 'Fahrspur', breite: aussen && Number.isFinite(aussen.breite) ? aussen.breite : vorgabe('Fahrspur', ctx.stadt)!.wert,
      ...(ctx.einbahn && s === 'A' ? {} : { richtung: s }) }
    let an: number
    if (xs.length) an = s === 'A' ? xs[xs.length - 1] + 1 : xs[xs.length - 1]
    else {
      // noch keine Spur dieser Richtung: in der Mitte, neben den Spuren der anderen Richtung bzw. vor dem Veloelement der Seite
      const andere = spurIndizes(teile, !!ctx.einbahn)[s === 'A' ? 'B' : 'A']
      an = andere.length ? (s === 'A' ? Math.max(...andere) + 1 : Math.min(...andere)) : veloStelle(teile, s).einfuegen
    }
    teile = [...teile.slice(0, an), neu, ...teile.slice(an)]
  }
  const xs = sp()
  return teile.map((t, i) => {
    const k = xs.indexOf(i)
    if (k < 0) return t
    const m = liste[k]
    const { markierung: _m, ...ohne } = t
    return m && m !== 'keine' ? { ...ohne, markierung: m } : ohne
  })
}
const summeAussen = (teile: Teil[]) => r2(teile.filter(t => !istFahrbahnTeil(t)).reduce((m, t) => m + breiteVon(t), 0))

// Eine Änderung der Tabelle auf die Elemente anwenden; rest = was die Werte von Hand weiterhin speichern (die Form als Gedächtnis für
// Radspur und Velogegenverkehr, das Trottoir «keines», die Insel mit ihrer Länge, alles ohne Bezug zum Querschnitt)
export function querschnittMitPatch(q: Q, patch: Partial<SegmentHand>, ctx: TabellenKontext): { q: Q; rest: Partial<SegmentHand> } {
  let teile = q.teile.map(t => ({ ...t }))
  const rest: Partial<SegmentHand> = { ...patch }
  const ws = (o?: object) => Object.entries(o ?? {}) as [WaySeite, unknown][]
  for (const [w, f] of ws(patch.ist)) if (f) teile = formSetzen(teile, seiteDerWay(q, w), f as IstFuehrungsform, ctx)
  if (patch.breite) {
    // VC18: eine Seite ohne Veloelement (Velogegenverkehr mit dem Streifen am Rand der Gegenseite) behält die Breite von Hand
    const bleibt: Partial<Record<WaySeite, number>> = {}
    for (const [w, b] of ws(patch.breite)) {
      if (typeof b !== 'number' || !Number.isFinite(b)) continue
      const s = seiteDerWay(q, w)
      if (veloStelle(teile, s).i < 0) bleibt[w] = b
      else teile = breiteSetzen(teile, s, b)
    }
    if (Object.keys(bleibt).length) rest.breite = bleibt; else delete rest.breite
    delete rest.breiteGemessen
  }
  if (patch.parken) {
    for (const [w, ja] of ws(patch.parken)) if (typeof ja === 'boolean') teile = parkenSetzen(teile, seiteDerWay(q, w), ja, ctx)
    delete rest.parken
  }
  if (patch.trottoir) {
    const tr: Partial<Record<WaySeite, number | null | undefined>> = {}
    for (const [w, v] of ws(patch.trottoir)) {
      const s = seiteDerWay(q, w)
      if (typeof v === 'number' && v > 0) { teile = trottoirSetzen(teile, s, v); tr[w] = undefined }
      else if (v === null || typeof v === 'number') { teile = trottoirSetzen(teile, s, null); tr[w] = null }
      else {
        // leer = zurück zur AV: die Breite der AV ins Trottoir (ohne AV bleibt das Element)
        const av = ctx.av?.trottoir?.[(ctx.aWay ? w === ctx.aWay : s === 'A') ? 'a' : 'b']
        if (av != null && Number.isFinite(av)) teile = trottoirSetzen(teile, s, av > 0 ? av : null)
        tr[w] = undefined
      }
    }
    rest.trottoir = tr
  }
  if (patch.spuren && !teile.some(t => SPERRT_SPUREN.has(t.art))) {
    for (const [r, liste] of Object.entries(patch.spuren) as ['vor' | 'rueck', Markierung[] | undefined][]) {
      if (!liste) continue
      const s: AB = (r === 'vor') === (q.aWay === 'rechts') ? 'A' : 'B'
      if (s === 'B' && ctx.einbahn && !liste.length) continue
      teile = spurenSetzen(teile, s, liste, ctx)
    }
    delete rest.spuren
  }
  if ('insel' in patch && teile.some(t => t.art === 'Mittelinsel')) {
    const i = patch.insel
    if (i) teile = teile.map(t => (t.art === 'Mittelinsel' ? { ...t, breite: i.breite } : t))
    else if (i === null) teile = teile.filter(t => t.art !== 'Mittelinsel')
    else {
      const av = ctx.av?.insel?.breite
      if (av != null && Number.isFinite(av)) teile = teile.map(t => (t.art === 'Mittelinsel' ? { ...t, breite: av } : t))
    }
  }
  return { q: { ...q, teile, seitenraum: summeAussen(teile) }, rest }
}

// Werte von Hand mit einer Änderung der Tabelle (SegmentTabelle, Messung in ein Feld der Tabelle): mit Querschnitt von Hand über
// dessen Elemente (querschnittMitPatch), sonst wie bisher gemischt
export function handSetzen(hand: SegmentHand | undefined, patch: Partial<SegmentHand>, ctx: TabellenKontext): SegmentHand | undefined {
  const q = hand?.querschnitt
  if (!q || !q.teile.length) return handMischen(hand, patch)
  const r = querschnittMitPatch(q, patch, ctx)
  return handMischen({ ...hand, querschnitt: r.q }, r.rest)
}
