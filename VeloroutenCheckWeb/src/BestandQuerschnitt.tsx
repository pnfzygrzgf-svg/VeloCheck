// ── Querschnitt von heute je Segment im Reiter «Bestand» (seit 14.11.2026, Plan Ablauf Bestand/Planung K3, Entscheide 3, 6, 11, 15, 19) ──
//
// Unter der Segmenttabelle: Segmentleiste zur Wahl des Segments, Skizzen je Segment im gemeinsamen Massstab und die Elementliste des
// gewählten Segments mit 📏 je Element (ElementListe.tsx, dieselbe Liste wie in der Planung). Bis zum 14.11.2026 stand die Liste
// «Heute je Segment» in «Planen», Schritt 1; dort sind seither nur noch die Skizzen zur Kontrolle. Fahrspurbreiten werden nur hier
// bearbeitet (Entscheid 19); die Tabelle zeigt bei «Spuren A/B» weiter Anzahl und Pfeile.
//
// Komponentenschnitt: eine eigene Komponente statt eines Modus «nur heute» in AufteilungPlanen. AufteilungPlanen hängt an der Planung
// (ohne section.aufteilung zeigt sie nichts) und schaltete die Liste bis dahin mit vielen Fallunterscheidungen zwischen Planung und
// heute um; der Bestand braucht weder Vorschlag noch Konzept, aber die verfügbare Fahrbahn je Segment. Gemeinsam ist nur die
// Elementliste, die darum in ElementListe.tsx steht.
//
// Verfügbare Fahrbahn (Entscheide 11 und 15): eigene Grösse je Segment (Querschnitt von Hand, sonst AV des Segments bzw. Median des
// Abschnitts), getrennt von der Summe der Elemente. Ändern nur das Feld «Verfügbare Fahrbahn», «Fahrbahn = x m setzen» (Summe der
// Elemente), die Messung Bord–Bord und die AV; weicht die Summe ab, steht Rest bzw. Fehlmass (rot).
import { useState } from 'react'
import type { Section } from './strecke'
import { umfeldVon, markierungPasst, markierungStatusText, istFahrbahnTeil, type Teil } from './aufteilung'
import { QuerschnittSkizze, breiteCm } from './Querschnitt'
import { numDE } from './csv'
import { CITIES, type CityId } from './cityConfig'
import { fahrbahnHerkunftText, heuteRest, heuteRestZeile, musterSegment, restText, restToleranz, type SegmentHeute } from './segmentplanung'
import { ElementListe, type ListenHinweis } from './ElementListe'
import { NumberField, kleinKnopfStyle } from './ui'

export function BestandQuerschnitt({ section, segmente, nummern, city, rA, rB, onTeile, onFahrbahn, onVerwerfen, onMessen, onQuerschnitt, onHoverSegment,
  markierungLaden, wahlStart }: {
  section: Section
  segmente: SegmentHeute[]                       // die Segmente des Abschnitts mit ihrem Querschnitt von heute (heuteJeSegment)
  nummern?: Map<number, string>                  // «Abschnitt.Segment» wie auf der Karte
  city: CityId
  rA: string | null; rB: string | null
  onTeile: (candId: number, teile: Teil[]) => void           // Elemente von heute des Segments (SegmentHand.querschnitt; die verfügbare Fahrbahn bleibt)
  onFahrbahn: (candId: number, m: number) => void            // verfügbare Fahrbahn des Segments (Bord–Bord)
  onVerwerfen: (candId: number) => void                      // Querschnitt des Segments wieder aus den Eingaben und der AV
  onMessen?: (candId: number, nr?: number) => void           // Element für Element am Luftbild (nr: Breite dieses Elements)
  onQuerschnitt?: (candId: number) => void                   // Querschnitt am Luftbild aufnehmen, für dieses Segment
  onHoverSegment?: (id: number | null) => void
  markierungLaden?: boolean                                  // Markierungen im Luftbild werden gesucht
  wahlStart?: number                                         // anfangs gewähltes Segment (Tests); sonst das erste
}) {
  const [wahl, setWahl] = useState<number | null>(wahlStart ?? null)
  const [hinweis, setHinweis] = useState<ListenHinweis>('')
  if (!segmente.length) return null
  const aktiv = segmente.find(x => x.z.c.id === wahl) ?? segmente[0]
  const id = aktiv.z.c.id, h = aktiv.heute
  const nr = (x: SegmentHeute) => nummern?.get(x.z.c.id) ?? ''
  const nrAktiv = nr(aktiv)
  const muster = segmente.length > 1 ? musterSegment(segmente) : null
  const breiten = CITIES[city].breiten
  const rt = section.routentyp || 'Velohauptroute'
  const hand = h.quelle === 'hand'
  const r = heuteRest(h.a0)
  const rText = restText(r, restToleranz(h.quelle))
  const herkunft = (x: SegmentHeute) => (x.heute.quelle === 'hand' ? 'Hand' : 'AV')
  const fbWo = fahrbahnHerkunftText   // eigene Herkunft der verfügbaren Fahrbahn (seit 14.11.2026)
  const skizzenTitel = (x: SegmentHeute) => {
    const rx = heuteRest(x.heute.a0), t = restText(rx, restToleranz(x.heute.quelle))
    return `${nr(x)} · verfügbar ${Number.isFinite(rx.verfuegbar) ? `${numDE(rx.verfuegbar, 2)} m` : '–'} (${fbWo(x)})${t ? ` · ${t}` : ''} · ${herkunft(x)}${muster === x ? ' · Muster' : ''}`
  }
  const waehle = (x: number) => { setWahl(x); setHinweis('') }
  const hover = (x: number | null) => onHoverSegment?.(x)
  const mass = Math.max(...segmente.map(x => breiteCm(x.heute.a0.teile)))
  // Stand der Breiten des gewählten Segments: von Hand, aus dem Luftbild, gesucht oder gleichmässig verteilt
  const mp = hand ? null : markierungPasst(h.sec, h.a0)
  const fbEl = h.a0.teile.filter(t => istFahrbahnTeil(t) && !t.versetzt)
  const stand = hand ? `Der Querschnitt von heute von Segment ${nrAktiv} ist von Hand gesetzt.`
    : markierungLaden ? 'Suche die Markierungen im Luftbild …'
    : !h.sec.markierung ? 'Aus den Eingaben und der AV des Segments; die Spurbreiten kommen mit dem Luftbild.'
    : mp?.passt ? `Breiten der Fahrbahnelemente aus den Markierungen im Luftbild (${mp.querschnitte} von ${h.sec.markierung.stuecke.length} Querschnitten); bitte prüfen.`
    : mp?.unplausibel ? `Im Luftbild erkannt, aber nicht glaubhaft (${mp.unplausibel}): die Spuren sind gleichmässig verteilt; bitte messen.`
    : markierungStatusText(h.sec.markierung.stuecke, h.sec.markierung.luftbild === 'beide', fbEl)
  const spuren = fbEl.filter(t => t.art === 'Fahrspur' || t.art === 'Tram').length
  const knopf: React.CSSProperties = { ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }
  return (
    <div className="vrc-bestand-querschnitt" style={{ marginTop: 14 }}>
      <h3 style={{ fontSize: 15, margin: '0 0 4px' }}>Querschnitt von heute je Segment</h3>
      <p className="klein" style={{ margin: '0 0 8px' }}>
        Element für Element von Rand B nach Rand A, wie in der Planung; mit 📏 am Luftbild messen. Führend ist je Segment der Querschnitt
        von Hand, sonst der automatische aus den Eingaben, der AV und den Markierungen im Luftbild. Form, Breite, Parkierung, Trottoir und
        Spuren der Tabelle kommen aus ihm (Kürzel «Q»), eine Änderung in der Tabelle ändert das Element. Die verfügbare Fahrbahn bleibt
        beim Bearbeiten der Elemente; weicht deren Summe ab, steht Rest bzw. Fehlmass.
      </p>
      {segmente.length > 1 && (
        <div role="group" aria-label="Segment wählen (Querschnitt von heute)" className="vrc-seg-leiste">
          {segmente.map(x => {
            const xid = x.z.c.id, an = xid === id, t = restText(heuteRest(x.heute.a0), restToleranz(x.heute.quelle))
            return (
              <button key={xid} type="button" aria-pressed={an} onClick={() => waehle(xid)}
                      onMouseEnter={() => hover(xid)} onMouseLeave={() => hover(null)} onFocus={() => hover(xid)} onBlur={() => hover(null)}
                      title={`Segment ${nr(x)} (OSM way ${x.z.c.wayId}, ${numDE(x.z.c.len, 0)} m): ${skizzenTitel(x)}`}
                      className={`vrc-seg-chip${an ? ' an' : ''}`}>
                <span>{nr(x)} way {x.z.c.wayId} · {numDE(x.z.c.len, 0)} m</span>
                <span className={`vrc-seg-status${t?.startsWith('Fehlmass') || (x.heute.fahrbahnAusAbschnitt && x.heute.quelle !== 'hand') ? ' offen' : ''}`}>
                  {herkunft(x)}{t ? ` · ${t}` : ''}{x.heute.fahrbahnAusAbschnitt && x.heute.quelle !== 'hand' ? (x.avGeladen ? ' · kurz' : ' · AV offen') : ''}
                </span>
              </button>
            )
          })}
        </div>
      )}
      <details className="vrc-klappe" open style={{ fontSize: 12 }}>
        <summary style={{ fontWeight: 600, color: 'var(--text-muted-strong)' }}>Skizzen je Segment ({segmente.length}, gleicher Massstab)</summary>
        <div className="vrc-seg-skizzen">
          {segmente.map(x => {
            const xid = x.z.c.id, an = xid === id
            return (
              <div key={xid} role="button" tabIndex={0} aria-pressed={an} aria-label={`Segment ${nr(x)} wählen`}
                   onClick={() => waehle(xid)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); waehle(xid) } }}
                   onMouseEnter={() => hover(xid)} onMouseLeave={() => hover(null)}
                   className={`vrc-seg-skizze${an ? ' an' : ''}`}>
                <QuerschnittSkizze titel={skizzenTitel(x)} teile={x.heute.a0.teile} einbahn={x.heute.sec.richtung === 'eine'} massstabCm={mass}
                                   richtungen={{ a: rA, b: rB }} />
              </div>
            )
          })}
        </div>
      </details>
      {/* Stand und verfügbare Fahrbahn des gewählten Segments */}
      <div style={{ margin: '8px 0 10px', padding: '8px 10px', borderRadius: 8, fontSize: 12, lineHeight: 1.45,
                    background: '#f8fafc', border: '1px solid var(--border-subtle)', color: 'var(--text-muted-strong)' }}>
        <div style={{ fontWeight: 700, color: 'var(--text-strong)' }}>
          Segment {nrAktiv} (way {aktiv.z.c.wayId}, {numDE(aktiv.z.c.len, 0)} m){muster === aktiv ? ' · Musterquerschnitt des Abschnitts (längstes Segment)' : ''}
        </div>
        <div style={{ marginTop: 2 }}>{stand}</div>
        {!hand && spuren >= 2 && !mp?.passt && <div>Die Fahrspuren sind aus der Fahrbahnbreite gleichmässig verteilt (OSM nennt keine Spurbreiten); hier anpassen oder messen.</div>}
        <div className="vrc-heute-rest" style={{ marginTop: 4, fontWeight: 600, color: rText?.startsWith('Fehlmass') ? '#991b1b' : rText ? '#92400e' : 'var(--text-strong)' }}>
          Fahrbahn: {heuteRestZeile(r, restToleranz(h.quelle))}{Number.isFinite(r.verfuegbar) ? ` (verfügbar ${fbWo(aktiv)})` : ''}
          {rText?.startsWith('Fehlmass') && <span style={{ fontWeight: 500 }}> · Die Elemente sind breiter als die verfügbare Fahrbahn; breitere Elemente vergrössern sie nicht.</span>}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 6 }}>
          <span style={{ flex: '0 1 280px' }}>
            <NumberField label={`Verfügbare Fahrbahn Segment ${nrAktiv} (Bord–Bord)`} unit="m" value={h.a0.fahrbahn} beimVerlassen
                         onChange={v => { if (Number.isFinite(v) && v > 0) onFahrbahn(id, Math.round(v * 100) / 100) }} />
          </span>
          {rText && r.elemente > 0 && (
            <button type="button" onClick={() => onFahrbahn(id, r.elemente)} style={knopf}
                    title="Die verfügbare Fahrbahn auf die Summe der Fahrbahnelemente setzen (etwa nach einer Messung aller Elemente an einer Stelle)">
              Fahrbahn = {numDE(r.elemente, 2)} m setzen
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          {onQuerschnitt && (
            <button type="button" onClick={() => onQuerschnitt(id)} style={knopf}
                    title={`Den Querschnitt von heute von Segment ${nrAktiv} am Luftbild aufnehmen: quer über die Strasse an jeder Grenze klicken; jedes Stück wird ein Element`}>
              📐 Querschnitt am Luftbild aufnehmen (Segment {nrAktiv})
            </button>
          )}
          {onMessen && (
            <button type="button" onClick={() => onMessen(id)} style={knopf}
                    title={`Jede Messung als neues Element in den Querschnitt von heute von Segment ${nrAktiv} oder auf ein bestehendes übertragen; auch die Fahrbahn Bord–Bord`}>
              📏 Element für Element messen
            </button>
          )}
          {hand && (
            <button type="button" onClick={() => onVerwerfen(id)}
                    style={{ border: 'none', background: 'none', padding: 0, color: 'var(--accent)', cursor: 'pointer', fontSize: 'inherit', textDecoration: 'underline' }}>
              Heute wieder aus den Eingaben und der AV (Segment {nrAktiv})
            </button>
          )}
        </div>
      </div>
      <ElementListe teile={h.a0.teile} onTeile={teile => onTeile(id, teile)} sec={h.sec} aufteilung={h.a0}
                    umfeld={umfeldVon(h.sec, h.a0.teile, h.a0.fussnetz, city)} rt={rt} breiten={breiten} einbahn={h.sec.richtung === 'eine'}
                    rA={rA} rB={rB} fbZiel={h.a0.fahrbahn} hinweis={hinweis} onHinweis={setHinweis} ziel={`heute:${id}`} beschriftung={`heute, Segment ${nrAktiv}`}
                    onMessen={onMessen ? i => onMessen(id, i) : undefined} />
    </div>
  )
}
