export type Profilo = {
  id: string
  nome: string
  slug: string
  soprannome: string | null
  ruolo: 'ospite' | 'staff'
  bestemmia_preferita: string | null
  anni_odio_gesu: number | null
  // nell'app si chiama "Artista preferito"
  gruppo_preferito: 'Prophilax' | 'San Culamo' | 'Burzum' | 'Orietta Berti' | 'Sirvano al pianobar' | null
  perche_odi_padre_pio: string | null
  foto_path: string | null
  voto_palese: boolean
}

export type Brano = {
  id: string
  titolo: string
  gruppo: string
  gruppi: string[]
  album_id: string | null
  anno: number | null
  traccia: number | null
  tipo: 'canzone' | 'intro' | 'intermezzo'
  votabile: boolean
  testo_id: string | null
}

export type Album = { id: string; titolo: string; gruppo: string; anno: number | null }

export type Versione = {
  id: number
  brano_id: string
  percorso: string
  album_id: string | null
  durata_s: number | null
  tipo: 'studio' | 'live' | 'intro' | 'intermezzo'
  testo_id: string | null
  parti: { percorso: string; traccia: number; durata_s: number }[] | null
}

export type Serata = {
  id: number
  voto_aperto: boolean
  voto_chiude_il: string
  fase: string
  media_tipo: 'brano' | 'proiezione' | null
  brano_id: string | null
  versione_id: number | null
  proiezione_id: string | null
  in_riproduzione: boolean
  gioco_attivo: string | null
  scaletta_id: number | null
  /** Scaletta da cui il player prende il prossimo brano. */
  scaletta_attiva: ListaScaletta
  iniziato_il: string | null
  aggiornato_il: string
}

export type ListaScaletta = 'principale' | 'intervallo'

export type VoceScaletta = {
  id: number
  posizione: number
  /** null solo per gli intervalli Dita (tipo 'dita'): il Dito lo sceglie il player al momento. */
  brano_id: string | null
  versione_id: number | null
  suonato_il: string | null
  tipo: 'brano' | 'dita'
  lista: ListaScaletta
}

/** Riga unica dita_stato: prossimo Dito (15 = finite), recap, Dita in corso, domanda di recap in attesa. */
export type DitaStato = {
  id: number
  prossimo: number
  /** chiedi = pop-up Sì/No di 10 s in regia; sempre = recap senza chiedere; mai = solo il nuovo Dito. */
  recap: 'chiedi' | 'sempre' | 'mai'
  fino_a: number | null
  domanda_scaletta_id: number | null
  domanda_scade_il: string | null
  aggiornato_il: string
}

export type Proiezione = {
  id: string
  titolo: string
  percorso: string
  durata_s: number | null
  disponibile: boolean
}

export const PESI = { preservativo: 1, argento: 3, oro: 5 } as const
export type Peso = 1 | 3 | 5
