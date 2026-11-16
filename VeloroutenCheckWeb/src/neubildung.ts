// ── Abschnitte neu bilden, Eingaben behalten (seit 11.11.2026) ────────────────────────────────────────────
// Ändert man nach dem Übernehmen einen Wert je Segment (SegmentTabelle, Cand.hand), stimmen die Abschnitte nicht mehr:
// zwei können zu einem werden oder einer zerfällt. Bis dahin half nur «neu übernehmen», und alle Eingaben in den
// Abschnitten gingen verloren. Hier werden die Abschnitte aus den Segmenten neu gebildet (candsToSections) und je neuem
// Abschnitt die Eingaben des alten Abschnitts übernommen, der ihn am längsten überdeckt (Träger): von Hand gesetzte,
// gemessene oder bestätigte Werte, die Planung, der Querschnitt von heute, Haltestelle, Trottoirs von Hand usw.
// Automatische Werte kommen frisch aus den Segmenten. Eingaben anderer alter Abschnitte, die im neuen aufgehen, gehen
// verloren und werden gemeldet (verloren), nicht stillschweigend verworfen. Abschnitte von Hand (ohne Segmente) bleiben.
import type { Cand } from './VeloMap'
import type { Stadt } from './fuehrungsform'
import { candsToSections, gegenVon, tauscheSeiten, teileUmkehren, type Section, type Quelle } from './strecke'
import { haltMessungenVerteilen } from './haltestelleGemessen'
import { fgsHandVerteilen } from './fgsHand'

const EIGEN: Quelle[] = ['manuell', 'gemessen', 'bestaetigt']
const eigen = (q?: Quelle) => !!q && EIGEN.includes(q)
// Abschnittsfelder mit Herkunft, die der Nutzer gesetzt haben kann (wie fallDatei.AUTO, dazu die Fahrbahnbreite)
const MIT_QUELLE = ['dtv', 'speed', 'ist', 'breite', 'routentyp', 'oevAngebot', 'tram', 'strassentyp', 'richtung', 'parkenRechts', 'oevTakt', 'tempoRegime', 'fahrbahnbreite'] as const
const SEITE_MIT_QUELLE = ['ist', 'breite', 'parkenRechts', 'oevTakt'] as const
// Felder ohne Herkunft, die nur der Nutzer setzt (Seite A und B)
const SEITE_EINGABE = ['parkenSicherheitsstreifen', 'haltestellentyp', 'haltestelleBreite', 'ohneHaltestelle', 'abweichung'] as const
// Abschnittsfelder ohne Herkunft, die nur der Nutzer setzt (oder die aus seinen Eingaben entstehen)
// heuteStand (seit 14.11.2026): Fingerabdruck des Bestands je Segment bei «Heute stimmt»; der frühere Querschnitt von heute des Abschnitts
// (querschnittHeute) entfällt (Entscheid 6, Querschnitt nur noch je Segment)
const EINGABE = ['zrw', 'haltestellenbereich', 'haltestellenbereichNein', 'aufteilung', 'gesamtbreite', 'heuteBestaetigt', 'heuteStand',
  'hsTypAngenommen', 'e5Auswahl', 'e5Bestaetigt', 'feldAuswahl', 'fussnetzGeoportal', 'regimeText', 'segmentPlanung'] as const
// Planung je Segment (seit 12.11.2026): gehört dem Segment, nicht dem Abschnitt. Sie wird darum von ALLEN alten Abschnitten
// eingesammelt und folgt dem Segment in den neuen Abschnitt (segmentPlanungSammeln); verloren ist ein Eintrag nur, wenn sein
// Segment in keinem neuen Abschnitt landet.
type Wahl = NonNullable<Section['segmentPlanung']>
/** Codeprüfung 16.11.2026 (VC2): läuft das Segment id im Abschnitt s gegen Seite A (candsGegenA)? */
const gegenIn = (s: Section, id: number) => (s.candsGegenA ?? []).includes(id)
// Planung je Segment: liegt Seite A für das Segment im neuen Abschnitt auf der anderen Strassenseite als im alten, wird sie gespiegelt
// (Teile umgekehrt wie bei «Seiten tauschen»); sonst lag sie nach dem Dazuwählen eines Segments seitenverkehrt
function segmentPlanungSammeln(alt: Section[], traeger: Section | undefined, ids: Set<number>, neu0?: Section): Wahl | undefined {
  const neu: Wahl = {}
  // Träger zuletzt: bei doppelten Einträgen (sollte nicht vorkommen) gilt seiner
  for (const s of [...alt.filter(x => x !== traeger), ...(traeger ? [traeger] : [])])
    for (const [id, w] of Object.entries(s.segmentPlanung ?? {})) if (ids.has(Number(id))) {
      const kippt = !!neu0 && gegenIn(s, Number(id)) !== gegenIn(neu0, Number(id))
      neu[Number(id)] = kippt && w.aufteilung ? { ...w, aufteilung: { ...w.aufteilung, teile: teileUmkehren(w.aufteilung.teile) } } : w
    }
  return Object.keys(neu).length ? neu : undefined
}

const gleich = (a: unknown, b: unknown) => a === b || (typeof a === 'number' && typeof b === 'number' && Number.isNaN(a) && Number.isNaN(b))
  || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b))
/** Hat der Abschnitt Eingaben, die beim Neubilden verloren gehen? Nicht verloren ist, was
 *  - das Segment selbst liefert (frisch: derselbe Abschnitt neu aus seinen Segmenten; ein Handwert am Segment ersetzt den
 *    alten Wert bewusst), oder
 *  - der Abschnitt, in dem er aufgeht (ziel), ohnehin gleich trägt (z. B. eine Kopie aus einem früheren Zerfall). */
//  neueIds: Segmente, die in irgendeinem neuen Abschnitt liegen (ihre Planung je Segment geht mit; ohne Angabe nur, was das
//  Ziel gleich trägt)
export function hatEigeneEingaben(s: Section, frisch?: Section, ziel?: Section, neueIds?: Set<number>): boolean {
  const ausSegment = (k: (typeof MIT_QUELLE)[number]) => !!frisch && (frisch.quelle[k] === 'manuell' || (frisch.quelle[k] === s.quelle[k] && gleich(frisch[k], s[k])))
  const imZiel = (k: (typeof MIT_QUELLE)[number]) => !!ziel && ziel.quelle[k] === s.quelle[k] && gleich(ziel[k], s[k])
  if (MIT_QUELLE.some(k => eigen(s.quelle[k]) && !ausSegment(k) && !imZiel(k))) return true
  const fg = frisch?.gegen, zg = ziel?.gegen
  const seiteGleich = (g: Section['gegen'], k: (typeof SEITE_MIT_QUELLE)[number]) => !!g && g.quelle[k] === s.gegen!.quelle[k] && gleich(g[k], s.gegen![k])
  if (s.gegen && SEITE_MIT_QUELLE.some(k => eigen(s.gegen!.quelle[k]) && !seiteGleich(fg, k) && !seiteGleich(zg, k))) return true
  for (const seite of ['a', 'b'] as const) {
    const x = seite === 'a' ? s : s.gegen, z = seite === 'a' ? ziel : ziel?.gegen ?? ziel
    if (!x) continue
    if (x.parkenSicherheitsstreifen && !z?.parkenSicherheitsstreifen) return true
    const f = seite === 'a' ? frisch : frisch?.gegen ?? frisch
    if (x.haltestellentyp !== 'keine' && z?.haltestellentyp !== x.haltestellentyp && f?.haltestellentyp !== x.haltestellentyp) return true
    if (x.ohneHaltestelle && !z?.ohneHaltestelle) return true
    if (x.abweichung !== undefined && z?.abweichung !== x.abweichung) return true
  }
  if (s.trottoirQuelle === 'manuell' && !(ziel?.trottoirQuelle === 'manuell' && gleich(ziel.trottoir, s.trottoir))) return true
  if (Object.entries(s.segmentPlanung ?? {}).some(([id, w]) => !neueIds?.has(Number(id)) && !gleich(ziel?.segmentPlanung?.[Number(id)], w))) return true
  return EINGABE.some(k => k !== 'segmentPlanung' && s[k] !== undefined && s[k] !== false && !gleich(ziel?.[k], s[k]))
}

// Codeprüfung 16.11.2026 (VC6): vorher = derselbe Abschnitt frisch aus den Segmenten VOR der Änderung. Trägt der alte Abschnitt einen
// Wert, den schon die Segmente vorher lieferten (gleicher Wert, gleiche Herkunft), stammt er aus dem Segment und ist keine Eingabe am
// Abschnitt: er wird durch den frischen Wert ersetzt. Vorher blieb eine zweite Messung, ein zweiter Haltestellentyp oder ein
// zurückgenommener Handwert am Segment im Abschnitt hängen. Ein Wert «gemessen» am Segment ersetzt den alten wie «manuell».
const vomSegment = (q?: Quelle) => q === 'manuell' || q === 'gemessen'
function eingabenUebernehmen(frisch: Section, alt: Section, vorher?: Section): Section {
  // Kennung des Trägers behalten: offene Reiter, Planungsansicht und Bestandesplan hängen an ihr
  const neu: Section = { ...frisch, id: alt.id, quelle: { ...frisch.quelle } }
  const ausVorher = (k: (typeof MIT_QUELLE)[number]) => !!vorher && vorher.quelle[k] === alt.quelle[k] && gleich(vorher[k], alt[k])
  const vg = vorher ? (vorher.gegen ?? vorher) : undefined
  const ausVorherB = (k: (typeof SEITE_MIT_QUELLE)[number]) => !!vg && !!alt.gegen && vg.quelle[k] === alt.gegen.quelle[k] && gleich(vg[k], alt.gegen[k])
  // Ein Wert von Hand AM SEGMENT (frisch «manuell»: Segmenttabelle, Querschnitt von heute) ersetzt den alten Wert bewusst (wie
  // hatEigeneEingaben, ausSegment). Seit 14.11.2026: bis dahin blieb der alte Wert «manuell» des Abschnitts stehen, und eine zweite
  // Änderung am Segment (etwa eine andere Breite des Velostreifens) kam nicht mehr im Abschnitt und in der Note an
  for (const k of MIT_QUELLE) if (eigen(alt.quelle[k]) && !vomSegment(frisch.quelle[k]) && !ausVorher(k)) { Object.assign(neu, { [k]: alt[k] }); neu.quelle[k] = alt.quelle[k] }
  // Seitenfelder nur, wenn der alte Abschnitt sie gesetzt hat (nicht der Leerwert): ein Haltestellentyp vom Segment bleibt sonst
  const gesetzt = (k: (typeof SEITE_EINGABE)[number], v: unknown) => v !== undefined && !(k === 'haltestellentyp' && v === 'keine')
    && !(k === 'haltestelleBreite' && typeof v === 'number' && Number.isNaN(v)) && v !== false
  for (const k of SEITE_EINGABE) if (gesetzt(k, alt[k]) && !(vorher && gleich(vorher[k], alt[k]))) Object.assign(neu, { [k]: alt[k] })
  // Seite B: eigene Werte des alten Abschnitts, wo der neue beide Seiten erfasst
  if (alt.gegen && neu.richtung === 'beide') {
    const g = { ...(neu.gegen ?? gegenVon(neu)), quelle: { ...(neu.gegen?.quelle ?? {}) } }
    let geaendert = false
    const fq = (frisch.gegen ?? frisch).quelle
    for (const k of SEITE_MIT_QUELLE) if (eigen(alt.gegen.quelle[k]) && !vomSegment(fq[k]) && !ausVorherB(k)) { Object.assign(g, { [k]: alt.gegen[k] }); g.quelle[k] = alt.gegen.quelle[k]; geaendert = true }
    for (const k of SEITE_EINGABE) if (gesetzt(k, alt.gegen[k]) && alt.gegen[k] !== (frisch.gegen ?? frisch)[k] && !(vg && gleich(vg[k], alt.gegen[k]))) { Object.assign(g, { [k]: alt.gegen[k] }); geaendert = true }
    if (geaendert || neu.gegen) neu.gegen = g
  }
  if (alt.trottoirQuelle === 'manuell' && alt.trottoir) { neu.trottoir = alt.trottoir; neu.trottoirQuelle = 'manuell' }
  for (const k of EINGABE) if (alt[k] !== undefined) Object.assign(neu, { [k]: alt[k] })
  return neu
}

// Werte aus der AV bzw. dem Luftbild und den Höhendaten, die die App beim Öffnen der Planung nachlädt (App.planAvZeigen)
const AV_FELDER = ['parkTiefe', 'parkVersetzt', 'zweirad', 'markierung', 'mittelstreifen', 'haltestelleninsel', 'steigung'] as const   // Mittelinsel: App.segmentHandSetzen rechnet sie aus der AV neu
function avWerteUebernehmen(neu: Section, alt: Section) {
  for (const k of AV_FELDER) if (neu[k] === undefined && alt[k] !== undefined) Object.assign(neu, { [k]: alt[k] })
  if (alt.quelle.fahrbahnbreite === 'av' && !eigen(neu.quelle.fahrbahnbreite)) { neu.fahrbahnbreite = alt.fahrbahnbreite; neu.quelle.fahrbahnbreite = 'av' }
  if (alt.trottoirQuelle === 'av' && alt.trottoir && neu.trottoirQuelle !== 'manuell') { neu.trottoir = alt.trottoir; neu.trottoirQuelle = 'av' }
}

export interface Neubildung { sections: Section[]; verloren: { nr: number; label?: string }[] }

//  candsVorher (VC6): die Segmente vor der Änderung; ihre frischen Abschnitte zeigen, welche Werte des alten Abschnitts aus den Segmenten
//  stammen (siehe eingabenUebernehmen). Ohne Angabe wie bis dahin
export function abschnitteNeuBilden(alt: Section[], cands: Cand[], city: Stadt, candsVorher?: Cand[]): Neubildung {
  const lenVon = new Map(cands.map(c => [c.id, c.len]))
  const frischListe = candsToSections(cands, city)
  const vorherListe = candsVorher ? candsToSections(candsVorher, city) : []
  const schluessel = (s: Section) => [...(s.candIds ?? [])].sort((a, b) => a - b).join(',')
  const vorherVon = new Map(vorherListe.map(v => [schluessel(v), v]))
  const vonKarte = alt.map((s, i) => ({ s, nr: i + 1 })).filter(x => x.s.candIds?.length)
  const vonHand = alt.filter(s => !s.candIds?.length)
  const benutzt = new Set<number>(), verloren: Neubildung['verloren'] = []
  const traegerVon: ({ nr: number; len: number } | undefined)[] = []
  const sections = frischListe.map((frisch, i) => {
    const ids = new Set(frisch.candIds ?? [])
    // Träger: der alte Abschnitt mit der grössten gemeinsamen Länge
    const ueberdeckung = vonKarte.map(x => ({ x, len: (x.s.candIds ?? []).filter(id => ids.has(id)).reduce((m, id) => m + (lenVon.get(id) ?? 0), 0) }))
      .filter(u => u.len > 0).sort((a, b) => b.len - a.len)
    const traeger = ueberdeckung[0]?.x
    if (!traeger) return frisch
    benutzt.add(traeger.nr)
    traegerVon[i] = { nr: traeger.nr, len: ueberdeckung[0].len }
    // VC2 (Codeprüfung 16.11.2026): der neue Abschnitt behält die Seite A des Trägers. Läuft das längste gemeinsame Segment im frischen
    // Abschnitt anders zur Seite A als im Träger (die Streckenrichtung kippt, etwa nach dem Dazuwählen eines Segments am anderen Ende,
    // oder der Träger war mit «Seiten tauschen» gedreht), wird der frische Abschnitt gedreht, bevor die Eingaben übernommen werden
    const gemeinsam = (traeger.s.candIds ?? []).filter(id => ids.has(id)).sort((a, b) => (lenVon.get(b) ?? 0) - (lenVon.get(a) ?? 0))[0]
    const basis = gemeinsam !== undefined && gegenIn(frisch, gemeinsam) !== gegenIn(traeger.s, gemeinsam) ? tauscheSeiten(frisch) : frisch
    // derselbe Abschnitt vor der Änderung (gleiche Segmente wie der Träger) und gleich zur Seite A ausgerichtet wie der Träger
    const v0 = vorherVon.get(schluessel(traeger.s))
    const vorher = v0 && gemeinsam !== undefined && gegenIn(v0, gemeinsam) !== gegenIn(traeger.s, gemeinsam) ? tauscheSeiten(v0) : v0
    const neu = eingabenUebernehmen(basis, traeger.s, vorher)
    // VC23: dieselben Segmente wie der Träger → die aus der AV nachgeladenen Werte des Trägers gelten weiter (sie hängen nur an der
    // Geometrie der Segmente; der frische Abschnitt hat sie nicht, und das Nachladen lief nicht neu, weil die AV je Segment vollständig ist)
    if (schluessel(traeger.s) === schluessel(frisch)) avWerteUebernehmen(neu, traeger.s)
    const wahl = segmentPlanungSammeln(vonKarte.map(x => x.s), traeger.s, ids, neu)
    if (wahl) neu.segmentPlanung = wahl; else delete neu.segmentPlanung
    return neu
  })
  // Kennung (seit 14.11.2026, Browserprüfung X8): zerfällt ein Abschnitt, behält nur der neue Abschnitt mit der grössten Überdeckung
  // die Kennung des Trägers, die übrigen ihre frische. Vorher trugen beide Teile dieselbe Kennung: doppelte Keys in der Liste, und
  // Reiter, Bestand und Bestandesplan des zweiten Teils hingen am ersten (Kirchenfeldstrasse, Tempo eines Segments geändert)
  const bester = new Map<number, number>()
  traegerVon.forEach((t, i) => { if (!t) return; const j = bester.get(t.nr); if (j === undefined || t.len > traegerVon[j]!.len) bester.set(t.nr, i) })
  sections.forEach((s, i) => { const t = traegerVon[i]; if (t && bester.get(t.nr) !== i) s.id = frischListe[i].id })
  const neueIds = new Set(frischListe.flatMap(f => f.candIds ?? []))
  // Gemessene Haltestellenmarkierungen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): wie die Planung je Segment von ALLEN alten
  // Abschnitten eingesammelt; jede geht an den neuen Abschnitt, dessen Achse ihre Mitte trägt (haltMessungenVerteilen). Trägt keiner
  // sie, ist sie verloren und wird mit ihrem alten Abschnitt gemeldet
  const halt = haltMessungenVerteilen(vonKarte.map(x => x.s), sections, cands)
  sections.forEach((s, i) => { if (halt.je[i].length) s.haltestellenGemessen = halt.je[i]; else delete s.haltestellenGemessen })
  // Fussgängerstreifen von Hand (seit 14.11.2026, Plan AV-Geometrie A5): ebenso von allen alten Abschnitten an den neuen, dessen Achse ihre
  // Mitte trägt (fgsHand.fgsHandVerteilen); trägt keiner sie, ist die Angabe verloren und wird mit ihrem alten Abschnitt gemeldet
  const fgs = fgsHandVerteilen(vonKarte.map(x => x.s), sections, cands)
  sections.forEach((s, i) => { if (fgs.je[i].length) s.fgsHand = fgs.je[i]; else delete s.fgsHand })
  // Alte Abschnitte mit Eingaben, die keinen neuen tragen: ihre Eingaben sind weg
  for (const x of vonKarte) {
    if (benutzt.has(x.nr)) continue
    const eigene = cands.filter(c => x.s.candIds!.includes(c.id)).map(c => ({ ...c, selected: true }))
    const frisch = eigene.length ? candsToSections(eigene, city) : []
    const ids = new Set(x.s.candIds)
    const ziel = sections.map((n, i) => ({ n, len: (frischListe[i].candIds ?? []).filter(id => ids.has(id)).reduce((m, id) => m + (lenVon.get(id) ?? 0), 0) }))
      .filter(u => u.len > 0).sort((a, b) => b.len - a.len)[0]?.n
    if (hatEigeneEingaben(x.s, frisch.length === 1 ? frisch[0] : undefined, ziel, neueIds)) verloren.push({ nr: x.nr, label: x.s.label })
  }
  for (const k of [...halt.verloren, ...fgs.verloren]) {
    const x = vonKarte[k - 1]
    if (x && !verloren.some(v => v.nr === x.nr)) verloren.push({ nr: x.nr, label: x.s.label })
  }
  verloren.sort((a, b) => a.nr - b.nr)
  return { sections: [...sections, ...vonHand], verloren }
}
