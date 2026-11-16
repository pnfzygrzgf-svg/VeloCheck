// ── Elementliste eines Querschnitts (seit 14.11.2026 aus Planung.tsx herausgelöst, Plan Ablauf Bestand/Planung K3, Entscheide 3 und 19) ──
//
// Dieselbe Liste bearbeitet die Planung (Konzept des Abschnitts oder Planung eines Segments von Hand, Planung.tsx) und den Querschnitt
// von heute je Segment im Reiter «Bestand» (BestandQuerschnitt.tsx). Bis zum 14.11.2026 stand sie nur in AufteilungPlanen und
// schaltete dort zwischen Planung und heute um; der Querschnitt von heute wird seither nur noch im Bestand bearbeitet.
// Je Element (seit 22.10.2026 zweistufig): Hauptzeile mit Griff ⠿ (Drag and Drop), Nummer, Art, Breite (−/+/📏) und ✕; darunter
// gedämpft die Einzelheiten (übliche Masse, «= Rest», Bild, Pfeil, Parkierung, Richtung, Verschieben auf Touch-Geräten, Einfügen
// dahinter); dann die Prüfung nach den Vorgaben der Stadt. Der Hinweis «Element entfernt» mit Rückgängig steht über der Liste
// (hinweis/onHinweis, Zustand beim Aufrufer, der ihn bei einem Wechsel des Ziels leert).
import { useState } from 'react'
import { type Routentyp, type BreitenSoll, type IstFuehrungsform } from './fuehrungsform'
import type { Section } from './strecke'
import {
  VELOSTREIFEN_UEBLICH, haltUmfeld, bildVon, linksDerMitte, markierungenFuer, pruefungText, richtungenFuer, richtungVon, pruefeTeil, standardBreite,
  istFahrbahnTeil, BILDER, BILD_LABEL, MARKIERUNG_LABEL, PFEILE, markierungAus, parkFeldText, parkTiefeVorbelegt, pfeileVon, TEIL_LABEL, auf5cm,
  type Aufteilung, type Bild, type Richtung, type Teil, type TeilArt, type Umfeld,
} from './aufteilung'
import { numDE } from './csv'
import { NumberField, UeblicheMasse, selectStyle, kleinKnopfStyle, useMobil, TEIL_FARBE, TeilOptionen, PFEIL_ZEICHEN, PFEIL_NAME } from './ui'

// ziel: wohin «↩ Rückgängig» schreibt (Codeprüfung 16.11.2026, VC11/VC12): der Hinweis gilt nur, solange die Liste dieses Ziel zeigt
export type ListenHinweis = { text: string; rueck?: Teil[]; ziel?: string } | ''

export function ElementListe({ teile: L, onTeile, sec, aufteilung, umfeld, rt, breiten, einbahn, rA, rB, fbZiel, onMessen, hinweis: hinweis0, onHinweis, beschriftung, ziel }: {
  teile: Teil[]
  onTeile: (teile: Teil[]) => void
  sec: Section                         // Werte des Abschnitts bzw. Segments (Haltestellentyp für die Prüfung an der Haltestelle)
  aufteilung: Aufteilung               // der Querschnitt der Liste (Haltestellentyp der Planung)
  umfeld: Umfeld                       // Umfeld der Prüfung (Tempo, Stadt, Fussnetz …)
  rt: Routentyp
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>
  einbahn: boolean
  rA: string | null; rB: string | null
  fbZiel: number                       // Fahrbahn für «= Rest» (verfügbare Fahrbahn; NaN = kein Knopf)
  onMessen?: (nr: number) => void      // 📏 je Element: Breite am Luftbild messen
  hinweis: ListenHinweis
  ziel?: string                       // Kennung des Ziels der Liste (Segment bzw. Konzept); ein Hinweis eines anderen Ziels gilt nicht
  onHinweis: (h: ListenHinweis) => void
  beschriftung?: string                // Zusatz in den Beschriftungen der Felder («Bestand Segment 1.2»), damit zwei Listen unterscheidbar bleiben
}) {
  // VC11/VC12: der Hinweis eines anderen Ziels (Segment zerfallen, Umschalter gewechselt) erscheint nicht und schreibt nicht
  const hinweis: ListenHinweis = hinweis0 && hinweis0.ziel !== undefined && hinweis0.ziel !== ziel ? '' : hinweis0
  const [zieh, setZieh] = useState<number | null>(null)
  const [ueber, setUeber] = useState<number | null>(null)
  const [mehr, setMehr] = useState<Set<number>>(new Set())   // aufgeklappte Zweitzeilen (Mobile)
  const mobil = useMobil()
  const links = linksDerMitte(L)
  const el = (i: number) => `Element ${i + 1}${beschriftung ? ` (${beschriftung})` : ''}`
  const richtungText = (r: Richtung) => (r === 'beide' ? 'beide Richtungen (Gegenverkehr)'
    : r === 'A' ? `Richtung Seite A${rA ? ` (${rA})` : ''}, von hinten` : `Richtung Seite B${rB ? ` (${rB})` : ''}, von vorne`)
  const vorgabe = (art: TeilArt, bild?: Bild) => standardBreite({ art, breite: NaN, bild }, rt, breiten, umfeld)
  const detailSelect: React.CSSProperties = { ...selectStyle, padding: '4px 6px', fontSize: 'var(--fs-feld)', minWidth: 0 }
  const aendere = (i: number, t: Teil) => onTeile(L.map((x, j) => (j === i ? t : x)))
  // Anderes Bild: Hatte das Teil noch die vorbelegte Breite, gilt die des neuen Bilds (Lastwagen 3,50 statt 3,00).
  const bildWechsel = (i: number, t: Teil, bild: Bild) => {
    const alt = vorgabe(t.art, t.bild)
    aendere(i, { ...t, bild, breite: Math.abs(t.breite - alt) < 1e-9 ? vorgabe(t.art, bild) : t.breite })
  }
  // Rest der Fahrbahn für ein Fahrbahnelement (seit 27.10.2026: Fahrbahn, Velostreifen und eine Spur gemessen → die
  // zweite Spur ist bekannt): Fahrbahnbreite minus die übrigen Fahrbahnelemente; null, wenn nichts zu tun ist
  const restFuer = (i: number): number | null => {
    if (!istFahrbahnTeil(L[i]) || !Number.isFinite(fbZiel)) return null
    const andere = L.reduce((m, x, j) => (j !== i && istFahrbahnTeil(x) && Number.isFinite(x.breite) ? m + x.breite : m), 0)
    const rest = Math.round((fbZiel - andere) * 100) / 100
    return rest > 0 && !(Math.abs(rest - L[i].breite) < 0.005) ? rest : null
  }
  // Breite in 10-cm-Schritten (auf 5 cm gerundet, nicht unter 0); leer → ab der Vorgabe
  const schritt = (i: number, t: Teil, d: number) => {
    const basis = Number.isFinite(t.breite) ? t.breite : vorgabe(t.art, t.bild)
    if (Number.isFinite(basis)) aendere(i, { ...t, breite: Math.max(0, auf5cm(basis + d)), angenommen: undefined })
  }
  // Andere Art; eine Kernfahrbahn ersetzt die Fahrspuren beider Richtungen: die übrigen Fahrspuren, Fahrbahnen ohne Mittellinie
  // und Tramspuren fallen weg, ihre Breite geht in den Kern (4,50–5,50 m); ein Rest bleibt in der Bilanz sichtbar.
  const artWechsel = (i: number, art: TeilArt) => {
    // Artwechsel behält die eingetragene Breite (seit 21.10.2026); ohne Breite bleibt das Teil leer
    if (art !== 'Kernfahrbahn') { aendere(i, { art, breite: L[i].breite }); onHinweis(''); return }
    const spur = (x: Teil) => x.art === 'Fahrspur' || x.art === 'Gemeinsam' || x.art === 'Tram' || x.art === 'Kernfahrbahn'
    const weg = L.filter((x, j) => j !== i && spur(x))
    const summe = [L[i], ...weg].filter(spur).reduce((m, x) => m + (Number.isFinite(x.breite) ? x.breite : 0), 0)
    const kern: Teil = { art, breite: Math.min(5.5, Math.max(4.5, auf5cm(summe))) }
    onTeile(L.flatMap((x, j) => (j === i ? [kern] : spur(x) ? [] : [x])))
    onHinweis(weg.length ? { text: `Kernfahrbahn ersetzt ${weg.length === 1 ? 'die zweite Fahrspur' : `${weg.length} weitere Fahrspuren`}; `
      + `ihre Breite ist im Kern (${numDE(kern.breite, 2)} m).`, rueck: L, ziel } : '')
  }
  const einfuegen = (an: number, art: TeilArt) => {
    if (!art) return
    // neues Teil ohne Breite: die Vorgabe steht in der Prüfung, eingetragen wird von Hand oder gemessen
    const t = [...L]; t.splice(an, 0, { art, breite: NaN })
    onTeile(t)
  }
  const schiebe = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= L.length) return
    const t = [...L];[t[i], t[j]] = [t[j], t[i]]
    onTeile(t)
  }
  // Teil von «von» an die Stelle «nach» setzen (die übrigen rücken nach)
  const verschiebe = (von: number, nach: number) => {
    if (von === nach) return
    const t = [...L], [x] = t.splice(von, 1)
    t.splice(nach, 0, x)
    onTeile(t)
  }
  const ziehEnde = () => { setZieh(null); setUeber(null) }
  const entfernen = (i: number, t: Teil) => {
    onTeile(L.filter((_, j) => j !== i))
    onHinweis({ text: `Element ${i + 1} (${TEIL_LABEL[t.art]}${Number.isFinite(t.breite) ? `, ${numDE(t.breite, 2)} m` : ''}) entfernt.`, rueck: L, ziel })
  }
  return (<>
    {hinweis && (
      <div role="status" style={{ fontSize: 12, marginBottom: 6, padding: '6px 10px', borderRadius: 8, background: '#eff6ff',
                                  border: '1px solid #bfdbfe', color: '#1e3a8a', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ flex: 1 }}>{hinweis.text}</span>
        {hinweis.rueck && (
          <button type="button" onClick={() => { onTeile(hinweis.rueck!); onHinweis('') }}
                  style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}>↩ Rückgängig</button>
        )}
        <button type="button" onClick={() => onHinweis('')} style={kleinKnopfStyle} aria-label="Hinweis schliessen">✕</button>
      </div>
    )}
    {L.map((t, i) => {
      const p = pruefeTeil(t, rt, breiten, { ...umfeld, halt: haltUmfeld(L, i, sec, aufteilung), seite: links[i] ? 'B' : 'A' })
      const bilder = BILDER[t.art]
      const marks = markierungenFuer(t.art)
      const richtungen = richtungenFuer(t.art, einbahn)
      return (
        <div key={i} className={`vrc-el${mehr.has(i) ? ' offen' : ''}`}
             onDragOver={e => { if (zieh == null) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (ueber !== i) setUeber(i) }}
             onDrop={e => { e.preventDefault(); if (zieh != null) verschiebe(zieh, i); ziehEnde() }}
             style={{ padding: '6px 0',
                      opacity: zieh === i ? 0.45 : 1,
                      borderTop: ueber === i && zieh != null && zieh > i ? '2px solid var(--accent)'
                        : i ? '1px solid var(--border-subtle)' : '2px solid transparent',
                      borderBottom: ueber === i && zieh != null && zieh < i ? '2px solid var(--accent)' : '2px solid transparent' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span draggable title="Ziehen zum Verschieben" aria-hidden className="vrc-el-griff"
                  onDragStart={e => {
                    setZieh(i); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i))
                    const zeile = e.currentTarget.parentElement?.parentElement
                    if (zeile) e.dataTransfer.setDragImage(zeile, 12, 16)
                  }}
                  onDragEnd={ziehEnde}
                  style={{ cursor: 'grab', fontSize: 16, color: 'var(--text-muted)', padding: '0 2px', userSelect: 'none' }}>⠿</span>
            <span style={{ width: 18, fontSize: 12, color: 'var(--text-muted)', textAlign: 'right' }}>{i + 1}</span>
            <select value={t.art} aria-label={el(i)} style={{ ...selectStyle, flex: '1 1 180px', minWidth: 0 }}
                    onChange={e => artWechsel(i, e.target.value as TeilArt)}>
              <TeilOptionen />
            </select>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <button type="button" className="vrc-el-pm" onClick={() => schritt(i, t, -0.1)} style={{ ...kleinKnopfStyle, padding: '5px 8px' }}
                      aria-label={`${el(i)} 10 cm schmaler`} title="10 cm schmaler">−</button>
              <NumberField kompakt label={`Breite ${el(i)}`} unit="m" value={t.breite} step={0.05} beimVerlassen
                           onChange={v => aendere(i, { ...t, breite: v, angenommen: undefined })} />
              <button type="button" className="vrc-el-pm" onClick={() => schritt(i, t, 0.1)} style={{ ...kleinKnopfStyle, padding: '5px 8px' }}
                      aria-label={`${el(i)} 10 cm breiter`} title="10 cm breiter">+</button>
              {onMessen && (
                <button type="button" onClick={() => onMessen(i)}
                        style={{ ...kleinKnopfStyle, padding: '5px 7px', marginLeft: 4, borderColor: 'var(--accent)', color: 'var(--accent)' }}
                        aria-label={`Breite ${el(i)} am Luftbild messen`} title="Breite dieses Elements am Luftbild messen">📏</button>
              )}
            </span>
            {/* Mobile (index.css .vrc-el-mehr): die Zweitzeile auf- und zuklappen (seit 28.10.2026) */}
            <button type="button" className="vrc-el-mehr" aria-expanded={mehr.has(i)}
                    onClick={() => setMehr(m => { const n = new Set(m); if (n.has(i)) n.delete(i); else n.add(i); return n })}
                    aria-label={`Einzelheiten ${el(i)}`} title="Bild, Pfeil, Richtung, Verschieben, Einfügen"
                    style={{ ...kleinKnopfStyle, marginLeft: 'auto', alignItems: 'center', justifyContent: 'center' }}>
              {mehr.has(i) ? '▴' : '⋯'}
            </button>
            <button type="button" onClick={() => entfernen(i, t)} style={{ ...kleinKnopfStyle, marginLeft: mobil ? 0 : 'auto' }}
                    aria-label={`${el(i)} entfernen`} title="Element entfernen (Rückgängig im Hinweis)">✕</button>
          </div>
          {/* Einzelheiten: Bild (was darauf steht), Pfeil, Anordnung der Parkierung, Richtung, Verschieben, Einfügen */}
          <div className="vrc-el-zweit" style={{ display: 'flex', gap: '4px 8px', alignItems: 'center', flexWrap: 'wrap', paddingLeft: 26, marginTop: 4 }}>
            {(() => {
              const rest = restFuer(i)
              return rest != null && (
                <button type="button" onClick={() => aendere(i, { ...t, breite: rest, angenommen: undefined })}
                        style={{ ...kleinKnopfStyle, padding: '3px 8px', fontSize: 12 }}
                        title={`Breite = Fahrbahn ${numDE(fbZiel, 2)} m minus die übrigen Fahrbahnelemente`}>
                  = Rest {numDE(rest, 2)} m
                </button>
              )
            })()}
            {t.art === 'Velostreifen' && (
              <UeblicheMasse werte={VELOSTREIFEN_UEBLICH} wert={t.breite} label={`Übliche Breite Velostreifen ${el(i)}`}
                             onWahl={v => aendere(i, { ...t, breite: v, angenommen: undefined })} />
            )}
            {bilder && (
              <select value={bildVon(t)} aria-label={`Bild ${el(i)}`} title="Was auf dem Element steht (Skizze; bei der Fahrspur auch die Vorgabe)"
                      onChange={e => bildWechsel(i, t, e.target.value as Bild)} style={{ ...detailSelect, flex: '0 1 150px' }}>
                {bilder.map(b => <option key={b} value={b}>{BILD_LABEL[b]}</option>)}
              </select>
            )}
            {/* Pfeil auf dem Element als Knopfgruppe («keine Markierung» als Auswahl war missverständlich);
                die Richtungen einzeln ein- und ausschalten, damit auch «geradeaus und rechts» geht (OSM turn:lanes) */}
            {marks.length > 0 && (() => {
              const an = pfeileVon(t.markierung)
              return (
                <span role="group" aria-label={`Pfeil auf ${el(i)}`} title={`Pfeil auf dem Element (Skizze): ${MARKIERUNG_LABEL[markierungAus(an)]}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text-muted-strong)' }}>
                  Pfeil
                  <span style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                    {PFEILE.map(pf => {
                      const ein = an.includes(pf)
                      return (
                        <button key={pf} type="button" aria-pressed={ein} title={`${PFEIL_NAME[pf]} ${ein ? 'aus' : 'ein'}`}
                                onClick={() => aendere(i, { ...t, markierung: markierungAus(ein ? an.filter(x => x !== pf) : [...an, pf]) })}
                                style={{ border: 'none', borderRadius: 0, padding: '3px 8px', fontSize: 14, fontWeight: 700, cursor: 'pointer',
                                         background: ein ? 'var(--accent)' : '#fff', color: ein ? '#fff' : 'var(--text)' }}>
                          {PFEIL_ZEICHEN[pf]}
                        </button>
                      )
                    })}
                  </span>
                </span>
              )
            })()}
            {/* Anordnung der Parkierung: längs, schräg, senkrecht; gemessen «schräg oder senkrecht» */}
            {t.art === 'Parkierung' && (
              <select value={t.parkart === 'schraeg' && t.winkel ? `s${t.winkel}` : t.parkart ?? 'laengs'} aria-label={`Anordnung Parkierung ${el(i)}`}
                      title="Anordnung der Parkfelder"
                      onChange={e => {
                        const wahl = e.target.value as 'laengs' | 's45' | 's60' | 'schraeg' | 'quer' | 'tief'
                        // Längs: Vorgabe, mit Parkfeldern am AV-Bord deren angesetzte Breite (seit 14.11.2026). Schräg/senkrecht: eine
                        // gemessene Tiefe bleibt, sonst nach den Normalien Stadt Bern vorbelegt (schräg 45° 4,90, 60° 5,25, senkrecht 5,00 m);
                        // die Angabe zu den Längsfeldern (parkFeld) gilt dann nicht mehr
                        const { parkart: _a, tiefeGemessen: _b, winkel: _w, parkFeld: _f, ...rest } = t
                        if (wahl === 'laengs') { aendere(i, { ...rest, ...(t.parkFeld ? { parkFeld: t.parkFeld } : {}), breite: t.parkFeld?.angesetzt ?? vorgabe('Parkierung'), angenommen: undefined }); return }
                        const pa = wahl === 's45' || wahl === 's60' ? 'schraeg' : wahl
                        const winkel = wahl === 's45' ? 45 : wahl === 's60' ? 60 : undefined
                        aendere(i, { ...rest, parkart: pa, ...(winkel ? { winkel } : {}), ...(t.tiefeGemessen ? { tiefeGemessen: true } : {}),
                          angenommen: undefined, breite: t.tiefeGemessen || pa === 'tief' ? t.breite : parkTiefeVorbelegt(pa, winkel) })
                      }}
                      style={{ ...detailSelect, flex: '0 1 170px' }}>
                <option value="laengs">längs</option>
                <option value="s60">schräg 60°</option>
                <option value="s45">schräg 45°</option>
                {t.parkart === 'schraeg' && !t.winkel && <option value="schraeg">schräg (Winkel offen)</option>}
                <option value="quer">senkrecht</option>
                {(t.parkart === 'tief' || t.tiefeGemessen) && <option value="tief">schräg oder senkrecht (offen)</option>}
              </select>
            )}
            {t.art === 'Parkierung' && (
              <label title="Parkierung hinter dem Randstein, auf der Trottoirfläche: ausserhalb der Fahrbahn (Bilanz, Skizze); bewertet weiter als Parkierung"
                     style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text)' }}>
                <input type="checkbox" checked={!!t.trottoirniveau}
                       onChange={e => aendere(i, { ...t, trottoirniveau: e.target.checked || undefined })} />
                auf Trottoirniveau
              </label>
            )}
            {/* Parkfelder am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4): erfasste Feldtiefe und angesetzte Breite getrennt */}
            {t.art === 'Parkierung' && t.parkFeld && (
              <span className="vrc-el-parkfeld" style={{ fontSize: 12, color: 'var(--text-muted-strong)' }}
                    title="Parkfelder des Geoportals am AV-Bord: erfasste Feldtiefe und die nach der Parkregel angesetzte Breite (Feld schmaler als die Regelbreite: zur Fahrbahn hin ergänzt, die äussere Kante bleibt)">
                {parkFeldText(t)}
              </span>
            )}
            {/* Versetzte Parkierung: abwechselnd Seite A und B */}
            {(t.art === 'Parkierung' || (t.art === 'Sicherheitsstreifen' && t.versetzt)) && (
              <label title="Parkierung an anderer Stelle als die Parkierung gegenüber (abwechselnd Seite A und B): zählt nicht zur Breite des Querschnitts und wird nicht gezeichnet; bewertet weiter als Parkierung"
                     style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text)' }}>
                <input type="checkbox" checked={!!t.versetzt}
                       onChange={e => aendere(i, { ...t, versetzt: e.target.checked || undefined })} />
                versetzt
              </label>
            )}
            {richtungen.length > 1 && (
              <select value={richtungVon(t, links[i], einbahn)} aria-label={`Richtung ${el(i)}`}
                      title="Fahrtrichtung (Skizze: Fahrzeug von vorne oder hinten, Richtung der Pfeile)"
                      onChange={e => aendere(i, { ...t, richtung: e.target.value as Richtung })}
                      style={{ ...detailSelect, flex: '0 1 220px' }}>
                {richtungen.map(r => <option key={r} value={r}>{richtungText(r)}</option>)}
              </select>
            )}
            {/* Verschieben mit Pfeilen nur auf Touch-Geräten (index.css .nur-touch), wo Drag and Drop je nach Browser fehlt */}
            <span className="nur-touch" style={{ gap: 4 }}>
              <button type="button" onClick={() => schiebe(i, -1)} disabled={i === 0} style={{ ...kleinKnopfStyle, padding: '4px 8px' }}
                      aria-label={`${el(i)} nach links`} title="nach links">←</button>
              <button type="button" onClick={() => schiebe(i, 1)} disabled={i === L.length - 1} style={{ ...kleinKnopfStyle, padding: '4px 8px' }}
                      aria-label={`${el(i)} nach rechts`} title="nach rechts">→</button>
            </span>
            {/* Einfügen direkt hinter diesem Element; die Art wird gleich hier gewählt (vorher kam
                jedes neue Element an den rechten Rand und musste verschoben werden). */}
            <select value="" onChange={e => einfuegen(i + 1, e.target.value as TeilArt)}
                    aria-label={`Neues Element hinter ${el(i)} einfügen`} title="Neues Element hinter dieser Zeile einfügen (in der Skizze rechts davon)"
                    style={{ ...kleinKnopfStyle, padding: '4px 8px', marginLeft: 'auto' }}>
              <option value="" disabled hidden>＋ dahinter</option>
              <TeilOptionen />
            </select>
          </div>
          <span style={{ display: 'block', paddingLeft: 26, marginTop: 2, fontSize: 12, fontWeight: 600, color: TEIL_FARBE[p.status] }}>
            {pruefungText(t, p)}
            {t.angenommen && (
              <span style={{ display: 'block', fontWeight: 500, color: '#92400e' }}>
              Breite heute unbekannt (keine Angabe in OSM, nicht gemessen): Richtwert als Breite angenommen. Am Luftbild messen
                (📏 neben dem Feld) oder hier eintragen.
              </span>
            )}
          </span>
        </div>
      )
    })}
    <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      {L.length ? (
        <>«＋ dahinter» fügt ein Element hinter der Zeile ein, in der Skizze rechts davon. Ganz links (Rand der Seite B):{' '}
          <select value="" onChange={e => einfuegen(0, e.target.value as TeilArt)} aria-label={`Neues Element ganz links einfügen${beschriftung ? ` (${beschriftung})` : ''}`}
                  style={{ ...kleinKnopfStyle, padding: '4px 8px' }}>
            <option value="" disabled hidden>＋ ganz links</option>
            <TeilOptionen />
          </select></>
      ) : (
        <select value="" onChange={e => einfuegen(0, e.target.value as TeilArt)} aria-label={`Element hinzufügen${beschriftung ? ` (${beschriftung})` : ''}`} style={selectStyle}>
          <option value="" disabled hidden>+ Element hinzufügen …</option>
          <TeilOptionen />
        </select>
      )}
    </div>
  </>)
}
