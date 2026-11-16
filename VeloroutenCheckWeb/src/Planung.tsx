// Aufteilung planen und Massnahmenvorschlag, seit 12.11.2026 aus App.tsx ausgelagert (Etappe E0b).
import { useMemo, useState } from 'react'
import { haltestellenTypen, erfuellungsgrad, formAnzeige, type Routentyp, type Haltestellentyp, type Stadt } from './fuehrungsform'
import { AV_FARBEN, PARK_FARBE, PARKVERBOT_FARBE, ZWEIRAD_FARBE } from './VeloMap'
import { avQuelle } from './av'
import { vorschlagRechnen, aufteilungAusVorschlag, trottoirAnpassung, RANG_TEXT, type TrottoirAnpassung, type Vorschlag, ZIEL_TEXT, vorschlagMitRandstein, ohneQ, randsteinZeile } from './vorschlag'
import { LUFTBILD_NAME } from './markierungen'
import { dtvAssumed, type Section, type Seite } from './strecke'
import { aufzaehlen, type AbschnittErgebnis } from './bewertung'
import { QuerschnittSkizze, breiteCm, kennwerteText } from './Querschnitt'
import {
  bilanz, bilanzText, markierungPasst, markierungStatusText, bewerteAufteilung, haltestelleEinfuegen, HS_VORLAGEN, fussnetzOptionen, FUSS_QUELLE, STANDARD_QUELLE, mitSeitenraum, FUSSNETZ, pruefeKernfahrbahn, umfeldVon, istFahrbahnTeil,
  herkunftVon,
  type Aufteilung, type FussNetz, type Teil,
} from './aufteilung'
import { numDE } from './csv'
import { PARK_QUELLE } from './parkierung'
import { CITIES, cfgFuer, type CityId } from './cityConfig'
import { eigenePlanungPatch, fahrbahnHerkunftText, heuteGeaendert, heuteRest, KONZEPT_HAND, minVon, mitFussnetz, musterSegment, musterStart, planFehlmass, planungAllerSegmente, restText, restToleranz, vorschlagMitAbdeckung, zusatzText,
  type Abdeckung, type SegmentEingabe, type SegmentHeute } from './segmentplanung'
import { SegmentPlanKasten } from './SegmentPlanKasten'
import { ElementListe, type ListenHinweis } from './ElementListe'
import { noteColor, Beurteilung, FieldLabel, NumberField, selectStyle, fieldStyle, seiteKastenStyle, kastenKopfStyle, kleinKnopfStyle, Info, menuZu, Menu, StreetViewLink, AV_LEGENDE, type Ort, type PlanAv } from './ui'

// ── Aufteilung planen (aufteilung.ts) ────────────────────────────
// Der Querschnitt wird von Hand aus Teilen zusammengestellt; die App schlägt nichts vor
//. Sie zeigt die Bilanz gegen die verfügbare Fahrbahnbreite, die
// Prüfung je Teil und die Note mit dieser Aufteilung neben der von heute (dieselbe Bewertung).
// Teilfarben, AV-Legende, Teilauswahl und Pfeile seit 12.11.2026 in ui.tsx (Etappe E0a).

// ── Massnahmenvorschlag (seit 17.10.2026 Bern, seit 20.10.2026 alle Städte mit Planung; vorschlag.ts) ──
// Erste Massnahme in der Rangfolge, die die Note auf ZIEL (5,5) bringt; Note und Masse nach der Stadt (Ersatz Bern).
// Je eine Zeile ohne und mit Randsteinanpassung; «Übernehmen» ersetzt die Teile (danach frei änderbar), ebenso bei jeder Alternative.
// Konzept über den ganzen Abschnitt (seit 12.11.2026, Etappe E6; Umsetzungsplan 5.2 und 6 «Schritt 2 Konzept»): mit Segmenten
// rechnet der Kasten vorschlagMitAbdeckung statt vorschlagRechnen (auch mit Randsteinanpassung) und zeigt je Zeile (Vorschlag,
// Alternativen, alle Varianten), in wie vielen Segmenten das Konzept der Variante Platz hat. Vorgeschlagen wird die erste
// Variante der Rangfolge mit Platz in allen Segmenten (Entscheid des Nutzers 12.11.2026, Plan Abschnitt 10).
// segmentNummern (seit 13.11.2026 abends): «Abschnitt.Segment» für die Zusätze der Abdeckung, sonst die candId
export function VorschlagKasten({ section, a, onChange, city, segmente, segmentNummern }: { section: Section; a: Aufteilung; onChange: (a: Aufteilung) => void; city: Stadt
  segmente?: SegmentEingabe[]; segmentNummern?: Map<number, string> }) {
  const breiten = CITIES[city].breiten
  const ta = trottoirAnpassung(section, a, city)
  const aendert = !!ta && ta.frei.A + ta.frei.B + ta.fehlt.A + ta.fehlt.B > 0.001
  // verfügbare Fahrbahnbreite der Planung (Feld oben), sonst die des Abschnitts
  const fb = Number.isFinite(a.fahrbahn) ? a.fahrbahn : section.fahrbahnbreite
  const seg = segmente?.length ? segmente : null
  const ohneA = useMemo(() => (seg ? vorschlagMitAbdeckung(section, seg, Number.isFinite(fb) ? fb : null, city, breiten, null) : null),
    [section, fb, city, breiten, seg])
  const ohne = useMemo(() => ohneA?.v ?? vorschlagRechnen(section, Number.isFinite(fb) ? fb : null, city, breiten), [ohneA, section, fb, city, breiten])
  // mit Randsteinanpassung, so weit wie möglich (vorschlagMitRandstein): taMit sind die Trottoirs, mit denen der Vorschlag rechnet
  const mitR = useMemo(() => (!(ta && aendert && Number.isFinite(fb)) ? null
    : seg ? (r => ({ v: r.v, ta: r.ta ?? ta, abd: r.abdeckung }))(vorschlagMitAbdeckung(section, seg, fb, city, breiten, ta))
    : { ...vorschlagMitRandstein(section, fb, ta, city, breiten), abd: null }),
    [section, fb, a.fussnetz, city, seg])   // eslint-disable-line react-hooks/exhaustive-deps
  const mit = mitR?.v ?? null, taMit = mitR?.ta ?? ta
  const nSeg = seg?.length ?? 0
  // Abdeckung einer Variante (Text wie im Katalog der Stadt) als Marke: grün in allen, rot in keinem, sonst gelb mit Zahl und Länge
  const Abd = ({ abd, text }: { abd: Map<string, Abdeckung> | null | undefined; text: string }) => {
    const x = abd?.get(ohneQ(text, city))
    if (!x || !nSeg) return null
    const n = x.passt.length
    // passt überall, aber in einzelnen Segmenten nur mit mehr Massnahmen, als die Variante nennt (seit 13.11.2026 abends):
    // «passt in allen Segmenten (1.1, 1.2: zusätzlich Parkierung beidseitig aufheben)»
    const zus = n === nSeg ? zusatzText(x, text, id => segmentNummern?.get(id)) : ''
    const [farbe, wort] = n === nSeg ? ['#166534', `passt in allen Segmenten${zus ? ` (${zus})` : ''}`] : n === 0 ? ['#991b1b', 'passt in keinem Segment']
      : ['#92400e', `passt in ${n} von ${nSeg} Segmenten (${numDE(x.laengePasst, 0)} von ${numDE(x.laengeTotal, 0)} m)`]
    return <span style={{ color: farbe, fontWeight: 600, whiteSpace: zus ? 'normal' : 'nowrap' }}> · {wort}</span>
  }
  // Was die Randsteinanpassung an den Trottoirs tut, je Seite; seit 14.11.2026 mit der Wirkung auf die Fahrbahn («Seite B
  // 2,15 → 2,50 m: −0,35 m Fahrbahn», vorschlag.ts randsteinZeile, Plan Ablauf Bestand/Planung K2)
  const trZeile = taMit && aendert ? randsteinZeile(taMit) : ''
  const zeile = (titel: string, v: Vorschlag | null, randstein: TrottoirAnpassung | null, ersatz?: string, zusatz?: string,
    abd?: Map<string, Abdeckung> | null) => {
    if (!v) return (
      <div style={{ padding: '6px 0', borderTop: '1px solid var(--border-subtle)' }}>
        <b>{titel}:</b> <span style={{ color: 'var(--text-muted-strong)' }}>{ersatz}</span>
      </div>
    )
    const plan = (v.erreicht || v.teilweise) && v.rang ? aufteilungAusVorschlag(section, a, v, randstein) : null
    const planNote = plan ? bewerteAufteilung(section, plan, city, breiten).note : null
    return (
      <div style={{ padding: '6px 0', borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <b>{titel}:</b>{' '}
          {v.erreicht === true && v.rang === 0 && <span>Die Note erreicht schon {ZIEL_TEXT} (vollständig erfüllt); keine Massnahme nötig.</span>}
          {v.erreicht === true && v.rang != null && v.rang > 0 && (
            <span>{v.text} <span style={{ color: 'var(--text-muted-strong)' }}>(Note {
              v.noteVor != null ? numDE(v.noteVor, 1) : '–'} → {v.noteNach != null ? numDE(v.noteNach, 1) : '–'})</span><Abd abd={abd} text={v.text} /></span>
          )}
          {/* Ziel nicht erreichbar, aber eine Verbesserung (seit 24.10.2026): die bestmögliche mit dem Erfüllungsgrad, den sie bringt */}
          {v.teilweise && v.rang != null && v.noteNach != null && (<>
            <span>{v.text} <span style={{ color: 'var(--text-muted-strong)' }}>(Note {
              v.noteVor != null ? numDE(v.noteVor, 1) : '–'} → {numDE(v.noteNach, 1)})</span><Abd abd={abd} text={v.text} /></span>
            <div style={{ fontSize: 12, color: '#92400e' }}>
              Bestmögliche Verbesserung: erreicht «{erfuellungsgrad(v.noteNach)}», nicht {ZIEL_TEXT} (vollständig erfüllt); {v.blocker}.
            </div>
          </>)}
          {v.erreicht !== true && !v.teilweise && <span style={{ color: '#92400e' }}>kein Vorschlag: {v.blocker}</span>}
          {zusatz && <div style={{ fontSize: 12, color: 'var(--text-muted-strong)' }}>{zusatz}</div>}
          {v.alternativen.map((alt, j) => {
            const altPlan = aufteilungAusVorschlag(section, a, { ...v, text: alt.text, noteNach: alt.noteNach, k: alt.k }, randstein)
            return (
              <div key={j} style={{ fontSize: 12, color: 'var(--text-muted-strong)', display: 'flex', gap: 8, alignItems: 'center',
                                    flexWrap: 'wrap', marginTop: 3 }}>
                <span style={{ flex: '1 1 220px' }}>{alt.art === 'pilot' ? 'Oder im Pilot'
                  : v.erreicht ? 'Alternative' : 'Nur im Pilot möglich'}: {alt.text} → {numDE(alt.noteNach, 1)}
                  {alt.art && <> («{erfuellungsgrad(alt.noteNach)}»)</>}<Abd abd={abd} text={alt.text} /></span>
                <button type="button" disabled={!altPlan} onClick={() => altPlan && onChange(altPlan)}
                        title={altPlan ? 'Ersetzt die Elemente der Planung durch diese Alternative; danach frei änderbar'
                          : 'Verfügbare Fahrbahnbreite fehlt: zuerst «aus AV ermitteln» oder eintragen'}
                        style={{ ...kleinKnopfStyle, fontSize: 12, padding: '3px 8px', color: altPlan ? 'var(--accent)' : 'var(--text-faint)',
                                 borderColor: 'var(--accent)', cursor: altPlan ? 'pointer' : 'default' }}>
                  Alternative übernehmen
                </button>
              </div>
            )
          })}
          {v.vermerk && <div style={{ fontSize: 12, color: '#92400e' }}>{v.vermerk}</div>}
          {/* Alle Varianten (seit 27.10.2026): je Stufe, Parkierung und Pilot die beste, die den Erfüllungsgrad hebt */}
          {(v.alle?.length ?? 0) > 1 && (
            <details style={{ marginTop: 4, fontSize: 12 }}>
              <summary style={{ cursor: 'pointer', color: 'var(--accent)' }}>Alle Varianten ({v.alle!.length})</summary>
              <div style={{ color: 'var(--text-muted)', margin: '2px 0 4px' }}>
                Je Stufe der Rangfolge und je Parkierung (bleibt, eine Seite weg, beide weg) die beste Variante, die den Erfüllungsgrad
                von heute hebt; nach Note geordnet.
              </div>
              {v.alle!.map((x, j) => {
                const xPlan = aufteilungAusVorschlag(section, a, { ...v, text: x.text, noteNach: x.noteNach, k: x.k, rang: x.rang }, randstein)
                const istVorschlag = x.text === v.text
                return (
                  <div key={j} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '3px 0',
                                        borderTop: j ? '1px dashed var(--border-subtle)' : undefined, color: 'var(--text-muted-strong)' }}>
                    <span style={{ flex: '1 1 220px' }}>
                      {numDE(x.noteNach, 1)} («{erfuellungsgrad(x.noteNach)}») · {RANG_TEXT[x.rang]} · {x.text}{istVorschlag ? ' (= Vorschlag)' : ''}
                      <Abd abd={abd} text={x.text} />
                    </span>
                    {/* der Vorschlag selbst ohne eigenen Knopf: der grosse «Übernehmen» der Zeile tut dasselbe */}
                    {!istVorschlag && (
                      <button type="button" disabled={!xPlan} onClick={() => xPlan && onChange(xPlan)}
                              title={xPlan ? 'Ersetzt die Elemente der Planung durch diese Variante; danach frei änderbar'
                                : 'Verfügbare Fahrbahnbreite fehlt: zuerst «aus AV ermitteln» oder eintragen'}
                              style={{ ...kleinKnopfStyle, fontSize: 12, padding: '3px 8px', color: xPlan ? 'var(--accent)' : 'var(--text-faint)',
                                       borderColor: 'var(--accent)', cursor: xPlan ? 'pointer' : 'default' }}>
                        Übernehmen
                      </button>
                    )}
                  </div>
                )
              })}
            </details>
          )}
          {plan && planNote !== v.noteNach && (
            <div style={{ fontSize: 12, color: '#92400e' }}>
              In der Planung ergibt sich Note {planNote != null ? numDE(planNote, 1) : '–'}: Die Einbahn mit Velogegenverkehr
              kennt die Planung nicht als eigenes Teil; sie liest dort Velostreifen.
            </div>
          )}
        </div>
        {(v.erreicht || v.teilweise) && v.rang != null && v.rang > 0 && (
          <button type="button" disabled={!plan} onClick={() => plan && onChange(plan)}
                  title={plan ? 'Ersetzt die Elemente der Planung durch den Vorschlag; danach frei änderbar'
                    : 'Verfügbare Fahrbahnbreite fehlt: zuerst «aus AV ermitteln» oder eintragen'}
                  style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: plan ? 'var(--accent)' : 'var(--text-faint)',
                           cursor: plan ? 'pointer' : 'default' }}>
            Übernehmen
          </button>
        )}
      </div>
    )
  }
  return (
    <details className="vrc-klappe" open style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 8,
                                                  padding: '8px 12px', marginBottom: 10, fontSize: 14 }}>
      <summary style={{ fontWeight: 700, color: 'var(--text-strong)' }}>{seg ? 'Konzept für den Abschnitt (Vorschlag)' : 'Vorschlag'}</summary>
      {seg && (
        <div style={{ fontSize: 12, color: 'var(--text-muted-strong)', margin: '4px 0 6px' }}>
          Das Konzept gilt für den ganzen Abschnitt ({nSeg === 1 ? '1 Segment' : `${nSeg} Segmente`}): Führungsform je Seite, Zielbreite, Tempo, Routentyp. Parkierung,
          Fahrspuren, Inseln, Haltestellen, Trottoirs und Fahrbahnbreite folgen je Segment. Vorgeschlagen wird die erste Variante der
          Rangfolge mit Platz in allen Segmenten; je Zeile steht, in wie vielen sie passt. Wo das Konzept keinen Platz hat, zeigt der
          Kasten «Planung je Segment» die Abweichung.
        </div>
      )}
      {zeile('Ohne Randsteinanpassung', ohne, null, undefined, undefined, ohneA?.abdeckung)}
      {zeile('Mit Randsteinanpassung', mit, taMit, !ta
        ? (fussnetzOptionen(city).length === 0 ? 'Für diese Stadt gibt es kein Fussverkehrsnetz mit Trottoir-Vorgabe; nur ohne Randsteinanpassung.'
          : !a.fussnetz ? 'Fussverkehrsnetz wählen (oben); die Trottoirs kommen dann auf dessen Vorgabe.'
          : 'Trottoirs aus der AV fehlen: zuerst «AV auf der Karte zeigen».')
        : 'Die Trottoirs entsprechen genau der Vorgabe des Fussverkehrsnetzes; wie ohne Randsteinanpassung.', trZeile, mitR?.abd)}
      {/* Erklärung als Fussnote (seit 22.10.2026 nach dem Ergebnis, vorher davor). Die Rangfolge steht seit 27.10.2026 nur hier, als
          Liste mit der Stufe der Vorschläge («Rang 2, Kernfahrbahn» in der Vorschlagszeile verwirrte) */}
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
        Vorgeschlagen wird die erste Massnahme in der Rangfolge, die die Note auf mindestens {ZIEL_TEXT} bringt (vollständig erfüllt);
        reicht keine, die bestmögliche Verbesserung. «Übernehmen» setzt sie als Startpunkt, danach ist alles frei änderbar.
        <details style={{ marginTop: 4 }}>
          <summary style={{ cursor: 'pointer' }}>Rangfolge der Massnahmen</summary>
          <ol style={{ margin: '4px 0 0', paddingLeft: 20 }}>
            {[1, 2, 3, 4, 5, 6, 7].map(r => {
              const bei = [ohne?.rang === r && (ohne.erreicht || ohne.teilweise) ? 'ohne' : '', mit?.rang === r && (mit.erreicht || mit.teilweise) ? 'mit' : ''].filter(Boolean)
              return (
                <li key={r} style={bei.length ? { fontWeight: 700, color: 'var(--text-strong)' } : undefined}>
                  {RANG_TEXT[r]}{bei.length ? ` ← Vorschlag ${bei.join(' und ')} Randsteinanpassung` : ''}
                </li>
              )
            })}
          </ol>
          <div style={{ marginTop: 2 }}>Unter gleicher Stufe: weniger Parkierung weg, weniger Eingriffe, eine Seite vor beiden, bessere Note.</div>
          {/* «in dieser Rangfolge fehlten die Varianten mit Randsteinanpassung, oder?» */}
          <div style={{ marginTop: 2 }}>
            Die Randsteinanpassung ist keine Stufe: Beide Zeilen gehen dieselbe Rangfolge durch, «mit Randsteinanpassung» mit den
            Trottoirs auf der Vorgabe des Fussverkehrsnetzes (ein Umbau), also mit entsprechend breiterer oder schmalerer Fahrbahn.
          </div>
        </details>
      </div>
    </details>
  )
}

// Seit 14.11.2026 (Plan Ablauf Bestand/Planung K3, Entscheide 3 und 9): der Querschnitt von heute wird nur noch im Reiter «Bestand»
// bearbeitet (BestandQuerschnitt.tsx, je Segment). «Planen», Schritt 1 zeigt ihn zur Kontrolle (Skizzen je Segment) mit «Im Bestand
// bearbeiten» und «Heute stimmt»; die Liste bearbeitet nur noch die Planung (Konzept des Abschnitts oder Planung eines Segments von
// Hand). «Heute» des Abschnitts ist der Musterquerschnitt (längstes Segment, segmentplanung.musterStart): gezeigt und Start der
// Konzeptliste; der Vorschlag rechnet weiter mit den Werten des Abschnitts und prüft jedes Segment.
export function AufteilungPlanen({ section, heute, city, rA, rB, onChange, av, onFahrbahnbreite, fbLaden, onBericht, onQuerschnitt, onGesamtbreiteVerwerfen, onHeuteBestaetigt, onImBestand, ort, onTeileMessen, kartenAktionen,
  segmente, segmentNummern, onHoverSegment, onPlanungPatch, listeStart }: {
  listeStart?: 'konzept' | { candId: number }   // Anfangswert der Liste «Planung» (Tests); sonst das Konzept
  // Mehrere Felder des Abschnitts auf einmal (seit 12.11.2026, Etappe E6): Konzept übernehmen setzt aufteilung und löscht die
  // Wahl je Segment (segmentPlanung); Wahl je Segment im Kasten «Planung je Segment». undo: Beschriftung von «Rückgängig»
  onPlanungPatch?: (patch: Partial<Section>, undo?: string) => void
  // Heute je Segment (seit 12.11.2026, Etappe E5): die Segmente des Abschnitts mit ihrem Querschnitt von heute (nur Abschnitte
  // von der Karte). Seit 14.11.2026 hier nur zur Kontrolle (Skizzen, Musterquerschnitt, Planung je Segment)
  segmente?: SegmentHeute[]
  segmentNummern?: Map<number, string>    // «Abschnitt.Segment» wie auf der Karte
  onHoverSegment?: (id: number | null) => void   // Segment in der Leiste überfahren → auf der Karte hervorheben
  onHeuteBestaetigt?: () => void             // Schritt 1 erledigt: heute geprüft, die Planung beginnt (seit 25.10.2026); auch erneut nach einer Änderung des Bestands
  onImBestand?: () => void                   // «Im Bestand bearbeiten»: zum Reiter «Bestand» (seit 14.11.2026)
  onGesamtbreiteVerwerfen?: () => void       // den am Luftbild gemessenen ganzen Querschnitt verwerfen
  kartenAktionen?: React.ReactNode        // Abschnitt ohne Karte: gewählte Segmente übernehmen / teilen, direkt im Hinweis
  ort?: Ort                               // Street View auch in der Planung
  onQuerschnitt?: () => void              // Querschnitt am Luftbild aufnehmen (seit 20.10.2026)
  // Teil für Teil am Luftbild messen (seit 21.10.2026); mit Teil: dessen Breite; mit candId (seit E8): in die Planung dieses Segments
  // von Hand. Seit 14.11.2026 nur noch in die Planung (heute misst die Liste im Reiter «Bestand»)
  onTeileMessen?: (teil?: { ziel: 'plan' | 'heute'; nr?: number }, candId?: number) => void
  section: Section
  heute: AbschnittErgebnis               // Bewertung des Abschnitts wie eingegeben
  city: CityId
  rA: string | null; rB: string | null   // Fahrtrichtung der Seiten (ausgeschrieben), falls bekannt
  onChange: (a: Aufteilung | undefined) => void
  av?: PlanAv
  onFahrbahnbreite?: () => void           // verfügbare Fahrbahnbreite aus der AV (Median der Querschnitte)
  fbLaden?: boolean
  onBericht?: () => void                  // Bericht (Druckansicht, als PDF) öffnen
}) {
  const a = section.aufteilung
  // Hinweis über der Liste, z. B. «Kernfahrbahn ersetzt die zweite Fahrspur»; mit «rueck» lässt sich der Stand davor
  // wiederherstellen (Rückgängig nach dem Entfernen eines Elements, seit 22.10.2026)
  const [planHinweis, setPlanHinweis] = useState<ListenHinweis>('')
  // Skizze: automatisch nur «Heute», solange die Planung unverändert ist, sonst beide; von Hand umschaltbar (seit 22.10.2026)
  const [skizzeWahl, setSkizzeWahl] = useState<'auto' | 'heute' | 'plan' | 'beide'>('auto')
  // «Haltestelle einfügen» (seit 20.10.2026): Seite und Typ (Querschnitte HS 1, 2, 4, 5 des Masterplans), nur Typen der Stadt
  const hsVorlagen = HS_VORLAGEN.filter(t => haltestellenTypen(city).includes(t))
  const [hsSeite, setHsSeite] = useState<'A' | 'B'>('A')
  const [hsWahl, setHsWahl] = useState<Haltestellentyp>(hsVorlagen[0] ?? 'keine')
  // Was die Liste «Planung» bearbeitet (seit 12.11.2026, Etappe E8): das Konzept des Abschnitts (section.aufteilung) oder die
  // von Hand geänderte Planung eines Segments (section.segmentPlanung[candId].aufteilung, Start im Kasten «Planung je Segment»
  // mit «Von Hand anpassen»: Kopie der gerechneten Planung des Segments)
  // Nummern in der Zusammenfassung unter dem Konzept klappen die Zeile im Kasten «Planung je Segment» auf (seit 13.11.2026, Z4);
  // mal zählt die Klicks, damit derselbe Knopf wiederholt wirkt
  const [spAuf, setSpAuf] = useState<{ candId: number; mal: number } | null>(null)
  const [listeZiel, setListeZiel] = useState<'konzept' | { candId: number }>(listeStart ?? 'konzept')
  // Planung je Segment (seit 12.11.2026, Etappe E6; Umsetzungsplan 5.2 Punkt 4): Segmente für die Rechnung und ihre Planung aus dem
  // Konzept. Schlüssel aus dem, was die Rechnung liest (Querschnitt von heute je Segment, Handwerte, AV-Stand, Werte des Abschnitts
  // im Segment, Konzept, Wahl je Segment), NICHT aus section als Ganzem: sonst rechnete jeder Tastendruck in der Elementliste alle
  // Segmente neu. Gerechnet nur nach «Heute stimmt» (AufteilungPlanen steht nur im offenen Reiter «Planen»).
  const segSchluessel = JSON.stringify([section.aufteilung?.fussnetz, (segmente ?? []).map(x => {
    const h = x.heute.sec
    return [x.z.c.id, x.z.c.len, x.z.c.hand, x.avGeladen, x.heute.quelle, x.heute.a0, h.fahrbahnbreite, h.trottoir, h.dtv, h.speed, h.routentyp,
      h.richtung, h.ist, h.breite, h.parkenRechts, h.gegen, h.mittelinsel, h.haltestelleninsel]
  })])
  const segEin = useMemo<SegmentEingabe[] | null>(() => (segmente?.length
    ? mitFussnetz(segmente.map(x => ({ candId: x.z.c.id, len: x.z.c.len, sec: x.heute.sec, a0: x.heute.a0, ...minVon(x.heute) })), section.aufteilung?.fussnetz) : null),
  [segSchluessel])   // eslint-disable-line react-hooks/exhaustive-deps
  const planSchluessel = JSON.stringify([section.aufteilung, section.segmentPlanung, section.speed, section.routentyp, section.richtung]) + city
  const plaene = useMemo(() => (segEin && section.aufteilung && section.heuteBestaetigt
    ? planungAllerSegmente(section, segEin, city, CITIES[city].breiten) : null),
  [segEin, planSchluessel, !!section.heuteBestaetigt])   // eslint-disable-line react-hooks/exhaustive-deps
  // Ohne Planung nichts (seit 22.10.2026): der Einstieg ist der Reiter «Planen» bzw. «Aufteilung planen» in der
  // Kopfzeile des Abschnitts; der Werbekasten unter jedem Ergebnis ist weg.
  if (!a) return null

  const breiten = CITIES[city].breiten
  const rt: Routentyp = section.routentyp || 'Velohauptroute'
  const segNr = (id: number) => segmentNummern?.get(id) ?? ''
  // «Heute» des Abschnitts: der Musterquerschnitt (seit 14.11.2026, Entscheid 9): das längste Segment; ohne Segmente die Ausgangslage
  // aus den Eingaben des Abschnitts
  const muster = segmente?.length ? musterSegment(segmente) : null
  const ausgang = musterStart(section, segmente ?? [], city, breiten)
  const musterNr = muster ? segNr(muster.z.c.id) : ''
  // Schritt 1 (seit 25.10.2026): zuerst den Querschnitt von heute prüfen; erst nach «Heute stimmt» gibt es Vorschlag und Planung
  const schritt1 = !section.heuteBestaetigt && !!onHeuteBestaetigt
  // Bestand nach der Bestätigung geändert (seit 14.11.2026, K3b, Entscheid 14): die Bestätigung bleibt, die Planung auch; genannt
  // werden die Segmente, deren Querschnitt von heute vom gemerkten Stand abweicht
  const geaendert = segmente?.length ? heuteGeaendert(section, segmente) : []
  // Planung je Segment von Hand (seit 12.11.2026, Etappe E8): die Liste «Planung» bearbeitet die Planung des Segments, solange
  // dessen von Hand geänderte Planung besteht («Automatisch» im Segmentkasten löscht sie → zurück zum Konzept)
  const handIds = new Set(Object.entries(section.segmentPlanung ?? {}).filter(([, w]) => !!w.aufteilung).map(([id]) => Number(id)))
  const handSegmente = (segmente ?? []).filter(x => handIds.has(x.z.c.id))
  const zielSeg = listeZiel !== 'konzept' ? handSegmente.find(x => x.z.c.id === listeZiel.candId) ?? null : null
  const zielPlan = zielSeg ? section.segmentPlanung![zielSeg.z.c.id].aufteilung! : null
  const segPlanModus = !!zielSeg && !!zielPlan
  const nrZiel = zielSeg ? segNr(zielSeg.z.c.id) : ''
  const secL = zielSeg ? zielSeg.heute.sec : section
  const ausgangL = zielSeg ? zielSeg.heute.a0 : ausgang
  // aL: die Planung, die die Liste bearbeitet (Konzept des Abschnitts oder Planung des Segments von Hand)
  const aL: Aufteilung = zielPlan ?? a
  // Name der Planung: mit Segmenten ist sie das Konzept des Abschnitts (Umsetzungsplan Abschnitt 3 und 6)
  const planName = segmente?.length ? 'Konzept (Abschnitt)' : 'Planung'
  const L = aL.teile
  // Mit Tempo aus dem Vorschlag («Tempo 30») gelten Lichtraum, Trottoir und Kernfahrbahn für das neue Tempo;
  // im Segment das Tempo seiner Planung, sonst das des Konzepts
  const tempoL = segPlanModus ? (aL.tempo ?? a.tempo) : a.tempo
  const sp = tempoL != null ? { ...secL, speed: tempoL } : secL
  const umfeld = umfeldVon(sp, L, aL.fussnetz ?? a.fussnetz, city)
  const einbahn = secL.richtung === 'eine'
  // Planung eines Segments von Hand schreiben (segmentPlanung[candId].aufteilung, mit Rückgängig); undefined löscht sie wieder
  const segmentPlanSetzen = (candId: number, neu: Aufteilung | undefined, undo: string) => {
    if (!onPlanungPatch) return
    const alle = { ...(section.segmentPlanung ?? {}) }
    const { aufteilung: _alt, ...rest } = alle[candId] ?? {}
    const w = neu ? { ...rest, aufteilung: neu } : rest
    if (Object.keys(w).length) alle[candId] = w
    else delete alle[candId]
    onPlanungPatch({ segmentPlanung: Object.keys(alle).length ? alle : undefined }, undo)
  }
  // jede Änderung der Konzeptliste macht die Planung zu einer Planung von Hand (seit 14.11.2026, Plan Ablauf Bestand/Planung K4)
  const setTeile = (teile: Teil[]) => (segPlanModus ? segmentPlanSetzen(zielSeg!.z.c.id, { ...zielPlan!, teile }, `Segment ${nrZiel} rückgängig`)
    : onChange({ ...a, teile, herkunft: 'hand' }))
  // «Von Hand anpassen» im Kasten «Planung je Segment»: die gerechnete Planung des Segments als Ausgangspunkt kopieren (falls noch
  // keine von Hand besteht) und die Liste darauf richten
  // Seit 14.11.2026 (Plan Ablauf Bestand/Planung K4) auch ohne gerechnete Planung des Segments (kein Konzept, Status «offen»): dann mit
  // dem Querschnitt von heute des Segments (Teile, verfügbare Fahrbahn, Seitenraum) und dem Fussverkehrsnetz des Abschnitts
  const handAnpassen = (candId: number) => {
    if (!section.segmentPlanung?.[candId]?.aufteilung) {
      const p = plaene?.find(x => x.candId === candId)
      const h0 = segmente?.find(x => x.z.c.id === candId)?.heute.a0
      const start: Aufteilung | null = p?.aufteilung ? structuredClone(p.aufteilung)
        : h0 ? { ...structuredClone(h0), ...(a?.fussnetz && !h0.fussnetz ? { fussnetz: a.fussnetz } : {}) } : null
      if (!start) return
      segmentPlanSetzen(candId, start, `Segment ${segNr(candId) || candId} von Hand rückgängig`)
    }
    setListeZiel({ candId }); setPlanHinweis(''); setSkizzeWahl('auto')
    if (typeof document !== 'undefined') document.getElementById(`plan-liste-${section.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  // ein Massstab für die Skizzen des Abschnitts und die je Segment (seit E6), damit Konzept und Segmentplanung vergleichbar sind
  const massstab = Math.max(breiteCm(ausgangL.teile), breiteCm(a.teile), breiteCm(aL.teile),
    ...(segmente ?? []).map(x => breiteCm(x.heute.a0.teile)), ...(plaene ?? []).map(p => (p.aufteilung ? breiteCm(p.aufteilung.teile) : 0)))
  // Konzept übernehmen (Vorschlagskasten): neue Planung des Abschnitts, die Wahl je Segment gilt nicht mehr (Rückgängig möglich)
  // seit 14.11.2026 (K4) mit dem Zustand «vorschlag»: passt sich je Segment an, bis die Liste geändert wird
  const uebernehmen = (neu0: Aufteilung) => {
    const neu: Aufteilung = { ...neu0, herkunft: 'vorschlag' }
    return onPlanungPatch ? onPlanungPatch({ aufteilung: neu, segmentPlanung: undefined }, segmente?.length ? 'Konzept rückgängig' : 'Vorschlag rückgängig') : onChange(neu)
  }
  // «Eigene Planung erstellen» (seit 14.11.2026, K4, Entscheid 7): der Musterquerschnitt als Planung von Hand; in Schritt 1 zugleich
  // «Heute stimmt» (segmentplanung.eigenePlanungPatch); die Wahl je Segment gilt nicht mehr (Rückgängig möglich)
  const eigenePlanungErstellen = () => {
    const patch = eigenePlanungPatch(section, segmente ?? [], city, breiten)
    if (onPlanungPatch) onPlanungPatch(patch, 'Eigene Planung rückgängig')
    else onChange(patch.aufteilung)
    setListeZiel('konzept'); setPlanHinweis(''); setSkizzeWahl('auto')
  }
  const eigenePlanungKnopf = (zusatz?: string) => (
    <button type="button" className="vrc-eigene-planung" onClick={eigenePlanungErstellen}
            title={`Die Planung beginnt mit dem Querschnitt von heute${segmente && segmente.length > 1 ? ` (Muster: Segment ${musterNr})` : ''} und gilt als Planung von Hand: jedes Segment bekommt genau ihre Elemente und Breiten${zusatz ?? ''}`}
            style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)', fontWeight: 600 }}>
      Eigene Planung erstellen
    </button>
  )
  // Abweichungen, erzwungene Konzepte und offene Segmente für die Note-Zeile (Nummern wie auf der Karte). Seit 13.11.2026 (Z4)
  // als Knöpfe, die die Zeile im Kasten «Planung je Segment» aufklappen und dorthin rollen (mitKasten: der Kasten ist da)
  const segKnoepfe = (f: (p: NonNullable<typeof plaene>[number]) => boolean, mitKasten: boolean) => {
    const ps = (plaene ?? []).filter(f)
    if (!ps.length) return null
    return ps.map((p, i) => {
      const n = segNr(p.candId) || String(p.candId)
      return (
        <span key={p.candId}>{i > 0 && ', '}
          {mitKasten
            ? <button type="button" className="vrc-sp-sprung" title={`Segment ${n} im Kasten unten aufklappen`}
                      onClick={() => setSpAuf(x => ({ candId: p.candId, mal: (x?.mal ?? 0) + 1 }))}>{n}</button>
            : n}
        </span>
      )
    })
  }
  const unveraendert = JSON.stringify(a.teile) === JSON.stringify(ausgang.teile)
  // Zustand der Planung (seit 14.11.2026, K4): 'start' (Kopie von heute), 'vorschlag' (übernommen) oder 'hand' (eigene Planung)
  const planZustand = herkunftVon(a, ausgang)
  const skizze = skizzeWahl === 'auto' ? (unveraendert && planZustand === 'start' && !segPlanModus ? 'heute' : 'beide') : skizzeWahl
  const aq = mitSeitenraum(a, section), b = bilanz(aq)
  // Bilanz der Liste: Konzept oder Planung des Segments von Hand (mit den Trottoirs von heute des Segments)
  const aqL = segPlanModus ? mitSeitenraum(aL, secL) : aq, bt = bilanzText(aqL, segPlanModus ? bilanz(aqL) : b)
  const plan = bewerteAufteilung(section, a, city, breiten)
  const planFehlt = [...new Set(plan.seiten.flatMap(se => se.fehlt))]
  const kern = pruefeKernfahrbahn(sp, aL.teile, city)
  const NoteMarke = ({ note }: { note: number | null }) => note == null
    ? <span style={{ fontWeight: 700, color: 'var(--text-muted)' }}>—</span>
    : <span style={{ background: noteColor(note).bg, color: noteColor(note).fg, borderRadius: 8,
                     padding: '3px 10px', fontWeight: 800, fontSize: 15, whiteSpace: 'nowrap' }}>
        <Beurteilung note={note} />
      </span>
  const seiteName = (s: 'A' | 'B') => (s === 'A' ? `Seite A${rA ? ` (Richtung ${rA})` : ''}` : `Seite B${rB ? ` (Richtung ${rB})` : ''}`)
  const formText = (f: Seite) => `${formAnzeige(f.ist) || '—'}${Number.isFinite(f.breite) ? ` ${numDE(f.breite, 2)} m` : ''}` +
    `${f.parkenRechts === 'ja' ? ', neben Parkierung' : ''}`
  const imBestandKnopf = onImBestand && section.candIds?.length ? (
    <button type="button" onClick={onImBestand} style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}
            title="Zum Reiter «Bestand»: der Querschnitt von heute je Segment, Element für Element, mit 📏 am Luftbild messen">
      Im Bestand bearbeiten
    </button>
  ) : null

  // Umschalter «Elemente bearbeiten»: Konzept bzw. Planung und die Segmente mit Planung von Hand (seit E8)
  const listeUmschalter = () => {
    const knoepfe: { key: string; label: string; an: boolean; wahl: () => void; title?: string }[] = [
      { key: 'plan', label: planName, an: !segPlanModus, wahl: () => setListeZiel('konzept'),
        title: segmente?.length ? 'Die Planung des ganzen Abschnitts (Konzept)' : undefined },
      ...handSegmente.map(x => ({ key: `seg-${x.z.c.id}`, label: `Segment ${segNr(x.z.c.id) || x.z.c.id} (von Hand)`,
        an: segPlanModus && zielSeg!.z.c.id === x.z.c.id, wahl: () => setListeZiel({ candId: x.z.c.id }),
        title: 'Die von Hand geänderte Planung dieses Segments' })),
    ]
    return (
      <div role="group" aria-label="Elemente bearbeiten" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: 'var(--text-muted-strong)', margin: '4px 0 10px' }}>
        <span>Elemente bearbeiten:</span>
        <span className="vrc-liste-ziel" style={{ display: 'inline-flex', flexWrap: 'wrap', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
          {knoepfe.map(k => (
            <button key={k.key} type="button" aria-pressed={k.an} title={k.title} onClick={() => { k.wahl(); setPlanHinweis('') }}
                    style={{ border: 'none', borderRadius: 0, padding: '4px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                             background: k.an ? 'var(--accent)' : '#fff', color: k.an ? '#fff' : 'var(--text)' }}>
              {k.label}
            </button>
          ))}
        </span>
        {segPlanModus && <span>Die Liste bearbeitet die Planung von Segment {nrZiel}; das Konzept und die übrigen Segmente bleiben.</span>}
      </div>
    )
  }

  // Stand eines Segments (oder des Abschnitts ohne Segmente) für Schritt 1: Herkunft des Querschnitts von heute, sonst die Breiten aus
  // dem Luftbild, noch gesucht oder gleichmässig verteilt (mit Grund)
  const stand = (x: SegmentHeute | null): string => {
    const s0 = x ? x.heute.sec : section, a0 = x ? x.heute.a0 : ausgang
    if (x?.heute.quelle === 'hand') return 'Querschnitt von heute von Hand (Reiter «Bestand»).'
    if (av?.markierungLaden) return 'Suche die Markierungen im Luftbild …'
    if (!s0.markierung) return section.candIds?.length ? 'Die Spurbreiten kommen mit der AV aus dem Luftbild.' : 'Ohne Abschnitt von der Karte keine Messung: Breiten aus den Eingaben.'
    const mp = markierungPasst(s0, a0)
    const fb = a0.teile.filter(t => istFahrbahnTeil(t) && !t.versetzt)
    return mp?.passt ? `Breiten der Fahrbahnelemente aus den Markierungen im Luftbild (${mp.querschnitte} von ${s0.markierung.stuecke.length} Querschnitten)`
        + `${mp.parkOhneLinie ? `; die Parkierung Seite ${mp.parkOhneLinie === 'a' ? 'A' : 'B'} hat keine Randlinie, sie ist mit ${numDE(fb[mp.parkOhneLinie === 'a' ? fb.length - 1 : 0]?.breite ?? NaN, 2)} m vom Randstück abgezogen` : ''}; bitte prüfen.`
      : mp?.unplausibel ? `Im Luftbild erkannt, aber nicht glaubhaft (${mp.unplausibel}): die Spuren sind gleichmässig verteilt; bitte im Bestand messen.`
      : markierungStatusText(s0.markierung.stuecke, s0.markierung.luftbild === 'beide', fb)
  }
  // Herkunft und verfügbare Fahrbahn je Segment für die Skizzen: «1.2 · verfügbar 8,00 m (von Hand) · Fehlmass 0,20 · Hand»
  const herkunft = (x: SegmentHeute) => (x.heute.quelle === 'hand' ? 'Hand' : 'AV')
  const fbText = (x: SegmentHeute) => {
    const r = heuteRest(x.heute.a0)
    const wo = fahrbahnHerkunftText(x)   // eigene Herkunft der verfügbaren Fahrbahn (seit 14.11.2026)
    const rt0 = restText(r, restToleranz(x.heute.quelle))
    return `verfügbar ${Number.isFinite(r.verfuegbar) ? `${numDE(r.verfuegbar, 2)} m` : '–'} (${wo})${rt0 ? ` · ${rt0}` : ''}`
  }
  // Skizzen je Segment im gemeinsamen Massstab (Schritt 1 und nach einer Änderung des Bestands); Überfahren hebt das Segment auf der Karte hervor
  const segSkizzen = () => {
    if (!segmente?.length) return null
    const mass = Math.max(...segmente.map(x => breiteCm(x.heute.a0.teile)))
    const hover = (id: number | null) => onHoverSegment?.(id)
    return (
      <details className="vrc-klappe" open style={{ fontSize: 12, marginBottom: 10 }}>
        <summary style={{ fontWeight: 600, color: 'var(--text-muted-strong)' }}>Querschnitt von heute je Segment ({segmente.length}, gleicher Massstab, zur Kontrolle)</summary>
        <div className="vrc-seg-skizzen">
          {segmente.map(x => {
            const id = x.z.c.id, geaendertHier = geaendert.includes(id)
            return (
              <div key={id} onMouseEnter={() => hover(id)} onMouseLeave={() => hover(null)}
                   className={`vrc-seg-skizze${geaendertHier ? ' an' : ''}`} title={`Segment ${segNr(id)} (OSM way ${x.z.c.wayId}, ${numDE(x.z.c.len, 0)} m)${muster === x && segmente.length > 1 ? ': Musterquerschnitt des Abschnitts (längstes Segment)' : ''}`}>
                <QuerschnittSkizze titel={`${segNr(id)} · ${fbText(x)} · ${herkunft(x)}${muster === x && segmente.length > 1 ? ' · Muster' : ''}${geaendertHier ? ' · geändert' : ''}`}
                                   teile={x.heute.a0.teile} einbahn={x.heute.sec.richtung === 'eine'} massstabCm={mass} />
              </div>
            )
          })}
        </div>
      </details>
    )
  }

  // ── Schritt 1: nur die Kontrolle des Querschnitts von heute ──
  if (schritt1) {
    const avOffen = (segmente ?? []).filter(x => x.heute.fahrbahnAusAbschnitt && x.heute.quelle !== 'hand')
    const lb = (muster ? muster.heute.sec : section).markierung?.luftbild
    const bildHinweis = !lb || av?.markierungLaden ? null
      : lb === 'beide' ? 'Gelesen wurden zwei Luftbilder: das Orthofoto der Stadt Bern vom 19.03.2026 und SWISSIMAGE 2024 (swisstopo); '
        + 'jeder Querschnitt in beiden. Die Breiten können darum aus einem anderen Bild stammen als dem Kartenhintergrund.'
      : `Gelesen: ${LUFTBILD_NAME[lb]}.`
    return (
      <div id={`plan-${section.id}`} style={{ scrollMarginTop: 64 }}>
        <div style={{ ...seiteKastenStyle, marginTop: 0 }}>
          {!section.candIds?.length && (
            <div className="vrc-anleitung" style={{ marginBottom: 8 }}>
              <strong>Zuerst einen Abschnitt auf der Karte wählen:</strong> auf eine Strasse tippen oder oben eine Strasse suchen,
              dann «Segmente in Strecke übernehmen». Ohne Abschnitt von der Karte fehlen Fahrbahnbreite, Trottoirs, amtliche Vermessung
              und Parkfelder; der Querschnitt von heute kommt dann aus den Eingaben.
              {kartenAktionen}
            </div>
          )}
          <div style={{ margin: '0 0 10px', padding: '10px 12px', borderRadius: 8, background: '#f0fdfa', border: '1px solid #99f6e4', fontSize: 14 }}>
            <div style={{ fontWeight: 700, color: 'var(--text-strong)' }}>Schritt 1 von 2: Querschnitt von heute prüfen</div>
            <div style={{ color: 'var(--text-muted-strong)', marginTop: 2 }}>
              {segmente?.length
                ? <>Der Querschnitt von heute gilt je Segment und wird im Reiter «Bestand» bearbeitet: unter der Segmenttabelle Element für
                  Element, mit 📏 am Luftbild messen oder den Querschnitt am Luftbild aufnehmen. Hier stehen die Skizzen zur Kontrolle
                  {segmente.length > 1 ? `; das längste Segment (${musterNr}) ist der Musterquerschnitt des Abschnitts` : ''}.</>
                : <>Die Breiten kommen aus den Eingaben des Abschnitts{section.trottoir ? ' und den Trottoirs aus der AV' : ''}.</>}
              {' '}Danach folgt die Planung mit dem Vorschlag.
            </div>
            <div style={{ marginTop: 4, fontWeight: 600, color: 'var(--text-strong)' }}>{stand(muster)}</div>
            {avOffen.length > 0 && <div style={{ marginTop: 2, fontSize: 12, fontWeight: 600, color: '#92400e' }}>
              {av?.laden ? 'Lade die amtliche Vermessung der Segmente …'
                : `Segment ${avOffen.map(x => segNr(x.z.c.id)).join(', ')} ohne Fahrbahnbreite aus der AV: es gilt die des Abschnitts${Number.isFinite(section.fahrbahnbreite) ? ` (${numDE(section.fahrbahnbreite, 2)} m)` : ''}.`}
            </div>}
            {bildHinweis && <div style={{ marginTop: 2, fontSize: 12, color: 'var(--text-muted)' }}>{bildHinweis}</div>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              {imBestandKnopf}
              <button type="button" onClick={() => { onHeuteBestaetigt!(); setPlanHinweis('') }} disabled={!!av?.markierungLaden}
                      style={{ border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: 14, fontWeight: 600,
                               background: av?.markierungLaden ? 'var(--text-faint)' : 'var(--accent)', color: '#fff', cursor: av?.markierungLaden ? 'default' : 'pointer' }}>
                Heute stimmt: weiter zur Planung
              </button>
              {/* seit 14.11.2026 (K4, Entscheid 7): «Eigene Planung erstellen» immer verfügbar, hier zugleich «Heute stimmt» */}
              {eigenePlanungKnopf('; bestätigt zugleich den Querschnitt von heute')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 8px' }}>
            {av && (
              <button type="button" onClick={av.gezeigt ? av.ausblenden : av.zeigen} disabled={av.laden} aria-pressed={av.gezeigt}
                      title="Amtliche Vermessung (Strasse, Trottoir, Inseln, Gebäude) und Parkfelder über dem Luftbild"
                      style={{ ...kleinKnopfStyle, cursor: av.laden ? 'default' : 'pointer', ...(av.gezeigt ? { background: 'var(--bg)', borderColor: 'var(--text-muted)' } : {}) }}>
                {av.laden ? 'Lade AV …' : av.gezeigt ? 'AV ausblenden' : 'AV zeigen'}
              </button>
            )}
            {ort && <StreetViewLink ort={ort} />}
          </div>
          {segmente?.length ? segSkizzen() : (
            <QuerschnittSkizze titel="Heute" teile={ausgang.teile} einbahn={section.richtung === 'eine'} massstabCm={breiteCm(ausgang.teile)} richtungen={{ a: rA, b: rB }} />
          )}
        </div>
      </div>
    )
  }

  return (
    <div id={`plan-${section.id}`} style={{ scrollMarginTop: 64 }}>
      <div style={{ ...seiteKastenStyle, marginTop: 0 }}>
        {/* Ohne Abschnitt von der Karte fehlen Fahrbahnbreite, Trottoirs, AV und Parkfelder */}
        {!section.candIds?.length && (
          <div className="vrc-anleitung" style={{ marginBottom: 8 }}>
            <strong>Zuerst einen Abschnitt auf der Karte wählen:</strong> auf eine Strasse tippen oder oben eine Strasse suchen,
            dann «Segmente in Strecke übernehmen». Ist das Segment zu lang oder zu kurz, lässt es sich vorher mit «✂ Segment teilen»
            an der gewünschten Stelle schneiden. Ohne Abschnitt von der Karte fehlen Fahrbahnbreite, Trottoirs, amtliche Vermessung
            und Parkfelder; dann bleibt nur die Planung von Hand.
            {kartenAktionen}
          </div>
        )}
        {/* Bestand nach der Bestätigung geändert (seit 14.11.2026, K3b): Hinweis über der Planung, die Planung bleibt sichtbar */}
        {geaendert.length > 0 && onHeuteBestaetigt && (
          <div role="status" className="vrc-bestand-geaendert" style={{ margin: '0 0 10px', padding: '8px 12px', borderRadius: 8, background: '#fffbeb', border: '1px solid #fde68a',
                                     color: '#92400e', fontSize: 14, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ flex: '1 1 260px' }}>
              <strong>Bestand nach der Bestätigung geändert ({geaendert.length === 1 ? 'Segment' : 'Segmente'} {geaendert.map(id => segNr(id) || String(id)).join(', ')}).</strong>{' '}
              Die Planung bleibt; Rest, Fehlmass und Engstellen rechnen schon mit dem neuen Bestand. Bitte den Querschnitt von heute prüfen und bestätigen.
            </span>
            {imBestandKnopf}
            <button type="button" onClick={() => onHeuteBestaetigt()} style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)', fontWeight: 600 }}>
              Heute stimmt
            </button>
          </div>
        )}
        <div style={kastenKopfStyle}>
          <span style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 150 }}>
            <NumberField label="Verfügbare Fahrbahnbreite ohne Randsteinanpassung (Bordstein–Bordstein)" unit="m" value={a.fahrbahn} step={0.1}
                         onChange={v => onChange({ ...a, fahrbahn: v })} />
            {/* seit 14.11.2026: weicht die Planung von der verfügbaren Fahrbahn des Musterquerschnitts ab (etwa eine Planung, die noch mit
                der Fahrbahn an einer Insel begann), steht diese daneben zum Übernehmen */}
            {muster && Number.isFinite(muster.heute.a0.fahrbahn) && !(Math.abs(a.fahrbahn - muster.heute.a0.fahrbahn) < 0.005) && (
              <span className="vrc-fahrbahn-muster" style={{ fontSize: 12, color: '#92400e', marginTop: 2 }}>
                Heute{segmente!.length > 1 ? ` (Muster, Segment ${musterNr})` : ''}: verfügbar {numDE(muster.heute.a0.fahrbahn, 2)} m{' '}
                <button type="button" onClick={() => onChange({ ...a, fahrbahn: muster.heute.a0.fahrbahn })}
                        style={{ border: 'none', background: 'none', padding: 0, color: 'var(--accent)', cursor: 'pointer', fontSize: 'inherit', textDecoration: 'underline' }}>
                  übernehmen
                </button>
              </span>
            )}
          </span>
          <NumberField label="Heute ausserhalb der Fahrbahn (Trottoirs beider Seiten)" unit="m" value={aq.seitenraum ?? NaN} step={0.1}
                       onChange={v => onChange({ ...a, seitenraum: v })} />
          {/* Vorgabe der Trottoirs je Stadt: Bern Fussverkehrsnetz, Zürich Bedeutung des Stadtraums, Basel
              Fusswegnetz (Auswahl); Luzern nach Tempo und Velostreifen (nur Hinweis, keine Auswahl) */}
          {fussnetzOptionen(city).length > 0 ? (
          <label style={{ ...fieldStyle, flex: '1 1 200px' }}>
            <FieldLabel label={city === 'zurich' ? 'Bedeutung des Stadtraums (Vorgabe Trottoir)'
              : city === 'basel' ? 'Fusswegnetz (Vorgabe Trottoir)' : 'Fussverkehrsnetz (Vorgabe Trottoir)'}
              chip={<Info text={
                a.fussnetzQuelle === 'geoportal' && city === 'bern'
                  ? `Aus dem Richtplan Fussverkehr (${a.fussnetz === 'basis' ? 'auf dem Basisnetz' : 'nicht auf dem Basisnetz'}). «Publikumsintensiv» steht nicht in den Daten und ist von Hand zu wählen.`
                : a.fussnetzQuelle === 'geoportal' && city === 'basel'
                  ? `Aus dem Teilrichtplan Fuss- und Wanderwege (${a.fussnetz === 'bs_kanton' ? 'kantonales Netz' : a.fussnetz === 'bs_stadt' ? 'kommunales Netz' : 'nicht im Fusswegnetz'}).`
                : city === 'zurich'
                  ? 'Lichte Breite nach dem Leitfaden Fussverkehr; dazu kommen Umfeldzuschläge (z. B. +0,50 m neben Tempo 50 ohne Velostreifen, +1,50 m bei ÖV-Haltestellen).'
                : city === 'bern' ? 'Vorgabe der Trottoirbreite nach dem Masterplan Fussverkehr der Stadt Bern, je nach Netz; aus dem Richtplan Fussverkehr vorbelegt, wo er den Abschnitt kennt.'
                : 'Vorgabe der Trottoirbreite nach dem Fusswegnetz der Stadt.'} />} />
            <select value={a.fussnetz && FUSSNETZ[a.fussnetz]?.stadt === city ? a.fussnetz : ''} style={selectStyle}
                    onChange={e => onChange({ ...a, fussnetz: (e.target.value || undefined) as FussNetz | undefined, fussnetzQuelle: undefined })}>
              <option value="">— nicht gewählt —</option>
              {fussnetzOptionen(city).map(k => (
                <option key={k} value={k}>{FUSSNETZ[k].label} (≥ {numDE(FUSSNETZ[k].min, 2)} m)</option>
              ))}
            </select>
          </label>
          ) : city === 'luzern' ? (
            <span style={{ flex: '1 1 200px', fontSize: 12, color: 'var(--text-muted-strong)', alignSelf: 'flex-end' }}>
              Trottoir nach den Standards des Kantons Luzern: 2,50 m mit Velostreifen oder unter Tempo 50, sonst 3,00 m;
              mindestens 2,00 m (Stadt Luzern).
            </span>
          ) : null}
          {onFahrbahnbreite && (
            <button type="button" onClick={onFahrbahnbreite} disabled={fbLaden}
                    title="Aus der amtlichen Vermessung: Median der Querschnitte alle 1 m senkrecht zum AV-Bord (ohne Einmündungen); ohne Bord quer zur OSM-Achse alle 5 m (aus OSM geschätzt)"
                    style={{ ...kleinKnopfStyle, padding: '8px 10px', alignSelf: 'flex-end', cursor: fbLaden ? 'default' : 'pointer' }}>
              {fbLaden ? 'Ermittle …' : 'aus AV ermitteln'}
            </button>
          )}
        </div>
        {/* Werkzeugleiste in drei Gruppen (seit 22.10.2026; vorher sieben gleichwertige Knöpfe, die auf dem Handy aus dem
            Panel liefen): Messen (ein Menü), Ansicht (AV, Street View, Bericht), Zurücksetzen (Menü rechts) */}
        <div style={{ display: 'flex', gap: '8px 16px', alignItems: 'center', flexWrap: 'wrap', margin: '2px 0 10px' }}>
          {(onQuerschnitt || onTeileMessen) && (
            <Menu klasse="voll" label="📏 Messen" titel="Breiten am Luftbild messen: ganzer Querschnitt oder Element für Element">
              {onQuerschnitt && (
                <button type="button" onClick={e => { menuZu(e); onQuerschnitt() }}>
                  📐 Querschnitt am Luftbild
                  <small>Quer über die Strasse an jeder Grenze klicken; jedes Stück wird ein Element (in die Planung; «heute» gilt für das Segment am ersten Punkt)</small>
                </button>
              )}
              {onTeileMessen && (
                <button type="button" onClick={e => {
                  menuZu(e)
                  if (segPlanModus) onTeileMessen({ ziel: 'plan' }, zielSeg!.z.c.id)
                  else onTeileMessen({ ziel: 'plan' })
                }}>
                  📏 Element für Element
                  <small>{segPlanModus ? `Jede Messung als neues Element in die Planung von Segment ${nrZiel} oder auf ein bestehendes übertragen`
                    : 'Jede Messung als neues Element in die Planung anfügen oder auf ein bestehendes übertragen (heute: im Reiter «Bestand»)'}</small>
                </button>
              )}
            </Menu>
          )}
          <span role="group" aria-label="Ansicht" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {av && (
              <button type="button" onClick={av.gezeigt ? av.ausblenden : av.zeigen} disabled={av.laden} aria-pressed={av.gezeigt}
                      title="Amtliche Vermessung (Strasse, Trottoir, Inseln, Gebäude) und Parkfelder über dem Luftbild"
                      style={{ ...kleinKnopfStyle, cursor: av.laden ? 'default' : 'pointer',
                               ...(av.gezeigt ? { background: 'var(--bg)', borderColor: 'var(--text-muted)' } : {}) }}>
                {av.laden ? 'Lade AV …' : av.gezeigt ? 'AV ausblenden' : 'AV zeigen'}
              </button>
            )}
            {ort && <StreetViewLink ort={ort} />}
            {onBericht && (
              <button type="button" onClick={onBericht} style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}
                      title="Druckansicht mit Luftbild, Skizzen, Prüfung, Bewertung und Quellen; als PDF speichern über den Druckdialog">
                Bericht / PDF
              </button>
            )}
          </span>
          <span style={{ flex: 1 }} />
          <Menu klasse="rechts" label="Zurücksetzen">
            <button type="button" onClick={e => {
              // seit E6 auch ohne Wahl je Segment (segmentPlanung): die Planung beginnt neu; seit 14.11.2026 mit dem Musterquerschnitt
              menuZu(e); const start: Aufteilung = { ...musterStart(section, segmente ?? [], city, breiten), herkunft: 'start' }   // seit 14.11.2026 wieder «keine Planung»
              if (onPlanungPatch) onPlanungPatch({ aufteilung: start, segmentPlanung: undefined }); else onChange(start)
              setPlanHinweis('')
            }}>
              Auf heute zurücksetzen
              <small>Eigene Änderungen verwerfen und wieder vom Querschnitt von heute ausgehen{segmente && segmente.length > 1 ? ` (Muster: Segment ${musterNr})` : ''}</small>
            </button>
            <button type="button" onClick={e => { menuZu(e); onChange(undefined) }}>
              Planung verwerfen
              <small>Die Planung dieses Abschnitts löschen{segmente?.length ? ', auch die Wahl je Segment' : ''}</small>
            </button>
          </Menu>
        </div>
        <VorschlagKasten section={section} a={a} onChange={uebernehmen} city={city} segmente={segEin ?? undefined} segmentNummern={segmentNummern} />
        {/* Zustand der Planung und «Eigene Planung erstellen» (seit 14.11.2026, Plan Ablauf Bestand/Planung K4, Entscheide 5 und 7): immer
            verfügbar, auch ohne Vorschlag; startet mit dem Querschnitt von heute (Muster) als Planung von Hand */}
        <div className={`vrc-plan-zustand ${planZustand}`} role="status"
             style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', margin: '0 0 10px', padding: '6px 10px', borderRadius: 8, fontSize: 12,
                      background: planZustand === 'hand' ? '#eff6ff' : '#f8fafc', border: `1px solid ${planZustand === 'hand' ? '#93c5fd' : 'var(--border-subtle)'}` }}>
          <span style={{ flex: '1 1 260px' }}>
            <strong>{planZustand === 'hand' ? (segmente?.length ? KONZEPT_HAND : 'Planung von Hand') : planZustand === 'vorschlag' ? 'Vorschlag übernommen' : 'Noch keine Planung'}:</strong>{' '}
            {planZustand === 'hand'
              ? (segmente?.length ? 'jedes Segment bekommt genau diese Elemente und Breiten, auch die Fahrspuren; je Segment steht Rest bzw. Fehlmass gegenüber seiner Fahrbahn.'
                : 'die Elemente gelten so, wie sie in der Liste stehen.')
              : planZustand === 'vorschlag'
                ? `${segmente?.length ? 'passt sich je Segment an (Konzept, Abweichung). ' : ''}Jede Änderung der Liste macht daraus eine Planung von Hand.`
                : 'die Liste ist eine Kopie von heute. Einen Vorschlag übernehmen oder eine eigene Planung erstellen.'}
          </span>
          {eigenePlanungKnopf(planZustand === 'start' ? '' : '; die bisherige Planung und die Wahl je Segment werden ersetzt')}
        </div>
        {a.tempo != null && (
          <div className="vrc-anleitung" style={{ marginBottom: 8, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ flex: 1 }}>Mit der Planung gilt Tempo {a.tempo} statt {Number.isFinite(section.speed) ? section.speed : '–'} km/h
              (aus dem Vorschlag); Note und Prüfung rechnen damit.</span>
            <button type="button" onClick={() => onChange({ ...a, tempo: undefined })} style={kleinKnopfStyle}>Tempo wie heute</button>
          </div>
        )}
        {/* AV auf der Karte: Legende, solange sie zu sehen ist (der Knopf steht in der Werkzeugleiste) */}
        {av?.gezeigt && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8, fontSize: 12 }}>
            <span style={{ color: 'var(--text-muted)' }}>AV auf der Karte:</span>
            {[...AV_LEGENDE.map(([art, text]) => [AV_FARBEN[art], text]),
                            ...(av.park ? [[PARK_FARBE, 'Parkfeld'], [PARKVERBOT_FARBE, 'Parkverbotsfeld'], [ZWEIRAD_FARBE, 'Velo-/Motorradfeld']] : [])].map(([farbe, text]) => (
              <span key={text} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--text-muted-strong)' }}>
                <span style={{ width: 12, height: 12, borderRadius: 2, background: farbe, border: '1px solid rgba(0,0,0,0.25)' }} />
                {text}
              </span>
            ))}
          </div>
        )}
        {/* nach einer Änderung des Bestands die Skizzen je Segment zur Kontrolle (die geänderten markiert) */}
        {geaendert.length > 0 && segSkizzen()}
        {/* Skizze: heute und Planung untereinander, im selben Massstab; Umschalter (seit 22.10.2026), solange die Planung
            unverändert ist nur «Heute» */}
        <div style={{ background: '#fff', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '6px 10px', marginBottom: 10 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: 'var(--text-muted-strong)' }}>
            <span>Skizze:</span>
            <span role="group" aria-label="Skizze" style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
              {([['heute', 'Heute'], ['plan', planName], ['beide', 'Beide']] as const).map(([w, label]) => (
                <button key={w} type="button" aria-pressed={skizze === w} onClick={() => setSkizzeWahl(w)}
                        style={{ border: 'none', borderRadius: 0, padding: '4px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                 background: skizze === w ? 'var(--accent)' : '#fff', color: skizze === w ? '#fff' : 'var(--text)' }}>
                  {label}
                </button>
              ))}
            </span>
            {segPlanModus ? null : unveraendert && planZustand === 'hand' ? <span>Konzept von Hand, gleich wie heute (keine Änderungen).</span>
              : unveraendert ? <span>Die Planung ist noch wie heute.</span> : null}
            {imBestandKnopf}
          </div>
          {(() => {
            // Tempo, DTV und Routentyp in der Zeichnung (seit 24.10.2026); die Planung mit ihrem Tempo, falls der Vorschlag Tempo 30 setzt
            const route = section.routentyp ? (CITIES[city].routenOptions?.find(o => o.value === section.routentyp)?.label ?? section.routentyp) : ''
            const kw = (tempo: number) => kennwerteText({ tempo, dtv: section.dtv, dtvAngenommen: dtvAssumed(section, city), route })
            // seit 14.11.2026 mit der verfügbaren Fahrbahn des gezeigten Querschnitts von heute (Musterquerschnitt bzw. Segment)
            const fbH = heuteRest(ausgangL), rtH = restText(fbH, restToleranz((zielSeg ?? muster)?.heute.quelle ?? 'av'))
            const fbTitel = Number.isFinite(fbH.verfuegbar) ? ` · verfügbar ${numDE(fbH.verfuegbar, 2)} m${rtH ? ` · ${rtH}` : ''}` : ''
            const heuteTitel = (segPlanModus ? `Heute · Segment ${nrZiel}` : muster && segmente!.length > 1 ? `Heute · Muster: Segment ${musterNr}` : 'Heute') + fbTitel
            return (<>
              {skizze !== 'plan' && <QuerschnittSkizze titel={heuteTitel} teile={ausgangL.teile} einbahn={secL.richtung === 'eine'} massstabCm={massstab} richtungen={{ a: rA, b: rB }}
                                                       kennwerte={kw(section.speed)} />}
              {skizze !== 'heute' && <QuerschnittSkizze titel={segPlanModus ? `Planung · Segment ${nrZiel} (von Hand)` : planZustand === 'hand' && segmente?.length ? `${KONZEPT_HAND} (Abschnitt)` : planName} teile={aL.teile}
                                                        einbahn={secL.richtung === 'eine'} massstabCm={massstab} richtungen={{ a: rA, b: rB }}
                                                        kennwerte={kw(tempoL ?? section.speed)} />}
            </>)
          })()}
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
            Von links nach rechts in Fahrtrichtung der Seite A gesehen (links der Rand der Seite B).{' '}
            {segPlanModus ? (
              <>Beide Skizzen zeigen Segment {nrZiel} (way {zielSeg!.z.c.wayId}, {numDE(zielSeg!.z.c.len, 0)} m): heute und seine Planung von Hand. </>
            ) : muster ? (
              // seit 14.11.2026: «Heute» ist der Musterquerschnitt (Entscheid 9)
              <>«Heute» ist {segmente!.length > 1 ? `der Musterquerschnitt des Abschnitts: Segment ${musterNr} (way ${muster.z.c.wayId}, ${numDE(muster.z.c.len, 0)} m, das längste); je Segment gilt sein eigener (Kasten «Planung je Segment»)`
                : `der Querschnitt von heute von Segment ${musterNr || '1'}`}, {muster.heute.quelle === 'hand' ? 'von Hand' : 'aus den Eingaben und der AV'}; bearbeitet wird er im Reiter «Bestand». </>
            ) : section.gesamtbreite != null ? (
              <>Ganzer Querschnitt am Luftbild gemessen: {numDE(section.gesamtbreite, 2)} m.{' '}
                {onGesamtbreiteVerwerfen && (
                  <button type="button" onClick={onGesamtbreiteVerwerfen}
                          style={{ border: 'none', background: 'none', padding: 0, color: 'var(--accent)', cursor: 'pointer', fontSize: 'inherit', textDecoration: 'underline' }}>
                    Verwerfen
                  </button>
                )}{' '}</>
            ) : <>«Heute» ist die Ausgangslage aus den Eingaben des Abschnitts{section.trottoir ? ' und den Trottoirs aus der AV' : ''}. </>}
            Illustrationen (Personen, Velos, Fahrzeuge vom Auto bis zum Tram, auch schräg und seitlich parkierte Autos, Ausstattung,
            Pfeilmarkierungen): <a href="https://streetmix.net" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>Streetmix</a>,{' '}
            <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.de" target="_blank" rel="noopener noreferrer"
               style={{ color: 'inherit' }}>CC BY-SA 4.0</a>. Boden, Masse und Markierungsstriche sind eigene Zeichnung.
          </div>
        </div>

        {/* Umschalter der Liste (seit E8): «Konzept (Abschnitt) | Segment 1.3 (von Hand)», nur mit Segmenten mit Planung von Hand */}
        <div id={`plan-liste-${section.id}`} style={{ scrollMarginTop: 64 }} />
        {handSegmente.length > 0 && listeUmschalter()}
        {/* Haltestelle einfügen: Querschnitt nach dem Masterplan auf einer Seite, danach frei änderbar */}
        {hsVorlagen.length > 0 && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, margin: '2px 0 8px',
                        color: 'var(--text-muted-strong)' }}
               title="Setzt auf der Seite die Elemente der Haltestelle nach dem Masterplan (Trottoir, Velofläche, Abstand, Wartebereich); Fahrspuren und Tram bleiben">
            Haltestelle einfügen:
            <select value={hsSeite} onChange={e => setHsSeite(e.target.value as 'A' | 'B')} aria-label="Seite der Haltestelle"
                    style={{ ...selectStyle, flex: '0 0 auto' }}>
              <option value="A">Seite A{rA ? ` (${rA})` : ''}</option>
              {!einbahn && <option value="B">Seite B{rB ? ` (${rB})` : ''}</option>}
            </select>
            <select value={hsWahl} onChange={e => setHsWahl(e.target.value as Haltestellentyp)} aria-label="Haltestellentyp"
                    style={{ ...selectStyle, flex: '0 1 260px', minWidth: 0 }}>
              {hsVorlagen.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
            <button type="button" style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}
                    onClick={() => {
                      const neu = haltestelleEinfuegen(aL, einbahn ? 'A' : hsSeite, hsWahl, rt, city)
                      if (segPlanModus) segmentPlanSetzen(zielSeg!.z.c.id, neu, `Segment ${nrZiel} rückgängig`); else onChange({ ...neu, herkunft: 'hand' })
                      setPlanHinweis('')
                    }}>
              Einfügen
            </button>
            {aL.haltestellentyp && (Object.entries(aL.haltestellentyp) as ['A' | 'B', Haltestellentyp][]).map(([s, t]) => (
              <span key={s}>· Seite {s}: {t}</span>
            ))}
          </div>
        )}
        {/* Elemente der Planung (ElementListe.tsx, seit 14.11.2026 eigene Komponente, dieselbe wie im Reiter «Bestand») */}
        <ElementListe teile={L} onTeile={setTeile} sec={secL} aufteilung={aL} umfeld={umfeld} rt={rt} breiten={breiten} einbahn={einbahn} rA={rA} rB={rB}
                      fbZiel={aL.fahrbahn} hinweis={planHinweis} onHinweis={setPlanHinweis} ziel={segPlanModus ? `segment:${zielSeg!.z.c.id}` : 'konzept'}
                      onMessen={onTeileMessen ? i => onTeileMessen({ ziel: 'plan', nr: i }, segPlanModus ? zielSeg!.z.c.id : undefined) : undefined} />

        {/* Bilanz über den ganzen Querschnitt (bilanz, bilanzText) */}
        <div style={{ marginTop: 12, padding: '8px 12px', borderRadius: 8, fontSize: 14,
                      ...(bt.fehlmass
                        ? { background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' }
                        : { background: '#fff', border: '1px solid var(--border-subtle)', color: 'var(--text)' }) }}>
          {segPlanModus && <>Segment {nrZiel}: </>}{bt.kopf} · <strong>{bt.ergebnis}</strong>
          {bt.zusatz.length > 0 && <span style={{ fontSize: 12 }}> · {bt.zusatz.join(' · ')}</span>}
        </div>

        {/* Kernfahrbahn: Bedingungen des Masterplans (Q 5) */}
        {kern.length > 0 && (
          <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, fontSize: 12,
                        ...(kern.some(k => k.streng)
                          ? { background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b' }
                          : { background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e' }) }}>
            <strong>Kernfahrbahn:</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {kern.map(k => <li key={k.text}>{k.text}</li>)}
            </ul>
          </div>
        )}

        {/* Note mit der Aufteilung neben der von heute */}
        <div style={{ marginTop: 12, display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center', fontSize: 14 }}>
          <span>Heute <NoteMarke note={heute.note} /></span>
          <span>{segmente?.length ? 'Mit dem Konzept' : 'Mit dieser Aufteilung'} <NoteMarke note={plan.note} /></span>
        </div>
        {/* Planung je Segment (seit E6): die Note bleibt die des Konzepts; Abweichungen werden nur ausgewiesen (Entscheid 12.11.2026).
            Seit 13.11.2026 (Z4) sind die Nummern Knöpfe zum Kasten darunter */}
        {plaene && (() => {
          const mitKasten = !!segEin
          const abw = segKnoepfe(p => p.status === 'abweichung', mitKasten), erzw = segKnoepfe(p => !!p.erzwungen, mitKasten)
          const off = segKnoepfe(p => p.status === 'offen', mitKasten), hand = segKnoepfe(p => p.status === 'hand', mitKasten)
          // Planung von Hand (seit 14.11.2026, K4): Segmente, denen Fahrbahn fehlt (Fehlmass statt Abweichung)
          const fehl = segKnoepfe(p => (p.status === 'konzeptHand' || p.status === 'hand') && planFehlmass(p), mitKasten)
          const teile = [abw && <>Abweichungen: {abw}</>, erzw && <>Konzept erzwungen (ohne Platz): {erzw}</>, hand && <>von Hand: {hand}</>,
            fehl && <>Fehlmass: {fehl}</>, off && <>offen: {off}</>].filter(Boolean)
          return (
            <div style={{ marginTop: 4, fontSize: 12, color: abw || erzw || off || fehl ? '#92400e' : '#166534', fontWeight: 600 }}>
              {teile.length
                ? teile.map((t, i) => <span key={i}>{i > 0 && ' · '}{t}</span>)
                : plaene.some(p => p.status === 'konzeptHand')
                  ? (plaene.length === 1 ? 'Das Konzept von Hand gilt wörtlich im Segment.' : `Das Konzept von Hand gilt wörtlich in allen ${plaene.length} Segmenten.`)
                : plaene.length === 1 ? 'Das Konzept gilt im Segment.' : `Das Konzept gilt in allen ${plaene.length} Segmenten.`}
              {mitKasten && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> Einzelheiten im Kasten darunter.</span>}
            </div>
          )
        })()}
        {/* Kasten «Planung je Segment» (seit 12.11.2026, Etappe E6): nur mit Segmenten und nach «Heute stimmt»; seit 13.11.2026 (Z4)
            direkt unter dem Ergebnis des Konzepts, vor den Seitenzeilen; die Erläuterung steht am Ende */}
        {segEin && (
          <div style={{ marginTop: 12 }}>
            <SegmentPlanKasten section={section} segmente={segEin} plaene={plaene} nummern={segmentNummern} city={city} massstabCm={massstab}
                               wayIds={new Map((segmente ?? []).map(x => [x.z.c.id, x.z.c.wayId] as [number, number]))}
                               onHoverSegment={onHoverSegment} onPlanungPatch={onPlanungPatch} rA={rA} rB={rB} aufklappen={spAuf}
                               onHandAnpassen={onPlanungPatch ? handAnpassen : undefined}
                               onAutomatisch={onPlanungPatch ? candId => segmentPlanSetzen(candId, undefined, `Segment ${segNr(candId) || candId} rückgängig`) : undefined}
                               bearbeitet={segPlanModus ? zielSeg!.z.c.id : null} />
          </div>
        )}
        <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted-strong)' }}>
          {plan.seiten.map(se => (
            <div key={se.seite}>
              {plan.seiten.length > 1 || section.richtung === 'eine' ? seiteName(se.seite) : 'Beide Seiten'}: {formText(se.felder)}
              {plan.seiten.length > 1 && se.bewertung && <> → <Beurteilung note={se.bewertung.note} /></>}
            </div>
          ))}
          {plan.note == null && planFehlt.length > 0 && <div>Für die Note fehlt: {aufzaehlen(planFehlt)}.</div>}
          {Number.isFinite(b.rest) && b.rest < -0.005 &&
            <div style={{ color: '#991b1b' }}>Die Elemente haben im verfügbaren Querschnitt keinen Platz; die Note setzt voraus, dass sie passen.</div>}
        </div>
        {/* Erläuterung: ein Satz sichtbar, der Rest in einer Klappe (aus der fgsCheck-Sitzung
            weitergeleitet); im Bericht steht alles offen unter «Annahmen und Hinweise» und «Quellen». Seit 13.11.2026 (Z4) am Ende des Reiters. */}
        <div style={{ marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
          {city === 'bern'
            ? 'Geprüft werden die Breiten nach den Masterplänen Velo- und Fussverkehr der Stadt Bern, dem Lichtraum nach SN 640 201 und einzelnen eigenen Festlegungen; die Note rechnet wie oben.'
            : `Geprüft werden die Breiten nach den ${STANDARD_QUELLE[city]} und dem Lichtraum nach SN 640 201; was dort fehlt, nach dem Berner Masterplan (gekennzeichnet). Die Note rechnet wie oben.`}
          <details className="vrc-klappe" style={{ marginTop: 4 }}>
            <summary style={{ fontWeight: 600, color: 'var(--text-muted-strong)' }}>Was geprüft wird, Annahmen und Quellen</summary>
            <div style={{ marginTop: 4 }}>
            Trottoirs werden gegen das Fussverkehrsnetz geprüft. Die Bilanz zählt den ganzen Querschnitt, sobald die Breite ausserhalb der Fahrbahn von heute bekannt ist; der Bordstein darf dabei wandern. Eine Kernfahrbahn ändert die
            Note nicht; bewertet werden die Velostreifen an ihren Rändern. Nicht geprüft: Mittelinseln,
            Abbiegespuren; von der Haltestelle nur die Breite (Wartehäuschen und Warteraum). DTV, Tempo,
            Routentyp und die Bewertung der Haltestelle gelten wie oben eingegeben.
            {!section.routentyp && ' Ohne Routentyp gelten einheitlich die Werte der Velohauptroute (Annahme).'}
            {' '}Richtwerte und Vorgaben: {STANDARD_QUELLE[city]}
            {city !== 'bern' && '; was diese nicht regeln, nach dem Masterplan Veloinfrastruktur Stadt Bern (in der Prüfung als «Ersatz Bern» gekennzeichnet)'};
            Trottoirs: {FUSS_QUELLE[city]}; Lichtraum von Lastwagen und Bus nach SN 640 201, Tram 2,80 m
            (1,40 m ab Gleisachse, Masterplan Bern).
            {city !== 'bern' && ' Die Fahrbahn ohne Mittellinie wird nach den Mindestbreiten der Stadt geprüft.'} Jede Fahrspur ist ab 3,00 m gültig. Ein Velostreifen direkt neben einer
            Trennung mit Pfosten gilt als geschützter Velostreifen; Veloabstellplatz und Parklet zählen nicht als Parkierung.
            {av?.gezeigt && ` Karte: ${avQuelle(cfgFuer(section).avKanton ?? 'Schweiz')}${av.park && cfgFuer(section).parkierung ? `; Parkfelder: ${PARK_QUELLE[cfgFuer(section).parkierung!]}` : ''}.`}
            </div>
          </details>
        </div>
      </div>
    </div>
  )
}
