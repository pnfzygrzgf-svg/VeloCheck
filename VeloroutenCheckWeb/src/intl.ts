// ── Vergleicher und Zahlenformat, einmal angelegt (17.11.2026) ──
// `localeCompare(…, 'de-CH')`, `toLocaleString('de-CH')` und `new Intl.Collator(…)` bauen bei jedem Aufruf einen neuen Formatierer bzw.
// Vergleicher. In Listen, die bei jedem Neuzeichnen sortiert werden, kostete das spürbar Zeit (ebenenFuer legte ihn für jeden Vergleich an).
// Die Ausgabe ist dieselbe: a.localeCompare(b, l, o) === new Intl.Collator(l, o).compare(a, b), n.toLocaleString(l) === new Intl.NumberFormat(l).format(n).

export const vergleich = new Intl.Collator('de-CH').compare
export const vergleichZahl = new Intl.Collator('de-CH', { numeric: true }).compare
export const vergleichBasis = new Intl.Collator('de-CH', { sensitivity: 'base', numeric: true }).compare
const ZAHL = new Intl.NumberFormat('de-CH')
export const zahlDe = (n: number): string => ZAHL.format(n)
