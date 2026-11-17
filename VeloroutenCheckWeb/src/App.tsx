import { DatenabrufHinweis } from './DatenabrufHinweis'
import { ladeMeldungen, feldFehlerText as fehlerText } from './ladeMeldungen'
import { KartenHinweise } from './KartenHinweise'
import { QuellenHerkunft } from './QuellenHerkunft'
import { abschnittAendern } from './abschnittAendern'
import { avBreiteErmitteln, avBreiteUebernehmen, avNachladenUebernehmen } from './avNachladen'
import { FeldQuellen } from './FeldQuellen'
import { ladeVelozaehlungen } from './velozaehlung'
import { fallText, fallLesen, abschnitteAktualisieren, type Fall } from './fallDatei'
import { fallGemerkt, fallMerken, fallSichern, fallVergessen, FALL_DEFEKT_SCHLUESSEL, hatEingaben } from './fallMerken'
import { bundesquellen } from './bundesquellen'
import { E5Abschnitt, DatenFeldVorschlaege } from './E5Abschnitt'
import { orteFuer, standardText, type Suchgebiet } from './gebiet'
import { enrichE5, e5BelegQuelle } from './e5'
import { ladeE6Kontext } from './e6'
import { Datenstaende } from './Datenstaende'
import { AndereRechner } from './AndereRechner'
import { uebergabeText, uebergabeUebernehmen, type Ort as UebergabeOrt } from './verknuepfung'
import { datenlaufNeu, datenStaende, datenGeneration, datenlaufUebernehmen } from './datenstand'
import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  haltestellenTypen, haltestellenMitBreite, PARKEN_RELEVANT,
  brauchtBreite, brauchtDtvTempo, erfuellungsgrad, gueltigeBreite, FEELSAFE, SCORE_PRO_NOTE, BREITE_SATZ, PARKEN_ABZUG, HALTESTELLE_ABZUG, TRAM_DECKEL,
  FUSSWEG_BASIS, HALTESTELLENBEREICH_MAX_M, HALTESTELLENBEREICH_NICHT_ERFUELLT,
  GEGENVERKEHR_FORMEN, GEGENVERKEHR_DEFAULT,
  type IstFuehrungsform, type Routentyp, type ParkenRechts,
  type OevAngebot, type Haltestellentyp, type NotenErgebnis,
  type Stadt, type Strassentyp, type VergleichsNote,
} from './fuehrungsform'
import { formAnzeige } from './fuehrungsform'
import { BASEL_DTV_ANNAHME, BASEL_QUELLE, BASEL_TAB4_FUNDSTELLE, BASEL_TAB5_FUNDSTELLE, type TempoRegime } from './baselStandard'
import { VeloMap, ISTCOLOR, BREIT_MQ, AV_FARBEN, type Cand, type SectionMarker, type Stop, type MessAnzeige, type FgsBearbeitungAnzeige } from './VeloMap'
import { zuLv95, zuWgs, type P } from './lv95'
import { ladeSteigung, achseInRichtungA } from './steigung'
import { alsKartenDaten, avEbenenObjekt, ebenenMischen, haltestellenObjekte, IM_AUSSCHNITT, imUmkreis, obsObjekte, osmTempoObjekte, steigungObjekte, NACHLADEN, type EbeneId, type EbenenDaten, type EbenenObjekt } from './ebenen'
import { ladeAvFuer, avQuelle } from './av'
import { avAusschnittLader, type AvBox } from './kartenbaustein/avAusschnitt'
import { messWerkzeugFuer, type MessZiel } from './kartenbaustein/messwerkzeug'
import { avKartenStil, avKlasse } from './e5/daten/anbieter/gemeinsam/avKarte'
import { BLOCKMODELLE_RAND_M, blockText, ladeBlockmodelle } from './blockmodelle'
import Strassensuche from './Strassensuche'
import { AufteilungPlanen } from './Planung'
import { fahrbahnbreiteAv, messungAbschnitt, trottoirbreitenAv } from './messquerschnitt'
import { parkFelderAmBord, parkMassText, parkRegelStadt } from './parkAmBord'
import { bordkanten, fangeAnKante, messeAbKante, messeFlaeche, abstand, aufZentimeter, haltestelleninsel, haltestellenperron, wartehalleLage, zweiradJeSeite, wegAufTrottoir, type Haltestelleninsel, type Mittelinsel, mittelstreifen, parkierungAufTrottoir, parkierungTiefe, parkierungVersetzt, FANG_M, type Kante } from './breitenmessung'
import type { AvFlaeche } from './av'
import { luftbildLaden, profilLesen, markierungenFinden, markierungenAbschnitt, segmentMitten, ohneRinne, LAENGS_M, LUFTBILD_NAME, type LuftbildQuelle } from './markierungen'
import { artVorschlag, aufnahmeTeile, avArtAn, fangeLage, grenzenAufLinie, querLinie, GANZ, type QsArt, FANG_MAX_M as QS_FANG_MAX_M, FANG_PX as QS_FANG_PX } from './querschnittAufnahme'
import {
  candsToSections, defaultSection, dtvAssumed, gegenVon, ordneSegmente, seiteA, seiteB, tauscheSeiten, trenngrundVon, zeileImAbschnitt, type SegmentHand,
  luftbildHinweis, luftbildUebernehmen, setzeGemesseneBreite, velostrasseGleich, velostrasseBreiteAusFahrbahn,
  type Quelle, type Section, type Seite, type SeitenQuelle,
} from './strecke'
import { bewerteAbschnitt, aufzaehlen, type AbschnittErgebnis } from './bewertung'
import { datenquellenFuer, quellenFuer, type QuellenOrt, type QuellenGruppe } from './quellen'
import Bericht from './Bericht'
import { ladeFussnetz, ladeFussnetzBasel, fussnetzLinien, FUSSNETZ_BASEL, FUSSNETZ_GEOPORTAL } from './fussnetz'
import {
  inselImQuerschnitt, VELOSTREIFEN_UEBLICH, bewerteAufteilung, hatHaltestelle, haltestelleninselUebernehmen, fussnetzOptionen, mitTrottoirs, standardBreite, startAufteilung,
  TEIL_LABEL,
  istSchutzinsel, herkunftVon, type Aufteilung, type Teil, type TeilArt,
} from './aufteilung'
import { distPointToLineM, himmelsrichtung, peilung } from './geo'
import { mitParallelen } from './parallelwege'
import { SegmentTabelle, type SegmentGrenze, type SegmentZeile } from './SegmentTabelle'
import { abschnitteNeuBilden } from './neubildung'
import { segmentWerteAlle, inselMitHand, inselDesAbschnitts, type SegmentAv } from './segmentwerte'
import { planDatenVon, heuteJeSegment, heuteStandVon, musterStart, eigenePlanungPatch, planungNachBestand, segmentBerichtDaten, segmentQuerschnittAus, fahrbahnQuelleVon, segmentBereiche, segmentAnStation, haltSegmente, type PlanBestand, type SegmentHeute, type SegmentQuerschnitt } from './segmentplanung'
import { handSetzen, type TabellenKontext } from './querschnittHand'
import { BestandQuerschnitt } from './BestandQuerschnitt'
import { HaltMessungListe } from './HaltMessungListe'
import { achsenInRichtungA, haltMessungAus, haltMessungLage, haltPunktFangen, ohneKanteText, segmentAnMitte } from './haltestelleGemessen'
import { fgsFangLinien, fgsHandOhne, fgsHandSetzen, teilLaenge, type FgsKlick } from './fgsHand'
import { endeAmBordFangen, LAGE_VON_HAND, STREIFEN_BREITE_MAX_M, STREIFEN_BREITE_MIN_M, STREIFEN_BREITE_STANDARD_M, TEIL_HAND_MIN_M, teilTeilen,
  teileVerbinden, type TeilHand } from './kartenbaustein/streifenHand'
import { abzweigungenVon, planBordGemerkt, ENDE_ZUGABE_M } from './planBord'
import { abwicklung, flaechenAbwickeln, fahrbahnraender, type PlanFlaeche } from './bestand'
import { ladeBestandOsm, bestandAuswerten, bavKantenZuordnen, ladeKantenBav, QUERUNG_TEXT, type BestandOsm, type BestandRoh } from './bestandOsm'
import { Bestandsplan, PLAN_NAME, type Massstab, type PlanArt } from './Bestandsplan'
import BestandBericht from './BestandBericht'
import { aktualisiereKandidaten, ladeLichtsignale, ladeWartehallen, loadBboxCandidates, loadNearestCandidate, loadStreetCandidates, teileInListe, teilIdsReservieren, MIN_TEIL_M } from './osm'
import { buildCsv, numDE } from './csv'
import { quellenCacheLeeren as cityCacheLeeren, bboxOf, loadOevFromOsm, type Anreicherung } from './cityShared'
import * as bern from './bern'
import * as zurich from './zurich'
import * as basel from './basel'
import * as luzern from './luzern'
import { type OevInfo } from './bern'
import { quellenCacheLeeren as obsCacheLeeren, enrichObs, type ObsStats } from './obs'
import { quellenCacheLeeren as veloCacheLeeren, enrichVelostreifen, type VeloInfo } from './velostreifen'
import { quellenCacheLeeren as luftCacheLeeren, enrichLuftbild, luftbildEbene, LUFTBILD_SCHWELLE, LUFTBILD_ERKENNUNG_BILD, type LuftbildInfo } from './luftbild'
import { enrichParkierung, ladeParkflaechen, PARK_MAX_M, PARK_QUELLE, type Box as ParkBox, type ParkFlaeche, type ParkInfo } from './parkierung'
import { CITIES, SCHWEIZ, cfgFuer, type CityCfg, type CityId, type LoadOevResult } from './cityConfig'
import { ansichtAbleiten, ansichtLesen, ansichtMerken, type Ansicht } from './ansicht'
import { noteColor, Beurteilung, FieldLabel, NumberField, UeblicheMasse, selectStyle, fieldStyle, Klappe, seiteKastenStyle, seiteTitelStyle, kastenKopfStyle, kleinKnopfStyle, useMobil, Info, StreetViewLink, TeilOptionen, type Ort, type PlanAv } from './ui'

// Städte-Registry (CITIES, SCHWEIZ, cfgFuer) seit 12.11.2026 in cityConfig.ts, gemeinsame UI-Bausteine in ui.tsx (Etappe E0a).
// Hier bleibt nur der Neubeginn eines Datenlaufs: alle Quellen-Caches der Adapter leeren.
const quellenNeu = () => { const generation = datenlaufNeu({ uebernahmeAbwarten: true }); bern.quellenCacheLeeren(); zurich.quellenCacheLeeren(); basel.quellenCacheLeeren(); luzern.quellenCacheLeeren(); cityCacheLeeren(); obsCacheLeeren(); veloCacheLeeren(); luftCacheLeeren(); return generation }

// Link aus einem anderen Rechner (#rechner?…): Angaben lesen, in der Adresse bleibt nur der Anker. Es wird nur die Karte gezeigt,
// der gemerkte Fall bleibt unberührt
const UEBERGABE = typeof location === 'undefined' ? null : uebergabeUebernehmen('rechner')
/** Stadt in der Nähe eines Orts (rund 15 km um die Stadtmitte), sonst die Schweiz */
function gebietBei(o: UebergabeOrt): Suchgebiet {
  let best: Suchgebiet = 'schweiz', d = 0.135
  for (const k of Object.keys(CITIES) as CityId[]) {
    const [lat, lon] = CITIES[k].center as [number, number]
    const x = Math.hypot(o.lat - lat, (o.lon - lon) * 0.68)
    if (x < d) { d = x; best = k }
  }
  return best
}
const RING_MS = 20000   // so lange bleiben das gelbe Feld und der rote Kreis nach einem Link aus einem anderen Rechner
const START_GEBIET: Suchgebiet = UEBERGABE?.ort ? gebietBei(UEBERGABE.ort) : 'bern'

// Kurzlabel je Stadt für die kompakte Vergleichszeile (andere Standards) und die Stadtwahl auf Mobile.
const STADT_KURZ: Record<CityId, string> = { bern: 'BE', zurich: 'ZH', basel: 'BS', luzern: 'LU' }

// Quellenangabe der amtlichen Anreicherung für den Herkunfts-Chip (stadtabhängig).
const AttribContext = createContext('Geodaten Stadt Bern')
// Quellenangabe der amtlichen Vermessung für den Chip «gemessen» (stadtabhängig, leer ohne Messung).
const AvContext = createContext('')

const IST_OPTIONS: IstFuehrungsform[] = [
  'Mischverkehr', 'Radstreifen', 'Radspur', 'Radweg strassenbegleitend / Geschützter Radstreifen', 'Radweg abgesetzt',
  'Zweirichtungsradweg', 'Umweltspur', 'Velostrasse', 'Kombinierter Fuss-/Radweg', 'Fussweg Velo gestattet',
]
const ROUTE_OPTIONS: Routentyp[] = ['Velohauptroute', 'Veloroute']
const PARKEN_OPTIONS: { value: ParkenRechts; label: string }[] = [
  { value: 'egal', label: 'Noch nicht geprüft' },
  { value: 'nein', label: 'Nein' },
  { value: 'ja', label: 'Ja' },
]
const OEV_OPTIONS: { value: OevAngebot; label: string }[] = [
  { value: 'keine', label: 'keine Haltestelle' },
  { value: 'bus_ab15', label: 'Bus ≥ 15 Min' },
  { value: 'bus_5_15', label: 'Bus 5–15 Min' },
  { value: 'bus_unter5', label: 'Bus < 5 Min' },
  { value: 'tram', label: 'Tram' },
]
// Haltestellentyp-Auswahl je Stadt (Labels mit Stadt-Code). Die verfügbaren Typen liefert
// haltestellenTypen(stadt); '— noch offen —' (keine) wird vorangestellt.
const HALTESTELLEN_LABEL: Partial<Record<Haltestellentyp, string>> = {
  'Haltestelle mit Veloumfahrung': 'Haltestelle mit Veloumfahrung',
  'Kaphaltestelle mit Veloüberfahrt': 'Kaphaltestelle mit Veloüberfahrt',
  'Kaphaltestelle': 'Kaphaltestelle',
  'Haltestelle mit rückwärtigem Radweg': 'Haltestelle mit rückw. Radweg',
  'Inselhaltestelle': 'Inselhaltestelle',
  'Fahrbahnhaltestelle Bus': 'Fahrbahnhaltestelle Bus',
  'Busbucht': 'Busbucht',
  'Fahrbahnhaltestelle mit Veloumfahrung': 'Fahrbahnhaltestelle mit Veloumfahrung',
  'Fahrbahnhaltestelle mit Veloüberfahrt': 'Fahrbahnhaltestelle mit Veloüberfahrt',
  'Fahrbahnhaltestelle mit Veloführung auf Fahrbahn': 'Fahrbahnhaltestelle, Veloführung auf Fahrbahn',
  'Kap': 'Kap',
  'Velobypass': 'Velobypass',
  'Velo-Zeitinsel': 'Velo-Zeitinsel',
  'Fahrbahnhaltestelle': 'Fahrbahnhaltestelle',
  'Fahrbahnhaltestelle in der Umweltspur': 'Fahrbahnhaltestelle in der Umweltspur',
}
function haltestellenOptions(city: CityId): { value: Haltestellentyp; label: string }[] {
  return [
    { value: 'keine' as Haltestellentyp, label: '— noch offen —' },
    ...haltestellenTypen(city).map(t => ({ value: t, label: HALTESTELLEN_LABEL[t] ?? t })),
  ]
}

// Voraussetzungen für die Mischfläche Fuss/Velo (Q12) — reine Hinweis-Checkliste (kein Noteneinfluss)
const FUSSWEG_VORAUSSETZUNGEN = [
  'Erhöhtes Schutzbedürfnis Veloverkehr (z. B. Schulwege)',
  'Geringe Frequenz durch Fuss- und Veloverkehr',
  'Steigung oder zumindest kein Gefälle',
  'Etablierte, konfliktarme Situation',
  'Ausreichende Breite (i. d. R. ≥ 3,50 m)',
  'Fehlende Alternativen',
]

// Herkunfts-Chip am Feld: blau „amtlich" (Geodaten Stadt Bern), grau „OSM";
// bei „manuell"/leer kein Chip. Für leere Pflichtfelder ein rötlicher „Eingabe nötig"-Chip.
function QuelleChip({ q, fehlt }: { q?: Quelle; fehlt?: boolean }) {
  return <QuellenHerkunft q={q} fehlt={fehlt} amtlichTitle={useContext(AttribContext)} avTitle={useContext(AvContext)} />
}

// Werkzeugleiste auf der Karte (seit 22.10.2026 ein Rahmen für alle Messwerkzeuge: Breite einer Seite, Element für
// Element, Querschnitt): Titel mit ✕ (auch Esc), Inhalt, Quellenzeile.
// ziel (seit 28.10.2026, Mobile-Ansicht): statt auf der Karte zuoberst im Panel (Portal), damit sie die Karte nicht verdeckt
// Fussgängerstreifen in Bearbeitung (seit 14.11.2026, Plan AV-Geometrie A5): Abschnitt, Kennung des FGS (fgsHand.fgsSchluessel), Titel,
// Teilstreifen und Breite wie gespeichert bzw. wie gerechnet, Linien zum Fangen (Bordmodell des Abschnitts, LV95)
/** Anzeige der Fanglinien auf der Karte höchstens so weit um den Streifen [m] (nur Anzeige) */
const FGS_LINIEN_M = 40
interface FgsBearb { secId: number; id: string; titel: string; teile: TeilHand[]; breite: number; linien: P[][] }

function Kartenleiste({ titel, breit, onSchliessen, quelle, ziel, children }: {
  titel: string; breit?: boolean; onSchliessen: () => void; quelle: string; ziel?: HTMLElement | null; children: React.ReactNode
}) {
  const box = (
    <div style={ziel ? { position: 'relative', marginBottom: 12, background: '#fff', borderRadius: 10, border: '1px solid var(--accent)',
                         padding: '10px 12px', fontSize: 14, color: 'var(--text)', lineHeight: 1.45 }
                     : { position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)', zIndex: 600,
                  width: `min(${breit ? 500 : 470}px, calc(100% - 110px))`, maxHeight: 'calc(100% - 30px)', overflowY: 'auto',
                  background: '#fff', borderRadius: 10, boxShadow: '0 4px 14px rgba(0,0,0,0.25)', padding: '10px 12px',
                  fontSize: 12, color: 'var(--text)', lineHeight: 1.45 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-strong)', flex: 1 }}>{titel}</span>
        <button type="button" onClick={onSchliessen} aria-label="Schliessen (Esc)" title="Schliessen (Esc)"
                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 15, color: 'var(--text-muted)', padding: '0 4px', minHeight: 0 }}>✕</button>
      </div>
      {children}
      <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted)' }}>Luftbild © swisstopo · {quelle}</div>
    </div>
  )
  return ziel ? createPortal(box, ziel) : box
}

// «1 Segment», «2 Segmente» («1 Segmente» im Knopf und in der Meldung)
const segmente = (n: number) => `${n} ${n === 1 ? 'Segment' : 'Segmente'}`

// ── Eingaben einer Fahrtrichtung (Seite A oder B, strecke.ts: Seite) ─────────
// Was je Fahrtrichtung verschieden sein kann: Führungsform samt Breite, Parkierung rechts,
// öV-Takt der Umweltspur, Haltestellentyp und -breite. Seite A und B nutzen dieselbe Maske.
function SeiteFelder({ felder, quelle, onChange, city, oevAngebot, onMessen, typAngenommen, onTypBestaetigt, quellen }: {
  quellen?: {ist:React.ReactNode;breite:React.ReactNode}
  typAngenommen?: boolean               // Haltestellentyp aus der AV vorbelegt (Haltestelleninsel, seit 21.10.2026)
  onTypBestaetigt?: () => void          // Vermerk «angenommen» entfernen (Typ gewählt)
  felder: Seite
  quelle: SeitenQuelle
  onChange: (patch: Partial<Seite>) => void
  city: CityId
  oevAngebot: OevAngebot                // gilt für den Abschnitt; Haltestellenfelder nur, wenn ≠ keine
  onMessen?: () => void                 // Breite am Luftbild messen (Städte mit avKanton)
}) {
  const { ist } = felder
  return (
    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
      <label style={fieldStyle}>
        <FieldLabel label="Vorhandene Führungsform (Ist)"
                    chip={quellen?.ist??<QuelleChip q={quelle.ist} fehlt={ist === ''} />} />
        <select value={GEGENVERKEHR_FORMEN.includes(ist as IstFuehrungsform) ? '__gegenverkehr__' : ist}
                onChange={e => onChange({ ist: e.target.value === '__gegenverkehr__'
                  ? GEGENVERKEHR_DEFAULT : e.target.value as IstFuehrungsform })}
                style={selectStyle}>
          <option value="">— wählen —</option>
          {/* Radspur (überbreiter Velostreifen) nur nach den Basler Standards (VRC-01); eine gespeicherte bleibt wählbar */}
          {IST_OPTIONS.filter(o => o !== 'Radspur' || city === 'basel' || ist === 'Radspur')
            .map(o => <option key={o} value={o}>{formAnzeige(o)}</option>)}
          <option value="__gegenverkehr__">Einbahn mit Velogegenverkehr</option>
        </select>
      </label>
      {/* Zweite Stufe: Sicherung der Gegenrichtung → bestimmt die Q7-Führungsform. */}
      {GEGENVERKEHR_FORMEN.includes(ist as IstFuehrungsform) && (
        <label style={fieldStyle}>
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>Sicherung der Gegenrichtung</span>
          <select value={ist} onChange={e => onChange({ ist: e.target.value as IstFuehrungsform })}
                  style={selectStyle}>
            <option value="Einbahn Velogegenverkehr ohne Markierung">Ohne Markierung</option>
            <option value="Einbahn Velogegenverkehr mit Markierung">Mit Markierung</option>
            <option value="Einbahn Velogegenverkehr mit baulicher Trennung">Mit baulicher Trennung (Radweg)</option>
          </select>
        </label>
      )}
      {/* Breite nur bei Formen mit Breiten-Vorgabe (optimal/minimal in IST) — gleiche Regel wie der Note-Guard. */}
      {ist !== '' && brauchtBreite(ist) && (
        <NumberField label="Breite der Führungsform" unit="m" value={felder.breite} step={0.1}
                     onChange={v => onChange({ breite: v })}
                     chip={quellen?.breite??<QuelleChip q={quelle.breite} fehlt={!gueltigeBreite(felder.breite)} />} />
      )}
      {/* Breite am Luftbild messen: ab Bordsteinkante bis zur Markierung (App.tsx, Messung). */}
      {ist !== '' && brauchtBreite(ist) && onMessen && (
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button type="button" onClick={onMessen} style={{ ...kleinKnopfStyle, padding: '8px 10px' }}
                  title="Auf dem Luftbild ab der Bordsteinkante bis zur Markierung messen">
            📏 Am Luftbild messen
          </button>
        </div>
      )}
      {/* Basel (VRC-01): Abweichung vom Standardmass nach Abschnitt 1.3 — reduziertes Standardmass nur mit Begründung */}
      {city === 'basel' && ist !== '' && brauchtBreite(ist) && (
        <div style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
            <input type="checkbox" checked={felder.abweichung !== undefined}
                   onChange={e => onChange({ abweichung: e.target.checked ? '' : undefined })} />
            Abweichung vom Standardmass (reduziertes Standardmass, Abschnitt 1.3 der Basler Standards)
          </label>
          {felder.abweichung !== undefined && (
            <textarea value={felder.abweichung} rows={2} maxLength={600}
                      placeholder="Begründung (ohne Begründung gilt weiterhin das Standardmass)"
                      onChange={e => onChange({ abweichung: e.target.value })}
                      style={{ ...selectStyle, width: '100%', resize: 'vertical', fontFamily: 'inherit' }} />
          )}
        </div>
      )}
      {city === 'basel' && ist === 'Radstreifen' && Number.isFinite(felder.breite) && felder.breite >= 2.2 && (
        <div style={{ flexBasis: '100%', fontSize: 12, color: 'var(--text-muted-strong)' }}>
          Mit {numDE(felder.breite, 2)} m möglicherweise eine Radspur (überbreiter Velostreifen, gelbe Linie, Abschnitt 5.1.2 der
          Basler Standards): Führungsform prüfen. Die App deutet einen Velostreifen nicht selbst um.
        </div>
      )}
      {(ist === 'Radstreifen' || ist === 'Radspur' || ist === 'Einbahn Velogegenverkehr mit Markierung') && (
        <div style={{ flexBasis: '100%', marginTop: -4 }}>
          <UeblicheMasse werte={VELOSTREIFEN_UEBLICH} wert={felder.breite} label="Übliche Breite des Velostreifens"
                         onWahl={v => onChange({ breite: v })} />
        </div>
      )}
      {/* Parkierung rechts (Dooring) bei Fahrbahn-Führungsformen (siehe PARKEN_RELEVANT) */}
      {PARKEN_RELEVANT.includes(ist as IstFuehrungsform) && (
        <label style={fieldStyle}>
          <FieldLabel label="Parkierung rechts (Dooring)" chip={<QuelleChip q={quelle.parkenRechts} />} />
          <select value={felder.parkenRechts}
                  onChange={e => onChange({ parkenRechts: e.target.value as ParkenRechts })}
                  style={selectStyle}>
            {PARKEN_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      )}
      {/* Sicherheitsstreifen ggü. Parkplätzen (SN 640 060) — nur wenn Parkierung rechts = Ja; hebt den Dooring-Abzug auf */}
      {PARKEN_RELEVANT.includes(ist as IstFuehrungsform) && felder.parkenRechts === 'ja' && (
        <label style={{ ...fieldStyle, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <input type="checkbox" checked={felder.parkenSicherheitsstreifen}
                 onChange={e => onChange({ parkenSicherheitsstreifen: e.target.checked })} />
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
            Sicherheitsstreifen gegenüber Parkplätzen (SN 640 060)
          </span>
        </label>
      )}
      {/* öV-Takt nur bei der Umweltspur (Bus+Velo) */}
      {ist === 'Umweltspur' && (
        <NumberField label="öV-Takt (Bus)" unit="Min" value={felder.oevTakt} step={0.5}
                     onChange={v => onChange({ oevTakt: v })}
                     chip={<QuelleChip q={quelle.oevTakt} />} />
      )}
      {/* Haltestellentyp je Seite. «keine Haltestelle auf dieser Seite»: das ÖV-Angebot des
          Abschnitts gilt hier nicht (bewertung.ts). */}
      {oevAngebot !== 'keine' && (
        <label style={fieldStyle}>
          <FieldLabel label="Vorhandener Haltestellentyp" chip={typAngenommen ? <QuelleChip q="angenommen" /> : undefined} />
          <select value={felder.ohneHaltestelle ? '__ohne__' : felder.haltestellentyp}
                  title={typAngenommen ? 'Aus der amtlichen Vermessung angenommen (Insel an der Haltestelle): bitte prüfen und wählen' : undefined}
                  onChange={e => { onTypBestaetigt?.(); onChange(e.target.value === '__ohne__'
                    ? { ohneHaltestelle: true, haltestellentyp: 'keine', haltestelleBreite: NaN }
                    : { ohneHaltestelle: false, haltestellentyp: e.target.value as Haltestellentyp }) }}
                  style={selectStyle}>
            {haltestellenOptions(city).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            <option value="__ohne__">keine Haltestelle auf dieser Seite</option>
          </select>
        </label>
      )}
      {/* Breite der Veloführung an der Haltestelle — nur bei Typen mit Breitenkriterium (stadtabhängig) */}
      {oevAngebot !== 'keine' && !felder.ohneHaltestelle && haltestellenMitBreite(city).includes(felder.haltestellentyp) && (
        <NumberField label="Breite Veloführung Haltestelle" unit="m" value={felder.haltestelleBreite}
                     step={0.1} onChange={v => onChange({ haltestelleBreite: v })}
                     chip={<QuelleChip q={undefined} fehlt={!gueltigeBreite(felder.haltestelleBreite)} />} />
      )}
    </div>
  )
}

// Sprung zur Herleitung im Referenzteil unten (seit 22.10.2026): den eingeklappten Teil öffnen, dann hinscrollen.
function zurHerleitung() {
  const ref = document.getElementById('referenz')
  if (ref instanceof HTMLDetailsElement) ref.open = true
  setTimeout(() => document.getElementById('herleitung-note')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
}

// ── Herleitung der Note einer Seite als Abzugsliste (seit 22.10.2026) ──
// Vorher stand hier «feel-safe-Defizit 41 Pkt. → Form-Note 3,1»: richtig, aber nur für Leute
// verständlich, die das Verfahren kennen. Jetzt steht jeder Schritt als Zeile mit seinem Abzug:
// Ausgangspunkt, Führungsform (6 − Form-Note), Breite, Parkierung, Haltestelle, dann die gerundete
// Note. Wie der Abzug für die Führungsform aus den Feel-Safe-Werten entsteht, erklärt der Abschnitt
// «Wie die Note entsteht» im Referenzteil (zurHerleitung).
// Aufbau wie bisher (seit 29.09.2026):
//   1. hinweis ERSETZT nur die Zeile zur Führungsform — nicht die ganze Herleitung.
//   2. Ist die Note FEST gesetzt (noteFix, Kap-Regel), wirken Breite/Parkierung/Haltestelle
//      nicht und werden nicht gezeigt.
//   3. Sonst stehen alle Abzüge, auch neben einem hinweis. Vorher verschwanden sie: Basel
//      «nicht konform» mit zu schmaler Breite zeigte eine Note unter 4, ohne dass der
//      Breitenabzug irgendwo stand.
function Herleitung({ bewertung, felder, routentyp, city, breitenQuelle }: {
  bewertung: NotenErgebnis
  felder: Seite
  routentyp: Routentyp | ''
  city: CityId
  breitenQuelle: string
}) {
  const { ist } = felder
  const bb = bewertung.basel?.breite
  const bezugLabel = bb ? (bb.reduziertAngewendet ? 'reduziertes Standardmass' : 'Standardmass') : routentyp === 'Veloroute' ? 'Minimal' : 'Optimal'
  if (bb) breitenQuelle = `${BASEL_QUELLE}, ${BASEL_TAB4_FUNDSTELLE}`
  const abzug = (x: number) => `− ${numDE(x, 1)}`
  const zeilen: { text: React.ReactNode; wert?: string; warn?: boolean }[] = []
  let formLink = false
  const vorgabeBreite = bewertung.sollbreite == null ? ''
    : bewertung.maxbreite != null
      ? `${numDE(bewertung.sollbreite, 2)}–${numDE(bewertung.maxbreite, 2)} m`
      : `${bezugLabel} ${numDE(bewertung.sollbreite, 2)} m`

  if (bewertung.kapTramNote1) {
    zeilen.push({ text: <>Kaphaltestelle an einer Tramhaltestelle: Die Schiene liegt im schmalen Abstand zur hohen
      Haltekante, ohne bauliche Trennung. Diese Regel gilt vor allen anderen.</>, wert: 'Note 1' })
  } else {
    // Ausgangspunkt und Führungsform
    if (bewertung.hinweis) {
      zeilen.push({ text: <>⚠ {bewertung.hinweis}</>, warn: true })
      if (!bewertung.noteFix) zeilen.push({ text: 'Ausgangspunkt nach dieser Regel', wert: numDE(bewertung.basisnote, 1) })
    } else if (ist === 'Umweltspur') {
      // Basisnote aus dem Ergebnis, nicht hartkodiert: die Decke ist stadtabhängig (Bern 5, übrige 4).
      // Die Takt-Schwelle wird bewusst nicht genannt — sie ist ebenfalls stadtabhängig, und liegt der
      // Takt darunter, steht oben der hinweis statt dieser Zeile.
      zeilen.push({
        text: Number.isFinite(felder.oevTakt)
          ? `Umweltspur: Ausgangspunkt nach dem Bustakt (alle ${felder.oevTakt} Min); Verkehrsmenge und Tempo zählen hier nicht`
          : 'Umweltspur ohne Angabe zum Bustakt, als zulässig angenommen; für die Prüfung «zu viele Busse» den Takt eintragen',
        wert: numDE(bewertung.basisnote, 1),
      })
    } else if (ist === 'Fussweg Velo gestattet') {
      zeilen.push({ text: 'Fussweg, Velo gestattet: Fläche mit dem Fussverkehr geteilt, darum höchstens «genügend»; Verkehrsmenge und Tempo zählen hier nicht',
                    wert: numDE(bewertung.basisnote, 1) })
    } else {
      zeilen.push({ text: 'Ausgangspunkt: Vorgabe ganz erfüllt', wert: '6,0' })
      formLink = !bewertung.erfuellt
      zeilen.push(bewertung.erfuellt
        ? { text: `Führungsform: ${formAnzeige(bewertung.ist)} entspricht der Vorgabe`, wert: abzug(0) }
        : { text: <>Führungsform: {formAnzeige(bewertung.ist)} statt {formAnzeige(bewertung.soll)}, fühlt sich weniger sicher an{' '}
            (<button type="button" className="vrc-link-knopf" onClick={zurHerleitung}>wie dieser Abzug entsteht</button>)</>,
            wert: abzug(6 - bewertung.basisnote) })
    }

    if (!bewertung.noteFix) {
      if (bewertung.warnung) zeilen.push({ text: <>⚠ {bewertung.warnung}</>, warn: true })
      // Breite
      if (bewertung.sollbreite == null) {
        zeilen.push({ text: `Breite: Für ${formAnzeige(ist)} gibt es keine Breitenvorgabe` })
      } else if (bewertung.breite == null) {
        zeilen.push({ text: `Breite nicht angegeben; Vorgabe ${vorgabeBreite} (Quelle: ${breitenQuelle})${!routentyp ? ' · Routentyp wählen' : ''}`, wert: '–' })
      } else if (bewertung.breitenStatus === 'offen') {
        zeilen.push({ text: `Breite ${numDE(bewertung.breite, 2)} m: Prüfung offen. ${bb?.offen ?? ''}; dann gälte das Standardmass 4,00 m (Quelle: ${breitenQuelle})`, wert: '–' })
      } else if (bewertung.breiteErfuellt) {
        zeilen.push({ text: `Breite ${numDE(bewertung.breite, 2)} m erfüllt die Vorgabe ${vorgabeBreite} (Quelle: ${breitenQuelle})`, wert: abzug(0) })
      } else {
        zeilen.push({ text: `Breite ${numDE(bewertung.breite, 2)} m, ${numDE(bewertung.breitenDefizit, 2)} m ${bewertung.breitenStatus === 'zu breit' ? 'breiter' : 'schmaler'} als die Vorgabe ${vorgabeBreite} (Quelle: ${breitenQuelle})`,
                      wert: abzug(bewertung.breitenabzug) })
      }
      if (city === 'basel' && ist === 'Velostrasse' && bewertung.sollbreite != null)
        zeilen.push({ text: 'Die Breite ist die Nettobreite der Fahrbahn (ohne Parkierung und Sicherheitsabstand zur Parkierung).' })
      // Basel (VRC-01): Einordnung nach Tab. 3, Breitenvorgabe nach Tab. 4, Abweichung nach Abschnitt 1.3, Prüfliste Tab. 5
      const bs = bewertung.basel
      if (bs) {
        zeilen.push({ text: `Basel, ${bs.soll.text}: ${bs.form.text}` })
        if (bs.dwv) zeilen.push({ text: <>{bs.dwv} {bs.dtvAnnahme}</> })
        if (bb) {
          for (const t of bb.texte) zeilen.push({ text: t })
          if (bb.reduziertAngewendet) zeilen.push({ text: `Abweichung vom Standardmass (Abschnitt 1.3): ${felder.abweichung?.trim()}. Massgebend ist das reduzierte Standardmass ${numDE(bb.soll, 2)} m, nicht das Standardmass ${numDE(bb.standard, 2)} m.` })
          else if (felder.abweichung !== undefined && !felder.abweichung.trim()) zeilen.push({ text: 'Abweichung angekreuzt, aber ohne Begründung: es gilt das Standardmass.', warn: true })
          zeilen.push({ text: <>Breite ohne Umfeldzuschläge und ohne Sicherheitsabstand zur Parkierung geprüft ({BASEL_TAB5_FUNDSTELLE}; die App addiert nichts):
            <ul style={{ margin: '2px 0 0', paddingLeft: 18 }}>{bs.zuschlaege.map(z => <li key={z.titel}>{z.titel}: {z.text}</li>)}</ul></> })
        }
      }
      if (city === 'bern' && ist === 'Velostrasse')
        zeilen.push({ text: <>Einsatzbereich: Nebenstrasse mit übergeordneter Velobedeutung, viel Veloverkehr, wenig MIV und ohne ÖV.
          {bewertung.sollbreite != null && <> Die Breitenvorgabe ist die Nettobreite der Fahrbahn (ohne Parkierung).</>}</> })
      if (city === 'luzern' && ist === 'Velostrasse')
        zeilen.push({ text: 'Einsatzbereich: bei gebündelter Velonutzung auf Quartierstrassen in Tempo-30-Zonen; bei geringer MIV-Belastung und hohem Veloanteil (> 50 %).' })
      if (city === 'zurich' && ist === 'Velostrasse')
        zeilen.push({ text: 'Velostrasse: im Zürcher Grundlagenpapier nicht vorgesehen.' })
      // Parkierung
      if (bewertung.parkenAbzug > 0)
        zeilen.push({ text: 'Parkierung rechts: Gefahr durch sich öffnende Autotüren (Dooring)', wert: abzug(bewertung.parkenAbzug) })
      if (bewertung.parkenRechts === 'ja' && bewertung.parkenSicherheitsstreifen)
        zeilen.push({ text: 'Parkierung rechts mit Sicherheitsstreifen (SN 640 060)', wert: abzug(0) })
      // Haltestelle
      if (bewertung.sollHaltestelle) {
        const typ = felder.haltestellentyp
        if (bewertung.haltestelleStatus === 'inkompatibel')
          zeilen.push({ text: `Haltestelle: ${typ} passt nicht zur Vorgabe «${bewertung.sollHaltestelle}»; passen würden ${bewertung.kompatibleHaltestellen.join(', ')}`,
                        wert: abzug(bewertung.haltestelleAbzug) })
        else if (bewertung.haltestelleStatus === 'kompatibel')
          zeilen.push({ text: `Haltestelle: ${typ} passt zur Vorgabe «${bewertung.sollHaltestelle}»`, wert: abzug(0) })
        else if (bewertung.haltestelleStatus === 'pruefen')
          zeilen.push({ text: `Haltestelle: Vorgabe «${bewertung.sollHaltestelle}»; Haltestellentyp wählen (passend: ${bewertung.kompatibleHaltestellen.join(', ')})`, wert: '–' })
      }
      if (bewertung.hsBreitenSoll != null) {
        const b = bewertung.haltestelleBreite
        zeilen.push(b == null
          ? { text: `Breite an der Haltestelle nicht angegeben; Vorgabe ${bezugLabel} ${numDE(bewertung.hsBreitenSoll, 2)} m`, wert: '–' }
          : bewertung.hsBreiteStatus === 'erfuellt'
            ? { text: `Breite an der Haltestelle ${numDE(b, 2)} m erfüllt die Vorgabe ${bezugLabel} ${numDE(bewertung.hsBreitenSoll, 2)} m`, wert: abzug(0) }
            : { text: `Breite an der Haltestelle ${numDE(b, 2)} m, schmaler als die Vorgabe ${bezugLabel} ${numDE(bewertung.hsBreitenSoll, 2)} m`,
                wert: abzug(bewertung.hsBreitenabzug) })
      }
      if (bewertung.tramDeckel != null)
        zeilen.push({ text: 'Tram in der Fahrbahn: Schienen im Mischverkehr', wert: `höchstens ${numDE(bewertung.tramDeckel, 1)}` })
    }
  }

  return (
    <div style={{ marginTop: 6 }}>
      <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: 14 }}>
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={i}>
              <td style={{ padding: '2px 10px 2px 0', verticalAlign: 'top', fontWeight: z.warn ? 700 : 400 }}>{z.text}</td>
              <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{z.wert ?? ''}</td>
            </tr>
          ))}
          <tr>
            <td style={{ padding: '4px 10px 2px 0', borderTop: '1px solid currentColor', fontWeight: 700 }}>
              Note, auf halbe Noten gerundet{bewertung.noteFix || bewertung.kapTramNote1 ? ' (fest gesetzt)' : ''}: {erfuellungsgrad(bewertung.note)}
            </td>
            <td style={{ padding: '4px 0 2px', borderTop: '1px solid currentColor', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              {numDE(bewertung.note, 1)}
            </td>
          </tr>
        </tbody>
      </table>
      {/* Der Link steht in der Zeile zur Führungsform, wo es einen Abzug für sie gibt; sonst hier */}
      {!formLink && (
        <div style={{ marginTop: 6, fontSize: 12, opacity: 0.9 }}>
          <button type="button" className="vrc-link-knopf" onClick={zurHerleitung}>Wie die Note entsteht</button>
          {' '}— Ausgangspunkt, Abzüge und Erfüllungsgrad im Referenzteil unten.
        </div>
      )}
    </div>
  )
}

// ── «Wie die Note entsteht»: Herleitung im Referenzteil (seit 22.10.2026) ──
// Ziel des Links aus jedem Ergebnis (zurHerleitung). Erklärt den Abzug für die Führungsform aus den Feel-Safe-Werten,
// die übrigen Abzüge und den Erfüllungsgrad. Alle Zahlen kommen aus den Konstanten der Rechnung (fuehrungsform.ts),
// damit der Text nicht von ihr abweicht. Gilt für die Regeln aller Städte; abweichende Sonderregeln (Basel, Umweltspur
// je Stadt) nennt das Ergebnis selbst.
function HerleitungNote() {
  const pkt = (n: number) => numDE(n, 0)
  const mittel = (k: 'ruhig' | 'schnell') => (FEELSAFE.Radstreifen[k] + FEELSAFE.Radweg[k]) / 2
  const bspDefizit = mittel('ruhig') - FEELSAFE.Mischverkehr.ruhig
  const zelle: React.CSSProperties = { border: '1px solid var(--border-subtle)', padding: '4px 8px', textAlign: 'right' }
  const kopf: React.CSSProperties = { ...zelle, textAlign: 'left', background: 'var(--bg)' }
  return (
    <div id="herleitung-note" style={{ scrollMarginTop: 150, fontSize: 14, lineHeight: 1.55, marginBottom: 24 }}>
      <h2 style={{ fontSize: 15, margin: '8px 0 10px' }}>Wie die Note entsteht</h2>
      <p style={{ margin: '0 0 8px' }}>
        Jede Fahrtrichtung eines Abschnitts wird für sich beurteilt; der Abschnitt zählt mit der schlechteren, die Strecke
        mit ihrem schlechtesten Abschnitt. Ausgangspunkt ist die Note 6: die Vorgabe der Stadt ist ganz erfüllt. Davon gehen
        Abzüge ab. Das Ergebnis wird auf halbe Noten gerundet, nie unter 1, und in den Erfüllungsgrad übersetzt.
      </p>
      <h3 style={{ fontSize: 14, margin: '14px 0 6px' }}>1. Abzug für die Führungsform</h3>
      <p style={{ margin: '0 0 8px' }}>
        Aus Verkehrsmenge und Tempo ergibt sich, welche Führungsform die Stadt verlangt (Entscheidungstabelle unten). Ist die
        vorhandene Form schwächer, etwa Mischverkehr statt Velostreifen, gibt es einen Abzug. Wie gross er ist, richtet sich
        danach, wie sicher sich Velofahrende auf den beiden Formen fühlen: Der <b>Feel-Safe-Wert</b> ist der Anteil der
        Befragten, die eine Szene dieser Form als sicher beurteilen (Befragung radwege-check / FixMyCity in Berlin, mit einer
        Berner Bildumfrage überprüft).
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 14, margin: '4px 0 8px' }}>
          <thead>
            <tr><th style={kopf}>Führungsform</th><th style={kopf}>bis 30 km/h</th><th style={kopf}>über 30 km/h</th></tr>
          </thead>
          <tbody>
            {(['Mischverkehr', 'Radstreifen', 'Radweg'] as const).map(f => (
              <tr key={f}><td style={{ ...zelle, textAlign: 'left' }}>{formAnzeige(f)}</td>
                <td style={zelle}>{pkt(FEELSAFE[f].ruhig)} %</td><td style={zelle}>{pkt(FEELSAFE[f].schnell)} %</td></tr>
            ))}
            <tr><td style={{ ...zelle, textAlign: 'left' }}>Vorgabe «Velostreifen oder Radweg»</td>
              <td style={zelle}>{numDE(mittel('ruhig'), 1)} %</td><td style={zelle}>{numDE(mittel('schnell'), 1)} %</td></tr>
          </tbody>
        </table>
      </div>
      <p style={{ margin: '0 0 8px' }}>
        Der Abzug ist der Unterschied zwischen dem Wert der verlangten und dem der vorhandenen Form, geteilt durch{' '}
        {numDE(SCORE_PRO_NOTE, 1)}: {numDE(SCORE_PRO_NOTE, 1)} Prozentpunkte kosten eine Note. So ergibt der grösste Unterschied
        (Radweg verlangt, Mischverkehr vorhanden, über 30 km/h: {pkt(FEELSAFE.Radweg.schnell)} − {pkt(FEELSAFE.Mischverkehr.schnell)}{' '}
        = {pkt(FEELSAFE.Radweg.schnell - FEELSAFE.Mischverkehr.schnell)} Punkte) genau fünf Noten Abzug, also Note 1.{' '}
        <i>Beispiel:</i> Verlangt sind Velostreifen oder Radweg bei Tempo 30 ({numDE(mittel('ruhig'), 1)} %), vorhanden ist
        Mischverkehr ({pkt(FEELSAFE.Mischverkehr.ruhig)} %): {numDE(bspDefizit, 1)} Punkte ÷ {numDE(SCORE_PRO_NOTE, 1)}{' '}
        = Abzug {numDE(bspDefizit / SCORE_PRO_NOTE, 1)}. Erfüllt die vorhandene Form die Vorgabe oder übertrifft sie,
        gibt es keinen Abzug.
      </p>
      <p style={{ margin: '0 0 8px' }}>
        Sonderregeln: Die <b>Umweltspur</b> beginnt nicht bei 6, sondern bei einem Wert, der vom Bustakt abhängt; der
        <b> Fussweg, Velo gestattet</b> beginnt bei {numDE(FUSSWEG_BASIS, 0)} (höchstens «genügend»), weil Velo und Fussverkehr
        die Fläche teilen. Bei beiden zählen Verkehrsmenge und Tempo nicht.
      </p>
      <h3 style={{ fontSize: 14, margin: '14px 0 6px' }}>2. Weitere Abzüge</h3>
      <ul style={{ margin: '0 0 8px', paddingLeft: 20 }}>
        <li><b>Breite:</b> je Meter, um den Velostreifen oder Radweg schmaler sind als die Vorgabe der Stadt, ein Abzug
          (Velostreifen {numDE(BREITE_SATZ.Radstreifen.ruhig, 1)} Noten je Meter, Radweg {numDE(BREITE_SATZ.Radweg.ruhig, 2)}{' '}
          bis {numDE(BREITE_SATZ.Radweg.schnell, 2)}). Für Mischverkehr gibt es keine Breitenvorgabe.</li>
        <li><b>Parkierung rechts:</b> {numDE(PARKEN_ABZUG, 1)} Note, weil sich öffnende Autotüren Velofahrende gefährden
          (Dooring); kein Abzug mit Sicherheitsstreifen zur Parkierung.</li>
        <li><b>Haltestelle:</b> {numDE(HALTESTELLE_ABZUG, 1)} Note, wenn die Stadt eine eigene Velofläche verlangt, die
          Haltestelle aber keine hat.</li>
        <li><b>Tram in der Fahrbahn:</b> im Mischverkehr höchstens Note {numDE(TRAM_DECKEL, 0)}.</li>
      </ul>
      <h3 style={{ fontSize: 14, margin: '14px 0 6px' }}>3. Erfüllungsgrad</h3>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 14, margin: '4px 0 0' }}>
          <thead><tr><th style={kopf}>Note</th><th style={kopf}>Erfüllungsgrad</th></tr></thead>
          <tbody>
            {([['5,5 – 6,0', 6], ['4,5 – 5,0', 5], ['3,5 – 4,0', 4], ['1,0 – 3,0', 2]] as const).map(([band, n]) => (
              <tr key={band}><td style={zelle}>{band}</td>
                <td style={{ ...zelle, textAlign: 'left', background: noteColor(n).bg, color: noteColor(n).fg, fontWeight: 700 }}>{erfuellungsgrad(n)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// ── Ergebnis einer Seite: Note mit Erklärung — oder Hinweis, solange Pflichtfelder fehlen ──
function ErgebnisBox({ bewertung, vergleich, felder, fehlt, offen, routentyp, city, breitenQuelle }: {
  bewertung: NotenErgebnis | null
  fehlt: string[]                       // fehlende Pflichtfelder (bewertung.ts, fehlendeEingaben)
  offen?: string                        // Basel: Vorgabe nach Tab. 3 nicht bestimmbar (VRC-01)
  vergleich: VergleichsNote[] | null    // Endnoten nach den Standards der anderen Städte (null = unvollständig)
  felder: Seite
  routentyp: Routentyp | ''
  city: CityId
  breitenQuelle: string                 // Herkunft der Breiten-Vorgabe (stadtspez. Standard oder Masterplan Bern)
}) {
  const bezugLabel = routentyp === 'Veloroute' ? 'Minimal' : 'Optimal'
  return (
    <>
      {/* Ergebnis der Seite — oder Hinweis, solange Pflichtfelder fehlen */}
      {bewertung == null ? (
        <div style={{ marginTop: 14, padding: '14px 16px', borderRadius: 10,
                      background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412',
                      fontSize: 14 }}>
          {fehlt.length > 0 && <div><strong>Eingabe nötig:</strong> {aufzaehlen(fehlt)} angeben — dann wird die Note berechnet.</div>}
          {offen && <div style={{ marginTop: fehlt.length ? 6 : 0 }}><strong>Keine Note nach den Basler Standards:</strong> {offen}.</div>}
        </div>
      ) : (
      <div style={{ marginTop: 14, padding: '14px 16px', borderRadius: 10,
                    background: noteColor(bewertung.note).bg, color: noteColor(bewertung.note).fg,
                    display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
        {/* Erfüllungsgrad gross, die Schulnote klein darunter (seit 22.10.2026; vorher je nach Schalter das eine oder das andere) */}
        <div style={{ textAlign: 'center', minWidth: 120 }}>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em',
                        textTransform: 'uppercase', opacity: 0.85 }}>
            Erfüllungsgrad
          </div>
          <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.15 }}>
            {erfuellungsgrad(bewertung.note)}
          </div>
          <div style={{ fontSize: 12, fontWeight: 600, opacity: 0.9, marginTop: 2 }}>
            Note {numDE(bewertung.note, 1)}
          </div>
        </div>
        {bewertung.haltestellenbereich ? (
          // Haltestellenbereich (nur Bern, seit 20.10.2026): Haltestellentyp gegen die Lösung des Masterplans
          <div style={{ fontSize: 14, opacity: 0.97 }}>
            <div><strong>Haltestellenbereich</strong> · Vorgabe: {bewertung.sollHaltestelle ?? '–'}</div>
            <div><strong>Heute:</strong> {bewertung.haltestellentyp}</div>
            <div style={{ marginTop: 4, opacity: 0.9 }}>
              {bewertung.kapTramNote1
                ? 'Kaphaltestelle an einer Tramhaltestelle: Note 1 (Schiene im schmalen Abstand zur hohen Haltekante).'
                : !bewertung.erfuellt
                  ? `Nicht erfüllt: Der Masterplan verlangt eine separate Velofläche → Note ${numDE(bewertung.note, 0)}. Erfüllen würden: ${bewertung.kompatibleHaltestellen.join(', ')}.`
                  : 'Erfüllt → Note 6.'}
            </div>
            {bewertung.erfuellt && bewertung.hsBreitenSoll != null && (
              <div style={{ marginTop: 4, opacity: 0.9 }}>
                <strong>Breite der Velofläche:</strong>{' '}
                {bewertung.haltestelleBreite != null ? `${numDE(bewertung.haltestelleBreite, 2)} m` : 'nicht angegeben'} · Vorgabe{' '}
                {bezugLabel} {numDE(bewertung.hsBreitenSoll, 2)} m
                {bewertung.haltestelleBreite != null && (' · ' + (bewertung.hsBreiteStatus === 'erfuellt'
                  ? '✓ erfüllt' : `zu schmal → Abzug ${numDE(bewertung.hsBreitenabzug, 1)} Note`))}
              </div>
            )}
            <div style={{ marginTop: 4, fontSize: 12, opacity: 0.8 }}>Führungsform, DTV, Tempo und Parkierung zählen hier nicht.</div>
          </div>
        ) : (
        <div style={{ fontSize: 14, opacity: 0.97, flex: '1 1 240px', minWidth: 0 }}>
          {/* Ohne DTV/Tempo gibt es keine Vorgabe für die Führungsform — dieselbe Quelle wie die Pflichtfelder.
              «Soll/Ist» heisst seit 22.10.2026 «Vorgabe/Heute», der Querschnittstyp (Q1…) steht nicht mehr da. */}
          {brauchtDtvTempo(bewertung.ist) && bewertung.soll &&
            <div><strong>Vorgabe:</strong> {formAnzeige(bewertung.soll)}{bewertung.basel ? ' (empfohlen, Tab. 3)' : ''}</div>}
          {bewertung.basel && (bewertung.basel.form.status === 'ausnahme' || bewertung.basel.form.status === 'nicht_zugeordnet' || bewertung.basel.form.status === 'nicht_in_tabelle') &&
            <div style={{ fontSize: 13 }}>{bewertung.basel.form.text}</div>}
          <div><strong>Heute:</strong> {formAnzeige(bewertung.ist)}</div>
          {/* Herleitung einklappbar; Vorgabe und Heute bleiben sichtbar */}
          <details className="vrc-klappe auf-farbe" style={{ marginTop: 4 }}>
            <summary style={{ cursor: 'pointer', userSelect: 'none', fontSize: 12, opacity: 0.9 }}>
              Wie die Beurteilung entsteht{bewertung.hinweis || bewertung.warnung ? ' · ⚠ Hinweis' : ''}
            </summary>
            <Herleitung bewertung={bewertung} felder={felder} routentyp={routentyp} city={city} breitenQuelle={breitenQuelle} />
          </details>
        </div>
        )}
      </div>
      )}

      {/* Vergleich: Endnoten nach den Standards der anderen Städte — reine Zusatzinfo.
          Schlanke Zeile (nur Kürzel + Note); Begründung der Abweichung in einem aufklappbaren
          „Warum?" mit konkreten Werten. Basel-Strassentyp ist geschätzt. */}
      {bewertung && vergleich && vergleich.length > 0 && (
        <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
          <span style={{ fontWeight: 600 }}>Andere Standards: </span>
          {vergleich.map((v, i) => (
            <span key={v.stadt}>
              {i > 0 && ' · '}
              {STADT_KURZ[v.stadt]} {v.note == null ? 'offen' : numDE(v.note, 1)}
            </span>
          ))}
          {vergleich.some(v => v.gruende.length > 0) && (
            <details className="vrc-klappe" style={{ marginTop: 4 }}>
              <summary style={{ cursor: 'pointer', userSelect: 'none', opacity: 0.85 }}>Warum?</summary>
              <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                {vergleich.filter(v => v.gruende.length > 0).map(v => (
                  <li key={v.stadt} style={{ marginTop: 2 }}>
                    {STADT_KURZ[v.stadt]} {v.note == null ? 'offen' : numDE(v.note, 1)} — {v.gruende.join('; ')}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

    </>
  )
}

// ── Karte für einen Abschnitt: Eingaben + Bewertung je Seite ─────────────────
// Aufbau (seit 14.10.2026): gemeinsame Grunddaten und ÖV-Angebot, dann die Seiten — ein
// gemeinsamer Kasten, solange beide gleich sind, sonst je ein Kasten für Seite A und Seite B
// (eigene Werte oder nicht bewertet) — und das Ergebnis je bewertete Seite. Die Abschnittsnote
// ist die schlechtere Seite (bewertung.ts).
// Daten des Bestandesplans eines Abschnitts (App.bestandLaden): PlanBestand (segmentplanung.ts: Abwicklung, AV und Parkfelder
// abgewickelt, Fahrbahnränder, OSM-Objekte, null solange sie laden); fehler, wenn die AV nicht kam. Die Plandaten rechnet seit
// 12.11.2026 (Etappe E4) segmentplanung.planDatenVon, ohne React und testbar.
interface BestandAnzeige extends PlanBestand { fehler?: string }

// Übersichtspläne (seit 12.11.2026, Reiter «Planen»): der Plan von oben im Massstab mit der geplanten Aufteilung; lädt den Bestand
// (AV, Parkfelder, OSM) nach, falls der Reiter «Bestand» noch nicht offen war. Seit 13.11.2026 (Plan «Drei Pläne», P4) mit dem
// Schalter «Planung | Änderungen» statt heute und Planung untereinander: nur ein Plan auf einmal, gerechnet mit
// planDatenVon(…, 'planung' | 'aenderung'). Der Bestandesplan liegt im Reiter «Bestand».
function PlanungsPlan({ section, bestand, onBestandLaden, segmentZeilen, segmentAv, segmentNummern, city, massstab, onMassstab, onHoverSegment, onBestandBericht, onFgs }: {
  section: Section; bestand?: BestandAnzeige; onBestandLaden?: () => void; segmentZeilen?: SegmentZeile[]; segmentAv?: Map<number, SegmentAv>
  segmentNummern?: Map<number, string>; city: CityId; massstab: Massstab; onMassstab?: (m: Massstab) => void
  onHoverSegment?: (id: number | null) => void; onBestandBericht?: (luftbild: boolean, modus?: PlanArt) => void
  onFgs?: (k: FgsKlick) => void   // Klick auf einen FGS im Plan (seit 14.11.2026, Plan A5)
}) {
  const [offen, setOffen] = useState(false)
  const [modus, setModus] = useState<'planung' | 'aenderung'>('planung')
  // nur bei offener Klappe gerechnet (die Planung je Segment braucht den Katalog jedes Segments)
  const daten = useMemo(() => (offen && bestand && !bestand.fehler ? planDatenVon(section, bestand, segmentZeilen ?? [], segmentAv, segmentNummern, city, modus) : null),
    [offen, section, bestand, segmentZeilen, segmentAv, segmentNummern, city, modus])
  useEffect(() => { if (offen && !bestand) onBestandLaden?.() }, [offen, bestand, onBestandLaden])
  const knopf = (aktiv: boolean) => ({ border: '1px solid var(--accent)', background: aktiv ? 'var(--accent)' : '#fff', color: aktiv ? '#fff' : 'var(--accent)',
                                      borderRadius: 8, padding: '3px 10px', fontSize: 13, fontWeight: 600, cursor: 'pointer' })
  return (
    <details className="vrc-klappe" open={offen} onToggle={e => setOffen((e.currentTarget as HTMLDetailsElement).open)} style={{ marginBottom: 10, fontSize: 13 }}>
      <summary style={{ fontWeight: 700 }}>Übersichtspläne <span style={{ fontWeight: 400, color: 'var(--text-muted-strong)' }}>· Planung und Änderungen von oben im Massstab, mit Luftbild und Druck als Rollenblatt</span></summary>
      <p className="klein" style={{ margin: '4px 0 6px' }}>Drei Pläne: den Bestandesplan (heute) zeigt der Reiter «Bestand». Hier der Übersichtsplan der Planung: die Aufteilung je Segment aus dem Konzept des Abschnitts als neuer Ist-Zustand, aufgehobene Parkfelder fehlen; wo das Konzept in einem Segment keinen Platz hat, steht dort die beste eigene Variante mit dem Grund. Und der Änderungsplan: Bestehend schwarz, Neu rot, Entfernen gelb-olive, mit der Parkplatzbilanz. Trottoirs, Inseln und die Objekte aus OpenStreetMap zeigen den Bestand.</p>
      {offen && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 6 }}>
          <span style={{ fontWeight: 600 }}>Plan</span>
          {(['planung', 'aenderung'] as const).map(m => (
            <button key={m} type="button" onClick={() => setModus(m)} aria-pressed={modus === m} style={knopf(modus === m)}
                    title={m === 'planung' ? 'Übersichtsplan der Planung: die Planung als neuer Ist-Zustand' : 'Änderungsplan: Bestehend schwarz, Neu rot, Entfernen gelb-olive'}>
              {m === 'planung' ? 'Planung' : 'Änderungen'}</button>
          ))}
        </div>
      )}
      {!offen ? null : !bestand ? <p className="klein">Der Plan wird aufgebaut: amtliche Vermessung, Parkfelder und OpenStreetMap werden geladen …</p>
        : bestand.fehler ? <p className="klein" style={{ color: '#b91c1c' }}>{bestand.fehler}</p>
        : daten && <Bestandsplan daten={daten}
                        massstab={massstab} onMassstab={m => onMassstab?.(m)} onHover={id => onHoverSegment?.(id)}
                        luftbildQuelle={section.datenOrt?.stadt === 'bern' ? 'bern2026' : 'swissimage'}
                        onBericht={onBestandBericht ? luft => onBestandBericht(luft, modus) : undefined} berichtText={`${PLAN_NAME[modus]} / PDF`} onFgs={onFgs} />}
    </details>
  )
}

function SectionCard({ index, section, ergebnis, isWorst, zu, onKlappen, onChange, onTauschen, onLuftbild, onMessen, onFahrbahnbreite, fbLaden, av, onBericht, onRemove, canRemove, onHover, onHoverSegment, segmentZeilen, alleAbschnitte, onSegmentHand, segmentAv, segmentLsa, segmentNummern, onSegmentMessen, segmentGrenzen, trenngrund, breitenQuelle, city, ort, laengeM, onQuerschnitt, tab = 'bewerten', onTab, kartenAktionen, bestand, onBestandLaden, massstab = 500, onMassstab, onBestandBericht, segmenteHeute, onSegmentHeute, onSegmentFahrbahn, onSegmentQuerschnittVerwerfen, onSegmentTeileMessen, onQuerschnittSegment, planStart, onUndoMerken, massstabPlan = 200, onMassstabPlan, ansicht = 'bewerten', onHaltMessen, onHaltLoeschen, onFgs }: {
  onUndoMerken?: (label: string) => void   // Rückgängig-Schnappschuss vor einer Änderung der Planung (seit 12.11.2026, Etappe E6)
  // Haltestellenmarkierung messen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): Liste im Reiter «Bestand» und 📏 in den Zeilen
  // «Haltestelle A/B» der Segmenttabelle (seite, candId); ersetzt: «neu messen» einer Messung. Löschen einer Messung
  onHaltMessen?: (opts?: { seite?: 'A' | 'B'; ersetzt?: string; candId?: number }) => void
  onHaltLoeschen?: (id: string) => void
  // Fussgängerstreifen im Plan angeklickt (seit 14.11.2026, Plan AV-Geometrie A5): Bearbeiter auf der Karte öffnen (fgsHand.ts)
  onFgs?: (k: FgsKlick) => void
  // Schritt 1 je Segment (seit 12.11.2026, Etappe E5): Querschnitt von heute je Segment (heuteJeSegment) und was die Liste
  // damit tut: Teile setzen, Fahrbahn setzen, wieder aus den Eingaben und der AV, Element für Element am Luftbild messen
  segmenteHeute?: SegmentHeute[]
  onSegmentHeute?: (candId: number, teile: Teil[]) => void
  onSegmentFahrbahn?: (candId: number, m: number) => void
  onSegmentQuerschnittVerwerfen?: (candId: number) => void
  onSegmentTeileMessen?: (candId: number, teil?: { ziel: 'plan' | 'heute'; nr?: number }) => void
  // seit 14.11.2026 (Plan Ablauf Bestand/Planung K3): Querschnitt am Luftbild für ein Segment aufnehmen (Reiter «Bestand») und der
  // Start der Konzeptliste (Musterquerschnitt, segmentplanung.musterStart)
  onQuerschnittSegment?: (candId: number) => void
  planStart?: () => Aufteilung
  segmentZeilen?: SegmentZeile[]         // die OSM-Segmente des Abschnitts in Streckenrichtung mit ihren Werten (SegmentTabelle, seit 11.11.2026)
  alleAbschnitte?: Section[]             // alle Abschnitte (Nummern und Trenngründe in der Tabelle)
  segmentAv?: Map<number, SegmentAv>     // AV-Werte je Segment (segmentwerte.ts)
  segmentLsa?: Map<number, { n: number; fussgaenger: number }>   // Lichtsignale je Segment (OSM)
  segmentNummern?: Map<number, string>   // «Abschnitt.Segment» wie auf der Karte
  onSegmentMessen?: (candId: number, way: 'rechts' | 'links', ziel: SegmentMessZiel) => void   // 📏 am Feld der Segmenttabelle
  segmentGrenzen?: Map<number, SegmentGrenze>   // Querstrassen an den Segmentenden
  onSegmentHand?: (id: number, hand: SegmentHand | undefined) => void   // Wert je Segment von Hand → Abschnitte neu bilden
  trenngrund?: string                    // warum der Abschnitt nicht zum Abschnitt davor gehört (strecke.ts, trenngrundVon)
  onHoverSegment?: (id: number | null) => void   // Segment in der Liste überfahren → auf der Karte hervorheben
  kartenAktionen?: React.ReactNode       // Abschnitt ohne Karte: Knöpfe «übernehmen»/«teilen» im Hinweis der Planung
  tab?: 'bestand' | 'bewerten' | 'planen'   // Reiter im Abschnitt (seit 22.10.2026): Bestand (seit 12.11.2026), Eingaben und Noten, Planung
  onTab?: (t: 'bestand' | 'bewerten' | 'planen') => void
  ansicht?: Ansicht                      // Grundansicht (seit 13.11.2026): in «Bewerten» keine Reiter, keine Planungsnote, kurze Segmenttabelle
  bestand?: BestandAnzeige               // Bestandesplan (Abwicklung, AV, Parkfelder, OSM), geladen beim Öffnen des Reiters
  onBestandLaden?: () => void
  massstab?: Massstab; onMassstab?: (m: Massstab) => void
  massstabPlan?: Massstab; onMassstabPlan?: (m: Massstab) => void   // Übersichtspläne Planung/Änderungen (seit 13.11.2026, Standard 1:200)
  onBestandBericht?: (luftbild: boolean, modus?: PlanArt) => void   // Bericht / PDF öffnen; modus (seit 13.11.2026, P4): welcher der drei Pläne, Standard 'bestand'
  onQuerschnitt?: () => void             // Querschnitt am Luftbild aufnehmen (Städte mit avKanton, Abschnitte von der Karte)
  laengeM?: number                       // Länge des Abschnitts aus den Segmenten [m] (Vorschlag Haltestellenbereich)
  onBericht?: () => void                 // Bericht der Planung öffnen
  ort?: Ort                              // Stelle des Karten-Markers und Fahrtrichtung der Seite A (Street View)
  zu?: boolean                           // Abschnitt eingeklappt (nur Kopfzeile)
  onKlappen?: () => void
  // Fahrbahnbreite aus der AV ermitteln (Städte mit avKanton; nur Karten-Abschnitte); 'plan' = in die Aufteilung
  onFahrbahnbreite?: (ziel?: 'abschnitt' | 'plan') => void
  av?: PlanAv                            // AV auf der Karte während der Planung (nur Karten-Abschnitte)
  fbLaden?: boolean                      // Ermittlung läuft
  index: number
  section: Section
  ergebnis: AbschnittErgebnis
  isWorst: boolean
  onChange: (patch: Partial<Section>) => void
  onTauschen: () => void
  onLuftbild: (welche: { a: boolean; b: boolean }) => void   // Luftbild-Hinweis übernehmen
  onMessen?: (seite: 'A' | 'B', plan?: boolean, teil?: { ziel: 'plan' | 'heute'; nr?: number }) => void  // Breite am Luftbild messen (Städte mit avKanton); plan: Teil für Teil (Planung oder heute), teil: dieses Teil
  onRemove: () => void
  canRemove: boolean
  onHover?: (hovering: boolean) => void
  breitenQuelle: (ist: IstFuehrungsform | '') => string   // Herkunft der Breiten-Vorgabe je Form
  city: CityId                          // Stadt → bestimmt Sichtbarkeit des Strassentyp-Felds (Basel)
}) {
  const q = { ...section.quelle }
  for(const feld of ['dtv','speed'] as const){const b=(section.e5Auswahl??section.e5Bestaetigt)?.[feld];if(q[feld]==='bestaetigt'&&b)q[feld]=e5BelegQuelle(b)}
  const routenOptions = CITIES[city].routenOptions ?? ROUTE_OPTIONS.map(v => ({ value: v, label: v }))
  const hatMarker = (section.candIds?.length ?? 0) > 0   // nur OSM-Abschnitte sind auf der Karte markiert
  const obsStand = cfgFuer(section).obsStand
  const beide = section.richtung === 'beide'
  const abweichend = beide && !!section.gegen
  // Formen der bewerteten Seiten: DTV/Tempo sind Pflicht, sobald eine davon sie auswertet.
  const formen = abweichend ? [section.ist, section.gegen!.ist] : [section.ist]
  const brauchtVerkehr = formen.some(f => f !== '' && brauchtDtvTempo(f))
  const fussweg = formen.includes('Fussweg Velo gestattet')
  const rA = section.peilungA != null ? himmelsrichtung(section.peilungA) : null
  const rB = section.peilungA != null ? himmelsrichtung(section.peilungA + 180) : null
  const titelA = `Seite A${rA ? ` · Richtung ${rA}` : ''}`
  const titelB = `Seite B${rB ? ` · Richtung ${rB}` : ''}`
  // Zustand von Seite B: gleich wie A (ein gemeinsamer Kasten für beide Seiten), eigene Werte
  // oder nicht bewertet (je ein Kasten für A und B). Die Knöpfe stehen in den Kopfzeilen.
  const seitenModus: 'gleich' | 'verschieden' | 'eine' = !beide ? 'eine' : abweichend ? 'verschieden' : 'gleich'
  const seitenModusSetzen = (m: typeof seitenModus) => {
    if (m === seitenModus) return
    if (m === 'gleich') onChange({ richtung: 'beide', gegen: undefined })
    // Eine schon vorbelegte Gegenseite (z. B. aus OSM auf einer Einbahn) bleibt; sonst Kopie von A.
    else if (m === 'verschieden') onChange({ richtung: 'beide', gegen: section.gegen ?? gegenVon(section) })
    else onChange({ richtung: 'eine' })
  }
  // Luftbild-Hinweis (Bern, Zürich, Basel): welche Seiten zeigen im Luftbild einen Radstreifen, der in der
  // Maske noch fehlt? Seite A und B werden für den Text getrennt benannt; bei gleichen Seiten mit
  // Fund auf beiden genügt «beide Seiten».
  const lbHinweis = luftbildHinweis(section, LUFTBILD_SCHWELLE)
  const lbProzent = (x: number) => `${Math.round(100 * x)} %`
  const lbSeiten = [
    ...(lbHinweis.a ? [`Seite A${rA ? ` (Richtung ${rA})` : ''} auf ${lbProzent(section.luftbild!.a)} der Länge`] : []),
    ...(lbHinweis.b ? [`Seite B${rB ? ` (Richtung ${rB})` : ''} auf ${lbProzent(section.luftbild!.b)} der Länge`] : []),
  ]
  const lbKnopf = lbHinweis.a && lbHinweis.b ? 'Auf beiden Seiten Velostreifen übernehmen'
    : lbHinweis.a ? 'Für Seite A Velostreifen übernehmen' : 'Für Seite B Velostreifen übernehmen'
  // Reiter «Planen»: die Planung anlegen, falls noch keine da ist, und die AV auf der Karte zeigen
  // seit 13.11.2026 nur in der Grundansicht «Planen»; in «Bewerten» ist der Inhalt der Reiter «Bewerten» (tab zählt dort nicht)
  const mitReitern = !!CITIES[city].aufteilung && ansicht === 'planen'
  // Gemessene Haltestellenmarkierungen je Segment (an ihrer Mitte) und Seite für das Längenfeld der Segmenttabelle (seit 14.11.2026,
  // Nutzerbefund: nach 📏 bei «Haltestelle B» blieb das Feld leer, weil die Messung nur in der Liste im Reiter «Bestand» stand).
  // Abwicklung wie die Liste (HaltMessungListe): aus dem Bestand, sonst aus den Segmenten
  const haltLaengen = useMemo(() => {
    if (!section.haltestellenGemessen?.length || !segmentZeilen?.length) return undefined
    const achsen = bestand?.ab ? null : achsenInRichtungA(section, segmentZeilen.map(z => z.c))
    const ab = bestand?.ab ?? (achsen?.length ? abwicklung(achsen) : null)
    if (!ab) return undefined
    const segs = haltSegmente(segmenteHeute ?? [], ab, segmentNummern)
    const je = new Map<number, { A?: number[]; B?: number[] }>()
    for (const g of section.haltestellenGemessen) {
      const l = haltMessungLage(g, ab), sg = segmentAnMitte(l.s, segs)
      if (!sg) continue
      const e = je.get(sg.id) ?? {}, k = l.seite === 'a' ? 'A' : 'B'
      e[k] = [...(e[k] ?? []), l.laenge]
      je.set(sg.id, e)
    }
    return je
  }, [section, segmentZeilen, bestand?.ab, segmenteHeute, segmentNummern])
  const planenOeffnen = () => {
    // Start der Konzeptliste: der Musterquerschnitt (längstes Segment, seit 14.11.2026), ohne Segmente die Ausgangslage des Abschnitts
    // seit 14.11.2026 (Plan Ablauf Bestand/Planung K4) im Zustand «start»: eine Kopie von heute, noch keine Planung
    if (!section.aufteilung) { onChange({ aufteilung: { ...(planStart?.() ?? startAufteilung(section, city, CITIES[city].breiten)), herkunft: 'start' } }); if (hatMarker) av?.zeigen() }
    onTab?.('planen')
  }
  // «Eigene Planung erstellen» (seit 14.11.2026, K4, Entscheid 7) schon vor einer Planung: der Musterquerschnitt als Planung von Hand,
  // zugleich «Heute stimmt» (segmentplanung.eigenePlanungPatch)
  const eigenePlanungOeffnen = () => {
    onUndoMerken?.('Eigene Planung rückgängig')
    onChange(eigenePlanungPatch(section, segmenteHeute ?? [], city, CITIES[city].breiten))
    if (hatMarker) av?.zeigen()
    onTab?.('planen')
  }
  const planNote = section.aufteilung ? bewerteAufteilung(section, section.aufteilung, city, CITIES[city].breiten).note : null
  const NoteChip = ({ note }: { note: number | null }) => note == null
    ? <span style={{ fontSize: 12, fontWeight: 700, color: '#9a3412', background: '#ffedd5', borderRadius: 6, padding: '2px 7px', whiteSpace: 'nowrap' }}>Eingabe nötig</span>
    : <span style={{ fontSize: 12, fontWeight: 800, borderRadius: 6, padding: '2px 8px', whiteSpace: 'nowrap',
                     background: noteColor(note).bg, color: noteColor(note).fg }}>
        <Beurteilung note={note} />
      </span>
  // Änderung an Seite B: Herkunft von Form/Breite wird «manuell» (wie update für Seite A).
  const aendereB = (patch: Partial<Seite>) => {
    const g = section.gegen
    if (!g) return
    const quelle = { ...g.quelle }
    if ('ist' in patch) quelle.ist = 'manuell'
    if ('breite' in patch) quelle.breite = 'manuell'
    if ('parkenRechts' in patch) quelle.parkenRechts = 'manuell'
    if ('oevTakt' in patch) quelle.oevTakt = 'manuell'
    // Velostrasse: eine Breite für beide Richtungen (velostrasseGleich)
    const neu = velostrasseGleich({ ...section, gegen: { ...g, ...patch, quelle } }, 'B')
    onChange({ gegen: neu.gegen, ...('breite' in patch && neu.breite !== section.breite ? { breite: neu.breite, quelle: neu.quelle } : {}) })
  }
  // Änderung an Seite A: bei der Velostrasse geht die Breite auch an die Seite B (seit 23.10.2026)
  const aendereA = (patch: Partial<Seite>) => {
    if (!('breite' in patch) || !section.gegen) { onChange(patch); return }
    const neu = velostrasseGleich({ ...section, ...patch, quelle: { ...section.quelle, breite: 'manuell' } }, 'A')
    onChange({ ...patch, ...(neu.gegen !== section.gegen ? { gegen: neu.gegen } : {}) })
  }

  return (
    <div onMouseEnter={() => onHover?.(true)} onMouseLeave={() => onHover?.(false)}
         style={{ background: '#fff', border: '1px solid var(--border-subtle)', borderRadius: 12,
                  padding: 16, marginBottom: 14,
                  boxShadow: isWorst ? '0 0 0 2px #b91c1c' : 'none' }}>
      {/* Kopfzeile */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        {/* Nummer wie der Karten-Marker (dunkler Kreis) — nur bei OSM-Abschnitten */}
        {hatMarker && (
          <span title="Nummer auf der Karte"
                style={{ width: 22, height: 22, borderRadius: 999, background: 'var(--text-strong)',
                         color: '#fff', fontWeight: 700, fontSize: 12, lineHeight: '22px',
                         textAlign: 'center', flexShrink: 0 }}>
            {index + 1}
          </span>
        )}
        {/* Ein-/Ausklappen in derselben Form wie alle Klappen (index.css, .vrc-klappe): «▾ Titel · einklappen» */}
        {onKlappen ? (
          <button type="button" onClick={onKlappen} aria-expanded={!zu} className="vrc-klapp-knopf"
                  title={zu ? 'Abschnitt aufklappen' : 'Abschnitt einklappen'}>
            <span className="vrc-klapp-pfeil">{zu ? '▸' : '▾'}</span>
            <strong style={{ fontSize: 15 }}>Abschnitt {index + 1}</strong>
            <span className="vrc-klapp-zustand">· {zu ? 'aufklappen' : 'einklappen'}</span>
          </button>
        ) : <strong style={{ fontSize: 15 }}>Abschnitt {index + 1}</strong>}
        {/* Note bzw. Status immer in der Kopfzeile (seit 22.10.2026, vorher nur eingeklappt); dazu die Note der Planung */}
        <NoteChip note={ergebnis.note} />
        {mitReitern && section.aufteilung && planNote != null && (
          <span title="Note mit der Planung" style={{ fontSize: 12, color: 'var(--text-muted)', display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            Planung <NoteChip note={planNote} />
          </span>
        )}
        {section.label && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{section.label}</span>
        )}
        {isWorst && (
          <span style={{ fontSize: 12, fontWeight: 700, color: '#b91c1c',
                         background: '#fee2e2', borderRadius: 999, padding: '2px 8px' }}>
            massgebend für die Strecke
          </span>
        )}
        <span style={{ flex: 1 }} />
        {/* Kopfzeile: «Bestand» (seit 12.11.2026) öffnet den Abschnitt mit dem Reiter Bestand, auch wenn er eingeklappt ist */}
        {mitReitern && hatMarker && !(tab === 'bestand' && !zu) && (
          <button type="button" onClick={() => { if (zu) onKlappen?.(); onTab?.('bestand'); onBestandLaden?.() }}
                  title="Bestandesaufnahme: Werte je Segment und der Abschnitt von oben, massstäblich und vermasst (Reiter «Bestand»)"
                  style={{ border: '1px solid var(--accent)', background: '#fff', color: 'var(--accent)',
                           borderRadius: 8, padding: '4px 10px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            Bestand
          </button>
        )}
        {mitReitern && !(tab === 'planen' && !zu) && (
          <button type="button"
                  onClick={() => { if (zu) onKlappen?.(); planenOeffnen() }}
                  title={hatMarker ? 'Den Querschnitt neu aufteilen und prüfen (Reiter «Planen»)'
                    : 'Von Hand planen: ohne Abschnitt von der Karte fehlen Fahrbahnbreite, Trottoirs und amtliche Vermessung'}
                  style={{ border: '1px solid var(--accent)', background: '#fff', color: 'var(--accent)',
                           borderRadius: 8, padding: '4px 10px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            {section.aufteilung ? 'Zur Planung' : hatMarker ? 'Aufteilung planen' : 'Von Hand planen'}
          </button>
        )}
        {ort && <StreetViewLink ort={ort} />}
        {canRemove && (
          <button onClick={onRemove}
                  style={{ border: '1px solid var(--border)', background: '#fff', color: 'var(--text-muted)',
                           borderRadius: 8, padding: '4px 10px', fontSize: 14, cursor: 'pointer' }}>
            Entfernen
          </button>
        )}
      </div>

      {/* Segmenttabelle (seit 11.11.2026, SegmentTabelle.tsx): Aus welchen OSM-Segmenten der Abschnitt besteht, war nach dem
          Zusammenfassen nicht mehr zu sehen. Hier je Segment Form A/B, Tempo, DTV und Routentyp, änderbar; eine Änderung bildet
          die Abschnitte sofort neu (neubildung.ts), die Eingaben bleiben. Überfahren hebt das Segment auf der Karte hervor. */}
      {/* Grundansicht «Bewerten» (seit 13.11.2026): als Klappe «Segmente (n)», zu, nur mit den Zeilen der Bewertung; auch bei
          einem Segment, weil der Reiter «Bestand» dort fehlt. In «Planen» wie bisher alle Zeilen. */}
      {!zu && segmentZeilen && segmentZeilen.length > 0 && alleAbschnitte && onSegmentHand && (!mitReitern || segmentZeilen.length > 1 || trenngrund) && (
        <div style={{ marginTop: -6, marginBottom: 10 }}>
          <SegmentTabelle zeilen={segmentZeilen} abschnitte={alleAbschnitte} city={city} onHand={onSegmentHand} onHover={id => onHoverSegment?.(id)} av={segmentAv}
                          lsa={segmentLsa} nummern={segmentNummern} onMessen={onSegmentMessen} grenzen={segmentGrenzen}
                          onHaltMessen={onHaltMessen ? (candId, seite) => onHaltMessen({ candId, seite }) : undefined} haltGemessen={haltLaengen}
                          umfang={mitReitern ? 'alle' : 'bewertung'}
                          titel={!mitReitern ? `Segmente (${segmentZeilen.length})` : segmentZeilen.length === 1 ? '1 OSM-Segment' : `${segmentZeilen.length} OSM-Segmente in Streckenrichtung`}
                          hinweis={trenngrund ? `Eigener Abschnitt, weil sich gegenüber dem Abschnitt davor etwas ändert: ${trenngrund}. Werte je Segment hier korrigieren; die Abschnitte werden sofort neu gebildet, die Eingaben bleiben.`
                            : 'Werte je Segment hier korrigieren; die Abschnitte werden sofort neu gebildet, die Eingaben bleiben.'}
                          aufgeklappt={false} />
        </div>
      )}

      {!zu && (<>
      {section.datenOrt && section.datenOrt.stadt !== city && <p className="klein">{standardText(city, section.datenOrt)}</p>}
      {/* Reiter (seit 22.10.2026): «Bewerten» mit Eingaben und Noten, «Planen» mit der Aufteilung; vorher stand die
          Planung unter dem Ergebnis, mit einem Werbekasten in jedem Abschnitt und einem dritten Einstieg oben im Panel.
          Ohne Note am Reiter (seit 22.10.2026 abends): sie steht schon in der Kopfzeile, zusammen mit der der Planung. */}
      {mitReitern && (
        <div className="vrc-reiter" role="tablist" aria-label={`Abschnitt ${index + 1}`}>
          {hatMarker && <button type="button" role="tab" aria-selected={tab === 'bestand'} onClick={() => { onTab?.('bestand'); onBestandLaden?.() }}
                  title="Bestandesaufnahme: Werte je Segment und der Abschnitt von oben, massstäblich und vermasst">
            Bestand
          </button>}
          <button type="button" role="tab" aria-selected={tab === 'bewerten'} onClick={() => onTab?.('bewerten')}>
            Bewerten
          </button>
          <button type="button" role="tab" aria-selected={tab === 'planen'} onClick={planenOeffnen}>
            Planen
          </button>
        </div>
      )}
      {/* Reiter «Bestand» (seit 12.11.2026): Segmenttabelle und Bestandesplan (Bestandsplan.tsx) */}
      {mitReitern && tab === 'bestand' && (
        <div>
          {segmentZeilen && segmentZeilen.length > 0 && alleAbschnitte && onSegmentHand && (
            <SegmentTabelle zeilen={segmentZeilen} abschnitte={alleAbschnitte} city={city} onHand={onSegmentHand} onHover={id => onHoverSegment?.(id)} av={segmentAv}
                            lsa={segmentLsa} nummern={segmentNummern} onMessen={onSegmentMessen} grenzen={segmentGrenzen} titel={`${segmentZeilen.length} ${segmentZeilen.length === 1 ? 'OSM-Segment' : 'OSM-Segmente in Streckenrichtung'}`}
                            onHaltMessen={onHaltMessen ? (candId, seite) => onHaltMessen({ candId, seite }) : undefined} haltGemessen={haltLaengen}
                            hinweis={trenngrund ? `Eigener Abschnitt, weil sich gegenüber dem Abschnitt davor etwas ändert: ${trenngrund}. Werte je Segment hier korrigieren; die Abschnitte werden sofort neu gebildet.` : 'Werte je Segment hier korrigieren; die Abschnitte werden sofort neu gebildet.'} />
          )}
          {/* Querschnitt von heute je Segment (seit 14.11.2026, Plan Ablauf Bestand/Planung K3, Entscheide 3 und 19): die Elementliste mit
              📏 je Element unter der Segmenttabelle, mit Segmentleiste und Skizzen; «Querschnitt am Luftbild aufnehmen» je Segment */}
          {segmenteHeute && segmenteHeute.length > 0 && onSegmentHeute && onSegmentFahrbahn && onSegmentQuerschnittVerwerfen && (
            <BestandQuerschnitt section={section} segmente={segmenteHeute} nummern={segmentNummern} city={city} rA={rA} rB={rB}
                                onTeile={onSegmentHeute} onFahrbahn={onSegmentFahrbahn} onVerwerfen={onSegmentQuerschnittVerwerfen}
                                onMessen={onSegmentTeileMessen ? (candId, nr) => onSegmentTeileMessen(candId, { ziel: 'heute', nr }) : undefined}
                                onQuerschnitt={onQuerschnittSegment} onHoverSegment={onHoverSegment} markierungLaden={av?.markierungLaden} />
          )}
          {/* Haltestellenmarkierungen gemessen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): Liste mit «neu messen» und «löschen»;
              Abwicklung aus dem Bestand, sonst aus den Segmenten (dieselbe Achse), Typ und «ohne» je Segment wie im Plan */}
          {onHaltLoeschen && segmentZeilen && segmentZeilen.length > 0 && (() => {
            const achsen = bestand?.ab ? null : achsenInRichtungA(section, segmentZeilen.map(z => z.c))
            const ab = bestand?.ab ?? (achsen?.length ? abwicklung(achsen) : null)
            return <HaltMessungListe section={section} ab={ab} segmente={ab ? haltSegmente(segmenteHeute ?? [], ab, segmentNummern) : []}
                                     haltestellen={bestand?.osm?.haltestellen ?? null} onLoeschen={onHaltLoeschen}
                                     onMessen={onHaltMessen ? opts => onHaltMessen(opts) : undefined} />
          })()}
          <h3 style={{ fontSize: 15, margin: '14px 0 6px' }}>Bestandesplan</h3>
          {!bestand ? <p className="klein">Der Plan wird aufgebaut: amtliche Vermessung, Parkfelder und OpenStreetMap werden geladen …</p>
            : bestand.fehler ? <p className="klein" style={{ color: '#b91c1c' }}>{bestand.fehler}</p>
            : <Bestandsplan daten={planDatenVon(section, bestand, segmentZeilen ?? [], segmentAv, segmentNummern, city)}
                            massstab={massstab} onMassstab={m => onMassstab?.(m)} onHover={id => onHoverSegment?.(id)}
                            luftbildQuelle={section.datenOrt?.stadt === 'bern' ? 'bern2026' : 'swissimage'} onBericht={onBestandBericht} onFgs={onFgs} />}
        </div>
      )}
      {(!mitReitern || tab === 'bewerten') && (<>
      {/* Eingaben — Gruppe 1: Grunddaten, gemeinsam für beide Seiten */}
      <Klappe titel="Grunddaten (beide Seiten)">
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <NumberField label="DTV MIV" unit="Fz/Tag" value={section.dtv} step={100}
                     onChange={v => onChange({ dtv: v })}
                     chip={<DatenFeldVorschlaege s={section} feld="dtv" aendern={onChange} fallback={<QuelleChip q={dtvAssumed(section, city) ? 'angenommen' : q.dtv} fehlt={brauchtVerkehr && city !== 'basel' && !Number.isFinite(section.dtv) && !dtvAssumed(section, city)}/>}/> } />
        <NumberField label="Tempo" unit="km/h" value={section.speed} step={10}
                     onChange={v => onChange({ speed: v })}
                     chip={<DatenFeldVorschlaege s={section} feld="speed" aendern={onChange} fallback={<QuelleChip q={q.speed} fehlt={brauchtVerkehr && !Number.isFinite(section.speed)}/>}/> } />
        <label style={fieldStyle}>
          <FieldLabel label="Routentyp" chip={<QuelleChip q={q.routentyp} />} />
          <select title="Ohne Wahl gilt für Bewertung und Planung die Annahme Velohauptroute; eine eigene Wahl behauptet keinen amtlichen Netzeintrag." value={section.routentyp}
                  onChange={e => onChange({ routentyp: e.target.value as Routentyp })}
                  style={selectStyle}>
            <option value="">— wählen (Annahme: Velohauptroute) —</option>
            {routenOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {/* Strassentyp — nur Basel: dort ist die Soll-Wahl strassentyp- statt DTV-basiert. */}
        {city === 'basel' && (
          <label style={fieldStyle}>
            <FieldLabel label="Strassentyp" chip={<QuelleChip q={q.strassentyp} fehlt={section.strassentyp === ''} />} />
            <select value={section.strassentyp}
                    onChange={e => onChange({ strassentyp: e.target.value as Strassentyp })}
                    style={selectStyle}>
              <option value="">— wählen —</option>
              <option value="verkehrsorientiert">verkehrsorientierte Strasse</option>
              <option value="siedlungsorientiert">siedlungsorientierte Strasse</option>
            </select>
          </label>
        )}
        {/* Tempo-Regime — nur Basel (VRC-01): betriebszeitlich begrenztes Tempo 30 gilt wie Tempo 50 (Tab. 3) */}
        {city === 'basel' && (
          <label style={fieldStyle}>
            <FieldLabel label="Tempo-Regime" chip={<QuelleChip q={q.tempoRegime} />} />
            <select value={section.tempoRegime ?? ''} title={section.regimeText ? `Amtlich (data.bs.ch 100250): ${section.regimeText}` : undefined}
                    onChange={e => onChange({ tempoRegime: (e.target.value || undefined) as TempoRegime | undefined })}
                    style={selectStyle}>
              <option value="">unbekannt</option>
              <option value="dauerhaft">dauerhaft</option>
              <option value="zeitweise">zeitweise (betriebszeitlich begrenzt)</option>
            </select>
            {section.regimeText && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Amtlich: {section.regimeText}</span>}
          </label>
        )}
        {/* Zweirichtungsradweg — nur Basel (Tab. 4): 4,00 m auch bei Landsicherung bzw. langlebigem Neubau */}
        {city === 'basel' && (section.ist === 'Zweirichtungsradweg' || (section.richtung === 'beide' && section.gegen?.ist === 'Zweirichtungsradweg')) && (
          ([['landsicherung', 'Längerfristige Landsicherung (Entwicklungsgebiet, Arealentwicklung)'],
            ['neubau', 'Neubau mit längerfristigem Erneuerungszyklus (Brücke, Unterführung)']] as const).map(([k, label]) => (
            <label key={k} style={fieldStyle}>
              <FieldLabel label={label} />
              <select value={section.zrw?.[k] === undefined ? '' : section.zrw[k] ? 'ja' : 'nein'}
                      onChange={e => onChange({ zrw: { ...section.zrw, [k]: e.target.value === '' ? undefined : e.target.value === 'ja' } })}
                      style={selectStyle}>
                <option value="">unbekannt</option>
                <option value="ja">ja (4,00 m)</option>
                <option value="nein">nein</option>
              </select>
            </label>
          ))
        )}
        {city === 'basel' && Number.isFinite(section.dtv) && (q.dtv === 'amtlich' || q.dtv === 'abgeleitet') && (
          <div style={{ flexBasis: '100%', fontSize: 12, color: 'var(--text-muted-strong)' }}>{BASEL_DTV_ANNAHME}</div>
        )}
        {/* Tram in der Fahrbahn — entkoppelt von der Haltestelle; wirkt nur bei Mischverkehr. */}
        <label style={fieldStyle}>
          <FieldLabel label="Tram in der Fahrbahn" chip={<FeldQuellen s={section} feld="tram" aendern={onChange} fallback={<QuelleChip q={q.tram}/>}/>} />
          <select value={section.tram ? 'ja' : 'nein'}
                  onChange={e => onChange({ tram: e.target.value === 'ja' })}
                  style={selectStyle}>
            <option value="nein">Nein</option>
            <option value="ja">Ja (Schienen in der Fahrbahn)</option>
          </select>
        </label>
        {/* Fahrbahnbreite von Bordstein zu Bordstein — Information, nicht in der Note. */}
        <NumberField label="Fahrbahnbreite (Bordstein–Bordstein)" unit="m" value={section.fahrbahnbreite} step={0.1}
                     onChange={v => onChange({ fahrbahnbreite: v })}
                     chip={<QuelleChip q={q.fahrbahnbreite} />} />
        {/* Mittelinsel aus der AV: nur Hinweis, nicht in der Note */}
        {section.mittelstreifen && (
          <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, fontSize: 12, background: '#f8fafc', border: '1px solid var(--border)', color: 'var(--text-muted-strong)' }}>
            Mittelstreifen (AV) auf Seite {section.mittelstreifen.seite.toUpperCase()}: {numDE(section.mittelstreifen.breite, 2)} m breit, {section.mittelstreifen.laenge} m lang.
            Die Fahrbahn reicht bis zum Streifen; {section.mittelstreifen.dahinter < 3
              ? <>dahinter liegt nur ein Streifen von {numDE(section.mittelstreifen.dahinter, 1)} m, vermutlich eine Haltestelleninsel mit Veloumfahrung: ÖV-Angebot und Haltestellentyp wählen und die AV neu laden.</>
              : <>dahinter liegt ein zweiter Fahrbahnteil von {numDE(section.mittelstreifen.dahinter, 1)} m (Gegenfahrbahn oder Tram-/Bustrassee), der nicht zu diesem Abschnitt gehört.</>}
            {' '}Den ganzen Strassenraum nimmt «Querschnitt am Luftbild» auf.
          </div>
        )}
        {section.mittelinsel && (
          <div style={{ flexBasis: '100%', fontSize: 12, color: 'var(--text-muted-strong)' }}>
            Mittelinsel (AV): {numDE(section.mittelinsel.breite, 2)} m breit, {section.mittelinsel.laenge} m lang
            {section.mittelinsel.anzahl > 1 ? ` (die längste von ${section.mittelinsel.anzahl})` : ''}; Fahrbahn an der Insel
            {' '}{numDE(section.mittelinsel.fahrbahn, 1)} m von Bord zu Bord samt Insel. Nur Hinweis, nicht in der Note.
            {!inselImQuerschnitt(section) && ' Nicht in der Ausgangslage der Planung: die Fahrbahn an der Insel ist viel breiter als im Abschnitt (vermutlich eine Verzweigung).'}
            {/* seit 14.11.2026 (Plan Ablauf Bestand/Planung K1): eine Insel bis SCHUTZINSEL_MAX_M ist eine Engstelle je Segment */}
            {istSchutzinsel(section.mittelinsel) && inselImQuerschnitt(section) && ' Schutzinsel: nicht in der Ausgangslage, in der Planung als Engstelle je Segment ausgewiesen.'}
          </div>
        )}
        {onFahrbahnbreite && (
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="button" onClick={() => onFahrbahnbreite()} disabled={fbLaden}
                    title="Aus der amtlichen Vermessung: Median der Querschnitte alle 1 m senkrecht zum AV-Bord (ohne Einmündungen); ohne Bord quer zur OSM-Achse alle 5 m (aus OSM geschätzt)"
                    style={{ ...kleinKnopfStyle, padding: '8px 10px', cursor: fbLaden ? 'default' : 'pointer' }}>
              {fbLaden ? 'Ermittle …' : 'aus AV ermitteln'}
            </button>
          </div>
        )}
      </div>
      </Klappe>

      <E5Abschnitt s={section} aendern={onChange} />
      {/* Eingaben — Gruppe 2: ÖV-Haltestelle im Abschnitt (Angebot gemeinsam, Typ je Seite) */}
      <Klappe titel="ÖV-Haltestelle" stil={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={fieldStyle}>
          <FieldLabel label="ÖV-Angebot (Haltestelle)" chip={<FeldQuellen s={section} feld="oevAngebot" aendern={onChange} fallback={<QuelleChip q={q.oevAngebot}/>}/>} />
          <select value={section.oevAngebot}
                  onChange={e => {
                    const v = e.target.value as OevAngebot
                    // «keine Haltestelle» räumt Typ und Breite mit ab, auf beiden Seiten: die Felder
                    // verschwinden aus der Maske, und was unsichtbar ist, darf nicht weiterrechnen (07.08.2026).
                    const leer = { haltestellentyp: 'keine' as Haltestellentyp, haltestelleBreite: NaN, ohneHaltestelle: false }
                    onChange(v === 'keine'
                      ? { oevAngebot: v, ...leer, ...(section.gegen ? { gegen: { ...section.gegen, ...leer } } : {}) }
                      : { oevAngebot: v })
                  }}
                  style={selectStyle}>
            {OEV_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {section.oevAngebot !== 'keine' && (
          <span style={{ flex: 1, minWidth: 150, fontSize: 12, color: 'var(--text-muted-strong)', paddingBottom: 10 }}>
            Den Haltestellentyp unten je Seite wählen.
          </span>
        )}
        </div>

      {/* ÖV-Hinweis: Tram → „Tram"; Bus → Frequenzband aus dem Fahrplan (Abendspitze). Typ manuell. */}
      {section.oev?.oevHalt && (() => {
        const o = section.oev!
        const name = o.oevHaltName ? ` „${o.oevHaltName}"` : '', wer = o.oevHaltQuelle ?? 'Geoportal'
        const hatTakt = o.busPerH != null && o.busPerH > 0
        const takt = hatTakt ? Math.round(60 / o.busPerH!) : null
        return (
          <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8,
                        background: '#faf5ff', border: '1px solid #e9d5ff', color: '#6b21a8', fontSize: 12 }}>
            {o.oevTram
              ? <>{wer}: <strong>Tramhaltestelle{name}</strong> im Abschnitt → ÖV-Angebot „Tram" gesetzt. Haltestellentyp bitte wählen.</>
              : hatTakt
                ? <>{wer} + Fahrplan: <strong>Bushaltestelle{name}</strong>, Abendspitze 17–18 h ≈ <strong>{o.busPerH} Fahrten/h</strong> (Takt ~{takt} Min, stärkste Richtung) → ÖV-Angebot gesetzt. Haltestellentyp bitte wählen.</>
                : <>{wer}: <strong>Bushaltestelle{name}</strong> im Abschnitt erkannt → ÖV-Angebot/Takt und Haltestellentyp bitte wählen (kein Takt in den Daten).</>}
          </div>
        )
      })()}

      {/* Haltestellenbereich (nur Bern, seit 20.10.2026): Die Haltestelle prägt den Abschnitt, die Note kommt allein
          aus ihr. Die App schlägt ihn vor, wenn eine Haltestelle erkannt ist und der Abschnitt höchstens 60 m lang ist. */}
      {city === 'bern' && (section.oevAngebot !== 'keine' || section.oev?.oevHalt) && (() => {
        const vorschlagen = !section.haltestellenbereich && !section.haltestellenbereichNein && !!section.oev?.oevHalt
          && laengeM != null && laengeM <= HALTESTELLENBEREICH_MAX_M
        return (
          <div style={{ marginTop: 10 }}>
            {vorschlagen && (
              <div style={{ marginBottom: 8, padding: '8px 12px', borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe',
                            color: '#1e3a8a', fontSize: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ flex: '1 1 260px' }}>
                  <strong>Vorschlag Haltestellenbereich:</strong> Die Haltestelle{section.oev?.oevHaltName ? ` «${section.oev.oevHaltName}»` : ''} liegt
                  in diesem Abschnitt, und er ist nur {numDE(Math.round(laengeM!), 0)} m lang (höchstens {HALTESTELLENBEREICH_MAX_M} m). Die
                  Haltestelle prägt ihn; dann zählt für die Note allein die Haltestelle.
                </span>
                <button type="button" onClick={() => onChange({ haltestellenbereich: true })}
                        style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}>
                  Als Haltestellenbereich bewerten
                </button>
                <button type="button" onClick={() => onChange({ haltestellenbereichNein: true })} style={kleinKnopfStyle}>
                  Nein
                </button>
              </div>
            )}
            <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 14, color: 'var(--text)' }}>
              <input type="checkbox" checked={!!section.haltestellenbereich}
                     onChange={e => onChange({ haltestellenbereich: e.target.checked || undefined })} style={{ marginTop: 3 }} />
              <span>
                <strong>Haltestellenbereich</strong>: Die Haltestelle prägt den Abschnitt.
                {section.haltestellenbereich && (
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted-strong)' }}>
                    Bewertet wird je Seite mit Haltestelle nur der Haltestellentyp gegen die Lösung, die der Masterplan verlangt
                    (ÖV-Angebot × Routentyp, Anwendungshilfe Haltestellen): erfüllt Note 6 (minus Abzug für eine zu schmale
                    Velofläche), nicht erfüllt Note {HALTESTELLENBEREICH_NICHT_ERFUELLT}, Kaphaltestelle an einer Tramhaltestelle
                    Note 1. Führungsform, DTV, Tempo und Parkierung zählen auf dieser Seite nicht.
                  </span>
                )}
              </span>
            </label>
          </div>
        )
      })()}
      </Klappe>

      {/* Eingaben — Gruppe 3: Seiten (Fahrtrichtungen). Seite A = Fahrtrichtung entlang der
          Strecke (auf einer Einbahn: die des Verkehrs), Seite B = Gegenrichtung. Sind beide gleich,
          steht ein gemeinsamer Kasten da; sonst je ein Kasten, und Seite B zeigt ihren Zustand
          (eigene Werte / nicht bewertet). Die Knöpfe stehen in den Kopfzeilen und nennen Seite B
          ausdrücklich. Seit 15.10.2026 — vorher eine Dreierwahl «Beide Seiten gleich / Seiten
          verschieden / Nur Seite A», in der Seite B nur verneint vorkam: Der Weg zu ihrer
          Erfassung war nicht zu finden. */}
      <Klappe titel="Seiten (Fahrtrichtungen)" stil={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
      <div>
        <div style={{ fontSize: 12, color: 'var(--text-muted-strong)' }}>
          Seite A in Fahrtrichtung der Strecke, Seite B die Gegenrichtung
          <Info text={`Seite A ist die Fahrtrichtung entlang der Strecke, Seite B die Gegenrichtung. Die Note des Abschnitts ist die schlechtere der bewerteten Seiten.${hatMarker && section.peilungA != null ? ' Der Pfeil am Karten-Marker zeigt die Fahrtrichtung der Seite A.' : ''}`} />
        </div>
        {/* OSM: Radweg als eigener Weg neben der Strasse (seit 21.10.2026): nur Hinweis, die Führungsform bleibt */}
        {section.parallelWeg && (section.parallelWeg.a != null || (beide && section.parallelWeg.b != null)) && (
          <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, fontSize: 12, background: '#f5f3ff', border: '1px solid #ddd6fe', color: '#4c1d95' }}>
            <strong>OSM:</strong> {section.parallelWeg.a != null && (!beide || section.parallelWeg.b == null || section.parallelWeg.a === section.parallelWeg.b)
              ? `Die Führungsform${beide && section.parallelWeg.b === section.parallelWeg.a ? ' beider Seiten' : ' der Seite A'} stammt aus dem parallelen Weg OSM way ${section.parallelWeg.a}`
              : section.parallelWeg.a != null
                ? `Die Führungsform der Seite A stammt aus dem parallelen Weg OSM way ${section.parallelWeg.a}, die der Seite B aus OSM way ${section.parallelWeg.b}`
                : `Die Führungsform der Seite B stammt aus dem parallelen Weg OSM way ${section.parallelWeg.b}`}
            {' '}(Radweg neben der Strasse, in OSM als eigener Weg erfasst). Der Weg ist auf der Karte abgewählt; ihn anwählen macht ihn wieder zu einem eigenen Abschnitt.
          </div>
        )}
        {section.radwegSeparat && !section.parallelWeg && (section.radwegSeparat.a || (beide && section.radwegSeparat.b)) && (
          <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, fontSize: 12, background: '#f5f3ff', border: '1px solid #ddd6fe', color: '#4c1d95' }}>
            <strong>OSM:</strong> Auf {section.radwegSeparat.a && beide && section.radwegSeparat.b ? 'beiden Seiten' : `Seite ${section.radwegSeparat.a ? 'A' : 'B'}`} ist
            der Radweg als eigener Weg neben der Strasse erfasst. Die Führungsform setzt der Rechner daraus nicht: Oft liegt der Radweg nur
            an einer Haltestelle neben der Strasse (Veloumfahrung). Bitte am Luftbild prüfen und die Führungsform von Hand wählen.
          </div>
        )}
        {/* Luftbild-Hinweis: nur Funde, nie «nicht erkannt» (ein fehlender Fund sagt wenig). */}
        {(lbHinweis.a || lbHinweis.b) && (
          <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, fontSize: 12,
                        background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a' }}>
            <div>
              <strong>Luftbild:</strong> Velostreifen erkannt auf {lbSeiten.join(' und ')}. Das ist nur ein
              Hinweis aus einer automatischen Erkennung — bitte am Luftbild prüfen (Kartenhintergrund
              «{section.datenOrt?.stadt === 'bern' ? 'Luftbild Stadt Bern 2026' : 'Luftbild (SWISSIMAGE)'}»). Eine Breite liefert das Luftbild nicht.
            </div>
            <button type="button" onClick={() => onLuftbild(lbHinweis)}
                    style={{ marginTop: 6, border: '1px solid #93c5fd', background: '#fff', color: '#1e3a8a',
                             borderRadius: 8, padding: '5px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              {lbKnopf}
            </button>
            <div style={{ marginTop: 6, fontSize: 12, opacity: 0.8 }}>
              {LUFTBILD_ERKENNUNG_BILD[section.datenOrt?.stadt??''] ?? 'SWISSIMAGE © swisstopo'} · Erkennung: Modell remote_velo, ETH Zürich
            </div>
          </div>
        )}
      </div>

      {/* Beide Seiten gleich: EIN gemeinsamer Kasten, eine Erfassung für beide Fahrtrichtungen
          (beide Seiten in einem Schritt erfassen). Die Knöpfe zum
          Trennen stehen in seiner Kopfzeile und nennen Seite B ausdrücklich. */}
      {seitenModus === 'gleich' && (
        <div style={seiteKastenStyle}>
          <div style={kastenKopfStyle}>
            <span style={{ ...seiteTitelStyle, marginBottom: 0 }}>
              Seite A und Seite B{rA ? ` · Richtung ${rA} und Richtung ${rB}` : ''}
            </span>
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => seitenModusSetzen('verschieden')} style={kleinKnopfStyle}>
              Seite B anders erfassen
            </button>
            <button type="button" onClick={() => seitenModusSetzen('eine')} style={kleinKnopfStyle}>
              Seite B nicht bewerten
            </button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted-strong)', marginBottom: 8 }}>
            Gilt für beide Fahrtrichtungen, mit einer gemeinsamen Note.
          </div>
          <SeiteFelder felder={seiteA(section)} quelle={{ ist: q.ist, breite: q.breite, parkenRechts: q.parkenRechts, oevTakt: q.oevTakt }}
                       quellen={{ist:<FeldQuellen s={section} feld="a.ist" aendern={onChange} fallback={<QuelleChip q={q.ist}/>}/>,breite:<FeldQuellen s={section} feld="a.breite" aendern={onChange} fallback={<QuelleChip q={q.breite}/>}/>}} onChange={aendereA} city={city} oevAngebot={section.oevAngebot}
                       onMessen={onMessen && (() => onMessen('A'))} typAngenommen={!!section.hsTypAngenommen?.a}
                       onTypBestaetigt={() => onChange({ hsTypAngenommen: { ...section.hsTypAngenommen, a: false } })} />
        </div>
      )}

      {/* Seiten getrennt: Seite A (immer bewertet) … */}
      {seitenModus !== 'gleich' && (
      <div style={seiteKastenStyle}>
        <div style={kastenKopfStyle}>
          <span style={{ ...seiteTitelStyle, marginBottom: 0 }}>{titelA}</span>
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onTauschen} style={kleinKnopfStyle}
                  title="Seite A und Seite B vertauschen (die andere Fahrtrichtung wird Seite A)">
            ⇄ Seiten tauschen
          </button>
        </div>
        <SeiteFelder felder={seiteA(section)} quelle={{ ist: q.ist, breite: q.breite, parkenRechts: q.parkenRechts, oevTakt: q.oevTakt }}
                     quellen={{ist:<FeldQuellen s={section} feld="a.ist" aendern={onChange} fallback={<QuelleChip q={q.ist}/>}/>,breite:<FeldQuellen s={section} feld="a.breite" aendern={onChange} fallback={<QuelleChip q={q.breite}/>}/>}} onChange={aendereA} city={city} oevAngebot={section.oevAngebot}
                       onMessen={onMessen && (() => onMessen('A'))} typAngenommen={!!section.hsTypAngenommen?.a}
                       onTypBestaetigt={() => onChange({ hsTypAngenommen: { ...section.hsTypAngenommen, a: false } })} />
      </div>
      )}

      {/* … und Seite B mit eigenen Werten oder nicht bewertet */}
      {seitenModus !== 'gleich' && (
      <div style={seiteKastenStyle}>
        <div style={kastenKopfStyle}>
          <span style={{ ...seiteTitelStyle, marginBottom: 0 }}>{titelB}</span>
          {seitenModus === 'eine' && <QuelleChip q={q.richtung} />}
          <span style={{ flex: 1 }} />
          {seitenModus === 'verschieden' && (
            <>
              <button type="button" onClick={() => seitenModusSetzen('gleich')} style={kleinKnopfStyle}
                      title="Zurück zur gemeinsamen Erfassung: Seite B übernimmt wieder die Werte von Seite A, ihre eigenen Werte gehen verloren">
                Wie Seite A
              </button>
              <button type="button" onClick={() => seitenModusSetzen('eine')} style={kleinKnopfStyle}>
                Seite B nicht bewerten
              </button>
            </>
          )}
          {seitenModus === 'eine' && (
            <button type="button" onClick={() => onChange({ richtung: 'beide' })} style={kleinKnopfStyle}>
              Seite B bewerten
            </button>
          )}
        </div>
        {seitenModus === 'verschieden' && (
          <SeiteFelder felder={seiteB(section)} quelle={section.gegen!.quelle}
                       quellen={{ist:<FeldQuellen s={section} feld="b.ist" aendern={onChange} fallback={<QuelleChip q={section.gegen?.quelle.ist}/>}/>,breite:<FeldQuellen s={section} feld="b.breite" aendern={onChange} fallback={<QuelleChip q={section.gegen?.quelle.breite}/>}/>}} onChange={aendereB} city={city} oevAngebot={section.oevAngebot}
                       onMessen={onMessen && (() => onMessen('B'))} typAngenommen={!!section.hsTypAngenommen?.b}
                       onTypBestaetigt={() => onChange({ hsTypAngenommen: { ...section.hsTypAngenommen, b: false } })} />
        )}
        {seitenModus === 'eine' && (
          <div style={{ fontSize: 14, color: 'var(--text-muted-strong)' }}>
            Wird nicht bewertet{q.richtung === 'osm' ? ', weil OSM hier eine Einbahn kennt' : ''}. Die Note des
            Abschnitts ist die von Seite A.
          </div>
        )}
        {seitenModus === 'eine' && section.osmVeloGegenverkehr && (
          <div className="vrc-anleitung" style={{ marginTop: 8 }}>
            OSM: Einbahn mit Velogegenverkehr. Für die Gegenrichtung «Seite B bewerten» wählen und die
            Form angeben (z. B. «Einbahn mit Velogegenverkehr»).
          </div>
        )}
      </div>
      )}

      </Klappe>

      {/* Ergebnis je bewertete Seite (bei zwei Seiten mit Überschrift; die schlechtere ist massgebend) */}
      {ergebnis.seiten.map(se => (
        <div key={se.seite}>
          {ergebnis.seiten.length > 1 && (
            <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
                          fontSize: 14, fontWeight: 700, color: 'var(--text-strong)' }}>
              Ergebnis {se.seite === 'A' ? titelA : titelB}
              {ergebnis.massgebend === se.seite && (
                <span style={{ fontSize: 12, fontWeight: 700, color: '#b91c1c',
                               background: '#fee2e2', borderRadius: 999, padding: '2px 8px' }}>
                  massgebend für den Abschnitt
                </span>
              )}
            </div>
          )}
          <ErgebnisBox bewertung={se.bewertung} vergleich={se.vergleich} felder={se.felder} fehlt={se.fehlt} offen={se.offen}
                       routentyp={section.routentyp} city={city}
                       breitenQuelle={breitenQuelle(se.felder.ist)} />
        </div>
      ))}

      {/* OpenBikeSensor: gemessene Überholabstände — reine Zusatzinfo, kein Noteneinfluss.
          Auch „befahren, aber nicht überholt" (nur usage) wird gezeigt. Mit Stand des Exports:
          Die Werte sind ein gebündelter Snapshot, kein Live-Bezug (obs.ts). */}
      {section.obs && (section.obs.count > 0 || section.obs.usage > 0) && (
        <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 10,
                      background: '#f0f9ff', border: '1px solid #bae6fd', color: '#075985',
                      fontSize: 14 }}>
          {section.obs.count > 0 ? (
            <>
              <strong>OpenBikeSensor{obsStand ? ` (Export ${obsStand})` : ''}:</strong> Median Überholabstand{' '}
              <strong>{numDE(section.obs.median, 2)} m</strong>
              {' · '}{Math.round(100 * section.obs.below150 / section.obs.count)} % unter 1,5 m
              {' · '}n = {section.obs.count}
              {section.obs.usage > 0 && ` · ${section.obs.usage} Befahrungen`}
              <span style={{ opacity: 0.7 }}> (gemessene Werte, fliessen nicht in die Note ein)</span>
            </>
          ) : (
            <>
              <strong>OpenBikeSensor{obsStand ? ` (Export ${obsStand})` : ''}:</strong> befahren ({section.obs.usage} Befahrungen),
              aber keine Überholmessung aufgezeichnet
            </>
          )}
        </div>
      )}

      {/* Voraussetzungs-Checkliste für die Mischfläche Fuss/Velo (Q12) — reiner Hinweis */}
      {fussweg && (
        <div style={{ marginTop: 12, padding: '14px 16px', borderRadius: 10,
                      background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e' }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>
            ⚠ Mischfläche Fuss/Velo nur prüfen, wenn alle Voraussetzungen zutreffen:
          </div>
          <ul style={{ margin: '0 0 6px', paddingLeft: 20, fontSize: 14 }}>
            {FUSSWEG_VORAUSSETZUNGEN.map(v => <li key={v}>{v}</li>)}
          </ul>
          <div style={{ fontSize: 14 }}>
            Trifft eine Bedingung nicht zu, ist diese Führungsform i. d. R. nicht zulässig.
            <strong> Bei Gefälle ist besondere Vorsicht geboten</strong> (hohe Differenzgeschwindigkeit
            Velo ↔ Fuss).
          </div>
        </div>
      )}
      </>)}

      {/* Reiter «Planen»: Aufteilung planen — Städte mit aufteilung: true */}
      {mitReitern && tab === 'planen' && !section.aufteilung && (
        <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f0fdfa', border: '1px solid #99f6e4', fontSize: 14, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 220px' }}>{hatMarker
            ? 'Keine Planung für diesen Abschnitt. Ausgangslage ist der Querschnitt von heute.'
            : 'Zuerst einen Abschnitt auf der Karte wählen (Strasse antippen oder suchen, bei Bedarf «✂ Segment teilen», dann «Segmente in Strecke übernehmen»); sonst bleibt nur die Planung von Hand.'}
            {!hatMarker && kartenAktionen}</span>
          <button type="button" onClick={planenOeffnen}
                  style={{ border: 'none', background: 'var(--accent)', color: '#fff', borderRadius: 8, padding: '8px 14px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
            {hatMarker ? 'Aufteilung planen' : 'Von Hand planen'}
          </button>
          {/* seit 14.11.2026 (K4): immer verfügbar, auch ohne Vorschlag und vor einer Planung */}
          {hatMarker && (
            <button type="button" className="vrc-eigene-planung" onClick={eigenePlanungOeffnen}
                    title="Die Planung beginnt mit dem Querschnitt von heute (Muster: längstes Segment) und gilt als Planung von Hand; bestätigt zugleich den Querschnitt von heute"
                    style={{ border: '1px solid var(--accent)', background: '#fff', color: 'var(--accent)', borderRadius: 8, padding: '8px 14px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
              Eigene Planung erstellen
            </button>
          )}
        </div>
      )}
      {mitReitern && tab === 'planen' && hatMarker && section.aufteilung && (
        <PlanungsPlan section={section} bestand={bestand} onBestandLaden={onBestandLaden} segmentZeilen={segmentZeilen} segmentAv={segmentAv}
                      segmentNummern={segmentNummern} city={city} massstab={massstabPlan} onMassstab={onMassstabPlan} onHoverSegment={onHoverSegment} onBestandBericht={onBestandBericht} onFgs={onFgs} />
      )}
      {mitReitern && tab === 'planen' && (
        <AufteilungPlanen section={section} heute={ergebnis} city={city} rA={rA} rB={rB}
                          onChange={aufteilung => {
                            // «Planung verwerfen» löscht seit E6 (12.11.2026) auch die Wahl je Segment
                            onChange({ aufteilung, ...(aufteilung ? {} : { segmentPlanung: undefined }) })
                            if (!aufteilung) { av?.ausblenden(); onTab?.('bewerten') }
                          }} av={av}
                          onPlanungPatch={(patch, undo) => { if (undo) onUndoMerken?.(undo); onChange(patch) }}
                          onFahrbahnbreite={onFahrbahnbreite && (() => onFahrbahnbreite('plan'))} fbLaden={fbLaden}
                          onBericht={onBericht} onQuerschnitt={onQuerschnitt} ort={ort}
                          onTeileMessen={onMessen && section.candIds?.length
                            ? (teil, candId) => (candId != null && onSegmentTeileMessen ? onSegmentTeileMessen(candId, teil) : onMessen('A', true, teil)) : undefined}
                          kartenAktionen={hatMarker ? undefined : kartenAktionen}
                          segmente={hatMarker && segmenteHeute?.length ? segmenteHeute : undefined} segmentNummern={segmentNummern}
                          onHoverSegment={onHoverSegment}
                          onImBestand={hatMarker ? () => { onTab?.('bestand'); onBestandLaden?.() } : undefined}
                          onGesamtbreiteVerwerfen={section.gesamtbreite != null ? () => onChange({ gesamtbreite: undefined }) : undefined}
                          onHeuteBestaetigt={() => {
                            // Schritt 1 erledigt (seit 25.10.2026). Seit 14.11.2026 (Plan Ablauf Bestand/Planung K3, K3b): mit dem Stand des
                            // Bestands je Segment (heuteStand), damit «Planen» eine spätere Änderung nennt. Beim ersten Bestätigen beginnt die
                            // Planung mit dem Musterquerschnitt (längstes Segment), solange kein Vorschlag übernommen ist (in Schritt 1 lässt sich
                            // die Planung nicht bearbeiten); eine erneute Bestätigung lässt die Planung stehen (Entscheid 14)
                            // Seit 14.11.2026 (Plan Ablauf Bestand/Planung K4, Entscheid 16): ersetzt wird nur eine Planung im Zustand «start»
                            // (Kopie von heute), bei jeder Bestätigung, auch nach einer Änderung des Bestands; ein übernommener Vorschlag und eine
                            // eigene Planung bleiben (bis dahin: beim ersten Bestätigen jede Planung ohne Vorschlag)
                            const start = planStart?.() ?? startAufteilung(section, city, CITIES[city].breiten)
                            const neu = planungNachBestand(section.aufteilung, start, () => start)
                            onChange({ heuteBestaetigt: true, ...(segmenteHeute?.length ? { heuteStand: heuteStandVon(segmenteHeute) } : {}),
                              ...(neu !== section.aufteilung ? { aufteilung: neu } : {}) })
                          }} />
      )}
      </>)}
    </div>
  )
}

// ── CSV-Export: Datei-Download (Aufbau der Datei: csv.ts) ────────────────────
function downloadCsv(csv: string) {
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })  // BOM → Excel erkennt UTF-8
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `velocheck_${new Date().toISOString().slice(0, 10)}.csv`
  // Safari braucht das <a> im DOM, und das sofortige revoke bricht dort den Download ab —
  // deshalb anhängen und erst nach dem Klick-Tick aufräumen.
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url) }, 1000)
}

// ── Grundlagen und Quellen (seit 23.10.2026, quellen.ts) ─────────────────────
// Je gewählter Stadt: die allgemeinen Werke und die der Stadt, in zwei Gruppen (Vorgaben und Normen; Daten und Dienste).
// Je Eintrag: Name als Link (wo es eine öffentliche Adresse gibt), Titel, Herausgeber, Ausgabe, Ebene, Geltung (Stadt
// oder alle Städte) und wofür die App es braucht.
const FALL_LADEN_HINWEIS = 'Beim Laden einer Fall-Datei werden die Quellen neu abgerufen. Eigene Eingaben, bestätigte Werte und die Planung bleiben erhalten; bei bestätigten Angaben bleibt auch der damalige Quellenstand dokumentiert.'
const STADT_NAME: Record<Stadt, string> = { bern: 'Bern', zurich: 'Zürich', basel: 'Basel', luzern: 'Luzern' }
function QuellenTeil({ city, datenOrte }: { city: CityId; datenOrte: QuellenOrt[] }) {
  const gruppe = (g: QuellenGruppe, titel: string) => {
    const liste = g==='daten'?datenquellenFuer(datenOrte):quellenFuer(city, g)
    return (
      <div style={{ marginTop: 10 }}>
        <h3 style={{ fontSize: 14, margin: '0 0 6px', color: 'var(--text-strong)' }}>{titel}</h3>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
          {liste.map(q => (
            <li key={q.id} style={{ fontSize: 12, lineHeight: 1.45, paddingLeft: 10, borderLeft: '3px solid var(--border)' }}>
              <div>
                {q.url
                  ? <a href={q.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)', fontWeight: 700 }}>{q.name} ↗</a>
                  : <strong>{q.name}</strong>}
                {q.titel && <span style={{ color: 'var(--text-muted-strong)' }}> · {q.titel}</span>}
              </div>
              <div style={{ color: 'var(--text-muted)', fontSize: 12, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span>{q.herausgeber}{q.ausgabe ? ` · ${q.ausgabe}` : ''} · {q.ebene}</span>
                <span style={{ fontSize: 12, fontWeight: 700, borderRadius: 999, padding: '1px 7px',
                               background: q.staedte || q.gebiete ? '#dbeafe' : 'var(--border-subtle)', color: q.staedte || q.gebiete ? '#1e40af' : 'var(--text-muted-strong)' }}>
                  {q.gebietLabel ?? (q.staedte ? q.staedte.map(x => STADT_NAME[x]).join(', ') : g === 'daten' ? 'Schweiz / allgemein' : 'alle Städte')}
                </span>
              </div>
              <div style={{ color: 'var(--text)' }}>{q.verwendung}</div>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  return (
    <details id="quellen" className="vrc-klappe vrc-kachel">
      <summary>
        Grundlagen und Quellen ({STADT_NAME[city]})
      </summary>
      <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted-strong)' }}>
        Worauf sich Bewertung und Planung für {STADT_NAME[city]} stützen; die Grundlagen folgen dem Bewertungsstandard, die Datendienste dem tatsächlichen Ort.
        Standards einer Stadt gelten für deren eigene Projekte, Normen sind Fachregeln ohne Gesetzeskraft. Wo ein Werk eine
        öffentliche Adresse hat, führt der Name dorthin.
      </div>
      {gruppe('vorgabe', 'Vorgaben und Normen')}
      {gruppe('daten', 'Daten und Dienste')}
    </details>
  )
}

// ── Einstiegsseite ───────────────────────────────────────────────────────────
/** Aufklappbare Einstiegshilfe im Panel (Standard der Check-Apps): Schritte und Grenzen */
function SoFunktionierts() {
  return (
    <details className="hilfe vrc-klappe vrc-kachel">
      <summary>So funktioniert's</summary>
      <ol>
        <li><b>Stadt wählen:</b> oben auf der Karte. Sie bestimmt die Vorgaben der Bewertung.</li>
        {/* seit 13.11.2026: zwei Grundansichten */}
        <li><b>Bewerten oder Planen:</b> Der Schalter oben wählt die Ansicht. «Bewerten» zeigt nur, was die Note braucht. «Planen» zeigt
          je Abschnitt die Reiter Bestand, Bewerten und Planen. Umschalten verliert nichts; ein Fall mit Planung öffnet sich in «Planen».</li>
        <li><b>Strecke aufbauen:</b> auf die Karte klicken, oben eine Strasse suchen oder «Segmente im Kartenausschnitt laden». Linien per
          Klick an- und abwählen; «Segment teilen» schneidet ein langes Segment.</li>
        <li><b>Übernehmen:</b> Benachbarte gleiche Segmente werden zu Abschnitten.</li>
        {/* seit 13.11.2026: Ablauf in drei Schritten (Plan «Ablauf Bestand → Planung», X7) */}
        <li><b>Schritt 1, Bewerten</b> (Ansicht «Bewerten»): Kopfzeile oder Nummer auf der Karte öffnet einen Abschnitt. Tempo,
          Verkehrsmenge, Routentyp und je Seite Führungsform, Breite, Parkierung und Haltestelle prüfen. Die Herkunft steht am Chip; was
          nicht stimmt, lässt sich von Hand ändern, auch je Segment in der Klappe «Segmente». «📏 Am Luftbild messen» öffnet das Messwerkzeug der Karte; «übernehmen» schreibt die gemessene Breite ins Feld.
          Die Note rechnet sofort neu.</li>
        <li><b>Schritt 2, Bestand</b> (Ansicht «Planen», Reiter «Bestand»): Der Querschnitt von heute lässt sich je Segment Element für
          Element prüfen und mit 📏 an der amtlichen Vermessung und am Luftbild messen, ebenso Anfang und Ende einer
          Haltestellenmarkierung. Diese Werte gelten überall: im Bestandesplan, im Bericht, in der Note und als Grundlage von Vorschlag
          und Planung.</li>
        <li><b>Schritt 3, Planen</b> (Reiter «Planen»): den Vorschlag übernehmen oder «Eigene Planung erstellen». Die App prüft jedes
          Element gegen die Vorgaben und zeigt die Note neben der von heute. Bei mehreren Segmenten gilt die Planung als Konzept für den
          ganzen Abschnitt; jedes Segment bekommt es, wo es Platz hat, sonst eine Abweichung, die sich tauschen oder von Hand anpassen
          lässt. Eine kurze Engstelle wie eine Schutzinsel verhindert das Konzept nicht; sie steht als Hinweis und im Plan. Die Planung
          erscheint mit denselben Breiten im Kasten, in den Plänen und im Bericht.</li>
        {/* seit 13.11.2026, Plan «Drei Pläne», P6 */}
        <li><b>Pläne:</b> Bestandesplan im Reiter «Bestand», Übersichtsplan der Planung und Änderungsplan im Reiter «Planen», alle als
          Rollenblatt druckbar.</li>
        <li><b>Ergebnis lesen:</b> Vorne steht der Erfüllungsgrad, dahinter die Note von 1 bis 6. Es zählt die schlechtere Seite, für die Strecke
          der schlechteste Abschnitt. «Wie die Beurteilung entsteht» zeigt jeden Abzug.</li>
        <li><b>Sichern:</b> Eingaben merkt sich der Browser, bis du «Karte leeren» wählst. «Fall speichern» sichert sie als Datei, «Bericht / PDF»
          (Ansicht «Planen») druckt den Bericht einer Planung.</li>
      </ol>
      <p className="klein">Weitere Erklärungen stehen bei den Zeichen «i», in den Tooltips und unter «Grundlagen und Quellen».</p>
      <p><b>Grenzen</b></p>
      <ul>
        <li>Daten aus OpenStreetMap und den städtischen Geoportalen haben ihren eigenen Stand; fehlende oder falsche Angaben
          müssen von Hand korrigiert werden.</li>
        <li>Die Bewertung ist eine Einordnung nach städtischen Vorgaben, keine Beurteilung vor Ort.</li>
      </ul>
    </details>
  )
}

/** Kachel der Startseite (wie fgsCheck und SichtweitenCheck): Bild, Titel, kurzer Text, öffnet in einem neuen Tab */
function Querverweis({ href, bild, titel, text }: { href: string; bild: string; titel: string; text: string }) {
  return (
    <a className="start-kachel" href={href} target="_blank" rel="noopener noreferrer">
      <img src={import.meta.env.BASE_URL + bild} alt="" width={56} height={56} />
      <span>
        <span className="start-kachel-titel">{titel}&nbsp;↗</span><br />
        <span className="start-kachel-text">{text}</span>
      </span>
    </a>
  )
}

function Landing({ onStart }: { onStart: () => void }) {
  return (
    <main className="start">
      <img className="start-logo" src={import.meta.env.BASE_URL + 'logo.svg'} alt="" aria-hidden="true"
           title="Zur Bewertung und Planung" onClick={onStart} />
      <h1 className="start-titel">VeloroutenCheck</h1>
      <p className="start-untertitel">Qualität der Veloinfrastruktur <span className="marke">v{__APP_VERSION__}</span></p>
      <div className="start-knopf-zeile">
        <button className="start-knopf" onClick={onStart}>Zur Bewertung und Planung →</button>
      </div>
      <p>
        <b>Funktion:</b> VeloroutenCheck bewertet Velostrecken nach städtischen Vorgaben. Die Strecke wählst du auf
        der Karte. Sie wird in Abschnitte gegliedert, und jeder Abschnitt erhält eine Note für beide Fahrtrichtungen.
      </p>
      <p>
        Der Querschnitt einer Strasse lässt sich neu aufteilen, mit Fahrspuren, Velostreifen, Parkierung, Trottoirs und Haltestelle.
        Jedes Element wird gegen die Vorgaben der Stadt geprüft; wo eine Stadt kein Mass nennt, gilt das Berner, mit Hinweis. Die
        Note der Planung steht neben der von heute. Eine Skizze zeigt beide Querschnitte; der Bericht lässt sich als PDF drucken.
      </p>
      <p>
        <b>Daten:</b> Die App nutzt OpenStreetMap, die Geoportale der Städte und Daten des Bundes, unter anderem zu Führungsform, Tempo,
        Verkehrsmenge und Routentyp. Welche Quellen genutzt werden, hängt vom Ort ab und steht in der App unter «Datenquellen und
        Ladezustand». Breiten lassen sich zum Beispiel am Luftbild messen. In Bern, Zürich und Basel weist zudem eine automatische
        Luftbild-Erkennung (Modell der ETH Zürich) auf Velostreifen hin, die in den Daten fehlen.
      </p>
      <p>
        <b>Bewertungsgrundlage:</b> Bewertet und geplant wird in Zürich, Basel und Luzern nach den städtischen Velostandards, überall
        sonst nach dem Masterplan Veloinfrastruktur der Stadt Bern. Entspricht die vorhandene Führungsform nicht dem vorgesehenen Soll-Zustand, wird
        berücksichtigt, wie stark sich dies auf das subjektive Sicherheitsgefühl auswirkt. Grundlage
        dafür sind die Feel-Safe-Werte aus der{' '}
        <a href="https://radwege-check.de/auswertung/"
           target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>
          radwege-check-/FixMyCity-Befragung
        </a>{' '}in Berlin.
      </p>
      <p>
        Eine eigene Bildumfrage mit 5&nbsp;900 Bewertungen zu 51 Berner Szenen hat diese Werte
        überprüft: Die Rangfolge der Führungsformen bestätigt sich, und breitere Velostreifen werden
        als sicherer bewertet.
      </p>
      <p><b>Die App ersetzt keine Beurteilung vor Ort.</b></p>

      {/* Ergebnisbericht der Berner Bildumfrage (22.09.2026), danach die anderen Rechner */}
      <Querverweis href="https://github.com/pnfzygrzgf-svg/VeloroutenCheck/blob/main/docs/09_Umfrage_Subjektive_Sicherheit_Bern_2026/Subjektive_Sicherheit_auf_Berner_Velorouten.pdf"
        bild="umfrage.jpg" titel="Subjektive Sicherheit auf Berner Velorouten" text="Ergebnisbericht der Bildumfrage 2026 (PDF)." />
      <Querverweis href="https://fgscheck.ch/" bild="fgscheck.svg" titel="fgsCheck"
        text="Sichtprüfung an Fussgängerstreifen." />
      <Querverweis href="https://sichtweitencheck.ch/" bild="sichtweitencheck.svg" titel="SichtweitenCheck"
        text="Sichtprüfung an Knoten und Grundstückzufahrten." />
      <Querverweis href="https://knotencheck.ch/" bild="knotencheck.png" titel="KnotenCheck"
        text="Werkzeug zur Leistungsbeurteilung von Knoten innerorts." />

      {/* Unterstützen (Ko-fi, 31.10.2026): auf der Startseite als eigene Karte, sichtbarer als in der Fusszeile */}
      <div className="start-spende">
        <div className="start-spende-text">
          <div className="start-spende-titel">VeloroutenCheck unterstützen</div>
          <div className="start-spende-hinweis">
            Der Rechner ist frei nutzbar und quelloffen. Wer die Weiterentwicklung unterstützen möchte, kann über
            Ko-fi spenden.
          </div>
        </div>
        <a className="start-spende-knopf" href="https://ko-fi.com/pnfzygrzgfsvg" target="_blank" rel="noopener noreferrer">
          Über Ko-fi unterstützen ↗
        </a>
      </div>

      <div className="start-daten">
        <div className="start-daten-titel">Datenspeicherung</div>
        <div>Alle Berechnungen laufen im Browser. Eingaben und Ergebnisse werden an keinen Server übermittelt.</div>
        <ul>
          <li>Eingaben merkt sich der Browser (lokaler Speicher), damit sie das Neuladen oder Schliessen des Tabs überstehen;
            «Karte leeren» löscht sie. Auf einem fremden Gerät darum am Ende leeren. Die Fall-Datei, der CSV-Export und der
            PDF-Bericht werden lokal gespeichert, ohne Upload.</li>
          <li>Für Karte, Rechnung und Bericht fragt die App den Kartenausschnitt bzw. die Lage des Abschnitts bei swisstopo,
            geodienste.ch, OpenStreetMap (Overpass) und den Geodatendiensten der Städte ab; gesendet werden Koordinaten und
            Kennungen der Dienste, keine Eingaben. Den Suchbegriff der Strassensuche erhält swisstopo; der eigene Standort bleibt
            im Browser. Die Dienste sehen technisch die IP-Adresse. Die Links «Street View ↗» öffnen Google Maps erst auf Klick;
            dabei gehen die Koordinaten an Google. Beim Wechsel zu einem anderen Rechner geht nur die Lage mit. Die vollständige Liste der Dienste steht in der App unter «Datenschutz».</li>
          <li>Nutzungsstatistik: Seitenaufrufe werden mit GoatCounter gezählt, ohne Cookies und ohne Speicherung der
            IP-Adresse. GitHub Pages protokolliert Zugriffe wie jeder Webserver.</li>
        </ul>
      </div>
      <footer className="start-fuss">
        VeloroutenCheck v{__APP_VERSION__} · Code unter{' '}
        <a href="https://opensource.org/license/mit" target="_blank" rel="noopener noreferrer">MIT</a>, eigene Inhalte unter{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
        {' '}(eingebundene Daten behalten ihre eigenen Lizenzen) ·{' '}
        <a href="https://github.com/pnfzygrzgf-svg/VeloroutenCheck" target="_blank" rel="noopener noreferrer">Quellcode auf GitHub</a>
        {' '}· <a href="https://ko-fi.com/pnfzygrzgfsvg" target="_blank" rel="noopener noreferrer">Unterstützen ↗</a>
      </footer>
    </main>
  )
}

// AV-Ausschnitt (LV95-Mitte und Halbseite) für ein Rechteck in Grad: deckt das Rechteck mit 20 m
// Rand, mindestens ±120 m, höchstens ±300 m (Fair Use von geodienste.ch, Antwortgrösse).
function avAusschnitt(s: number, w: number, n: number, o: number): { e: number; n: number; r: number } {
  const [ea, na] = zuLv95(s, w), [eb, nb] = zuLv95(n, o)
  const r = Math.min(300, Math.max(120, Math.max(Math.abs(eb - ea), Math.abs(nb - na)) / 2 + 20))
  return { e: (ea + eb) / 2, n: (na + nb) / 2, r }
}

// Formen, deren Breite die ganze Fläche von Kante zu Kante ist (Messart «Ganze Fläche», seit 20.10.2026)
const FLAECHEN_FORMEN: IstFuehrungsform[] = ['Velostrasse', 'Fussweg Velo gestattet', 'Kombinierter Fuss-/Radweg', 'Zweirichtungsradweg', 'Radweg abgesetzt']
// Breite am Luftbild messen: Zustand der laufenden Messung.
interface QsAufnahme {
  secId: number
  titel: string
  achsen: P[][]                                   // Achsen des Abschnitts in Richtung der Seite A (LV95)
  flaechen: AvFlaeche[]                           // AV-Flächen (Einrasten, Vorbelegung der Art)
  laden: boolean
  fehler?: string
  linie?: { c: P; r: P }                          // Querlinie: Fusspunkt am ersten Punkt, Richtung zur Seite A
  grenzen?: number[]                              // Schnitte der Querlinie mit AV-Kanten (Lagen)
  lagen: number[]                                 // gesetzte Punkte auf der Querlinie, aufsteigend (Rand B → Rand A)
  klicks: number[]                                // dieselben in Klickreihenfolge (für «Letzten Punkt entfernen»)
  arten: (QsArt | undefined)[]                    // gewählte Art je Stück (undefined = nach der AV; GANZ = Ganzer Querschnitt)
  haltestelle: boolean                            // Insel = Wartebereich der Haltestelle
  ziel: 'heute' | 'plan' | 'beides'               // wohin «Übernehmen» schreibt (Schalter in der Leiste, seit 22.10.2026)
  mkLaden?: boolean                               // Markierungen im Luftbild werden gesucht (seit 25.10.2026)
  mkText?: string                                 // Ergebnis der Suche (Hinweis in der Leiste)
  // Querschnitt je Segment (seit 12.11.2026, Etappe E5): das Segment ergibt sich aus der Station des ersten Klicks
  // (segmentVon) oder ist gewählt (Reiter «Bestand», Auswahl in der Leiste); «als heute» schreibt in dessen SegmentHand.querschnitt.
  // Seit 14.11.2026 (Entscheid 6) nur noch je Segment; «für den ganzen Abschnitt» (Section.querschnittHeute) entfällt
  segmentVon?: (p: P) => number | null
  candId?: number
}
interface Messung {
  secId: number
  seite: 'A' | 'B'
  titel: string                                   // «Abschnitt 2, Seite A»
  modus: 'kante' | 'flaeche' | 'hand'             // ab AV-Bordsteinkante | ganze Fläche Kante–Kante | zwei Punkte von Hand
  kanten: Kante[]                                 // Bordsteinkanten der amtlichen Vermessung (LV95)
  geladen?: { e: number; n: number; r: number }   // Mitte und Halbseite des geladenen AV-Ausschnitts
  laden: boolean
  fehler?: string
  punkte: P[]                                     // gesetzte Punkte (zwei Punkte von Hand)
  ergebnis?: { breite: number; von: P; bis: P }   // Messlinie Bordsteinkante → Markierung
  // Teil für Teil in die Planung messen: jede Messung wird ein neues Teil (teilArt) oder die
  // Breite eines bestehenden (teilNr); das Werkzeug bleibt offen bis «Fertig»
  plan?: boolean
  ziel?: 'plan' | 'heute'                         // in die Planung oder in den Querschnitt von heute eines Segments (seit 14.11.2026 nur mit segment)
  teilArt?: TeilArt
  teilNr?: number
  an?: number                                     // Einfügestelle des neuen Elements (Index in der Liste); fehlt = ganz rechts (Rand A)
  wie?: 'neu' | 'teil' | 'fahrbahn'               // was mit der Messung geschieht: neues Element, Breite eines Elements ersetzen oder Fahrbahnbreite
  // Messung in ein Feld der Segmenttabelle (seit 12.11.2026): Breite der Führungsform je Way-Seite oder die Insel von Hand;
  // 'querschnitt' (seit 12.11.2026, Etappe E5): Element für Element in den Querschnitt von heute DIESES Segments
  // (SegmentHand.querschnitt), mit plan/ziel 'heute'/teilNr wie beim Abschnitt; 'plan' (seit Etappe E8): in die Planung dieses
  // Segments von Hand (Section.segmentPlanung[candId].aufteilung), mit plan/ziel 'plan'
  segment?: { candId: number; way: 'rechts' | 'links'; ziel: 'querschnitt' | 'plan'; nr?: string }
  // Haltestellenmarkierung (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): Anfang und Ende als zwei Punkte (modus 'hand'), je an der
  // AV-Bordkante gefangen, sonst am Klickpunkt (kante je Punkt, für den Vermerk «ohne AV-Kante»); seite: in der Segmenttabelle gewählte
  // Seite (Hinweis, wenn die Punkte auf der anderen liegen); ersetzt: Kennung der Messung, die «neu messen» ersetzt; ohneAv: Stadt ohne AV
  halt?: { kante: boolean[]; seite?: 'A' | 'B'; ersetzt?: string; ohneAv?: boolean }
}
/** Feld der Segmenttabelle, das 📏 misst (seit 17.11.2026 mit dem Messwerkzeug der Karte, App.segmentMessen) */
export type SegmentMessZiel = 'breite' | 'inselBreite' | 'inselLaenge' | 'trottoir'

export default function App() {
  const [sections, setSections] = useState<Section[]>([defaultSection()])
  const [street, setStreet] = useState('')
  const [osmBusy, setOsmBusy] = useState(false)
  const [osmMsg, setOsmMsg] = useState('')
  const [osmKind, setOsmKind] = useState<'info' | 'ok' | 'error'>('info')  // Meldungstyp für Styling
  // Statusmeldung mit Typ setzen (info = neutral/Laden, ok = Erfolg, error = Fehler).
  const setMsg = (text: string, kind: 'info' | 'ok' | 'error' = 'info') => {
    setOsmMsg(text); setOsmKind(kind)
  }
  // Link aus einem anderen Rechner: Herkunft melden; die Karte nimmt den Ort nur beim ersten Öffnen
  const fokusRef = useRef(UEBERGABE?.ort ?? null)
  // gemerkter Fall kommt zurück: Karte und Suchgebiet bleiben am Ort des Links
  const ortBehalten = useRef(!!UEBERGABE?.ort)
  // Der rote Kreis gehört zum gelben Feld: weg mit dessen ✕ oder von selbst nach RING_MS (auch wenn eine andere Meldung das Feld ersetzt hat)
  const herkunftRef = useRef('')
  const [ringAn, setRingAn] = useState(!!UEBERGABE?.ort)
  useEffect(() => {
    const h = uebergabeText(UEBERGABE)
    if (!h) return
    herkunftRef.current = UEBERGABE?.ort ? `${h} Der rote Kreis auf der Karte zeigt die Stelle.` : h
    setMsg(herkunftRef.current, UEBERGABE?.fehler ? 'error' : 'info')
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!ringAn) return
    const t = setTimeout(() => setRingAn(false), RING_MS)
    return () => clearTimeout(t)
  }, [ringAn])
  // Das gelbe Feld verschwindet von selbst; Fehler bleiben länger, während des Ladens bleibt es stehen
  useEffect(() => {
    if (!osmMsg || osmBusy) return
    const t = setTimeout(() => setOsmMsg(''), osmMsg === herkunftRef.current ? RING_MS : osmKind === 'error' ? 15000 : 8000)
    return () => clearTimeout(t)
  }, [osmMsg, osmKind, osmBusy])
  const [gebiet, setGebiet] = useState<Suchgebiet>(START_GEBIET)
  const datenCfg = gebiet === 'schweiz' ? SCHWEIZ : CITIES[gebiet]
  const [city, setCity] = useState<CityId>(START_GEBIET === 'schweiz' ? 'bern' : START_GEBIET)               // gewählte Stadt → Datenquellen/Beschriftung
  const cityCfg = CITIES[city]
  // OBS-Snapshot der Stadt (bis ~2,7 MB) im Hintergrund vorwärmen, sobald die Stadt feststeht —
  // damit der erste Strassen-Load nicht am Download/Parsen hängt (Cache in obs.ts; enrichObs([]) lädt nur).
  // Erst im Rechner: die Einstiegsseite braucht die Snapshots nicht — dort wären es tote Downloads.
  const [cands, setCands] = useState<Cand[]>([])
  const [fitKey, setFitKey] = useState(0)   // +1 → Karte passt sich den Segmenten an (nur «Strasse laden»)
  const [stops, setStops] = useState<Stop[]>([])                  // ÖV-Haltestellen für Karten-Marker
  const [kartenHinweise, setKartenHinweise] = useState<string[]>([])
  const [ebenen, setEbenen] = useState<EbenenDaten>({})            // gelesene Objekte der Vorbelegung (Kartenebenen, seit 01.11.2026)
  // Stadtwechsel: geladene Segmente/Haltestellen UND Abschnitte verwerfen — die Abschnitte tragen
  // Quellen/Annahmen der alten Stadt (z. B. Bern-DTV-Annahme, Geoportal-Chips) und wären in der
  // neuen Stadt still falsch etikettiert.
  const wechsleStadt = (c: CityId) => {
    if (c === city) return
    setCity(c)
    setMsg('Bewertungsstandard geändert. Ort, Daten und eigene Eingaben bleiben erhalten.')
  }
  const wechsleGebiet = (g: Suchgebiet) => {
    setGebiet(g); setStreet('')
    if (!sections.some(s => s.candIds?.length || s.ist || Number.isFinite(s.dtv))) setCity(g === 'schweiz' ? 'bern' : g)
  }
  // Herkunft der massgeblichen Breiten-Vorgabe eines Abschnitts: stadtspezifischer Standard,
  // wenn die Stadt für diese Führungsform/diesen Routentyp einen Wert liefert — sonst Masterplan Bern.
  const breitenQuelleFuer = (ist: IstFuehrungsform | '', routentyp: Routentyp | ''): string => {
    const ov = cityCfg.breiten?.[ist as IstFuehrungsform]
    const feld = (routentyp || 'Velohauptroute') === 'Veloroute' ? 'minimal' : 'optimal'
    return ov && ov[feld] != null && cityCfg.breitenQuelle ? cityCfg.breitenQuelle : 'Masterplan Bern'
  }
  const [hoverSec, setHoverSec] = useState<number | null>(null)   // gehoverter Abschnitt (für Karten-Highlight)
  const [hoverCand, setHoverCand] = useState<number | null>(null) // gehovertes Segment in der Segmentliste eines Abschnitts
  // Einstiegsseite ↔ Rechner; Deep-Link über #rechner.
  const [view, setView] = useState<'home' | 'rechner'>(() =>
    typeof location !== 'undefined' && location.hash === '#rechner' ? 'rechner' : 'home')
  // GoatCounter: Rechner-Aufruf als eigenen Pfad zählen (zusätzlich zum auto-gezählten Seitenaufruf).
  const zaehleRechner = () => (window as unknown as {
    goatcounter?: { count?: (o: { path: string; title?: string; event?: boolean }) => void }
  }).goatcounter?.count?.({ path: '/rechner', title: 'Rechner', event: false })
  const go = (v: 'home' | 'rechner') => {
    setView(v)
    if (typeof location !== 'undefined') {
      if (v === 'rechner') location.hash = 'rechner'
      // Zurück zur Startseite ohne History-Eintrag und ohne «#»-Rest in der URL:
      else history.replaceState(null, '', location.pathname + location.search)
    }
    if (v === 'rechner') zaehleRechner()
  }
  // Vor/Zurück-Navigation (Hash) berücksichtigen.
  useEffect(() => {
    const onHash = () => setView(location.hash === '#rechner' ? 'rechner' : 'home')
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  // Direkt-Aufruf via #rechner einmalig zählen (best effort; count.js lädt asynchron).
  useEffect(() => { if (view === 'rechner') zaehleRechner() }, [])  // eslint-disable-line react-hooks/exhaustive-deps
  // (Fortsetzung des Vorwärmens von oben — steht hier, weil `view` erst jetzt deklariert ist.)
  useEffect(() => {
    if (view === 'rechner' && datenCfg.obsFile) void enrichObs([], datenCfg.obsFile).catch(() => {})
  }, [view, datenCfg.obsFile])
  // Lokalen Velostreifen-Snapshot (falls vorhanden) ebenso vorwärmen; fehlt er (öffentlicher Build) → no-op.
  useEffect(() => {
    if (view === 'rechner' && datenCfg.velostreifenFile) void enrichVelostreifen([], datenCfg.velostreifenFile).catch(() => {})
  }, [view, datenCfg.velostreifenFile])
  // Luftbild-Snapshot (Bern, Zürich, Basel) ebenso vorwärmen.
  useEffect(() => {
    if (view === 'rechner' && datenCfg.luftbildFile) void enrichLuftbild([], datenCfg.luftbildFile).catch(() => {})
  }, [view, datenCfg.luftbildFile])
  const mapRef = useRef<import('leaflet').Map | null>(null)
  // Breitbild-Layout (Karte links, Panel rechts) schaltet rein per CSS (index.css, gleiche
  // Media-Query). Leaflet misst seine Containergrösse aber nur bei window-resize (trackResize)
  // nach — beim Wechsel zwischen den Layouts die Grösse deshalb ausdrücklich neu einlesen.
  // Die Karte bleibt dabei dieselbe Instanz (gleiche Stelle im React-Baum, kein Remount).
  useEffect(() => {
    if (view !== 'rechner') return
    const mq = window.matchMedia(BREIT_MQ)
    let raf = 0
    const neuMessen = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => mapRef.current?.invalidateSize()) }
    mq.addEventListener('change', neuMessen)
    return () => { mq.removeEventListener('change', neuMessen); cancelAnimationFrame(raf) }
  }, [view])
  // Breite des Panels im Breitbild: mit dem Trenner verschiebbar zwischen der
  // Standardbreite (Minimum) und der doppelten (höchstens 70 % des Fensters); im Planmodus (eine Planung offen)
  // automatisch breiter. Die gezogene Breite merkt sich der Browser je Modus (nur Bequemlichkeit, localStorage).
  const planModus = sections.some(s => s.aufteilung)
  const [panelBreite, setPanelBreite] = useState<{ normal?: number; plan?: number }>(() => {
    try { return JSON.parse(localStorage.getItem('vrc.panelBreite') ?? '{}') ?? {} } catch { return {} }
  })
  const [fensterB, setFensterB] = useState(() => (typeof window === 'undefined' ? 1400 : window.innerWidth))
  useEffect(() => {
    const on = () => setFensterB(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  // ab 700 px (Desktop-Ansicht seit 28.10.2026) schmaler als 400 px, damit die Karte daneben Platz hat (768 px: 345 + 423)
  const panelMin = Math.min(Math.max(Math.min(400, 0.45 * fensterB), 0.34 * fensterB), 560)
  // der Karte bleiben mindestens 360 px (Tablet 768 px mit Planung: vorher Panel 538, Karte 230 px); ab 1200 px greift 70 %
  const panelMax = Math.max(panelMin, Math.min(2 * panelMin, 0.7 * fensterB, fensterB - 360))
  const panelW = Math.round(Math.min(panelMax, Math.max(panelMin,
    planModus ? panelBreite.plan ?? Math.min(panelMax, 1.6 * panelMin) : panelBreite.normal ?? panelMin)))
  // Höhe der Karte in der Mobile-Ansicht (seit 28.10.2026): Knopf ⇕ auf der Karte, Stufen in Prozent der Fensterhöhe;
  // der Browser merkt sich die Stufe (nur Bequemlichkeit)
  const KARTE_STUFEN = [30, 45, 70]
  const [karteStufe, setKarteStufe] = useState(() => {
    try { const v = Number(localStorage.getItem('vrc.karteStufe')); return KARTE_STUFEN.includes(v) ? v : 45 } catch { return 45 }
  })
  const karteStufeWeiter = () => setKarteStufe(v => {
    const neu = KARTE_STUFEN[(KARTE_STUFEN.indexOf(v) + 1) % KARTE_STUFEN.length]
    try { localStorage.setItem('vrc.karteStufe', String(neu)) } catch { /* ohne Speicher: nur für diese Sitzung */ }
    return neu
  })
  useEffect(() => {
    const raf = requestAnimationFrame(() => mapRef.current?.invalidateSize())
    return () => cancelAnimationFrame(raf)
  }, [panelW, karteStufe])
  const panelSetzen = (w: number | undefined, merken: boolean) => {
    setPanelBreite(prev => {
      const neu = { ...prev, [planModus ? 'plan' : 'normal']: w == null ? undefined : Math.round(Math.min(panelMax, Math.max(panelMin, w))) }
      if (merken) try { localStorage.setItem('vrc.panelBreite', JSON.stringify(neu)) } catch { /* ohne Speicher: nur für diese Sitzung */ }
      return neu
    })
  }
  const trennerZiehen = (ev: React.PointerEvent<HTMLDivElement>) => {
    ev.preventDefault()
    const el = ev.currentTarget
    el.setPointerCapture(ev.pointerId)
    el.classList.add('zieht')                     // eingefärbt, solange gezogen wird (index.css)
    const rand = el.parentElement!.getBoundingClientRect().right
    const move = (e: PointerEvent) => panelSetzen(rand - e.clientX, false)
    const up = (e: PointerEvent) => {
      el.classList.remove('zieht')
      panelSetzen(rand - e.clientX, true)
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up)
    }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up)
  }
  // Lade-Generation gegen Races: Stadtwechsel (und jeder neue Load) erhöht den Zähler; eine
  // hängige await-Kette erkennt am veralteten Wert, dass ihr Ergebnis nicht mehr in den State
  // gehört, und verwirft es still. Das Stadt-Select ist während osmBusy zusätzlich gesperrt —
  // der Zähler ist der Gurt für alles, was daran vorbeikommt (z. B. langsame Anreicherung).
  const selCount = cands.filter(c => c.selected).length
  // Ist die Auswahl schon die Strecke? (nach «… in Strecke übernehmen» blieb der Text gleich.) Gleich =
  // dieselben Segmente wie in den Abschnitten; dann ist der Knopf erledigt, sonst übernimmt er die geänderte Auswahl neu
  const inStrecke = new Set(sections.flatMap(s => s.candIds ?? []))
  const auswahlUebernommen = selCount > 0 && inStrecke.size > 0 && cands.every(c => c.selected === inStrecke.has(c.id))
  const uebernehmenText = auswahlUebernommen ? `✓ ${segmente(selCount)} in der Strecke`
    : inStrecke.size > 0 && selCount > 0 ? `Geänderte Auswahl übernehmen (${segmente(selCount)})`
    : selCount ? `${segmente(selCount)} in Strecke übernehmen` : 'In Strecke übernehmen'
  const uebernehmenTitel = auswahlUebernommen ? 'Die gewählten Segmente sind übernommen. Segmente an- oder abwählen, um die Strecke zu ändern.'
    : inStrecke.size > 0 && selCount > 0 ? 'Bildet die Abschnitte aus der geänderten Auswahl neu; die Eingaben der Abschnitte bleiben, ein dazugewähltes Segment bekommt die des Abschnitts, in dem es aufgeht. Verlorene Eingaben (abgewählte Segmente) meldet die App; «Rückgängig» stellt sie wieder her.'
    : undefined

  // Aktueller Kandidaten-Stand für die async-Ketten (der State im Closure ist dort veraltet).
  const candsRef = useRef<Cand[]>([])
  candsRef.current = cands

  // Kandidaten anreichern: die UNABHÄNGIGEN Quellen (amtlich/Adapter, OpenBikeSensor, ÖV, Markierung)
  // laufen PARALLEL und werden je Kandidat einmalig zusammengeführt (Latenz = Maximum statt Summe).
  // Ein Fehler je Quelle ist isoliert — die Anreicherung ist Zusatz und darf den OSM-Import nie
  // verhindern. Aber er bleibt nicht mehr still: `fehler` nennt die Quellen, die nicht geantwortet
  // haben, und steht danach in der Statusmeldung.
  //   bestehende = schon geladene Kandidaten (Klick/Ausschnitt): OpenBikeSensor ordnet jedes
  //   Mess-Teilstück genau EINEM Segment zu — das geht nur über ALLE Segmente zusammen. `obs`
  //   gilt darum für bestehende UND neue Kandidaten und ersetzt deren bisherige Werte.
  const enrichStadt = async (c: Cand[], bestehh: Cand[], cfg: CityCfg): Promise<{
    cands: Cand[]; stops: Stop[]; obs: Map<number, ObsStats>; fehler: string[]; ebenen: EbenenDaten
  }> => {
    const fehler: string[] = []
    const neuIds = new Set(c.map(x => x.id))
    const alle = [...bestehh.filter(x => !neuIds.has(x.id)), ...c]
    const [ec, obs, oev, velo, luftbild, park, lbEbene, osmOev, velozaehlungen] = await Promise.all([
      cfg.enrichCands(c).catch((): Anreicherung => { fehler.push(cfg.attribution); return { cands: c, fehler: [] } }),
      cfg.obsFile
        ? enrichObs(alle, cfg.obsFile).catch(() => new Map<number, ObsStats>())
        : Promise.resolve(new Map<number, ObsStats>()),
      cfg.loadOev(c).catch((): LoadOevResult => { fehler.push('ÖV'); return { byId: new Map<number, OevInfo>(), stops: [], fehler: [] } }),
      cfg.velostreifenFile
        ? enrichVelostreifen(c, cfg.velostreifenFile).catch(() => new Map<number, VeloInfo>())
        : Promise.resolve(new Map<number, VeloInfo>()),
      cfg.luftbildFile
        ? enrichLuftbild(c, cfg.luftbildFile).catch(() => new Map<number, LuftbildInfo>())
        : Promise.resolve(new Map<number, LuftbildInfo>()),
      cfg.parkierung
        ? enrichParkierung(c, cfg.parkierung).catch(() => { fehler.push('Parkfelder'); return new Map<number, ParkInfo>() })
        : Promise.resolve(new Map<number, ParkInfo>()),
      cfg.luftbildFile ? luftbildEbene(c, cfg.luftbildFile).catch(() => [] as EbenenObjekt[]) : Promise.resolve([] as EbenenObjekt[]),
      cfg===CITIES.bern?loadOevFromOsm(c).catch(()=>null):Promise.resolve(null),
      ladeVelozaehlungen(c,c[0]?.datenOrt?.stadt??'schweiz'),
    ])
    // Gelesene Objekte für die Kartenebenen (ebenen.ts), über alle Ladungen gesammelt
    const geleseneEbenen = ebenenMischen({ ...ec.ebenen, luftbild: lbEbene, velozaehlungen:velozaehlungen.map(v=>({id:v.id,punkt:v.punkt,klasse:'velo',text:`${v.name}: ${v.datum}; ${v.hinweis}`})) }, oev.ebenen)
    fehler.push(...ec.fehler, ...oev.fehler)
    const bernById = new Map(ec.cands.map(x => [x.id, x.bern]))
    const cands = c.map(cand => {
      const v = velo.get(cand.id), lb = luftbild.get(cand.id), pk = park.get(cand.id)
      const bern = { ...bernById.get(cand.id), ...(oev.byId.get(cand.id) ?? {}),
                     ...(v ? { radstreifen: v } : {}), ...(lb ? { luftbild: lb } : {}), ...(pk ? { parken: pk } : {}) }
      const o = obs.get(cand.id)
      const out: Cand = { ...cand, osmOev: (osmOev??oev).byId.get(cand.id), velozaehlungen:velozaehlungen.filter(v=>distPointToLineM(v.punkt,cand.geom)<=40) }
      if (Object.keys(bern).length) out.bern = bern
      if (o) out.obs = o
      return out
    })
    return { cands, stops: oev.stops, obs, fehler, ebenen: geleseneEbenen }
  }
  const enrichAll = async (c: Cand[], bestehende: Cand[] = []) => {
    const generation = datenGeneration(), orte = await orteFuer(c)
    const leer = () => ({ cands: [] as Cand[], stops: [] as Stop[], obs: new Map<number, ObsStats>(), fehler: [] as string[] })
    if (generation !== datenGeneration()) return leer()
    const gruppen = new Map<Suchgebiet, Cand[]>()
    for (const cand of c) {
      const datenOrt = orte.get(cand.id) ?? { name: 'Ort unbekannt' }, g = datenOrt.stadt ?? 'schweiz'
      gruppen.set(g, [...(gruppen.get(g) ?? []), { ...cand, datenOrt }])
    }
    const bund = bundesquellen(c)
    const e6 = ladeE6Kontext([...gruppen.values()].flat())
    const verwerfen = () => { void Promise.allSettled([bund, e6]); return leer() }
    const alle: Cand[] = [], stops: Stop[] = [], obs = new Map<number, ObsStats>(bestehende.flatMap(c=>c.obs?[[c.id,c.obs] as [number,ObsStats]]:[])), fehler: string[] = []
    let gelesene: EbenenDaten = {}
    for (const [g, liste] of gruppen) {
      const cfg = g === 'schweiz' ? SCHWEIZ : CITIES[g]
      const basis = await enrichStadt(liste, bestehende.filter(c => (c.datenOrt?.stadt??'schweiz') === g), cfg)
      if (generation !== datenGeneration()) return verwerfen()
      const zusatz = await enrichE5(basis.cands, g)
      if (generation !== datenGeneration()) return verwerfen()
      alle.push(...zusatz.cands); stops.push(...basis.stops);for(const c of bestehende)if((c.datenOrt?.stadt??'schweiz')===g||liste.some(n=>n.id===c.id))obs.delete(c.id); basis.obs.forEach((v,k) => obs.set(k,v))
      fehler.push(...basis.fehler, ...zusatz.fehler)
      gelesene = ebenenMischen(gelesene, ebenenMischen(basis.ebenen, zusatz.ebenen))
    }
    const national = await bund
    const kontext = await e6
    if (generation !== datenGeneration()) return leer()
    gelesene = ebenenMischen(gelesene, kontext.ebenen)
    fehler.push(...national.fehler); gelesene = ebenenMischen(gelesene,national.ebenen)
    for (const c of alle) c.e5 = {belege:{},vorschlaege:[],...c.e5,hinweise:[...(c.e5?.hinweise??[]),...(c.datenOrt?.hinweis ? [c.datenOrt.hinweis] : []),...(national.hinweise.get(c.id)??[])]}
    fehler.push(...[...new Set(alle.flatMap(c => c.datenOrt?.hinweis && !c.datenOrt.gemeinden?.length ? [c.datenOrt.hinweis] : []))])
    const meldungen = ladeMeldungen(fehler, kontext.fehler)
    datenlaufUebernehmen(generation, () => {
      setEbenen(prev => ebenenMischen(prev, gelesene))
      setKartenHinweise(meldungen.kartenHinweise)
    })
    return { cands: alle, stops, obs, fehler: meldungen.fehler }
  }
  // Angereicherte Kandidaten in den State einspielen: neue je Id ersetzen (Auswahl erhalten),
  // OpenBikeSensor-Werte für ALLE setzen (neu verteilt, siehe enrichAll).
  const einspielen = (prev: Cand[], neu: Cand[], obs: Map<number, ObsStats>, obsAktiv: boolean): Cand[] => {
    const byId = new Map(neu.map(n => [n.id, n]))
    return prev.map(p => {
      const n = byId.get(p.id)
      const basis: Cand = n ? { ...n, selected: p.selected, ...(p.hand ? { hand: p.hand } : {}) } : { ...p }
      if (obsAktiv) { const o = obs.get(p.id); if (o) basis.obs = o; else delete basis.obs }
      return basis
    })
  }
  // Zusatz zur Statusmeldung, wenn Quellen nicht geantwortet haben.
  // Trägt ein Kandidat amtliche WERTE (nicht bloss den Prüfvermerk des DTV-Layers)?
  const hatAmtlich = (x: Cand) => !!x.bern && Object.keys(x.bern).some(k => k !== 'dtvGeprueft')
  // Haltestellen-Marker zusammenführen (nach Name+Position eindeutig).
  const mergeStops = (prev: Stop[], neu: Stop[]) => {
    const seen = new Set(prev.map(s => `${s.name}|${s.lat}|${s.lon}`))
    return [...prev, ...neu.filter(s => !seen.has(`${s.name}|${s.lat}|${s.lon}`))]
  }

  const fallInput = useRef<HTMLInputElement>(null)
  // Eingaben im Browser merken (fallMerken.ts). gesichertRef: Stand der Abschnitte, der in einer Datei liegt bzw. aus ihr bzw. dem
  // Browser kam; weicht er ab, fragt die App vor dem Ersetzen und warnt beim Schliessen
  const gesichertRef = useRef<Section[] | null>(null)
  const merkenBereit = useRef(false), merkenPruefung = useRef(false), merkenVoll = useRef(false)
  const fallSpeichern = () => {
    gesichertRef.current = sections
    const blob=new Blob([fallText({standard:city,gebiet,strasse:street,sections,cands,quellen:datenStaende()})],{type:'application/json'})
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`veloroutencheck_${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  // Ansicht für einen geladenen Fall (seit 13.11.2026): mit Planung «Planen», und die Abschnitte mit Planung gleich auf dem
  // Reiter «Planen» (abschnitteAktualisieren behält die Kennungen); sonst die gemerkte Ansicht. Nur gesetzt, nicht gemerkt.
  const ansichtVomFall = (f: Fall) => {
    const a = ansichtAbleiten(f.sections, ansichtLesen())
    setAnsicht(a)
    setPlanTab(a === 'planen' ? new Set(f.sections.filter(s => s.aufteilung).map(s => s.id)) : new Set())
  }
  const quellenAktualisieren = async (fall?: Fall, vorsatz = '') => {
    const geometrien=fall?.cands??cands,standard=fall?.standard??city
    const gen=quellenNeu();avCacheRef.current.clear();parkCacheRef.current.clear();nachgeladenRef.current.clear();avAusschnittLeeren();setSegmentAv(new Map());bestandOsmRef.current.clear()
    setOsmBusy(true);setMsg('Aktualisiere die verwendeten Quellen. Eigene und bestätigte Angaben bleiben erhalten.')
    setPlanAv(null);setEbenen({});setKartenHinweise([]);setStops([])
    if(fall){setCity(fall.standard);if(!ortBehalten.current)setGebiet(fall.gebiet);setStreet(fall.strasse)
      teilIdsReservieren(fall.cands.map(c=>c.id))}   // geladene Teile behalten ihre negativen Kennungen (seit 12.11.2026)
    try {
      const roh=await aktualisiereKandidaten(geometrien)
      const r=await enrichAll(roh)
      if(gen!==datenGeneration())return
      setCands(r.cands);setStops(r.stops)
      if(fall){const neu=abschnitteAktualisieren(fall.sections,r.cands,standard);gesichertRef.current=neu;setSections(neu)}else setSections(prev=>abschnitteAktualisieren(prev,r.cands,standard))
      if(ortBehalten.current)ortBehalten.current=false;else setFitKey(k=>k+1)
      setMsg(vorsatz+'Quellen neu geladen; eigene und bestätigte Werte sowie die Planung bleiben erhalten.'+fehlerText(r.fehler),r.fehler.length?'info':'ok')
    }catch(e){if(gen!==datenGeneration())return;setCands(geometrien)
      if(fall){const neu=abschnitteAktualisieren(fall.sections,[],standard);gesichertRef.current=neu;setSections(neu)}else setSections(prev=>abschnitteAktualisieren(prev,[],standard))
      setMsg(vorsatz+'Quellen konnten nicht vollständig aktualisiert werden. Nicht bestätigte automatische Werte bleiben offen: '+String(e),'error')}
    finally{if(gen===datenGeneration())setOsmBusy(false)}
  }
  useEffect(() => { if (view === 'rechner') fokusRef.current = null }, [view])
  // Beim Öffnen des Rechners den gemerkten Fall zurückholen; bis dahin nichts merken, sonst überschriebe der leere Anfangszustand ihn
  useEffect(() => {
    if (view !== 'rechner' || merkenPruefung.current) return
    merkenPruefung.current = true
    const text = fallGemerkt()
    const ohneFall = () => { merkenBereit.current = true; ortBehalten.current = false }
    if (!text) { ohneFall(); return }
    let f: Fall
    // Codeprüfung 16.11.2026 (VC5): ein ungültiger gemerkter Fall wird nicht mehr still gelöscht, sondern unter einem eigenen Schlüssel
    // gesichert und gemeldet (der Text lässt sich dort herauskopieren); erst dann wird der Platz frei
    try { f = fallLesen(text) } catch (err) {
      fallSichern(text); fallVergessen(); ohneFall()
      setMsg(`Die letzten Eingaben aus diesem Browser liessen sich nicht laden (${(err as Error).message}). Sie sind im Speicher des Browsers unter «${FALL_DEFEKT_SCHLUESSEL}» gesichert.`, 'info')
      return
    }
    // Link aus einem anderen Rechner, nur geladene Segmente ohne Eingaben: nichts, was es zurückzuholen gäbe; die Karte bleibt leer
    if (UEBERGABE?.ort && !hatEingaben(f.sections)) { ohneFall(); return }
    ansichtVomFall(f)
    void quellenAktualisieren(f, 'Letzte Eingaben aus diesem Browser wiederhergestellt. ').finally(() => { merkenBereit.current = true; ortBehalten.current = false })
  }, [view])   // eslint-disable-line react-hooks/exhaustive-deps
  const merkenJetzt = useRef(() => {})
  merkenJetzt.current = () => {
    if (!merkenBereit.current || osmBusy) return
    if (!hatEingaben(sections) && !cands.length) { fallVergessen(); return }
    const ok = fallMerken(fallText({ standard: city, gebiet, strasse: street, sections, cands, quellen: datenStaende() }))
    if (!ok && !merkenVoll.current) setMsg('Der Fall passt nicht in den Speicher des Browsers: bitte mit «Fall speichern» als Datei sichern.', 'info')
    merkenVoll.current = !ok
  }
  useEffect(() => { const t = setTimeout(() => merkenJetzt.current(), 800); return () => clearTimeout(t) }, [sections, cands, city, gebiet, street, osmBusy])
  // Schliessen und Neuladen: den letzten Stand sofort merken; der Browser warnt nur, wenn das Merken nicht geklappt hat
  useEffect(() => {
    const merken = () => merkenJetzt.current()
    const warnen = (e: BeforeUnloadEvent) => {
      merken()
      const s = sectionsRef.current
      if (merkenVoll.current && hatEingaben(s) && s !== gesichertRef.current) { e.preventDefault(); e.returnValue = '' }
    }
    window.addEventListener('beforeunload', warnen); window.addEventListener('pagehide', merken)
    return () => { window.removeEventListener('beforeunload', warnen); window.removeEventListener('pagehide', merken) }
  }, [])
  const fallLaden = async (file?:File) => {if(!file)return;try{
    if(hatEingaben(sections)&&sections!==gesichertRef.current&&!window.confirm('Den offenen Fall ersetzen? Eingaben, die du nicht als Datei gespeichert hast, gehen verloren.'))return
    const f=fallLesen(await file.text());ansichtVomFall(f);await quellenAktualisieren(f)}catch(e){setMsg('Fall nicht geladen: '+String(e),'error')}finally{if(fallInput.current)fallInput.current.value=''}}

  // Weg 1: Strasse laden → Kandidaten auf die Karte (alle zunächst gewählt).
  // Anschliessend mit den amtlichen/öffentlichen Daten der gewählten Stadt anreichern
  // (Bern: Tempo/DTV/Routentyp/Velostrasse; Zürich: Routentyp); ein Fehler dabei darf den
  // OSM-Import nicht verhindern.
  const ladeStrasse = async (nameArg?: string) => {
    const name = (nameArg ?? street).trim()
    if (!name) return
    const gen = quellenNeu()
    avCacheRef.current.clear();parkCacheRef.current.clear();nachgeladenRef.current.clear();avAusschnittLeeren();setSegmentAv(new Map());bestandOsmRef.current.clear()
    setOsmBusy(true); setMsg('Lade Segmente aus OpenStreetMap …')
    try {
      const c = await loadStreetCandidates(name.includes(' · ') ? name.split(' · ')[0] : name, name.includes(' · ') ? name.split(' · ').slice(1).join(' · ') : datenCfg.osmArea)
      if (gen !== datenGeneration()) return          // inzwischen Stadtwechsel/neue Ladung → verwerfen
      setCands(c); setStops([]); setEbenen({}); setKartenHinweise([])   // Segmente SOFORT zeigen (anklickbar) — Anreicherung folgt im Hintergrund
      setTeilModus(false)                // die Liste ist neu — ein angefangenes Teilen gilt nicht mehr
      setMessung(null)
      setFitKey(k => k + 1)              // auf die geladene Strasse einpassen
      if (!c.length) {
        datenlaufUebernehmen(gen, () => {})
        setMsg(`Keine Velo-relevanten Segmente für „${name}" (Suchgebiet ${datenCfg.label}) gefunden.`, 'info')
        return
      }
      setMsg(`${segmente(c.length)} geladen (© OpenStreetMap, ODbL) · reichere an …`, 'ok')
      const { cands: enriched, stops: st, obs, fehler } = await enrichAll(c)
      if (gen !== datenGeneration()) return
      // Angereicherte je Id einspielen; Auswahl (falls inzwischen getoggelt) erhalten. Ids, die nicht
      // mehr da sind (zwischenzeitlich neue Ladung), werden ignoriert.
      setCands(prev => einspielen(prev, enriched, obs, true))
      setStops(st)
      const amtlichHit = enriched.some(hatAmtlich)
      setMsg(`${segmente(c.length)} geladen (© OpenStreetMap, ODbL)` +
        (amtlichHit ? ` · Anreicherung nach tatsächlichem Ort: ${[...new Set(enriched.map(c=>c.datenOrt?.name??'Ort unbekannt'))].join(', ')}.` : '.') +
        ' Auf der Karte ab-/zuwählen, dann übernehmen.' + fehlerText(fehler), fehler.length ? 'info' : 'ok')
    } catch (e) { if (gen === datenGeneration()) setMsg('Fehler beim Laden: ' + (e as Error).message, 'error') }
    finally { if (gen === datenGeneration()) setOsmBusy(false) }
  }

  // Weg 2: Segmente im aktuellen Kartenausschnitt nachladen (zu den vorhandenen hinzufügen).
  const ladeAusschnitt = async () => {
    const map = mapRef.current
    if (!map) return
    const b = map.getBounds()
    const gen = datenlaufNeu({ behalten: true, uebernahmeAbwarten: true })
    setOsmBusy(true); setMsg('Lade Segmente im Kartenausschnitt …')
    try {
      const roh = await loadBboxCandidates(b.getSouth(), b.getWest(), b.getNorth(), b.getEast())
      if (gen !== datenGeneration()) return
      // Abgleich über die WAY-ID, nicht die Kandidaten-Kennung: ein geteilter Way ist schon da
      // (als Teile mit eigenen Kennungen) und darf nicht ein zweites Mal ganz dazukommen.
      setCands(prev => {                 // neue Segmente SOFORT hinzufügen (roh), Anreicherung folgt
        const ways = new Set(prev.map(c => c.wayId))
        return [...prev, ...roh.filter(c => !ways.has(c.wayId))]
      })
      setMsg(roh.length ? `${segmente(roh.length)} im Ausschnitt · reichere an …` : 'Keine neuen Segmente im Ausschnitt.',
        roh.length ? 'ok' : 'info')
      if (!roh.length) { datenlaufUebernehmen(gen, () => {}); return }
      // Nur anreichern, was wirklich NEU ist — schon geladene Segmente behalten ihre Werte.
      const schon = new Set(candsRef.current.map(c => c.wayId))
      const neuRoh = roh.filter(c => !schon.has(c.wayId))
      if (!neuRoh.length) { datenlaufUebernehmen(gen, () => {}); setMsg('Keine neuen Segmente im Ausschnitt.', 'info'); return }
      const { cands: neu, stops: st, obs, fehler } = await enrichAll(neuRoh, candsRef.current)
      if (gen !== datenGeneration()) return
      setCands(prev => einspielen(prev, neu, obs, true))
      setStops(prev => mergeStops(prev, st))
      setMsg(`${segmente(neu.length)} im Ausschnitt (angereichert).` + fehlerText(fehler), fehler.length ? 'info' : 'ok')
    } catch (e) { if (gen === datenGeneration()) setMsg('Fehler beim Laden: ' + (e as Error).message, 'error') }
    finally { if (gen === datenGeneration()) setOsmBusy(false) }
  }

  // Stabil (useCallback): geht als Prop in den VeloMap-Zeichen-Effekt — eine neue Referenz je
  // Render würde die Karte bei jedem Tastendruck in einer SectionCard komplett neu zeichnen.
  const toggleCand = useCallback((id: number) =>
    setCands(prev => prev.map(c => (c.id === id ? { ...c, selected: !c.selected } : c))), [])

  // «Segment teilen»: Der Knopf schaltet den Modus ein, der NÄCHSTE Klick auf eine Linie schneidet
  // sie am Fusspunkt der Klickstelle (osm.ts, teileInListe); danach ist der Modus wieder aus.
  // Esc oder der Knopf brechen ab. Beide Teile werden neu angereichert — amtliche Werte, ÖV,
  // Markierung und OpenBikeSensor ordnen über die Geometrie zu und können je Teil anders ausfallen.
  const [teilModus, setTeilModus] = useState(false)
  const teilModusRef = useRef(false)
  teilModusRef.current = teilModus
  useEffect(() => {
    if (!teilModus) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setTeilModus(false); setMsg('Teilen abgebrochen.', 'info') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [teilModus])
  const teilen = async (id: number, lat: number, lon: number) => {
    setTeilModus(false)
    if (osmBusy) { setMsg('Teilen nicht möglich, solange noch geladen wird — danach erneut versuchen.', 'info'); return }
    const r = teileInListe(candsRef.current, id, lat, lon)
    if (!r) {
      setMsg(`Zu nah am Ende des Segments — ein Teil wäre kürzer als ${MIN_TEIL_M} m. ` +
        '«Segment teilen» erneut wählen und weiter innen antippen.', 'info')
      return
    }
    const [a, b] = r.neu
    const warUebernommen = sections.some(s => s.candIds?.includes(id))
    undoMerken('Teilen rückgängig')
    const gen = datenlaufNeu({ behalten: true, uebernahmeAbwarten: true })
    setCands(r.cands)                           // Teile SOFORT zeigen, Anreicherung folgt
    setOsmBusy(true); setMsg(`Segment „${a.name}" geteilt · reichere die Teile an …`, 'ok')
    try {
      // Bestehende = alle übrigen Kandidaten OHNE den alten, ungeteilten: OpenBikeSensor verteilt
      // jedes Mess-Teilstück auf genau einen Kandidaten — der alte darf dabei nicht mehr mitbieten.
      const rest = r.cands.filter(c => c.id !== a.id && c.id !== b.id)
      const { cands: neu, stops: st, obs, fehler } = await enrichAll([a, b], rest)
      if (gen !== datenGeneration()) return
      setCands(prev => einspielen(prev, neu, obs, true))
      setStops(prev => mergeStops(prev, st))
      setMsg(`Segment „${a.name}" geteilt: Teil ${a.teil!.nr} (${Math.round(a.len)} m) und ` +
        `Teil ${b.teil!.nr} (${Math.round(b.len)} m) von ${a.teil!.anzahl}.` +
        (warUebernommen ? ' Die Abschnitte folgen erst nach erneutem «in Strecke übernehmen».' : '') +
        fehlerText(fehler), fehler.length ? 'info' : 'ok')
    } catch (e) { if (gen === datenGeneration()) setMsg('Fehler beim Anreichern: ' + (e as Error).message, 'error') }
    finally { if (gen === datenGeneration()) setOsmBusy(false) }
  }
  // Stabil (wie toggleCand): der aktuelle Modus und die aktuelle teilen-Funktion laufen über Refs.
  const teilenRef = useRef(teilen)
  teilenRef.current = teilen
  // ── Breite am Luftbild messen (Städte mit avKanton; breitenmessung.ts) ──────
  // Ab der Bordsteinkante der amtlichen Vermessung bis zur
  // angeklickten Stelle auf der Markierung; der Messwert ist die Breite an dieser Stelle.
  // Passt die AV-Kante nicht zum Bord (etwa Parkfelder dazwischen), misst man mit zwei Punkten.
  // Die Bordsteinkanten kommen von geodienste.ch, nur beim Messen und nur um den Abschnitt
  // (Fair Use); verschiebt man die Karte weit, wird um die neue Mitte nachgeladen.
  const [messung, setMessung] = useState<Messung | null>(null)
  const messungRef = useRef<Messung | null>(null)
  messungRef.current = messung
  const messGen = useRef(0)
  const messAvLaden = async (e: number, n: number, r: number) => {
    const gen = ++messGen.current
    setMessung(m => m && { ...m, laden: true, fehler: undefined })
    try {
      const kanten = bordkanten(await ladeAvFuer(cfgFuer(sectionsRef.current.find(s => s.id === messungRef.current?.secId)).avKanton ?? 'Schweiz', e, n, r))
      if (gen !== messGen.current) return
      setMessung(m => m && { ...m, kanten, geladen: { e, n, r }, laden: false,
        fehler: kanten.length ? undefined : 'Hier kennt die amtliche Vermessung keine Strassenfläche. Mit «Zwei Punkte» messen.' })
    } catch (err) {
      if (gen !== messGen.current) return
      setMessung(m => m && { ...m, laden: false,
        fehler: `Amtliche Vermessung nicht erreichbar (${(err as Error).message}). Mit «Zwei Punkte» messen.` })
    }
  }
  // ── Fahrbahnbreite aus der AV (Städte mit avKanton; breitenmessung.ts) ──────
  // Nur auf Knopfdruck (Fair Use von geodienste.ch). Lange Abschnitte in Kacheln zu höchstens
  // ±260 m, höchstens 6 Abfragen; dieselbe Fläche aus zwei Kacheln zählt einmal.
  const [fbLaden, setFbLaden] = useState<number | null>(null)
  // AV eines Abschnitts: Achsen (LV95) und Flächen. Zwischengespeichert je Abschnitt und Lage der
  // Segmente (Schlüssel aus den Kandidaten-Kennungen), damit Fahrbahnbreite und Planung dieselbe
  // Abfrage teilen und erneutes Zeigen nichts nachlädt (Fair Use). Wirft Error mit Meldungstext.
  const avCacheRef = useRef(new Map<string, AvFlaeche[]>())
  // inRichtungA: Segmente, die gegen Seite A laufen (candsGegenA), umdrehen — dann ist «rechts»
  // überall Seite A (für die Trottoirs je Seite).
  const avAchsen = (s: Section, inRichtungA = false): P[][] => {
    const candById = new Map(candsRef.current.map(c => [c.id, c]))
    const gegen = new Set(inRichtungA ? s.candsGegenA ?? [] : [])
    return (s.candIds ?? []).map(id => candById.get(id)).filter((c): c is Cand => !!c)
      .map(c => { const l = c.geom.map(p => zuLv95(p.lat, p.lon)); return gegen.has(c.id) ? l.reverse() : l })
  }
  // je Fläche nur einmal umgerechnet, LV95 bleibt für die Karte dabei (ebenen.avEbenenObjekt, 17.11.2026)
  const avObjekte = (flaechen: AvFlaeche[], kanton: string | undefined): EbenenObjekt[] => flaechen.filter(f => f.ringe[0]?.length)
    .map(f => avEbenenObjekt(f, kanton, avKlasse(f.art), avKartenStil(f.art).deckkraft))
  // AV-Werte je Segment (segmentwerte.ts, Segmenttabelle): aus den Flächen des Abschnitts, sobald sie geladen sind;
  // je Kandidat einmal (Schlüssel = Kandidaten-Kennung), bei «Quellen aktualisieren» und «Karte leeren» geleert
  const [segmentAv, setSegmentAv] = useState<Map<number, SegmentAv>>(new Map())
  const segmentAvNachfuehren = (s: Section, flaechen: AvFlaeche[]) => {
    const ids = s.candIds ?? []
    if (!ids.length || ids.every(id => segmentAv.has(id))) return
    const achsen = avAchsen(s, true)
    if (achsen.length !== ids.length) return
    const werte = segmentWerteAlle(achsen, flaechen, bordkanten(flaechen), undefined, osmFuer(s))
    const neu = ids.map((id, i) => [id, werte[i]] as [number, SegmentAv])
    setSegmentAv(prev => { const m = new Map(prev); for (const [id, w] of neu) if (!m.has(id)) m.set(id, w); return m })
  }
  // Mittelinsel des Abschnitts (seit 12.11.2026): aus den Inseln je Segment (segmentwerte.ts, zusammenhängende Achse), mit den
  // Handwerten je Segment (SegmentHand.insel: gestrichen oder gesetzt). Ersetzt mittelinsel(achsen) über alle Segmente.
  const inselAbschnitt = (s: Section, flaechen: AvFlaeche[], kanten: Kante[] = bordkanten(flaechen)): Mittelinsel | null => {
    const ids = s.candIds ?? [], achsen = avAchsen(s, true)
    if (!ids.length || achsen.length !== ids.length) return null
    const candById = new Map(candsRef.current.map(c => [c.id, c]))
    const werte = segmentWerteAlle(achsen, flaechen, kanten, undefined, osmFuer(s))
    return inselDesAbschnitts(ids.map((id, i) => inselMitHand(werte[i].insel, candById.get(id)?.hand?.insel, s.fahrbahnbreite)),
      ids.map((id, i) => (candById.get(id)?.hand?.insel === undefined ? werte[i].inseln : undefined)))
  }
  // Lichtsignale je Segment (OSM, ladeLichtsignale): Zahl der Anlagenpunkte bis 15 m neben dem Segment, davon Fussgänger-LSA
  const [segmentLsa, setSegmentLsa] = useState<Map<number, { n: number; fussgaenger: number }>>(new Map())
  // OSM-Bestand je Abschnitt (Knoten, FGS, LSA, Haltestellen; bestandOsm.ts), Schlüssel = Kandidaten-Kennungen. Seit 12.11.2026
  // nach dem Übernehmen für alle Karten-Abschnitte geladen (Nutzer: «ich sehe keine Haltestelle, Knoten, FGS auf der Karte»),
  // nicht erst beim Öffnen des Reiters «Bestand»; der Plan nimmt ihn von hier.
  const bestandOsmRef = useRef(new Map<string, BestandOsm>())
  // Codeprüfung 16.11.2026 (VC1): der OSM-Bestand liegt in (s, q) der Abwicklung in Richtung Seite A; nach «Seiten tauschen» dreht sie.
  // Schlüssel darum mit der Richtung (candsGegenA); die Antwort von OSM (roh) wird je Segmentmenge gemerkt und für die andere Richtung
  // ohne neue Abfrage ausgewertet (osmFuer)
  const abKey = (s: Section) => `${(s.candIds ?? []).join(',')}|${[...(s.candsGegenA ?? [])].sort((a, b) => a - b).join(',')}`
  const osmRohRef = useRef(new Map<string, BestandRoh | null>())
  const [bestandOsmStand, setBestandOsmStand] = useState(0)   // zählt die geladenen OSM-Bestände (Querstrassen in der Segmenttabelle)
  const bestandOsmUebernehmen = (s: Section, roh: BestandRoh | null): BestandOsm => {
    const achsen = avAchsen(s, true)
    const osm = roh ? bestandAuswerten(roh, achsen) : { fgs: [], knoten: [], lsa: [], haltestellen: [] }
    bestandOsmRef.current.set(abKey(s), osm)
    osmRohRef.current.set((s.candIds ?? []).join(','), roh)
    setBestandOsmStand(n => n + 1)
    // Kartenebene «Bestand»: dieselben Objekte auf der Karte, je Abschnitt ergänzt
    const wgs = (p: P) => zuWgs(p[0], p[1])
    const neu: EbenenObjekt[] = [
      ...osm.knoten.map(n => ({ id: `kn:${n.id}`, punkt: wgs(n.p), klasse: 'knoten', wert: `${n.armeTotal}`, text: `Knoten ${n.id} (OSM): ${n.armeTotal} Arme${n.name ? `, ${n.name}` : ''}${n.lsa ? ' · LSA' : ''} · Station ${Math.round(n.s)} m` })),
      ...osm.fgs.map(f => ({ id: `fgs:${f.id}`, punkt: wgs(f.p), klasse: f.art === 'fgs' ? 'fgs' : 'querung', text: `${QUERUNG_TEXT[f.art]} ${f.id} (OSM)${f.signal ? ' · LSA' : ''}${f.insel ? ' · Schutzinsel' : ''} · Station ${Math.round(f.s)} m` })),
      ...osm.lsa.map(l => ({ id: `lsa:${l.id}`, punkt: wgs(l.p), klasse: 'lsa', text: `Lichtsignal ${l.id} (OSM)${l.fussgaenger ? ', Fussgänger-LSA' : ', Knoten-LSA'}` })),
      ...osm.haltestellen.map(h => ({ id: `halt:${h.id}`, punkt: wgs(h.p), klasse: 'halt', text: `Haltestelle ${h.name} (OSM, ${h.tram ? 'Tram' : 'Bus'}) · Seite ${h.seiteOffen ? 'offen' : h.q < 0 ? 'B' : 'A'}` })),
    ]
    setEbenen(prev => { const alt = (prev.bestand ?? []).filter(o => !neu.some(n => n.id === o.id)); return ebenenMischen(prev, { bestand: [...alt, ...neu] }) })
    return osm
  }
  // Codeprüfung 16.11.2026 (FB10, Entscheid Nutzer «Messung wartet auf OSM»): die AV-Messung rechnet mit denselben OSM-Abzweigungen wie
  // der Plan. Der OSM-Bestand des Abschnitts wird darum vor der Messung geladen (laufende Abfragen je Abschnitt geteilt); ohne Antwort
  // misst sie ohne Abzweigungen. osmFuer: der geladene Bestand für die Messung (null, solange keiner da ist)
  const osmLaufend = useRef(new Map<string, Promise<BestandOsm | null>>())
  const osmFuer = (s: Section): BestandOsm | null => {
    const da = bestandOsmRef.current.get(abKey(s))
    if (da) return da
    const ids = (s.candIds ?? []).join(',')
    if (!osmRohRef.current.has(ids)) return null
    // andere Richtung (Seiten getauscht): dieselbe Antwort neu auswerten, ohne Abfrage und ohne Kartenebene (Lage in LV95 gleich)
    const roh = osmRohRef.current.get(ids)
    const osm = roh ? bestandAuswerten(roh, avAchsen(s, true)) : { fgs: [], knoten: [], lsa: [], haltestellen: [] }
    bestandOsmRef.current.set(abKey(s), osm)
    return osm
  }
  const osmVorMessung = (s: Section): Promise<BestandOsm | null> => {
    const key = abKey(s)
    const da = osmFuer(s)
    if (da) return Promise.resolve(da)
    let pr = osmLaufend.current.get(key)
    if (!pr) {
      const geom = (s.candIds ?? []).flatMap(id => candsRef.current.find(c => c.id === id)?.geom ?? [])
      pr = ladeBestandOsm(geom).then(roh => (roh ? bestandOsmUebernehmen(s, roh) : null), () => null).finally(() => osmLaufend.current.delete(key))
      osmLaufend.current.set(key, pr)
    }
    return pr
  }
  const avFuerAbschnitt = async (s: Section): Promise<{ achsen: P[][]; flaechen: AvFlaeche[] }> => {
    const generation=datenGeneration()
    const achsen = avAchsen(s)
    if (!achsen.length) throw new Error('Der Abschnitt hat keine Geometrie auf der Karte.')
    const schluessel = (s.candIds ?? []).join(',')
    const gemerkt = avCacheRef.current.get(schluessel)
    if (gemerkt) { segmentAvNachfuehren(s, gemerkt); return { achsen, flaechen: gemerkt } }
    const KACHEL = 500
    const kacheln = new Map<string, [number, number]>()
    for (const l of achsen) for (const [e, n] of l) {
      const k: [number, number] = [Math.floor(e / KACHEL), Math.floor(n / KACHEL)]
      kacheln.set(k.join('|'), k)
    }
    if (kacheln.size > 6) throw new Error('Der Abschnitt ist zu lang für eine Abfrage (über 6 Ausschnitte). Bitte teilen.')
    const flaechen: AvFlaeche[] = [], gesehen = new Set<string>()
    for (const [x, y] of kacheln.values()) {
      let liste: AvFlaeche[]
      try { liste = await ladeAvFuer(cfgFuer(s).avKanton ?? 'Schweiz', x * KACHEL + KACHEL / 2, y * KACHEL + KACHEL / 2, KACHEL / 2 + 10) }
      catch (err) { throw new Error(`amtliche Vermessung nicht erreichbar (${(err as Error).message}).`) }
      for (const f of liste) {
        const sig = `${f.art}|${f.ringe[0]?.slice(0, 3).join(';')}|${f.ringe[0]?.length}`
        if (!gesehen.has(sig)) { gesehen.add(sig); flaechen.push(f) }
      }
    }
    if(generation!==datenGeneration())return {achsen,flaechen}
    await osmVorMessung(s)   // FB10: Messung mit den OSM-Abzweigungen
    if(generation!==datenGeneration())return {achsen,flaechen}
    avCacheRef.current.set(schluessel, flaechen)
    segmentAvNachfuehren(s, flaechen)
    // Kartenebene «Amtliche Vermessung» (ebenen.ts): die gemessenen Flächen der gezeigten Arten sammeln
    setEbenen(prev => ebenenMischen(prev, { av: avObjekte(flaechen, cfgFuer(s).avKanton) }))
    return { achsen, flaechen }
  }
  // ziel 'plan': in die verfügbare Fahrbahnbreite der Aufteilung statt ins Feld der Grunddaten.
  // Haltestelleninsel bzw. Perron aus der AV, mit den Wartehallen und Perrons aus OSM: sie machen eine Trottoirfläche zwischen
  // zwei Strassen zum Perron (Helvetiaplatz, 23.10.2026) und sagen bei einer Insel, wo die Wartehalle steht (Monbijoustrasse,
  // 21.10.2026). Ohne Antwort von OSM nur die Insel, ohne Angabe zur Wartehalle.
  const haltestelleninselMitOsm = async (s: Section, achsen: P[][], flaechen: AvFlaeche[], kanten: Kante[]): Promise<Haltestelleninsel | null> => {
    const geom = (s.candIds ?? []).flatMap(id => candsRef.current.find(c => c.id === id)?.geom ?? [])
    const punkte = await ladeWartehallen(geom).catch(() => [])
    const lv = punkte.map(x => ({ p: zuLv95(x.lat, x.lon), wartehalle: x.wartehalle }))
    const hsi = haltestelleninsel(achsen, flaechen, kanten) ?? haltestellenperron(achsen, flaechen, kanten, lv.map(x => x.p))
    if (!hsi || hsi.perron) return hsi
    const lage = wartehalleLage(achsen, flaechen, hsi.seite, lv)
    return lage ? { ...hsi, wartehalle: lage } : hsi
  }
  const fahrbahnbreiteErmitteln = async (secId: number, ziel: 'abschnitt' | 'plan' = 'abschnitt') => {
    const s = sectionsRef.current.find(x => x.id === secId)   // aktueller Stand, auch kurz nach dem Übernehmen
    if (!s || fbLaden != null) return
    if (!avAchsen(s).length) { setMsg('Fahrbahnbreite: Der Abschnitt hat keine Geometrie auf der Karte.', 'info'); return }
    const generation=datenGeneration()
    setFbLaden(secId); setMsg('Ermittle die Fahrbahnbreite aus der amtlichen Vermessung …', 'info')
    try {
      let av: { achsen: P[][]; flaechen: AvFlaeche[] }
      try { av = await avFuerAbschnitt(s) }
      catch (err) {
        const t = (err as Error).message
        setMsg(`Fahrbahnbreite: ${t}`, t.includes('nicht erreichbar') ? 'error' : 'info'); return
      }
      if(generation!==datenGeneration())return
      const { flaechen } = av
      // Haltestelleninsel: die Fahrbahn misst nur bis zur Insel, wie beim automatischen Nachladen.
      const hsi = hatHaltestelle(s) ? await haltestelleninselMitOsm(s, avAchsen(s, true), flaechen, bordkanten(flaechen)) : null
      if(generation!==datenGeneration())return
      const ermittlung = avBreiteErmitteln(avAchsen(s, true), flaechen, hsi, inselAbschnitt(s, flaechen), osmFuer(s)), r = ermittlung.messung, insel = ermittlung.insel
      const inzwischenEigen = (x: Section) => ['manuell','gemessen','bestaetigt'].includes(x.quelle.fahrbahnbreite ?? '') &&
        (x.quelle.fahrbahnbreite !== s.quelle.fahrbahnbreite || !Object.is(x.fahrbahnbreite,s.fahrbahnbreite))
      if (hsi && ziel === 'abschnitt') {
        setSections(prev => prev.map(x => (x.id !== secId || inzwischenEigen(x) ? x : avBreiteUebernehmen(x, ermittlung, city, velostrasseNachfuehren))))
        setMsg(`Fahrbahnbreite ${numDE(hsi.innen, 1)} m bis zur Haltestelleninsel (Seite ${hsi.seite === 'rechts' ? 'A' : 'B'}: Wartebereich `
          + `${numDE(hsi.insel, 2)} m, dahinter ${hsi.aussen < 3 ? 'Veloumfahrung' : 'Fahrspur'} ${numDE(hsi.aussen, 2)} m). Haltestellentyp angenommen, bitte prüfen.`, 'ok')
        return
      }
      if (!r) { setMsg('Fahrbahnbreite: Die amtliche Vermessung liefert hier keine eindeutige Strassenfläche (zu kurz, Platz oder Kreuzung). Bitte von Hand eintragen.', 'info'); return }
      const wert = Math.round((hsi ? hsi.innen : r.median) * 10) / 10
      setSections(prev => prev.map(x => (x.id !== secId ? x
        : inzwischenEigen(x) ? x
        : ziel === 'plan' ? (x.aufteilung ? { ...x, aufteilung: { ...x.aufteilung, fahrbahn: wert } } : x)
        : avBreiteUebernehmen(x, ermittlung, city, velostrasseNachfuehren))))
      setMsg(`Fahrbahnbreite ${numDE(wert, 1)} m: Median aus ${r.n} Querschnitten ${r.messung === 'bord' ? 'alle 1 m senkrecht zum AV-Bord (ohne Einmündungen)'
        : 'alle 5 m quer zur OSM-Achse (kein Bord gefunden, aus OSM geschätzt)'}, Spannweite ${numDE(r.min, 1)}–${numDE(r.max, 1)} m. ` +
        'Die Fläche umfasst auch Parkierung, Busbuchten und Tramgleise.'
        + (insel ? ` Mittelinsel ${numDE(insel.breite, 2)} m breit, ${insel.laenge} m lang; an ihr ${numDE(insel.fahrbahn, 1)} m von Bord zu Bord.` : ''), 'ok')
    } catch (err) {
      setMsg(`Fahrbahnbreite: amtliche Vermessung nicht erreichbar (${(err as Error).message}).`, 'error')
    } finally { setFbLaden(null) }
  }

  // Alle Abschnitte ohne Fahrbahnbreite nacheinander aus der AV (Strecken-Knopf, seit 22.10.2026)
  const fahrbahnbreitenAlle = async (ids: number[], grund = '') => {
    for (const id of ids) await fahrbahnbreiteErmitteln(id)
    setMsg(`${grund}Fahrbahnbreiten aus der AV für ${ids.length} ${ids.length === 1 ? 'Abschnitt' : 'Abschnitte'} ermittelt; Einzelheiten je Abschnitt am Chip «AV».`, 'ok')
  }
  // Velostrasse (Beispiel Militärstrasse): ihre Breite ist die Fahrbahn ohne Parkierung, also braucht die Bewertung
  // die Fahrbahnbreite. Für Abschnitte von der Karte mit Velostrasse und ohne Fahrbahnbreite wird sie von selbst aus der AV
  // ermittelt (nach dem Übernehmen und wenn die Form von Hand auf Velostrasse wechselt); die Breite der Form folgt daraus.
  const velostrasseAvHolen = (liste: Section[]) => {
    if (!datenCfg.avKanton) return
    const ids = liste.filter(s => s.candIds?.length && !Number.isFinite(s.fahrbahnbreite)
      && (seiteA(s).ist === 'Velostrasse' || (s.richtung === 'beide' && seiteB(s).ist === 'Velostrasse'))).map(s => s.id)
    if (ids.length) setTimeout(() => void fahrbahnbreitenAlle(ids, 'Velostrasse: '), 0)
  }

  // Zoom und Ausschnitt bleiben, solange der Abschnitt (ganz oder teilweise) im Bild ist — wer
  // schon an der Messstelle steht, soll nicht herausgeworfen werden (Nutzer-Rückmeldung
  // 16.10.2026; vorher passte die Karte sich immer an den ganzen Abschnitt an). Nur wenn er gar
  // nicht zu sehen ist, springt die Karte hin. -> neuer Ausschnitt oder null (Karte blieb).
  const abschnittInsBild = (map: import('leaflet').Map, s: Section): [[number, number], [number, number]] | null => {
    const candById = new Map(candsRef.current.map(c => [c.id, c]))
    return punkteInsBild(map, (s.candIds ?? []).flatMap(id => candById.get(id)?.geom ?? []))
  }
  // dasselbe für beliebige Punkte (seit 12.11.2026: ein Segment, Messen in den Querschnitt eines Segments)
  const punkteInsBild = (map: import('leaflet').Map, pts: { lat: number; lon: number }[]): [[number, number], [number, number]] | null => {
    if (!pts.length) return null
    let s0 = Infinity, n0 = -Infinity, w0 = Infinity, e0 = -Infinity
    for (const p of pts) { s0 = Math.min(s0, p.lat); n0 = Math.max(n0, p.lat); w0 = Math.min(w0, p.lon); e0 = Math.max(e0, p.lon) }
    if (map.getBounds().intersects([[s0, w0], [n0, e0]])) return null
    const ziel: [[number, number], [number, number]] = [[s0, w0], [n0, e0]]
    map.fitBounds(ziel, { padding: [40, 40], maxZoom: 19 })
    return ziel
  }

  // ── AV in der Planung (Aufteilung planen) ────────────────────────────────────
  // Wie in fgsCheck: Strasse, Trottoir, Verkehrsinsel und Gebäude als Flächen über dem Orthofoto,
  // damit sich die Aufteilung am Bestand ablesen lässt. Gezeigt wird höchstens ein Abschnitt; die
  // Abfrage teilt sich den Zwischenspeicher mit der Fahrbahnbreite (avFuerAbschnitt).
  // Dazu die amtlichen Parkfelder (parkierung.ts, ladeParkflaechen; Bern, Zürich, Luzern), je Abschnitt
  // zwischengespeichert. Fehlen sie, bleibt die AV trotzdem stehen.
  const [planAv, setPlanAv] = useState<{ secId: number; flaechen: AvFlaeche[]; park: ParkFlaeche[] } | null>(null)
  const [planAvLaden, setPlanAvLaden] = useState<number | null>(null)
  const [mkLaden, setMkLaden] = useState<number | null>(null)          // Markierungen im Luftbild werden gesucht (Abschnitt-Id)
  const [berichtSec, setBerichtSec] = useState<number | null>(null)   // Bericht der Planung offen (Abschnitt-Id)
  const [zuSec, setZuSec] = useState<Set<number>>(new Set())          // eingeklappte Abschnitte
  const [planTab, setPlanTab] = useState<Set<number>>(new Set())      // Abschnitte mit offenem Reiter «Planen»
  // Grundansicht im Kopf (seit 13.11.2026, ansicht.ts): Bewerten | Planen, im Browser gemerkt; vorher Bestand | Bewerten | Planen
  // (seit 22.10.2026), die nur die Reiter umstellten. «Bestand» ist seither ein Reiter in «Planen».
  const [ansicht, setAnsicht] = useState<Ansicht>(() => ansichtLesen() ?? 'bewerten')
  const planenAn = !!cityCfg.aufteilung && ansicht === 'planen'   // Städte ohne Planung zeigen immer «Bewerten»
  const [berichtWahl, setBerichtWahl] = useState(false)               // Kopf: Wahl unter «Bericht / PDF» offen
  const [streckeAuf, setStreckeAuf] = useState(false)                 // Strecken-Leiste: Abschnitte aufgeklappt
  const sectionsRef = useRef(sections); sectionsRef.current = sections
  // Akkordeon (seit 22.10.2026): einen Abschnitt öffnen schliesst die anderen; vorher waren alle offen (16 000 px Seite)
  const oeffnen = (id: number) => setZuSec(new Set(sectionsRef.current.filter(s => s.id !== id).map(s => s.id)))
  const klappen = (id: number) => { if (zuSec.has(id)) oeffnen(id); else setZuSec(z => new Set([...z, id])) }
  // Abschnitt im Panel zeigen: öffnen und hinscrollen (Klick auf die Nummer auf der Karte, Sprung aus der Strecken-Leiste)
  const zumAbschnitt = useCallback((idx: number) => {
    const s = sectionsRef.current[idx]
    if (!s) return
    setZuSec(new Set(sectionsRef.current.filter(x => x.id !== s.id).map(x => x.id)))
    setTimeout(() => document.getElementById('sec-' + idx)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }, [])
  const markerKlick = useCallback((num: number) => zumAbschnitt(num - 1), [zumAbschnitt])
  const [bestandTab, setBestandTab] = useState<Set<number>>(new Set())   // Abschnitte mit offenem Reiter «Bestand»
  const tabSetzen = (id: number, t: 'bestand' | 'bewerten' | 'planen') => {
    setPlanTab(p => { const n = new Set(p); if (t === 'planen') n.add(id); else n.delete(id); return n })
    setBestandTab(p => { const n = new Set(p); if (t === 'bestand') n.add(id); else n.delete(id); return n })
  }
  // Bestandesplan je Abschnitt (Bestandsplan.tsx): AV und Parkfelder aus den Zwischenspeichern, OSM-Objekte eigens; Schlüssel
  // = Abschnitt, neu geladen, wenn sich seine Segmente ändern (candIds)
  const [bestandDaten, setBestandDaten] = useState<Map<number, BestandAnzeige & { schluessel: string }>>(new Map())
  const [massstab, setMassstab] = useState<Massstab>(500)
  // Massstab je Plan (seit 13.11.2026, Prüfung Änderungsplan): der Bestandesplan behält 1:500, Übersichtsplan der Planung und
  // Änderungsplan (Klappe «Übersichtspläne», Rollenblätter der Berichte) beginnen bei 1:200 wie das Berner Plandossier
  const [massstabPlan, setMassstabPlan] = useState<Massstab>(200)
  const bestandLaufend = useRef(new Set<string>())
  const bestandLaden = async (secId: number) => {
    const s = sectionsRef.current.find(x => x.id === secId)
    if (!s || !s.candIds?.length) return
    const schluessel = abKey(s)   // VC1: mit der Richtung (nach «Seiten tauschen» neu)
    if (bestandDaten.get(secId)?.schluessel === schluessel || bestandLaufend.current.has(schluessel)) return
    bestandLaufend.current.add(schluessel)
    try {
      const achsen = avAchsen(s, true)
      const ab = abwicklung(achsen)
      let flaechen: PlanFlaeche[] = [], bordFlaechen: PlanFlaeche[] = [], raender: ReturnType<typeof fahrbahnraender> = [], avRoh: AvFlaeche[] = []
      try {
        const av = await avFuerAbschnitt(s)
        avRoh = av.flaechen
        flaechen = flaechenAbwickeln(av.flaechen, f => f.art, ab)
        bordFlaechen = flaechenAbwickeln(av.flaechen, f => f.art, ab, 25, ENDE_ZUGABE_M)
        raender = fahrbahnraender(flaechen.filter(f => f.art === 'Strasse_Weg'), ab.laenge, 1, 25, flaechen.filter(f => f.art === 'Verkehrsinsel'))
      } catch (err) {
        setBestandDaten(prev => new Map(prev).set(secId, { schluessel, ab, flaechen: [], park: [], raender: [], osm: null, fehler: `Amtliche Vermessung: ${(err as Error).message}` }))
        return
      }
      const parkRoh = await parkFuerAbschnitt(s).catch(() => [] as ParkFlaeche[])
      // Parkfelder mit ihrer Lage am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4): Seite, «in der Fahrbahn» bzw. auf Trottoirniveau und
      // Parkregel über die Bordpunkte (parkAmBord.ts); der Plan zeichnet die Parkierung ab der äusseren Feldkante
      const parkBord = parkFelderAmBord(parkRoh, messungAbschnitt(achsen, avRoh, osmFuer(s)), parkRegelStadt(cfgFuer(s).parkierung))
      const park = flaechenAbwickeln(parkBord, f => (f.zweirad ? 'zweirad' : f.verbot ? 'parkverbot' : 'park'), ab)
      setBestandDaten(prev => new Map(prev).set(secId, { schluessel, ab, flaechen, bordFlaechen, park, raender, osm: null }))
      let osm = osmFuer(s) ?? undefined
      if (!osm) {
        const geom = s.candIds.flatMap(id => candsRef.current.find(c => c.id === id)?.geom ?? [])
        const roh = await ladeBestandOsm(geom).catch(() => null)
        osm = bestandOsmUebernehmen(s, roh)
        if (!roh) setMsg('Bestandesplan: OpenStreetMap nicht erreichbar; der Plan zeigt nur AV und Parkfelder.', 'info')
      }
      // BAV-Haltekanten (seit 13.11.2026 abends; Nutzerbefund Aegertenstrasse): Lage der Haltestellen im Plan. Einmal je Abschnitt
      // (kantenBav gesetzt); fällt der BAV aus, bleibt der Bestand ohne Kanten wie bisher und der nächste Aufruf versucht es neu
      if (osm.kantenBav === undefined) {
        const kanten = await ladeKantenBav(achsen).catch((e: unknown) => { console.warn('BAV-Haltekanten nicht geladen', e); return null })
        if (kanten) { osm = bavKantenZuordnen(osm, kanten, achsen); bestandOsmRef.current.set(schluessel, osm) }
      }
      setBestandDaten(prev => { const e = prev.get(secId); return e && e.schluessel === schluessel ? new Map(prev).set(secId, { ...e, osm: osm! }) : prev })
    } finally { bestandLaufend.current.delete(schluessel) }
  }
  const berichtSchliessen = useCallback(() => setBerichtSec(null), [])
  // Planungsbericht (seit 12.11.2026, Etappe E7): beim Öffnen den Bestand des Abschnitts laden (Übersichtsleiste und Rollenblätter);
  // bis er da ist, öffnet der Bericht ohne Pläne und ergänzt sie danach
  useEffect(() => { if (berichtSec != null) void bestandLaden(berichtSec) }, [berichtSec])   // eslint-disable-line react-hooks/exhaustive-deps
  const [bestandBericht, setBestandBericht] = useState<{ secId: number; luftbild: boolean; modus?: PlanArt } | null>(null)   // Bericht Bestand, Übersichtsplan der Planung oder Änderungsplan offen (modus seit 13.11.2026, P4)
  const bestandBerichtSchliessen = useCallback(() => setBestandBericht(null), [])
  const parkCacheRef = useRef(new Map<string, ParkFlaeche[]>())
  const parkFuerAbschnitt = async (s: Section): Promise<ParkFlaeche[]> => {
    const stadt = cfgFuer(s).parkierung
    if (!stadt || !PARK_QUELLE[stadt]) return []
    const schluessel = (s.candIds ?? []).join(',')
    const gemerkt = parkCacheRef.current.get(schluessel)
    if (gemerkt) return gemerkt
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity
    for (const l of avAchsen(s)) for (const [e, n] of l) { a = Math.min(a, e); b = Math.min(b, n); c = Math.max(c, e); d = Math.max(d, n) }
    if (!Number.isFinite(a)) return []
    const r = PARK_MAX_M + 6
    const park = await ladeParkflaechen(stadt, [a - r, b - r, c + r, d + r].map(v => Math.round(v * 10) / 10) as ParkBox)
    parkCacheRef.current.set(schluessel, park)
    return park
  }
  const planAvZeigen = async (secId: number) => {
    const s = sections.find(x => x.id === secId)
    if (!s || planAvLaden != null) return
    if (mapRef.current) abschnittInsBild(mapRef.current, s)
    setPlanAvLaden(secId)
    const parkLaden = parkFuerAbschnitt(s).catch(() => null)   // parallel zur AV
    // Fussverkehrsnetz vorbelegen: Bern Richtplan Fussverkehr, Basel Teilrichtplan Fuss- und Wanderwege
    // Basel: Teilrichtplan Fuss- und Wanderwege (kantonal/kommunal); Zürich und Luzern: keine offenen Daten
    const netzLaden = !cityCfg.aufteilung || !avAchsen(s).length ? Promise.resolve(null)
      : s.datenOrt?.stadt === 'bern' ? ladeFussnetz(avAchsen(s)).catch(() => null)
      : s.datenOrt?.stadt === 'basel' ? ladeFussnetzBasel(avAchsen(s)).catch(() => null) : Promise.resolve(null)
    // Steigung aus swissALTI3D (seit 01.11.2026, Hinweis an der Umweltspur): einmal je Abschnitt, im Hintergrund
    if (!s.steigung && avAchsen(s).length) {
      ladeSteigung(achseInRichtungA(avAchsen(s, true), s.peilungA)).then(st =>
        setSections(prev => prev.map(x => (x.id === secId && x.candIds?.join(',') === s.candIds?.join(',') ? { ...x, steigung: st } : x))))
    }
    try {
      const { flaechen } = await avFuerAbschnitt(s)
      const park = await parkLaden
      setPlanAv({ secId, flaechen, park: park ?? [] })
      if (park == null) setMsg('Parkfelder der Stadt nicht erreichbar; die Karte zeigt nur die amtliche Vermessung.', 'info')
      // Mit der AV gleich messen: Trottoirs je Seite und, falls leer, die Fahrbahnbreite (wie
      // «aus AV ermitteln»). Ist die Planung noch die unveränderte Ausgangslage, wird sie mit den
      // Messwerten neu aufgebaut; sonst bleiben die eigenen Teile. Die bestehenden Trottoirs gehen
      // dabei nie verloren: Hat eine schon geänderte Planung keine,
      // kommen die gemessenen an die Ränder (mitTrottoirs).
      const achsen = avAchsen(s, true), kanten = bordkanten(flaechen)
      // Parkfelder am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4, parkAmBord.ts): Seite, Lage (Fahrbahn, Trottoirniveau, ausserhalb) und
      // Parkregel über die Bordpunkte der Messquerschnitte statt quer zur OSM-Achse; ohne Bord bleiben die Felder ohne Angabe (wie bisher)
      const parkBord = parkFelderAmBord(park ?? [], messungAbschnitt(achsen, flaechen, osmFuer(s)), parkRegelStadt(cfgFuer(s).parkierung))
      // Autoparkierung (für Trottoirniveau, Tiefe, versetzt) getrennt von den Velo- und Motorradfeldern (Platzbedarf, seit 23.10.2026)
      const auto = parkBord.filter(f => !f.zweirad)
      const zweirad = zweiradJeSeite(achsen, flaechen, parkBord)
      const pt = parkierungAufTrottoir(achsen, flaechen, auto)   // Parkierung auf der Trottoirfläche je Seite
      // AV-Werte je Segment mit den Parkfeldern (seit 12.11.2026, E8b): Grün und Parkierung auf dem Trottoir je Segment; ersetzt die
      // Werte ohne Parkfelder aus segmentAvNachfuehren
      // VC47: die neuen Werte auch für den neuen Start der Planung unten (segmentAvNeu), nicht der Stand der Closure
      const segmentAvNeu = new Map(segmentAv)
      { const idsP = s.candIds ?? [], achsenP = avAchsen(s, true)
        if (idsP.length && achsenP.length === idsP.length) {
          const werteP = segmentWerteAlle(achsenP, flaechen, kanten, auto, osmFuer(s))
          idsP.forEach((id, i) => segmentAvNeu.set(id, werteP[i]))
          setSegmentAv(prev => { const m = new Map(prev); idsP.forEach((id, i) => m.set(id, werteP[i])); return m })
        } }
      const tiefe = parkierungTiefe(achsen, auto)                 // Tiefe und Anordnung der Parkierung je Seite
      // Trottoir mit Parkierung darauf darf um die Parktiefe breiter sein als die Grenze für Plätze (Neubrückstrasse)
      // seit 13.11.2026 (Plan AV-Geometrie A3) am AV-Bord senkrecht nach aussen, ohne Bord wie bisher quer zur OSM-Achse
      const tr = trottoirbreitenAv(achsen, flaechen, kanten, { links: pt.links ? (tiefe.links?.tiefe ?? 2) + 0.5 : 0, rechts: pt.rechts ? (tiefe.rechts?.tiefe ?? 2) + 0.5 : 0 }, osmFuer(s))
      const versetzt = parkierungVersetzt(achsen, auto, tiefe)          // Parkierung abwechselnd A und B
      const insel = inselAbschnitt(s, flaechen, kanten)                // Mittelinsel (kurze Insel, auch Schutzinsel), je Segment mit Handwerten
      // Haltestelleninsel (Wartebereich mit Veloumfahrung bzw. Fahrspur dahinter), nur mit Haltestelle im Abschnitt
      const hsi = hatHaltestelle(s) ? await haltestelleninselMitOsm(s, achsen, flaechen, kanten) : null
      // lange Insel ohne Haltestelle: Mittelstreifen, trennt zwei Fahrbahnteile (nur Hinweis)
      const streifen = hsi ? null : mittelstreifen(achsen, flaechen, kanten)
      // seit 13.11.2026 (Plan AV-Geometrie A3): Median der Messquerschnitte am AV-Bord, ohne Bord wie bisher quer zur OSM-Achse
      const fbAv = fahrbahnbreiteAv(achsen, flaechen, kanten, osmFuer(s))
      const fb = Number.isFinite(s.fahrbahnbreite) ? null : fbAv
      const netz = await netzLaden
      setSections(prev => prev.map(x => {
        // Codeprüfung 16.11.2026 (VC46): nur derselbe Abschnitt mit denselben Segmenten (zerfiel er während des Ladens, gelten die Werte nicht)
        if (x.id !== secId || x.candIds?.join(',') !== s.candIds?.join(',')) return x
        let neu: Section = { ...x, trottoirQuelle:'av', trottoir: { a: tr.rechts === undefined ? (x.trottoir?.a ?? NaN) : (tr.rechts ?? NaN), b: tr.links === undefined ? (x.trottoir?.b ?? NaN) : (tr.links ?? NaN),
          ...(pt.rechts && tr.rechts != null ? { parkA: true } : {}), ...(pt.links && tr.links != null ? { parkB: true } : {}),
          ...(tr.gruen?.rechts != null ? { gruenA: tr.gruen.rechts } : {}), ...(tr.gruen?.links != null ? { gruenB: tr.gruen.links } : {}) } }
        if (fb) { neu.fahrbahnbreite = Math.round(fb.median * 10) / 10; neu.quelle = { ...x.quelle, fahrbahnbreite: 'av' } }
        // Velostrasse: Breite = Fahrbahn ohne Parkierung (Q 9), aus der AV vorbelegt, solange sie unbekannt ist (seit 23.10.2026)
        neu = velostrasseNachfuehren(neu)
        neu.mittelinsel = insel
        neu.mittelstreifen = streifen ? { ...streifen, seite: streifen.seite === 'rechts' ? 'a' : 'b' } : null
        // paralleler Radweg auf der Trottoirfläche: die Ausgangslage zieht ihn vom Trottoir ab (parallelwege.ts)
        for (const seite of ['a', 'b'] as const) {
          const wid = x.parallelWeg?.[seite]
          const geom = wid != null ? candsRef.current.find(c => c.wayId === wid)?.geom : undefined
          if (geom && neu.trottoir) neu.trottoir = { ...neu.trottoir, [seite === 'a' ? 'wegA' : 'wegB']: wegAufTrottoir(geom.map(g => zuLv95(g.lat, g.lon)), flaechen) }
        }
        if (tiefe.links || tiefe.rechts) neu.parkTiefe = { ...(tiefe.rechts ? { a: tiefe.rechts } : {}), ...(tiefe.links ? { b: tiefe.links } : {}) }
        if (versetzt) neu.parkVersetzt = versetzt === 'rechts' ? 'a' : 'b'
        else delete neu.parkVersetzt
        if (zweirad.links || zweirad.rechts) neu.zweirad = { ...(zweirad.rechts ? { a: zweirad.rechts } : {}), ...(zweirad.links ? { b: zweirad.links } : {}) }
        else delete neu.zweirad
        if (netz) neu.fussnetzGeoportal = netz.netz
        if (hsi) neu = haltestelleninselUebernehmen(neu, hsi, city, !!fb || x.quelle.fahrbahnbreite === 'av')
        // Seit 14.11.2026 (Plan Ablauf Bestand/Planung K4, Entscheid 16): eine Planung im Zustand «start» (Kopie von heute) folgt dem neuen
        // Start (Musterquerschnitt der Segmente mit den neuen Werten); ein übernommener Vorschlag bekommt wie bisher die Trottoirs der AV,
        // eine eigene Planung bleibt (nur ein fehlendes Fussverkehrsnetz kommt aus dem Geoportal). Bis dahin: Textvergleich mit dem Start.
        const startX = x.aufteilung ? musterStart(x, segmenteHeuteVon(x), city, cityCfg.breiten) : null
        const zustand = x.aufteilung ? herkunftVon(x.aufteilung, startX) : null
        if (x.aufteilung && zustand === 'start') neu.aufteilung = planungNachBestand(x.aufteilung, startX, () => musterStart(neu, segmenteHeuteVon(neu, segmentAvNeu), city, cityCfg.breiten))
        else if (x.aufteilung) neu.aufteilung = zustand === 'hand' ? x.aufteilung : mitTrottoirs(x.aufteilung, neu.trottoir!)
        // ein schon gewähltes Netz bleibt; sonst das aus dem Geoportal (kein Element, darum auch in einer eigenen Planung)
        if (neu.aufteilung && netz && fussnetzOptionen(city).includes(netz.netz) && !neu.aufteilung.fussnetz) neu.aufteilung = { ...neu.aufteilung, fussnetz: netz.netz, fussnetzQuelle: 'geoportal' }
        return neu
      }))
      const trText = (m: number | null | undefined, g?: number | null) => (m != null ? `${numDE(m, 2)} m${g != null ? ` hinter einem Grünstreifen von ${numDE(g, 2)} m` : ''}` : m === undefined ? 'nicht messbar' : 'keines')
      const aufTr = (ja: boolean, m: number | null | undefined) => (ja && m != null ? ' (mit Parkierung auf Trottoirniveau)' : '')
      // Längsparkierung am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4): erfasste Feldtiefe und angesetzte Breite nach der Parkregel
      const pText = (x?: { tiefe: number; art: string; winkel?: number; angenommen?: boolean; angesetzt?: number }, seite?: string) => (x && x.art !== 'laengs'
        ? ` · Parkierung Seite ${seite} ${x.art === 'schraeg' ? `schräg${x.winkel ? ` ${x.winkel}°` : ''}` : x.art === 'quer' ? 'senkrecht' : 'schräg oder senkrecht'} ${numDE(x.tiefe, 2)} m${x.angenommen ? ' (angenommen)' : ''}`
        : x?.angesetzt != null ? ` · Längsparkierung Seite ${seite}: Parkfelder ${parkMassText(x.tiefe, x.angesetzt)}${x.angesetzt - x.tiefe > 0.005 ? ' (zur Fahrbahn hin ergänzt, Rechenannahme)' : ''}` : '')
      if (park != null) setMsg(`Amtliche Vermessung${park.length ? ' und Parkfelder' : ''} geladen. Trottoir Seite A ${trText(tr.rechts, tr.gruen?.rechts)}${aufTr(pt.rechts, tr.rechts)}, Seite B ${trText(tr.links, tr.gruen?.links)}${aufTr(pt.links, tr.links)}` +
        `${fb ? `, Fahrbahnbreite ${numDE(Math.round(fb.median * 10) / 10, 1)} m` : ''} (Median der Querschnitte ${fbAv?.messung === 'bord'
          ? 'alle 1 m senkrecht zum AV-Bord, ohne Einmündungen' : 'alle 5 m quer zur OSM-Achse, aus OSM geschätzt'})`
        + `${pText(tiefe.rechts, 'A')}${pText(tiefe.links, 'B')}`
        + `${versetzt ? ` · Parkierung versetzt (abwechselnd Seite A und B; Seite ${versetzt === 'rechts' ? 'A' : 'B'} zählt im Querschnitt nicht)` : ''}`
        + (['rechts', 'links'] as const).map(k => { const z = zweirad[k]; return z ? ` · ${z.art === 'beide' ? 'Velo- und Motorradfelder' : z.art === 'motorrad' ? 'Motorradfelder' : 'Velofelder'} Seite ${k === 'rechts' ? 'A' : 'B'} `
          + `(${numDE(z.tiefe, 2)} m tief, ${Math.round(z.anteil * 100)} % der Länge${z.trottoir ? ', auf dem Trottoir' : ''}; in der Planung als Zweiradabstellplatz)` : '' }).join('')
        + `${streifen ? ` · Mittelstreifen Seite ${streifen.seite === 'rechts' ? 'A' : 'B'} (${numDE(streifen.breite, 2)} m breit, ${streifen.laenge} m lang): die Fahrbahn reicht bis zum Streifen; `
          + (streifen.dahinter < 3 ? `dahinter nur ein Streifen von ${numDE(streifen.dahinter, 1)} m, vermutlich eine Haltestelleninsel mit Veloumfahrung: ÖV-Angebot und Haltestellentyp wählen und die AV neu laden`
            : `dahinter liegt ein zweiter Fahrbahnteil von ${numDE(streifen.dahinter, 1)} m (Gegenfahrbahn oder Tram-/Bustrassee), der nicht zu diesem Abschnitt gehört`) : ''}`
        + `${hsi?.perron ? ` · Perron Seite ${hsi.seite === 'rechts' ? 'A' : 'B'} (Trottoirfläche mit Wartehalle aus OSM): Wartebereich ${numDE(hsi.insel, 2)} m, `
          + `Fahrbahn bis zum Perron ${numDE(hsi.innen, 1)} m; die Strasse dahinter (${numDE(hsi.aussen, 1)} m) gehört nicht zum Abschnitt; Haltestellentyp angenommen, bitte prüfen` : ''}`
        + `${hsi && !hsi.perron ? ` · Haltestelleninsel Seite ${hsi.seite === 'rechts' ? 'A' : 'B'}: Wartebereich ${numDE(hsi.insel, 2)} m, dahinter `
          + `${hsi.aussen < 3 ? 'Veloumfahrung' : 'Fahrspur'} ${numDE(hsi.aussen, 2)} m, Fahrbahn bis zur Insel ${numDE(hsi.innen, 1)} m`
          + `${hsi.wartehalle === 'insel' ? ', Wartehalle auf der Insel (OSM)' : hsi.wartehalle === 'hinten' ? ', Wartehalle hinter der Veloumfahrung (OSM)'
            : hsi.wartehalle === 'keine' ? ', Insel ohne Wartehalle (OSM)' : ''}; Haltestellentyp angenommen, bitte prüfen` : ''}.`, 'ok')
      // Markierungen im Luftbild für die Spurbreiten von heute (markierungenAbschnitt, seit 25.10.2026: beim Wechsel in
      // die Planung aus AV und Luftbild messen); einmal je Abschnitt, im Hintergrund. Eine unveränderte Planung folgt.
      if ((!s.markierung || !s.markierung.stationen) && !s.ohneFahrbahn) {   // ohne Stationen (ältere Datei): neu lesen, damit die Markierung je Segment gilt (E8b)
        setMkLaden(secId)
        // seit 13.11.2026 zusätzlich je Segment ein Querschnitt an der Segmentmitte (jedes Segment hat einen eigenen)
        markierungenAbschnitt(achsen, flaechen, s.datenOrt?.stadt === 'bern' ? 'bern2026' : 'swissimage', segmentMitten(achsen)).then(m => {
          setSections(prev => prev.map(x => {
            if (x.id !== secId) return x
            // Start vor den Markierungen (Musterquerschnitt), nur für eine Planung ohne Zustand (ältere Daten, herkunftVon)
            const vorher = musterStart(x, segmenteHeuteVon(x), city, cityCfg.breiten)
            // Querstriche der gelesenen Querschnitte für die Kartenebene «Erkannte Markierungen» (nicht im Abschnitt gespeichert)
            const { striche, ...mOhne } = m ?? { striche: undefined }
            if (striche?.length) setEbenen(prev => ebenenMischen(prev, { markierung: striche.map((st, k) => ({
              id: `mk:${secId}:${k}`, linien: [[zuWgs(st.a[0], st.a[1]), zuWgs(st.b[0], st.b[1])]], klasse: st.art,
              text: st.art === 'linie' ? 'Im Luftbild erkannte Linie' : 'Bordkante (AV), Rand der Messung' })) }))
            const neu: Section = { ...x, markierung: m ? mOhne as NonNullable<Section['markierung']> : { breiten: [], querschnitte: 0, stuecke: [] } }
            // seit 14.11.2026 (K4, Entscheid 16, Abnahmetest 3): nur eine Planung im Zustand «start» folgt den erkannten Breiten; eine
            // eigene Planung bleibt, auch wenn sie dem Bestand gleicht (bis dahin: Textvergleich der Teile)
            neu.aufteilung = planungNachBestand(x.aufteilung, vorher, () => musterStart(neu, segmenteHeuteVon(neu), city, cityCfg.breiten))
            return neu
          }))
        }).catch(() => {
          setSections(prev => prev.map(x => (x.id === secId ? { ...x, markierung: { breiten: [], querschnitte: 0, stuecke: [] } } : x)))
        }).finally(() => setMkLaden(l => (l === secId ? null : l)))
      }
    } catch (err) {
      const t = (err as Error).message
      setMsg(`Amtliche Vermessung: ${t}`, t.includes('nicht erreichbar') ? 'error' : 'info')
    } finally { setPlanAvLaden(null) }
  }
  // Planung verworfen oder Abschnitt weg → AV ausblenden.
  useEffect(() => {
    if (planAv && !sections.some(s => s.id === planAv.secId && s.aufteilung)) setPlanAv(null)
  }, [sections, planAv])
  // Für die Karte nur die gezeigten Arten umrechnen (viele hundert Flächen je Kachel).
  const planAvWgs = useMemo(() => (planAv ? {
    flaechen: planAv.flaechen.filter(f => f.art in AV_FARBEN)
      .map(f => ({ art: f.art, ringe: f.ringe.map(r => r.map(p => zuWgs(p[0], p[1]))) })),
    park: planAv.park.map(f => ({ verbot: f.verbot, ...(f.zweirad ? { zweirad: true } : {}), ringe: f.ringe.map(r => r.map(p => zuWgs(p[0], p[1]))) })),
    quelle: [avQuelle(cfgFuer(sections.find(s=>s.id===planAv.secId)).avKanton ?? 'Schweiz'), ...(planAv.park.length && cfgFuer(sections.find(s=>s.id===planAv.secId)).parkierung ? [PARK_QUELLE[cfgFuer(sections.find(s=>s.id===planAv.secId)).parkierung!] ?? ''] : [])]
      .filter(Boolean).join(' · '),
  } : null), [planAv, sections])

  // Element für Element (plan) mit der eigenen Leiste; die Breite einer Seite bzw. ein Feld der Segmenttabelle misst seit 17.11.2026 das
  // Messwerkzeug der Karte (breiteMessen, segmentMessen)
  const messungStarten = (secId: number, seite: 'A' | 'B', teil?: { ziel: 'plan' | 'heute'; nr?: number }, segment?: Messung['segment']) => {
    const map = mapRef.current
    if (!map) return
    setTeilModus(false)
    messWerkzeugFuer(map)?.aus()
    const idx = sections.findIndex(s => s.id === secId)
    if (idx < 0) return
    // Die Bordsteinkanten kommen für das, was nach abschnittInsBild im Bild ist. In den Querschnitt eines Segments
    // (seit 12.11.2026): das Segment ins Bild statt des ganzen Abschnitts
    const segGeom = segment?.ziel === 'querschnitt' || segment?.ziel === 'plan' ? candsRef.current.find(c => c.id === segment.candId)?.geom : undefined
    const ziel = segGeom?.length ? punkteInsBild(map, segGeom) : abschnittInsBild(map, sections[idx])
    const b = map.getBounds()
    const { e, n, r } = ziel ? avAusschnitt(ziel[0][0], ziel[0][1], ziel[1][0], ziel[1][1])
      : avAusschnitt(b.getSouth(), b.getWest(), b.getNorth(), b.getEast())
    const segTitel = segment ? `Segment ${segment.nr ?? ''}${segment.ziel === 'querschnitt' ? ' · heute' : ' · Planung'}` : null
    setMessung({ secId, seite, titel: segTitel ?? `Abschnitt ${idx + 1}`, modus: 'hand', kanten: [], laden: true, punkte: [],
      ...(segment ? { segment } : {}),
      plan: true, teilArt: 'Trottoir' as TeilArt, ziel: teil?.ziel ?? 'plan', teilNr: teil?.nr, wie: teil?.nr != null ? 'teil' as const : 'neu' as const })
    void messAvLaden(e, n, r)
  }
  // Karte weit verschoben → Bordsteinkanten um die neue Mitte nachladen.
  const messAktiv = messung != null
  useEffect(() => {
    const map = mapRef.current
    if (!map || !messAktiv) return
    const onMove = () => {
      const m = messungRef.current
      if (!m || m.laden || !m.geladen) return
      const b = map.getBounds(), neu = avAusschnitt(b.getSouth(), b.getWest(), b.getNorth(), b.getEast())
      if (Math.hypot(neu.e - m.geladen.e, neu.n - m.geladen.n) > 0.6 * m.geladen.r) void messAvLaden(neu.e, neu.n, neu.r)
    }
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMessung(null) }
    map.on('moveend', onMove)
    window.addEventListener('keydown', onKey)
    return () => { map.off('moveend', onMove); window.removeEventListener('keydown', onKey) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messAktiv])
  const messKlick = (lat: number, lon: number) => {
    const m = messungRef.current
    if (!m) return
    const p = zuLv95(lat, lon)
    if (m.halt) {
      // Haltestellenmarkierung (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): jeder Punkt an der nächsten AV-Bordkante im Fangradius
      // (wie «Zwei Punkte», aber ohne Lot auf den ersten Punkt: beide liegen längs derselben Kante), sonst am Klickpunkt; auch während
      // die Kanten laden und ohne AV. Ein dritter Klick beginnt neu
      const map = mapRef.current
      let radius = 0
      if (map && m.kanten.length) {
        const pt = map.latLngToContainerPoint([lat, lon]), q2 = map.containerPointToLatLng([pt.x + QS_FANG_PX, pt.y])
        radius = Math.min(QS_FANG_MAX_M, abstand(p, zuLv95(q2.lat, q2.lng)))
      }
      const f = haltPunktFangen(p, m.kanten, radius)
      const neu = m.punkte.length >= 2
      const punkte = neu ? [f.p] : [...m.punkte, f.p], kante = neu ? [f.kante] : [...m.halt.kante, f.kante]
      setMessung({ ...m, punkte, halt: { ...m.halt, kante },
        ergebnis: punkte.length === 2 ? { breite: abstand(punkte[0], punkte[1]), von: punkte[0], bis: punkte[1] } : undefined })
      return
    }
    if (m.modus === 'flaeche') {
      if (m.laden) return
      const r = messeFlaeche(p, m.kanten)
      setMessung({ ...m, punkte: [], ergebnis: r ? { breite: r.breite, von: r.von, bis: r.bis } : undefined,
        fehler: r ? undefined : `Keine zwei Kanten gefunden: in die Fläche klicken, höchstens ${FANG_M} m von einer Kante, oder mit «Zwei Punkte» messen.` })
    } else if (m.modus === 'kante') {
      if (m.laden) return
      const r = messeAbKante(p, m.kanten)
      setMessung({ ...m, punkte: [],
        ergebnis: r ? { breite: r.breite, von: r.fuss, bis: p } : undefined,
        fehler: r ? undefined : `Keine Bordsteinkante innert ${FANG_M} m. Näher bei der Kante klicken oder mit «Zwei Punkte» messen.` })
    } else {
      // Nahe einer Bordsteinkante (orange) rastet der Punkt auf ihr ein (seit 27.10.2026), der zweite rechtwinklig zum
      // ersten; Fangradius wie beim Querschnitt am Luftbild (QS_FANG_PX Bildschirmpunkte, höchstens QS_FANG_MAX_M)
      const map = mapRef.current
      let q = p
      if (map && m.kanten.length) {
        const pt = map.latLngToContainerPoint([lat, lon]), q2 = map.containerPointToLatLng([pt.x + QS_FANG_PX, pt.y])
        const radius = Math.min(QS_FANG_MAX_M, abstand(p, zuLv95(q2.lat, q2.lng)))
        q = fangeAnKante(p, m.kanten, radius, m.punkte.length === 1 ? m.punkte[0] : undefined) ?? p
      }
      const punkte = m.punkte.length >= 2 ? [q] : [...m.punkte, q]
      setMessung({ ...m, punkte, fehler: undefined,
        ergebnis: punkte.length === 2 ? { breite: abstand(punkte[0], punkte[1]), von: punkte[0], bis: punkte[1] } : undefined })
    }
  }
  const messKlickRef = useRef(messKlick)
  messKlickRef.current = messKlick
  // Teil für Teil: die Messung als neues Teil anfügen (rechts, Rand der Seite A) oder auf ein bestehendes Teil übertragen
  const messungAlsTeil = (ziel: 'neu' | 'teil' | 'fahrbahn') => {
    const m = messungRef.current
    if (!m?.ergebnis || !m.plan) return
    const wert = aufZentimeter(m.ergebnis.breite)
    // neues Element an der gewählten Stelle (die Position war nicht wählbar, «Heute» hat keine Liste)
    const neuTeile = (teile: Teil[]) => {
      if (ziel !== 'neu') return teile.map((t, i) => (i === m.teilNr ? { ...t, breite: wert, angenommen: undefined } : t))
      const t = [...teile]; t.splice(Math.min(m.an ?? t.length, t.length), 0, { art: m.teilArt ?? 'Trottoir', breite: wert }); return t
    }
    // In den Querschnitt von heute eines Segments (seit 12.11.2026, Etappe E5): SegmentHand.querschnitt, ausgehend vom
    // Querschnitt von heute des Segments (heuteJeSegment); Fahrbahnbreite als Fahrbahn des Segments
    if (m.ziel === 'heute' && m.segment?.ziel === 'querschnitt') {
      const x = segmentHeuteFuer(m.segment.candId)
      if (!x) return
      if (ziel === 'fahrbahn') segmentFahrbahnSetzen(m.segment.candId, wert, 'gemessen')
      else segmentHeuteSetzen(m.segment.candId, neuTeile(x.h.heute.a0.teile))
      setMessung({ ...m, punkte: [], ergebnis: undefined })
      const wo = `im Querschnitt von heute von Segment ${m.segment.nr ?? ''}`
      setMsg(ziel === 'fahrbahn' ? `${numDE(wert, 2)} m als Fahrbahnbreite von Segment ${m.segment.nr ?? ''} übernommen; weiter messen oder «Fertig».`
        : ziel === 'neu' ? `${numDE(wert, 2)} m als neues Element «${TEIL_LABEL[m.teilArt ?? 'Trottoir']}» ${wo} eingefügt; weiter messen oder «Fertig».`
        : `${numDE(wert, 2)} m als Breite von Element ${(m.teilNr ?? 0) + 1} ${wo} übernommen; weiter messen oder «Fertig».`, 'ok')
      return
    }
    // In die Planung eines Segments von Hand (seit 12.11.2026, Etappe E8): segmentPlanung[candId].aufteilung; besteht sie nicht
    // (mehr), geschieht nichts (die Messung startet nur aus der Liste, die sie bearbeitet)
    if ((m.ziel ?? 'plan') === 'plan' && m.segment?.ziel === 'plan') {
      const candId = m.segment.candId
      const w = sections.find(s => s.id === m.secId)?.segmentPlanung?.[candId]
      if (!w?.aufteilung) { setMsg(`Segment ${m.segment.nr ?? ''} hat keine Planung von Hand mehr.`, 'info'); return }
      undoMerken(`Messung in Segment ${m.segment.nr ?? ''} rückgängig`)
      setSections(prev => prev.map(s => {
        const alt = s.id === m.secId ? s.segmentPlanung?.[candId] : undefined
        if (!alt?.aufteilung) return s
        const a = ziel === 'fahrbahn' ? { ...alt.aufteilung, fahrbahn: wert } : { ...alt.aufteilung, teile: neuTeile(alt.aufteilung.teile) }
        return { ...s, segmentPlanung: { ...s.segmentPlanung, [candId]: { ...alt, aufteilung: a } } }
      }))
      setMessung({ ...m, punkte: [], ergebnis: undefined })
      const wo = `in der Planung von Segment ${m.segment.nr ?? ''}`
      setMsg(ziel === 'fahrbahn' ? `${numDE(wert, 2)} m als Fahrbahnbreite ${wo} übernommen; weiter messen oder «Fertig».`
        : ziel === 'neu' ? `${numDE(wert, 2)} m als neues Element «${TEIL_LABEL[m.teilArt ?? 'Trottoir']}» ${wo} eingefügt; weiter messen oder «Fertig».`
        : `${numDE(wert, 2)} m als Breite von Element ${(m.teilNr ?? 0) + 1} ${wo} übernommen; weiter messen oder «Fertig».`, 'ok')
      return
    }
    // Querschnitt von heute ohne Segment: seit 14.11.2026 (Entscheid 6) gibt es keinen des Abschnitts mehr; gemessen wird je Segment
    if (m.ziel === 'heute') { setMsg('Der Querschnitt von heute gilt je Segment: im Reiter «Bestand» das Segment wählen und dort messen.', 'info'); return }
    // Als Fahrbahnbreite (seit 27.10.2026: ganze Fläche messen, dann die Elemente; das letzte ergibt sich mit «= Rest»)
    if (ziel === 'fahrbahn') {
      setSections(prev => prev.map(s => {
        if (s.id !== m.secId) return s
        const a = s.aufteilung ?? { ...startAufteilung(s, city, cityCfg.breiten), herkunft: 'start' as const }
        return { ...s, aufteilung: { ...a, fahrbahn: wert } }
      }))
      setMessung({ ...m, punkte: [], ergebnis: undefined })
      setMsg(`${numDE(wert, 2)} m als Fahrbahnbreite der Planung übernommen; die übrigen Elemente messen, das letzte mit «= Rest» in der Liste.`, 'ok')
      return
    }
    setSections(prev => prev.map(s => {
      if (s.id !== m.secId) return s
      const a = s.aufteilung ?? startAufteilung(s, city, cityCfg.breiten)
      return { ...s, aufteilung: { ...a, teile: neuTeile(a.teile), herkunft: 'hand' } }   // Messen in die Planung: Planung von Hand (seit 14.11.2026)
    }))
    setMessung({ ...m, punkte: [], ergebnis: undefined })
    setMsg(ziel === 'neu' ? `${numDE(wert, 2)} m als neues Element «${TEIL_LABEL[m.teilArt ?? 'Trottoir']}» in der Planung eingefügt; weiter messen oder «Fertig».`
      : `${numDE(wert, 2)} m als Breite von Element ${(m.teilNr ?? 0) + 1} in der Planung übernommen; weiter messen oder «Fertig».`, 'ok')
  }
  // ── Breite messen mit dem Messwerkzeug der Karte (seit 17.11.2026; vorher eigene Leiste «Breite messen») ──────────────────────────
  // Abschnitt bzw. Segment ins Bild, Messart vorgewählt wie bisher, «übernehmen» schreibt ins Feld und schliesst das Werkzeug.
  const kartenMessen = (art: 'kante' | 'flaeche' | 'hand', ziel: MessZiel) => {
    const map = mapRef.current, mw = messWerkzeugFuer(map)
    if (!map || !mw) return
    setTeilModus(false); setMessung(null); setQsa(null)
    mw.starten(art, ziel)
  }
  // «📏 Am Luftbild messen» einer Seite: Velostrasse und Wege mit «Ganze Fläche», sonst ab der AV-Kante. Velostrasse: die Breite ist das
  // Fahrband ohne Parkierung (Q 9), mit «Ganze Fläche» gemessen je Seite mit Parkierung 1,90 m weg
  const breiteMessen = (secId: number, seite: 'A' | 'B') => {
    const idx = sections.findIndex(s => s.id === secId), map = mapRef.current
    if (idx < 0 || !map) return
    abschnittInsBild(map, sections[idx])
    const f = seite === 'A' ? seiteA(sections[idx]) : seiteB(sections[idx])
    const titel = `Abschnitt ${idx + 1}, Seite ${seite}`
    const zusatz = f.ist === 'Velostrasse' ? ' (mit «Ganze Fläche»: ohne Parkierung, 1,90 m je Seite mit Parkierung)' : ''
    kartenMessen(FLAECHEN_FORMEN.includes(f.ist as IstFuehrungsform) ? 'flaeche' : 'kante', { text: `Breite ${titel}${zusatz}`, schliessen: true,
      setzen: (gemessen, { form }) => {
        const s = sectionsRef.current.find(x => x.id === secId)
        const fs = s && (seite === 'A' ? seiteA(s) : seiteB(s))
        const parkWeg = form === 'flaeche' && s && fs?.ist === 'Velostrasse'
          ? 1.9 * ([seiteA(s), ...(s.richtung === 'beide' ? [seiteB(s)] : [])].filter(x => x.parkenRechts === 'ja').length) : 0
        const wert = aufZentimeter(Math.max(0, gemessen - parkWeg))
        setSections(prev => prev.map(x => (x.id === secId ? setzeGemesseneBreite(x, seite, wert) : x)))
        setMsg(`Breite ${numDE(wert, 2)} m gemessen (${titel})${parkWeg ? `, ohne Parkierung ${numDE(parkWeg, 2)} m` : ''}.`, 'ok')
      } })
  }
  // Wert in ein Feld der Segmenttabelle (Breite je Way-Seite, Herkunft «gemessen»; Trottoir; Insel von Hand). Codeprüfung 16.11.2026
  // (VC5): dieselben Grenzen wie die Fall-Datei (fallDatei.handGueltig); ausserhalb bleibt das Werkzeug offen und meldet es
  const segmentFeldSetzen = (candId: number, way: 'rechts' | 'links', ziel: SegmentMessZiel, titel: string, gemessen: number): boolean => {
    const c = candsRef.current.find(x => x.id === candId)
    if (!c) return true
    // seit 14.11.2026 über handSetzen: hat das Segment einen Querschnitt von heute von Hand, geht der Wert in dessen Element (K3a)
    const wert = aufZentimeter(gemessen), insel = c.hand?.insel ?? { breite: 2, laenge: 10 }
    const [min, max, text] = ziel === 'breite' ? [0, 10, 'Breite 0 bis 10 m'] : ziel === 'trottoir' ? [0, 20, 'Trottoir 0 bis 20 m']
      : ziel === 'inselBreite' ? [0.01, 12, 'Inselbreite über 0 bis 12 m'] : [1, 60, 'Insellänge 1 bis 60 m']
    const pruef = ziel === 'inselLaenge' ? Math.round(wert) : wert
    if (!(pruef >= min && pruef <= max)) { setMsg(`${numDE(wert, 2)} m gemessen, nicht übernommen: ${text}.`, 'info'); return false }
    const patch: Partial<SegmentHand> = ziel === 'breite' ? { breite: { [way]: wert }, breiteGemessen: { ...(c.hand?.breiteGemessen ?? {}), [way]: true } }
      : ziel === 'trottoir' ? { trottoir: { [way]: wert } }
      : { insel: ziel === 'inselBreite' ? { ...insel, breite: wert } : { ...insel, laenge: Math.round(wert) } }
    segmentHandSetzen(c.id, handSetzen(c.hand, patch, handKontext(c)))
    setMsg(`${numDE(wert, 2)} m gemessen (${titel}) und ins Segment übernommen.`, 'ok')
    return true
  }
  // ── Haltestellenmarkierung messen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5, Entscheid 8; haltestelleGemessen.ts) ──────────
  // Aus der Liste im Reiter «Bestand» (neue Messung oder «neu messen») und aus den Zeilen «Haltestelle A/B» der Segmenttabelle (Seite
  // und Segment ins Bild). Die Bordkanten der AV kommen wie bei der Breitenmessung; ohne AV der Stadt (kein avKanton) ohne Fangen.
  const haltMessungStarten = (secId: number, opts: { seite?: 'A' | 'B'; ersetzt?: string; candId?: number } = {}) => {
    const map = mapRef.current
    const idx = sections.findIndex(s => s.id === secId)
    if (!map || idx < 0) return
    setTeilModus(false)
    const sec = sections[idx]
    const alt = opts.ersetzt ? sec.haltestellenGemessen?.find(x => x.id === opts.ersetzt) : undefined
    const segGeom = opts.candId != null ? candsRef.current.find(c => c.id === opts.candId)?.geom : undefined
    const ziel = alt ? punkteInsBild(map, [zuWgs(alt.a[0], alt.a[1]), zuWgs(alt.b[0], alt.b[1])])
      : segGeom?.length ? punkteInsBild(map, segGeom) : abschnittInsBild(map, sec)
    const b = map.getBounds()
    const { e, n, r } = ziel ? avAusschnitt(ziel[0][0], ziel[0][1], ziel[1][0], ziel[1][1])
      : avAusschnitt(b.getSouth(), b.getWest(), b.getNorth(), b.getEast())
    const ohneAv = !cfgFuer(sec).avKanton
    const nr = opts.candId != null ? segmentNummern.get(opts.candId) : undefined
    setMessung({ secId, seite: opts.seite ?? 'A', modus: 'hand', kanten: [], laden: !ohneAv, punkte: [],
      titel: `Abschnitt ${idx + 1}${opts.seite ? `, Seite ${opts.seite}` : ''}${nr ? ` (Segment ${nr})` : ''}${alt ? ' · neu messen' : ''}`,
      halt: { kante: [], ...(opts.seite ? { seite: opts.seite } : {}), ...(alt ? { ersetzt: alt.id } : {}), ...(ohneAv ? { ohneAv: true } : {}) } })
    if (!ohneAv) void messAvLaden(e, n, r)
  }
  // Lage der gesetzten Punkte (Messleiste): Seite, Stationen und Länge in der Abwicklung der Achse, wie im Plan
  const haltMessungVorschau = (m: Messung) => {
    if (!m.halt || m.punkte.length !== 2) return null
    const sec = sections.find(s => s.id === m.secId)
    const achsen = sec ? avAchsen(sec, true) : []
    if (!achsen.length) return null
    const x = haltMessungAus({ p: m.punkte[0], kante: !!m.halt.kante[0] }, { p: m.punkte[1], kante: !!m.halt.kante[1] }, m.halt.ersetzt ?? 'vorschau')
    return { m: x, lage: haltMessungLage(x, abwicklung(achsen)) }
  }
  const haltMessungUebernehmen = () => {
    const m = messungRef.current
    if (!m?.halt || m.punkte.length !== 2) return
    const ersetzt = m.halt.ersetzt
    const neu = haltMessungAus({ p: m.punkte[0], kante: !!m.halt.kante[0] }, { p: m.punkte[1], kante: !!m.halt.kante[1] }, ersetzt)
    const v = haltMessungVorschau(m)
    undoMerken('Haltestellenmarkierung rückgängig')
    setSections(prev => prev.map(s => {
      if (s.id !== m.secId) return s
      const liste = s.haltestellenGemessen ?? []
      return { ...s, haltestellenGemessen: ersetzt && liste.some(x => x.id === ersetzt) ? liste.map(x => (x.id === ersetzt ? neu : x)) : [...liste, neu] }
    }))
    setMessung(null)
    const kante = ohneKanteText(neu)
    setMsg(`Haltestellenmarkierung ${ersetzt ? 'neu gemessen' : 'übernommen'}${v ? `: Seite ${v.lage.seite.toUpperCase()}, Station ${numDE(v.lage.s0, 1)}–${numDE(v.lage.s1, 1)} m, Länge ${numDE(v.lage.laenge, 2)} m` : ''}${kante ? ` (${kante})` : ''}. Sie gilt im Plan vor BAV, OSM-Plattform und Annahme.`, 'ok')
  }
  const haltMessungLoeschen = (secId: number, id: string) => {
    undoMerken('Löschen der Haltestellenmarkierung rückgängig')
    setSections(prev => prev.map(s => {
      if (s.id !== secId || !s.haltestellenGemessen?.some(x => x.id === id)) return s
      const liste = s.haltestellenGemessen.filter(x => x.id !== id)
      const { haltestellenGemessen: _alt, ...rest } = s; void _alt
      return liste.length ? { ...s, haltestellenGemessen: liste } : rest
    }))
    setMsg('Haltestellenmarkierung gelöscht; die Haltestelle folgt wieder BAV, OSM bzw. der Annahme.', 'ok')
  }
  // ── Fussgängerstreifen von Hand (seit 14.11.2026, Plan AV-Geometrie A5; fgsHand.ts, kartenbaustein/streifenHand.ts) ───────────────────
  // Klick auf einen FGS im Plan (Reiter «Bestand», Übersichtspläne) öffnet den Bearbeiter wie im fgsCheck: die Teilstreifen mit ziehbaren
  // Enden auf dem Luftbild; ein Ende nahe der AV-Bordkante sitzt 0,30 m vor ihr, auf der gezogenen Richtung (endeAmBordFangen, Fangradius
  // wie beim Querschnitt am Luftbild); Breite, Teilen und Verbinden; «zurücksetzen» löscht die Angabe. Jede Änderung gilt sofort
  // (Section.fgsHand) in allen drei Plänen, im Profil am FGS und im Bericht («Lage von Hand angepasst»).
  const [fgsBearb, setFgsBearb] = useState<FgsBearb | null>(null)
  const fgsBearbRef = useRef<FgsBearb | null>(null)
  fgsBearbRef.current = fgsBearb
  const fgsBearbeiten = (secId: number, k: FgsKlick) => {
    const sec = sectionsRef.current.find(s => s.id === secId)
    if (!sec || !k.teile.length) return
    const b = bestandDaten.get(secId)
    const pb = b && !b.fehler ? planBordGemerkt(b.ab, b.bordFlaechen ?? b.flaechen, b.osm ? abzweigungenVon(b.osm.knoten, b.ab, b.osm.zufahrten) : []) : null
    const hand = sec.fgsHand?.find(h => h.id === k.id)
    const teile = hand?.teile ?? k.teile
    setMessung(null); setQsa(null); setTeilModus(false)
    setFgsBearb({ secId, id: k.id, titel: k.titel, teile, breite: hand?.breite ?? k.breite, linien: fgsFangLinien(pb) })
    const map = mapRef.current, pts = teile.flatMap(t => [t.p0, t.p1])
    if (map && pts.length) {
      const c = zuWgs(pts.reduce((m, p) => m + p[0], 0) / pts.length, pts.reduce((m, p) => m + p[1], 0) / pts.length)
      map.setView([c.lat, c.lon], Math.max(map.getZoom(), 20))
    }
    setMsg(`${k.titel}: Enden auf der Karte ziehen${pb ? ' (fangen an der AV-Bordkante)' : ''}.`, 'info')
  }
  const fgsSpeichern = (b: FgsBearb, teile: TeilHand[], breite: number, text: string) => {
    const neu = fgsHandSetzen(undefined, { id: b.id, teile, ...(breite !== STREIFEN_BREITE_STANDARD_M ? { breite } : {}) })[0]
    undoMerken('Fussgängerstreifen von Hand rückgängig')
    setSections(prev => prev.map(s => (s.id === b.secId ? { ...s, fgsHand: fgsHandSetzen(s.fgsHand, neu) } : s)))
    setFgsBearb({ ...b, teile: neu.teile, breite })
    setMsg(text, 'ok')
  }
  const fgsEndeGezogen = (teil: number, ende: 0 | 1, lat: number, lon: number) => {
    const b = fgsBearbRef.current
    const t = b?.teile[teil]
    if (!b || !t) return
    const p = zuLv95(lat, lon), map = mapRef.current
    let radius = 0
    if (map && b.linien.length) {
      const pt = map.latLngToContainerPoint([lat, lon]), q2 = map.containerPointToLatLng([pt.x + QS_FANG_PX, pt.y])
      radius = Math.min(QS_FANG_MAX_M, abstand(p, zuLv95(q2.lat, q2.lng)))
    }
    const f = endeAmBordFangen(p, ende === 0 ? t.p1 : t.p0, b.linien, radius)
    const neuT: TeilHand = ende === 0 ? { p0: f.p, p1: t.p1 } : { p0: t.p0, p1: f.p }
    if (teilLaenge(neuT) < TEIL_HAND_MIN_M) { setFgsBearb({ ...b }); setMsg('Das Ende liegt zu nahe am anderen Ende des Teils: nicht übernommen.', 'info'); return }
    fgsSpeichern(b, b.teile.map((x, i) => (i === teil ? neuT : x)), b.breite,
      `${b.titel}, Teil ${teil + 1}: Ende ${f.bord ? 'an der AV-Bordkante gefangen (0,30 m davor)' : 'frei gesetzt (keine AV-Bordkante im Fangradius)'}, Länge ${numDE(teilLaenge(neuT), 2)} m. ${LAGE_VON_HAND}.`)
  }
  const fgsTeilen = (i: number) => {
    const b = fgsBearbRef.current
    const tt = b?.teile[i] ? teilTeilen(b.teile[i]) : null
    if (!b || !tt) { setMsg('Der Teil ist zu kurz zum Teilen.', 'info'); return }
    fgsSpeichern(b, [...b.teile.slice(0, i), ...tt, ...b.teile.slice(i + 1)], b.breite, `${b.titel}: Teil ${i + 1} geteilt (Lücke 2,00 m); die Enden an der Insel auf der Karte ziehen.`)
  }
  const fgsVerbinden = () => {
    const b = fgsBearbRef.current
    const t = b ? teileVerbinden(b.teile) : null
    if (!b || !t) return
    fgsSpeichern(b, [t], b.breite, `${b.titel}: Teile zu einem Streifen verbunden, Länge ${numDE(teilLaenge(t), 2)} m.`)
  }
  const fgsBreite = (v: number) => {
    const b = fgsBearbRef.current
    if (!b || !Number.isFinite(v) || v < STREIFEN_BREITE_MIN_M || v > STREIFEN_BREITE_MAX_M) return
    fgsSpeichern(b, b.teile, v, `${b.titel}: Breite ${numDE(v, 2)} m.`)
  }
  const fgsZuruecksetzen = () => {
    const b = fgsBearbRef.current
    if (!b) return
    undoMerken('Zurücksetzen des Fussgängerstreifens rückgängig')
    setSections(prev => prev.map(s => {
      if (s.id !== b.secId || !s.fgsHand?.some(h => h.id === b.id)) return s
      const liste = fgsHandOhne(s.fgsHand, b.id)
      const { fgsHand: _alt, ...rest } = s; void _alt
      return liste ? { ...s, fgsHand: liste } : rest
    }))
    setFgsBearb(null)
    setMsg(`${b.titel}: Lage von Hand gelöscht, der gerechnete Streifen gilt wieder.`, 'ok')
  }
  useEffect(() => {
    if (!fgsBearb) return
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setFgsBearb(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fgsBearb != null])   // eslint-disable-line react-hooks/exhaustive-deps
  // Für die Karte: Teile und Fanglinien in WGS84; die Linien nur bis FGS_LINIEN_M um den Streifen (Anzeige; gefangen wird an allen)
  const fgsAnzeige: FgsBearbeitungAnzeige | null = useMemo(() => {
    if (!fgsBearb) return null
    const pts = fgsBearb.teile.flatMap(t => [t.p0, t.p1])
    const c: P = [pts.reduce((m, p) => m + p[0], 0) / pts.length, pts.reduce((m, p) => m + p[1], 0) / pts.length]
    const w = (p: P) => zuWgs(p[0], p[1])
    return { teile: fgsBearb.teile.map(t => [w(t.p0), w(t.p1)] as [{ lat: number; lon: number }, { lat: number; lon: number }]), breite: fgsBearb.breite,
      linien: fgsBearb.linien.filter(l => l.some(p => abstand(p, c) <= FGS_LINIEN_M)).map(l => l.map(w)), onEnde: (i, e, lat, lon) => fgsEndeGezogenRef.current(i, e, lat, lon) }
  }, [fgsBearb])
  const fgsEndeGezogenRef = useRef(fgsEndeGezogen)
  fgsEndeGezogenRef.current = fgsEndeGezogen
  // Für die Karte: Kanten nur bei neuem Ausschnitt umrechnen (viele tausend Strecken).
  // ── Querschnitt am Luftbild aufnehmen (querschnittAufnahme.ts, seit 20.10.2026) ──────────────────────────────
  // Quer über die Strasse von Rand B nach Rand A klicken; jedes Stück wird ein Teil (Art vorbelegt nach der AV).
  // «Als heute» ersetzt den Querschnitt von heute eines Segments (SegmentHand.querschnitt; seit 14.11.2026 nur noch je Segment),
  // «In die Planung» die Teile der Planung.
  const [qsa, setQsa] = useState<QsAufnahme | null>(null)
  const qsaRef = useRef<QsAufnahme | null>(null)
  qsaRef.current = qsa
  // Mobile-Ansicht (seit 28.10.2026, index.css): Werkzeugleisten im Panel (leisteZiel), beim Start nach oben zu ihr
  const mobil = useMobil()
  const [leisteZiel, setLeisteZiel] = useState<HTMLDivElement | null>(null)
  const werkzeugOffen = messAktiv || qsa != null
  useEffect(() => {
    if (mobil && werkzeugOffen) leisteZiel?.closest('.vrc-panel')?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [mobil, werkzeugOffen, leisteZiel])
  // candId (seit 14.11.2026): Aufnahme für dieses Segment (Reiter «Bestand»); sonst ergibt es sich aus dem ersten Punkt
  const qsStarten = async (secId: number, candId?: number) => {
    const map = mapRef.current, s = sections.find(x => x.id === secId)
    if (!map || !s) return
    setTeilModus(false); setMessung(null)
    abschnittInsBild(map, s)
    const idx = sections.findIndex(x => x.id === secId)
    // Segment aus der Station eines Punkts (seit 12.11.2026, Etappe E5): Bereiche der Segmente entlang der Achse des Abschnitts
    const achsen = avAchsen(s, true)
    const candById = new Map(candsRef.current.map(c => [c.id, c]))
    const segs = (s.candIds ?? []).map(id => candById.get(id)).filter((c): c is Cand => !!c)
      .map(c => ({ id: c.id, punkte: c.geom.map(p => zuLv95(p.lat, p.lon)) }))
    const ab = achsen.length ? abwicklung(achsen) : null
    const bereiche = ab ? segmentBereiche(ab, segs) : []
    setQsa({ secId, titel: `Abschnitt ${idx + 1}`, achsen, flaechen: [], laden: true, lagen: [], klicks: [], arten: [],
      haltestelle: s.oevAngebot !== 'keine', ziel: 'heute', ...(candId != null ? { candId } : {}),
      ...(ab && bereiche.length ? { segmentVon: (p: P) => segmentAnStation(ab.station(p).s, bereiche) } : {}) })
    if (planAv?.secId !== secId) void planAvZeigen(secId)
    try {
      const { flaechen } = await avFuerAbschnitt(s)
      setQsa(q => (q && q.secId === secId ? { ...q, flaechen, laden: false } : q))
    } catch (err) {
      setQsa(q => (q && q.secId === secId ? { ...q, laden: false, fehler: `Amtliche Vermessung: ${(err as Error).message}. Ohne sie rasten die Punkte nicht ein.` } : q))
    }
  }
  const qsKlick = (lat: number, lon: number) => {
    const q = qsaRef.current, map = mapRef.current
    if (!q || !map) return
    const p = zuLv95(lat, lon)
    const linie = q.linie ?? querLinie(q.achsen, p) ?? undefined
    if (!linie) return
    // Fangradius: FANG_PX Bildschirmpunkte beim aktuellen Zoom, höchstens QS_FANG_MAX_M (wie fgsCheck)
    const pt = map.latLngToContainerPoint([lat, lon]), q2 = map.containerPointToLatLng([pt.x + QS_FANG_PX, pt.y])
    const radius = Math.min(QS_FANG_MAX_M, map.distance([lat, lon], q2))
    const roh = (p[0] - linie.c[0]) * linie.r[0] + (p[1] - linie.c[1]) * linie.r[1]
    const grenzen = q.grenzen ?? grenzenAufLinie(linie.c, linie.r, q.flaechen)
    const t = fangeLage(roh, grenzen, radius)
    if (q.lagen.some(x => Math.abs(x - t) < 0.02)) return
    // erster Punkt: das Segment an dieser Stelle (seit 12.11.2026)
    const candId = q.candId ?? q.segmentVon?.(p) ?? undefined
    const lagen = [...q.lagen]
    let k = lagen.findIndex(x => x > t)
    if (k < 0) k = lagen.length
    lagen.splice(k, 0, t)
    // Arten je Stück: ein neuer Punkt teilt ein Stück (die Wahl bleibt links) oder hängt eines an
    const arten = [...q.arten]
    if (lagen.length >= 2) {
      if (k === 0) arten.unshift(undefined)
      else if (k === lagen.length - 1) arten.push(undefined)
      else arten.splice(k - 1, 1, arten[k - 1], undefined)
    }
    setQsa({ ...q, linie, grenzen, lagen, arten, klicks: [...q.klicks, t], ...(candId != null ? { candId } : {}) })
  }
  const qsKlickRef = useRef(qsKlick)
  qsKlickRef.current = qsKlick
  // Markierungen im Luftbild vorschlagen (markierungen.ts, seit 25.10.2026): Querlinie am ersten
  // Punkt, sonst in der Kartenmitte; Bordkanten aus der AV (das Stück Strasse um die Achse), dazwischen die erkannten Linien.
  // Die Randstücke bekommen eine Art nach den Angaben der Seite: Radstreifen → Velostreifen (bis 2,50 m), Parkierung → Parkierung
  // (1,50 bis 2,50 m); alles übrige nach der AV. Ein Vorschlag zum Prüfen: Linien im Schatten oder unter Autos können fehlen.
  const qsMarkierungen = async () => {
    const q = qsaRef.current, map = mapRef.current, s = sections.find(x => x.id === q?.secId)
    if (!q || !map || !s || !q.flaechen.length) return
    const mitte = map.getCenter()
    const linie = q.linie ?? querLinie(q.achsen, zuLv95(mitte.lat, mitte.lng)) ?? undefined
    if (!linie) return
    const grenzen = q.grenzen ?? grenzenAufLinie(linie.c, linie.r, q.flaechen)
    const g = [...new Set(grenzen.map(t => Math.round(t * 100) / 100))].sort((a, b) => a - b)
    let von = NaN, bis = NaN
    for (let i = 1; i < g.length; i++) if (g[i - 1] <= 0.01 && g[i] >= -0.01) { von = g[i - 1]; bis = g[i] }
    if (!Number.isFinite(von)) { setQsa({ ...q, linie, grenzen, mkText: 'Keine Bordkanten der AV um die Achse gefunden; Punkte bitte von Hand setzen.' }); return }
    setQsa({ ...q, linie, grenzen, mkLaden: true, mkText: undefined })
    try {
      const u: P = [-linie.r[1], linie.r[0]], L = LAENGS_M / 2 + 1
      const ecken: P[] = [[-L, von - 1], [-L, bis + 1], [L, von - 1], [L, bis + 1]].map(([sl, t]) => [linie.c[0] + u[0] * sl + linie.r[0] * t, linie.c[1] + u[1] * sl + linie.r[1] * t])
      // In Bern beide Luftbilder (Orthofoto 2026 zuerst, dann SWISSIMAGE); es gilt das mit mehr Linien (Schatten des Märzflugs)
      const lesen = async (q: LuftbildQuelle) => {
        const bild = await luftbildLaden(ecken, q)
        return { bild, mk: ohneRinne(markierungenFinden(profilLesen(bild, linie.c, linie.r, von + 0.3, bis - 0.3)), von, bis) }
      }
      const erst = await lesen(sectionsRef.current.find(s=>s.id===q.secId)?.datenOrt?.stadt === 'bern' ? 'bern2026' : 'swissimage')
      const zweit = erst.bild.quelle === 'bern2026' ? await lesen('swissimage') : null
      const { bild, mk } = zweit && zweit.mk.length > erst.mk.length ? zweit : erst
      const bildText = !zweit ? LUFTBILD_NAME[bild.quelle]
        : bild.quelle === 'swissimage' ? `SWISSIMAGE 2024; das Orthofoto Stadt Bern 2026 fand ${erst.mk.length === 1 ? 'eine Linie' : `${erst.mk.length} Linien`}, die Punkte können darum neben den Linien im Kartenbild «Bern 2026» liegen`
        : `Orthofoto Stadt Bern 2026; SWISSIMAGE 2024 fand ${zweit.mk.length === 1 ? 'eine Linie' : `${zweit.mk.length} Linien`}, die Punkte können darum neben den Linien im Kartenbild «Luftbild» liegen`
      const q2 = qsaRef.current
      if (!q2 || q2.secId !== q.secId) return
      const lagen = [...new Set([...q2.lagen, von, ...mk.map(m => m.t), bis].map(t => Math.round(t * 100) / 100))].sort((a, b) => a - b)
      // Randstücke nach den Angaben der Seiten (links Seite B, rechts Seite A)
      const art = (f: Seite, b: number): QsArt | undefined =>
        (f.ist === 'Radstreifen' || f.ist === 'Einbahn Velogegenverkehr mit Markierung') && b <= 2.5 ? 'Velostreifen'
          : f.parkenRechts === 'ja' && b >= 1.5 && b <= 2.5 ? 'Parkierung' : undefined
      const arten: (QsArt | undefined)[] = lagen.slice(1).map((t, i) => {
        const a = lagen[i], b = t - a
        if (Math.abs(a - von) < 0.01 && lagen.length > 2 && s.richtung === 'beide') return art(seiteB(s), b)
        if (Math.abs(t - bis) < 0.01 && lagen.length > 2) return art(seiteA(s), b)
        return undefined
      })
      const stuecke = lagen.slice(1).map((t, i) => numDE(t - lagen[i], 2)).join(' · ')
      setQsa({ ...q2, linie, grenzen, lagen, arten, klicks: [...q2.klicks, ...lagen.filter(t => !q2.lagen.includes(t))], mkLaden: false,
        ...(q2.candId == null && q2.segmentVon ? (c => (c != null ? { candId: c } : {}))(q2.segmentVon(linie.c)) : {}),
        mkText: mk.length ? `${mk.length} ${mk.length === 1 ? 'Linie' : 'Linien'} im Luftbild erkannt (gelesen: ${bildText}), Stücke ${stuecke} m. Bitte prüfen: Linien im Schatten oder unter Autos können fehlen, Pfeile, Flicke und Gleise falsch erkannt sein.`
          : `Keine Linien erkannt (Fahrbahn ${numDE(bis - von, 2)} m${zweit ? '; gelesen: Orthofoto Stadt Bern 2026 und SWISSIMAGE 2024' : `; gelesen: ${LUFTBILD_NAME[bild.quelle]}`}). Ohne Markierung, im Schatten oder verdeckt: Punkte bitte von Hand setzen.` })
    } catch (err) {
      setQsa(x => (x && x.secId === q.secId ? { ...x, mkLaden: false, mkText: `Luftbild nicht lesbar: ${(err as Error).message}` } : x))
    }
  }
  const qsZurueck = () => {
    const q = qsaRef.current
    if (!q || !q.klicks.length) return
    const t = q.klicks[q.klicks.length - 1], k = q.lagen.indexOf(t)
    const lagen = q.lagen.filter((_, i) => i !== k), arten = [...q.arten]
    if (k === 0) arten.shift(); else if (k === q.lagen.length - 1) arten.pop(); else arten.splice(k - 1, 2, arten[k - 1])
    setQsa({ ...q, lagen, arten, klicks: q.klicks.slice(0, -1), ...(lagen.length ? {} : { linie: undefined, grenzen: undefined, candId: undefined }) })
  }
  // Art eines Stücks: gewählt, sonst nach der AV-Fläche unter seiner Mitte
  const qsArt = (q: QsAufnahme, i: number): QsArt => {
    if (q.arten[i]) return q.arten[i]!
    if (!q.linie) return 'Fahrspur'
    const m = (q.lagen[i] + q.lagen[i + 1]) / 2
    return artVorschlag(avArtAn([q.linie.c[0] + q.linie.r[0] * m, q.linie.c[1] + q.linie.r[1] * m], q.flaechen), q.haltestelle)
  }
  const qsUebernehmen = (ziel: 'heute' | 'plan' | 'beides') => {
    const q = qsaRef.current
    if (!q || q.lagen.length < 2) return
    const r = aufnahmeTeile(q.lagen, q.lagen.slice(1).map((_, i) => qsArt(q, i)))
    const nurGesamt = !r.teile.length && r.gesamt != null
    // Heute je Segment (seit 12.11.2026, Etappe E5): in den Querschnitt des Segments am ersten Punkt bzw. des gewählten
    // (SegmentHand.querschnitt); die gemessene Fahrbahn ist seine verfügbare Fahrbahn (Messung Bord–Bord). Seit 14.11.2026 nur noch
    // je Segment (Entscheid 6); ohne Segment geht «heute» nicht. Nur das Gesamtmass: wie bisher am Abschnitt.
    const z = q.candId != null && !nurGesamt ? segmentVorschau?.zeilen.find(x => x.c.id === q.candId) : undefined
    if (ziel !== 'plan' && !nurGesamt && !z) { setQsa({ ...q, mkText: 'Für «heute» zuerst das Segment wählen (Auswahl oben) oder einen Punkt im Segment setzen.' }); return }
    const nr = z ? segmentNummern.get(z.c.id) : undefined
    if (z && ziel !== 'plan') segmentQuerschnittSetzen(z.c.id, { aWay: z.aWay, teile: r.teile, fahrbahn: r.fahrbahn, seitenraum: r.seitenraum, fahrbahnQuelle: 'gemessen' })
    setSections(prev => prev.map(s => {
      if (s.id !== q.secId) return s
      if (z && ziel === 'heute') return s
      const neu: Section = { ...s }
      if (ziel !== 'plan' && nurGesamt) neu.gesamtbreite = r.gesamt   // nur das Mass: die Teile von heute bleiben, der Rest gilt ausserhalb
      // Start (Musterquerschnitt) vor und nach der Messung; seit 14.11.2026 (K4, Entscheid 16) folgt ihm nur eine Planung im Zustand
      // «start»; in die Planung gemessene Elemente machen sie zur Planung von Hand
      const startVon = (x: Section) => musterStart(x, segmenteHeuteVon(x), city, cityCfg.breiten)
      if (ziel !== 'heute') {
        const a0 = s.aufteilung ?? { ...startVon(neu), herkunft: 'start' as const }
        neu.aufteilung = nurGesamt
          ? { ...a0, seitenraum: Number.isFinite(a0.fahrbahn) ? Math.max(0, Math.round((r.gesamt! - a0.fahrbahn) * 100) / 100) : a0.seitenraum }
          : { ...a0, fahrbahn: r.fahrbahn, teile: r.teile.map(t => ({ ...t })), seitenraum: r.seitenraum, herkunft: 'hand' }
      } else if (!s.aufteilung) neu.aufteilung = { ...startVon(neu), herkunft: 'start' }
      else neu.aufteilung = planungNachBestand(s.aufteilung, startVon(s), () => startVon(neu))
      return neu
    }))
    setQsa(null)
    const wohin = (ziel === 'heute' ? 'als heute' : ziel === 'plan' ? 'in die Planung' : 'als heute und in die Planung')
      + (z && ziel !== 'plan' ? ` von Segment ${nr ?? ''}` : '')
    setMsg(nurGesamt
      ? `Ganzer Querschnitt ${numDE(r.gesamt!, 2)} m übernommen (${q.titel}, ${wohin}): die Breite ausserhalb der Fahrbahn ist der Rest bis dahin.`
      : `Querschnitt am Luftbild übernommen (${q.titel}, ${wohin}): ${r.teile.length} Elemente, Fahrbahn ${numDE(r.fahrbahn, 2)} m, `
        + `ausserhalb ${numDE(r.seitenraum, 2)} m${r.gesamt != null ? ` (bis zum ganzen Querschnitt ${numDE(r.gesamt, 2)} m)` : ''}.`, 'ok')
  }
  useEffect(() => {
    if (!qsa) return
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setQsa(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [qsa != null])   // eslint-disable-line react-hooks/exhaustive-deps
  const qsAnzeige: MessAnzeige | null = useMemo(() => {
    if (!qsa || !qsa.linie) return qsa ? { kanten: [], punkte: [] } : null
    const { c, r } = qsa.linie
    const w = (t: number) => zuWgs(c[0] + r[0] * t, c[1] + r[1] * t)
    return { kanten: [], punkte: [], quer: { punkte: qsa.lagen.map(w),
      marken: qsa.lagen.slice(1).map((t, i) => ({ p: w((qsa.lagen[i] + t) / 2), text: `${i + 1} · ${numDE(t - qsa.lagen[i], 2)}` })) } }
  }, [qsa])

  const messKantenWgs = useMemo(() => (messung?.kanten ?? []).map(k => [zuWgs(k.a[0], k.a[1]), zuWgs(k.b[0], k.b[1])]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messung?.kanten])
  const messAnzeige: MessAnzeige | null = useMemo(() => {
    if (!messung) return null
    const w = (p: P) => zuWgs(p[0], p[1])
    const erg = messung.ergebnis
    return {
      kanten: messKantenWgs,   // auch bei «Zwei Punkte» sichtbar
      punkte: messung.modus === 'hand' && !erg ? messung.punkte.map(w) : [],
      ...(erg ? { linie: [w(erg.von), w(erg.bis)] as [{ lat: number; lon: number }, { lat: number; lon: number }],
                  label: `${numDE(erg.breite, 2)} m` } : {}),
    }
  }, [messung, messKantenWgs])

  const linieGeklickt = useCallback((id: number, lat: number, lon: number) => {
    if (qsaRef.current) qsKlickRef.current(lat, lon)         // Querschnitt am Luftbild: Klick gilt der Aufnahme
    else if (messungRef.current) messKlickRef.current(lat, lon)   // Breitenmessung: Klick gilt der Messung
    else if (fgsBearbRef.current) return                          // Fussgängerstreifen in Bearbeitung: Linien nicht wählen
    else if (teilModusRef.current) void teilenRef.current(id, lat, lon)
    else toggleCand(id)
  }, [toggleCand])

  // Weg 3: Klick auf die Karte → nächstes Segment laden, anreichern und hinzufügen.
  // Wie beim Strassen-/Ausschnitt-Laden mit den Stadt-Daten + OpenBikeSensor anreichern
  // (Klick ist der Hauptweg zum Strecken-Aufbau, daher müssen DTV/Tempo/Routentyp/OBS auch hier kommen).
  const klickHinzufuegen = async (lat: number, lon: number) => {
    if (qsaRef.current) { qsKlickRef.current(lat, lon); return }
    if (messung) { messKlick(lat, lon); return }
    if (teilModus) { setMsg('Teilen: bitte direkt auf die Linie tippen, die geteilt werden soll (Esc bricht ab).', 'info'); return }
    if (fgsBearbRef.current) return               // Fussgängerstreifen in Bearbeitung: die Enden werden gezogen, nicht geklickt
    if (osmBusy) return                         // läuft schon eine Anfrage → Klick ignorieren (Rate-Limit schonen)
    const gen = datenlaufNeu({ behalten: true, uebernahmeAbwarten: true })
    setOsmBusy(true); setMsg('Suche Segment an der Klickstelle …')
    try {
      const roh = await loadNearestCandidate(lat, lon)
      if (gen !== datenGeneration()) return
      if (!roh) { datenlaufUebernehmen(gen, () => {}); setMsg('An dieser Stelle kein velorelevantes Segment gefunden.', 'info'); return }
      // Über die Way-ID: auch ein geteilter Way (Teile mit eigenen Kennungen) ist «bereits geladen».
      if (candsRef.current.some(p => p.wayId === roh.wayId)) { datenlaufUebernehmen(gen, () => {}); setMsg(`Segment „${roh.name}" ist bereits geladen.`, 'info'); return }
      setCands(prev => (prev.some(p => p.wayId === roh.wayId) ? prev : [...prev, roh]))   // sofort hinzufügen
      setMsg(`Segment „${roh.name}" hinzugefügt · reichere an …`, 'ok')
      const { cands: [c], stops: st, obs, fehler } = await enrichAll([roh], candsRef.current)
      if (gen !== datenGeneration()) return
      setCands(prev => einspielen(prev, [c], obs, true))
      setStops(prev => mergeStops(prev, st))
      setMsg(`Segment „${c.name}" hinzugefügt.` + fehlerText(fehler), fehler.length ? 'info' : 'ok')
    } catch (e) { if (gen === datenGeneration()) setMsg('Fehler beim Laden: ' + (e as Error).message, 'error') }
    finally { if (gen === datenGeneration()) setOsmBusy(false) }
  }

  // Undo-Schnappschuss für die zwei Aktionen, die viel Zustand auf einmal ersetzen/verwerfen
  // («Übernehmen» überschreibt alle Abschnitte, «Karte leeren» wirft die geladenen Segmente weg).
  // Ein Slot genügt: der jeweils letzte destruktive Schritt ist rückgängig machbar.
  const undoRef = useRef<{ sections: Section[]; cands: Cand[]; stops: Stop[]; ebenen: EbenenDaten; hinweise: string[] } | null>(null)
  const [undoLabel, setUndoLabel] = useState<string | null>(null)
  const undoMerken = (label: string) => {
    undoRef.current = { sections, cands, stops, ebenen, hinweise: kartenHinweise }
    setUndoLabel(label)
  }
  const undoAusfuehren = () => {
    const u = undoRef.current
    if (!u) return
    setSections(u.sections); setCands(u.cands); setStops(u.stops)
    // Nur «Karte leeren» leert die Ebenen. Geladen wird für dieselben Abschnitte nicht noch einmal, darum zurücklegen.
    setEbenen(jetzt => Object.keys(jetzt).length ? jetzt : u.ebenen)
    setKartenHinweise(jetzt => jetzt.length ? jetzt : u.hinweise)
    undoRef.current = null; setUndoLabel(null)
    setMsg('Letzte Aktion rückgängig gemacht.', 'ok')
  }

  // Segmente prüfen (SegmentTabelle.tsx): die gewählten Segmente geordnet und die Abschnitte, die beim Übernehmen entstehen.
  // Parallele Wege wie beim Übernehmen der Strasse zuordnen, sonst stünden sie als eigene Zeilen da.
  // Codeprüfung 16.11.2026 (VC1): die Zeilen folgen der Seite A ihres Abschnitts. ordneSegmente richtet sie nach der Streckenrichtung
  // aus; ist der Abschnitt mit «Seiten tauschen» gedreht (candsGegenA), werden Way-Seite (aWay) und Werte des Segments (sec) gespiegelt,
  // damit Querschnitt von heute, Planung je Segment, Pläne und Bericht dieselbe Seite A haben wie der Abschnitt
  const segmentVorschau = useMemo(() => {
    if (!selCount) return null
    const mit = mitParallelen(cands)
    const zeilen = ordneSegmente(mit).map(z => zeileImAbschnitt(z, sections.find(x => x.candIds?.includes(z.c.id))))
    return { zeilen, abschnitte: candsToSections(mit, city) }
  }, [cands, city, selCount, sections])   // eslint-disable-line react-hooks/exhaustive-deps
  // Messen in ein Feld der Segmenttabelle (📏 am Feld): Abschnitt und Seite A/B des Segments bestimmen, dann das Mess-Werkzeug
  const segmentMessen = (candId: number, way: 'rechts' | 'links', ziel: SegmentMessZiel) => {
    const sec = sectionsRef.current.find(s => s.candIds?.includes(candId))
    const z = segmentVorschau?.zeilen.find(x => x.c.id === candId)
    if (!sec || !z) { setMsg('Messen: das Segment zuerst in die Strecke übernehmen.', 'info'); return }
    // Trottoir und Insel misst man an den AV-Flächen: die Kartenebene «Amtliche Vermessung» einschalten (Nutzerwunsch 12.11.2026)
    if (ziel !== 'breite') setEbeneEin(v => ({ id: 'av', n: v.n + 1 }))
    const map = mapRef.current, geom = candsRef.current.find(c => c.id === candId)?.geom
    if (map && geom?.length) punkteInsBild(map, geom)
    const seite = z.aWay === way ? 'A' : 'B', nr = segmentNummern.get(candId) ?? ''
    const titel = `Segment ${nr}${ziel === 'breite' ? `, Seite ${seite}` : ziel === 'trottoir' ? ` · Trottoir ${seite}` : ziel === 'inselBreite' ? ' · Inselbreite' : ' · Insellänge'}`
    kartenMessen(ziel === 'breite' ? 'kante' : 'hand', { text: titel, schliessen: true, setzen: m => segmentFeldSetzen(candId, way, ziel, titel, m) })
  }
  const [ebeneEin, setEbeneEin] = useState<{ id: EbeneId; n: number; an?: boolean }>({ id: 'av', n: 0 })   // Anforderung an die Karte, eine Ebene ein- (bzw. mit an: false aus-) zuschalten (n zählt)
  // Kartenebene «Bestand» folgt der Grundansicht (seit 13.11.2026): beim Wechsel nach «Bewerten» aus, nach «Planen» an. Nur als
  // Vorgabe beim Umschalten (auch beim Laden eines Falls mit Planung); eine Wahl im Ebenen-Menü gilt danach weiter.
  const ansichtVorher = useRef(planenAn)
  useEffect(() => {
    if (ansichtVorher.current === planenAn) return
    ansichtVorher.current = planenAn
    setEbeneEin(v => ({ id: 'bestand', n: v.n + 1, an: planenAn }))
  }, [planenAn])
  // Seite A je Segment in Way-Richtung (Karte: Beschriftung «A»/«B» neben dem Segment)
  const segmentSeiteA = useMemo(() => new Map((segmentVorschau?.zeilen ?? []).map(z => [z.c.id, z.aWay === 'rechts'] as [number, boolean])), [segmentVorschau])
  // Wert je Segment von Hand (SegmentTabelle). Ist das Segment schon in der Strecke, werden die Abschnitte sofort neu
  // gebildet und die Eingaben der Abschnitte behalten (neubildung.ts); Eingaben, die dabei verloren gehen, meldet die App.
  // meldung/undo (seit 14.11.2026): Text der Meldung und von «Rückgängig», etwa für den Querschnitt von heute des Segments
  const segmentHandSetzen = (id: number, hand: SegmentHand | undefined, meldung = 'Segmentwert übernommen', undo = 'Segmentwert rückgängig') => {
    const neueCands = candsRef.current.map(c => {
      if (c.id !== id) return c
      const { hand: _alt, ...rest } = c
      return hand ? { ...rest, hand } : rest
    })
    if (!inStrecke.has(id)) { candsRef.current = neueCands; setCands(neueCands); return }
    undoMerken(undo)
    const r = abschnitteNeuBilden(sectionsRef.current, neueCands, city, candsRef.current)
    setCands(neueCands)
    candsRef.current = neueCands
    // Insel des Abschnitts mit den neuen Handwerten, wo die AV schon geladen ist
    const mitInsel = r.sections.map(s => {
      const fl = s.candIds?.length ? avCacheRef.current.get(s.candIds.join(',')) : undefined
      return fl ? { ...s, mittelinsel: inselAbschnitt(s, fl) } : s
    })
    setSections(mitInsel.map(velostrasseNachfuehren))
    const vorher = sectionsRef.current.filter(s => s.candIds?.length).length, nachher = r.sections.filter(s => s.candIds?.length).length
    const zahl = vorher === nachher ? '' : ` → ${nachher === 1 ? 'ein Abschnitt' : `${nachher} Abschnitte`} statt ${vorher}`
    setMsg(`${meldung}${zahl}. Eigene Eingaben der Abschnitte bleiben.`
      + (r.verloren.length ? ` Verloren: Eingaben von ${r.verloren.map(v => `Abschnitt ${v.nr}`).join(', ')} (im Nachbarn aufgegangen; «Rückgängig» stellt sie wieder her).` : ''),
      r.verloren.length ? 'info' : 'ok')
  }

  // ── Schritt 1 je Segment (seit 12.11.2026, Etappe E5; Umsetzungsplan Abschnitt 6) ──────────────────────────────────
  // Querschnitt von heute je Segment für die Abschnitte im Reiter «Planen» (nur Abschnitte von der Karte): je Segment
  // heuteJeSegment mit seiner AV. Schlüssel = Abschnitt; die Segmente in der Reihenfolge der candIds (= Nummern 1.1, 1.2 …).
  // Seit 14.11.2026 auch für den Reiter «Bestand» (Liste «Querschnitt von heute je Segment», BestandQuerschnitt.tsx)
  const segmenteHeuteVon = (s: Section, avJe: Map<number, SegmentAv> = segmentAv): SegmentHeute[] => {
    const ids = s.candIds ?? []
    const zs = (segmentVorschau?.zeilen ?? []).filter(z => ids.includes(z.c.id)).sort((a, b) => ids.indexOf(a.c.id) - ids.indexOf(b.c.id))
    return zs.map(z => ({ z, heute: heuteJeSegment(s, z, avJe.get(z.c.id), city, cityCfg.breiten), avGeladen: avJe.has(z.c.id) }))
  }
  const segmenteHeute = useMemo(() => {
    const m = new Map<number, SegmentHeute[]>()
    for (const s of sections) {
      if (!s.candIds?.length || (!planTab.has(s.id) && !bestandTab.has(s.id))) continue
      const sh = segmenteHeuteVon(s)
      if (sh.length) m.set(s.id, sh)
    }
    return m
  }, [sections, segmentVorschau, segmentAv, city, planTab, bestandTab])   // eslint-disable-line react-hooks/exhaustive-deps
  // Start der Konzeptliste (seit 14.11.2026, Plan Ablauf Bestand/Planung K3, Entscheid 9): der Musterquerschnitt des Abschnitts
  // (längstes Segment, musterStart), ohne Segmente die Ausgangslage aus den Eingaben
  const planStartVon = (s: Section): Aufteilung => musterStart(s, segmenteHeute.get(s.id) ?? segmenteHeuteVon(s), city, cityCfg.breiten)
  // Querschnitt von heute eines Segments (auch ausserhalb des Reiters, etwa für die Messleiste): Abschnitt und Zeile suchen
  const segmentHeuteFuer = (candId: number): { sec: Section; h: SegmentHeute } | null => {
    const sec = sectionsRef.current.find(s => s.candIds?.includes(candId))
    const z = segmentVorschau?.zeilen.find(x => x.c.id === candId)
    if (!sec || !z) return null
    const h = segmenteHeute.get(sec.id)?.find(x => x.z.c.id === candId)
    return { sec, h: h ?? { z, heute: heuteJeSegment(sec, z, segmentAv.get(candId), city, cityCfg.breiten), avGeladen: segmentAv.has(candId) } }
  }
  // Querschnitt von heute eines Segments setzen oder löschen (SegmentHand.querschnitt). aWay = die Way-Seite, die jetzt Seite A ist;
  // querschnittInRichtungA dreht ihn, wenn sie sich später ändert (Seiten tauschen, Neubildung). Seit 14.11.2026 (Plan Ablauf
  // Bestand/Planung K3a, Entscheid 4) über segmentHandSetzen: Form, Breite und Parkierung je Seite kommen aus dem Querschnitt, die
  // Abschnitte werden darum neu gebildet und die Note folgt ihm (bis dahin nur die Kandidaten, ohne Neubildung).
  const segmentQuerschnittSetzen = (candId: number, q: SegmentQuerschnitt | undefined) => {
    const z = segmentVorschau?.zeilen.find(x => x.c.id === candId)
    const c = candsRef.current.find(x => x.id === candId)
    if ((q && !z) || !c) return
    const { querschnitt: _q, ...h } = c.hand ?? {}
    const hand: SegmentHand = q ? { ...h, querschnitt: { ...q, aWay: z!.aWay } } : h
    segmentHandSetzen(candId, Object.keys(hand).length ? hand : undefined,
      q ? `Querschnitt von heute von Segment ${segmentNummern.get(candId) ?? ''} übernommen` : `Querschnitt von heute von Segment ${segmentNummern.get(candId) ?? ''} wieder aus den Eingaben und der AV`,
      'Querschnitt des Segments rückgängig')
  }
  // Elemente von heute eines Segments (Liste im Reiter «Bestand»): seit 14.11.2026 (Entscheid 15) bleibt die verfügbare Fahrbahn
  // (die des Querschnitts von Hand, sonst die der AV des Segments bzw. der Median); Seitenraum = Summe der Elemente ausserhalb.
  // Bis dahin wurde die Fahrbahn bei jeder Änderung auf die Summe der Elemente gesetzt, eine gemessene Breite ging verloren.
  const segmentHeuteSetzen = (candId: number, teile: Teil[]) => {
    const x = segmentHeuteFuer(candId)
    if (x) segmentQuerschnittSetzen(candId, segmentQuerschnittAus(teile, x.h.z.aWay, x.h.heute.a0.fahrbahn, fahrbahnQuelleVon(x.h)))   // Herkunft der Breite bleibt
  }
  // Verfügbare Fahrbahn eines Segments: Feld bzw. «Fahrbahn = x m setzen» in der Liste und Messung «Fahrbahnbreite» (Bord–Bord); die
  // Teile bleiben (ohne Querschnitt von Hand die von heute); die Fahrbahn des Abschnitts (Median) bleibt
  // quelle: 'hand' für Feld und «Fahrbahn = x m setzen», 'gemessen' für die Messung Bord–Bord (seit 14.11.2026)
  const segmentFahrbahnSetzen = (candId: number, m: number, quelle: 'hand' | 'gemessen' = 'hand') => {
    const x = segmentHeuteFuer(candId)
    if (!x) return
    segmentQuerschnittSetzen(candId, segmentQuerschnittAus(x.h.heute.a0.teile, x.h.z.aWay, m, quelle))
  }
  // Kontext für eine Änderung der Werte von Hand eines Segments (querschnittHand.handSetzen): Stadt, Routentyp des Abschnitts, AV
  const handKontext = (c: Cand): TabellenKontext => {
    const sec = sectionsRef.current.find(s => s.candIds?.includes(c.id))
    const a = segmentSeiteA.get(c.id)
    return { stadt: city, routentyp: sec?.routentyp || 'Velohauptroute', breiten: cityCfg.breiten, av: segmentAv.get(c.id), einbahn: !!c.einbahn,
      ...(a === undefined ? {} : { aWay: a ? 'rechts' as const : 'links' as const }) }
  }
  // Element für Element am Luftbild in den Querschnitt von heute des Segments (Messung.segment.ziel 'querschnitt') oder, seit
  // Etappe E8, in seine Planung von Hand (ziel 'plan' → Messung.segment.ziel 'plan', segmentPlanung[candId].aufteilung)
  const segmentTeileMessen = (candId: number, teil?: { ziel: 'plan' | 'heute'; nr?: number }) => {
    const x = segmentHeuteFuer(candId)
    if (!x) { setMsg('Messen: das Segment zuerst in die Strecke übernehmen.', 'info'); return }
    const plan = teil?.ziel === 'plan' && !!x.sec.segmentPlanung?.[candId]?.aufteilung
    messungStarten(x.sec.id, 'A', { ziel: plan ? 'plan' : 'heute', nr: teil?.nr },
      { candId, way: x.h.z.aWay, ziel: plan ? 'plan' : 'querschnitt', nr: segmentNummern.get(candId) })
  }
  // AV der Segmente in Schritt 1 (Zustand «AV des Segments noch nicht geladen»): wie beim Öffnen der Planung (planungStarten)
  // die AV des offenen Abschnitts laden und zeigen; avFuerAbschnitt füllt dabei segmentAv. Je Abschnitt und Segmentfolge
  // einmal (kurze Segmente haben auch nach dem Laden keine Fahrbahn; sonst liefe es im Kreis).
  const segmentAvAngefordert = useRef(new Set<string>())
  useEffect(() => {
    if (!datenCfg.avKanton || planAvLaden != null) return
    for (const s of sections) {
      const ids = s.candIds ?? []
      if (!ids.length || !planTab.has(s.id) || zuSec.has(s.id) || !s.aufteilung || s.heuteBestaetigt) continue
      // VC23 (Codeprüfung 16.11.2026): auch wenn die AV je Segment vollständig ist, aber dem Abschnitt die Werte der AV fehlen (nach einer
      // Neubildung mit anderen Segmenten); die Kennung mit den Segmenten verhindert ein wiederholtes Laden
      const avFehlt = s.quelle.fahrbahnbreite !== 'av' && s.trottoirQuelle == null && s.parkTiefe === undefined
      if (ids.every(id => segmentAv.has(id)) && !avFehlt) continue
      const key = `${s.id}:${ids.join(',')}`
      if (segmentAvAngefordert.current.has(key)) continue
      segmentAvAngefordert.current.add(key)
      void planAvZeigen(s.id)
      break
    }
  }, [sections, planTab, zuSec, segmentAv, planAvLaden])   // eslint-disable-line react-hooks/exhaustive-deps

  // Auswahl in die Strecke übernehmen (ordnen + zusammenfassen).
  // Während einer laufenden Anreicherung gesperrt (Knopf unten): die Abschnitte entstehen aus
  // dem Stand der Kandidaten IM MOMENT der Übernahme und werden danach nicht nachgeführt — wer
  // zu früh übernahm, bekam Abschnitte ohne amtliche Werte.
  const uebernehmen = () => {
    if (osmBusy) return
    if (selCount === 0) { setMsg('Keine Segmente gewählt.', 'info'); return }
    undoMerken('Übernehmen rückgängig')
    // parallele Wege (Radweg neben der Strasse) der Strasse zuordnen statt eigener Abschnitte (parallelwege.ts)
    const mit = mitParallelen(cands)
    const zu = mit.filter(c => !c.selected && cands.find(x => x.id === c.id)?.selected)
    setCands(mit)
    // Geänderte Auswahl (seit 14.11.2026, Befund der Browserprüfung X8): die Abschnitte werden wie nach einer Änderung in der
    // Segmenttabelle neu gebildet und behalten ihre Eingaben (neubildung.ts); ein dazugewähltes Segment bekommt die Eingaben des
    // Abschnitts, in dem es aufgeht. Vorher baute der Knopf leere Abschnitte: an der Laubeggstrasse war Tempo 30 von Hand nach dem
    // Dazuwählen des zweiten Ways wieder 50. Beim ersten Übernehmen (noch keine Abschnitte von der Karte) wie bisher.
    const bisher = sectionsRef.current.some(s => s.candIds?.length)
    const r = bisher ? abschnitteNeuBilden(sectionsRef.current, mit, city, cands) : null
    const gebildet = r ? r.sections.map(s => {
      const fl = s.candIds?.length ? avCacheRef.current.get(s.candIds.join(',')) : undefined
      return fl ? { ...s, mittelinsel: inselAbschnitt(s, fl) } : s
    }) : candsToSections(mit, city)
    const neu = gebildet.map(velostrasseNachfuehren)
    setSections(neu)
    velostrasseAvHolen(neu)
    setZuSec(new Set(neu.slice(1).map(s => s.id)))   // nur der erste Abschnitt offen (Akkordeon)
    // Im Planmodus bleiben (nach dem Übernehmen aus dem Hinweis der Planung landete man in
    // «Bewerten»): alle neuen Abschnitte auf den Reiter «Planen», im ersten die Planung anlegen (nach dem Rendern,
    // damit planungStarten die neuen Abschnitte sieht)
    const planen = planenAn   // seit 13.11.2026 nach der Grundansicht
    setPlanTab(planen ? new Set(neu.map(s => s.id)) : new Set())
    if (planen) setTimeout(() => planungStarten(0), 0)
    setMsg(`${segmente(selCount - zu.length)} übernommen → geordnet und zusammengefasst. ` +
      (zu.length ? `${zu.length === 1 ? 'Ein paralleler Weg' : `${zu.length} parallele Wege`} (${zu.map(c => `OSM way ${c.wayId}`).join(', ')}) als Veloführung der Strasse daneben übernommen, nicht als eigener Abschnitt. ` : '') +
      (r ? 'Eigene Eingaben der Abschnitte bleiben.' + (r.verloren.length ? ` Verloren: Eingaben von ${r.verloren.map(v => `Abschnitt ${v.nr}`).join(', ')} (Segmente abgewählt oder im Nachbarn aufgegangen; «Rückgängig» stellt sie wieder her).` : '')
        : 'Herkunft je Feld am Chip (amtlich/OSM); leere Felder bitte ergänzen.'), r?.verloren.length ? 'info' : 'ok')
  }

  // Feldänderungen und Quellenwahl gehen durch dieselbe reine Funktion; leere Zahlenwerte tragen keine manuelle Herkunft.
  // Velostrasse: Breite aus Fahrbahnbreite und Parkierung ableiten, sobald beides bekannt ist (strecke.ts, seit 23.10.2026);
  // greift bei jeder Änderung von Fahrbahnbreite, Form, Parkierung oder Seite B, nach «aus AV ermitteln» und beim Übernehmen
  const parkBreiteStadt = standardBreite({ art: 'Parkierung', breite: NaN }, 'Veloroute', cityCfg.breiten)
  const velostrasseNachfuehren = (s: Section): Section =>
    (Number.isFinite(s.fahrbahnbreite) ? velostrasseBreiteAusFahrbahn(s, s.fahrbahnbreite, parkBreiteStadt) : s)
  const update = (id: number, patch: Partial<Section>) =>
    setSections(prev => prev.map(s => {
      if (s.id !== id) return s
      return abschnittAendern(s, patch, velostrasseNachfuehren)
    }))
  // Form von Hand auf Velostrasse gewechselt: Fahrbahnbreite aus der AV holen, falls sie fehlt (velostrasseAvHolen)
  const updateMitAv = (id: number, patch: Partial<Section>) => {
    update(id, patch)
    if (patch.ist === 'Velostrasse' || patch.gegen?.ist === 'Velostrasse') {
      const s = sectionsRef.current.find(x => x.id === id)
      if (s) velostrasseAvHolen([{ ...s, ...patch }])
    }
  }
  const add = () => setSections(prev => [...prev, defaultSection()])
  const remove = (id: number) => setSections(prev => prev.filter(s => s.id !== id))
  // VC1: die Werte je Segment hängen an der Richtung (Abwicklung in Richtung Seite A): nach dem Tausch neu rechnen
  const tauschen = (id: number) => {
    const alt = sectionsRef.current.find(s => s.id === id)
    setSections(prev => prev.map(s => (s.id === id ? tauscheSeiten(s) : s)))
    if (!alt?.candIds?.length) return
    const neu = tauscheSeiten(alt), fl = avCacheRef.current.get(alt.candIds.join(','))
    const achsen = avAchsen(neu, true)
    setSegmentAv(prev => {
      const m = new Map(prev)
      if (fl && achsen.length === alt.candIds!.length) {
        const werte = segmentWerteAlle(achsen, fl, bordkanten(fl), undefined, osmFuer(neu))
        alt.candIds!.forEach((cid, i) => m.set(cid, werte[i]))
      } else for (const cid of alt.candIds!) m.delete(cid)
      return m
    })
  }
  const luftbildAnnehmen = (id: number, welche: { a: boolean; b: boolean }) =>
    setSections(prev => prev.map(s => (s.id === id ? luftbildUebernehmen(s, welche) : s)))

  // Bewertung je Abschnitt und Seite (bewertung.ts); die Abschnittsnote ist die schlechtere Seite,
  // null solange eine Seite unvollständig ist. Strecke = schlechtester Abschnitt.
  const ergebnisse: AbschnittErgebnis[] = sections.map(s => bewerteAbschnitt(s, city, cityCfg.breiten))
  const offen = ergebnisse.filter(e => e.note == null).length
  const alleVollstaendig = offen === 0 && ergebnisse.length > 0
  // Abschnittsnoten (nur gelesen, wenn alle vollständig sind).
  const noten = ergebnisse.map(e => e.note ?? NaN)
  // Strecken-Note nur, wenn alle Abschnitte vollständig sind.
  const streckeNote = alleVollstaendig ? Math.min(...noten) : null
  const worstIdx = alleVollstaendig
    ? noten.reduce((wi, n, i) => (n < noten[wi] ? i : wi), 0)
    : -1
  const sc = streckeNote != null ? noteColor(streckeNote) : { bg: 'var(--text-muted-strong)', fg: '#ffffff' }
  // Strecke mit der Planung: je Abschnitt die Note der Planung, wo es eine gibt, sonst die von heute
  // (null, solange ein Abschnitt unvollständig ist oder es keine Planung gibt). In der Strecken-Leiste.
  const planNoten = sections.map((s, i) => s.aufteilung ? bewerteAufteilung(s, s.aufteilung, city, cityCfg.breiten).note : ergebnisse[i].note)
  const streckePlanNote = sections.some(s => s.aufteilung) && planNoten.every(n => n != null)
    ? Math.min(...planNoten.map(n => n!)) : null

  // ── Hauptfunktionen im Kopf (seit 22.10.2026): Bewerten | Planen und Bericht / PDF ──
  // Vorher stand dort «Anzeige: Schulnote | Erfüllungsgrad»; die Planung war nur im Reiter jedes Abschnitts
  // zu finden und «Bericht / PDF» nur in der Werkzeugleiste einer Planung.
  // «Planen» stellt alle Abschnitte auf den Reiter «Planen», öffnet den massgebenden (sonst den ersten) und legt
  // dort die Planung an, genau wie ein Klick auf seinen Reiter. «Bewerten» stellt alle zurück.
  const planungStarten = (idx: number) => {
    const s = sectionsRef.current[idx]
    if (!s || !cityCfg.aufteilung) return
    if (!s.aufteilung) {
      update(s.id, { aufteilung: { ...planStartVon(s), herkunft: 'start' } })   // seit 14.11.2026 der Musterquerschnitt (längstes Segment), Zustand «start»
      if (datenCfg.avKanton && s.candIds?.length) void planAvZeigen(s.id)
    }
    setPlanTab(p => new Set([...p, s.id]))
    zumAbschnitt(idx)
  }
  // Grundansicht umschalten (seit 13.11.2026): merken, Berichtwahl zu; «Planen» wie bisher alle Abschnitte auf den Reiter
  // «Planen» und die Planung beim massgebenden beginnen, «Bewerten» ohne Reiter (planTab/bestandTab leer). Die Planung bleibt.
  const ansichtSetzen = (t: Ansicht) => {
    setAnsicht(t)
    ansichtMerken(t)
    setBerichtWahl(false)
    setPlanTab(t === 'planen' ? new Set(sections.map(s => s.id)) : new Set())
    setBestandTab(new Set())
    if (t === 'planen' && sections.length > 0) planungStarten(worstIdx >= 0 ? worstIdx : 0)
  }
  // «Bericht / PDF»: der Bericht zeigt eine Planung. Mit genau einer öffnet er sie, sonst klappt darunter eine Wahl
  // auf (mehrere Planungen: welcher Abschnitt; keine: Hinweis und Knopf, der die Planung beginnt).
  const mitPlanung = sections.map((s, i) => ({ s, i })).filter(x => x.s.aufteilung)
  const berichtOeffnen = (secId: number) => {
    const s = sections.find(x => x.id === secId)
    setBerichtWahl(false)
    if (s && datenCfg.avKanton && s.candIds?.length && planAv?.secId !== s.id) void planAvZeigen(s.id)
    setBerichtSec(secId)
  }

  // Karten-Marker je Abschnitt: Nummer am Mittelpunkt des längsten zugehörigen OSM-Segments
  // (liegt auf der Linie). Nur Abschnitte mit OSM-Herkunft (candIds); manuelle ohne Marker.
  // useMemo: stabile Referenz, sonst zeichnet der VeloMap-Effekt bei jedem Render alles neu.
  // Abhängig nur von der candIds-STRUKTUR (Schlüssel unten), nicht vom sections-Array selbst —
  // sonst löste jeder Tastendruck in einer SectionCard ein komplettes Karten-Neuzeichnen aus.
  // Der Schlüssel trägt auch die Fahrtrichtung (Seiten tauschen dreht den Pfeil).
  const candIdsKey = sections.map(s =>
    `${s.id}:${(s.candIds ?? []).join('.')}:${(s.candsGegenA ?? []).join('.')}:${s.peilungA != null}`).join('|')
  // Führungsform der übernommenen Abschnitte für die Linienfarbe (eine Änderung von Hand färbt die Karte mit)
  // Schlüssel als Text: die Karte zeichnet nur neu, wenn sich eine Form ändert, nicht bei jeder Eingabe
  const formenSchluessel = sections.map(s => `${(s.candIds ?? []).join(',')}:${seiteA(s).ist}|${s.richtung === 'beide' ? seiteB(s).ist : ''}`).join(';')
  // Nachzuladende Kartenebenen (ebenen.NACHLADEN, Batch 2): erst für die ÜBERNOMMENEN Abschnitte und je Abschnitt nur um
  // seine Segmente (weniger laden als für alles, was «Strasse laden» geholt hat); jeder Abschnitt
  // einmal je Ebene (Schlüssel aus den Segment-Kennungen), neue Abschnitte kommen dazu
  const nachgeladenRef = useRef(new Set<string>())
  const [laufend, setLaufend] = useState<Partial<Record<EbeneId, number>>>({})
  const zaehlen = (id: EbeneId, d: 1 | -1) => setLaufend(p => ({ ...p, [id]: Math.max(0, (p[id] ?? 0) + d) }))
  useEffect(() => { nachgeladenRef.current.clear() }, [city])
  // Amtliche Vermessung im Kartenausschnitt: nur für die Karte, Messen und Breiten bleiben bei avFuerAbschnitt
  const [avZuGross, setAvZuGross] = useState(false)
  const [avRunde, setAvRunde] = useState(0)
  const avKantonRef = useRef(datenCfg.avKanton)
  avKantonRef.current = datenCfg.avKanton
  const avFehlerRef = useRef(() => {})
  avFehlerRef.current = () => setMsg('Kartenebenen: Amtliche Vermessung nicht erreichbar.', 'info')
  const avAusschnittRef = useRef<ReturnType<typeof avAusschnittLader<EbenenObjekt[]>> | null>(null)
  avAusschnittRef.current ??= avAusschnittLader({
    laden: async q => { const kanton = avKantonRef.current ?? 'Schweiz'; return avObjekte(await ladeAvFuer(kanton, q.e, q.n, q.r), kanton) },
    fertig: objekte => setEbenen(prev => ebenenMischen(prev, { av: objekte })),
    fehler: () => avFehlerRef.current(),
    zaehlen: d => zaehlen('av', d),
    zuGross: setAvZuGross,
  })
  const avAusschnittLeeren = () => { avAusschnittRef.current?.leeren(); setAvRunde(r => r + 1) }
  useEffect(() => { avAusschnittRef.current?.leeren(); setAvRunde(r => r + 1) }, [datenCfg.avKanton])
  useEffect(() => {
    // Seit 01.11.2026 ohne Einschalten: nach dem Übernehmen alle
    const generation=datenGeneration()
    const an = [...NACHLADEN]
    const ring = (r: P[]) => r.map(p => zuWgs(p[0], p[1]))
    const fehlerName: Record<string, string> = { parkfelder: 'Parkfelder', fussnetz: 'Fussverkehrsnetz', wartehallen: 'Wartehallen', blockmodelle: 'Gebäude' }
    const steigungOffen: Section[] = []
    for (const s of sections) {
      const achsen = s.candIds?.length ? avAchsen(s) : []
      if (!achsen.length) continue
      const ab = s.candIds!.join(',')
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity
      for (const l of achsen) for (const [e, n] of l) { a = Math.min(a, e); b = Math.min(b, n); c = Math.max(c, e); d = Math.max(d, n) }
      const box = [a - 30, b - 30, c + 30, d + 30].map(v => Math.round(v)) as [number, number, number, number]
      const einmal = (id: EbeneId, laden: () => Promise<EbenenObjekt[]>) => {
        const k = `${id}|${ab}`
        if (!an.includes(id) || nachgeladenRef.current.has(k)) return
        nachgeladenRef.current.add(k)
        zaehlen(id, 1)
        laden().then(o => {if(generation===datenGeneration())setEbenen(prev => ebenenMischen(prev, { [id]: o }))})
          .catch(() => { nachgeladenRef.current.delete(k); setMsg(`Kartenebenen: ${fehlerName[id]} nicht erreichbar.`, 'info') })
          .finally(() => zaehlen(id, -1))
      }
      const lokal = cfgFuer(s), datenStadt = s.datenOrt?.stadt
      if (lokal.parkierung) einmal('parkfelder', async () => (await ladeParkflaechen(lokal.parkierung!, box as ParkBox)).filter(f => f.ringe[0]?.length).map(f => ({
        id: `pk:${f.ringe[0][0][0].toFixed(1)},${f.ringe[0][0][1].toFixed(1)}`, ringe: f.ringe.map(ring), deckkraft: 0.4,
        klasse: f.verbot ? 'verbot' : f.zweirad ? 'zweirad' : 'auto',
        text: f.verbot ? 'Parkverbotsfeld (zählt als Parkierung)' : f.zweirad ? `${f.zweirad === 'velo' ? 'Velo' : 'Motorrad'}feld` : `Parkfeld${f.anzahl ? ` (${f.anzahl} Plätze)` : ''}` })))
      if (datenStadt === 'luzern') einmal('blockmodelle', async () => (await ladeBlockmodelle([box[0] - BLOCKMODELLE_RAND_M, box[1] - BLOCKMODELLE_RAND_M, box[2] + BLOCKMODELLE_RAND_M, box[3] + BLOCKMODELLE_RAND_M]))
        .map(g => ({ id: `gb:${g.id}`, ringe: g.ringe.map(ring), klasse: 'gebaeude', deckkraft: 0.2, text: blockText(g) })))
      if (datenStadt === 'bern' || datenStadt === 'basel') einmal('fussnetz', async () => (await fussnetzLinien(datenStadt, box)).map(x => ({
        id: `fn:${x.klasse}:${x.linie[0][0].toFixed(1)},${x.linie[0][1].toFixed(1)}`, linien: [ring(x.linie)], klasse: x.klasse,
        text: datenStadt === 'bern' ? 'Basisnetz Fussweg (Richtplan Fussverkehr)' : x.klasse === 'basis' ? 'Kantonales Fusswegnetz (Teilrichtplan)' : 'Kommunales Fusswegnetz (Teilrichtplan)' })))
      if (an.includes('steigung') && !s.steigung && !nachgeladenRef.current.has(`steigung|${ab}`)) { nachgeladenRef.current.add(`steigung|${ab}`); steigungOffen.push(s) }
    }
    // Wartehallen und Perrons: EINE Overpass-Abfrage für alle übernommenen Abschnitte (Overpass sperrt viele Abfragen kurz hintereinander)
    const mitAchse = sections.filter(s => s.candIds?.length && avAchsen(s).length)
    const alle = mitAchse.map(s => s.candIds!.join(',')).join('|')
    if (alle && !nachgeladenRef.current.has(`wartehallen|${alle}`)) {
      nachgeladenRef.current.add(`wartehallen|${alle}`)
      zaehlen('wartehallen', 1)
      ladeWartehallen(mitAchse.flatMap(s => avAchsen(s).flat().map(p => zuWgs(p[0], p[1])))).then(pk => setEbenen(prev => ebenenMischen(prev, { wartehallen: pk.map(p => ({
        id: `wh:${p.lat.toFixed(6)},${p.lon.toFixed(6)}`, punkt: { lat: p.lat, lon: p.lon }, klasse: p.wartehalle ? 'halle' : 'perron',
        text: p.wartehalle ? 'Wartehalle (OpenStreetMap)' : 'Perron ohne Wartehalle (OpenStreetMap)' })) })))
        .catch(() => { nachgeladenRef.current.delete(`wartehallen|${alle}`); setMsg('Kartenebenen: Wartehallen nicht erreichbar.', 'info') })
        .finally(() => zaehlen('wartehallen', -1))
    }
    // OSM-Bestand (Knoten, FGS, LSA, Haltestellen) für alle Karten-Abschnitte, EINE Abfrage; je Abschnitt ausgewertet und auf die Karte
    // (Ebene «Bestand») gelegt, damit die Objekte gleich nach dem Übernehmen zu sehen sind
    if (alle && !nachgeladenRef.current.has(`bestand|${alle}`)) {
      nachgeladenRef.current.add(`bestand|${alle}`)
      const offen = mitAchse.filter(s => !osmFuer(s))
      if (offen.length) {
        const segs = offen.flatMap(s => (s.candIds ?? []).map(id => candsRef.current.find(c => c.id === id)).filter((c): c is Cand => !!c))
        // FB10: die laufende Abfrage je Abschnitt merken (osmVorMessung wartet auf sie statt doppelt zu fragen)
        const alleP = ladeBestandOsm(segs.flatMap(c => c.geom))
        for (const s of offen) {
          const key = abKey(s)
          if (!osmLaufend.current.has(key)) osmLaufend.current.set(key,
            alleP.then(roh => bestandOsmUebernehmen(s, roh), () => null).finally(() => osmLaufend.current.delete(key)))
        }
        alleP.catch(() => { nachgeladenRef.current.delete(`bestand|${alle}`) })
      }
    }
    // Lichtsignale (OSM) für die übernommenen Segmente, EINE Abfrage; jeder Punkt zum nächsten Segment (bis 15 m)
    if (alle && !nachgeladenRef.current.has(`lsa|${alle}`)) {
      nachgeladenRef.current.add(`lsa|${alle}`)
      const segs = mitAchse.flatMap(s => (s.candIds ?? []).map(id => candsRef.current.find(c => c.id === id)).filter((c): c is Cand => !!c))
      ladeLichtsignale(segs.flatMap(c => c.geom)).then(pk => setSegmentLsa(prev => {
        const m = new Map(prev)
        for (const c of segs) m.set(c.id, { n: 0, fussgaenger: 0 })
        // Ein Punkt am Stoss zweier Segmente (Knoten, bis 5 m von beiden) zählt für beide; sonst das nächste Segment bis 15 m
        for (const p of pk) {
          const dist = segs.map(c => ({ c, d: distPointToLineM({ lat: p.lat, lon: p.lon }, c.geom) }))
          const nah = dist.filter(x => x.d <= 5), best = nah.length ? nah : dist.filter(x => x.d < 15).sort((a, b) => a.d - b.d).slice(0, 1)
          for (const { c } of best) { const e = m.get(c.id)!; m.set(c.id, { n: e.n + 1, fussgaenger: e.fussgaenger + (p.fussgaenger ? 1 : 0) }) }
        }
        return m
      })).catch(() => { nachgeladenRef.current.delete(`lsa|${alle}`) })
    }
    // Amtliche Vermessung je Abschnitt (avFuerAbschnitt: dieselben Kacheln und derselbe Zwischenspeicher wie Messen und Planung,
    // sammelt die Flächen für die Kartenebene), nacheinander; zu lange Abschnitte (über 6 Kacheln) bleiben aus
    if (datenCfg.avKanton) {
      const avOffen = mitAchse.filter(s => !avCacheRef.current.has(s.candIds!.join(',')) && !nachgeladenRef.current.has(`av|${s.candIds!.join(',')}`))
      if (avOffen.length) {
        for (const s of avOffen) nachgeladenRef.current.add(`av|${s.candIds!.join(',')}`)
        zaehlen('av', 1)
        void (async () => {
          for (const s of avOffen) { try {
            const av=await avFuerAbschnitt(s)
            if(generation!==datenGeneration())break
            if(s.quelle.fahrbahnbreite==='av'||s.trottoirQuelle==='av'){
              const hsi=hatHaltestelle(s) ? await haltestelleninselMitOsm(s,avAchsen(s,true),av.flaechen,bordkanten(av.flaechen)) : null
              if(generation!==datenGeneration())break
              const fb=avBreiteErmitteln(avAchsen(s,true),av.flaechen,hsi,inselAbschnitt(s,av.flaechen),osmFuer(s)),tr=s.trottoirQuelle==='av'?trottoirbreitenAv(avAchsen(s,true),av.flaechen,bordkanten(av.flaechen),{},osmFuer(s)):null
              setSections(prev=>prev.map(x=>x.id!==s.id?x:{...avNachladenUebernehmen(x,fb,city,velostrasseNachfuehren),
                ...(tr&&x.trottoirQuelle==='av'?{trottoir:{...x.trottoir,a:tr.rechts===undefined?(x.trottoir?.a??NaN):(tr.rechts??NaN),b:tr.links===undefined?(x.trottoir?.b??NaN):(tr.links??NaN)}}:{})
              }))
            }
          } catch { /* Die Quelle meldet den Abruffehler; eigene Werte bleiben erhalten. */ } }
          zaehlen('av', -1)
        })()
      }
    }
    // Steigung je Abschnitt (wie in der Planung), nacheinander, damit swisstopo nicht mit vielen Abfragen auf einmal belastet wird
    if (steigungOffen.length) void (async () => {
      zaehlen('steigung', 1)
      for (const s of steigungOffen) {
        const st = await ladeSteigung(achseInRichtungA(avAchsen(s, true), s.peilungA))
        setSections(prev => prev.map(x => (x.id === s.id && x.candIds?.join(',') === s.candIds?.join(',') ? { ...x, steigung: st } : x)))
      }
      zaehlen('steigung', -1)
    })()
  }, [sections, city])   // eslint-disable-line react-hooks/exhaustive-deps
  // Kartenebenen (ebenen.ts): gelesene Objekte nahe den geladenen Segmenten, dazu die Ebenen aus den Segmenten selbst
  const ebenenAnzeige = useMemo((): EbenenDaten => {
    const box = cands.length ? bboxOf(cands) : null
    const out: EbenenDaten = {}
    for (const [k, liste] of Object.entries(ebenen) as [EbeneId, EbenenObjekt[]][]) out[k] = IM_AUSSCHNITT.includes(k) ? liste : imUmkreis(liste, box)
    out.tempo = [...(out.tempo ?? []), ...osmTempoObjekte(cands)]
    out.obs = obsObjekte(cands)
    out.haltestellen = haltestellenObjekte(stops)
    const candById = new Map(cands.map(c => [c.id, c]))
    out.steigung = steigungObjekte(sections.map((s, i) => ({ id: s.id, nr: i + 1, steigung: s.steigung,
      linien: (s.candIds ?? []).map(id => candById.get(id)?.geom ?? []).filter(g => g.length >= 2) })))
    out.gelaende = sections.flatMap((s, i) => {
      const p = s.steigung?.profil
      return p ? [{ id: `gel:${s.id}`, linien: [p.linie.map(([e, n]) => zuWgs(e, n))], klasse: 'profil',
        hoehenprofil: { ...p, id: `gel:${s.id}`, titel: `Abschnitt ${i + 1}${s.label ? ` – ${s.label}` : ''}` }, text: p.zweck }] : []
    })
    return out
  }, [ebenen, cands, stops, sections])
  // Quellen lesen in Grad; zur Karte geht die gemeinsame Form aller Rechner
  const kartenEbenen = useMemo(() => alsKartenDaten(ebenenAnzeige), [ebenenAnzeige])
  const formen = useMemo(() => {
    const m = new Map<number, { a: string; b?: string }>()
    for (const s of sections) {
      const a = seiteA(s).ist, b = s.richtung === 'beide' ? seiteB(s).ist : ''
      if (!a && !b) continue
      for (const id of s.candIds ?? []) m.set(id, { a: a || b, ...(b && b !== a ? { b } : {}) })
    }
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formenSchluessel])
  const markers: SectionMarker[] = useMemo(() => {
    const candById = new Map(cands.map(c => [c.id, c]))
    return sections.flatMap((s, i) => {
      const segs = (s.candIds ?? [])
        .map(id => candById.get(id)).filter((c): c is Cand => !!c && c.geom.length >= 2)
      if (segs.length === 0) return []
      const longest = segs.reduce((a, b) => (b.len > a.len ? b : a))
      const g = longest.geom, k = Math.floor(g.length / 2)
      const mid = g[k]
      // Pfeil = Fahrtrichtung der Seite A an der Marker-Stelle: Richtung der Kante dort, umgedreht,
      // wenn dieser Way gegen Seite A läuft. Lokal statt der Sehne des Abschnitts — in einer Kehre
      // zeigt die Sehne sonst quer zur Strasse.
      const [p, q] = k + 1 < g.length ? [g[k], g[k + 1]] : [g[k - 1], g[k]]
      const lokal = peilung(p, q)
      const pfeil = s.peilungA == null ? undefined
        : (s.candsGegenA?.includes(longest.id) ? (lokal + 180) % 360 : lokal)
      return [{ num: i + 1, lat: mid.lat, lon: mid.lon, peilung: pfeil }]
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cands, candIdsKey])
  // Cand-IDs des gehoverten Abschnitts → Karten-Highlight (useMemo: stabile Set-Referenz;
  // gleiche Schlüssel-Logik wie markers, siehe oben).
  const highlightIds = useMemo(() => hoverCand != null ? new Set([hoverCand])
    : hoverSec != null ? new Set(sections.find(s => s.id === hoverSec)?.candIds ?? [])
    : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hoverSec, hoverCand, candIdsKey])
  // Trenngrund je Abschnitt (strecke.ts, trenngrundVon): warum er nicht zum Abschnitt davor gehört; ein Schnitt aus
  // «Segment teilen» ist an den Kandidaten erkennbar (Teil desselben Ways am Ende des vorigen und am Anfang dieses Abschnitts)
  const trenngruende = useMemo(() => {
    const candById = new Map(cands.map(c => [c.id, c]))
    return sections.map((s, i) => {
      if (i === 0) return undefined
      const v = sections[i - 1]
      const a = candById.get(v.candIds?.[v.candIds.length - 1] ?? NaN), b = candById.get(s.candIds?.[0] ?? NaN)
      const schnitt = !!a?.teil && !!b?.teil && a.wayId === b.wayId
      return trenngrundVon(v, s, city, schnitt)
    })
  }, [sections, cands, city])
  // Segment → Nummer des Abschnitts (Karte: Tooltip und Segmentgrenzen)
  const abschnittVon = useMemo(() => new Map(sections.flatMap((s, i) => (s.candIds ?? []).map(id => [id, i + 1] as [number, number]))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [candIdsKey])
  // Segmentnummer «Abschnitt.Segment» in Streckenrichtung (seit 12.11.2026): auf der Karte, in der Segmenttabelle und im Plan dieselbe
  // Querstrassen an den Segmentenden (Spalte «von – bis» der Segmenttabelle, seit 12.11.2026): der nächste OSM-Knoten des Bestands
  // (bestandOsm.ts, Strassenknoten mit Armen) bis 25 m vom Segmentende; «von» ist das Ende mit der kleineren Stationierung
  const segmentGrenzen = useMemo(() => {
    const m = new Map<number, SegmentGrenze>()
    for (const s of sections) {
      const osm = osmFuer(s)
      if (!osm?.knoten.length) continue
      const achsen = avAchsen(s, true)
      if (!achsen.length) continue
      const ab = abwicklung(achsen)
      // Knoten zum näheren Ende; der Name ohne die eigene Strasse (nur die Querstrassen)
      const name = (p: P, anderes: P, eigen: string) => {
        let best = '', bd = 25
        for (const k of osm.knoten) {
          const d = Math.hypot(k.p[0] - p[0], k.p[1] - p[1])
          if (d < bd && k.name && d <= Math.hypot(k.p[0] - anderes[0], k.p[1] - anderes[1])) { bd = d; best = k.name }
        }
        const quer = best.split(' / ').filter(n => n && n !== eigen).join(' / ')
        return quer || (best ? 'Knoten' : undefined)
      }
      for (const id of s.candIds ?? []) {
        const c = cands.find(x => x.id === id)
        if (!c || c.geom.length < 2) continue
        const enden = [c.geom[0], c.geom[c.geom.length - 1]].map(g => { const p = zuLv95(g.lat, g.lon); return { p, s: ab.station(p).s } }).sort((x, y) => x.s - y.s)
        m.set(id, { vonName: name(enden[0].p, enden[1].p, c.name), bisName: name(enden[1].p, enden[0].p, c.name) })
      }
    }
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, cands, bestandOsmStand])
  const segmentNummern = useMemo(() => new Map(sections.flatMap((s, i) => (s.candIds ?? []).map((id, j) => [id, `${i + 1}.${j + 1}`] as [number, string]))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [candIdsKey])
  // Mittelinseln aus der AV je Segment auf die Karte (Ebene «Bestand», Klasse insel): «1.2 I1» = Segment 1.2, erste Insel in
  // Streckenrichtung; dieselbe Kennung steht in der Tabelle und im Plan (Nutzerwunsch 12.11.2026)
  useEffect(() => {
    const neu: EbenenObjekt[] = []
    for (const [id, w] of segmentAv) {
      const nr = segmentNummern.get(id)
      if (!nr || !w.inseln?.length) continue
      w.inseln.forEach((i, k) => neu.push({ id: `insel:${id}:${k}`, punkt: zuWgs(i.c[0], i.c[1]), klasse: 'insel', wert: `${nr} I${k + 1}`,
        text: `Mittelinsel I${k + 1} von Segment ${nr} (AV): ${numDE(i.breite, 2)} m breit, ${i.laenge} m lang${i.grenze ? ', über der Segmentgrenze' : ''}` }))
    }
    setEbenen(prev => {
      const alt = (prev.bestand ?? []).filter(o => !o.id.startsWith('insel:'))
      if (!neu.length && alt.length === (prev.bestand ?? []).length) return prev
      return ebenenMischen(prev, { bestand: [...alt, ...neu] })
    })
  }, [segmentAv, segmentNummern])

  return (
    <AttribContext.Provider value={datenCfg.attribution}>
    <AvContext.Provider value={datenCfg.avKanton ? avQuelle(datenCfg.avKanton) : ''}>
    <div className={view === 'rechner' ? 'vrc-app-rechner' : undefined}
         style={{ fontFamily: 'system-ui, -apple-system, sans-serif', color: 'var(--text-strong)',
                  ...(view === 'rechner' ? { '--vrc-panel-w': `${panelW}px`, '--vrc-karte-h': `${karteStufe}dvh` } as React.CSSProperties : {}) }}>
      {/* Keine Kopfleiste (Standard der Check-Apps seit 16.10.2026): Logo, Name und Marke stehen im Panel bzw. auf der Startseite */}

      {view === 'home' && <Landing onStart={() => go('rechner')} />}

      {/* Rechner: schmal einspaltig (max. 820 px, wie bisher); ab BREIT_MQ zweispaltig —
          Karte links in voller Höhe, rechts das Panel mit eigenem Scrollen. Beide Layouts
          haben dieselbe Elementstruktur, nur das CSS unterscheidet sich (index.css). */}
      {view === 'rechner' && (
      <div className="vrc-rechner">
      {/* Trenner zwischen Karte und Panel (nur Breitbild, index.css): ziehen, Pfeiltasten, Doppelklick = Standard */}
      <div className="vrc-trenner" role="separator" aria-orientation="vertical" aria-label="Breite des Eingabebereichs"
           aria-valuemin={Math.round(panelMin)} aria-valuemax={Math.round(panelMax)} aria-valuenow={panelW} tabIndex={0}
           title="Ziehen: Eingabebereich breiter oder schmaler · Doppelklick: Standardbreite"
           onPointerDown={trennerZiehen} onDoubleClick={() => panelSetzen(undefined, true)}
           onKeyDown={e => {
             if (e.key === 'ArrowLeft') { e.preventDefault(); panelSetzen(panelW + 40, true) }
             if (e.key === 'ArrowRight') { e.preventDefault(); panelSetzen(panelW - 40, true) }
           }} />
      <div className="vrc-panel">
        {/* Werkzeugleiste auf Mobile (Kartenleiste über ein Portal) */}
        <div ref={setLeisteZiel} className="vrc-leiste-ziel" />
        <h1 className="vrc-h1">
          <button className="logo-knopf" onClick={() => go('home')} title="Zur Startseite" aria-label="Zur Startseite">
            <img src={import.meta.env.BASE_URL + 'logo.svg'} alt="" width={36} height={36} />
          </button>
          VeloroutenCheck <span className="marke">v{__APP_VERSION__}</span>
        </h1>
        <SoFunktionierts />

      {/* Hauptfunktionen (seit 22.10.2026): Bewerten | Planen und Bericht / PDF. Ersetzt den Schalter
          «Anzeige: Schulnote | Erfüllungsgrad»; der Erfüllungsgrad steht seither überall vorne, die Note dahinter. */}
      <div className="vrc-haupt">
          {/* seit 13.11.2026 zwei Grundansichten; der Knopf «Bestand» ist der Reiter «Bestand» je Abschnitt in «Planen» */}
          {cityCfg.aufteilung && <div className="vrc-haupt-wahl" role="group" aria-label="Grundansicht">
            <button type="button" aria-pressed={!planenAn} onClick={() => ansichtSetzen('bewerten')}
                    title="Nur bewerten: Eingaben und Noten, die kurze Segmenttabelle; Bestand und Planung bleiben im Fall erhalten">
              Bewerten
            </button>
            <button type="button" aria-pressed={planenAn} onClick={() => ansichtSetzen('planen')}
                    title="Planen: je Abschnitt die Reiter Bestand, Bewerten und Planen; beginnt beim massgebenden Abschnitt">
              Planen
            </button>
          </div>}
          <button type="button" className="vrc-haupt-bericht" onClick={()=>fallInput.current?.click()} disabled={osmBusy}
                  title="Fall-Datei öffnen; die Quellen werden dabei neu abgerufen">Fall laden</button>
          <button type="button" className="vrc-haupt-bericht" onClick={fallSpeichern} disabled={osmBusy}
                  title="Alle Abschnitte mit Eingaben und Planung als Fall-Datei sichern">Fall speichern</button>
          {/* «Bericht / PDF» in beiden Ansichten (seit 13.11.2026 abends; Nutzer in «Bewerten»: «wo kann ich nun den Bericht inkl. Plan
              erstellen? ich finde keinen Button mehr»): die Wahl bietet den Planungsbericht (mit den drei Plänen) und den Bericht der
              Bestandesaufnahme mit dem Bestandesplan; mit genau einer Planung in «Planen» öffnet der Knopf diese direkt */}
          {cityCfg.aufteilung && <button type="button" className="vrc-haupt-bericht" aria-expanded={mitPlanung.length === 1 && planenAn ? undefined : berichtWahl}
                  onClick={() => (mitPlanung.length === 1 && planenAn ? berichtOeffnen(mitPlanung[0].s.id) : setBerichtWahl(w => !w))}
                  title="Bericht als Druckansicht: Planung mit den drei Plänen oder Bestandesaufnahme mit Bestandesplan; als PDF über den Druckdialog des Browsers">
            Bericht / PDF
          </button>}
      </div>
      {berichtWahl && cityCfg.aufteilung && (() => {
        const vonKarte = sections.map((s, i) => ({ s, i })).filter(x => x.s.candIds?.length)
        const bestandBerichtOeffnen = (s: Section) => {
          setBerichtWahl(false)
          if (!bestandDaten.get(s.id)) { void bestandLaden(s.id); setMsg('Der Bestand wird geladen (amtliche Vermessung, Parkfelder, OpenStreetMap); der Bericht öffnet sich danach.', 'info') }
          setBestandBericht({ secId: s.id, luftbild: false, modus: 'bestand' })
        }
        return (
        <div style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 10, background: '#f0fdfa', border: '1px solid #99f6e4', fontSize: 14 }}>
          <div><b>Planungsbericht</b> · Querschnitt heute und geplant, Prüfung der Masse, Beurteilung vorher und nachher, die drei Pläne (Bestand, Planung, Änderungen).</div>
          {mitPlanung.length === 0 ? (
            <>
              <div style={{ color: 'var(--text-muted-strong)' }}>Noch hat kein Abschnitt eine Planung.</div>
              {sections.length > 0 && (
                <button type="button" onClick={() => { setBerichtWahl(false); ansichtSetzen('planen') }}
                        style={{ marginTop: 6, border: 'none', background: 'var(--accent)', color: '#fff', borderRadius: 8,
                                 padding: '7px 12px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                  Planung für Abschnitt {(worstIdx >= 0 ? worstIdx : 0) + 1} beginnen
                </button>
              )}
            </>
          ) : (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {mitPlanung.map(({ s, i }) => (
                <button key={s.id} type="button" onClick={() => berichtOeffnen(s.id)}
                        style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}>
                  Abschnitt {i + 1}{s.label ? ` · ${s.label}` : ''}
                </button>
              ))}
            </div>
          )}
          {vonKarte.length > 0 && (
            <>
              <div style={{ marginTop: 10 }}><b>Bericht Bestandesaufnahme</b> · Werte je Segment, Objekte und der Bestandesplan als Rollenblatt (ohne Planung).</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {vonKarte.map(({ s, i }) => (
                  <button key={s.id} type="button" onClick={() => bestandBerichtOeffnen(s)}
                          style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}>
                    Abschnitt {i + 1}{s.label ? ` · ${s.label}` : ''}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        )
      })()}
      {/* Sticky Ergebnis-Leiste: Strecken-Beurteilung jederzeit sichtbar. Klick springt zum massgebenden
          bzw. ersten unvollständigen Abschnitt. Seit 22.10.2026 die einzige Strecken-Anzeige: «Abschnitte» klappt die
          Beurteilung jedes Abschnitts auf (vorher ein zweiter Strecken-Kasten über der Abschnittsliste), und mit einer
          Planung steht dahinter die Strecke mit der Planung. */}
      {/* zIndex bewusst klein: der Karten-Wrapper isoliert Leaflet (eigener Stacking-Context,
          s. unten) — so muss die Sticky-Leiste native Dropdowns/Popover nicht mehr überbieten. */}
      <div style={{ position: 'sticky', top: 0, zIndex: 100, marginBottom: 18 }}>
      <div style={{ background: sc.bg, color: sc.fg, borderRadius: 10, boxShadow: '0 2px 10px rgba(0,0,0,0.15)' }}>
        {/* Zeile und Knopf über index.css (.vrc-strecke-zeile/-knopf): auf Mobile einzeilig mit kurzen Texten (seit 28.10.2026) */}
        <div className="vrc-strecke-zeile">
          <button className="vrc-strecke-knopf"
            onClick={() => {
              const ziel = streckeNote != null ? worstIdx : ergebnisse.findIndex(e => e.note == null)
              if (ziel >= 0) zumAbschnitt(ziel)
            }}
            title={streckeNote != null ? 'Zum massgebenden Abschnitt springen'
                                       : 'Zum ersten unvollständigen Abschnitt springen'}>
            <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: '0.08em',
                           textTransform: 'uppercase', opacity: 0.85 }}>Strecke</span>
            <span style={{ fontSize: 15, fontWeight: 800, lineHeight: 1 }}>
              {streckeNote == null ? '–' : <Beurteilung note={streckeNote} />}
            </span>
            <span style={{ fontSize: 14, opacity: 0.95, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <span className="nur-desktop">{streckeNote != null
                ? `· massgebend: Abschnitt ${worstIdx + 1}`
                : `· unvollständig (${offen} von ${ergebnisse.length} offen)`}</span>
              <span className="nur-mobil">{streckeNote != null ? `· Abschnitt ${worstIdx + 1}` : `· ${offen} von ${ergebnisse.length} offen`}</span>
            </span>
          </button>
          {planenAn && streckePlanNote != null && (
            <span className="vrc-strecke-plan" style={{ fontSize: 14 }} title="Strecke mit der Planung">
              → <span className="nur-desktop">mit der Planung: </span><strong><Beurteilung note={streckePlanNote} /></strong>
            </span>
          )}
          <span style={{ flex: 1 }} />
          {sections.length > 1 && (
            <button type="button" aria-expanded={streckeAuf} onClick={() => setStreckeAuf(a => !a)}
                    style={{ border: 'none', background: 'none', color: 'inherit', cursor: 'pointer', padding: 0,
                             font: 'inherit', fontSize: 12, fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2 }}>
              {streckeAuf ? 'Abschnitte ▴' : 'Abschnitte ▾'}
            </button>
          )}
        </div>
        {streckeAuf && sections.length > 1 && (
          <div style={{ padding: '0 16px 10px', fontSize: 12 }}>
            <div style={{ opacity: 0.95 }}>Die Strecke ist so gut wie ihr schlechtester Abschnitt. Ein Klick öffnet den Abschnitt.</div>
            {/* Je Abschnitt eine Zeile mit seinen OSM-Segmenten in Streckenrichtung (seit 11.11.2026): nach dem Übernehmen war
                nicht mehr zu sehen, welche Segmente in welchem Abschnitt gelandet sind und warum dort eine Grenze liegt */}
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 10px', marginTop: 6, alignItems: 'start' }}>
              {ergebnisse.map((e, i) => {
                const s = sections[i], ways = (s.candIds ?? []).map(id => cands.find(c => c.id === id)).filter((c): c is Cand => !!c)
                return (<Fragment key={s.id}>
                  <button type="button" onClick={() => { setStreckeAuf(false); zumAbschnitt(i) }}
                          style={{ border: '1px solid rgba(255,255,255,0.7)', borderRadius: 6, padding: '2px 8px', fontSize: 12,
                                   fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
                                   background: e.note != null ? noteColor(e.note).bg : '#ffedd5',
                                   color: e.note != null ? noteColor(e.note).fg : '#9a3412' }}>
                    {i + 1} · {e.note != null ? <Beurteilung note={e.note} /> : 'Eingabe nötig'}
                  </button>
                  <span style={{ opacity: 0.95, lineHeight: '22px', display: 'flex', flexWrap: 'wrap', columnGap: 8, minWidth: 0 }} onMouseLeave={() => setHoverCand(null)}>
                    {ways.length ? ways.map((c, k) => (
                      <span key={c.id} onMouseEnter={() => setHoverCand(c.id)} style={{ whiteSpace: 'nowrap' }}>
                        way {c.wayId}{c.teil ? ` (Teil ${c.teil.nr}/${c.teil.anzahl})` : ''} {Math.round(c.len)} m{k < ways.length - 1 ? <span> · </span> : ''}
                      </span>)) : 'von Hand angelegt'}
                    {trenngruende[i] && <span style={{ opacity: 0.8 }}>— neuer Abschnitt: {trenngruende[i]}</span>}
                  </span>
                </Fragment>)
              })}
            </div>
          </div>
        )}
      </div>
      {/* Meldung als gelbes Feld wie in fgsCheck und SichtweitenCheck; an der Leiste, damit sie auch tief im Panel sichtbar bleibt */}
      {osmMsg && (
        <div className="hinweis vrc-meldung" role={osmKind === 'error' ? 'alert' : 'status'} aria-live="polite">
          <span aria-hidden>{osmBusy ? '⏳' : osmKind === 'error' ? '⚠' : osmKind === 'ok' ? '✓' : 'ℹ'}</span>
          <span className="text">{osmMsg}</span>
          <button type="button" onClick={() => { setMsg(''); setRingAn(false) }} aria-label="Meldung schliessen">✕</button>
        </div>
      )}
      </div>

      {/* Aus OpenStreetMap laden */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end',
                    background: '#fff', padding: 14, borderRadius: 12, border: '1px solid var(--border-subtle)',
                    marginBottom: 18 }}>
        {/* Stadt und Strassensuche stehen seit 17.10.2026 über der Karte (Kartenkopf, wie fgsCheck) */}
        <div style={{ flexBasis: '100%', fontSize: 12, color: 'var(--text-muted-strong)' }}>
          <label>Bewertungsstandard: <select value={city} onChange={e => wechsleStadt(e.target.value as CityId)} aria-label="Bewertungsstandard"
                                          style={{ ...selectStyle, padding: '4px 8px' }}>
            {(Object.keys(CITIES) as CityId[]).map(k => <option key={k} value={k}>{CITIES[k].label}</option>)}
          </select></label>{' · '}
          <a href={cityCfg.standardDoc.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>
            {cityCfg.standardDoc.titel}
          </a>
        </div>

        {/* Karte: immer sichtbar. Strecke per Klick auf die Karte aufbauen (Segment hinzufügen),
            Linien an-/abwählen, dann übernehmen. Die Strassensuche oben auf der Karte ist optional. */}
        <div style={{ flexBasis: '100%' }}>
          {/* .vrc-karte (index.css): position relative + z-index 0 isoliert Leaflets interne
              z-Indizes (Controls bis 1000) im eigenen Stacking-Context — sie können die
              Sticky-Leiste (zIndex 100) nicht mehr überdecken. Im Breitbild liegt .vrc-karte
              absolut über der linken Spalte (Bezug .vrc-rechner, nicht das scrollende Panel) und
              bleibt so beim Scrollen des Panels stehen. */}
          <div className="vrc-karte">
            <VeloMap fokus={fokusRef.current} ring={ringAn ? UEBERGABE?.ort ?? null : null} cands={cands} onLineClick={linieGeklickt} onMapClick={klickHinzufuegen}
                     onReady={m => { mapRef.current = m }}
                     markers={markers} highlightIds={highlightIds} abschnitte={abschnittVon} nummern={segmentNummern} seiteA={segmentSeiteA} ebeneEin={ebeneEin} bestandVorgabe={planenAn} ebenen={kartenEbenen} stadt={gebiet}
                     nachladen={{ moeglich: sections.some(s => s.candIds?.length), laufend }}
                     onAvAusschnitt={(b: AvBox) => avAusschnittRef.current?.wunsch(b)} avRunde={avRunde} avZuGross={avZuGross}
                     ebenenKlick={!messung && !teilModus && qsa == null && !fgsBearb}
                     attribution={datenCfg.attribution} center={datenCfg.center} fitKey={fitKey} obsStand={datenCfg.obsStand}
                     teilModus={teilModus} orthofoto={messAktiv || planAv != null || qsa != null || fgsBearb != null} fgsBearbeitung={fgsAnzeige} bern2026={gebiet === 'bern'} routennetz={datenCfg.routennetz ?? null} messung={messAnzeige ?? qsAnzeige} av={planAvWgs} formen={formen}
                     onMeldung={(t, art) => setMsg(t, art)} onMarkerClick={markerKlick} />
            {/* Kartenhöhe (nur Mobile, index.css .vrc-karte-hoehe): 30 → 45 → 70 % der Fensterhöhe */}
            <button type="button" className="vrc-karte-hoehe" onClick={karteStufeWeiter}
                    aria-label={`Kartenhöhe ${karteStufe} % – ${karteStufe === 70 ? 'kleiner' : 'grösser'}`}
                    title={`Karte ${karteStufe === 70 ? 'kleiner' : 'grösser'} (jetzt ${karteStufe} % der Höhe)`}>
              {karteStufe === 70 ? '▴' : '▾'}
            </button>
            {/* Kartenkopf: Stadt und Strassensuche (während einer Messung steht dort deren Werkzeugleiste) */}
            {!messung && !qsa && !fgsBearb && (
              <div className="vrc-kartenkopf">
                <select value={gebiet} onChange={e => wechsleGebiet(e.target.value as Suchgebiet)} aria-label="Ort für die Strassensuche"
                        disabled={osmBusy}   // Stadtwechsel während einer laufenden Ladung sperren (Race-Schutz)
                        title={`Grundlage: ${cityCfg.standardDoc.titel}`}>
                  {/* Mobile: Kürzel, damit die Suche Platz hat (seit 28.10.2026) */}
                  {(Object.keys(CITIES) as CityId[]).map(k => <option key={k} value={k}>{mobil ? STADT_KURZ[k] : CITIES[k].label}</option>)}<option value="schweiz">Schweiz</option>
                </select>
                <Strassensuche text={street} setText={setStreet} stadt={gebiet === 'schweiz' ? '' : datenCfg.label} busy={osmBusy}
                               onLaden={name => void ladeStrasse(name)} />
              </div>
            )}
            {/* Haltestellenmarkierung messen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): Anfang und Ende anklicken, je an der
                AV-Bordkante gefangen oder am Klickpunkt; Seite, Stationen und Länge wie im Plan */}
            {messung?.halt && (() => {
              const h = messung.halt, v = haltMessungVorschau(messung)
              const kante1 = h.kante[0] ? 'an der AV-Kante' : 'ohne AV-Kante'
              const ohneAvText = h.ohneAv ? 'Für diese Stadt gibt es keine amtliche Vermessung: die Punkte bleiben am Klickpunkt («ohne AV-Kante»).'
                : messung.fehler ? 'Keine Bordkanten der amtlichen Vermessung (nicht erreichbar oder hier keine Strassenfläche): die Punkte bleiben am Klickpunkt («ohne AV-Kante»).' : null
              const status = messung.punkte.length === 0 ? (messung.laden ? 'Lade Bordsteinkanten … (Klicks gehen schon, dann ohne Fangen.) Anfang der Markierung anklicken.' : 'Anfang der Markierung anklicken.')
                : messung.punkte.length === 1 ? `Anfang gesetzt (${kante1}); jetzt das Ende anklicken.`
                : v ? `Seite ${v.lage.seite.toUpperCase()} · Station ${numDE(v.lage.s0, 1)}–${numDE(v.lage.s1, 1)} m · Länge ${numDE(v.lage.laenge, 2)} m${ohneKanteText(v.m) ? ` · ${ohneKanteText(v.m)}` : ''}`
                : `Länge ${numDE(messung.ergebnis?.breite ?? NaN, 2)} m`
              const andereSeite = v && h.seite && v.lage.seite !== h.seite.toLowerCase()
              const geht = messung.punkte.length === 2
              return (
                <Kartenleiste ziel={mobil ? leisteZiel : null} titel={`📏 Haltestellenmarkierung messen · ${messung.titel}`}
                              onSchliessen={() => setMessung(null)} quelle={avQuelle(cfgFuer(sections.find(s => s.id === messung.secId)).avKanton ?? 'Schweiz')}>
                  <div>Weit hineinzoomen und Anfang und Ende der Markierung (Zickzacklinie bzw. Haltekante) anklicken. Nahe einer orangen
                    Bordkante (AV) sitzt der Punkt auf ihr, sonst bleibt er am Klickpunkt. Ein dritter Klick beginnt neu.</div>
                  {ohneAvText && <div style={{ marginTop: 6, color: '#92400e' }}>{ohneAvText}</div>}
                  <div className="vrc-halt-mess-status" style={{ marginTop: 6, fontWeight: 600, color: 'var(--text-strong)' }}>{status}</div>
                  {andereSeite && <div style={{ marginTop: 4, color: '#92400e' }}>Die Punkte liegen auf Seite {v!.lage.seite.toUpperCase()}, gewählt war Seite {h.seite}; gespeichert wird die Seite aus der Lage zur Achse.</div>}
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                    <button type="button" onClick={haltMessungUebernehmen} disabled={!geht}
                            style={{ border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 14, fontWeight: 600,
                                     background: geht ? 'var(--accent)' : 'var(--text-faint)', color: '#fff', cursor: geht ? 'pointer' : 'default' }}>
                      {h.ersetzt ? 'Messung ersetzen' : 'Markierung übernehmen'}
                    </button>
                  </div>
                </Kartenleiste>
              )
            })()}
            {/* Fussgängerstreifen bearbeiten (seit 14.11.2026, Plan AV-Geometrie A5): Enden auf der Karte ziehen, Breite, Teilen, Verbinden,
                zurücksetzen; jede Änderung gilt sofort */}
            {fgsBearb && (() => {
              const b = fgsBearb, idx = sections.findIndex(s => s.id === b.secId)
              const knopf = (aktiv = true): React.CSSProperties => ({ border: '1px solid var(--accent)', background: '#fff', color: aktiv ? 'var(--accent)' : 'var(--text-faint)',
                borderRadius: 8, padding: '3px 9px', fontSize: 12, fontWeight: 600, cursor: aktiv ? 'pointer' : 'default' })
              const vonHand = !!sections[idx]?.fgsHand?.some(h => h.id === b.id)
              return (
                <Kartenleiste ziel={mobil ? leisteZiel : null} titel={`Fussgängerstreifen bearbeiten · ${b.titel}${idx >= 0 ? ` (Abschnitt ${idx + 1})` : ''}`}
                              onSchliessen={() => setFgsBearb(null)} quelle={avQuelle(cfgFuer(sections[idx]).avKanton ?? 'Schweiz')}>
                  <div>Die Enden der Teilstreifen (weisse Punkte) auf dem Luftbild ziehen. Nahe einer orangen Bordkante (AV) sitzt das Ende 0,30 m vor
                    ihr, in der gezogenen Richtung (ein schräger Streifen bleibt schräg); sonst bleibt es, wo es losgelassen wird. Jede Änderung gilt
                    sofort in allen Plänen, im Profil am FGS und im Bericht («{LAGE_VON_HAND}»).</div>
                  {!b.linien.length && <div style={{ marginTop: 6, color: '#92400e' }}>Ohne Bordkanten der amtlichen Vermessung (Bestand ohne Lage der AV): die Enden bleiben, wo sie losgelassen werden.</div>}
                  <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
                    {b.teile.map((t, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 600 }}>Teil {i + 1}: {numDE(teilLaenge(t), 2)} m</span>
                        <button type="button" onClick={() => fgsTeilen(i)} style={knopf()} title="An der Mitte in zwei Teile teilen (Lücke 2,00 m für eine Insel); danach die Enden an die Insel ziehen">teilen</button>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
                    <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>Breite
                      <input key={`${b.id}-${b.breite}`} type="number" min={STREIFEN_BREITE_MIN_M} max={STREIFEN_BREITE_MAX_M} step={0.1} defaultValue={b.breite}
                             aria-label="Breite des Fussgängerstreifens entlang der Fahrbahn [m]" style={{ width: 70 }}
                             onBlur={e => fgsBreite(Number(e.currentTarget.value))} onKeyDown={e => { if (e.key === 'Enter') fgsBreite(Number(e.currentTarget.value)) }} /> m
                    </label>
                    {b.teile.length > 1 && <button type="button" onClick={fgsVerbinden} style={knopf()} title="Alle Teile zu einem Streifen vom ersten Anfang bis zum letzten Ende">Teile verbinden</button>}
                    <button type="button" onClick={fgsZuruecksetzen} disabled={!vonHand} style={knopf(vonHand)}
                            title="Angabe von Hand löschen: der gerechnete Streifen gilt wieder">zurücksetzen</button>
                    <button type="button" onClick={() => setFgsBearb(null)}
                            style={{ border: 'none', borderRadius: 8, padding: '5px 12px', fontSize: 13, fontWeight: 600, background: 'var(--accent)', color: '#fff', cursor: 'pointer' }}>fertig</button>
                  </div>
                  <div style={{ marginTop: 4, color: 'var(--text-muted)' }}>{vonHand ? LAGE_VON_HAND : 'Noch wie gerechnet (am AV-Bord)'}.</div>
                </Kartenleiste>
              )
            })()}
            {/* Breitenmessung: Werkzeugleiste auf der Karte (klickbar, liegt über dem Kartenrand). */}
            {messung && !messung.halt && (
              <Kartenleiste ziel={mobil ? leisteZiel : null} titel={`📏 Element für Element messen · ${messung.titel}`}
                            onSchliessen={() => setMessung(null)} quelle={avQuelle(cfgFuer(sections.find(s=>s.id===(messung?.secId??qsa?.secId))).avKanton??'Schweiz')}>
                <div role="group" aria-label="Messart"
                     style={{ display: 'inline-flex', flexWrap: 'wrap', border: '1px solid var(--border)', borderRadius: 8,
                              overflow: 'hidden', marginBottom: 6 }}>
                  {([['kante', 'Ab Bordsteinkante (AV)'], ['flaeche', 'Ganze Fläche'], ['hand', 'Zwei Punkte']] as const).map(([m, label]) => (
                    <button key={m} type="button" aria-pressed={messung.modus === m}
                            onClick={() => setMessung({ ...messung, modus: m, punkte: [], ergebnis: undefined,
                              fehler: m !== 'hand' && !messung.laden && messung.kanten.length === 0 ? messung.fehler : undefined })}
                            style={{ border: 'none', borderRadius: 0, padding: '5px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                     background: messung.modus === m ? 'var(--accent)' : '#fff',
                                     color: messung.modus === m ? '#fff' : 'var(--text)' }}>
                      {label}
                    </button>
                  ))}
                </div>
                <div>
                  {messung.modus === 'kante'
                    ? 'Weit hineinzoomen und auf die Markierung klicken, an der Stelle, bis zu der die Breite zählt. Gemessen wird rechtwinklig bis zur Bordsteinkante (orange).'
                    : messung.modus === 'flaeche'
                    ? 'In die Fläche klicken (Velostrasse, Weg): gemessen wird rechtwinklig von der nächsten Kante bis zur gegenüberliegenden (orange). Bei der Velostrasse zählt die Parkierung nicht mit.'
                    : 'Weit hineinzoomen und zwei Punkte anklicken, etwa Markierung und Markierung oder Markierung und Bordsteinkante. Nahe einer orangen Kante rastet der Punkt auf ihr ein, der zweite rechtwinklig zum ersten.'}
                </div>
                <div style={{ marginTop: 6, fontWeight: 600, color: messung.fehler ? '#b91c1c' : 'var(--text-strong)' }}>
                  {messung.modus !== 'hand' && messung.laden ? 'Lade Bordsteinkanten …'
                    : messung.fehler ?? (messung.ergebnis ? `Breite: ${numDE(messung.ergebnis.breite, 2)} m`
                      : messung.modus === 'hand' && messung.punkte.length === 1 ? 'Jetzt den zweiten Punkt anklicken.' : 'Noch nicht gemessen.')}
                </div>
                {messung.plan ? (() => {
                  const sec = sections.find(s => s.id === messung.secId)
                  // in den Querschnitt eines Segments (seit 12.11.2026): dessen Elemente von heute
                  const segQ = messung.ziel === 'heute' && messung.segment?.ziel === 'querschnitt' ? segmentHeuteFuer(messung.segment.candId) : null
                  // in die Planung eines Segments von Hand (seit E8): deren Elemente; Ziel umschaltbar, solange es sie gibt
                  const segMit = messung.segment?.ziel === 'querschnitt' || messung.segment?.ziel === 'plan' ? messung.segment : null
                  const segPlan = segMit ? sec?.segmentPlanung?.[segMit.candId]?.aufteilung : undefined
                  const teile = (segQ ? segQ.h.heute.a0.teile
                    : messung.ziel !== 'heute' && messung.segment?.ziel === 'plan' ? segPlan?.teile
                    : messung.ziel === 'heute' ? [] : sec?.aufteilung?.teile) ?? []
                  const zielWahl = (z: 'plan' | 'heute') => setMessung({ ...messung, ziel: z, teilNr: 0,
                    ...(segMit ? { segment: { ...segMit, ziel: z === 'plan' && segPlan ? 'plan' as const : 'querschnitt' as const } } : {}) })
                  return (
                    // Zeilen als Raster «Beschriftung · Auswahl · Knopf» mit minmax(0, 1fr): die Auswahl schrumpft unter ihre
                    // Textbreite («Haltestelle: Wartebereich …» machte die Zeile breiter als die Leiste,
                    // die Knöpfe waren abgeschnitten)
                    <div style={{ marginTop: 8, display: 'grid', gap: 6, minWidth: 0 }}>
                      <div role="group" aria-label="Ziel" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span>Ziel:</span>
                        <span style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                          {/* «Heute» nur je Segment (seit 14.11.2026, Entscheid 6) */}
                          {([['plan', segMit && segPlan ? `Planung (Segment ${segMit.nr ?? ''})` : 'Planung'], ...(segMit ? [['heute', `Heute (Segment ${segMit.nr ?? ''})`]] as const : [])] as const).map(([z, label]) => (
                            <button key={z} type="button" aria-pressed={(messung.ziel ?? 'plan') === z} onClick={() => zielWahl(z)}
                                    style={{ border: 'none', borderRadius: 0, padding: '4px 9px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                             background: (messung.ziel ?? 'plan') === z ? 'var(--accent)' : '#fff', color: (messung.ziel ?? 'plan') === z ? '#fff' : 'var(--text)' }}>
                              {label}
                            </button>
                          ))}
                        </span>
                      </div>
                      {(() => {
                        // Zwei Wege, klar getrennt: entweder ein NEUES Element einfügen (Art und Stelle) oder die
                        // Breite eines BESTEHENDEN Elements ersetzen (welches). Ein Knopf, der sagt, was mit der Messung geschieht.
                        const wie = messung.wie ?? 'neu'
                        const zeile: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'max-content minmax(0, 1fr)', gap: 6, alignItems: 'center', minWidth: 0 }
                        const auswahl: React.CSSProperties = { ...selectStyle, width: '100%', minWidth: 0, padding: '6px 8px', fontSize: 'var(--fs-feld)' }
                        const an = Math.min(messung.an ?? teile.length, teile.length)
                        const stelle = an === 0 ? 'ganz links' : an >= teile.length ? 'ganz rechts' : `hinter ${an} · ${TEIL_LABEL[teile[an - 1].art]}`
                        const nr = Math.min(messung.teilNr ?? 0, Math.max(0, teile.length - 1))
                        const wert = messung.ergebnis ? numDE(aufZentimeter(messung.ergebnis.breite), 2) : null
                        const aktion = !wert ? 'Zuerst messen: zwei Punkte auf dem Luftbild anklicken'
                          : wie === 'fahrbahn' ? `${wert} m als Fahrbahnbreite (Bord bis Bord) ${messung.ziel === 'heute' ? 'von heute' : 'der Planung'} übernehmen`
                          : wie === 'neu' ? `${wert} m als neues Element «${TEIL_LABEL[messung.teilArt ?? 'Trottoir']}» ${stelle} einfügen`
                          : teile.length ? `${wert} m als Breite von Element ${nr + 1} · ${TEIL_LABEL[teile[nr].art]} übernehmen` : 'Kein Element vorhanden'
                        const geht = !!wert && (wie === 'neu' || teile.length > 0)
                        return (<>
                          <div role="group" aria-label="Verwendung der Messung" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span>Messung:</span>
                            <span style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                              {([['neu', 'Neues Element einfügen'], ['teil', 'Breite eines Elements ersetzen'], ['fahrbahn', 'Fahrbahnbreite']] as const).map(([w, label]) => (
                                <button key={w} type="button" aria-pressed={wie === w} onClick={() => setMessung({ ...messung, wie: w })}
                                        style={{ border: 'none', borderRadius: 0, padding: '4px 9px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                                 background: wie === w ? 'var(--accent)' : '#fff', color: wie === w ? '#fff' : 'var(--text)' }}>
                                  {label}
                                </button>
                              ))}
                            </span>
                          </div>
                          {wie === 'fahrbahn' ? (
                            <div style={{ fontSize: 12, color: 'var(--text-muted-strong)' }}>
                              Am besten mit «Ganze Fläche» in die Fahrbahn klicken. Danach die übrigen Elemente messen; das letzte setzt «= Rest» in der Liste.
                            </div>
                          ) : wie === 'neu' ? (<>
                            <div style={zeile}>
                              <span>Art:</span>
                              <select value={messung.teilArt ?? 'Trottoir'} aria-label="Art des neuen Elements" style={auswahl}
                                      onChange={e => setMessung({ ...messung, teilArt: e.target.value as TeilArt })}>
                                <TeilOptionen />
                              </select>
                            </div>
                            {/* Einfügestelle: ganz links (Rand B), hinter einem bestehenden Element, ganz rechts (Rand A, Standard) */}
                            <div style={zeile}>
                              <span>Stelle:</span>
                              <select value={an} aria-label="Einfügestelle des neuen Elements"
                                      title="Wo das neue Element in den Querschnitt kommt (von links nach rechts in Fahrtrichtung der Seite A)"
                                      style={auswahl} onChange={e => setMessung({ ...messung, an: Number(e.target.value) })}>
                                <option value={0}>ganz links (Rand Seite B)</option>
                                {teile.slice(0, -1).map((t, i) => <option key={i} value={i + 1}>hinter {i + 1} · {TEIL_LABEL[t.art]}</option>)}
                                {teile.length > 0 && <option value={teile.length}>ganz rechts (Rand Seite A)</option>}
                              </select>
                            </div>
                          </>) : (
                            <div style={zeile}>
                              <span>Element:</span>
                              <select value={nr} aria-label="Bestehendes Element" style={auswahl} disabled={!teile.length}
                                      onChange={e => setMessung({ ...messung, teilNr: Number(e.target.value) })}>
                                {teile.map((t, i) => <option key={i} value={i}>{i + 1} · {TEIL_LABEL[t.art]}{Number.isFinite(t.breite) ? ` (${numDE(t.breite, 2)} m)` : ''}</option>)}
                              </select>
                            </div>
                          )}
                          <button type="button" onClick={() => messungAlsTeil(wie)} disabled={!geht}
                                  style={{ border: 'none', borderRadius: 8, padding: '8px 12px', fontSize: 14, fontWeight: 600, textAlign: 'left',
                                           background: geht ? 'var(--accent)' : 'var(--text-faint)', color: '#fff', cursor: geht ? 'pointer' : 'default' }}>
                            {aktion}
                          </button>
                        </>)
                      })()}
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <button type="button" onClick={() => setMessung(null)} style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}>Fertig</button>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Nach jedem Übernehmen lässt sich weiter messen; «Fertig» schliesst das Werkzeug.</span>
                      </div>
                    </div>
                  )
                })() : null}
              </Kartenleiste>
            )}
            {/* Querschnitt am Luftbild aufnehmen: Werkzeugleiste auf der Karte */}
            {qsa && (
              <Kartenleiste ziel={mobil ? leisteZiel : null} titel={`📐 Querschnitt am Luftbild · ${qsa.titel}`} breit onSchliessen={() => setQsa(null)}
                            quelle={avQuelle(cfgFuer(sections.find(s=>s.id===(messung?.secId??qsa?.secId))).avKanton??'Schweiz')}>
                <div>
                  Weit hineinzoomen und quer über die Strasse von Rand B nach Rand A klicken (Seite B links, in Fahrtrichtung der Seite A gesehen):
                  an jeder Grenze ein Punkt, etwa Hauswand oder Trottoirrand, Bord, Markierung, Insel, Gleismitte. Die Punkte liegen auf
                  einer Linie quer zur Strasse; nahe einer Kante der amtlichen Vermessung rasten sie dort ein.
                </div>
                {(qsa.laden || qsa.fehler) && (
                  <div style={{ marginTop: 6, fontWeight: 600, color: qsa.fehler ? '#b91c1c' : 'var(--text-strong)' }}>
                    {qsa.fehler ?? 'Lade die amtliche Vermessung …'}
                  </div>
                )}
                {qsa.lagen.length >= 2 && (
                  <div style={{ marginTop: 8, display: 'grid', gap: 4 }}>
                    {qsa.lagen.slice(1).map((t, i) => (
                      <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ minWidth: 76, fontVariantNumeric: 'tabular-nums' }}>{i + 1} · {numDE(t - qsa.lagen[i], 2)} m</span>
                        <select value={qsArt(qsa, i)} aria-label={`Art von Stück ${i + 1}`} style={{ ...selectStyle, flex: '1 1 auto', minWidth: 0 }}
                                onChange={e => setQsa({ ...qsa, arten: qsa.arten.map((a, j) => (j === i ? e.target.value as QsArt : a)) })}>
                          <TeilOptionen />
                          <optgroup label="Mass"><option value={GANZ}>Ganzer Querschnitt (nur die Gesamtbreite)</option></optgroup>
                        </select>
                      </div>
                    ))}
                    {(() => {
                      const r = aufnahmeTeile(qsa.lagen, qsa.lagen.slice(1).map((_, i) => qsArt(qsa, i)))
                      return (
                        <div style={{ fontSize: 12, color: 'var(--text-muted-strong)' }}>
                          {r.gesamt != null
                            ? `Ganzer Querschnitt ${numDE(r.gesamt, 2)} m (gemessen)${r.teile.length ? ` · Elemente ${numDE(r.teile.reduce((m, t) => m + t.breite, 0), 2)} m · Fahrbahn ${numDE(r.fahrbahn, 2)} m` : ' · die Elemente bleiben, der Rest gilt ausserhalb der Fahrbahn'}`
                            : `Ganzer Querschnitt ${numDE(qsa.lagen[qsa.lagen.length - 1] - qsa.lagen[0], 2)} m · Fahrbahn ${numDE(r.fahrbahn, 2)} m`}
                        </div>
                      )
                    })()}
                  </div>
                )}
                {qsa.lagen.length < 2 && !qsa.laden && (
                  <div style={{ marginTop: 6, fontWeight: 600 }}>{qsa.lagen.length ? 'Weiter: die nächste Grenze anklicken.' : 'Noch kein Punkt gesetzt. «Markierungen vorschlagen» setzt Bord und Linien in der Kartenmitte.'}</div>
                )}
                {qsa.mkText && <div style={{ marginTop: 6, fontSize: 12, color: '#92400e' }}>{qsa.mkText}</div>}
                <div role="group" aria-label="Ziel" style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
                  <span>Ziel:</span>
                  <span style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                    {([['heute', 'Heute (Ausgangslage)'], ['plan', 'Planung'], ['beides', 'Beides']] as const).map(([z, label]) => (
                      <button key={z} type="button" aria-pressed={qsa.ziel === z} onClick={() => setQsa({ ...qsa, ziel: z })}
                              style={{ border: 'none', borderRadius: 0, padding: '4px 9px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                       background: qsa.ziel === z ? 'var(--accent)' : '#fff', color: qsa.ziel === z ? '#fff' : 'var(--text)' }}>
                        {label}
                      </button>
                    ))}
                  </span>
                </div>
                {/* Heute je Segment (seit 12.11.2026, Etappe E5): für welches Segment «als heute» gilt; seit 14.11.2026 wählbar (vorbelegt aus
                    dem Reiter «Bestand» bzw. dem ersten Punkt), «für den ganzen Abschnitt» entfällt (Entscheid 6) */}
                {qsa.ziel !== 'plan' && (() => {
                  const ids = sections.find(x => x.id === qsa.secId)?.candIds ?? []
                  if (!ids.length) return null
                  return (
                    <label style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
                      <span>Heute für:</span>
                      <select value={qsa.candId ?? ''} aria-label="Querschnitt von heute für Segment" style={{ ...selectStyle, flex: '0 1 200px', minWidth: 0 }}
                              onChange={e => setQsa({ ...qsa, candId: e.target.value === '' ? undefined : Number(e.target.value) })}>
                        {qsa.candId == null && <option value="">aus dem ersten Punkt</option>}
                        {ids.map(id => <option key={id} value={id}>Segment {segmentNummern.get(id) ?? id}</option>)}
                      </select>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Die übrigen Segmente bleiben.</span>
                    </label>
                  )
                })()}
                <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                  <button type="button" disabled={qsa.lagen.length < 2} onClick={() => qsUebernehmen(qsa.ziel)}
                          style={{ border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 14, fontWeight: 600,
                                   background: qsa.lagen.length >= 2 ? 'var(--accent)' : 'var(--text-faint)', color: '#fff',
                                   cursor: qsa.lagen.length >= 2 ? 'pointer' : 'default' }}>
                    Übernehmen
                  </button>
                  <button type="button" onClick={qsZurueck} disabled={!qsa.klicks.length} style={kleinKnopfStyle}>Letzten Punkt entfernen</button>
                  <button type="button" onClick={() => void qsMarkierungen()} disabled={qsa.laden || !!qsa.mkLaden || !qsa.flaechen.length}
                          title="Bordkanten aus der AV und die Linien der Markierung im Luftbild als Punkte setzen (am ersten Punkt, sonst in der Kartenmitte)"
                          style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}>
                    {qsa.mkLaden ? 'Suche Markierungen …' : 'Markierungen vorschlagen'}
                  </button>
                </div>
              </Kartenleiste>
            )}
            {/* Teil-Modus: Hinweis direkt auf der Karte (im Breitbild steht die Anleitung im Panel
                rechts, weit weg von der Stelle, an der man tippen soll). Klick-transparent. */}
            {teilModus && (
              <div style={{ position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)',
                            zIndex: 500, pointerEvents: 'none', maxWidth: 'calc(100% - 120px)',
                            background: 'rgba(15,23,42,0.88)', color: '#fff', borderRadius: 10,
                            padding: '7px 14px', fontSize: 14, fontWeight: 600, textAlign: 'center',
                            boxShadow: '0 4px 14px rgba(0,0,0,0.25)' }}>
                ✂ Linie dort antippen, wo geteilt werden soll · Esc bricht ab
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
            <button onClick={ladeAusschnitt} disabled={osmBusy}
                    style={{ border: '1px solid var(--border)', background: '#fff', color: 'var(--text)',
                             borderRadius: 8, padding: '8px 12px', fontSize: 14, cursor: osmBusy ? 'default' : 'pointer' }}>
              Segmente im Kartenausschnitt laden
            </button>
            <button onClick={uebernehmen} disabled={selCount === 0 || osmBusy || auswahlUebernommen}
                    title={osmBusy ? 'Die Anreicherung läuft noch — danach übernehmen.' : uebernehmenTitel}
                    style={{ border: auswahlUebernommen ? '1px solid var(--accent)' : 'none',
                             background: auswahlUebernommen ? '#fff' : selCount && !osmBusy ? 'var(--accent)' : 'var(--text-faint)',
                             color: auswahlUebernommen ? 'var(--accent)' : '#fff',
                             borderRadius: 8, padding: '8px 14px', fontSize: 14, fontWeight: 600,
                             cursor: selCount && !osmBusy && !auswahlUebernommen ? 'pointer' : 'default' }}>
              {uebernehmenText}
            </button>
            {cands.length > 0 && (
              <button onClick={() => {
                        if (teilModus) { setTeilModus(false); setMsg('Teilen abgebrochen.', 'info'); return }
                        setTeilModus(true)
                        setMsg('Teilen: auf die Linie tippen, wo sie geteilt werden soll (Esc bricht ab).', 'info')
                      }}
                      disabled={osmBusy || messAktiv}
                      aria-pressed={teilModus}
                      title="Ein Segment an der angeklickten Stelle in zwei Teile schneiden"
                      style={{ border: teilModus ? '1px solid var(--accent)' : '1px solid var(--border)',
                               background: teilModus ? 'var(--accent)' : '#fff',
                               color: teilModus ? '#fff' : 'var(--text)',
                               borderRadius: 8, padding: '8px 12px', fontSize: 14,
                               cursor: osmBusy ? 'default' : 'pointer' }}>
                {teilModus ? 'Teilen abbrechen' : '✂ Segment teilen'}
              </button>
            )}
            {(cands.length > 0 || hatEingaben(sections)) && (
              <button title="Entfernt die Strecke und alle Eingaben, auch die im Browser gemerkten" onClick={() => { undoMerken('Karte leeren rückgängig'); quellenNeu(); avAusschnittLeeren(); setCands([]); setStops([]); setEbenen({}); setKartenHinweise([]); setSections([defaultSection()]); setStreet(''); setPlanAv(null); gesichertRef.current = null; fallVergessen(); datenlaufUebernehmen(datenGeneration(), () => {}); setMsg(''); setTeilModus(false); setMessung(null) }}
                      style={{ border: '1px solid var(--border)', background: '#fff', color: 'var(--text-muted)',
                               borderRadius: 8, padding: '8px 12px', fontSize: 14, cursor: 'pointer' }}>
                Karte leeren
              </button>
            )}
            {undoLabel && (
              <button onClick={undoAusfuehren}
                      style={{ border: '1px dashed var(--border)', background: '#fff', color: 'var(--accent)',
                               borderRadius: 8, padding: '8px 12px', fontSize: 14, cursor: 'pointer' }}>
                ↩ {undoLabel}
              </button>
            )}
          </div>
          {/* «Segmente prüfen» nur in der Ansicht «Planen» (seit 13.11.2026; Nutzer: in Bewerten verwirrt die Tabelle, weil ihre Werte vor
              dem Übernehmen in den Abschnitten noch fehlen); in Bewerten steht je Abschnitt die Klappe «Segmente (n)». Der Knopf unter
              der Tabelle übernimmt mit den korrigierten Werten, derselbe Schritt wie «… in Strecke übernehmen» in der Werkzeugleiste */}
          {segmentVorschau && !osmBusy && planenAn && (
            <SegmentTabelle zeilen={segmentVorschau.zeilen} abschnitte={segmentVorschau.abschnitte} city={city}
                            onHand={segmentHandSetzen} onHover={setHoverCand} aufgeklappt={!auswahlUebernommen} av={segmentAv}
                            umfang="alle"
                            lsa={segmentLsa} nummern={segmentNummern}
                            onMessen={datenCfg.avKanton ? segmentMessen : undefined} grenzen={segmentGrenzen}
                            uebernehmen={auswahlUebernommen ? undefined : { text: `Mit diesen Werten in Strecke übernehmen (${segmente(selCount)})`, title: uebernehmenTitel, onClick: uebernehmen }} />
          )}
          {/* Teil-Modus: eigene Anleitung. Die drei Schritte zum Aufbau der Strecke standen bis
              16.10.2026 immer hier; sie stehen in «So funktioniert's». */}
          {teilModus && (
            <div className="vrc-anleitung" style={{ marginTop: 8 }}>
              <strong>Segment teilen:</strong> Auf die Linie tippen, genau an der Stelle, an der das Segment
              geteilt werden soll. Danach ist der Teil-Modus wieder aus; für einen weiteren Schnitt erneut
              «✂ Segment teilen» wählen. Esc oder «Teilen abbrechen» bricht ab, «Teilen rückgängig» nimmt
              einen Schnitt zurück.
            </div>
          )}
        </div>
      </div>

      {/* Bericht der Planung (Druckansicht, Portal im body) */}
      {(() => {
        const i = sections.findIndex(x => x.id === berichtSec)
        const s = sections[i]
        if (!s?.aufteilung) return null
        const rA = s.peilungA != null ? himmelsrichtung(s.peilungA) : null
        const rB = s.peilungA != null ? himmelsrichtung(s.peilungA + 180) : null
        const mitAv = planAv?.secId === s.id
        const quellen = [
          `Abschnittsdaten (DTV, Tempo, Routentyp u. a.): ${cfgFuer(s).attribution}`,
          ...(mitAv && datenCfg.avKanton ? [`Bodenbedeckung und Trottoirs: ${avQuelle(cfgFuer(s).avKanton ?? 'Schweiz')}`] : []),
          ...(mitAv && planAv!.park.length && cfgFuer(s).parkierung ? [`Parkfelder: ${PARK_QUELLE[cfgFuer(s).parkierung!]}`] : []),
          ...(s.aufteilung.fussnetzQuelle === 'geoportal' ? [`Fussverkehrsnetz: ${s.datenOrt?.stadt === 'basel' ? FUSSNETZ_BASEL : FUSSNETZ_GEOPORTAL}`] : []),
        ]
        // Planung je Segment (Etappe E7): Querschnitt von heute je Segment (segmenteHeute, ausserhalb des Reiters «Planen» hier
        // gerechnet), darauf dieselbe Rechnung wie der Kasten «Planung je Segment» (segmentBerichtDaten); Pläne aus dem Bestand
        const ids = s.candIds ?? []
        const zs = (segmentVorschau?.zeilen ?? []).filter(z => ids.includes(z.c.id)).sort((x, y) => ids.indexOf(x.c.id) - ids.indexOf(y.c.id))
        const sh = segmenteHeute.get(s.id) ?? segmenteHeuteVon(s)
        const bd = bestandDaten.get(s.id)
        const bestand = bd && !bd.fehler && bd.schluessel === abKey(s) ? bd : undefined
        const planHeute = bestand ? planDatenVon(s, bestand, zs, segmentAv, segmentNummern, city) : undefined
        const planPlanung = bestand ? planDatenVon(s, bestand, zs, segmentAv, segmentNummern, city, 'planung') : undefined
        const planAenderung = bestand ? planDatenVon(s, bestand, zs, segmentAv, segmentNummern, city, 'aenderung') : undefined   // seit 13.11.2026, Plan «Drei Pläne», P5
        const segmente = segmentBerichtDaten(s, sh, city, cityCfg.breiten, segmentNummern, planHeute?.segmente)
        return <Bericht section={{ ...s, aufteilung: s.aufteilung }} nr={i + 1} heute={ergebnisse[i]} city={city} breiten={cityCfg.breiten}
                        segmente={segmente} plan={planHeute} planPlanung={planPlanung} planAenderung={planAenderung} planLaedt={!!ids.length && !bestand && !bd?.fehler}
                        massstab={massstab} massstabPlan={massstabPlan} luftbildQuelle={s.datenOrt?.stadt === 'bern' ? 'bern2026' : 'swissimage'}
                        stadtName={cityCfg.label} rA={rA} rB={rB} achsen={avAchsen(s, true)}
                        routenLabel={Object.fromEntries((cityCfg.routenOptions ?? []).map(o => [o.value, o.label]))}
                        av={mitAv ? planAv!.flaechen : []} park={mitAv ? planAv!.park : []} quellen={quellen} avKanton={datenCfg.avKanton ? cfgFuer(s).avKanton ?? 'Schweiz' : undefined}
                        schliessen={berichtSchliessen} />
      })()}

      {/* Bericht «Bestandesaufnahme» (BestandBericht.tsx) */}
      {bestandBericht && (() => {
        const i = sections.findIndex(x => x.id === bestandBericht.secId), s = sections[i]
        const b = s ? bestandDaten.get(s.id) : undefined
        if (!s || !b || b.fehler) return null
        const zeilen = (segmentVorschau?.zeilen ?? []).filter(z => s.candIds?.includes(z.c.id))
        const quellen = [`Abschnittsdaten: ${cfgFuer(s).attribution}`, ...(datenCfg.avKanton ? [`Bodenbedeckung: ${avQuelle(cfgFuer(s).avKanton ?? 'Schweiz')}`] : []),
          ...(cfgFuer(s).parkierung ? [`Parkfelder: ${PARK_QUELLE[cfgFuer(s).parkierung!] ?? ''}`] : []), 'Fussgängerstreifen, Knoten, Lichtsignale, Haltestellen: OpenStreetMap (ODbL)']
        // seit 13.11.2026 (Plan «Drei Pläne», P5): die Plandaten im gewünschten Modus (Bestand, Planung oder Änderungen), ein Plan je Blatt
        const modus = bestandBericht.modus ?? 'bestand'
        return <BestandBericht daten={planDatenVon(s, b, zeilen, segmentAv, segmentNummern, city, modus)} modus={modus} zeilen={zeilen} lsa={segmentLsa} nr={i + 1}
                               titel={s.label ?? `Abschnitt ${i + 1}`} stadtName={cityCfg.label} massstab={modus === 'bestand' ? massstab : massstabPlan}
                               luftbildQuelle={s.datenOrt?.stadt === 'bern' ? 'bern2026' : 'swissimage'} luftbildAn={bestandBericht.luftbild}
                               quellen={quellen} schliessen={bestandBerichtSchliessen} />
      })()}
      {/* Abschnitte: Überschrift mit dem Knopf für alle Fahrbahnbreiten (seit 22.10.2026; vorher je Abschnitt) */}
      {/* über der Abschnittsliste, damit die Links zu den anderen Rechnern gefunden werden */}
      <AndereRechner abschnitte={markers.map(m => ({ nr: m.num, ort: { lat: m.lat, lon: m.lon } }))} />
      {(() => {
        const ohne = datenCfg.avKanton ? sections.filter(s => s.candIds?.length && !Number.isFinite(s.fahrbahnbreite)) : []
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '26px 0 12px' }}>
            <h2 style={{ fontSize: 15, margin: 0 }}>Abschnitte</h2>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Klick auf die Kopfzeile oder die Nummer auf der Karte öffnet einen Abschnitt.</span>
            <span style={{ flex: 1 }} />
            {ohne.length > 0 && (
              <button type="button" disabled={fbLaden != null} onClick={() => void fahrbahnbreitenAlle(ohne.map(s => s.id))}
                      title="Fahrbahnbreite von Bordstein zu Bordstein aus der amtlichen Vermessung, für alle Abschnitte, die noch keine haben. Die Breite zählt für die Planung, nicht für die Abschnittsbildung."
                      style={{ ...kleinKnopfStyle, borderColor: 'var(--accent)', color: 'var(--accent)' }}>
                {fbLaden != null ? 'Ermittle …' : `Fahrbahnbreiten aus AV holen (${ohne.length === 1 ? '1 Abschnitt' : `${ohne.length} Abschnitte`} ohne Breite)`}
              </button>
            )}
          </div>
        )
      })()}
      {sections.map((s, i) => (
        <div key={s.id} id={'sec-' + i} style={{ scrollMarginTop: 64 }}>
          <AttribContext.Provider value={cfgFuer(s).attribution}><AvContext.Provider value={avQuelle(cfgFuer(s).avKanton ?? 'Schweiz')}><SectionCard
            kartenAktionen={s.candIds?.length ? undefined : (
              // Abschnitt ohne Karte: nach dem Antippen eines Segments war nicht klar, dass es noch
              // übernommen werden muss — die Knöpfe stehen deshalb auch hier, nicht nur unter der Karte
              <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8, color: 'var(--text)' }}>
                <span>{selCount ? `${segmente(selCount)} auf der Karte gewählt${osmBusy ? ' (lädt noch)' : ''}.` : 'Noch kein Segment gewählt.'}</span>
                <button type="button" onClick={uebernehmen} disabled={selCount === 0 || osmBusy}
                        style={{ border: 'none', background: selCount && !osmBusy ? 'var(--accent)' : 'var(--text-faint)', color: '#fff',
                                 borderRadius: 8, padding: '6px 12px', fontSize: 14, fontWeight: 600, cursor: selCount && !osmBusy ? 'pointer' : 'default' }}>
                  {uebernehmenText}
                </button>
                {cands.length > 0 && (
                  <button type="button" disabled={osmBusy || messAktiv} aria-pressed={teilModus}
                          onClick={() => {
                            if (teilModus) { setTeilModus(false); setMsg('Teilen abgebrochen.', 'info'); return }
                            setTeilModus(true); setMsg('Teilen: auf die Linie tippen, wo sie geteilt werden soll (Esc bricht ab).', 'info')
                          }}
                          style={{ ...kleinKnopfStyle, ...(teilModus ? { background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' } : {}) }}>
                    {teilModus ? 'Teilen abbrechen' : '✂ Segment teilen'}
                  </button>
                )}
                {selCount > 0 && <span style={{ color: 'var(--text-muted)' }}>Weitere Segmente antippen, dann übernehmen.</span>}
              </span>
            )}
            index={i} section={s} ergebnis={ergebnisse[i]}
            isWorst={i === worstIdx && sections.length > 1}
            onChange={patch => updateMitAv(s.id, patch)}
            onTauschen={() => tauschen(s.id)}
            onLuftbild={welche => luftbildAnnehmen(s.id, welche)}
            onMessen={datenCfg.avKanton ? ((seite, plan, teil) => (plan ? messungStarten(s.id, seite, teil) : breiteMessen(s.id, seite))) : undefined}
            onFahrbahnbreite={datenCfg.avKanton && s.candIds?.length ? (ziel => void fahrbahnbreiteErmitteln(s.id, ziel)) : undefined}
            fbLaden={fbLaden === s.id}
            onBericht={() => setBerichtSec(s.id)}
            zu={zuSec.has(s.id)} onKlappen={() => klappen(s.id)}
            ansicht={planenAn ? 'planen' : 'bewerten'}
            tab={!planenAn ? 'bewerten' : bestandTab.has(s.id) ? 'bestand' : planTab.has(s.id) ? 'planen' : 'bewerten'} onTab={t => tabSetzen(s.id, t)}
            bestand={(b => (b && b.schluessel === abKey(s) ? b : undefined))(bestandDaten.get(s.id))} onBestandLaden={() => void bestandLaden(s.id)}
            onBestandBericht={(luftbild, modus) => setBestandBericht({ secId: s.id, luftbild, modus })}
            massstab={massstab} onMassstab={setMassstab} massstabPlan={massstabPlan} onMassstabPlan={setMassstabPlan}
            av={datenCfg.avKanton && s.candIds?.length ? {
              gezeigt: planAv?.secId === s.id, laden: planAvLaden === s.id, park: planAv?.secId === s.id && planAv.park.length > 0,
              zeigen: () => void planAvZeigen(s.id), ausblenden: () => setPlanAv(p => (p?.secId === s.id ? null : p)), markierungLaden: mkLaden === s.id,
            } : undefined}
            onRemove={() => remove(s.id)}
            canRemove={sections.length > 1}
            onHover={h => setHoverSec(h ? s.id : null)}
            onHoverSegment={setHoverCand} trenngrund={trenngruende[i]}
            segmentZeilen={segmentVorschau?.zeilen.filter(z => s.candIds?.includes(z.c.id))} alleAbschnitte={sections} onSegmentHand={segmentHandSetzen} segmentAv={segmentAv}
            segmentLsa={segmentLsa} segmentNummern={segmentNummern}
            onSegmentMessen={datenCfg.avKanton ? segmentMessen : undefined} segmentGrenzen={segmentGrenzen}
            breitenQuelle={ist => breitenQuelleFuer(ist, s.routentyp)}
            city={city}
            ort={markers.find(m => m.num === i + 1)}
            laengeM={(s.candIds ?? []).reduce((m, id) => m + (cands.find(c => c.id === id)?.len ?? 0), 0) || undefined}
            onQuerschnitt={datenCfg.avKanton && s.candIds?.length ? () => void qsStarten(s.id) : undefined}
            segmenteHeute={segmenteHeute.get(s.id)} onSegmentHeute={segmentHeuteSetzen} onSegmentFahrbahn={segmentFahrbahnSetzen}
            onSegmentQuerschnittVerwerfen={candId => segmentQuerschnittSetzen(candId, undefined)}
            onSegmentTeileMessen={datenCfg.avKanton ? segmentTeileMessen : undefined}
            onQuerschnittSegment={datenCfg.avKanton && s.candIds?.length ? candId => void qsStarten(s.id, candId) : undefined}
            onHaltMessen={s.candIds?.length ? opts => haltMessungStarten(s.id, opts) : undefined} onHaltLoeschen={id => haltMessungLoeschen(s.id, id)}
            onFgs={k => fgsBearbeiten(s.id, k)}
            planStart={() => planStartVon(s)}
            onUndoMerken={undoMerken}
          /></AvContext.Provider></AttribContext.Provider>
        </div>
      ))}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button onClick={add}
                style={{ border: '1px dashed var(--text-faint)', background: '#fff', color: 'var(--accent)',
                         borderRadius: 10, padding: '10px 16px', fontSize: 14, fontWeight: 600,
                         cursor: 'pointer', flex: 1, minWidth: 200 }}>
          + Abschnitt hinzufügen
        </button>
        <button onClick={() => downloadCsv(buildCsv(sections, ergebnisse, streckeNote, city, cityCfg.label, undefined, datenCfg.obsStand))}
                title="Alle Abschnitte mit Werten, Herkunft und Note als CSV (Excel) herunterladen"
                style={{ border: '1px solid var(--accent)', background: '#fff', color: 'var(--accent)',
                         borderRadius: 10, padding: '10px 16px', fontSize: 14, fontWeight: 600,
                         cursor: 'pointer', flex: 1, minWidth: 200 }}>
          ↓ Als CSV exportieren
        </button>
      </div>

      <input ref={fallInput} type="file" accept=".json,application/json" hidden onChange={e=>void fallLaden(e.target.files?.[0])}/>
      <KartenHinweise hinweise={kartenHinweise} />
      <Datenstaende>
        <p className="klein">{FALL_LADEN_HINWEIS}</p>
        <button type="button" className="vrc-haupt-bericht" onClick={()=>void quellenAktualisieren()} disabled={osmBusy}>Verwendete Quellen aktualisieren</button>
      </Datenstaende>
      {/* Legende der Führungsformen: Kachel wie in fgsCheck und SichtweitenCheck, an zweiter Stelle der unteren Liste */}
      <details className="vrc-klappe vrc-kachel">
        <summary>Legende</summary>
        <div style={{ fontSize: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 4 }}>
            {Object.entries(ISTCOLOR).map(([k, col]) => (
              <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--text-muted-strong)' }}>
                <span style={{ width: 16, height: 4, background: col, borderRadius: 2 }} />{formAnzeige(k)}
              </span>
            ))}
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--text-muted-strong)' }}>
              <span style={{ width: 16, height: 4, borderRadius: 2, background: '#1e293b',
                             backgroundImage: 'repeating-linear-gradient(90deg, #fff 0 4px, transparent 4px 8px)', backgroundClip: 'content-box',
                             padding: 1 }} />nicht gewählt
            </span>
          </div>
          <div style={{ marginTop: 4, color: 'var(--text-muted)' }}>
            Übernommene Abschnitte in der Führungsform des Rechners (auch von Hand geändert), sonst wie in OpenStreetMap;
            ist Seite B anders, liegt sie gestrichelt darüber.
          </div>
        </div>
      </details>
      {/* Grundlagen und Quellen je Stadt (seit 23.10.2026, nach dem Muster von fgsCheck; quellen.ts): Vorgaben, Normen,
          Daten mit Link. Die Berner Entscheidungstabellen (Soll-Führungsform, Soll-Haltestellenlösung) standen bis dahin
          hier für alle Städte; sie sind weg, die Soll-Tabellen stehen in den verlinkten Werken. */}
      <QuellenTeil city={city} datenOrte={sections.some(s=>s.datenOrt)?sections.flatMap(s=>s.datenOrt?[s.datenOrt]:[]):gebiet==='schweiz'?[]:[gebiet]} />

      {/* Referenz: Herleitung der Note — eingeklappt, um Scroll zu sparen.
          id «referenz»: die Herleitung im Ergebnis (zurHerleitung) klappt den Teil auf und springt zu «herleitung-note». */}
      <details id="referenz" className="vrc-klappe vrc-kachel">
        <summary>Referenz: Herleitung der Note</summary>
        <div style={{ marginTop: 12 }}>
      <HerleitungNote />
        </div>
      </details>
      <details className="vrc-klappe vrc-kachel">
        <summary>Datenschutz</summary>
        <p className="klein"><DatenabrufHinweis /></p>
        <p className="klein">Eingaben merkt sich dieser Browser (lokaler Speicher); «Karte leeren» löscht sie. An keinen Dienst geht etwas davon.</p>
        <p className="klein">Die Links unter «In anderen Rechnern prüfen» öffnen einen anderen Rechner; dabei geht nur die Lage mit, keine Eingaben. Die Angaben
          stehen hinter dem # der Adresse und gehen nicht an den Webserver.</p>
        <p className="klein">Die Links «Street View ↗» öffnen Google Maps erst auf Klick; dabei gehen die Koordinaten an Google. Seitenaufrufe zählt
          GoatCounter ohne Cookies und ohne Speicherung der IP-Adresse; GitHub Pages protokolliert Zugriffe wie jeder Webserver.</p>
      </details>

      {/* Fusszeile: Lizenz + Quellcode */}
      <footer className="fuss klein">
        VeloroutenCheck v{__APP_VERSION__} · Code unter <a href="https://opensource.org/license/mit" target="_blank" rel="noopener noreferrer">MIT</a>, eigene Inhalte unter{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>{' '}
        (eingebundene Daten behalten ihre eigenen Lizenzen) ·{' '}
        <a href="https://github.com/pnfzygrzgf-svg/VeloroutenCheck" target="_blank" rel="noopener noreferrer">Quellcode auf GitHub</a> · Vibecoding. Don't trust, verify!
        {' '}· <a href="https://ko-fi.com/pnfzygrzgfsvg" target="_blank" rel="noopener noreferrer">Unterstützen ↗</a>
      </footer>
      </div>
      </div>
      )}
    </div>
    </AvContext.Provider>
    </AttribContext.Provider>
  )
}

