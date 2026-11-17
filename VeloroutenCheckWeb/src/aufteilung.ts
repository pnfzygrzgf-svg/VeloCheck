// ── Aufteilung planen: Querschnitt von Hand, geprüft gegen die Vorgaben (Bern; seit 17.10.2026 auch Zürich, Basel, Luzern) ──
//
// Die App schlägt keine Massnahmen vor (anders als der lokale
// Berner Rechner mit seinem Zielbild). Der Nutzer stellt den Querschnitt aus Teilen zusammen;
// die App rechnet die Summe gegen das verfügbare Mass, prüft jedes Teil gegen die Vorgabe der
// Stadt und zeigt, welche Note der Abschnitt mit dieser Aufteilung erhielte — mit derselben
// Bewertung wie heute (bewertung.ts), nur mit Führungsform und Breite aus der Aufteilung.
//
// Reihenfolge der Teile: von links nach rechts, in Fahrtrichtung der Seite A gesehen. Links ist
// der Rand der Seite B (Gegenrichtung), rechts der Rand der Seite A (Rechtsverkehr). Trottoirs
// liegen ausserhalb der Fahrbahn (Bordstein–Bordstein) und zählen nicht zur Summe.
//
// Richtwerte Bern aus dem Masterplan Veloinfrastruktur (Standards, Oktober 2025): Fahrspur 3,00
// (Fahrbahn 6,00 zweispurig), Fahrspur mit Tram 3,25, Parkierung 1,90, Sicherheitsstreifen zur
// Parkierung 0,80 (mindestens 0,50), Trennstreifen zum Radweg 0,15; Velostreifen und Radweg nach
// den Soll-Breiten der Bewertung (fuehrungsform.ts, je Routentyp). Für das Trottoir macht der
// Masterplan keine Vorgabe.
//
// Kernfahrbahn (Masterplan, Querschnitt Q 5): Fahrbahn ohne Mittellinie, der Kern trägt beide
// Richtungen, die Velostreifen liegen an den Rändern. Kern 4,50–5,50 m; nur mit Velostreifen auf
// beiden Seiten, nicht auf der Einbahn, bis Tempo 50 und DTV unter 10 000 (optimal unter 5 000).
// Mit Tramgleis nur ein Hinweis: Im Kern von 4,50 m bleibt zwischen Schiene und Velostreifen wenig
// Platz. Die Note ändert die Kernfahrbahn nicht: Bewertet wird der Velostreifen.
//
// Zürich, Basel, Luzern: Vorgaben aus den Standards der
// Stadt (STADT_VORGABE, mit Seitenangaben); was eine Stadt nicht regelt, gilt der Berner Wert mit
// der Quelle «Ersatz Bern: …». Die Fahrbahn ohne Mittellinie wird nur dort geprüft, wo die Stadt ein
// Mass nennt (nicht in Bern). Trottoirs: Zürich nach der Bedeutung des Stadtraums (Leitfaden
// Fussverkehr, von Hand gewählt), Basel nach dem Fusswegnetz (Teilrichtplan, vorbelegt), Luzern
// nach Tempo und Velostreifen (kantonale Standards).

import {
  haltestellenTypen, haltestellenVeloBreite, maxBreite, sollBreite, type BreitenSoll, type Haltestellentyp, type IstFuehrungsform, type ParkenRechts, type Routentyp,
  type Stadt,
} from './fuehrungsform'
import { bewerteAbschnitt, type AbschnittErgebnis } from './bewertung'
import { gegenVon, seiteA, seiteB, seitenGleich, type Quelle, type Section, type Seite } from './strecke'
import { numDE } from './csv'
import { parkMassText } from './parkAmBord'
import { PARK_SCHWELLE } from './parkierung'
import { HS_UMFAHRUNG_MAX_M, PARK_TIEFE_ANNAHME, PARK_WINKEL_TIEFE, type ParkWinkel } from './breitenmessung'
import { umweltspurSteigungText, type Steigung } from './steigung'
import { vergleich } from './intl'

export type TeilArt = 'Trottoir' | 'Haltestelle' | 'Gruen' | 'Parkierung' | 'Veloabstellplatz' | 'Parklet' | 'Sicherheitsstreifen' | 'Velostreifen'
  | 'Pfosten' | 'Radweg' | 'Trennstreifen' | 'Fahrspur' | 'Gemeinsam' | 'Kernfahrbahn' | 'Velostrasse' | 'Tram' | 'Mittelinsel'
  | 'FussRadweg' | 'Zweirichtungsradweg' | 'RadwegAbgesetzt' | 'FusswegVelo' | 'HaltAbstand' | 'HaltEinstieg' | 'Umweltspur'
// Bild: was auf dem Teil steht (Skizze; bei der Fahrspur auch die Vorgabe). Markierung: Draufsicht
// auf dem Teil (nur Skizze). Fehlt eines, gilt das erste der Liste in BILDER bzw. 'keine'.
export type Bild = 'fuss' | 'sitzbank' | 'baum' | 'strauch' | 'blumen' | 'auto' | 'lastwagen' | 'bus' | 'wartehalle' | 'ohneWartehalle'
// Pfeil auf dem Teil, auch kombiniert (seit 20.10.2026, Beispiel Kirchenfeldstrasse: OSM turn:lanes «left|through;right»)
export type Markierung = 'keine' | 'geradeaus' | 'links' | 'rechts' | 'links-geradeaus' | 'geradeaus-rechts' | 'links-rechts' | 'alle'
export type Pfeil = 'links' | 'geradeaus' | 'rechts'
export const PFEILE: Pfeil[] = ['links', 'geradeaus', 'rechts']
// Die Richtungen einer Markierung und zurück
export function pfeileVon(m: Markierung | undefined): Pfeil[] {
  if (!m || m === 'keine') return []
  if (m === 'alle') return [...PFEILE]
  return PFEILE.filter(p => m.split('-').includes(p))
}
export function markierungAus(ps: Iterable<Pfeil>): Markierung {
  const s = new Set(ps), l = s.has('links'), g = s.has('geradeaus'), r = s.has('rechts')
  return l && g && r ? 'alle' : l && g ? 'links-geradeaus' : g && r ? 'geradeaus-rechts' : l && r ? 'links-rechts'
    : l ? 'links' : g ? 'geradeaus' : r ? 'rechts' : 'keine'
}
// Fahrtrichtung eines Teils (nur Skizze: Fahrzeug von vorne oder hinten, Richtung der Pfeile).
// A = in Richtung der Seite A (vom Betrachter weg), B = entgegen, beide = Gegenverkehr im selben Teil.
export type Richtung = 'A' | 'B' | 'beide'
// Trottoir-Vorgabe nach Netz bzw. Bedeutung, je Stadt:
//   Bern    Masterplan Fussverkehr, Netz aus dem Richtplan Fussverkehr
//   Zürich  Leitfaden «Standards Fussverkehr», Teil 1 Trottoirbreiten (Tiefbauamt, 01.12.2020), S. 13:
//           lichte Breite nach der Bedeutung im Bedeutungsplan öffentliche Stadträume 2019, ohne
//           Umfeldzuschläge (z. B. +0,50 neben Tempo 50 ohne Radstreifen, +1,50 bei ÖV-Haltestellen)
//   Basel   Standards Fuss- und Veloverkehrsinfrastruktur (27.09.2024), Tab. 1: Standard (reduziert)
//   Luzern  kein Netz, sondern nach Tempo und Velostreifen (pruefeTeil)
export type FussNetz = 'basis_pi' | 'basis' | 'fein_pi' | 'fein'
  | 'zh_land' | 'zh_stadt' | 'zh_quartier' | 'zh_nachbar' | 'bs_kanton' | 'bs_stadt' | 'bs_uebrige'
export const FUSSNETZ: Record<FussNetz, { label: string; wert: number; min: number; stadt: Stadt }> = {
  basis_pi: { label: 'Basisnetz, publikumsintensiv', wert: 3.5, min: 3.5, stadt: 'bern' },
  basis: { label: 'Basisnetz', wert: 2.5, min: 2.5, stadt: 'bern' },
  fein_pi: { label: 'Feinverteilernetz, publikumsintensiv', wert: 2.5, min: 2.5, stadt: 'bern' },
  fein: { label: 'Feinverteilernetz', wert: 2.0, min: 2.0, stadt: 'bern' },
  zh_land: { label: 'international/landesweit', wert: 3.0, min: 3.0, stadt: 'zurich' },
  zh_stadt: { label: 'regional/stadtweit', wert: 2.4, min: 2.4, stadt: 'zurich' },
  zh_quartier: { label: 'quartierweit', wert: 2.4, min: 2.4, stadt: 'zurich' },
  zh_nachbar: { label: 'nachbarschaftlich', wert: 2.0, min: 2.0, stadt: 'zurich' },
  bs_kanton: { label: 'kantonales Netz', wert: 2.4, min: 2.0, stadt: 'basel' },
  bs_stadt: { label: 'Stadtnetz', wert: 2.2, min: 2.0, stadt: 'basel' },
  bs_uebrige: { label: 'übrige', wert: 2.0, min: 1.8, stadt: 'basel' },
}
export const FUSSNETZ_QUELLE = 'Masterplan Fussverkehr Stadt Bern'
export const FUSS_QUELLE: Record<Stadt, string> = {
  bern: FUSSNETZ_QUELLE,
  zurich: 'Leitfaden Standards Fussverkehr Stadt Zürich, lichte Breite ohne Umfeldzuschlag',
  basel: 'Standards Fuss- und Veloverkehrsinfrastruktur Basel-Stadt, Tab. 1',
  luzern: 'Standards Fuss- und Veloverkehr Kanton Luzern; Stadt Luzern mindestens 2,00 m',
}
export const fussnetzOptionen = (stadt: Stadt): FussNetz[] => (Object.keys(FUSSNETZ) as FussNetz[]).filter(k => FUSSNETZ[k].stadt === stadt)
// breite NaN = leer; angenommen: Breite heute unbekannt, Vorgabe eingesetzt (startAufteilung);
// trottoirniveau: Parkierung hinter dem Randstein, ausserhalb der Fahrbahn (seit 17.10.2026)
// parkart: Parkierung schräg, quer oder «schräg oder quer» (tief); fehlt = längs (seit 20.10.2026);
// winkel: Schrägparkierung 45° oder 60°, fehlt = Winkel offen; versetzt: Parkierung an anderer Stelle als die
// gegenüber (abwechselnd Seite A und B): zählt für die Bewertung, aber nicht in Bilanz und Skizze des Querschnitts
// parkFeld (seit 14.11.2026, Plan AV-Geometrie A4): Längsparkierung aus den Parkfeldern am AV-Bord: erfasste Feldtiefe und angesetzte
// Breite nach der Parkregel (kartenbaustein/parkregel.ts; Feld schmaler als 1,90 m: zur Fahrbahn hin ergänzt), getrennt gespeichert. Im Querschnitt von
// heute ist breite = angesetzt; eine Planung behält das Feld als Angabe zu heute, ihre Breite ist die Planbreite.
export interface Teil { art: TeilArt; breite: number; bild?: Bild; markierung?: Markierung; richtung?: Richtung; angenommen?: boolean; trottoirniveau?: boolean
  parkart?: 'schraeg' | 'quer' | 'tief'; winkel?: ParkWinkel; tiefeGemessen?: boolean; versetzt?: boolean   // tiefeGemessen: Tiefe aus den Parkfeldern (bleibt beim Umstellen)
  parkFeld?: { erfasst: number; angesetzt: number }
  ausLuftbild?: boolean }   // Breite aus den Markierungen im Luftbild (mitMarkierung, seit 25.10.2026)
// fahrbahn: verfügbares Mass Bordstein–Bordstein [m], NaN = leer; fussnetz: Netz für die Trottoir-Vorgabe
// fussnetzQuelle 'geoportal': aus dem Richtplan Fussverkehr vorbelegt (fussnetz.ts), sonst von Hand
// seitenraum: Breite ausserhalb der Fahrbahn heute, beide Seiten zusammen [m] (Trottoirs aus der AV),
// NaN oder fehlend = unbekannt; dann gilt die Bilanz nur für die Fahrbahn.
// tempo: Tempo mit der Planung, wenn es von heute abweicht (Massnahmenvorschlag «Tempo 30», vorschlag.ts);
// vorschlag: Text des übernommenen Massnahmenvorschlags (Bericht), seit 17.10.2026
// haltestellentyp: Haltestelle je Seite in der Planung («Haltestelle einfügen», Vorschlag «Haltestelle umbauen»; seit
// 20.10.2026); die Seite behält für die Bewertung Führungsform und Parkierung von heute, nur der Typ ändert
// herkunft (seit 14.11.2026, Plan Ablauf Bestand/Planung K4, Entscheide 5, 7 und 16): Zustand der Planung des Abschnitts
//   'start'     automatisch als Kopie von heute angelegt («Aufteilung planen», «Auf heute zurücksetzen»), noch nichts gewählt: keine
//               Planung (kein Konzept); nur sie wird ersetzt, wenn der Bestand sich ändert (Markierungen, AV, Messung, «Heute stimmt»)
//   'vorschlag' ein Vorschlag unverändert übernommen: passt sich je Segment an (Konzept, Abweichung)
//   'hand'      ausdrücklich angelegt («Eigene Planung erstellen») oder geändert (Elementliste, Haltestelle einfügen, Messen in die
//               Planung): gilt unabhängig vom Inhalt als Planung, auch gleich wie heute, und je Segment wörtlich (segmentplanung.ts)
// Fehlt das Feld (Daten vor dem 14.11.2026), gilt herkunftVon.
export type PlanHerkunft = 'start' | 'vorschlag' | 'hand'
export const PLAN_HERKUNFT: readonly PlanHerkunft[] = ['start', 'vorschlag', 'hand']
export interface Aufteilung { fahrbahn: number; teile: Teil[]; seitenraum?: number; fussnetz?: FussNetz; fussnetzQuelle?: 'geoportal'
  tempo?: number; vorschlag?: string; haltestellentyp?: Partial<Record<'A' | 'B', Haltestellentyp>>; herkunft?: PlanHerkunft
  // Codeprüfung 16.11.2026 (VC7): Form der Variante auf einer Seite mit umgebauter Haltestelle (die Teile zeigen dort den Querschnitt an
  // der Haltestelle, nicht die Führungsform ausserhalb); segmentplanung.konzeptVon liest sie
  formUmbau?: Partial<Record<'A' | 'B', { ist: IstFuehrungsform; breite: number | null }>> }
// Zustand einer Planung (seit 14.11.2026): das Feld herkunft, sonst (ältere Daten) 'vorschlag', wenn ein Vorschlag übernommen ist,
// 'start', wenn die Elemente denen des Starts gleichen (start: Musterquerschnitt, segmentplanung.musterStart bzw. musterAufteilung),
// sonst 'hand'. Ohne start zählt der Vergleich nicht (dann 'hand').
export function herkunftVon(a: Pick<Aufteilung, 'teile' | 'vorschlag' | 'herkunft'>, start?: Pick<Aufteilung, 'teile'> | null): PlanHerkunft {
  if (a.herkunft && PLAN_HERKUNFT.includes(a.herkunft)) return a.herkunft
  if (a.vorschlag) return 'vorschlag'
  // Codeprüfung 16.11.2026 (VC13): ältere Daten tolerant nach Art und Breite vergleichen; der Start hat seit f13fa19 Spuren mit
  // Richtung, die unberührte Kopie aus einem älteren Fall nicht, und galt darum als «Konzept von Hand»
  const kern = (ts: Teil[]) => JSON.stringify(ts.map(t => [t.art, Number.isFinite(t.breite) ? Math.round(t.breite * 100) : null]))
  return start && kern(a.teile) === kern(start.teile) ? 'start' : 'hand'
}

export const TEIL_ARTEN: TeilArt[] = ['Trottoir', 'Haltestelle', 'Gruen', 'Parkierung', 'Veloabstellplatz', 'Parklet', 'Sicherheitsstreifen', 'Velostreifen',
  'Pfosten', 'Radweg', 'Trennstreifen', 'Fahrspur', 'Gemeinsam', 'Kernfahrbahn', 'Velostrasse', 'Tram', 'Mittelinsel',
  'FussRadweg', 'Zweirichtungsradweg', 'RadwegAbgesetzt', 'FusswegVelo', 'HaltAbstand', 'HaltEinstieg', 'Umweltspur']
export const TEIL_LABEL: Record<TeilArt, string> = {
  Trottoir: 'Trottoir', Haltestelle: 'Haltestelle: Wartebereich (Wartehäuschen und Warteraum)', Gruen: 'Grünstreifen', Parkierung: 'Längsparkierung (Autos)', Veloabstellplatz: 'Zweiradabstellplatz (Velo, Motorrad)',
  Parklet: 'Parklet', Sicherheitsstreifen: 'Sicherheitsstreifen zur Parkierung', Velostreifen: 'Velostreifen',
  Pfosten: 'Trennung mit Pfosten', Radweg: 'Radweg (baulich getrennt)', Trennstreifen: 'Trennstreifen zum Radweg',
  Fahrspur: 'Fahrspur', Gemeinsam: 'Fahrbahn ohne Mittellinie (Gegenverkehr)', Kernfahrbahn: 'Kernfahrbahn (ohne Mittellinie, beide Richtungen)',
  Velostrasse: 'Velostrasse (ganze Fahrbahn)', Tram: 'Fahrspur mit Tramgleis', Mittelinsel: 'Mittelinsel',
  FussRadweg: 'Kombinierter Fuss-/Radweg', Zweirichtungsradweg: 'Zweirichtungsradweg', RadwegAbgesetzt: 'Radweg abgesetzt',
  FusswegVelo: 'Fussweg, Velo gestattet', HaltAbstand: 'Abstand zur Haltestelle',
  // Ein- und Ausstieg an der Haltekante ohne Wartehalle (seit 21.10.2026, Beispiel Monbijoustrasse: eigener Teil der Haltestelle)
  HaltEinstieg: 'Haltestelle: Ein- und Ausstieg',
  // Bus und Velo gemeinsam (Masterplan Q 4; seit 21.10.2026, Beispiel Schwarzenburgstrasse)
  Umweltspur: 'Umweltspur (Bus und Velo)',
}
// Wege ausserhalb der Fahrbahn (seit 20.10.2026, Beispiel Familienspaziergang): Teil → Führungsform der Bewertung
export const WEG_FORM: Partial<Record<TeilArt, IstFuehrungsform>> = {
  FussRadweg: 'Kombinierter Fuss-/Radweg', Zweirichtungsradweg: 'Zweirichtungsradweg', RadwegAbgesetzt: 'Radweg abgesetzt',
  FusswegVelo: 'Fussweg Velo gestattet',
}
export const WEG_TEIL: Partial<Record<IstFuehrungsform, TeilArt>> = Object.fromEntries(
  Object.entries(WEG_FORM).map(([t, f]) => [f, t])) as Partial<Record<IstFuehrungsform, TeilArt>>
export const istWeg = (t: Teil): boolean => WEG_FORM[t.art] != null
// Auswahlliste der Teile, thematisch gruppiert, innerhalb der Gruppe alphabetisch
const GRUPPEN: [string, TeilArt[]][] = [
  ['Fussverkehr', ['Trottoir', 'Haltestelle', 'HaltEinstieg', 'HaltAbstand', 'Mittelinsel']],
  ['Velo', ['Velostreifen', 'Radweg', 'Velostrasse']],
  ['Wege ausserhalb der Fahrbahn', ['FussRadweg', 'Zweirichtungsradweg', 'RadwegAbgesetzt', 'FusswegVelo']],
  ['Trennung', ['Sicherheitsstreifen', 'Trennstreifen', 'Pfosten']],
  ['Fahrbahn', ['Fahrspur', 'Gemeinsam', 'Kernfahrbahn', 'Tram', 'Umweltspur']],
  ['Parkierung und Aufenthalt', ['Parkierung', 'Veloabstellplatz', 'Parklet']],
  ['Grün', ['Gruen']],
]
export const TEIL_GRUPPEN: [string, TeilArt[]][] = GRUPPEN.map(([g, xs]) =>
  [g, [...xs].sort((x, y) => vergleich(TEIL_LABEL[x], TEIL_LABEL[y]))])
export const BILDER: Partial<Record<TeilArt, Bild[]>> = {
  // Das Wartehäuschen gehört zur Haltestelle, nicht zum Trottoir
  Trottoir: ['fuss', 'sitzbank'], Gruen: ['baum', 'strauch', 'blumen'], Haltestelle: ['wartehalle', 'ohneWartehalle'],
  Fahrspur: ['auto', 'lastwagen', 'bus'], Gemeinsam: ['auto', 'lastwagen', 'bus'],
}
export const BILD_LABEL: Record<Bild, string> = {
  fuss: 'Fussgänger*in', sitzbank: 'Sitzbank', baum: 'Baum', strauch: 'Strauch', blumen: 'Blumen',
  auto: 'Auto', lastwagen: 'Lastwagen', bus: 'Bus', wartehalle: 'mit Wartehalle', ohneWartehalle: 'ohne Wartehalle',
}
export const bildVon = (t: Teil): Bild | undefined =>
  (t.bild && BILDER[t.art]?.includes(t.bild) ? t.bild : BILDER[t.art]?.[0])
// Kein Velo-Piktogramm: Das Streetmix-Bild ist ein Sharrow, keine
// Schweizer Markierung. Doppelpfeil (je einer in jede Richtung) nur für Teile, die beide
// Richtungen tragen, und nicht auf der Einbahn.
export const MARKIERUNG_LABEL: Record<Markierung, string> = {
  keine: 'kein Pfeil', geradeaus: 'Pfeil geradeaus', links: 'Pfeil links', rechts: 'Pfeil rechts',
  'links-geradeaus': 'Pfeil links und geradeaus', 'geradeaus-rechts': 'Pfeil geradeaus und rechts', 'links-rechts': 'Pfeil links und rechts',
  alle: 'Pfeil links, geradeaus und rechts',
}
// Teile mit Verkehr: Richtung und Markierung wählbar. Gegenverkehr im selben Teil nur bei den
// Teilen ohne Mittellinie und nicht auf der Einbahn; dann zeigt die Skizze je ein Fahrzeug von
// vorne und von hinten und die Pfeile in beide Richtungen (ersetzt den Doppelpfeil).
const MIT_VERKEHR: TeilArt[] = ['Velostreifen', 'Radweg', 'Fahrspur', 'Gemeinsam', 'Kernfahrbahn', 'Velostrasse', 'Tram', 'Umweltspur']
const BEIDE_RICHTUNGEN: TeilArt[] = ['Gemeinsam', 'Kernfahrbahn', 'Velostrasse']
export const markierungenFuer = (art: TeilArt): Markierung[] => (MIT_VERKEHR.includes(art) ? Object.keys(MARKIERUNG_LABEL) as Markierung[] : [])
// Einbahn: Fahrspur und Tram auch in Richtung B (Bus bzw. Tram im Gegenverkehr, seit 21.10.2026)
export const richtungenFuer = (art: TeilArt, einbahn: boolean): Richtung[] =>
  !MIT_VERKEHR.includes(art) ? [] : einbahn ? (art === 'Fahrspur' || art === 'Tram' ? ['A', 'B'] : ['A'])
    : BEIDE_RICHTUNGEN.includes(art) ? ['beide', 'A', 'B'] : ['A', 'B']
// Liegt das Teil links der Fahrbahnmitte (Mitte der Fahrbahnteile nach Breite)? Wie in der Skizze.
export function linksDerMitte(teile: Teil[]): boolean[] {
  const b = teile.map(t => (Number.isFinite(t.breite) ? t.breite : 0))
  const x0 = b.map((_, i) => b.slice(0, i).reduce((s, v) => s + v, 0))
  const fb = teile.map((_, i) => i).filter(i => istFahrbahnTeil(teile[i]) && b[i] > 0)
  if (!fb.length) return teile.map(() => false)
  const mitte = (x0[fb[0]] + x0[fb[fb.length - 1]] + b[fb[fb.length - 1]]) / 2
  return teile.map((_, i) => x0[i] + b[i] / 2 < mitte)
}
// Richtung ohne eigene Wahl: Gegenverkehr bei Teilen ohne Mittellinie, sonst nach der Lage (links der
// Mitte Seite B), auf der Einbahn immer A.
export function richtungVon(t: Teil, links: boolean, einbahn: boolean): Richtung {
  const moeglich = richtungenFuer(t.art, einbahn)
  if (t.richtung && moeglich.includes(t.richtung)) return t.richtung
  if (einbahn) return 'A'
  return BEIDE_RICHTUNGEN.includes(t.art) ? 'beide' : links ? 'B' : 'A'
}

// Richtwerte (siehe Kopf). `min` = Untergrenze, `max` = Obergrenze eines Bandes (Kernfahrbahn
// 4,50–5,50: unter 4,50 zu schmal, über 5,50 zu breit). Die Fahrspur hängt von Fahrzeug, Tempo
// und Radweg ab und steht in pruefeTeil; ebenso das Tram (Einbahn).
export const RICHTWERT: Partial<Record<TeilArt, { wert: number; min?: number; max?: number }>> = {
  Fahrspur: { wert: 3.0, min: 3.0 }, Tram: { wert: 3.0, min: 2.8 }, Parkierung: { wert: 1.9 },
  Sicherheitsstreifen: { wert: 0.8, min: 0.5 }, Trennstreifen: { wert: 0.15 }, Pfosten: { wert: 0.7 },
  // Haltestelle: Wartehäuschen samt Platz davor, zwischen Bordstein und Trottoir
  // (Masterplan HS 1–5: Wartebereich mit Wartehalle ≥ 3,10, ohne ≥ 2,00, siehe pruefeTeil)
  Haltestelle: { wert: 3.1, min: 3.1 },
  Kernfahrbahn: { wert: 4.5, min: 4.5, max: 5.5 },
}
// Vorbelegte Breite für Teile ohne Vorgabe (Veloabstellplatz 1,90)
export const STANDARD_BREITE: Partial<Record<TeilArt, number>> = {
  Veloabstellplatz: 1.9, Parklet: 1.9, Gruen: 1.5, Trottoir: 2.0, Gemeinsam: 4.5, Mittelinsel: 2.0, HaltAbstand: 0.3, HaltEinstieg: 2.0,
}
export const KERN_DTV_MAX = 10000, KERN_DTV_OPT = 5000, KERN_KMH_MAX = 50
export const STANDARD_QUELLE: Record<Stadt, string> = {
  bern: 'Masterplan Veloinfrastruktur Stadt Bern',
  zurich: 'Velostandards Stadt Zürich',
  basel: 'Standards Fuss- und Veloverkehrsinfrastruktur Basel-Stadt',
  luzern: 'Standards Veloverkehr Stadt Luzern',
}
export const RICHTWERT_QUELLE = STANDARD_QUELLE.bern
export const LICHTRAUM_QUELLE = 'SN 640 201 (Lichtraumprofil)'
const FESTLEGUNG = 'Festlegung VeloroutenCheck 16.10.2026'
// Haltestellen im Masterplan (Standards Oktober 2025, HS 1–5, S. 64–73)
export const HS_QUELLE = 'Masterplan Veloinfrastruktur Stadt Bern, Haltestellen HS 1–5'
const ersatz = (q: string) => `Ersatz Bern: ${q}`

// Vorgaben je Stadt (ausgewertet 17.10.2026). Fehlt ein Teil, gilt RICHTWERT als Ersatz.
//   Zürich  Velostandards (22.03.2024): Sicherheitsabstand zur Parkierung + 0,75 (S. 16), Kernfahrbahn
//           ab 4,50 (S. 45). Fahrstreifen, Parkfeld, Trennstreifen, Tram, Haltestelle: nicht geregelt.
//   Basel   Standards FVV (27.09.2024): Längsparkierung 2,00 (Abb. 29/30), Abstand zur Parkierung
//           0,50–0,75 (Tab. 5), Trennstreifen zum Radweg 0,30–0,50 (Tab. 5), Kern ≥ 4,50 (Abb. 34).
//   Luzern  Standards Veloverkehr Stadt (12.01.2021): Fahrstreifen 3,25 / min. 3,00 (Q1a, S. 30),
//           Parkfeld 1,90, Abstand 0,80 / min. 0,50 (S. 31), Kern 4,50–5,50 (Q5, S. 42), Perron mit
//           Witterungsschutz ≥ 3,10 (HS1/HS2, S. 78–81).
export interface Vorgabe { wert: number; min?: number; max?: number; quelle: string }
const QZ = STANDARD_QUELLE.zurich, QB = STANDARD_QUELLE.basel, QL = STANDARD_QUELLE.luzern
export const STADT_VORGABE: Record<Stadt, Partial<Record<TeilArt, Vorgabe>>> = {
  bern: {},
  zurich: {
    Sicherheitsstreifen: { wert: 0.75, min: 0.75, quelle: QZ },
    Kernfahrbahn: { wert: 4.5, min: 4.5, quelle: QZ },
  },
  basel: {
    Parkierung: { wert: 2.0, quelle: QB },
    Sicherheitsstreifen: { wert: 0.75, min: 0.5, quelle: QB },
    Trennstreifen: { wert: 0.5, min: 0.3, quelle: QB },
    Kernfahrbahn: { wert: 4.5, min: 4.5, quelle: QB },
  },
  luzern: {
    Fahrspur: { wert: 3.25, min: 3.0, quelle: QL },
    Parkierung: { wert: 1.9, quelle: QL },
    Sicherheitsstreifen: { wert: 0.8, min: 0.5, quelle: QL },
    Kernfahrbahn: { wert: 4.5, min: 4.5, max: 5.5, quelle: QL },
    Haltestelle: { wert: 3.1, min: 3.1, quelle: QL },
  },
}
// Vorgabe eines Teils in einer Stadt: eigene oder Berner Ersatz (Pfosten überall die Festlegung).
export function vorgabe(art: TeilArt, stadt: Stadt = 'bern'): Vorgabe | undefined {
  const eigen = STADT_VORGABE[stadt][art]
  if (eigen) return eigen
  const r = RICHTWERT[art]
  if (!r) return undefined
  const q = art === 'Pfosten' ? FESTLEGUNG : art === 'Haltestelle' ? HS_QUELLE : RICHTWERT_QUELLE
  return { ...r, quelle: stadt === 'bern' || art === 'Pfosten' ? q : ersatz(q) }
}
// Fahrbahn ohne Mittellinie (Gegenverkehr, Mischverkehr) — nur wo die Stadt ein Mass nennt:
//   Zürich  ≥ 4,40, auf Velovorzugsrouten 4,80; in der Regel unter 6,00 (Velostandards S. 18, 34, 43)
//   Basel   4,50, reduziert 4,30, unter 1 000 Fz/Tag 4,00 (Standards FVV, Tab. 4)
//   Luzern  ≥ 4,50 (Kanton, Dok. 90); über 7,50 Kernfahrbahn bzw. Radstreifen prüfen (Stadt, Q6 S. 44)
function gemeinsamVorgabe(u: Umfeld): Vorgabe | undefined {
  switch (u.stadt ?? 'bern') {
    case 'zurich': { const m = u.routentyp === 'Velohauptroute' ? 4.8 : 4.4; return { wert: m, min: m, max: 6.0, quelle: QZ } }
    case 'basel': return { wert: 4.5, min: u.dtv != null && u.dtv < 1000 ? 4.0 : 4.3, quelle: QB }
    case 'luzern': return { wert: 4.5, min: 4.5, max: 7.5, quelle: 'Standards Fuss- und Veloverkehr Kanton Luzern; Stadt Luzern Q6' }
    default: return undefined
  }
}

// Lichtraum nach SN 640 201: Grundbreite + je Seite Bewegungsspielraum (nach Tempo, Tab. 5) und
// Sicherheitszuschlag. Personenwagen 1,80 (Zuschlag 0,20), Lastwagen/Bus 2,50 (Zuschlag 0,30).
// Ohne Tempo: 50 km/h.
export function lichtraum(fahrzeug: 'auto' | 'lastwagen' | 'bus', kmh: number): number {
  const v = Number.isFinite(kmh) ? kmh : 50
  const spiel = v <= 20 ? 0 : v <= 40 ? 0.1 : v <= 70 ? 0.2 : v <= 100 ? 0.3 : 0.4
  return fahrzeug === 'auto' ? 1.8 + 2 * (spiel + 0.2) : 2.5 + 2 * (spiel + 0.3)
}
// Lichtraum des Trams: 1,40 m ab Gleisachse zu einer festen Kante (Masterplan, Kaphaltestelle) je Seite.
export const TRAM_LICHTRAUM_M = 2.8

export const auf5cm = (m: number): number => Math.round(m * 20) / 20
export const istFahrbahnTeil = (t: Teil): boolean => t.art !== 'Trottoir' && t.art !== 'Haltestelle' && t.art !== 'HaltAbstand' && t.art !== 'HaltEinstieg' && t.art !== 'Gruen'
  && !t.trottoirniveau && !istWeg(t)
// Name eines Teils in Liste und Bericht (mit dem Merkmal «auf Trottoirniveau»)
// Anordnung der Parkierung (in der Planung wählbar; «quer» heisst in der App senkrecht)
export const PARKART_LABEL = { schraeg: 'Schrägparkierung (Autos)', quer: 'Senkrechtparkierung (Autos)', tief: 'Schräg- oder Senkrechtparkierung (Autos)' }
// Vorbelegte Tiefe beim Wechsel der Anordnung, nur ohne gemessene Tiefe: Normalien Stadt Bern 2.10.22 (schräg 60°
// 5,25 m, senkrecht 5,00 m; wie bei den Zürcher Parkfeldern ohne Tiefe, breitenmessung.ts)
export const parkTiefeVorbelegt = (parkart: 'schraeg' | 'quer', winkel?: ParkWinkel): number =>
  parkart === 'quer' ? PARK_TIEFE_ANNAHME.quer : winkel ? PARK_WINKEL_TIEFE[winkel] : PARK_TIEFE_ANNAHME.schraeg
const parkName = (t: Teil) => (t.parkart === 'schraeg' && t.winkel ? `Schrägparkierung ${t.winkel}° (Autos)` : PARKART_LABEL[t.parkart!])
export const teilName = (t: Teil): string => (t.art === 'Parkierung' && t.parkart ? parkName(t) : TEIL_LABEL[t.art])
  + (t.trottoirniveau ? ', auf Trottoirniveau' : '') + (t.versetzt ? ', versetzt' : '')
// Parkfelder eines Elements Parkierung am AV-Bord (Teil.parkFeld, seit 14.11.2026): «Parkfelder 1,80 m erfasst, 1,90 m angesetzt»; mit
// Ergänzung der Hinweis auf die Rechenannahme, in einer Planung mit anderer Breite «heute» (die Planbreite steht im Element). '' ohne.
export function parkFeldText(t: Pick<Teil, 'art' | 'breite' | 'parkFeld'>): string {
  const f = t.art === 'Parkierung' ? t.parkFeld : undefined
  if (!f) return ''
  const heute = Number.isFinite(t.breite) && Math.abs(t.breite - f.angesetzt) > 0.005 ? ' heute' : ''
  const ergaenzt = f.angesetzt - f.erfasst > 0.005 ? ` (${numDE(f.angesetzt - f.erfasst, 2)} m zur Fahrbahn hin ergänzt, Rechenannahme)` : ''
  return `Parkfelder${heute} ${parkMassText(f.erfasst, f.angesetzt)}${ergaenzt}`
}
// Elemente Parkierung mit Parkfeldern am AV-Bord je Seite (das erste der Seite; Seite nach der Lage zur Fahrbahnmitte, linksDerMitte)
export function parkFeldJeSeite(teile: Teil[]): { A?: Teil; B?: Teil } {
  const links = linksDerMitte(teile), aus: { A?: Teil; B?: Teil } = {}
  teile.forEach((t, i) => { if (t.art === 'Parkierung' && t.parkFeld) aus[links[i] ? 'B' : 'A'] ??= t })
  return aus
}

// Summe der Fahrbahn-Teile und Rest gegenüber dem verfügbaren Mass (negativ = Fehlmass).
// Bilanz über den ganzen Querschnitt: Verfügbar sind die Fahrbahn
// (Bordstein–Bordstein) und die Breite ausserhalb der Fahrbahn von heute (seitenraum, Trottoirs aus
// der AV); alle Teile zählen, auch Trottoirs, Haltestelle und Grünstreifen. Der Bordstein darf also
// wandern: Ein breiteres Trottoir geht zulasten der Fahrbahn. Ist der Seitenraum unbekannt, gilt die
// Bilanz nur für die Fahrbahnteile (ganz = false). fahrbahnSumme: Summe der Fahrbahnteile (Information).
export interface Bilanz { summe: number; verfuegbar: number; rest: number; offen: number; ganz: boolean; fahrbahnSumme: number }
// Bilanz als Sätze für Planung und Bericht: Kopf (was gegen was), Ergebnis, Zusätze.
export function bilanzText(a: Aufteilung, b: Bilanz): { kopf: string; ergebnis: string; fehlmass: boolean; zusatz: string[] } {
  const m = (x: number) => `${numDE(x, 2)} m`
  const kopf = b.ganz
    ? `Ganzer Querschnitt: Summe aller Elemente ${m(b.summe)}` + (Number.isFinite(b.verfuegbar)
      ? ` von ${m(b.verfuegbar)} (Fahrbahn ${m(a.fahrbahn)} + heute ausserhalb der Fahrbahn ${m(a.seitenraum!)})` : '')
    : `Summe der Fahrbahnteile ${m(b.summe)}` + (Number.isFinite(b.verfuegbar) ? ` von ${m(b.verfuegbar)}` : '')
  const ergebnis = !Number.isFinite(b.rest) ? 'verfügbare Fahrbahnbreite angeben'
    : Math.abs(b.rest) < 0.005 ? 'geht auf' : b.rest < 0 ? `Fehlmass ${m(-b.rest)}` : `Rest ${m(b.rest)} nicht verteilt`
  const zusatz: string[] = []
  if (b.ganz) zusatz.push(`davon Fahrbahnteile ${m(b.fahrbahnSumme)}`)
  else if (a.teile.some(t => !istFahrbahnTeil(t)))
    zusatz.push('Breite ausserhalb der Fahrbahn heute unbekannt: Bilanz nur für die Fahrbahn, Trottoirs und Haltestelle zählen nicht')
  if (b.offen > 0) zusatz.push(`${b.offen === 1 ? 'ein Element' : `${b.offen} Elemente`} ohne Breite`)
  return { kopf, ergebnis, fehlmass: Number.isFinite(b.rest) && b.rest < -0.005, zusatz }
}

export function bilanz(a: Aufteilung): Bilanz {
  const sum = (ts: Teil[]) => ts.reduce((s, t) => s + (Number.isFinite(t.breite) ? t.breite : 0), 0)
  const imQuerschnitt = a.teile.filter(t => !t.versetzt)    // versetzte Parkierung liegt an anderer Stelle
  const fb = imQuerschnitt.filter(istFahrbahnTeil)
  const ganz = a.seitenraum != null && Number.isFinite(a.seitenraum)
  const zaehlt = ganz ? imQuerschnitt : fb
  const summe = sum(zaehlt)
  const verfuegbar = Number.isFinite(a.fahrbahn) ? a.fahrbahn + (ganz ? a.seitenraum! : 0) : NaN
  return { summe, verfuegbar, rest: verfuegbar - summe, offen: zaehlt.filter(t => !Number.isFinite(t.breite)).length, ganz, fahrbahnSumme: sum(fb) }
}

// Vorgabe und Status eines Teils. Velostreifen/Radweg/Velostrasse nach der Soll-Breite der
// Bewertung (je Routentyp, Stadt-Override); übrige Teile nach Richtwert.
// Fahrspur: Richtwert 3,00; neben einem Radweg 3,25 (Masterplan
// Q 2a/2b); mit Lastwagen oder Bus der Lichtraum nach SN 640 201 (3,30 bis Tempo 40, 3,50 bis
// Tempo 70), wenn er grösser ist. Zu schmal ist jede Fahrspur erst unter 3,00.
// Tram: 3,00 bei Gegenverkehr (2 × 3,00 nach Masterplan), 3,25 auf der Einbahn (eigene
// Herleitung: sonst nur 0,65 m zwischen Schiene und Velostreifen); zu schmal unter dem Lichtraum 2,80.
export type TeilStatus = 'leer' | 'ok' | 'zu schmal' | 'zu breit' | 'unter Richtwert' | 'keine Vorgabe'
export interface TeilPruefung { soll?: number; min?: number; max?: number; status: TeilStatus; quelle?: string; hinweis?: string }
export interface Umfeld {
  kmh?: number; einbahn?: boolean; radweg?: boolean; fussnetz?: FussNetz
  stadt?: Stadt; dtv?: number; routentyp?: Routentyp | ''; velo?: boolean   // velo: Velostreifen oder Radweg in der Planung
  oevTakt?: number   // Bus-Takt [Min] der Umweltspur (kleinster der Seiten), für den Hinweis am Teil
  steigung?: Steigung   // Steigung des Abschnitts (swissALTI3D, positiv = Seite A bergauf), für den Hinweis an der Umweltspur
  seite?: 'A' | 'B'     // Seite des geprüften Teils (links der Mitte = B), für die Bergauf-Richtung
  // Haltestelle neben dem Teil (haltUmfeld, seit 20.10.2026): Typ der Seite und ob das Teil hinter (vom Rand her) bzw. vor ihr liegt
  halt?: { typ: Haltestellentyp; hinter: boolean }
  // Basel (VRC-01): die Seite ist heute eine Radspur (überbreiter Radstreifen); ihr Velostreifen in der Planung gilt dann als
  // Radspur (Tab. 4: 2,50 m statt 1,80 m). Die App deutet keinen Velostreifen selbst um.
  radspur?: { A?: boolean; B?: boolean }
}
// Liegt das Teil i an einer Haltestelle (direkt oder über den «Abstand zur Haltestelle»)? Dann gilt der Haltestellentyp der
// Seite (aus der Planung, sonst von heute). hinter: das Teil liegt auf der Randseite der Haltestelle (Trottoir, Veloumfahrung).
export function haltUmfeld(teile: Teil[], i: number, s: Section, a?: Aufteilung): Umfeld['halt'] {
  // direkt daneben oder über ein Teil dazwischen (Abstand bzw. bei HS 2 die Velofläche zwischen Abstand und Wartebereich)
  const nachbar = (d: 1 | -1) => {
    let j = i + d
    const zwischen = teile[i].art === 'HaltAbstand' ? ['Velostreifen', 'RadwegAbgesetzt', 'Radweg'] : ['HaltAbstand']
    if (zwischen.includes(teile[j]?.art)) j += d
    return teile[j]?.art === 'Haltestelle' || teile[j]?.art === 'HaltEinstieg' ? j : -1
  }
  // Trottoir: hinter einer Haltestelle, wenn zwischen ihm und der Fahrbahn eine liegt (HS 1–4: Trottoir, Velofläche, Abstand, Wartebereich)
  const hinterHalt = (): number => {
    if (teile[i].art !== 'Trottoir') return -1
    const links = linksDerMitte(teile)[i], d = links ? 1 : -1
    for (let j = i + d; j >= 0 && j < teile.length && !istFahrbahnTeil(teile[j]); j += d) if (teile[j].art === 'Haltestelle' || teile[j].art === 'HaltEinstieg') return j
    return -1
  }
  const j = [nachbar(-1), nachbar(1), hinterHalt()].find(x => x >= 0)
  if (j == null) return undefined
  const links = linksDerMitte(teile)[j]
  const seite: 'A' | 'B' = links ? 'B' : 'A'
  const typ = a?.haltestellentyp?.[seite] ?? (seite === 'A' ? seiteA(s) : seiteB(s)).haltestellentyp
  // Randseite: links der Mitte liegt der Rand links (kleinerer Index), rechts der Mitte rechts
  return { typ, hinter: links ? i < j : i > j }
}
export const umfeldVon = (s: Section, teile: Teil[], fussnetz?: FussNetz, stadt: Stadt = 'bern'): Umfeld =>
  ({ kmh: s.speed, einbahn: s.richtung === 'eine', radweg: teile.some(t => t.art === 'Radweg'), fussnetz, stadt,
     dtv: s.dtv, routentyp: s.routentyp || 'Velohauptroute', velo: teile.some(t => t.art === 'Velostreifen' || t.art === 'Radweg'),
     ...(takt(s) != null ? { oevTakt: takt(s) } : {}), ...(s.steigung ? { steigung: s.steigung } : {}),
     ...(seiteA(s).ist === 'Radspur' || seiteB(s).ist === 'Radspur' ? { radspur: { A: seiteA(s).ist === 'Radspur', B: seiteB(s).ist === 'Radspur' } } : {}) })
const takt = (s: Section): number | undefined => {
  const ts = [seiteA(s).oevTakt, seiteB(s).oevTakt].filter(Number.isFinite)
  return ts.length ? Math.min(...ts) : undefined
}

function band(t: Teil, v: { wert: number; min?: number; max?: number }, quelle: string): TeilPruefung {
  const p = { soll: v.wert, min: v.min, max: v.max, quelle }
  if (!Number.isFinite(t.breite)) return { ...p, status: 'leer' }
  if (v.min != null && t.breite < v.min - 1e-9) return { ...p, status: 'zu schmal' }
  if (v.max != null && t.breite > v.max + 1e-9) return { ...p, status: 'zu breit' }
  return { ...p, status: t.breite < v.wert - 1e-9 ? 'unter Richtwert' : 'ok' }
}

export function pruefeTeil(t: Teil, routentyp: Routentyp, breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>,
  umfeld: Umfeld = {}, breitenQuelle = RICHTWERT_QUELLE): TeilPruefung {
  // An einer Haltestelle (Masterplan HS 1–5): die Velofläche nach dem Haltestellentyp
  if (umfeld.halt && (t.art === 'Velostreifen' || t.art === 'Radweg' || t.art === 'RadwegAbgesetzt')) {
    const hb = umfeld.halt.typ !== 'keine' ? haltestellenVeloBreite(umfeld.stadt ?? 'bern', umfeld.halt.typ, routentyp) : undefined
    if (hb) {
      const q = `${(umfeld.stadt ?? 'bern') === 'bern' ? 'Masterplan Veloinfrastruktur' : 'Standards der Stadt'}, Velofläche an der Haltestelle (${umfeld.halt.typ})`
      return band(t, { wert: hb.soll, min: hb.min }, q)
    }
  }
  if (t.art === 'Velostreifen' || t.art === 'Radweg' || istWeg(t)) {
    const ist: IstFuehrungsform = t.art === 'Velostreifen' ? (umfeld.radspur?.[umfeld.seite ?? 'A'] ? 'Radspur' : 'Radstreifen') : t.art === 'Radweg' ? 'Radweg strassenbegleitend / Geschützter Radstreifen' : WEG_FORM[t.art]!
    const soll = sollBreite(ist, routentyp, breiten?.[ist])
    if (!Number.isFinite(t.breite)) return { soll, status: 'leer', quelle: breitenQuelle }
    return { soll, status: soll != null && t.breite < soll - 1e-9 ? 'zu schmal' : 'ok', quelle: breitenQuelle }
  }
  // Umweltspur (Q 4): Vorgabe wie in der Bewertung (Bern/Luzern 4,50 / 3,75; Zürich 4,80 / 4,50; Basel 4,50 / 3,00);
  // dazu die Hinweise des Masterplans: Bus-Takt unter 7,5 Min nicht vorgesehen, Steigung über 2 % (swissALTI3D, seit 01.11.2026)
  if (t.art === 'Umweltspur') {
    const soll = sollBreite('Umweltspur', routentyp, breiten?.Umweltspur)
    const takt = umfeld.oevTakt
    const hinweis = (takt != null && takt < 7.5 ? `Bus-Takt ${numDE(takt, 1)} Min: unter 7,5 Min ist die Umweltspur nicht vorgesehen (Masterplan Q 4; Takt im Abschnitt bei der Seite, Feld «öV-Takt», anpassbar). `
      : takt == null ? 'Bus-Takt unbekannt (im Abschnitt bei der Seite, Feld «öV-Takt», eintragen; unter 7,5 Min nicht vorgesehen). ' : '')
      + umweltspurSteigungText(umfeld.steigung, umfeld.seite)
    if (!Number.isFinite(t.breite)) return { soll, status: 'leer', quelle: breitenQuelle, hinweis }
    return { soll, status: soll != null && t.breite < soll - 1e-9 ? 'zu schmal' : 'ok', quelle: breitenQuelle, hinweis }
  }
  if (t.art === 'Velostrasse') {
    const soll = sollBreite('Velostrasse', routentyp, breiten?.Velostrasse) ?? 4.5
    return band(t, { wert: soll, min: soll, max: maxBreite('Velostrasse', breiten?.Velostrasse) }, breitenQuelle)
  }
  const stadt = umfeld.stadt ?? 'bern'
  const hsQ = stadt === 'bern' ? HS_QUELLE : ersatz(HS_QUELLE)
  const halt = umfeld.halt
  if (halt && t.art === 'Fahrspur' && halt.typ === 'Inselhaltestelle') return band(t, { wert: 3.5, min: 3.0 }, `${hsQ} (HS 5: Fahrstreifen neben der Insel)`)
  if (t.art === 'HaltAbstand') {
    // HS 2: Abstand des Velos zur Haltekante 0,80 (mind. 0,50); HS 1: zum Wartebereich 0,50 (mind. 0,30); sonst 0,30
    const typ = halt?.typ
    const v = typ === 'Kaphaltestelle mit Veloüberfahrt' ? { wert: 0.8, min: 0.5 } : typ === 'Haltestelle mit Veloumfahrung' ? { wert: 0.5, min: 0.3 }
      : { wert: 0.3, min: 0.3 }
    return band(t, v, hsQ)
  }
  // Ein- und Ausstieg ohne Wartehalle: Perron mindestens 2,00 m (Masterplan S. 65)
  if (t.art === 'HaltEinstieg') return band(t, { wert: 2.0, min: 2.0 }, hsQ)
  if (t.art === 'Haltestelle') {
    // Wartebereich mit Wartehalle ≥ 3,10, ohne Wartehalle ≥ 2,00 (HS 1, S. 65; HS 4, S. 71)
    if (bildVon(t) === 'ohneWartehalle') return band(t, { wert: 2.0, min: 2.0 }, hsQ)
    if (stadt === 'luzern') return band(t, vorgabe('Haltestelle', stadt)!, QL)
    return band(t, { wert: 3.1, min: 3.1 }, hsQ)
  }
  if (t.art === 'Fahrspur') {
    // Grundwert der Stadt (Luzern 3,25 / min. 3,00), sonst Bern; neben einem Radweg 3,25 (Bern Q 2a/2b);
    // mit Lastwagen oder Bus der Lichtraum, wenn er grösser ist
    const v = vorgabe('Fahrspur', stadt)!
    const grund = Math.max(v.wert, umfeld.radweg ? 3.25 : 0)
    const fz = bildVon(t) as 'auto' | 'lastwagen' | 'bus'
    const lr = fz === 'auto' ? 0 : lichtraum(fz, umfeld.kmh ?? NaN)
    return band(t, { wert: Math.max(grund, lr), min: v.min ?? 3.0 }, lr > grund ? LICHTRAUM_QUELLE : v.quelle)
  }
  if (t.art === 'Trottoir') {
    if (stadt === 'luzern') {
      // Kanton Luzern (Dok. 45/51): 2,50 mit Velostreifen/Radweg oder unter Tempo 50, sonst 3,00; Stadt ≥ 2,00
      const wert = (umfeld.kmh ?? 0) >= 50 && !umfeld.velo ? 3.0 : 2.5
      return band(t, { wert, min: 2.0 }, FUSS_QUELLE.luzern)
    }
    const n = umfeld.fussnetz && FUSSNETZ[umfeld.fussnetz]?.stadt === stadt ? FUSSNETZ[umfeld.fussnetz] : undefined
    // Hinter einer Haltestelle: 2,50 m, mindestens 2,00 m (HS 1–4); verlangt das Fussverkehrsnetz mehr, gilt dieses
    if (halt?.hinter && (!n || n.wert <= 2.5)) return band(t, { wert: 2.5, min: Math.max(2.0, n?.min ?? 0) }, `${hsQ} (Trottoir hinter der Haltestelle)`)
    if (!n) return { status: Number.isFinite(t.breite) ? 'keine Vorgabe' : 'leer' }
    return band(t, { wert: n.wert, min: n.min }, FUSS_QUELLE[stadt])
  }
  if (t.art === 'Gemeinsam') {
    const g = gemeinsamVorgabe(umfeld)
    if (!g) return { status: Number.isFinite(t.breite) ? 'keine Vorgabe' : 'leer' }
    return band(t, g, g.quelle)
  }
  if (t.art === 'Tram') {
    const q = umfeld.einbahn ? 'eigene Herleitung (Einbahn mit Gleis)' : RICHTWERT_QUELLE
    return band(t, { wert: umfeld.einbahn ? 3.25 : 3.0, min: TRAM_LICHTRAUM_M }, stadt === 'bern' ? q : ersatz(q))
  }
  // Schräg- und Querparkierung: die Vorgabe gilt der Längsparkierung; die Tiefe ist gemessen bzw. angenommen
  if (t.art === 'Parkierung' && t.parkart) return { status: Number.isFinite(t.breite) ? 'keine Vorgabe' : 'leer' }
  const v = vorgabe(t.art, stadt)
  if (!v) return { status: Number.isFinite(t.breite) ? 'keine Vorgabe' : 'leer' }
  return band(t, v, v.quelle)
}

// Prüfung als Satz für Liste und Bericht (z. B. «✓ Richtwert 3,00 m», «Zu schmal · Vorgabe 2,50 m»).
export function pruefungText(t: Teil, p: TeilPruefung): string {
  const text = pruefungTextRoh(t, p)
  return p.hinweis ? `${text} · ${p.hinweis}` : text
}
function pruefungTextRoh(t: Teil, p: TeilPruefung): string {
  if (t.art === 'Gruen') return 'ausserhalb der Fahrbahn, keine Vorgabe'
  if (t.art === 'Parkierung' && t.parkart) {
    const normal = t.parkart === 'quer' ? 'senkrecht 5,00 m' : t.parkart === 'schraeg' && t.winkel ? `schräg ${t.winkel}° ${numDE(PARK_WINKEL_TIEFE[t.winkel], 2)} m`
      : 'schräg 60° 5,25 m, 45° 4,90 m, senkrecht 5,00 m'
    return t.angenommen ? `Tiefe nach den Normalien der Stadt Bern angenommen (in den Daten nicht enthalten; ${normal}), keine Vorgabe`
      : `${t.tiefeGemessen ? 'Tiefe aus den Parkfeldern gemessen, ' : ''}keine Vorgabe (Normalien Stadt Bern: ${normal})`
  }
  if (t.art === 'Haltestelle' && p.soll != null) {
    const v = `Vorgabe mindestens ${numDE(p.soll, 2)} m für ${bildVon(t) === 'ohneWartehalle' ? 'den Warteraum ohne Wartehalle' : 'Wartehalle und Warteraum'} (${p.quelle})`
    return p.status === 'ok' ? `✓ ${v}` : p.status === 'leer' ? `Breite fehlt · ${v}` : `Zu schmal · ${v}`
  }
  if (t.art === 'Trottoir') {
    if (p.soll == null) return 'Vorgabe nach Fussverkehrsnetz bzw. Bedeutung: oben wählen'
    const v = (p.min != null && p.min < p.soll - 1e-9 ? `Richtwert ${numDE(p.soll, 2)} m, mindestens ${numDE(p.min, 2)} m`
      : `Vorgabe mindestens ${numDE(p.soll, 2)} m`) + ` (${p.quelle})`
    return p.status === 'ok' ? `✓ ${v}` : p.status === 'leer' ? `Breite fehlt · ${v}`
      : p.status === 'unter Richtwert' ? `Unter dem Richtwert · ${v}` : `Zu schmal · ${v}`
  }
  if (p.soll == null) return p.status === 'leer' ? 'Breite fehlt' : 'keine Vorgabe'
  const velo = t.art === 'Velostreifen' || t.art === 'Radweg' || t.art === 'Velostrasse' || istWeg(t)
  const quelle = p.quelle && p.quelle !== RICHTWERT_QUELLE ? ` (${p.quelle})` : ''
  const vorgabe = (p.max != null ? `Vorgabe ${numDE(p.min ?? p.soll, 2)}–${numDE(p.max, 2)} m`
    : `${velo ? 'Vorgabe' : 'Richtwert'} ${numDE(p.soll, 2)} m${p.min != null && p.min < p.soll - 1e-9 ? `, mindestens ${numDE(p.min, 2)} m` : ''}`) + quelle
  if (p.status === 'ok') return `✓ ${vorgabe}`
  if (p.status === 'leer') return `Breite fehlt · ${vorgabe}`
  return `${p.status === 'zu schmal' ? 'Zu schmal' : p.status === 'zu breit' ? 'Zu breit' : 'Unter dem Richtwert'} · ${vorgabe}`
}

// Vorbelegte Breite eines neuen oder umgestellten Teils: Vorgabe, sonst STANDARD_BREITE.
export function standardBreite(t: Teil, routentyp: Routentyp, breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>, umfeld: Umfeld = {}): number {
  return pruefeTeil({ ...t, breite: NaN }, routentyp, breiten, umfeld).soll ?? STANDARD_BREITE[t.art] ?? NaN
}

// Bedingungen der Kernfahrbahn (siehe Kopf). Leer, wenn keine Kernfahrbahn in den Teilen steht
// oder alles passt; sonst je Befund ein Satz. `streng` = nicht zulässig (sonst nur Hinweis).
export interface KernBefund { text: string; streng: boolean }
export function pruefeKernfahrbahn(s: Section, teile: Teil[], stadt: Stadt = 'bern'): KernBefund[] {
  const n = teile.filter(t => t.art === 'Kernfahrbahn').length
  if (!n) return []
  const b: KernBefund[] = []
  if (s.richtung === 'eine') b.push({ text: 'Auf der Einbahn gibt es keine Kernfahrbahn: Sie teilt die Mitte zwischen zwei Richtungen.', streng: true })
  const fa = formJeSeite(teile, 'A'), fb = formJeSeite(teile, 'B')
  if (fa?.ist !== 'Radstreifen' || (s.richtung === 'beide' && fb?.ist !== 'Radstreifen'))   // formJeSeite liefert für Velostreifen immer «Radstreifen»
    b.push({ text: 'Eine Kernfahrbahn braucht auf beiden Seiten einen Velostreifen.', streng: true })
  if (teile.some(t => t.art === 'Tram'))
    b.push({ text: 'Mit Tramgleis prüfen: Im Kern bleibt zwischen Schiene und Velostreifen wenig Platz.', streng: false })
  if (n > 1 || teile.some(t => t.art === 'Fahrspur' || t.art === 'Gemeinsam'))
    b.push({ text: 'Die Kernfahrbahn ersetzt die Fahrspuren beider Richtungen; es braucht nur eine und keine Fahrspur daneben.', streng: true })
  // Grenzen je Stadt: Bern (Masterplan Q 5), Zürich (Velostandards S. 45: nur Tempo 30; Kern 4,50 bis
  // 5 000 DTV, Kern 5,20 bis 7 500 DTV), Basel (Standards FVV: nicht ab 7 500 Fz/Tag), Luzern (Stadt Q5:
  // DTV unter 10 000; Kanton: Tempo 30 empfohlen)
  const dtvFehlt = (grenze: string) => b.push({ text: `DTV fehlt: Die Grenze (${grenze}) lässt sich nicht prüfen.`, streng: false })
  if (stadt === 'zurich') {
    const kern = Math.max(0, ...teile.filter(t => t.art === 'Kernfahrbahn').map(t => (Number.isFinite(t.breite) ? t.breite : 0)))
    const grenze = kern >= 5.2 - 1e-9 ? 7500 : 5000
    if (!Number.isFinite(s.dtv)) dtvFehlt('Kern 4,50 bis 5 000, Kern 5,20 bis 7 500')
    else if (s.dtv > grenze) b.push({ text: `Nicht zulässig über DTV ${grenze === 7500 ? '7 500' : '5 000'}${grenze === 5000 ? ' (mit Kern 5,20 bis 7 500)' : ''}.`, streng: true })
    if (!Number.isFinite(s.speed)) b.push({ text: 'Tempo fehlt: Die Kernfahrbahn ist nur bei Tempo 30 vorgesehen.', streng: false })
    else if (s.speed > 30) b.push({ text: 'Nur bei Tempo 30 vorgesehen.', streng: true })
    return b
  }
  if (stadt === 'basel') {
    if (!Number.isFinite(s.dtv)) dtvFehlt('unter 7 500 Fz/Tag')
    else if (s.dtv >= 7500) b.push({ text: 'Nicht empfohlen ab 7 500 Fahrzeugen pro Tag.', streng: true })
    return b
  }
  if (stadt === 'luzern') {
    if (!Number.isFinite(s.dtv)) dtvFehlt('unter 10 000')
    else if (s.dtv >= KERN_DTV_MAX) b.push({ text: 'Nicht zulässig ab DTV 10 000.', streng: true })
    if (Number.isFinite(s.speed) && s.speed > 30) b.push({ text: 'Der Kanton empfiehlt die Kernfahrbahn bei Tempo 30.', streng: false })
    return b
  }
  if (!Number.isFinite(s.dtv)) b.push({ text: 'DTV fehlt: Die Grenze (unter 10 000, optimal unter 5 000) lässt sich nicht prüfen.', streng: false })
  else if (s.dtv >= KERN_DTV_MAX) b.push({ text: 'Nicht zulässig ab DTV 10 000.', streng: true })
  else if (s.dtv >= KERN_DTV_OPT) b.push({ text: 'DTV über dem Optimalbereich (unter 5 000), aber unter 10 000 zulässig.', streng: false })
  if (!Number.isFinite(s.speed)) b.push({ text: 'Tempo fehlt: Die Grenze (bis 50 km/h) lässt sich nicht prüfen.', streng: false })
  else if (s.speed > KERN_KMH_MAX) b.push({ text: 'Nicht zulässig über Tempo 50.', streng: true })
  return b
}

// Führungsform einer Seite aus der Aufteilung: vom Rand nach innen gelesen. Trottoir und
// Grünstreifen übergehen; Längsparkierung (mit oder ohne Sicherheitsstreifen) merken;
// Veloabstellplatz und Parklet übergehen, sie zählen nicht als Parkierung (kein Dooring);
// dann das erste Teil der Fahrbahn: Velostreifen → Radstreifen, mit
// einer Trennung mit Pfosten direkt daneben → geschützter Radstreifen;
// Radweg → Radweg strassenbegleitend; Velostrasse → Velostrasse; Fahrspur/Tram → Mischverkehr.
export interface SeitenForm { ist: IstFuehrungsform; breite: number; parkenRechts: ParkenRechts; sicherheitsstreifen: boolean }
export function formJeSeite(teile: Teil[], seite: 'A' | 'B'): SeitenForm | null {
  const vomRand = seite === 'A' ? [...teile].reverse() : teile
  let parken = false, sicher = false
  for (let i = 0; i < vomRand.length; i++) {
    const t = vomRand[i]
    // Weg ausserhalb der Fahrbahn: die Führungsform dieser Seite (vom Rand her der erste)
    if (istWeg(t)) return { ist: WEG_FORM[t.art]!, breite: t.breite, parkenRechts: 'nein', sicherheitsstreifen: false }
    if (t.art === 'Trottoir' || t.art === 'Haltestelle' || t.art === 'HaltAbstand' || t.art === 'HaltEinstieg' || t.art === 'Gruen' || t.art === 'Veloabstellplatz' || t.art === 'Parklet') continue
    if (t.art === 'Parkierung' && !parken) { parken = true; continue }
    if (t.art === 'Sicherheitsstreifen' && parken) { sicher = true; continue }
    const parkenRechts: ParkenRechts = parken ? 'ja' : 'nein'
    if (t.art === 'Velostreifen' && vomRand[i + 1]?.art === 'Pfosten')
      return { ist: 'Radweg strassenbegleitend / Geschützter Radstreifen', breite: t.breite, parkenRechts: 'nein', sicherheitsstreifen: false }
    if (t.art === 'Velostreifen') return { ist: 'Radstreifen', breite: t.breite, parkenRechts, sicherheitsstreifen: sicher }
    if (t.art === 'Umweltspur') return { ist: 'Umweltspur', breite: t.breite, parkenRechts, sicherheitsstreifen: sicher }
    if (t.art === 'Velostrasse') return { ist: 'Velostrasse', breite: t.breite, parkenRechts, sicherheitsstreifen: sicher }
    if (t.art === 'Radweg') return { ist: 'Radweg strassenbegleitend / Geschützter Radstreifen', breite: t.breite, parkenRechts: 'nein', sicherheitsstreifen: false }
    if (t.art === 'Fahrspur' || t.art === 'Gemeinsam' || t.art === 'Kernfahrbahn' || t.art === 'Tram')
      return { ist: 'Mischverkehr', breite: NaN, parkenRechts, sicherheitsstreifen: sicher }
    // Sicherheits-/Trennstreifen ohne passendes Nachbarteil: weiterlesen
  }
  return null
}

// Der Abschnitt, wie er mit dieser Aufteilung wäre: Führungsform, Breite, Parkierung und
// Sicherheitsstreifen je Seite aus den Teilen, Tram aus den Teilen; alles Übrige wie heute.
export function abschnittMitAufteilung(s: Section, a: Aufteilung): Section {
  const fa = formJeSeite(a.teile, 'A'), fb = formJeSeite(a.teile, 'B')
  // Basel (VRC-01): ein Velostreifen auf einer Seite, die heute eine Radspur ist, bleibt eine Radspur
  const setze = (f: Seite, x: SeitenForm | null): Seite => (x ? { ...f, ist: x.ist === 'Radstreifen' && f.ist === 'Radspur' ? 'Radspur' : x.ist, breite: x.breite, parkenRechts: x.parkenRechts, parkenSicherheitsstreifen: x.sicherheitsstreifen } : f)
  // Seite mit Haltestelle aus der Planung (seit 20.10.2026): Der Querschnitt zeigt die Haltestelle; Führungsform und
  // Parkierung der Strecke bleiben die von heute, nur der Haltestellentyp ändert
  const mitHalt = (f: Seite, x: SeitenForm | null, typ?: Haltestellentyp): Seite =>
    (typ ? { ...f, haltestellentyp: typ, ohneHaltestelle: false } : setze(f, x))
  const neuA = mitHalt(seiteA(s), fa, a.haltestellentyp?.A), neuB = mitHalt(seiteB(s), fb, a.haltestellentyp?.B)
  const tram = a.teile.some(t => t.art === 'Tram')
  const neu: Section = { ...s, ...neuA, tram, quelle: { ...s.quelle }, ...(a.tempo != null ? { speed: a.tempo } : {}) }
  if (s.richtung === 'beide' && !seitenGleich(neuA, neuB)) neu.gegen = { ...gegenVon(s), ...neuB }
  else delete neu.gegen
  return neu
}

export function bewerteAufteilung(s: Section, a: Aufteilung, city: Stadt, breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>): AbschnittErgebnis {
  return bewerteAbschnitt(abschnittMitAufteilung(s, a), city, breiten)
}

// Startzustand aus dem heutigen Abschnitt: je Seite Parkierung (1,90, aus der Vorbelegung),
// Sicherheitsstreifen (0,80, wenn angegeben), Velostreifen bzw. Radweg mit der heutigen Breite;
// dazwischen die Fahrspuren (eine auf der Einbahn, sonst zwei; mit Tram als Fahrspur mit Gleis),
// die sich den Rest des verfügbaren Masses teilen. Ohne Fahrbahnbreite: Richtwert 3,00 je Spur.
// Reicht der Rest bei Gegenverkehr nicht für zwei Spuren zum Richtwert (unter 6,00 m), ist es
// eine gemeinsame Fahrbahn ohne Mittellinie (Beispiel Manuelstrasse: zwei
// Spuren zu 2,05 m gibt es nicht).
// Ganz aussen die Trottoirs, sobald sie aus der AV gemessen sind (auf 5 cm gerundet).
const trottoir = (m?: number): Teil[] => (m != null && Number.isFinite(m) && m > 0.005 ? [{ art: 'Trottoir', breite: auf5cm(m) }] : [])
// Grünstreifen zwischen Fahrbahn und Trottoir aus der AV (trottoirbreiten, seit 20.10.2026, Spöndlistrasse)
export const gruenAusAv = (m?: number): Teil[] => (m != null && Number.isFinite(m) && m > 0.005 ? [{ art: 'Gruen', breite: auf5cm(m) }] : [])

// Gemessene Trottoirs in eine schon geänderte Aufteilung, die noch keines hat: ganz aussen,
// links Seite B, rechts Seite A. Hat sie schon ein Trottoir, bleibt sie unverändert. Liegt die
// Parkierung einer Seite auf der Trottoirfläche (parkA/parkB) und ist das äusserste Teil dort eine
// Parkierung, kommt sie auf Trottoirniveau und das Trottoir wird um ihre Breite schmaler.
export function mitTrottoirs(a: Aufteilung, tr: { a: number; b: number; parkA?: boolean; parkB?: boolean; gruenA?: number; gruenB?: number }): Aufteilung {
  const mitRaum = a.seitenraum != null && Number.isFinite(a.seitenraum) ? a : { ...a, seitenraum: seitenraumVon(tr) }
  if (a.teile.some(t => t.art === 'Trottoir')) return mitRaum
  const teile = [...a.teile]
  const rand = (i: number, park: boolean | undefined, m: number): number => {
    const t = teile[i]
    if (!park || !Number.isFinite(m) || t?.art !== 'Parkierung' || !Number.isFinite(t.breite)) return m
    teile[i] = { ...t, trottoirniveau: true }
    return Math.max(0, m - t.breite)
  }
  const b = rand(0, tr.parkB, tr.b), r = rand(teile.length - 1, tr.parkA, tr.a)
  return { ...mitRaum, teile: [...trottoir(b), ...gruenAusAv(tr.gruenB), ...teile, ...gruenAusAv(tr.gruenA), ...trottoir(r)] }
}
// Aufteilung mit dem Seitenraum des Abschnitts, wo sie selbst keinen hat (etwa eine Planung, die vor
// dem Feld angelegt wurde): Die Gesamtbreite ist bekannt, sobald die Trottoirs gemessen sind.
export function mitSeitenraum(a: Aufteilung, s: Section): Aufteilung {
  return a.seitenraum != null && Number.isFinite(a.seitenraum) ? a : { ...a, seitenraum: seitenraumVon(s.trottoir) }
}
// Breite ausserhalb der Fahrbahn heute aus den gemessenen Trottoirs (keines gefunden = 0 m)
export const seitenraumVon = (tr?: { a: number; b: number; gruenA?: number; gruenB?: number }): number =>
  (tr ? (Number.isFinite(tr.a) ? auf5cm(tr.a) : 0) + (Number.isFinite(tr.b) ? auf5cm(tr.b) : 0)
    + (tr.gruenA != null && Number.isFinite(tr.a) ? auf5cm(tr.gruenA) : 0) + (tr.gruenB != null && Number.isFinite(tr.b) ? auf5cm(tr.gruenB) : 0) : NaN)

// Einbahn: liegt links (Seite B der Achse) Parkierung? Aus den amtlichen Parkfeldern (parkAnteil, Vorbelegung)
export const einbahnParkLinks = (s: Section): boolean => s.richtung === 'eine' && (s.parkAnteil?.b ?? 0) >= PARK_SCHWELLE
// Ganzer Querschnitt am Luftbild gemessen (Section.gesamtbreite, seit 21.10.2026): die Breite ausserhalb der Fahrbahn ist
// der Rest bis zur Gesamtbreite (statt der gemessenen Trottoirs)
export function startAufteilung(s: Section, stadt: Stadt = 'bern', breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>): Aufteilung {
  let a = mitMarkierung(startAufteilungRoh(s, stadt, breiten), s)
  // Haltestelleninsel: die Insel liegt ausserhalb der Fahrbahn (bis zur Insel); ein Fahrstreifen dahinter (HS 5) zählt zur Fahrbahn;
  // hinter einem Perron (Helvetiaplatz) liegt eine zweite Strasse, die nicht zum Abschnitt gehört. Auch auf der Einbahn (seit 23.10.2026).
  const hsi = !s.querschnittHand ? s.haltestelleninsel : undefined
  if (hsi) a = { ...a, seitenraum: Number.isFinite(a.seitenraum ?? NaN) ? Math.round((a.seitenraum! + auf5cm(hsi.insel)) * 100) / 100 : a.seitenraum,
    fahrbahn: hsi.aussen < HS_UMFAHRUNG_MAX_M || hsi.perron ? a.fahrbahn : Math.round((a.fahrbahn + auf5cm(hsi.aussen)) * 100) / 100 }
  return s.gesamtbreite != null && Number.isFinite(a.fahrbahn) ? { ...a, seitenraum: Math.max(0, Math.round((s.gesamtbreite - a.fahrbahn) * 100) / 100) } : a
}
// Breiten aus den Markierungen im Luftbild (s.markierung, seit 25.10.2026: die Spuren waren gleich
// verteilt, obwohl die eine Spur Richtung B breiter ist): Passt die Zahl der erkannten Stücke zu den Fahrbahnelementen der
// Ausgangslage (ohne versetzte, ohne Parkierung auf Trottoirniveau, ohne Mittelinsel), bekommen sie die Breiten der Stücke in der
// Reihenfolge von links nach rechts. Ein von Hand eingetragener oder gemessener Velostreifen am Rand behält seine Breite; der
// Unterschied geht an das Element daneben. Nicht bei einem von Hand aufgenommenen Querschnitt (querschnittHand des Segments).
// Plausible Breite je Element (sonst ist eher eine Linie falsch erkannt oder verpasst; Kirchenfeldstrasse 307351482: «Radstreifen» 3,26 m)
const MK_PLAUSIBEL: Partial<Record<TeilArt, [number, number]>> = {
  Velostreifen: [1.0, 2.6], Fahrspur: [2.5, 5.5], Tram: [2.8, 5.5], Gemeinsam: [3.0, 7.5], Parkierung: [1.5, 2.6], Umweltspur: [3.0, 5.5],
  Sicherheitsstreifen: [0.3, 1.2], Kernfahrbahn: [3.0, 6.0],
}
// Breiten je Element aus den Querschnitten, deren Zahl Stücke zu den Elementen passt (Median), wenn alle plausibel sind.
// Parkierung am Rand ohne Randlinie (seit 27.10.2026, Beispiel Aargauerstalden 585349949: Längsparkierung ohne Linie,
// erkannt nur die Mittellinie → 2 Stücke für Spur, Spur, Parkierung): Passt kein Querschnitt, aber welche mit einem Stück
// weniger, und liegt am Rand eine Parkierung, wird sie mit ihrer Breite vom Randstück abgezogen. Dann zählen nur Querschnitte,
// in denen jedes Stück glaubhaft ist (Aargauerstalden: 3,15 · 6,74 → 3,15 · 4,84 · 1,90; 7,51 · 2,38 fällt weg).
function markierungBreiten(s: Section, fb: Teil[]): { breiten: number[] | null; erkannt: number; querschnitte: number; unplausibel?: string; parkOhneLinie?: 'a' | 'b' } {
  const m = s.markierung!
  const alle = m.alle?.length ? m.alle : m.breiten.length ? [m.breiten] : []
  let passend = alle.filter(e => e.length === fb.length), parkOhneLinie: 'a' | 'b' | undefined
  const glaubhaft = (e: number[]) => fb.every((t, k) => { const g = MK_PLAUSIBEL[t.art]; return !g || (e[k] >= g[0] && e[k] <= g[1]) })
  if (!passend.length && fb.length >= 2 && !fb.some(t => t.art === 'Mittelinsel')) {
    for (const [k, seite] of [[fb.length - 1, 'a'], [0, 'b']] as const) {
      const t = fb[k]
      if (t.art !== 'Parkierung' || !Number.isFinite(t.breite)) continue
      const geteilt = alle.filter(e => e.length === fb.length - 1)
        .map(e => (k === 0 ? [t.breite, e[0] - t.breite, ...e.slice(1)] : [...e.slice(0, -1), e[e.length - 1] - t.breite, t.breite]))
        .map(e => e.map(x => Math.round(x * 100) / 100)).filter(glaubhaft)
      if (geteilt.length) { passend = geteilt; parkOhneLinie = seite; break }
    }
  }
  if (!passend.length || fb.some(t => t.art === 'Mittelinsel'))
    return { breiten: null, erkannt: m.breiten.length, querschnitte: 0 }
  const median = (xs: number[]) => { const q = [...xs].sort((x, y) => x - y), k = Math.floor(q.length / 2); return q.length % 2 ? q[k] : (q[k - 1] + q[k]) / 2 }
  const br = fb.map((_, k) => Math.round(median(passend.map(e => e[k])) * 100) / 100)
  const falsch = fb.findIndex((t, k) => { const g = MK_PLAUSIBEL[t.art]; return !!g && (br[k] < g[0] || br[k] > g[1]) })
  if (falsch >= 0) return { breiten: null, erkannt: fb.length, querschnitte: passend.length,
    unplausibel: `${TEIL_LABEL[fb[falsch].art]} ${String(br[falsch]).replace('.', ',')} m` }
  return { breiten: br, erkannt: fb.length, querschnitte: passend.length, ...(parkOhneLinie ? { parkOhneLinie } : {}) }
}
// Statusmeldung in Schritt 1, wenn die Luftbild-Stücke nicht zu den Fahrbahnelementen passen (seit 11.11.2026 ausformuliert;
// vorher «Im Luftbild 1, 1, 1, 1, 1, 1 Stücke je Querschnitt erkannt», was ohne Kenntnis des Verfahrens unverständlich war).
// stuecke: Zahl der Stücke je gelesenem Querschnitt; beide: zwei Luftbilder je Stelle (Bern); fb: die Fahrbahnelemente der
// Ausgangslage mit ihren angenommenen Breiten.
export function markierungStatusText(stuecke: number[], beide: boolean, fb: Teil[]): string {
  const n = stuecke.length, stellen = beide ? Math.round(n / 2) : n
  const wo = `An ${n} Querschnitt${n === 1 ? '' : 'en'}${beide ? ` (${stellen} Stelle${stellen === 1 ? '' : 'n'}, je 2 Luftbilder)` : ''}`
  const linien = stuecke.map(x => Math.max(0, x - 1)), lmin = Math.min(...linien), lmax = Math.max(...linien)
  const gefunden = lmax === 0 ? `${wo} wurden keine Linien erkannt: die Fahrbahn ist jeweils ein Stück.`
    : `${wo} wurden ${lmin === lmax ? `${lmax}` : `${lmin} bis ${lmax}`} Linien erkannt (${stuecke.join(', ')} Stücke), aber an keinem passt die Zahl zu den Elementen.`
  const m = (v: number) => (Number.isFinite(v) ? `${v.toFixed(2).replace('.', ',')} m` : 'offen')
  const namen = fb.map(t => TEIL_LABEL[t.art]).join(', ')
  const breiten = fb.map(t => `${TEIL_LABEL[t.art]} ${m(t.breite)}`).join(', ')
  return `${gefunden} Die Ausgangslage hat ${fb.length} Fahrbahnelement${fb.length === 1 ? '' : 'e'} (${namen}); die Breiten sind darum Annahmen: ${breiten}. `
    + 'Mögliche Gründe: Parkfelder ohne Randlinie, Linien im Schatten oder verdeckt, oder Parkierung bzw. Velostreifen sind im Reiter «Bewerten» anders erfasst als vor Ort.'
}
export function markierungPasst(s: Section, a: Aufteilung): { passt: boolean; erkannt: number; erwartet: number; querschnitte: number; unplausibel?: string; parkOhneLinie?: 'a' | 'b' } | null {
  if (!s.markierung || s.querschnittHand) return null
  const fb = a.teile.filter(t => istFahrbahnTeil(t) && !t.versetzt)
  const r = markierungBreiten(s, fb)
  return { passt: !!r.breiten, erkannt: r.erkannt, erwartet: fb.length, querschnitte: r.querschnitte, ...(r.unplausibel ? { unplausibel: r.unplausibel } : {}),
    ...(r.parkOhneLinie ? { parkOhneLinie: r.parkOhneLinie } : {}) }
}
const RUND_REST_MAX_M = 0.5
// Übliche Breiten markierter Velostreifen: Vorschlag für erkannte Streifen und Auswahl im Breitenfeld
export const VELOSTREIFEN_UEBLICH = [1.5, 1.8, 2.0, 2.2, 2.5]
const uebliches = (m: number): number => VELOSTREIFEN_UEBLICH.reduce((best, x) => (Math.abs(x - m) < Math.abs(best - m) ? x : best))
const SPUR_ARTEN = new Set<TeilArt>(['Fahrspur', 'Tram', 'Gemeinsam', 'Kernfahrbahn', 'Umweltspur'])
function mitMarkierung(a: Aufteilung, s: Section): Aufteilung {
  if (!s.markierung || s.querschnittHand) return a
  const r = markierungBreiten(s, a.teile.filter(t => istFahrbahnTeil(t) && !t.versetzt))
  if (!r.breiten) return a
  const br = [...r.breiten]
  const idx = a.teile.map((t, i) => (istFahrbahnTeil(t) && !t.versetzt ? i : -1)).filter(i => i >= 0)
  // gemessener bzw. von Hand eingetragener Velostreifen am Rand: Breite bleibt, Unterschied ans Element daneben
  const fest = (q?: Quelle) => q === 'gemessen' || q === 'manuell'
  const rand: [number, number, Quelle | undefined][] = [[0, 1, s.richtung === 'beide' ? (s.gegen?.quelle.breite ?? s.quelle.breite) : undefined],
    [idx.length - 1, idx.length - 2, s.quelle.breite]]
  const behalten = new Set<number>()   // Breiten, die nicht aus dem Luftbild kommen (gemessen, von Hand, Parkierung ohne Linie)
  for (const [k, nb, q] of rand) {
    const t = a.teile[idx[k]]
    if (idx.length < 2 || t.art !== 'Velostreifen' || !fest(q) || !Number.isFinite(t.breite)) continue
    br[nb] = Math.round((br[nb] + br[k] - t.breite) * 100) / 100; br[k] = t.breite; behalten.add(k)
  }
  if (r.parkOhneLinie) behalten.add(r.parkOhneLinie === 'a' ? idx.length - 1 : 0)
  // Auf 5 cm (seit 27.10.2026: «3,18 und 4,82 vorgeschlagen, gemessen 3,20 und 4,90»; die Erkennung
  // ist nicht zentimetergenau), Velostreifen auf das nächste übliche Mass (VELOSTREIFEN_UEBLICH); der Rest bis zur Fahrbahnbreite an
  // eine Spur: neben der Parkierung ohne Linie, sonst die breiteste (dort 10,00 − 1,90 − 3,20 = 4,90). Nur bei kleinem Rest (bis
  // RUND_REST_MAX_M), sonst stimmt die Fahrbahn nicht.
  for (let k = 0; k < br.length; k++) {
    if (behalten.has(k)) continue
    br[k] = a.teile[idx[k]].art === 'Velostreifen' ? uebliches(br[k]) : auf5cm(br[k])
  }
  const rest = Math.round((s.fahrbahnbreite - br.reduce((m, x) => m + x, 0)) * 100) / 100
  if (Number.isFinite(rest) && rest !== 0 && Math.abs(rest) <= RUND_REST_MAX_M) {
    const spur = (k: number) => !behalten.has(k) && SPUR_ARTEN.has(a.teile[idx[k]].art)
    const nb = r.parkOhneLinie === 'a' ? idx.length - 2 : r.parkOhneLinie === 'b' ? 1 : -1
    const ziel = nb >= 0 && spur(nb) ? nb : br.reduce((best, x, k) => (spur(k) && (best < 0 || x > br[best]) ? k : best), -1)
    if (ziel >= 0) br[ziel] = Math.round((br[ziel] + rest) * 100) / 100
  }
  const teile = a.teile.map((t, i) => { const k = idx.indexOf(i); return k < 0 ? t : { ...t, breite: br[k], angenommen: undefined, ausLuftbild: true } })
  return { ...a, teile }
}
function startAufteilungRoh(s: Section, stadt: Stadt, breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>): Aufteilung {
  // Von Hand aufgenommen (Querschnitt von heute des Segments, seit 14.11.2026 nur noch je Segment): dieser Querschnitt ist die
  // Ausgangslage
  if (s.querschnittHand) {
    const q = s.querschnittHand
    return { fahrbahn: q.fahrbahn, teile: q.teile.map(t => ({ ...t })), seitenraum: q.seitenraum,
      ...(s.fussnetzGeoportal ? { fussnetz: s.fussnetzGeoportal, fussnetzQuelle: 'geoportal' as const } : {}) }
  }
  // Parkierung auf der Trottoirfläche (s.trottoir.parkA/parkB, Kanzleistrasse): auf Trottoirniveau,
  // ausserhalb der Fahrbahn; das gemessene Trottoir enthält sie, es wird um ihre Breite schmaler.
  const pBreite = vorgabe('Parkierung', stadt)!.wert
  // Schräg- und Querparkierung mit der Tiefe aus den Parkfeldern (parkierungTiefe); Längsparkierung mit der Vorgabe
  const quer = (seite: 'a' | 'b') => { const pt = s.parkTiefe?.[seite]; return pt && pt.art !== 'laengs' ? pt : undefined }
  // Längsparkierung aus den Parkfeldern am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4): die angesetzte Breite nach der Parkregel
  // (Feld schmaler als die Regelbreite, Bern 1,90 m: zur Fahrbahn hin ergänzt; breitere Felder bleiben), dazu die erfasste Feldtiefe
  // (parkFeld); ohne Felder am Bord wie bisher die Vorgabe
  const laengsAmBord = (seite: 'a' | 'b') => {
    const pt = s.parkTiefe?.[seite]
    return pt && pt.art === 'laengs' && pt.angesetzt != null && Number.isFinite(pt.angesetzt) && pt.angesetzt > 0 && Number.isFinite(pt.tiefe)
      ? { erfasst: pt.tiefe, angesetzt: pt.angesetzt } : undefined
  }
  const parkTeil = (seite: 'a' | 'b', trottoirniveau: boolean): Teil => {
    const pt = quer(seite), lb = laengsAmBord(seite)
    return { art: 'Parkierung', breite: pt?.tiefe ?? lb?.angesetzt ?? pBreite, ...(pt ? { parkart: pt.art as 'schraeg' | 'quer' | 'tief' } : {}),
      ...(lb && !pt ? { parkFeld: lb } : {}),
      ...(pt?.winkel ? { winkel: pt.winkel } : {}), ...(pt?.angenommen ? { angenommen: true } : pt ? { tiefeGemessen: true } : {}), ...(trottoirniveau ? { trottoirniveau: true } : {}),
      ...(versetzt === seite ? { versetzt: true } : {}) }
  }
  const pTiefe = (seite: 'a' | 'b') => quer(seite)?.tiefe ?? laengsAmBord(seite)?.angesetzt ?? pBreite
  const parkHat = (f: Seite) => f.parkenRechts === 'ja' && f.ist !== 'Radweg strassenbegleitend / Geschützter Radstreifen'
  // Velo- und Motorradfelder (s.zweirad, Bern, seit 23.10.2026): wo keine Autoparkierung steht, als Zweiradabstellplatz am
  // Rand, mit der gemessenen Tiefe; auf der Trottoirfläche als «auf Trottoirniveau» (ausserhalb der Fahrbahn)
  const zweiradTeil = (seite: 'a' | 'b'): Teil[] => {
    const z = s.zweirad?.[seite]
    return z ? [{ art: 'Veloabstellplatz', breite: auf5cm(z.tiefe), ...(z.trottoir ? { trottoirniveau: true } : {}) }] : []
  }
  // Versetzte Parkierung (parkierungVersetzt): nur wenn gegenüber auch Parkierung steht
  const versetzt = s.parkVersetzt && s.richtung === 'beide' && parkHat(seiteA(s)) && parkHat(seiteB(s)) ? s.parkVersetzt : undefined
  const aufTr = (f: Seite, park?: boolean, m?: number) => !!park && parkHat(f) && m != null && Number.isFinite(m)
  const trA = aufTr(seiteA(s), s.trottoir?.parkA, s.trottoir?.a)
  const trB = s.richtung === 'eine' ? !!s.trottoir?.parkB && einbahnParkLinks(s) && Number.isFinite(s.trottoir?.b ?? NaN)
    : aufTr(seiteB(s), s.trottoir?.parkB, s.trottoir?.b)
  // Breite heute unbekannt: Vorgabe, als angenommen gekennzeichnet (siehe velo unten)
  const wegTeil = (f: Seite, b: number): Teil => {
    const art = WEG_TEIL[f.ist as IstFuehrungsform]!
    return Number.isFinite(b) ? { art, breite: b }
      : { art, breite: sollBreite(f.ist as IstFuehrungsform, s.routentyp || 'Velohauptroute', breiten?.[f.ist as IstFuehrungsform]) ?? NaN, angenommen: true }
  }
  // Weg ohne Fahrbahn (OSM-Rad-/Fussweg, Beispiel Familienspaziergang): nur der Weg selbst; seine
  // Breite ist die Breite der Führungsform oder die gemessene «Fahrbahnbreite» (= Wegfläche der AV)
  if (s.ohneFahrbahn && WEG_TEIL[seiteA(s).ist as IstFuehrungsform]) {
    const a = seiteA(s), b = seiteB(s)
    const breite = Number.isFinite(a.breite) ? a.breite : s.fahrbahnbreite
    const teile = [wegTeil(a, breite)]
    if (s.richtung === 'beide' && b.ist !== a.ist && WEG_TEIL[b.ist as IstFuehrungsform]) teile.unshift(wegTeil(b, b.breite))
    const netz: Partial<Aufteilung> = s.fussnetzGeoportal ? { fussnetz: s.fussnetzGeoportal, fussnetzQuelle: 'geoportal' } : {}
    return { fahrbahn: 0, teile, seitenraum: teile.reduce((m, t) => m + (Number.isFinite(t.breite) ? t.breite : 0), 0), ...netz }
  }
  const rand = (f: Seite, aufTrottoir: boolean, seite: 'a' | 'b'): Teil[] => {
    const t: Teil[] = []
    // Weg ausserhalb der Fahrbahn (abgesetzter Radweg, Fuss-/Radweg …): ganz aussen auf dieser Seite
    if (WEG_TEIL[f.ist as IstFuehrungsform]) t.push(wegTeil(f, f.breite))
    const radweg = f.ist === 'Radweg strassenbegleitend / Geschützter Radstreifen'
    if (parkHat(f)) {
      t.push(parkTeil(seite, aufTrottoir))
      if (f.parkenSicherheitsstreifen) t.push({ art: 'Sicherheitsstreifen', breite: vorgabe('Sicherheitsstreifen', stadt)!.wert,
        ...(versetzt === seite ? { versetzt: true } : {}) })
    } else t.push(...zweiradTeil(seite))
    // Breite heute unbekannt (online oft: OSM ohne Breite, nicht gemessen): Vorgabe einsetzen und als
    // angenommen kennzeichnen. Vorher zählte sie als 0 m, und die Fahrspuren bekamen den ganzen Rest
    // (Laubeggstrasse: 2 × 4,90 m statt Velostreifen + 2 Spuren).
    const velo = (art: 'Velostreifen' | 'Radweg', ist: IstFuehrungsform): Teil => (Number.isFinite(f.breite) ? { art, breite: f.breite }
      : { art, breite: sollBreite(ist, s.routentyp || 'Velohauptroute', breiten?.[ist]) ?? NaN, angenommen: true })
    if (f.ist === 'Radstreifen' || f.ist === 'Einbahn Velogegenverkehr mit Markierung') t.push(velo('Velostreifen', 'Radstreifen'))
    if (f.ist === 'Radspur') t.push(velo('Velostreifen', 'Radspur'))   // Basel: Radspur als (überbreiter) Velostreifen
    // Umweltspur (Q 4): Bus und Velo gemeinsam am Rand der Seite (seit 21.10.2026)
    if (f.ist === 'Umweltspur') t.push(Number.isFinite(f.breite) ? { art: 'Umweltspur', breite: f.breite }
      : { art: 'Umweltspur', breite: sollBreite('Umweltspur', s.routentyp || 'Velohauptroute', breiten?.Umweltspur) ?? NaN, angenommen: true })
    if (radweg) { t.push(velo('Radweg', f.ist as IstFuehrungsform)); t.push({ art: 'Trennstreifen', breite: vorgabe('Trennstreifen', stadt)!.wert }) }
    return t
  }
  // Trottoirs aus der AV (s.trottoir), sobald gemessen: ausserhalb der Fahrbahn, ganz aussen.
  const ohnePark = (m: number | undefined, ja: boolean, seite: 'a' | 'b') => {
    let r = ja ? Math.max(0, m! - pTiefe(seite)) : m
    // Zweiradfelder auf der Trottoirfläche: ihre Tiefe vom Trottoir abziehen (wie die Parkierung auf Trottoirniveau)
    const z = s.zweirad?.[seite]
    if (!ja && z?.trottoir && !parkHat(seite === 'a' ? seiteA(s) : seiteB(s)) && r != null && Number.isFinite(r)) r = Math.max(0, r - z.tiefe)
    // paralleler Radweg auf der Trottoirfläche (trottoir.wegA/B): seine Breite vom gemessenen Trottoir abziehen
    const f = seite === 'a' ? seiteA(s) : seiteB(s), wegDa = seite === 'a' ? s.trottoir?.wegA : s.trottoir?.wegB
    if (wegDa && r != null && Number.isFinite(r) && WEG_TEIL[f.ist as IstFuehrungsform] && Number.isFinite(f.breite)) r = Math.max(0, r - f.breite)
    return r
  }
  // Einbahn (nur Seite A): links kein Velostreifen; Parkierung links nur, wenn die amtlichen Parkfelder dort
  // eine zeigen (vorher stand die Seite A gespiegelt auch links, samt Velostreifen)
  // Haltestelleninsel (seit 21.10.2026): auf ihrer Seite vom Rand her Streifen (Veloumfahrung bzw. Fahrspur) und Insel
  // (Wartebereich) statt Parkierung und Velostreifen; die Fahrbahn (s.fahrbahnbreite) reicht bis zur Insel
  const hsiStreifen = new Set<Teil>()
  const hsiTeile = (seite: 'a' | 'b'): Teil[] | null => {
    const h = s.haltestelleninsel
    if (!h || h.seite !== seite) return null
    // Perron (Helvetiaplatz): nur der Wartebereich; die Strasse dahinter gehört nicht zum Abschnitt
    if (h.perron) return [{ art: 'Haltestelle', breite: auf5cm(h.insel) }]
    const streifen: Teil = h.aussen < HS_UMFAHRUNG_MAX_M ? { art: 'RadwegAbgesetzt', breite: auf5cm(h.aussen) }
      : { art: 'Fahrspur', breite: auf5cm(h.aussen), richtung: seite === 'a' ? 'A' : 'B' }
    hsiStreifen.add(streifen)
    // Insel nur Ein- und Ausstieg (Perron ohne Wartehalle, Masterplan S. 65 «Wartehalle hinter Veloumfahrung»), wenn OSM die
    // Wartehalle nicht auf der Insel zeigt; ohne Angabe in OSM, wenn sie schmaler ist als HS_INSEL_WARTEHALLE_MIN_M
    return [streifen, { art: inselOhneHalle(h) ? 'HaltEinstieg' : 'Haltestelle', breite: auf5cm(h.insel) }]
  }
  // Wartebereich auf der Fläche am Rand statt Trottoir (Beispiel Monbijoustrasse): hinter der Veloumfahrung,
  // wenn die Insel nur Ein- und Ausstieg ist; auf der Seite einer Kap- bzw. Fahrbahnhaltestelle an der Haltestelle selbst
  // (Querschnitt durch die Haltestelleninsel oder Haltestellenbereich)
  const KAP_TYPEN: Haltestellentyp[] = ['Kaphaltestelle', 'Fahrbahnhaltestelle Bus', 'Fahrbahnhaltestelle', 'Kap', 'Fahrbahnhaltestelle mit Veloführung auf Fahrbahn']
  const wartenAmRand = (seite: 'a' | 'b'): boolean => {
    const h = s.haltestelleninsel
    const f = seite === 'a' ? seiteA(s) : seiteB(s)
    // Insel ohne Wartehalle: gewartet wird hinter der Veloumfahrung (auch wenn OSM das Häuschen dort nicht kennt)
    if (h && h.seite === seite) return h.aussen < HS_UMFAHRUNG_MAX_M && inselOhneHalle(h)
    return (!!h || !!s.haltestellenbereich) && s.oevAngebot !== 'keine' && !f.ohneHaltestelle && KAP_TYPEN.includes(f.haltestellentyp)
  }
  const rand0 = (seite: 'a' | 'b', m?: number): Teil[] => (wartenAmRand(seite) && m != null && Number.isFinite(m) && m > 0.005
    ? [{ art: 'Haltestelle', breite: auf5cm(m) }] : trottoir(m))
  const links = [...rand0('b', ohnePark(s.trottoir?.b, trB, 'b')), ...gruenAusAv(s.trottoir?.gruenB), ...(s.richtung === 'eine'
    ? hsiTeile('b') ?? (einbahnParkLinks(s) ? [parkTeil('b', trB)] : zweiradTeil('b'))
    : hsiTeile('b') ?? rand(seiteB(s), trB, 'b'))]
  const rechts = [...(hsiTeile('a')?.reverse() ?? rand(seiteA(s), trA, 'a').reverse()), ...gruenAusAv(s.trottoir?.gruenA),
    ...rand0('a', ohnePark(s.trottoir?.a, trA, 'a'))]
  // Fahrspuren aus OSM (s.spuren, lanes/turn:lanes; Beispiel Kirchenfeldstrasse: eine Spur Richtung B,
  // zwei Richtung A mit «←» und «↑→»): Anzahl je Seite und Pfeile; sonst eine auf der Einbahn, zwei bei Gegenverkehr
  // Eine Richtung ohne Spur (alle Spuren in der anderen, Kirchenfeldstrasse 1349754377) ist erlaubt, nicht aber gar keine
  const osm = s.spuren && (s.richtung === 'eine' ? s.spuren.a.length > 0 : s.spuren.a.length + s.spuren.b.length > 0) ? s.spuren : undefined
  // Einbahn mit Bus bzw. Tram in der Gegenrichtung (s.oevGegen, Helvetiaplatz): dazu eine Gegenspur in Richtung B
  const gegenOev = s.richtung === 'eine' && !!s.oevGegen
  // Umweltspur mit Busspur in OSM (lanes:bus): sie ist eine der Spuren der Seite und ersetzt die äusserste
  const busWeg = { a: osm && (s.spuren?.busA ?? 0) >= 1 && seiteA(s).ist === 'Umweltspur' ? 1 : 0,
    b: osm && s.richtung === 'beide' && (s.spuren?.busB ?? 0) >= 1 && seiteB(s).ist === 'Umweltspur' ? 1 : 0 }
  const nSpuren = (osm ? (osm.a.length ? Math.max(1, osm.a.length - busWeg.a) : 0) + (s.richtung === 'eine' ? 0 : Math.max(0, osm.b.length - busWeg.b))
    : s.richtung === 'eine' ? 1 : 2) + (gegenOev ? 1 : 0)
  const mitPfeil = !!osm && [...osm.a, ...osm.b].some(m => m !== 'keine')
  // Spuren je Seite in der Reihenfolge der Skizze (links Rand B, rechts Rand A): Seite B kommt entgegen, ihre linke
  // Spur liegt zur Mitte hin; das Tram fährt auf der innersten Spur jeder Richtung
  const spurenMit = (breite: number, art: TeilArt): { b: Teil[]; a: Teil[] } => {
    const gegen: Teil[] = gegenOev ? [{ art, breite, richtung: 'B', ...(art === 'Tram' ? {} : { bild: 'bus' as const }) }] : []
    // V2 (14.11.2026, Entscheid des Nutzers): Gegenverkehr ohne OSM-Spuren wie lanes=2, je eine Spur B und A mit Richtung (die Pläne
    // zeichnen dazwischen die Mittellinie, Laubeggstrasse); nennt OSM lane_markings=no (s.ohneMarkierung), ohne Richtung wie bisher
    if (!osm && s.richtung !== 'eine' && !s.ohneMarkierung && nSpuren - gegen.length === 2)
      return { b: [{ art, breite, richtung: 'B' }], a: [{ art, breite, richtung: 'A' }] }
    if (!osm) return { b: gegen, a: Array.from({ length: nSpuren - gegen.length }, () => ({ art, breite })) }
    const spur = (m: Markierung, r: 'A' | 'B', innen: boolean): Teil => ({ art: art === 'Tram' && !innen ? 'Fahrspur' : art, breite,
      ...(s.richtung === 'eine' && !gegenOev ? {} : { richtung: r }), ...(m !== 'keine' ? { markierung: m } : {}) })
    // die äusserste Spur der Seite (B: letzte in Fahrtrichtung = erste in der Skizze; A: letzte) weicht der Umweltspur
    const bs = osm.b.map((m, k) => spur(m, 'B', k === 0)).reverse().slice(busWeg.b)
    const as = osm.a.map((m, k) => spur(m, 'A', k === 0)).slice(0, osm.a.length - (osm.a.length > busWeg.a ? busWeg.a : 0))
    return { b: s.richtung === 'eine' ? gegen : bs, a: as }
  }
  // Mehr als zwei Spuren: der Rundungsrest (auf 5 cm) auf die erste Spur, damit die Bilanz aufgeht
  const mitRest = (sp: { b: Teil[]; a: Teil[] }, verfuegbar: number): { b: Teil[]; a: Teil[] } => {
    const alle = [...sp.b, ...sp.a]
    if (!osm || alle.length < 3 || !Number.isFinite(verfuegbar)) return sp
    const erste = { ...alle[0], breite: auf5cm(verfuegbar - alle.slice(1).reduce((m, t) => m + t.breite, 0)) }
    return sp.b.length ? { b: [erste, ...sp.b.slice(1)], a: sp.a } : { b: [], a: [erste, ...sp.a.slice(1)] }
  }
  // Heute ausserhalb der Fahrbahn: Trottoirs aus der AV und die Wege daneben (sonst Fehlmass in der Bilanz)
  const wege = [...links, ...rechts].filter(istWeg).reduce((m, x) => m + (Number.isFinite(x.breite) ? x.breite : 0), 0)
  const seitenraum = seitenraumVon(s.trottoir) + wege
  // Fussverkehrsnetz aus dem Geoportal, sobald geladen (Trottoir-Vorgabe)
  const netz: Partial<Aufteilung> = s.fussnetzGeoportal ? { fussnetz: s.fussnetzGeoportal, fussnetzQuelle: 'geoportal' } : {}
  const art: TeilArt = s.tram ? 'Tram' : 'Fahrspur'
  const belegt = [...links, ...rechts].filter(t => istFahrbahnTeil(t) && !t.versetzt && !hsiStreifen.has(t)).reduce((m, t) => m + (Number.isFinite(t.breite) ? t.breite : 0), 0)
  const rest = Number.isFinite(s.fahrbahnbreite) ? Math.max(0, s.fahrbahnbreite - belegt) : NaN
  // Mittelinsel aus der AV (Teil der Fahrbahn): Ausgangslage im Querschnitt durch die
  // Insel — Fahrbahn von Bord zu Bord samt Insel, je eine Fahrspur links und rechts davon. Seit 14.11.2026 nicht mehr für eine
  // Schutzinsel (bis SCHUTZINSEL_MAX_M): sie ist eine punktuelle Engstelle, der Normalquerschnitt hat die Fahrbahn des Medians
  const mi = inselImNormalquerschnitt(s) ? s.mittelinsel : null
  if (mi && s.richtung === 'beide' && seiteA(s).ist !== 'Velostrasse') {
    const fb = mi.fahrbahn
    const jeSpur = auf5cm(Math.max(0, fb - belegt - mi.breite) / nSpuren)
    const sp = osm ? mitRest(spurenMit(jeSpur, art), Math.max(0, fb - belegt - mi.breite)) : { b: [{ art, breite: jeSpur }], a: [{ art, breite: jeSpur }] }
    return { fahrbahn: fb, teile: [...links, ...sp.b, { art: 'Mittelinsel', breite: mi.breite }, ...sp.a, ...rechts], seitenraum, ...netz }
  }
  // Velostrasse: die ganze Fahrbahn zwischen den Rändern (Beispiel Schlösslistrasse: stand als Fahrspur)
  if (seiteA(s).ist === 'Velostrasse' && (s.richtung === 'eine' || seiteB(s).ist === 'Velostrasse')) {
    const b = Number.isFinite(rest) ? auf5cm(rest) : seiteA(s).breite
    const vs: Teil = Number.isFinite(b) ? { art: 'Velostrasse', breite: b }
      : { art: 'Velostrasse', breite: sollBreite('Velostrasse', s.routentyp || 'Velohauptroute', breiten?.Velostrasse) ?? 4.5, angenommen: true }
    return { fahrbahn: s.fahrbahnbreite, teile: [...links, vs, ...rechts], seitenraum, ...netz }
  }
  // keine Fahrbahn ohne Mittellinie, wenn OSM die Spuren samt Busspur nennt (die Umweltspur hat ihre Spur ersetzt)
  if (nSpuren === 2 && !mitPfeil && !busWeg.a && !busWeg.b && s.richtung === 'beide' && art === 'Fahrspur' && rest < 2 * vorgabe('Fahrspur', stadt)!.wert - 1e-9)
    return { fahrbahn: s.fahrbahnbreite, teile: [...links, { art: 'Gemeinsam', breite: auf5cm(rest) }, ...rechts], seitenraum, ...netz }
  // Ohne Fahrbahnbreite der Richtwert (neben einem Radweg 3,25; Tram auf der Einbahn 3,25)
  const umfeld: Umfeld = { kmh: s.speed, einbahn: s.richtung === 'eine', radweg: [...links, ...rechts].some(t => t.art === 'Radweg'), stadt }
  const jeSpur = Number.isFinite(rest) ? auf5cm(rest / nSpuren) : pruefeTeil({ art, breite: NaN }, 'Veloroute', undefined, umfeld).soll!
  const sp = mitRest(spurenMit(jeSpur, art), rest)
  return { fahrbahn: s.fahrbahnbreite, teile: [...links, ...sp.b, ...sp.a, ...rechts], seitenraum, ...netz }
}

// Mittelinsel in der Ausgangslage nur, wenn die Fahrbahn an ihr zum Abschnitt passt (seit 27.10.2026, Beispiel Aargauerstalden
// 585349949: Insel an der Verzweigung, Fahrbahn dort 23,2 m samt Insel, im Abschnitt 10,0 m → zwei «Fahrspuren» von 10,05 m). Neben
// der Insel darf die Fahrbahn um höchstens INSEL_AUFWEITUNG_MAX_M breiter sein als der Median des Abschnitts (Aufweitung um die Insel
// herum); sonst bleibt die Insel ein Hinweis.
export const INSEL_AUFWEITUNG_MAX_M = 3
export const inselImQuerschnitt = (s: Section): boolean => {
  const mi = s.mittelinsel
  return !!mi && !(Number.isFinite(s.fahrbahnbreite) && mi.fahrbahn - mi.breite > s.fahrbahnbreite + INSEL_AUFWEITUNG_MAX_M)
}
// ── Schutzinsel als punktuelle Engstelle (seit 14.11.2026, Plan Ablauf Bestand/Planung K1, Entscheide 1 und 2) ──
// Eine Insel bis SCHUTZINSEL_MAX_M Länge (Fussgänger-Schutzinsel, typisch 6 bis 12 m am Fussgängerstreifen; Annahme: auch unter
// 6 m, sonst wirkte eine kleinere Insel stärker als eine Schutzinsel) gehört nicht zum Normalquerschnitt: Ausgangslage, Vorschlag,
// Konzept und Planung je Segment rechnen mit der Fahrbahn des Medians ohne sie; Kernfahrbahn und Velostrasse bleiben erlaubt.
// Die Insel steht als Engstelle mit der Restbreite je Richtung im Segment (segmentplanung.ts, inselnImSegment). Bis zum 13.11.2026
// bestimmte die längste Insel eines Abschnitts (auch eine 7 m kurze) seinen ganzen Querschnitt (Laubeggstrasse: Fahrbahn 8,00 statt
// 9,80 m, kein Vorschlag). Längere Inseln bleiben im Querschnitt wie bisher (inselImQuerschnitt); ebenso eine Insel, die ein von
// Hand aufgenommener Querschnitt eines Segments (querschnittHand) als Element führt. Die Bewertung (Note) ist davon nicht berührt.
export const SCHUTZINSEL_MAX_M = 12
export const istSchutzinsel = (mi: { laenge: number } | null | undefined): boolean =>
  !!mi && Number.isFinite(mi.laenge) && mi.laenge <= SCHUTZINSEL_MAX_M + 1e-9
// Mittelinsel im Normalquerschnitt: wie inselImQuerschnitt, aber ohne Schutzinsel (ausser von Hand im Querschnitt aufgenommen)
export const inselImNormalquerschnitt = (s: Section): boolean => inselImQuerschnitt(s)
  && (!istSchutzinsel(s.mittelinsel) || !!s.querschnittHand?.teile.some(t => t.art === 'Mittelinsel'))

// ── Haltestelle einfügen (seit 20.10.2026): Querschnitte HS 1, 2, 4, 5 des Masterplans auf einer Seite ──
// Ersetzt auf der Seite alles zwischen Rand und Fahrbahnmitte (Fahrspuren, Tram, Kern, Mittelinsel bleiben) durch die
// Teile der Haltestelle, vom Rand zur Mitte. Das Trottoir behält seine Breite, sonst 2,50 m. Masse (S. 64–73):
//   HS 1 Veloumfahrung           Trottoir 2,50 · Radweg 1,80 · Abstand 0,50 · Wartebereich 3,10
//   HS 2 Kap mit Veloüberfahrt   Trottoir 2,50 · Wartebereich 3,10 · Radweg 1,80 · Abstand zur Haltekante 0,80
//   HS 4 rückwärtiger Radweg     Trottoir 2,50 · Radweg 1,80 · Abstand 0,30 · Wartebereich 3,10
//   HS 5 Inselhaltestelle        Trottoir · Velostreifen 2,50 · Fahrspur 3,50 · Abstand 0,30 · Insel 3,10 (eine Fahrspur
//                                der Seite wird durch die neben der Insel ersetzt)
// Die Velobreite folgt dem Typ (Velohauptroute optimal, sonst minimal). Der Typ gilt danach für die Seite (haltestellentyp).
export const HS_VORLAGEN: Haltestellentyp[] = ['Haltestelle mit Veloumfahrung', 'Kaphaltestelle mit Veloüberfahrt',
  'Haltestelle mit rückwärtigem Radweg', 'Inselhaltestelle']
const KERN_ARTEN: TeilArt[] = ['Fahrspur', 'Tram', 'Gemeinsam', 'Kernfahrbahn', 'Velostrasse', 'Mittelinsel']
export function haltestelleEinfuegen(a: Aufteilung, seite: 'A' | 'B', typ: Haltestellentyp, routentyp: Routentyp, stadt: Stadt = 'bern'): Aufteilung {
  const teile = a.teile
  const kern = teile.map((t, i) => (KERN_ARTEN.includes(t.art) ? i : -1)).filter(i => i >= 0)
  const von = kern.length ? kern[0] : teile.length, bis = kern.length ? kern[kern.length - 1] : -1
  const rand = seite === 'B' ? teile.slice(0, von) : teile.slice(bis + 1).reverse()        // vom Rand zur Mitte
  let mitte = teile.slice(von, bis + 1)
  const tr = rand.find(t => t.art === 'Trottoir')
  const trottoir: Teil = { art: 'Trottoir', breite: tr && Number.isFinite(tr.breite) && tr.breite >= 2.0 ? tr.breite : 2.5 }
  const velo = haltestellenVeloBreite(stadt, typ, routentyp)?.soll ?? 1.8
  const hs: Teil = { art: 'Haltestelle', breite: 3.1 }
  let neu: Teil[]
  switch (typ) {
    case 'Haltestelle mit Veloumfahrung':
      neu = [trottoir, { art: 'RadwegAbgesetzt', breite: velo }, { art: 'HaltAbstand', breite: 0.5 }, hs]; break
    case 'Kaphaltestelle mit Veloüberfahrt':
      neu = [trottoir, hs, { art: 'RadwegAbgesetzt', breite: velo }, { art: 'HaltAbstand', breite: 0.8 }]; break
    case 'Inselhaltestelle': {
      neu = [trottoir, { art: 'Velostreifen', breite: velo }, { art: 'Fahrspur', breite: 3.5, ...(seite === 'B' ? { richtung: 'B' as const } : { richtung: 'A' as const }) },
        { art: 'HaltAbstand', breite: 0.3 }, hs]
      // die äusserste Fahrspur der Seite weicht der neben der Insel
      const k = seite === 'B' ? mitte.findIndex(t => t.art === 'Fahrspur') : mitte.map(t => t.art).lastIndexOf('Fahrspur')
      if (k >= 0 && mitte.length > 1) mitte = mitte.filter((_, j) => j !== k)
      break
    }
    default:
      neu = [trottoir, { art: 'RadwegAbgesetzt', breite: velo }, { art: 'HaltAbstand', breite: 0.3 }, hs]
  }
  const andere = !kern.length ? [] : seite === 'B' ? teile.slice(bis + 1) : teile.slice(0, von)
  const teileNeu = seite === 'B' ? [...neu, ...mitte, ...andere] : [...andere, ...mitte, ...[...neu].reverse()]
  return { ...a, teile: teileNeu, haltestellentyp: { ...a.haltestellentyp, [seite]: typ } }
}

// ── Haltestelleninsel übernehmen (seit 21.10.2026) ──────────────────────────────────────────
// Hat der Abschnitt eine Haltestelle und findet die AV eine Haltestelleninsel (haltestelleninsel), gilt sie als Wartebereich
// statt als Mittelinsel: Die Fahrbahn misst nur bis zur Insel, das Trottoir der Seite liegt hinter dem Streifen, und der
// Haltestellentyp wird vorbelegt, wo keiner gewählt ist (als angenommen markiert): auf der Seite der Insel unter 3,00 m
// Streifen «Haltestelle mit Veloumfahrung» (Streifen = Breite der Velofläche), sonst «Inselhaltestelle»; auf der anderen
// Seite mit Tram «Kaphaltestelle». Nur Typen, die die Stadt kennt.
// Ohne Angabe in OSM: eine Insel unter dieser Breite trägt keine Wartehalle (Annahme: 3,10 m nach
// Masterplan ist in der Wirklichkeit zu viel)
export const HS_INSEL_WARTEHALLE_MIN_M = 2.5
const inselOhneHalle = (h: { insel: number; wartehalle?: 'insel' | 'hinten' | 'keine' }): boolean =>
  h.wartehalle ? h.wartehalle !== 'insel' : h.insel < HS_INSEL_WARTEHALLE_MIN_M - 1e-9
export const hatHaltestelle = (s: Section): boolean =>
  s.oevAngebot !== 'keine' || !!s.oev?.oevHalt || seiteA(s).haltestellentyp !== 'keine' || seiteB(s).haltestellentyp !== 'keine'
// Auch auf der Einbahn (seit 23.10.2026, Helvetiaplatz: Einbahn mit ÖV im Gegenverkehr): dort bekommt nur die Seite A einen Typ,
// und nur wenn die Insel bzw. das Perron auf ihrer Seite liegt; die Seite B wird nicht bewertet. Ein Perron (Trottoirfläche
// zwischen zwei Strassen) gilt als Inselhaltestelle.
export function haltestelleninselUebernehmen(s: Section, hsi: { seite: 'links' | 'rechts'; insel: number; aussen: number; innen: number;
  trottoir: number | null; laenge: number; wartehalle?: 'insel' | 'hinten' | 'keine'; perron?: boolean }, stadt: Stadt, fahrbahnSetzen: boolean): Section {
  if (!hatHaltestelle(s)) return s
  const einbahn = s.richtung !== 'beide'
  const seite: 'a' | 'b' = hsi.seite === 'rechts' ? 'a' : 'b'
  const neu: Section = { ...s, haltestelleninsel: { ...hsi, seite }, mittelinsel: null }
  if (fahrbahnSetzen) { neu.fahrbahnbreite = hsi.innen; neu.quelle = { ...s.quelle, fahrbahnbreite: 'av' } }
  if (hsi.trottoir != null) neu.trottoir = { ...(s.trottoir ?? { a: NaN, b: NaN }), [seite]: hsi.trottoir }
  const typen = haltestellenTypen(stadt)
  const umfahrung = !hsi.perron && hsi.aussen < HS_UMFAHRUNG_MAX_M
  const typInsel: Haltestellentyp = umfahrung ? 'Haltestelle mit Veloumfahrung' : 'Inselhaltestelle'
  const typGegen: Haltestellentyp | null = s.tram || s.oevAngebot === 'tram' ? 'Kaphaltestelle' : null
  const fA = seiteA(neu), fB = seiteB(neu)
  const setze = (f: Seite, typ: Haltestellentyp | null, breite?: number): Seite | null =>
    (typ && f.haltestellentyp === 'keine' && typen.includes(typ) ? { ...f, haltestellentyp: typ, ohneHaltestelle: false,
      ...(breite != null && !Number.isFinite(f.haltestelleBreite) ? { haltestelleBreite: breite } : {}) } : null)
  const neuA = einbahn && seite !== 'a' ? null : setze(fA, seite === 'a' ? typInsel : typGegen, seite === 'a' && umfahrung ? hsi.aussen : undefined)
  const neuB = einbahn ? null : setze(fB, seite === 'b' ? typInsel : typGegen, seite === 'b' && umfahrung ? hsi.aussen : undefined)
  if (!neuA && !neuB) return neu
  const angenommen = { ...s.hsTypAngenommen, ...(neuA ? { a: true } : {}), ...(neuB ? { b: true } : {}) }
  const a = neuA ?? fA, b = neuB ?? fB
  const mitA: Section = { ...neu, haltestellentyp: a.haltestellentyp, haltestelleBreite: a.haltestelleBreite, ohneHaltestelle: a.ohneHaltestelle,
    hsTypAngenommen: angenommen }
  if (einbahn) return mitA
  return seitenGleich(a, b) ? { ...mitA, gegen: undefined } : { ...mitA, gegen: { ...gegenVon(neu), ...b } }
}
