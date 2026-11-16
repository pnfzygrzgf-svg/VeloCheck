// ── Vermassung der Pläne (seit 13.11.2026, Darstellungsplan D1) ───────────────────────────────────────────────────────────
// Zweck: Massketten quer und Längsmasse wie im Berner Plandossier (Plan 20-058 Jungfraustrasse: Masskette von Bord zu Bord mit
// gedrehten Zahlen, Begrenzungsstrichen und Hilfslinien; Längsmasse der Parkfeldgruppen mit «n PP»). Reine Geometrie in der
// Abwicklung (s entlang der Achse, q quer, positiv Seite A), ohne SVG und ohne React: der Plan (Bestandsplan.PlanSvg, Etappe
// D2) bildet die Stufen über P(s, q) bzw. lageAbbildung.p ab und zeichnet sie. Die Eingabe ist ein schlanker Typ
// (VermassungEingabe), den D2 aus PlanDaten füllt; so hängt dieses Modul nicht an den React-Dateien (vermassung.test.ts).
import { istFahrbahnTeil, istWeg, parkFeldText, type Teil, type TeilArt } from './aufteilung'
import { parkfeldgruppen, type ParkGruppe, type PlanFlaeche } from './bestand'
import { numDE } from './csv'

// Eingabe: nur, was die Vermassung braucht. Stationen s [m] ab dem Anfang der Abwicklung.
//   segmente: in Streckenrichtung, nr «Abschnitt.Segment» wie auf der Karte (fehlt sie: laufende Nummer ab 1)
//   inseln: Mitte s und Länge [m] (D2: ab.station(insel.c).s aus PlanSegment.av.inseln)
//   haltestellen: Haltekante s, Seite q (Vorzeichen), Länge nur wenn bekannt (OSM liefert sie heute nicht)
//   fgs: Fussgängerstreifen; seitenstrasse = quert eine Seitenstrasse, nicht die Hauptfahrbahn (zählt nicht)
//   knoten: Einmündungen und Kreuzungen auf der Achse (für den Abstand FGS – Knoten)
//   park: Parkfelder abgewickelt (PlanDaten.park), je Parkfeld ein Ring
//   aussen: q des Bandrands je Seite (A positiv, B negativ); die Längsmasse liegen ausserhalb davon
//   ziel (seit der Browserprüfung 13.11.2026): Bord–Bord, auf das die Elementkette des Segments passt (verfügbare Fahrbahn, sonst Summe der
//     Fahrbahnelemente); bordBreite: Bord–Bord der AV an der Station s (null = unbekannt). Mit beiden sucht profilOrt den Ort
//     des Segmentprofils; fehlt eines, bleibt es in der Mitte
export interface VermassungEingabe {
  segmente: { id: number; s0: number; s1: number; nr?: string; ziel?: number }[]
  inseln: { s: number; laenge: number }[]
  haltestellen: { s: number; q: number; laenge?: number }[]
  // sBord (seit 14.11.2026, Plan AV-Geometrie A5): Station des FGS am Bordpunkt der Seite B (aus dem Streifen am AV-Bord); das Längsmass zum
  // Knoten liegt auf Seite B und misst von dort. Fehlt: s
  fgs: { s: number; seitenstrasse: boolean; sBord?: number }[]
  knoten: { s: number }[]
  park: PlanFlaeche[]
  aussen?: { A: number; B: number }
  // Parkfelder, die mit der Planung wegfallen (seit 13.11.2026, Plan «Drei Pläne», P3; nur Änderungsplan): eigene Längsmasse
  // in derselben Reihe mit «− n PP» und weg = true; diese Felder gehören dann nicht in park
  parkWeg?: PlanFlaeche[]
  bordBreite?: (s: number) => number | null
  laenge?: number     // VC40: Länge des Abschnitts; Längsmasse der Parkfelder enden an 0 bzw. laenge
}

// ── Profilstationen ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Wo eine Masskette quer steht: je Segment an der Mitte (wie bisher die Masslinie) und dort, wo der Querschnitt wechselt.
//   insel        3 m vor dem Inselanfang, an der Inselmitte, 3 m nach dem Inselende (Profil ohne / mit / ohne Insel)
//   haltestelle  an der Haltekante
//   parkierung   1 m innerhalb von Anfang und Ende jeder Parkfeldgruppe (die Kette soll die Parkierung noch zeigen)
//   fgs          an jedem FGS über die Hauptfahrbahn (Querungsdistanz)
// Liegen zwei Stationen näher als PROFIL_MIN_ABSTAND_M beieinander, bleibt die mit dem höheren Rang
// (segment > fgs > insel > haltestelle > parkierung; bei der Insel die Mitte vor Anfang/Ende), bei gleichem Rang die frühere.
// Nummern je Segment: die Segmentmitte trägt die Segmentnummer («1.2»), die übrigen Stationen des Segments in Streckenrichtung
// «1.2a», «1.2b», … Beispiel: Segment 1.1 von 0–100 m, Insel 30–40 m → 1.1a bei 27, 1.1b bei 35, 1.1c bei 43, 1.1 bei 50.
// 'aenderung' ist für Querschnittswechsel der Planung vorgesehen (Überlagerung, nach D4) und wird hier noch nicht erzeugt.
// Seit der Browserprüfung 13.11.2026 steht das Profil des Segments nicht mehr fest in der Mitte, sondern dort, wo die
// Elementkette auf den Bord passt (profilOrt).
export interface Profil { s: number; grund: 'segment' | 'insel' | 'haltestelle' | 'parkierung' | 'fgs' | 'aenderung'; nr: string; segmentId: number }
export const PROFIL_MIN_ABSTAND_M = 8
const INSEL_VORLAUF_M = 3
const PARK_EINZUG_M = 1
const RANG: Record<Profil['grund'], number> = { segment: 6, aenderung: 5, fgs: 4, insel: 3, haltestelle: 2, parkierung: 1 }
// Parkfeldgruppen beider Seiten (mit Seite), für Stationen und Längsmasse
export function parkgruppenBeider(park: PlanFlaeche[], maxLuecke = 2): ({ seite: 'A' | 'B' } & ParkGruppe)[] {
  return (['A', 'B'] as const).flatMap(seite => parkfeldgruppen(park, seite, maxLuecke).map(g => ({ seite, ...g })))
}
export function profilStationen(d: VermassungEingabe, laenge: number): Profil[] {
  const r1 = (x: number) => Math.round(x * 10) / 10
  const kand: { s: number; grund: Profil['grund']; rang: number }[] = []
  const neu = (s: number, grund: Profil['grund'], zusatz = 0) => {
    if (Number.isFinite(s) && s >= 0 && s <= laenge) kand.push({ s: r1(s), grund, rang: RANG[grund] + zusatz })
  }
  for (const sg of d.segmente) neu(profilOrt(sg, d, laenge), 'segment')
  for (const f of d.fgs) if (!f.seitenstrasse) neu(f.s, 'fgs')
  for (const i of d.inseln) {
    const h = Math.max(0, i.laenge) / 2
    neu(i.s, 'insel', 0.5)                                  // Mitte vor Anfang/Ende
    neu(i.s - h - INSEL_VORLAUF_M, 'insel'); neu(i.s + h + INSEL_VORLAUF_M, 'insel')
  }
  // Haltestellen und Parkfeldkanten geben KEINE Profile (seit 13.11.2026, Prüfung Marienstrasse: zwölf Profile in einem Segment
  // mit immer denselben Zahlen, weil der Querschnitt je Segment gleich bleibt); sie bleiben als Längsmasse. Die Gründe
  // 'haltestelle'/'parkierung' bleiben im Typ für die Überlagerung, wo sich der Querschnitt dort ändert.
  void PARK_EINZUG_M
  // Zusammenlegen: nach Rang absteigend (bei gleichem Rang die frühere), eine Station bleibt nur ohne Nachbarn unter 8 m
  const ord = kand.map((k, i) => ({ ...k, i })).sort((x, y) => y.rang - x.rang || x.s - y.s || x.i - y.i)
  const bleibt: typeof ord = []
  // Codeprüfung 16.11.2026 (VC41): das Profil eines Segments fällt nicht wegen des Profils eines anderen Segments weg (sonst fehlte die
  // Masskette eines kurzen Segments ganz)
  for (const k of ord) if (!bleibt.some(b => Math.abs(b.s - k.s) < PROFIL_MIN_ABSTAND_M && !(b.grund === 'segment' && k.grund === 'segment'))) bleibt.push(k)
  // Segment und Nummer
  const aus: Profil[] = []
  const segNr = (i: number) => d.segmente[i].nr ?? String(i + 1)
  const segVon = (s: number) => {
    const i = d.segmente.findIndex((sg, j) => s >= sg.s0 && (s < sg.s1 || (j === d.segmente.length - 1 && s <= sg.s1)))
    return i
  }
  const jeSeg = new Map<number, typeof bleibt>()
  for (const b of bleibt) {
    const i = segVon(b.s)
    if (i < 0) continue
    if (!jeSeg.has(i)) jeSeg.set(i, [])
    jeSeg.get(i)!.push(b)
  }
  for (const [i, xs] of jeSeg) {
    let buchstabe = 0
    for (const b of xs.sort((x, y) => x.s - y.s)) {
      const nr = b.grund === 'segment' ? segNr(i) : `${segNr(i)}${String.fromCharCode(97 + buchstabe++)}`
      aus.push({ s: b.s, grund: b.grund, nr, segmentId: d.segmente[i].id })
    }
  }
  return aus.sort((x, y) => x.s - y.s)
}

// ── Ort des Segmentprofils (seit der Browserprüfung 13.11.2026, Papiermühlestrasse) ────────────────────────────────────────
// Die Elementkette (Ebene 0) steht nur, wo der Bord der AV an der Station auf die Elemente passt (kettePasst). An der
// Papiermühlestrasse (way 160584263, ein Segment, 482 m) lag die Mitte an einer Aufweitung (AV 10,68 m, Planung 10,00 m) und die
// übrigen Profile an FGS (dort nie Elementkette): die geplanten Breiten standen im ganzen Plan nirgends. Darum rückt das Profil
// des Segments von der Mitte zur nächsten Station im Segment, an der Bord–Bord der AV (bordBreite) bis KETTE_TOLERANZ_M auf das
// Ziel passt (ziel: die verfügbare Fahrbahn des Segments, ohne sie die Summe der Fahrbahnelemente) und die frei ist: mindestens
// PROFIL_MIN_ABSTAND_M von jedem FGS (auch auf einer Seitenstrasse), jedem Knoten, jeder Haltestelle (mit Länge vom Feld) und
// jeder Insel samt Vorlauf (INSEL_VORLAUF_M vor und nach der Insel). Damit das Profil nicht auf einem Absatz des Bords steht, muss
// der Bord auch je Meter bis PROFIL_RUHE_M davor und danach passen. Gesucht wird in Schritten von PROFIL_SCHRITT_M von der Mitte
// nach aussen, je Abstand zuerst zum Segmentanfang, höchstens bis PROFIL_RAND_M vor die Segmentenden. Passt schon die Mitte, bleibt
// sie (auch neben einem FGS, wie bisher). Ohne ziel, ohne bordBreite oder ohne passende Stelle: die Mitte (die Kette misst dann
// gegen die verfügbare Fahrbahn, Bestandsplan.profilKette).
// Beispiel: Segment 0–100, Ziel 10,00, Bord 10,68 auf 40–60, sonst 10,00 → Profil bei 37 (Mitte 50; bei 38 läge 40 im Fenster).
export const PROFIL_SCHRITT_M = 1
export const PROFIL_RAND_M = 5
export const PROFIL_RUHE_M = 2
export function profilOrt(sg: { s0: number; s1: number; ziel?: number }, d: Pick<VermassungEingabe, 'fgs' | 'inseln' | 'haltestellen' | 'knoten' | 'bordBreite'>,
  laenge = Infinity, toleranz = KETTE_TOLERANZ_M): number {
  const mitte = (sg.s0 + sg.s1) / 2, ziel = sg.ziel, bord = d.bordBreite
  if (ziel == null || !Number.isFinite(ziel) || ziel <= 0 || !bord) return mitte
  const passt = (s: number) => { const b = bord(s); return b != null && Number.isFinite(b) && Math.abs(b - ziel) <= toleranz + 1e-9 }
  if (passt(mitte)) return mitte
  const ruhig = (s: number) => { for (let o = -PROFIL_RUHE_M; o <= PROFIL_RUHE_M; o += 1) if (!passt(s + o)) return false; return true }
  // Abstand von s zum Bereich a … b mindestens PROFIL_MIN_ABSTAND_M (ein Bereich ohne endliche Lage stört nicht)
  const fern = (s: number, a: number, b = a) => !Number.isFinite(a) || !Number.isFinite(b) || Math.max(a - s, s - b, 0) >= PROFIL_MIN_ABSTAND_M - 1e-9
  const frei = (s: number) => d.fgs.every(f => fern(s, f.s)) && d.knoten.every(k => fern(s, k.s))
    && d.inseln.every(i => { const h = Math.max(0, Number.isFinite(i.laenge) ? i.laenge : 0) / 2 + INSEL_VORLAUF_M; return fern(s, i.s - h, i.s + h) })
    && d.haltestellen.every(h => { const l = h.laenge != null && Number.isFinite(h.laenge) && h.laenge > 0 ? h.laenge / 2 : 0; return fern(s, h.s - l, h.s + l) })
  const lo = Math.max(sg.s0 + PROFIL_RAND_M, 0), hi = Math.min(sg.s1 - PROFIL_RAND_M, laenge)
  for (let dd = PROFIL_SCHRITT_M; mitte - dd >= lo || mitte + dd <= hi; dd += PROFIL_SCHRITT_M) {
    for (const s of [mitte - dd, mitte + dd]) if (s >= lo && s <= hi && frei(s) && ruhig(s)) return s
  }
  return mitte
}

// ── Masskette quer ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Drei Stufen von innen nach aussen (wie im Dossier):
//   Ebene 0  die Elemente der Fahrbahn (istFahrbahnTeil, nicht versetzt, endliche Breite > 0) in echter Breite ab Rand B
//            laufend nach Rand A. Geht die Summe nicht auf die Bordweite auf, wird NICHT gestreckt: die Abweichung bleibt
//            sichtbar als letzte Stufe «Rest +0,30» (Summe kleiner, Lücke bis Rand A) bzw. «Rest −0,20» (Summe grösser, die
//            Stufe läuft von der Elementsumme zurück auf Rand A, q1 < q0), art 'rest'. Unter REST_MIN_M kein Rest.
//   Ebene 1  Fahrbahn Bord–Bord (randB … randA) mit ihrer Breite
//   Ebene 2  Trottoirs aussen (randB − b … randB, randA … randA + a) und der ganze Querschnitt; nur Seiten mit bekanntem
//            Trottoir, ohne Trottoir keine Ebene 2. Seit der Browserprüfung 13.11.2026 (Greyerzstrasse) je Seite alle
//            Elemente ausserhalb der Fahrbahn vom Bord nach aussen (aussen.b bzw. aussen.a als Liste, seitenraum), jedes mit
//            Kurzzeichen («Grün 1,70», «Tr 1,80»), der ganze Querschnitt als Summe; eine Zahl gilt wie bisher als Trottoir
// Zahlen mit Komma und zwei Dezimalen («1,50»). Beispiel: VS 1,5 / FS 3 / VS 1,5 bei Bord ±3, Trottoirs 2 und 2,5 →
// Ebene 0: −3…−1,5 «1,50» VS, −1,5…1,5 «3,00» FS, 1,5…3 «1,50» VS; Ebene 1: «6,00»; Ebene 2: «2,00» Tr, «2,50» Tr, «10,50».
// farbe (seit 13.11.2026, Plan «Drei Pläne», P3): Farbe der Stufe im Änderungsplan (rot für Neues und Geändertes), fehlt =
// die Farbe des Plans. alt (seit 13.11.2026, Prüfung Änderungsplan): Breite von heute bei geänderter Breite, nicht mehr im Text
// («1,80 (1,50)» entfällt in der Kette); der Plan zeigt sie als Tooltip, die Kopfzeile in der Kurzbilanz «1,50 → 1,80»
// titel (seit 14.11.2026): Tooltip der Stufe (Rest bzw. Fehlmass gegenüber der verfügbaren Fahrbahn; Bord–Bord, fbTitel)
export interface MassStufe { q0: number; q1: number; text: string; kurz?: string; art?: string; ebene: 0 | 1 | 2; farbe?: string; alt?: number; titel?: string }
// Zusatz je Teil für die Elementkette (seit 13.11.2026, P3): farbe der Stufe, alt = Breite von heute (Breite geändert), als
// MassStufe.alt an die Stufe gehängt
export type MassJeTeil = (t: Teil) => { farbe?: string; alt?: number } | undefined
const REST_MIN_M = 0.005
// Rest bzw. Fehlmass bei einem automatischen Querschnitt bzw. einer automatischen Planung erst ab 0,10 m (seit der
// Browserprüfung 13.11.2026: «Rest +0,01» an der Laubeggstrasse, Bord 9,81 an der Station, verfügbar 9,80 als Median der AV auf
// 0,1 m). Gleich segmentplanung.RUNDUNG_TOLERANZ_M (vermassung.test.ts prüft das); nicht von dort importiert, weil segmentplanung
// über aenderungen dieses Modul lädt (Zirkel). Von Hand gilt weiter REST_MIN_M.
export const REST_RUNDUNG_M = 0.1
// Fehlmass rot wie Neues im Änderungsplan (Bestandsplan.NEU_ROT)
export const FEHLMASS_ROT = '#b91c1c'
// Kurzzeichen je Teilart an der Kette (Grundlage TEIL_LABEL; Record, damit jede neue Teilart ein Kurzzeichen bekommt). Grünstreifen
// seit der Browserprüfung 13.11.2026 «Grün» statt «Gr» (Ebene 2 zeigt jetzt den Seitenraum, «Gr» war zu knapp)
export const TEIL_KURZ: Record<TeilArt, string> = {
  Trottoir: 'Tr', Haltestelle: 'Hst', HaltEinstieg: 'Hst', HaltAbstand: 'HA', Gruen: 'Grün', Parkierung: 'P', Veloabstellplatz: 'ZA',
  Parklet: 'PL', Sicherheitsstreifen: 'SiS', Velostreifen: 'VS', Pfosten: 'Pf', Radweg: 'RW', Trennstreifen: 'TS', Fahrspur: 'FS',
  Gemeinsam: 'Fb', Kernfahrbahn: 'Kern', Velostrasse: 'VStr', Tram: 'Tram', Mittelinsel: 'Insel', FussRadweg: 'FRW',
  Zweirichtungsradweg: 'ZRW', RadwegAbgesetzt: 'RWa', FusswegVelo: 'FW', Umweltspur: 'US',
}
const m2 = (x: number) => numDE(x, 2)
const r3 = (x: number) => Math.round(x * 1000) / 1000
// verfuegbar (seit 14.11.2026, Plan Ablauf Bestand/Planung K8, Entscheid 21): verfügbare Fahrbahn des Segments bei einem Querschnitt von
// heute von Hand. Dann misst die letzte Stufe der Ebene 0 gegen sie statt gegen den Bord an der Station: «Rest 0,20» (Summe kleiner,
// von der Elementsumme bis zur verfügbaren Fahrbahn ab Rand B) bzw. «Fehlmass 0,20» in Rot (Summe grösser, von der verfügbaren
// Fahrbahn bis zur Elementsumme), art 'rest' bzw. 'fehlmass'. Beispiel Greyerzstrasse: Elemente 8,20 m, verfügbar 8,00 m →
// «Fehlmass 0,20» von randB + 8,00 bis randB + 8,20.
// opt (seit der Browserprüfung 13.11.2026): restMin = kleinster Rest bzw. kleinstes Fehlmass, das erscheint (Standard
// REST_MIN_M; beim automatischen Querschnitt bzw. der automatischen Planung REST_RUNDUNG_M, dort ist «Rest +0,01» nur der Unterschied
// zwischen dem Bord an der Station und dem Median); fbTitel = Tooltip der Zahl Bord–Bord (Ebene 1). Die Zahl selbst bleibt örtlich.
export interface SeitenElement { art: TeilArt; breite: number }
export type SeiteAussen = number | null | SeitenElement[]
export interface MassOptionen { restMin?: number; fbTitel?: string }
export function masskette(teile: Teil[], randB: number, randA: number, aussen?: { b: SeiteAussen; a: SeiteAussen }, jeTeil?: MassJeTeil,
  verfuegbar?: number, opt: MassOptionen = {}): MassStufe[] {
  const aus: MassStufe[] = []
  let q = randB
  for (const t of teile) {
    if (!istFahrbahnTeil(t) || t.versetzt || !Number.isFinite(t.breite) || t.breite <= 0) continue
    const z = jeTeil?.(t)
    // Parkierung aus Feldern am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4): erfasste Feldtiefe und angesetzte Breite als Tooltip
    const feld = z?.alt == null ? parkFeldText(t) : ''
    aus.push({ q0: r3(q), q1: r3(q + t.breite), text: m2(t.breite), kurz: TEIL_KURZ[t.art], art: t.art, ebene: 0, ...(z?.farbe ? { farbe: z.farbe } : {}),
               ...(z?.alt != null && Number.isFinite(z.alt) ? { alt: z.alt } : {}), ...(feld ? { titel: feld } : {}) })
    q += t.breite
  }
  const mitV = verfuegbar != null && Number.isFinite(verfuegbar)
  const rest = mitV ? randB + verfuegbar! - q : randA - q
  if (aus.length && Math.abs(rest) >= (opt.restMin ?? REST_MIN_M) - 1e-9) {
    if (!mitV) aus.push({ q0: r3(q), q1: r3(randA), text: `Rest ${rest > 0 ? '+' : '−'}${m2(Math.abs(rest))}`, kurz: 'Rest', art: 'rest', ebene: 0 })
    else {
      const summe = q - randB, titel = `Elemente ${m2(summe)} m, verfügbare Fahrbahn des Segments ${m2(verfuegbar!)} m`
      aus.push(rest > 0 ? { q0: r3(q), q1: r3(q + rest), text: `Rest ${m2(rest)}`, kurz: 'Rest', art: 'rest', ebene: 0, titel }
        : { q0: r3(randB + verfuegbar!), q1: r3(q), text: `Fehlmass ${m2(-rest)}`, kurz: 'Fehlmass', art: 'fehlmass', ebene: 0, farbe: FEHLMASS_ROT, titel })
    }
  }
  aus.push({ q0: randB, q1: randA, text: m2(randA - randB), kurz: 'Fb', art: 'fahrbahn', ebene: 1, ...(opt.fbTitel ? { titel: opt.fbTitel } : {}) })
  // Ebene 2: je Seite die Elemente vom Bord nach aussen, Seite B zuerst, dann der ganze Querschnitt
  const seite = (x: SeiteAussen | undefined): SeitenElement[] => (x == null ? [] : typeof x === 'number' ? (Number.isFinite(x) && x > 0 ? [{ art: 'Trottoir', breite: x }] : [])
    : x.filter(e => Number.isFinite(e.breite) && e.breite > 0))
  const sb = seite(aussen?.b), sa = seite(aussen?.a)
  let qb = randB, qa = randA
  for (const e of sb) { aus.push({ q0: r3(qb - e.breite), q1: r3(qb), text: m2(e.breite), kurz: TEIL_KURZ[e.art], art: e.art, ebene: 2 }); qb -= e.breite }
  for (const e of sa) { aus.push({ q0: r3(qa), q1: r3(qa + e.breite), text: m2(e.breite), kurz: TEIL_KURZ[e.art], art: e.art, ebene: 2 }); qa += e.breite }
  if (sb.length || sa.length) aus.push({ q0: r3(qb), q1: r3(qa), text: m2(qa - qb), art: 'gesamt', ebene: 2 })
  return aus
}

// Tooltip der Zahl Bord–Bord an der Kette (seit der Browserprüfung 13.11.2026): die Zahl bleibt örtlich (Bord an der
// Station, wie im Berner Plandossier), die verfügbare Fahrbahn des Segments steht im Tooltip; ohne sie kein Tooltip.
// Beispiel fbTitel(8, 'Median der AV') → «Bord–Bord örtlich an dieser Stelle (AV); verfügbar im Segment 8,00 m (Median der AV)».
export function fbTitel(verfuegbar: number | undefined, herkunft?: string, ort = 'örtlich an dieser Stelle (AV)'): string | undefined {
  if (verfuegbar == null || !Number.isFinite(verfuegbar)) return undefined
  return `Bord–Bord ${ort}; verfügbar im Segment ${m2(verfuegbar)} m${herkunft ? ` (${herkunft})` : ''}`
}

// ── Seitenraum je Seite für Ebene 2 (seit der Browserprüfung 13.11.2026, Greyerzstrasse) ───────────────────────────────────
// Ebene 2 zeigte nur das Trottoir (Greyerzstrasse, way 46106674, Seite A von innen nach aussen Velostreifen, Grünstreifen 1,70,
// Trottoir 1,80: «Tr 1,80» und gesamt 13,29 statt rund 15,00). Jetzt alle Elemente ausserhalb der Fahrbahn (nicht istFahrbahnTeil,
// nicht versetzt, Breite > 0) je Seite in der Reihenfolge vom Bord nach aussen: Seite B die Teile vor dem ersten Fahrbahnelement
// (umgekehrt), Seite A die nach dem letzten; ohne Fahrbahnelement keine (wie bisher). Trottoir der AV (trAv, je Segment):
//   avZuerst (Bestand)  die AV-Breite ersetzt die Breite des (äussersten) Trottoir-Teils. Liegen auf der Seite Elemente auf
//                       Trottoirniveau oder ein Weg, zieht startAufteilung deren Breite von der AV ab (Parkierung auf dem Trottoir,
//                       Radweg auf der Trottoirfläche); dann gilt die AV-Breite abzüglich dieser Elemente, wenn das näher am Teil
//                       liegt, sonst zählten sie doppelt
//   sonst (Planung)     die Breiten der Teile
// Hat die Seite unter den Teilen weder ein Trottoir noch eine Haltestelle (Wartebereich am Rand statt Trottoir), kommt das
// Trottoir der AV ganz aussen dazu (wie bisher der Rückfall). Beispiel Greyerzstrasse Seite A: Teile …, Velostreifen, Grün 1,70,
// Trottoir 1,85; AV 1,80 → Bestand [Grün 1,70, Trottoir 1,80], Planung [Grün 1,70, Trottoir 1,85].
export function seitenraum(teile: Teil[], trAv: { a?: number | null; b?: number | null } | undefined, avZuerst: boolean): { b: SeitenElement[]; a: SeitenElement[] } {
  const iErst = teile.findIndex(istFahrbahnTeil)
  let iLetzt = iErst
  teile.forEach((t, i) => { if (istFahrbahnTeil(t)) iLetzt = i })
  const roh = { b: iErst < 0 ? [] : teile.slice(0, iErst).reverse(), a: iErst < 0 ? [] : teile.slice(iLetzt + 1) }
  const je = (x: 'a' | 'b'): SeitenElement[] => {
    const xs = roh[x].filter(t => !istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite) && t.breite > 0)
    const aus: SeitenElement[] = xs.map(t => ({ art: t.art, breite: t.breite }))
    const av = trAv?.[x]
    if (av == null || !Number.isFinite(av) || av <= 0) return aus
    const jTr = xs.map(t => t.art).lastIndexOf('Trottoir')
    if (jTr < 0) {
      if (!xs.some(t => t.art === 'Haltestelle')) aus.push({ art: 'Trottoir', breite: av })
      return aus
    }
    if (avZuerst) {
      const auf = xs.reduce((m, t) => m + (t.art !== 'Trottoir' && (t.trottoirniveau || istWeg(t)) ? t.breite : 0), 0)
      const teil = xs[jTr].breite
      aus[jTr] = { art: 'Trottoir', breite: auf > 0 && Math.abs(av - auf - teil) < Math.abs(av - teil) ? av - auf : av }
    }
    return aus.filter(e => e.breite > REST_MIN_M)
  }
  return { b: je('b'), a: je('a') }
}

// Passt die Elementkette an diesem Profil? (seit 13.11.2026, Prüfung Änderungsplan) Die Elemente des Querschnitts gelten je
// Segment, der Bord kommt aus der AV an der Station: an Verengungen (Einmündung, Haltestelle, Insel am Rand) ging die Summe
// nicht auf und die Kette zeigte «Rest −1,71». Die Elementkette (Ebene 0) steht nur, wenn |Bord–Bord − Summe der
// Fahrbahnelemente| ≤ toleranz; sonst nur Bord–Bord und Trottoirs (Ebenen 1 und 2). Ohne Fahrbahnelemente nie.
// Beispiel: Elemente 1,5 + 3 + 3 + 1,5 = 9, Bord ±4,5 → passt; Bord −4,5 … 2,8 (7,3 m) → passt nicht.
export const KETTE_TOLERANZ_M = 0.3
export function kettePasst(teile: Teil[], randB: number, randA: number, toleranz = KETTE_TOLERANZ_M): boolean {
  const fb = teile.filter(t => istFahrbahnTeil(t) && !t.versetzt && Number.isFinite(t.breite) && t.breite > 0)
  if (!fb.length || !Number.isFinite(randA - randB)) return false
  const summe = fb.reduce((s, t) => s + t.breite, 0)
  return Math.abs(randA - randB - summe) <= toleranz + 1e-9
}

// ── Längsmasse ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Parallel zur Achse ausserhalb des Bands (q nach Vorzeichen: Seite A positiv, B negativ), je Seite in Reihen im Abstand
// LAENGS_REIHE_M nach aussen: Reihe 1 Parkierung, Reihe 2 Haltestellen, Reihe 3 Inseln (Seite A, «über dem Band») bzw.
// Abstände FGS – Knoten (Seite B).
//   parkierung   je Parkfeldgruppe und Seite (bestand.parkfeldgruppen, Lücken bis 2 m zusammengefasst): «36,50 · 5 PP»,
//                Parkverbot «Parkverbot 8,00», Zweirad «Zweirad 4,00»
//   insel        Länge um die Inselmitte, «Insel 14,00»
//   haltestelle  nur mit bekannter Länge, um die Haltekante gelegt (die Lage der Kante in der Haltestelle ist offen): «Haltestelle 20,00»
//   fgs-abstand  FGS über die Hauptfahrbahn zum nächsten Knoten, wenn unter FGS_KNOTEN_MAX_M (und nicht am Knoten selbst,
//                unter 0,5 m): «12,5 m zum Knoten»; seit 14.11.2026 ab dem Bordpunkt des FGS auf Seite B (sBord), sonst ab s
// Ohne aussen gilt der Bandrand ±LAENGS_AUSSEN_M.
export interface Laengsmass { s0: number; s1: number; q: number; text: string; grund: 'parkierung' | 'insel' | 'haltestelle' | 'fgs-abstand'; weg?: boolean }
export const FGS_KNOTEN_MAX_M = 30
const LAENGS_REIHE_M = 1.5
const LAENGS_AUSSEN_M = 12
// Platz der drei Reihen ausserhalb von aussen [m] (seit 13.11.2026, D2): der Plan legt aussen so, dass Reihe 3 noch im Band liegt
export const LAENGS_PLATZ_M = 3 * LAENGS_REIHE_M
export function laengsmasse(d: VermassungEingabe): Laengsmass[] {
  const aA = d.aussen?.A ?? LAENGS_AUSSEN_M, aB = d.aussen?.B ?? -LAENGS_AUSSEN_M
  const qVon = (seite: 'A' | 'B', reihe: number) => (seite === 'A' ? aA + reihe * LAENGS_REIHE_M : aB - reihe * LAENGS_REIHE_M)
  const r2 = (x: number) => Math.round(x * 100) / 100
  const aus: Laengsmass[] = []
  // Gruppen unter 1 m (seit 13.11.2026): Felder ausserhalb des Abschnitts, die flaechenAbwickeln auf den Rand (s = 0 bzw. Länge)
  // zusammenschiebt, ergaben «0,00 · 8 PP» am Blattanfang; ohne Länge gibt es nichts zu vermassen
  const zuKurz = (g: { s0: number; s1: number }) => g.s1 - g.s0 < 1
  // Codeprüfung 16.11.2026 (VC40): eine Reihe über das Abschnittsende hinaus endet am Ende; der Text nennt den Teil (die Felderzahl gilt
  // für die ganze Reihe)
  const L = d.laenge
  const zuschneiden = <T extends { s0: number; s1: number }>(g: T): T & { teil: boolean } => {
    if (L == null || !Number.isFinite(L)) return { ...g, teil: false }
    const s0 = Math.max(0, g.s0), s1 = Math.min(L, g.s1)
    return { ...g, s0, s1, teil: s0 > g.s0 + 0.05 || s1 < g.s1 - 0.05 }
  }
  for (const g0 of parkgruppenBeider(d.park)) {
    const g = zuschneiden(g0)
    if (zuKurz(g)) continue
    const l = g.s1 - g.s0
    // «n PP» nur, wenn die Felderzahl aus den Reihen bekannt ist (Bern); sonst nur die Länge (ein Ring ist dort eine ganze Reihe)
    const pp = g.anzahlBekannt ? (g.teil ? ` · Teil einer Reihe von ${g.anzahl} PP` : ` · ${g.anzahl} PP`) : g.teil ? ' · Teil einer Reihe' : ''
    const text = g.art === 'park' ? `${m2(l)}${pp}` : g.art === 'parkverbot' ? `Parkverbot ${m2(l)}${g.teil ? ' (Teil)' : ''}` : `Zweirad ${m2(l)}${g.teil ? ' (Teil)' : ''}`
    aus.push({ s0: g.s0, s1: g.s1, q: qVon(g.seite, 1), text, grund: 'parkierung' })
  }
  // wegfallende Parkfelder (Änderungsplan): «36,50 · − 5 PP», ohne bekannte Anzahl «36,50 · aufgehoben»
  for (const g of parkgruppenBeider(d.parkWeg ?? [])) {
    if (zuKurz(g)) continue
    const l = g.s1 - g.s0
    const text = g.art === 'park' ? `${m2(l)} · ${g.anzahlBekannt ? `− ${g.anzahl} PP` : 'aufgehoben'}` : `${g.art === 'parkverbot' ? 'Parkverbot' : 'Zweirad'} ${m2(l)} · aufgehoben`
    aus.push({ s0: g.s0, s1: g.s1, q: qVon(g.seite, 1), text, grund: 'parkierung', weg: true })
  }
  for (const h of d.haltestellen) {
    if (h.laenge == null || !Number.isFinite(h.laenge) || h.laenge <= 0) continue
    aus.push({ s0: r2(h.s - h.laenge / 2), s1: r2(h.s + h.laenge / 2), q: qVon(h.q < 0 ? 'B' : 'A', 2), text: `Haltestelle ${m2(h.laenge)}`, grund: 'haltestelle' })
  }
  for (const i of d.inseln) {
    if (!Number.isFinite(i.laenge) || i.laenge <= 0) continue
    aus.push({ s0: r2(i.s - i.laenge / 2), s1: r2(i.s + i.laenge / 2), q: qVon('A', 3), text: `Insel ${m2(i.laenge)}`, grund: 'insel' })
  }
  for (const f of d.fgs) {
    if (f.seitenstrasse || !d.knoten.length) continue
    const sF = f.sBord ?? f.s
    const k = d.knoten.reduce((b, x) => (Math.abs(x.s - sF) < Math.abs(b.s - sF) ? x : b))
    const dist = Math.abs(k.s - sF)
    if (dist < 0.5 || dist >= FGS_KNOTEN_MAX_M) continue
    aus.push({ s0: r2(Math.min(sF, k.s)), s1: r2(Math.max(sF, k.s)), q: qVon('B', 3), text: `${numDE(dist, 1)} m zum Knoten`, grund: 'fgs-abstand' })
  }
  return aus.sort((x, y) => x.s0 - y.s0)
}
