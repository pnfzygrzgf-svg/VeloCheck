// ── Entscheidungen der Segmenttabelle ohne Oberfläche (seit 16.11.2026, Codeprüfung VC44 zu VC14/VC15) ──
// Was beim Verlassen eines Felds bzw. bei einer Wahl in die Werte von Hand geht, als reine Funktionen: SegmentTabelle ruft sie auf,
// die Tests prüfen sie ohne Browser. Ergebnis eines Felds: ungueltig (ausserhalb der Grenzen von fallLesen, VC5; das Feld zeigt den
// Grund) oder patch (null = nichts ändern).
import type { SegmentHand, WaySeite } from './strecke'

export type FeldErgebnis = { ungueltig: true } | { ungueltig?: false; patch: Partial<SegmentHand> | null }

/** Zahl aus einem Feld («1,80», «1'200»); leer oder unlesbar: undefined */
export const zahlAusFeld = (v: string): number | undefined => {
  const n = Number(v.replace(',', '.').replace(/[’']/g, ''))
  return v.trim() && Number.isFinite(n) ? n : undefined
}
/** angezeigter (auf 2 Stellen gerundeter) Wert; VC14: verglichen wird mit ihm, nicht mit dem ungerundeten */
export const angezeigt = (x: number | null | undefined): number | undefined => (x == null || !Number.isFinite(x) ? undefined : Math.round(x * 100) / 100)

/** Breite der Führungsform (0–10 m): ein Wert von Hand nur, wenn er vom angezeigten abweicht */
export function breiteAusFeld(text: string, bisher: number, w: WaySeite): FeldErgebnis {
  const n = zahlAusFeld(text)
  if (n !== undefined && !(n >= 0 && n <= 10)) return { ungueltig: true }
  return { patch: n !== angezeigt(bisher) ? { breite: { [w]: n } } : null }
}

/** Trottoir (0–20 m; 0 = keines, leer = zurück zur AV): bisher = angezeigter Wert, handGesetzt = ein Wert von Hand besteht */
export function trottoirAusFeld(text: string, bisher: number | null | undefined, handGesetzt: boolean, way: WaySeite): FeldErgebnis {
  const n = text.trim() === '' ? undefined : zahlAusFeld(text)
  if (n !== undefined && !(n >= 0 && n <= 20)) return { ungueltig: true }
  if (n === undefined) return { patch: handGesetzt ? { trottoir: { [way]: undefined } } : null }
  return { patch: n !== angezeigt(bisher) ? { trottoir: { [way]: n > 0 ? n : null } } : null }
}

/** Wahl der Haltestelle einer Seite (ws): «nein», «ja» oder ein Typ. VC15: «nein» ändert die Haltestelle am Segment nur, wenn auch die
 *  andere Seite keine hat (sonst löschte haltestelle: undefined den Handwert der anderen Seite); oevHalt: Haltestelle aus dem Geoportal */
export function haltestelleWahl(wert: string, ws: WaySeite, hand: SegmentHand | undefined, einbahn: boolean, oevHalt: boolean | undefined): Partial<SegmentHand> {
  const andereWs: WaySeite = ws === 'rechts' ? 'links' : 'rechts'
  if (wert === 'nein') {
    const andereOhne = einbahn || !!hand?.ohneHaltestelle?.[andereWs]
    return { haltestellentyp: { [ws]: undefined }, ohneHaltestelle: { [ws]: true }, ...(andereOhne ? { haltestelle: oevHalt ? false : undefined } : {}) }
  }
  const typ = wert === 'ja' ? undefined : (wert as NonNullable<SegmentHand['haltestellentyp']>[WaySeite])
  return { haltestellentyp: { [ws]: typ }, ohneHaltestelle: { [ws]: undefined }, haltestelle: oevHalt ? undefined : true }
}
