// ── Segmente prüfen (seit 11.11.2026) ─────────────────────────────────────────────────────────────────────
// Tabelle der gewählten Segmente in Streckenrichtung, VOR dem Übernehmen: je Segment die Werte, die über die
// Abschnittsbildung entscheiden (Führungsform Seite A/B, Tempo, DTV, Routentyp), mit Herkunft und von Hand änderbar.
// Eine Änderung bleibt am Segment (Cand.hand, strecke.ts) und gilt vor allen Quellen. Darunter die Abschnitte, die beim
// Übernehmen entstehen, mit dem Grund jeder Grenze (trenngrundVon) — ändert man ein Tempo, sieht man sofort, ob zwei
// Abschnitte zu einem werden.
import { Fragment, useState } from 'react'
import { brauchtBreite, formAnzeige, haltestellenTypen, type Haltestellentyp, type IstFuehrungsform, type Routentyp, type Stadt } from './fuehrungsform'
import { seiteA, seiteB, trenngrundVon, type Quelle, type Section, type SegmentHand } from './strecke'
import { MARKIERUNG_LABEL, type Markierung } from './aufteilung'
import type { Cand } from './VeloMap'
import { FAHRBAHN_ABWEICHUNG_M, TROTTOIR_ABWEICHUNG_M, weichtAb, inselMitHand, trottoirMitHand, type SegmentAv } from './segmentwerte'
import { PARK_SCHWELLE } from './parkierung'
import { parkMassText } from './parkAmBord'
import { PFEIL_KURZ } from './ebenen'
import { handSetzen, handWirksam } from './querschnittHand'
import { heuteRest, heuteRestZeile, restText } from './segmentplanung'
import { CITIES } from './cityConfig'

const MARKIERUNGEN: Markierung[] = ['keine', 'geradeaus', 'links', 'rechts', 'links-geradeaus', 'geradeaus-rechts', 'links-rechts', 'alle']
export interface SegmentGrenze { vonName?: string; bisName?: string }   // Querstrassen an den Enden des Segments (OSM-Knoten, bestandOsm)

export interface SegmentZeile { c: Cand; sec: Section; aWay: 'rechts' | 'links' }

const FORMEN: IstFuehrungsform[] = [
  'Mischverkehr', 'Radstreifen', 'Radspur', 'Radweg strassenbegleitend / Geschützter Radstreifen', 'Radweg abgesetzt',
  'Zweirichtungsradweg', 'Umweltspur', 'Velostrasse', 'Kombinierter Fuss-/Radweg', 'Fussweg Velo gestattet',
  'Einbahn Velogegenverkehr ohne Markierung', 'Einbahn Velogegenverkehr mit Markierung', 'Einbahn Velogegenverkehr mit baulicher Trennung',
]

// Herkunft als Kürzel am Feld (seit 12.11.2026, statt Chip darunter: schmaler, Spalten bleiben vergleichbar); Tooltip nennt die Quelle
const KUERZEL: Partial<Record<Quelle, [string, string]>> = {
  amtlich: ['G', 'Geoportal der Stadt'], osm: ['O', 'OpenStreetMap'], manuell: ['H', 'von Hand am Segment gesetzt'], markierung: ['M', 'Markierung (Snapshot der Stadt)'],
  luftbild: ['L', 'Luftbild-Erkennung'], av: ['AV', 'amtliche Vermessung'], gemessen: ['gem', 'am Luftbild gemessen'], bestaetigt: ['B', 'bestätigt'],
  fahrplan: ['F', 'Fahrplan'], abgeleitet: ['abg', 'aus amtlichen Daten abgeleitet'], modell: ['NPVM', 'ARE NPVM (modelliert)'], angenommen: ['ang', 'angenommen'],
}
// ausQ (seit 14.11.2026, Plan Ablauf Bestand/Planung K3a): der Wert kommt aus dem Querschnitt von heute von Hand (Kürzel «Q»)
function Herkunft({ q, ausQ }: { q?: Quelle; ausQ?: boolean }) {
  if (ausQ) return <span className="q-chip" title="aus dem Querschnitt von heute (Elementliste im Reiter «Bestand»); eine Änderung hier ändert das Element" style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent)' }}>Q</span>
  const k = q ? KUERZEL[q] : undefined
  if (!k) return <span style={{ fontSize: 10, color: 'var(--text-faint)' }} title="keine Angabe">–</span>
  return <span className="q-chip" title={k[1]} style={{ fontSize: 10, fontWeight: q === 'manuell' ? 700 : 500, color: q === 'manuell' ? 'var(--accent)' : 'var(--text-muted)' }}>{k[0]}</span>
}

const feld: React.CSSProperties = { fontSize: 13, padding: '2px 4px', border: '1px solid var(--border)', borderRadius: 6, background: '#fff' }

const m2 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2).replace('.', ','))
const m1 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(1).replace('.', ','))
// Wert mit Hervorhebung, wenn er vom Abschnitt abweicht
const SCHMAL_ZEIGEN_M = 0.3   // schmalste Stelle ab so viel unter dem Median zeigen (seit 13.11.2026)
const Ab = ({ text, ab, title }: { text: string; ab: boolean; title?: string }) =>
  <span title={title} style={ab ? { color: '#92400e', fontWeight: 700, background: '#fef3c7', borderRadius: 4, padding: '0 3px' } : undefined}>{text}</span>

export function SegmentTabelle({ zeilen, abschnitte, city, onHand, onHover, titel, hinweis, aufgeklappt = true, av, lsa, nummern, onMessen, onHaltMessen, haltGemessen, grenzen, umfang = 'alle', uebernehmen }: {
  // 📏 in den Zeilen «Haltestelle A/B» (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): Haltestellenmarkierung dieser Seite im Luftbild
  // messen (Anfang und Ende); auch ohne AV (dann ohne Fangen an der Bordkante), darum getrennt von onMessen
  onHaltMessen?: (candId: number, seite: 'A' | 'B') => void
  // Längen der gemessenen Haltestellenmarkierungen je Segment und Seite (Section.haltestellenGemessen, an ihrer Mitte), seit 14.11.2026
  haltGemessen?: Map<number, { A?: number[]; B?: number[] }>
  uebernehmen?: { text: string; title?: string; onClick: () => void }   // Knopf unter der Tabelle (seit 13.11.2026): die Segmente mit diesen Werten in die Strecke übernehmen; nur vor dem Übernehmen
  grenzen?: Map<number, SegmentGrenze>       // Querstrassen an den Segmentenden (Spalte «von – bis»), aus den OSM-Knoten des Bestands
  av?: Map<number, SegmentAv>                 // AV-Werte je Segment (segmentwerte.ts); fehlen sie, zeigt die Tabelle «–»
  lsa?: Map<number, { n: number; fussgaenger: number }>   // Lichtsignale je Segment (OSM)
  nummern?: Map<number, string>               // Segmentnummer «Abschnitt.Segment» (wie auf der Karte), seit 12.11.2026
  onMessen?: (candId: number, way: 'rechts' | 'links', ziel: 'breite' | 'inselBreite' | 'inselLaenge' | 'trottoir') => void   // 📏 am Feld: am Luftbild messen, Wert ins Feld
  zeilen: SegmentZeile[]                       // gewählte Segmente in Streckenrichtung (ordneSegmente); im Abschnitt nur seine
  abschnitte: Section[]                        // die Abschnitte, die daraus entstehen (candsToSections) bzw. die bestehenden
  city: Stadt
  onHand: (id: number, hand: SegmentHand | undefined) => void
  onHover: (id: number | null) => void
  titel?: string                               // Überschrift der Klappe (Standard: «Segmente prüfen (n) → m Abschnitte»)
  hinweis?: string | null                      // Erklärung unter der Überschrift; null = keine
  aufgeklappt?: boolean                        // Klappe offen (nur beim Aufbau)
  // seit 13.11.2026 (Ansicht «Bewerten»): 'bewertung' zeigt nur, was die Note braucht (je Seite Form, Breite, Parkierung,
  // Haltestelle); Trottoir, Spuren und Mittelinsel nur bei 'alle' (Ansicht «Planen»)
  umfang?: 'bewertung' | 'alle'
}) {
  if (!zeilen.length) return null
  const nrVon = new Map(abschnitte.flatMap((s, i) => (s.candIds ?? []).map(id => [id, i] as [number, number])))
  // Stationierung je Segment im Abschnitt (von – bis, ab dem Anfang des Abschnitts in Streckenrichtung), aus den Segmentlängen
  // Codeprüfung 16.11.2026 (VC28): läuft die Seite A des Abschnitts gegen die Streckenrichtung (Einbahn gegen die Strecke), stationiert der
  // Plan von der anderen Seite her (bestand.abwicklung in Richtung A); die Tabelle dann ebenso
  const station = new Map<number, [number, number]>()
  { const gruppen = new Map<number, SegmentZeile[]>()
    for (const z of zeilen) { const nr = nrVon.get(z.c.id) ?? -1; gruppen.set(nr, [...(gruppen.get(nr) ?? []), z]) }
    const d2 = (p: { lat: number; lon: number }, q: { lat: number; lon: number }) => (p.lat - q.lat) ** 2 + ((p.lon - q.lon) * Math.cos(p.lat * Math.PI / 180)) ** 2
    const inA = (z: SegmentZeile) => (z.aWay === 'rechts' ? z.c.geom : [...z.c.geom].reverse())
    for (const g of gruppen.values()) {
      const l0 = g[0] && inA(g[0]), l1 = g[1] && inA(g[1])
      const umgekehrt = !!l0?.length && !!l1?.length && d2(l0[l0.length - 1], l1[0]) > d2(l0[0], l1[l1.length - 1])
      const L = g.reduce((m, z) => m + z.c.len, 0)
      let lauf = 0
      for (const z of g) { station.set(z.c.id, umgekehrt ? [L - lauf - z.c.len, L - lauf] : [lauf, lauf + z.c.len]); lauf += z.c.len }
    } }
  // Änderung je Segment (seit 14.11.2026 querschnittHand.handSetzen): mit Querschnitt von heute von Hand geht sie in dessen Element
  // (Form ersetzen, Breite, Parkierung, Trottoir, Spuren, Insel; die verfügbare Fahrbahn bleibt), sonst wie bisher in die Werte von Hand
  const setze = (z: SegmentZeile, patch: Partial<SegmentHand>) => {
    const ab = abschnitte[nrVon.get(z.c.id) ?? -1]
    onHand(z.c.id, handSetzen(z.c.hand, patch, { stadt: city, routentyp: z.sec.routentyp || ab?.routentyp || 'Velohauptroute',
      breiten: CITIES[city]?.breiten, av: av?.get(z.c.id), einbahn: !!z.c.einbahn, aWay: z.aWay }))
  }
  const zahl = (v: string): number | undefined => { const n = Number(v.replace(',', '.').replace(/[’']/g, '')); return v.trim() && Number.isFinite(n) ? n : undefined }
  // Codeprüfung 16.11.2026 (VC5): dieselben Grenzen wie fallDatei.handGueltig schon bei der Eingabe; ein Wert ausserhalb wird nicht
  // übernommen, das Feld zeigt den Grund (sonst liess sich der gespeicherte Fall nicht mehr laden). true = in Ordnung
  const imBereich = (el: HTMLInputElement, n: number | undefined, min: number, max: number, text: string, minOffen = false): boolean => {
    const ok = n === undefined || (Number.isFinite(n) && (minOffen ? n > min : n >= min) && n <= max)
    el.setCustomValidity?.(ok ? '' : text)
    if (!ok) el.reportValidity?.()
    return ok
  }
  // VC14: verglichen wird mit dem angezeigten (gerundeten) Wert; Feld verlassen ohne Änderung setzt nichts
  const angezeigt = (x: number | null | undefined): number | undefined => (x == null || !Number.isFinite(x) ? undefined : Math.round(x * 100) / 100)
  const bWayVon = (z: SegmentZeile) => (z.aWay === 'rechts' ? 'links' : 'rechts') as 'rechts' | 'links'
  // Je Segment die Grössen, die mehrere Zeilen brauchen (einmal gerechnet)
  const ctx = zeilen.map((z, i) => {
    const nr = nrVon.get(z.c.id) ?? -1, vorher = i > 0 ? (nrVon.get(zeilen[i - 1].c.id) ?? -1) : -2
    const erster = nr !== vorher
    const grund = erster && nr > 0 ? trenngrundVon(abschnitte[nr - 1], abschnitte[nr], city) : undefined
    const s = z.sec, h = z.c.hand, bWay = bWayVon(z), w = av?.get(z.c.id), ab = nr >= 0 ? abschnitte[nr] : undefined
    // Werte von Hand, wie sie gelten (mit Querschnitt von heute von Hand aus seinen Elementen), und welche daher kommen (Kürzel «Q»)
    const { hand: hw, aus } = handWirksam(h, undefined, !!z.c.einbahn)
    const q = h?.querschnitt
    const wt = trottoirMitHand(w, hw?.trottoir, z.aWay)
    const parkA = z.c.bern?.parken?.[z.aWay], parkB = z.c.bern?.parken?.[bWay]
    const insel = inselMitHand(w?.insel, h?.insel, ab?.fahrbahnbreite ?? NaN)
    const halt = h?.haltestelle ?? (!!h?.haltestellentyp?.rechts || !!h?.haltestellentyp?.links || !!z.c.bern?.oevHalt)
    const l = lsa?.get(z.c.id), lsaWert = h?.lsa ?? (l ? l.n > 0 : undefined)
    return { z, s, h, hw, aus, q, nr, erster, grund, bWay, w, wt, ab, parkA, parkB, sp: s.spuren, abSp: ab?.spuren, einbahn: s.richtung === 'eine', insel, halt, l, lsaWert,
      st: station.get(z.c.id), g: grenzen?.get(z.c.id) }
  })
  type Ctx = (typeof ctx)[number]
  const [offen, setOffen] = useState(aufgeklappt)
  // Gekippte Matrix (seit 12.11.2026 abends, Nutzerentscheid: die Zeilenform war «unübersichtlich und zu breit»): jede SPALTE ein
  // Segment in Streckenrichtung, jede ZEILE ein Kennwert mit Titel links (bleibt beim Scrollen stehen). Die Kennwerte des
  // Querschnitts in der Reihenfolge des Plans von oben (Rand der Seite B) nach unten (Rand der Seite A), wie der Bestandesplan
  // und der Querschnitt der Planung. Gleiche Zeile = gleicher Wert; gelb, was vom Abschnitt abweicht. Breite 170 px + 150 px
  // je Segment; im schmalen Panel scrollt die Matrix seitlich (der frühere Breit-Modus ist seit der Matrix nicht mehr nötig).
  const SP_TITEL = 170, SP_SEG = 150
  const spalten = `${SP_TITEL}px repeat(${ctx.length}, ${SP_SEG}px)`
  const feldStil: React.CSSProperties = { ...feld, fontSize: 12, padding: '1px 3px' }
  const titelStil: React.CSSProperties = { position: 'sticky', left: 0, zIndex: 1, background: '#fff', fontSize: 11, fontWeight: 600, color: 'var(--text-muted-strong)', padding: '3px 6px', borderBottom: '1px solid var(--border)', borderRight: '1px solid var(--border)', display: 'flex', alignItems: 'center' }
  const zellStil = (c: Ctx, extra?: React.CSSProperties): React.CSSProperties => ({ minWidth: 0, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', fontSize: 12, padding: '3px 6px',
    borderBottom: '1px solid var(--border)', borderLeft: c.erster && c.nr > 0 ? '2px solid var(--text-muted)' : undefined, ...extra })
  const gruppe = (text: string) => <div key={text} style={{ gridColumn: '1 / -1', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', padding: '6px 6px 2px', textTransform: 'uppercase', letterSpacing: 0.3 }}>{text}</div>
  const knopf: React.CSSProperties = { border: 'none', background: 'none', cursor: 'pointer', padding: 0, fontSize: 13 }
  // ── Zellen ──
  const formSelect = (c: Ctx, seite: 'A' | 'B') => {
    const { z } = c
    if (seite === 'B' && c.einbahn) return <span style={{ color: 'var(--text-muted)' }}>Einbahn</span>
    const w = seite === 'A' ? z.aWay : c.bWay, f = seite === 'A' ? seiteA(z.sec) : seiteB(z.sec)
    const q = seite === 'A' || !z.sec.gegen ? z.sec.quelle.ist : z.sec.gegen.quelle.ist
    return <>
      <select value={f.ist} style={{ ...feldStil, maxWidth: 118, minWidth: 0 }} aria-label={`Führungsform Seite ${seite}, way ${z.c.wayId}`}
              onChange={e => setze(z, { ist: { [w]: (e.target.value || undefined) as IstFuehrungsform | undefined } })}>
        {f.ist === '' && <option value="">— offen —</option>}
        {FORMEN.filter(o => o !== 'Radspur' || city === 'basel' || f.ist === 'Radspur').map(o => <option key={o} value={o}>{formAnzeige(o)}</option>)}
      </select>
      <Herkunft q={q} ausQ={c.aus.has(`ist.${w}`)} />
    </>
  }
  // Breite der Führungsform je Seite (Velostreifen usw.): von Hand, aus Markierung/OSM oder am Luftbild gemessen (📏)
  const breiteFeld = (c: Ctx, seite: 'A' | 'B') => {
    const { z } = c
    if (seite === 'B' && c.einbahn) return <span style={{ color: 'var(--text-muted)' }}>–</span>
    const w = seite === 'A' ? z.aWay : c.bWay, f = seite === 'A' ? seiteA(z.sec) : seiteB(z.sec)
    if (f.ist === '' || !brauchtBreite(f.ist)) return <span style={{ color: 'var(--text-faint)' }} title="Diese Führungsform hat keine eigene Breite">–</span>
    const qb = seite === 'A' || !z.sec.gegen ? z.sec.quelle.breite : z.sec.gegen.quelle.breite
    return <>
      <input key={`b${seite}${f.breite}`} defaultValue={Number.isFinite(f.breite) ? String(Math.round(f.breite * 100) / 100).replace('.', ',') : ''} inputMode="decimal" placeholder="m"
             style={{ ...feldStil, width: 44 }} aria-label={`Breite Seite ${seite}, way ${z.c.wayId}`} title="Breite der Führungsform [m]"
             onBlur={e => { const n = zahl(e.target.value)
               if (!imBereich(e.target, n, 0, 10, 'Breite 0 bis 10 m')) return
               if (n !== angezeigt(f.breite)) setze(z, { breite: { [w]: n } }) }} />
      <Herkunft q={qb} ausQ={c.aus.has(`breite.${w}`)} />
      {onMessen && <button type="button" onClick={() => onMessen(z.c.id, w, 'breite')} title="Am Luftbild messen: ab der Bordsteinkante bis zur angeklickten Markierung; der Wert kommt in dieses Feld" style={knopf} aria-label={`Breite Seite ${seite} messen, way ${z.c.wayId}`}>📏</button>}
    </>
  }
  const trottoirFeld = (c: Ctx, seite: 'A' | 'B') => {
    const { z, hw: h, w, wt } = c, way = seite === 'A' ? z.aWay : c.bWay, k = seite === 'A' ? 'a' : 'b', v = wt?.trottoir?.[k]
    const abV = c.ab?.trottoir?.[k]
    return <>
      <Ab text="" ab={!!wt && v !== undefined && weichtAb(v, abV, TROTTOIR_ABWEICHUNG_M)} />
      <input key={`t${seite}${v}`} defaultValue={v == null ? '' : String(Math.round(v * 100) / 100).replace('.', ',')} inputMode="decimal" placeholder="–" style={{ ...feldStil, width: 40 }}
             aria-label={`Trottoir Seite ${seite}, way ${z.c.wayId}`} title={`Trottoirbreite Seite ${seite} [m] aus der AV${abV != null ? `; Abschnitt ${m2(abV)} m` : ''}; von Hand ändern oder messen, 0 = kein Trottoir, leer = zurück zur AV`}
             onBlur={e => { const n = e.target.value.trim() === '' ? undefined : zahl(e.target.value)
               if (!imBereich(e.target, n, 0, 20, 'Trottoir 0 bis 20 m')) return
               if (n === undefined) { if (h?.trottoir?.[way] !== undefined) setze(z, { trottoir: { [way]: undefined } }) }
               else if (n != null && n !== angezeigt(v)) setze(z, { trottoir: { [way]: n > 0 ? n : null } }) }} />
      <Herkunft q={h?.trottoir?.[way] !== undefined ? 'manuell' : w ? 'av' : undefined} ausQ={c.aus.has(`trottoir.${way}`)} />
      {onMessen && <button type="button" onClick={() => onMessen(z.c.id, way, 'trottoir')} title={`Trottoirbreite Seite ${seite} am Luftbild messen (zwei Punkte quer)`} style={knopf} aria-label={`Trottoir Seite ${seite} messen, way ${z.c.wayId}`}>📏</button>}
    </>
  }
  const parkWahl = (c: Ctx, seite: 'A' | 'B') => {
    const { z, hw: h } = c, ws = seite === 'A' ? z.aWay : c.bWay, hand = h?.parken?.[ws], anteil = seite === 'A' ? c.parkA : c.parkB
    const wert = hand ?? (anteil != null ? anteil >= PARK_SCHWELLE : undefined)
    const soll = c.ab?.parkAnteil?.[seite === 'A' ? 'a' : 'b']
    const ab = anteil != null && soll != null && (anteil >= PARK_SCHWELLE) !== (soll >= PARK_SCHWELLE)
    // Längsparkierung aus den Parkfeldern des Segments am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4; SegmentAv.park): erfasste
    // Feldtiefe und angesetzte Breite nach der Parkregel, getrennt; ohne Werte des Segments die des Abschnitts (wie segmentSection, auch
    // nach dem Laden eines Falls ohne AV)
    const x = seite === 'A' ? 'a' : 'b', pf = c.w?.park?.[x]?.bord ? c.w.park[x] : c.ab?.parkTiefe?.[x], feld = pf?.angesetzt != null ? parkMassText(pf.tiefe, pf.angesetzt) : ''
    return <>
      <Ab text="" ab={ab} />
      <select value={wert == null ? '' : wert ? 'ja' : 'nein'} style={feldStil} aria-label={`Parkierung Seite ${seite}, way ${z.c.wayId}`}
              title={(hand != null ? 'von Hand' : anteil != null ? `Parkfelder auf ${Math.round(anteil * 100)} % der Länge (Geoportal)` : 'keine Angabe')
                + (feld ? `; Längsparkierung am AV-Bord: ${feld}${pf!.angesetzt! - pf!.tiefe > 0.005 ? ' (zur Fahrbahn hin ergänzt, Rechenannahme)' : ''}` : '')}
              onChange={e => setze(z, { parken: { [ws]: e.target.value === '' ? undefined : e.target.value === 'ja' } })}>
        {wert == null && <option value="">–</option>}<option value="ja">ja</option><option value="nein">nein</option>
      </select>
      <Herkunft q={hand != null ? 'manuell' : anteil != null ? 'amtlich' : undefined} ausQ={c.aus.has(`parken.${ws}`)} />
      {feld && <div className="vrc-park-feld" style={{ fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'normal' }}>{feld}</div>}
    </>
  }
  const haltWahl = (c: Ctx, seite: 'A' | 'B') => {
    const { z, h, s } = c
    if (seite === 'B' && c.einbahn) return <span style={{ color: 'var(--text-muted)' }}>–</span>
    const ws = seite === 'A' ? z.aWay : c.bWay
    const typ = h?.haltestellentyp?.[ws] ?? (seite === 'A' ? seiteA(s).haltestellentyp : seiteB(s).haltestellentyp)
    // «nein» gilt je Seite (seit 13.11.2026 abends; Nutzer: Bushaltestelle nur auf einer Seite): ohneHaltestelle[ws]; die Haltestelle
    // am Segment bleibt, solange eine Seite sie hat. «nein» auf der letzten Seite mit Haltestelle streicht sie am Segment.
    const ohne = !!h?.ohneHaltestelle?.[ws]
    const wert = typ && typ !== 'keine' && !ohne ? typ : c.halt && !ohne ? 'ja' : 'nein'
    const andereWs: 'rechts' | 'links' = ws === 'rechts' ? 'links' : 'rechts'
    const gem = haltGemessen?.get(z.c.id)?.[seite]
    return <>
      <select value={wert} style={{ ...feldStil, maxWidth: 118 }} aria-label={`Haltestelle Seite ${seite}, way ${z.c.wayId}`}
              title={`ÖV-Haltestelle Seite ${seite} mit Typ nach den Standards der Stadt${z.c.bern?.oevHaltName ? ` (Geoportal: ${z.c.bern.oevHaltName})` : ''}`}
              onChange={e => {
                const v = e.target.value
                if (v === 'nein') {
                  // VC15: die Haltestelle am Segment nur ändern, wenn die letzte Seite «nein» wird (sonst löschte haltestelle: undefined
                  // den Handwert der anderen Seite)
                  const andereOhne = c.einbahn || !!h?.ohneHaltestelle?.[andereWs]
                  setze(z, { haltestellentyp: { [ws]: undefined }, ohneHaltestelle: { [ws]: true },
                    ...(andereOhne ? { haltestelle: z.c.bern?.oevHalt ? false : undefined } : {}) })
                } else if (v === 'ja') setze(z, { haltestellentyp: { [ws]: undefined }, ohneHaltestelle: { [ws]: undefined }, haltestelle: z.c.bern?.oevHalt ? undefined : true })
                else setze(z, { haltestellentyp: { [ws]: v as Haltestellentyp }, ohneHaltestelle: { [ws]: undefined }, haltestelle: z.c.bern?.oevHalt ? undefined : true })
              }}>
        <option value="nein">nein</option><option value="ja">ja, Typ offen</option>
        {haltestellenTypen(city).filter(t => t !== 'keine').map(t => <option key={t} value={t}>{t}</option>)}
      </select>
      <Herkunft q={h?.haltestelle != null || h?.haltestellentyp?.[ws] != null || h?.ohneHaltestelle?.[ws] != null ? 'manuell' : z.c.bern?.oevHalt != null ? 'amtlich' : undefined} />
      {/* Länge der Haltestelle (seit 13.11.2026 abends): Feldlänge der Zickzacklinie im Plan, leer = OSM-Plattform bzw. Annahme 20 m */}
      {/* Gemessene Markierung (📏): ihre Länge statt des Felds, Herkunft «gem»; ändern oder löschen in der Liste im Reiter «Bestand» */}
      {wert !== 'nein' && gem?.length ? <span style={{ ...feldStil, width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 2, background: 'var(--surface-muted, #f3f4f6)' }}
             aria-label={`Länge [m] Haltestelle Seite ${seite} gemessen, way ${z.c.wayId}`}
             title={`Länge der gemessenen Haltestellenmarkierung (📏); sie geht im Plan der Länge von Hand, der OSM-Plattform und der Annahme 20 m vor. Ändern: 📏 «neu messen», löschen in der Liste «Haltestellenmarkierungen» im Reiter «Bestand»`}>
          {gem.map(x => String(Math.round(x * 100) / 100).replace('.', ',')).join(' + ')}<Herkunft q="gemessen" /></span>
      : wert !== 'nein' && <input key={`hl${seite}${h?.haltestelleLaenge?.[ws] ?? ''}`} defaultValue={h?.haltestelleLaenge?.[ws] != null ? String(h.haltestelleLaenge[ws]).replace('.', ',') : ''}
             inputMode="decimal" placeholder="m" style={{ ...feldStil, width: 40 }} aria-label={`Länge [m] Haltestelle Seite ${seite}, way ${z.c.wayId}`}
             title="Länge [m] der Haltestelle (Zickzackfeld im Plan), 2–60 m; leer = OSM-Plattform, sonst 20 m angenommen; eine gemessene Haltestellenmarkierung (📏) geht vor"
             onBlur={e => { const n = e.target.value.trim() === '' ? undefined : zahl(e.target.value)
               if (n === undefined) { if (h?.haltestelleLaenge?.[ws] !== undefined) setze(z, { haltestelleLaenge: { [ws]: undefined } }) }
               else if (n != null && n >= 2 && n <= 60 && n !== h?.haltestelleLaenge?.[ws]) setze(z, { haltestelleLaenge: { [ws]: Math.round(n * 10) / 10 } }) }} />}
      {onHaltMessen && <button type="button" onClick={() => onHaltMessen(z.c.id, seite)} style={knopf} aria-label={`Haltestellenmarkierung Seite ${seite} messen, way ${z.c.wayId}`}
              title={`Haltestellenmarkierung Seite ${seite} im Luftbild messen: Anfang und Ende anklicken; Lage und Länge gehen im Plan der BAV-Kante, der OSM-Plattform und der Annahme 20 m vor`}>📏</button>}
      {seite === 'A' && c.halt && z.c.bern?.oevHaltName ? <Ab text={z.c.bern.oevHaltName} ab /> : null}
    </>
  }
  // Spuren je Seite, je Spur ihr Pfeil (wie im Querschnitt der Planung): Zahl, dann je Spur die Markierung wählbar. Reihenfolge
  // räumlich wie der Plan (Rand B → Rand A): Seite A in Fahrtrichtung von links nach rechts (OSM-Ordnung), Seite B umgekehrt.
  // Die Pfeile zeigen in Fahrtrichtung der Seite (↑ = geradeaus, → = rechts abbiegen).
  const spurWahl = (c: Ctx, seite: 'A' | 'B') => {
    const { z, hw: h, sp, abSp } = c
    if (seite === 'B' && c.einbahn) return <span style={{ color: 'var(--text-muted)' }}>Einbahn</span>
    const r = (seite === 'A') === (z.aWay === 'rechts') ? 'vor' : 'rueck', hand = h?.spuren?.[r], xs = seite === 'A' ? sp?.a : sp?.b, ys = seite === 'A' ? abSp?.a : abSp?.b
    const liste = xs ?? [], anzeige = seite === 'B' ? [...liste].reverse() : liste
    const setzeListe = (neu: Markierung[] | undefined) => setze(z, { spuren: { [r]: neu } })
    return <>
      <Ab text="" ab={!!xs && !!abSp && xs.length !== (ys?.length ?? 0)} />
      <input key={`s${seite}${liste.length}`} defaultValue={xs ? String(liste.length) : ''} inputMode="numeric" style={{ ...feldStil, width: 24 }}
             aria-label={`Spuren Seite ${seite}, way ${z.c.wayId}`} title={`Zahl der Fahrspuren Seite ${seite}; ${hand != null ? 'von Hand' : xs ? 'OpenStreetMap (lanes, turn:lanes)' : 'keine Angabe in OSM'}`}
             onBlur={e => {
               const n = zahl(e.target.value)
               if (n == null) { if (hand != null) setzeListe(undefined); return }
               const k = Math.max(0, Math.min(6, Math.round(n)))
               if (k !== liste.length) setzeListe(k <= liste.length ? liste.slice(0, k) : [...liste, ...Array.from({ length: k - liste.length }, () => 'keine' as Markierung)])
             }} />
      {anzeige.map((m, i) => (
        <select key={i} value={m} style={{ ...feldStil, width: 44, padding: '1px 0' }} title={`Spur ${i + 1} (${seite === 'B' ? 'vom Rand B her' : 'von der Mitte her'}): ${MARKIERUNG_LABEL[m]}`}
                aria-label={`Spur ${i + 1} Seite ${seite}, way ${z.c.wayId}`}
                onChange={e => { const neu = [...liste]; neu[seite === 'B' ? liste.length - 1 - i : i] = e.target.value as Markierung; setzeListe(neu) }}>
          {MARKIERUNGEN.map(o => <option key={o} value={o}>{PFEIL_KURZ[o]}</option>)}
        </select>
      ))}
      <Herkunft q={hand != null ? 'manuell' : sp ? 'osm' : undefined} ausQ={c.aus.has('spuren')} />
    </>
  }
  const inselFeld = (c: Ctx) => {
    const { z, h, w, insel } = c
    // Codeprüfung 16.11.2026 (VC26): mit Mittelinsel im Querschnitt von Hand zeigt die Zeile deren Breite; «keine» entfernt sie immer
    const qInsel = h?.insel === undefined ? c.q?.teile.find(t => t.art === 'Mittelinsel') : undefined
    return <>
      <select value={h?.insel === undefined ? (qInsel ? 'q' : insel ? 'av' : 'keine') : h.insel === null ? 'keine' : 'hand'} style={{ ...feldStil, maxWidth: 118 }} aria-label={`Insel, way ${z.c.wayId}`}
              title="Mittel- oder Schutzinsel am Segment (AV: Breite × Länge); von Hand streichen oder setzen"
              onChange={e => setze(z, { insel: e.target.value === 'keine' ? (w?.insel || qInsel ? null : undefined) : e.target.value === 'hand' ? { breite: qInsel?.breite ?? insel?.breite ?? 2, laenge: insel?.laenge ?? 10 } : undefined })}>
        <option value="keine">keine</option>
        {qInsel && <option value="q">Querschnitt: {m2(qInsel.breite)}</option>}
        {w?.insel && <option value="av">AV: {(w.inseln ?? [w.insel]).map((i, k) => `I${k + 1} ${m2(i.breite)} × ${i.laenge} m${i.grenze ? ' (Grenze)' : ''}`).join(', ')}</option>}
        <option value="hand">von Hand</option>
      </select>
      {h?.insel === undefined && w?.inseln && w.inseln.length > 1 ? <span style={{ color: 'var(--text-muted)' }} title="Inseln in Streckenrichtung; «I1», «I2» stehen auch auf der Karte und im Plan">{w.inseln.map((i, k) => `I${k + 1} ${m2(i.breite)} × ${i.laenge} m`).join(' · ')}</span> : null}
      <Herkunft q={h?.insel !== undefined ? 'manuell' : w ? 'av' : undefined} ausQ={!!c.q?.teile.some(t => t.art === 'Mittelinsel')} />
      {h?.insel && <>
        <input key={`ib${h.insel.breite}`} defaultValue={String(h.insel.breite).replace('.', ',')} inputMode="decimal" style={{ ...feldStil, width: 36 }} aria-label={`Inselbreite, way ${z.c.wayId}`} title="Breite [m]"
               onBlur={e => { const n = zahl(e.target.value); if (!imBereich(e.target, n, 0, 12, 'Inselbreite über 0 bis 12 m', true)) return
                 if (n != null && n > 0 && n !== h.insel!.breite) setze(z, { insel: { ...h.insel!, breite: n } }) }} />×
        <input key={`il${h.insel.laenge}`} defaultValue={String(h.insel.laenge)} inputMode="numeric" style={{ ...feldStil, width: 32 }} aria-label={`Insellänge, way ${z.c.wayId}`} title="Länge [m]"
               onBlur={e => { const n = zahl(e.target.value); if (!imBereich(e.target, n == null ? n : Math.round(n), 1, 60, 'Insellänge 1 bis 60 m')) return
                 if (n != null && n > 0 && Math.round(n) !== h.insel!.laenge) setze(z, { insel: { ...h.insel!, laenge: Math.round(n) } }) }} />m
        {onMessen && <><button type="button" onClick={() => onMessen(z.c.id, z.aWay, 'inselBreite')} title="Inselbreite am Luftbild messen (zwei Punkte quer)" style={knopf} aria-label={`Inselbreite messen, way ${z.c.wayId}`}>📏↕</button>
          <button type="button" onClick={() => onMessen(z.c.id, z.aWay, 'inselLaenge')} title="Insellänge am Luftbild messen (zwei Punkte längs)" style={knopf} aria-label={`Insellänge messen, way ${z.c.wayId}`}>📏↔</button></>}
      </>}
    </>
  }
  const lsaFeld = (c: Ctx) => {
    const { z, h, l, lsaWert } = c
    return <>
      <select value={lsaWert == null ? '' : lsaWert ? 'ja' : 'nein'} style={feldStil} aria-label={`LSA, way ${z.c.wayId}`}
              title={l ? `Lichtsignale aus OpenStreetMap bis 15 m neben dem Segment: ${l.n}${l.fussgaenger ? `, davon ${l.fussgaenger} Fussgänger-LSA` : ''}` : 'Lichtsignalanlage am Segment (OSM wird geladen)'}
              onChange={e => setze(z, { lsa: e.target.value === '' ? undefined : (e.target.value === 'ja') === (l ? l.n > 0 : false) && l ? undefined : e.target.value === 'ja' })}>
        {lsaWert == null && <option value="">–</option>}<option value="ja">ja</option><option value="nein">nein</option>
      </select>
      {lsaWert && l && h?.lsa == null ? <Ab text={l.fussgaenger === l.n ? 'FG' : 'Knoten'} ab /> : null}
      <Herkunft q={h?.lsa != null ? 'manuell' : l ? 'osm' : undefined} />
    </>
  }
  const zahlFeld = (c: Ctx, feldName: 'speed' | 'dtv') => {
    const { z, s } = c, v = s[feldName]
    return <>
      <input key={`${feldName}${v}`} defaultValue={Number.isFinite(v) ? String(v) : ''} inputMode="numeric" style={{ ...feldStil, width: feldName === 'dtv' ? 58 : 40 }}
             aria-label={`${feldName === 'speed' ? 'Tempo' : 'DTV'}, way ${z.c.wayId}`} onBlur={e => { const n = zahl(e.target.value)
               if (feldName === 'speed' ? !imBereich(e.target, n, 0, 130, 'Tempo über 0 bis 130 km/h', true) : !imBereich(e.target, n, 0, 1e7, 'DTV ab 0')) return
               if (n !== (Number.isFinite(v) ? v : undefined)) setze(z, { [feldName]: n }) }} />
      <Herkunft q={s.quelle[feldName]} />
    </>
  }
  // ── Zeilen: Bewertungswerte, dann der Querschnitt von oben (Rand B) nach unten (Rand A) ──
  const reihen: { titel: string; hinweis: string; zelle: (c: Ctx) => React.ReactNode; farbe?: string }[] = [
    { titel: 'Tempo [km/h]', hinweis: 'Höchstgeschwindigkeit; entscheidet mit über die Abschnitte', zelle: c => zahlFeld(c, 'speed') },
    { titel: 'DTV [Fz/Tag]', hinweis: 'Verkehrsmenge', zelle: c => zahlFeld(c, 'dtv') },
    { titel: 'Routentyp', hinweis: 'Velohauptroute oder Veloroute', zelle: c => <>
      <select value={c.s.routentyp} style={{ ...feldStil, maxWidth: 118 }} aria-label={`Routentyp, way ${c.z.c.wayId}`} onChange={e => setze(c.z, { routentyp: (e.target.value || undefined) as Routentyp | undefined })}>
        <option value="">—</option><option>Velohauptroute</option><option>Veloroute</option>
      </select><Herkunft q={c.s.quelle.routentyp} /></> },
    // seit 13.11.2026 klein dazu die schmalste Stelle, wenn sie mehr als 0,3 m unter dem Median liegt (die Planung prüft den Platz dort)
    // seit 14.11.2026 (Plan Ablauf Bestand/Planung K3a, Entscheide 11 und 15): mit Querschnitt von heute von Hand die verfügbare Fahrbahn,
    // die Summe der Elemente und Rest bzw. Fehlmass («verfügbar 8,00 · Elemente 8,20 · Fehlmass 0,20»)
    // seit 13.11.2026 (Plan AV-Geometrie A3): Median der Messquerschnitte alle 1 m senkrecht zum AV-Bord, die schmalste Stelle auf
    // Zentimeter wie im Kasten und im Plan; ohne Bord wie bisher quer zur OSM-Achse (Tooltip «aus OSM geschätzt»)
    { titel: 'Fahrbahn [m]', hinweis: 'Fahrbahnbreite Bord–Bord aus der AV (Median der Querschnitte alle 1 m senkrecht zum Bord, ohne Einmündungen, dazu die schmalste Stelle; ohne Bord quer zur OSM-Achse alle 5 m, aus OSM geschätzt); mit Querschnitt von heute von Hand dessen verfügbare Fahrbahn und die Summe der Elemente (Liste darunter)', zelle: c => c.q ? (() => {
      const r = heuteRest({ teile: c.q!.teile, fahrbahn: c.q!.fahrbahn }), t = restText(r)
      return <><span className="vrc-fahrbahn-q" style={{ whiteSpace: 'normal', ...(t?.startsWith('Fehlmass') ? { color: '#991b1b', fontWeight: 700 } : {}) }}
                     title={`Querschnitt von heute von Hand; AV ${m1(c.w?.fahrbahn)} m`}>{heuteRestZeile(r)}</span><Herkunft ausQ /></>
    })() : <>
      <Ab text={m1(c.w?.fahrbahn)} ab={!!c.w && weichtAb(c.w.fahrbahn, c.ab?.fahrbahnbreite, FAHRBAHN_ABWEICHUNG_M)}
          title={[c.ab ? `Abschnitt ${m1(c.ab.fahrbahnbreite)} m` : null, c.w?.fahrbahnMessung === 'osm' ? 'kein Bord: quer zur OSM-Achse, aus OSM geschätzt' : null].filter(Boolean).join(' · ') || undefined} />
      {c.w?.fahrbahn != null && c.w.fahrbahnMin != null && c.w.fahrbahn - c.w.fahrbahnMin > SCHMAL_ZEIGEN_M + 1e-9 &&
        <div style={{ fontSize: 10, color: 'var(--text-muted, #64748b)' }} title="Schmalste Stelle des Segments (Station ab dem Anfang des Segments); die Planung prüft den Platz dort">
          min {c.w.fahrbahnMessung === 'bord' ? m2(c.w.fahrbahnMin) : m1(c.w.fahrbahnMin)}{c.w.fahrbahnMinS != null ? ` bei ${c.w.fahrbahnMinS} m` : ''}</div>}</> },
    { titel: 'LSA', hinweis: 'Lichtsignalanlage am Segment (OpenStreetMap)', zelle: lsaFeld },
  ]
  const B = '#f1f5f9', A = '#ffffff', MITTE = '#f0fdf4'
  const querschnitt: typeof reihen = [
    { titel: 'Trottoir B [m]', hinweis: 'Trottoirbreite Seite B (AV, von Hand oder gemessen)', farbe: B, zelle: c => trottoirFeld(c, 'B') },
    { titel: 'Parkierung B', hinweis: 'Parkfelder Seite B (Geoportal, ab 30 % der Länge: ja)', farbe: B, zelle: c => parkWahl(c, 'B') },
    { titel: 'Führungsform B', hinweis: 'Führungsform des Velos Seite B', farbe: B, zelle: c => formSelect(c, 'B') },
    { titel: 'Breite B [m]', hinweis: 'Breite der Führungsform Seite B (Velostreifen usw.)', farbe: B, zelle: c => breiteFeld(c, 'B') },
    { titel: 'Haltestelle B', hinweis: 'ÖV-Haltestelle Seite B mit Typ', farbe: B, zelle: c => haltWahl(c, 'B') },
    { titel: 'Spuren B', hinweis: 'Fahrspuren Seite B, je Spur der Pfeil (OSM lanes, turn:lanes)', farbe: B, zelle: c => spurWahl(c, 'B') },
    { titel: 'Mittelinsel', hinweis: 'Mittel- oder Schutzinsel (AV oder von Hand)', farbe: MITTE, zelle: inselFeld },
    { titel: 'Spuren A', hinweis: 'Fahrspuren Seite A, je Spur der Pfeil', farbe: A, zelle: c => spurWahl(c, 'A') },
    { titel: 'Haltestelle A', hinweis: 'ÖV-Haltestelle Seite A mit Typ', farbe: A, zelle: c => haltWahl(c, 'A') },
    { titel: 'Breite A [m]', hinweis: 'Breite der Führungsform Seite A', farbe: A, zelle: c => breiteFeld(c, 'A') },
    { titel: 'Führungsform A', hinweis: 'Führungsform des Velos Seite A', farbe: A, zelle: c => formSelect(c, 'A') },
    { titel: 'Parkierung A', hinweis: 'Parkfelder Seite A', farbe: A, zelle: c => parkWahl(c, 'A') },
    { titel: 'Trottoir A [m]', hinweis: 'Trottoirbreite Seite A', farbe: A, zelle: c => trottoirFeld(c, 'A') },
  ]
  // Ansicht «Bewerten» (seit 13.11.2026): je Seite nur die Zeilen der Bewertung, Seite B zuerst wie im Querschnitt
  const nachTitel = (t: string) => querschnitt.find(r => r.titel === t)!
  const seiteBZeilen = ['Führungsform B', 'Breite B [m]', 'Parkierung B', 'Haltestelle B'].map(nachTitel)
  const seiteAZeilen = ['Führungsform A', 'Breite A [m]', 'Parkierung A', 'Haltestelle A'].map(nachTitel)
  const zeile = (r: (typeof reihen)[number]) => (
    <Fragment key={r.titel}>
      <div style={{ ...titelStil, background: r.farbe ?? '#fff' }} title={r.hinweis}>{r.titel}</div>
      {ctx.map(c => <div key={c.z.c.id} onMouseEnter={() => onHover(c.z.c.id)} style={zellStil(c, { background: r.farbe })}>{r.zelle(c)}</div>)}
    </Fragment>
  )
  return (
    <details open={offen} className="vrc-klappe" style={{ marginTop: 10, fontSize: 13 }}
             onToggle={e => {
               // Zustand selbst führen: ein neu gerendertes open={aufgeklappt} würde die Klappe sonst wieder schliessen
               const d = e.currentTarget as HTMLDetailsElement
               setOffen(d.open)
             }}>
      <summary style={{ fontWeight: 700 }}>{titel ?? `Segmente prüfen (${zeilen.length}) → ${abschnitte.length} ${abschnitte.length === 1 ? 'Abschnitt' : 'Abschnitte'}`}</summary>
      {hinweis !== null && <p style={{ margin: '4px 0 6px', color: 'var(--text-muted-strong)' }}>
        {hinweis ?? (umfang === 'bewertung'
          ? 'Die gewählten Segmente in Streckenrichtung als Spalten, die Werte als Zeilen: oben die Werte, die über die Abschnitte entscheiden, darunter je Seite die Werte der Bewertung. Werte hier je Segment korrigieren; sie gehen allen Quellen vor. Gelb, was vom Abschnitt abweicht.'
          : 'Die gewählten Segmente in Streckenrichtung als Spalten, die Werte als Zeilen: oben die Werte, die über die Abschnitte entscheiden, darunter der Querschnitt von oben (Rand der Seite B) nach unten (Rand der Seite A) wie im Plan. Werte hier je Segment korrigieren; sie gehen allen Quellen vor. Gelb, was vom Abschnitt abweicht.')}
        {uebernehmen && ' Die Werte stehen erst nach dem Übernehmen in den Abschnitten (Knopf unter der Tabelle).'}
        {' '}Herkunft als Kürzel am Feld: G Geoportal, O OpenStreetMap, M Markierung, L Luftbild, H von Hand, Q Querschnitt von heute (von Hand), AV amtliche Vermessung, gem gemessen.
      </p>}
      <div style={{ overflowX: 'auto' }} onMouseLeave={() => onHover(null)}>
        <div style={{ display: 'grid', gridTemplateColumns: spalten, width: SP_TITEL + ctx.length * SP_SEG, alignItems: 'stretch' }}>
          {/* Kopf: Abschnitt, Segment, Lage */}
          <div style={{ ...titelStil, borderBottom: 'none' }}>Abschnitt</div>
          {ctx.map(c => <div key={c.z.c.id} style={zellStil(c, { borderBottom: 'none', fontWeight: 700, alignItems: 'flex-start', flexDirection: 'column', gap: 0 })} title={c.grund ? `neuer Abschnitt: ${c.grund}` : undefined}>
            {c.erster && c.nr >= 0 ? <>Abschnitt {c.nr + 1}{c.grund && <div style={{ fontWeight: 400, fontSize: 11, color: 'var(--text-muted-strong)', whiteSpace: 'normal' }}>neu: {c.grund}</div>}</> : <span style={{ color: 'var(--text-faint)' }}>·</span>}
          </div>)}
          <div style={titelStil}>Segment</div>
          {ctx.map(c => <div key={c.z.c.id} onMouseEnter={() => onHover(c.z.c.id)} style={zellStil(c, { alignItems: 'flex-start', flexDirection: 'column', gap: 1 })}>
            <span>
              {nummern?.get(c.z.c.id) && <span title="Nummer auf der Karte und im Plan" style={{ display: 'inline-block', minWidth: 26, textAlign: 'center', marginRight: 4, padding: '0 4px', borderRadius: 999, background: 'var(--text-strong)', color: '#fff', fontSize: 11, fontWeight: 700 }}>{nummern.get(c.z.c.id)}</span>}
              <a href={`https://www.openstreetmap.org/way/${c.z.c.wayId}`} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', fontWeight: 600 }}>way {c.z.c.wayId}</a>
              {c.z.c.teil ? ` (Teil ${c.z.c.teil.nr}/${c.z.c.teil.anzahl})` : ''}
            </span>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: SP_SEG - 12 }}>{c.z.c.name} · {Math.round(c.z.c.len)} m{c.einbahn ? ' · Einbahn' : ''}</span>
            {c.h && <button type="button" onClick={() => onHand(c.z.c.id, undefined)} title="Werte von Hand an diesem Segment verwerfen (zurück zu den Quellen)"
                             style={{ border: '1px solid var(--border)', background: '#fff', borderRadius: 6, fontSize: 11, cursor: 'pointer', padding: '1px 6px', marginTop: 2 }}>↺ Quellen</button>}
          </div>)}
          <div style={titelStil} title="Stationierung ab dem Anfang des Abschnitts in Richtung der Seite A (wie im Bestandesplan); darunter die Querstrassen an den Enden (OpenStreetMap)">von – bis</div>
          {ctx.map(c => <div key={c.z.c.id} onMouseEnter={() => onHover(c.z.c.id)} style={zellStil(c, { alignItems: 'flex-start', flexDirection: 'column', gap: 0 })}>
            <span>{c.st ? `${Math.round(c.st[0])} – ${Math.round(c.st[1])} m` : '–'}</span>
            {c.g && (c.g.vonName || c.g.bisName) ? <span style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: SP_SEG - 12 }} title={`von ${c.g.vonName ?? '…'} bis ${c.g.bisName ?? '…'}`}>{c.g.vonName ?? '…'} → {c.g.bisName ?? '…'}</span> : null}
          </div>)}
          {gruppe('Bewertung')}
          {reihen.map(zeile)}
          {umfang === 'bewertung' ? <>
            {gruppe('Seite B')}
            {seiteBZeilen.map(zeile)}
            {gruppe('Seite A')}
            {seiteAZeilen.map(zeile)}
          </> : <>
            {gruppe('Querschnitt von oben: Rand B → Rand A')}
            {querschnitt.map(zeile)}
          </>}
        </div>
        {/* Übernehmen direkt an der Tabelle (seit 13.11.2026; Nutzer: «Wenn ich Werte in der Tabelle anpasse, dann werden beim Klick auf
            Segmente übernehmen diese Werte verwendet. Jedoch ist dies nicht klar.»): derselbe Schritt wie der Knopf in der Werkzeugleiste */}
        {uebernehmen && (
          <button type="button" onClick={uebernehmen.onClick} title={uebernehmen.title}
                  style={{ marginTop: 8, border: 'none', background: 'var(--accent)', color: '#fff', borderRadius: 8, padding: '8px 14px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            {uebernehmen.text}
          </button>
        )}
      </div>
    </details>
  )
}
