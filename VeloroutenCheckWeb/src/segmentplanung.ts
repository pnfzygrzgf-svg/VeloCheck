// ── Planung je Segment: Werte und Querschnitt von heute eines Segments im Abschnitt ─────────────────────────────
//
// Seit 12.11.2026 (Umsetzungsplan «Planung über einen ganzen Abschnitt», Etappe E1). Reine Logik ohne React, damit sie
// ohne Browser testbar ist (segmentplanung.test.ts).
//
// Der Querschnitt von heute ist je Segment verschieden (Führungsform, Spuren, Parkierung, Fahrbahn, Trottoir, Insel). Bis
// zum 12.11.2026 rechnete der Bestandesplan ihn mit `{ ...section, ...z.sec }`: der Spread überschrieb DTV, Tempo und
// Routentyp des Abschnitts mit den leeren Werten des Segments (NaN/''), löschte den Haltestellentyp aus «Bewerten», die
// Gegenseite und die Handwerte am Abschnitt, und liess Haltestelleninsel, Markierung und Parktiefe des Abschnitts in JEDEM
// Segment erscheinen (Beispiel: Haltestelleninsel in allen neun Segmenten der Kirchenfeldstrasse). Darum hier eine
// ausdrückliche Feldliste: was je Segment gilt, kommt vom Segment, alles andere vom Abschnitt.

import { bewerteAufteilung, formJeSeite, herkunftVon, startAufteilung, markierungPasst, istFahrbahnTeil, istSchutzinsel, mitSeitenraum, pfeileVon, vorgabe,
  markierungAus, type Markierung, type Aufteilung, type PlanHerkunft, type Teil } from './aufteilung'
import { bewerteAbschnitt } from './bewertung'
import { formAnzeige, type BreitenSoll, type IstFuehrungsform, type Routentyp, type Stadt } from './fuehrungsform'
import { HS_UMFAHRUNG, aufteilungAusVorschlag, eingabenVon, fahrbahnMitRandstein, katalog, kopie, alleVarianten, konzeptAnwenden, konzeptPasst,
  nachRang, ohneParkierung, ohneQ, schlechtereSeite, spurOptionen, trottoirAnpassung, trottoirWieHeute, vorschlagMitRandstein, vorschlagRechnen, ZIEL,
  type Eingaben, type TrottoirAnpassung, type Vorschlag } from './vorschlag'
import { numDE } from './csv'
import { querschnittInRichtungA, seiteA, seiteB, seitenGleich, teileUmkehren, type FahrbahnQuelle, type Quelle, type Section, type SegmentHand, type Seite, type SeitenQuelle } from './strecke'
import { handWirksam } from './querschnittHand'
import type { SegmentZeile } from './SegmentTabelle'
import { inselMitHand, trottoirMitHand, type SegmentAv } from './segmentwerte'
import { markierungImBereich } from './markierungen'
import { parkAmQuerschnitt, parkMitteS, parkSeite, type Abwicklung, type PlanFlaeche, type Rand } from './bestand'
import type { BestandOsm } from './bestandOsm'
import { osmMitMessungen, type HaltSegment } from './haltestelleGemessen'
import type { PlanArt, PlanDaten, PlanSegment } from './Bestandsplan'
import { kurzbilanz, parkbilanz, parkierungAufgehoben, querschnittAenderungen } from './aenderungen'
import { zuLv95, type P } from './lv95'
import { gezaehlt, type MessQuerschnitt } from './messquerschnitt'
import { PFEIL_KURZ } from './ebenen'
import { CITIES } from './cityConfig'

type WaySeite = 'rechts' | 'links'

// Querschnitt von heute eines Segments: seit E2 das Feld SegmentHand.querschnitt (strecke.ts); die Namen hier bleiben als
// Aliasse für Tests und Aufrufer, querschnittInRichtungA kommt aus strecke.ts (dieselbe Drehung wie bei «Seiten tauschen»)
export type SegmentQuerschnitt = NonNullable<SegmentHand['querschnitt']>
export type SegmentHandMitQuerschnitt = SegmentHand
export { querschnittInRichtungA }

// Herkunft, die ein Wert am Abschnitt behalten soll: von Hand, gemessen oder bestätigt. Solche Werte gelten auch im
// Segment, ausser das Segment hat selbst einen solchen Wert (Hand am Segment, Segmenttabelle).
const FEST: ReadonlySet<Quelle> = new Set<Quelle>(['manuell', 'gemessen', 'bestaetigt'])
const fest = (q?: Quelle): boolean => !!q && FEST.has(q)

// Fahrbahnbreite des Segments aus der AV, sonst undefined (kurze Segmente unter rund 25 m haben keine; segmentwerte.ts)
const avFahrbahn = (av: SegmentAv | undefined): number | undefined =>
  av?.fahrbahn != null && Number.isFinite(av.fahrbahn) ? av.fahrbahn : undefined


// Eine Fahrbahnseite im Segment: Form und Breite vom Segment, ausser der Abschnitt hat sie von Hand, gemessen oder bestätigt
// (und das Segment nicht selbst); Parkierung vom Segment; Haltestellentyp nur, wenn er am Segment von Hand gesetzt ist.
// Die Breite des Abschnitts gilt nur zur Form des Abschnitts (ein Velostreifen von 1,80 m passt nicht zum Mischverkehr).
function seiteImSegment(abs: Seite, absQ: SeitenQuelle, seg: Seite, segQ: SeitenQuelle, htHand: boolean): { seite: Seite; quelle: SeitenQuelle } {
  const istVomAbschnitt = fest(absQ.ist) && !fest(segQ.ist)
  const ist = istVomAbschnitt ? abs.ist : seg.ist
  const breiteVomAbschnitt = fest(absQ.breite) && !fest(segQ.breite) && ist === abs.ist
  const quelle: SeitenQuelle = { ...absQ }
  const setze = (k: keyof SeitenQuelle, q?: Quelle) => { if (q) quelle[k] = q; else delete quelle[k] }
  setze('ist', istVomAbschnitt ? absQ.ist : segQ.ist)
  setze('breite', breiteVomAbschnitt ? absQ.breite : segQ.breite)
  setze('parkenRechts', segQ.parkenRechts)
  return {
    seite: { ...abs, ist, breite: breiteVomAbschnitt ? abs.breite : seg.breite, parkenRechts: seg.parkenRechts,
      haltestellentyp: htHand ? seg.haltestellentyp : abs.haltestellentyp },
    quelle,
  }
}

// Werte EINES Segments als Abschnitt (Umsetzungsplan 4.3) — Grundlage für den Querschnitt von heute je Segment.
//   vom Segment (z.sec): Form und Breite je Seite (ausser von Hand/gemessen/bestätigt am Abschnitt), Spuren, Parkierung
//     (+ Herkunft, Anteil), ÖV-Erkennung, Haltestellentyp je Seite (nur von Hand am Segment), Richtung, Peilung,
//     Gegenläufer, ÖV und Velo in der Gegenrichtung, separater Radweg, paralleler Weg;
//   vom Abschnitt: alles andere (DTV, Tempo, Routentyp, Strassentyp, Tempo-Regime, Hierarchie, Tram, ÖV-Angebot und Takt,
//     Fussnetz, Steigung, Zweiradfelder, Parktiefe, versetzte Parkierung, Gesamtbreite, Herkunft, Kennung) — ein leerer
//     Wert am Segment (DTV NaN) überschreibt nichts;
//   aus der AV des Segments bzw. von Hand: Fahrbahnbreite (fehlt sie, die des Abschnitts), Trottoir mit Grünstreifen und
//     Parkierung auf dem Trottoir (seit 12.11.2026 E8b je Segment, wo segmentWerteAlle sie liefert, sonst vom Abschnitt; der
//     Weg auf dem Trottoir bleibt vom Abschnitt), Mittelinsel; seit 14.11.2026 (Plan AV-Geometrie A4) die Parktiefe je Seite
//     (erfasste Feldtiefe, angesetzte Breite), wo die Parkfelder des Segments am AV-Bord liegen (SegmentAv.park mit bord);
//   nur im Segment mit Haltestelle: Haltestelleninsel und Haltestellenbereich (sonst sperrt der Bereich jedes Segment auf
//     Rang 5; Entscheid des Nutzers 12.11.2026);
//   Markierung aus dem Luftbild nur, wenn ihre Stückzahl zu den Fahrbahnelementen DIESES Segments passt (stadt/breiten: für die
//     Ausgangslage dieser Prüfung, wie in heuteJeSegment). Seit 12.11.2026 (E8b) mit der Lage des Segments (lage, sonst
//     av.lage aus segmentWerteAlle) nur aus den Querschnitten im Segment (markierungImBereich: Median, häufigste Stückzahl);
//     liegt keiner im Segment oder hat die Markierung keine Stationen (ältere Fall-Datei), die des Abschnitts wie bisher.
// Seit 14.11.2026 (Plan Ablauf Bestand/Planung K3a) die Werte von Hand samt denen aus dem Querschnitt von heute des Segments
// (querschnittHand.handWirksam: Trottoir aus seinen Elementen); der Abschnitt hat keinen eigenen Querschnitt von heute mehr.
export function segmentSection(section: Section, z: SegmentZeile, av: SegmentAv | undefined, stadt: Stadt = 'bern',
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>, lage?: { s0: number; s1: number }): Section {
  const seg = z.sec, hand = handWirksam(z.c.hand, undefined, !!z.c.einbahn).hand
  const aWay = z.aWay, bWay: WaySeite = aWay === 'rechts' ? 'links' : 'rechts'
  const s: Section = { ...section, quelle: { ...section.quelle } }
  const setzeQ = (k: keyof Section['quelle'], q?: Quelle) => { if (q) s.quelle[k] = q; else delete s.quelle[k] }

  // Richtung (Einbahn) vom Segment, ausser am Abschnitt von Hand gewählt (z. B. «beide Seiten» auf einer Einbahn)
  if (!(fest(section.quelle.richtung) && !fest(seg.quelle.richtung))) { s.richtung = seg.richtung; setzeQ('richtung', seg.quelle.richtung) }

  // Seite A und B
  const qA = (x: Section): SeitenQuelle => ({ ist: x.quelle.ist, breite: x.quelle.breite, parkenRechts: x.quelle.parkenRechts, oevTakt: x.quelle.oevTakt })
  const a = seiteImSegment(seiteA(section), qA(section), seiteA(seg), qA(seg), !!hand?.haltestellentyp?.[aWay])
  const b = seiteImSegment(seiteB(section), section.gegen?.quelle ?? qA(section), seiteB(seg), seg.gegen?.quelle ?? qA(seg), !!hand?.haltestellentyp?.[bWay])
  Object.assign(s, a.seite)
  setzeQ('ist', a.quelle.ist); setzeQ('breite', a.quelle.breite); setzeQ('parkenRechts', a.quelle.parkenRechts)
  if (seitenGleich(a.seite, b.seite)) delete s.gegen
  else s.gegen = { ...b.seite, quelle: b.quelle }

  // weitere Werte vom Segment (fehlen sie dort, fehlen sie auch hier)
  s.spuren = seg.spuren
  s.parkAnteil = seg.parkAnteil
  s.oev = seg.oev
  s.peilungA = seg.peilungA
  s.candsGegenA = seg.candsGegenA
  s.oevGegen = seg.oevGegen
  s.osmVeloGegenverkehr = seg.osmVeloGegenverkehr
  s.radwegSeparat = seg.radwegSeparat
  s.parallelWeg = seg.parallelWeg
  // Codeprüfung 16.11.2026 (VC36): OSM lane_markings=no gilt je Segment (Richtungsspuren und Mittellinie im Plan)
  s.ohneMarkierung = seg.ohneMarkierung

  // Fahrbahnbreite aus der AV des Segments; fehlt sie (kurzes Segment, AV nicht geladen), bleibt die des Abschnitts samt Herkunft
  const fb = avFahrbahn(av)
  if (fb != null) { s.fahrbahnbreite = fb; s.quelle.fahrbahnbreite = 'av' }

  // Trottoir je Seite aus der AV, Handwert der Segmenttabelle geht vor (null = keines → NaN); Grünstreifen und Parkierung auf
  // dem Trottoir aus der AV des Segments (seit 12.11.2026 E8b; null bzw. false = keiner/keine), fehlen sie dort (undefined),
  // die des Abschnitts; Weg auf dem Trottoir vom Abschnitt. Ohne AV und Handwert bleibt das Trottoir des Abschnitts.
  const trHand = hand?.trottoir
  const tr = trottoirMitHand(av, trHand, aWay)?.trottoir
  if (tr) {
    const t0 = section.trottoir
    const parkA = tr.parkA !== undefined ? tr.parkA : t0?.parkA, parkB = tr.parkB !== undefined ? tr.parkB : t0?.parkB
    const gruenA = tr.gruenA !== undefined ? tr.gruenA : t0?.gruenA, gruenB = tr.gruenB !== undefined ? tr.gruenB : t0?.gruenB
    // VC16: nicht messbar (undefined, kurzes Segment) = Wert des Abschnitts; null = kein Trottoir
    s.trottoir = { a: tr.a === undefined ? (t0?.a ?? NaN) : (tr.a ?? NaN), b: tr.b === undefined ? (t0?.b ?? NaN) : (tr.b ?? NaN),
      ...(parkA != null && (parkA || tr.parkA === undefined) ? { parkA } : {}), ...(parkB != null && (parkB || tr.parkB === undefined) ? { parkB } : {}),
      ...(gruenA != null ? { gruenA } : {}), ...(gruenB != null ? { gruenB } : {}),
      ...(t0?.wegA != null ? { wegA: t0.wegA } : {}), ...(t0?.wegB != null ? { wegB: t0.wegB } : {}) }
    s.trottoirQuelle = trHand && (trHand.rechts !== undefined || trHand.links !== undefined) ? 'manuell' : 'av'
  }

  // Parkierung je Seite aus den Parkfeldern DIESES Segments am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4; SegmentAv.park mit bord):
  // erfasste Feldtiefe und angesetzte Breite des Segments statt des Medians des Abschnitts; ohne Felder am Bord im Segment (oder ohne
  // geladene AV) gilt wie bisher die Parktiefe des Abschnitts
  for (const x of ['a', 'b'] as const) {
    const p = av?.park?.[x]
    if (p?.bord) s.parkTiefe = { ...s.parkTiefe, [x]: p }
  }

  // Mittelinsel des Segments (AV oder von Hand); die Insel des Abschnitts gilt nicht für jedes Segment: AV geladen und keine
  // Insel → null (gesucht, keine), AV nicht geladen → offen
  const insel = inselMitHand(av?.insel, hand?.insel, s.fahrbahnbreite)
  if (insel) { const { grenze: _g, ...ohne } = insel; s.mittelinsel = ohne }
  else s.mittelinsel = insel === null || av ? null : undefined

  // Haltestelle: Insel und Haltestellenbereich nur im Segment mit Haltestelle (von Hand oder erkannt)
  const halt = hand?.haltestelle ?? !!z.c.bern?.oevHalt
  if (!halt) { s.haltestelleninsel = undefined; s.haltestellenbereich = undefined }

  // Markierung aus dem Luftbild: nur die Querschnitte im Segment (mit Lage und Stationen), sonst die des Abschnitts; Stückzahl
  // gegen die Fahrbahnelemente dieses Segments (startAufteilung ohne Markierung)
  const bereich = lage ?? av?.lage
  const eigene = s.markierung && bereich ? markierungImBereich(s.markierung, bereich.s0, bereich.s1) : undefined
  if (eigene) s.markierung = eigene
  if (s.markierung) {
    const ohne: Section = { ...s, markierung: undefined }
    const p = markierungPasst(s, startAufteilung(ohne, stadt, breiten))
    if (!p?.passt) s.markierung = undefined
  }
  return s
}

// Querschnitt von heute je Segment (Umsetzungsplan 4.1/4.3). Vorrang: von Hand am Segment (hand.querschnitt) → aus den Werten des
// Segments und seiner AV (startAufteilung). Seit 14.11.2026 (Plan Ablauf Bestand/Planung K3, Entscheid 6) ohne den früheren Rückfall
// auf einen Querschnitt des ganzen Abschnitts (Section.querschnittHeute entfällt).
//   sec: die Werte des Segments als Abschnitt (segmentSection; bei 'hand' mit dem Querschnitt als querschnittHand, der verfügbaren
//     Fahrbahn des Querschnitts als Fahrbahnbreite und einer Mittelinsel als Element in mittelinsel)
//   a0: die Ausgangslage (Aufteilung von heute); a0.fahrbahn ist die verfügbare Fahrbahn (bei 'hand' die des Querschnitts, nicht die
//     Summe der Elemente; heuteRest nennt den Unterschied)
//   quelle: woher a0 kommt
//   fahrbahnAusAbschnitt: das Segment hat keine Fahrbahnbreite aus der AV (und keine von Hand), sec.fahrbahnbreite ist die des
//     Abschnitts (Vermerk «aus dem Abschnitt»; kurze Segmente, AV noch nicht geladen)
// lage (seit 12.11.2026, E8b): Station von–bis des Segments für die Markierung je Segment (segmentSection)
// fahrbahnMin/fahrbahnMinS (seit 13.11.2026): schmalste Stelle des Segments aus der AV und ihre Station ab dem Anfang des
// Segments (segmentWerteAlle), für die Platzprüfung (SegmentEingabe); nur mit der Fahrbahn des Segments aus der AV
// inseln (seit 14.11.2026, Plan Ablauf Bestand/Planung K1): die Schutzinseln des Segments (inselnImSegment), Engstellen der Planung
// fahrbahnMessung (seit 13.11.2026, Plan AV-Geometrie A3): nur 'osm', wenn die Fahrbahn des Segments mangels Bord quer zur OSM-Achse
// geschätzt ist (SegmentAv.fahrbahnMessung); Vermerk «aus OSM geschätzt» (fahrbahnHerkunftText)
export interface HeuteSegment { sec: Section; a0: Aufteilung; quelle: 'hand' | 'av'; fahrbahnAusAbschnitt: boolean
  fahrbahnMin?: number; fahrbahnMinS?: number; inseln?: SegmentInsel[]; fahrbahnMessung?: 'osm' }
export function heuteJeSegment(section: Section, z: SegmentZeile, av: SegmentAv | undefined, city: Stadt,
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>, lage?: { s0: number; s1: number }): HeuteSegment {
  const sec0 = segmentSection(section, z, av, city, breiten, lage)
  const fahrbahnAusAbschnitt = avFahrbahn(av) == null
  const min = {
    ...(!fahrbahnAusAbschnitt && av?.fahrbahnMin != null && Number.isFinite(av.fahrbahnMin)
      ? { fahrbahnMin: av.fahrbahnMin, ...(av.fahrbahnMinS != null ? { fahrbahnMinS: av.fahrbahnMinS } : {}) } : {}),
    ...(!fahrbahnAusAbschnitt && av?.fahrbahnMessung === 'osm' ? { fahrbahnMessung: 'osm' as const } : {}) }
  const hand: SegmentHandMitQuerschnitt | undefined = z.c.hand
  const q = hand?.querschnitt
  if (q) {
    const qa = querschnittInRichtungA(q, z.aWay)
    const fbHand = Number.isFinite(qa.fahrbahn)
    // eine Mittelinsel als Element ist Teil des Querschnitts (keine Engstelle); ihre Breite gilt, die Fahrbahn an ihr ist die verfügbare
    // Fahrbahn des Querschnitts. Sonst ist die verfügbare Fahrbahn des Querschnitts die Fahrbahnbreite des Segments (seit 14.11.2026:
    // Vorschlag, Platzprüfung und Rest/Fehlmass rechnen mit ihr, nicht mit der AV)
    const inselEl = qa.teile.find(t => t.art === 'Mittelinsel')
    const mi = inselEl ? { ...(sec0.mittelinsel ?? { laenge: hand?.insel?.laenge ?? NaN, anzahl: 1 }), breite: inselEl.breite, fahrbahn: qa.fahrbahn } : undefined
    const sec: Section = { ...sec0, querschnittHand: qa, ...(mi ? { mittelinsel: mi } : fbHand ? { fahrbahnbreite: qa.fahrbahn } : {}) }
    // startAufteilung für das Fussnetz und die übrigen Angaben; Teile, Fahrbahn und Seitenraum genau wie aufgenommen
    // (die Gesamtbreite des Abschnitts übersteuert den Seitenraum des Segments nicht)
    const a0: Aufteilung = { ...startAufteilung(sec, city, breiten), teile: qa.teile, fahrbahn: qa.fahrbahn, seitenraum: qa.seitenraum }
    // ein Querschnitt von Hand mit der Insel als Element: sie ist dort Teil des Querschnitts, keine Engstelle
    const inseln = inselEl ? undefined : inselnImSegment(av, hand?.insel, sec.fahrbahnbreite)
    return { sec, a0, quelle: 'hand', fahrbahnAusAbschnitt: fahrbahnAusAbschnitt && !fbHand, ...min, ...(inseln ? { inseln } : {}) }
  }
  const inseln = inselnImSegment(av, hand?.insel, sec0.fahrbahnbreite)
  return { sec: sec0, a0: startAufteilung(sec0, city, breiten), quelle: 'av', fahrbahnAusAbschnitt, ...min, ...(inseln ? { inseln } : {}) }
}

// ── Verfügbare Fahrbahn und Summe der Elemente (seit 14.11.2026, Plan Ablauf Bestand/Planung K3a, Entscheide 11 und 15) ─────────
// Die verfügbare Fahrbahn (Bord–Bord, gemessen bzw. korrigiert, sonst die AV) ist eine eigene Grösse; die Summe der Fahrbahnelemente
// ist abgeleitet. Weicht sie ab, steht im Querschnitt von heute Rest (Summe kleiner) bzw. Fehlmass (Summe grösser): breitere Elemente
// vergrössern die Fahrbahn nicht. rest = verfügbar − Elemente auf Zentimeter (negativ = Fehlmass), NaN ohne verfügbare Fahrbahn.
// Beispiel Greyerzstrasse: verfügbar 8,00 m gemessen, Fahrspuren auf eine Summe von 8,20 m geändert → rest −0,20 («Fehlmass 0,20»).
export interface HeuteRest { verfuegbar: number; elemente: number; rest: number }
export const REST_TOLERANZ_M = 0.005
// Automatischer Querschnitt (ohne Querschnitt von Hand): die Fahrspuren sind auf 5 cm gerundet (startAufteilung), die Summe weicht darum
// bis rund 0,05 m von der Fahrbahn ab, ohne dass etwas fehlt; Rest bzw. Fehlmass erst ab 0,10 m (seit 14.11.2026, im Browser an der
// Laubeggstrasse: «Fehlmass 0,05» bei Velostreifen 1,54/1,60 und zwei Spuren zu 3,35 m auf 9,80 m)
export const RUNDUNG_TOLERANZ_M = 0.1
export const restToleranz = (quelle: HeuteSegment['quelle']): number => (quelle === 'hand' ? REST_TOLERANZ_M : RUNDUNG_TOLERANZ_M)
export function heuteRest(a: Pick<Aufteilung, 'teile' | 'fahrbahn'>): HeuteRest {
  const elemente = r2(a.teile.filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite)).reduce((m, t) => m + t.breite, 0))
  const verfuegbar = Number.isFinite(a.fahrbahn) ? a.fahrbahn : NaN
  return { verfuegbar, elemente, rest: Number.isFinite(verfuegbar) ? r2(verfuegbar - elemente) : NaN }
}
// «Rest 0,20» bzw. «Fehlmass 0,20», ohne Abweichung null
export const restText = (r: Pick<HeuteRest, 'rest'>, toleranz = REST_TOLERANZ_M): string | null =>
  !Number.isFinite(r.rest) || Math.abs(r.rest) < toleranz - 1e-9 ? null : `${r.rest > 0 ? 'Rest' : 'Fehlmass'} ${numDE(Math.abs(r.rest), 2)}`
// Zeile der Tabelle und der Liste: «verfügbar 8,00 · Elemente 8,20 · Fehlmass 0,20»; ohne verfügbare Fahrbahn nur die Elemente
export function heuteRestZeile(r: HeuteRest, toleranz = REST_TOLERANZ_M): string {
  const t = restText(r, toleranz)
  return [...(Number.isFinite(r.verfuegbar) ? [`verfügbar ${numDE(r.verfuegbar, 2)}`] : []), `Elemente ${numDE(r.elemente, 2)}`, ...(t ? [t] : [])].join(' · ')
}

// ── Musterquerschnitt des Abschnitts (seit 14.11.2026, Plan Ablauf Bestand/Planung K3, Entscheid 9) ────────────────────────────
// Das längste Segment dient nur als GEZEIGTER Querschnitt des Abschnitts («Muster: Segment 1.2») im Bericht und als Start der
// Konzeptliste («Aufteilung planen», «Heute stimmt», «Auf heute zurücksetzen»). Der Vorschlag rechnet weiter mit den Werten des
// Abschnitts und prüft jedes Segment (vorschlagMitAbdeckung). Bei gleicher Länge das erste in Streckenrichtung; ohne Segmente null.
export function musterSegment<T extends { z: { c: { len: number } } }>(segmente: T[]): T | null {
  return segmente.reduce<T | null>((m, x) => (!m || x.z.c.len > m.z.c.len + 1e-9 ? x : m), null)
}
// Start der Konzeptliste: der Querschnitt von heute des Musters (Teile, verfügbare Fahrbahn, Seitenraum) mit dem Fussnetz und den
// übrigen Angaben des Abschnitts; ohne Segmente die Ausgangslage des Abschnitts (startAufteilung)
export function musterStart(section: Section, segmente: Pick<SegmentHeute, 'z' | 'heute'>[], city: Stadt,
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>): Aufteilung {
  const basis = startAufteilung(section, city, breiten)
  const m = musterSegment(segmente)
  if (!m) return basis
  const a0 = m.heute.a0
  return { ...basis, teile: a0.teile.map(t => ({ ...t })), fahrbahn: a0.fahrbahn, seitenraum: a0.seitenraum }
}
// Dasselbe Muster aus den Segmenten der Rechnung (SegmentEingabe: len, a0), für den Zustand einer Planung ohne Feld herkunft
// (herkunftVon, seit 14.11.2026): das längste Segment, bei gleicher Länge das erste; ohne Segmente die Ausgangslage des Abschnitts
export function musterAufteilung(section: Section, segmente: Pick<SegmentEingabe, 'len' | 'a0'>[], city: Stadt,
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>): Aufteilung {
  const m = segmente.reduce<Pick<SegmentEingabe, 'len' | 'a0'> | null>((b, x) => (!b || x.len > b.len + 1e-9 ? x : b), null)
  return m ? { ...startAufteilung(section, city, breiten), teile: m.a0.teile, fahrbahn: m.a0.fahrbahn, seitenraum: m.a0.seitenraum }
    : startAufteilung(section, city, breiten)
}

// ── Zustand der Planung (seit 14.11.2026, Plan Ablauf Bestand/Planung K4, Entscheide 5, 7 und 16) ────────────────────────────────
// «Eigene Planung erstellen»: der Musterquerschnitt (musterStart) als Planung von Hand. Ändert die Planung zugleich «Heute stimmt»
// (Planung.tsx): wer eine eigene Planung aus dem Querschnitt von heute beginnt, nimmt diesen als Grundlage an; die Wahl je Segment
// gilt nicht mehr (wie beim Übernehmen eines Vorschlags).
export function eigenePlanung(section: Section, segmente: Pick<SegmentHeute, 'z' | 'heute'>[], city: Stadt,
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>): Aufteilung {
  const m = musterStart(section, segmente, city, breiten)
  // ein schon gewähltes Fussverkehrsnetz bleibt (es ist kein Element); das Tempo ist das von heute (ein Tempo aus dem Vorschlag nicht)
  const a = section.aufteilung
  return { ...m, ...(a?.fussnetz ? { fussnetz: a.fussnetz, ...(a.fussnetzQuelle ? { fussnetzQuelle: a.fussnetzQuelle } : {}) } : {}), herkunft: 'hand' }
}
export function eigenePlanungPatch(section: Section, segmente: SegmentHeute[], city: Stadt,
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>): Partial<Section> {
  return { aufteilung: eigenePlanung(section, segmente, city, breiten), segmentPlanung: undefined,
    ...(!section.heuteBestaetigt ? { heuteBestaetigt: true, ...(segmente.length ? { heuteStand: heuteStandVon(segmente) } : {}) } : {}) }
}
// Planung nach einer Änderung des Bestands (Markierungen nachgeladen, AV nachgeladen, Messung, erneutes «Heute stimmt»; Entscheid
// 16): ersetzt wird nur eine Planung im Zustand 'start' (Kopie von heute, noch nichts gewählt) durch den neuen Start (Teile, verfügbare
// Fahrbahn, Seitenraum); 'vorschlag' und 'hand' bleiben unverändert. Bis zum 14.11.2026 entschied ein Textvergleich der Teile mit dem
// Start: eine eigene Planung, die zufällig dem Bestand glich, wurde von neu erkannten Breiten überschrieben.
//   startAlt: der Start vor der Änderung (nur für Planungen ohne Feld herkunft, herkunftVon); startNeu: der Start danach
export function planungNachBestand(a: Aufteilung | undefined, startAlt: Pick<Aufteilung, 'teile'> | null, startNeu: () => Aufteilung): Aufteilung | undefined {
  if (!a || herkunftVon(a, startAlt) !== 'start') return a
  const n = startNeu()
  return { ...a, teile: n.teile.map(t => ({ ...t })), fahrbahn: n.fahrbahn, seitenraum: n.seitenraum, herkunft: 'start' }
}

// ── Bestand nach der Bestätigung geändert (seit 14.11.2026, Plan Ablauf Bestand/Planung K3b, Entscheid 14) ──────────────────────
// Fingerabdruck des Querschnitts von heute eines Segments: Art, Breite, Richtung, Pfeil und Merkmale der Elemente und die verfügbare
// Fahrbahn, in Richtung der Way-Seite «rechts» als Seite A (unabhängig von «Seiten tauschen»), als kurzer Hash (FNV-1a, 32 bit)
export function heuteFingerabdruck(h: Pick<HeuteSegment, 'a0'>, aWay: 'rechts' | 'links'): string {
  const teile = aWay === 'rechts' ? h.a0.teile : teileUmkehren(h.a0.teile)
  const roh = JSON.stringify([teile.map(t => [t.art, r2(t.breite), t.richtung ?? '', t.markierung ?? '', t.bild ?? '', t.parkart ?? '', t.winkel ?? '',
    !!t.versetzt, !!t.trottoirniveau]), r2(h.a0.fahrbahn)])
  let x = 0x811c9dc5
  for (let i = 0; i < roh.length; i++) { x ^= roh.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0 }
  return x.toString(16).padStart(8, '0')
}
// Stand aller Segmente beim Bestätigen («Heute stimmt»): Section.heuteStand
export const heuteStandVon = (segmente: Pick<SegmentHeute, 'z' | 'heute'>[]): Record<string, string> =>
  Object.fromEntries(segmente.map(x => [String(x.z.c.id), heuteFingerabdruck(x.heute, x.z.aWay)]))
// Segmente, deren Bestand seit «Heute stimmt» abweicht (Kennungen); ohne Bestätigung oder ohne gemerkten Stand keine. Ein Segment
// ohne geladene AV und ohne Querschnitt von Hand zählt nicht (sein Stand ist noch nicht bekannt, etwa gleich nach dem Laden der Seite)
export function heuteGeaendert(section: Pick<Section, 'heuteBestaetigt' | 'heuteStand'>, segmente: SegmentHeute[]): number[] {
  const st = section.heuteStand
  if (!section.heuteBestaetigt || !st) return []
  return segmente.filter(x => (x.avGeladen !== false || x.heute.quelle === 'hand') && st[String(x.z.c.id)] !== heuteFingerabdruck(x.heute, x.z.aWay))
    .map(x => x.z.c.id)
}

// ── Schutzinsel als Engstelle je Segment (seit 14.11.2026, Plan Ablauf Bestand/Planung K1, Entscheide 1, 2 und 13) ────────────
//
// Eine Insel bis SCHUTZINSEL_MAX_M (aufteilung.ts) gehört nicht zum Normalquerschnitt; sie steht je Segment als Engstelle mit der
// Restbreite der Fahrbahn neben ihr je Richtung. Berücksichtigt werden ALLE Schutzinseln des Segments (SegmentAv.inseln), nicht nur
// die längste. Grundlage ist die gemessene freie Breite Inselkante–Bord je Seite (SegmentAv.inseln[].frei: Minimum aus dem
// Querschnitt durch den Schwerpunkt und je einem an den Inselenden). Eine Insel von Hand am Segment (SegmentHand.insel, ohne Lage)
// gilt als mittig: frei je Seite die halbe Fahrbahn des Segments (die Fahrbahn an der Insel ist die des Segments samt Insel,
// inselMitHand), «Lage angenommen». Eine von Hand gestrichene Insel (null) hat keine Engstelle.
//   nr «I1» wie Tabelle, Karte und Plan (Index unter allen Inseln des Segments); s = Station des Schwerpunkts ab dem Anfang des
//   Segments in Richtung A (fehlt bei der Insel von Hand); frei je Seite A/B [m], null unbekannt; querschnitte = Zahl der gemessenen
//   Querschnitte; c = Schwerpunkt (LV95) für den Plan; grenze: die Insel liegt über der Grenze zum Nachbarsegment
export interface SegmentInsel { nr: string; s?: number; laenge: number; breite: number; frei: { a: number | null; b: number | null }
  querschnitte?: number; lageAngenommen?: boolean; c?: P; grenze?: boolean }
export function inselnImSegment(av: SegmentAv | undefined, hand: SegmentHand['insel'], fahrbahn: number): SegmentInsel[] | undefined {
  if (hand === null) return undefined
  if (hand) {
    if (!istSchutzinsel(hand)) return undefined
    const halb = Number.isFinite(fahrbahn) ? r2(fahrbahn / 2) : null
    return [{ nr: 'I1', laenge: hand.laenge, breite: hand.breite, frei: { a: halb, b: halb }, lageAngenommen: true }]
  }
  const xs = (av?.inseln ?? []).flatMap((i, k) => (istSchutzinsel(i) ? [{
    nr: `I${k + 1}`, ...(i.station != null ? { s: i.station } : {}), laenge: i.laenge, breite: i.breite,
    frei: { a: i.frei?.a ?? null, b: i.frei?.b ?? null }, ...(i.frei ? { querschnitte: i.frei.n } : {}), c: i.c, ...(i.grenze ? { grenze: true } : {}) }] : []))
  return xs.length ? xs : undefined
}

// ── Schritt 1 je Segment (seit 12.11.2026, Etappe E5): Querschnitt von heute je Segment bearbeiten ──────────────────────
//
// Ein Segment mit seinem Querschnitt von heute für die Planung (Planung.tsx, Segmentleiste und Skizzen in Schritt 1).
// avGeladen: die AV-Werte des Segments liegen vor (segmentAv); fehlt dann die Fahrbahn, ist das Segment zu kurz
export interface SegmentHeute { z: SegmentZeile; heute: ReturnType<typeof heuteJeSegment>; avGeladen?: boolean }

// Fahrbahn und Seitenraum aus den Teilen (wie «Querschnitt am Luftbild · als heute»): Fahrbahn = Summe der Fahrbahnteile
// (istFahrbahnTeil), Seitenraum = Summe der übrigen (Trottoir, Haltestelle, Grün); leere Breiten zählen nicht, auf Zentimeter
export function querschnittSummen(teile: Teil[]): { fahrbahn: number; seitenraum: number } {
  const sum = (ts: Teil[]) => Math.round(ts.reduce((x, t) => x + (Number.isFinite(t.breite) ? t.breite : 0), 0) * 100) / 100
  return { fahrbahn: sum(teile.filter(istFahrbahnTeil)), seitenraum: sum(teile.filter(t => !istFahrbahnTeil(t))) }
}

// Querschnitt von heute eines Segments aus den Teilen der Elementliste: Teile ohne die Marke «angenommen» (von Hand
// gesetzt), Seitenraum als Summe; aWay = Way-Seite, die jetzt Seite A ist (SegmentHand.querschnitt). Fahrbahn: seit 14.11.2026
// (Entscheid 15) die bestehende verfügbare Fahrbahn (fahrbahn, App.segmentHeuteSetzen: die des Querschnitts von Hand, sonst die der
// AV des Segments bzw. der Median); nur ohne sie die Summe der Fahrbahnelemente
export function segmentQuerschnittAus(teile: Teil[], aWay: WaySeite, fahrbahn?: number, fahrbahnQuelle?: FahrbahnQuelle): SegmentQuerschnitt {
  const t = teile.map(x => { const { angenommen: _a, ...rest } = x; return rest })
  const sum = querschnittSummen(t)
  return { aWay, teile: t, fahrbahn: fahrbahn != null && Number.isFinite(fahrbahn) ? fahrbahn : sum.fahrbahn, seitenraum: sum.seitenraum,
    ...(fahrbahnQuelle ? { fahrbahnQuelle } : {}) }
}

// Herkunft der verfügbaren Fahrbahn eines Segments (seit 14.11.2026, Browserprüfung X8, Greyerzstrasse): bis dahin folgte sie der
// Herkunft des Querschnitts; wer ein Element änderte, sah «verfügbar 8,00 m (von Hand)», obwohl die 8,00 m aus der AV kamen.
// Querschnitt von Hand: seine fahrbahnQuelle (ältere ohne sie: von Hand); sonst AV bzw. Abschnitt (Segment ohne eigene AV-Breite)
export function fahrbahnQuelleVon(x: SegmentHeute): FahrbahnQuelle {
  if (x.heute.quelle === 'hand') return x.z.c.hand?.querschnitt?.fahrbahnQuelle ?? 'hand'
  return x.heute.fahrbahnAusAbschnitt ? 'abschnitt' : 'av'
}
// Text dazu für Liste und Skizzen: «AV», «gemessen», «von Hand», «Abschnitt, Segment zu kurz» bzw. «Abschnitt, AV offen»
export function fahrbahnHerkunftText(x: SegmentHeute): string {
  const q = fahrbahnQuelleVon(x)
  return q === 'hand' ? 'von Hand' : q === 'gemessen' ? 'gemessen' : q === 'abschnitt' ? (x.avGeladen ? 'Abschnitt, Segment zu kurz' : 'Abschnitt, AV offen')
    : x.heute.fahrbahnMessung === 'osm' ? 'AV, aus OSM geschätzt' : 'AV'   // ohne Bord quer zur OSM-Achse (seit 13.11.2026, A3)
}

// Lage der Segmente entlang der Achse des Abschnitts (Station von–bis), aus ihrer Geometrie wie im Plan (planDatenVon),
// unabhängig von der Reihenfolge der Segmente und der Drehung der Achse (abwicklung kehrt sie bei der Einbahn um)
export interface SegmentBereich { candId: number; s0: number; s1: number }
export function segmentBereiche(ab: Pick<Abwicklung, 'station'>, segmente: { id: number; punkte: P[] }[]): SegmentBereich[] {
  return segmente.filter(x => x.punkte.length).map(x => {
    const st = x.punkte.map(p => ab.station(p).s)
    return { candId: x.id, s0: Math.min(...st), s1: Math.max(...st) }
  })
}

// Segment an einer Station (Querschnitt am Luftbild: das Segment des ersten Klicks): das Segment, in dessen Bereich die
// Station liegt (an einer Grenze das erste), sonst das nächste; null ohne Segmente
export function segmentAnStation(s: number, bereiche: SegmentBereich[]): number | null {
  let best: number | null = null, bestD = Infinity
  for (const b of bereiche) {
    const d = s < b.s0 ? b.s0 - s : s > b.s1 ? s - b.s1 : 0
    if (d < bestD - 1e-9) { best = b.candId; bestD = d }
  }
  return best
}

// ── Konzept, Abdeckung, Planung je Segment (seit 12.11.2026, Umsetzungsplan 4.3/5.2, Etappe E3) ─────────────────────────
//
// Das Konzept ist die Planung des Abschnitts (section.aufteilung), nicht gespeichert, sondern daraus gelesen: Führungsform und
// Zielbreite je Seite, Tempo, Routentyp, Kernfahrbahn ja/nein, Sicherheitsstreifen und Haltestellenumbau je Seite. Je Segment
// frei bleiben Parkierung, Fahrspuren, Mittelinsel, Haltestelle, Trottoir und Fahrbahnbreite (Entscheid des Nutzers 12.11.2026).
// Passt das Konzept in einem Segment nicht (auch nicht ohne Parkierung einer bzw. beider Seiten), bekommt das Segment die beste
// Abweichung aus seinem eigenen Katalog (vorschlag.ts, alleVarianten), je Segment tauschbar (section.segmentPlanung).
// Die Konzeptbreite ist ein Zielwert: dieselbe Form schmaler ist eine Abweichung (Abstand 1), keine Konzeptplanung.

export interface KonzeptSeite { ist: IstFuehrungsform; breite: number | null }   // breite null: ohne Breite (Mischverkehr) bzw. unbekannt
export interface Konzept {
  A: KonzeptSeite | null; B: KonzeptSeite | null   // B null auf der Einbahn
  tempo: number | null; route: Routentyp; kern: boolean
  sich: { A: boolean; B: boolean }                 // Sicherheitsstreifen neben der Parkierung (wo das Segment parkiert)
  hsUmbau: { A: boolean; B: boolean }              // Haltestelle mit Veloumfahrung (wirkt nur im Segment mit Haltestelle)
}
// Ein Segment für die Rechnung: Kennung, Länge und der Querschnitt von heute (heuteJeSegment: sec, a0); fahrbahnMin (seit
// 13.11.2026): schmalste Stelle aus der AV [m], fahrbahnMinS ihre Station ab dem Anfang des Segments [m] (fahrbahnImSegment)
// inseln (seit 14.11.2026): Schutzinseln des Segments (heuteJeSegment, inselnImSegment), Engstellen der Planung (planungJeSegment)
export interface SegmentEingabe { candId: number; len: number; sec: Section; a0: Aufteilung; fahrbahnMin?: number; fahrbahnMinS?: number
  inseln?: SegmentInsel[] }
// zusatz (seit 13.11.2026 abends): je Segment, in dem das Konzept nur mit einer Parkierungs- oder Spurmassnahme Platz hat, deren
// Text («Parkierung beidseitig aufheben», «Parkierung Seite A aufheben + Abbiegespur Seite A aufheben»)
export interface Abdeckung { passt: number[]; nicht: number[]; laengePasst: number; laengeTotal: number; zusatz: { candId: number; text: string }[] }
export type SegmentWahl = NonNullable<Section['segmentPlanung']>[number]
// Planung eines Segments: status 'hand' (von Hand geändert, wahl.aufteilung), 'konzept' (das Konzept hat Platz, allenfalls mit
// weniger Parkierung), 'abweichung' (beste bzw. gewählte Variante des Segments), 'offen' (keine Rechnung möglich: hinweis)
//   text: Massnahme; note/noteHeute: Note des Segments mit der Planung und heute (nur zur Anzeige, die Abschnittsnote bleibt
//   die des Konzepts); varianten: Katalog des Segments zum Tauschen, zuerst das Konzept selbst (konzept: true, Abstand 0; seit
//   12.11.2026 E6 auch dort, wo das Konzept passt, damit man nach einer anderen Wahl zurückkann), dann nach Abstand zum Konzept,
//   Note, Rang; hinweis: etwa «gewählte Variante gibt es nicht mehr»; grund: warum das Konzept nicht passt
//   konzeptPasst: das Konzept hat im Segment Platz (ohne Wahl gilt es); erzwungen: das Konzept ist gewählt, obwohl es keinen Platz
//   hat («Konzept erzwingen», Status 'konzept'); fehlt: so viel Fahrbahn fehlt ihm dann (die Bilanz zeigt das Fehlmass)
// Seit 14.11.2026 (Plan Ablauf Bestand/Planung K4, Entscheide 5 und 7) zusätzlich status 'konzeptHand': das Konzept ist eine Planung von
// Hand (Aufteilung.herkunft 'hand') und gilt in jedem Segment WÖRTLICH: alle Elemente mit genau den gezeichneten Breiten, auch die
// Fahrspuren, ohne automatische Abweichung; planRest nennt Rest bzw. Fehlmass gegenüber der verfügbaren Fahrbahn und dem Seitenraum
// des Segments (getrennt; Text planRestText, auch beim Status 'hand'). Ein eigener Status statt eines Merkmals an 'konzept', weil sich fast alles
// unterscheidet (keine Abweichung, kein Erzwingen, keine Engstelle aus der Platzprüfung, eigene Marke «Konzept von Hand» in Kasten,
// Bericht und Plan, Zeichnung mit Planbreiten); TypeScript verlangt so an jeder Stelle mit Statustexten eine Entscheidung.
// Die Variantenwahl je Segment (Abweichung von Hand gewählt) und «Von Hand anpassen» (status 'hand') bleiben. Der Eintrag des
// Konzepts in varianten trägt hand: true; konzeptPasst ist dort immer true (ohne Wahl gilt das Konzept, das Fehlmass steht in planRest).
export interface SegmentVariante { text: string; noteNach: number; k: Eingaben; abstand: number; konzept?: boolean; hand?: boolean }
// Rest bzw. Fehlmass einer Planung von Hand im Segment (seit 14.11.2026): Fahrbahn (Fahrbahnelemente gegen die verfügbare Fahrbahn des
// Segments) und Seitenraum (übrige Elemente gegen den Seitenraum von heute des Segments) getrennt, je wie heuteRest
// ({ verfuegbar, elemente, rest }, rest negativ = Fehlmass, NaN ohne verfügbares Mass)
export interface PlanRest { fahrbahn: HeuteRest; seitenraum: HeuteRest }
export const KONZEPT_HAND = 'Konzept von Hand'
export interface SegmentPlan {
  candId: number
  status: 'konzept' | 'konzeptHand' | 'abweichung' | 'hand' | 'offen'
  planRest?: PlanRest
  text: string
  aufteilung: Aufteilung | null
  note: number | null
  noteHeute: number | null
  varianten: SegmentVariante[]
  konzeptPasst?: boolean
  erzwungen?: boolean
  fehlt?: number
  hinweis?: string
  grund?: string
  // schmalste Stelle (seit 13.11.2026): nur zur Anzeige; die Aufteilung bleibt im Normalquerschnitt (Median)
  schmalste?: { breite: number; s?: number }
  // Engstelle (seit 13.11.2026 abends, Entscheid des Nutzers): das Konzept hat an der schmalsten Stelle auch ohne Parkierung keinen
  // Platz; es bleibt trotzdem das Konzept (Status 'konzept'), der Hinweis nennt die Engstelle, der Plan markiert sie (Engstelle)
  engstelle?: Engstelle
  // Schutzinseln als Engstelle (seit 14.11.2026, Plan Ablauf Bestand/Planung K1): je Insel des Segments die Restbreite der Fahrbahn
  // neben ihr je Richtung (InselEngstelle); nur Hinweis (Text auch in hinweis), Status und Aufteilung bleiben
  inseln?: InselEngstelle[]
}
// Schutzinsel als Engstelle in der Planung eines Segments (seit 14.11.2026): rest = freie Breite der Seite minus die Planbreiten der
// Elemente dieser Seite ausser den Fahrspuren (Breite der Fahrspur neben der Insel; mehrere Spuren einer Richtung zusammen), null
// unbekannt; spuren = Zahl der Fahrspuren je Richtung; mindest = Mindestmass dieser Spuren zusammen; unterMin je Richtung; text wie
// im Hinweis («Insel I1 2,10 × 7 m bei 15 m: Fahrspur neben der Insel Richtung A 2,45 m, Richtung B 2,55 m (Mindestmass 3,00 m;
// örtlich gemessen an drei Querschnitten)»)
// Regel des Nutzers (14.11.2026): Der zulaufende Velostreifen läuft neben der Insel mit seiner Breite weiter; die Fahrbahn daneben
// ist nur noch die Restfahrbahn (freie Breite − Velostreifen), z. B. frei 3,20, Velostreifen 1,80 → Restfahrbahn 1,40. Das ist kein
// Mangel, denn Autos dürfen den Velostreifen befahren: geprüft wird die befahrbare Breite (durchfahrt = Restfahrbahn + Velostreifen
// der Seite, velo) gegen das Mindestmass der Fahrspuren; unterMin nur, wenn auch sie darunter liegt.
export interface InselEngstelle extends SegmentInsel {
  rest: { a: number | null; b: number | null }; spuren: { a: number; b: number }; mindest: { a: number; b: number }
  velo: { a: number; b: number }; durchfahrt: { a: number | null; b: number | null }
  unterMin: { a: boolean; b: boolean }; text: string
}
// Engstelle eines Segments (seit 13.11.2026 abends): breite = schmalste Stelle wie angezeigt [m], s ihre Station ab dem Anfang des
// Segments, bedarf = Fahrbahn (Bord–Bord in der AV), die das Konzept ohne Parkierung braucht (AV-Minimum + Fehlmass), fehlt =
// Fehlmass an der Engstelle, element = Velo-Element des Konzepts («Velostreifen 2,50 m», «Velostreifen 2,50 m beidseits»; fehlt
// ohne Velo-Element mit Breite), seite = Seite des Velo-Elements für die Markierung im Plan (beidseitig: A)
export interface Engstelle { breite: number; s?: number; bedarf: number; fehlt: number; element?: string; seite: AB }

const RS: IstFuehrungsform = 'Radstreifen', RADSPUR: IstFuehrungsform = 'Radspur', MISCH: IstFuehrungsform = 'Mischverkehr'
const RW: IstFuehrungsform = 'Radweg strassenbegleitend / Geschützter Radstreifen'
const r2 = (x: number) => Math.round(x * 100) / 100
const abrunden = (x: number) => Math.round(Math.floor(x / 0.05 + 1e-9) * 5) / 100
const m2 = (x: number) => `${numDE(x, 2)} m`
export type AB = 'A' | 'B'

// Konzept aus der Planung des Abschnitts. Form je Seite aus formJeSeite (Velostreifen mit Pfosten ist dort schon ein Radweg;
// an der Kernfahrbahn liest es den Velostreifen am Rand, kern = true). Basel: ein Velostreifen auf einer Seite, die heute eine
// Radspur ist oder deren Vorschlag eine Radspur nennt, bleibt eine Radspur (wie abschnittMitAufteilung). Eine Seite mit
// umgebauter Haltestelle behält wie in der Bewertung die Führungsform von heute (der Querschnitt zeigt die Haltestelle).
// Planung «wie heute» (Teile wie die Ausgangslage) → kein Konzept («Konzept wählen»).
// Seit 14.11.2026 (Plan Ablauf Bestand/Planung K4, Entscheid 7) nach dem Zustand der Planung (herkunft, sonst a.herkunft): 'start' →
// kein Konzept; 'hand' und 'vorschlag' → ein Konzept, auch wenn die Teile denen von heute gleichen (eine eigene Planung «so lassen» ist
// eine Planung). Nur ohne jeden Zustand (ältere Daten, Aufrufe ohne Segmente) gilt der Vergleich mit der Ausgangslage wie bisher.
export function konzeptVon(section: Section, a: Aufteilung, stadt: Stadt = 'bern',
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>, herkunft?: PlanHerkunft): Konzept | null {
  if (!a?.teile?.length) return null
  const h = herkunft ?? a.herkunft
  if (h === 'start') return null
  if (!h && JSON.stringify(a.teile) === JSON.stringify(startAufteilung(section, stadt, breiten).teile)) return null
  const hsUmbau = { A: a.haltestellentyp?.A === HS_UMFAHRUNG, B: a.haltestellentyp?.B === HS_UMFAHRUNG }
  const einbahn = section.richtung === 'eine'
  const sich = { A: false, B: false }
  const seite = (s: AB): KonzeptSeite | null => {
    if (s === 'B' && einbahn) return null
    const heute = s === 'A' ? seiteA(section) : seiteB(section)
    // VC7: Form der Variante ausserhalb der Haltestelle (formUmbau); ältere Planungen ohne sie: die Form von heute
    if (hsUmbau[s]) return a.formUmbau?.[s] ?? (heute.ist ? { ist: heute.ist, breite: Number.isFinite(heute.breite) ? heute.breite : null } : null)
    const f = formJeSeite(a.teile, s)
    if (!f) return null
    sich[s] = f.sicherheitsstreifen
    const ist: IstFuehrungsform = f.ist === RS && (heute.ist === RADSPUR || /Radspur/.test(a.vorschlag ?? '')) ? RADSPUR : f.ist
    return { ist, breite: ist !== MISCH && Number.isFinite(f.breite) ? f.breite : null }
  }
  const A = seite('A'), B = seite('B')
  if (!A && !B) return null
  const tempo = a.tempo ?? (Number.isFinite(section.speed) ? section.speed : null)
  return { A, B, tempo, route: section.routentyp || 'Velohauptroute', kern: a.teile.some(t => t.art === 'Kernfahrbahn'), sich, hsUmbau }
}

// Konzept aus den Eingaben einer Variante (für die Abdeckung der Zeilen im Vorschlagskasten, ohne den Umweg über die Teile);
// Breiten wie aufteilungAusVorschlag sie setzt (Breite, Annahme, Ersatz der Platzprüfung)
function konzeptAusEingaben(k: Eingaben): Konzept {
  const seite = (s: AB): KonzeptSeite | null => {
    if (s === 'B' && k.einbahn) return null
    const f = s === 'A' ? k.ist : k.geg
    if (!f) return null
    const an = k.annahme?.[s]
    const b = k.breite[s] ?? (an && an.form === f ? an.breite : null) ?? (f === RS || f === RADSPUR || f === RW ? k.quer?.ersatz ?? null : null)
    return { ist: f, breite: f === MISCH ? null : b }
  }
  const umbau = new Set(k.hsUmbau ?? [])
  return { A: seite('A'), B: seite('B'), tempo: k.kmh, route: k.route, kern: !!k.quer?.kern,
    sich: { A: k.park.A && k.sich.A, B: k.park.B && k.sich.B }, hsUmbau: { A: umbau.has('A'), B: umbau.has('B') } }
}

// Verfügbare Fahrbahn eines Segments wie im Vorschlagskasten (Mass der Ausgangslage, sonst des Segments), mit
// Randsteinanpassung nur als einfache Prüfung mit dem Trottoir des Segments (ohne binäre Suche; Plan 9)
// Schmalste Stelle (seit 13.11.2026, Entscheid des Nutzers): Ist sie bekannt (seg.fahrbahnMin) und kleiner, rechnet die
// Platzprüfung (Abdeckung, Konzept im Segment, Katalog der Abweichung) mit ihr: das Konzept muss auch an der Engstelle Platz
// haben. Mit Mittelinsel in der Ausgangslage ist deren Fahrbahn die an der Insel (samt Insel, breiter als der Median); dann
// zählt nur die Einengung gegenüber dem Median (Median − Minimum). Die Aufteilung rechnet weiter mit dem Normalquerschnitt.
// Seit 14.11.2026 hat eine Schutzinsel (bis SCHUTZINSEL_MAX_M) kein Element in der Ausgangslage (startAufteilung): das Segment rechnet
// dann mit dem Median wie ohne Insel, die Insel steht als Engstelle (inselEngstellen); der Fall «mit Mittelinsel» gilt nur noch für
// längere Inseln und einen von Hand aufgenommenen Querschnitt mit Insel.
// Seit 13.11.2026 abends zweistufig: fbNormal ist das Mass des Normalquerschnitts (Median bzw. Mass der Ausgangslage, mit
// Randsteinanpassung wie fb), fb das der Engstelle (ohne bekannte schmalste Stelle gleich fbNormal). konzeptImSegment prüft
// den Normalquerschnitt mit der Parkierung des Versuchs, die Engstelle ohne Parkierung (dort steht meist keine, etwa an einer
// Einmündung); bis dahin prüfte es die Engstelle mit der Parkierung von heute und hob darum mehr Parkierung auf als nötig.
// Seit 13.11.2026 später am Abend entscheidet nur noch fbNormal; fb dient der Information zur Engstelle (konzeptImSegment).
function fahrbahnImSegment(seg: SegmentEingabe, stadt: Stadt, randstein: boolean): { fb: number | null; fbNormal: number | null; ta: TrottoirAnpassung | null
  schmalste?: { breite: number; s?: number } } {
  const ta = randstein ? trottoirAnpassung(seg.sec, seg.a0, stadt) : null
  const fbN = Number.isFinite(seg.a0.fahrbahn) ? seg.a0.fahrbahn : seg.sec.fahrbahnbreite
  if (!Number.isFinite(fbN)) return { fb: null, fbNormal: null, ta }
  let fb0 = fbN, schmalste: { breite: number; s?: number } | undefined
  const min = seg.fahrbahnMin
  if (min != null && Number.isFinite(min)) {
    const mitInsel = seg.a0.teile.some(t => t.art === 'Mittelinsel')
    const eng = mitInsel ? (Number.isFinite(seg.sec.fahrbahnbreite) ? r2(fbN - Math.max(0, seg.sec.fahrbahnbreite - min)) : fbN) : min
    if (eng < fbN - 1e-9) { fb0 = eng; schmalste = { breite: eng, ...(seg.fahrbahnMinS != null ? { s: seg.fahrbahnMinS } : {}) } }
  }
  const mitRand = (x: number) => (ta ? fahrbahnMitRandstein(x, ta) : x)
  return { fb: mitRand(fb0), fbNormal: mitRand(fbN), ta, ...(schmalste ? { schmalste } : {}) }
}
// Platz an der Engstelle (seit 13.11.2026 abends): Eingaben x eines Versuchs ohne Parkierung (ohneParkierung, beide Seiten),
// mit der Fahrbahn der Engstelle fbEng (ohne Mittelinsel), Konzept angewendet und geprüft. heute: Eingaben des Segments; für die
// Prüfung des Haltestellenbereichs ebenfalls ohne Parkierung, sonst schlüge sie allein wegen der Parkierung an.
function passtAnEngstelle(x: Eingaben, K: Konzept, heute: Eingaben, fbEng: number): ReturnType<typeof konzeptPasst> & { k: Eingaben } {
  const xEng = ohneParkierung(x, null) ?? kopie(x)
  xEng.fahrbahn = r2(fbEng - x.insel)
  const k = konzeptAnwenden(xEng, K)
  return { ...konzeptPasst(k, K, ohneParkierung(heute, null) ?? heute), k }
}
// Text der schmalsten Stelle, z. B. «schmalste Stelle 9,80 m (bei 120 m)»
const schmalText = (x: { breite: number; s?: number }) => `schmalste Stelle ${m2(x.breite)}${x.s != null ? ` (bei ${numDE(x.s, 0)} m)` : ''}`

// Fahrspuren je Richtung in der Ausgangslage eines Segments (seit 13.11.2026), so wie spurenUebertragen sie übernimmt: Richtung B =
// Seite B, sonst (Richtung A oder ohne Richtung, Einbahn) Seite A. undefined, wenn spurenUebertragen nicht greift (Kern,
// Velostrasse, Mittelinsel, gemeinsame Fahrbahn) oder keine Spur da ist
function spurenVon(a0: Aufteilung): { A: number; B: number } | undefined {
  if (a0.teile.some(sperrt)) return undefined
  const sp = a0.teile.filter(SPUR)
  if (!sp.length) return undefined
  return { A: sp.filter(t => t.richtung !== 'B').length, B: sp.filter(t => t.richtung === 'B').length }
}

// Das Konzept in einem Segment: mit der Parkierung von heute, sonst ohne die Parkierung der schlechteren Seite, sonst ohne
// jede (wie parkOptionen im Katalog; Einbahn zuerst Seite A). Die Form bleibt, nur die Parkierung ist je Segment frei.
// Seit 13.11.2026 zählen die Fahrspuren des Segments (spurenVon, konzeptPasst): hat es mehr als eine je Richtung, folgt auf
// jeden Versuch derselbe ohne die Abbiegespuren (spurOptionen, Rang 3; Form und Tempo bleiben, darum Status «Konzept» mit dem
// Zusatz im Text). Rechnet die Prüfung mit der schmalsten Stelle, nennt der Grund sie statt der Fahrbahn.
// Seit 13.11.2026 abends (Entscheid des Nutzers): über passt/nicht passt entscheidet allein der Normalquerschnitt (fbNormal)
// mit der Parkierung des Versuchs. Eine kurze Engstelle (AV-Minimum, etwa an einer Trottoirnase oder Einmündung) verhindert die
// Lösung nicht mehr: für den passenden Versuch prüft passtAnEngstelle die Engstelle ohne Parkierung nur zur Information; reicht
// es dort nicht, steht das in engstelle (Hinweis je Segment, Markierung im Plan). Bis dahin (zweistufig) fiel das Konzept an
// der Engstelle durch (Grund «…, schmalste Stelle 5,00 m (bei 15 m), ohne Parkierung»).
// fb: Engstelle (wie fahrbahnImSegment), fbNormal: Normalquerschnitt (Katalog der Abweichung); e: Eingaben des Segments mit fbNormal
interface KonzeptImSegment { passt: boolean; fehlt: number; k: Eingaben; e: Eingaben; park: string; spur: string; grund?: string; fb: number | null
  fbNormal: number | null; ta: TrottoirAnpassung | null; schmalste?: { breite: number; s?: number }; engstelle?: Engstelle }
// Velo-Element des Konzepts als Text (seit 13.11.2026 abends) und die Seite, auf der es liegt: «Velostreifen 2,50 m» (eine Seite),
// «Velostreifen 2,50 m beidseits» (gleich auf beiden), «Seite A Velostreifen 2,50 m, Seite B Radweg 2,00 m»; ohne Element mit
// Breite (Mischverkehr) undefined und Seite A
function veloElement(k: Eingaben): { text?: string; seite: AB } {
  const el = (s: AB) => {
    const f = s === 'A' ? k.ist : k.geg, b = k.breite[s]
    return f && f !== MISCH && b != null ? `${formAnzeige(f)} ${m2(b)}` : null
  }
  const a = el('A'), b = k.einbahn ? null : el('B')
  if (a && b) return { text: a === b ? `${a} beidseits` : `Seite A ${a}, Seite B ${b}`, seite: 'A' }
  if (b) return { text: b, seite: 'B' }
  return a ? { text: a, seite: 'A' } : { seite: 'A' }
}
// Hinweis zur Engstelle (seit 13.11.2026 abends), z. B. «schmalste Stelle 6,30 m (bei 15 m): Velostreifen 2,50 m dort ohne Platz
// (fehlen 0,30 m)»; ohne Velo-Element «… Konzept dort ohne Platz …»
export const engstelleText = (x: Engstelle): string =>
  `${schmalText(x)}: ${x.element ?? 'Konzept'} dort ohne Platz (fehlen ${m2(x.fehlt)})`
function konzeptImSegment(seg: SegmentEingabe, K: Konzept, stadt: Stadt, breiten: Partial<Record<IstFuehrungsform, BreitenSoll>> | undefined,
  randstein: boolean, section?: Section): KonzeptImSegment {
  const { fb, fbNormal, ta, schmalste } = fahrbahnImSegment(seg, stadt, randstein)
  const e = eingabenVon(seg.sec, stadt, breiten)
  // VC7: Haltestelle aus dem Segment (seg.sec.oev ist die des Segments, samt «Haltestelle» von Hand), nicht aus dem Abschnitt: sonst
  // bekam jedes Segment den Querschnitt des Haltestellenumbaus. Nur wo der Abschnitt die Haltestelle aus den Segmenten kennt (oev);
  // eine Haltestelle nur am Abschnitt von Hand (Haltestellentyp) gilt weiter in jedem Segment
  if (section?.oev?.oevHalt) e.halt = !!seg.sec.oev?.oevHalt
  e.fahrbahn = fbNormal == null ? null : r2(fbNormal - e.insel)
  const sp = spurenVon(seg.a0)
  if (sp) e.spuren = sp; else delete e.spuren
  const parkVersuche: [Eingaben, string][] = [[e, '']]
  if (e.park.A && e.park.B) {
    const erste: AB = e.einbahn ? 'A' : schlechtereSeite(seg.sec, e)
    parkVersuche.push([ohneParkierung(e, erste)!, `Parkierung Seite ${erste} aufheben`], [ohneParkierung(e, null)!, 'Parkierung beidseitig aufheben'])
  } else if (e.park.A || e.park.B) parkVersuche.push([ohneParkierung(e, null)!, `Parkierung Seite ${e.park.A ? 'A' : 'B'} aufheben`])
  const versuche: [Eingaben, string, string][] = parkVersuche.flatMap(([x, park]) =>
    [[x, park, ''] as [Eingaben, string, string], ...spurOptionen(x).map(([spur, y]): [Eingaben, string, string] => [y, park, spur])])
  const auchOhne = (park: string, spur: string) => [park.replace(/^Parkierung (.*) aufheben$/, 'ohne Parkierung $1'),
    spur.replace(/^(.*) aufheben$/, 'ohne $1')].filter(Boolean)
  let letzter: KonzeptImSegment | null = null
  for (const [x, park, spur] of versuche) {
    const k = konzeptAnwenden(x, K)
    const p = konzeptPasst(k, K, e)
    let grund = p.grund
    const ohne = auchOhne(park, spur)
    if (grund && ohne.length) grund += ` (auch ${ohne.join(' und ')})`
    letzter = { passt: p.passt, fehlt: p.fehlt, k, e, park, spur, fb, fbNormal, ta, ...(grund ? { grund } : {}), ...(schmalste ? { schmalste } : {}) }
    if (!p.passt) continue
    // Engstelle nur zur Information (ohne Parkierung, dort steht meist keine)
    if (schmalste && fb != null) {
      const q = passtAnEngstelle(x, K, e, fb)
      if (!q.passt && q.fehlt > 1e-9) {
        const v = veloElement(k), min = seg.fahrbahnMin ?? schmalste.breite
        letzter.engstelle = { breite: schmalste.breite, ...(schmalste.s != null ? { s: schmalste.s } : {}), bedarf: r2(min + q.fehlt), fehlt: q.fehlt,
          ...(v.text ? { element: v.text } : {}), seite: v.seite }
      }
    }
    return letzter
  }
  return letzter!
}

// Fussverkehrsnetz des Abschnitts in die Ausgangslage der Segmente (seit 12.11.2026, E6): heuteJeSegment kennt es nicht, ohne
// gäbe es im Segment keine Randsteinanpassung (trottoirAnpassung liest a.fussnetz), und die Prüfung der Trottoirs fehlte
// Codeprüfung 16.11.2026 (VC8): das Netz der Planung gilt immer (Wahl von Hand oder Geoportal, beide für den ganzen Abschnitt); vorher
// nur, wo die Ausgangslage keines hatte, und eine Wahl von Hand neben dem Netz aus dem Geoportal kam in den Segmenten nicht an
export function mitFussnetz(segmente: SegmentEingabe[], fussnetz: Aufteilung['fussnetz']): SegmentEingabe[] {
  return fussnetz ? segmente.map(x => (x.a0.fussnetz === fussnetz ? x : { ...x, a0: { ...x.a0, fussnetz } })) : segmente
}

// Abdeckung eines Konzepts: in welchen Segmenten es Platz hat (Anzeige «passt in 4 von 5 Segmenten (410 von 520 m)»)
export function abdeckung(section: Section, segmente: SegmentEingabe[], K: Konzept, stadt: Stadt = 'bern',
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>, randstein = false): Abdeckung {
  const out: Abdeckung = { passt: [], nicht: [], laengePasst: 0, laengeTotal: 0, zusatz: [] }
  for (const seg of segmente) {
    const ki = konzeptImSegment(seg, K, stadt, breiten, randstein, section), ok = ki.passt
    ;(ok ? out.passt : out.nicht).push(seg.candId)
    const zusatz = [ki.park, ki.spur].filter(Boolean).join(' + ')
    if (ok && zusatz) out.zusatz.push({ candId: seg.candId, text: zusatz })
    out.laengeTotal += seg.len
    if (ok) out.laengePasst += seg.len
  }
  out.laengePasst = r2(out.laengePasst); out.laengeTotal = r2(out.laengeTotal)
  return out
}

// Zusätzliche Massnahmen der Abdeckung als Text für die Marke «passt in allen Segmenten (…)» (seit 13.11.2026 abends), z. B.
// «1.1, 1.2: zusätzlich Parkierung beidseitig aufheben». Massnahmen, die schon im Text der Variante stehen («Parkierung Seite A
// aufheben + …»), fallen weg; Segmente mit derselben Massnahme stehen zusammen. nr: Segmentnummer, sonst die candId. '' ohne Zusatz.
export function zusatzText(abd: Pick<Abdeckung, 'zusatz'>, variante: string, nr: (candId: number) => string | undefined = () => undefined): string {
  const gruppen = new Map<string, string[]>()
  for (const z of abd.zusatz ?? []) {
    const rest = z.text.split(' + ').filter(t => !variante.includes(t)).join(' + ')
    if (!rest) continue
    gruppen.set(rest, [...(gruppen.get(rest) ?? []), nr(z.candId) || String(z.candId)])
  }
  return [...gruppen].map(([t, ids]) => `${ids.join(', ')}: zusätzlich ${t}`).join('; ')
}

// Vorschlag des Abschnitts mit Abdeckung (Entscheid 12.11.2026): wie vorschlagRechnen bzw. vorschlagMitRandstein am Abschnitt,
// geprüft gegen den Querschnitt JEDES Segments. Seit 14.11.2026 (Plan Ablauf Bestand/Planung K3, Entscheide 12 und 22):
//   - keine vorzeitige Rückkehr mehr: liefert der Abschnitt keine Variante, die das Ziel erreicht (kein Vorschlag, nur eine
//     Verbesserung oder ein Pilot), wird der Katalog des Abschnitts OHNE Platzprüfung am Abschnitt gegen die wirksamen Daten jedes
//     Segments geprüft (abdeckung); vorher blieb es beim «kein Vorschlag», auch wenn eine Variante in den Segmenten Platz hatte
//   - Rangfolge der Empfehlung: zuerst vollständige Abdeckung, dann die grösste abgedeckte Streckenlänge (nicht die Zahl der Segmente,
//     damit das Teilen eines OSM-Ways die Empfehlung nicht ändert), bei Gleichstand die Rangfolge der Varianten (der Vorschlag des
//     Abschnitts zuerst, dann die Treffer nach nachRang). Bis dahin blieb ohne volle Abdeckung immer der Vorschlag des Abschnitts.
// Der Vermerk nennt «passt in n von m Segmenten (x von y m)».
//   abdeckung: je Text (Vorschlag, Alternativen, «alle», geprüfte Treffer) die Abdeckung seines Konzepts
//   randstein: Trottoiranpassung des Abschnitts (wie im Vorschlagskasten); die Segmente prüfen dann ebenfalls mit Randstein
//   ta (seit E6): mit Randstein die Trottoirs, mit denen der Vorschlag rechnet (wie vorschlagMitRandstein), für die Anzeige
export function vorschlagMitAbdeckung(section0: Section, segmenteRoh: SegmentEingabe[], fahrbahn: number | null, stadt: Stadt = 'bern',
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>, randstein?: TrottoirAnpassung | null):
  { v: Vorschlag; abdeckung: Map<string, Abdeckung>; konzeptVoll: boolean; ta?: TrottoirAnpassung | null } {
  // Codeprüfung 16.11.2026 (VC9): die Fahrbahn kommt aus dem Querschnitt der Planung (Musterquerschnitt); führt er keine Mittelinsel, wird
  // die Insel des Abschnitts (die längste, oft in einem anderen Segment) nicht von ihr abgezogen
  const ohneInsel = !!section0.mittelinsel && !!section0.aufteilung?.teile.length && !section0.aufteilung.teile.some(t => t.art === 'Mittelinsel')
  const section: Section = ohneInsel ? { ...section0, mittelinsel: null } : section0
  const r = randstein && fahrbahn != null ? vorschlagMitRandstein(section, fahrbahn, randstein, stadt, breiten) : null
  const erg = (x: { v: Vorschlag; abdeckung: Map<string, Abdeckung>; konzeptVoll: boolean }) => (r ? { ...x, ta: r.ta } : x)
  const segmente = mitFussnetz(segmenteRoh, section.aufteilung?.fussnetz)
  const v0 = r?.v ?? vorschlagRechnen(section, fahrbahn, stadt, breiten)
  const mitR = !!r
  const abd = new Map<string, Abdeckung>()
  const voll = (a: Abdeckung) => !a.nicht.length
  const pruefe = (text: string, k: Eingaben): Abdeckung => {
    const t = ohneQ(text, stadt)
    let a = abd.get(t)
    if (!a) { a = abdeckung(section, segmente, konzeptAusEingaben(k), stadt, breiten, mitR); abd.set(t, a) }
    return a
  }
  const n = segmente.length
  const passtText = (a: Abdeckung) => `passt in ${a.passt.length} von ${n} Segmenten (${numDE(a.laengePasst, 0)} von ${numDE(a.laengeTotal, 0)} m)`
  // keine Massnahme nötig: bleibt
  if (v0.erreicht === true && v0.rang === 0) return erg({ v: v0, abdeckung: abd, konzeptVoll: true })
  const mitVariante = !!v0.k && !!v0.rang
  const a0 = mitVariante ? pruefe(v0.text, v0.k!) : null
  if (mitVariante) {
    for (const x of v0.alternativen) pruefe(x.text, x.k)
    for (const x of v0.alle ?? []) pruefe(x.text, x.k)
  }
  // erreicht der Abschnitt das Ziel mit einer Variante (kein Pilot), zählt seine Fahrbahn; sonst ohne Platzprüfung am Abschnitt
  const abschnittZiel = mitVariante && v0.erreicht === true && !v0.text.includes('(Pilot)')
  if (abschnittZiel && voll(a0!)) return erg({ v: v0, abdeckung: abd, konzeptVoll: true })
  if (!n) return erg({ v: v0, abdeckung: abd, konzeptVoll: !!a0 && voll(a0) })
  const fbV = fahrbahn != null && r ? fahrbahnMitRandstein(fahrbahn, r.ta) : fahrbahn
  const kat = katalog(section, abschnittZiel ? fbV : null, stadt, breiten)
  const treffer = kat.liste.filter(c => c.n >= ZIEL && !c.text.includes('(Pilot)')).sort(nachRang)
  // Kandidaten in der Rangfolge: der Vorschlag des Abschnitts zuerst, dann die Treffer; die erste volle Abdeckung gewinnt
  type Kand0 = { text: string; k: Eingaben; rang: number; n: number; a: Abdeckung; abschnitt?: boolean }
  const kand: Kand0[] = abschnittZiel ? [{ text: v0.text, k: v0.k!, rang: v0.rang!, n: v0.noteNach ?? NaN, a: a0!, abschnitt: true }] : []
  for (const c of treffer) {
    const text = ohneQ(c.text, stadt)
    if (kand.some(x => x.text === text)) continue
    const a = pruefe(c.text, c.k)
    kand.push({ text, k: c.k, rang: c.rang, n: c.n, a })
    if (voll(a)) break
  }
  const beste = besteAbdeckung(kand)
  const vermerk = (t: string) => [t, v0.vermerk].filter(Boolean).join(' · ')
  // eine Verbesserung bzw. ein Pilot des Abschnitts, der in allen Segmenten Platz hat, bleibt, wenn keine Variante mit dem Ziel überall passt
  if (a0 && voll(a0) && !(beste && voll(beste.a))) return erg({ v: v0, abdeckung: abd, konzeptVoll: true })
  if (!beste || beste.abschnitt || !(beste.a.laengePasst > 0)) {
    const t = a0 ? `Keine Variante hat in allen Segmenten Platz; der Vorschlag ${passtText(a0)}`
      : kand.length ? 'Auch in den Segmenten hat keine Variante des Katalogs Platz' : ''
    return erg({ v: { ...v0, vermerk: vermerk(t) }, abdeckung: abd, konzeptVoll: false })
  }
  const vollB = voll(beste.a)
  const davor = abschnittZiel ? `in der Rangfolge davor: «${v0.text}», ${passtText(a0!)}`
    : `der Abschnitt als Ganzes hat keine Variante mit Note ${numDE(ZIEL, 1)} (${v0.blocker || (v0.teilweise ? 'nur eine Verbesserung' : 'nur im Pilot')})`
  const grund = vollB ? `Vorgeschlagen, weil in allen Segmenten möglich; ${davor}`
    : `Vorgeschlagen, weil auf der grössten Länge möglich: ${passtText(beste.a)}; ${davor}`
  const { teilweise: _t, ...v0ohne } = v0
  const v: Vorschlag = { ...v0ohne, erreicht: true, blocker: '', rang: beste.rang, text: beste.text, noteNach: beste.n, k: beste.k,
    alternative: abschnittZiel ? `${v0.text} → ${numDE(v0.noteNach ?? NaN, 1)} (passt in ${a0!.passt.length} von ${n} Segmenten)` : '',
    alternativen: [...(mitVariante ? [{ text: v0.text, noteNach: v0.noteNach!, k: v0.k! }] : []), ...v0.alternativen.filter(x => x.text !== beste.text)],
    vermerk: vermerk(grund) }
  return erg({ v, abdeckung: abd, konzeptVoll: vollB })
}
// Rangfolge der Empfehlung (seit 14.11.2026, Entscheid 22): zuerst die erste mit vollständiger Abdeckung, sonst die mit der grössten
// abgedeckten Streckenlänge, bei Gleichstand die erste in der Reihenfolge der Kandidaten (Rangfolge der Varianten). Die Zahl der
// Segmente zählt nicht: Teilt man einen OSM-Way, ändert sich die Empfehlung nicht. Beispiel: A passt in 1 von 2 Segmenten
// (300 von 400 m), B in 2 von 3 (200 von 400 m) → A.
export function besteAbdeckung<T extends { a: Pick<Abdeckung, 'nicht' | 'laengePasst'> }>(kand: T[]): T | undefined {
  return kand.find(x => !x.a.nicht.length) ?? kand.reduce<T | undefined>((b, x) => (!b || x.a.laengePasst > b.a.laengePasst + 1e-9 ? x : b), undefined)
}

// Fahrspuren des Segments in die Planung übernehmen: aufteilungAusVorschlag setzt immer eine bzw. zwei Fahrspuren; das Segment
// kann mehr haben (Abbiegespuren) mit eigener Richtung, Markierung und Bild (Beispiel: drei Spuren mit Pfeilen vor dem Knoten).
// Ersetzt werden die Spuren der Mitte (Fahrspur, Tram) durch die des Segments, Breite = Mitte / Zahl, auf 5 cm abgerundet.
// Unverändert bleibt die Planung mit Kernfahrbahn, Velostrasse, Mittelinsel oder gemeinsamer Fahrbahn (dort bestimmt die
// Planung die Mitte), und wenn das Segment heute eine gemeinsame Fahrbahn hat.
// Seit 13.11.2026 mit spurWeg (Massnahme «Abbiegespur aufheben», Eingaben.spurWeg): je Richtung so viele Spuren weniger
// (ohneAbbiegespuren).
const SPUR = (t: Teil) => t.art === 'Fahrspur' || t.art === 'Tram'
const sperrt = (t: Teil) => t.art === 'Kernfahrbahn' || t.art === 'Velostrasse' || t.art === 'Mittelinsel' || t.art === 'Gemeinsam'
// Spuren einer Richtung ohne n Abbiegespuren (seit 13.11.2026). spuren: in Fahrtrichtung von innen (Mitte) nach aussen. Es fällt
// zuerst die innerste reine Abbiegespur weg (Pfeil ohne «geradeaus», etwa «links»: die Geradeausspur bleibt), sonst die
// innerste Fahrspur (keine Tramspur); die übrigen behalten ihre Pfeile. Eine Spur bleibt immer.
// zusammen (Hinweis des Nutzers 16.11.2026): die Pfeile einer aufgehobenen Spur gehen auf die Nachbarspur derselben Richtung über
// (aus «geradeaus» und «links-geradeaus» wird eine Spur «links-geradeaus»); eine Spur ohne Markierung bleibt ohne
export function ohneAbbiegespuren(spuren: Teil[], n: number, zusammen?: Map<Teil, Markierung>): Teil[] {
  const xs = [...spuren]
  const abbiegen = (t: Teil) => { const p = pfeileVon(t.markierung); return t.art === 'Fahrspur' && p.length > 0 && !p.includes('geradeaus') }
  const pfeile = (t: Teil) => pfeileVon(zusammen?.get(t) ?? t.markierung)
  for (let i = 0; i < n && xs.length > 1; i++) {
    let j = xs.findIndex(abbiegen)
    if (j < 0) j = xs.findIndex(t => t.art === 'Fahrspur')
    if (j < 0) break
    const [weg] = xs.splice(j, 1)
    const nachbar = xs[Math.min(j, xs.length - 1)]
    if (zusammen && nachbar && pfeile(nachbar).length && pfeile(weg).length)
      zusammen.set(nachbar, markierungAus([...pfeile(nachbar), ...pfeile(weg)]))
  }
  return xs
}
// Mit Mittelinsel (Hinweis des Nutzers 16.11.2026, Kirchenfeldstrasse): die Spuren der Planung bleiben (je Seite der Insel), sie bekommen
// Richtung und Pfeile der Spuren von heute derselben Richtung, von der Mitte nach aussen; hat heute eine Richtung mehr Spuren als die
// Planung, gehen deren Pfeile auf die äusserste Spur der Planung über (zwei Spuren «geradeaus» und «links-geradeaus» → eine Spur
// «links-geradeaus»). Kern, Velostrasse und gemeinsame Fahrbahn bleiben ohne Pfeile
function pfeileMitInsel(a: Aufteilung, a0: Aufteilung, spurWeg?: Eingaben['spurWeg']): Aufteilung {
  const iI = a.teile.findIndex(t => t.art === 'Mittelinsel')
  const zusammen = new Map<Teil, Markierung>()
  const heute = a0.teile.filter(SPUR)
  const hA = ohneAbbiegespuren(heute.filter(t => t.richtung !== 'B'), spurWeg?.A ?? 0, zusammen)
  const hB = ohneAbbiegespuren(heute.filter(t => t.richtung === 'B').reverse(), spurWeg?.B ?? 0, zusammen)
  const pA = a.teile.flatMap((t, i) => (i > iI && SPUR(t) ? [i] : []))
  const pB = a.teile.flatMap((t, i) => (i < iI && SPUR(t) ? [i] : [])).reverse()
  const teile = a.teile.map(t => ({ ...t }))
  const setze = (p: number[], h: Teil[], r: 'A' | 'B') => {
    if (!p.length || !h.length) return
    p.forEach((i, k) => {
      const quellen = k === p.length - 1 ? h.slice(k) : h[k] ? [h[k]] : []
      const ps = quellen.flatMap(t => pfeileVon(zusammen.get(t) ?? t.markierung))
      const ohne = quellen.some(t => !pfeileVon(zusammen.get(t) ?? t.markierung).length)
      const { markierung: _m, ...rest } = teile[i]
      teile[i] = { ...rest, richtung: r, ...(ps.length && !ohne ? { markierung: markierungAus(ps) } : {}) }
    })
  }
  setze(pA, hA, 'A'); setze(pB, hB, 'B')
  return { ...a, teile }
}
export function spurenUebertragen(a: Aufteilung, a0: Aufteilung, spurWeg?: Eingaben['spurWeg']): Aufteilung {
  const nurInsel = (t: Teil) => sperrt(t) && t.art !== 'Mittelinsel'
  if (a.teile.some(t => t.art === 'Mittelinsel') && !a.teile.some(nurInsel) && !a0.teile.some(nurInsel)) return pfeileMitInsel(a, a0, spurWeg)
  if (a.teile.some(sperrt) || a0.teile.some(sperrt)) return a
  const idx = a.teile.flatMap((t, i) => (SPUR(t) ? [i] : []))
  let heute = a0.teile.filter(SPUR)
  const zusammen = new Map<Teil, Markierung>()
  if (spurWeg?.A || spurWeg?.B) {
    // Seite A: Richtung A oder ohne Richtung (Einbahn), in der Skizze von der Mitte nach aussen; Seite B: in der Skizze von aussen
    // zur Mitte, darum umgekehrt
    const bleibt = new Set<Teil>([...ohneAbbiegespuren(heute.filter(t => t.richtung !== 'B'), spurWeg.A ?? 0, zusammen),
      ...ohneAbbiegespuren(heute.filter(t => t.richtung === 'B').reverse(), spurWeg.B ?? 0, zusammen)])
    heute = heute.filter(t => bleibt.has(t))
  }
  if (!idx.length || !heute.length || idx[idx.length - 1] - idx[0] + 1 !== idx.length) return a
  const mitte = idx.reduce((x, i) => x + a.teile[i].breite, 0)
  const b = abrunden(mitte / heute.length)
  const neu: Teil[] = heute.map(t => { const m = zusammen.get(t) ?? t.markierung
    return { art: t.art, breite: b, ...(t.richtung ? { richtung: t.richtung } : {}), ...(m ? { markierung: m } : {}), ...(t.bild ? { bild: t.bild } : {}) } })
  return { ...a, teile: [...a.teile.slice(0, idx[0]), ...neu, ...a.teile.slice(idx[idx.length - 1] + 1)] }
}

// Massnahmen des Konzepts im Segment, z. B. «Velostreifen beidseitig 1,80 m» oder «Tempo 30 + Seite A Radweg 2,00 m,
// Seite B Mischverkehr»; seit 13.11.2026 abends ohne den Vorsatz «Konzept: » (den setzt planungJeSegment einmal vor alles)
function konzeptText(K: Konzept, k: Eingaben, speedHeute: number): string {
  const teil = (s: AB) => {
    const f = s === 'A' ? k.ist : k.geg
    if (!f) return ''
    const b = k.breite[s]
    return `${formAnzeige(f)}${b != null && f !== MISCH ? ` ${m2(b)}` : ''}`
  }
  const a = teil('A'), b = k.einbahn ? '' : teil('B')
  let form = !b ? a : a === b ? `${formAnzeige(k.ist!)} beidseitig${k.breite.A != null && k.ist !== MISCH ? ` ${m2(k.breite.A)}` : ''}`
    : `Seite A ${a}, Seite B ${b}`
  if (K.kern && k.quer?.kernM != null) form += ` als Kernfahrbahn (Kern ${m2(k.quer.kernM)})`
  const vor = [...(K.tempo != null && K.tempo !== speedHeute ? [`Tempo ${K.tempo}`] : []),
    ...(k.hsUmbau ?? []).map(s => `Haltestelle Seite ${s} umbauen`)]
  return [...vor, form].join(' + ')
}

// Abstand einer Variante zum Konzept: 0 gleiche Formen und Tempo (auch mit Haltestellenumbau, Rang 5), 1 gleiche Form, aber
// schmaler (reduziertes Mass, schmaler Kern als Pilot), 2 andere Form (auch Kern statt Velostreifen), 3 anderes Tempo
function abstandZumKonzept(k: Eingaben, K: Konzept): number {
  if (K.tempo != null && k.kmh !== K.tempo) return 3
  const seiten: AB[] = k.einbahn ? ['A'] : ['A', 'B']
  const form = (s: AB) => (s === 'A' ? k.ist : k.geg)
  if (seiten.some(s => K[s] && form(s) !== K[s]!.ist) || !!k.quer?.kern !== K.kern) return 2
  const schmaler = seiten.some(s => {
    const z = K[s]?.breite
    return z != null && (form(s) === RS || form(s) === RADSPUR || form(s) === RW) && (k.breite[s] ?? 0) < z - 1e-9
  })
  return schmaler || k.quer?.stufe === 'minimal' || k.quer?.pilot ? 1 : 0
}

const leerVorschlag = (text: string, k: Eingaben): Vorschlag =>
  ({ erreicht: true, text, noteVor: null, alternative: '', alternativen: [], blocker: '', vermerk: '', varianten: 0, k })

// Text des Konzepts im Segment erkennen (Eintrag «Konzept» der Variantenliste, auch mit vorangestellter Parkierung). Die Texte
// des Katalogs enthalten «Konzept:» nie; so findet eine gespeicherte Wahl das Konzept auch, wenn sich die Parkierung im Segment
// seither geändert hat (anderer Vorsatz «Parkierung … aufheben»). Seit 13.11.2026 abends steht «Konzept: » vorne («Konzept:
// Parkierung Seite A aufheben + Velostreifen 2,50 m»); gespeicherte Wahlen in der alten Form («Parkierung … + Konzept: …»)
// gelten weiter.
export const istKonzeptText = (t: string | undefined): boolean => !!t && /(^|\+ )Konzept: /.test(t)

// Konzept erzwingen: die Fahrspuren (bzw. die gemeinsame Fahrbahn) bekommen zusammen das Fehlmass dazu, damit sie die Breite
// haben, mit der das Konzept rechnet; die Bilanz zeigt dann das Fehlmass rot. aufteilungAusVorschlag gibt der Mitte sonst nur,
// was übrig bleibt (die Prüfung der Fahrspur wäre rot, die Bilanz aber ausgeglichen). Kern und Velostrasse: unverändert
// (der Kern hat seine Breite schon, die Velostrasse ist die Mitte).
function mitFehlmass(a: Aufteilung, fehlt: number): Aufteilung {
  if (!(fehlt > 1e-9)) return a
  // Codeprüfung 16.11.2026 (VC34): auch die Kernfahrbahn (das erzwungene Konzept rechnete den Kern auf den Rest herunter, die Bilanz ging auf)
  const idx = a.teile.flatMap((t, i) => (t.art === 'Fahrspur' || t.art === 'Tram' || t.art === 'Gemeinsam' || t.art === 'Kernfahrbahn' ? [i] : []))
  if (!idx.length) return a
  const je = Math.ceil(fehlt / idx.length / 0.05 - 1e-9) * 0.05
  return { ...a, teile: a.teile.map((t, i) => (idx.includes(i) ? { ...t, breite: r2(t.breite + je) } : t)) }
}

// Planung eines Segments (Plan 5.2 Punkt 2), Reihenfolge: von Hand (wahl.aufteilung) → gewählte Variante (wahl.variante, seit
// 12.11.2026 E6 auch dort, wo das Konzept passt; der Konzepttext wählt das Konzept, ohne Platz «erzwungen») → Konzept mit der
// Parkierung von heute, ohne eine Seite, ohne beide → Abweichung (kleinster Abstand, dann beste Note, dann Rangfolge) → offen.
// Danach die Fahrspuren des Segments (spurenUebertragen). randstein: der Abschnitt hat die Randsteinanpassung gewählt.
// Seit 14.11.2026 mit den Schutzinseln des Segments als Engstelle (mitInselEngstellen): Restbreite je Richtung neben jeder Insel in
// inseln und als Hinweis; Status und Aufteilung bleiben (der Velostreifen läuft mit seiner Breite weiter, Entscheid 2).
export function planungJeSegment(section: Section, K: Konzept, seg: SegmentEingabe, wahl: SegmentWahl | undefined, stadt: Stadt,
  breiten: Partial<Record<IstFuehrungsform, BreitenSoll>> | undefined, randstein: boolean): SegmentPlan {
  return mitInselEngstellen(planungJeSegmentRoh(section, K, seg, wahl, stadt, breiten, randstein), seg, stadt)
}
function planungJeSegmentRoh(section: Section, K: Konzept, seg: SegmentEingabe, wahl: SegmentWahl | undefined, stadt: Stadt,
  breiten: Partial<Record<IstFuehrungsform, BreitenSoll>> | undefined, randstein: boolean): SegmentPlan {
  const noteHeute = bewerteAbschnitt(seg.sec, stadt, breiten).note
  const notePlan = (a: Aufteilung) => bewerteAufteilung(seg.sec, a, stadt, breiten).note
  // spurWeg: Abbiegespuren, die die Variante aufhebt (spurenUebertragen übernimmt entsprechend weniger Spuren)
  const plan = (status: SegmentPlan['status'], text: string, a: Aufteilung | null, rest: Partial<SegmentPlan> = {}, spurWeg?: Eingaben['spurWeg']): SegmentPlan => {
    const aufteilung = a ? spurenUebertragen(a, seg.a0, spurWeg) : null
    return { candId: seg.candId, status, text, aufteilung, note: aufteilung ? notePlan(aufteilung) : null, noteHeute, varianten: [], ...rest }
  }
  if (wahl?.aufteilung) return segmentVonHand(seg, wahl.aufteilung, noteHeute, notePlan(wahl.aufteilung))
  const ki = konzeptImSegment(seg, K, stadt, breiten, randstein, section)
  const grund = ki.passt ? undefined : ki.grund
  const mitGrund = { ...(grund ? { grund } : {}), ...(ki.schmalste ? { schmalste: ki.schmalste } : {}) }
  // Engstelle (seit 13.11.2026 abends): nur beim Konzept, als Hinweis; der Status bleibt 'konzept'
  const engHinweis = ki.engstelle ? engstelleText(ki.engstelle) : undefined
  // Konzept im Segment: passt es, mit der Parkierung des ersten passenden Versuchs; sonst mit der des letzten (beidseitig ohne,
  // kleinstes Fehlmass) und den Fahrspuren in der Breite, mit der das Konzept rechnet (mitFehlmass)
  // Text (seit 13.11.2026 abends): einmal «Konzept: » vorne, dann die Massnahmen («Konzept: Parkierung Seite A aufheben +
  // Velostreifen 2,50 m»); bis dahin «Parkierung … aufheben + Konzept: …»
  const kText = `Konzept: ${[ki.park, ki.spur, konzeptText(K, ki.k, seg.sec.speed)].filter(Boolean).join(' + ')}${ki.passt ? '' : ' (erzwungen)'}`
  const kRoh = aufteilungAusVorschlag(seg.sec, seg.a0, leerVorschlag(kText, ki.k), ki.ta)
  const kAufteilung = kRoh && !ki.passt ? mitFehlmass(kRoh, ki.fehlt) : kRoh
  const kEintrag: SegmentVariante | null = kAufteilung
    ? { text: kText, noteNach: notePlan(spurenUebertragen(kAufteilung, seg.a0, ki.k.spurWeg)) ?? NaN, k: ki.k, abstand: 0, konzept: true } : null
  // Katalog des Segments (Abweichungen zum Tauschen); Varianten, die die Note unter die von heute senken, fallen weg.
  // Mit dem Normalquerschnitt (fbNormal) gerechnet; seit 13.11.2026 abends ohne Filter an der Engstelle und ohne die Varianten
  // des Katalogs mit der Engstelle (Entscheid des Nutzers: die Engstelle verhindert keine Lösung, sie ist nur ein Hinweis)
  const kat = alleVarianten(seg.sec, ki.fbNormal, stadt, breiten)
  const noteOk = (c: (typeof kat.liste)[number]) => kat.n0 == null || c.n >= kat.n0 - 1e-9
  const sortiert = (kat.blocker ? [] : kat.liste.filter(noteOk))
    .map(c => ({ c, abstand: abstandZumKonzept(c.k, K) }))
    .sort((x, y) => x.abstand - y.abstand || y.c.n - x.c.n || nachRang(x.c, y.c))
  // gleicher Text aus zwei Stufen (Standard und reduziert mit derselben Endbreite): nur der erste, die Wahl speichert den Text
  const gesehen = new Set<string>()
  const katListe0: SegmentVariante[] = sortiert.filter(({ c }) => !gesehen.has(c.text) && !!gesehen.add(c.text))
    .map(({ c, abstand }) => ({ text: c.text, noteNach: c.n, k: c.k, abstand }))
  // Katalogvarianten, die dieselbe Aufteilung ergeben wie das Konzept (seit 13.11.2026 abends; Nutzer: «Konzept: Parkierung Seite A
  // aufheben + Velostreifen 2,50 m» und «Parkierung Seite A aufheben + Velostreifen markieren Seite A 2,50 m» standen doppelt in
  // der Liste), fallen weg; eine gespeicherte Wahl mit ihrem Text gilt als Wahl des Konzepts
  // Codeprüfung 16.11.2026 (VC35): mit Tempo und Haltestellentyp («Tempo 30 + Velostreifen» ist nicht das Konzept «Velostreifen»)
  const teileVon = (a: Aufteilung | null, spurWeg?: Eingaben['spurWeg']) => (a
    ? JSON.stringify([spurenUebertragen(a, seg.a0, spurWeg).teile, a.tempo ?? null, a.haltestellentyp ?? null]) : null)
  const kTeile = kEintrag && ki.passt ? teileVon(kAufteilung, ki.k.spurWeg) : null
  const konzeptGleich = new Set(kTeile == null ? [] : katListe0.filter(v => teileVon(aufteilungAusVorschlag(seg.sec, seg.a0, leerVorschlag(v.text, v.k), ki.ta), v.k.spurWeg) === kTeile).map(v => v.text))
  const katListe = katListe0.filter(v => !konzeptGleich.has(v.text))
  const varianten = [...(kEintrag ? [kEintrag] : []), ...katListe]
  const basis = { varianten, konzeptPasst: ki.passt }
  const konzeptPlan = (erzwungen: boolean, hinweis0?: string) => {
    if (!kAufteilung) return plan('offen', kText, null, { ...basis, hinweis: 'Fahrbahnbreite des Segments fehlt: kein Querschnitt', ...mitGrund })
    const hinweis = [hinweis0, engHinweis].filter(Boolean).join(' · ')
    return plan('konzept', kText, kAufteilung, { ...basis, ...(erzwungen ? { erzwungen: true, fehlt: ki.fehlt } : {}), ...(hinweis ? { hinweis } : {}), ...mitGrund,
      ...(ki.engstelle ? { engstelle: ki.engstelle } : {}) }, ki.k.spurWeg)
  }
  // Wahl des Nutzers zuerst (je Segment tauschbar, auch wo das Konzept passt)
  let hinweis: string | undefined
  if (wahl?.variante) {
    if (istKonzeptText(wahl.variante) || konzeptGleich.has(wahl.variante)) return konzeptPlan(!ki.passt)
    const w = katListe.find(x => x.text === wahl.variante)
    if (w) {
      const a = aufteilungAusVorschlag(seg.sec, seg.a0, leerVorschlag(w.text, w.k), ki.ta)
      if (a) return plan('abweichung', w.text, a, { ...basis, ...mitGrund }, w.k.spurWeg)
    }
    hinweis = `Die gewählte Variante «${wahl.variante}» gibt es in diesem Segment nicht mehr; automatisch gewählt`
  }
  if (ki.passt) return konzeptPlan(false, hinweis)
  // Abweichung: die erste Variante des Katalogs (kleinster Abstand zum Konzept, beste Note, Rangfolge)
  if (kat.blocker) return plan('offen', '', null, { ...basis, hinweis: kat.blocker, ...mitGrund })
  if (!katListe.length) return plan('offen', '', null, { ...basis, hinweis: 'keine Variante im Katalog des Segments', ...mitGrund })
  const gewaehlt = katListe[0]
  const a = aufteilungAusVorschlag(seg.sec, seg.a0, leerVorschlag(gewaehlt.text, gewaehlt.k), ki.ta)
  if (!a) return plan('offen', gewaehlt.text, null, { ...basis, hinweis: 'Fahrbahnbreite des Segments fehlt: kein Querschnitt', ...mitGrund })
  return plan('abweichung', gewaehlt.text, a, { ...basis, ...(hinweis ? { hinweis } : {}), ...mitGrund }, gewaehlt.k.spurWeg)
}

// ── Restbreite neben den Schutzinseln (seit 14.11.2026, Plan Ablauf Bestand/Planung K1) ──────────────────────────────────────
// Elemente der Fahrbahn einer Seite: vor der ersten Spur (Seite B) bzw. nach der letzten (Seite A), wie die Stapel im Plan
// (Bestandsplan.lagenZwischen). Abgezogen wird alles ausser den Fahrspuren und dem Abstellen (Parkierung, Velo-/Motorradfelder,
// Parklet): an einer Schutzinsel (Querung) steht keine Parkierung, die Parkreihe endet davor; ihr Platz gehört dort der Fahrbahn
// (Annahme). Velostreifen, Sicherheitsstreifen, Trennstreifen, Radweg und Umweltspur am Rand laufen markiert weiter und zählen.
// Mit Randsteinanpassung (oder einem anderen Trottoir in der Planung) rückt der Bord: die freie Breite (gemessen am Bord der AV)
// ändert sich um den Unterschied des Trottoirs der Seite zwischen Planung und dem Trottoir, das die Planung ohne Randsteinanpassung
// hätte (trottoirHeute je Seite, vorschlag.trottoirWieHeute; null bzw. NaN: keines, dann kein Unterschied).
const INSEL_SPUR = new Set<Teil['art']>(['Fahrspur', 'Tram', 'Umweltspur', 'Gemeinsam', 'Kernfahrbahn', 'Velostrasse'])
const ABSTELLEN = new Set<Teil['art']>(['Parkierung', 'Veloabstellplatz', 'Parklet'])
const QUERSCHNITTE: Record<number, string> = { 1: 'einem Querschnitt', 2: 'zwei Querschnitten', 3: 'drei Querschnitten' }
const trottoirSeite = (teile: Teil[], s: AB): number | null => {
  const t = s === 'B' ? teile[0] : teile[teile.length - 1]
  return t?.art === 'Trottoir' && Number.isFinite(t.breite) ? t.breite : null
}
export function inselEngstellen(plan: Teil[], trottoirHeute: { A?: number | null; B?: number | null }, inseln: SegmentInsel[], einbahn: boolean,
  stadt: Stadt = 'bern'): InselEngstelle[] {
  const fb = plan.filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite))
  // Insel als Element der Planung (Insel über SCHUTZINSEL_MAX_M, Querschnitt von Hand): dort keine eigene Engstelle
  if (fb.some(t => t.art === 'Mittelinsel')) return []
  const iErst = fb.findIndex(t => INSEL_SPUR.has(t.art))
  if (iErst < 0) return []
  let iLetzt = iErst
  fb.forEach((t, i) => { if (INSEL_SPUR.has(t.art)) iLetzt = i })
  const belegt = (xs: Teil[]) => r2(xs.filter(t => !ABSTELLEN.has(t.art)).reduce((m, t) => m + t.breite, 0))
  const rand = { A: belegt(fb.slice(iLetzt + 1)), B: belegt(fb.slice(0, iErst)) }
  // Velostreifen am Rand je Seite: läuft weiter und darf von Autos befahren werden (Regel des Nutzers 14.11.2026, InselEngstelle)
  const velo = (xs: Teil[]) => r2(xs.filter(t => t.art === 'Velostreifen').reduce((m, t) => m + t.breite, 0))
  const veloRand = { A: velo(fb.slice(iLetzt + 1)), B: velo(fb.slice(0, iErst)) }
  // Bord gerückt (Trottoir der Planung breiter als heute: weniger frei)
  const rueck = (s: AB) => {
    const p = trottoirSeite(plan, s), h = trottoirHeute[s]
    return p != null && h != null && Number.isFinite(h) && Math.abs(p - h) > 0.005 ? r2(p - h) : 0
  }
  // Spuren je Richtung: nach der Richtung des Elements, sonst nach der Lage (linke Hälfte Richtung B); ein einziges Element ohne
  // Richtung (Kernfahrbahn, Fahrbahn ohne Mittellinie, Velostrasse, Einbahn mit einer Spur) teilt die Insel in je eine Spur
  const spuren = fb.slice(iErst, iLetzt + 1).filter(t => INSEL_SPUR.has(t.art))
  const minSpur = (art: 'Fahrspur' | 'Tram') => { const v = vorgabe(art, stadt); return v?.min ?? v?.wert ?? 3 }
  const minFs = minSpur('Fahrspur')
  const n = { A: 0, B: 0 }, mindest = { A: 0, B: 0 }
  if (spuren.length === 1 && spuren[0].richtung !== 'A' && spuren[0].richtung !== 'B') { n.A = n.B = 1; mindest.A = mindest.B = minFs }
  else spuren.forEach((t, i) => {
    const r: AB = t.richtung === 'A' || t.richtung === 'B' ? t.richtung : i < spuren.length / 2 - 1e-9 ? 'B' : 'A'
    n[r]++; mindest[r] = r2(mindest[r] + (t.art === 'Tram' ? minSpur('Tram') : minFs))
  })
  const richt = einbahn ? 'Seite' : 'Richtung'
  return inseln.map(x => {
    const rest = { A: x.frei.a == null ? null : r2(x.frei.a - rueck('A') - rand.A), B: x.frei.b == null ? null : r2(x.frei.b - rueck('B') - rand.B) }
    const durch = { A: rest.A == null ? null : r2(rest.A + veloRand.A), B: rest.B == null ? null : r2(rest.B + veloRand.B) }
    const unter = (s: AB) => n[s] > 0 && durch[s] != null && durch[s]! < mindest[s] - 1e-9
    const mehrere = n.A > 1 || n.B > 1
    const mitVelo = veloRand.A > 0 || veloRand.B > 0
    const teil = (s: AB) => {
      const w = rest[s] == null ? 'unbekannt' : m2(rest[s]!)
      if (!n[s]) return `${richt} ${s} ohne Fahrspur (${w})`
      const spur = `${richt} ${s} ${n[s] > 1 ? `${n[s]} Fahrspuren zusammen ` : mehrere || (mitVelo && !veloRand[s]) ? 'Fahrspur ' : ''}${w}`
      return veloRand[s] > 0 ? `${spur}, befahrbar mit Velostreifen ${durch[s] == null ? 'unbekannt' : m2(durch[s]!)}` : spur
    }
    const minText = mehrere ? `Mindestmass ${richt} A ${m2(mindest.A)}, ${richt} B ${m2(mindest.B)}`
      : `Mindestmass ${m2(Math.max(mindest.A, mindest.B))}`
    const lage = x.lageAngenommen ? 'Lage der Insel angenommen: mittig' : `örtlich gemessen an ${QUERSCHNITTE[x.querschnitte ?? 1] ?? `${x.querschnitte} Querschnitten`}`
    const kopf = mitVelo ? 'Velostreifen läuft weiter, Autos dürfen ihn befahren; Restfahrbahn neben der Insel' : mehrere ? 'neben der Insel' : 'Fahrspur neben der Insel'
    const text = `Insel ${x.nr} ${numDE(x.breite, 2)} × ${numDE(x.laenge, 0)} m${x.s != null ? ` bei ${numDE(x.s, 0)} m` : ''}: `
      + `${kopf} ${teil('A')}${mitVelo ? ';' : ','} ${teil('B')} (${minText}; ${lage})`
    return { ...x, rest: { a: rest.A, b: rest.B }, spuren: { a: n.A, b: n.B }, mindest: { a: mindest.A, b: mindest.B },
      velo: { a: veloRand.A, b: veloRand.B }, durchfahrt: { a: durch.A, b: durch.B }, unterMin: { a: unter('A'), b: unter('B') }, text }
  })
}
// Kurztext einer Seite für die Klammer im Plan, z. B. «Insel I1 · Richtung A: Fahrspur 2,22 m (Mindestmass 3,00 m)»
// bzw. mit Velostreifen (Regel des Nutzers 14.11.2026) «Insel I1 · Richtung A: Restfahrbahn 1,42 m, mit Velostreifen 3,92 m (Mindestmass 3,00 m)»
export function inselKurzText(x: InselEngstelle, s: AB, einbahn = false): string {
  const k = s === 'A' ? 'a' : 'b', n = x.spuren[k], r = x.rest[k], v = x.velo?.[k] ?? 0, d = x.durchfahrt?.[k]
  const w = r == null ? 'unbekannt' : m2(r)
  const kopf = `Insel ${x.nr} · ${einbahn ? 'Seite' : 'Richtung'} ${s}: `
  if (n && v > 0) return `${kopf}Restfahrbahn ${w}, mit Velostreifen ${d == null ? 'unbekannt' : m2(d)} (Mindestmass ${m2(x.mindest[k])})`
  return `${kopf}${n > 1 ? `${n} Fahrspuren zusammen` : n ? 'Fahrspur' : 'ohne Fahrspur'} ${w}` + (n ? ` (Mindestmass ${m2(x.mindest[k])})` : '')
}
function mitInselEngstellen(p: SegmentPlan, seg: SegmentEingabe, stadt: Stadt): SegmentPlan {
  if (!seg.inseln?.length || !p.aufteilung) return p
  const xs = inselEngstellen(p.aufteilung.teile, { A: trottoirWieHeute(seg.sec, 'A', stadt), B: trottoirWieHeute(seg.sec, 'B', stadt) }, seg.inseln,
    seg.sec.richtung === 'eine', stadt)
  if (!xs.length) return p
  return { ...p, inseln: xs, hinweis: [p.hinweis, ...xs.map(x => x.text)].filter(Boolean).join(' · ') }
}

// ── Planung von Hand je Segment (seit 14.11.2026, Plan Ablauf Bestand/Planung K4, Entscheid 5) ───────────────────────────────────
// Rest bzw. Fehlmass einer Planung im Segment, Fahrbahn und Seitenraum getrennt (PlanRest): Fahrbahnelemente gegen a.fahrbahn (die
// verfügbare Fahrbahn), übrige Elemente gegen a.seitenraum (ohne: der Seitenraum von heute aus den Trottoirs, mitSeitenraum)
export function planRestVon(a: Aufteilung, sec: Section): PlanRest {
  const s = mitSeitenraum(a, sec)
  const fahrbahn = heuteRest(a)
  const elemente = r2(a.teile.filter(t => !istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite)).reduce((m, t) => m + t.breite, 0))
  const verfuegbar = s.seitenraum != null && Number.isFinite(s.seitenraum) ? s.seitenraum : NaN
  return { fahrbahn, seitenraum: { verfuegbar, elemente, rest: Number.isFinite(verfuegbar) ? r2(verfuegbar - elemente) : NaN } }
}
// Text zu Rest und Fehlmass, nur was abweicht (ab 1 cm), z. B. «Fahrbahn: Fehlmass 1,80 m (verfügbar 8,00 m, Elemente 9,80 m)»; ''
// ohne Abweichung
export function planRestText(r: PlanRest): string {
  const teil = (wo: string, x: HeuteRest) => {
    const t = restText(x)
    return t ? `${wo}: ${t} m (verfügbar ${m2(x.verfuegbar)}, Elemente ${m2(x.elemente)})` : ''
  }
  return [teil('Fahrbahn', r.fahrbahn), teil('Seitenraum', r.seitenraum)].filter(Boolean).join(' · ')
}
// Fehlt dem Segment Fahrbahn (Fehlmass ab 1 cm)?
export const planFehlmass = (p: Pick<SegmentPlan, 'planRest'>): boolean =>
  !!p.planRest && Number.isFinite(p.planRest.fahrbahn.rest) && p.planRest.fahrbahn.rest <= -REST_TOLERANZ_M + 1e-9
// Planung eines Segments von Hand (segmentPlanung[candId].aufteilung, Status 'hand'): wörtlich, mit Rest bzw. Fehlmass gegenüber ihrer
// eigenen verfügbaren Fahrbahn (seit 14.11.2026; die Liste bearbeitet sie samt Fahrbahn) und dem Seitenraum des Segments
function segmentVonHand(seg: SegmentEingabe, a: Aufteilung, noteHeute: number | null, note: number | null): SegmentPlan {
  // Codeprüfung 16.11.2026 (VC33): die kopierte Massnahme nur als Ausgangspunkt nennen; nach «Von Hand anpassen» kann die Liste sie aufheben
  return { candId: seg.candId, status: 'hand', text: a.vorschlag ? `ausgehend von «${a.vorschlag}»` : 'Planung von Hand', aufteilung: a, note, noteHeute,
    varianten: [], planRest: planRestVon(a, seg.sec) }
}
// Das Konzept von Hand in einem Segment (Status 'konzeptHand'): jedes Segment bekommt genau die Teile des Konzepts (Kopie, auch die
// Fahrspuren und die Mittelinsel), mit der verfügbaren Fahrbahn und dem Seitenraum DES SEGMENTS; Rest bzw. Fehlmass in planRest (Text:
// planRestText; Kasten, Bericht und Plan zeigen ihn eigens). Keine automatische Abweichung (Entscheid 5). Je Segment bleibt die Wahl
// einer Variante aus seinem Katalog (Status 'abweichung', wie gewählt) und die Planung von Hand (wahl.aufteilung, Status 'hand'). Die
// Schutzinseln des Segments gelten als Engstelle wie beim Konzept (mitInselEngstellen). K: das Konzept des Abschnitts (für den Abstand
// der Varianten), null ohne Velo-Form.
function planungHandImSegment(a: Aufteilung, K: Konzept | null, seg: SegmentEingabe, wahl: SegmentWahl | undefined, stadt: Stadt,
  breiten: Partial<Record<IstFuehrungsform, BreitenSoll>> | undefined): SegmentPlan {
  const noteHeute = bewerteAbschnitt(seg.sec, stadt, breiten).note
  const notePlan = (x: Aufteilung) => bewerteAufteilung(seg.sec, x, stadt, breiten).note
  if (wahl?.aufteilung) return mitInselEngstellen(segmentVonHand(seg, wahl.aufteilung, noteHeute, notePlan(wahl.aufteilung)), seg, stadt)
  const fb = Number.isFinite(seg.a0.fahrbahn) ? seg.a0.fahrbahn : seg.sec.fahrbahnbreite
  const plan: Aufteilung = { ...a, teile: a.teile.map(t => ({ ...t })), fahrbahn: fb, seitenraum: mitSeitenraum(seg.a0, seg.sec).seitenraum }
  const planRest = planRestVon(plan, seg.sec)
  const e = eingabenVon(seg.sec, stadt, breiten)
  // Katalog des Segments zum Wählen (wie beim Konzept; Varianten, die die Note unter die von heute senken, fallen weg)
  const { fbNormal, ta } = fahrbahnImSegment(seg, stadt, false)
  const kat = alleVarianten(seg.sec, fbNormal, stadt, breiten)
  const noteOk = (c: (typeof kat.liste)[number]) => kat.n0 == null || c.n >= kat.n0 - 1e-9
  const gesehen = new Set<string>()
  const katListe: SegmentVariante[] = (kat.blocker ? [] : kat.liste.filter(noteOk))
    .map(c => ({ c, abstand: K ? abstandZumKonzept(c.k, K) : 2 }))
    .sort((x, y) => x.abstand - y.abstand || y.c.n - x.c.n || nachRang(x.c, y.c))
    .filter(({ c }) => !gesehen.has(c.text) && !!gesehen.add(c.text))
    .map(({ c, abstand }) => ({ text: c.text, noteNach: c.n, k: c.k, abstand }))
  const note = notePlan(plan)
  const varianten: SegmentVariante[] = [{ text: KONZEPT_HAND, noteNach: note ?? NaN, k: e, abstand: 0, konzept: true, hand: true }, ...katListe]
  const basis = { varianten, konzeptPasst: true, planRest }
  let hinweis: string | undefined
  if (wahl?.variante && wahl.variante !== KONZEPT_HAND && !istKonzeptText(wahl.variante)) {
    const w = katListe.find(x => x.text === wahl.variante)
    const aw = w ? aufteilungAusVorschlag(seg.sec, seg.a0, leerVorschlag(w.text, w.k), ta) : null
    if (w && aw) {
      const x = spurenUebertragen(aw, seg.a0, w.k.spurWeg)
      return mitInselEngstellen({ candId: seg.candId, status: 'abweichung', text: w.text, aufteilung: x, note: notePlan(x), noteHeute, ...basis,
        planRest: planRestVon(x, seg.sec) }, seg, stadt)
    }
    hinweis = `Die gewählte Variante «${wahl.variante}» gibt es in diesem Segment nicht mehr; es gilt das Konzept von Hand`
  }
  return mitInselEngstellen({ candId: seg.candId, status: 'konzeptHand', text: KONZEPT_HAND, aufteilung: plan, note, noteHeute, ...basis,
    ...(hinweis ? { hinweis } : {}) }, seg, stadt)
}
// Segment ohne Konzept (Planung im Zustand 'start'), aber mit einer Planung von Hand in anderen Segmenten: Status 'offen'
function ohneKonzeptPlan(seg: SegmentEingabe, stadt: Stadt, breiten: Partial<Record<IstFuehrungsform, BreitenSoll>> | undefined): SegmentPlan {
  return { candId: seg.candId, status: 'offen', text: '', aufteilung: null, note: null, noteHeute: bewerteAbschnitt(seg.sec, stadt, breiten).note,
    varianten: [], hinweis: OHNE_KONZEPT }
}

// Planung aller Segmente aus dem Konzept des Abschnitts (section.aufteilung); null ohne Konzept (keine Planung oder wie heute).
// Randsteinanpassung, wenn die Planung des Abschnitts mit ihr übernommen wurde (Text «(mit Randsteinanpassung)»).
// Seit 14.11.2026 (Plan Ablauf Bestand/Planung K4) nach dem Zustand der Planung (herkunftVon; ohne Feld mit dem Muster der Segmente,
// musterAufteilung): 'hand' → jedes Segment wörtlich (planungHandImSegment, Status 'konzeptHand'); 'vorschlag' → wie bisher je Segment
// angepasst (Konzept, Abweichung); 'start' → kein Konzept: null, ausser ein Segment hat eine Planung von Hand (segmentPlanung[candId]
// .aufteilung, «Von Hand anpassen» auch ohne Konzept): dann dieses mit Status 'hand' und die übrigen 'offen'.
export function planungAllerSegmente(section: Section, segmente: SegmentEingabe[], stadt: Stadt = 'bern',
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>): SegmentPlan[] | null {
  const a = section.aufteilung
  if (!a) return null
  const seg = mitFussnetz(segmente, a.fussnetz)
  const herkunft = herkunftVon(a, segmente.length ? musterAufteilung(section, segmente, stadt, breiten) : startAufteilung(section, stadt, breiten))
  const K = konzeptVon(section, a, stadt, breiten, herkunft)
  const wahl = (s: SegmentEingabe) => section.segmentPlanung?.[s.candId]
  if (herkunft === 'hand') return seg.map(s => planungHandImSegment(a, K, s, wahl(s), stadt, breiten))
  if (!K) {
    if (!seg.some(s => wahl(s)?.aufteilung)) return null
    return seg.map(s => {
      const w = wahl(s)?.aufteilung
      return w ? mitInselEngstellen(segmentVonHand(s, w, bewerteAbschnitt(s.sec, stadt, breiten).note, bewerteAufteilung(s.sec, w, stadt, breiten).note), s, stadt)
        : ohneKonzeptPlan(s, stadt, breiten)
    })
  }
  const randstein = /mit Randsteinanpassung/.test(a.vorschlag ?? '')
  return seg.map(s => planungJeSegment(section, K, s, wahl(s), stadt, breiten, randstein))
}

// ── Daten des Übersichtsplans (seit 12.11.2026, Etappe E4; vorher App.planDatenVon) ─────────────────────────────────────
//
// Bestand eines Abschnitts für den Plan (App.bestandLaden): Abwicklung, AV und Parkfelder abgewickelt, Fahrbahnränder,
// OSM-Objekte (null, solange sie laden). App.BestandAnzeige erweitert ihn um die Fehlermeldung.
// bordFlaechen (seit 14.11.2026, Nachtrag B, BK3): AV bis ENDE_ZUGABE_M über die Abschnittsenden, nur für das Bordmodell (planBord)
export interface PlanBestand { ab: Abwicklung; flaechen: PlanFlaeche[]; park: PlanFlaeche[]; raender: Rand[]; osm: BestandOsm | null; bordFlaechen?: PlanFlaeche[] }

// schmalste Stelle aus heuteJeSegment in die SegmentEingabe (seit 13.11.2026); seit 14.11.2026 auch die Schutzinseln (inseln), damit
// alle Aufrufer (Plan, Bericht, Kasten «Planung je Segment») sie ohne eigene Änderung weitergeben
export const minVon = (h: Pick<HeuteSegment, 'fahrbahnMin' | 'fahrbahnMinS' | 'inseln'>): Pick<SegmentEingabe, 'fahrbahnMin' | 'fahrbahnMinS' | 'inseln'> =>
  ({ ...(h.fahrbahnMin != null ? { fahrbahnMin: h.fahrbahnMin } : {}), ...(h.fahrbahnMinS != null ? { fahrbahnMinS: h.fahrbahnMinS } : {}),
    ...(h.inseln?.length ? { inseln: h.inseln } : {}) })

const OHNE_KONZEPT = 'kein Konzept: im Reiter «Planen» eine Planung des Abschnitts übernehmen'

// Engstellen eines Segments im Plan (seit 13.11.2026 abends): zusammenhängende Stationen der Fahrbahnränder (1 m, fahrbahnraender)
// zwischen s0 und s1, an denen Bord–Bord (rechts − links) kleiner ist als der Bedarf des Konzepts ohne Parkierung (eng.bedarf);
// Stationen an einer Einmündung (einmuendung, eine Seite genügt) und ohne beide Ränder unterbrechen den Bereich. breite = Minimum
// im Bereich, text «Engstelle 6,30 m · Velostreifen 2,50 ohne Platz» (Element ohne «m», sonst «Konzept»), seite des Velo-Elements.
// Beispiel: Ränder ±4,0, bei s 20–29 links −2,3 (6,30 m), Bedarf 6,80 → ein Bereich 20–29 mit 6,30 m.
// Seit 13.11.2026 (Plan AV-Geometrie A3) mit den Messquerschnitten des Segments (mess, Station im Plan; messPunkteImPlan), derselben
// Grundlage wie der Kasten (SegmentAv.fahrbahnMin, schmalste Stelle): Stationen ohne gezählte Breite (Einmündung, «Rand unbekannt»,
// Bucht) unterbrechen den Bereich, eine Trottoirnase zählt; so tragen Kasten, Bericht und Klammer dieselbe Zahl am selben Ort. Ohne
// Messquerschnitte im Bereich wie bisher die Fahrbahnränder (Rückfall quer zur OSM-Achse).
export interface MessPunkt { s: number; breite: number | null; zaehlt: boolean }
export function engstellenImPlan(raender: Rand[], s0: number, s1: number, eng: Engstelle, mess?: readonly MessPunkt[]): NonNullable<PlanSegment['engstellen']> {
  const aus: NonNullable<PlanSegment['engstellen']> = []
  const el = eng.element ? eng.element.replace(/ m\b/g, '') : 'Konzept'
  let cur: { s0: number; s1: number; breite: number } | null = null
  const fertig = () => { if (cur) aus.push({ ...cur, breite: r2(cur.breite), text: `Engstelle ${m2(r2(cur.breite))} · ${el} ohne Platz`, seite: eng.seite }); cur = null }
  const imBereich = (s: number) => s >= s0 - 1e-9 && s <= s1 + 1e-9
  const punkte: { s: number; w: number | null }[] = mess?.some(m => imBereich(m.s))
    ? [...mess].sort((a, b) => a.s - b.s).map(m => ({ s: m.s, w: m.zaehlt && m.breite != null ? m.breite : null }))
    : [...raender].sort((a, b) => a.s - b.s).map(r => ({ s: r.s,
      w: r.links != null && r.rechts != null && !r.einmuendung?.links && !r.einmuendung?.rechts ? r.rechts - r.links : null }))
  for (const r of punkte) {
    if (!imBereich(r.s)) continue
    const w = r.w
    if (w == null || !(w < eng.bedarf - 1e-9)) { fertig(); continue }
    if (cur) { cur.s1 = r.s; cur.breite = Math.min(cur.breite, w) } else cur = { s0: r.s, s1: r.s, breite: w }
  }
  fertig()
  return aus
}
// Messquerschnitte eines Segments mit ihrer Station im Plan (Lage des Achspunkts in der Abwicklung des Plans), aufsteigend
export const messPunkteImPlan = (qs: readonly MessQuerschnitt[] | undefined, ab: Pick<Abwicklung, 'station'>): MessPunkt[] | undefined =>
  qs?.length ? qs.map(q => ({ s: ab.station(q.achse).s, breite: q.breite, zaehlt: gezaehlt(q) })).sort((a, b) => a.s - b.s) : undefined

// Klammern der Schutzinseln im Plan (seit 14.11.2026, Plan Ablauf Bestand/Planung K1): je Insel mit Schwerpunkt (nicht die Insel von
// Hand ohne Lage) und je Seite ein Bereich über die Insellänge (Station des Schwerpunkts ± halbe Länge in der Abwicklung des Plans),
// text = inselKurzText, titel = ganzer Hinweis, unterMin: rot statt grau. Eine Grenz-Insel nur im Segment, in dem ihr Schwerpunkt liegt.
export function inselnImPlan(inseln: InselEngstelle[], ab: Pick<Abwicklung, 'station'>, s0: number, s1: number, einbahn = false): NonNullable<PlanSegment['inselEngstellen']> {
  const aus: NonNullable<PlanSegment['inselEngstellen']> = []
  for (const x of inseln) {
    if (!x.c) continue
    const st = ab.station(x.c).s
    if (x.grenze && (st < s0 - 1e-9 || st > s1 + 1e-9)) continue
    for (const seite of ['A', 'B'] as const)
      aus.push({ s0: r2(st - x.laenge / 2), s1: r2(st + x.laenge / 2), text: inselKurzText(x, seite, einbahn), titel: x.text,
        unterMin: x.unterMin[seite === 'A' ? 'a' : 'b'], seite, nr: x.nr })
  }
  return aus
}

// Daten für den Plan (Bestandsplan.tsx) aus dem Abschnitt, seinem Bestand und den Segmenten; Lage der Segmente entlang der
// Achse aus ihrer Geometrie (unabhängig von der Reihenfolge der Segmente). Heute: je Segment der Querschnitt von heute
// (heuteJeSegment). planung: je Segment die Planung aus dem Konzept des Abschnitts (planungAllerSegmente) mit Status
// (Konzept, Abweichung mit Grund, von Hand, offen) und Note des Segments; ohne Konzept (keine Planung oder Planung wie heute)
// die Bänder von heute mit Status «offen». Bis 12.11.2026 zeigte der Planungsplan in allen Segmenten section.aufteilung,
// gerechnet mit der Median-Fahrbahn des Abschnitts. Bestand (AV, OSM-Objekte) bleibt in allen Plänen der Hintergrund.
// modus (seit 13.11.2026, Plan «Drei Pläne», P2): 'bestand' (false), 'planung' (true) oder 'aenderung'.
//   'planung'   die Planung als neuer Ist-Zustand: ein AV-Parkfeld bleibt nur, wo die Planung des Segments an der Mitte des
//               Felds (parkMitteS) auf seiner Seite (parkSeite) die Parkierung nicht aufhebt (parkierungAufgehoben); Felder
//               über die Achse und ausserhalb der Segmente bleiben, seit 13.11.2026 auch alle ausserhalb der Fahrbahn (parkInFahrbahn). Neue Parkierung zeichnet der Plan als Umriss (avPark).
//   'aenderung' alle Parkfelder; je Segment die Änderungen heute → Planung (querschnittAenderungen), der Querschnitt von heute,
//               die wegfallenden Parkfeldgruppen je Seite (parkbilanz) und die Kurzbilanz für die Kopfzeile.
export function planDatenVon(section: Section, bestand: PlanBestand, zeilen: SegmentZeile[], segmentAv: Map<number, SegmentAv> | undefined,
  nummern: Map<number, string> | undefined, city: Stadt, modusVorgabe: boolean | PlanArt = false): PlanDaten {
  const modus: PlanArt = modusVorgabe === true ? 'planung' : modusVorgabe === false ? 'bestand' : modusVorgabe
  const planung = modus !== 'bestand'
  const breiten = CITIES[city].breiten
  // Querschnitt von heute je Segment (heuteJeSegment, Etappe E1): Werte DIESES Segments (Form und Breite je Seite, Spuren,
  // Parkierung, Haltestelle) und seine Fahrbahnbreite aus der AV; DTV, Tempo und Routentyp vom Abschnitt
  const heute = zeilen.map(z => {
    const sav = segmentAv?.get(z.c.id)
    return { z, sav, h: heuteJeSegment(section, z, sav, city, breiten) }
  })
  const plaene = planung
    ? planungAllerSegmente(section, heute.map(({ z, h }) => ({ candId: z.c.id, len: z.c.len, sec: h.sec, a0: h.a0, ...minVon(h) })), city, breiten)
    : null
  const spText = (xs?: string[]) => (!xs ? '–' : `${xs.length} (${xs.map(x => PFEIL_KURZ[x] ?? x).join(' ')})`)
  const segmente = heute.map(({ z, sav, h }, i): PlanSegment => {
      const st = z.c.geom.map(p => bestand.ab.station(zuLv95(p.lat, p.lon)).s)
      const av = trottoirMitHand(sav, handWirksam(z.c.hand, undefined, !!z.c.einbahn).hand?.trottoir, z.aWay)
      const basis = { id: z.c.id, wayId: z.c.wayId, name: z.c.name, s0: Math.min(...st), s1: Math.max(...st), av, hand: !!z.c.hand, nr: nummern?.get(z.c.id),
        // Querschnitt von heute von Hand (seit 14.11.2026, Plan Ablauf Bestand/Planung K8, Entscheid 21): der Bestandesplan zeigt
        // seine Elementkette mit Rest bzw. Fehlmass gegenüber der verfügbaren Fahrbahn des Segments
        heuteVonHand: h.quelle === 'hand', ...(Number.isFinite(h.a0.fahrbahn) ? { verfuegbar: h.a0.fahrbahn } : {}),
        ...(h.sec.richtung === 'eine' ? { einbahn: true } : {}),   // Einbahn (seit 13.11.2026 abends): Piktogramme in Richtung A
        haltestelle: planHaltestelleVon(h.sec, z) }
      if (!planung) {
        const sp = z.sec.spuren
        const spuren = sp ? `Spuren A ${spText(sp.a)}${z.sec.richtung === 'beide' ? ` · B ${spText(sp.b)}` : ''}` : undefined
        return { ...basis, ausgang: h.a0.teile, spuren }
      }
      const p = plaene?.[i]
      if (!p) return { ...basis, ausgang: h.a0.teile, status: 'offen', planText: OHNE_KONZEPT, note: null }
      // planText: Massnahme; bei der Abweichung zuerst der Grund («Konzept braucht 11,00 m, Fahrbahn 10,00 m»), bei «offen» der Hinweis;
      // beim Konzept von Hand (seit 14.11.2026) Rest bzw. Fehlmass (die Marke «Konzept von Hand» setzt der Plan davor)
      const planText = p.status === 'abweichung' ? [p.grund, p.text].filter(Boolean).join(' → ')
        : p.status === 'offen' ? [p.hinweis, p.grund].filter(Boolean).join(' · ') || 'keine Planung möglich'
        : p.status === 'konzeptHand' ? (p.planRest ? planRestText(p.planRest) : '')
        : p.text
      // Engstellen (seit 13.11.2026 abends) in den Plänen der Planung und der Änderungen
      const eng = p.engstelle ? engstellenImPlan(bestand.raender, basis.s0, basis.s1, p.engstelle, messPunkteImPlan(sav?.querschnitte, bestand.ab)) : []
      // Schutzinseln (seit 14.11.2026): je Insel mit Lage und je Seite eine Klammer über die Insellänge; eine Insel über der
      // Segmentgrenze nur im Segment ihres Schwerpunkts (sie steht in beiden)
      const inselEng = inselnImPlan(p.inseln ?? [], bestand.ab, basis.s0, basis.s1, h.sec.richtung === 'eine')
      // Planung von Hand (seit 14.11.2026, Plan Ablauf Bestand/Planung K8, Entscheide 17, 20 und 21): Konzept von Hand oder Segment von
      // Hand; der Plan zeichnet dieses Segment mit den Planbreiten (nicht anteilig) und misst Rest bzw. Fehlmass an der Masskette gegen
      // die verfügbare Fahrbahn der Planung des Segments (verfuegbar)
      const vonHand = !!p.aufteilung && (p.status === 'konzeptHand' || p.status === 'hand')
      const fbPlan = vonHand ? p.aufteilung!.fahrbahn : NaN
      return { ...basis, ausgang: p.aufteilung?.teile ?? h.a0.teile, status: p.status, planText, note: p.note, ...(eng.length ? { engstellen: eng } : {}),
        ...(inselEng.length ? { inselEngstellen: inselEng } : {}),
        ...(vonHand ? { planVonHand: true, ...(Number.isFinite(fbPlan) ? { verfuegbar: fbPlan } : {}) } : {}) }
    }).sort((a, b) => a.s0 - b.s0)
  // Parkfelder je Segment (Mitte des Felds) und Seite; heute/Planung je Segment-id (die Planung nur, wo es eine gibt)
  const heuteVon = new Map(heute.map(x => [x.z.c.id, x.h.a0.teile]))
  const planVon = new Map(heute.map((x, i) => [x.z.c.id, plaene?.[i]?.aufteilung?.teile ?? null]))
  const segmentVon = (f: PlanFlaeche) => { const s = parkMitteS(f); return segmente.find(sg => s >= sg.s0 && s <= sg.s1) }
  const aufgehoben = (sg: PlanSegment | undefined, seite: 'A' | 'B') => {
    const pl = sg ? planVon.get(sg.id) : null, hh = sg ? heuteVon.get(sg.id) : null
    return !!pl && !!hh && parkierungAufgehoben(hh, pl, seite)
  }
  // nur Felder in der Fahrbahn des Abschnitts kann die Planung aufheben (seit 13.11.2026, Prüfung Änderungsplan: parkInFahrbahn,
  // Mitte höchstens 1 m hinter dem Bord); die Felder der Seitenstrassen bleiben. Seit 14.11.2026 (Plan AV-Geometrie A4) parkAmQuerschnitt:
  // am AV-Bord die Felder in der Fahrbahn und auf Trottoirniveau direkt am Bord, ohne Bord wie bisher
  const inFb = (f: PlanFlaeche) => parkAmQuerschnitt(f, bestand.raender)
  const park = modus !== 'planung' ? bestand.park : bestand.park.filter(f => {
    const seite = parkSeite(f)
    return !seite || !inFb(f) || !aufgehoben(segmentVon(f), seite)
  })
  if (modus === 'aenderung') {
    for (const sg of segmente) {
      const hh = heuteVon.get(sg.id) ?? [], pl = planVon.get(sg.id)
      sg.ausgangHeute = hh
      if (!pl) { sg.aenderungen = querschnittAenderungen(hh, hh); sg.parkWeg = { A: [], B: [] }; sg.kurzbilanz = 'keine Planung'; continue }
      const imSeg = bestand.park.filter(f => segmentVon(f) === sg && inFb(f))
      sg.aenderungen = querschnittAenderungen(hh, pl)
      sg.parkWeg = { A: parkbilanz(imSeg, 'A', aufgehoben(sg, 'A')), B: parkbilanz(imSeg, 'B', aufgehoben(sg, 'B')) }
      sg.kurzbilanz = kurzbilanz(sg.aenderungen, sg.parkWeg)
    }
  }
  return {
    ...(planung ? { planung: true } : {}),
    ...(modus !== 'bestand' ? { modus } : {}),
    // Haltestellenmarkierungen gemessen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): Lage und Länge in allen drei Plänen und den
    // Berichten; Typ und «ohne» vom Segment an der Mitte der Messung (haltestelleGemessen.osmMitMessungen)
    ab: bestand.ab, flaechen: bestand.flaechen, park, raender: bestand.raender, osm: osmMitMessungen(bestand.osm, section.haltestellenGemessen, bestand.ab, segmente),
    ...(bestand.bordFlaechen ? { bordFlaechen: bestand.bordFlaechen } : {}),
    peilungA: section.peilungA,
    // Fussgängerstreifen von Hand (seit 14.11.2026, Plan AV-Geometrie A5): in allen drei Plänen und den Berichten vor dem gerechneten Streifen
    ...(section.fgsHand?.length ? { fgsHand: section.fgsHand } : {}),
    segmente,
    hsTyp: { a: seiteA(section).haltestellentyp, b: section.richtung === 'beide' ? seiteB(section).haltestellentyp : 'keine' },
    // Querschnitt von heute des Abschnitts: seit 14.11.2026 der Musterquerschnitt (längstes Segment, musterStart), sonst die
    // Ausgangslage aus den Eingaben; je Segment gilt sein eigener (PlanSegment.ausgang)
    ausgang: musterStart(section, heute.map(x => ({ z: x.z, heute: x.h })), city, breiten).teile,
  }
}

// Haltestelle eines Segments für den Plan (seit 13.11.2026 abends; PlanSegment.haltestelle): Typ je Seite aus der Section des
// Segments (Segmenttabelle von Hand, sonst Abschnitt), «ohne Haltestelle» je Seite aus ihr (Abschnitt) oder von Hand am Segment
// (ohneHand, SegmentHand.ohneHaltestelle der Way-Seite, die Seite A bzw. B ist; segmentSection übernimmt «ohne» nur vom
// Abschnitt). Bei «ohne» ist der Typ 'keine'. Einbahn: nur Seite A, B gilt als «ohne». Länge aus der Haltestelleninsel der AV
// samt Seite, wenn vorhanden. Seit 13.11.2026 abends die Länge von Hand je Seite (laengeHand, SegmentHand.haltestelleLaenge der
// Way-Seite A bzw. B; Einbahn nur A): sie geht im Plan OSM-Plattform und Insel vor (Bestandsplan.haltestelleImPlan).
// Dasselbe für ein Segment der Tabelle (planDatenVon, Liste der gemessenen Haltestellenmarkierungen): «ohne» und Länge von Hand der
// Way-Seiten, die Seite A bzw. B sind
export function planHaltestelleVon(sec: Section, z: Pick<SegmentZeile, 'c' | 'aWay'>): NonNullable<PlanSegment['haltestelle']> {
  const bWay = z.aWay === 'rechts' ? 'links' : 'rechts'
  return planHaltestelle(sec, { a: z.c.hand?.ohneHaltestelle?.[z.aWay], b: z.c.hand?.ohneHaltestelle?.[bWay] },
    { a: z.c.hand?.haltestelleLaenge?.[z.aWay], b: z.c.hand?.haltestelleLaenge?.[bWay] })
}
// Segmente für die Liste der gemessenen Haltestellenmarkierungen (Reiter «Bestand», HaltMessungListe) ohne geladenen Bestand: Bereich
// entlang der Achse, Nummer, Haltestellenangaben und Einbahn wie in planDatenVon, damit Liste und Plan dieselbe Auswertung zeigen
export function haltSegmente(segmente: SegmentHeute[], ab: Pick<Abwicklung, 'station'>, nummern?: Map<number, string>): HaltSegment[] {
  return segmente.filter(x => x.z.c.geom.length).map(x => {
    const st = x.z.c.geom.map(p => ab.station(zuLv95(p.lat, p.lon)).s)
    return { id: x.z.c.id, s0: Math.min(...st), s1: Math.max(...st), nr: nummern?.get(x.z.c.id), haltestelle: planHaltestelleVon(x.heute.sec, x.z),
      ...(x.heute.sec.richtung === 'eine' ? { einbahn: true } : {}) }
  })
}
export function planHaltestelle(sec: Section, ohneHand?: { a?: boolean; b?: boolean }, laengeHand?: { a?: number; b?: number }): NonNullable<PlanSegment['haltestelle']> {
  const seite = (x: Seite, hand?: boolean) => {
    const ohne = !!x.ohneHaltestelle || !!hand
    return { typ: ohne ? 'keine' as const : x.haltestellentyp, ohne }
  }
  const einbahn = sec.richtung === 'eine'
  const hi = sec.haltestelleninsel
  const ok = (v?: number) => v != null && Number.isFinite(v) && v > 0
  const lhA = ok(laengeHand?.a) ? laengeHand!.a : undefined, lhB = !einbahn && ok(laengeHand?.b) ? laengeHand!.b : undefined
  const lh = lhA != null || lhB != null ? { ...(lhA != null ? { a: lhA } : {}), ...(lhB != null ? { b: lhB } : {}) } : undefined
  return {
    a: seite(seiteA(sec), ohneHand?.a),
    b: einbahn ? { typ: 'keine', ohne: true } : seite(seiteB(sec), ohneHand?.b),
    vorhanden: !!sec.oev?.oevHalt,
    ...(hi && Number.isFinite(hi.laenge) && hi.laenge > 0 ? { laenge: hi.laenge, laengeSeite: hi.seite } : {}),
    ...(lh ? { laengeHand: lh } : {}),
  }
}

// ── Daten des Planungsberichts je Segment (seit 12.11.2026, Etappe E7; Umsetzungsplan Abschnitt 7) ─────────────────────
//
// Ein Segment im Bericht «Aufteilung planen» (Bericht.tsx, «Querschnitte je Segment»): Nummer, way, Länge, Lage entlang der
// Achse (s0/s1, nur mit geladenem Bestand), die Werte des Segments (sec), Heute und Planung als Teile, Status und Text der
// Planung, Grund einer Abweichung, Note heute und mit der Planung (nur Information) und die Fahrbahn des Segments.
// aufteilung: die ganze Planung des Segments (für die Prüfung der Elemente: Tempo, Haltestelle); null ohne Planung.
export interface SegmentBericht {
  candId: number
  nr: string; wayId: number; name: string; len: number; s0?: number; s1?: number
  sec: Section
  heute: Teil[]
  planung: Teil[] | null
  aufteilung: Aufteilung | null
  status: SegmentPlan['status']
  text: string
  grund?: string
  hinweis?: string
  noteHeute: number | null
  notePlan: number | null
  fahrbahn: number              // verfügbare Fahrbahn des Segments (Querschnitt von Hand bzw. AV), nicht die Summe der Elemente
  fahrbahnAusAbschnitt?: boolean
  heuteVonHand?: boolean        // Querschnitt von heute von Hand (seit 14.11.2026): der Bericht nennt Rest bzw. Fehlmass (heuteRest)
  fahrbahnHerkunft?: string     // VC39: Herkunft der verfügbaren Fahrbahn dazu (fahrbahnHerkunftText: «AV», «gemessen», «von Hand» …)
  // Planung von Hand (seit 14.11.2026, K4): Konzept von Hand oder Segment von Hand; planRest: Rest bzw. Fehlmass der Planung im Segment
  planVonHand?: boolean
  planRest?: PlanRest
  fahrbahnGeschaetzt?: boolean   // seit 13.11.2026 (A3): Fahrbahn ohne Bord quer zur OSM-Achse gemessen («aus OSM geschätzt»)
}

// Dieselbe Rechnung wie der Kasten «Planung je Segment» (Planung.tsx): heuteJeSegment je Segment (segmente, aus App.segmenteHeute),
// darauf planungAllerSegmente mit dem Konzept des Abschnitts. Ohne Konzept (keine Planung oder Planung wie heute) je Segment
// Status «offen» mit dem Hinweis, Planung null (der Bericht zeigt dann nur Heute). nummern: «Abschnitt.Segment» wie auf der
// Karte; lage: Station von–bis je Segment aus dem Plan (PlanDaten.segmente), sofern der Bestand geladen ist.
// Leere Liste ohne Segmente (Abschnitt von Hand): der Bericht lässt den Teil «Querschnitte je Segment» dann weg.
export function segmentBerichtDaten(section: Section, segmente: SegmentHeute[], city: Stadt,
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>, nummern?: Map<number, string>,
  lage?: { id: number; s0: number; s1: number }[]): SegmentBericht[] {
  if (!segmente.length) return []
  const plaene = planungAllerSegmente(section, segmente.map(x => ({ candId: x.z.c.id, len: x.z.c.len, sec: x.heute.sec, a0: x.heute.a0, ...minVon(x.heute) })), city, breiten)
  return segmente.map((x, i): SegmentBericht => {
    const { z, heute: h } = x
    const p = plaene?.[i]
    const l = lage?.find(y => y.id === z.c.id)
    const fb = Number.isFinite(h.a0.fahrbahn) ? h.a0.fahrbahn : h.sec.fahrbahnbreite
    return {
      candId: z.c.id, nr: nummern?.get(z.c.id) ?? String(i + 1), wayId: z.c.wayId, name: z.c.name, len: z.c.len,
      ...(l ? { s0: l.s0, s1: l.s1 } : {}),
      sec: h.sec, heute: h.a0.teile,
      planung: p?.aufteilung?.teile ?? null, aufteilung: p?.aufteilung ?? null,
      status: p?.status ?? 'offen', text: p ? p.text : OHNE_KONZEPT,
      ...(p?.grund ? { grund: p.grund } : {}), ...(p?.hinweis ? { hinweis: p.hinweis } : {}),
      noteHeute: p ? p.noteHeute : bewerteAbschnitt(h.sec, city, breiten).note,
      notePlan: p?.note ?? null,
      fahrbahn: fb,
      ...(h.fahrbahnAusAbschnitt ? { fahrbahnAusAbschnitt: true } : {}),
      ...(h.fahrbahnMessung === 'osm' ? { fahrbahnGeschaetzt: true } : {}),
      // Codeprüfung 16.11.2026 (VC39): Herkunft der verfügbaren Fahrbahn wie Liste und Kasten (ein Querschnitt von Hand kann die der AV haben)
      ...(h.quelle === 'hand' ? { heuteVonHand: true, fahrbahnHerkunft: fahrbahnHerkunftText(x) } : {}),
      ...(p?.aufteilung && (p.status === 'konzeptHand' || p.status === 'hand') ? { planVonHand: true } : {}),
      ...(p?.planRest ? { planRest: p.planRest } : {}),
    }
  })
}
