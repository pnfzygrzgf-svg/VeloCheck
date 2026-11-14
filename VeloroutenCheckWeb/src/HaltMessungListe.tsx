// ── Gemessene Haltestellenmarkierungen im Reiter «Bestand» (seit 14.11.2026, Plan Ablauf Bestand/Planung K5, Entscheid 8) ──────────
// Liste der Messungen des Abschnitts (Section.haltestellenGemessen) mit Seite, Stationen von–bis, Länge, der zugeordneten OSM- bzw.
// BAV-Haltestelle oder «Haltestelle (gemessen)» und dem Vermerk «ohne AV-Kante»; je Messung «neu messen» und «löschen», darunter der
// Knopf «Haltestellenmarkierung messen». Die Auswertung ist dieselbe wie im Plan (haltestelleGemessen.haltMessungenAuswerten), auch der
// Hinweis, wenn das Segment an der Mitte auf dieser Seite «ohne Haltestelle» sagt (dann fehlt die Messung im Plan).
import type { Abwicklung } from './bestand'
import type { HaltBestand } from './bestandOsm'
import type { Section } from './strecke'
import { haltMessungenAuswerten, ohneKanteText, HALT_GEMESSEN_NAME, type HaltSegment } from './haltestelleGemessen'
import { haltBezeichnung } from './Bestandsplan'
import { numDE } from './csv'
import { kleinKnopfStyle } from './ui'

export function HaltMessungListe({ section, ab, segmente, haltestellen, onMessen, onLoeschen }: {
  section: Section
  ab: Pick<Abwicklung, 'station'> | null              // Abwicklung der Achse (Stationen, Seite); null = Abschnitt ohne Geometrie
  segmente: HaltSegment[]                              // Segmente mit Bereich, Nummer und Haltestellenangaben (Typ, «ohne»)
  haltestellen: HaltBestand[] | null                   // OSM- und BAV-Haltestellen des Bestands; null = noch nicht geladen
  onMessen?: (opts?: { ersetzt?: string }) => void     // Messung starten (ersetzt: «neu messen» dieser Messung)
  onLoeschen: (id: string) => void
}) {
  const liste = section.haltestellenGemessen ?? []
  const ausw = ab ? haltMessungenAuswerten(liste, ab, haltestellen ?? [], segmente).messungen : []
  const zeilen = [...ausw].sort((a, b) => a.seite.localeCompare(b.seite) || a.s0 - b.s0)
  const knopf: React.CSSProperties = { ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }
  const link: React.CSSProperties = { border: 'none', background: 'none', padding: 0, color: 'var(--accent)', cursor: 'pointer', fontSize: 'inherit', textDecoration: 'underline' }
  return (
    <div className="vrc-halt-messungen" style={{ marginTop: 14 }}>
      <h3 style={{ fontSize: 15, margin: '0 0 4px' }}>Haltestellenmarkierungen (gemessen)</h3>
      <p className="klein" style={{ margin: '0 0 8px' }}>
        Anfang und Ende der Markierung im Luftbild anklicken; nahe einer AV-Bordkante sitzt der Punkt auf ihr, sonst bleibt er am Klickpunkt
        («ohne AV-Kante»). Lage und Länge gehen in allen Plänen und im Bericht der BAV-Kante, der OSM-Plattform und der Annahme 20 m vor. Liegt
        eine OSM- oder BAV-Haltestelle derselben Seite bis 30 m daneben, gehört die Messung zu ihr, sonst gilt sie als «{HALT_GEMESSEN_NAME}».
        Typ und «ohne Haltestelle» kommen vom Segment an der Mitte der Messung.
      </p>
      {!liste.length ? <p className="klein" style={{ margin: '0 0 8px' }}>Noch keine Haltestellenmarkierung gemessen.</p>
        : !ab ? <p className="klein" style={{ margin: '0 0 8px' }}>{liste.length} Messung{liste.length === 1 ? '' : 'en'}; die Lage ergibt sich erst mit der Achse des Abschnitts.</p>
        : (
          <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 8px', display: 'grid', gap: 6, fontSize: 13 }}>
            {zeilen.map(x => {
              const kante = ohneKanteText(x.m)
              const wem = x.ohne ? 'nicht im Plan' : haltestellen == null ? 'Zuordnung folgt mit dem Bestand (OpenStreetMap, BAV)' : x.halt ? haltBezeichnung(x.halt) : HALT_GEMESSEN_NAME
              return (
                <li key={x.m.id} className="vrc-halt-messung" style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: x.ohne ? '#fffbeb' : '#f8fafc' }}>
                  <div>
                    <b>Seite {x.seite.toUpperCase()}</b> · Station {numDE(x.s0, 1)}–{numDE(x.s1, 1)} m · Länge {numDE(x.laenge, 2)} m · {wem}
                    {x.segment?.nr ? ` · Segment ${x.segment.nr}` : ''}{kante ? <span style={{ color: '#92400e' }}> · {kante}</span> : null}
                  </div>
                  {x.ohne && (
                    <div className="klein" style={{ color: '#92400e', marginTop: 2 }}>
                      Segment {x.segment?.nr ?? ''} sagt auf Seite {x.seite.toUpperCase()} «ohne Haltestelle»: die Messung zählt nicht gegen diese Angabe
                      und fehlt im Plan. In der Tabelle bei «Haltestelle {x.seite.toUpperCase()}» die Haltestelle setzen oder die Messung löschen.
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 12, marginTop: 4 }}>
                    {onMessen && <button type="button" style={link} onClick={() => onMessen({ ersetzt: x.m.id })}
                                         title="Anfang und Ende dieser Markierung neu im Luftbild anklicken; die Messung wird ersetzt">neu messen</button>}
                    <button type="button" style={link} onClick={() => onLoeschen(x.m.id)} title="Diese Messung entfernen; die Haltestelle folgt wieder BAV, OSM bzw. der Annahme">löschen</button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      {onMessen && (
        <button type="button" onClick={() => onMessen()} style={knopf}
                title="Anfang und Ende einer Haltestellenmarkierung (Zickzacklinie, Haltekante) im Luftbild anklicken">
          📏 Haltestellenmarkierung messen
        </button>
      )}
    </div>
  )
}
