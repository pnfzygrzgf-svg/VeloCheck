// ── Bestandesplan (seit 12.11.2026): der Abschnitt von oben, massstäblich, vermasst ──────────────────────────────────
// Abgewickelt entlang der Achse (bestand.ts): x = Stationierung, y = Querabstand. Seit 12.11.2026 wie die Karte von oben
// (planAchsen): Station 0 (Segment 1, Osten bzw. Norden der Strecke) rechts, die Stationierung läuft nach links, Seite A oben. Massstab 1:200 oder 1:500, bezogen auf 96 dpi (1 mm = 3,78 px); seitlich scrollbar. Darüber eine
// Übersicht über den ganzen Abschnitt mit dem sichtbaren Ausschnitt. Ebenen: Luftbild (abgewickelt, auf Wunsch), AV-Flächen
// (Strasse, Trottoir, Insel, Gebäude), Parkfelder, Fahrbahnränder, Segmentgrenzen, Fussgängerstreifen, Knoten mit Namen der Arme,
// Lichtsignale, Haltestellen als Haltekante mit Typ; Massketten quer an den Profilstationen, Längsmasse und Stationierung.
// PlanSvg zeichnet einen Ausschnitt (fenster) — der Bericht (BestandBericht.tsx) setzt damit den Blattschnitt im Massstab.
// Seit 13.11.2026 zwei Darstellungen (bestand.lageAbbildung): lagetreu (Standard; wie die Karte, nur so gedreht, dass die Sehne
// Ende → Anfang waagrecht liegt, Kurven und Knicke sichtbar) und abgewickelt (wie bisher, Kurven gerade gezogen).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { achsStationen, bordLinien, lageAbbildung, linieZwischen, parkAmQuerschnitt, parkInFahrbahn, randsteineAnLinie, parkMitteS, parkSeite, type Abwicklung, type LageAbbildung, type PlanFlaeche, type PlanModus, type Rand, type SQ } from './bestand'
import { parkAmBordText } from './parkAmBord'
import type { BestandOsm, FgsBestand, HaltBestand } from './bestandOsm'
import type { Haltestellentyp } from './fuehrungsform'
import type { SegmentAv } from './segmentwerte'
import { istFahrbahnTeil, linksDerMitte, pfeileVon, type Markierung, type Richtung, type Teil } from './aufteilung'
import { fbTitel, FEHLMASS_ROT, kettePasst, LAENGS_PLATZ_M, laengsmasse, masskette, profilStationen, REST_RUNDUNG_M, seitenraum, type Laengsmass, type MassStufe, type Profil,
  type VermassungEingabe } from './vermassung'
import { AV_FARBEN, PARK_FARBE, PARKVERBOT_FARBE, ZWEIRAD_FARBE } from './farben'
import { luftbildFuer, type LuftbildAbgewickelt } from './bestandLuftbild'
import type { LuftbildQuelle } from './markierungen'
import type { SegmentPlan } from './segmentplanung'
import type { Aenderung, ParkWeg } from './aenderungen'
import { RAND_ZUSCHLAG, streifenEnden, type StreifenEnden } from './kartenbaustein/streifenGeometrie'
import { schnittBord } from './kartenbaustein/bordmodell'
import { breiteVon, LAGE_VON_HAND, STREIFEN_BREITE_STANDARD_M, streifenMitHand, TEIL_HAND_MIN_M, type StreifenVonHand } from './kartenbaustein/streifenHand'
import { fgsHandVon, fgsSchluessel, type FgsKlick } from './fgsHand'
import { abzweigungenVon, bordSeite, FUEHRUNG_MIN_ANTEIL, planBordGemerkt, type PlanSeite } from './planBord'
import { gezaehlt, messQuerschnittBei, seiteGezaehlt } from './messquerschnitt'

type Lv95 = [number, number]   // Punkt in Landeskoordinaten (E, N)
export interface PlanSegment { id: number; wayId: number; name: string; s0: number; s1: number; av?: SegmentAv; hand?: boolean; nr?: string   // nr: «Abschnitt.Segment» wie auf der Karte
  einbahn?: boolean    // Einbahn (seit 13.11.2026 abends): alle Spuren und Velostreifen fahren in Richtung A (Piktogramm, Pfeile)
  ausgang?: Teil[]     // Querschnitt von heute DIESES Segments (eigene Breiten, Spuren; App.planDatenVon), sonst der des Abschnitts
  // Querschnitt von heute von Hand und seine verfügbare Fahrbahn [m] (seit 14.11.2026, Plan Ablauf Bestand/Planung K8, Entscheid 21):
  // im Bestandesplan bleibt die Elementkette dann stehen (kettePasst gilt nicht) und zeigt Rest bzw. Fehlmass gegenüber verfuegbar
  heuteVonHand?: boolean; verfuegbar?: number
  // Planung von Hand (seit 14.11.2026, Plan Ablauf Bestand/Planung K8, Entscheide 17, 20 und 21; nur Planung und Änderungen): das Konzept
  // von Hand oder die Planung des Segments von Hand. Das Segment zeichnet jedes Element mit seiner Planbreite (lagenExakt statt
  // lagenZwischen), mit Rest grau und Fehlmass rot schraffiert; die Masskette am Profil bleibt stehen und misst gegen verfuegbar (dann
  // die verfügbare Fahrbahn der Planung des Segments). Die übrigen Segmente zeichnen anteilig.
  planVonHand?: boolean
  spuren?: string      // Spuren je Seite als Text für die Beschriftung («Spuren A 2 (← ↑→) · B 1 (·)»)
  // Planung je Segment (seit 12.11.2026, Etappe E4; segmentplanung.planDatenVon): Status, Text der Massnahme bzw. Grund der
  // Abweichung und Note des Segments mit der Planung (nur Anzeige); fehlt im Plan von heute
  status?: SegmentPlan['status']; planText?: string; note?: number | null
  // Änderungsplan (seit 13.11.2026, Plan «Drei Pläne», P2; nur im Modus 'aenderung'): Vergleich heute → Planung je Element
  // (aenderungen.querschnittAenderungen), der Querschnitt von heute (für die entfernten Elemente), die Parkfeldgruppen je
  // Seite, die wegfallen, und die Kurzbilanz für die Kopfzeile
  aenderungen?: Aenderung[]; ausgangHeute?: Teil[]; parkWeg?: { A: ParkWeg[]; B: ParkWeg[] }; kurzbilanz?: string
  // Engstellen (seit 13.11.2026 abends; nur in den Plänen der Planung und der Änderungen, segmentplanung.planDatenVon): Bereiche
  // der Station, in denen die Fahrbahn (Bord–Bord) schmaler ist als der Bedarf des Konzepts ohne Parkierung; breite = Minimum im
  // Bereich, seite = Seite des Velo-Elements (beidseitig A), text «Engstelle 6,30 m · Velostreifen 2,50 ohne Platz»
  engstellen?: { s0: number; s1: number; breite: number; text: string; seite?: 'A' | 'B' }[]
  // Schutzinseln als Engstelle (seit 14.11.2026, Plan Ablauf Bestand/Planung K1; nur Planung und Änderungen, segmentplanung.inselnImPlan):
  // je Insel und Seite ein Bereich über die Insellänge, text «Insel I1 · Richtung A: Fahrspur 2,22 m (Mindestmass 3,00 m)», titel
  // der ganze Hinweis, unterMin: Restbreite unter dem Mindestmass (Klammer rot, sonst grau)
  inselEngstellen?: { s0: number; s1: number; text: string; titel?: string; unterMin: boolean; seite: 'A' | 'B'; nr?: string }[]
  // Haltestelle des Segments (seit 13.11.2026 abends; Nutzerbefund: Seite und Typ in der Segmenttabelle gesetzt, der Plan schrieb
  // weiter «Seite offen · Typ offen»): Typ und «ohne Haltestelle» je Seite aus der Section des Segments (Segmenttabelle, sonst
  // Abschnitt), vorhanden = Haltestelle im Segment erkannt (Geoportal, oev.oevHalt); bei Einbahn gilt nur a. laenge: Länge der
  // Haltestelleninsel aus der AV (Section.haltestelleninsel) samt ihrer Seite, sonst fehlt sie
  haltestelle?: PlanHaltestelle }
export interface PlanHaltestelle {
  a: { typ: Haltestellentyp; ohne: boolean }; b: { typ: Haltestellentyp; ohne: boolean }; vorhanden: boolean
  laenge?: number; laengeSeite?: 'a' | 'b'
  // Länge von Hand je Seite (seit 13.11.2026 abends; SegmentHand.haltestelleLaenge der Way-Seite, die A bzw. B ist) [m]; geht
  // OSM-Plattform und Haltestelleninsel vor
  laengeHand?: { a?: number; b?: number }
}
// Herkunft der Feldlänge (seit 13.11.2026 abends): Rangfolge von Hand > OSM-Plattform > AV-Insel > Annahme 20 m; seit 14.11.2026
// (Plan Ablauf Bestand/Planung K5) vor allen die gemessene Haltestellenmarkierung ('gemessen')
export type HaltLaengeQuelle = 'gemessen' | 'hand' | 'plattform' | 'insel' | 'annahme'
export interface HaltImPlan {
  seite: 'a' | 'b' | null; typ: string; laenge: number; laengeAngenommen: boolean; laengeQuelle: HaltLaengeQuelle
  // Feld der Zickzacklinie und der Haltekante s0 … s1 (s0 < s1); lage: 'bav' = vorderes Ende an der BAV-Kante, 'osm' = an der
  // OSM-Plattform bzw. um den OSM-Punkt zentriert, 'gemessen' = Anfang und Ende der gemessenen Markierung (seit 14.11.2026);
  // dir: Fahrtrichtung der Seite in s (+1 Seite A und Einbahn, −1 Seite B)
  s0: number; s1: number; lage: 'bav' | 'osm' | 'gemessen'; dir: 1 | -1
}

// Feldlänge der Zickzacklinie, wenn die Länge der Haltestelle unbekannt ist (seit 13.11.2026 abends; Annahme der App, Normalie
// Stadt Bern 2.10.21: Feldlängen bis 20 m mit 4 Diagonalen, darüber 6)
export const HALTESTELLE_LAENGE_ANNAHME = 20
// Haltestelle im Plan (seit 13.11.2026 abends): Seite, Typ und Feldlänge einer OSM-Haltestelle mit den Angaben des Segments an
// ihrer Station. Seite: ist sie in OSM offen (nur Halteposition auf der Achse), die Seite, die laut Segment als einzige die
// Haltestelle hat (Typ gesetzt und nicht «ohne»; ohne Typ auf beiden Seiten die Seite, die nicht «ohne» ist, wenn die andere
// «ohne» ist), sonst bleibt sie offen; ist die OSM-Seite bekannt, das Segment sagt aber «ohne» auf dieser Seite und die andere
// hat die Haltestelle, die andere Seite. Typ: vom Segment auf der gewählten Seite, sonst hsTyp des Abschnitts, sonst offen.
// Beispiel: seiteOffen, Segment a {keine, ohne}, b {Kaphaltestelle} → Seite b, «Kaphaltestelle».
// Seit 13.11.2026 abends (Nutzerbefund Aegertenstrasse): Seite der BAV-Kante (h.kante) vor «Seite offen» aus OSM, sonst die Seite
// einer OSM-Plattform; die Angaben von Hand am Segment gewinnen wie bisher gegen beide. Feld: mit BAV-Kante auf der gewählten Seite
// ist ihr s das vordere Ende in Fahrtrichtung der Seite (Seite A und Einbahn fahren in +s, Seite B in −s), das Feld reicht um die
// Feldlänge nach hinten (Seite A: s_K − L … s_K; Seite B: s_K … s_K + L); ohne Kante mit OSM-Plattform deren Ende in Fahrtrichtung,
// sonst um den OSM-Punkt zentriert. Feldlänge: von Hand (laengeHand der Seite) > OSM-Plattform > Haltestelleninsel > 20 m.
// Beispiel: Kante s 50 Seite A, Länge unbekannt → Feld 30 … 50, «Lage BAV».
// Seit 14.11.2026 (Plan Ablauf Bestand/Planung K5): mit gemessener Haltestellenmarkierung (h.gemessen, haltestelleGemessen.osmMitMessungen)
// gelten ihre Seite und ihr Feld s0 … s1 (Länge = s1 − s0) vor BAV-Kante, Plattform, Länge von Hand und Annahme; Typ wie bisher vom
// Segment an der Station (h.s = Mitte der Messung), sonst vom Abschnitt. Ein «ohne» am Segment hat osmMitMessungen schon ausgewertet
// (die Messung fehlt dann hier). Beispiel: gemessen Seite A, 45 … 63 → Feld 45 … 63, Länge 18, «Lage gemessen».
export function haltestelleImPlan(h: HaltBestand, sg: PlanSegment | undefined, hsTyp?: { a: string; b: string }): HaltImPlan {
  const hs = sg?.haltestelle
  const mitTyp = (x?: { typ: string; ohne: boolean }) => !!x && !x.ohne && x.typ !== 'keine'
  const nichtOhne = (x?: { typ: string; ohne: boolean }) => !!x && !x.ohne
  const seiteVon = (q: number): 'a' | 'b' => (q < 0 ? 'b' : 'a')
  const g = h.gemessen
  if (g) {
    const segTypG = hs && mitTyp(hs[g.seite]) ? hs[g.seite].typ : ''
    const absTypG = hsTyp?.[g.seite] ?? ''
    return { seite: g.seite, typ: segTypG || (absTypG && absTypG !== 'keine' ? absTypG : ''), laenge: Math.round((g.s1 - g.s0) * 100) / 100,
      laengeAngenommen: false, laengeQuelle: 'gemessen', s0: g.s0, s1: g.s1, lage: 'gemessen', dir: sg?.einbahn || g.seite !== 'b' ? 1 : -1 }
  }
  let seite: 'a' | 'b' | null = h.kante ? seiteVon(h.kante.q) : !h.seiteOffen ? seiteVon(h.q) : h.plattform ? seiteVon(h.plattform.q) : null
  if (hs) {
    if (seite == null) {
      if (mitTyp(hs.a) !== mitTyp(hs.b)) seite = mitTyp(hs.a) ? 'a' : 'b'
      else if (!mitTyp(hs.a) && hs.a.ohne !== hs.b.ohne) seite = hs.a.ohne ? 'b' : 'a'
    } else {
      const andere = seite === 'a' ? 'b' : 'a'
      if (hs[seite].ohne && nichtOhne(hs[andere])) seite = andere
    }
  }
  const segTyp = seite && hs && mitTyp(hs[seite]) ? hs[seite].typ : ''
  const absTyp = seite ? hsTyp?.[seite] ?? '' : ''
  const typ = segTyp || (absTyp && absTyp !== 'keine' ? absTyp : '')
  const gut = (v: number | undefined): v is number => v != null && Number.isFinite(v) && v > 0
  const hand = seite ? hs?.laengeHand?.[seite] : undefined
  const kante = h.kante && seite === seiteVon(h.kante.q) ? h.kante : null
  const pf = h.plattform && seite != null && seite === seiteVon(h.plattform.q) ? h.plattform : null
  const insel = seite != null && gut(hs?.laenge) && (hs!.laengeSeite == null || hs!.laengeSeite === seite) ? hs!.laenge : undefined
  const [laenge, laengeQuelle]: [number, HaltLaengeQuelle] = gut(hand) ? [hand, 'hand'] : pf ? [pf.s1 - pf.s0, 'plattform']
    : insel != null ? [insel, 'insel'] : [HALTESTELLE_LAENGE_ANNAHME, 'annahme']
  const dir: 1 | -1 = sg?.einbahn || seite !== 'b' ? 1 : -1
  const vorn = kante ? kante.s : pf ? (dir > 0 ? pf.s1 : pf.s0) : null
  const [s0, s1] = vorn == null ? [h.s - laenge / 2, h.s + laenge / 2] : dir > 0 ? [vorn - laenge, vorn] : [vorn, vorn + laenge]
  return { seite, typ, laenge, laengeAngenommen: laengeQuelle === 'annahme', laengeQuelle, s0, s1, lage: kante ? 'bav' : 'osm', dir }
}
// Text der Haltestelle im Plan (seit 13.11.2026 abends): «Bus Aegertenstrasse, Kante B · Seite A · Kaphaltestelle · Lage BAV» bzw.
// «… · Lage OSM, Kante unbekannt»; Verkehrsmittel «ÖV» bei einer Haltestelle nur aus dem BAV. Seit 14.11.2026 «… · Lage gemessen»
// (mit «, ohne AV-Kante», wenn kein Punkt, bzw. «, ein Punkt ohne AV-Kante», wenn einer nicht an der AV-Bordkante sitzt) und für eine
// Haltestelle nur aus der Messung «Haltestelle (gemessen) · Seite A · …» ohne Verkehrsmittel
export function haltBezeichnung(h: HaltBestand): string {
  const art = h.nurGemessen ? '' : h.nurBav ? 'ÖV ' : h.tram ? 'Tram ' : 'Bus '
  const bez = h.kante?.bezeichnung.replace(/^Kante\s+/i, '').trim()
  return `${art}${h.name}${bez ? `, Kante ${bez}` : ''}`
}
export function haltLageText(h: HaltBestand, hp: Pick<HaltImPlan, 'lage'>): string {
  if (hp.lage === 'gemessen') {
    const g = h.gemessen, frei = g ? Number(!g.aKante) + Number(!g.bKante) : 0
    return `Lage gemessen${frei === 2 ? ', ohne AV-Kante' : frei === 1 ? ', ein Punkt ohne AV-Kante' : ''}`
  }
  return hp.lage === 'bav' ? 'Lage BAV' : 'Lage OSM, Kante unbekannt'
}
export function haltText(h: HaltBestand, hp: Pick<HaltImPlan, 'seite' | 'typ' | 'lage'>): string {
  const typText = hp.typ ? hp.typ : h.bucht ? 'Bucht (OSM)' : 'Typ offen'
  return `${haltBezeichnung(h)}${hp.seite ? ` · Seite ${hp.seite.toUpperCase()}` : ' (Seite offen)'} · ${typText} · ${haltLageText(h, hp)}`
}
const LAENGE_HERKUNFT: Record<HaltLaengeQuelle, string> = { gemessen: 'Markierung gemessen', hand: 'von Hand', plattform: 'OSM-Plattform', insel: 'Haltestelleninsel AV', annahme: 'angenommen' }

// Zickzacklinie einer Haltestelle nach SSV 6.21 (seit 13.11.2026 abends; Normalie Stadt Bern 2.10.21): Feld der Länge laenge um s
// zentriert, entlang des Bords bei qBord; Endstrich quer vom Bord bis zur Amplitude, dann n Diagonalen (4 bis 20 m, 6 darüber)
// zwischen Amplitude und Bord, Endstrich zurück zum Bord. innen = Richtung in die Fahrbahn (+1 = +q, −1 = −q), amplitude 1,0 m
// (aus den Luftbildern). Rückgabe: Punkte (s, q) der Linie, n + 3 Stück. Beispiel 20 m an s 50, Bord −5, innen +1:
// (40, −5) (40, −4) (45, −5) (50, −4) (55, −5) (60, −4) (60, −5).
export function zickzackPunkte(s: number, laenge: number, qBord: number, innen: 1 | -1, amplitude = 1): [number, number][] {
  const qA = qBord + innen * amplitude
  return zickzackMuster(s, laenge).map(([x, amp]) => [x, amp ? qA : qBord])
}
// Muster der Zickzacklinie (seit 13.11.2026, Plan AV-Geometrie A2): Stationen der n + 3 Punkte und ob der Punkt an der Amplitude
// (true) oder am Bord (false) liegt; zickzackPunkte setzt einen Bordwert ein, der Plan mit Bordmodell den gemessenen Rand an jeder
// Station. Beispiel 20 m an s 50: (40 Bord) (40 Ampl.) (45 Bord) (50 Ampl.) (55 Bord) (60 Ampl.) (60 Bord).
export function zickzackMuster(s: number, laenge: number): [number, boolean][] {
  const n = laenge > 20 ? 6 : 4
  const s0 = s - laenge / 2, d = laenge / n
  const pts: [number, boolean][] = [[s0, false]]
  for (let i = 0; i <= n; i++) pts.push([s0 + i * d, i % 2 === 0])
  pts.push([s0 + laenge, false])
  return pts
}

// Pfeil der Bodenmarkierung einer Fahrspur in der Draufsicht (seit 12.11.2026): Schaft in Fahrtrichtung auf dem Bildschirm
// (dir +1 = nach rechts, −1 = nach links; welche Seite wohin fährt, sagt dirImPlan), geradeaus mit Spitze, Abbiegen als Ast
// zur Seite rechts der Fahrtrichtung (nach rechts fahrend unten, nach links fahrend oben). Ohne Markierung («keine») ein einfacher Richtungspfeil. l = halbe Schaftlänge, h = Höhe des Asts [px].
export function markierungsPfad(x: number, y: number, dir: 1 | -1, m: Markierung | undefined, l: number, h: number): string {
  const f = (v: number) => v.toFixed(1)
  const kopf = (tx: number, ty: number, ux: number, uy: number) => {
    const n = Math.hypot(ux, uy) || 1, b = 5; ux /= n; uy /= n
    return ` M${f(tx)} ${f(ty)} l${f(-ux * b + uy * b * 0.6)} ${f(-uy * b - ux * b * 0.6)} M${f(tx)} ${f(ty)} l${f(-ux * b - uy * b * 0.6)} ${f(-uy * b + ux * b * 0.6)}`
  }
  const ps = pfeileVon(m), gerade = !ps.length || ps.includes('geradeaus')
  const x0 = x - dir * l, x1 = x + dir * l
  let d = `M${f(x0)} ${f(y)} L${f(gerade ? x1 : x)} ${f(y)}`
  if (gerade) d += kopf(x1, y, dir, 0)
  for (const r of ps) {
    if (r === 'geradeaus') continue
    const sy = (r === 'rechts' ? 1 : -1) * dir, ex = x + dir * l * 0.55, ey = y + sy * h
    d += ` M${f(x)} ${f(y)} L${f(ex)} ${f(ey)}` + kopf(ex, ey, dir * 0.55 * l, sy * h)
  }
  return d
}
// Velo-Piktogramm der Bodenmarkierung in der Draufsicht (seit 13.11.2026, Darstellungsplan D3): ein einfaches Velo von der
// Seite, zwei Räder als Kreise (je zwei Bögen), Rahmen, Sattel und Lenker als Linien; Vorderrad in Fahrtrichtung dir (+1 =
// nach rechts, −1 = nach links, wie markierungsPfad). (x, y) Mitte, hoehePx Höhe des Symbols; die Länge ist rund das 1,7-Fache.
// Wie im Berner Plandossier auf den Velostreifen, im Raster der Pfeile. Beispiel hoehePx 10 → Räder mit Radius 3 px.
// Im Plan seit 13.11.2026 (Prüfung Änderungsplan) um 90° gedreht gezeichnet (veloDrehung): das Symbol 6.21 steht so auf der
// Strasse, dass es der Velofahrende von vorn aufrecht sieht, die Hochachse zeigt in Fahrtrichtung, die Räder liegen quer zur Spur.
export const VELO_LAENGE = 1.7   // Länge des Symbols in Höhen (Räder aussen −0,85 … 0,85)
export function veloPiktogramm(x: number, y: number, dir: 1 | -1, hoehePx: number): string {
  const f = (v: number) => v.toFixed(1), h = hoehePx, r = 0.3 * h, yr = y + h / 2 - r
  const kreis = (cx: number) => `M${f(cx - r)} ${f(yr)} a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0 a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`
  const px = (u: number) => x + dir * u * h   // u: Lage entlang der Fahrtrichtung in Höhen
  const hinten = px(-0.55), vorn = px(0.55), tretlager = px(-0.05), sattel = px(-0.25), steuer = px(0.35)
  const ys = y - 0.3 * h, yl = y - 0.5 * h
  return `${kreis(hinten)} ${kreis(vorn)}`
    + ` M${f(hinten)} ${f(yr)} L${f(tretlager)} ${f(yr)} L${f(sattel)} ${f(ys)} Z`          // Hinterbau und Sitzrohr
    + ` M${f(sattel)} ${f(ys)} L${f(steuer)} ${f(ys)} L${f(tretlager)} ${f(yr)}`            // Oberrohr und Unterrohr
    + ` M${f(steuer)} ${f(ys)} L${f(vorn)} ${f(yr)}`                                       // Gabel
    + ` M${f(px(-0.38))} ${f(ys - 0.08 * h)} L${f(px(-0.12))} ${f(ys - 0.08 * h)}`         // Sattel
    + ` M${f(steuer)} ${f(ys)} L${f(px(0.3))} ${f(yl)} L${f(px(0.42))} ${f(yl)}`            // Lenker
}
// Drehung des Velo-Piktogramms im Plan [Grad, SVG rotate um die Mitte] (seit 13.11.2026, Prüfung Änderungsplan): das Symbol wird
// mit dir +1 gezeichnet (Vorderrad rechts) und so gedreht, dass seine Hochachse (−y) in die Fahrtrichtung auf dem Bildschirm
// zeigt (dir +1 = nach rechts, −1 = nach links), lagetreu zusätzlich um die Drehung der Achse dr. Das Vorderrad liegt dann
// rechts der Fahrtrichtung. Beispiel dir +1, dr 0 → 90 (oben zeigt nach rechts); dir −1 → −90.
export const veloDrehung = (dir: 1 | -1, dr = 0) => dr + dir * 90
// Höhe des Velo-Piktogramms [px] für ein Element der Breite breite [m]: die Länge des Symbols liegt quer zur Spur und bleibt
// höchstens 0,8 · Breite, die Höhe höchstens 1,6 m. Beispiel Velostreifen 1,50 m bei 1:200 (k 18,9) → 0,8 · 1,5 / 1,7 m = 13,3 px.
export const veloHoehePx = (breite: number, k: number) => Math.min((0.8 * breite) / VELO_LAENGE, 1.6) * k
// Markierungslinie an der Grenze zweier Elemente des Querschnitts (seit 13.11.2026, D3, Linienwerk wie im Plandossier):
// 'velo' Velostreifen gelb, seit 13.11.2026 (Prüfung Änderungsplan) unterbrochen 1 m / 1 m wie im Dossier («1/1»; SSV Art. 74,
// Linie 6.09), 'veloUnterbrochen' Velostreifen neben einer Kernfahrbahn (ebenso 1/1 m; der Typ bleibt für die Unterscheidung), 'radweg' Radweg-Begrenzung dunkel, 'trenn' Rand eines Trennstreifens (beide Ränder = Doppellinie),
// 'mitte' Mittellinie zwischen den Spuren der beiden Richtungen (gestrichelt), 'spur' Spurtrennlinie gleicher Richtung (kurz
// gestrichelt), null keine Linie (Kernfahrbahn, Velostrasse, Mischverkehr, Parkierung: deren Umriss zeichnet der Plan eigens).
export type GrenzLinie = 'velo' | 'veloUnterbrochen' | 'radweg' | 'trenn' | 'mitte' | 'spur'
const RADWEG_ARTEN = new Set<Teil['art']>(['Radweg', 'Zweirichtungsradweg', 'RadwegAbgesetzt'])
export function grenzLinie(a: Pick<Teil, 'art' | 'richtung'>, b: Pick<Teil, 'art' | 'richtung'>): GrenzLinie | null {
  const arten = [a.art, b.art]
  if (arten.includes('Velostreifen')) return arten.includes('Kernfahrbahn') ? 'veloUnterbrochen' : 'velo'
  if (arten.some(x => RADWEG_ARTEN.has(x))) return 'radweg'
  if (arten.includes('Trennstreifen')) return 'trenn'
  if (arten.some(x => x === 'Kernfahrbahn' || x === 'Velostrasse' || x === 'Gemeinsam')) return null
  const spur = (t: Pick<Teil, 'art'>) => t.art === 'Fahrspur' || t.art === 'Tram' || t.art === 'Umweltspur'
  if (!spur(a) || !spur(b) || !a.richtung || !b.richtung || a.richtung === 'beide' || b.richtung === 'beide') return null
  return a.richtung === b.richtung ? 'spur' : 'mitte'
}
export const FGS_GELB = '#eab308'   // Fussgängerstreifen: gelbe Balken (SSV)
// Kurzbezeichnung der Querung im Plan nach ihrer Art (bestandOsm.querungsArt)
const KURZ: Record<import('./bestandOsm').QuerungsArt, string> = { fgs: 'FGS', querung: 'Querung', offen: 'Querung?' }
export const VELO_GELB = '#ca8a04'
// Farben des Änderungsplans (seit 13.11.2026, Plan «Drei Pläne», P3) wie im Berner Plandossier: Bestehend schwarz, Neu rot,
// Entfernen gelb-olive (reines Gelb sind schon die FGS-Balken, FGS_GELB); seit 13.11.2026 (Prüfung Änderungsplan) nur Linien,
// Entfernen gestrichelt 3 m / 3 m, keine Flächen und keine Schraffur
export const NEU_ROT = '#b91c1c', WEG_OLIVE = '#a16207', BESTEHEND_SCHWARZ = '#111827'
export type Massstab = 200 | 500
const PX_JE_MM = 96 / 25.4
export const pxJeM = (m: Massstab) => (PX_JE_MM * 1000) / m
export const Q_MAX = 22              // halbe Bandbreite [m]
export const OBEN = 64, UNTEN = 44, LINKS = 40, RECHTS = 40
export const planHoehe = (k: number) => OBEN + 2 * Q_MAX * k + UNTEN

// Abbildung (s, q) → Bildschirm (seit 12.11.2026, Nutzerentscheid «Osten rechts, Westen links»): die Strecke läuft von Osten
// nach Westen bzw. von Norden nach Süden (strecke.vorStrecke), also liegt Station 0 RECHTS und Seite A (q > 0, rechts der
// Fahrtrichtung A) OBEN. Gegenüber dem Plan bis zum 12.11.2026 (Station 0 links, Seite A unten) um 180° gedreht.
// bis: Ende des gezeigten Fensters [m] (Blattschnitt) — es liegt am linken Rand LINKS.
// Beispiel Fenster 0–100 m, k = 5: s 0 → x = LINKS + 500, s 100 → x = LINKS; q +5 (Seite A) liegt über q −5 (Seite B).
export function planAchsen(bis: number, k: number) {
  return { X: (s: number) => LINKS + (bis - s) * k, Y: (q: number) => OBEN + (Q_MAX - q) * k }
}
// Richtung der Fahrspur im Plan: Seite A fährt nach links (−1), Seite B (und «beide», wie bisher) nach rechts (+1)
export const dirImPlan = (r: Richtung | undefined): 1 | -1 => (r === 'A' ? -1 : 1)
// Norden im Plan als Einheitsvektor (Bildschirm, y nach unten) aus der Fahrtrichtung der Seite A [Grad, 0 = Nord]: A zeigt
// nach links (−x), rechts von A ist oben (−y). Beispiel peilungA 270 (nach Westen) → (0, −1) Norden oben; 180 → (1, 0) rechts.
export function nordImPlan(peilungA: number): { x: number; y: number } {
  const p = (peilungA * Math.PI) / 180
  return { x: -Math.cos(p), y: Math.sin(p) }
}
// Beschriftung der Lage unter dem Plan: wie die Karte (Norden oben, Osten rechts) bzw. bei Nord–Süd-Strassen um 90° im
// Uhrzeigersinn gedreht (Norden rechts, Osten unten). Mit getauschten Seiten (tauscheSeiten) steht Norden unten bzw. links.
// abb (seit 13.11.2026): mit der Lageabbildung zusätzlich die Darstellung; lagetreu gilt deren Nordrichtung (Drehung der Sehne)
// statt der Fahrtrichtung A. Beispiel lagetreu, Sehne nach Nordosten: Norden schräg oben links → «Osten rechts, Norden oben».
export function planAusrichtungText(peilungA?: number, abb?: Pick<LageAbbildung, 'modus' | 'nord'>): string {
  const lagetreu = abb?.modus === 'lagetreu'
  // Codeprüfung 16.11.2026 (VC38): ohne «Segment 1 rechts» (auf einer Einbahn gegen die Streckenrichtung liegt Segment 1 links)
  const fahrt = `Seite A oben, ihre Fahrtrichtung ${lagetreu ? 'im Mittel ' : ''}von rechts nach links`
  const darstellung = !abb ? '' : lagetreu ? '; lagetreu (Kurven und Knicke wie in der Karte, gedreht)' : '; abgewickelt (Kurven gerade gezogen)'
  const n = lagetreu ? abb!.nord : peilungA != null && Number.isFinite(peilungA) ? nordImPlan(peilungA) : null
  if (!n) return `${fahrt}${darstellung}.`
  const lage = Math.abs(n.y) >= Math.abs(n.x)
    ? (n.y < 0 ? 'Osten rechts, Norden oben (wie die Karte)' : 'Osten links, Norden unten (Seiten getauscht, Karte um 180° gedreht)')
    : (n.x > 0 ? 'Norden rechts, Osten unten (Karte um 90° im Uhrzeigersinn gedreht)' : 'Norden links, Osten oben (Seiten getauscht, Karte um 90° gegen den Uhrzeigersinn gedreht)')
  return `${lage}; ${fahrt}${darstellung}.`
}

// Rahmen des Plans in Pixeln (seit 13.11.2026): Punktabbildung P(s, q) → [px, py], Breite und Höhe des SVG. Abgewickelt wie
// planAchsen (mit Blattschnitt fenster, pixelgleich wie bis zum 12.11.2026); lagetreu immer der ganze Plan, mit RAND_LAGE px
// mehr Rand ringsum, weil Kopfzeilen und Beschriftungen dort entlang der Normalen schräg nach aussen stehen.
export const RAND_LAGE = 40
export function planRahmen(abb: LageAbbildung, k: number, fenster?: { von: number; bis: number }) {
  const lage = abb.modus === 'lagetreu'
  const L = abb.laenge
  const von = lage ? 0 : fenster?.von ?? 0, bis = lage ? L : fenster?.bis ?? L
  const links = LINKS + (lage ? RAND_LAGE : 0), oben = OBEN + (lage ? RAND_LAGE : 0)
  const x0 = lage ? 0 : L - bis
  const P = (s: number, q: number): [number, number] => { const [x, y] = abb.p(s, q); return [links + (x - x0) * k, oben + y * k] }
  const breite = lage ? links + abb.breite * k + RECHTS + RAND_LAGE : LINKS + (bis - von) * k + RECHTS
  const hoehe = lage ? oben + abb.hoehe * k + UNTEN + RAND_LAGE : planHoehe(k)
  return { P, breite, hoehe, links, oben, von, bis, lage }
}

const m1 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(1).replace('.', ','))
const m2 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2).replace('.', ','))

export interface PlanDaten {
  ab: Abwicklung
  flaechen: PlanFlaeche[]                      // AV abgewickelt
  park: PlanFlaeche[]                          // Parkfelder abgewickelt, art 'park' | 'parkverbot' | 'zweirad'
  raender: Rand[]                              // Fahrbahnränder je Station, an Einmündungen geglättet (bestand.fahrbahnraender)
  osm: BestandOsm | null                       // null = wird geladen
  segmente: PlanSegment[]
  peilungA?: number
  hsTyp?: { a: string; b: string }             // Haltestellentyp je Seite aus dem Reiter «Bewerten» ('keine' = nicht gewählt)
  ausgang?: Teil[]                             // Querschnitt von heute (Ausgangslage der Planung, aufteilung.ts): Elemente von Rand B nach Rand A
  planung?: boolean                            // die Bänder zeigen die geplante Aufteilung (Übersichtsplan der Planung), nicht den Bestand
  // Welcher der drei Pläne (seit 13.11.2026, Plan «Drei Pläne», P2): 'bestand' (fehlt), 'planung' (Planung als neuer
  // Ist-Zustand, aufgehobene Parkfelder fehlen) oder 'aenderung' (was bleibt, neu ist, entfernt wird). planung bleibt als
  // abgeleitetes Feld (true bei 'planung' und 'aenderung', die Bänder zeigen dort die Planung); planModus liest beides.
  modus?: PlanArt
  // Fussgängerstreifen von Hand des Abschnitts (seit 14.11.2026, Plan AV-Geometrie A5; Section.fgsHand): gehen dem gerechneten Streifen vor
  fgsHand?: StreifenVonHand[]
  // AV für das Bordmodell bis ENDE_ZUGABE_M über die Abschnittsenden (seit 14.11.2026, Nachtrag B, BK3); fehlt: flaechen
  bordFlaechen?: PlanFlaeche[]
}
export type PlanArt = 'bestand' | 'planung' | 'aenderung'
export const planModus = (d: Pick<PlanDaten, 'modus' | 'planung'>): PlanArt => d.modus ?? (d.planung ? 'planung' : 'bestand')
// Name des Plans je Modus (Bildbeschreibung, Titelblock)
export const PLAN_NAME: Record<PlanArt, string> = { bestand: 'Bestandesplan', planung: 'Übersichtsplan der Planung', aenderung: 'Änderungsplan' }
// Farben der Querschnitt-Elemente im Plan (Bänder quer über die Fahrbahn): Velo rot, Parkierung blau, Insel grün, Spuren ohne Fläche
const BAND_FARBE: Partial<Record<Teil['art'], string>> = {
  Velostreifen: '#b91c1c', Radweg: '#b91c1c', Zweirichtungsradweg: '#b91c1c', RadwegAbgesetzt: '#b91c1c', Umweltspur: '#a16207',
  Parkierung: '#2563eb', Veloabstellplatz: '#0891b2', Parklet: '#2563eb', Sicherheitsstreifen: '#6b7280', Trennstreifen: '#6b7280', Pfosten: '#6b7280',
  Mittelinsel: '#15803d', Velostrasse: '#7c3aed', Kernfahrbahn: '#9ca3af', Gemeinsam: '#9ca3af',
}
// Statusbeschriftung der Planung je Segment (Kopfzeile im Plan der Planung)
// Seit 14.11.2026 (Plan Ablauf Bestand/Planung K4) die Marke «Konzept von Hand» (Status 'konzeptHand')
const STATUS: Record<SegmentPlan['status'], { text: string; farbe: string }> = {
  konzept: { text: 'Konzept', farbe: '#15803d' }, konzeptHand: { text: 'Konzept von Hand', farbe: '#1d4ed8' }, abweichung: { text: 'Abweichung', farbe: '#a16207' },
  hand: { text: 'von Hand', farbe: '#1d4ed8' }, offen: { text: 'offen', farbe: '#6b7280' },
}
// Rest grau, Fehlmass rot (wie die Masskette, vermassung.FEHLMASS_ROT) in der Zeichnung einer Planung von Hand (seit 14.11.2026)
const REST_GRAU = '#9ca3af'
const SPUR_ARTEN = new Set<Teil['art']>(['Fahrspur', 'Tram', 'Umweltspur', 'Gemeinsam', 'Kernfahrbahn', 'Velostrasse'])
// Lage der Elemente zwischen den beiden Borden an einer Station (seit 13.11.2026 abends; Nutzerbefund Jungfraustrasse: die
// Bänder waren vom Rand B her mit festen Breiten gestapelt, an einer Verengung ragte der Velostreifen A über den Bord aufs
// Trottoir, an einer Verbreiterung blieb er mitten in der Fahrbahn). Elemente vor der ersten Fahrspur (Parkierung,
// Sicherheitsstreifen, Velostreifen B …) liegen ab Rand B gestapelt, Elemente nach der letzten Fahrspur ab Rand A nach innen;
// die Spurgruppe (erste bis letzte Spur der Arten SPUR_ARTEN, eine Mittelinsel und alles dazwischen gehört dazu) teilt den Rest
// zwischen den beiden Stapeln anteilig ihrer Planbreite. Ist der Rest kleiner als 0, hat die Spurgruppe die Breite 0 und die
// Stapel überlappen (Engstelle). Ohne Spur werden alle Elemente wie bisher ab Rand B gestapelt.
// Rückgabe je Element {q0, q1} absolut (q0 zur Seite B). Beispiel Rand B −4, Rand A +3, [Fahrspur 5,5, Velostreifen 2,5]:
// Velostreifen 0,5 … 3, Fahrspur −4 … 0,5 (Rest 4,5 statt 5,5).
export function lagenZwischen(teile: Pick<Teil, 'art' | 'breite'>[], randB: number, randA: number): { q0: number; q1: number }[] {
  return lagenAnRaendern(teile, randB, randA, false).lagen as { q0: number; q1: number }[]
}
// Rand einer Seite für die Lage der Elemente (seit 13.11.2026, Plan AV-Geometrie A2): eine Zahl (q des Bords; die Elemente werden
// mit ihrer Breite in q gestapelt, wie bis dahin) oder eine Funktion Abstand → q: die Kante im Abstand senkrecht zur Führungslinie
// der Seite (planBord.kante), null in einer Lücke («Rand unbekannt»). Mit Zahlen rechnen lagenAnRaendern, lagenZwischen und
// lagenExakt genau wie bisher (dieselbe Reihenfolge der Additionen).
export type RandLage = number | ((abstand: number) => number | null)
type Lage = { q0: number; q1: number }
// Kanten eines Stapels: k[0] am Rand, k[j + 1] nach dem Element j (Breiten von aussen nach innen); innen +1 = wachsendes q (Rand B)
function stapelKanten(r: RandLage, breiten: number[], innen: 1 | -1): (number | null)[] {
  if (typeof r === 'number') {
    let q = r
    const k: number[] = [q]
    for (const w of breiten) { q = innen > 0 ? q + w : q - w; k.push(q) }
    return k
  }
  let c = 0
  const k = [r(0)]
  for (const w of breiten) { c += w; k.push(r(c)) }
  return k
}
// Gemeinsame Rechnung von lagenZwischen (exakt false: Spurgruppe anteilig) und lagenExakt (exakt true: Planbreiten ab Rand B, Rest bzw.
// Fehlmass gegen den Stapel an Rand A). Je Element {q0, q1} oder null, wenn eine seiner Kanten in einer Lücke liegt (Funktion → null).
export function lagenAnRaendern(teile: Pick<Teil, 'art' | 'breite'>[], randB: RandLage, randA: RandLage, exakt: boolean):
  { lagen: (Lage | null)[]; rest: LagenExakt['rest'] | null } {
  const n = teile.length
  const iErst = teile.findIndex(t => SPUR_ARTEN.has(t.art))
  let iLetzt = iErst < 0 ? n - 1 : iErst
  if (iErst >= 0) teile.forEach((t, i) => { if (SPUR_ARTEN.has(t.art)) iLetzt = i })
  // Stapel an Rand B: [0, bEnde); Stapel an Rand A: [aAnfang, n); dazwischen die anteilige Spurgruppe (nur lagenZwischen)
  const bEnde = exakt ? iLetzt + 1 : iErst < 0 ? n : iErst
  const aAnfang = exakt || iErst >= 0 ? iLetzt + 1 : n
  const kB = stapelKanten(randB, teile.slice(0, bEnde).map(t => t.breite), 1)
  const kA = stapelKanten(randA, teile.slice(aAnfang).reverse().map(t => t.breite), -1)
  const lage = (q0: number | null, q1: number | null): Lage | null => (q0 == null || q1 == null ? null : { q0, q1 })
  const lagen: (Lage | null)[] = new Array(n).fill(null)
  for (let i = 0; i < bEnde; i++) lagen[i] = lage(kB[i], kB[i + 1])
  for (let i = n - 1; i >= aAnfang; i--) { const j = n - 1 - i; lagen[i] = lage(kA[j + 1], kA[j]) }
  const b0 = kB[bEnde], a = kA[n - aAnfang]
  if (exakt) {
    if (b0 == null || a == null) return { lagen, rest: null }
    const wert = a - b0
    return { lagen, rest: wert >= 0 ? { q0: b0, q1: a, wert } : { q0: a, q1: b0, wert } }
  }
  if (b0 != null && a != null && aAnfang > bEnde) {
    const gruppe = teile.slice(bEnde, aAnfang).reduce((m, t) => m + t.breite, 0)
    const rest = a - b0, f = rest > 0 && gruppe > 0 ? rest / gruppe : 0
    let b = b0
    for (let i = bEnde; i < aAnfang; i++) { const w = teile[i].breite * f; lagen[i] = { q0: b, q1: b + w }; b += w }
  }
  return { lagen, rest: null }
}
// Abstände der Kanten von Rand B bzw. Rand A, an denen lagenAnRaendern die Stapel misst (für die Stationen an Ecken der Parallelen)
export function stapelAbstaende(teile: Pick<Teil, 'art' | 'breite'>[], exakt: boolean): { B: number[]; A: number[] } {
  const n = teile.length
  const iErst = teile.findIndex(t => SPUR_ARTEN.has(t.art))
  let iLetzt = iErst < 0 ? n - 1 : iErst
  if (iErst >= 0) teile.forEach((t, i) => { if (SPUR_ARTEN.has(t.art)) iLetzt = i })
  const bEnde = exakt ? iLetzt + 1 : iErst < 0 ? n : iErst, aAnfang = exakt || iErst >= 0 ? iLetzt + 1 : n
  const summen = (br: number[]) => br.reduce<number[]>((m, w) => [...m, m[m.length - 1] + w], [0])
  return { B: summen(teile.slice(0, bEnde).map(t => t.breite)), A: summen(teile.slice(aAnfang).reverse().map(t => t.breite)) }
}
// Läufe aufeinanderfolgender Einträge, an denen alle Werte bekannt sind (seit 13.11.2026, Plan AV-Geometrie A2: eine Lücke «Rand
// unbekannt» trennt Linie bzw. Fläche), je Lauf mindestens zwei. Beispiel Werte 1, 2, null, 4, 5, 6 → Läufe [1, 2] und [4, 5, 6].
export function laeufeVon<T>(xs: readonly T[], werte: (x: T) => (number | null)[]): { x: T; q: number[] }[][] {
  const aus: { x: T; q: number[] }[][] = []
  let cur: { x: T; q: number[] }[] = []
  for (const x of xs) {
    const q = werte(x)
    if (q.some(v => v == null)) { if (cur.length) aus.push(cur); cur = []; continue }
    cur.push({ x, q: q as number[] })
  }
  if (cur.length) aus.push(cur)
  return aus.filter(l => l.length >= 2)
}
// Rücksprünge entfernen (seit 13.11.2026, Plan AV-Geometrie A2): lagetreu fächern die Achsnormalen an einem Knick der Achse; auf der
// Innenseite treffen zwei Stationen knapp vor und nach dem Knick eine Linie in umgekehrter Folge (kurzer Rücksprung, die Punkte selbst
// liegen genau auf der Linie). Ein Punkt, nach dem die Linie um mehr als 90° zurückläuft, fällt weg, wenn eine der beiden Strecken
// kürzer als maxPx ist. Abgewickelt läuft x mit s und springt nie zurück. Beispiel (0,0) (10,0) (9,0) (20,0) → (0,0) (9,0) (20,0).
export function ohneRuecklauf(pts: [number, number][], maxPx: number): [number, number][] {
  const aus: [number, number][] = []
  for (const p of pts) {
    aus.push(p)
    while (aus.length >= 3) {
      const [a, b, c] = aus.slice(-3)
      const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]
      if (u[0] * v[0] + u[1] * v[1] < 0 && Math.min(Math.hypot(u[0], u[1]), Math.hypot(v[0], v[1])) < maxPx) aus.splice(aus.length - 2, 1)
      else break
    }
  }
  return aus
}
// Grenze zwischen den Elementen i und i + 1 (Markierungslinie): bei überlappenden Stapeln (Engstelle) die innere Kante des
// Stapels an Rand A, sonst stossen beide Elemente zusammen
export const grenzeZwischen = (lagen: { q0: number; q1: number }[], i: number) => Math.min(lagen[i].q1, lagen[i + 1].q0)
// dasselbe mit Lücken (seit 13.11.2026, Plan AV-Geometrie A2): fehlt nur die Lage eines der beiden Elemente (die Spurgruppe, wenn der
// Rand der anderen Seite unbekannt ist), gilt die innere Kante des bekannten Randelements (Stapel an Rand A: q0, an Rand B: q1); der
// Velostreifen der bekannten Seite bleibt so gezeichnet. Beide unbekannt: null.
export const grenzeOffen = (a: { q0: number; q1: number } | null | undefined, b: { q0: number; q1: number } | null | undefined): number | null =>
  (a && b ? Math.min(a.q1, b.q0) : b ? b.q0 : a ? a.q1 : null)

// Lage der Elemente einer Planung von Hand (seit 14.11.2026, Plan Ablauf Bestand/Planung K8, Entscheid 17): jedes Element mit seiner
// Planbreite. Die Elemente vor der ersten Spur liegen wie bei lagenZwischen ab Rand B gestapelt, die nach der letzten Spur ab Rand A
// nach innen; die Spurgruppe (erste bis letzte Spur, mit allem dazwischen) folgt mit ihren Planbreiten auf den Stapel an Rand B,
// statt den Rest anteilig zu teilen. Was zwischen dem Ende der Spurgruppe und dem Stapel an Rand A bleibt, ist rest: positiv Rest
// (Fläche q0 … q1 frei, grau), negativ Fehlmass (die Spuren überlappen den Stapel an Rand A auf q0 … q1, rot schraffiert). Ohne
// Spur alles ab Rand B, Rest bzw. Fehlmass bis Rand A. Beispiel Rand B −4, Rand A +3, [Fahrspur 5,5, Velostreifen 2,5]: Fahrspur
// −4 … 1,5 (5,50 m statt anteilig 4,50 m), Velostreifen 0,5 … 3, Fehlmass 0,5 … 1,5 (rest −1).
export interface LagenExakt { lagen: { q0: number; q1: number }[]; rest: { q0: number; q1: number; wert: number } }
export function lagenExakt(teile: Pick<Teil, 'art' | 'breite'>[], randB: number, randA: number): LagenExakt {
  const x = lagenAnRaendern(teile, randB, randA, true)
  return { lagen: x.lagen as { q0: number; q1: number }[], rest: x.rest! }
}
// Name eines Parkfelds im Tooltip nach seiner Art (PlanFlaeche.art)
const PARK_ART_TEXT: Record<string, string> = { park: 'Parkfeld', parkverbot: 'Parkverbotsfeld', zweirad: 'Zweiradfeld' }
// Grenze zwischen i und i + 1 in einer Planung von Hand: die innere Kante des Elements i + 1 (am Stapel an Rand A dessen Kante, auch
// über einem Rest oder einem Fehlmass; sonst stossen die Elemente zusammen)
export const grenzeExakt = (lagen: { q0: number; q1: number }[], i: number) => lagen[i + 1].q0

// ── Parkierung ab der äusseren Feldkante (seit 14.11.2026, Plan AV-Geometrie A4, Abschnitt 2.4) ──────────────────────────────────
// Bleibende Parkfelder am AV-Bord behalten ihre Lage; das Element «Parkierung» beginnt an der äusseren Feldkante (nicht am Bord, falls
// das Feld nicht am Bord liegt) und reicht mit seiner Breite (Bestand: angesetzt, Planung: Planbreite) zur Fahrbahnmitte. Eine grössere
// Planbreite schiebt die innere Kante zur Mitte, eine kleinere zum Bord hin; Elemente innen (Sicherheitsstreifen, Velostreifen) schliessen
// an die innere Kante an (Stapel von lagenAnRaendern). parkAussenKante: äussere Kante der Felder einer Seite an der Station s in q des
// Plans: Schnitt der Senkrechten s = konstant mit den abgewickelten Ringen (ringe[0]), Seite A das grösste q, Seite B das kleinste. Liegt s
// in einer Lücke bis luecke [m] zwischen zwei Feldern (Trennstrich, Rundung), linear zwischen ihren Enden, damit die Markierung nicht
// springt; ausserhalb der Felder null (dort beginnt die Parkierung wie bisher am Bord).
// Beispiel Seite A, Felder s 0–10 und 11–20 mit äusserer Kante q 4 bzw. 4,2 → bei s 5: 4; bei s 10,5: 4,1; bei s 25: null.
/** Annahme: Lücke zwischen zwei Feldern, über die die äussere Kante durchgeht [m] (wie die Parkfeldgruppen, bestand.parkfeldgruppen) */
export const PARK_LUECKE_M = 2
export function parkAussenKante(felder: readonly Pick<PlanFlaeche, 'ringe'>[], seite: PlanSeite, luecke = PARK_LUECKE_M): (s: number) => number | null {
  const besser = (a: number, b: number) => (seite === 'A' ? a > b : a < b)
  const fs = felder.map(f => f.ringe[0]).filter((r): r is SQ[] => !!r && r.length >= 3)
    .map(r => ({ r, s0: Math.min(...r.map(p => p[0])), s1: Math.max(...r.map(p => p[0])) })).filter(f => f.s1 - f.s0 > 1e-6)
  const kante = (r: SQ[], s: number): number | null => {
    let best: number | null = null
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length]
      if (a[0] === b[0] || s < Math.min(a[0], b[0]) || s > Math.max(a[0], b[0])) continue
      const q = a[1] + ((s - a[0]) / (b[0] - a[0])) * (b[1] - a[1])
      if (best === null || besser(q, best)) best = q
    }
    return best
  }
  const EPS = 1e-6
  return s => {
    let best: number | null = null
    for (const f of fs) if (s >= f.s0 - EPS && s <= f.s1 + EPS) {
      const q = kante(f.r, Math.min(f.s1 - EPS, Math.max(f.s0 + EPS, s)))
      if (q != null && (best === null || besser(q, best))) best = q
    }
    if (best != null) return best
    // Lücke zwischen zwei Feldern
    let vor: (typeof fs)[number] | null = null, nach: (typeof fs)[number] | null = null
    for (const f of fs) {
      if (f.s1 < s && (!vor || f.s1 > vor.s1)) vor = f
      if (f.s0 > s && (!nach || f.s0 < nach.s0)) nach = f
    }
    if (!vor || !nach || nach.s0 - vor.s1 > luecke) return null
    const qa = kante(vor.r, vor.s1 - EPS), qb = kante(nach.r, nach.s0 + EPS)
    return qa == null || qb == null ? null : qa + ((s - vor.s1) / (nach.s0 - vor.s1)) * (qb - qa)
  }
}
// Stationen an den Enden der Felder (für die Stationen der Zeichnung): je Feld Anfang und Ende knapp innen und aussen
export function parkFeldEnden(felder: readonly Pick<PlanFlaeche, 'ringe'>[]): number[] {
  return felder.flatMap(f => { const r = f.ringe[0] ?? []; if (r.length < 3) return []
    const s0 = Math.min(...r.map(p => p[0])), s1 = Math.max(...r.map(p => p[0])); return [s0 - 0.01, s0 + 0.01, s1 - 0.01, s1 + 0.01] })
}

// Fahrbahnrand bei s (links/rechts), aus den Querschnitten der nächsten Station
export function randBei(raender: PlanDaten['raender'], s: number, seite: 'links' | 'rechts'): number {
  const mit = raender.filter(r => r[seite] != null)
  if (!mit.length) return seite === 'links' ? -5 : 5
  let best = mit[0]
  for (const r of mit) if (Math.abs(r.s - s) < Math.abs(best.s - s)) best = r
  return best[seite]!
}
// Bord–Bord bei s (seit der Browserprüfung 13.11.2026, für vermassung.profilOrt): randBei rechts − randBei links (je Seite die
// nächste Station mit Rand, bei gleichem Abstand die frühere), mit binärer Suche statt eines Durchlaufs je Aufruf, weil profilOrt
// jedes Segment in Metern absucht; null, wenn einer Seite jeder Rand fehlt. Beispiel Ränder s 0 (−4, 4) und s 10 (−5, 5): bei
// s 4 → 8, bei s 5 → 8, bei s 6 → 10.
export function bordBreiteBei(raender: PlanDaten['raender']): (s: number) => number | null {
  const seite = (x: 'links' | 'rechts') => raender.filter(r => r[x] != null).map(r => [r.s, r[x]!] as [number, number]).sort((a, b) => a[0] - b[0])
  const li = seite('links'), re = seite('rechts')
  const naechst = (xs: [number, number][], s: number) => {
    let lo = 0, hi = xs.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m][0] < s) lo = m + 1; else hi = m }
    if (lo === 0) return xs[0][1]
    if (lo === xs.length) return xs[xs.length - 1][1]
    return s - xs[lo - 1][0] <= xs[lo][0] - s ? xs[lo - 1][1] : xs[lo][1]
  }
  return s => (li.length && re.length ? naechst(re, s) - naechst(li, s) : null)
}
// Einmündung bei s (seit 12.11.2026): die nächste Station hat auf dieser Seite einen geglätteten Rand (bestand.randGlaetten)
export function einmuendungBei(raender: PlanDaten['raender'], s: number, seite: 'links' | 'rechts'): boolean {
  let best: Rand | null = null
  for (const r of raender) if (!best || Math.abs(r.s - s) < Math.abs(best.s - s)) best = r
  return !!best?.einmuendung?.[seite]
}
// FGS auf einer Seitenstrasse (seit 12.11.2026): liegt der FGS mehr als 1 m ausserhalb des Fahrbahnrands seiner Seite, führt er
// nicht über die Hauptfahrbahn, sondern über die einmündende Strasse. Vorher wurde er als Balken quer über die Hauptfahrbahn an
// seiner Station gezeichnet (lange gestrichelte Rechtecke an der Marienstrasse Bern). Beispiel: Rand −7, FGS bei q −12 → ja.
export function fgsAufSeitenstrasse(f: Pick<FgsBestand, 'q'>, randLinks: number, randRechts: number): boolean {
  return Math.abs(f.q) > Math.abs(f.q < 0 ? randLinks : randRechts) + 1
}
// Band der Breite 2·halb um eine Linie in (s, q) als Polygon: je Punkt um die gemittelte Normale versetzt (Querung über die
// Seitenstrasse, auch schräg)
export function linienBand(pts: SQ[], halb: number): SQ[] {
  const n = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    const ds = b[0] - a[0], dq = b[1] - a[1], l = Math.hypot(ds, dq) || 1
    return [-dq / l, ds / l] as SQ
  })
  const hin = pts.map((p, i) => [p[0] + n[i][0] * halb, p[1] + n[i][1] * halb] as SQ)
  const her = pts.map((p, i) => [p[0] - n[i][0] * halb, p[1] - n[i][1] * halb] as SQ).reverse()
  return [...hin, ...her]
}

// ── Vermassung im Plan (seit 13.11.2026, Darstellungsplan D2) ─────────────────────────────────────────────────────────────
// Reine Bildschirmgeometrie für die Massketten und Längsmasse wie im Berner Plandossier: Zahlen gedreht entlang der Masslinie,
// Begrenzung als kurzer 45°-Strich (Schweizer Konvention). Punkte in Pixeln (y nach unten), Winkel in Grad wie SVG rotate().
export type Pt = [number, number]
// Drehwinkel eines Texts entlang der Linie a → b, so gedreht, dass er nie auf dem Kopf steht: Bereich [−90°, 90°). Eine
// senkrechte Kette (abgewickelt) ergibt −90°: der Text läuft von unten nach oben, lesbar von rechts bzw. von Seite A her wie im
// Dossier. Beispiel waagrecht nach links (b links von a) → 0°, schräg nach unten rechts 30° → 30°, senkrecht → −90°.
export function textWinkel(a: Pt, b: Pt): number {
  let w = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
  if (w >= 90) w -= 180
  if (w < -90) w += 180
  if (Math.abs(w + 90) < 1e-9 || Math.abs(w - 90) < 1e-9) w = -90
  return w
}
// Begrenzungsstrich an p für die Masslinie in Richtung a → b: kurzer Strich der Länge len [px], um 45° gegen den Uhrzeigersinn
// (auf dem Bildschirm) gegen die Linie gedreht, mittig auf p. Beispiel waagrechte Linie, p (0, 0), len 6 → (−2,1 2,1) bis (2,1 −2,1).
export function begrenzungsStrich(p: Pt, a: Pt, b: Pt, len = 6): [Pt, Pt] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l
  const c = Math.SQRT1_2, vx = ux * c + uy * c, vy = -ux * c + uy * c, h = len / 2
  return [[p[0] - vx * h, p[1] - vy * h], [p[0] + vx * h, p[1] + vy * h]]
}
// Seite eines um winkel gedrehten Texts, auf der er zur Bildschirmrichtung w hin liegt: +1 = lokales y nach unten (Text
// unter der Linie, Grundlinie «hanging»), −1 = darüber. Beispiel −90° (Text von unten nach oben), w nach links (−1, 0) → −1.
export function textSeite(winkel: number, w: Pt): 1 | -1 {
  const t = (winkel * Math.PI) / 180
  return -Math.sin(t) * w[0] + Math.cos(t) * w[1] >= 0 ? 1 : -1
}
// Pfeilzeichen im gedrehten Text für die Bildschirmrichtung v (Fahrtrichtung der Spur): v in das Textsystem zurückgedreht.
// Beispiel −90°, v nach links (−1, 0) → «↑» (der Text läuft nach oben, links auf dem Bildschirm ist im Text oben).
export function pfeilImText(winkel: number, v: Pt): '→' | '←' | '↑' | '↓' {
  const t = (winkel * Math.PI) / 180, c = Math.cos(t), sn = Math.sin(t)
  const x = v[0] * c + v[1] * sn, y = -v[0] * sn + v[1] * c
  return Math.abs(x) >= Math.abs(y) ? (x > 0 ? '→' : '←') : (y > 0 ? '↓' : '↑')
}
// Kurzzeichen einer Stufe der Masskette: Kurzzeichen des Elements, bei Spuren mit Richtungspfeil («FS ↑»); der Rest trägt
// «Rest» schon im Text
export function kettenKurz(st: MassStufe, t: Teil | undefined, pfeil: (r: Richtung | undefined) => string): string {
  if (st.art === 'rest' || st.art === 'fehlmass' || !st.kurz) return ''
  return t && SPUR_ARTEN.has(t.art) && t.richtung ? `${st.kurz} ${pfeil(t.richtung)}` : st.kurz
}
// Abstand der Ketten Bord–Bord (Ebene 1) und Trottoirs/Gesamt (Ebene 2) von der Elementkette [m]: 1,2 m bzw. 2,4 m wie im
// Plan D2; bei 1:500 mindestens 18 px, sonst fiele das Kurzzeichen der Elementkette (4–13 px daneben) auf die zweite Kette.
export const kettenVersatz = (k: number) => Math.max(1.2, 18 / k)
// Reihen der Beschriftungen an einer Masslinie (seit der Browserprüfung 13.11.2026: Ebene 2 trägt je Seite mehrere Elemente, die
// Texte «Grün 1,70» und «Tr 1,80» lägen schon bei 1:200 aufeinander). Jede Beschriftung ist eine Strecke mitte ± breite/2 entlang der
// Linie [px] und kommt in die erste Reihe, in der sie keine schon gesetzte trifft (Lücke luecke px); Reihe r liegt 4 + 10·r px neben
// der Linie (wie die engen Stufen der Elementkette). Beispiel: drei Texte zu 45 px mit den Mitten 0, 13 und 60 → Reihen 0, 1, 0.
export function beschriftungsReihen(xs: { mitte: number; breite: number }[], luecke = 2): number[] {
  const reihen: [number, number][][] = []
  return xs.map(x => {
    const a = x.mitte - x.breite / 2 - luecke / 2, b = x.mitte + x.breite / 2 + luecke / 2
    let r = 0
    while (reihen[r]?.some(([u, v]) => a < v && u < b)) r++
    if (!reihen[r]) reihen[r] = []
    reihen[r].push([a, b])
    return r
  })
}
// Breite eines Texts der Masskette in px bei Schriftgrösse 9 (Schätzung wie für die engen Stufen der Elementkette)
const textBreitePx = (t: string) => t.length * 5 + 4
// Lage der Längsmasse: Rand des Bands je Seite (grösster Bord + grösstes Trottoir + 3 m), höchstens so weit, dass die drei
// Reihen (LAENGS_PLATZ_M) bis 0,5 m vor Q_MAX bleiben. Entscheid D2 (13.11.2026): Q_MAX und planHoehe bleiben, die Kopfzeilen
// und die Stationierung ausserhalb des Bands werden nie überlagert; bei sehr breiten Querschnitten (Bord + Trottoir über
// 14 m) liegen die Längsmasse dafür über dem Trottoir. Beispiel Bord ±5,5, Trottoirs 2 → A 10,5, B −10,5.
export const AUSSEN_MAX_M = Q_MAX - 0.5 - LAENGS_PLATZ_M
export function laengsAussen(raender: Rand[], segmente: Pick<PlanSegment, 'av'>[]): { A: number; B: number } {
  const bord = (seite: 'links' | 'rechts') => raender.reduce((m, r) => (r[seite] != null && Number.isFinite(r[seite]) ? Math.max(m, Math.abs(r[seite]!)) : m), 0) || 5
  const tr = (x: 'a' | 'b') => segmente.reduce((m, sg) => { const v = sg.av?.trottoir?.[x]; return v != null && Number.isFinite(v) ? Math.max(m, v) : m }, 0)
  const r1 = (x: number) => Math.round(x * 10) / 10
  return { A: r1(Math.min(bord('rechts') + tr('a') + 3, AUSSEN_MAX_M)), B: -r1(Math.min(bord('links') + tr('b') + 3, AUSSEN_MAX_M)) }
}

// Der Plan als SVG. k: Pixel je Meter. fenster: gezeigter Bereich der Stationierung [m] (Blattschnitt, nur abgewickelt); ohne
// Fenster der ganze Abschnitt. luftbild: Orthofoto als Hintergrund; dann die AV-Flächen nur als Umrisse.
// abb (seit 13.11.2026): Lageabbildung (bestand.lageAbbildung), Standard abgewickelt. Alles wird über die Punktabbildung
// P(s, q) → [px, py] gezeichnet (planRahmen); was abgewickelt Rechtecke und achsparallele Linien waren, sind Polygone und Linien
// aus transformierten Punkten. Beschriftungen ausserhalb des Bands (Kopfzeilen, Stationierung, Objektzeilen) liegen entlang der
// Normalen der Achse (aussen): abgewickelt genau auf den bisherigen Pixeln, lagetreu schräg nach aussen, Text aufrecht.
// baender (seit 13.11.2026, D3): die Elemente des Querschnitts als leichte farbige Hinterlegung (Deckung 0,10) unter dem
// Linienwerk; Standard an (Bildschirm, Schalter «Bänder»), im Bericht/Rollenblatt aus.
export function PlanSvg({ d, k, fenster, luftbild, onHover, id = 'plan', abb: abbVorgabe, baender = true, onFgs }: {
  d: PlanDaten; k: number; fenster?: { von: number; bis: number }; luftbild?: LuftbildAbgewickelt | null
  onHover?: (id: number | null) => void; id?: string; abb?: LageAbbildung; baender?: boolean
  onFgs?: (k: FgsKlick) => void   // Klick auf einen Fussgängerstreifen: Bearbeiter öffnen (seit 14.11.2026, Plan A5; im Bericht nicht)
}) {
  const { ab, flaechen, park, raender, osm, segmente, peilungA, hsTyp, ausgang } = d
  const L = ab.laenge
  // Welcher Plan (seit 13.11.2026, Plan «Drei Pläne», P3): im Änderungsplan Neues rot, Entferntes gelb-olive (seit 13.11.2026,
  // Prüfung Änderungsplan, nur als Linien, gestrichelt)
  const modus = planModus(d), aend = modus === 'aenderung'
  // Status je Teil der Planung eines Segments (aenderungen, über den Index in sg.ausgang) und die entfernten Teile von heute
  const statusJeTeil = (sg: PlanSegment): Map<Teil, Aenderung> => {
    const m = new Map<Teil, Aenderung>()
    if (!aend || !sg.aenderungen || !sg.ausgang) return m
    for (const a of sg.aenderungen) {
      if (a.status === 'entfernt') continue
      const t = a.index != null ? sg.ausgang[a.index] : a.teil
      if (t) m.set(t, a)
    }
    return m
  }
  const istNeu = (a: Aenderung | undefined) => a?.status === 'neu' || a?.status === 'breite'
  // Parkfelder, die mit der Planung wegfallen: Seite des Felds (parkSeite) im Segment seiner Mitte hat wegfallende Gruppen
  // (dieselbe Zuordnung wie segmentplanung.planDatenVon); seit 13.11.2026 (Prüfung Änderungsplan) nur Felder in der Fahrbahn
  // (parkInFahrbahn), die der Seitenstrassen bleiben schwarz/blau. Seit 14.11.2026 (Plan AV-Geometrie A4) parkAmQuerschnitt: am AV-Bord
  // die Felder in der Fahrbahn und auf Trottoirniveau direkt am Bord, ohne Bord wie bisher
  const parkWeg = new Set<PlanFlaeche>(!aend ? [] : park.filter(f => {
    const seite = parkSeite(f)
    if (!seite || !parkAmQuerschnitt(f, raender)) return false
    const s = parkMitteS(f), sg = segmente.find(x => s >= x.s0 && s <= x.s1)
    return !!sg?.parkWeg?.[seite]?.length
  }))
  const abb = abbVorgabe ?? lageAbbildung(ab, 'abgewickelt', Q_MAX)
  const { P, breite, hoehe, von, bis, lage, links: rLinks, oben: rOben } = planRahmen(abb, k, fenster)
  const sichtbar = (s: number, rand = 30) => lage || (s >= von - rand && s <= bis + rand)
  const segmentAn = (s: number) => segmente.find(x => s >= x.s0 && s <= x.s1)
  const f1 = (v: number) => v.toFixed(1)
  const pfad = (ringe: [number, number][][]) => ringe.map(r => r.map((p, i) => { const [x, y] = P(p[0], p[1]); return `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}` }).join(' ') + 'Z').join(' ')
  // lagetreu: Flächen aus ihrer Lage in LV95 (PlanFlaeche.lv), sonst über (s, q)
  const pfadLv = (ringe: [number, number][][]) => ringe.map(r => r.map((c, i) => { const [x, y] = abb.lv(c); return `${i ? 'L' : 'M'}${f1(rLinks + x * k)} ${f1(rOben + y * k)}` }).join(' ') + 'Z').join(' ')
  const flaechePfad = (f: PlanFlaeche) => (lage && f.lv ? pfadLv(f.lv) : pfad(f.ringe))
  // Bord aus den Umrissen der AV-Strassenflächen (seit 13.11.2026 abends); '' ohne Strassenflächen
  const bordRoh = useMemo(() => bordLinien(flaechen.filter(f => f.art === 'Strasse_Weg')), [flaechen])
  const bordPfad = bordRoh.map(b => (lage && b.lv
    ? b.lv.map((c, i) => { const [x, y] = abb.lv(c); return `${i ? 'L' : 'M'}${f1(rLinks + x * k)} ${f1(rOben + y * k)}` })
    : b.sq.map((p, i) => { const [x, y] = P(p[0], p[1]); return `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}` })).join(' ')).join(' ')
  // Einheitsvektoren auf dem Bildschirm: quer = Richtung +q (zur Seite A), laengs = Richtung +s; abgewickelt (0, −1) und (−1, 0)
  const einheit = (a: [number, number], b: [number, number]): [number, number] => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }
  const quer = (s: number) => (lage ? einheit(P(s, 0), P(s, 1)) : [0, -1] as [number, number])
  const laengs = (s: number) => (lage ? einheit(P(Math.max(0, s - 0.5), 0), P(Math.min(L, s + 0.5), 0)) : [-1, 0] as [number, number])
  // Punkt (s, q), um dpx Pixel nach aussen entlang +q verschoben (negativ: Richtung −q)
  const aussen = (s: number, q: number, dpx: number): [number, number] => { const p = P(s, q), u = quer(s); return [p[0] + u[0] * dpx, p[1] + u[1] * dpx] }
  // Drehung der Achse an s gegenüber dem abgewickelten Plan [Grad] (für Pfeile und die FGS-Balken); abgewickelt 0
  const drehung = (s: number) => { if (!lage) return 0; const [lx, ly] = laengs(s); return (Math.atan2(ly, lx) * 180) / Math.PI - 180 }
  // Linie entlang der Achse bei q (+ dpx nach aussen) von s0 bis s1: lagetreu als Polylinie über die Achspunkte
  const stationen = achsStationen(ab)
  const laengsLinie = (s0: number, s1: number, q: number, dpx = 0) => {
    const ss = [s0, ...stationen.filter(s => s > s0 && s < s1), s1]
    return ss.map(s => aussen(s, q, dpx)).map(p => `${f1(p[0])},${f1(p[1])}`).join(' ')
  }
  const rand = (s: number, seite: 'links' | 'rechts') => randBei(raender, s, seite)
  // Messquerschnitte am AV-Bord aller Segmente (seit 13.11.2026, Plan AV-Geometrie A3; SegmentAv.querschnitte, dieselben wie Kasten und
  // Bericht) mit ihrer Station im Plan: «Fb» an den Profilen samt Lage der Masslinie (senkrecht zum Bord) und Ort des Segmentprofils
  const messQs = useMemo(() => segmente.flatMap(sg => (sg.av?.querschnitte ?? []).map(q => ({ s: ab.station(q.achse).s, q }))).sort((a, b) => a.s - b.s),
    [segmente, ab])
  const bordBreiteRaender = useMemo(() => bordBreiteBei(raender), [raender])
  // Bord–Bord an s für den Ort des Segmentprofils: am Bord die örtliche Breite des Messquerschnitts (nur gezählte Stationen: an einer
  // Einmündung, bei «Rand unbekannt» und an einer Bucht steht kein Segmentprofil), sonst wie bisher aus den Rändern
  const bordBreite = (s: number): number | null => {
    const x = messQs.length ? messQuerschnittBei(messQs, s) : null
    return x ? (gezaehlt(x.q) ? x.q.breite : null) : bordBreiteRaender(s)
  }
  // LV95 → Pixel (lagetreu exakt gedreht, abgewickelt über die Station), für Linien aus dem Bordmodell
  const PLv = (c: [number, number]): [number, number] => {
    if (lage) { const [x, y] = abb.lv(c); return [rLinks + x * k, rOben + y * k] }
    const st = (ab.stationFrei ?? ab.station)(c)
    return P(st.s, st.q)
  }
  // Normalbord (seit 13.11.2026 abends; Nutzerbefund Alpenstrasse: der Velostreifen folgte dem Bord in die Einmündung, die
  // randGlaetten nicht als Einmündung erkannte): je Seite der Median von |Bord| über ±20 m plus 0,5 m als Kappe; was weiter
  // aussen liegt (Einmündung, Bucht), wird auf die Kappe gezogen, eine Verengung bleibt. Markierungen laufen über eine Mündung
  // gerade durch, darum liegen die Bänder (lagenBei) und die Enden eines FGS am Normalbord.
  const raenderNormal = useMemo(() => {
    const sortiert = [...raender].sort((a, b) => a.s - b.s)
    const kappe = (i: number, seite: 'links' | 'rechts'): number | null => {
      const v = sortiert[i][seite]
      if (v == null) return null
      const um: number[] = []
      for (const r of sortiert) if (Math.abs(r.s - sortiert[i].s) <= 20 && r[seite] != null) um.push(Math.abs(r[seite]!))
      um.sort((x, y) => x - y)
      const m = um.length % 2 ? um[(um.length - 1) / 2] : (um[um.length / 2 - 1] + um[um.length / 2]) / 2
      return Math.sign(v) * Math.min(Math.abs(v), m + 0.5)
    }
    return sortiert.map((r, i) => ({ ...r, links: kappe(i, 'links'), rechts: kappe(i, 'rechts') }))
  }, [raender])
  const randNormal = (s: number, seite: 'links' | 'rechts') => randBei(raenderNormal, s, seite)
  // Beide Borde an s für die Lage der Elemente (lagenZwischen, seit 13.11.2026 abends); fehlt einer Seite jeder Bord, liegt er um
  // die Planbreite des Querschnitts neben dem anderen (wie bis dahin: ab Rand B gestapelt), ohne beide Rand B −5 wie randBei
  const hatB = raender.some(r => r.links != null), hatA = raender.some(r => r.rechts != null)
  const planBreite = (ausgang ?? []).filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite)).reduce((m, t) => m + t.breite, 0)
  // Verlässliche Seite je Segment (seit 13.11.2026 abends; Nutzerbefund Jungfraustrasse 221267748: der rechte AV-Rand lag auf dem
  // ganzen Segment bei 8 bis 11 m statt 4 m, weil eine weitere Strasse_Weg-Fläche an die Fahrbahn anschliesst; der linke war stabil
  // bei −4,1): je Seite die Spanne von |Rand| über das Segment (Normalbord); ist die Fahrbahn an einer Station breiter als die
  // AV-Fahrbahn des Segments (Median) + 1 m, gilt die Seite mit der kleineren Spanne, die andere liegt um die AV-Fahrbahn daneben.
  // Eine Verengung (schmaler als die AV-Fahrbahn) bleibt, wie gemessen.
  const stabileSeite = useMemo(() => {
    const aus = new Map<number, 'links' | 'rechts' | null>()
    for (const sg of segmente) {
      const im = raenderNormal.filter(r => r.s >= sg.s0 && r.s <= sg.s1)
      const spanne = (seite: 'links' | 'rechts') => { const v = im.map(r => r[seite]).filter((x): x is number => x != null).map(Math.abs); return v.length ? Math.max(...v) - Math.min(...v) : Infinity }
      const sl = spanne('links'), sr = spanne('rechts')
      aus.set(sg.id, sl === sr ? null : sl < sr ? 'links' : 'rechts')
    }
    return aus
  }, [segmente, raenderNormal])
  const borde = (s: number, breiteFb = planBreite): [number, number] => {
    const rb = hatB ? randNormal(s, 'links') : null, ra = hatA ? randNormal(s, 'rechts') : null
    if (rb != null && ra != null) {
      const sg = segmente.find(x => s >= x.s0 && s <= x.s1)
      const fbAv = sg?.av?.fahrbahn
      if (sg && fbAv != null && Number.isFinite(fbAv) && fbAv > 0 && ra - rb > fbAv + 1) {
        const st = stabileSeite.get(sg.id)
        if (st === 'links') return [rb, rb + fbAv]
        if (st === 'rechts') return [ra - fbAv, ra]
      }
      return [rb, ra]
    }
    if (rb != null) return [rb, rb + breiteFb]
    if (ra != null) return [ra - breiteFb, ra]
    return [-5, -5 + breiteFb]
  }
  // ── Bord aus dem Bordmodell (seit 13.11.2026, Plan AV-Geometrie A2, planBord.ts) ──
  // Tragen die AV-Flächen ihre Lage in LV95 (PlanFlaeche.lv), liegen die Markierungen jeder Seite als Parallelen zur Führungslinie
  // der Seite: die Randelemente (Parkierung, Sicherheitsstreifen, Velostreifen …) im Abstand ihrer kumulierten Breiten senkrecht zum
  // Bord, die Spurgruppe zwischen den inneren Kanten beider Seiten (lagenAnRaendern). Über eine bestätigte Einmündung und an einer
  // bestätigten Bucht läuft die Führungslinie gerade; bei «Rand unbekannt» (offene Kante, Einmündung ohne OSM-Abzweigung) bleibt eine
  // Lücke. Eine Seite, deren Führungslinie im Segment weniger als FUEHRUNG_MIN_ANTEIL deckt, und der Plan ohne Lage der Flächen
  // zeichnen wie bisher über borde (raenderNormal, stabileSeite). Abzweigungen: Strassenarme der OSM-Knoten; Haltestellen mit ihrer
  // Seite im Plan (Bucht). Bord-, Flächen-, FGS-, Parkfeld- und Masskettenzeichnung bleiben in A2 unverändert.
  const haltBm = (osm?.haltestellen ?? []).flatMap(h => {
    const hp = haltestelleImPlan(h, segmentAn(h.s), hsTyp)
    if (!hp.seite) return []
    const seite: PlanSeite = hp.seite === 'a' ? 'A' : 'B'
    // Punkt in der Mitte des Felds auf der Seite der Haltestelle (OSM-Lage, sonst auf der Achse); daran sucht das Bordmodell die Bucht
    const q = !h.seiteOffen && (h.q > 0) === (seite === 'A') ? h.q : 0
    return [{ p: ab.punkt((hp.s0 + hp.s1) / 2, q), seite }]
  })
  const pb = planBordGemerkt(ab, d.bordFlaechen ?? flaechen, osm ? abzweigungenVon(osm.knoten, ab, osm.zufahrten) : [], haltBm)
  // Seiten mit Führungslinie im Bereich s0 … s1
  const bmSeiten = (s0: number, s1: number): Record<PlanSeite, boolean> => ({
    A: !!pb?.hat.A && pb.anteil('A', s0, s1) >= FUEHRUNG_MIN_ANTEIL, B: !!pb?.hat.B && pb.anteil('B', s0, s1) >= FUEHRUNG_MIN_ANTEIL })
  // Ränder an s für die Lage der Elemente: je Seite mit Führungslinie die Kante im Abstand von ihr (Funktion), sonst der Bord wie bisher
  // Hinweis des Nutzers 16.11.2026 (Kirchenfeldstrasse): eine Lücke der Führungslinie («Rand unbekannt», etwa die ersten Meter nach einer
  // Einmündung) wird überbrückt, wenn die Führungslinie davor und danach in derselben Flucht liegt (höchstens BRUECKE_VERSATZ_M); die
  // Kante dann linear zwischen beiden. Ist der Bord danach versetzt, bleibt die Lücke in den Markierungen (Nachtrag B, BK3)
  const BRUECKE_SUCHE_M = 40, BRUECKE_SCHRITT_M = 0.5, BRUECKE_VERSATZ_M = 0.3
  const brueckeMemo = new Map<string, { sa: number; sb: number } | null>()
  const bruecke = (X: PlanSeite, s: number): { sa: number; sb: number } | null => {
    const key = `${X}${Math.round(s * 10)}`
    if (brueckeMemo.has(key)) return brueckeMemo.get(key)!
    let sa: number | null = null, sb: number | null = null
    for (let d = BRUECKE_SCHRITT_M; d <= BRUECKE_SUCHE_M && (sa == null || sb == null); d += BRUECKE_SCHRITT_M) {
      if (sa == null && s - d >= 0 && pb!.kante(X, s - d, 0) != null) sa = s - d
      if (sb == null && s + d <= ab.laenge && pb!.kante(X, s + d, 0) != null) sb = s + d
    }
    // am Anfang bzw. Ende des Abschnitts (dort endet die Suche, nicht die Führungslinie): gerade weiter mit der einen Seite
    if (sa == null && sb != null && sb - s <= BRUECKE_SUCHE_M && s - BRUECKE_SUCHE_M < 0) sa = sb
    if (sb == null && sa != null && s + BRUECKE_SUCHE_M > ab.laenge) sb = sa
    const qa = sa != null ? pb!.kante(X, sa, 0) : null, qb = sb != null ? pb!.kante(X, sb, 0) : null
    const r = sa != null && sb != null && qa != null && qb != null && Math.abs(qb - qa) <= BRUECKE_VERSATZ_M ? { sa, sb } : null
    brueckeMemo.set(key, r)
    return r
  }
  const kanteMitBruecke = (X: PlanSeite, s: number, c: number): number | null => {
    const k = pb!.kante(X, s, c)
    if (k != null) return k
    const r = bruecke(X, s)
    if (!r) return null
    const qa = pb!.kante(X, r.sa, c), qb = pb!.kante(X, r.sb, c)
    return qa == null || qb == null ? null : r.sb === r.sa ? qa : qa + ((qb - qa) * (s - r.sa)) / (r.sb - r.sa)
  }
  const randLagen = (s: number, breiteFb: number, bm: Record<PlanSeite, boolean>): [RandLage, RandLage] => {
    const alt = bm.A && bm.B ? null : borde(s, breiteFb)
    return [bm.B ? (c: number) => kanteMitBruecke('B', s, c) : alt![0], bm.A ? (c: number) => kanteMitBruecke('A', s, c) : alt![1]]
  }
  // Parkfelder am AV-Bord in der Fahrbahn (seit 14.11.2026, Plan AV-Geometrie A4): ihre äussere Kante je Seite (parkAussenKante), einmal
  // mit den bleibenden Feldern (Plan; im Plan der Planung fehlen die aufgehobenen schon, im Änderungsplan ohne parkWeg) und einmal mit
  // allen (Querschnitt von heute im Änderungsplan). Nur Autoparkfelder mit Lage am Bord (amBord); ohne Bord bleibt alles wie bisher.
  const parkImFb = park.filter(f => (f.art === 'park' || f.art === 'parkverbot') && f.amBord?.lage === 'fahrbahn' && f.amBord.seite)
  const parkKante = {
    plan: { A: parkAussenKante(parkImFb.filter(f => f.amBord!.seite === 'A' && !parkWeg.has(f)), 'A'), B: parkAussenKante(parkImFb.filter(f => f.amBord!.seite === 'B' && !parkWeg.has(f)), 'B') },
    heute: { A: parkAussenKante(parkImFb.filter(f => f.amBord!.seite === 'A'), 'A'), B: parkAussenKante(parkImFb.filter(f => f.amBord!.seite === 'B'), 'B') },
  }
  // Ränder an s, wenn das äusserste Element einer Seite (teile in der Reihenfolge von Rand B nach Rand A) eine Parkierung ist und dort ein
  // Feld liegt: der Stapel der Seite beginnt an der äusseren Feldkante. c0 = Abstand der Kante von der Führungslinie, senkrecht zum Bord
  // (aus zwei Parallelen auf der Achsnormalen); nur mit Bordmodell auf der Seite, an Rand A nur mit Spur (ohne Spur stapelt alles ab Rand B)
  const mitParkKante = (r: [RandLage, RandLage], s: number, teile: Pick<Teil, 'art'>[], bm: Record<PlanSeite, boolean>, heute: boolean): [RandLage, RandLage] => {
    if (!pb || !parkImFb.length || !teile.length) return r
    const aus: [RandLage, RandLage] = [r[0], r[1]]
    const spur = teile.some(t => SPUR_ARTEN.has(t.art))
    for (const [X, i, t] of [['B', 0, teile[0]], ['A', 1, teile[teile.length - 1]]] as const) {
      if (!bm[X] || t.art !== 'Parkierung' || (X === 'A' && !spur)) continue
      const q = parkKante[heute ? 'heute' : 'plan'][X](s)
      if (q == null) continue
      const k0 = pb.kante(X, s, 0), k1 = pb.kante(X, s, 1)
      if (k0 == null || k1 == null || Math.abs(k1 - k0) < 1e-6) continue
      const c0 = (q - k0) / (k1 - k0)
      aus[i] = (c: number) => pb.kante(X, s, c + c0)
    }
    return aus
  }
  // FGS auf einer Seitenstrasse: seit 14.11.2026 (Plan AV-Geometrie A5) gegen den Bord aus dem Bordmodell, wo es ihn liefert: die
  // Führungslinie der Seite an der Station des FGS (über eine bestätigte Einmündung gerade, also auf der Linie des Bords der Hauptstrasse;
  // der gemessene Rand liefe dort in die Seitenstrasse); sonst wie bisher die abgetasteten Ränder
  const randAmBord = (s: number, seite: 'links' | 'rechts'): number => {
    const ps: PlanSeite = seite === 'links' ? 'B' : 'A'
    return (pb?.hat[ps] ? pb.kante(ps, s, 0) : null) ?? rand(s, seite)
  }
  const aufSeite = (f: FgsBestand) => fgsAufSeitenstrasse(f, randAmBord(f.s, 'links'), randAmBord(f.s, 'rechts'))
  // Ränder eines FGS auf der Hauptfahrbahn [q von Rand B, q von Rand A] (seit 13.11.2026 abends; Nutzerbefund Alpenstrasse: an der
  // Einmündung misst die AV-Fahrbahn 20,74 m, der FGS reichte über die ganze Einmündung und das Profil mass 20,74): Länge aus dem
  // OSM-Querungsweg um seine Lage q, sonst aus der Fahrbahn des Segments (AV-Median) um die Mitte; Bord–Bord der AV nur, wenn beides
  // fehlt oder auf 0,5 m dasselbe ergibt
  // Seit 13.11.2026 abends (Nutzer: «fgsCheck zeichnet die FGS nur zwischen den Randsteinen»): liegt der Querungsweg aus OSM vor
  // (linieSQ, in OSM zwischen den Randsteinen gezeichnet), gelten seine Endpunkte quer (q) als Ausdehnung des FGS
  // Seit 13.11.2026 abends vor allen anderen Regeln die Randsteine (bestand.randsteineAnLinie, wie fgsCheck): der Querungsweg
  // reicht in OSM oft bis auf die Trottoirs (Dählhölzliweg: Weg 12 m, FGS 6,3 m); gilt der Lauf auf der AV-Strassenfläche entlang
  // der Linie (ohne Linie entlang der Normalen an f.s, q −15 … +15), ab der Lage des FGS. Ohne Strassenfläche wie bis dahin.
  const strasse = useMemo(() => flaechen.filter(f => f.art === 'Strasse_Weg'), [flaechen])
  const inselFlaechen = useMemo(() => flaechen.filter(f => f.art === 'Verkehrsinsel'), [flaechen])
  const randsteine = (f: FgsBestand): [SQ, SQ] | null => {
    const linie: SQ[] = f.linieSQ && f.linieSQ.length >= 2 ? f.linieSQ : [[f.s, -15], [f.s, 15]]
    return strasse.length ? randsteineAnLinie(linie, strasse, [f.s, f.q], inselFlaechen) : null
  }
  // Seit 13.11.2026 abends zuerst der Streifen aus dem Kartenbaustein (streifenGeometrie.streifenEnden, derselbe wie im fgsCheck):
  // Knoten f.p, gequerter Weg = Abschnittsachse an f.s (auf einer Seitenstrasse quer dazu), AV-Fahrbahn und -Verkehrsinseln in
  // LV95 (PlanFlaeche.lv), Querungsweg f.linie als Achse bzw. Ausdehnung; bei Teilstreifen über eine Insel der Teil am Knoten.
  // Die Enden gehen über ab.station in (s, q). null ohne Lage der Flächen (lv) oder ohne Fahrbahn auf der Achse: dann die
  // bisherige Kette (randsteineAnLinie, Querungsweg, AV-Median). bord: die Enden um RAND_ZUSCHLAG verlängert, d. h. die Bordkante
  // (bzw. Insel) am Streifen, für das Profil am FGS (Bord–Bord), während Balken und Text die Enden des Streifens zeigen.
  const fahrbahnLv = useMemo(() => strasse.filter(f => f.lv?.length).map(f => f.lv!), [strasse])
  const inselnLv = useMemo(() => inselFlaechen.filter(f => f.lv?.length).map(f => f.lv!), [inselFlaechen])
  // teile (seit 14.11.2026, Nutzerbefund Laubeggstrasse FGS 275422258 mit crossing:island): ALLE Teilstreifen des Bausteins (r.teile),
  // je mit Lage, Länge und Enden, wie der fgsCheck sie zeichnet. Bis dahin nur der Teil am Knoten; liegt der Knoten auf der Insel, war
  // das der erste, und die zweite Hälfte des FGS fehlte im Plan. q0/q1/s/laenge/sq bleiben der Teil am Knoten; aussen = beide äusseren
  // Enden (Bord–Bord über die Insel) für das Profil am FGS.
  // Seit 14.11.2026 (Plan AV-Geometrie A5) mit dem Bord aus dem Bordmodell (fgsBord, wie der fgsCheck seit A6): die Enden am Schnitt der
  // Streifenachse mit dem gemessenen Rand (bestätigte Einmündung und kurze Lücke «Rand unbekannt» gerade überbrückt, bordmodell.schnittBord),
  // Richtung wie bisher (OSM-Querungsweg bis 45° von der Senkrechten, sonst senkrecht: ein schräg erfasster Streifen bleibt schräg); ein
  // Fussweg in der Fläche Strasse_Weg verlängert den Streifen nicht mehr (Laubeggstrasse FGS 275422258: 3,7 + 3,7 m statt 7,8 + 5,3 m).
  // Auf einer Seitenstrasse (das Bordmodell kennt nur die Borde der Hauptstrasse) und ohne Bordmodell wie bisher. Vor allem gilt der
  // Streifen von Hand (d.fgsHand; streifenHand.streifenMitHand): seine Teile ersetzen die gerechneten, auch ohne AV; vonHand für «Lage von
  // Hand angepasst». lv: Enden in LV95; bordLv: die beiden äusseren Bordpunkte (Seite B, Seite A) für die Masslinie am FGS; breite: Breite
  // des Streifens entlang der Fahrbahn (von Hand, sonst 4 m wie bisher).
  // Codeprüfung 16.11.2026 (FB3): die Streifenenden am physischen Bord wie im fgsCheck (Bordmodell mit eigenerRand false); am «Rand der
  // eigenen Fahrbahn» fehlen Strecken, die die Teilverdeckung abtrennt (Querung 1416: 16,39 statt 10,75 m)
  // ohne die fast parallelen Arme (nurInsel, FB11), wie der fgsCheck: dort fiel mit ihnen am Eigerplatz ein Teilstreifen über die Insel weg
  const pbPhys = planBordGemerkt(ab, d.bordFlaechen ?? flaechen, osm ? abzweigungenVon(osm.knoten, ab, osm.zufahrten).filter(z => !z.nurInsel) : [],
    haltBm, { eigenerRand: false })
  const fgsBord = useMemo(() => (pbPhys ? [...schnittBord(pbPhys.modell, 'links', 'rand').teile, ...schnittBord(pbPhys.modell, 'rechts', 'rand').teile] : null), [pbPhys])
  type StreifenTeil = { q0: number; q1: number; s: number; laenge: number; sq: [SQ, SQ]; lv: [Lv95, Lv95] }
  type FgsStreifen = StreifenTeil & { bord: [number, number]; bordLv: [Lv95, Lv95]; teile: StreifenTeil[]; vonHand: boolean; breite: number }
  const fgsStreifenRechnen = (f: FgsBestand, seitenstrasse: boolean): FgsStreifen | null => {
    const hand = fgsHandVon(d.fgsHand, f)
    let gerechnet: StreifenEnden | null = null
    // ohne Funktion richtung: Abwicklung aus einem älteren Stand (Hot Reload), Ersatzweg
    if (fahrbahnLv.length && typeof ab.richtung === 'function') {
      const dAb = ab.richtung(f.s)
      const seg = segmente.find(sg => f.s >= sg.s0 && f.s <= sg.s1)
      gerechnet = streifenEnden(f.p, seitenstrasse ? [-dAb[1], dAb[0]] : dAb, fahrbahnLv, inselnLv, f.linie && f.linie.length >= 2 ? f.linie : null,
        { breiteOsm: seg?.av?.fahrbahn ?? null, einbahn: !!seg?.einbahn, ...(fgsBord && !seitenstrasse ? { bord: fgsBord } : {}) })
    }
    const r = streifenMitHand(gerechnet, f.p, hand)
    if (!r || !r.teile.length) return null
    const teil = (p0: Lv95, p1: Lv95): StreifenTeil => {
      const a = ab.station(p0), b = ab.station(p1)
      return { q0: Math.min(a.q, b.q), q1: Math.max(a.q, b.q), s: (a.s + b.s) / 2, laenge: Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), sq: [[a.s, a.q], [b.s, b.q]],
        lv: [[p0[0], p0[1]], [p1[0], p1[1]]] }
    }
    const minL = r.vonHand ? TEIL_HAND_MIN_M : 2
    const kern = teil(r.p0, r.p1)
    if (kern.laenge < minL) return null
    const teile = r.teile.map(([p0, p1]) => teil(p0, p1)).filter(t => t.laenge >= minL).sort((x, y) => x.q0 - y.q0)
    const alle = teile.length ? teile : [kern]
    // Bord am Streifen: die äusseren Enden aller Teile um RAND_ZUSCHLAG nach aussen verlängert (ohne Insel derselbe Wert wie bis dahin)
    const ends = alle.flatMap(t => t.lv), qs = ends.map(x => ab.station(x).q)
    const iMin = qs.indexOf(Math.min(...qs)), iMax = qs.indexOf(Math.max(...qs))
    const nachAussen = (p: Lv95, g: Lv95): Lv95 => { const dd = Math.hypot(p[0] - g[0], p[1] - g[1]) || 1
      return [p[0] + (p[0] - g[0]) / dd * RAND_ZUSCHLAG, p[1] + (p[1] - g[1]) / dd * RAND_ZUSCHLAG] }
    const bordLv: [Lv95, Lv95] = [nachAussen(ends[iMin], ends[iMax]), nachAussen(ends[iMax], ends[iMin])]
    const bord = bordLv.map(x => ab.station(x).q)
    return { ...kern, bord: [Math.min(...bord), Math.max(...bord)], bordLv, teile: alle, vonHand: r.vonHand, breite: breiteVon(hand) }
  }
  // je Darstellung einmal gerechnet (Balken, Profil, Längsmass und Text lesen denselben Streifen)
  const fgsGerechnet = new Map<string, FgsStreifen | null>()
  const fgsStreifen = (f: FgsBestand, seitenstrasse = false): FgsStreifen | null => {
    const key = `${fgsSchluessel(f)}|${seitenstrasse ? 1 : 0}`
    if (!fgsGerechnet.has(key)) fgsGerechnet.set(key, fgsStreifenRechnen(f, seitenstrasse))
    return fgsGerechnet.get(key)!
  }
  const fgsRaender = (f: FgsBestand, bord = false): [number, number] => {
    const st = fgsStreifen(f)
    if (st) return bord ? st.bord : [st.q0, st.q1]
    const rlAv = rand(f.s, 'links'), rrAv = rand(f.s, 'rechts')
    const rs = randsteine(f)
    if (rs) {
      // Enden am Normalbord gekappt (seit 13.11.2026 abends; Nutzerbefund FGS 2506042360 an der Dufourstrasse: der Lauf ging in
      // die Mündung bis zur Trottoirecke, 9,55 m statt 8,0); eine Trottoirnase (näher als der Bord) bleibt
      const [bb, ba] = borde(f.s)
      const q0 = Math.max(Math.min(rs[0][1], rs[1][1]), bb - 0.3), q1 = Math.min(Math.max(rs[0][1], rs[1][1]), ba + 0.3)
      if (q1 - q0 >= 2) return [q0, q1]
    }
    const sq = f.linieSQ
    if (sq && sq.length >= 2) {
      const qs = sq.map(p => p[1]), q0 = Math.min(...qs), q1 = Math.max(...qs)
      if (q1 - q0 >= 2) return [q0, q1]
    }
    const seg = segmente.find(sg => f.s >= sg.s0 && f.s <= sg.s1)
    const fgsL = f.laenge ?? seg?.av?.fahrbahn ?? null
    if (fgsL == null || !(fgsL > 0) || Math.abs(fgsL - (rrAv - rlAv)) <= 0.5) return [rlAv, rrAv]
    const mitte = f.laenge != null ? f.q : (rlAv + rrAv) / 2
    return [mitte - fgsL / 2, mitte + fgsL / 2]
  }
  const nord = lage ? abb.nord : nordImPlan(peilungA ?? 0)
  const farbe = (art: string) => (art === 'park' ? PARK_FARBE : art === 'parkverbot' ? PARKVERBOT_FARBE : art === 'zweirad' ? ZWEIRAD_FARBE : AV_FARBEN[art])
  const deck = (art: string) => (art === 'Strasse_Weg' ? 0.18 : art === 'Trottoir' ? 0.7 : art === 'Verkehrsinsel' ? 0.8 : art === 'Gebaeude' ? 0.15 : 0.45)
  // das Luftbild nur in der Darstellung, für die es gerechnet ist (beim Umschalten wird es neu gerechnet)
  const bild = luftbild && (luftbild.modus ?? 'abgewickelt') === abb.modus ? luftbild : null
  const mitBild = !!bild
  const schrift = { paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3 } as const
  const poly = (pts: [number, number][]) => pts.map(p => `${f1(p[0])},${f1(p[1])}`).join(' ')
  // Umriss des Bands |q| ≤ Q_MAX (lagetreu: Zuschnitt des Luftbilds)
  const bandUmriss = lage ? `M${laengsLinie(0, L, Q_MAX).split(' ').join(' L')} L${laengsLinie(0, L, -Q_MAX).split(' ').reverse().join(' L')} Z` : ''
  const unten = (s: number, dpx: number) => aussen(s, -Q_MAX, -dpx)   // unter dem Band (Seite B), abgewickelt hoehe − UNTEN + dpx
  const kopf = (s: number, y: number) => aussen(s, Q_MAX, OBEN - y)  // über dem Band (Seite A), abgewickelt auf der Höhe y

  // ── Vermassung (seit 13.11.2026, Darstellungsplan D2) ──────────────────────────────────────────────────────────────────
  // Massketten quer an den Profilstationen und Längsmasse wie im Berner Plandossier (vermassung.ts), alles über P(s, q), damit
  // es lagetreu mitdreht. Seit 13.11.2026 (Plan «Drei Pläne», P3) in allen Plänen schwarz; nur im Änderungsplan Neues und
  // Geändertes rot (MassStufe.farbe) und die wegfallenden Parkfelder gelb-olive (Laengsmass.weg). Ersetzt die Elementtexte im Band
  // («Velostreifen 1,50») und die Masslinie je Segmentmitte: die Kette am Profil der Segmentmitte («Profil 1.2») trägt deren Masse.
  // Die Eingabe wird je Render neu gebaut (reine Funktionen, wenige Dutzend Stationen; kein useMemo nötig).
  const massFarbe = BESTEHEND_SCHWARZ
  const inselOrte = new Set<string>()
  // Ziel des Segmentprofils (seit der Browserprüfung 13.11.2026, vermassung.profilOrt): die verfügbare Fahrbahn des Segments, sonst
  // die Summe seiner Fahrbahnelemente; das Profil rückt an eine Station, an der Bord–Bord der AV (bordBreite) darauf passt
  const fbSumme = (ts: Teil[]) => ts.filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite) && t.breite > 0).reduce((m, t) => m + t.breite, 0)
  const zielVon = (sg: PlanSegment): number | undefined => (sg.verfuegbar != null && Number.isFinite(sg.verfuegbar) && sg.verfuegbar > 0 ? sg.verfuegbar
    : fbSumme(sg.ausgang ?? ausgang ?? []) || undefined)
  const eingabe: VermassungEingabe = {
    segmente: segmente.map(sg => { const ziel = zielVon(sg); return { id: sg.id, s0: sg.s0, s1: sg.s1, nr: sg.nr, ...(ziel != null ? { ziel } : {}) } }),
    // eine Insel über der Segmentgrenze steht in beiden Segmenten (SegmentAv.inseln, grenze): nur einmal
    inseln: segmente.flatMap(sg => (sg.av?.inseln ?? []).filter(i => { const c = `${i.c[0]},${i.c[1]}`; if (inselOrte.has(c)) return false; inselOrte.add(c); return true })
      .map(i => ({ s: ab.station(i.c).s, laenge: i.laenge }))),
    // Seite aus dem Segment (seit 13.11.2026 abends, haltestelleImPlan); Längsmass nur mit bekannter Länge, nicht mit der Annahme
    haltestellen: (osm?.haltestellen ?? []).flatMap(h => {
      const hp = haltestelleImPlan(h, segmentAn(h.s), hsTyp)
      if (!hp.seite) return []
      const q = hp.seite === 'b' ? -Math.max(Math.abs(h.q), 1) : Math.max(Math.abs(h.q), 1)
      return [{ s: (hp.s0 + hp.s1) / 2, q, ...(hp.laengeAngenommen ? {} : { laenge: hp.laenge }) }]   // Mitte des Felds (seit 13.11.2026 abends)
    }),
    // nur Fussgängerstreifen geben Profile und Längsmasse; sBord (seit 14.11.2026, Plan A5): Station des Bordpunkts auf Seite B (Längsmass)
    fgs: (osm?.fgs ?? []).filter(f => f.art === 'fgs').map(f => {
      const seitenstrasse = aufSeite(f), st = seitenstrasse ? null : fgsStreifen(f)
      return { s: f.s, seitenstrasse, ...(st ? { sBord: ab.station(st.bordLv[0]).s } : {}) }
    }),
    knoten: (osm?.knoten ?? []).map(n => ({ s: n.s })),
    park: aend ? park.filter(f => !parkWeg.has(f)) : park,
    ...(aend ? { parkWeg: [...parkWeg] } : {}),
    aussen: laengsAussen(raender, segmente),
    bordBreite,
    laenge: L,
  }
  const profile = profilStationen(eingabe, L).filter(p => sichtbar(p.s, 0))
  const lmasse = laengsmasse(eingabe).filter(m => lage || (m.s1 >= von && m.s0 <= bis))
  const vz = (v: Pt, f: number): Pt => [v[0] * f, v[1] * f]
  // Zahl bzw. Kurzzeichen entlang der Linie a–b, an ihrer Mitte, abstand px zur Bildschirmrichtung w hin
  // titel (seit 13.11.2026): Tooltip, z. B. das Mass von heute bei geänderter Breite im Änderungsplan
  const massText = (key: string, a: Pt, b: Pt, text: string, w: Pt, abstand = 4, farbe = massFarbe, titel?: string) => {
    const wi = textWinkel(a, b), sd = textSeite(wi, w)
    return <text key={key} transform={`translate(${f1((a[0] + b[0]) / 2)} ${f1((a[1] + b[1]) / 2)}) rotate(${wi.toFixed(1)})`} x={0} y={sd * abstand}
                 fontSize={9} textAnchor="middle" dominantBaseline={sd > 0 ? 'hanging' : 'alphabetic'} fill={farbe} style={schrift}>{titel && <title>{titel}</title>}{text}</text>
  }
  const strich = (key: string, p: Pt, a: Pt, b: Pt, farbe = massFarbe) => {
    const [u, v] = begrenzungsStrich(p, a, b)
    return <line key={key} x1={f1(u[0])} y1={f1(u[1])} x2={f1(v[0])} y2={f1(v[1])} stroke={farbe} strokeWidth={0.9} />
  }
  const linie = (key: string, a: Pt, b: Pt, breite = 0.7, farbe = massFarbe, cls?: string) =>
    <line key={key} className={cls} x1={f1(a[0])} y1={f1(a[1])} x2={f1(b[0])} y2={f1(b[1])} stroke={farbe} strokeWidth={breite} />
  const plus = (p: Pt, v: Pt, f: number): Pt => [p[0] + v[0] * f, p[1] + v[1] * f]
  const versatz = kettenVersatz(k)
  // Masskette an einer Profilstation: Profillinie, Elementkette auf der Profillinie (Ebene 0), Bord–Bord und Trottoirs/Gesamt
  // daneben zum Segmentanfang hin (Ebenen 1 und 2, mit Hilfslinien). Trottoirs: im Bestand aus der AV des Segments (sonst aus den
  // Trottoir-Teilen am Rand des Querschnitts), in der Planung umgekehrt; an einer Einmündung keines. Seit der Browserprüfung
  // 13.11.2026 (Greyerzstrasse) zeigt Ebene 2 je Seite den ganzen Seitenraum vom Bord nach aussen (vermassung.seitenraum: Grünstreifen,
  // Trottoir, Radweg abgesetzt, Parkierung auf Trottoirniveau …), das Trottoir dabei wie bisher; an einer Einmündung keine Seite.
  const profilKette = (p: Profil) => {
    const sg = segmente.find(x => x.id === p.segmentId)
    const teile = sg?.ausgang ?? ausgang ?? []
    const fgsHier = p.grund === 'fgs' ? osm?.fgs.find(f => f.art === 'fgs' && !aufSeite(f) && Math.abs(f.s - p.s) < 0.6) : undefined
    // Messquerschnitt am AV-Bord (seit 13.11.2026, Plan AV-Geometrie A3): «Fb» = örtliche Breite senkrecht zum Bord, alle Masslinien
    // des Profils liegen auf ihm (Senkrechte zum Bord durch die Mitte der Bordpunkte; bei schiefer Achse lägen die Bordpunkte auf der
    // Achsnormalen weiter auseinander, als die Zahl sagt). Seite B = links, Seite A = rechts (Achse in Richtung A).
    const mq = fgsHier ? null : messQuerschnittBei(messQs, p.s)?.q ?? null
    const mess = mq && mq.breite != null && mq.links.mess && mq.rechts.mess && mq.richtung ? mq : null
    // Am FGS (seit 14.11.2026, Plan AV-Geometrie A5) liegt die Masslinie auf dem Streifen selbst: vom Bordpunkt der Seite B zu dem der
    // Seite A (äussere Enden des Streifens um RAND_ZUSCHLAG verlängert, über eine Insel hinweg; ein schräg erfasster Streifen schräg), «Fb»
    // ist die Querungslänge zwischen diesen Bordpunkten (wie A3 auf dem Messquerschnitt: die Zahl ist die Länge der Linie, auf der sie
    // steht). Die Ketten daneben verschiebt die Achsrichtung am FGS. Ohne Lage des Streifens in LV95 wie bisher fgsRaender quer zur Achse
    const stF = fgsHier ? fgsStreifen(fgsHier) : null
    const linieM: { a: Lv95; b: Lv95; u: Lv95; breite: number } | null = mess ? { a: mess.links.mess!, b: mess.rechts.mess!, u: mess.richtung!, breite: mess.breite! }
      : stF && fgsHier && typeof ab.richtung === 'function'
        ? { a: stF.bordLv[0], b: stF.bordLv[1], u: ab.richtung(fgsHier.s), breite: Math.hypot(stF.bordLv[1][0] - stF.bordLv[0][0], stF.bordLv[1][1] - stF.bordLv[0][1]) }
        : null
    const qB = linieM ? (ab.stationFrei ?? ab.station)(linieM.a).q : 0
    const [randB, randA] = linieM ? [qB, qB + linieM.breite]
      : fgsHier ? fgsRaender(fgsHier, true)   // am FGS Bord–Bord am Streifen (fgsRaender)
      : [rand(p.s, 'links'), rand(p.s, 'rechts')]
    // Punkt der Ketten: ohne Messquerschnitt P(s, q); mit ihm auf der Masslinie (q ab Rand B entlang der Senkrechten zum Bord bzw. entlang
    // des Streifens), um s − p.s entlang des Bords verschoben (Ketten 1 und 2 daneben)
    const nM = linieM ? (() => { const a = linieM.a, b = linieM.b, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as [number, number] })() : null
    const PK = (sx: number, q: number): Pt => {
      if (!linieM || !nM) return P(sx, q)
      const a = linieM.a, u = linieM.u, t = q - randB, v = sx - p.s
      return PLv([a[0] + nM[0] * t + u[0] * v, a[1] + nM[1] * t + u[1] * v])
    }
    // an einer Einmündung (Bordmodell: Seite nicht gezählt) bzw. an einer geglätteten Station der Ränder keine Seite
    const ohneSeite = (x: 'links' | 'rechts') => (mess ? !seiteGezaehlt(mess[x]) : einmuendungBei(raender, p.s, x))
    const sr = seitenraum(teile, sg?.av?.trottoir, !d.planung)
    // Änderungsplan: neue und geänderte Elemente rot; das Mass von heute (geänderte Breite) seit 13.11.2026 (Prüfung
    // Änderungsplan) nicht mehr in Klammern in der Kette, nur als Tooltip (und in der Kurzbilanz der Kopfzeile)
    const stJe = sg ? statusJeTeil(sg) : new Map<Teil, Aenderung>()
    const jeTeil = aend ? (t: Teil) => { const a = stJe.get(t); return istNeu(a) ? { farbe: NEU_ROT, alt: a!.status === 'breite' ? a!.alt?.breite : undefined } : undefined } : undefined
    // Elementkette (Ebene 0) nur, wo sie auf den Bord passt (kettePasst, ±0,30 m), und nie am Fussgängerstreifen: dort zählen
    // Querungslänge (Bord–Bord) und Trottoirs (seit 13.11.2026, Prüfung Änderungsplan). Seit 14.11.2026 (Entscheid 21): im Bestand mit
    // einem Querschnitt von heute von Hand immer, mit «Rest» bzw. «Fehlmass» gegenüber der verfügbaren Fahrbahn des Segments
    // Seit 14.11.2026 (K8, Entscheide 17 und 21) ebenso in den Plänen der Planung und der Änderungen für ein Segment mit Planung von Hand
    // (planVonHand): die Kette zeigt die Planbreiten und eine rote Stufe «Fehlmass» bzw. «Rest» gegen die verfügbare Fahrbahn der Planung
    // des Segments (verfuegbar), ohne sie gegen den Bord an der Station
    const vonHandHeute = !d.planung && !!sg?.heuteVonHand && sg.verfuegbar != null && Number.isFinite(sg.verfuegbar)
    const vonHandPlan = !!d.planung && !!sg?.planVonHand
    const vonHand = vonHandHeute || vonHandPlan
    const vSeg = sg?.verfuegbar != null && Number.isFinite(sg.verfuegbar) ? sg.verfuegbar : undefined
    const passt = kettePasst(teile, randB, randA)
    // Seit der Browserprüfung 13.11.2026 (Papiermühlestrasse: kein Profil mit Elementkette im ganzen Plan) steht die Elementkette am
    // Profil des Segments immer, wenn die verfügbare Fahrbahn bekannt ist. Das Profil steht dort, wo der Bord passt (profilOrt);
    // fand sich keine solche Stelle, misst die Kette in der Mitte gegen die verfügbare Fahrbahn, mit Rest bzw. Fehlmass
    const gegenV = !vonHand && !passt && p.grund === 'segment' && vSeg != null
    const verf = vonHandHeute || (vonHandPlan && vSeg != null) || gegenV ? vSeg : vonHandPlan ? randA - randB : undefined
    const mitE0 = p.grund !== 'fgs' && (vonHand || passt || gegenV)
    // Rest bzw. Fehlmass unter 0,10 m (REST_RUNDUNG_M) nur bei einem Querschnitt bzw. einer Planung von Hand (seit der Browserprüfung
    // 13.11.2026, Laubeggstrasse: «Rest +0,01», Bord 9,81 an der Station, verfügbar 9,80). Die Zahl Bord–Bord bleibt örtlich wie im
    // Berner Plandossier; die verfügbare Fahrbahn des Segments steht in ihrem Tooltip (fbTitel)
    const genau = d.planung ? !!sg?.planVonHand : !!sg?.heuteVonHand
    const herkunft = d.planung && sg?.planVonHand ? 'Planung von Hand' : sg?.heuteVonHand ? 'Querschnitt von Hand'
      : sg?.av?.fahrbahnMessung === 'osm' ? 'Median der AV, aus OSM geschätzt' : 'Median der AV'
    // Ort im Tooltip (seit 13.11.2026, A3): am Bord senkrecht gemessen, sonst quer zur OSM-Achse (Rückfall, «aus OSM geschätzt»)
    const ort = fgsHier ? `am Fussgängerstreifen${linieM ? ' (Querungslänge zwischen den Bordpunkten, entlang des Streifens)' : ''}${stF?.vonHand ? `; ${LAGE_VON_HAND}` : ''}` : mess ? 'örtlich an dieser Stelle (AV, senkrecht zum Bord)' : 'örtlich an dieser Stelle (AV quer zur OSM-Achse, aus OSM geschätzt)'
    const stufen = masskette(teile, randB, randA, { b: ohneSeite('links') ? null : sr.b, a: ohneSeite('rechts') ? null : sr.a }, jeTeil,
      verf, { ...(genau ? {} : { restMin: REST_RUNDUNG_M }), fbTitel: fbTitel(vSeg, herkunft, ort) })
      .filter(x => mitE0 || x.ebene !== 0)
    const fbTeile = teile.filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite) && t.breite > 0)
    // V1 (14.11.2026, Entscheid des Nutzers): im Änderungsplan eine zweite, gelb-olive Elementkette an den Linien von heute, nur für die
    // geänderten Elemente (Breite geändert oder entfernt), ohne Klammern; sie liegt auf der anderen Seite der Profillinie als die
    // Ketten 1 und 2 (die rote Kette der Planung bleibt auf der Profillinie)
    const heuteTeile = aend && mitE0 && sg?.ausgangHeute ? sg.ausgangHeute : null
    const geaendertHeute = new Set<Teil>(!heuteTeile ? [] : (sg!.aenderungen ?? []).flatMap(a => (a.status === 'breite' && a.alt ? [a.alt]
      : a.status === 'entfernt' && a.index != null && heuteTeile[a.index] ? [heuteTeile[a.index]] : [])))
    const fbHeuteTeile = heuteTeile ? heuteTeile.filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite) && t.breite > 0) : []
    const e0Heute = heuteTeile && geaendertHeute.size ? masskette(heuteTeile, randB, randA).filter(x => x.ebene === 0)
      .map((st, i) => ({ st, t: fbHeuteTeile[i] })).filter(x => !!x.t && geaendertHeute.has(x.t) && x.t.art !== 'Mittelinsel') : []
    // Ketten 1 und 2 zum Segmentanfang (−s); am Anfang der Strecke (kein Platz davor) zur anderen Seite
    const rs = p.s - 2 * versatz >= 0 ? -1 : 1
    // Am Fussgängerstreifen liegt die Kette neben den Balken (Nutzerwunsch 13.11.2026): 3,5 m zur Seite der Ketten 1 und 2 (rs),
    // damit die Balken frei bleiben; Profillinie und «Profil»-Marke bleiben an der Station des FGS
    const sk = p.grund === 'fgs' ? Math.max(0, Math.min(L, p.s + rs * 3.5)) : p.s
    const lv = laengs(p.s), zuKette = vz(lv, rs), weg = vz(lv, -rs)
    const wi0 = textWinkel(PK(sk, randB), PK(sk, randA))
    // Seite A fährt in +s (im Plan nach links), Seite B und «beide» in −s (dirImPlan)
    const pfeil = (r: Richtung | undefined) => pfeilImText(wi0, r === 'A' ? lv : vz(lv, -1))
    // Profillinie auf dem Messquerschnitt, die Marke an ihrem oberen Ende (bei schiefer Achse sonst bis rund 3 m daneben)
    const oben = PK(p.s, Q_MAX - 1), untenP = PK(p.s, -Q_MAX + 1), marke = linieM ? plus(oben, einheit(untenP, oben), 2) : aussen(p.s, Q_MAX - 1, 2)
    let eng = 0
    const e0 = stufen.filter(x => x.ebene === 0)
    const grenzen0 = [...new Set(e0.flatMap(x => [x.q0, x.q1]))]
    return (
      <g key={`profil${p.nr}-${p.s}`} className="plan-profil">
        <line x1={f1(oben[0])} y1={f1(oben[1])} x2={f1(untenP[0])} y2={f1(untenP[1])} stroke="#6b7280" strokeWidth={0.5} strokeDasharray="6 3" />
        <text x={f1(marke[0])} y={f1(marke[1])} fontSize={9} textAnchor="middle" fill="#374151" style={schrift}>Profil {p.nr}</text>
        {/* Ebene 0: Elemente von Rand B nach Rand A; Zahl auf der einen Seite, Kurzzeichen auf der anderen; enge Stufen (Zahl länger
            als die Stufe) abwechselnd weiter aussen */}
        {e0.map((st, i) => {
          const a = PK(sk, st.q0), b = PK(sk, st.q1)
          const knapp = Math.hypot(b[0] - a[0], b[1] - a[1]) < st.text.length * 5 + 4
          const abstand = knapp && eng++ % 2 === 1 ? 14 : 4
          const kurz = kettenKurz(st, fbTeile[i], pfeil)
          const fa = st.farbe ?? massFarbe
          return (
            <g key={`e0-${i}`}>
              {linie('l', a, b, 0.7, fa)}{strich('a', a, a, b, fa)}{strich('b', b, a, b, fa)}
              {massText('z', a, b, st.text, weg, abstand, fa, st.titel ?? (st.alt != null ? `heute ${m2(st.alt)} m, neu ${st.text} m` : undefined))}
              {kurz && massText('k', a, b, kurz, zuKette, 4, fa)}
            </g>
          )
        })}
        {/* V1: Masse von heute der geänderten Elemente, gelb-olive, an den Linien von heute (Kette auf der anderen Seite der Profillinie) */}
        {/* ohne Kurzzeichen: sie stünden auf den Zahlen der roten Kette; die Elemente nennt die rote Kette gleich daneben */}
        {e0Heute.map(({ st }, i) => {
          const sH = Math.max(0, Math.min(L, sk - rs * versatz))
          const a = PK(sH, st.q0), b = PK(sH, st.q1)
          return (
            <g key={`h0-${i}`} className="plan-mass-heute">
              {linie('hl', plus(PK(sk, st.q0), weg, 2), plus(a, weg, 3), 0.4, WEG_OLIVE)}{linie('hr', plus(PK(sk, st.q1), weg, 2), plus(b, weg, 3), 0.4, WEG_OLIVE)}
              {linie('l', a, b, 0.7, WEG_OLIVE)}{strich('a', a, a, b, WEG_OLIVE)}{strich('b', b, a, b, WEG_OLIVE)}
              {massText('z', a, b, st.text, weg, 4, WEG_OLIVE, `heute ${st.text} m`)}
            </g>
          )
        })}
        {/* Elementgrenzen als kurze Querstriche entlang der Achse */}
        {grenzen0.map((q, i) => { const c = PK(sk, q); return linie(`g${i}`, plus(c, lv, -4), plus(c, lv, 4), 0.6) })}
        {/* Ebenen 1 (Bord–Bord) und 2 (Seitenraum, Gesamt): eigene Kette daneben, Hilfslinien vom Bord bzw. den Elementgrenzen; die
            Texte in Reihen nach aussen, wo sie sich sonst träfen (beschriftungsReihen) */}
        {([1, 2] as const).map(eb => {
          const sE = sk + rs * versatz * eb, xs = stufen.filter(x => x.ebene === eb)
          if (!xs.length) return null
          const grenzen = [...new Set(xs.flatMap(x => [x.q0, x.q1]))]
          const texte = xs.map(st => (st.kurz ? `${st.kurz} ${st.text}` : st.text))
          const reihen = beschriftungsReihen(xs.map((st, i) => ({ mitte: ((st.q0 + st.q1) / 2) * k, breite: textBreitePx(texte[i]) })))
          return (
            <g key={`e${eb}`}>
              {grenzen.map((q, i) => linie(`h${i}`, plus(PK(sk, q), zuKette, 2), plus(PK(sE, q), zuKette, 3), 0.4, '#6b7280'))}
              {xs.map((st, i) => {
                const a = PK(sE, st.q0), b = PK(sE, st.q1)
                return (
                  <g key={i}>
                    {linie('l', a, b, 0.7, massFarbe, `plan-mass plan-mass-${st.art ?? 'stufe'}`)}{strich('a', a, a, b)}{strich('b', b, a, b)}
                    {massText('z', a, b, texte[i], zuKette, 4 + reihen[i] * 10, massFarbe, st.titel)}
                  </g>
                )
              })}
            </g>
          )
        })}
      </g>
    )
  }
  // Längsmass parallel zur Achse ausserhalb des Bands: Masslinie mit Begrenzungsstrichen, Text parallel aussen, Hilfslinien von
  // den Enden bis vor den Rand (Parkierung: äusserster Rand der Parkfelder der Seite; sonst der Bord)
  const parkRand = (m: Laengsmass, sgn: number): number | null => {
    let best = 0
    // seit 14.11.2026 (Plan AV-Geometrie A4) nur Felder der Seite (am AV-Bord nach der Fahrbahnmitte, parkSeite)
    for (const f of park) for (const r of f.amBord && f.amBord.seite !== (sgn > 0 ? 'A' : 'B') ? [] : f.ringe) for (const pt of r) {
      if (pt[0] >= m.s0 - 0.5 && pt[0] <= m.s1 + 0.5 && Math.sign(pt[1]) === sgn) best = Math.max(best, Math.abs(pt[1]))
    }
    return best ? sgn * best : null
  }
  const laengsMass = (m: Laengsmass, j: number) => {
    const sgn = m.q > 0 ? 1 : -1, mid = (m.s0 + m.s1) / 2
    const a = P(m.s0, m.q), b = P(m.s1, m.q)
    const pr = m.grund === 'parkierung' ? parkRand(m, sgn) : null
    const fa = m.weg ? WEG_OLIVE : massFarbe   // wegfallende Parkfelder (Änderungsplan) gelb-olive
    const hilfs = (key: string, s: number) => {
      // Abstand FGS–Knoten (seit 14.11.2026, Plan A5): Hilfslinie ab dem Bord des Bordmodells (Führungslinie, über die Einmündung gerade)
      const qr = pr ?? (m.grund === 'fgs-abstand' ? randAmBord(s, sgn > 0 ? 'rechts' : 'links') : rand(s, sgn > 0 ? 'rechts' : 'links'))
      if (Math.abs(m.q) - Math.abs(qr) < 0.3) return null
      return linie(key, aussen(s, qr, sgn * 2), aussen(s, m.q, sgn * 3), 0.4, '#6b7280')
    }
    return (
      <g key={`lm${j}`} className="plan-laengsmass">
        <polyline points={laengsLinie(m.s0, m.s1, m.q)} fill="none" stroke={fa} strokeWidth={0.7} />
        {strich('a', a, a, P(Math.min(L, m.s0 + 0.5), m.q), fa)}{strich('b', b, P(Math.max(0, m.s1 - 0.5), m.q), b, fa)}
        {hilfs('h0', m.s0)}{hilfs('h1', m.s1)}
        {massText('t', P(Math.max(0, mid - 0.5), m.q), P(Math.min(L, mid + 0.5), m.q), m.text, vz(quer(mid), sgn), 3, fa)}
      </g>
    )
  }
  return (
    <svg width={breite} height={hoehe} viewBox={`0 0 ${breite} ${hoehe}`} role="img" aria-label={`${PLAN_NAME[modus]} des Abschnitts von oben`} style={{ display: 'block', fontFamily: 'system-ui, sans-serif' }}>
      <defs>
        {/* Fussgängerstreifen (FGS): gelbe Balken 0,5 m breit im Abstand 0,5 m quer über die Fahrbahn (SSV; seit 13.11.2026 gelb
            statt schwarz-weiss, «Zebra» gibt es in der Schweiz nicht) */}
        <pattern id={`${id}-fgs`} width={8} height={Math.max(2, 0.5 * k * 2)} patternUnits="userSpaceOnUse">
          <rect x={0} y={0} width={8} height={Math.max(1, 0.5 * k)} fill={FGS_GELB} opacity={0.95} />
        </pattern>
        {/* FGS auf einer Seitenstrasse: dort geht man längs der Hauptstrasse, die Balken liegen quer dazu (Wiederholung in x) */}
        <pattern id={`${id}-fgsq`} width={Math.max(2, 0.5 * k * 2)} height={8} patternUnits="userSpaceOnUse">
          <rect x={0} y={0} width={Math.max(1, 0.5 * k)} height={8} fill={FGS_GELB} opacity={0.95} />
        </pattern>
        {/* Fehlmass einer Planung von Hand (seit 14.11.2026, K8): rot schraffiert, 45° */}
        <pattern id={`${id}-fehlmass`} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect x={0} y={0} width={1.6} height={5} fill={FEHLMASS_ROT} />
        </pattern>
        {/* Blattschnitt nur in der Länge; in der Höhe der ganze Plan (seit 12.11.2026: vorher ab OBEN − 40, das schnitt die
            Segmentkopfzeilen bei y 14 und 27 ab). Lagetreu kein Blattschnitt (seit 13.11.2026), nur das Luftbild aufs Band. */}
        {!lage && <clipPath id={`${id}-band`}><rect x={LINKS} y={0} width={(bis - von) * k} height={hoehe} /></clipPath>}
        {lage && <clipPath id={`${id}-bild`}><path d={bandUmriss} /></clipPath>}
        {/* Band für den Bord (seit 13.11.2026 abends): |q| ≤ Q_MAX, 0 ≤ s ≤ Länge */}
        {bordPfad && <clipPath id={`${id}-bord`}>{lage ? <path d={bandUmriss} /> : (() => {
          const [xa, ya] = P(L, Q_MAX), [xb, yb] = P(0, -Q_MAX)
          return <rect x={Math.min(xa, xb)} y={Math.min(ya, yb)} width={Math.abs(xb - xa)} height={Math.abs(yb - ya)} />
        })()}</clipPath>}
      </defs>
      <g clipPath={lage ? undefined : `url(#${id}-band)`}>
        {/* Luftbild: abgewickelt mit s nach rechts und q nach unten (bestandLuftbild.ts), darum um die Bildmitte um 180° gedreht
            (seit 12.11.2026, Station 0 rechts, Seite A oben); lagetreu schon in Planmetern, aufs Band geschnitten */}
        {mitBild && !lage && (() => {
          const [xl, yo] = P(L, Q_MAX), [xr, yu] = P(0, -Q_MAX)
          return <image href={bild!.url} x={xl} y={yo} width={L * k} height={2 * Q_MAX * k} preserveAspectRatio="none"
                        transform={`rotate(180 ${(xl + xr) / 2} ${(yo + yu) / 2})`} />
        })()}
        {mitBild && lage && <image href={bild!.url} x={rLinks} y={rOben} width={abb.breite * k} height={abb.hoehe * k} preserveAspectRatio="none" clipPath={`url(#${id}-bild)`} />}
        {/* Lagetreu liegen die AV-Flächen in ihrer echten Ausdehnung (Seitenstrassen, Plätze bis weit neben das Band): wie das Luftbild
            auf das Band |q| ≤ Q_MAX beschneiden (seit 13.11.2026, PDF des Nutzers: Umrisse liefen bis an den Blattrand) */}
        <g clipPath={lage ? `url(#${id}-bild)` : undefined}>
        {['Gebaeude', 'Strasse_Weg', 'Trottoir', 'Verkehrsinsel'].map(art => flaechen.filter(f => f.art === art).map((f, i) => (
          <path key={`${art}${i}`} d={flaechePfad(f)} fill={mitBild ? 'none' : farbe(art)} fillOpacity={deck(art) * (aend ? 0.5 : 1)}
                stroke={mitBild ? (art === 'Verkehrsinsel' ? '#15803d' : art === 'Trottoir' ? '#a16207' : art === 'Gebaeude' ? '#3f3f46' : '#111827') : art === 'Gebaeude' ? '#3f3f46' : 'none'}
                strokeWidth={mitBild ? 1 : 0.5} fillRule="evenodd" />
        )))}
        {/* Parkfelder; im Änderungsplan die wegfallenden als dünner gelb-oliver Umriss ohne Füllung (seit 13.11.2026, Prüfung
            Änderungsplan; vorher schraffiert). Seit 14.11.2026 (Plan AV-Geometrie A4) mit Tooltip zur Lage am AV-Bord: Seite, in der
            Fahrbahn bzw. auf Trottoirniveau, erfasste Feldtiefe und angesetzte Breite nach der Parkregel (parkAmBord.parkAmBordText) */}
        {park.map((f, i) => {
          const titel = f.amBord ? <title>{`${parkWeg.has(f) ? 'Aufgehoben: ' : ''}${parkAmBordText(f.amBord, PARK_ART_TEXT[f.art] ?? 'Parkfeld')}`}</title> : null
          return parkWeg.has(f)
            ? <path key={`p${i}`} className="plan-park-weg" d={flaechePfad(f)} fill="none" stroke={WEG_OLIVE} strokeWidth={0.8} fillRule="evenodd">{titel}</path>
            : <path key={`p${i}`} d={flaechePfad(f)} fill={farbe(f.art)} fillOpacity={mitBild ? 0.3 : 0.45} stroke={farbe(f.art)} strokeWidth={0.8} fillRule="evenodd">{titel}</path>
        })}
        </g>
        {/* Bord (seit 13.11.2026 abends) entlang der AV-Kante: Umriss der Strassenflächen (bestand.bordLinien, ohne Stossstellen),
            schwarz 1,2 px, auf das Band |q| ≤ Q_MAX und 0 ≤ s ≤ Länge geschnitten. Ohne Strassenflächen wie bisher die abgetasteten
            Ränder durchgezogen. */}
        {bordPfad
          ? <g clipPath={`url(#${id}-bord)`}><path className="plan-bord" d={bordPfad} fill="none" stroke="#111827" strokeWidth={1.2} strokeLinejoin="round" strokeLinecap="round" /></g>
          : null}
        {/* Fahrbahnränder aus der Abtastung: an Einmündungen (geglättet, kein Bord) gestrichelt, als ginge der Bord durch (seit
            12.11.2026); durchgezogen nur noch ohne Strassenflächen der AV */}
        {(['links', 'rechts'] as const).map(seite => {
          // Seit 13.11.2026 (Plan AV-Geometrie A3) mit Bordmodell: die bestätigten Einmündungen (Bordrichtung ändert sich, OSM-Abzweigung in der
          // Nähe) und seit 14.11.2026 (Nachtrag B, BK3) die Öffnungen in der Bordflucht (Fussweg, Zufahrt ohne OSM-Weg), gestrichelt vom
          // Anschlusspunkt davor bis zu dem danach (die gerade Führungslinie); eine Lücke «Rand unbekannt» bleibt offen. Ohne Bordmodell bzw. ohne Rand der Seite wie bisher die geglätteten Ränder.
          // Seit 14.11.2026 (Plan A5) entlang der Linie der Verbindung (Verbindung.linie): an einem Abschnittsende verlängert das Bordmodell die
          // Führung entlang der Achskrümmung, die gerade Linie von «von» nach «bis» schnitte dort die Kurve
          const ps: PlanSeite = seite === 'links' ? 'B' : 'A'
          if (pb && bordPfad && pb.hatRand[ps]) return pb.modell.fuehrung[bordSeite(ps)].verbindungen.filter(v => v.art !== 'bucht').map((v, i) => {
            const pts = (v.linie && v.linie.length >= 2 ? v.linie : [v.von, v.bis]).map(PLv)
            return <polyline key={`${seite}e${i}`} className="plan-bord-einmuendung" points={pts.map(p => `${f1(p[0])},${f1(p[1])}`).join(' ')} fill="none"
                             stroke="#111827" strokeWidth={0.8} strokeDasharray="4 3" strokeLinecap="butt" />
          })
          const r = raender.filter(x => x[seite] != null)
          return r.slice(1).map((b, i) => {
            const a = r[i], luecke = !!(a.einmuendung?.[seite] || b.einmuendung?.[seite])
            if (!luecke && bordPfad) return null
            const [x1, y1] = P(a.s, a[seite]!), [x2, y2] = P(b.s, b[seite]!)
            return <line key={`${seite}${i}`} className={luecke ? 'plan-bord-einmuendung' : undefined} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#111827"
                         strokeWidth={luecke ? 0.8 : 1.2} strokeDasharray={luecke ? '4 3' : undefined} strokeLinecap={luecke ? 'butt' : 'round'} />
          })
        })}
        {/* Die OSM-Achse (gestrichelt entlang der Strecke) entfällt seit 13.11.2026 abends: im Plan sah sie wie eine Mittellinie aus,
            die es nicht gibt (Nutzerbefund Jungfraustrasse, Einbahn); das Dossier zeichnet keine Achse */}
        {/* Querschnitt von heute als Bänder je SEGMENT (seit 12.11.2026; vorher ein Querschnitt für den ganzen Abschnitt): von Rand B
            nach Rand A je Element seine Breite aus dem Querschnitt dieses Segments (App.planDatenVon), Fahrspuren mit der Bodenmarkierung
            (geradeaus, abbiegen, kombiniert; seit 12.11.2026 Seite A ← in Streckenrichtung nach links, B →), Velostreifen und Parkierung farbig. Die Mittelinsel nur
            als gestrichelter Bereich: die Inseln selbst zeichnet die AV (grün gefüllt) dort, wo sie wirklich liegen. Die Bänder folgen dem
            Rand der Seite B je Station; Pfeile nicht unter einem Fussgängerstreifen. Lagetreu (seit 13.11.2026) dieselben Stationen,
            nur die Punkte transformiert; die Pfeile um die Richtung der Achse gedreht. Seit 13.11.2026 (Plan AV-Geometrie A2) mit der Lage
            der AV-Flächen an der Führungslinie jeder Seite (planBord, randLagen): Randelemente als Parallelen, Spurgruppe dazwischen,
            Lücken bei «Rand unbekannt». */}
        {segmente.map(sg => {
          const teile = sg.ausgang ?? ausgang
          if (!teile) return null
          const fb = teile.filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite))
          // Seite je Element aus der Reihenfolge im Querschnitt (seit 13.11.2026 abends; Nutzerbefund Jungfraustrasse: an einer
          // Einmündung wird die AV-Fahrbahn 20 m breit, ihre Mitte wanderte und der Velostreifen A galt als Seite B, das
          // Piktogramm zeigte gegen die Fahrtrichtung); auf einer Einbahn fährt alles in Richtung A
          const linksFb = linksDerMitte(fb)
          if (!fb.length) return null
          const a0 = Math.max(von, sg.s0, 0), a1 = Math.min(bis, sg.s1, L)
          if (a1 - a0 < 0.5) return null
          // Inseln des Segments (seit 14.11.2026, Plan Ablauf Bestand/Planung K1): eine Schutzinsel ist nicht Teil des Querschnitts;
          // über ihr (Schwerpunkt ± halbe Länge ± 1 m) ist die Mittellinie unterbrochen und stehen keine Pfeile, die AV-Insel bleibt
          // als Fläche sichtbar
          const inselLuecken = (sg.av?.inseln ?? []).map(x => { const st = ab.station(x.c).s; return [st - x.laenge / 2 - 1, st + x.laenge / 2 + 1] as [number, number] })
            .filter(([u, v]) => v > a0 && u < a1)
          const inLuecke = (s: number) => inselLuecken.some(([u, v]) => s > u + 1e-9 && s < v - 1e-9)
          // Stationen des Segments mit beiden Borden; je Station die Lage der Elemente zwischen den Borden (lagenZwischen, seit 13.11.2026
          // abends: an beiden Borden verankert statt ab Rand B mit festen Breiten)
          const fbHeute = aend ? (sg.ausgangHeute ?? []).filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite)) : []
          const fbSumme = fb.reduce((m, t) => m + t.breite, 0)
          // Planung von Hand (seit 14.11.2026, K8, Entscheide 17 und 20): dieses Segment mit den Planbreiten (lagenExakt), Rest bzw. Fehlmass
          // zwischen der Spurgruppe und dem Stapel an Rand A; alle übrigen Segmente und der Bestand anteilig (lagenZwischen)
          const exakt = !!d.planung && !!sg.planVonHand
          // Seiten an der Führungslinie (seit 13.11.2026, Plan AV-Geometrie A2): Kanten senkrecht zum Bord; eine Kante in einer Lücke
          // ist null, das Element fehlt dort (Linien und Flächen unterbrochen)
          const bm = bmSeiten(a0, a1), mitBm = bm.A || bm.B
          const lagenVon = (rb: RandLage, ra: RandLage): { lg: (Lage | null)[]; rest: LagenExakt['rest'] | null } => {
            const x = lagenAnRaendern(fb, rb, ra, exakt)
            return { lg: x.lagen, rest: x.rest }
          }
          // Grenze zwischen i und i + 1 (grenzeZwischen bzw. grenzeExakt), null in einer Lücke
          const grenze = (lagen: (Lage | null)[], i: number): number | null => (exakt ? lagen[i + 1]?.q0 ?? null : grenzeOffen(lagen[i], lagen[i + 1]))
          // Stationen: ohne Bordmodell die der Ränder (1 m, randBei sucht die nächste; je Station gerufen wäre das quadratisch); mit
          // Bordmodell jeder Meter und dazu Ecken und Enden der Parallelen (Trottoirnase, Lücke), damit sie nicht abgeschnitten werden
          const ssBm = (): number[] => {
            const ab0 = stapelAbstaende(fb, exakt), abH = aend ? stapelAbstaende(fbHeute, false) : { A: [], B: [] }
            const linien = (['A', 'B'] as const).filter(x => bm[x]).flatMap(x => [...new Set([...ab0[x], ...abH[x]])].map(abstand => ({ seite: x, abstand })))
            const ss = [a0, ...Array.from({ length: Math.max(0, Math.ceil(a1 - 1e-9) - Math.floor(a0) - 1) }, (_, j) => Math.floor(a0) + 1 + j), a1,
              ...pb!.stationen(linien, a0, a1), ...parkFeldEnden(parkImFb).filter(x => x > a0 && x < a1)].sort((x, y) => x - y)
            return ss.filter((s, j) => j === 0 || s - ss[j - 1] > 0.005)
          }
          const ss = mitBm ? ssBm() : [a0, ...raender.filter(r => (r.links != null || r.rechts != null) && r.s > a0 && r.s < a1).map(r => r.s), a1]
          // Parkierung ab der äusseren Feldkante (seit 14.11.2026, Plan AV-Geometrie A4): mitParkKante je Querschnitt (Plan bzw. heute)
          const stationen = ss.map(s => {
            const r = randLagen(s, fbSumme, bm)   // ohne Bordmodell Normalbord (randNormal): über eine Einmündung gerade durch
            const [rb, ra] = mitParkKante(r, s, fb, bm, false)
            const rH = aend ? mitParkKante(r, s, fbHeute, bm, true) : null
            return { s, ...lagenVon(rb, ra), lgH: rH ? lagenAnRaendern(fbHeute, rH[0], rH[1], false).lagen : [] }
          })
          type Station = (typeof stationen)[number]
          const lagenBei = (s: number) => { const [rb, ra] = mitParkKante(randLagen(s, fbSumme, bm), s, fb, bm, false); return lagenVon(rb, ra).lg }
          const pkt = (r: Station, q: number) => { const [x, y] = P(r.s, q); return `${f1(x)},${f1(y)}` }
          const polygonVon = (q0: (r: Station) => number | null, q1: (r: Station) => number | null): string[] => laeufeVon(stationen, r => [q0(r), q1(r)])
            .map(x => x.map(y => pkt(y.x, y.q[0])).join(' ') + ' ' + [...x].reverse().map(y => pkt(y.x, y.q[1])).join(' '))
          const polygon = (i: number) => polygonVon(r => r.lg[i]?.q0 ?? null, r => r.lg[i]?.q1 ?? null)
          const polygonHeute = (j: number) => polygonVon(r => r.lgH[j]?.q0 ?? null, r => r.lgH[j]?.q1 ?? null)
          const pfeilSchritt = Math.max(20, Math.round(50 / k) * 5), l = Math.min(2.5 * k, 22)
          const unterFgs = (s: number) => !!osm?.fgs.some(f => f.art === 'fgs' && Math.abs(f.s - s) < 4 && !aufSeite(f))
          const pfeilStellen = Array.from({ length: Math.floor((a1 - a0) / pfeilSchritt) + 1 }, (_, j) => a0 + pfeilSchritt / 2 + j * pfeilSchritt)
            .filter(s => s <= a1 - l / k && s >= a0 + l / k && !unterFgs(s) && !inLuecke(s))
          // Velo-Piktogramme (seit 13.11.2026, D3): dasselbe Raster, um die halbe Schrittweite versetzt (zwischen den Pfeilen)
          const piktoStellen = Array.from({ length: Math.floor((a1 - a0) / pfeilSchritt) }, (_, j) => a0 + (j + 1) * pfeilSchritt)
            .filter(s => s <= a1 - 2 && !unterFgs(s))
          // Linie über die Stationen des Segments in der Lage q(Station) (Linienwerk), je Lauf ohne Lücke ein Stück
          // Mit Bordmodell ohne Rücksprünge an einem Knick der Achse (ohneRuecklauf); ohne Bordmodell wie bisher
          const linieAus = (x: { x: Station; q: number[] }[]) => {
            const pts = x.map(y => P(y.x.s, y.q[0]))
            return (mitBm ? ohneRuecklauf(pts, 3 * k) : pts).map(p => `${f1(p[0])},${f1(p[1])}`).join(' ')
          }
          const linieBei = (q: (r: Station) => number | null): string[] => laeufeVon(stationen, r => [q(r)]).map(linieAus)
          // dieselbe Linie ohne die Inselbereiche (seit 14.11.2026, Mittellinie): Stücke zwischen den Lücken, an deren Rändern mit der
          // Lage dort (lagenBei)
          const linieOhneInseln = (q: (r: Station) => number | null): string[] => {
            if (!inselLuecken.length) return linieBei(q)
            const raenderL = inselLuecken.flatMap(x => x).filter(x => x > a0 && x < a1).map(x => ({ s: x, lg: lagenBei(x), rest: null, lgH: [] as Station['lgH'] }))
            const alle = [...stationen, ...raenderL].sort((x, y) => x.s - y.s)
            return laeufeVon(alle, r => [inLuecke(r.s) ? null : q(r)]).map(linieAus)
          }
          // Lage zum Vergleichen (Linien von heute und der Planung): die Station in der Mitte des Segments (mit Bordmodell die mittlere
          // Station, an der alle Elemente liegen)
          const ganz = stationen.filter(r => r.lg.every(x => x))
          const mitteSt = ganz.length ? ganz[Math.floor(ganz.length / 2)] : stationen[Math.floor(stationen.length / 2)]
          // AV-Parkfelder auf der Seite des Elements im Segment? Dann tragen sie die Parkierung (Rechtecke), sonst der Umriss des Elements.
          // Seit 13.11.2026 (P3) die Seite des Felds aus parkSeite wie in planDatenVon (Felder über die Achse zählen für beide Seiten);
          // im Plan der Planung fehlen aufgehobene Felder, eine neue Parkierung erscheint so als Umriss
          // seit 13.11.2026 (Prüfung Änderungsplan) zählen nur Felder in der Fahrbahn (parkInFahrbahn) und nicht die aufgehobenen
          const avPark = (qm: number) => park.some(f => { const se = parkSeite(f); return (se === null || se === (qm > 0 ? 'A' : 'B')) && !parkWeg.has(f) && parkInFahrbahn(f, raender) && f.ringe.some(r => r.some(pt => pt[0] >= a0 && pt[0] <= a1)) })
          // Änderungsplan: Status je Teil; die entfernten Elemente von heute an ihrer Lage im Querschnitt von heute
          const stJe = statusJeTeil(sg)
          // entfernte Elemente von heute mit Art und Index im Querschnitt von heute (Lage je Station: lgH)
          const entfernt = !aend ? [] : (sg.aenderungen ?? []).filter(a => a.status === 'entfernt').map(a => {
            const t = a.index != null && sg.ausgangHeute ? sg.ausgangHeute[a.index] : a.teil
            const j = fbHeute.indexOf(t)
            return j < 0 ? null : { t, j }
          }).filter((x): x is { t: Teil; j: number } => !!x && x.t.breite > 0)
          const wegStrich = `${f1(3 * k)} ${f1(3 * k)}`
          // Grenzlinien der entfernten Elemente, je Lage nur einmal; ohne die am Bord (den zeichnet der Fahrbahnrand) und ohne die,
          // an deren Lage die Planung selbst eine Markierungslinie hat
          // Grenze k von heute: zwischen den Elementen k − 1 und k (0 = Rand B, fbHeute.length = Rand A; beide zeichnet der Bord)
          const grenzeHeute = (r: Station, k: number): number | null => grenzeOffen(r.lgH[k - 1], r.lgH[k])
          const planLinien = fb.slice(1).map((t, i) => (grenzLinie(fb[i], t) ? grenze(mitteSt.lg, i) : null)).filter((q): q is number => q != null)
          // ohne Parkierung (seit 13.11.2026 abends; Nutzer: olive Linien entlang einer Seite, auf der die Parkplätze bleiben, weil der
          // Querschnitt von heute dort eine Parkierung führt, die AV aber keine Felder hat): das Entfernen zeigen die Felder selbst
          // Seit 13.11.2026 abends je Grenze (Index) statt je Abstand vom Rand B; verglichen mit den Linien der Planung an der Segmentmitte
          // V1 (14.11.2026, Entscheid des Nutzers): auch die Grenzen von heute eines Elements mit geänderter Breite (die bestehende Linie,
          // die wegfällt, gelb-olive gestrichelt; die neue rot), ohne die, deren Lage gleich bleibt (Filter unten, unter 5 cm)
          // Nur Grenzen, an denen heute eine Markierung liegt (grenzLinie); die Grenze Fahrspur–Parkierung trägt keine Linie
          const geaendert = !aend ? [] : (sg.aenderungen ?? []).filter(a => a.status === 'breite' && a.alt).map(a => ({ t: a.alt!, j: fbHeute.indexOf(a.alt!) }))
            .filter(x => x.j >= 0)
          const kanten = (xs: { t: Teil; j: number }[]) => xs.filter(x => x.t.art !== 'Mittelinsel' && x.t.art !== 'Parkierung').flatMap(x => [x.j, x.j + 1])
          const kantenGeaendert = kanten(geaendert).filter(k => k > 0 && k < fbHeute.length && !!grenzLinie(fbHeute[k - 1], fbHeute[k]))
          const wegLinien = [...new Set([...kanten(entfernt), ...kantenGeaendert])]
            .filter(k => k > 0 && k < fbHeute.length && !planLinien.some(p => { const h = grenzeHeute(mitteSt, k); return h != null && Math.abs(p - h) < 0.05 }))
          const rPfeil = (t: Teil, i: number): Richtung | undefined => (t.richtung === 'A' || t.richtung === 'B' ? t.richtung
            : t.art === 'Fahrspur' || t.art === 'Tram' || t.art === 'Umweltspur' ? (sg.einbahn ? 'A' : linksFb[i] ? 'B' : 'A') : undefined)
          return <g key={`band${sg.id}`}>
            {/* Entfernen (Änderungsplan; seit 13.11.2026, Prüfung Änderungsplan, nur Linien): Grenzlinien gelb-olive gestrichelt
                3 m / 3 m, eine entfernte Insel als gestrichelter Umriss */}
            {wegLinien.flatMap((k, j) => linieBei(r => grenzeHeute(r, k)).map((pts, m) => <polyline key={`weg${j}-${m}`} className="plan-weg-linie" points={pts} fill="none" stroke={WEG_OLIVE}
                                              strokeWidth={1.2} strokeDasharray={wegStrich} strokeLinecap="butt" />))}
            {entfernt.filter(x => x.t.art === 'Mittelinsel').flatMap((x, j) => polygonHeute(x.j).map((pts, m) => (
              <polygon key={`wegI${j}-${m}`} className="plan-weg-insel" points={pts} fill="none" stroke={WEG_OLIVE} strokeWidth={1} strokeDasharray={wegStrich} />
            )))}
            {/* Hinterlegung (Schalter «Bänder», nicht im Änderungsplan) und Elemente: Pfeile, Velo-Piktogramme, Umriss der Parkierung ohne AV-Parkfelder */}
            {fb.map((t, i) => {
              const farbe = BAND_FARBE[t.art], spur = SPUR_ARTEN.has(t.art), insel = t.art === 'Mittelinsel'
              const neu = aend && istNeu(stJe.get(t))   // Änderungsplan: neu oder Breite geändert → rot
              const h = Math.min(10, Math.max(4, 0.35 * t.breite * k))
              // Lage des Elements in der Segmentmitte; in einer Lücke die erste Station mit Lage, ohne jede Lage die Seite im Querschnitt
              const lm = lagenBei((a0 + a1) / 2)[i] ?? stationen.find(r => r.lg[i])?.lg[i] ?? null
              const qm = lm ? (lm.q0 + lm.q1) / 2 : linksFb[i] ? -1 : 1
              const hoeheVelo = veloHoehePx(t.breite, k)
              return (
                <g key={i}>
                  {/* Änderungsplan ohne Flächen (seit 13.11.2026, Prüfung Änderungsplan): der Status steht im Linienwerk */}
                  {!aend && baender && farbe && !insel && polygon(i).map((pts, m) => <polygon key={`b${m}`} points={pts} fill={farbe} fillOpacity={0.1} stroke="none" />)}
                  {insel && polygon(i).map((pts, m) => <polygon key={`i${m}`} points={pts} fill="none" stroke={neu ? NEU_ROT : '#15803d'} strokeWidth={neu ? 1 : 0.6} strokeOpacity={neu ? 1 : 0.8} strokeDasharray="6 4" />)}
                  {t.art === 'Parkierung' && !avPark(qm) && polygon(i).map((pts, m) => <polygon key={`p${m}`} points={pts} fill="none" stroke={neu ? NEU_ROT : '#111827'} strokeWidth={0.8} className="plan-park-umriss" />)}
                  {/* Hinweis des Nutzers 16.11.2026: Pfeile auch auf Fahrspuren ohne Richtung (Einbahn, OSM ohne Richtungsspuren, Planung
                      aus dem Vorschlag): Richtung wie beim Velo-Piktogramm aus der Lage; Gemeinsam, Kern und Velostrasse bleiben ohne */}
                  {spur && rPfeil(t, i) && pfeilStellen.map(s => {
                    const lg = lagenBei(s)[i]
                    if (!lg || lg.q1 - lg.q0 < 0.5) return null   // Spur an der Engstelle ohne Platz bzw. in einer Lücke: kein Pfeil
                    const [px, py] = P(s, (lg.q0 + lg.q1) / 2), dr = drehung(s)
                    const d = markierungsPfad(px, py, dirImPlan(rPfeil(t, i)), t.markierung, l, h)
                    return <g key={s} transform={dr ? `rotate(${dr.toFixed(1)} ${f1(px)} ${f1(py)})` : undefined}><path d={d} fill="none" stroke="#fff" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" opacity={0.85} />
                      <path d={d} fill="none" stroke="#111827" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /></g>
                  })}
                  {/* Velo-Piktogramm: Fahrtrichtung aus dem Element, sonst aus der Lage (unter der Fahrbahnmitte Seite B → rechts);
                      seit 13.11.2026 um 90° gedreht (veloDrehung: Hochachse in Fahrtrichtung, Länge quer höchstens 0,8 · Breite);
                      erst ab 4 px Höhe; im Änderungsplan rot, wenn der Velostreifen neu ist */}
                  {t.art === 'Velostreifen' && hoeheVelo >= 4 && piktoStellen.map(s => {
                    const lg = lagenBei(s)[i]
                    if (!lg) return null
                    const q = (lg.q0 + lg.q1) / 2
                    const dir = t.richtung === 'A' || t.richtung === 'B' ? dirImPlan(t.richtung) : sg.einbahn ? dirImPlan('A') : linksFb[i] ? 1 : -1
                    const [px, py] = P(s, q)
                    return <path key={`v${s}`} className="plan-velo" d={veloPiktogramm(px, py, 1, hoeheVelo)} fill="none" stroke={neu ? NEU_ROT : VELO_GELB}
                                 strokeWidth={Math.max(0.8, hoeheVelo / 12)} strokeLinecap="round" strokeLinejoin="round"
                                 transform={`rotate(${veloDrehung(dir, drehung(s)).toFixed(1)} ${f1(px)} ${f1(py)})`} />
                  })}
                </g>
              )
            })}
            {/* Planung von Hand (seit 14.11.2026, K8, Entscheid 17): zwischen der Spurgruppe (Planbreiten) und dem Stapel an Rand A der
                Rest als graue Fläche, das Fehlmass (die Spuren überlappen den Stapel) rot schraffiert, je Station zwischen den Borden. Die
                Beschriftung «Rest 0,50 m» bzw. «Fehlmass 1,00 m» steht in der Segmentmitte (dort auch die Masskette des Profils) und nennt
                denselben Wert wie Kasten, Bericht und Masskette: die verfügbare Fahrbahn der Planung des Segments (verfuegbar) minus die
                Summe der Fahrbahnelemente; ohne verfügbare Fahrbahn den Abstand an dieser Station */}
            {exakt && (() => {
              const rs = stationen.filter(r => r.rest && Math.abs(r.rest.wert) >= 0.005)
              const wSeg = sg.verfuegbar != null && Number.isFinite(sg.verfuegbar) ? Math.round((sg.verfuegbar - fbSumme) * 100) / 100 : null
              const w = wSeg ?? (mitteSt.rest ? mitteSt.rest.wert : 0)
              if (!rs.length && !(Math.abs(w) >= 0.005)) return null
              const mitRest = rs.some(r => r.rest!.wert > 0), mitFehl = rs.some(r => r.rest!.wert < 0)
              const restPoly = polygonVon(r => (!r.rest ? null : r.rest.wert >= 0 ? r.rest.q0 : r.rest.q1), r => r.rest?.q1 ?? null)
              const fehlPoly = polygonVon(r => r.rest?.q0 ?? null, r => (!r.rest ? null : r.rest.wert < 0 ? r.rest.q1 : r.rest.q0))
              const sm = mitteSt.s, q = mitteSt.rest ? (mitteSt.rest.q0 + mitteSt.rest.q1) / 2 : 0
              const [tx, ty] = P(sm, q), wi = textWinkel(P(Math.max(0, sm - 0.5), q), P(Math.min(L, sm + 0.5), q))
              const ort = mitteSt.rest ? mitteSt.rest.wert : NaN
              const titel = `Planung von Hand: jedes Element mit seiner Planbreite; grau Rest, rot schraffiert Fehlmass zwischen den Spuren und dem Rand A`
                + (wSeg != null ? `. Gegenüber der verfügbaren Fahrbahn des Segments (${m2(sg.verfuegbar)} m) ${wSeg >= 0 ? 'Rest' : 'Fehlmass'} ${m2(Math.abs(wSeg))} m` : '')
                + (Number.isFinite(ort) && (wSeg == null || Math.abs(ort - wSeg) >= 0.005) ? `; an dieser Stelle zwischen den Borden ${ort >= 0 ? 'Rest' : 'Fehlmass'} ${m2(Math.abs(ort))} m` : '')
              return (
                <g className="plan-hand-rest">
                  {mitRest && restPoly.map((pts, m) => <polygon key={`r${m}`} className="plan-rest" points={pts} fill={REST_GRAU} fillOpacity={0.35} stroke={REST_GRAU} strokeWidth={0.6} />)}
                  {mitFehl && fehlPoly.map((pts, m) => <polygon key={`f${m}`} className="plan-fehlmass" points={pts} fill={`url(#${id}-fehlmass)`} fillOpacity={0.55} stroke={FEHLMASS_ROT} strokeWidth={0.8} />)}
                  {Math.abs(w) >= 0.005 && sichtbar(sm, 0) && <text className={w > 0 ? 'plan-rest-text' : 'plan-fehlmass-text'} transform={`translate(${f1(tx)} ${f1(ty)}) rotate(${wi.toFixed(1)})`}
                                               fontSize={9} textAnchor="middle" dominantBaseline="middle" fill={w > 0 ? '#374151' : FEHLMASS_ROT} fontWeight={600} style={schrift}>
                    <title>{titel}</title>{`${w > 0 ? 'Rest' : 'Fehlmass'} ${m2(Math.abs(w))} m`}</text>}
                </g>
              )
            })()}
            {/* Linienwerk (seit 13.11.2026, D3): Markierungslinien an den Grenzen der Elemente (grenzLinie), Velostreifen gelb 2 px
                unterbrochen 1 m / 1 m (seit 13.11.2026, Prüfung Änderungsplan), Mittellinie 1,5 m / 1,5 m, Spurtrennlinie 1 m / 2 m,
                Radweg und Trennstreifen dunkel durchgezogen */}
            {fb.slice(1).map((t, i) => {
              const art = grenzLinie(fb[i], t)
              if (!art) return null
              // Änderungsplan: die Linie an einem neuen oder geänderten Element ist neu (rot), die Strichart bleibt
              const rot = aend && (istNeu(stJe.get(fb[i])) || istNeu(stJe.get(t)))
              const stil0 = art === 'velo' || art === 'veloUnterbrochen' ? { stroke: VELO_GELB, w: 2, dash: `${f1(1 * k)} ${f1(1 * k)}` }
                : art === 'radweg' ? { stroke: '#111827', w: 1.6 } : art === 'trenn' ? { stroke: '#111827', w: 1 }
                : art === 'mitte' ? { stroke: '#111827', w: 1.2, dash: `${f1(1.5 * k)} ${f1(1.5 * k)}` } : { stroke: '#111827', w: 1, dash: `${f1(1 * k)} ${f1(2 * k)}` }
              const stil: { stroke: string; w: number; dash?: string } = rot ? { ...stil0, stroke: NEU_ROT } : stil0
              // Mittellinie über einer Insel unterbrochen (seit 14.11.2026)
              const stuecke = art === 'mitte' ? linieOhneInseln(r => grenze(r.lg, i)) : linieBei(r => grenze(r.lg, i))
              return stuecke.map((pts, j) => <polyline key={`gl${i}-${j}`} className={`plan-linie plan-linie-${art}`} points={pts} fill="none" stroke={stil.stroke}
                               strokeWidth={stil.w} strokeDasharray={stil.dash} strokeLinecap="butt" />)
            })}
          </g>
        })}
        {/* Beschriftung der AV-Parkfelder (seit 13.11.2026, D3, wie «blau»/«weiss» im Plandossier): blaue Zone «blau»,
            Parkverbot «Parkverbot», Zweirad «Zweirad»; klein, gedreht entlang der Achse, nur wenn das Feld lang genug ist */}
        {/* aufgehobene Felder im Änderungsplan ohne Beschriftung, nur mit dem Längsmass «− n PP» (seit 13.11.2026) */}
        {park.map((f, i) => {
          const pts = f.ringe[0] ?? []
          if (pts.length < 3 || parkWeg.has(f)) return null
          const ss = pts.map(p => p[0]), qs = pts.map(p => p[1])
          const s = (Math.min(...ss) + Math.max(...ss)) / 2, q = (Math.min(...qs) + Math.max(...qs)) / 2
          const text = f.art === 'park' ? 'blau' : f.art === 'parkverbot' ? 'Parkverbot' : f.art === 'zweirad' ? 'Zweirad' : ''
          const fs = Math.min(9, Math.max(6, 0.6 * k))
          if (!text || !sichtbar(s, 0) || (Math.max(...ss) - Math.min(...ss)) * k < text.length * fs * 0.55 + 2) return null
          const [x, y] = P(s, q), wi = textWinkel(P(Math.max(0, s - 0.5), q), P(Math.min(L, s + 0.5), q))
          return <text key={`pt${i}`} className="plan-park-text" transform={`translate(${f1(x)} ${f1(y)}) rotate(${wi.toFixed(1)})`} fontSize={fs}
                       textAnchor="middle" dominantBaseline="middle" fill="#111827">{text}</text>
        })}
        {/* Segmente: Grenzen, Beschriftung, Masse je Segment */}
        {segmente.map((sg, i) => {
          const mitte = (sg.s0 + sg.s1) / 2
          // Status der Planung je Segment (seit 12.11.2026, Etappe E4): «Konzept» grün, «Abweichung: Grund → Variante» gelb mit
          // gelb hinterlegter Kopfzeile, «von Hand», «offen» mit Hinweis; gekürzt auf die Breite des Segments, ganz im Tooltip
          // Änderungsplan (seit 13.11.2026, P3): statt des Status die Kurzbilanz «− 5 PP A · + Velostreifen A 1,80»
          // Seit 14.11.2026 (K4): eine Planung von Hand trägt ihre Marke («Konzept von Hand», «von Hand») auch im Änderungsplan vor der Kurzbilanz
          const handMarke = sg.planVonHand && sg.status ? `${STATUS[sg.status].text} · ` : ''
          const st = aend && sg.kurzbilanz ? { text: `${handMarke}${sg.kurzbilanz}`, farbe: /keine Änderungen?$/.test(sg.kurzbilanz) ? '#6b7280' : BESTEHEND_SCHWARZ }
            : sg.status ? STATUS[sg.status] : null
          const breitePx = (sg.s1 - sg.s0) * k
          const noteText = sg.note != null && Number.isFinite(sg.note) && sg.status !== 'offen' ? ` · Note ${m1(sg.note)}` : ''
          // der Text der Planung beginnt beim Konzept schon mit «Konzept: …» (segmentplanung.ts): dann nicht doppelt
          const pt = sg.planText?.startsWith(`${st?.text}: `) ? sg.planText.slice(st!.text.length + 2) : sg.planText
          const stVoll = !st ? '' : aend && sg.kurzbilanz ? st.text : `${st.text}${pt ? `: ${pt}` : ''}${noteText}`
          const stMax = Math.max(6, Math.floor((breitePx - 8) / 5.6))
          const stKurz = stVoll.length > stMax ? `${stVoll.slice(0, stMax - 1)}…` : stVoll
          const stY = sg.spuren ? 53 : 40
          // Kopfzeilen über dem Band am Mittelpunkt des Segments (abgewickelt y 14/27/40/53), lagetreu entlang der Normalen
          const k14 = kopf(mitte, 14), k27 = kopf(mitte, 27), k40 = kopf(mitte, 40), kSt = kopf(mitte, stY), k2 = kopf(mitte, 2)
          const g0 = aussen(sg.s0, Q_MAX, 14), g1 = unten(sg.s0, 6)
          const [xm, ym0] = P(mitte, 0)
          // Strassenname entlang der Achse (seit 13.11.2026, D4, wie im Plandossier): einmal je Segment über 40 m, auf dem Viertel
          // zum Segmentanfang hin (die Segmentmitte trägt die Masskette), 1 m hinter dem Bord der Seite A, aufrecht gedreht
          const sName = sg.s0 + (sg.s1 - sg.s0) / 4, qName = rand(sName, 'rechts') + Math.max(1, 9 / k)   // bei 1:500 mindestens 9 px vom Bord (halbe Schrifthöhe + Luft)
          const [nx, ny] = P(sName, qName), nWi = textWinkel(P(Math.max(0, sName - 0.5), qName), P(Math.min(L, sName + 0.5), qName))
          return (
            <g key={sg.id} onMouseEnter={() => onHover?.(sg.id)} onMouseLeave={() => onHover?.(null)}>
              {sg.status === 'abweichung' && !aend && <rect x={k2[0] - breitePx / 2} y={k2[1]} width={Math.max(0, breitePx)} height={stY + 5} fill="#facc15" opacity={0.35} />}
              {i > 0 && <line x1={g0[0]} y1={g0[1]} x2={g1[0]} y2={g1[1]} stroke="#111827" strokeWidth={0.8} strokeDasharray="4 3" />}
              {sichtbar(mitte) && <>
                {st && <text x={kSt[0]} y={kSt[1]} fontSize={10} textAnchor="middle" fill={st.farbe} fontWeight={600} style={schrift}><title>{stVoll}</title>{stKurz}</text>}
                {sg.name && sg.s1 - sg.s0 > 40 && sichtbar(sName, 0) && <text className="plan-strassenname" transform={`translate(${f1(nx)} ${f1(ny)}) rotate(${nWi.toFixed(1)})`}
                  fontSize={11} fontStyle="italic" letterSpacing={1} textAnchor="middle" dominantBaseline="middle" fill="#374151" style={schrift}>{sg.name}</text>}
                <text x={k14[0]} y={k14[1]} fontSize={11} textAnchor="middle" fill="#111827" fontWeight={600}>{sg.nr ? `${sg.nr} · ` : ''}way {sg.wayId}{sg.hand ? ' ✎' : ''}</text>
                <text x={k27[0]} y={k27[1]} fontSize={10} textAnchor="middle" fill="#4b5563">{sg.name} · {Math.round(sg.s1 - sg.s0)} m</text>
                {sg.spuren && <text x={k40[0]} y={k40[1]} fontSize={10} textAnchor="middle" fill="#4b5563">{sg.spuren}</text>}
                {/* Die Masslinie je Segmentmitte (Trottoir B, Fahrbahn, Trottoir A) ist seit 13.11.2026 (D2) die Masskette am Profil
                    der Segmentmitte («Profil 1.2», unten bei der Vermassung) */}
                {/* Inseln an ihrer Lage: «I1 1,95 × 14 m», dieselbe Kennung wie in Tabelle und Karte; ohne Lage (Handwert) am Segment */}
                {sg.av?.inseln?.length ? sg.av.inseln.map((i, j) => {
                  const st = ab.station(i.c), lv = abb.lv(i.c)
                  const [ix, iy] = lage ? [rLinks + lv[0] * k, rOben + lv[1] * k] : P(st.s, st.q)
                  return sichtbar(st.s) ? (
                  <text key={j} x={ix} y={iy - 3} fontSize={10} textAnchor="middle" fill="#065f46" style={schrift}>I{j + 1} {m2(i.breite)} × {i.laenge} m</text>) : null })
                  : sg.av?.insel && <text x={xm - 6} y={ym0 - 3} fontSize={10} textAnchor="end" fill="#065f46" style={schrift}>Insel {m2(sg.av.insel.breite)} × {sg.av.insel.laenge} m</text>}
              </>}
            </g>
          )
        })}
        {/* Fussgängerstreifen (FGS): gelbe Balken quer über die Fahrbahn (markiert), gestrichelter Umriss ohne Markierung in OSM, LSA als roter Punkt. Auf einer Seitenstrasse
            (fgsAufSeitenstrasse, seit 12.11.2026) quer über die Seitenstrasse: die Querungslinie abgewickelt als Band von 4 m,
            ohne Linie ein Balken entlang s von s − L/2 bis s + L/2 (L = Länge des Querungswegs, sonst 6 m) an seiner Lage q.
            Seit 13.11.2026 der Balken als Polygon aus vier Punkten (±2 m um s, Rand B bis Rand A), die Balken lagetreu gedreht. */}
        {/* Seit 13.11.2026 abends nur Fussgängerstreifen (Nutzer: Querungen ohne Markierung aus OSM verwirren als graue Rechtecke und
            müssen auf den Plänen nicht erscheinen); die Karte zeigt sie weiter als Klasse «Querung» */}
        {osm?.fgs.filter(f => sichtbar(f.s) && f.art === 'fgs').map(f => {
          const [rl, rr] = fgsRaender(f)
          const st = aufSeite(f) ? null : fgsStreifen(f)   // Streifen aus dem Baustein: Mitte s und Länge Ende–Ende (auch schräg)
          const sB = st ? st.s : f.s
          const dr = drehung(f.s)
          // Balken immer QUER zur Gehrichtung (Nutzerbefund 13.11.2026 mit Luftbild): auf der Hauptfahrbahn parallel zur Achse
          // (Wiederholung quer, Muster -fgs), auf einer Seitenstrasse quer zur Achse (Muster -fgsq); lagetreu mitgedreht
          const seite = aufSeite(f)
          const balkenId = dr ? `${id}-fgs${seite ? 'q' : ''}-${f.id}` : `${id}-fgs${seite ? 'q' : ''}`
          const balkenDef = dr ? <defs><pattern id={balkenId} width={seite ? Math.max(2, 0.5 * k * 2) : 8} height={seite ? 8 : Math.max(2, 0.5 * k * 2)} patternUnits="userSpaceOnUse" patternTransform={`rotate(${dr.toFixed(1)})`}>
            <rect x={0} y={0} width={seite ? Math.max(1, 0.5 * k) : 8} height={seite ? 8 : Math.max(1, 0.5 * k)} fill={FGS_GELB} opacity={0.95} /></pattern></defs> : null
          const [fx, fy] = P(f.s, f.q)
          const unterText = unten(f.s, 28)
          // Klick öffnet den Bearbeiter (seit 14.11.2026, Plan AV-Geometrie A5; nur mit onFgs, also nicht im Bericht): die gezeichneten Teile
          // in LV95, je von Seite B nach Seite A gerichtet und so geordnet; ohne Streifen ein Teil quer über die Ränder an der Station
          const klickVon = (x: FgsStreifen | null): FgsKlick => {
            const teile = x ? x.teile.map(t => (t.sq[0][1] <= t.sq[1][1] ? { p0: t.lv[0], p1: t.lv[1] } : { p0: t.lv[1], p1: t.lv[0] }))
              : [{ p0: ab.punkt(sB, Math.min(rl, rr)), p1: ab.punkt(sB, Math.max(rl, rr)) }]
            return { id: fgsSchluessel(f), titel: `FGS ${f.id}`, teile, breite: x?.breite ?? STREIFEN_BREITE_STANDARD_M, vonHand: !!x?.vonHand }
          }
          const klick = onFgs ? { onClick: () => onFgs(klickVon(seite ? fgsStreifen(f, true) : st)), style: { cursor: 'pointer' } } : {}
          const klickTitel = onFgs ? <title>{`FGS ${f.id}: Klick öffnet die Bearbeitung (Enden auf der Karte ziehen, am AV-Bord gefangen)`}</title> : null
          if (aufSeite(f)) {
            const halbL = (f.laenge ?? 6) / 2
            const linieOsm: SQ[] = f.linieSQ && f.linieSQ.length >= 2 ? f.linieSQ : [[f.s - halbL, f.q], [f.s + halbL, f.q]]
            // seit 13.11.2026 abends nur zwischen den Randsteinen (randsteineAnLinie entlang der Querungslinie, ab der Lage des FGS)
            // seit 13.11.2026 abends zuerst der Streifen aus dem Kartenbaustein (fgsStreifen, gequerter Weg quer zur Abschnittsachse)
            const stS = fgsStreifen(f, true)
            const rsS = stS ? null : strasse.length ? randsteineAnLinie(linieOsm, strasse, [f.s, f.q], inselFlaechen) : null
            const linie: SQ[] = stS ? stS.sq : rsS && Math.hypot(rsS[1][0] - rsS[0][0], rsS[1][1] - rsS[0][1]) >= 2 ? linieZwischen(linieOsm, rsS[0], rsS[1]) : linieOsm
            const laengeS = stS ? stS.laenge : linie === linieOsm ? f.laenge : linie.reduce((m, p, j) => (j ? m + Math.hypot(p[0] - linie[j - 1][0], p[1] - linie[j - 1][1]) : 0), 0)
            const d = pfad([linienBand(linie, (stS?.breite ?? STREIFEN_BREITE_STANDARD_M) / 2)])
            const ys = linie.map(p => P(p[0], p[1])[1])
            const oben = f.q > 0, yt = oben ? Math.min(...ys) - 2 * k - 4 : Math.max(...ys) + 2 * k + 11
            return (
              <g key={`fgs${f.id}`} {...klick}>
                {klickTitel}
                {balkenDef}
                <path d={d} fill="#fff" fillOpacity={f.markiert ? 0.9 : 0.5} stroke={f.markiert ? '#111827' : '#6b7280'} strokeWidth={f.markiert ? 1.2 : 0.9} strokeDasharray={f.markiert ? undefined : '2 2'} />
                {f.markiert && <path d={d} fill={`url(#${balkenId})`} />}
                {f.signal && <circle cx={fx + 2 * k + 6} cy={fy} r={4} fill="#b91c1c" stroke="#fff" strokeWidth={1} />}
                <text x={fx} y={yt} fontSize={10} textAnchor="middle" fill={f.art === 'fgs' ? '#111827' : '#6b7280'} fontWeight={f.art === 'fgs' ? 600 : 400} style={schrift}>{KURZ[f.art]}</text>
                <text x={unterText[0]} y={unterText[1]} fontSize={10} textAnchor="middle" fill="#111827">{KURZ[f.art]} {f.id} · Seitenstrasse{laengeS != null ? ` · ${m1(laengeS)} m` : ''}{f.signal ? ' · LSA' : ''}{f.insel ? ' · Insel' : ''}{stS?.vonHand ? ` · ${LAGE_VON_HAND}` : ''}</text>
              </g>
            )
          }
          // Balken: abgewickelt das bisherige Rechteck (Breite w, mindestens 2 px), als Polygon aus vier Punkten. Seit 14.11.2026 je
          // Teilstreifen ein Balken (FGS über eine Insel: zwei Balken wie im fgsCheck, Nutzerbefund Laubeggstrasse FGS 275422258).
          // Seit 14.11.2026 (Plan A5) von Ende zu Ende des Teils: die Kanten entlang der Fahrbahn liegen an den Stationen der beiden Enden,
          // ein schräg erfasster Streifen bleibt so ein Parallelogramm; Breite entlang der Fahrbahn von Hand bzw. 4 m
          const w = Math.max(2, (st?.breite ?? STREIFEN_BREITE_STANDARD_M) * k), hw = w / 2 / k
          const balken = st ? st.teile.map(t => { const [u, o] = t.sq[0][1] <= t.sq[1][1] ? [t.sq[0], t.sq[1]] : [t.sq[1], t.sq[0]]; return { so: o[0], qo: o[1], su: u[0], qu: u[1] } })
            : [{ so: sB, qo: Math.max(rl, rr), su: sB, qu: Math.min(rl, rr) }]   // oben Seite A
          const ecken = balken.map(b => {
            const e: [number, number][] = [P(b.so + hw, b.qo), P(b.so - hw, b.qo), P(b.su - hw, b.qu), P(b.su + hw, b.qu)]
            return !lage && e[2][1] - e[1][1] < 2 ? [e[0], e[1], [e[1][0], e[1][1] + 2], [e[0][0], e[0][1] + 2]] as [number, number][] : e
          })
          const qo = Math.max(...balken.map(b => b.qo))
          const o5 = aussen(f.s, qo, 5), o12 = aussen(f.s, qo, 12)
          const laengeText = st ? st.teile.map(t => m1(t.laenge)).join(' + ') : m1(rr - rl)
          return (
            <g key={`fgs${f.id}`} className="plan-fgs" {...klick}>
              {klickTitel}
              {balkenDef}
              {ecken.map((e, j) => (
                <g key={j}>
                  <polygon className="plan-fgs-balken" points={poly(e)} fill="#fff" fillOpacity={f.markiert ? 0.9 : 0.5} stroke={f.markiert ? '#111827' : '#6b7280'} strokeWidth={f.markiert ? 1.2 : 0.9} strokeDasharray={f.markiert ? undefined : '2 2'} />
                  {f.markiert && <polygon points={poly(e)} fill={`url(#${balkenId})`} />}
                </g>
              ))}
              {f.signal && <circle cx={o5[0]} cy={o5[1]} r={4} fill="#b91c1c" stroke="#fff" strokeWidth={1} />}
              <text x={o12[0]} y={o12[1]} fontSize={10} textAnchor="middle" fill={f.art === 'fgs' ? '#111827' : '#6b7280'} fontWeight={f.art === 'fgs' ? 600 : 400} style={schrift}>{KURZ[f.art]}</text>
              <text x={unterText[0]} y={unterText[1]} fontSize={10} textAnchor="middle" fill="#111827">{KURZ[f.art]} {f.id} · {laengeText} m{f.signal ? ' · LSA' : ''}{f.insel || balken.length > 1 ? ' · Insel' : ''}{st?.vonHand ? ` · ${LAGE_VON_HAND}` : ''}</text>
            </g>
          )
        })}
        {/* Knoten: Kreis und je Arm der Name der Seitenstrasse am Ende des Arms (14 m vom Knoten), gedreht entlang des Arms wie
            der Strassenname an der Achse. Seit 13.11.2026 abends ohne graue Linie und gestrichelte Achslinie des Arms (Nutzerbefund
            Jungfraustrasse: graue Rechtecke an den Einmündungen; die Seitenstrasse zeigt die AV-Strassenfläche schon). */}
        {osm?.knoten.filter(n => sichtbar(n.s)).map(n => {
          const [nx, ny] = P(n.s, n.q), u = unten(n.s, 40)
          return (
            <g key={`kn${n.id}`}>
              {n.arme.map((a, i) => {
                const laenge = 14, [x2, y2] = P(n.s + a.richtung[0] * laenge, n.q + a.richtung[1] * laenge)
                const wi = textWinkel([nx, ny], [x2, y2])
                return (
                  <text key={i} className="plan-arm-name" transform={`translate(${f1(x2)} ${f1(y2)}) rotate(${wi.toFixed(1)})`} fontSize={10} fontStyle="italic"
                        textAnchor="middle" dominantBaseline="middle" fill="#374151" style={schrift}>{a.name || a.hw}{a.einbahn ? ' (Einbahn)' : ''}</text>
                )
              })}
              <circle cx={nx} cy={ny} r={5} fill="#fff" stroke="#111827" strokeWidth={1.2} />
              <text x={u[0]} y={u[1]} fontSize={10} textAnchor="middle" fill="#111827">Knoten {n.id} · {n.armeTotal} Arme{n.lsa ? ' · LSA' : ''}</text>
            </g>
          )
        })}
        {osm?.lsa.filter(l => sichtbar(l.s)).map(l => { const [x, y] = P(l.s, l.q); return <circle key={`lsa${l.id}`} cx={x} cy={y} r={3.5} fill="#b91c1c" stroke="#fff" strokeWidth={1} /> })}
        {/* Haltestellen als Haltekante auf dem Bord ihrer Seite, mit dem Typ aus «Bewerten» (seit 13.11.2026 als Polygon) */}
        {/* Seit 13.11.2026 abends Seite und Typ aus dem Segment an der Station (haltestelleImPlan) und, bei bekannter Seite, die
            Zickzacklinie SSV 6.21 gelb auf dem Normalbord (in allen drei Plänen gelb: Markierung, nicht geändert); seit A2 (Bordmodell)
            beide entlang des gemessenen Rands über die ganze Feldlänge */}
        {osm?.haltestellen.filter(h => sichtbar(h.s)).map(h => {
          const hp = haltestelleImPlan(h, segmentAn(h.s), hsTyp)
          const seite = hp.seite
          // Feld (seit 13.11.2026 abends): mit BAV-Kante hinter der Kante gegen die Fahrtrichtung, die Haltekante über die ganze
          // Feldlänge; ohne Seite die Haltekante 12 m um den OSM-Punkt, ohne Zickzacklinie
          const sm = seite ? (hp.s0 + hp.s1) / 2 : h.s
          const [ka, kb] = seite ? [hp.s0, hp.s1] : [h.s - 6, h.s + 6]
          // Seit 13.11.2026 (Plan AV-Geometrie A2): mit gemessenem Rand der Seite (Bordmodell, planBord.bordKante) Haltekante und
          // Zickzacklinie entlang dieses Rands über die ganze Feldlänge, an einer bestätigten Bucht also in der Bucht (die Führungslinie der
          // Markierungen läuft dort gerade vorbei); nie an der konstruierten Führungslinie. Ohne Rand an der Feldmitte wie bisher: ein
          // Bordwert an der Feldmitte (Haltekante auf dem Rand, Zickzack auf dem Normalbord)
          const ps: PlanSeite | null = seite === 'a' ? 'A' : seite === 'b' ? 'B' : null
          const amRand = ps && pb?.hatRand[ps] && pb.bordKante(ps, sm, 0) != null ? ps : null
          const bordQ = (s: number, abstand: number) => pb!.bordKante(amRand!, s, abstand)
          const qz = amRand ? bordQ(sm, 0)! : seite == null ? 0 : seite === 'b' ? rand(sm, 'links') : rand(sm, 'rechts')
          const [hx, hy] = P(sm, qz)
          const oben = seite ? seite === 'a' : h.q > 0
          let kanten: string[], zzPfad: string | null = null
          if (amRand) {
            // Haltekante 0,80 m breit mittig auf dem Rand, alle 0,5 m und an seinen Ecken; in einer Lücke des Rands unterbrochen
            const ss = [ka, ...Array.from({ length: Math.max(0, Math.ceil((kb - ka) / 0.5) - 1) }, (_, j) => ka + (j + 1) * 0.5), kb,
              ...pb!.stationen([0.4, -0.4].map(abstand => ({ seite: amRand, abstand, rand: true })), ka, kb)].sort((x, y) => x - y)
              .filter((s, j, xs) => j === 0 || s - xs[j - 1] > 0.005)
            kanten = laeufeVon(ss, s => [bordQ(s, -0.4), bordQ(s, 0.4)])
              .map(l => poly([...l.map(y => P(y.x, y.q[0])), ...[...l].reverse().map(y => P(y.x, y.q[1]))]))
            // Zickzack: am Bord der gemessene Rand, an der Amplitude die Linie 1,0 m senkrecht davon zur Fahrbahn hin
            let neu = true
            zzPfad = zickzackMuster(sm, hp.laenge).map(([s, amp]) => {
              const q = bordQ(s, amp ? 1 : 0)
              if (q == null) { neu = true; return '' }
              const [x, y] = P(s, q), c = neu ? 'M' : 'L'
              neu = false
              return `${c}${f1(x)} ${f1(y)}`
            }).filter(Boolean).join(' ')
          } else {
            kanten = [poly([P(kb, qz + 0.4), P(ka, qz + 0.4), P(ka, qz - 0.4), P(kb, qz - 0.4)])]
            const zz = seite ? zickzackPunkte(sm, hp.laenge, borde(sm)[seite === 'b' ? 0 : 1], seite === 'b' ? 1 : -1) : null
            zzPfad = zz && zz.map((p, i) => { const [x, y] = P(p[0], p[1]); return `${i ? 'L' : 'M'}${f1(x)} ${f1(y)}` }).join(' ')
          }
          return (
            <g key={`h${h.id}`}>
              {kanten.map((pts, m) => <polygon key={m} points={pts} fill="#0f766e" fillOpacity={0.85} stroke="#fff" strokeWidth={0.6} />)}
              {zzPfad && <path className="plan-zickzack" d={zzPfad}
                fill="none" stroke={FGS_GELB} strokeWidth={Math.max(1.2, 0.15 * k)} strokeLinejoin="miter">
                <title>{`Zickzacklinie SSV 6.21 · Feldlänge ${hp.laenge.toFixed(1).replace('.', ',')} m${hp.laengeAngenommen ? ' (angenommen)' : ` (${LAENGE_HERKUNFT[hp.laengeQuelle]})`} · ${hp.lage === 'bav' ? `vorderes Ende an der BAV-Haltekante${h.kante ? ` ${h.kante.sloid}` : ''}` : hp.lage === 'gemessen' ? `Anfang und Ende gemessen (Haltestellenmarkierung im Luftbild)${haltLageText(h, hp).replace(/^Lage gemessen/, '')}` : 'Lage aus OSM'}`}</title></path>}
              <text x={hx} y={hy + (oben ? -0.6 * k - 4 : 0.6 * k + 11)} fontSize={10} textAnchor="middle" fill="#0f766e" fontWeight={600} style={schrift}>
                {haltText(h, hp)}</text>
            </g>
          )
        })}
        {/* Vermassung (seit 13.11.2026, D2): Massketten an den Profilstationen, Längsmasse ausserhalb der Elemente */}
        <g className="plan-vermassung">
          {profile.map(profilKette)}
          {lmasse.map(laengsMass)}
        </g>
        {/* Engstellen (seit 13.11.2026 abends, nur Planung und Änderungen): rote Klammer parallel zur Achse 3 m ausserhalb des Bords
            auf der Seite des Velo-Elements, über die Länge des Bereichs, mit kurzen Endstrichen zum Bord; Text rot entlang der
            Achse, ganzer Text im Tooltip */}
        {modus !== 'bestand' && segmente.flatMap(sg => (sg.engstellen ?? []).map((e, j) => {
          const mid = (e.s0 + e.s1) / 2
          if (!sichtbar(mid)) return null
          const s0 = e.s1 - e.s0 < 1 ? Math.max(0, mid - 0.5) : e.s0, s1 = e.s1 - e.s0 < 1 ? Math.min(L, mid + 0.5) : e.s1
          const sgn = e.seite === 'B' ? -1 : 1, seite = sgn > 0 ? 'rechts' : 'links'
          const bord = Math.max(Math.abs(rand(s0, seite)), Math.abs(rand(s1, seite)),
            ...raender.filter(r => r[seite] != null && r.s >= s0 - 5 && r.s <= s1 + 5).map(r => Math.abs(r[seite]!)))
          const q = sgn * (bord + 3)
          const a = P(s0, q), b = P(s1, q)
          return (
            <g key={`eng${sg.id}-${j}`} className="plan-engstelle">
              <title>{e.text}</title>
              <polyline points={laengsLinie(s0, s1, q)} fill="none" stroke={NEU_ROT} strokeWidth={1.4} />
              {linie('a', a, aussen(s0, q, -sgn * 6), 1.4, NEU_ROT)}{linie('b', b, aussen(s1, q, -sgn * 6), 1.4, NEU_ROT)}
              {massText('t', P(Math.max(0, mid - 0.5), q), P(Math.min(L, mid + 0.5), q), e.text, vz(quer(mid), sgn), 3, NEU_ROT, e.text)}
            </g>
          )
        }))}
        {/* Schutzinseln als Engstelle (seit 14.11.2026, Plan Ablauf Bestand/Planung K1; nur Planung und Änderungen): Klammer wie die
            Engstelle über die Insellänge, je Seite 4,5 m ausserhalb des Bords (die Engstelle liegt bei 3 m), rot unter dem Mindestmass,
            sonst grau; Text entlang der Achse, der ganze Hinweis im Tooltip */}
        {modus !== 'bestand' && segmente.flatMap(sg => (sg.inselEngstellen ?? []).map((e, j) => {
          const mid = (e.s0 + e.s1) / 2
          if (!sichtbar(mid)) return null
          const s0 = Math.max(0, e.s0), s1 = Math.min(L, e.s1)
          const sgn = e.seite === 'B' ? -1 : 1, seite = sgn > 0 ? 'rechts' : 'links'
          const bord = Math.max(Math.abs(rand(s0, seite)), Math.abs(rand(s1, seite)),
            ...raender.filter(r => r[seite] != null && r.s >= s0 - 5 && r.s <= s1 + 5).map(r => Math.abs(r[seite]!)))
          const q = sgn * (bord + 4.5), farbe = e.unterMin ? NEU_ROT : INSEL_GRAU
          const a = P(s0, q), b = P(s1, q)
          return (
            <g key={`insel${sg.id}-${j}`} className="plan-insel-engstelle">
              <title>{e.titel ?? e.text}</title>
              <polyline points={laengsLinie(s0, s1, q)} fill="none" stroke={farbe} strokeWidth={1.4} />
              {linie('a', a, aussen(s0, q, -sgn * 6), 1.4, farbe)}{linie('b', b, aussen(s1, q, -sgn * 6), 1.4, farbe)}
              {massText('t', P(Math.max(0, mid - 0.5), q), P(Math.min(L, mid + 0.5), q), e.text, vz(quer(mid), sgn), 3, farbe, e.titel ?? e.text)}
            </g>
          )
        }))}
        {/* Stationierung unter dem Band (Seite B), Ticks alle 10 m, Beschriftung alle 50 m, aufrecht */}
        {lage ? <polyline points={laengsLinie(0, L, -Q_MAX, -8)} fill="none" stroke="#111827" strokeWidth={0.8} />
          : (() => { const a = unten(Math.max(0, von), 8), b = unten(Math.min(L, bis), 8); return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#111827" strokeWidth={0.8} /> })()}
        {Array.from({ length: Math.floor(L / 10) + 1 }, (_, i) => i * 10).filter(s => lage || (s >= von - 1 && s <= bis + 1)).map(s => {
          const a = unten(s, 8), b = unten(s, s % 50 === 0 ? 14 : 11), t = unten(s, 24)
          return (
            <g key={s}>
              <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#111827" strokeWidth={0.8} />
              {s % 50 === 0 && <text x={t[0]} y={t[1]} fontSize={10} textAnchor="middle" fill="#111827">{s} m</text>}
            </g>
          )
        })}
        {/* Länge am linken Ende (seit 12.11.2026 läuft die Stationierung von rechts nach links) */}
        {sichtbar(L, 0) && (() => { const t = unten(L, 24); return <text x={t[0]} y={t[1]} fontSize={10} textAnchor="start" fill="#111827">{Math.round(L)} m</text> })()}
      </g>
      {/* Seiten, Nordpfeil, Massstabsleiste (ausserhalb des Bands, je Blatt) */}
      {/* seit 12.11.2026 Seite A oben, Fahrtrichtung A nach links; lagetreu am linken Ende (s = L) des Bands */}
      {lage ? (() => { const a = aussen(L, Q_MAX, 4), b = aussen(L, -Q_MAX, 4); return <>
        <text x={a[0]} y={a[1]} fontSize={11} fill="#4b5563">← Seite A</text>
        <text x={b[0]} y={b[1]} fontSize={11} fill="#4b5563">Seite B</text></> })()
        : <>
        <text x={LINKS} y={OBEN - 4} fontSize={11} fill="#4b5563">← Seite A</text>
        <text x={LINKS} y={hoehe - UNTEN - 4} fontSize={11} fill="#4b5563">Seite B</text></>}
      <g transform={`translate(${breite - RECHTS - 14}, ${OBEN - 30})`}>
        <line x1={0} y1={0} x2={nord.x * 14} y2={nord.y * 14} stroke="#111827" strokeWidth={1.2} />
        <circle cx={nord.x * 14} cy={nord.y * 14} r={2} fill="#111827" />
        <text x={nord.x * 22} y={nord.y * 22 + 4} fontSize={10} textAnchor="middle" fill="#111827">N</text>
      </g>
      <g transform={`translate(${breite - RECHTS - 10 * k - 8}, ${hoehe - UNTEN + 34})`}>
        <rect x={0} y={0} width={10 * k} height={4} fill="#111827" />
        <text x={0} y={-2} fontSize={10} fill="#111827">0</text>
        <text x={10 * k} y={-2} fontSize={10} textAnchor="end" fill="#111827">10 m</text>
      </g>
    </svg>
  )
}

// Legendentext unter dem Plan (seit 13.11.2026, D4, auf drei Sätze gekürzt): die Zeichen erklärt die Zeichenerklärung
// (einklappbar über dem Plan, im Rollenblatt neben dem Titelblock)
export const LEGENDE_TEXT = 'Oben Seite A, unten Seite B, Fahrtrichtung A von rechts nach links (wie die Karte: Osten rechts bzw. bei Nord–Süd-Strassen Norden rechts). '
  + 'Markierungen als Linien (Velostreifen gelb mit Velo-Piktogramm, Mittellinie gestrichelt), Flächen aus der amtlichen Vermessung und den Parkfeldern der Stadt, '
  + 'Fussgängerstreifen, Knoten, Lichtsignale und Haltestellen aus OpenStreetMap. Masse in m: Massketten quer an den Profilstationen, Längsmasse ausserhalb '
  + 'der Fahrbahn, schwarz; im Plan der Planung Abweichungen vom Konzept gelb hinterlegt, im Änderungsplan nur Linien: Neues und Geändertes rot, Entferntes gelb-olive gestrichelt. '
  // seit 14.11.2026 (Plan AV-Geometrie A4)
  + 'Parkierung ab der äusseren Kante der Parkfelder; ein Feld schmaler als 1,90 m ist zur Fahrbahn hin auf 1,90 m ergänzt (Rechenannahme, erfasste und angesetzte Breite im Tooltip des Felds).'

// ── Zeichenerklärung und Titelblock (seit 13.11.2026, Darstellungsplan D4) ─────────────────────────────────────────────
// Wie im Berner Plandossier: Titelblock links am Blattanfang, die Legende daneben mit kleinen Symbolen in den Farben und
// Strichen des Plans (PlanSvg). Auf dem Bildschirm dieselbe Zeichenerklärung einklappbar über dem Plan.
const SYM_W = 30, SYM_H = 12
const SYMBOLE: { gruppe: string; zeilen: [string, ReactNode][] }[] = [
  { gruppe: 'Linien', zeilen: [
    ['Velostreifen (gelb, unterbrochen 1/1 m, mit Velo-Piktogramm)', <><line x1={0} y1={11} x2={SYM_W} y2={11} stroke={VELO_GELB} strokeWidth={2} strokeDasharray="4 4" />
      <path d={veloPiktogramm(15, 5.5, 1, 5)} fill="none" stroke={VELO_GELB} strokeWidth={0.8} transform={`rotate(${veloDrehung(-1)} 15 5.5)`} /></>],
    ['Mittellinie (gestrichelt)', <line x1={0} y1={6} x2={SYM_W} y2={6} stroke="#111827" strokeWidth={1.2} strokeDasharray="5 5" />],
    ['Spurtrennlinie gleicher Richtung', <line x1={0} y1={6} x2={SYM_W} y2={6} stroke="#111827" strokeWidth={1} strokeDasharray="3 6" />],
    ['Radweg-Rand; Trennstreifen (Doppellinie)', <><line x1={0} y1={4} x2={SYM_W} y2={4} stroke="#111827" strokeWidth={1} /><line x1={0} y1={8} x2={SYM_W} y2={8} stroke="#111827" strokeWidth={1} /></>],
    ['Bord (Fahrbahnrand, Kante der AV-Strassenfläche)', <line x1={0} y1={6} x2={SYM_W} y2={6} stroke="#111827" strokeWidth={1.2} />],
    ['Bord über Einmündung, Achse, Segmentgrenze', <line x1={0} y1={6} x2={SYM_W} y2={6} stroke="#111827" strokeWidth={0.8} strokeDasharray="4 3" />],
    ['Fahrspur mit Pfeil der Bodenmarkierung', <path d={markierungsPfad(15, 6, -1, 'geradeaus', 10, 4)} fill="none" stroke="#111827" strokeWidth={1.2} />],
  ] },
  { gruppe: 'Flächen', zeilen: [
    ['Strasse (AV)', <rect x={1} y={1} width={SYM_W - 2} height={SYM_H - 2} fill={AV_FARBEN.Strasse_Weg} fillOpacity={0.18} stroke="#9ca3af" strokeWidth={0.4} />],
    ['Trottoir (AV)', <rect x={1} y={1} width={SYM_W - 2} height={SYM_H - 2} fill={AV_FARBEN.Trottoir} fillOpacity={0.7} />],
    ['Verkehrsinsel (AV)', <rect x={1} y={1} width={SYM_W - 2} height={SYM_H - 2} fill={AV_FARBEN.Verkehrsinsel} fillOpacity={0.8} />],
    ['Gebäude (AV)', <rect x={1} y={1} width={SYM_W - 2} height={SYM_H - 2} fill={AV_FARBEN.Gebaeude} fillOpacity={0.15} stroke="#3f3f46" strokeWidth={0.5} />],
    ['Parkfeld blaue Zone «blau»', <rect x={1} y={1} width={SYM_W - 2} height={SYM_H - 2} fill={PARK_FARBE} fillOpacity={0.45} stroke={PARK_FARBE} strokeWidth={0.8} />],
    ['Parkverbot; Zweirad', <><rect x={1} y={1} width={13} height={SYM_H - 2} fill={PARKVERBOT_FARBE} fillOpacity={0.45} stroke={PARKVERBOT_FARBE} strokeWidth={0.8} />
      <rect x={16} y={1} width={13} height={SYM_H - 2} fill={ZWEIRAD_FARBE} fillOpacity={0.45} stroke={ZWEIRAD_FARBE} strokeWidth={0.8} /></>],
    ['Parkierung ohne Parkfelder (Umriss)', <rect x={1} y={2} width={SYM_W - 2} height={SYM_H - 4} fill="none" stroke="#111827" strokeWidth={0.8} />],
  ] },
  { gruppe: 'Punkte', zeilen: [
    ['Fussgängerstreifen FGS (gelbe Balken)', <>{[0, 1, 2].map(i => <rect key={i} x={6} y={2 + i * 4} width={19} height={2} fill={FGS_GELB} />)}<rect x={5} y={1} width={21} height={SYM_H - 2} fill="none" stroke="#111827" strokeWidth={0.8} /></>],
    ['Knoten (Kreis), Name der Seitenstrasse entlang des Arms', <><circle cx={8} cy={6} r={4} fill="#fff" stroke="#111827" strokeWidth={1.2} />
      <text x={22} y={8} fontSize={6} fontStyle="italic" textAnchor="middle" fill="#374151">Name</text></>],
    ['Lichtsignal (LSA)', <circle cx={15} cy={6} r={3.5} fill="#b91c1c" stroke="#fff" strokeWidth={1} />],
    [`Haltestelle: Haltekante und Zickzacklinie SSV 6.21; Lage an der BAV-Haltekante (vorderes Ende in Fahrtrichtung), sonst OSM; Feldlänge: von Hand, OSM-Plattform, sonst ${HALTESTELLE_LAENGE_ANNAHME} m angenommen; eine im Luftbild gemessene Haltestellenmarkierung (Reiter «Bestand») geht für Lage und Länge vor`, <><rect x={3} y={1} width={SYM_W - 6} height={2.5} fill="#0f766e" fillOpacity={0.85} />
      <path d="M3 3 L3 9 L9 3 L15 9 L21 3 L27 9 L27 3" fill="none" stroke={FGS_GELB} strokeWidth={1.2} /></>],
  ] },
  { gruppe: 'Masse', zeilen: [
    ['Masskette quer (Profil), Längsmass', <><line x1={2} y1={7} x2={SYM_W - 2} y2={7} stroke="#111827" strokeWidth={0.7} />
      <line x1={0} y1={9} x2={4} y2={5} stroke="#111827" strokeWidth={0.9} /><line x1={SYM_W - 4} y1={9} x2={SYM_W} y2={5} stroke="#111827" strokeWidth={0.9} />
      <text x={15} y={5} fontSize={6} textAnchor="middle" fill="#111827">2,00</text></>],
  ] },
]
// Änderungsplan (seit 13.11.2026, Plan «Drei Pläne», P3; seit 13.11.2026, Prüfung Änderungsplan, als Tabelle wie im Berner
// Plandossier): Zeilen Bestehend / Neu / Entfernen, Spalten Linie, Parkfeld, Mass; darunter die übrigen Gruppen
const AENDERUNG_ZEILEN: { text: string; farbe: string; strich?: string }[] = [
  { text: 'Bestehend', farbe: BESTEHEND_SCHWARZ }, { text: 'Neu', farbe: NEU_ROT }, { text: 'Entfernen', farbe: WEG_OLIVE, strich: '3 3' },
]
function AenderungTabelle() {
  const zelle = (inhalt: ReactNode) => <td><svg width={SYM_W} height={SYM_H} viewBox={`0 0 ${SYM_W} ${SYM_H}`} aria-hidden="true">{inhalt}</svg></td>
  return (
    <div className="plan-legende-gruppe">
      <div className="plan-legende-titel">Änderungen</div>
      <table className="plan-legende-tabelle">
        <thead><tr><th /><th>Linie</th><th>Parkfeld</th><th>Mass</th></tr></thead>
        <tbody>
          {AENDERUNG_ZEILEN.map(z => (
            <tr key={z.text}>
              <th scope="row">{z.text}</th>
              {zelle(<line x1={1} y1={6} x2={SYM_W - 1} y2={6} stroke={z.farbe} strokeWidth={1.4} strokeDasharray={z.strich} />)}
              {zelle(<rect x={4} y={2} width={SYM_W - 8} height={SYM_H - 4} fill="none" stroke={z.farbe} strokeWidth={0.8} />)}
              {zelle(<text x={SYM_W / 2} y={9} fontSize={8} textAnchor="middle" fill={z.farbe}>2,00</text>)}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="plan-legende-zeile"><span>Breite geändert: Linie und Mass von heute gelb-olive (Mass neben der Profillinie), neu rot</span></div>
      <div className="plan-legende-zeile"><span>Kopfzeile je Segment: Bilanz «− n PP · + VS A 2,50 · FS 4,20 → 5,50 · − P A»; Parkfelder entfernt mit «− n PP»</span></div>
    </div>
  )
}
// Engstelle (seit 13.11.2026 abends): rote Klammer, nur in den Plänen der Planung und der Änderungen
const ENGSTELLE_ZEILE: [string, ReactNode] = ['Engstelle (rote Klammer): Konzept hat dort keinen Platz', <path d={`M2 10 L2 4 L${SYM_W - 2} 4 L${SYM_W - 2} 10`} fill="none" stroke={NEU_ROT} strokeWidth={1.4} />]
// Schutzinsel als Engstelle (seit 14.11.2026): Klammer rot unter dem Mindestmass, sonst grau
export const INSEL_GRAU = '#6b7280'
const INSEL_ZEILE: [string, ReactNode] = ['Schutzinsel (Klammer): Fahrspur neben der Insel je Richtung, rot unter dem Mindestmass, sonst grau; örtlich gemessen',
  <path d={`M2 10 L2 4 L${SYM_W - 2} 4 L${SYM_W - 2} 10`} fill="none" stroke={INSEL_GRAU} strokeWidth={1.4} />]
// Planung von Hand (seit 14.11.2026, K8): Rest grau, Fehlmass rot schraffiert zwischen den Spuren und dem Stapel an Rand A
const HAND_ZEILE: [string, ReactNode] = ['Planung von Hand: Elemente mit ihren Planbreiten; Rest grau, Fehlmass rot schraffiert', <>
  <rect x={1} y={2} width={SYM_W / 2 - 2} height={SYM_H - 4} fill={REST_GRAU} fillOpacity={0.35} stroke={REST_GRAU} strokeWidth={0.6} />
  <rect x={SYM_W / 2 + 1} y={2} width={SYM_W / 2 - 2} height={SYM_H - 4} fill="none" stroke={FEHLMASS_ROT} strokeWidth={0.8} />
  {[0, 4, 8].map(x => <line key={x} x1={SYM_W / 2 + 2 + x} y1={SYM_H - 2} x2={SYM_W / 2 + 6 + x} y2={2} stroke={FEHLMASS_ROT} strokeWidth={0.9} />)}</>]
// Zeichen je Plan: Masse im Bestand und in der Planung schwarz; im Änderungsplan sagt die Tabelle die Farben (seit 13.11.2026)
function symboleFuer(modus: PlanArt): { gruppe: string; zeilen: [string, ReactNode][] }[] {
  if (modus === 'bestand') return symboleOhneEngstelle(modus)
  return symboleOhneEngstelle(modus).map(g => (g.gruppe === 'Masse' ? { ...g, zeilen: [...g.zeilen, ENGSTELLE_ZEILE, INSEL_ZEILE, HAND_ZEILE] } : g))
}
function symboleOhneEngstelle(modus: PlanArt): { gruppe: string; zeilen: [string, ReactNode][] }[] {
  if (modus === 'aenderung') return SYMBOLE
  const masse: [string, ReactNode] = [modus === 'planung' ? 'Masse der Planung (schwarz, als neuer Bestand)' : 'Masse des Bestands (schwarz)', <line x1={0} y1={6} x2={SYM_W} y2={6} stroke={BESTEHEND_SCHWARZ} strokeWidth={2} />]
  return SYMBOLE.map(g => (g.gruppe === 'Masse' ? { ...g, zeilen: [...g.zeilen, masse] } : g))
}
// modus (seit 13.11.2026, P3): welcher Plan; fehlt = Bestand
export function Zeichenerklaerung({ baender, modus = 'bestand' }: { baender?: boolean; modus?: PlanArt }) {
  const symbole = symboleFuer(modus)
  return (
    <div className="plan-legende" aria-label="Zeichenerklärung">
      {modus === 'aenderung' && <AenderungTabelle />}
      {symbole.map(g => (
        <div key={g.gruppe} className="plan-legende-gruppe">
          <div className="plan-legende-titel">{g.gruppe}</div>
          {g.zeilen.map(([text, sym]) => (
            <div key={text} className="plan-legende-zeile">
              <svg width={SYM_W} height={SYM_H} viewBox={`0 0 ${SYM_W} ${SYM_H}`} aria-hidden="true">{sym}</svg><span>{text}</span>
            </div>
          ))}
          {baender && modus !== 'aenderung' && g.gruppe === 'Flächen' && (
            <div className="plan-legende-zeile">
              <svg width={SYM_W} height={SYM_H} viewBox={`0 0 ${SYM_W} ${SYM_H}`} aria-hidden="true"><rect x={1} y={1} width={13} height={SYM_H - 2} fill="#b91c1c" fillOpacity={0.1} />
                <rect x={16} y={1} width={13} height={SYM_H - 2} fill="#2563eb" fillOpacity={0.1} /></svg>
              <span>Bänder (Hinterlegung): Velo rot, Parkierung blau</span>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
// Quellen kurz für den Titelblock: AV (Kanton), Parkfelder (Stadt), OpenStreetMap, Luftbild falls gezeigt. quellen sind die
// Zeilen der App («Bodenbedeckung: …», «Parkfelder: …»); avKanton (Planungsbericht) ersetzt die Zeile der Bodenbedeckung.
export function planQuellenKurz(quellen: string[], luftbild?: string, avKanton?: string): string[] {
  const nach = (vor: string) => quellen.find(q => q.startsWith(vor))?.slice(vor.length).trim()
  const av = avKanton ? `AV ${avKanton === 'Schweiz' ? 'Schweiz (geodienste.ch)' : `Kanton ${avKanton}`}` : nach('Bodenbedeckung:') ? `AV: ${nach('Bodenbedeckung:')}` : 'AV (amtliche Vermessung)'
  const pf = nach('Parkfelder:')
  return [av, ...(pf ? [`Parkfelder: ${pf}`] : []), 'OpenStreetMap (ODbL)', ...(luftbild ? [`Luftbild: ${luftbild}`] : [])]
}
// Breite des Titelblocks samt Abstand zum Plan [mm]: rund 180 mm bei der 300-mm-Rolle (zwei Spalten: Titel, Zeichenerklärung)
export const TITELBLOCK_MM = 180, TITELBLOCK_ABSTAND_MM = 6
// Titelblock links am Blattanfang (Rollenblatt): VeloroutenCheck, Plantitel, Strasse/Abschnitt, Inhalt, Massstab, Datum,
// Version, Quellen, Lage; daneben die Zeichenerklärung. Der Plan liest sich von rechts nach links (Segment 1 rechts), der
// Titelblock liegt nach Berner Konvention trotzdem links.
// was: Inhalt statt «Bestand»/«Planung» aus d (Rollenblatt heute und Planung)
export function PlanTitelblock({ plantitel, titel, d, massstab, datum, quellen, lage, was }: {
  plantitel: string; titel: string; d: PlanDaten; massstab: Massstab; datum: string; quellen: string[]; lage: string; was?: string
}) {
  const nr = d.segmente.map(g => g.nr).filter(Boolean)
  const pm = planModus(d)
  const inhalt = `${was ?? (pm === 'aenderung' ? 'Änderungen' : pm === 'planung' ? 'Planung' : 'Bestand')} · ${d.segmente.length} ${d.segmente.length === 1 ? 'Segment' : 'Segmente'}${nr.length ? ` (${nr[0]}${nr.length > 1 ? ` – ${nr[nr.length - 1]}` : ''})` : ''} · ${Math.round(d.ab.laenge)} m`
  return (
    <div className="plan-titelblock" style={{ width: `${TITELBLOCK_MM}mm` }}>
      <div className="plan-titel-spalte">
        <div className="plan-titel-marke">VeloroutenCheck</div>
        <div className="plan-titel-plan">{plantitel}</div>
        <div className="plan-titel-strasse">{titel}</div>
        <dl>
          <dt>Inhalt</dt><dd>{inhalt}</dd>
          <dt>Massstab</dt><dd>1:{massstab} (Druck 100 %)</dd>
          <dt>Datum</dt><dd>{datum}</dd>
          <dt>Version</dt><dd>v{__APP_VERSION__}</dd>
          <dt>Quellen</dt><dd>{quellen.join(' · ')}</dd>
          <dt>Lage</dt><dd>{lage}</dd>
        </dl>
      </div>
      <div className="plan-legende-spalte">
        <div className="plan-titel-marke">Zeichenerklärung</div>
        <Zeichenerklaerung modus={pm} />
      </div>
    </div>
  )
}

// Übersicht: der ganze Abschnitt als Leiste mit Marken; sicht = gezeigter Anteil (Rahmen), Klick springt hin
// Seit 12.11.2026 wie der Plan: Station 0 (Segment 1) rechts, Seite A oben. sicht und onKlick bleiben Anteile der
// Stationierung (0 = Station 0); die Leiste rechnet sie auf den Bildschirm um (xVon).
// nummern (seit 12.11.2026, Etappe E7, Planungsbericht): die Segmentnummern «3.2» unter der Leiste, mittig im Segment. Als HTML
// über dem SVG, weil die Leiste mit preserveAspectRatio="none" gestreckt wird und Schrift darin verzerrt wäre.
export function Uebersicht({ d, sicht, onKlick, hoehe = 34, nummern }: { d: PlanDaten; sicht?: { von: number; bis: number }; onKlick?: (anteil: number) => void; hoehe?: number; nummern?: boolean }) {
  const L = d.ab.laenge
  if (nummern) {
    return (
      <div className="uebersicht-nummern" style={{ position: 'relative', paddingBottom: 14 }}>
        <Uebersicht d={d} sicht={sicht} onKlick={onKlick} hoehe={hoehe} />
        {d.segmente.filter(g => g.nr).map(g => (
          <span key={g.id} style={{ position: 'absolute', bottom: 0, left: `${(1 - ((g.s0 + g.s1) / 2) / L) * 100}%`, transform: 'translateX(-50%)',
                                    fontSize: '7.5pt', lineHeight: '12px', color: '#111827', whiteSpace: 'nowrap' }}>{g.nr}</span>
        ))}
      </div>
    )
  }
  const osm = d.osm
  const xVon = (s: number) => (1 - s / L) * 1000   // Station → x der Leiste (0 m rechts)
  return (
    <svg width="100%" height={hoehe} viewBox={`0 0 1000 ${hoehe}`} preserveAspectRatio="none" style={{ display: 'block', cursor: onKlick ? 'pointer' : 'default' }}
         onClick={e => { if (!onKlick) return; const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); onKlick(1 - (e.clientX - r.left) / r.width) }}
         aria-label="Übersicht des Abschnitts">
      <rect x={0} y={10} width={1000} height={12} fill="#6e6e6e" opacity={0.25} />
      {d.ab.grenzen.slice(1, -1).map(g => <line key={g} x1={xVon(g)} y1={6} x2={xVon(g)} y2={26} stroke="#111827" strokeWidth={1} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />)}
      {osm?.fgs.map(f => <rect key={`f${f.id}`} x={xVon(f.s) - 2} y={8} width={4} height={16} fill="#111827" />)}
      {osm?.knoten.map(n => <circle key={`k${n.id}`} cx={xVon(n.s)} cy={16} r={4} fill="#fff" stroke="#111827" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />)}
      {osm?.lsa.map(l => <circle key={`l${l.id}`} cx={xVon(l.s)} cy={l.q > 0 ? 5 : 27} r={3} fill="#b91c1c" />)}
      {osm?.haltestellen.map(h => <rect key={`h${h.id}`} x={xVon(h.s) - 3} y={h.q > 0 ? 1 : 25} width={6} height={8} fill="#0f766e" />)}
      {sicht && <rect x={(1 - sicht.bis) * 1000} y={1} width={Math.max(2, (sicht.bis - sicht.von) * 1000)} height={hoehe - 2} fill="none" stroke="var(--accent, #0f766e)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
    </svg>
  )
}

// Seit 13.11.2026 (Plan «Drei Pläne», P4) immer EIN Plan; der Modus (Bestand, Planung, Änderungen) kommt aus daten. Der Vergleich
// heute/Planung untereinander (Etappe E4) ist entfallen.
export function Bestandsplan({ daten, massstab, onMassstab, onHover, luftbildQuelle = 'swissimage', onBericht, berichtText, onFgs }: {
  daten: PlanDaten
  massstab: Massstab
  onMassstab: (m: Massstab) => void
  onHover?: (id: number | null) => void
  luftbildQuelle?: LuftbildQuelle              // Orthofoto als Hintergrund (Schalter): Bern 2026 bzw. SWISSIMAGE
  onBericht?: (luftbild: boolean) => void      // Bericht Bestand / PDF öffnen (mit dem Luftbild-Schalter)
  berichtText?: string                         // Beschriftung des Bericht-Knopfs (sonst aus dem Modus, seit 13.11.2026)
  onFgs?: (k: FgsKlick) => void                // Klick auf einen Fussgängerstreifen: Bearbeiter auf der Karte (seit 14.11.2026, Plan A5)
}) {
  const k = pxJeM(massstab)
  const { ab, osm } = daten
  const L = ab.laenge
  // Darstellung (seit 13.11.2026): lagetreu (Standard, Kurven und Knicke sichtbar) oder abgewickelt (Kurven gerade gezogen)
  const [darstellung, setDarstellung] = useState<PlanModus>('lagetreu')
  const abb = useMemo(() => lageAbbildung(ab, darstellung, Q_MAX), [ab, darstellung])
  const rahmen = useMemo(() => planRahmen(abb, k), [abb, k])
  const scroller = useRef<HTMLDivElement>(null)
  const [sicht, setSicht] = useState({ von: 0, bis: 1 })
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    // seit 12.11.2026 liegt Station 0 rechts: der linke Bildrand zeigt das hintere Ende der Stationierung. Lagetreu (seit
    // 13.11.2026) ist x nicht mehr linear in s: die Stationen alle 2 m, deren Achspunkt im sichtbaren Bereich liegt
    const lesen = () => {
      if (!rahmen.lage) { setSicht({ von: Math.max(0, 1 - (el.scrollLeft + el.clientWidth - LINKS) / (L * k)), bis: Math.min(1, 1 - (el.scrollLeft - LINKS) / (L * k)) }); return }
      let von = Infinity, bis = -Infinity
      for (let s = 0; s <= L; s += 2) { const x = rahmen.P(s, 0)[0]; if (x >= el.scrollLeft && x <= el.scrollLeft + el.clientWidth) { von = Math.min(von, s); bis = Math.max(bis, s) } }
      setSicht(Number.isFinite(von) && L > 0 ? { von: von / L, bis: bis / L } : { von: 0, bis: 0 })
    }
    lesen(); el.addEventListener('scroll', lesen)
    const ro = new ResizeObserver(lesen); ro.observe(el)
    return () => { el.removeEventListener('scroll', lesen); ro.disconnect() }
  }, [L, k, rahmen])
  const springe = (anteil: number) => {
    const el = scroller.current
    if (!el) return
    const x = rahmen.lage ? rahmen.P(anteil * L, 0)[0] : LINKS + (1 - anteil) * L * k
    el.scrollLeft = Math.max(0, x - el.clientWidth / 2)
  }
  // Luftbild als Hintergrund (bestandLuftbild.ts): auf Wunsch geladen, je Abschnitt, Massstab und Darstellung einmal.
  // Seit 13.11.2026 steht bei einem Fehler dessen Text da (zu gross mit Kachelzahl, oder welche Kachel nicht kam)
  const [luftbildAn, setLuftbildAn] = useState(false)
  const [luftbild, setLuftbild] = useState<LuftbildAbgewickelt | null>(null)
  const [luftbildStatus, setLuftbildStatus] = useState<'' | 'laedt' | 'fehler'>('')
  const [luftbildFehler, setLuftbildFehler] = useState('')
  useEffect(() => {
    if (!luftbildAn) return
    let aktiv = true
    setLuftbildStatus('laedt')
    luftbildFuer(ab, abb, k, luftbildQuelle).then(b => { if (aktiv) { setLuftbild(b); setLuftbildStatus('') } })
      .catch((e: unknown) => { if (aktiv) { setLuftbildStatus('fehler'); setLuftbildFehler(e instanceof Error ? e.message : String(e)) } })
    return () => { aktiv = false }
  }, [luftbildAn, ab, abb, k, luftbildQuelle])
  const mitBild = luftbildAn && !!luftbild
  // Bänder als Hinterlegung unter dem Linienwerk (seit 13.11.2026, D3): auf dem Bildschirm Standard an, abschaltbar
  const [baender, setBaender] = useState(true)
  const knopf = (aktiv: boolean) => ({ border: '1px solid var(--accent)', background: aktiv ? 'var(--accent)' : '#fff', color: aktiv ? '#fff' : 'var(--accent)',
                                      borderRadius: 8, padding: '3px 10px', fontSize: 13, fontWeight: 600, cursor: 'pointer' })
  const pm = planModus(daten)
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 13, marginBottom: 6 }}>
        <span style={{ fontWeight: 600 }}>Massstab</span>
        {([200, 500] as Massstab[]).map(m => (
          <button key={m} type="button" onClick={() => onMassstab(m)} aria-pressed={massstab === m} style={knopf(massstab === m)}>1:{m}</button>
        ))}
        <span style={{ fontWeight: 600 }}>Darstellung</span>
        {(['lagetreu', 'abgewickelt'] as PlanModus[]).map(m => (
          <button key={m} type="button" onClick={() => setDarstellung(m)} aria-pressed={darstellung === m} style={knopf(darstellung === m)}
                  title={m === 'lagetreu' ? 'Wie die Karte, nur gedreht: Kurven und Knicke sichtbar' : 'Entlang der Achse abgewickelt: Kurven gerade gezogen, gleichmässige Stationierung'}>{m}</button>
        ))}
        <span style={{ color: 'var(--text-muted)' }}>auf dem Bildschirm bei 96 dpi; {Math.round(L)} m Abschnitt = {Math.round(L * k)} px</span>
        <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={luftbildAn} onChange={e => setLuftbildAn(e.target.checked)} /> Luftbild als Hintergrund
          {luftbildStatus === 'laedt' ? <span style={{ color: 'var(--text-muted)' }}>· wird {darstellung === 'lagetreu' ? 'gerechnet' : 'abgewickelt'} …</span>
            : luftbildStatus === 'fehler' ? <span style={{ color: '#b91c1c' }}>· nicht ladbar: {luftbildFehler}</span>
            : mitBild ? <span style={{ color: 'var(--text-muted)' }}>· {luftbild!.quelle === 'bern2026' ? 'Orthofoto Stadt Bern 2026' : 'SWISSIMAGE (swisstopo)'}
                {luftbild!.fehlend ? <span style={{ color: '#b91c1c' }}> · {luftbild!.fehlend} {luftbild!.fehlend === 1 ? 'Kachel fehlt' : 'Kacheln fehlen'} (leer gelassen)</span> : null}</span> : null}
        </label>
        {/* im Änderungsplan keine Bänder (seit 13.11.2026, Prüfung Änderungsplan): der Schalter entfällt dort */}
        {pm !== 'aenderung' && <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }} title="Elemente des Querschnitts als leichte farbige Hinterlegung unter den Markierungslinien">
          <input type="checkbox" checked={baender} onChange={e => setBaender(e.target.checked)} /> Bänder
        </label>}
        {!osm && <span style={{ color: 'var(--text-muted)' }}>· OSM-Objekte werden geladen …</span>}
        {onBericht && (
          <button type="button" onClick={() => onBericht(luftbildAn)} title={pm === 'bestand' ? 'Bestandesaufnahme als Druckansicht: Tabelle und Übersicht, dann der Plan als Rollenblatt im Massstab; als PDF über den Druckdialog'
                    : `${PLAN_NAME[pm]} als Rollenblatt im Massstab; als PDF über den Druckdialog`}
                  style={{ marginLeft: 'auto', border: '1px solid var(--accent)', background: '#fff', color: 'var(--accent)', borderRadius: 8, padding: '3px 10px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            {berichtText ?? (pm === 'bestand' ? 'Bericht Bestand / PDF' : `${PLAN_NAME[pm]} / PDF`)}
          </button>
        )}
      </div>
      {/* Zeichenerklärung einklappbar über dem Plan (seit 13.11.2026, D4; ersetzt den langen Legendentext) */}
      <details className="plan-zeichen">
        <summary>Zeichenerklärung</summary>
        <Zeichenerklaerung baender={baender} modus={pm} />
      </details>
      <Uebersicht d={daten} sicht={sicht} onKlick={springe} />
      <div ref={scroller} style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 8, background: '#fff' }}>
        <PlanSvg d={daten} k={k} abb={abb} luftbild={mitBild ? luftbild : null} onHover={onHover} baender={baender} onFgs={onFgs} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}><b>{planAusrichtungText(daten.peilungA, abb)}</b> {LEGENDE_TEXT}</div>
    </div>
  )
}
