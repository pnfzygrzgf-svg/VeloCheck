import { standardText } from './gebiet'
import { E5Abschnitt } from './E5Abschnitt'
import { Datenstaende } from './Datenstaende'
// ── Bericht «Aufteilung planen»: Druckansicht, als PDF über den Druckdialog ──
//
// Muster aus fgsCheck (Bericht.tsx): eigene Ansicht über der App, als Portal im body, A4 hoch per
// @media print (index.css). Das Kartenbild ist KEIN Leaflet-Ausschnitt (Kacheln laden beim Drucken
// oft nicht fertig, Leaflet verschiebt Ebenen mit CSS-Transforms), sondern ein einziges Luftbild per
// WMS (wms.geo.admin.ch, EPSG:2056) mit einer SVG-Zeichnung darüber: Achse des Abschnitts (rote Linie, ohne Pfeil), AV-Flächen
// und Parkfelder, sofern geladen. Bild und Geometrie sind beide in LV95, die Zuordnung ist eine reine
// Verschiebung und Skalierung. «Drucken» wird frei, wenn das Bild geladen ist, nicht geladen werden
// konnte oder nach BILD_ZEITGRENZE_MS nicht da ist (dann ohne Hintergrund, mit Hinweis).

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { P } from './lv95'
import type { AvFlaeche } from './av'
import type { ParkFlaeche } from './parkierung'
import type { AbschnittErgebnis, SeitenErgebnis } from './bewertung'
import { erfuellungsgrad } from './fuehrungsform'
import { dtvAssumed, type Quelle, type Section, type Seite } from './strecke'
import type { Routentyp, Stadt } from './fuehrungsform'
import { numDE } from './csv'
import { formAnzeige, type NotenErgebnis } from './fuehrungsform'
import { BASEL_DTV_ANNAHME } from './baselStandard'
import {
  bilanz, bilanzText, bewerteAufteilung, mitSeitenraum, bildVon, pruefeKernfahrbahn, pruefeTeil, pruefungText, haltUmfeld, startAufteilung, umfeldVon, linksDerMitte,
  BILD_LABEL, FUSSNETZ, FUSS_QUELLE, STANDARD_QUELLE, MARKIERUNG_LABEL, RICHTWERT_QUELLE, LICHTRAUM_QUELLE, teilName, parkFeldText, type Aufteilung,
  auf5cm, istSchutzinsel, SCHUTZINSEL_MAX_M, herkunftVon,
} from './aufteilung'
import { SkizzeSvg, breiteCm, kennwerteText } from './Querschnitt'
import { quellenFuer, quellenZeile } from './quellen'
import { AV_FARBEN, PARK_FARBE, PARKVERBOT_FARBE } from './farben'
import { ausschnitt, flugjahrKacheln, ladeFlugjahre, wmsBildUrl } from './kartenbild'
import { heuteRest, heuteRestZeile, KONZEPT_HAND, type SegmentBericht } from './segmentplanung'
import { PlanSvg, PlanTitelblock, Uebersicht, PLAN_NAME, pxJeM, planRahmen, planAusrichtungText, planQuellenKurz, Q_MAX, TITELBLOCK_ABSTAND_MM, type Massstab, type PlanDaten } from './Bestandsplan'
import { planblattBreiteMm, planblattBreitePx, planPasstAufRolle, rollenHinweis } from './BestandBericht'
import { luftbildFuer, type LuftbildAbgewickelt } from './bestandLuftbild'
import { lageAbbildung, type LageAbbildung, type PlanModus } from './bestand'
import type { LuftbildQuelle } from './markierungen'
import { useDruckauftrag, druckRegel, RAND_MM, type Rolle } from './druck'

const APP_URL = 'https://veloroutencheck.ch/'

// Quelle von Routentyp, DTV und Tempo im Bericht: «amtlich» je Stadt mit dem Dienst (wie im README, Datenherkunft)
const DTV_AMTLICH: Record<Stadt, string> = {
  bern: 'Flächendeckende Verkehrsdaten, Geodaten Stadt Bern',
  zurich: 'Verkehrsmessstellen, Kanton Zürich',
  basel: 'Verkehrszähldaten, Kanton Basel-Stadt',
  luzern: 'Verkehrszähldaten, Stadt Luzern',
}
const TEMPO_AMTLICH: Partial<Record<Stadt, string>> = {
  bern: 'Signalisierte Höchstgeschwindigkeit, Geodaten Stadt Bern',
  basel: 'Strassen und Wege, Kanton Basel-Stadt',
}
const ROUTENTYP_AMTLICH: Record<Stadt, string> = {
  bern: 'Veloroutennetz Masterplan Veloinfrastruktur, Geodaten Stadt Bern',
  zurich: 'Velonetzplanung, Stadt Zürich',
  basel: 'Teilrichtplan Velo, Kanton Basel-Stadt',
  luzern: 'Velonetz, Stadt Luzern',
}
function quelleText(q: Quelle | undefined, amtlich: string | undefined): string {
  switch (q) {
    case 'amtlich': return amtlich ?? 'Geoportal der Stadt'
    case 'osm': return 'OpenStreetMap'
    case 'modell': return 'ARE · NPVM (modelliert)'
    case 'bestaetigt': return 'gewählte Quelle; Herkunft beim Abschnitt'
    case 'manuell': return 'von Hand eingegeben'
    default: return 'Quelle unbekannt'
  }
}
const BILD_PX_MAX = 1400, BILD_PX_MIN = 1000
const BILD_ZEITGRENZE_MS = 20000
const VB = 1000                        // Breite der SVG-Zeichnung in Einheiten
const DRUCK_PX = 700                   // Breite der Skizzen im Druck [px] (Schriftgrösse der Masse)

function BerichtKarte({ achsen, av, park, nr, flugjahr, onBereit }: {
  achsen: P[][]; av: AvFlaeche[]; park: ParkFlaeche[]; nr: number; flugjahr: string; onBereit: (s: 'laedt' | 'ok' | 'fehler') => void
}) {
  const box = useMemo(() => ausschnitt(achsen), [achsen])
  const [geladen, setGeladen] = useState<{ url: string; ok: boolean } | null>(null)
  const [e0, n0, e1, n1] = box ?? [0, 0, 1, 1]
  const wM = e1 - e0, hM = n1 - n0
  const bw = Math.min(BILD_PX_MAX, Math.max(BILD_PX_MIN, Math.round(wM / 0.1)))
  const bh = Math.round(hM / (wM / bw))
  const url = box ? wmsBildUrl(box, bw, bh) : ''
  const status: 'laedt' | 'ok' | 'fehler' = !box ? 'fehler' : geladen?.url !== url ? 'laedt' : geladen.ok ? 'ok' : 'fehler'
  useEffect(() => { onBereit(status) }, [status, onBereit])
  useEffect(() => {
    if (!url) return
    const t = setTimeout(() => setGeladen(g => (g?.url === url ? g : { url, ok: false })), BILD_ZEITGRENZE_MS)
    return () => clearTimeout(t)
  }, [url])
  if (!box) return null
  const s = VB / wM, vh = hM * s
  const xy = (p: P) => `${((p[0] - e0) * s).toFixed(1)},${((n1 - p[1]) * s).toFixed(1)}`
  const pfad = (ringe: P[][]) => ringe.filter(r => r.length).map(r => 'M' + r.map(xy).join('L') + 'Z').join(' ')
  const imBild = (ringe: P[][]) => ringe[0]?.some(p => p[0] >= e0 && p[0] <= e1 && p[1] >= n0 && p[1] <= n1)
  // Marker wie auf der Karte (VeloMap): Nummer des Abschnitts in der Mitte der längsten Linie, das Dreieck
  // am Rand zeigt die Fahrtrichtung der Seite A (achsen laufen in dieser Richtung), die Blickrichtung der Skizzen
  const laengste = achsen.reduce<P[]>((a, l) => (l.length >= 2 && strecke(l) > strecke(a) ? l : a), [])
  const marker = (() => {
    if (laengste.length < 2) return null
    const k = Math.min(Math.floor(laengste.length / 2), laengste.length - 2)
    const [p, q] = [laengste[k], laengste[k + 1]]
    const winkel = Math.atan2(q[0] - p[0], q[1] - p[1]) * 180 / Math.PI   // Peilung: 0 = Norden, im Uhrzeigersinn
    return { x: (p[0] - e0) * s, y: (n1 - p[1]) * s, winkel }
  })()
  const mass = [10, 20, 25, 50, 100, 200].reduce((b, x) => (Math.abs(x - wM / 5) < Math.abs(b - wM / 5) ? x : b), 20)

  return (
    <figure className="bericht-karte">
      <div className="bericht-bild" style={{ aspectRatio: `${bw} / ${bh}` }}>
        {status === 'fehler'
          ? <div className="bericht-ohne-bild klein">ohne Luftbild</div>
          : <img src={url} alt="Luftbild SWISSIMAGE des Abschnitts" onLoad={() => setGeladen({ url, ok: true })}
              onError={() => setGeladen({ url, ok: false })} />}
        <svg viewBox={`0 0 ${VB} ${vh.toFixed(1)}`} preserveAspectRatio="none" aria-label="Achse, AV-Flächen und Parkfelder">

          {av.filter(f => f.art in AV_FARBEN && imBild(f.ringe)).map((f, i) => (
            <path key={'a' + i} d={pfad(f.ringe)} fillRule="evenodd" fill={AV_FARBEN[f.art]} fillOpacity={0.25}
                  stroke={AV_FARBEN[f.art]} strokeWidth={0.8} />
          ))}
          {park.filter(f => imBild(f.ringe)).map((f, i) => (
            <path key={'p' + i} d={pfad(f.ringe)} fill={f.verbot ? PARKVERBOT_FARBE : PARK_FARBE} fillOpacity={0.4}
                  stroke={f.verbot ? PARKVERBOT_FARBE : PARK_FARBE} strokeWidth={1.2} />
          ))}
          {achsen.map((l, i) => (
            <g key={'l' + i}>
              <polyline points={l.map(xy).join(' ')} fill="none" stroke="#ffffff" strokeWidth={7} strokeLinecap="round" />
              <polyline points={l.map(xy).join(' ')} fill="none" stroke="#dc2626" strokeWidth={3.5} strokeLinecap="round" />
            </g>
          ))}

          {marker && (
            <g transform={`translate(${marker.x.toFixed(1)}, ${marker.y.toFixed(1)})`} aria-label={`Abschnitt ${nr}, Pfeil: Fahrtrichtung Seite A`}>
              <g transform={`rotate(${marker.winkel.toFixed(0)})`}>
                <path d="M0,-30 L10,-14 L-10,-14 Z" fill="#1e293b" stroke="#ffffff" strokeWidth={2.5} strokeLinejoin="round" paintOrder="stroke" />
              </g>
              <circle r={15} fill="#1e293b" stroke="#ffffff" strokeWidth={3} />
              <text y={6} fontSize={17} fontWeight={700} textAnchor="middle" fill="#ffffff">{nr}</text>
            </g>
          )}

          {/* Nordpfeil: Bild in LV95, Norden oben (Gitternord, in der Schweiz unter 2° von geografisch Nord) */}
          <g transform={`translate(${VB - 38}, 18)`} aria-label="Norden">
            <path d="M0,0 L13,40 L0,31 L-13,40 Z" fill="#000000" stroke="#ffffff" strokeWidth={2.5} strokeLinejoin="round" />
            <path d="M0,0 L0,31 L-13,40 Z" fill="#ffffff" />
            <text x={0} y={62} fontSize={18} fontWeight={700} textAnchor="middle" fill="#000000" stroke="#ffffff" strokeWidth={4}
                  paintOrder="stroke">N</text>
          </g>
          <g>
            <rect x={14} y={vh - 30} width={mass * s} height={6} fill="#000000" stroke="#ffffff" strokeWidth={1.5} />
            <text x={14} y={vh - 36} fontSize={15} fill="#000000" stroke="#ffffff" strokeWidth={4} paintOrder="stroke">{mass} m</text>
          </g>
        </svg>
      </div>
      {/* nur, was im Bild vorkommt, wie die Legenden der anderen Rechner */}
      <figcaption className="klein">Abschnitt rot{marker ? '; das Dreieck an der Nummer zeigt die Fahrtrichtung der Seite A und damit die Blickrichtung der Querschnitte' : ''}.
        {' '}Luftbild © swisstopo (SWISSIMAGE{flugjahr ? `, Flugjahr ${flugjahr}` : ''})
        {av.some(f => imBild(f.ringe)) ? '; Bodenbedeckung der amtlichen Vermessung' : ''}
        {park.some(f => !f.verbot && imBild(f.ringe)) ? '; Parkfelder blau' : ''}{park.some(f => f.verbot && imBild(f.ringe)) ? '; Parkverbotsfelder orange' : ''}.</figcaption>
    </figure>
  )
}

const strecke = (l: P[]) => l.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0)

// Beurteilung im Bericht (seit 22.10.2026): der Erfüllungsgrad vorne, die Note als Herleitung in
// Klammern, unabhängig von einer Einstellung in der App. Vorher folgte der Bericht dem Schalter «Anzeige»:
// «2,0 (Gar nicht erfüllt)» bzw. nur «Gar nicht erfüllt»; den Schalter gibt es nicht mehr.
const noteText = (n: number | null) =>
  n == null ? '–' : `${erfuellungsgrad(n)} (Note ${numDE(n, 1)})`
const OEV_TEXT: Record<string, string> = { keine: 'keine Haltestelle', bus_ab15: 'Bus ab 15 Min', bus_5_15: 'Bus 5 bis 15 Min', bus_unter5: 'Bus unter 5 Min', tram: 'Tram' }

/** Wie die Note entsteht, in einer Zeile (dieselben Bausteine wie die Erklärung in der App, fuehrungsform.NotenErgebnis) */
export function notenHerleitung(b: NotenErgebnis | undefined, abweichung?: string): string {
  if (!b || b.haltestellenbereich) return ''
  // Basel (VRC-01): Einordnung nach Tab. 3, Breitenvorgabe nach Tab. 4 (Standardmass bzw. begründet reduziert), Tab. 5 offen
  const bs = b.basel, bb = bs?.breite
  const basel = bs ? [`Basel: ${bs.form.text}`,
    ...(bb ? [`Breitenvorgabe ${bb.reduziertAngewendet ? `reduziertes Standardmass ${numDE(bb.soll, 2)} m (Abweichung nach Abschnitt 1.3: ${abweichung?.trim() ?? ''})` : `Standardmass ${numDE(bb.soll, 2)} m`}`,
      'ohne Umfeldzuschläge und Sicherheitsabstand geprüft (Tab. 5)'] : []),
    ...(bs.dwv ? [bs.dwv] : [])] : []
  if (b.offen) return b.offen
  if (b.noteFix || b.kapTramNote1) return ['Note nach Sonderregel', ...basel].join('; ')
  const minus = (text: string, x: number) => (x > 0 ? [`${text} −${numDE(x, 1)}`] : [])
  const roh = b.basisnote - b.breitenabzug - b.parkenAbzug - b.haltestelleAbzug - b.hsBreitenabzug
  return [b.erfuellt ? `Vorgabe ${formAnzeige(b.soll)} erfüllt: ${numDE(b.basisnote, 1)}` : `Vorgabe ${formAnzeige(b.soll)}, vorhanden ${formAnzeige(b.ist)}: ${numDE(b.basisnote, 1)}`,
    ...minus('Breite', b.breitenabzug), ...minus('Parkierung rechts', b.parkenAbzug), ...minus('Haltestelle', b.haltestelleAbzug + b.hsBreitenabzug),
    ...(b.tramDeckel != null ? [`Tram in der Fahrbahn: höchstens ${numDE(b.tramDeckel, 1)}`] : []),
    ...(Number.isFinite(b.note) && Math.abs(roh - b.note) > 0.001 ? [`auf halbe Noten gerundet: ${numDE(b.note, 1)}`] : []), ...basel].join('; ')
}
const formText = (f: Seite) => `${formAnzeige(f.ist) || '–'}${Number.isFinite(f.breite) ? ` ${numDE(f.breite, 2)} m` : ''}` +
  `${f.parkenRechts === 'ja' ? `, neben Parkierung${f.parkenSicherheitsstreifen ? ' mit Sicherheitsstreifen' : ''}` : ''}`

// Elemente einer Planung mit der Prüfung je Element (seit 12.11.2026, Etappe E7, als Baustein: Abschnitt und je Segment)
function ElementeTabelle({ a, sec, umfeld, rt, breiten }: {
  a: Aufteilung; sec: Section; umfeld: ReturnType<typeof umfeldVon>; rt: Routentyp; breiten?: Parameters<typeof bewerteAufteilung>[3]
}) {
  return (
    <table className="bericht-tabelle">
      <thead><tr><th>Nr.</th><th>Element</th><th>Breite</th><th>Ergebnis</th></tr></thead>
      <tbody>
        {a.teile.map((t, i) => {
          // Parkfelder am AV-Bord (seit 14.11.2026, Plan AV-Geometrie A4): erfasste Feldtiefe und angesetzte Breite (parkFeldText)
          const zusatz = [t.bild || bildVon(t) ? BILD_LABEL[bildVon(t)!] : '', t.markierung && t.markierung !== 'keine' && t.markierung in MARKIERUNG_LABEL
            ? MARKIERUNG_LABEL[t.markierung] : '', parkFeldText(t)].filter(Boolean).join(', ')
          return (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{teilName(t)}{zusatz && <div className="klein">{zusatz}</div>}</td>
              <td style={{ whiteSpace: 'nowrap' }}>{Number.isFinite(t.breite) ? `${numDE(t.breite, 2)} m` : '–'}
                {t.angenommen && <div className="klein">angenommen*</div>}</td>
              <td className="klein">{pruefungText(t, pruefeTeil(t, rt, breiten, { ...umfeld, halt: haltUmfeld(a.teile, i, sec, a), seite: linksDerMitte(a.teile)[i] ? 'B' : 'A' }))}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

// Status der Planung eines Segments im Bericht (Untertitel und Bewertungszeile)
export function segmentStatusText(g: SegmentBericht): string {
  switch (g.status) {
    case 'konzept': return 'Konzept'
    // seit 14.11.2026 (Plan Ablauf Bestand/Planung K4): das Konzept von Hand, wörtlich, mit Rest bzw. Fehlmass
    case 'konzeptHand': return KONZEPT_HAND
    case 'abweichung': return `Abweichung: ${g.text}${g.grund ? ` (${g.grund})` : ''}`
    case 'hand': return `von Hand: ${g.text}`
    default: return `offen: ${[g.hinweis, g.grund].filter(Boolean).join(' · ') || g.text || 'keine Planung möglich'}`
  }
}
// Zeile «Konzept: … · Abweichungen in Segmenten 3.6, 3.7» unter dem Ergebnis (Plan 7); ohne Segmente leer
// Seit 14.11.2026 (K4): beim Konzept von Hand «Konzept von Hand» (mit dem Vorschlag, von dem es ausging) und die Segmente mit Fehlmass
export function konzeptZeile(a: Aufteilung, segmente: SegmentBericht[] | undefined): string {
  if (!segmente?.length) return ''
  if (segmente.every(g => g.status === 'offen' && !g.planung)) return 'Kein Konzept: die Planung des Abschnitts ist wie heute; je Segment nur der Querschnitt von heute.'
  // ohne Konzept (Zustand «start»), aber mit Segmenten von Hand (seit 14.11.2026, «Von Hand anpassen» auch ohne Konzept)
  if (a.herkunft === 'start') {
    const nrn = segmente.filter(g => g.status === 'hand').map(g => g.nr)
    return `Kein Konzept: die Planung des Abschnitts ist wie heute · von Hand in ${nrn.length === 1 ? 'Segment' : 'Segmenten'} ${nrn.join(', ')}`
  }
  const vonHand = segmente.some(g => g.status === 'konzeptHand')
  const konzept = vonHand ? `${KONZEPT_HAND}${a.vorschlag?.trim() ? ` (ausgehend von «${a.vorschlag.trim()}»)` : ''}`
    : `Konzept: ${a.vorschlag?.trim() || 'Planung des Abschnitts'}`
  const fehl = segmente.filter(g => g.planVonHand && g.planRest && Number.isFinite(g.planRest.fahrbahn.rest) && g.planRest.fahrbahn.rest <= -0.005 + 1e-9).map(g => g.nr)
  const abw = segmente.filter(g => g.status === 'abweichung').map(g => g.nr)
  const hand = segmente.filter(g => g.status === 'hand').map(g => g.nr)
  const offen = segmente.filter(g => g.status === 'offen').map(g => g.nr)
  const teile = [
    ...(abw.length ? [`Abweichungen in ${abw.length === 1 ? 'Segment' : 'Segmenten'} ${abw.join(', ')}`] : []),
    ...(hand.length ? [`von Hand in ${hand.length === 1 ? 'Segment' : 'Segmenten'} ${hand.join(', ')}`] : []),
    ...(offen.length ? [`offen in ${offen.length === 1 ? 'Segment' : 'Segmenten'} ${offen.join(', ')}`] : []),
  ]
  const gilt = vonHand ? (segmente.length === 1 ? 'gilt wörtlich im Segment' : `gilt wörtlich in allen ${segmente.length} Segmenten`)
    : segmente.length === 1 ? 'gilt im Segment' : `gilt in allen ${segmente.length} Segmenten`
  const fehlText = fehl.length ? [`Fehlmass in ${fehl.length === 1 ? 'Segment' : 'Segmenten'} ${fehl.join(', ')}`] : []
  return [konzept, ...(teile.length ? teile : [gilt]), ...fehlText].join(' · ')
}
const notePfeil = (g: SegmentBericht) => `Note heute ${g.noteHeute != null ? numDE(g.noteHeute, 1) : '–'} → ${g.notePlan != null ? numDE(g.notePlan, 1) : '–'}`

// Inhalt der Seite (ohne Leiste und Portal), auch ohne Browser darstellbar (Test der Seitenzahl).
// Die Skizzen mit fester Druckbreite DRUCK_PX: A4 hoch mit 12 mm Rand, rund 186 mm.
// Seit 12.11.2026 (Etappe E7, Umsetzungsplan Abschnitt 7): segmente = Planung je Segment (segmentplanung.segmentBerichtDaten)
// mit «Querschnitte je Segment» (je Segment ein Paar Heute/Planung auf eigener Seite) und einer Zeile je Segment unter der
// Bewertung; plan = Plan von heute (PlanDaten) für die Übersichtsleiste mit Segmentnummern. Die Pläne selbst kommen nicht in
// den A4-Bericht, sondern als Rollenblätter in eigenen Druckaufträgen (Entscheid des Nutzers 12.11.2026, Plan 10).
export function BerichtSeite({ section, nr, heute, city, breiten, stadtName, routenLabel, rA, rB, achsen, av, park, quellen, avKanton, bez, setBez, onBild, basis, segmente, plan: uebersicht, planHinweis }: {
  section: Section & { aufteilung: Aufteilung }
  nr: number                              // Abschnitt-Nummer (1-basiert)
  heute: AbschnittErgebnis
  city: Parameters<typeof bewerteAufteilung>[2]
  breiten?: Parameters<typeof bewerteAufteilung>[3]   // stadtspezifische Breiten-Sollwerte
  stadtName: string
  routenLabel?: Partial<Record<Routentyp, string>>   // Namen der Routentypen in der Stadt (z. B. Zürich «Velovorzugsroute»)
  rA: string | null; rB: string | null
  achsen: P[][]                           // LV95, in Fahrtrichtung der Seite A
  av: AvFlaeche[]; park: ParkFlaeche[]    // geladen in der Planung, sonst leer
  quellen: string[]                       // Quellenangaben der Daten (Stadt, AV, Parkfelder)
  avKanton?: string                       // Kanton der AV (av.ts), für die Zeile unter den Quellen
  bez: string; setBez?: (s: string) => void   // Bezeichnung (nur Bericht)
  onBild: (s: 'laedt' | 'ok' | 'fehler') => void
  basis: string                           // Pfad zu logo.svg und den Streetmix-Bildern
  segmente?: SegmentBericht[]             // Planung je Segment (leer oder fehlend: Abschnitt ohne Segmente, Bericht wie bisher)
  plan?: PlanDaten                        // Plan von heute für die Übersichtsleiste (fehlt, solange der Bestand nicht geladen ist)
  planHinweis?: string                    // Hinweis zu den Rollenblättern (Bericht: Knöpfe in der Leiste)
}) {
  const a = section.aufteilung
  const [flugjahr, setFlugjahr] = useState('')
  const kacheln = flugjahrKacheln(achsen).join('|')
  useEffect(() => {
    const c = new AbortController()
    void ladeFlugjahre(achsen, c.signal).then(j => { if (!c.signal.aborted) setFlugjahr(j) })
    return () => c.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kacheln])
  const rt = section.routentyp || 'Velohauptroute'
  const sTempo = a.tempo != null ? { ...section, speed: a.tempo } : section   // Tempo mit der Planung (Vorschlag «Tempo 30»)
  const umfeld = umfeldVon(sTempo, a.teile, a.fussnetz, city)
  const plan = bewerteAufteilung(section, a, city, breiten)
  const aq = mitSeitenraum(a, section), b = bilanz(aq), bt = bilanzText(aq, b)
  const kern = pruefeKernfahrbahn(sTempo, a.teile, city)
  const segs = segmente ?? []
  // «Heute» des Abschnitts: seit 14.11.2026 (Plan Ablauf Bestand/Planung K3, Entscheid 9) der Musterquerschnitt, das längste Segment
  // (bei gleicher Länge das erste); ohne Segmente die Ausgangslage aus den Eingaben
  const muster = segs.length ? segs.reduce((m, g) => (g.len > m.len + 1e-9 ? g : m)) : null
  const ausgang = muster ? { ...startAufteilung(section, city, breiten), teile: muster.heute, fahrbahn: muster.fahrbahn } : startAufteilung(section, city, breiten)
  // EIN Massstab über den Abschnitt und alle Segmente (sonst springt er von Seite zu Seite; Plan 7)
  const massstab = Math.max(breiteCm(ausgang.teile), breiteCm(a.teile), ...segs.flatMap(g => [breiteCm(g.heute), g.planung ? breiteCm(g.planung) : 0]))
  const kZeile = konzeptZeile(a, segs)
  // Zustand der Planung (seit 14.11.2026, Plan Ablauf Bestand/Planung K4): eine eigene Planung heisst «Konzept von Hand» und steht
  // wörtlich in jedem Segment (bei einem Segment ist das Segmentpaar identisch mit dem Querschnitt des Abschnitts)
  const vonHand = herkunftVon(a, ausgang) === 'hand'
  const route = section.routentyp ? routenLabel?.[section.routentyp] ?? section.routentyp : ''
  const einbahn = section.richtung === 'eine'
  const seiteName = (s: 'A' | 'B') => (s === 'A' ? `Seite A${rA ? ` (Richtung ${rA})` : ''}` : `Seite B${rB ? ` (Richtung ${rB})` : ''}`)
  const datum = new Date().toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const seiten = (e: AbschnittErgebnis): Map<'A' | 'B', SeitenErgebnis> => new Map(e.seiten.map(x => [x.seite, x]))
  const sh = seiten(heute), sp = seiten(plan)
  const seitenListe: ('A' | 'B')[] = [...new Set([...sh.keys(), ...sp.keys()])].sort() as ('A' | 'B')[]


  return (
    <article className="bericht-seite">
      {/* Druckrand als Rahmen: Kopf und Fuss der Tabelle wiederholen sich auf jeder gedruckten Seite. So kommt der
          Bericht ohne Seitenrand aus (@page margin 0), und der Browser setzt keine eigene Kopf- und Fusszeile
          (Titel, Adresse, Seitenzahl, Datum) dazu. */}
      <table className="bericht-rahmen">
        {/* Fallkennung auf jeder Seite (lose Blätter); der Seitenzähler bleibt im wiederholten Kopf in Firefox auf 0 */}
        <thead><tr><td><div className="bericht-rand-oben"><span className="bericht-kennung">VeloroutenCheck v{__APP_VERSION__} · {(bez.trim() || `Abschnitt ${nr}`).split(' · ')[0]} · {datum}</span></div></td></tr></thead>
        <tfoot><tr><td><div className="bericht-rand-unten" /></td></tr></tfoot>
        <tbody><tr><td>
            <header>
              <h1><img className="bericht-logo" src={basis + 'logo.svg'} alt="" width={34} height={34} />Aufteilung planen</h1>
              <p className="klein">VeloroutenCheck · Bericht vom {datum}</p><p>{standardText(city,section.datenOrt)}</p>
            </header>

            {/* Seite 1 wie in den anderen Rechnern: Ort, Ergebnis, Kartenbild, Angaben; der Querschnitt beginnt auf einer neuen Seite (index.css, .bericht-neue-seite) */}
            <section className="bericht-block">
              <h2>Ort</h2>
              <table className="bericht-zahlen"><tbody>
                <tr><td>Bezeichnung</td><td>
                  <input className="nicht-drucken bericht-eingabe" type="text" placeholder="z. B. Strasse, Abschnitt (erscheint im Bericht)"
                    value={bez} onChange={ev => setBez?.(ev.target.value)} />
                  <span className="nur-drucken">{bez.trim() || '–'}</span>
                </td></tr>
                <tr><td>Stadt</td><td>{stadtName}</td></tr>
                <tr><td>Abschnitt</td><td>{nr}</td></tr>
                <tr><td>Fahrtrichtungen</td><td>{einbahn ? 'nur Seite A bewertet (Einbahn)' : 'beide Seiten'}{rA ? ` · Seite A Richtung ${rA}` : ''}</td></tr>
              </tbody></table>
            </section>

            <section className="bericht-block">
              <h2>Ergebnis</h2>
              {heute.note != null && plan.note != null ? <p><b>{bez.trim() ? `${bez.trim().split(' · ')[0]}: ` : ''}heute Note {numDE(heute.note, 1)}, mit der Planung Note {numDE(plan.note, 1)}</b></p>
                : <p>Heute: {noteText(heute.note)}; mit der Planung: {noteText(plan.note)}</p>}
              {kZeile && <p className="konzept-zeile">{kZeile}</p>}
            </section>
            {achsen.length > 0 && <BerichtKarte achsen={achsen} av={av} park={park} nr={nr} flugjahr={flugjahr} onBereit={onBild} />}

            <section className="bericht-block">
              <h2>Angaben zum Abschnitt</h2>
              <table className="bericht-zahlen"><tbody>
                <tr><td>Routentyp</td><td>{section.routentyp
                  ? `${routenLabel?.[section.routentyp] ?? section.routentyp} (${quelleText(section.quelle.routentyp, ROUTENTYP_AMTLICH[section.datenOrt?.stadt??city])})`
                  : `– (geprüft wie ${routenLabel?.Velohauptroute ?? 'Velohauptroute'})`}</td></tr>
                <tr><td>DTV, Tempo</td><td>{Number.isFinite(section.dtv)
                    ? `${Math.round(section.dtv).toLocaleString('de-CH')} Fz/Tag (${quelleText(section.quelle.dtv, DTV_AMTLICH[section.datenOrt?.stadt??city])})`
                    : dtvAssumed(section, city) ? `≤ 2'000 Fz/Tag (angenommen: kein Eintrag in den ${DTV_AMTLICH.bern})` : 'DTV –'}
                  {' · '}{Number.isFinite(section.speed)
                    ? `${section.speed} km/h (${quelleText(section.quelle.speed, TEMPO_AMTLICH[section.datenOrt?.stadt??city])})` : 'Tempo –'}
                  {a.tempo != null && ` · mit der Planung Tempo ${a.tempo}`}</td></tr>
                {city === 'basel' && <tr><td>Basler Standards</td><td>{section.strassentyp
                    ? `${section.strassentyp === 'verkehrsorientiert' ? 'verkehrsorientierte' : 'nicht verkehrsorientierte'} Strasse (${quelleText(section.quelle.strassentyp, 'data.bs.ch 100250')})` : 'Strassenfunktion –'}
                  {' · '}Tempo-Regime {section.tempoRegime ?? 'unbekannt'}{section.tempoRegime ? ` (${quelleText(section.quelle.tempoRegime, 'data.bs.ch 100250')}${section.regimeText ? `: ${section.regimeText}` : ''})` : section.regimeText ? ` (amtlich: ${section.regimeText})` : ''}
                  {Number.isFinite(section.dtv) && (section.quelle.dtv === 'amtlich' || section.quelle.dtv === 'abgeleitet') ? ` · ${BASEL_DTV_ANNAHME}` : ''}
                  {section.zrw && (section.zrw.landsicherung !== undefined || section.zrw.neubau !== undefined) ? ` · Zweirichtungsradweg: Landsicherung ${section.zrw.landsicherung === undefined ? 'unbekannt' : section.zrw.landsicherung ? 'ja' : 'nein'}, Neubau mit langem Erneuerungszyklus ${section.zrw.neubau === undefined ? 'unbekannt' : section.zrw.neubau ? 'ja' : 'nein'}` : ''}</td></tr>}
                {a.vorschlag && <tr><td>Ausgangspunkt</td><td>Massnahmenvorschlag: {formAnzeige(a.vorschlag)}{vonHand ? ', danach von Hand geändert' : ''}</td></tr>}
                {vonHand && !a.vorschlag && <tr><td>Ausgangspunkt</td><td>Eigene Planung (Konzept von Hand), ausgehend vom Querschnitt von heute</td></tr>}
                {/* heute: ohne Fahrbahnbreite des Abschnitts die verfügbare Fahrbahn des (Muster-)Segments (seit 14.11.2026, Browserprüfung X8:
                    die Greyerzstrasse zeigte «heute –», obwohl das Segment 8,00 m verfügbar hat) */}
                <tr><td>Fahrbahnbreite</td><td>heute {Number.isFinite(section.fahrbahnbreite) ? `${numDE(section.fahrbahnbreite, 2)} m`
                    : muster && Number.isFinite(muster.fahrbahn) ? `${numDE(muster.fahrbahn, 2)} m (verfügbar ${segs.length > 1 ? `im Mustersegment ${muster.nr}; je Segment unten` : `in Segment ${muster.nr}`})` : '–'}
                  {Number.isFinite(section.fahrbahnbreite) && section.quelle.fahrbahnbreite === 'av' ? ' (amtliche Vermessung)' : ''} · verfügbar in der Planung ohne Randsteinanpassung
                  {' '}{Number.isFinite(a.fahrbahn) ? `${numDE(a.fahrbahn, 2)} m` : '–'}</td></tr>
                {section.mittelinsel && <tr><td>Mittelinsel (AV)</td><td>{numDE(section.mittelinsel.breite, 2)} m breit,
                  {' '}{section.mittelinsel.laenge} m lang; Fahrbahn an der Insel {numDE(section.mittelinsel.fahrbahn, 1)} m von Bord zu Bord
                  {/* seit 14.11.2026 (Plan Ablauf Bestand/Planung K1): eine Schutzinsel ist eine Engstelle je Segment */}
                  {istSchutzinsel(section.mittelinsel) && `; Schutzinsel (bis ${SCHUTZINSEL_MAX_M} m): nicht im Normalquerschnitt, Fahrspur neben der Insel je Segment als Hinweis`}</td></tr>}
                {section.trottoir && <tr><td>Trottoirs (AV)</td><td>Seite A {Number.isFinite(section.trottoir.a) ? `${numDE(auf5cm(section.trottoir.a), 2)} m` : 'keines'}
                  {' · '}Seite B {Number.isFinite(section.trottoir.b) ? `${numDE(auf5cm(section.trottoir.b), 2)} m` : 'keines'}</td></tr>}
                {Number.isFinite(b.verfuegbar) && b.ganz && <tr><td>Gesamtbreite</td><td>{numDE(b.verfuegbar, 2)} m (Fahrbahn und Breite
                  ausserhalb der Fahrbahn heute; verfügbar mit Randsteinanpassung)</td></tr>}
                {city === 'luzern' ? (
                  <tr><td>Trottoir</td><td>2,50 m mit Velostreifen oder unter Tempo 50, sonst 3,00 m; mindestens 2,00 m ({FUSS_QUELLE.luzern})</td></tr>
                ) : (
                <tr><td>{city === 'zurich' ? 'Bedeutung des Stadtraums' : city === 'basel' ? 'Fusswegnetz' : 'Fussverkehrsnetz'}</td><td>
                  {a.fussnetz && FUSSNETZ[a.fussnetz]?.stadt === city
                    ? `${FUSSNETZ[a.fussnetz].label} (${a.fussnetzQuelle === 'geoportal' ? (city === 'basel' ? 'Teilrichtplan Fuss- und Wanderwege' : 'Richtplan Fussverkehr') : 'gewählt'}), `
                      + `Trottoir ${FUSSNETZ[a.fussnetz].min < FUSSNETZ[a.fussnetz].wert ? `${numDE(FUSSNETZ[a.fussnetz].wert, 2)} m, mindestens ${numDE(FUSSNETZ[a.fussnetz].min, 2)} m`
                        : `mindestens ${numDE(FUSSNETZ[a.fussnetz].min, 2)} m`} (${FUSS_QUELLE[city]})`
                    : 'nicht gewählt (Trottoirs ohne Vorgabe geprüft)'}</td></tr>
                )}
              </tbody></table>
            </section>

            {segs.length > 0 && (
              <section className="bericht-block">
                <h2>Segmente</h2>
                {uebersicht ? <>
                  <Uebersicht d={uebersicht} hoehe={40} nummern />
                  <p className="klein">Der ganze Abschnitt ({Math.round(uebersicht.ab.laenge)} m) wie die Karte von oben: Fahrtrichtung der Seite A von rechts nach links, Seite A oben. Zahlen: Segmente;
                    senkrechte Striche: Segmentgrenzen; schwarze Balken: Fussgängerstreifen; Kreise: Knoten; rot: Lichtsignale; türkis: Haltestellen.</p>
                </> : <p className="klein">{segs.length} Segmente: {segs.map(g => `${g.nr} (${Math.round(g.len)} m)`).join(', ')}.</p>}
                <p className="klein">{planHinweis ?? 'Übersichtspläne heute, Planung und Änderungen: als Rollenblätter in eigenen Druckaufträgen («Plan heute», «Plan Planung», «Plan Änderungen»).'}</p>
              </section>
            )}

            <section className="bericht-block bericht-neue-seite">
              <h2>Querschnitt{muster ? ` des Abschnitts (${vonHand ? KONZEPT_HAND : 'Konzept'})${segs.length > 1 ? `, Muster: Segment ${muster.nr}` : ''}` : ''}</h2>
              <p className="klein">In Fahrtrichtung der Seite A gesehen: links der Rand der Seite B, rechts der Rand der Seite A.
                {muster
                  ? ` «Heute» ist ${segs.length > 1 ? `der Musterquerschnitt: Segment ${muster.nr} (${Math.round(muster.len)} m, das längste); je Segment gilt sein eigener` : `der Querschnitt von heute von Segment ${muster.nr}`}${muster.heuteVonHand ? ' (von Hand)' : ''}.`
                    + ' Der Vorschlag rechnet mit den Werten des Abschnitts und prüft jedes Segment; danach je Segment ein Paar Heute/Planung.'
                  : ` «Heute» ist die Ausgangslage aus den Eingaben des Abschnitts${section.trottoir ? ' und den Trottoirs aus der AV' : ''}.`}</p>
              <div className="bericht-skizze">
                {/* Titel, Tempo, DTV und Routentyp stehen in der Zeichnung (seit 24.10.2026) */}
                <SkizzeSvg titel={muster && segs.length > 1 ? `Heute · Muster: Segment ${muster.nr}` : 'Heute'} teile={ausgang.teile} einbahn={einbahn} massstabCm={massstab} px={DRUCK_PX} basis={basis} richtungen={{ a: rA, b: rB }}
                           kennwerte={kennwerteText({ tempo: section.speed, dtv: section.dtv, dtvAngenommen: dtvAssumed(section, city),
                             route: section.routentyp ? routenLabel?.[section.routentyp] ?? section.routentyp : '' })} />
                <SkizzeSvg titel={vonHand ? `Planung · ${KONZEPT_HAND}` : 'Planung'} teile={a.teile} einbahn={einbahn} massstabCm={massstab} px={DRUCK_PX} basis={basis} richtungen={{ a: rA, b: rB }}
                           kennwerte={kennwerteText({ tempo: a.tempo ?? section.speed, dtv: section.dtv, dtvAngenommen: dtvAssumed(section, city),
                             route: section.routentyp ? routenLabel?.[section.routentyp] ?? section.routentyp : '' })} />
              </div>
              <p className="klein">Illustrationen: Streetmix (streetmix.net), CC BY-SA 4.0. Boden, Masse und Markierungsstriche: eigene Zeichnung.</p>
            </section>

            <section className="bericht-block">
              <h2>Elemente der Planung</h2>
              <ElementeTabelle a={a} sec={section} umfeld={umfeld} rt={rt} breiten={breiten} />
              {a.teile.some(t => t.angenommen) && <p className="klein">* Breite heute unbekannt (keine Angabe in OSM, nicht gemessen): Richtwert als Breite angenommen.</p>}
              <p><b>Bilanz:</b> {bt.kopf} · {bt.fehlmass ? <b>{bt.ergebnis}</b> : bt.ergebnis}
                {bt.zusatz.length > 0 && <span className="klein"> · {bt.zusatz.join(' · ')}</span>}</p>
              {kern.length > 0 && <><p><b>Kernfahrbahn:</b></p><ul className="klein">{kern.map(k => <li key={k.text}>{k.streng ? <b>{k.text}</b> : k.text}</li>)}</ul></>}
            </section>

            {/* Querschnitte je Segment (seit 12.11.2026, Etappe E7): je Segment eine eigene Seite mit Heute/Planung im gemeinsamen Massstab */}
            {segs.map((g, idx) => {
              const ag = g.aufteilung
              const sg = ag?.tempo != null ? { ...g.sec, speed: ag.tempo } : g.sec
              const rtg = g.sec.routentyp || 'Velohauptroute'
              const bg = ag ? bilanzText(mitSeitenraum(ag, g.sec), bilanz(mitSeitenraum(ag, g.sec))) : null
              const einbahnG = g.sec.richtung === 'eine'
              return (
                <section key={g.candId} className="bericht-block bericht-segment bericht-neue-seite">
                  {idx === 0 && <>
                    <h2>Querschnitte je Segment</h2>
                    <p className="klein">Je Segment heute und mit der Planung, alle im selben Massstab wie der Querschnitt des Abschnitts. «Heute» ist der
                      Querschnitt des Segments (von Hand aufgenommen, sonst aus seinen Werten und seiner AV); «Planung» ist {vonHand
                        ? 'das Konzept von Hand, in jedem Segment mit genau denselben Elementen und Breiten; der Unterschied zur Fahrbahn des Segments steht als Rest bzw. Fehlmass'
                        : 'das Konzept des Abschnitts im Segment oder, wo es keinen Platz hat, die beste Abweichung'}.</p>
                  </>}
                  {/* seit 13.11.2026 (Plan AV-Geometrie A3): «verfügbar … (Median)», damit sie sich von der örtlichen Breite «Fb» der Pläne unterscheidet */}
                  <h3>Segment {g.nr} · way {g.wayId} · {Math.round(g.len)} m · Fahrbahn {g.heuteVonHand && Number.isFinite(g.fahrbahn) ? `verfügbar ${numDE(g.fahrbahn, 2)} m (${g.fahrbahnHerkunft ?? 'von Hand'})`
                    : Number.isFinite(g.fahrbahn) ? `verfügbar ${numDE(g.fahrbahn, 1)} m (Median${g.fahrbahnGeschaetzt ? ', aus OSM geschätzt' : ''})` : '–'}{g.fahrbahnAusAbschnitt ? ' (aus dem Abschnitt)' : ''}</h3>
                  {/* Querschnitt von heute von Hand (seit 14.11.2026, Entscheide 11 und 15): verfügbare Fahrbahn, Summe der Elemente, Rest bzw. Fehlmass */}
                  {g.heuteVonHand && <p className="klein segment-heute-rest">Fahrbahn heute: {heuteRestZeile(heuteRest({ teile: g.heute, fahrbahn: g.fahrbahn }))}</p>}
                  <p className="klein segment-untertitel">{g.name}{g.s0 != null && g.s1 != null ? ` · Station ${Math.round(g.s0)}–${Math.round(g.s1)} m` : ''} · {segmentStatusText(g)}{g.status === 'konzept' ? ` (${g.text.replace(/^Konzept: /, '')})` : ''} · {notePfeil(g)}</p>
                  {/* Hinweis je Segment (seit 13.11.2026 abends), z. B. die Engstelle «schmalste Stelle 6,30 m (bei 15 m): Velostreifen 2,50 m
                      dort ohne Platz (fehlen 0,30 m)»; bei «offen» steht er schon im Status */}
                  {g.hinweis && g.status !== 'offen' && <p className="klein segment-hinweis"><b>Hinweis:</b> {g.hinweis}</p>}
                  {/* Planung von Hand (seit 14.11.2026, K4): Rest bzw. Fehlmass gegenüber der Fahrbahn und dem Seitenraum des Segments, getrennt */}
                  {g.planVonHand && g.planRest && <p className="klein segment-plan-rest">{g.status === 'konzeptHand' ? `${KONZEPT_HAND}, wörtlich` : 'Planung von Hand'}: Fahrbahn {heuteRestZeile(g.planRest.fahrbahn)}
                    {Number.isFinite(g.planRest.seitenraum.verfuegbar) ? ` · Seitenraum ${heuteRestZeile(g.planRest.seitenraum)}` : ''}</p>}
                  <div className="bericht-skizze">
                    <SkizzeSvg titel={`Heute · ${g.nr}`} teile={g.heute} einbahn={einbahnG} massstabCm={massstab} px={DRUCK_PX} basis={basis} richtungen={{ a: rA, b: rB }}
                               kennwerte={kennwerteText({ tempo: g.sec.speed, dtv: g.sec.dtv, dtvAngenommen: dtvAssumed(g.sec, city), route })} />
                    {g.planung
                      ? <SkizzeSvg titel={`Planung · ${g.nr}`} teile={g.planung} einbahn={einbahnG} massstabCm={massstab} px={DRUCK_PX} basis={basis} richtungen={{ a: rA, b: rB }}
                                   kennwerte={kennwerteText({ tempo: ag?.tempo ?? g.sec.speed, dtv: g.sec.dtv, dtvAngenommen: dtvAssumed(g.sec, city), route })} />
                      : <p className="klein">Keine Planung für dieses Segment ({g.hinweis ?? g.text}).</p>}
                  </div>
                  {ag && <>
                    <ElementeTabelle a={ag} sec={g.sec} umfeld={umfeldVon(sg, ag.teile, a.fussnetz, city)} rt={rtg} breiten={breiten} />
                    {bg && <p className="klein"><b>Bilanz:</b> {bg.kopf} · {bg.fehlmass ? <b>{bg.ergebnis}</b> : bg.ergebnis}{bg.zusatz.length > 0 && <> · {bg.zusatz.join(' · ')}</>}</p>}
                  </>}
                </section>
              )
            })}

            <section className={`bericht-block druck-block${segs.length ? ' bericht-neue-seite' : ''}`}>
              <h2>Bewertung heute und mit der Planung</h2>
              <table className="bericht-tabelle">
                <thead><tr><th>Seite</th><th>Heute</th><th>Mit der Planung</th></tr></thead>
                <tbody>
                  {seitenListe.map(s => (
                    <tr key={s}>
                      <td>{seitenListe.length > 1 || einbahn ? seiteName(s) : 'Beide Seiten'}</td>
                      <td>{sh.get(s) ? <>{sh.get(s)!.bewertung?.haltestellenbereich ? `Haltestellenbereich: ${sh.get(s)!.felder.haltestellentyp}` : formText(sh.get(s)!.felder)}<div className="klein">{noteText(sh.get(s)!.bewertung?.note ?? null)}</div><div className="klein">{notenHerleitung(sh.get(s)!.bewertung ?? undefined, sh.get(s)!.felder.abweichung)}</div>{sh.get(s)!.offen && <div className="klein">Keine Note nach den Basler Standards: {sh.get(s)!.offen}</div>}</> : '–'}</td>
                      <td>{sp.get(s) ? <>{sp.get(s)!.bewertung?.haltestellenbereich ? `Haltestellenbereich: ${sp.get(s)!.felder.haltestellentyp}` : formText(sp.get(s)!.felder)}<div className="klein">{noteText(sp.get(s)!.bewertung?.note ?? null)}</div><div className="klein">{notenHerleitung(sp.get(s)!.bewertung ?? undefined, sp.get(s)!.felder.abweichung)}</div>{sp.get(s)!.offen && <div className="klein">Keine Note nach den Basler Standards: {sp.get(s)!.offen}</div>}</> : '–'}</td>
                    </tr>
                  ))}
                  <tr><td><b>Abschnitt</b></td><td><b>{noteText(heute.note)}</b></td><td><b>{noteText(plan.note)}</b></td></tr>
                </tbody>
              </table>
              <p className="klein">Weitere Eingaben der Bewertung: {section.tram ? 'Tram in der Fahrbahn' : 'kein Tram'}; ÖV-Angebot: {OEV_TEXT[section.oevAngebot] ?? section.oevAngebot};
                Haltestellentyp: {[...new Set(seitenListe.flatMap(s => [sh.get(s), sp.get(s)]).map(x => x?.felder.haltestellentyp).filter(x => x && x !== 'keine'))].join(', ') || 'keiner angesetzt'}.</p>
              <p className="klein">Dieselbe Bewertung wie im Rechner. Führungsform, Breite, Parkierung und Sicherheitsstreifen je Seite sowie das Tram
                kommen aus den Elementen, vom Rand nach innen gelesen; DTV, Tempo, Routentyp und Haltestelle bleiben wie eingegeben. Die Note des
                Abschnitts ist die schlechtere Seite.{Number.isFinite(b.rest) && b.rest < -0.005 ? ' Die Elemente haben im verfügbaren Querschnitt keinen Platz; die Note setzt voraus, dass sie passen.' : ''}</p>
              {segs.length > 0 && <>
                <h3>Je Segment (nur Information)</h3>
                <table className="bericht-tabelle bericht-segmentnoten">
                  <thead><tr><th>Segment</th><th>Planung</th><th>Note heute</th><th>Note mit Planung</th></tr></thead>
                  <tbody>
                    {segs.map(g => (
                      <tr key={g.candId}>
                        <td>{g.nr}<div className="klein">way {g.wayId} · {Math.round(g.len)} m</div></td>
                        <td className="klein">{segmentStatusText(g)}{g.status === 'konzept' ? ` (${g.text.replace(/^Konzept: /, '')})` : ''}</td>
                        <td>{g.noteHeute != null ? numDE(g.noteHeute, 1) : '–'}</td>
                        <td>{g.notePlan != null ? numDE(g.notePlan, 1) : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="klein">Die Note des Abschnitts bleibt die des Konzepts (oben); die Noten je Segment zeigen nur, wie das Konzept bzw. die
                  Abweichung im einzelnen Segment abschneidet (Werte des Segments: Führungsform, Spuren, Parkierung und Fahrbahn aus der AV des Segments).</p>
              </>}
            </section>


            <E5Abschnitt s={section} druck />
            <section className="bericht-block">
              <h2>Annahmen und Hinweise</h2>
              <ul className="klein">
                <li>Die Masse sind nicht ganz genau. Fahrbahn- und Trottoirbreiten aus der amtlichen Vermessung sind Mediane aus Querschnitten
                  senkrecht zum AV-Bord (Fahrbahn alle 1 m ohne Einmündungen und Buchten, Trottoir alle 5 m; ohne erkennbaren Bord quer zur
                  OSM-Achse alle 5 m, aus OSM geschätzt), gerundet auf 0,1 m bzw. 5 cm; sie folgen dem Datenstand der AV und mitteln Einengungen
                  und Verbreiterungen weg; die schmalste Stelle (Engstelle) steht auf Zentimeter. Am
                  Luftbild gemessene Breiten hängen zudem von der Klickgenauigkeit ab (10 cm pro Bildpunkt), angenommene Breiten beruhen auf Richtwerten.</li>
                <li>Nicht geprüft: Mittelinseln, Abbiegespuren, Längsgefälle, Sichtweiten. Von der Haltestelle prüft die Planung nur die Breite von Wartehäuschen und Warteraum; ihre Bewertung bleibt wie im Rechner eingegeben.</li>
                <li>Die Bilanz zählt den ganzen Querschnitt: verfügbar sind die Fahrbahn und die Breite ausserhalb der Fahrbahn von heute
                  (Trottoirs aus der AV). Trottoirbreiten können angepasst werden. Ist diese Breite unbekannt, gilt die Bilanz nur für die Fahrbahn.</li>
                <li>Trottoirs werden geprüft nach: {FUSS_QUELLE[city]}; Grünstreifen haben keine Vorgabe.</li>
                {city !== 'bern' && <li>Was die {STANDARD_QUELLE[city]} nicht regeln, wird nach dem Masterplan Veloinfrastruktur Stadt Bern
                  geprüft und in der Prüfung als «Ersatz Bern» gekennzeichnet. Die Fahrbahn ohne Mittellinie wird nach den Mindestbreiten
                  der Stadt geprüft.</li>}
                <li>Jede Fahrspur ist ab 3,00 m gültig; mit Lastwagen oder Bus gilt der Lichtraum als Richtwert.</li>
                <li>Ein Velostreifen direkt neben einer Trennung mit Pfosten gilt als geschützter Velostreifen; Veloabstellplatz und Parklet
                  zählen nicht als Parkierung.</li>
              </ul>
            </section>

            <section className="bericht-block">
              <h2>Quellen</h2>
              <Datenstaende druck section={section} flugjahr={flugjahr} avKanton={avKanton} avImBild={av.length > 0} />
              <h3>Werke und Quellenangaben</h3>
              <ul className="klein">
                <li>Richtwerte und Vorgaben: {STANDARD_QUELLE[city]}{city !== 'bern' ? `; Ersatz: ${RICHTWERT_QUELLE}` : ''}; Trottoirs: {FUSS_QUELLE[city]}; Lichtraum von Lastwagen und Bus: {LICHTRAUM_QUELLE}; Tram 2,80 m
                  (1,40 m ab Gleisachse, Masterplan); Trennung mit Pfosten 0,70 m: Festlegung VeloroutenCheck.</li>
                {/* Werke je Stadt mit Adresse (seit 23.10.2026, quellen.ts) */}
                {quellenFuer(city, 'vorgabe').map(q => <li key={q.id}>{quellenZeile({ ...q, url: undefined })}{q.ebene === 'Befragung' ? ` · ${q.verwendung}` : ''}
                  {q.url && <> <a href={q.url}>{/\.pdf($|[?#/])/i.test(q.url) ? 'PDF' : 'Seite'}</a></>}</li>)}
                {/* Quellenangaben der Daten in einer Zeile: Stand und Abruf stehen in den Tabellen oben, hier nur die Nennung (Lizenz) */}
                <li>{[`Luftbild: © swisstopo, SWISSIMAGE${flugjahr ? `, Flugjahr ${flugjahr}` : ''} (wms.geo.admin.ch)`, ...quellen, 'Strassennetz: © OpenStreetMap-Mitwirkende, ODbL'].join('; ')}</li>
                <li>Illustrationen der Skizze (Personen, Fahrzeuge, Ausstattung, Pfeilmarkierungen): Streetmix (streetmix.net), CC BY-SA 4.0; Boden, Masse und Markierungsstriche: eigene Zeichnung</li>
              </ul>
            </section>

            <footer className="bericht-fuss">
              <p><b>Die App ersetzt keine Planung und keine Beurteilung vor Ort.</b> Daten aus offenen Quellen können veraltet oder
                unvollständig sein.</p>
              <p>VeloroutenCheck v{__APP_VERSION__} · {APP_URL} · Code unter MIT, eigene Inhalte unter CC BY 4.0 · Illustrationen der Skizze unter CC BY-SA 4.0 · eingebundene
                Daten unter ihren eigenen Lizenzen (siehe Quellen).</p>
            </footer>
        </td></tr></tbody>
      </table>
    </article>
  )
}

// Drei Druckaufträge (seit 12.11.2026, Etappe E7; Plan 7 und 10): «Bericht» auf A4 hoch (Planblätter ausgeblendet), «Plan heute» und
// «Plan Planung» je als ein Rollenblatt (Höhe 300 bzw. 600 mm, Länge nach dem Abschnitt, Massstab 1:200/1:500) mit der @page-Grösse
// des Blatts, der Bericht dann ausgeblendet. Chrome druckt alle Seiten in der Grösse der ersten (druck.ts), darum getrennte Aufträge.
// Ohne plan/planPlanung (Bestand nicht geladen) keine Planknöpfe, nur der Hinweis.
// Seit 13.11.2026 (Plan «Drei Pläne», P5) ein drittes Rollenblatt «Änderungsplan» (planAenderung) mit eigenem Auftrag.
type Auftrag = 'bericht' | 'planHeute' | 'planPlanung' | 'planAenderung'
type PlanAuftrag = Exclude<Auftrag, 'bericht'>

// Die Rollenblätter des Planungsberichts: Auftrag, Klasse, Plantitel, id des Plans, Knopftext, Art im Dateinamen
export const PLANBLAETTER: { auftrag: PlanAuftrag; cls: string; titel: string; id: string; knopf: string; datei: string }[] = [
  { auftrag: 'planHeute', cls: 'planblatt-heute', titel: 'Übersichtsplan heute', id: 'bericht-plan-heute', knopf: 'Plan heute', datei: 'Plan-heute' },
  { auftrag: 'planPlanung', cls: 'planblatt-planung', titel: PLAN_NAME.planung, id: 'bericht-plan-planung', knopf: 'Plan Planung', datei: 'Plan-Planung' },
  { auftrag: 'planAenderung', cls: 'planblatt-aenderung', titel: PLAN_NAME.aenderung, id: 'bericht-plan-aenderung', knopf: 'Plan Änderungen', datei: 'Plan-Aenderungen' },
]

// Die Rollenblätter hintereinander (seit 13.11.2026, P5, aus Bericht herausgelöst und ohne Portal testbar): je Blatt EIN Plan mit
// Titelblock; im Druck nur im eigenen Auftrag sichtbar (Druckregel in Bericht). Seit 13.11.2026 (Prüfung Änderungsplan) kann
// jedes Blatt seinen eigenen Massstab tragen (massstab, k, breitePx je Blatt; sonst die gemeinsamen Werte)
export function Planblaetter({ blaetter, nr, titel, massstab, datum, quellen, k, breitePx, luftbild }: {
  blaetter: { auftrag: PlanAuftrag; d: PlanDaten; abb?: LageAbbildung; massstab?: Massstab; k?: number; breitePx?: number }[]
  nr: number; titel: string; massstab: Massstab; datum: string; quellen: string[]; k: number; breitePx: number
  luftbild: LuftbildAbgewickelt | null
}) {
  return <>{blaetter.map(({ auftrag, d, abb, ...je }) => {
    const b = PLANBLAETTER.find(x => x.auftrag === auftrag)!
    const m = je.massstab ?? massstab, kb = je.k ?? k, bp = je.breitePx ?? breitePx
    return (
      <article key={b.cls} className={`bericht-seite bestand-seite bestand-planblatt ${b.cls}`} style={{ width: planblattBreitePx(bp), maxWidth: 'none' }}>
        {/* seit 13.11.2026 (D4): Titelblock mit Zeichenerklärung links am Blattanfang; Kopfzeile und Legendentext entfallen */}
        <div className="planblatt-inhalt" style={{ padding: `${RAND_MM}mm`, gap: `${TITELBLOCK_ABSTAND_MM}mm` }}>
          <PlanTitelblock plantitel={b.titel} titel={`Abschnitt ${nr} · ${titel}`} d={d} massstab={m} datum={datum} quellen={quellen} lage={planAusrichtungText(d.peilungA, abb)} />
          <PlanSvg d={d} k={kb} abb={abb} luftbild={luftbild} id={b.id} baender={false} />
        </div>
      </article>
    )
  })}</>
}

export default function Bericht({ section, nr, heute, city, breiten, stadtName, routenLabel, rA, rB, achsen, av, park, quellen, avKanton, schliessen,
  segmente, plan, planPlanung, planAenderung, planLaedt, massstab: massstabStart = 500, massstabPlan: massstabPlanStart = 200, luftbildQuelle = 'swissimage' }: {
  section: Section & { aufteilung: Aufteilung }
  nr: number                              // Abschnitt-Nummer (1-basiert)
  heute: AbschnittErgebnis
  city: Parameters<typeof bewerteAufteilung>[2]
  breiten?: Parameters<typeof bewerteAufteilung>[3]   // stadtspezifische Breiten-Sollwerte
  stadtName: string
  routenLabel?: Partial<Record<Routentyp, string>>   // Namen der Routentypen in der Stadt (z. B. Zürich «Velovorzugsroute»)
  rA: string | null; rB: string | null
  achsen: P[][]                           // LV95, in Fahrtrichtung der Seite A
  av: AvFlaeche[]; park: ParkFlaeche[]    // geladen in der Planung, sonst leer
  quellen: string[]                       // Quellenangaben der Daten (Stadt, AV, Parkfelder)
  avKanton?: string                       // Kanton der AV (av.ts), für die Zeile unter den Quellen
  schliessen: () => void
  segmente?: SegmentBericht[]             // Planung je Segment (segmentBerichtDaten), seit 12.11.2026
  plan?: PlanDaten                        // Plan von heute (planDatenVon), sofern der Bestand geladen ist
  planPlanung?: PlanDaten                 // Plan der Planung je Segment (planDatenVon mit 'planung')
  planAenderung?: PlanDaten               // Änderungsplan (planDatenVon mit 'aenderung'), seit 13.11.2026 (Plan «Drei Pläne», P5)
  planLaedt?: boolean                     // Bestand wird gerade geladen (Hinweis statt Planknöpfe)
  massstab?: Massstab                     // Massstab des Blatts «heute» beim Öffnen (wie im Bestandesplan)
  massstabPlan?: Massstab                 // Massstab der Blätter Planung und Änderungen beim Öffnen (seit 13.11.2026, Standard 1:200)
  luftbildQuelle?: LuftbildQuelle         // Orthofoto als Hintergrund der Rollenblätter
}) {
  const [bild, setBild] = useState<'laedt' | 'ok' | 'fehler'>(achsen.length ? 'laedt' : 'fehler')
  const wartet = bild === 'laedt'
  const [bez, setBez] = useState(section.label ?? '')
  const [druck, setDruck] = useDruckauftrag<Auftrag>()
  // Rollenblätter: Massstab, Luftbild, Rolle wie im Bestandbericht; je Blatt EIN Plan (Heute bzw. Planung)
  const [massstab, setMassstab] = useState<Massstab>(massstabStart)
  const [massstabPlan, setMassstabPlan] = useState<Massstab>(massstabPlanStart)
  const [mitBild, setMitBild] = useState(false)
  const [luftbild, setLuftbild] = useState<LuftbildAbgewickelt | null>(null)
  const [bildStatus, setBildStatus] = useState<'' | 'laedt' | 'fehler'>('')
  // Darstellung der Rollenblätter (seit 13.11.2026): lagetreu (Standard) oder abgewickelt; Höhe und Breite aus der Lageabbildung
  const [darstellung, setDarstellung] = useState<PlanModus>('lagetreu')
  const ab = plan?.ab
  const abb = useMemo(() => (ab ? lageAbbildung(ab, darstellung, Q_MAX) : undefined), [ab, darstellung])
  const abbPlanung = useMemo(() => (planPlanung ? lageAbbildung(planPlanung.ab, darstellung, Q_MAX) : undefined), [planPlanung, darstellung])
  const abbAenderung = useMemo(() => (planAenderung ? lageAbbildung(planAenderung.ab, darstellung, Q_MAX) : undefined), [planAenderung, darstellung])
  const [rolle, setRolle] = useState<Rolle>(() => {
    const abb0 = plan ? lageAbbildung(plan.ab, 'lagetreu', Q_MAX) : undefined
    return planPasstAufRolle(pxJeM(massstabStart), 300, abb0) && planPasstAufRolle(pxJeM(massstabPlanStart), 300, abb0) ? 300 : 600
  })
  const k = pxJeM(massstab), kPlan = pxJeM(massstabPlan)
  const mitPlaenen = !!(plan && planPlanung)
  const planBreitePx = abb ? planRahmen(abb, k).breite : 0
  const breitePlanung = abbPlanung ? planRahmen(abbPlanung, kPlan).breite : 0, breiteAenderung = abbAenderung ? planRahmen(abbAenderung, kPlan).breite : 0
  const blattHoeheMm = rolle   // mit Titelblock (seit 13.11.2026, D4)
  const planPasst = planPasstAufRolle(k, rolle, abb) && planPasstAufRolle(kPlan, rolle, abbPlanung ?? abb)
  const [bildFehler, setBildFehler] = useState('')
  useEffect(() => {
    if (!mitBild || !ab || !abb) return
    let aktiv = true
    setBildStatus('laedt')
    // ein Luftbild für alle Blätter, gerechnet im feineren der beiden Massstäbe (die Blätter skalieren es auf ihren)
    luftbildFuer(ab, abb, Math.max(k, kPlan), luftbildQuelle).then(b => { if (aktiv) { setLuftbild(b); setBildStatus('') } })
      .catch((e: unknown) => { if (aktiv) { setBildStatus('fehler'); setBildFehler(e instanceof Error ? e.message : String(e)) } })
    return () => { aktiv = false }
  }, [mitBild, ab, abb, k, kPlan, luftbildQuelle])
  const planWartet = mitBild && bildStatus === 'laedt'
  // Titel = Vorschlag für den Dateinamen beim Speichern als PDF (je Auftrag)
  useEffect(() => {
    const alt = document.title
    const d = new Date(), zz = (x: number) => String(x).padStart(2, '0')
    const art = PLANBLAETTER.find(b => b.auftrag === druck)?.datei ?? 'Aufteilung'
    document.title = `VeloroutenCheck_${art}_Abschnitt-${nr}_${d.getFullYear()}-${zz(d.getMonth() + 1)}-${zz(d.getDate())}`
    return () => { document.title = alt }
  }, [nr, druck])
  useEffect(() => {
    document.body.classList.add('bericht-offen')
    return () => document.body.classList.remove('bericht-offen')
  }, [])
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') schliessen() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [schliessen])
  const datum = new Date().toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const titel = section.label ?? `Abschnitt ${nr}`
  // Quellen kurz für den Titelblock der Rollenblätter (seit 13.11.2026, D4; ersetzt die Kopfzeile blattTitel)
  const blattQuellen = planQuellenKurz(quellen, mitBild && luftbild ? (luftbild.quelle === 'bern2026' ? 'Orthofoto Stadt Bern 2026' : 'SWISSIMAGE (swisstopo)') : undefined, avKanton)
  // Rollenblätter je Plan mit eigenem Massstab (seit 13.11.2026, Prüfung Änderungsplan): heute wie der Bestandesplan,
  // Planung und Änderungen im Massstab der Übersichtspläne
  const blaetter = !mitPlaenen ? [] : [
    { auftrag: 'planHeute' as const, d: plan!, abb, massstab, k, breitePx: planBreitePx },
    { auftrag: 'planPlanung' as const, d: planPlanung!, abb: abbPlanung, massstab: massstabPlan, k: kPlan, breitePx: breitePlanung },
    ...(planAenderung ? [{ auftrag: 'planAenderung' as const, d: planAenderung, abb: abbAenderung, massstab: massstabPlan, k: kPlan, breitePx: breiteAenderung }] : []),
  ]
  const blattMm = (auftrag: Auftrag) => planblattBreiteMm(blaetter.find(b => b.auftrag === auftrag)?.breitePx ?? planBreitePx)
  const blattBreiteMm = Math.max(0, ...blaetter.map(b => planblattBreiteMm(b.breitePx)))
  const planHinweis = !segmente?.length ? undefined
    : mitPlaenen ? `Übersichtspläne heute, Planung${planAenderung ? ' und Änderungen' : ''}: als Rollenblätter in eigenen Druckaufträgen (Knöpfe «Plan heute», «Plan Planung»${planAenderung ? ' und «Plan Änderungen»' : ''}, je ein Blatt bis ${blattBreiteMm} × ${blattHoeheMm} mm; heute 1:${massstab}, Planung und Änderungen 1:${massstabPlan}).`
    : 'Übersichtspläne heute, Planung und Änderungen: als Rollenblätter, sobald der Bestand des Abschnitts (AV, OpenStreetMap) geladen ist (Knöpfe «Plan heute», «Plan Planung» und «Plan Änderungen»).'
  const ohneUmbruch = '.bestand-planblatt { break-before: auto !important; page-break-before: auto !important; }'
  // Druckregel: ohne laufenden Auftrag wie «Bericht» (auch beim Drucken mit Cmd+P bleiben die Planblätter draussen)
  // Planauftrag: der Bericht und die anderen Planblätter ausgeblendet (seit 13.11.2026 drei Blätter)
  const regel = druck && druck !== 'bericht'
    ? druckRegel(`${blattMm(druck)}mm ${blattHoeheMm}mm`, ['.bericht-seite:not(.bestand-planblatt)', ...PLANBLAETTER.filter(b => b.auftrag !== druck).map(b => `.${b.cls}`)], ohneUmbruch)
    : druckRegel('A4 portrait', ['.bestand-planblatt'])
  const planKnopf = (auftrag: Auftrag, text: string) => (
    <button key={auftrag} className="bericht-knopf" onClick={() => setDruck(auftrag)} disabled={planWartet}
            title={planWartet ? 'Luftbild wird noch abgewickelt' : `Nur diesen Plan drucken oder als PDF speichern, ein Blatt ${blattMm(auftrag)} × ${blattHoeheMm} mm`}>
      {planWartet ? 'Luftbild lädt …' : `${text} (Rolle ${blattMm(auftrag)} × ${blattHoeheMm} mm)`}</button>
  )

  return createPortal(
    <div className="bericht bestand-bericht" role="dialog" aria-label="Bericht Aufteilung planen">
      <div className="bericht-leiste nicht-drucken">
        <button className="bericht-knopf" onClick={() => setDruck('bericht')} disabled={wartet} title={wartet ? 'Luftbild wird noch geladen' : 'Den Bericht drucken oder als PDF speichern, A4 hoch'}>
          {wartet ? 'Luftbild lädt …' : 'Bericht drucken (A4 hoch)'}</button>
        {blaetter.map(b => planKnopf(b.auftrag, PLANBLAETTER.find(x => x.auftrag === b.auftrag)!.knopf))}
        <button className="bericht-knopf zweit" onClick={schliessen}>Zurück zur Planung</button>
        {mitPlaenen && <>
          <span>Massstab heute</span>
          {([200, 500] as Massstab[]).map(m => <button key={m} className={`bericht-knopf${massstab === m ? '' : ' zweit'}`} onClick={() => setMassstab(m)}>1:{m}</button>)}
          <span>Planung, Änderungen</span>
          {([200, 500] as Massstab[]).map(m => <button key={`p${m}`} className={`bericht-knopf${massstabPlan === m ? '' : ' zweit'}`} onClick={() => setMassstabPlan(m)}>1:{m}</button>)}
          <span>Darstellung</span>
          {(['lagetreu', 'abgewickelt'] as PlanModus[]).map(m => <button key={m} className={`bericht-knopf${darstellung === m ? '' : ' zweit'}`} onClick={() => setDarstellung(m)}>{m}</button>)}
          <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={mitBild} onChange={e => setMitBild(e.target.checked)} /> Luftbild</label>
          <span>Rolle</span>
          {([300, 600] as Rolle[]).map(r => <button key={r} className={`bericht-knopf${rolle === r ? '' : ' zweit'}`} onClick={() => setRolle(r)}>{r} mm</button>)}
        </>}
        <span className="klein">{planAenderung && mitPlaenen ? 'Vier' : 'Drei'} Druckaufträge: der Bericht auf A4 hoch{mitPlaenen ? `, die Pläne heute, Planung${planAenderung ? ' und Änderungen' : ''} je als ein Blatt bis ${blattBreiteMm} × ${blattHoeheMm} mm (Rolle)` : ''}.
          Im Druckdialog «Als PDF sichern» wählen, Papierformat das vorgeschlagene lassen, Massstab 100 %, Hintergrundgrafiken einschalten.
          {!mitPlaenen && segmente?.length ? (planLaedt ? ' Die Pläne folgen, sobald der Bestand geladen ist.' : ' Pläne: Bestand des Abschnitts nicht geladen (Reiter «Bestand»).') : ''}
          {mitPlaenen ? rollenHinweis(planPasst, rolle, darstellung) : ''}
          {bildStatus === 'fehler' ? ` Luftbild nicht ladbar: ${bildFehler}` : mitBild && luftbild?.fehlend ? ` Luftbild: ${luftbild.fehlend} Kachel(n) fehlen (leer gelassen).` : ''}</span>
      </div>
      <style>{regel}</style>
      <BerichtSeite section={section} nr={nr} heute={heute} city={city} breiten={breiten} stadtName={stadtName} routenLabel={routenLabel}
        rA={rA} rB={rB} achsen={achsen} av={av} park={park} quellen={quellen} avKanton={avKanton} bez={bez} setBez={setBez} onBild={setBild}
        basis={import.meta.env.BASE_URL} segmente={segmente} plan={plan} planHinweis={planHinweis} />
      {/* Rollenblätter (nur mit geladenem Bestand): je ein Plan, im Druck nur im eigenen Auftrag sichtbar */}
      {mitPlaenen && <Planblaetter blaetter={blaetter} nr={nr} titel={titel} massstab={massstab} datum={datum} quellen={blattQuellen} k={k} breitePx={planBreitePx}
                                   luftbild={mitBild ? luftbild : null} />}
    </div>,
    document.body,
  )
}
