// ── Druckaufträge mit eigener Seitengrösse (seit 12.11.2026, Etappe E7) ─────────────────────────────────────────────────
// Gemeinsam für den Bestandbericht (BestandBericht.tsx) und den Planungsbericht (Bericht.tsx). Chrome druckt alle Seiten in der
// Grösse der ersten und ignoriert benannte @page-Grössen (Prüfung mit dem PDF des Nutzers, 12.11.2026). Darum je Teil des
// Berichts ein eigener Druckauftrag: der Knopf setzt den Auftrag, die Seite rendert dazu EINE globale @page-Regel (und blendet
// die anderen Teile aus), danach öffnet window.print() den Dialog; «afterprint» setzt den Auftrag zurück.
import { useEffect, useState } from 'react'

export const PX_JE_MM = 96 / 25.4   // 96 dpi: 1 mm = 3,78 px (der Druckdialog muss auf 100 % stehen)
export const RAND_MM = 10           // Rand des Planblatts (Rolle) [mm]
export type Rolle = 300 | 600       // Rollenbreite [mm] = Höhe des Planblatts

// Laufender Druckauftrag (null: keiner); setzen öffnet nach dem Rendern der Druckregel den Druckdialog
export function useDruckauftrag<T extends string>(): [T | null, (d: T) => void] {
  const [druck, setDruck] = useState<T | null>(null)
  useEffect(() => {
    if (!druck) return
    const fertig = () => setDruck(null)
    window.addEventListener('afterprint', fertig)
    const t = window.setTimeout(() => window.print(), 50)   // nach dem Rendern der Druckregel
    return () => { window.clearTimeout(t); window.removeEventListener('afterprint', fertig) }
  }, [druck])
  return [druck, setDruck]
}

// Druckregel eines Auftrags: Seitengrösse (z. B. «A4 portrait» oder «812mm 300mm») und die im Druck ausgeblendeten Teile (CSS-Selektoren)
export function druckRegel(groesse: string, ausblenden: string[], zusatz = ''): string {
  return `@page { size: ${groesse}; margin: 0; } @media print { ${ausblenden.length ? `${ausblenden.join(', ')} { display: none !important; }` : ''} ${zusatz} }`
}
