import type { Section } from './strecke'
import type { Stadt } from './fuehrungsform'
import type { P } from './lv95'
import type { AvFlaeche } from './av'
import { haltestelleninselUebernehmen } from './aufteilung'
import { mittelinsel, type Fahrbahnbreite, type Mittelinsel, type Haltestelleninsel } from './breitenmessung'
import { fahrbahnbreiteAv, type MessOsm } from './messquerschnitt'

export interface AvBreitenErgebnis { messung: Fahrbahnbreite | null; insel: Mittelinsel | null; hsi: Haltestelleninsel | null }
/** Dieselbe Ermittlung für Messknopf und automatisches Nachladen. Die Haltestellenzuordnung liefert der bestehende OSM-/AV-Weg. */
// insel: Mittelinsel des Abschnitts, wenn sie der Aufrufer schon kennt (App.inselAbschnitt: je Segment, mit Handwerten)
// Seit 13.11.2026 (Plan AV-Geometrie A3) misst die Fahrbahn am AV-Bord (messquerschnitt.fahrbahnbreiteAv: Median der Messquerschnitte alle
// 1 m senkrecht zum Bord), ohne Bord wie bisher quer zur OSM-Achse (messung 'osm'). achsen in Richtung der Seite A (App.avAchsen(s, true)):
// so rechnet dieselbe Messung wie die Segmentwerte (gemerkt je Flächenliste und Achse).
export function avBreiteErmitteln(achsen: P[][], flaechen: AvFlaeche[], hsi: Haltestelleninsel | null = null, insel?: Mittelinsel | null,
  osm: MessOsm | null = null): AvBreitenErgebnis {
  return { messung: fahrbahnbreiteAv(achsen, flaechen, undefined, osm), insel: insel !== undefined ? insel : mittelinsel(achsen, flaechen), hsi }
}
export function avBreiteUebernehmen(s: Section, r: AvBreitenErgebnis, stadt: Stadt, nachfuehren: (s: Section) => Section = s => s): Section {
  if (r.hsi && Number.isFinite(r.hsi.innen)) return haltestelleninselUebernehmen(s, r.hsi, stadt, true)
  if (!r.messung || !Number.isFinite(r.messung.median)) return s
  return nachfuehren({ ...s, fahrbahnbreite: Math.round(r.messung.median * 10) / 10,
    mittelinsel: r.insel, quelle: { ...s.quelle, fahrbahnbreite: 'av' } })
}
/** Erst im aktuellen Zustand entscheiden: Eine eigene oder bestätigte Änderung während des Abrufs bleibt erhalten. */
export function avNachladenUebernehmen(s: Section, r: AvBreitenErgebnis, stadt: Stadt, nachfuehren: (s: Section) => Section = s => s): Section {
  return s.quelle.fahrbahnbreite === 'av' ? avBreiteUebernehmen(s, r, stadt, nachfuehren) : s
}
