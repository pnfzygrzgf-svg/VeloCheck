// ── Fussgängerstreifen von Hand im VeloroutenCheck (seit 14.11.2026, Plan AV-Geometrie A5) ─────────────────────────────────────
// Ein Klick auf einen Fussgängerstreifen (FGS) im Plan öffnet den Bearbeiter wie im fgsCheck: die Teilstreifen erscheinen mit ziehbaren
// Enden auf der Karte, ein Ende nahe der AV-Bordkante wird an ihr gefangen und liegt wie die gerechneten Enden 0,30 m davor, die Breite ist änderbar,
// «zurücksetzen» löscht die Angabe von Hand. Gespeichert am Abschnitt (Section.fgsHand) je FGS: Kennung des OSM-Knotens, ein Querungsweg
// ohne Knoten mit «w» und der Kennung des Wegs. Die reine Rechnung (Datentyp, Prüfung, Teilen, Fangen am Bord, Anwenden auf die
// Streifengeometrie) liegt im Kartenbaustein (kartenbaustein/streifenHand.ts), damit fgsCheck und VeloroutenCheck dasselbe tun; hier nur,
// was der VeloroutenCheck dazu braucht: Kennung, Liste am Abschnitt, Verteilen bei der Neubildung, Linien zum Fangen.
import type { FgsBestand } from './bestandOsm'
import type { PlanBord } from './planBord'
import type { Section } from './strecke'
import type { Cand } from './VeloMap'
import { nachAchseVerteilen } from './haltestelleGemessen'
import type { P } from './kartenbaustein/bordmodell'
import { streifenFangLinien, type StreifenVonHand, type TeilHand } from './kartenbaustein/streifenHand'

/** Kennung eines FGS für die Angabe von Hand: OSM-Knoten, bei einem Querungsweg ohne Knoten «w» und die Kennung des Wegs */
export const fgsSchluessel = (f: Pick<FgsBestand, 'id' | 'quelle'>): string => (f.quelle === 'weg' ? `w${f.id}` : String(f.id))

/** Angabe von Hand zum FGS f in der Liste des Abschnitts, sonst undefined */
export const fgsHandVon = (liste: readonly StreifenVonHand[] | undefined, f: Pick<FgsBestand, 'id' | 'quelle'>): StreifenVonHand | undefined =>
  liste?.find(h => h.id === fgsSchluessel(f))

/** Liste mit der Angabe neu (ersetzt die mit derselben Kennung, sonst angehängt); Enden auf den Zentimeter gerundet */
export function fgsHandSetzen(liste: readonly StreifenVonHand[] | undefined, neu: StreifenVonHand): StreifenVonHand[] {
  const r = (p: P): P => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]
  const x: StreifenVonHand = { id: neu.id, teile: neu.teile.map(t => ({ p0: r(t.p0), p1: r(t.p1) })), ...(neu.breite != null ? { breite: neu.breite } : {}) }
  const alt = liste ?? []
  return alt.some(h => h.id === x.id) ? alt.map(h => (h.id === x.id ? x : h)) : [...alt, x]
}

/** Liste ohne die Angabe id; undefined, wenn sie leer wird */
export function fgsHandOhne(liste: readonly StreifenVonHand[] | undefined, id: string): StreifenVonHand[] | undefined {
  const rest = (liste ?? []).filter(h => h.id !== id)
  return rest.length ? rest : undefined
}

/** Mitte eines Streifens von Hand (Mittel aller Enden) */
export const fgsHandMitte = (h: StreifenVonHand): P => {
  const pts = h.teile.flatMap(t => [t.p0, t.p1])
  return [pts.reduce((m, p) => m + p[0], 0) / pts.length, pts.reduce((m, p) => m + p[1], 0) / pts.length]
}

/** Neubildung der Abschnitte: die Angaben aller alten Abschnitte an den neuen, dessen Segment ihre Mitte trägt (wie die Haltestellenmessungen) */
export const fgsHandVerteilen = (alt: readonly Section[], neu: readonly Section[], cands: readonly Pick<Cand, 'id' | 'geom'>[]) =>
  nachAchseVerteilen(alt, neu, cands, s => s.fgsHand, fgsHandMitte, h => h.id)

/**
 * Linien zum Fangen der Enden aus dem Bordmodell des Abschnitts (planBord, dasselbe wie im Plan): der Bord beider Seiten, wie ihn die
 * gerechneten Enden schneiden (über die Öffnung eines Fusswegs in der Fläche Strasse_Weg gerade), und alle Bordstücke mit Bord dahinter
 * (Inseln, Flanken), streifenHand.streifenFangLinien. Leer ohne Bordmodell (keine Lage der AV-Flächen).
 */
export const fgsFangLinien = (pb: Pick<PlanBord, 'modell'> | null): P[][] => (pb ? streifenFangLinien(pb.modell) : [])

/** Länge eines Teilstreifens [m] */
export const teilLaenge = (t: TeilHand): number => Math.hypot(t.p1[0] - t.p0[0], t.p1[1] - t.p0[1])

/** Klick auf einen FGS im Plan: was der Bearbeiter zum Anfang braucht (die gezeichneten Teile in LV95, Breite, ob schon von Hand) */
export interface FgsKlick { id: string; titel: string; teile: TeilHand[]; breite: number; vonHand: boolean }
