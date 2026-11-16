// ── Bestandesplan: Abwicklung des Abschnitts (seit 12.11.2026) ───────────────────────────────────────────
// Der Abschnitt wird entlang seiner Achse abgewickelt: s = Stationierung [m] ab dem Anfang in Richtung der Seite A,
// q = Querabstand zur Achse [m], positiv rechts (Seite A), negativ links (Seite B). Flächen der AV, Parkfelder und Punkte
// aus OSM werden Punkt für Punkt in (s, q) abgebildet; in Kurven verzerrt das die Flächen etwas, für einen Strassenplan
// im Massstab 1:200 bis 1:500 ist das unerheblich. Reine Rechnung ohne Browser (bestand.test.ts).
import type { P } from './lv95'
import type { ParkAmBord } from './parkAmBord'

export interface Abwicklung {
  laenge: number                 // Länge der Achse [m]
  grenzen: number[]              // Stationierung der Segmentgrenzen: [0, Ende Segment 1, …, Länge]
  achse: P[]                     // zusammenhängende Achse (LV95)
  station: (p: P) => { s: number; q: number; d: number }   // Lage eines Punkts: s, q und sein Abstand d zur Achse
  punkt: (s: number, q: number) => P                       // umgekehrt: Punkt in LV95 (für Masslinien, Nordpfeil)
  richtung: (s: number) => P                               // Einheitsvektor der Achse bei s in LV95 (seit 13.11.2026 abends, für den FGS-Baustein)
  // wie station, aber hinter den Enden auf der verlängerten ersten bzw. letzten Teilstrecke (s < 0 bzw. s > Länge, q senkrecht dazu)
  // statt auf das Ende geklemmt (seit 13.11.2026, Plan AV-Geometrie A0); für die Abwicklung der Flächen
  stationFrei?: (p: P) => { s: number; q: number; d: number }
}

// achsen: die Segmente in Streckenrichtung, je in Richtung der Seite A, aneinander anschliessend (App.avAchsen(s, true))
export function abwicklung(achsenRoh: P[][]): Abwicklung {
  // Läuft die Seite A gegen die Streckenrichtung (Einbahn), sind die Segmente einzeln gedreht, ihre Reihenfolge aber noch die
  // der Strecke: dann die Reihenfolge umkehren, damit die Achse zusammenhängt
  const d = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const l0 = achsenRoh[0], l1 = achsenRoh[1]
  const umgekehrt = !!l0 && !!l1 && l0.length > 0 && l1.length > 0 && d(l0[l0.length - 1], l1[0]) > d(l0[0], l1[l1.length - 1])
  const achsen = umgekehrt ? [...achsenRoh].reverse() : achsenRoh
  const achse: P[] = [], grenzen: number[] = [0], st: number[] = [0]
  let laenge = 0
  for (const l of achsen) {
    for (const p of l) {
      const e = achse[achse.length - 1]
      if (!e) { achse.push(p); continue }
      const d = Math.hypot(e[0] - p[0], e[1] - p[1])
      if (d > 0.05) { achse.push(p); laenge += d; st.push(laenge) }
    }
    grenzen.push(laenge)
  }
  const station = (c: P) => {
    let best = Infinity, s = 0, q = 0
    for (let i = 1; i < achse.length; i++) {
      const a = achse[i - 1], b = achse[i], de = b[0] - a[0], dn = b[1] - a[1], ll = de * de + dn * dn
      if (ll < 1e-9) continue
      const len = Math.sqrt(ll)
      const u = Math.max(0, Math.min(1, ((c[0] - a[0]) * de + (c[1] - a[1]) * dn) / ll))
      const fx = a[0] + u * de, fy = a[1] + u * dn
      const d = Math.hypot(c[0] - fx, c[1] - fy)
      if (d < best) {
        best = d; s = st[i - 1] + u * len
        // rechts der Richtung = positiv (Kreuzprodukt Richtung × (c − a) < 0)
        const kreuz = de * (c[1] - a[1]) - dn * (c[0] - a[0])
        q = kreuz < 0 ? d : -d
      }
    }
    return { s, q, d: best }
  }
  const punkt = (s: number, q: number): P => {
    const sc = Math.max(0, Math.min(laenge, s))
    let i = 1
    while (i < st.length - 1 && st[i] < sc) i++
    const a = achse[i - 1], b = achse[i], len = Math.max(1e-9, st[i] - st[i - 1])
    const u = (sc - st[i - 1]) / len, de = (b[0] - a[0]) / len, dn = (b[1] - a[1]) / len
    // rechts der Richtung: (dn, -de)
    return [a[0] + u * (b[0] - a[0]) + q * dn, a[1] + u * (b[1] - a[1]) - q * de]
  }
  // Richtung der Achse an der Station s (Abschnitt, in dem s liegt); ohne Länge Ost
  const richtung = (s: number): P => {
    const sc = Math.max(0, Math.min(laenge, s))
    let i = 1
    while (i < st.length - 1 && st[i] < sc) i++
    const a = achse[i - 1], b = achse[i]
    if (!a || !b) return [1, 0]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    return len > 1e-9 ? [(b[0] - a[0]) / len, (b[1] - a[1]) / len] : [1, 0]
  }
  // Verlängerte Achse an den Enden (Plan AV-Geometrie A0, Befund Aegertenstrasse way 4862752): station klemmt einen Punkt hinter dem
  // Anfang auf s 0 und misst q als Abstand zum Endpunkt. Ein Eckpunkt einer langen AV-Fläche 100 m hinter dem Ende kam so auf s 0 mit
  // q ≈ 100; die gerade Bordkante zwischen ihm und einem Eckpunkt im Abschnitt erschien schräg, und der Rand lief gegen das Ende
  // auseinander (4,50 → 3,42 m über 24 m). Hier liegt er auf der verlängerten Teilstrecke: s −100, q wie neben der Achse.
  // Beispiel Achse (0,0)–(100,0): Punkt (−20, −4) → s −20, q 4; Punkt (130, 3) → s 130, q −3; Punkt (50, 2) wie station.
  const ende = (i0: number, i1: number) => {
    const a = achse[i0], b = achse[i1]
    if (!a || !b) return null
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    return len > 1e-9 ? { a, de: (b[0] - a[0]) / len, dn: (b[1] - a[1]) / len } : null
  }
  const anfang = ende(0, 1), schluss = ende(achse.length - 2, achse.length - 1)
  const stationFrei = (c: P) => {
    const x = station(c)
    const quer = (e: { a: P; de: number; dn: number }) => -(e.de * (c[1] - e.a[1]) - e.dn * (c[0] - e.a[0]))
    if (anfang && x.s <= 1e-9) {
      const t = (c[0] - anfang.a[0]) * anfang.de + (c[1] - anfang.a[1]) * anfang.dn
      if (t < 0) { const q = quer(anfang); return { s: t, q, d: Math.abs(q) } }
    }
    if (schluss && x.s >= laenge - 1e-9) {
      const b = achse[achse.length - 1]
      const t = (c[0] - b[0]) * schluss.de + (c[1] - b[1]) * schluss.dn
      if (t > 0) { const q = quer(schluss); return { s: laenge + t, q, d: Math.abs(q) } }
    }
    return x
  }
  return { laenge, grenzen, achse, station, punkt, richtung, stationFrei }
}

export type SQ = [number, number]
// lv (seit 13.11.2026): dieselben Ringe in LV95, für den lagetreuen Plan. Abgewickelt und zurück verzerrt ein Punkt an der
// Aussenseite eines Knicks (er fällt auf die Normale des Achspunkts); lagetreu zeichnet darum die Lage selbst.
// amBord (seit 14.11.2026, Plan AV-Geometrie A4): bei Parkfeldern Seite, Lage und Parkregel am AV-Bord (parkAmBord.ts); fehlt es (ohne
// AV-Bord, andere Flächen), gelten Seite und Lage wie bisher aus (s, q)
export interface PlanFlaeche { art: string; ringe: SQ[][]; lv?: P[][]; anzahl?: number; amBord?: ParkAmBord }   // anzahl: Parkfelder der Reihe (Bern ANZAHL_PARKFELDER), für «n PP»

// Flächen (AV, Parkfelder) abwickeln; nur Ringe, die wenigstens teilweise im Band |q| ≤ maxQ und 0 ≤ s ≤ Länge liegen.
// Punkte weit neben der Achse (über maxQ·2) werden abgeschnitten, damit grosse Flächen (Plätze) den Plan nicht sprengen.
// Seit 13.11.2026 (Plan AV-Geometrie A0) über die verlängerte Achse (stationFrei): Eckpunkte hinter den Enden behalten ihre Lage
// (s < 0 bzw. s > Länge) statt auf das Ende geschoben zu werden; ein Ring zählt, wenn sein Umriss das Band überdeckt (nicht nur,
// wenn ein Eckpunkt darin liegt: die Strassenfläche eines Teilstücks hat ihre Ecken oft alle ausserhalb). Der Plan schneidet am Band.
/** zugabe: Ringe zählen, wenn sie bis so weit vor bzw. hinter dem Abschnitt reichen (1 m für die Zeichnung; für das Bordmodell
 *  ENDE_ZUGABE_M, planBord.ts, damit es den Bord hinter einer Mündung am Abschnittsende sieht) */
export function flaechenAbwickeln<T extends { ringe: P[][]; anzahl?: number; amBord?: ParkAmBord }>(flaechen: T[], art: (f: T) => string, ab: Abwicklung, maxQ = 25,
  zugabe = 1): PlanFlaeche[] {
  const aus: PlanFlaeche[] = []
  for (const f of flaechen) {
    const ringe: SQ[][] = [], lv: P[][] = []
    for (const r of f.ringe) {
      if (r.length < 3) continue
      const pts = r.map(p => (ab.stationFrei ?? ab.station)(p))
      let s0 = Infinity, s1 = -Infinity, q0 = Infinity, q1 = -Infinity
      for (const x of pts) { s0 = Math.min(s0, x.s); s1 = Math.max(s1, x.s); q0 = Math.min(q0, x.q); q1 = Math.max(q1, x.q) }
      const drin = s0 <= ab.laenge + zugabe && s1 >= -zugabe && q0 <= maxQ && q1 >= -maxQ
      if (!drin) continue
      ringe.push(pts.map(x => [x.s, Math.max(-2 * maxQ, Math.min(2 * maxQ, x.q))] as SQ))
      lv.push(r)
    }
    if (ringe.length) aus.push({ art: art(f), ringe, lv, ...(f.anzahl != null ? { anzahl: f.anzahl } : {}), ...(f.amBord ? { amBord: f.amBord } : {}) })
  }
  return aus
}

// Fahrbahnränder je Station: links und rechts der Achse der Bord, alle schrittM. Gerechnet auf den AUSSENRINGEN der
// abgewickelten Strassenflächen (ringe[0]; Löcher sind Verkehrsinseln, die wie bei der Fahrbahnbreite überquert werden;
// Stossstellen benachbarter Strassenflächen zählen nicht als Rand): von der Achse aus nach aussen gesucht, bis der Punkt in
// keiner Strassenfläche mehr liegt, der Übergang durch Halbierung auf 1 cm. null, wo die Achse nicht auf Strasse liegt oder
// bis maxQ kein Rand kommt. Danach je Seite geglättet (randGlaetten, seit 12.11.2026): Einmündungen und Lücken interpoliert; null
// bleibt nur, wo die Seite auf dem ganzen Abschnitt keinen Bord hat.
const imRing = (p: SQ, r: SQ[]): boolean => {
  let drin = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i], b = r[j]
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) drin = !drin
  }
  return drin
}
// Fahrbahnrand je Station; einmuendung (seit 12.11.2026): an dieser Station ist der Rand der Seite geglättet (Einmündung oder
// Lücke), der Plan setzt dort keine Trottoir-Masslinie und zeichnet den Rand gestrichelt
export interface Rand { s: number; links: number | null; rechts: number | null; einmuendung?: { links?: boolean; rechts?: boolean } }
// Glättung an Einmündungen (seit 12.11.2026): an einer Seitenstrasse findet die Suche keinen Bord, der Rand liegt erst weit
// draussen in der Seitenstrasse (z. B. q −7 → −20 m) oder fehlt (null). Bänder und Ränder sprangen dort als spitzes Dreieck in
// die Seitenstrasse. Ein Rand gilt als Einmündung/Lücke, wenn er mehr als EINM_M nach aussen vom Median der Ränder derselben
// Seite im Umkreis ±EINM_UMKREIS_M abweicht (nur Stationen mit Rand) oder null ist; er wird zwischen dem letzten und nächsten
// gültigen Rand linear interpoliert, an den Enden fortgeschrieben. Die Strecke läuft so gerade durch, als ginge der Bord
// durch; die Seitenstrasse bleibt als AV-Fläche und Knoten-Stummel sichtbar. Beispiel: Ränder −5, −5, −20, −5, −5 → −20 ist
// 15 m aussen vom Median −5, wird −5. Nach innen (Engstelle, Insel am Rand) wird nicht geglättet.
const EINM_M = 1.0
const EINM_UMKREIS_M = 20
// Annahme (Hinweis des Nutzers 16.11.2026): Randstrecke in einer Einmündung bis zu dieser Länge, die mehr als INSEL_SPITZE_AUSSEN_M
// ausserhalb der Linie zwischen den Bordstellen davor und danach liegt, ist eine Inselspitze
const INSEL_SPITZE_MAX_M = 8
// Annahme (Hinweis des Nutzers 16.11.2026): Ausweitung neben einer Einmündung, ab der ein Punkt zu ihr zählt (Ausrundung der Ecke)
const EINM_RAND_M = 0.1
const EINM_RAND_MAX_M = 8
const INSEL_SPITZE_AUSSEN_M = 0.2
// Seit 13.11.2026 abends mit 1 m statt 5 m Abtastung (fahrbahnraender): die Schwellen bleiben (Umkreis ±20 m, 1 m nach aussen),
// sie sind in Metern gerechnet und hängen nicht vom Schritt ab; der Umkreis wird über die sortierten Stationen als Fenster
// geschoben (bei 600 Stationen sonst 360 000 Vergleiche je Seite). Eine Einmündung bis rund 20 m Breite bleibt unter der Hälfte
// des Umkreises (41 Stationen) und wird erkannt; eine kurze Trottoirnase liegt nach innen und bleibt als Engstelle stehen.
function randGlaetten(roh: Rand[], seite: 'links' | 'rechts'): { wert: (number | null)[]; einm: boolean[] } {
  const n = roh.length
  const abs = roh.map(r => (r[seite] == null ? null : Math.abs(r[seite]!)))
  let lo = 0, hi = 0
  const gueltig = abs.map((a, i) => {
    if (a == null) return false
    while (lo < n && roh[lo].s < roh[i].s - EINM_UMKREIS_M - 1e-9) lo++
    if (hi < i) hi = i
    while (hi + 1 < n && roh[hi + 1].s <= roh[i].s + EINM_UMKREIS_M + 1e-9) hi++
    const um: number[] = []
    for (let j = lo; j <= hi; j++) if (abs[j] != null) um.push(abs[j]!)
    um.sort((x, y) => x - y)
    const m = um.length % 2 ? um[(um.length - 1) / 2] : (um[um.length / 2 - 1] + um[um.length / 2]) / 2
    return a - m <= EINM_M
  })
  // Hinweis des Nutzers 16.11.2026 (Kirchenfeldstrasse / Thormannstrasse): die Ausrundungen am Rand einer Einmündung liegen weniger als
  // EINM_M ausserhalb und galten als Rand; Linien und Velostreifen bogen dort aus. Punkte direkt neben einer Einmündung zählen zu ihr,
  // sobald sie mehr als EINM_RAND_M ausserhalb des Medians liegen (wiederholt, bis die Ausrundung ganz dazugehört)
  // Bezug: Gerade (kleinste Quadrate) durch die gültigen Randpunkte im Umkreis; sie folgt einer schief liegenden Achse (der Median täte das
  // nicht, und die Regel frässe sich durch einen gleichmässig schiefen Rand). Nur bis EINM_RAND_MAX_M neben der Einmündung
  const einm0 = gueltig.map(g => !g)
  const nahEinm = (i: number) => einm0.some((e, j) => e && abs[j] != null && Math.abs(roh[j].s - roh[i].s) <= EINM_RAND_MAX_M + 1e-9)
  const bezug = (i: number): number | null => {
    let sn = 0, ss = 0, sv = 0, sss = 0, ssv = 0
    for (let j = 0; j < n; j++) {
      if (!gueltig[j] || abs[j] == null || Math.abs(roh[j].s - roh[i].s) > EINM_UMKREIS_M + 1e-9) continue
      const x = roh[j].s - roh[i].s, v = abs[j]!
      sn++; ss += x; sv += v; sss += x * x; ssv += x * v
    }
    if (sn < 3) return null
    const det = sn * sss - ss * ss
    return Math.abs(det) < 1e-9 ? sv / sn : (sv * sss - ss * ssv) / det   // Achsenabschnitt bei x = 0 (Station i)
  }
  for (let wieder = true; wieder;) {
    wieder = false
    for (let i = 0; i < n; i++) {
      if (!gueltig[i] || abs[i] == null) continue
      const neben = (i > 0 && !gueltig[i - 1] && abs[i - 1] != null) || (i + 1 < n && !gueltig[i + 1] && abs[i + 1] != null)
      const m = neben && nahEinm(i) ? bezug(i) : null
      if (m != null && abs[i]! - m > EINM_RAND_M) { gueltig[i] = false; wieder = true }
    }
  }
  // Hinweis des Nutzers 16.11.2026 (Kirchenfeldstrasse / Thormannstrasse): eine kurze Randstrecke mitten in einer Einmündung (beidseits
  // ohne Bord), die nach aussen versetzt liegt, ist die Spitze einer Insel in der Einmündung, nicht der Rand der Strasse; sie gilt als
  // Einmündung (sonst bogen Linien und Velostreifen im Plan zur Inselspitze aus). Eine kurze Bordstrecke in der Flucht des Rands (Ecke
  // zwischen zwei Einfahrten) bleibt
  for (let i = 0; i < n; i++) {
    if (!gueltig[i] || (i > 0 && gueltig[i - 1])) continue
    let j = i; while (j + 1 < n && gueltig[j + 1]) j++
    const a = i - 1, b = j + 1
    if (a >= 0 && b < n && roh[j].s - roh[i].s <= INSEL_SPITZE_MAX_M) {
      let ga = a; while (ga >= 0 && !gueltig[ga]) ga--
      let gb = b; while (gb < n && !gueltig[gb]) gb++
      if (ga >= 0 && gb < n) {
        const aussen = (k: number) => abs[k]! - (abs[ga]! + ((abs[gb]! - abs[ga]!) * (roh[k].s - roh[ga].s)) / (roh[gb].s - roh[ga].s))
        let mx = 0
        for (let k = i; k <= j; k++) mx = Math.max(mx, aussen(k))
        if (mx > INSEL_SPITZE_AUSSEN_M) for (let k = i; k <= j; k++) gueltig[k] = false
      }
    }
    i = j
  }
  const wert: (number | null)[] = roh.map(r => r[seite]), einm = gueltig.map(g => !g)
  if (!gueltig.some(Boolean)) return { wert, einm: einm.map(() => false) }   // gar kein Bord: nichts erfinden
  for (let i = 0; i < n; i++) {
    if (gueltig[i]) continue
    let a = i - 1; while (a >= 0 && !gueltig[a]) a--
    let b = i + 1; while (b < n && !gueltig[b]) b++
    const va = a >= 0 ? roh[a][seite]! : null, vb = b < n ? roh[b][seite]! : null
    const v = va != null && vb != null ? va + ((vb - va) * (roh[i].s - roh[a].s)) / (roh[b].s - roh[a].s) : (va ?? vb)!
    wert[i] = Math.round(v * 100) / 100
  }
  return { wert, einm }
}
// Seit 13.11.2026 abends Standard 1 m statt 5 m (Entscheid des Nutzers: eine kurze Engstelle soll im Plan als Bereich erscheinen;
// mit 5 m fiel eine Trottoirnase von wenigen Metern zwischen zwei Stationen durch). Laufzeit: je Ring eine Bounding-Box als
// Vorprüfung, damit der Strahl (0,5-m-Schritte bis maxQ) nur die Ringe in der Nähe genau prüft.
export function fahrbahnraender(strasse: PlanFlaeche[], laenge: number, schrittM = 1, maxQ = 25, inseln: PlanFlaeche[] = []): Rand[] {
  // seit 13.11.2026 abends: Löcher der Strassenfläche (Trottoirnasen, Vorplätze) sind Rand; Verkehrsinseln (inseln) werden überquert
  const auf = fahrbahnPruefer(strasse.map(f => ({ ...f, art: 'Strasse_Weg' })), inseln)
  const aufStrasse = (s: number, q: number) => auf([s, q])
  const rand = (s: number, richtung: 1 | -1): number | null => {
    if (!aufStrasse(s, 0)) return null
    let innen = 0, aussenQ: number | null = null
    for (let q = 0.5; q <= maxQ; q += 0.5) { if (aufStrasse(s, richtung * q)) innen = q; else { aussenQ = q; break } }
    if (aussenQ == null) return null
    let draussen: number = aussenQ
    for (let k = 0; k < 7; k++) { const m: number = (innen + draussen) / 2; if (aufStrasse(s, richtung * m)) innen = m; else draussen = m }
    return Math.round(richtung * ((innen + draussen) / 2) * 100) / 100
  }
  const roh: Rand[] = []
  for (let s = 0; s <= laenge + 1e-9; s += schrittM) {
    const sx = Math.min(s, laenge - 0.01)
    roh.push({ s: Math.round(s * 10) / 10, links: rand(sx, -1), rechts: rand(sx, 1) })
  }
  const gl = randGlaetten(roh, 'links'), gr = randGlaetten(roh, 'rechts')
  return roh.map((r, i) => {
    const aus: Rand = { s: r.s, links: gl.wert[i], rechts: gr.wert[i] }
    if (gl.einm[i] || gr.einm[i]) aus.einmuendung = { ...(gl.einm[i] ? { links: true } : {}), ...(gr.einm[i] ? { rechts: true } : {}) }
    return aus
  })
}

// ── Bord entlang der AV-Kante (seit 13.11.2026 abends) ─────────────────────────────────────────────────────────────────────
// Zweck: Der Plan zeichnet den Bord als Umriss der AV-Strassenflächen (art 'Strasse_Weg', dieselben wie fahrbahnraender) statt
// als Linie durch die abgetasteten Ränder; so folgt er jeder Trottoirnase und Einmündung genau. Eine Kante zählt als Bord, wenn
// auf einer Seite Strasse liegt und auf der anderen nicht (Prüfpunkte 0,25 m beidseits der Kantenmitte); Stossstellen zweier
// Strassenflächen (beidseits Strasse) entfallen, Kanten an Verkehrsinseln (Löcher) bleiben. Ergebnis: Polylinien je Lauf
// aufeinanderfolgender Bordkanten, in (s, q) und, wo vorhanden, in LV95 (lv, für den lagetreuen Plan).
// Beispiel: zwei aneinanderstossende Rechtecke s 0–50 und 50–100, q −5…5 → oben und unten je eine Linie, die Stossstelle bei
// s 50 fehlt (die Aussenkanten an s 0 und s 100 bleiben; der Plan schneidet sie am Band ab).
export interface BordLinie { sq: SQ[]; lv?: P[] }
export function bordLinien(strasse: PlanFlaeche[]): BordLinie[] {
  const box = (r: SQ[]) => { let s0 = Infinity, s1 = -Infinity, q0 = Infinity, q1 = -Infinity
    for (const p of r) { s0 = Math.min(s0, p[0]); s1 = Math.max(s1, p[0]); q0 = Math.min(q0, p[1]); q1 = Math.max(q1, p[1]) }
    return { s0, s1, q0, q1 } }
  const fl = strasse.filter(f => f.ringe[0]?.length >= 3).map(f => ({ f, b: box(f.ringe[0]) }))
  const inFlaeche = (p: SQ, x: (typeof fl)[number]) => p[0] >= x.b.s0 && p[0] <= x.b.s1 && p[1] >= x.b.q0 && p[1] <= x.b.q1
    && imRing(p, x.f.ringe[0]) && !x.f.ringe.slice(1).some(r => r.length >= 3 && imRing(p, r))
  const aufStrasse = (p: SQ) => fl.some(x => inFlaeche(p, x))
  const aus: BordLinie[] = []
  for (const { f } of fl) {
    f.ringe.forEach((r, ri) => {
      const lv = f.lv?.[ri] && f.lv[ri].length === r.length ? f.lv[ri] : undefined
      let lauf: number[] = []
      const fertig = () => { if (lauf.length >= 2) aus.push({ sq: lauf.map(i => r[i]), ...(lv ? { lv: lauf.map(i => lv[i]) } : {}) }); lauf = [] }
      // offener Ring: die Schlusskante dazu
      const zu = r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1], kanten = zu ? r.length - 1 : r.length
      for (let i = 0; i < kanten; i++) {
        const j = (i + 1) % r.length
        const a = r[i], b = r[j], ds = b[0] - a[0], dq = b[1] - a[1], l = Math.hypot(ds, dq)
        const m: SQ = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n: SQ = l > 1e-9 ? [-dq / l * 0.25, ds / l * 0.25] : [0, 0]
        const bord = l > 1e-9 && aufStrasse([m[0] + n[0], m[1] + n[1]]) !== aufStrasse([m[0] - n[0], m[1] - n[1]])
        if (!bord) { fertig(); continue }
        if (!lauf.length) lauf.push(i)
        lauf.push(j)
      }
      fertig()
    })
  }
  return aus
}

// ── Lage des Plans: lagetreu oder abgewickelt (seit 13.11.2026) ─────────────────────────────────────────────────────────
// Zweck: Der abgewickelte Plan zieht Kurven gerade (s nach links, q nach oben); ein Knick der Strasse ist darin nicht zu
// sehen (Befund des Nutzers 13.11.2026, Jungfraustrasse/Marienstrasse Bern, Knick von rund 45°). Lagetreu zeigt den Abschnitt
// wie in der Karte, nur gedreht: der Punkt (s, q) geht über ab.punkt nach LV95 und wird um den Anfang gedreht, so dass die
// Sehne vom Ende (s = L) zum Anfang (s = 0) nach rechts (+x) zeigt. Damit bleibt die Abmachung des abgewickelten Plans:
// Segment 1 rechts, Fahrtrichtung A im Mittel nach links, Seite A (rechts der Fahrtrichtung A) oben.
// Planmeter: x nach rechts, y nach unten, Ursprung oben links der Ausdehnung des Bands |q| ≤ qMax (Ausdehnung breite × hoehe;
// den Rand für Beschriftungen gibt der Plan in Pixeln dazu, Bestandsplan.planRahmen). Abgewickelt ist p(s, q) = [L − s, qMax − q]
// (wie bisher; gegenüber [L − s, −q] nur um qMax nach unten verschoben, damit beide Modi bei 0 beginnen).
// Beispiel: gerade Achse nach Westen → die Sehne zeigt nach Osten, winkel 0, lagetreu = abgewickelt. Achse nach Süden → Sehne nach
// Norden, winkel 90°, Norden im Plan rechts (wie nordImPlan).
export type PlanModus = 'lagetreu' | 'abgewickelt'
export interface LageAbbildung {
  modus: PlanModus
  laenge: number                                   // Länge der Achse [m] (= ab.laenge)
  qMax: number                                     // halbe Bandbreite [m], für die die Ausdehnung gilt
  p: (s: number, q: number) => [number, number]    // (s, q) → Planmeter
  lv: (c: P) => [number, number]                   // LV95 → Planmeter (lagetreu exakt gedreht, abgewickelt über ab.station)
  inv: (x: number, y: number) => P                 // Planmeter → LV95 (für das Luftbild)
  breite: number; hoehe: number                    // Ausdehnung [m]
  winkel: number                                   // Richtung der Sehne Ende → Anfang in LV95 [Grad, 0 = Osten, gegen den Uhrzeigersinn]
  nord: { x: number; y: number }                   // Norden im lagetreuen Plan als Einheitsvektor (x rechts, y unten)
}
export function lageAbbildung(ab: Abwicklung, modus: PlanModus, qMax = 22): LageAbbildung {
  const L = ab.laenge
  const A = ab.punkt(0, 0), E = ab.punkt(L, 0)
  const ve = A[0] - E[0], vn = A[1] - E[1]
  const w = Math.hypot(ve, vn) > 0.5 ? Math.atan2(vn, ve) : 0   // Ring oder Punkt: nicht drehen
  const cw = Math.cos(w), sw = Math.sin(w)
  const winkel = (w * 180) / Math.PI
  const nord = { x: sw, y: -cw }
  if (modus === 'abgewickelt') {
    return {
      modus, laenge: L, qMax, winkel, nord, breite: L, hoehe: 2 * qMax,
      p: (s, q) => [L - s, qMax - q],
      lv: c => { const st = ab.station(c); return [L - st.s, qMax - st.q] },
      inv: (x, y) => ab.punkt(L - x, qMax - y),
    }
  }
  // gedreht, noch ohne Verschiebung: x' = Anteil in Richtung der Sehne, y' = −Anteil quer dazu (nach unten)
  const dreh = (c: P): [number, number] => {
    const de = c[0] - A[0], dn = c[1] - A[1]
    return [de * cw + dn * sw, -(-de * sw + dn * cw)]
  }
  // Ausdehnung: das Band jedes Achsstücks als Rechteck ±qMax (Ecken), so auch die Aussenseite eines Knicks
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const nimm = (c: P) => { const [x, y] = dreh(c); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const ax = ab.achse
  for (let i = 1; i < ax.length; i++) {
    const a = ax[i - 1], b = ax[i], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < 1e-9) continue
    const ne = (b[1] - a[1]) / l * qMax, nn = -(b[0] - a[0]) / l * qMax   // rechts der Richtung, Länge qMax
    for (const c of [a, b]) { nimm([c[0] + ne, c[1] + nn]); nimm([c[0] - ne, c[1] - nn]) }
  }
  if (!Number.isFinite(x0)) { x0 = 0; x1 = L; y0 = -qMax; y1 = qMax }
  const p = (s: number, q: number): [number, number] => { const [x, y] = dreh(ab.punkt(s, q)); return [x - x0, y - y0] }
  return {
    modus, laenge: L, qMax, winkel, nord, breite: x1 - x0, hoehe: y1 - y0, p,
    lv: c => { const [x, y] = dreh(c); return [x - x0, y - y0] },
    inv: (x, y) => {
      const xr = x + x0, yr = -(y + y0)   // zurück: x' = de·cw + dn·sw, yr = −de·sw + dn·cw
      return [A[0] + xr * cw - yr * sw, A[1] + xr * sw + yr * cw]
    },
  }
}
// Stationen der Achspunkte (für Linien entlang der Achse, die lagetreu den Knicken folgen müssen)
export function achsStationen(ab: Abwicklung): number[] {
  const st = [0]
  for (let i = 1; i < ab.achse.length; i++) st.push(st[i - 1] + Math.hypot(ab.achse[i][0] - ab.achse[i - 1][0], ab.achse[i][1] - ab.achse[i - 1][1]))
  return st
}

// ── Parkfeldgruppen je Seite (seit 13.11.2026, Darstellungsplan D1) ───────────────────────────────────────────────────────
// Zweck: Längsmasse wie im Berner Plandossier («36.50», «5 PP»): aufeinanderfolgende Parkfelder derselben Seite und Art bilden
// eine Gruppe mit Länge und Feldzahl. Je Parkfeld ein Ring (PlanFlaeche.ringe), Art 'park' | 'parkverbot' | 'zweirad'; die
// Seite nach dem Schwerpunkt des Rings (q > 0 = Seite A, sonst B), seit 14.11.2026 (Plan AV-Geometrie A4) mit Lage am AV-Bord
// (amBord) dessen Seite (ein Feld über der Fahrbahnmitte gehört zu keiner Seite). Entlang s sortiert, Lücken bis maxLuecke [m] (Trennstrich,
// Rundung der AV) zählen nicht als Unterbruch; eine grössere Lücke (Einfahrt, Einmündung) beginnt eine neue Gruppe.
// Beispiel: Felder s 0–5, 6–11 (Lücke 1 m) und 14–19 (Lücke 3 m) → Gruppen 0–11 (2 Felder) und 14–19 (1 Feld).
export type ParkArt = 'park' | 'parkverbot' | 'zweirad'
export interface ParkGruppe { s0: number; s1: number; anzahl: number; art: ParkArt; anzahlBekannt?: boolean }   // anzahlBekannt: Felder aus den Reihen (Bern), sonst Ringe gezählt
const PARK_ARTEN: ParkArt[] = ['park', 'parkverbot', 'zweirad']
export function parkfeldgruppen(park: PlanFlaeche[], seite: 'A' | 'B', maxLuecke = 2): ParkGruppe[] {
  const felder: { s0: number; s1: number; art: ParkArt; anzahl?: number }[] = []
  for (const f of park) {
    if (!PARK_ARTEN.includes(f.art as ParkArt)) continue
    // Codeprüfung 16.11.2026 (VC49): die Anzahl der Reihe (Bern) gilt einmal je Fläche; ein Loch (Ring innerhalb des ersten) ist kein Feld
    const kasten = (r: [number, number][]) => [Math.min(...r.map(p => p[0])), Math.min(...r.map(p => p[1])), Math.max(...r.map(p => p[0])), Math.max(...r.map(p => p[1]))]
    const k0 = f.ringe[0]?.length ? kasten(f.ringe[0] as [number, number][]) : null
    f.ringe.forEach((r, k) => {
      // geschlossener Ring: den Schlusspunkt nicht doppelt zählen
      const pts = r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r
      if (!pts.length) return
      if (k > 0 && k0) { const b = kasten(pts as [number, number][]); if (b[0] >= k0[0] && b[1] >= k0[1] && b[2] <= k0[2] && b[3] <= k0[3]) return }
      const qm = pts.reduce((a, p) => a + p[1], 0) / pts.length
      if ((f.amBord ? f.amBord.seite : qm > 0 ? 'A' : 'B') !== seite) return
      felder.push({ s0: Math.min(...pts.map(p => p[0])), s1: Math.max(...pts.map(p => p[0])), art: f.art as ParkArt,
        ...(f.anzahl != null ? { anzahl: k === 0 ? f.anzahl : 0 } : {}) })
    })
  }
  const aus: ParkGruppe[] = []
  for (const art of PARK_ARTEN) {
    const fs = felder.filter(f => f.art === art).sort((x, y) => x.s0 - y.s0)
    let g: ParkGruppe | null = null
    for (const f of fs) {
      // Felder: aus der Anzahl der Reihe (Bern), sonst je Ring eines; bekannt nur, wenn jede Reihe der Gruppe sie nennt
      if (g && f.s0 - g.s1 <= maxLuecke) { g.s1 = Math.max(g.s1, f.s1); g.anzahl += f.anzahl ?? 1; if (f.anzahl == null) g.anzahlBekannt = false; continue }
      if (g) aus.push(g)
      g = { s0: f.s0, s1: f.s1, anzahl: f.anzahl ?? 1, art, anzahlBekannt: f.anzahl != null }
    }
    if (g) aus.push(g)
  }
  const r2 = (x: number) => Math.round(x * 100) / 100
  return aus.map(g => ({ ...g, s0: r2(g.s0), s1: r2(g.s1) })).sort((x, y) => x.s0 - y.s0)
}

// ── Seite und Station eines Parkfelds (seit 13.11.2026, Plan «Drei Pläne», P2) ─────────────────────────────────────────────
// Eine Regel für den Plan (PlanSvg, avPark) und die Plandaten (segmentplanung.planDatenVon): die Seite aus dem Vorzeichen von
// q an der Mitte des Felds (Mitte zwischen kleinstem und grösstem q aller Ringe), A für q > 0, B für q < 0. Ein Feld, das die
// Achse kreuzt (kleinstes q < 0 < grösstes q), hat keine Seite (null): es bleibt in allen Plänen.
// Beispiel: Ring q 5,5 … 7,5 → 'A'; q −7,5 … −5,5 → 'B'; q −1 … 1 → null.
// Seit 14.11.2026 (Plan AV-Geometrie A4): mit Lage am AV-Bord (amBord, parkAmBord.ts) die Seite nach der Fahrbahnmitte zwischen den
// Bordpunkten, nicht nach dem Vorzeichen q zur OSM-Achse (ein Feld über der Fahrbahnmitte: null); ohne amBord wie bisher.
export function parkSeite(f: Pick<PlanFlaeche, 'ringe' | 'amBord'>): 'A' | 'B' | null {
  if (f.amBord) return f.amBord.seite
  let min = Infinity, max = -Infinity
  for (const r of f.ringe) for (const p of r) { min = Math.min(min, p[1]); max = Math.max(max, p[1]) }
  if (!Number.isFinite(min) || (min < 0 && max > 0)) return null
  const m = (min + max) / 2
  return m > 0 ? 'A' : m < 0 ? 'B' : null
}
// Station der Mitte eines Parkfelds (Mitte zwischen kleinstem und grösstem s aller Ringe): ein Feld über einer Segmentgrenze
// gehört zum Segment seiner Mitte. NaN ohne Punkte.
export function parkMitteS(f: Pick<PlanFlaeche, 'ringe'>): number {
  let min = Infinity, max = -Infinity
  for (const r of f.ringe) for (const p of r) { min = Math.min(min, p[0]); max = Math.max(max, p[0]) }
  return Number.isFinite(min) ? (min + max) / 2 : NaN
}
// Liegt das Parkfeld in der Fahrbahn des Abschnitts? (seit 13.11.2026, Prüfung Änderungsplan) Nur solche Felder kann die
// Planung des Querschnitts aufheben; Felder der Seitenstrassen und Plätze (Kollerweg, Englische Anlagen, Justingerweg im
// Prüf-PDF Marienstrasse) liegen ausserhalb und bleiben. Regel: |q der Mitte| ≤ Bord der Seite an der nächsten Station
// (raender, an Einmündungen geglättet: fahrbahnraender) + zugabe. Felder über der Achse und Seiten ohne bekannten Bord gelten
// als in der Fahrbahn (wie bisher). Beispiel Bord ±5,5, zugabe 1: Feld q 3,6 … 5,5 (Mitte 4,55) → ja; q 8 … 10 (Mitte 9) → nein.
// Seit 14.11.2026 (Plan AV-Geometrie A4): mit Lage am AV-Bord (amBord) nur ein Feld zwischen Bord und Fahrbahnmitte (lage 'fahrbahn';
// über der Fahrbahnmitte ebenfalls); ein Feld jenseits des Bords (Trottoirniveau) liegt ausserhalb der Fahrbahn. Ohne amBord wie bisher.
// Welche Felder die Planung aufheben kann, sagt parkAmQuerschnitt.
export const PARK_FAHRBAHN_ZUGABE_M = 1.0
export function parkInFahrbahn(f: Pick<PlanFlaeche, 'ringe' | 'amBord'>, raender: Pick<Rand, 's' | 'links' | 'rechts'>[], zugabe = PARK_FAHRBAHN_ZUGABE_M): boolean {
  if (f.amBord) return f.amBord.lage === 'fahrbahn'
  return parkInFahrbahnAlt(f, raender, zugabe)
}
// Gehört das Parkfeld zum Querschnitt des Abschnitts, so dass die Planung es aufheben kann? (seit 14.11.2026, Plan AV-Geometrie A4)
// Am AV-Bord: in der Fahrbahn oder auf Trottoirniveau direkt am Bord (lage 'fahrbahn' oder 'trottoir'; die Parkierung auf
// Trottoirniveau ist ein Element des Querschnitts), nicht die Felder der Seitenstrassen und Plätze ('ausserhalb'). Ohne amBord wie
// bisher parkInFahrbahn (Mitte höchstens zugabe hinter dem Rand; das schloss Felder direkt hinter dem Bord ein).
export function parkAmQuerschnitt(f: Pick<PlanFlaeche, 'ringe' | 'amBord'>, raender: Pick<Rand, 's' | 'links' | 'rechts'>[], zugabe = PARK_FAHRBAHN_ZUGABE_M): boolean {
  if (f.amBord) return f.amBord.lage !== 'ausserhalb'
  return parkInFahrbahnAlt(f, raender, zugabe)
}
function parkInFahrbahnAlt(f: Pick<PlanFlaeche, 'ringe'>, raender: Pick<Rand, 's' | 'links' | 'rechts'>[], zugabe: number): boolean {
  let min = Infinity, max = -Infinity
  for (const r of f.ringe) for (const p of r) { min = Math.min(min, p[1]); max = Math.max(max, p[1]) }
  if (!Number.isFinite(min)) return false
  const qm = (min + max) / 2
  if (qm === 0) return true
  const seite = qm > 0 ? 'rechts' : 'links', s = parkMitteS(f)
  let best: Pick<Rand, 's' | 'links' | 'rechts'> | null = null
  for (const r of raender) if (r[seite] != null && Number.isFinite(r[seite]!) && (!best || Math.abs(r.s - s) < Math.abs(best.s - s))) best = r
  if (!best) return true
  return Math.abs(qm) <= Math.abs(best[seite]!) + zugabe
}

// ── Randsteine an einer Querungslinie (seit 13.11.2026 abends, wie fgsCheck) ───────────────────────────────────────────────
// Zweck: Die OSM-Querungswege (footway=crossing) reichen oft bis auf die Trottoirs (Nutzerbefund Dählhölzliweg, Knoten 2512557628:
// Weg 243897297 rund 12 m, der FGS zwischen den Randsteinen 6,3 m). Der Plan zeichnet und vermasst den FGS darum nur zwischen
// den Randsteinen: die Linie wird ab dem Punkt mitte (Lage des FGS, auf die Linie projiziert) in beide Richtungen alle 0,25 m
// abgetastet; es zählt der zusammenhängende Lauf von Punkten in einer AV-Strassenfläche (Aussenring wie fahrbahnraender: eine
// Verkehrsinsel im FGS unterbricht den Lauf nicht). Der Übergang wird durch Halbierung auf rund 1 cm bestimmt; endet die Linie
// noch auf der Strasse, gilt ihr Endpunkt. Ergebnis: die beiden Enden des Laufs (Richtung Linienanfang, Richtung Linienende), auf
// 1 cm gerundet; null, wenn die Mitte nicht auf einer Strassenfläche liegt oder die Linie keine Länge hat.
// Beispiel: Strasse q −4…4, Linie von q −8 bis +8 bei s 40, Mitte (40, 0) → [[40, −4], [40, 4]]; eine Trottoirnase (q −3…4)
// an der Linie → [[s, −3], [s, 4]].
const RANDSTEIN_SCHRITT_M = 0.25
// Seit 13.11.2026 abends (Nutzerbefund Jungfraustrasse, FGS 2506042360: die Trottoirnase an der Alpenstrasse ist ein LOCH in der
// grossen Strassenfläche, die Suche lief hindurch bis 8,3 m, fgsCheck findet 5,6 m): Löcher der Strassenfläche zählen als Rand,
// ausser dort liegt eine Verkehrsinsel (inseln) – die wird wie bei der Fahrbahnbreite überquert.
export function fahrbahnPruefer(strasse: PlanFlaeche[], inseln: PlanFlaeche[] = []): (p: SQ) => boolean {
  const box = (r: SQ[]) => { let s0 = Infinity, s1 = -Infinity, q0 = Infinity, q1 = -Infinity
    for (const p of r) { s0 = Math.min(s0, p[0]); s1 = Math.max(s1, p[0]); q0 = Math.min(q0, p[1]); q1 = Math.max(q1, p[1]) }
    return { r, s0, s1, q0, q1 } }
  const drin = (p: SQ, x: ReturnType<typeof box>) => p[0] >= x.s0 && p[0] <= x.s1 && p[1] >= x.q0 && p[1] <= x.q1 && imRing(p, x.r)
  const fl = strasse.filter(f => f.art === 'Strasse_Weg' && f.ringe[0]?.length >= 3).map(f => ({ aussen: box(f.ringe[0]), loecher: f.ringe.slice(1).filter(r => r.length >= 3).map(box) }))
  const ins = inseln.flatMap(f => f.ringe.filter(r => r.length >= 3).map(box))
  return p => fl.some(x => drin(p, x.aussen) && (!x.loecher.some(l => drin(p, l)) || ins.some(i => drin(p, i))))
}
function strassenPruefer(strasse: PlanFlaeche[], inseln: PlanFlaeche[] = []): (p: SQ) => boolean { return fahrbahnPruefer(strasse, inseln) }
// Polylinie nach Bogenlänge: Gesamtlänge, Punkt bei t und Bogenlänge des nächsten Punkts zu p
function bogen(linie: SQ[]) {
  const cum = [0]
  for (let i = 1; i < linie.length; i++) cum.push(cum[i - 1] + Math.hypot(linie[i][0] - linie[i - 1][0], linie[i][1] - linie[i - 1][1]))
  const total = cum[cum.length - 1]
  const punkt = (t: number): SQ => {
    const tc = Math.max(0, Math.min(total, t))
    let i = 1
    while (i < linie.length - 1 && cum[i] < tc) i++
    const l = cum[i] - cum[i - 1], u = l > 1e-12 ? (tc - cum[i - 1]) / l : 0
    return [linie[i - 1][0] + u * (linie[i][0] - linie[i - 1][0]), linie[i - 1][1] + u * (linie[i][1] - linie[i - 1][1])]
  }
  const projektion = (p: SQ): number => {
    let best = Infinity, t = 0
    for (let i = 1; i < linie.length; i++) {
      const a = linie[i - 1], b = linie[i], ds = b[0] - a[0], dq = b[1] - a[1], ll = ds * ds + dq * dq
      const u = ll > 1e-12 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ds + (p[1] - a[1]) * dq) / ll)) : 0
      const d = Math.hypot(p[0] - (a[0] + u * ds), p[1] - (a[1] + u * dq))
      if (d < best) { best = d; t = cum[i - 1] + u * Math.sqrt(ll) }
    }
    return t
  }
  return { cum, total, punkt, projektion }
}
export function randsteineAnLinie(linie: SQ[], strasse: PlanFlaeche[], mitte: SQ, inseln: PlanFlaeche[] = []): [SQ, SQ] | null {
  if (linie.length < 2) return null
  const auf = strassenPruefer(strasse, inseln)
  const b = bogen(linie)
  if (!(b.total > 1e-6) || !auf(mitte)) return null
  const t0 = b.projektion(mitte)
  const ende = (r: 1 | -1): number => {
    const grenze = r > 0 ? b.total : 0
    let innen = t0, draussen: number | null = null
    for (let t = t0 + r * RANDSTEIN_SCHRITT_M; r > 0 ? t < b.total : t > 0; t += r * RANDSTEIN_SCHRITT_M) {
      if (auf(b.punkt(t))) innen = t; else { draussen = t; break }
    }
    if (draussen == null) { if (auf(b.punkt(grenze))) return grenze; draussen = grenze }
    let aus: number = draussen
    for (let k = 0; k < 7; k++) { const m: number = (innen + aus) / 2; if (auf(b.punkt(m))) innen = m; else aus = m }
    return (innen + aus) / 2
  }
  const r2 = (p: SQ): SQ => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]
  return [r2(b.punkt(ende(-1))), r2(b.punkt(ende(1)))]
}
// Teil einer Linie zwischen zwei Punkten auf ihr (seit 13.11.2026 abends; für den FGS über eine Seitenstrasse zwischen den
// Randsteinen, randsteineAnLinie): beide Punkte auf die Linie projiziert, dazwischen die Stützpunkte der Linie.
// Beispiel Linie (0,0)–(10,0)–(10,10), von (5,0) bis (10,5) → (5,0), (10,0), (10,5).
export function linieZwischen(linie: SQ[], von: SQ, bis: SQ): SQ[] {
  if (linie.length < 2) return linie
  const b = bogen(linie)
  let t0 = b.projektion(von), t1 = b.projektion(bis)
  if (t0 > t1) [t0, t1] = [t1, t0]
  return [b.punkt(t0), ...linie.filter((_, i) => b.cum[i] > t0 + 1e-9 && b.cum[i] < t1 - 1e-9), b.punkt(t1)]
}
