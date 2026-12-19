// Tipi e costanti della ruota della fortuna, condivisi da ospiti, regia e TV.
export type Spicchio = {
  id: number
  ordine: number
  tipo: 'premio' | 'penitenza' | 'punti'
  etichetta: string
  punti: number | null
  colore: string
  attivo: boolean
  piatto: Piatto | null
  esaurito?: boolean // spicchio premio con la serie finita: si disegna e vale come penitenza
  premioId?: number | null // statuina in palio su questo spicchio
}

export type Piatto = 'bianco' | 'marrone' | 'rosa' | 'blu'
// Nell'app i piatti di stampa si chiamano "serie" (mai "piatti": è una cosa tecnica). Nel DB resta la colonna piatto.
export const PIATTI: { id: Piatto; nome: string; serie: string; emoji: string }[] = [
  { id: 'marrone', nome: 'Serie Merda', serie: 'Merda', emoji: '💩' },
  { id: 'bianco', nome: 'Serie Sperma', serie: 'Sperma', emoji: '🥛' },
  { id: 'blu', nome: 'Serie Gonorrea', serie: 'Gonorrea', emoji: '🧿' },
  { id: 'rosa', nome: 'Serie Majin cappella', serie: 'Majin cappella', emoji: '🩷' },
]

// Stato della modalità libera (riga unica ruota_stato).
export type StatoLibera = {
  libera: boolean
  giro_id: number | null
  girato_il: string | null
  finito_il: string | null
  in_palio: Record<string, number>
}

// Gadget della pila condivisa vinto in un altro gioco (Trombola, Torneo, Squizz, regia).
export type GadgetAssegnato = {
  id: number
  gioco: string
  riferimento: string | null
  profilo_id: string | null
  premio_id: number
  creato_il: string
  annullato_il: string | null
}

export type Turno = {
  id: number
  profilo_id: string
  stato: 'in_corso' | 'concluso' | 'annullato'
  creato_il: string
  concluso_il: string | null
  libero: boolean
}

export type Giro = {
  id: number
  turno_id: number
  profilo_id: string
  numero: number
  spicchio_id: number
  tipo: 'premio' | 'penitenza' | 'punti'
  premio_id: number | null
  penitenza_id: number | null
  punti: number | null
  probabilita_premio: number
  forza: number
  creato_il: string
  premio_annullato_il: string | null
  extra: string | null
}

export type PremioStato = {
  id: number
  nome: string
  descrizione: string | null
  emoji: string
  quantita: number
  attivo: boolean
  assegnati: number
  rimasti: number
  piatto: Piatto | null
  etichetta: string | null
  assegnati_ruota: number
  assegnati_altri: number
  immagine: string | null
}

export type Penitenza = { id: number; testo: string; attiva: boolean }

// Quanto dura l'animazione sulla TV: il telefono svela l'esito solo dopo. Il database rifiuta un nuovo giro
// prima di 9 secondi dal precedente.
export const DURATA_GIRO_MS = 7500

// Nella modalità libera la ruota resta occupata almeno 9 s dopo un giro e al massimo 20 s se la TV non conferma.
export const LIBERA_MIN_MS = 9000
export const LIBERA_MAX_MS = 20000

// Spicchi come vanno disegnati adesso: uno spicchio premio con la serie esaurita diventa penitenza;
// gli altri spicchi premio portano la statuina in palio (ruota_stato.in_palio).
export function spicchiEffettivi(spicchi: Spicchio[], premi: Map<number, PremioStato>, inPalio: Record<string, number> = {}): Spicchio[] {
  const attivi = [...premi.values()].filter((p) => p.attivo)
  return spicchi.map((s) => {
    if (s.tipo !== 'premio') return s
    const disponibile = attivi.some((p) => p.rimasti > 0 && (!s.piatto || p.piatto === s.piatto))
    if (!disponibile) return { ...s, esaurito: true, etichetta: 'PENITENZA', colore: '#e0201b' }
    const id = inPalio[String(s.id)]
    const p = id ? premi.get(id) : undefined
    return { ...s, premioId: p && p.attivo && p.rimasti > 0 ? p.id : null }
  })
}

// Pezzi rimasti per serie (tutta la pila: Rota e altri giochi).
export function rimastiPerPiatto(premi: Map<number, PremioStato>): Record<string, number> {
  const r: Record<string, number> = {}
  for (const p of premi.values()) if (p.attivo) r[p.piatto ?? 'altro'] = (r[p.piatto ?? 'altro'] ?? 0) + p.rimasti
  return r
}

export function nuovoIdRichiesta(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}


// Testo dell'esito di un giro, uguale su TV, telefono e regia.
export function descriviEsito(
  g: Giro,
  premi: Map<number, PremioStato>,
  penitenze: Map<number, Penitenza>,
): { titolo: string; dettaglio: string } {
  if (g.tipo === 'premio') {
    const p = g.premio_id ? premi.get(g.premio_id) : undefined
    if (g.premio_annullato_il) return { titolo: 'PREMIO ANNULLATO', dettaglio: `${p?.nome ?? 'Il premio'} è tornato in palio.` }
    const piatto = PIATTI.find((x) => x.id === p?.piatto)
    return { titolo: `${p?.emoji ?? '🎁'} HAI VINTO!`, dettaglio: (p?.nome ?? 'Un premio') + (piatto ? ` (${piatto.nome})` : '') }
  }
  if (g.tipo === 'punti') {
    const n = g.punti ?? 0
    return { titolo: n >= 0 ? `+${n} PUNTI` : `${n} PUNTI`, dettaglio: n >= 0 ? 'Culo sfacciato.' : 'Dio ti ha visto.' }
  }
  const pen = g.penitenza_id ? penitenze.get(g.penitenza_id) : undefined
  const testo = pen?.testo ?? 'La decide il gruppo.'
  return { titolo: '😈 PENITENZA', dettaglio: g.extra ? `${testo}\n${g.extra}` : testo }
}

