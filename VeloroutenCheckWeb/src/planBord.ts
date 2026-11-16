// ── Bord im Bestandesplan (seit 13.11.2026, Plan AV-Geometrie A2) ─────────────────────────────────────────────────────────
// Brücke zwischen dem Bordmodell des Kartenbausteins (kartenbaustein/bordmodell.ts: Rechnung in LV95, q positiv LINKS der Achse)
// und dem Bestandesplan (bestand.ts: Abwicklung, q positiv RECHTS = Seite A). Nur für die Zeichnung: die Markierungen jeder Seite
// liegen als Parallelen zur Führungslinie der Seite (Plan 2.2a, 2.3), Haltekante und Zickzacklinie am gemessenen Rand. Messgrössen
// (Fahrbahnbreite, Engstellen, Kasten, Masskette) bleiben bis A3 bei den abgetasteten Rändern (bestand.fahrbahnraender).
// Lage im Plan: an der Station s wird die Achsnormale der Abwicklung (dieselbe Gerade wie ab.punkt(s, q)) mit der Parallele
// geschnitten. Der Punkt (s, q) fällt über ab.punkt genau auf diesen Schnittpunkt zurück: die gezeichnete Linie liegt im lagetreuen
// Plan auf der Parallele, senkrecht zum Bord gemessen im verlangten Abstand, auch bei schief gekreuzter OSM-Achse (kein Zuschlag
// 1/cos wie bei einem Abstand quer zur Achse). Abgewickelt gelten dieselben (s, q).
// Beispiel: Fahrbahn N −4…4 mit Trottoir, Achse (0,0)–(50,0) 8° schief → kante('B', s, 1.6) liegt an jeder Station auf N 2,40.
import type { Abwicklung, PlanFlaeche } from './bestand'
import type { KnotenBestand } from './bestandOsm'
import { bordmodell, parallele, type Abzweigung, type AvFlaecheLv, type BordAuslegung, type Bordmodell, type P, type Seite } from './kartenbaustein/bordmodell'

export type PlanSeite = 'A' | 'B'

/**
 * Seite des Bordmodells zu einer Seite des Plans. Die EINZIGE Stelle, an der die beiden Seitenbegriffe umgerechnet werden (Plan
 * AV-Geometrie 2.5a): beide gehen von derselben Achse aus (ab.achse, in Richtung der Seite A); der Plan zählt q positiv rechts
 * (Seite A liegt rechts der Fahrtrichtung A), das Bordmodell q positiv links. Also Seite A = 'rechts', Seite B = 'links'.
 * Beispiel: Achse nach Osten, Bord im Süden bei N −4 → im Plan Seite A mit q +4, im Bordmodell Seite 'rechts' mit quer −4.
 */
export function bordSeite(seite: PlanSeite): Seite {
  return seite === 'A' ? 'rechts' : 'links'
}
// Richtung «zur Fahrbahn hin» in q des Plans: Seite B liegt bei q < 0 (innen = wachsendes q), Seite A bei q > 0
const innenQ = (seite: PlanSeite): 1 | -1 => (seite === 'B' ? 1 : -1)

// Annahmen der Zeichnung (keine Normwerte)
/** Teile an den Abschnittsenden so weit gerade verlängert: das Bordmodell schneidet senkrecht zur Achse; die Parallele einer schief
 *  geschnittenen Linie begänne sonst neben der Achsnormalen der ersten Station */
export const VERLAENGERUNG_M = 3
/** Annahme (Nachtrag B, BK3, 14.11.2026): das Bordmodell rechnet auf der Achse des Abschnitts, an jedem freien Ende (kein Knoten) so
 *  weit verlängert (achseVerlaengert, der Krümmung nach), mit den Flächen bis so weit hinter den Enden (PlanBestand.bordFlaechen): eine Mündung am Abschnittsende hat dann auch den
 *  Anschlusspunkt danach (Laubeggstrasse FGS 275422258: zweiter Bordpunkt 9,5 m hinter dem Abschnittsende); wie die Achse ±30 m im fgsCheck */
export const ENDE_ZUGABE_M = 30
/** Annahme: Krümmung der Verlängerung aus den letzten so vielen Metern der Achse, höchstens 1/KRUEMMUNG_R_MIN_M */
const KRUEMMUNG_BASIS_M = 10
const KRUEMMUNG_R_MIN_M = 20
/**
 * Achse an beiden Enden um zugabe verlängert, mit der Krümmung der letzten KRUEMMUNG_BASIS_M (gerade Achse: gerade; in einer Kurve dem
 * Bogen nach, sonst verliesse die Verlängerung die Strasse und der gekrümmte Bord dahinter wirkte wie eine Flanke). Schritte von 1 m.
 * Beispiel: Achse (0,0)–(100,0) → (−30,0), (−29,0) … (100,0) … (130,0).
 */
export function achseVerlaengert(achse: readonly P[], zugabe = ENDE_ZUGABE_M, zugabeEnde = zugabe): P[] {
  const pts = achse.filter((p, i) => i === 0 || Math.hypot(p[0] - achse[i - 1][0], p[1] - achse[i - 1][1]) > 1e-6).map(p => [p[0], p[1]] as P)
  if (pts.length < 2) return pts
  const hinten = zugabeEnde > 0 ? fortsetzung(pts, zugabeEnde) : [], vorne = zugabe > 0 ? fortsetzung(pts.slice().reverse(), zugabe).reverse() : []
  return [...vorne, ...pts, ...hinten]
}
/** Annahme: ein Abschnittsende mit einer OSM-Abzweigung höchstens so weit gilt als Ende am Knoten (wie EINM_UMKREIS_M des Bordmodells) */
export const KNOTEN_ENDE_M = 25
/** Punkte nach dem letzten Punkt von pts, je 1 m, mit der Krümmung der letzten KRUEMMUNG_BASIS_M */
function fortsetzung(pts: P[], zugabe: number): P[] {
  const lam = [0]
  for (let i = 1; i < pts.length; i++) lam.push(lam[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const L = lam[lam.length - 1]
  const bei = (x: number): P => {
    x = Math.max(0, Math.min(L, x))
    let i = 1
    while (i < pts.length - 1 && lam[i] < x) i++
    const d = lam[i] - lam[i - 1], t = d > 0 ? (x - lam[i - 1]) / d : 0
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
  }
  const einh = (a: P, b: P): P => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); return d > 0 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [0, 0] }
  const b = Math.min(KRUEMMUNG_BASIS_M, L), e = pts[pts.length - 1]
  let r = einh(pts[pts.length - 2], e), kappa = 0
  if (b >= 2) {
    const m = bei(L - b / 2), d0 = einh(bei(L - b), m), d1 = einh(m, e)
    kappa = Math.atan2(d0[0] * d1[1] - d0[1] * d1[0], d0[0] * d1[0] + d0[1] * d1[1]) / (b / 2)
    kappa = Math.max(-1 / KRUEMMUNG_R_MIN_M, Math.min(1 / KRUEMMUNG_R_MIN_M, kappa))
    r = d1
    // Richtung am Ende: die Sehne der letzten b/2 zeigt die Richtung in ihrer Mitte
    const w = kappa * b / 4
    r = [r[0] * Math.cos(w) - r[1] * Math.sin(w), r[0] * Math.sin(w) + r[1] * Math.cos(w)]
  }
  const aus: P[] = []
  let p = e
  for (let k = 0; k < Math.ceil(zugabe - 1e-9); k++) {
    const schritt = Math.min(1, zugabe - k), w = kappa * schritt / 2
    const rm: P = [r[0] * Math.cos(w) - r[1] * Math.sin(w), r[0] * Math.sin(w) + r[1] * Math.cos(w)]
    p = [p[0] + rm[0] * schritt, p[1] + rm[1] * schritt]
    aus.push(p)
    const w2 = kappa * schritt
    r = [r[0] * Math.cos(w2) - r[1] * Math.sin(w2), r[0] * Math.sin(w2) + r[1] * Math.cos(w2)]
  }
  return aus
}

/** Ecke einer Linie (Trottoirnase, Versatz) ab dieser Richtungsänderung: eigene Stationen ECKE_DS davor und danach */
export const ECKE_GRAD = 10
const ECKE_DS = 0.02
/** Annahme: eine Seite zeichnet im Segment nur dann an der Führungslinie, wenn diese mindestens diesen Anteil der Segmentlänge deckt;
 *  sonst (Platz, Fläche ohne Bord auf dem grössten Teil) wie bisher über die abgetasteten Ränder */
export const FUEHRUNG_MIN_ANTEIL = 0.5
const EIMER_M = 1
const Q_GRENZE_M = 40   // Schnittpunkte weiter von der Achse zählen nicht

// Linien mit einem Index ihrer Strecken nach Station (Eimer je Meter), für den Schnitt mit der Achsnormalen
interface Schar { teile: P[][]; eimer: Map<number, [number, number][]>; s: number[][] }

export interface PlanBord {
  modell: Bordmodell
  /** Führungslinie bzw. gemessener Rand der Seite vorhanden */
  hat: Record<PlanSeite, boolean>
  hatRand: Record<PlanSeite, boolean>
  /** q (Plan) der Linie im Abstand abstand [m] von der Führungslinie der Seite, positiv zur Fahrbahn hin, auf der Achsnormalen an s;
   *  null, wo die Führungslinie fehlt (Lücke «Rand unbekannt»). Beispiel Seite A, Bord q +4, abstand 1,6 → 2,4 */
  kante: (seite: PlanSeite, s: number, abstand: number) => number | null
  /** dasselbe zum gemessenen Rand (folgt Bucht, Nase, Einmündung); negativer Abstand nach aussen */
  bordKante: (seite: PlanSeite, s: number, abstand: number) => number | null
  /** Anteil von s0 … s1, den die Führungslinie der Seite deckt (0 … 1) */
  anteil: (seite: PlanSeite, s0: number, s1: number) => number
  /** Stationen an Ecken und Enden der genannten Linien (Abstand von der Führungslinie bzw. mit rand vom gemessenen Rand) in s0 … s1 */
  stationen: (linien: readonly { seite: PlanSeite; abstand: number; rand?: boolean }[], s0: number, s1: number) => number[]
}

const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]]
const kreuz = (a: P, b: P) => a[0] * b[1] - a[1] * b[0]

/**
 * Abzweigungen für das Bordmodell aus den OSM-Knoten des Abschnitts: je Strassenarm (KnotenBestand.arme, nur Strassen abseits der
 * Achse) der Knoten und ein Punkt 10 m auf dem Arm; aus diesem Punkt bestimmt das Bordmodell die Seite. Die Richtung des Arms ist in
 * (s, q) des Plans gegeben (q positiv rechts) und wird hier in LV95 übersetzt (rechts der Achse = (dn, −de) wie ab.punkt).
 * Beispiel: Achse nach Osten, Arm nach Norden (richtung [0, −1]) → arm 10 m nördlich des Knotens (Bordmodell: Seite 'links').
 */
export function abzweigungenVon(knoten: readonly KnotenBestand[], ab: Pick<Abwicklung, 'richtung'>, zufahrten: readonly { p: P; arm: P }[] = []): Abzweigung[] {
  if (typeof ab.richtung !== 'function') return []
  // Nachtrag C (C4, 14.11.2026, Auslegung des VeloroutenCheck): Zufahrten (service) zählen für das Bordmodell als Abzweigung
  const armPunkt = (n: KnotenBestand, rq: readonly [number, number]): P => {
    const t = ab.richtung(n.s), r: P = [t[1], -t[0]]
    return [n.p[0] + 10 * (rq[0] * t[0] + rq[1] * r[0]), n.p[1] + 10 * (rq[0] * t[1] + rq[1] * r[1])]
  }
  // FB11 (Codeprüfung 16.11.2026): fast parallele Arme nur für die Seiteninsel (nurInsel)
  return [...zufahrten.map(z => ({ p: z.p, arm: z.arm, zufahrt: true })),
    ...knoten.flatMap(n => n.arme.map(a => ({ p: [n.p[0], n.p[1]] as P, arm: armPunkt(n, a.richtung) }))),
    ...knoten.flatMap(n => (n.inselArme ?? []).map(rq => ({ p: [n.p[0], n.p[1]] as P, arm: armPunkt(n, rq), nurInsel: true })))]
}

/**
 * Bordmodell des Abschnitts aus den AV-Flächen mit ihrer Lage in LV95 (PlanFlaeche.lv) und der Achse der Abwicklung; null ohne Lage
 * der Flächen oder ohne Strassenfläche (dann zeichnet der Plan wie bisher). haltestellen: bekannte Haltestellen mit ihrer Seite im
 * Plan (für die Bucht).
 */
export function planBord(ab: Abwicklung, flaechen: readonly PlanFlaeche[], abzweigungen: readonly Abzweigung[] = [],
  haltestellen: readonly { p: P; seite: PlanSeite }[] = [], auslegung: BordAuslegung = {}): PlanBord | null {
  const av: AvFlaecheLv[] = flaechen.filter(f => f.lv?.length).map(f => ({ art: f.art, ringe: f.lv! }))
  const L = ab.laenge
  if (!av.some(f => f.art === 'Strasse_Weg') || ab.achse.length < 2 || !(L > 0)) return null
  // Querschnitte braucht die Zeichnung nicht (A3): ein Schritt über die ganze Länge rechnet nur die beiden Enden. Achse an beiden Enden
  // um ENDE_ZUGABE_M verlängert (BK3); die Zeichnung rechnet die Lage über die Abwicklung (station), nicht über die Stationen des Modells
  // nur an einem freien Ende (keine OSM-Abzweigung im Umkreis KNOTEN_ENDE_M): an einem Knoten bleibt die Verlängerung des Bords entlang
  // der Achskrümmung (Nachtrag 6); dort gehört der Bord dahinter zur Querstrasse, und in einer engen Kurve fände die Suche des
  // Anschlusspunkts (Gerade über ANKER_SONDE_M) die Ecke nicht (Plan, Sammelliste S7)
  // eine Zufahrt (Nachtrag C, C4) ist kein Knoten: dort bleibt das Ende frei (Laubeggstrasse: Zufahrt «warum zu Fuss?» am Ende)
  const amKnoten = (p: P) => abzweigungen.some(z => !z.zufahrt && Math.hypot(z.p[0] - p[0], z.p[1] - p[1]) <= KNOTEN_ENDE_M)
  const zA = amKnoten(ab.achse[0]) ? 0 : ENDE_ZUGABE_M, zE = amKnoten(ab.achse[ab.achse.length - 1]) ? 0 : ENDE_ZUGABE_M
  const modell = bordmodell({ flaechen: av, achse: achseVerlaengert(ab.achse, zA, zE), abzweigungen, schrittM: Math.max(1, L + zA + zE),
    haltestellen: haltestellen.map(h => ({ p: h.p, seite: bordSeite(h.seite) })), auslegung })
  const station = (p: P) => (ab.stationFrei ?? ab.station)(p).s
  const sAchse = (p: P) => modell.achse.station(p).s, LM = modell.achse.laenge
  // an den Abschnittsenden (Schnitt des Bordmodells) gerade verlängert, nur für die Zeichnung; Lücken bleiben
  const richtungAb = (t: P[], vorn: boolean): P | null => {
    const a = vorn ? t[0] : t[t.length - 1]
    for (let i = 1; i < t.length; i++) {
      const b = vorn ? t[i] : t[t.length - 1 - i], d = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (d >= 0.5) return [(a[0] - b[0]) / d, (a[1] - b[1]) / d]   // vom Inneren nach aussen
    }
    return null
  }
  const verlaengert = (teile: P[][]): P[][] => teile.filter(t => t.length >= 2).map(t => {
    const aus = t.map(p => [p[0], p[1]] as P)
    const r0 = sAchse(t[0]) <= 0.05 ? richtungAb(t, true) : null, r1 = sAchse(t[t.length - 1]) >= LM - 0.05 ? richtungAb(t, false) : null
    if (r0) aus.unshift([t[0][0] + r0[0] * VERLAENGERUNG_M, t[0][1] + r0[1] * VERLAENGERUNG_M])
    if (r1) aus.push([t[t.length - 1][0] + r1[0] * VERLAENGERUNG_M, t[t.length - 1][1] + r1[1] * VERLAENGERUNG_M])
    return aus
  })
  const basis = {
    f: { A: verlaengert(modell.fuehrung[bordSeite('A')].teile), B: verlaengert(modell.fuehrung[bordSeite('B')].teile) },
    r: { A: verlaengert(modell.rand[bordSeite('A')].teile), B: verlaengert(modell.rand[bordSeite('B')].teile) },
  }
  const scharVon = (teile: P[][]): Schar => {
    const eimer = new Map<number, [number, number][]>()
    const s = teile.map(t => t.map(station))
    teile.forEach((t, ti) => {
      for (let j = 1; j < t.length; j++) {
        const lo = Math.floor((Math.min(s[ti][j - 1], s[ti][j]) - 1) / EIMER_M), hi = Math.floor((Math.max(s[ti][j - 1], s[ti][j]) + 1) / EIMER_M)
        for (let b = lo; b <= hi; b++) { const l = eimer.get(b); if (l) l.push([ti, j]); else eimer.set(b, [[ti, j]]) }
      }
    })
    return { teile, eimer, s }
  }
  // Parallele nach innen (positiver Abstand) bzw. aussen: die Teile laufen in Achsrichtung, links (Seite B) liegt die Fahrbahn rechts davon
  const cache = new Map<string, Schar>()
  const schar = (art: 'f' | 'r', seite: PlanSeite, abstand: number): Schar => {
    const key = `${art}${seite}${abstand.toFixed(4)}`
    let x = cache.get(key)
    if (!x) {
      const bs = bordSeite(seite), zurFahrbahn: Seite = bs === 'links' ? 'rechts' : 'links', nachAussen: Seite = bs
      const teile = Math.abs(abstand) < 1e-9 ? basis[art][seite]
        : basis[art][seite].map(t => parallele(t, Math.abs(abstand), abstand > 0 ? zurFahrbahn : nachAussen)).filter(t => t.length >= 2)
      x = scharVon(teile)
      cache.set(key, x)
    }
    return x
  }
  // Schnitt der Achsnormalen an s mit der Schar; mehrere Treffer (Flanke): der innerste
  const schnitt = (x: Schar, s: number, innen: 1 | -1): number | null => {
    const o = ab.punkt(s, 0), e1 = ab.punkt(s, 1), r = sub(e1, o)
    let best: number | null = null
    for (const [ti, j] of x.eimer.get(Math.floor(s / EIMER_M)) ?? []) {
      const a = x.teile[ti][j - 1], e = sub(x.teile[ti][j], a), den = kreuz(r, e)
      if (Math.abs(den) < 1e-12) continue
      const w = sub(a, o), t = kreuz(w, e) / den, u = kreuz(w, r) / den
      if (u < -1e-9 || u > 1 + 1e-9 || Math.abs(t) > Q_GRENZE_M) continue
      if (best === null || t * innen > best * innen) best = t
    }
    return best
  }
  const hat = { A: basis.f.A.length > 0, B: basis.f.B.length > 0 }
  const hatRand = { A: basis.r.A.length > 0, B: basis.r.B.length > 0 }
  return {
    modell, hat, hatRand,
    kante: (seite, s, abstand) => (hat[seite] ? schnitt(schar('f', seite, abstand), s, innenQ(seite)) : null),
    bordKante: (seite, s, abstand) => (hatRand[seite] ? schnitt(schar('r', seite, abstand), s, innenQ(seite)) : null),
    anteil: (seite, s0, s1) => {
      if (!(s1 > s0) || !hat[seite]) return 0
      const iv = schar('f', seite, 0).s.map(ss => [Math.max(s0, Math.min(...ss)), Math.min(s1, Math.max(...ss))]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])
      let summe = 0, bis = s0
      for (const [a, b] of iv) { if (b > bis) { summe += b - Math.max(a, bis); bis = b } }
      return summe / (s1 - s0)
    },
    stationen: (linien, s0, s1) => {
      const aus: number[] = []
      const dazu = (s: number) => { if (s > s0 && s < s1) aus.push(s) }
      for (const l of linien) {
        if (!(l.rand ? hatRand : hat)[l.seite]) continue
        const x = schar(l.rand ? 'r' : 'f', l.seite, l.abstand)
        x.teile.forEach((t, ti) => {
          const ss = x.s[ti], n = t.length
          if (n < 2) return
          // Enden knapp innerhalb (eine Lücke beginnt dort, nicht an der nächsten ganzen Station)
          const dir = ss[n - 1] >= ss[0] ? 1 : -1
          dazu(ss[0] + dir * 1e-3); dazu(ss[n - 1] - dir * 1e-3)
          for (let i = 1; i < n - 1; i++) {
            const a = sub(t[i], t[i - 1]), b = sub(t[i + 1], t[i]), la = Math.hypot(a[0], a[1]), lb = Math.hypot(b[0], b[1])
            if (la < 0.01 || lb < 0.01) continue
            const w = Math.abs(Math.atan2(kreuz(a, b), a[0] * b[0] + a[1] * b[1])) * 180 / Math.PI
            if (w > ECKE_GRAD) { dazu(ss[i] - ECKE_DS); dazu(ss[i] + ECKE_DS) }
          }
        })
      }
      return aus.sort((a, b) => a - b)
    },
  }
}

// Gemerkt je Abwicklung, Flächen und Eingabe (Abzweigungen, Haltestellen): der Bericht zeichnet denselben Abschnitt auf mehreren
// Blättern, und PlanSvg rechnet bei jedem Rendern; das Bordmodell braucht für 600 m einige Dutzend Millisekunden
const GEMERKT = new WeakMap<object, WeakMap<object, Map<string, PlanBord | null>>>()
export function planBordGemerkt(ab: Abwicklung, flaechen: readonly PlanFlaeche[], abzweigungen: readonly Abzweigung[] = [],
  haltestellen: readonly { p: P; seite: PlanSeite }[] = [], auslegung: BordAuslegung = {}): PlanBord | null {
  if (!flaechen.some(f => f.lv?.length)) return null
  const schluessel = JSON.stringify([abzweigungen.map(z => [z.p, z.arm ?? null, z.seite ?? null, z.nurInsel ?? false]), haltestellen.map(h => [h.p, h.seite]),
    auslegung.eigenerRand === false ? 'phys' : 'eigen'])
  let jeAb = GEMERKT.get(ab)
  if (!jeAb) { jeAb = new WeakMap(); GEMERKT.set(ab, jeAb) }
  let jeFl = jeAb.get(flaechen)
  if (!jeFl) { jeFl = new Map(); jeAb.set(flaechen, jeFl) }
  if (jeFl.has(schluessel)) return jeFl.get(schluessel)!
  const pb = planBord(ab, flaechen, abzweigungen, haltestellen, auslegung)
  if (jeFl.size >= 8) jeFl.clear()
  jeFl.set(schluessel, pb)
  return pb
}
