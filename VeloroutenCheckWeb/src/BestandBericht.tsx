// ── Bericht «Bestandesaufnahme» (seit 12.11.2026): Druckansicht, als PDF über den Druckdialog ──────────────────────────
// Muster wie Bericht.tsx (Portal über der App, Leiste mit Drucken/Zurück, @media print in index.css). Seite 1 (A4 quer):
// Kopf, Segmenttabelle (alle Werte je Segment, Herkunft als Kürzel) und die Übersicht. Danach der Plan als EIN durchgehendes
// Blatt im Rollenformat (Nutzerentscheid 12.11.2026): Höhe 300 bzw. 600 mm wie die üblichen Plotterrollen, Länge nach dem
// Abschnitt. ZWEI Druckaufträge (seit 12.11.2026 abends): Chrome druckt alle Seiten in der Grösse der ersten und ignoriert
// benannte @page-Grössen (Prüfung mit dem PDF des Nutzers: Seite 1 kam A4 hoch und abgeschnitten, der Plan auf A4 quer
// verkleinert). Darum druckt «Seite 1» nur die Seite mit @page A4 quer und «Plan» nur das Planblatt mit @page in Rollengrösse;
// der jeweils andere Teil ist im Druck ausgeblendet. Massstab 1:200 bzw. 1:500 bei 96 dpi (1 mm = 3,78 px; der Druckdialog muss auf 100 % stehen). Auf Wunsch
// das abgewickelte Luftbild als Hintergrund (wird hier eigens gerechnet).
import { useEffect, useMemo, useState } from 'react'
import { useDruckauftrag, druckRegel, PX_JE_MM, RAND_MM, type Rolle } from './druck'
import { createPortal } from 'react-dom'
import { haltestelleImPlan, haltLageText, PlanSvg, PlanTitelblock, Uebersicht, LEGENDE_TEXT, PLAN_NAME, planAusrichtungText, planQuellenKurz, pxJeM, planHoehe, planRahmen, Q_MAX, TITELBLOCK_ABSTAND_MM, TITELBLOCK_MM, type Massstab, type PlanArt, type PlanDaten } from './Bestandsplan'
import { luftbildFuer, type LuftbildAbgewickelt } from './bestandLuftbild'
import { lageAbbildung, type LageAbbildung, type PlanModus } from './bestand'
import type { LuftbildQuelle } from './markierungen'
import type { SegmentZeile } from './SegmentTabelle'
import { seiteA, seiteB, type Quelle } from './strecke'
import { formAnzeige } from './fuehrungsform'
import { PFEIL_KURZ } from './ebenen'
import { PARK_SCHWELLE } from './parkierung'
import { inselMitHand } from './segmentwerte'
import { handWirksam } from './querschnittHand'
import { QUERUNG_TEXT } from './bestandOsm'
import { parkFeldJeSeite } from './aufteilung'
import { parkMassText } from './parkAmBord'
import { fgsHandVon } from './fgsHand'
import { LAGE_VON_HAND } from './kartenbaustein/streifenHand'

// Rolle, Masse und Druckauftrag seit 12.11.2026 (Etappe E7) aus druck.ts, gemeinsam mit dem Planungsbericht
export type { Rolle }
const KUERZEL: Partial<Record<Quelle, string>> = { amtlich: 'G', osm: 'O', manuell: 'H', markierung: 'M', luftbild: 'L', av: 'AV', gemessen: 'gem', bestaetigt: 'B', fahrplan: 'F', abgeleitet: 'abg', modell: 'NPVM', angenommen: 'ang' }
const kz = (q?: Quelle) => (q ? ` (${KUERZEL[q] ?? q})` : '')
const m1 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(1).replace('.', ','))
const m2 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2).replace('.', ','))

// Höhe des Plans auf dem Rollenblatt [px]: seit 13.11.2026 (Plan «Drei Pläne», P5) immer EIN Plan; der Vergleich mit zwei Plänen
// untereinander (Etappe E4) ist entfallen.
// abb (seit 13.11.2026): mit der Lageabbildung die Höhe aus deren Ausdehnung (lagetreu: Knicke machen den Plan höher), ohne
// wie bisher die des abgewickelten Plans. Beispiel 1:200, 450 m mit Knick 45° in der Mitte: Ausdehnung 433 × 127 m, Plan lagetreu
// rund 685 mm hoch statt 250 mm abgewickelt (passt nicht auf 600 mm; bei 1:500 rund 300 mm).
export const planblattHoehePx = (k: number, abb?: LageAbbildung) => (abb ? planRahmen(abb, k).hoehe : planHoehe(k))
// Länge des Rollenblatts [mm] (seit 13.11.2026, D4): Plan + Titelblock links (TITELBLOCK_MM + Abstand) + Rand beidseitig.
// Beispiel 1:500 abgewickelt, 450 m: Plan 3481 px = 921 mm → bisher 942 mm, mit Titelblock 1128 mm.
export const planblattBreiteMm = (planBreitePx: number) => Math.ceil(planBreitePx / PX_JE_MM + TITELBLOCK_MM + TITELBLOCK_ABSTAND_MM + 2 * RAND_MM)
// Breite des Planblatts auf dem Bildschirm [px] (Artikel des Rollenblatts)
export const planblattBreitePx = (planBreitePx: number) => planBreitePx + (TITELBLOCK_MM + TITELBLOCK_ABSTAND_MM + 2 * RAND_MM) * PX_JE_MM
// Passt der Plan samt Rand und Kopfzeile (12 mm) auf die Rolle? Sonst schlägt die Leiste 600 mm vor
export const planPasstAufRolle = (k: number, rolle: Rolle, abb?: LageAbbildung) => planblattHoehePx(k, abb) / PX_JE_MM + 2 * RAND_MM + 12 <= rolle
// Hinweis, wenn der Plan nicht auf die Rolle passt (seit 13.11.2026 mit der Darstellung): 300 → 600 mm; auf 600 mm lagetreu zu hoch →
// abgewickelt oder 1:500; abgewickelt zu hoch → 1:500
export function rollenHinweis(passt: boolean, rolle: Rolle, modus: PlanModus): string {
  if (passt) return ''
  if (rolle === 300) return ' Der Plan ist höher als die Rolle: 600 mm wählen.'
  return modus === 'lagetreu' ? ' Der Plan ist lagetreu zu hoch: abgewickelt wählen oder 1:500.' : ' Der Plan ist auch für 600 mm zu hoch: Massstab 1:500 wählen.'
}

// Dateiname-Art je Plan (seit 13.11.2026, Plan «Drei Pläne», P5): VeloroutenCheck_Plan-Bestand_Abschnitt-3_2026-11-13.pdf usw.
export const PLAN_DATEI: Record<PlanArt, string> = { bestand: 'Plan-Bestand', planung: 'Plan-Planung', aenderung: 'Plan-Aenderungen' }

export default function BestandBericht({ daten, modus = 'bestand', zeilen, lsa, nr, titel, stadtName, massstab: massstabStart, luftbildQuelle, luftbildAn, quellen, schliessen }: {
  daten: PlanDaten                             // Plandaten im Modus (App: planDatenVon(…, modus))
  // seit 13.11.2026 (Plan «Drei Pläne», P5; ersetzt planung/vergleich): welcher Plan. 'bestand' mit Seite 1 (Tabelle, Übersicht),
  // 'planung' (Übersichtsplan der Planung) und 'aenderung' (Änderungsplan) nur das Planblatt
  modus?: PlanArt
  zeilen: SegmentZeile[]                       // Segmente des Abschnitts in Streckenrichtung (mit ihren Werten)
  lsa?: Map<number, { n: number; fussgaenger: number }>
  nr: number; titel: string; stadtName: string
  massstab: Massstab
  luftbildQuelle: LuftbildQuelle; luftbildAn: boolean
  quellen: string[]
  schliessen: () => void
}) {
  const [massstab, setMassstab] = useState<Massstab>(massstabStart)
  const [mitBild, setMitBild] = useState(luftbildAn)
  // Darstellung (seit 13.11.2026): lagetreu (Standard) oder abgewickelt, eigener Umschalter im Bericht
  const [darstellung, setDarstellung] = useState<PlanModus>('lagetreu')
  const abb = useMemo(() => lageAbbildung(daten.ab, darstellung, Q_MAX), [daten.ab, darstellung])
  const [bildFehler, setBildFehler] = useState('')
  const [luftbild, setLuftbild] = useState<LuftbildAbgewickelt | null>(null)
  const [bildStatus, setBildStatus] = useState<'' | 'laedt' | 'fehler'>('')
  const nurPlan = modus !== 'bestand'   // ohne Seite 1
  // Rolle: 300 mm, ausser der Plan passt beim Öffnen nicht darauf → 600 mm vorgeschlagen
  const [rolle, setRolle] = useState<Rolle>(() => (planPasstAufRolle(pxJeM(massstabStart), 300, lageAbbildung(daten.ab, 'lagetreu', Q_MAX)) ? 300 : 600))
  // laufender Druckauftrag: nur Seite 1 (A4 quer) oder nur der Plan (Rolle); die @page-Grösse gilt dann für das ganze Dokument
  const [druck, setDruck] = useDruckauftrag<'seite1' | 'plan'>()
  const k = pxJeM(massstab)
  // Planblatt: Breite aus dem Abschnitt (lagetreu aus der Ausdehnung), Höhe = Rollenbreite; der Plan selbst ist abgewickelt
  // planHoehe(k) hoch (bei 1:200 rund 230 mm), lagetreu je nach Knick höher
  const planBreitePx = planRahmen(abb, k).breite
  const blattBreiteMm = planblattBreiteMm(planBreitePx), blattHoeheMm = rolle
  const planPasst = planPasstAufRolle(k, rolle, abb)
  useEffect(() => {
    if (!mitBild) return
    let aktiv = true
    setBildStatus('laedt')
    luftbildFuer(daten.ab, abb, k, luftbildQuelle).then(b => { if (aktiv) { setLuftbild(b); setBildStatus('') } })
      .catch((e: unknown) => { if (aktiv) { setBildStatus('fehler'); setBildFehler(e instanceof Error ? e.message : String(e)) } })
    return () => { aktiv = false }
  }, [mitBild, daten.ab, abb, k, luftbildQuelle])
  useEffect(() => {
    const alt = document.title
    const d = new Date(), zz = (x: number) => String(x).padStart(2, '0')
    document.title = `VeloroutenCheck_${PLAN_DATEI[modus]}_Abschnitt-${nr}_${d.getFullYear()}-${zz(d.getMonth() + 1)}-${zz(d.getDate())}`
    document.body.classList.add('bericht-offen')
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') schliessen() }
    window.addEventListener('keydown', esc)
    return () => { document.title = alt; document.body.classList.remove('bericht-offen'); window.removeEventListener('keydown', esc) }
  }, [nr, schliessen, modus])
  const datum = new Date().toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const wartet = mitBild && bildStatus === 'laedt'
  const spText = (xs?: string[]) => (!xs ? '–' : `${xs.length}${xs.some(x => x !== 'keine') ? ` ${xs.map(x => PFEIL_KURZ[x] ?? x).join('')}` : ''}`)
  const kopf = (
    <thead><tr><td><div className="bericht-rand-oben"><span className="bericht-kennung">VeloroutenCheck v{__APP_VERSION__} · {PLAN_NAME[modus]} · {titel} · {datum}</span></div></td></tr></thead>
  )
  return createPortal(
    <div className="bericht bestand-bericht" role="dialog" aria-label={nurPlan ? PLAN_NAME[modus] : 'Bericht Bestandesaufnahme'}>
      <div className="bericht-leiste nicht-drucken">
        {!nurPlan && <button className="bericht-knopf" onClick={() => setDruck('seite1')} title="Nur die Seite 1 (Tabelle und Übersicht) drucken oder als PDF speichern, A4 quer">Seite 1 drucken (A4 quer)</button>}
        <button className="bericht-knopf" onClick={() => setDruck('plan')} disabled={wartet} title={wartet ? 'Luftbild wird noch abgewickelt' : `Nur den ${PLAN_NAME[modus]} drucken oder als PDF speichern, ein Blatt ${blattBreiteMm} × ${blattHoeheMm} mm`}>
          {wartet ? 'Luftbild lädt …' : `${PLAN_NAME[modus]} drucken (${blattBreiteMm} × ${blattHoeheMm} mm)`}</button>
        <button className="bericht-knopf zweit" onClick={schliessen}>Zurück</button>
        <span>Massstab</span>
        {([200, 500] as Massstab[]).map(m => <button key={m} className={`bericht-knopf${massstab === m ? '' : ' zweit'}`} onClick={() => setMassstab(m)}>1:{m}</button>)}
        <span>Darstellung</span>
        {(['lagetreu', 'abgewickelt'] as PlanModus[]).map(m => <button key={m} className={`bericht-knopf${darstellung === m ? '' : ' zweit'}`} onClick={() => setDarstellung(m)}>{m}</button>)}
        <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={mitBild} onChange={e => setMitBild(e.target.checked)} /> Luftbild</label>
        <span>Rolle</span>
        {([300, 600] as Rolle[]).map(r => <button key={r} className={`bericht-knopf${rolle === r ? '' : ' zweit'}`} onClick={() => setRolle(r)}>{r} mm</button>)}
        <span className="klein">{nurPlan ? 'Der Plan' : 'Zwei Druckaufträge: Seite 1 auf A4 quer, der Plan'} als ein Blatt {blattBreiteMm} × {blattHoeheMm} mm (Rolle). Im Druckdialog Papierformat «Standard» bzw. das vorgeschlagene lassen, Massstab 100 %, keine Anpassung an die Seite, Hintergrundgrafiken einschalten.{rollenHinweis(planPasst, rolle, darstellung)}{bildStatus === 'fehler' ? ` Luftbild nicht ladbar: ${bildFehler}` : luftbild?.fehlend ? ` Luftbild: ${luftbild.fehlend} Kachel(n) fehlen (leer gelassen).` : ''}</span>
      </div>
      {/* Seite 1: Kopf, Tabelle, Übersicht (nur beim Bestandesplan) */}
      {!nurPlan && <article className="bericht-seite bestand-seite">
        <table className="bericht-rahmen">
          {kopf}
          <tfoot><tr><td><div className="bericht-rand-unten" /></td></tr></tfoot>
          <tbody><tr><td>
            <h1><img className="bericht-logo" src={import.meta.env.BASE_URL + 'logo.svg'} alt="" width={34} height={34} />Bestandesaufnahme</h1>
            <p className="klein">Abschnitt {nr} · {titel} · Bewertungsstandard {stadtName} · {datum}</p>
            <h2>Segmente in Streckenrichtung</h2>
            <p className="klein">Herkunft in Klammern: G Geoportal, O OpenStreetMap, M Markierung, L Luftbild, H von Hand, AV amtliche Vermessung, F Fahrplan. Werte je Segment; Fahrbahn und Trottoirs sind Mediane der Querschnitte senkrecht zum AV-Bord (Fahrbahn alle 1 m, Trottoir alle 5 m; ohne Bord quer zur OSM-Achse, aus OSM geschätzt).</p>
            <table className="bericht-tabelle bestand-tabelle">
              <thead><tr>
                <th>Segment</th><th>von – bis</th><th>Tempo</th><th>DTV</th><th>Routentyp</th><th>Fahrbahn</th><th>LSA</th>
              </tr></thead>
              <tbody>
                {zeilen.map(z => {
                  const s = z.sec, l = lsa?.get(z.c.id), h = z.c.hand, sg = daten.segmente.find(x => x.id === z.c.id)
                  const einbahn = s.richtung === 'eine'
                  const lsaWert = h?.lsa ?? (l ? l.n > 0 : undefined)
                  return (
                    <tr key={z.c.id}>
                      <td>{sg?.nr ? `${sg.nr} · ` : ''}way {z.c.wayId}{z.c.teil ? ` (Teil ${z.c.teil.nr}/${z.c.teil.anzahl})` : ''}<br /><span className="klein">{z.c.name} · {Math.round(z.c.len)} m{einbahn ? ' · Einbahn' : ''}</span></td>
                      <td>{sg ? `${Math.round(sg.s0)} – ${Math.round(sg.s1)} m` : '–'}</td>
                      <td>{Number.isFinite(s.speed) ? s.speed : '–'}{kz(s.quelle.speed)}</td>
                      <td>{Number.isFinite(s.dtv) ? s.dtv.toLocaleString('de-CH') : '–'}{kz(s.quelle.dtv)}</td>
                      <td>{s.routentyp || '–'}{kz(s.quelle.routentyp)}</td>
                      {/* Codeprüfung 16.11.2026 (VC20): mit Querschnitt von Hand dessen verfügbare Fahrbahn (wie Segmenttabelle und Plan) */}
                      <td>{sg?.heuteVonHand && sg.verfuegbar != null && Number.isFinite(sg.verfuegbar) ? `${m2(sg.verfuegbar)} m (H)` : `${m1(sg?.av?.fahrbahn)} m`}</td>
                      <td>{lsaWert == null ? '–' : lsaWert ? `ja${l && h?.lsa == null ? (l.fussgaenger === l.n ? ', Fussgänger' : ', Knoten') : ''}` : 'nein'}{h?.lsa != null ? ' (H)' : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="klein" style={{ marginTop: 6 }}>Querschnitt je Segment in der Reihenfolge von links (Rand der Seite B) nach rechts (Rand der Seite A), wie in der Planung.</p>
            <table className="bericht-tabelle bestand-tabelle">
              <thead><tr>
                <th>Segment</th><th>Trottoir B</th><th>Parkierung B</th><th>Seite B · Führungsform</th><th>Haltestelle B</th><th>Spuren B</th><th>Insel</th><th>Spuren A</th><th>Haltestelle A</th><th>Seite A · Führungsform</th><th>Parkierung A</th><th>Trottoir A</th>
              </tr></thead>
              <tbody>
                {zeilen.map(z => {
                  const s = z.sec, h0 = z.c.hand, sg = daten.segmente.find(x => x.id === z.c.id), av = sg?.av
                  const einbahn = s.richtung === 'eine', bWay = z.aWay === 'rechts' ? 'links' : 'rechts'
                  // VC20: Werte von Hand, wie sie gelten (mit Querschnitt von Hand aus seinen Elementen, wie die Segmenttabelle)
                  const h = handWirksam(h0, undefined, !!z.c.einbahn).hand
                  const parkA = h?.parken?.[z.aWay] ?? ((z.c.bern?.parken?.[z.aWay] ?? 0) >= PARK_SCHWELLE), parkB = h?.parken?.[bWay] ?? ((z.c.bern?.parken?.[bWay] ?? 0) >= PARK_SCHWELLE)
                  const insel = inselMitHand(av?.insel, h?.insel, NaN)
                  const halt = h?.haltestelle ?? (!!h?.haltestellentyp?.rechts || !!h?.haltestellentyp?.links || !!z.c.bern?.oevHalt)
                  const typA = seiteA(s).haltestellentyp, typB = einbahn ? 'keine' : seiteB(s).haltestellentyp
                  // VC21: «nein» je Seite (SegmentHand.ohneHaltestelle) wie SegmentTabelle.haltWahl
                  const haltText = (typ: string, way: 'rechts' | 'links') => (h?.ohneHaltestelle?.[way] ? 'nein (H)' : typ !== 'keine' ? typ : halt ? `ja${z.c.bern?.oevHaltName ? `, ${z.c.bern.oevHaltName}` : ''}` : 'nein')
                  const tr = (v0: number | null | undefined, way: 'rechts' | 'links') => {
                    const hv = h?.trottoir?.[way], v = hv !== undefined ? (hv == null || !Number.isFinite(hv) || hv <= 0 ? null : hv) : v0
                    return `${v == null ? (av || hv !== undefined ? 'keines' : '–') : `${m2(v)} m`}${hv !== undefined ? ' (H)' : ''}`
                  }
                  // Längsparkierung aus den Parkfeldern am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4): erfasste Feldtiefe und angesetzte
                  // Breite des Querschnitts von heute dieses Segments
                  const pf = parkFeldJeSeite(sg?.ausgang ?? [])
                  const feld = (t?: { parkFeld?: { erfasst: number; angesetzt: number } }, ja?: boolean) => (ja && t?.parkFeld
                    ? <><br /><span className="klein">{parkMassText(t.parkFeld.erfasst, t.parkFeld.angesetzt)}{t.parkFeld.angesetzt - t.parkFeld.erfasst > 0.005 ? '*' : ''}</span></> : null)
                  return (
                    <tr key={z.c.id}>
                      <td>{sg?.nr ? `${sg.nr} · ` : ''}way {z.c.wayId}</td>
                      <td>{tr(av?.trottoir?.b, bWay)}</td>
                      <td>{parkB ? 'ja' : 'nein'}{h?.parken?.[bWay] != null ? ' (H)' : ''}{feld(pf.B, parkB)}</td>
                      <td>{einbahn ? 'Einbahn' : <>{formAnzeige(seiteB(s).ist) || 'offen'}{kz(s.gegen?.quelle.ist ?? s.quelle.ist)}{Number.isFinite(seiteB(s).breite) ? <><br />{m2(seiteB(s).breite)} m{kz(s.gegen?.quelle.breite ?? s.quelle.breite)}</> : null}</>}</td>
                      <td>{einbahn ? '–' : haltText(typB, bWay)}</td>
                      <td>{einbahn ? '–' : spText(s.spuren?.b)}{!einbahn && h?.spuren ? ' (H)' : ''}</td>
                      <td>{h?.insel !== undefined ? (insel ? `${m2(insel.breite)} × ${insel.laenge} m (H)` : 'keine (H)') : av?.inseln?.length ? av.inseln.map((i, k) => `I${k + 1} ${m2(i.breite)} × ${i.laenge} m`).join(', ') : 'keine'}</td>
                      <td>{spText(s.spuren?.a)}{h?.spuren ? ' (H)' : ''}</td>
                      <td>{haltText(typA, z.aWay)}</td>
                      <td>{formAnzeige(seiteA(s).ist) || 'offen'}{kz(s.quelle.ist)}{Number.isFinite(seiteA(s).breite) ? <><br />{m2(seiteA(s).breite)} m{kz(s.quelle.breite)}</> : null}</td>
                      <td>{parkA ? 'ja' : 'nein'}{h?.parken?.[z.aWay] != null ? ' (H)' : ''}{feld(pf.A, parkA)}</td>
                      <td>{tr(av?.trottoir?.a, z.aWay)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {daten.segmente.some(sg => { const pf = parkFeldJeSeite(sg.ausgang ?? []); return !!(pf.A || pf.B) }) &&
              <p className="klein" style={{ marginTop: 4 }}>Parkierung: Parkfelder des Geoportals am AV-Bord, erfasste Feldtiefe und angesetzte Breite getrennt. * Feld schmaler als die Regelbreite (Bern 1,90 m): zur Fahrbahn hin auf sie ergänzt, die äussere Feldkante bleibt (Rechenannahme).</p>}
            <h2>Übersicht</h2>
            <p className="klein">Der ganze Abschnitt ({Math.round(daten.ab.laenge)} m) wie die Karte von oben: {planAusrichtungText(daten.peilungA)} Senkrechte Striche: Segmentgrenzen; schwarze Balken: Fussgängerstreifen; Kreise: Knoten; rot: Lichtsignale; türkis: Haltestellen. Der Plan folgt als Blatt 2 im Massstab 1:{massstab} ({blattBreiteMm} × {blattHoeheMm} mm).</p>
            <Uebersicht d={daten} hoehe={40} />
            {daten.osm && (daten.osm.knoten.length > 0 || daten.osm.fgs.length > 0 || daten.osm.haltestellen.length > 0) && <>
              <h2>Knoten, Fussgängerstreifen und Haltestellen</h2>
              <table className="bericht-tabelle"><thead><tr><th>Station</th><th>Objekt</th><th>Angaben</th></tr></thead><tbody>
                {[...daten.osm.knoten.map(n => ({ s: n.s, art: `Knoten ${n.id}`, text: `${n.armeTotal} Arme${n.name ? ` (${n.name})` : ''}${n.lsa ? ' · LSA' : ''}` })),
                  // seit 14.11.2026 (Plan AV-Geometrie A5) mit dem Vermerk, wenn die Lage von Hand angepasst ist (Section.fgsHand)
                  ...daten.osm.fgs.map(f => ({ s: f.s, art: `${f.art === 'fgs' ? 'FGS' : 'Querung'} ${f.id}`, text: `${QUERUNG_TEXT[f.art]}${f.signal ? ' · LSA' : ''}${f.insel ? ' · Schutzinsel' : ''}${fgsHandVon(daten.fgsHand, f) ? ` · ${LAGE_VON_HAND}` : ''}` })),
                  // Seite und Typ aus dem Segment an der Station (seit 13.11.2026 abends, wie im Plan: haltestelleImPlan)
                  ...daten.osm.haltestellen.map(h => {
                    const hp = haltestelleImPlan(h, daten.segmente.find(x => h.s >= x.s0 && h.s <= x.s1), daten.hsTyp)
                    // seit 13.11.2026 abends mit BAV-Kante und Quelle der Lage (wie der Plan); seit 14.11.2026 auch die gemessene
                    // Haltestellenmarkierung (Lage gemessen, Feld und Länge) und die Haltestelle nur aus der Messung
                    const bez = h.kante?.bezeichnung.replace(/^Kante\s+/i, '').trim()
                    const art = h.nurGemessen ? 'ÖV' : h.nurBav ? 'ÖV' : h.tram ? 'Tram' : 'Bus'
                    const feld = hp.lage === 'gemessen' ? ` · Feld ${Math.round(hp.s0)}–${Math.round(hp.s1)} m, Länge ${hp.laenge.toFixed(2).replace('.', ',')} m` : ''
                    return { s: h.s, art: h.nurGemessen ? h.name : `Haltestelle ${h.name}`, text: `${art}${bez ? `, Kante ${bez}` : ''}, Seite ${hp.seite ? hp.seite.toUpperCase() : 'offen'}${hp.typ ? ` · ${hp.typ}` : ''}${h.bucht ? ' · Bucht (OSM)' : ''} · ${haltLageText(h, hp)}${feld}` }
                  })]
                  .sort((a, b) => a.s - b.s).map((o, i) => <tr key={i}><td>{Math.round(o.s)} m</td><td>{o.art}</td><td>{o.text}</td></tr>)}
              </tbody></table>
            </>}
            <div className="bericht-fuss">
              <p><b>Quellen:</b> {quellen.join(' · ')}</p>
              <p>{LEGENDE_TEXT}</p>
            </div>
          </td></tr></tbody>
        </table>
      </article>
      }
      {/* Druckregel des laufenden Auftrags: EINE Seitengrösse für das Dokument, der andere Teil ausgeblendet */}
      {druck === 'seite1' && <style>{druckRegel('A4 landscape', ['.bestand-planblatt'])}</style>}
      {druck === 'plan' && <style>{druckRegel(`${blattBreiteMm}mm ${blattHoeheMm}mm`, ['.bestand-seite:not(.bestand-planblatt)'], '.bestand-planblatt { break-before: auto !important; page-break-before: auto !important; }')}</style>}
      <article className="bericht-seite bestand-seite bestand-planblatt" style={{ width: planblattBreitePx(planBreitePx), maxWidth: 'none' }}>
        {/* seit 13.11.2026 (D4): Titelblock mit Zeichenerklärung links am Blattanfang statt der Kopfzeile über dem Plan */}
        <div className="planblatt-inhalt" style={{ padding: `${RAND_MM}mm`, gap: `${TITELBLOCK_ABSTAND_MM}mm` }}>
          <PlanTitelblock plantitel={PLAN_NAME[modus]}
            titel={`Abschnitt ${nr} · ${titel}`} d={daten} massstab={massstab} datum={datum} lage={planAusrichtungText(daten.peilungA, abb)}
            quellen={planQuellenKurz(quellen, mitBild && luftbild ? (luftbild.quelle === 'bern2026' ? 'Orthofoto Stadt Bern 2026' : 'SWISSIMAGE (swisstopo)') : undefined)} />
          <div>
            <PlanSvg d={daten} k={k} abb={abb} luftbild={mitBild ? luftbild : null} id="planblatt" baender={false} />
          </div>
        </div>
      </article>
    </div>,
    document.body,
  )
}
