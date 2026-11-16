// ── Gemeinsame UI-Bausteine des Panels (seit 12.11.2026 aus App.tsx herausgelöst) ──
// Felder, Stile, Menüs und Kleinteile, die die Abschnittsmaske in App.tsx und die Planung
// (AufteilungPlanen, VorschlagKasten) gemeinsam nutzen. Reines Auslagern: Inhalt unverändert, damit die
// Planungskomponenten in eine eigene Datei ziehen können (Etappe E0a, docs/plan_abschnittsplanung.md).
import { useEffect, useRef, useState } from 'react'
import InfoBlase from './Info'
import { erfuellungsgrad } from './fuehrungsform'
import { MOBIL_MQ } from './VeloMap'
import { TEIL_GRUPPEN, TEIL_LABEL, type Pfeil, type TeilPruefung } from './aufteilung'
import { numDE, parseZahl } from './csv'

// Farbe der Note (CH-Skala: 6 = beste/grün … 1 = schlechteste/rot). Die oberen drei Grenzen
// liegen auf den Wortgrenzen von erfuellungsgrad (5,5 / 4,5 / 3,5) — vorher sprang die Farbe
// bei 4,0, das Wort aber bei 3,5: Note 3,5 hiess «Teilweise erfüllt» und war trotzdem orange.
// Farbtöne dunkel genug für weisse Schrift (Kontrast ≥ 4,5:1).
export function noteColor(n: number): { bg: string; fg: string } {
  if (n >= 5.5) return { bg: '#15803d', fg: '#ffffff' }  // Vollständig erfüllt
  if (n >= 4.5) return { bg: '#4d7c0f', fg: '#ffffff' }  // Weitgehend erfüllt
  if (n >= 3.5) return { bg: '#a16207', fg: '#ffffff' }  // Teilweise erfüllt
  if (n >= 2.5) return { bg: '#c2410c', fg: '#ffffff' }  // Gar nicht erfüllt (oberer Bereich)
  return { bg: '#b91c1c', fg: '#ffffff' }                // Gar nicht erfüllt (unterer Bereich)
}

// Beurteilung einer Note (seit 22.10.2026): vorne der Erfüllungsgrad, dahinter klein die
// Schulnote als Herleitung. Vorher schaltete «Anzeige: Schulnote | Erfüllungsgrad» oben im Panel zwischen
// beiden um (Standard Schulnote); der Schalter ist weg, jede Stelle zeigt beides in dieser Reihenfolge.
export function Beurteilung({ note }: { note: number }) {
  return <>{erfuellungsgrad(note)}<span style={{ fontWeight: 600, fontSize: 12, opacity: 0.85 }}> · Note {numDE(note, 1)}</span></>
}
// Label im normalen Textfluss (kein Flex): bei zweizeiligen Labels bricht der Chip
// um, statt nach rechts in die Nachbarspalte zu überlaufen. Mindesthöhe = 2 Zeilen,
// damit die Eingabefelder über die Spalten hinweg bündig auf gleicher Höhe stehen.
export function FieldLabel({ label, chip }: { label: string; chip?: React.ReactNode }) {
  return (
    <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', lineHeight: 1.4,
                   display: 'block', minHeight: '2.8em', minWidth: 0, overflowWrap: 'anywhere' }}>
      {label}{chip}
    </span>
  )
}

export function NumberField({ label, unit, value, onChange, chip, kompakt, dezimalen, beimVerlassen }: {
  label: string; unit: string; value: number; onChange: (v: number) => void
  step?: number; chip?: React.ReactNode
  kompakt?: boolean                     // ohne sichtbare Beschriftung, schmal (Zeilen der Aufteilung)
  dezimalen?: number                    // Nachkommastellen der Anzeige (Meter 2, sonst 0); getippt wird frei
  // Codeprüfung 16.11.2026 (VC30): Wert erst beim Verlassen des Felds bzw. mit Enter übergeben (ein Schritt «Rückgängig» je Eingabe statt je Zeichen)
  beimVerlassen?: boolean
}) {
  // Text-Feld mit lokalem Rohtext statt type="number": erlaubt das Komma («2,3») und
  // Tipp-Zwischenstände («2,»), ohne dass der Wert unterwegs zu 0 kollabiert.
  // Anzeige mit festen Nachkommastellen (seit 22.10.2026: Meter «3,60» statt «3,6»; vorher kamen auch
  // Gleitkomma-Reste wie 2,405000000000 ins Feld). Beim Tippen bleibt der Rohtext stehen.
  const dez = dezimalen ?? (unit === 'm' ? 2 : 0)
  const anzeige = (v: number) => (Number.isFinite(v) ? numDE(v, dez) : '')
  const [text, setText] = useState(anzeige(value))
  // Externe Wertänderung (OSM-Übernahme, Leeren) ins Feld spiegeln — aber nicht das
  // gerade Getippte überschreiben, solange es denselben Wert bedeutet.
  useEffect(() => {
    const p = parseZahl(text)
    const gleich = Number.isFinite(value) ? p === value : Number.isNaN(p)
    if (!gleich) setText(anzeige(value))
  }, [value])  // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label style={kompakt ? { display: 'flex', width: 120, flexShrink: 0 }
                          : { display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 150 }}>
      {!kompakt && <FieldLabel label={label} chip={chip} />}
      <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          type="text" inputMode="decimal" value={text} aria-label={kompakt ? label : undefined}
          onChange={e => { setText(e.target.value); if (!beimVerlassen) onChange(parseZahl(e.target.value)) }}
          onBlur={() => {
            if (!beimVerlassen) { setText(anzeige(value)); return }
            const p = parseZahl(text)
            const gleich = Number.isFinite(value) ? p === value : Number.isNaN(p)
            if (!gleich) onChange(p)
            setText(anzeige(gleich ? value : p))
          }}
          onKeyDown={e => { if (beimVerlassen && e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
          style={{
            width: '100%', minWidth: 0, padding: '8px 10px', borderRadius: 8,
            border: '1px solid var(--border)', fontSize: 'var(--fs-feld)', textAlign: 'right',
          }}
        />
        <span style={{ fontSize: 14, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{unit}</span>
      </span>
    </label>
  )
}

// Übliche Masse als Knöpfe (seit 27.10.2026: Velostreifen 1,50 · 1,80 · 2,00 · 2,20 · 2,50 m als Vorschlag sichtbar;
// eine Auswahlliste im Feld war zu versteckt). Ein Klick setzt die Breite, das aktuelle Mass ist hervorgehoben.
export function UeblicheMasse({ werte, wert, onWahl, label }: { werte: number[]; wert: number; onWahl: (v: number) => void; label: string }) {
  return (
    <span role="group" aria-label={label} title={`${label}: ein Klick setzt die Breite`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text-muted-strong)', flexWrap: 'wrap' }}>
      übliche Breite
      <span style={{ display: 'inline-flex', border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
        {werte.map(v => {
          const an = Math.abs(v - wert) < 0.005
          return (
            <button key={v} type="button" aria-pressed={an} onClick={() => onWahl(v)}
                    style={{ border: 'none', borderRadius: 0, padding: '3px 7px', fontSize: 12, fontWeight: an ? 700 : 500, cursor: 'pointer',
                             background: an ? 'var(--accent)' : '#fff', color: an ? '#fff' : 'var(--text)' }}>
              {numDE(v, 2)}
            </button>
          )
        })}
      </span>
      m
    </span>
  )
}

export const selectStyle: React.CSSProperties = {
  padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', fontSize: 'var(--fs-feld)', background: '#fff',
  minWidth: 0, maxWidth: '100%', boxSizing: 'border-box',
}
export const fieldStyle: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 150,
}
// Dezente Gruppen-Überschrift in der Eingabemaske (Grunddaten / ÖV-Haltestelle).
const groupLabelStyle: React.CSSProperties = {
  fontSize: 12, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
  color: 'var(--text-muted)', marginBottom: 8,
}

// Ein- und ausklappbare Gruppe der Abschnittsmaske (weniger scrollen).
// Natives <details>, anfangs offen; der Zustand bleibt beim Neuzeichnen erhalten.
export function Klappe({ titel, children, stil }: { titel: React.ReactNode; children: React.ReactNode; stil?: React.CSSProperties }) {
  return (
    <details open className="vrc-klappe" style={stil}>
      <summary style={{ ...groupLabelStyle, cursor: 'pointer', userSelect: 'none' }}>{titel}</summary>
      {children}
    </details>
  )
}

// Kasten je Seite (Seite A / Seite B / Beide Seiten) in der Abschnittsmaske, mit Überschrift.
export const seiteKastenStyle: React.CSSProperties = {
  marginTop: 12, padding: 12, borderRadius: 10, background: '#f8fafc', border: '1px solid var(--border-subtle)',
}
export const seiteTitelStyle: React.CSSProperties = {
  fontSize: 14, fontWeight: 700, color: 'var(--text-strong)', marginBottom: 8,
}
// Kopfzeile eines Seiten-Kastens (Titel links, Knöpfe rechts) und die kleinen Knöpfe darin.
export const kastenKopfStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8,
}
export const kleinKnopfStyle: React.CSSProperties = {
  border: '1px solid var(--border)', background: '#fff', color: 'var(--text)',
  borderRadius: 8, padding: '5px 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
}
// Mobile-Ansicht (seit 28.10.2026, index.css; MOBIL_MQ): für die wenigen Stellen, an denen sich die Bedienung unterscheidet
export function useMobil(): boolean {
  const [mobil, setMobil] = useState(() => typeof window !== 'undefined' && window.matchMedia(MOBIL_MQ).matches)
  useEffect(() => {
    const mq = window.matchMedia(MOBIL_MQ), on = () => setMobil(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return mobil
}
// Erklärung hinter einem ⓘ (seit 22.10.2026): kurzer Text als Tooltip und auf Klick (auch auf Touch) unter dem Feld.
// Vorher standen die Sätze offen unter den Feldern und verlängerten jede Zeile.
export function Info({ text }: { text: string }) { return <InfoBlase>{text}</InfoBlase> }
// Aufklappmenü (index.css .vrc-menu): schliesst nach der Wahl eines Eintrags und bei Klick daneben
export function menuZu(e: React.SyntheticEvent) { const d = (e.currentTarget as HTMLElement).closest('details'); if (d) d.open = false }
export function Menu({ label, klasse, titel, children }: { label: React.ReactNode; klasse?: string; titel?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const zu = (ev: Event) => { const d = ref.current; if (d?.open && !d.contains(ev.target as Node)) d.open = false }
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && ref.current) ref.current.open = false }
    document.addEventListener('pointerdown', zu); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', zu); document.removeEventListener('keydown', esc) }
  }, [])
  return (
    <details ref={ref} className={`vrc-menu${klasse ? ` ${klasse}` : ''}`}>
      <summary title={titel}>{label}</summary>
      <div>{children}</div>
    </details>
  )
}
// Stelle des Karten-Markers und Fahrtrichtung der Seite A (Street View; in der Kopfzeile und in der Planung)
export type Ort = { lat: number; lon: number; peilung?: number }
// Google Street View an der Stelle des Karten-Markers, Blick in Fahrtrichtung der Seite A;
// Google Maps URLs (map_action=pano) sucht das nächste Panorama
export function StreetViewLink({ ort, stil }: { ort: Ort; stil?: React.CSSProperties }) {
  return (
    <a href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ort.lat.toFixed(6)},${ort.lon.toFixed(6)}`
             + (ort.peilung != null ? `&heading=${Math.round(ort.peilung)}` : '')}
       target="_blank" rel="noopener noreferrer"
       title={`Google Street View an der Stelle des Markers${ort.peilung != null ? ', Blick in Fahrtrichtung der Seite A' : ''} (öffnet Google Maps)`}
       style={{ ...kleinKnopfStyle, color: 'var(--text-muted)', fontWeight: 400, fontSize: 14, padding: '4px 10px', textDecoration: 'none', ...stil }}>
      Street View ↗
    </a>
  )
}

// ── Bausteine der Planung (Aufteilung planen, aufteilung.ts) ──
// Farbe der Prüfung je Teil
export const TEIL_FARBE: Record<TeilPruefung['status'], string> = {
  ok: '#15803d', 'zu schmal': '#b91c1c', 'zu breit': '#b91c1c', 'unter Richtwert': '#a16207', leer: '#9a3412',
  'keine Vorgabe': 'var(--text-muted)',
}

// AV auf der Karte während der Planung (nur Karten-Abschnitte in Städten mit AV)
export interface PlanAv { gezeigt: boolean; laden: boolean; park: boolean; zeigen: () => void; ausblenden: () => void; markierungLaden?: boolean }
export const AV_LEGENDE: [string, string][] = [['Strasse_Weg', 'Strasse'], ['Trottoir', 'Trottoir'], ['Verkehrsinsel', 'Verkehrsinsel'], ['Gebaeude', 'Gebäude']]

// Auswahl der Teile, thematisch gruppiert (TEIL_GRUPPEN)
export function TeilOptionen() {
  return <>{TEIL_GRUPPEN.map(([g, xs]) => (
    <optgroup key={g} label={g}>{xs.map(x => <option key={x} value={x}>{TEIL_LABEL[x]}</option>)}</optgroup>
  ))}</>
}
export const PFEIL_ZEICHEN: Record<Pfeil, string> = { links: '←', geradeaus: '↑', rechts: '→' }
export const PFEIL_NAME: Record<Pfeil, string> = { links: 'links', geradeaus: 'geradeaus', rechts: 'rechts' }
