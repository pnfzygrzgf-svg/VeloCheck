import { e5BelegQuelle, e5QuellenAusfall } from './e5'
import { defaultSection, candsToSections, FAHRBAHN_QUELLEN, type Section, type QuelleFeld } from './strecke'
import type { Cand } from './VeloMap'
import type { Stadt } from './fuehrungsform'
import type { Suchgebiet } from './gebiet'
import { FUSSNETZ, PLAN_HERKUNFT, TEIL_ARTEN, type Markierung } from './aufteilung'
const MARKIERUNGEN: Markierung[] = ['keine', 'geradeaus', 'links', 'rechts', 'links-geradeaus', 'geradeaus-rechts', 'links-rechts', 'alle']
import { alleHaltestellentypen } from './fuehrungsform'
import type { DatenStand } from './datenstand'
import { streifenVonHandFehler } from './kartenbaustein/streifenHand'
export interface Fall { format:'VeloroutenCheck'; version:1; standard:Stadt; gebiet:Suchgebiet; strasse:string; sections:Section[]; cands:Cand[]; quellen:DatenStand[] }
const stadt=(v:unknown):v is Stadt=>['bern','zurich','basel','luzern'].includes(String(v))
const objekt=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)
const zahl=(v:unknown)=>typeof v==='number'&&(Number.isFinite(v)||Number.isNaN(v))
const FEHLER='Keine gültige VeloroutenCheck-Falldatei (Version 1).'
/** Masse dürfen leer sein (NaN = offen), aber nicht negativ */
const mass=(v:unknown)=>zahl(v)&&!(Number(v)<0)
/** Felder mit wählbarer Quelle: Quellenangebot und Quellenwahl */
const QUELLEN_FELDER=['a.ist','a.breite','b.ist','b.breite','tram','oevAngebot']
// Werte von Hand je Segment (strecke.ts, SegmentHand): nur bekannte Felder, Formen je Way-Seite
const handGueltig=(h:unknown):boolean=>objekt(h)&&Object.entries(h).every(([k,v])=>
 k==='ist'?objekt(v)&&Object.entries(v).every(([w,f])=>['rechts','links'].includes(w)&&f!==''&&istForm(f))
 :k==='speed'?typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=130
 :k==='dtv'?typeof v==='number'&&Number.isFinite(v)&&v>=0
 :k==='routentyp'?v==='Veloroute'||v==='Velohauptroute'
 :k==='spuren'?objekt(v)&&Object.entries(v).every(([r,xs])=>['vor','rueck'].includes(r)&&Array.isArray(xs)&&xs.length<=6&&xs.every(x=>MARKIERUNGEN.includes(x as never)))
 :k==='trottoir'?objekt(v)&&Object.entries(v).every(([w,n])=>['rechts','links'].includes(w)&&(n===null||(typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=20)))
 :k==='parken'||k==='breiteGemessen'||k==='ohneHaltestelle'?objekt(v)&&Object.entries(v).every(([w,b])=>['rechts','links'].includes(w)&&typeof b==='boolean')
 :k==='insel'?v===null||(objekt(v)&&typeof v.breite==='number'&&v.breite>0&&v.breite<=12&&typeof v.laenge==='number'&&v.laenge>0&&v.laenge<=60)
 :k==='breite'?objekt(v)&&Object.entries(v).every(([w,b])=>['rechts','links'].includes(w)&&typeof b==='number'&&Number.isFinite(b)&&b>=0&&b<=10)
 :k==='haltestelle'||k==='lsa'?typeof v==='boolean'
 // Länge der Haltestelle je Way-Seite (seit 13.11.2026 abends): 2–60 m
 :k==='haltestelleLaenge'?objekt(v)&&Object.entries(v).every(([w,n])=>['rechts','links'].includes(w)&&typeof n==='number'&&Number.isFinite(n)&&n>=2&&n<=60)
 :k==='haltestellentyp'?objekt(v)&&Object.entries(v).every(([w,t])=>['rechts','links'].includes(w)&&alleHaltestellentypen().includes(t as never)&&t!=='keine')
 // Querschnitt von heute je Segment (seit 12.11.2026): Way-Seite der damaligen Seite A, Teile wie bei der Aufteilung, Masse
 :k==='querschnitt'?objekt(v)&&['rechts','links'].includes(String(v.aWay))&&teileGueltig(v.teile)&&mass(v.fahrbahn)&&mass(v.seitenraum)
   &&(v.fahrbahnQuelle===undefined||(FAHRBAHN_QUELLEN as readonly unknown[]).includes(v.fahrbahnQuelle)):false)   // Herkunft der verfügbaren Fahrbahn (seit 14.11.2026)
// Teil-Liste eines Querschnitts (Aufteilung, Querschnitt von heute): höchstens 100 Teile, bekannte Art, Breite als Mass; Parkfelder am
// AV-Bord (parkFeld, seit 14.11.2026, Plan AV-Geometrie A4): erfasste Feldtiefe und angesetzte Breite je über 0 bis 30 m, angesetzt nicht
// schmaler als erfasst; ältere Dateien ohne das Feld bleiben gültig
const tiefeGueltig=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=30
const parkFeldGueltig=(v:unknown)=>v===undefined||(objekt(v)&&Object.keys(v).every(k=>['erfasst','angesetzt'].includes(k))&&tiefeGueltig(v.erfasst)&&tiefeGueltig(v.angesetzt)&&Number(v.angesetzt)>=Number(v.erfasst)-0.005)
const teileGueltig=(v:unknown)=>Array.isArray(v)&&v.length<=100&&v.every(t=>objekt(t)&&TEIL_ARTEN.includes(t.art as never)&&mass(t.breite)&&parkFeldGueltig(t.parkFeld))
const planGueltig=(plan:unknown)=>objekt(plan)&&mass(plan.fahrbahn)&&teileGueltig(plan.teile)
const istForm=(v:unknown)=>['','Mischverkehr','Radstreifen','Radspur','Radweg strassenbegleitend / Geschützter Radstreifen','Radweg abgesetzt','Umweltspur','Velostrasse','Kombinierter Fuss-/Radweg','Fussweg Velo gestattet','Zweirichtungsradweg','Einbahn Velogegenverkehr ohne Markierung','Einbahn Velogegenverkehr mit Markierung','Einbahn Velogegenverkehr mit baulicher Trennung'].includes(String(v))
const quellArten=['abgeleitet','modell','bestaetigt','amtlich','osm','manuell','fahrplan','markierung','angenommen','luftbild','gemessen','av']
const quellMap=(v:unknown)=>objekt(v)&&Object.values(v).every(x=>quellArten.includes(String(x)))
const beleg=(v:unknown)=>objekt(v)&&['dtv','speed','hierarchie','verkehrszone'].includes(String(v.feld))&&['string','number'].includes(typeof v.wert)&&typeof v.quelle==='string'&&typeof v.quelleId==='string'&&typeof v.url==='string'&&typeof v.datenstand==='string'&&typeof v.abgerufen==='string'&&typeof v.hinweis==='string'&&(v.herkunft===undefined||v.herkunft==='abgeleitet')&&Array.isArray(v.objekte)&&v.objekte.every(x=>typeof x==='string')
function sichereLinks(v:unknown,tiefe=0):void {
 if(tiefe>40)throw Error(FEHLER)
 if(Array.isArray(v)){for(const x of v)sichereLinks(x,tiefe+1);return}
 if(!objekt(v))return
 for(const [k,x] of Object.entries(v)){if(k==='url'&&(typeof x!=='string'||x!==''&&!/^https?:\/\//.test(x)&&!/^\/(?!\/)/.test(x)))throw Error(FEHLER);sichereLinks(x,tiefe+1)}
}
// ── Feldweise Prüfung (Prüfung VRC-04, 10.11.2026) ──
// Jedes Feld, das die Bewertung bzw. die Planung liest, wird vor dem Typ-Cast auf seine Werteklasse geprüft: Masse endlich und
// nicht negativ (NaN = bewusst leer), Tempo und Takt über 0, Enums vollständig (auch der Haltestellentyp), Schalter als Boolean.
// Eine fehlerhafte Datei scheitert mit einer Meldung, die Abschnitt, Seite und Feld nennt. Ob eine Breite von 0 m für eine Form
// mit Breitenvorgabe genügt, entscheidet die Bewertung (VRC-03: keine Note).
class FeldFehler extends Error {}
const feldFehler=(wo:string,feld:string,grund:string)=>{throw new FeldFehler(`${FEHLER} ${wo}: Feld «${feld}» ${grund}.`)}
const leerOderMass=(v:unknown)=>typeof v==='number'&&(Number.isNaN(v)||Number.isFinite(v)&&v>=0)
const leerOderPositiv=(v:unknown)=>typeof v==='number'&&(Number.isNaN(v)||Number.isFinite(v)&&v>0)
const HS_TYPEN=()=>['keine',...alleHaltestellentypen()]
const PARKEN=['egal','ja','nein'], OEV=['keine','bus_ab15','bus_5_15','bus_unter5','tram']
// Tiefe und Anordnung der Parkierung je Seite (Section.parkTiefe, seit 20.10.2026; geprüft seit 14.11.2026, Plan AV-Geometrie A4): tiefe =
// erfasste Tiefe, angesetzt = Breite nach der Parkregel (nur Längsparkierung, nicht schmaler als die Tiefe), bord = Felder am AV-Bord
const PARK_ARTEN=['laengs','schraeg','quer','tief']
const parkTiefeGueltig=(v:unknown)=>objekt(v)&&Object.keys(v).every(k=>['tiefe','art','winkel','angenommen','angesetzt','bord'].includes(k))
 &&typeof v.tiefe==='number'&&Number.isFinite(v.tiefe)&&v.tiefe>=0&&v.tiefe<=30&&PARK_ARTEN.includes(String(v.art))&&(v.winkel===undefined||v.winkel===45||v.winkel===60)
 &&(v.angenommen===undefined||typeof v.angenommen==='boolean')&&(v.bord===undefined||typeof v.bord==='boolean')
 &&(v.angesetzt===undefined||(tiefeGueltig(v.angesetzt)&&v.art==='laengs'&&Number(v.angesetzt)>=Number(v.tiefe)-0.005))
function seiteFelderPruefen(x:Record<string,unknown>,wo:string){
 if(!istForm(x.ist))feldFehler(wo,'ist',`hat einen unbekannten Wert («${String(x.ist)}»)`)
 if(!leerOderMass(x.breite))feldFehler(wo,'breite','muss eine Zahl ab 0 m oder leer sein')
 if(!PARKEN.includes(String(x.parkenRechts)))feldFehler(wo,'parkenRechts','hat einen unbekannten Wert')
 if(typeof x.parkenSicherheitsstreifen!=='boolean')feldFehler(wo,'parkenSicherheitsstreifen','muss ja/nein sein')
 if(!leerOderPositiv(x.oevTakt))feldFehler(wo,'oevTakt','muss über 0 Minuten oder leer sein')
 if(!HS_TYPEN().includes(String(x.haltestellentyp)))feldFehler(wo,'haltestellentyp',`ist kein bekannter Haltestellentyp («${String(x.haltestellentyp)}»)`)
 if(!leerOderMass(x.haltestelleBreite))feldFehler(wo,'haltestelleBreite','muss eine Zahl ab 0 m oder leer sein')
 if(typeof x.ohneHaltestelle!=='boolean')feldFehler(wo,'ohneHaltestelle','muss ja/nein sein')
}
const SCHALTER=['osmVeloGegenverkehr','ohneFahrbahn','haltestellenbereich','haltestellenbereichNein','oevGegen','heuteBestaetigt']
function abschnittPruefen(s:Record<string,unknown>,nr:number){
 const wo=`Abschnitt ${nr}`
 seiteFelderPruefen(s,`${wo}, Seite A`)
 if(s.gegen!==undefined){if(!objekt(s.gegen))feldFehler(wo,'gegen','ist kein Objekt');seiteFelderPruefen(s.gegen as Record<string,unknown>,`${wo}, Seite B`)}
 if(!leerOderMass(s.dtv))feldFehler(wo,'dtv','muss eine Zahl ab 0 oder leer sein')
 if(!(typeof s.speed==='number'&&(Number.isNaN(s.speed)||Number.isFinite(s.speed)&&s.speed>0&&s.speed<=130)))feldFehler(wo,'speed','muss zwischen 0 und 130 km/h liegen oder leer sein')
 if(!leerOderMass(s.fahrbahnbreite))feldFehler(wo,'fahrbahnbreite','muss eine Zahl ab 0 m oder leer sein')
 if(!['','Veloroute','Velohauptroute'].includes(String(s.routentyp)))feldFehler(wo,'routentyp','hat einen unbekannten Wert')
 if(!['','verkehrsorientiert','siedlungsorientiert'].includes(String(s.strassentyp)))feldFehler(wo,'strassentyp','hat einen unbekannten Wert')
 if(!OEV.includes(String(s.oevAngebot)))feldFehler(wo,'oevAngebot','hat einen unbekannten Wert')
 if(!['beide','eine'].includes(String(s.richtung)))feldFehler(wo,'richtung','hat einen unbekannten Wert')
 for(const k of ['tram','dtvGeprueft'])if(typeof s[k]!=='boolean')feldFehler(wo,k,'muss ja/nein sein')
 for(const k of SCHALTER)if(s[k]!==undefined&&typeof s[k]!=='boolean')feldFehler(wo,k,'muss ja/nein sein')
 if(s.trottoirQuelle!==undefined&&!['av','manuell'].includes(String(s.trottoirQuelle)))feldFehler(wo,'trottoirQuelle','hat einen unbekannten Wert')
 if(s.parkVersetzt!==undefined&&!['a','b'].includes(String(s.parkVersetzt)))feldFehler(wo,'parkVersetzt','hat einen unbekannten Wert')
 if(s.parkTiefe!==undefined&&(!objekt(s.parkTiefe)||!Object.entries(s.parkTiefe).every(([k,v])=>['a','b'].includes(k)&&(v===undefined||parkTiefeGueltig(v)))))feldFehler(wo,'parkTiefe','enthält eine ungültige Tiefe, Anordnung oder angesetzte Breite')
 if(s.fussnetzGeoportal!==undefined&&!(String(s.fussnetzGeoportal) in FUSSNETZ))feldFehler(wo,'fussnetzGeoportal','hat einen unbekannten Wert')
 if(s.gesamtbreite!==undefined&&!leerOderMass(s.gesamtbreite))feldFehler(wo,'gesamtbreite','muss eine Zahl ab 0 m oder leer sein')
 for(const k of ['hsTypAngenommen','radwegSeparat'])if(s[k]!==undefined&&(!objekt(s[k])||!Object.entries(s[k] as object).every(([a,v])=>['a','b'].includes(a)&&typeof v==='boolean')))feldFehler(wo,k,'muss je Seite ja/nein sein')
 if(s.trottoir!==undefined){const t=s.trottoir;if(!objekt(t)||!Object.entries(t).every(([k,v])=>['a','b','gruenA','gruenB'].includes(k)?leerOderMass(v):['parkA','parkB','wegA','wegB'].includes(k)&&typeof v==='boolean'))feldFehler(wo,'trottoir','enthält ungültige Masse oder Schalter')}
 if(s.steigung!==undefined&&(!objekt(s.steigung)||s.steigung.pct!=null&&!(typeof s.steigung.pct==='number'&&Number.isFinite(s.steigung.pct))))feldFehler(wo,'steigung','enthält keine gültige Zahl')
 if(objekt(s.aufteilung)&&s.aufteilung.fussnetz!==undefined&&!(String(s.aufteilung.fussnetz) in FUSSNETZ))feldFehler(wo,'aufteilung.fussnetz','hat einen unbekannten Wert')
 // Zustand der Planung (seit 14.11.2026, Plan Ablauf Bestand/Planung K4): 'start', 'vorschlag' oder 'hand'; fehlt er, gilt aufteilung.herkunftVon
 if(objekt(s.aufteilung)&&s.aufteilung.herkunft!==undefined&&!PLAN_HERKUNFT.includes(s.aufteilung.herkunft as never))feldFehler(wo,'aufteilung.herkunft',`hat einen unbekannten Wert («${String(s.aufteilung.herkunft)}»)`)
 // Fingerabdruck des Bestands je Segment bei «Heute stimmt» (seit 14.11.2026): Schlüssel = Kennung des Segments, Wert ein kurzer Text
 if(s.heuteStand!==undefined&&(!objekt(s.heuteStand)||!Object.entries(s.heuteStand).every(([id,v])=>/^-?\d+$/.test(id)&&typeof v==='string'&&v.length<=64)))feldFehler(wo,'heuteStand','muss je Segment einen kurzen Text enthalten')
 // Haltestellenmarkierungen gemessen (seit 14.11.2026, Plan Ablauf Bestand/Planung K5): Liste mit Kennung (Text), Anfang a und Ende b
 // (LV95, je zwei endliche Zahlen) und je Punkt, ob er an der AV-Bordkante sitzt (ja/nein); keine weiteren Felder. Fehlt die Liste,
 // gilt der Abschnitt ohne Messung (ältere Dateien)
 if(s.haltestellenGemessen!==undefined){
  if(!Array.isArray(s.haltestellenGemessen)||s.haltestellenGemessen.length>200)feldFehler(wo,'haltestellenGemessen','muss eine Liste mit höchstens 200 Messungen sein')
  const punkt=(p:unknown)=>Array.isArray(p)&&p.length===2&&p.every(v=>typeof v==='number'&&Number.isFinite(v))
  ;(s.haltestellenGemessen as unknown[]).forEach((m,i)=>{
   const f=`haltestellenGemessen.${i+1}`
   if(!objekt(m)||!Object.keys(m).every(k=>['id','a','b','aKante','bKante'].includes(k)))feldFehler(wo,f,'ist kein Objekt mit den Feldern id, a, b, aKante, bKante')
   const x=m as Record<string,unknown>
   if(typeof x.id!=='string'||!x.id||x.id.length>64)feldFehler(wo,`${f}.id`,'muss ein Text mit 1 bis 64 Zeichen sein')
   if(!punkt(x.a)||!punkt(x.b))feldFehler(wo,`${f}.a/b`,'muss je ein Punkt aus zwei endlichen Zahlen sein')
   if(typeof x.aKante!=='boolean'||typeof x.bKante!=='boolean')feldFehler(wo,`${f}.aKante/bKante`,'muss ja/nein sein')
  })
 }
 // Fussgängerstreifen von Hand (seit 14.11.2026, Plan AV-Geometrie A5; Section.fgsHand): Liste mit höchstens 200 Einträgen, je Kennung des
 // FGS, 1 bis 4 Teilstreifen mit zwei Enden (LV95) und optional die Breite, geprüft im Kartenbaustein (streifenHand.streifenVonHandFehler);
 // jede Kennung nur einmal. Fehlt die Liste, gilt der Abschnitt ohne Angabe von Hand (ältere Dateien)
 if(s.fgsHand!==undefined){
  if(!Array.isArray(s.fgsHand)||s.fgsHand.length>200)feldFehler(wo,'fgsHand','muss eine Liste mit höchstens 200 Fussgängerstreifen sein')
  const gesehen=new Set<string>()
  ;(s.fgsHand as unknown[]).forEach((h,i)=>{
   const grund=streifenVonHandFehler(h)
   if(grund)feldFehler(wo,`fgsHand.${i+1}`,grund)
   const id=(h as {id:string}).id
   if(gesehen.has(id))feldFehler(wo,`fgsHand.${i+1}`,`nennt den Fussgängerstreifen ${id} ein zweites Mal`)
   gesehen.add(id)
  })
 }
 // Planung je Segment (seit 12.11.2026): Schlüssel = Kennung des Segments, je Eintrag die gewählte Variante (Text) und/oder
 // eine Aufteilung von Hand, geprüft wie die Aufteilung des Abschnitts
 if(s.segmentPlanung!==undefined){
  if(!objekt(s.segmentPlanung))feldFehler(wo,'segmentPlanung','ist kein Objekt')
  for(const [id,w] of Object.entries(s.segmentPlanung as object)){
   if(!/^-?\d+$/.test(id)||!Number.isSafeInteger(Number(id)))feldFehler(wo,'segmentPlanung',`hat einen ungültigen Schlüssel («${id}»)`)
   if(!objekt(w)||!Object.keys(w).every(k=>['variante','aufteilung'].includes(k)))feldFehler(wo,`segmentPlanung.${id}`,'enthält unbekannte Felder')
   const x=w as Record<string,unknown>
   if(x.variante!==undefined&&(typeof x.variante!=='string'||x.variante.length>300))feldFehler(wo,`segmentPlanung.${id}.variante`,'muss ein Text mit höchstens 300 Zeichen sein')
   if(x.aufteilung!==undefined&&!planGueltig(x.aufteilung))feldFehler(wo,`segmentPlanung.${id}.aufteilung`,'enthält ungültige Teile oder Masse')
   if(objekt(x.aufteilung)&&x.aufteilung.fussnetz!==undefined&&!(String(x.aufteilung.fussnetz) in FUSSNETZ))feldFehler(wo,`segmentPlanung.${id}.aufteilung.fussnetz`,'hat einen unbekannten Wert')
  }
 }
}

export function fallText(f:Omit<Fall,'format'|'version'>):string {return JSON.stringify({format:'VeloroutenCheck',version:1,...f},(_k,v)=>typeof v==='number'&&Number.isNaN(v)?{$zahl:'leer'}:v,2)}
export function fallLesen(text:string):Fall {
 if(text.length>12_000_000)throw Error('Die Falldatei ist zu gross.')
 const f:unknown=JSON.parse(text,(k,v)=>{if(['__proto__','constructor','prototype'].includes(k))throw Error(FEHLER);return objekt(v)&&Object.keys(v).length===1&&v.$zahl==='leer'?NaN:v})
 if(!objekt(f)||f.format!=='VeloroutenCheck'||f.version!==1||!stadt(f.standard)||!(stadt(f.gebiet)||f.gebiet==='schweiz')||typeof f.strasse!=='string'||!Array.isArray(f.sections)||!f.sections.length||f.sections.length>200||!Array.isArray(f.cands)||f.cands.length>2000||!Array.isArray(f.quellen))throw Error(FEHLER)
 sichereLinks(f)
 const vorlage=defaultSection()
 for(const s of f.sections){
  if(!objekt(s))throw Error(FEHLER)
  for(const [k,v] of Object.entries(vorlage))if(k!=='id'&&(typeof v==='number'?!zahl(s[k]):typeof s[k]!==typeof v))throw Error(`${FEHLER} Abschnitt ${f.sections.indexOf(s)+1}: Feld «${k}» fehlt oder hat den falschen Typ.`)
  abschnittPruefen(s,f.sections.indexOf(s)+1)
  if(!quellMap(s.quelle)||!istForm(s.ist)||!['keine','bus_ab15','bus_5_15','bus_unter5','tram'].includes(String(s.oevAngebot))||!['beide','eine'].includes(String(s.richtung))||!['','Veloroute','Velohauptroute'].includes(String(s.routentyp))||!['egal','ja','nein'].includes(String(s.parkenRechts)))throw Error(FEHLER)
  // Basel (VRC-01, 10.11.2026): Regime, Auslöser des Zweirichtungsradwegs und Abweichung je Seite sind optional; alte Dateien ohne sie
  // bleiben gültig (Regime und Auslöser «unbekannt», keine Abweichung)
  if(s.tempoRegime!==undefined&&!['dauerhaft','zeitweise'].includes(String(s.tempoRegime)))throw Error(FEHLER)
  if(s.regimeText!==undefined&&(typeof s.regimeText!=='string'||s.regimeText.length>200))throw Error(FEHLER)
  if(s.zrw!==undefined&&(!objekt(s.zrw)||!Object.entries(s.zrw).every(([k,v])=>['landsicherung','neubau'].includes(k)&&(v===undefined||typeof v==='boolean'))))throw Error(FEHLER)
  for(const seite of [s,s.gegen])if(objekt(seite)&&seite.abweichung!==undefined&&(typeof seite.abweichung!=='string'||seite.abweichung.length>2000))throw Error(FEHLER)
  if(s.candIds!==undefined&&(!Array.isArray(s.candIds)||!s.candIds.every(Number.isSafeInteger)))throw Error(FEHLER)
  if(s.gegen!==undefined&&(!objekt(s.gegen)||!quellMap(s.gegen.quelle)||!istForm(s.gegen.ist)||!mass(s.gegen.breite)||!['egal','ja','nein'].includes(String(s.gegen.parkenRechts))))throw Error(FEHLER)
  if(s.aufteilung!==undefined&&!planGueltig(s.aufteilung))throw Error(FEHLER)
  // Querschnitt von heute des Abschnitts (bis 13.11.2026): entfällt ohne Übernahme (seit 14.11.2026, Entscheid 6: nur noch je Segment,
  // SegmentHand.querschnitt); querschnittHand gibt es nur in der Section eines Segments zur Laufzeit
  delete s.querschnittHeute; delete s.querschnittHand
  if(s.e5!==undefined&&(!objekt(s.e5)||!objekt(s.e5.belege)||!Array.isArray(s.e5.vorschlaege)||!Array.isArray(s.e5.hinweise)))throw Error(FEHLER)
  if(s.e5!==undefined){const e=s.e5 as Record<string,unknown>;if(!Object.values(e.belege as object).every(beleg)||!(e.vorschlaege as unknown[]).every(beleg)||!(e.hinweise as unknown[]).every(x=>typeof x==='string'))throw Error(FEHLER)}
  for(const k of ['e5Auswahl','e5Bestaetigt'])if(s[k]!==undefined&&(!objekt(s[k])||!Object.values(s[k] as object).every(beleg)))throw Error(FEHLER)
  if(s.offeneQuellen!==undefined&&(!Array.isArray(s.offeneQuellen)||!s.offeneQuellen.every(x=>typeof x==='string')))throw Error(FEHLER)
  if(s.feldQuellen!==undefined&&(!objekt(s.feldQuellen)||!Object.entries(s.feldQuellen).every(([k,vs])=>QUELLEN_FELDER.includes(k)&&Array.isArray(vs)&&vs.every(v=>objekt(v)&&typeof v.id==='string'&&typeof v.name==='string'&&['number','string','boolean'].includes(typeof v.wert)&&quellArten.includes(String(v.quelle))))))throw Error(FEHLER)
  if(s.feldAuswahl!==undefined&&(!objekt(s.feldAuswahl)||!Object.entries(s.feldAuswahl).every(([k,v])=>QUELLEN_FELDER.includes(k)&&typeof v==='string')))throw Error(`${FEHLER} Die Quellenwahl eines Abschnitts ist ungültig.`)
  if(s.velozaehlungen!==undefined&&(!Array.isArray(s.velozaehlungen)||!s.velozaehlungen.every(d=>objekt(d)&&typeof d.id==='string'&&typeof d.name==='string'&&typeof d.datum==='string'&&Array.isArray(d.werte)&&d.werte.every(v=>objekt(v)&&(v.anzahl===null||zahl(v.anzahl))&&typeof v.richtung==='string'&&typeof v.validierung==='string'))))throw Error(FEHLER)
  // Frühe E5-Dateien bezeichneten eine Quellenwahl als bestätigt. Ohne separat gespeicherte menschliche
  // Kontrolle bleibt sie eine Quellenwahl.
  if(objekt(s.e5Bestaetigt)&&!s.e5Auswahl&&!('bestaetigteAngaben' in s)){s.e5Auswahl={...s.e5Bestaetigt};for(const [feld,b] of Object.entries(s.e5Bestaetigt)){if(objekt(b))(s.quelle as Record<string,string>)[feld]=e5BelegQuelle(b as unknown as import('./e5').E5Beleg)}}
  s.id=defaultSection().id // verhindert Kennungskollisionen mit neu hinzugefügten Abschnitten
 }
 const ids=new Set<number>()
 for(const c of f.cands){if(!objekt(c)||!Number.isSafeInteger(c.id)||!Number.isSafeInteger(c.wayId)||Number(c.wayId)<=0||ids.has(Number(c.id))||typeof c.name!=='string'||typeof c.selected!=='boolean'||typeof c.len!=='number'||!Number.isFinite(c.len)||c.len<0||!Array.isArray(c.geom)||c.geom.length<2||c.geom.length>10000||!c.geom.every(p=>objekt(p)&&typeof p.lat==='number'&&p.lat>=45&&p.lat<=48.5&&typeof p.lon==='number'&&p.lon>=5.5&&p.lon<=11))throw Error(FEHLER);if(c.hand!==undefined&&!handGueltig(c.hand))throw Error(`${FEHLER} Die Werte von Hand eines Segments sind ungültig.`);ids.add(Number(c.id))}
 // Planung je Segment: Einträge verwerfen, deren Schlüssel kein Segment dieses Abschnitts in der Datei ist (seit 12.11.2026)
 for(const s of f.sections as Record<string,unknown>[]){
  if(s.segmentPlanung===undefined)continue
  const eigene=new Set((s.candIds as number[]|undefined)??[])
  const behalten=Object.entries(s.segmentPlanung as object).filter(([id])=>eigene.has(Number(id))&&ids.has(Number(id)))
  if(behalten.length)s.segmentPlanung=Object.fromEntries(behalten);else delete s.segmentPlanung
 }
 return f as unknown as Fall
}
const AUTO:QuelleFeld[]=['dtv','speed','ist','breite','routentyp','oevAngebot','tram','strassentyp','richtung','parkenRechts','oevTakt','tempoRegime']
/** Geometrie, Planung und geprüfte Eingaben bleiben; ersetzt werden nur unbestätigte automatische Werte. */
export function abschnitteAktualisieren(alt:Section[],cands:Cand[],standard:Stadt):Section[] {
 return alt.map(s=>{
  if(!s.candIds?.length)return s
  const cs=cands.filter(c=>s.candIds!.includes(c.id)).map(c=>({...c,selected:true}))
  const teile=candsToSections(cs,standard),eindeutig=teile.length===1&&cs.length===s.candIds.length
  const frisch=eindeutig?teile[0]:{...defaultSection(),e5:{belege:{},vorschlaege:[],hinweise:['Aktuelle Quelldaten sind innerhalb des gespeicherten Abschnitts nicht mehr einheitlich oder fehlen. Automatische Werte bleiben offen; Abschnitt prüfen und bei Bedarf neu übernehmen.']}}
  const neu={...s,...(s.quelle.tempoRegime==='manuell'?{}:{regimeText:frisch.regimeText}),datenOrt:eindeutig?frisch.datenOrt:s.datenOrt,e5:frisch.e5,dtvGeprueft:eindeutig&&frisch.dtvGeprueft,obs:frisch.obs,oev:frisch.oev,velozaehlungen:frisch.velozaehlungen,feldQuellen:frisch.feldQuellen,steigung:undefined,offeneQuellen:[] as string[],quelle:{...s.quelle}}
  for(const k of AUTO){const q=s.quelle[k];if(!q||!['manuell','gemessen','bestaetigt'].includes(q)){Object.assign(neu,{[k]:frisch[k]});if(frisch.quelle[k])neu.quelle[k]=frisch.quelle[k];else delete neu.quelle[k]}}
  if(s.gegen){neu.gegen={...s.gegen,quelle:{...s.gegen.quelle}};for(const k of ['ist','breite','parkenRechts','oevTakt'] as const){const q=s.gegen.quelle[k];if(!q||!['manuell','gemessen','bestaetigt'].includes(q)){const b=frisch.gegen??frisch;Object.assign(neu.gegen,{[k]:b[k]});if(b.quelle[k])neu.gegen.quelle[k]=b.quelle[k];else delete neu.gegen.quelle[k]}}}
  for(const feld of ['dtv','speed'] as const){
   const auswahl=s.e5Auswahl?.[feld];if(!auswahl||['manuell','gemessen','bestaetigt'].includes(s.quelle[feld]??''))continue
   const b=[...Object.values(frisch.e5?.belege??{}),...(frisch.e5?.vorschlaege??[])].find(b=>b?.feld===feld&&b.quelleId===auswahl.quelleId&&Number.isFinite(Number(b.wert)))
   neu[feld]=b?Number(b.wert):NaN;neu.e5Auswahl={...neu.e5Auswahl,[feld]:b??auswahl};neu.quelle[feld]=e5BelegQuelle(b??auswahl)
   if(!b){
    neu.offeneQuellen.push(feld)
    neu.e5={belege:{},vorschlaege:[],...neu.e5,hinweise:[...(neu.e5?.hinweise??[]),e5QuellenAusfall(auswahl)]}
   }
  }
  for(const [feld,id] of Object.entries(s.feldAuswahl??{})){
    const [seite,k]=feld.includes('.')?feld.split('.'):['',feld],b=seite==='b',q=b?s.gegen?.quelle??s.quelle:s.quelle
    if(['manuell','gemessen','bestaetigt'].includes(q[k as keyof typeof q]??''))continue
    const option=frisch.feldQuellen?.[feld]?.find(o=>o.id===id)
    if(!option){
      const key=seite?seite+'.'+k:k
      neu.offeneQuellen.push(key)
      if(k==='ist') {if(b)neu.gegen={...(neu.gegen??s.gegen??s),ist:'',quelle:{...(neu.gegen?.quelle??s.quelle)}};else neu.ist=''}
      if(k==='breite') {if(b)neu.gegen={...(neu.gegen??s.gegen??s),breite:NaN,quelle:{...(neu.gegen?.quelle??s.quelle)}};else neu.breite=NaN}
      neu.e5={belege:{},vorschlaege:[],...neu.e5,hinweise:[...(neu.e5?.hinweise??[]),`Die gewählte Quelle für ${k} ist aktuell nicht verfügbar. Die davon abhängige Bewertung bleibt offen.`]}
      continue
    }
    if(b)neu.gegen={...(neu.gegen??neu),[k]:option.wert,quelle:{...(neu.gegen?.quelle??neu.quelle),[k]:option.quelle}}
    else{Object.assign(neu,{[k]:option.wert});Object.assign(neu.quelle,{[k]:option.quelle})}
  }
  return neu
 })
}
