// Städte-Konfiguration (seit 12.11.2026 aus App.tsx herausgelöst, Etappe E0a): CITIES, SCHWEIZ und cfgFuer
// brauchen keine React-Zustände und werden von der Abschnittsmaske und der Planung gemeinsam genutzt.
import { BREITEN_ZUERICH, BREITEN_BASEL, BREITEN_LUZERN, type IstFuehrungsform, type Routentyp, type BreitenSoll, type Stadt } from './fuehrungsform'
import type { Cand, Stop } from './VeloMap'
import type { EbenenDaten } from './ebenen'
import type { Section } from './strecke'
import { ROUTENNETZ, type RoutennetzWms } from './routennetz'
import { loadOevFromOsm, type Anreicherung } from './cityShared'
import * as bern from './bern'
import * as zurich from './zurich'
import * as basel from './basel'
import * as luzern from './luzern'
// import * as stgallen from './stgallen'   // St. Gallen vorerst nicht weiterverfolgt (siehe CITIES)
import { type OevInfo } from './bern'
import type { ParkStadt } from './parkierung'

// ── Städte-Registry: pro Stadt die Datenquellen + Beschriftungen bündeln ───────
// Alle Adapter (bern/zurich/basel/luzern/stgallen.ts) tragen dieselben Schnittstellen.
export const cfgFuer = (s?: Section): CityCfg => s?.datenOrt?.stadt ? CITIES[s.datenOrt.stadt] : SCHWEIZ
export type CityId = Stadt   // 'bern' | 'zurich' | 'basel' | 'luzern' (St. Gallen vorerst nicht weiterverfolgt)
export type LoadOevResult = { byId: Map<number, OevInfo & { oevQuelle?: 'amtlich' | 'osm' }>; stops: Stop[]; fehler: string[]; ebenen?: EbenenDaten }
export interface CityCfg {
  label: string                                   // Anzeigename (Meldungen, UI)
  osmArea: string                                 // OSM-Gebietsname für die Strassen-Abfrage
  center: [number, number]                        // Anfangs-Kartenmitte
  attribution: string                             // Quellenangabe der amtlichen Anreicherung (Chip/Karte)
  enrichCands: (cands: Cand[]) => Promise<Anreicherung>
  loadOev: (cands: Cand[]) => Promise<LoadOevResult>
  obsFile?: string                                // OpenBikeSensor-Snapshot (public/), falls vorhanden
  // Stand des OpenBikeSensor-Exports, angezeigt im Hinweis, Tooltip und CSV. Der Export selbst
  // trägt kein Datum; «Juni 2026» stützt sich auf die Dateidaten (Bern 22.06., Zürich 27.06.2026).
  obsStand?: string
  // Parkierung je Seite aus amtlichen Parkfeldern vorbelegen (parkierung.ts); fehlt der Eintrag,
  // gibt es keine Quelle (Basel: Parkfelder ohne Geometrie).
  parkierung?: ParkStadt
  velostreifenFile?: string                       // lokaler Markierungs-Snapshot (nicht öffentlich), falls vorhanden
  routennetz?: RoutennetzWms                       // Velonetz als zuschaltbare Kartenebene (seit 30.10.2026; alle vier Städte)
  luftbildFile?: string                           // Radstreifen aus dem Luftbild (öffentlicher Snapshot, nur Hinweis; Bern, Zürich, Basel)
  // Breite am Luftbild messen: Kanton der amtlichen Vermessung (geodienste.ch) für die Quellenangabe.
  // Fehlt er, gibt es die Messung nicht. Luzern gibt die AV nur mit Freigabe ab; dort dienen seit
  // 17.10.2026 die offenen Strassenflächen der Stadt als Ersatz (av.ts, ladeAvLuzern).
  avKanton?: string
  // Aufteilung planen (aufteilung.ts): Vorgaben der Stadt, wo sie fehlen die Berner (als «Ersatz Bern» ausgewiesen).
  aufteilung?: boolean
  breiten?: Partial<Record<IstFuehrungsform, BreitenSoll>>  // stadtspezifische Breiten-Sollwerte (sonst Bern)
  breitenQuelle?: string                          // Quellenangabe der stadtspez. Breiten (sonst „Masterplan Bern")
  standardDoc: { titel: string; url: string }     // massgebendes Grundlagendokument (Rechnerseite)
  routenOptions?: { value: Routentyp; label: string }[]  // stadtspez. Routentyp-Labels (sonst kanonische Namen)
}
export const CITIES: Record<CityId, CityCfg> = {
  bern: {
    label: 'Bern', osmArea: 'Bern', center: [46.948, 7.447],
    attribution: 'Geodaten Stadt Bern',
    enrichCands: bern.enrichCands, loadOev: bern.loadOev, obsFile: 'obs_bern.json', obsStand: undefined,
    parkierung: 'bern',
    velostreifenFile: 'velostreifen_bern.json',   // lokaler Snapshot; im öffentlichen Build nicht vorhanden
    luftbildFile: 'luftbild_bern.json',           // öffentlich (tools/luftbild_bern.py)
    routennetz: ROUTENNETZ.bern,   // Kartenebene «Routennetz» (routennetz.ts, seit 30.10.2026)
    avKanton: 'Bern',                             // Breitenmessung (seit 15.10.2026)
    aufteilung: true,                             // Aufteilung planen (seit 16.10.2026)
    standardDoc: {
      titel: 'Standards Masterplans Veloinfrastruktur Stadt Bern',
      url: 'https://www.bern.ch/velohauptstadt/infrastruktur/masterplan-veloinfrastruktur',
    },
    // Bern verwendet die kanonischen Namen direkt → kein routenOptions nötig
  },
  zurich: {
    label: 'Zürich', osmArea: 'Zürich', center: [47.374, 8.541],
    attribution: 'Geodaten Stadt Zürich',
    enrichCands: zurich.enrichCands, loadOev: zurich.loadOev, obsFile: 'obs_zurich.json', obsStand: undefined,
    parkierung: 'zurich',
    breiten: BREITEN_ZUERICH, breitenQuelle: 'Velostandards Zürich',   // Rest → Bern-Fallback
    avKanton: 'Zürich',                           // Breitenmessung (seit 16.10.2026)
    routennetz: ROUTENNETZ.zurich,   // Kartenebene «Routennetz» (routennetz.ts, seit 30.10.2026)
    aufteilung: true,                             // Aufteilung planen (seit 17.10.2026)
    luftbildFile: 'luftbild_zurich.json',         // öffentlich (tools/luftbild_stadt.py), seit 16.10.2026
    standardDoc: {
      titel: 'Velostandards Stadt Zürich',
      url: 'https://www.stadt-zuerich.ch/content/dam/web/de/aktuell/publikationen/2024/velostandards-stadt-zuerich/velostandards-stadt-zuerich.pdf',
    },
    routenOptions: [
      { value: 'Velohauptroute', label: 'Velovorzugsroute' },
      { value: 'Veloroute',      label: 'Hauptnetz' },
    ],
  },
  basel: {
    label: 'Basel', osmArea: 'Basel', center: [47.557, 7.589],
    attribution: 'Geodaten Kanton Basel-Stadt',
    enrichCands: basel.enrichCands, loadOev: basel.loadOev,   // kein OBS-Snapshot
    breiten: BREITEN_BASEL, breitenQuelle: 'Standards Basel-Stadt',
    avKanton: 'Basel-Stadt',                      // Breitenmessung (seit 16.10.2026)
    routennetz: ROUTENNETZ.basel,   // Kartenebene «Routennetz» (routennetz.ts, seit 30.10.2026)
    aufteilung: true,                             // Aufteilung planen (seit 17.10.2026)
    luftbildFile: 'luftbild_basel.json',          // öffentlich (tools/luftbild_stadt.py), seit 16.10.2026
    standardDoc: {
      titel: 'Standards Fuss- und Velo-Verkehrsinfrastruktur',
      url: 'https://media.bs.ch/original_file/72373a2c610e23b19ae61cd148ad22f35b3d1fe2/2024-09-27-standards-fvv-is-bs.pdf',
    },
    routenOptions: [
      { value: 'Velohauptroute', label: 'Vorzugsroute' },
      { value: 'Veloroute',      label: 'Pendler-/Basisroute' },
    ],
  },
  luzern: {
    label: 'Luzern', osmArea: 'Luzern', center: [47.050, 8.307],
    attribution: 'Geodaten Stadt Luzern',
    enrichCands: luzern.enrichCands, loadOev: luzern.loadOev,   // kein Tram, kein OBS-Snapshot
    parkierung: 'luzern',
    breiten: BREITEN_LUZERN, breitenQuelle: 'Standards Stadt Luzern',
    avKanton: 'Luzern',                           // Strassenflächen der Stadt statt AV (seit 17.10.2026)
    routennetz: ROUTENNETZ.luzern,   // Kartenebene «Routennetz» (routennetz.ts, seit 30.10.2026)
    aufteilung: true,                             // Aufteilung planen (seit 17.10.2026)
    standardDoc: {
      titel: 'Standards Veloverkehr Stadt Luzern',
      url: 'https://www.stadtluzern.ch/_docn/2965064/Standards_Veloverkehr.pdf',
    },
    routenOptions: [
      { value: 'Velohauptroute', label: 'Velohauptroute' },
      { value: 'Veloroute',      label: 'Hauptroute' },
    ],
  },
  // St. Gallen vorerst nicht weiterverfolgt → nicht auswählbar. Adapter (stgallen.ts) bleibt
  // erhalten; zum Reaktivieren den Eintrag (und den Import oben) wieder einkommentieren.
  // stgallen: {
  //   label: 'St. Gallen', osmArea: 'St. Gallen', center: [47.424, 9.377],
  //   attribution: 'Geodaten Stadt St. Gallen',
  //   enrichCands: stgallen.enrichCands, loadOev: stgallen.loadOev,   // kein Tram, kein OBS-Snapshot
  // },
}

export const SCHWEIZ: CityCfg = {
  ...CITIES.bern, label: 'Schweiz', osmArea: '', center: [46.8, 8.2], attribution: 'örtlich zuständige Quellen; schweizweite Bundesdaten',
  enrichCands: async cands => ({ cands, fehler: [] }), loadOev: cands => loadOevFromOsm(cands),
  obsFile: undefined, obsStand: undefined, velostreifenFile: undefined, luftbildFile: undefined,
  parkierung: undefined, routennetz: undefined, avKanton: 'Schweiz',
}
