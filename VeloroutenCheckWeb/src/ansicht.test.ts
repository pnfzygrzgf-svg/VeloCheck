// Grundansicht (seit 13.11.2026, Etappe Z1): Ableitung beim Laden eines Falls, lesen und merken mit und ohne Speicher
import { describe, it, expect } from 'vitest'
import { ANSICHT_SCHLUESSEL, ansichtAbleiten, ansichtLesen, ansichtMerken } from './ansicht'
import { defaultSection, type Section } from './strecke'
import type { Aufteilung } from './aufteilung'

const mapSpeicher = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } }
const plan: Aufteilung = { fahrbahn: 8, teile: [{ art: 'Fahrspur', breite: 4 }, { art: 'Fahrspur', breite: 4 }] }

describe('ansichtAbleiten', () => {
  const ohne: Section[] = [defaultSection(), defaultSection()]
  const mit: Section[] = [defaultSection(), { ...defaultSection(), aufteilung: plan }]
  it('ein Abschnitt mit Planung öffnet «Planen», auch wenn «Bewerten» gemerkt ist', () => {
    expect(ansichtAbleiten(mit, 'bewerten')).toBe('planen')
    expect(ansichtAbleiten(mit, null)).toBe('planen')
  })
  it('ohne Planung gilt die gemerkte Ansicht, sonst «Bewerten»', () => {
    expect(ansichtAbleiten(ohne, 'planen')).toBe('planen')
    expect(ansichtAbleiten(ohne, 'bewerten')).toBe('bewerten')
    expect(ansichtAbleiten(ohne, null)).toBe('bewerten')
    expect(ansichtAbleiten([], undefined)).toBe('bewerten')
  })
})

describe('ansichtLesen / ansichtMerken', () => {
  it('merkt und liest mit einem Speicher', () => {
    const sp = mapSpeicher()
    expect(ansichtLesen(sp)).toBeNull()
    ansichtMerken('planen', sp)
    expect(sp.m.get(ANSICHT_SCHLUESSEL)).toBe('planen')
    expect(ansichtLesen(sp)).toBe('planen')
    ansichtMerken('bewerten', sp)
    expect(ansichtLesen(sp)).toBe('bewerten')
  })
  it('ein ungültiger Eintrag zählt nicht', () => {
    const sp = mapSpeicher(); sp.m.set(ANSICHT_SCHLUESSEL, 'bestand')
    expect(ansichtLesen(sp)).toBeNull()
  })
  it('ohne Speicher oder mit gesperrtem Speicher kein Fehler', () => {
    expect(ansichtLesen(null)).toBeNull()
    expect(() => ansichtMerken('planen', null)).not.toThrow()
    const gesperrt = { getItem: () => { throw new Error('gesperrt') }, setItem: () => { throw new Error('voll') } }
    expect(ansichtLesen(gesperrt)).toBeNull()
    expect(() => ansichtMerken('planen', gesperrt)).not.toThrow()
  })
})
