// ── Planung je Segment (seit 12.11.2026, Umsetzungsplan «Planung über einen ganzen Abschnitt», Etappe E6) ──────────────
// Dateiname SegmentPlanKasten.tsx statt SegmentPlanung.tsx (Plan): auf macOS (Dateisystem ohne Gross-/Kleinschreibung) löste
// der Import './SegmentPlanung' zu segmentplanung.ts auf (TypeScript TS1149, Vite ebenso).
//
// Kasten unter dem Konzept des Abschnitts im Reiter «Planen»: je Segment eine Zeile mit dem Ergebnis von planungJeSegment
// (segmentplanung.ts): Status (Konzept, Abweichung, von Hand, offen), Massnahme bzw. Grund, Note heute → mit der Planung des
// Segments, Fahrbahn. Aufgeklappt: Skizzenpaar Heute/Planung im gemeinsamen Massstab, Bilanz, Prüfung je Element, Befund der
// Kernfahrbahn und die Varianten des Segments zum Tauschen. Gespeichert wird nur die Wahl (section.segmentPlanung[candId].variante),
// alles andere wird gerechnet (Plan Abschnitt 3). Die Abschnittsnote bleibt die des Konzepts; die Noten je Segment sind nur Anzeige.
// Seit Etappe E8: «Von Hand anpassen» kopiert die gerechnete Planung des Segments nach segmentPlanung[candId].aufteilung und richtet
// die Elementliste von AufteilungPlanen darauf (Status «von Hand»); «Automatisch» löscht sie wieder.
// Seit 13.11.2026 (Plan «Zwei Ansichten», Etappe Z4): die Wahl steht als Auswahlfeld direkt in der Segmentzeile (auswahlFeld,
// auswahlAnwenden); der Zeilenkopf ist ein <div> mit eigenem Aufklapp-Knopf (ein <select> in einem <button> wäre ungültig).
// Aufklappen von aussen über die Prop aufklappen (Nummern in der Zusammenfassung unter dem Konzept, Planung.tsx).
import { useEffect, useRef, useState } from 'react'
import { bilanz, bilanzText, haltUmfeld, linksDerMitte, mitSeitenraum, pruefeKernfahrbahn, pruefeTeil, pruefungText, umfeldVon,
  type Aufteilung } from './aufteilung'
import { numDE } from './csv'
import type { Routentyp, Stadt } from './fuehrungsform'
import { QuerschnittSkizze } from './Querschnitt'
import { KONZEPT_HAND, heuteRestZeile, planFehlmass, planRestText, type SegmentEingabe, type SegmentPlan, type SegmentVariante, type SegmentWahl } from './segmentplanung'
import type { Section } from './strecke'
import { CITIES } from './cityConfig'
import { TEIL_FARBE, kleinKnopfStyle, noteColor } from './ui'

// seit 14.11.2026 (Plan Ablauf Bestand/Planung K4) «Konzept von Hand»: das Konzept ist eine Planung von Hand und gilt wörtlich je Segment
const STATUS_TEXT: Record<SegmentPlan['status'], string> = { konzept: 'Konzept', konzeptHand: KONZEPT_HAND, abweichung: 'Abweichung', hand: 'von Hand', offen: 'offen' }
// Abstand einer Variante zum Konzept (segmentplanung.ts, abstandZumKonzept), in Worten
const ABSTAND_TEXT = ['wie Konzept', 'gleiche Form, schmaler', 'andere Form', 'anderes Tempo']

// kleine Notenmarke (nur die Zahl; die Zeile ist eng)
function NoteKlein({ note }: { note: number | null }) {
  if (note == null) return <span style={{ color: 'var(--text-muted)' }}>–</span>
  const c = noteColor(note)
  return <span style={{ background: c.bg, color: c.fg, borderRadius: 6, padding: '1px 6px', fontWeight: 700, whiteSpace: 'nowrap' }}>{numDE(note, 1)}</span>
}

// Wahl je Segment schreiben (nur die Variante; eine von Hand geänderte Planung, Etappe E8, bleibt); leer → Eintrag weg.
// Seit 13.11.2026 (Z4) ausserhalb der Komponente, damit Auswahlfeld und Knöpfe dieselbe Logik nutzen und sie ohne Browser prüfbar ist.
export function wahlSetzen(section: Section, candId: number, variante: string | undefined, undo: string,
  onPlanungPatch: (patch: Partial<Section>, undo?: string) => void) {
  const alle = { ...(section.segmentPlanung ?? {}) }
  const { variante: _v, ...rest } = alle[candId] ?? {}
  const neu: SegmentWahl = variante ? { ...rest, variante } : rest
  if (Object.keys(neu).length) alle[candId] = neu
  else delete alle[candId]
  onPlanungPatch({ segmentPlanung: Object.keys(alle).length ? alle : undefined }, undo)
}

// gewählt ist eine Variante, wenn das Segment sie gerade zeigt (Konzept: Status konzept bzw. seit 14.11.2026 konzeptHand, sonst Abweichung)
const istAktiv = (p: SegmentPlan, v: SegmentVariante) => v.text === p.text && (v.konzept ? p.status === 'konzept' || p.status === 'konzeptHand' : p.status === 'abweichung')
// Text des Konzepts ohne Vorsatz «Konzept: » und ohne «(erzwungen)» (das sagt der Zusatz im Auswahlfeld)
const konzeptKurz = (t: string) => t.replace(/^(.*\+ )?Konzept: /, '$1')
const noteText = (n: number) => (Number.isFinite(n) ? numDE(n, 1) : '–')

// Auswahlfeld der Segmentzeile (seit 13.11.2026, Z4): Einträge und gewählter Wert. Werte: 'konzept', 'v<i>' (Index in p.varianten),
// 'hand' (von Hand anpassen), 'automatisch' (Planung von Hand löschen), '' (nichts gewählt, z. B. Status offen).
// null: kein Auswahlfeld (nichts zu wählen).
export interface AuswahlEintrag { wert: string; text: string; aus?: boolean }
export function auswahlFeld(p: SegmentPlan, mit: { hand?: boolean; automatisch?: boolean }): { eintraege: AuswahlEintrag[]; wert: string } | null {
  const e: AuswahlEintrag[] = []
  p.varianten.forEach((v, i) => {
    // Konzept von Hand (seit 14.11.2026): gilt ohne Wahl; Fehlmass statt «erzwingen»
    if (v.konzept && v.hand) {
      const r = planFehlmass(p) ? ` · Fehlmass Fahrbahn ${numDE(-p.planRest!.fahrbahn.rest, 2)} m` : ''
      e.push({ wert: 'konzept', text: `${KONZEPT_HAND} · Note ${noteText(v.noteNach)}${r}` })
    } else if (v.konzept) {
      const zusatz = p.konzeptPasst ? '' : p.erzwungen ? ' · ohne Platz, erzwungen' : ' · ohne Platz, erzwingen'
      e.push({ wert: 'konzept', text: `Konzept: ${konzeptKurz(v.text).replace(/ \(erzwungen\)$/, '')} · Note ${noteText(v.noteNach)}${zusatz}` })
    } else e.push({ wert: `v${i}`, text: `${v.text} · Note ${noteText(v.noteNach)}` })
  })
  // Konzept zuerst (planungJeSegment stellt es schon an den Anfang; hier sicherheitshalber)
  e.sort((x, y) => (x.wert === 'konzept' ? -1 : 0) - (y.wert === 'konzept' ? -1 : 0))
  // «Von Hand anpassen» seit 14.11.2026 (Plan Ablauf Bestand/Planung K4) auch ohne gerechnete Planung des Segments: es beginnt dann mit
  // seinem Querschnitt von heute
  if (mit.hand) e.push({ wert: 'hand', text: 'Von Hand anpassen …' })
  else if (p.status === 'hand') e.push({ wert: 'hand', text: 'von Hand', aus: true })
  if (mit.automatisch && p.status === 'hand') e.push({ wert: 'automatisch', text: 'Automatisch' })
  if (p.status === 'hand' ? e.length < 2 : !e.length) return null
  const i = p.varianten.findIndex(v => istAktiv(p, v))
  const wert = p.status === 'hand' ? 'hand' : i < 0 ? '' : p.varianten[i].konzept ? 'konzept' : `v${i}`
  if (!wert) e.unshift({ wert: '', text: p.status === 'offen' ? 'keine Planung – Variante wählen …' : 'Variante wählen …', aus: true })
  return { eintraege: e, wert }
}
// Wahl im Auswahlfeld ausführen: dieselbe Logik wie die Knöpfe in den Einzelheiten. Konzept: hat es Platz, löscht die Wahl
// (ohne Wahl gilt das Konzept), sonst wird es erzwungen (Konzepttext als Wahl); Variante: ihr Text als Wahl.
export function auswahlAnwenden(section: Section, p: SegmentPlan, wert: string, h: {
  onPlanungPatch?: (patch: Partial<Section>, undo?: string) => void
  onHandAnpassen?: (candId: number) => void
  onAutomatisch?: (candId: number) => void
}) {
  const undo = 'Variante rückgängig'
  if (wert === 'hand') return h.onHandAnpassen?.(p.candId)
  if (wert === 'automatisch') return h.onAutomatisch?.(p.candId)
  if (!h.onPlanungPatch) return
  if (wert === 'konzept') {
    const k = p.varianten.find(v => v.konzept)
    if (k) wahlSetzen(section, p.candId, p.konzeptPasst ? undefined : k.text, undo, h.onPlanungPatch)
    return
  }
  const v = /^v\d+$/.test(wert) ? p.varianten[Number(wert.slice(1))] : undefined
  if (v) wahlSetzen(section, p.candId, v.text, undo, h.onPlanungPatch)
}

export function SegmentPlanKasten({ section, segmente, plaene, nummern, wayIds, city, massstabCm, onHoverSegment, onPlanungPatch, rA, rB, aufgeklappt,
  aufklappen, onHandAnpassen, onAutomatisch, bearbeitet }: {
  section: Section
  segmente: SegmentEingabe[]                 // Segmente mit Querschnitt von heute (heuteJeSegment), mit dem Fussnetz des Abschnitts
  plaene: SegmentPlan[] | null               // planungAllerSegmente; null: kein Konzept (keine Planung oder wie heute)
  nummern?: Map<number, string>              // «Abschnitt.Segment» wie auf der Karte
  wayIds?: Map<number, number>               // OSM way je Segment (Anzeige)
  city: Stadt
  massstabCm: number                         // gemeinsamer Massstab mit den Skizzen des Abschnitts
  onHoverSegment?: (id: number | null) => void
  onPlanungPatch?: (patch: Partial<Section>, undo?: string) => void
  rA: string | null; rB: string | null
  aufgeklappt?: number[]                     // anfangs aufgeklappte Segmente (Tests)
  // Segment von aussen aufklappen und dorthin rollen (seit 13.11.2026, Z4; Nummern in der Zusammenfassung unter dem Konzept).
  // Statt eines kontrollierten offen-Sets (weniger Umbau): ein Auftrag {candId, mal}; mal zählt die Klicks, damit derselbe
  // Knopf nach dem Zuklappen wieder wirkt. Das offen-Set bleibt innen; der Auftrag fügt nur hinzu.
  aufklappen?: { candId: number; mal: number } | null
  onHandAnpassen?: (candId: number) => void  // Planung des Segments von Hand: Kopie anlegen, Elementliste darauf richten (E8)
  onAutomatisch?: (candId: number) => void   // Planung von Hand des Segments löschen (wieder gerechnet)
  bearbeitet?: number | null                 // Segment, dessen Planung die Elementliste gerade bearbeitet
}) {
  const [offen, setOffen] = useState<Set<number>>(() => new Set([...(aufgeklappt ?? []), ...(aufklappen ? [aufklappen.candId] : [])]))
  const kastenRef = useRef<HTMLDetailsElement>(null)
  const zeilenRef = useRef(new Map<number, HTMLDivElement>())
  // Auftrag von aussen: aufklappen (auch den Kasten selbst, falls zugeklappt) und die Zeile in die Mitte rollen
  useEffect(() => {
    if (!aufklappen) return
    const id = aufklappen.candId
    setOffen(o => (o.has(id) ? o : new Set(o).add(id)))
    if (kastenRef.current) kastenRef.current.open = true
    const r = requestAnimationFrame(() => zeilenRef.current.get(id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
    return () => cancelAnimationFrame(r)
  }, [aufklappen])
  const a = section.aufteilung
  if (!a) return null
  const breiten = CITIES[city].breiten
  const rt: Routentyp = section.routentyp || 'Velohauptroute'
  const nr = (id: number) => nummern?.get(id) ?? String(id)
  const klappe = (id: number) => setOffen(o => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n })
  // Ohne Konzept (Planung noch eine Kopie von heute) seit 14.11.2026 (Plan Ablauf Bestand/Planung K4) trotzdem je Segment eine Zeile
  // mit «Von Hand anpassen» (startet mit dem Querschnitt von heute des Segments), sofern die Planung sich bearbeiten lässt
  const zeilen: SegmentPlan[] | null = plaene ?? (onHandAnpassen && onPlanungPatch ? segmente.map(seg => ({ candId: seg.candId, status: 'offen' as const,
    text: '', aufteilung: null, note: null, noteHeute: null, varianten: [], hinweis: 'keine Planung des Abschnitts' })) : null)
  const konzeptHand = !!plaene?.some(p => p.status === 'konzeptHand')

  return (
    <details ref={kastenRef} className="vrc-klappe" open style={{ background: '#fff', border: '1px solid var(--border-subtle)', borderRadius: 8,
                                                  padding: '8px 12px', marginBottom: 10, fontSize: 14 }}>
      <summary style={{ fontWeight: 700, color: 'var(--text-strong)' }}>Planung je Segment{plaene ? ` (${plaene.length})` : ''}</summary>
      {!plaene ? (
        <div className="vrc-anleitung" style={{ marginTop: 6 }}>
          {/* seit 14.11.2026 (K4): eine Planung im Zustand «start» ist noch keine Planung; «Eigene Planung erstellen» oder ein Vorschlag */}
          <strong>Konzept wählen:</strong> Vorschlag übernehmen oder eigene Planung erstellen (oben). Solange die Planung nur die Kopie von
          heute ist, gibt es kein Konzept und keine Planung je Segment{zeilen ? '; einzelne Segmente lassen sich trotzdem von Hand planen' : ''}.
        </div>
      ) : (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '4px 0 6px' }}>
          {konzeptHand
            ? <>Konzept von Hand: Jedes Segment bekommt genau die Elemente und Breiten des Konzepts, auch die Fahrspuren; der Unterschied zur
              Fahrbahn und zum Seitenraum des Segments steht als Rest bzw. Fehlmass. Es gibt keine automatische Abweichung; je Segment lässt
              sich eine Variante wählen oder die Planung von Hand anpassen.</>
            : <>Jedes Segment bekommt das Konzept, wo es Platz hat (allenfalls mit weniger Parkierung), sonst seine beste eigene Variante
              (Abweichung). Je Segment lässt sich eine andere Variante wählen oder die Planung von Hand anpassen.</>}
          {' '}Die Note des Abschnitts bleibt die des Konzepts; die Noten je Segment dienen nur der Information.
        </div>
      )}
      {zeilen && (<>
        {zeilen.map(p => {
          const seg = segmente.find(x => x.candId === p.candId)
          if (!seg) return null
          const auf = offen.has(p.candId)
          const wahl = section.segmentPlanung?.[p.candId]
          const fb = Number.isFinite(seg.a0.fahrbahn) ? seg.a0.fahrbahn : seg.sec.fahrbahnbreite
          const status = p.erzwungen ? 'erzwungen' : p.status
          // Auswahlfeld nur, wo sich etwas ändern lässt (im Bericht ohne Rückrufe keins)
          const feld = onPlanungPatch ? auswahlFeld(p, { hand: !!onHandAnpassen, automatisch: !!onAutomatisch }) : null
          const zeilenText = p.status === 'offen' ? [p.hinweis, p.grund].filter(Boolean).join(' · ') || 'keine Planung möglich'
            : p.status === 'abweichung' && p.grund ? `${p.text} (${p.grund})` : p.text
          return (
            <div key={p.candId} className="vrc-sp-zeile" onMouseEnter={() => onHoverSegment?.(p.candId)} onMouseLeave={() => onHoverSegment?.(null)}
                 ref={el => { if (el) zeilenRef.current.set(p.candId, el); else zeilenRef.current.delete(p.candId) }}>
              {/* Zeilenkopf (seit 13.11.2026, Z4): Klick irgendwo klappt auf; der Knopf trägt Tastatur und aria-expanded (sein Klick
                  steigt zum Kopf auf, darum ohne eigenes onClick); das Auswahlfeld hält den Klick an */}
              <div className="vrc-sp-kopf" onClick={() => klappe(p.candId)}>
                <button type="button" className="vrc-sp-auf" aria-expanded={auf}
                        onFocus={() => onHoverSegment?.(p.candId)} onBlur={() => onHoverSegment?.(null)}
                        title={auf ? 'Einzelheiten zuklappen' : 'Skizzen, Bilanz, Prüfung und Varianten dieses Segments'}>
                  <span className="vrc-sp-nr">{auf ? '▾' : '▸'} {nr(p.candId)}</span>
                  <span className="vrc-sp-meta">way {wayIds?.get(p.candId) ?? '–'} · {numDE(seg.len, 0)} m · Fahrbahn {Number.isFinite(fb) ? `${numDE(fb, 2)} m` : '–'}</span>
                </button>
                <span className={`vrc-sp-chip ${status}`}>{status === 'erzwungen' ? 'Konzept erzwungen' : STATUS_TEXT[p.status]}</span>
                {feld && (
                  <select className="vrc-sp-wahl" aria-label={`Planung Segment ${nr(p.candId)}`} value={feld.wert}
                          title={feld.eintraege.find(e => e.wert === feld.wert)?.text}
                          onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}
                          onFocus={() => onHoverSegment?.(p.candId)} onBlur={() => onHoverSegment?.(null)}
                          onChange={e => auswahlAnwenden(section, p, e.target.value, { onPlanungPatch, onHandAnpassen, onAutomatisch })}>
                    {feld.eintraege.map(e => <option key={e.wert} value={e.wert} disabled={e.aus} hidden={e.aus && e.wert === ''}>{e.text}</option>)}
                  </select>
                )}
                <span className="vrc-sp-text">{zeilenText}{bearbeitet === p.candId && <strong> · in der Liste oben</strong>}</span>
                <span className="vrc-sp-note"><NoteKlein note={p.noteHeute} /> → <NoteKlein note={p.note} /></span>
              </div>
              {(p.hinweis && p.status !== 'offen') && <div style={{ fontSize: 12, color: '#92400e', paddingLeft: 20 }}>{p.hinweis}</div>}
              {/* Planung von Hand (seit 14.11.2026, K4): Rest bzw. Fehlmass gegenüber Fahrbahn und Seitenraum des Segments */}
              {p.planRest && (p.status === 'konzeptHand' || p.status === 'hand') && planRestText(p.planRest) && (
                <div className="vrc-sp-rest" style={{ fontSize: 12, color: planFehlmass(p) ? '#991b1b' : '#92400e', paddingLeft: 20, fontWeight: planFehlmass(p) ? 600 : 400 }}>
                  {planRestText(p.planRest)}</div>)}
              {auf && <SegmentEinzelheiten p={p} seg={seg} a={a} city={city} rt={rt} breiten={breiten} massstabCm={massstabCm}
                                           rA={rA} rB={rB} nr={nr(p.candId)} gewaehlt={!!wahl?.variante}
                                           onWahl={onPlanungPatch ? (v, undo) => wahlSetzen(section, p.candId, v, undo, onPlanungPatch) : undefined}
                                           onHand={onHandAnpassen ? () => onHandAnpassen(p.candId) : undefined}
                                           onAutomatisch={onAutomatisch && p.status === 'hand' ? () => onAutomatisch(p.candId) : undefined} />}
            </div>
          )
        })}
      </>)}
    </details>
  )
}

// Aufgeklappte Einzelheiten eines Segments
function SegmentEinzelheiten({ p, seg, a, city, rt, breiten, massstabCm, rA, rB, nr, gewaehlt, onWahl, onHand, onAutomatisch }: {
  p: SegmentPlan; seg: SegmentEingabe; a: Aufteilung; city: Stadt; rt: Routentyp
  breiten: (typeof CITIES)[keyof typeof CITIES]['breiten']; massstabCm: number; rA: string | null; rB: string | null; nr: string
  gewaehlt: boolean
  onWahl?: (variante: string | undefined, undo: string) => void
  onHand?: () => void
  onAutomatisch?: () => void
}) {
  const plan = p.aufteilung
  // Tempo des Konzepts (Tempo 30 aus dem Vorschlag) gilt für Lichtraum, Trottoir und Kernfahrbahn im Segment
  // Codeprüfung 16.11.2026 (VC31): das Tempo der Planung des Segments (eine Abweichung kann Tempo 30 haben), sonst das des Konzepts
  const tempoPlan = plan ? plan.tempo : a.tempo
  const sp = tempoPlan != null ? { ...seg.sec, speed: tempoPlan } : seg.sec
  const L = plan?.teile ?? []
  // VC8: das Netz der Planung des Abschnitts wie im Bericht (Bericht.tsx, ElementeTabelle je Segment)
  const umfeld = umfeldVon(sp, L, a.fussnetz ?? plan?.fussnetz, city)
  const links = linksDerMitte(L)
  const aq = plan ? mitSeitenraum(plan, seg.sec) : null
  const bl = aq ? bilanz(aq) : null, bt = aq && bl ? bilanzText(aq, bl) : null
  const kern = plan ? pruefeKernfahrbahn(sp, L, city) : []
  const einbahn = seg.sec.richtung === 'eine'
  const konzeptEintrag = p.varianten.find(v => v.konzept)
  const knopf = (label: string, onClick: () => void, title: string) => (
    <button type="button" onClick={onClick} title={title}
            style={{ ...kleinKnopfStyle, fontSize: 12, padding: '3px 8px', borderColor: 'var(--accent)', color: 'var(--accent)' }}>{label}</button>
  )
  return (
    <div className="vrc-sp-einzel">
      <QuerschnittSkizze titel={`Heute · Segment ${nr}`} teile={seg.a0.teile} einbahn={einbahn} massstabCm={massstabCm} richtungen={{ a: rA, b: rB }} />
      {plan
        ? <QuerschnittSkizze titel={`Planung · Segment ${nr} (${p.erzwungen ? 'Konzept erzwungen' : STATUS_TEXT[p.status]})`} teile={plan.teile}
                             einbahn={einbahn} massstabCm={massstabCm} richtungen={{ a: rA, b: rB }} />
        : <div style={{ fontSize: 12, color: '#92400e', margin: '6px 0' }}>Keine Planung: {[p.hinweis, p.grund].filter(Boolean).join(' · ') || 'keine Rechnung möglich'}</div>}
      {bt && (
        <div style={{ marginTop: 6, padding: '6px 10px', borderRadius: 8, fontSize: 12,
                      ...(bt.fehlmass ? { background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' }
                        : { background: '#f8fafc', border: '1px solid var(--border-subtle)', color: 'var(--text)' }) }}>
          {bt.kopf} · <strong>{bt.ergebnis}</strong>{bt.zusatz.length > 0 && <> · {bt.zusatz.join(' · ')}</>}
          {/* seit 13.11.2026: die Platzprüfung rechnete mit der schmalsten Stelle, die Aufteilung zeigt den Normalquerschnitt (Median) */}
          {p.schmalste && <> · schmalste Stelle {numDE(p.schmalste.breite, 2)} m{p.schmalste.s != null ? ` (bei ${numDE(p.schmalste.s, 0)} m)` : ''}</>}
          {p.erzwungen && p.fehlt != null && <div>Konzept erzwungen: Es fehlen {numDE(p.fehlt, 2)} m Fahrbahn ({p.grund}).</div>}
        </div>
      )}
      {/* Planung von Hand (seit 14.11.2026, K4): Rest bzw. Fehlmass gegenüber der Fahrbahn und dem Seitenraum des Segments, getrennt */}
      {plan && p.planRest && (p.status === 'konzeptHand' || p.status === 'hand') && (
        <div className="vrc-sp-planrest" style={{ marginTop: 4, fontSize: 12, color: planFehlmass(p) ? '#991b1b' : 'var(--text-muted-strong)' }}>
          {p.status === 'konzeptHand' ? `${KONZEPT_HAND}, wörtlich` : 'Von Hand'}: Fahrbahn {heuteRestZeile(p.planRest.fahrbahn)}
          {Number.isFinite(p.planRest.seitenraum.verfuegbar) && <> · Seitenraum {heuteRestZeile(p.planRest.seitenraum)}</>}
        </div>
      )}
      {plan && (
        <ol style={{ margin: '6px 0 0', paddingLeft: 20, fontSize: 12 }}>
          {L.map((t, i) => {
            const pr = pruefeTeil(t, rt, breiten, { ...umfeld, halt: haltUmfeld(L, i, seg.sec, plan), seite: links[i] ? 'B' : 'A' })
            return <li key={i} style={{ color: TEIL_FARBE[pr.status], fontWeight: 600 }}>{pruefungText(t, pr)}</li>
          })}
        </ol>
      )}
      {kern.length > 0 && (
        <div style={{ marginTop: 6, padding: '6px 10px', borderRadius: 8, fontSize: 12,
                      ...(kern.some(k => k.streng) ? { background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' }
                        : { background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e' }) }}>
          <strong>Kernfahrbahn:</strong>
          <ul style={{ margin: '2px 0 0', paddingLeft: 18 }}>{kern.map(k => <li key={k.text}>{k.text}</li>)}</ul>
        </div>
      )}
      {/* Varianten des Segments (Katalog), zuerst das Konzept selbst; je Segment tauschbar */}
      {p.status !== 'hand' && p.varianten.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
            <strong>Varianten dieses Segments ({p.varianten.length})</strong>
            {onWahl && konzeptEintrag && !p.konzeptPasst && !p.erzwungen &&
              knopf('Konzept erzwingen', () => onWahl(konzeptEintrag.text, 'Variante rückgängig'),
                'Das Konzept auch ohne Platz einsetzen; die Bilanz zeigt dann, wie viel Fahrbahn fehlt')}
            {/* «Automatisch» löscht die Wahl; wo das Konzept Platz hat, ist das zugleich «zurück zum Konzept» */}
            {onWahl && gewaehlt && knopf(p.konzeptPasst ? 'Zurück zum Konzept' : 'Automatisch', () => onWahl(undefined, 'Variante rückgängig'),
              p.konzeptPasst ? 'Die Wahl löschen: das Konzept des Abschnitts hat in diesem Segment Platz'
                : 'Die Wahl löschen: die beste Abweichung (kleinster Abstand zum Konzept, beste Note)')}
          </div>
          <div className="vrc-sp-varianten">
            {p.varianten.map(v => {
              const aktiv = istAktiv(p, v)
              return (
                <div key={v.text} className={`vrc-sp-variante${aktiv ? ' an' : ''}`}>
                  <span style={{ flex: '1 1 220px' }}>
                    {v.hand ? <strong>{KONZEPT_HAND}</strong> : v.konzept ? <><strong>Konzept: </strong>{konzeptKurz(v.text)}</> : v.text}
                    <span style={{ color: 'var(--text-muted)' }}> · {ABSTAND_TEXT[v.abstand] ?? ''} · Note {Number.isFinite(v.noteNach) ? numDE(v.noteNach, 1) : '–'}</span>
                    {v.konzept && !p.konzeptPasst && <span style={{ color: '#991b1b' }}> · ohne Platz</span>}
                    {aktiv && <strong> · gewählt</strong>}
                  </span>
                  {onWahl && !aktiv && !v.konzept && knopf('Diese Variante', () => onWahl(v.text, 'Variante rückgängig'), 'Diese Variante für dieses Segment wählen')}
                </div>
              )
            })}
          </div>
        </div>
      )}
      {/* Planung von Hand (seit E8): die Elementliste oben bearbeitet dann dieses Segment; «Automatisch» rechnet es wieder */}
      {(onHand || p.status === 'hand') && (
        <div style={{ marginTop: 8, fontSize: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {p.status === 'hand' && <span style={{ color: 'var(--text-muted)' }}>Die Planung dieses Segments ist von Hand geändert.</span>}
          {onHand && knopf('Von Hand anpassen', onHand, p.status === 'hand'
            ? 'Die Elementliste oben auf die Planung dieses Segments richten'
            : plan ? 'Die Planung dieses Segments als Ausgangspunkt übernehmen und in der Elementliste oben von Hand ändern'
            : 'Mit dem Querschnitt von heute dieses Segments beginnen und in der Elementliste oben von Hand ändern')}
          {onAutomatisch && knopf('Automatisch', onAutomatisch, 'Die Planung von Hand löschen: das Segment wird wieder aus dem Konzept gerechnet')}
        </div>
      )}
      <div style={{ marginTop: 4, fontSize: 11, color: 'var(--text-muted)' }}>
        Gerechnet mit Werten, Fahrbahn und Trottoirs des Segments; DTV, Tempo und Routentyp vom Abschnitt.
      </div>
    </div>
  )
}
