// ── Grundansicht «Bewerten» oder «Planen» (seit 13.11.2026, Plan «Zwei Grundansichten», Etappe Z1) ──
//
// Bewerten zeigt nur, was die Note braucht; Planen dazu den Bestand, die Aufteilung und die Planung je Segment. Die Ansicht
// liegt im Browser (localStorage «vrc.ansicht»), nicht in der Fall-Datei: Format 1 bleibt, ältere Fälle laufen unverändert.
// Beim Laden eines Falls öffnet sich «Planen», sobald ein Abschnitt eine Planung hat, sonst die gemerkte Ansicht.

import type { Section } from './strecke'

export type Ansicht = 'bewerten' | 'planen'
export const ANSICHT_SCHLUESSEL = 'vrc.ansicht'
type Speicher = Pick<Storage, 'getItem' | 'setItem'>
const lokal = (): Speicher | null => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }

/** Gemerkte Ansicht; null ohne Speicher oder ohne gültigen Eintrag */
export function ansichtLesen(speicher: Speicher | null = lokal()): Ansicht | null {
  try { const v = speicher?.getItem(ANSICHT_SCHLUESSEL); return v === 'bewerten' || v === 'planen' ? v : null } catch { return null }
}
/** Ansicht merken; ohne Speicher (gesperrt, voll) gilt sie nur für diese Sitzung */
export function ansichtMerken(a: Ansicht, speicher: Speicher | null = lokal()): void {
  try { speicher?.setItem(ANSICHT_SCHLUESSEL, a) } catch { /* nur für diese Sitzung */ }
}
/** Ansicht für einen geladenen Fall: mit Planung «Planen», sonst die gemerkte, zu Beginn «Bewerten» */
export const ansichtAbleiten = (sections: readonly Section[], gemerkt: Ansicht | null | undefined): Ansicht =>
  sections.some(s => !!s.aufteilung) ? 'planen' : gemerkt ?? 'bewerten'
