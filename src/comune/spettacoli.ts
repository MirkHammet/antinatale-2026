import { useCallback, useState } from 'react'
import { supabase } from './supabase'
import { useRicaricaSu } from './usaDati'

// Spettacoli a tutto schermo sulla TV, pilotati dalla regia (vedi docs/ARCHITETTURA.md, "Spettacoli").
// serata.gioco_attivo dice quale spettacolo mostra la TV; public.spettacolo (riga unica, solo staff) tiene passo e dati.
export const SPETTACOLI = ['pagelle', 'dashboard', 'ultima_cena', 'torneo'] as const
export type IdSpettacolo = (typeof SPETTACOLI)[number]

export function eSpettacolo(gioco: string | null | undefined): gioco is IdSpettacolo {
  return !!gioco && (SPETTACOLI as readonly string[]).includes(gioco)
}

export type StatoSpettacolo = {
  id: number
  tipo: string | null
  passo: number
  dati: Record<string, unknown>
  aggiornato_il: string
}

export function useSpettacolo(): StatoSpettacolo | null {
  const [stato, setStato] = useState<StatoSpettacolo | null>(null)
  const carica = useCallback(() => {
    supabase.from('spettacolo').select('*').eq('id', 1).maybeSingle().then(({ data, error }) => {
      if (!error && data) setStato(data as StatoSpettacolo)
    })
  }, [])
  useRicaricaSu(['spettacolo'], carica)
  return stato
}

// Avvia uno spettacolo: prima lo stato (passo/dati), poi la TV ci passa sopra.
export async function avviaSpettacolo(tipo: IdSpettacolo, dati: Record<string, unknown> = {}, passo = 0): Promise<string | null> {
  const s = await supabase.from('spettacolo').update({ tipo, passo, dati }).eq('id', 1)
  if (s.error) return s.error.message
  const t = await supabase.from('serata').update({ gioco_attivo: tipo }).eq('id', 1)
  return t.error?.message ?? null
}

export async function aggiornaSpettacolo(campi: { passo?: number; dati?: Record<string, unknown> }): Promise<string | null> {
  const { error } = await supabase.from('spettacolo').update(campi).eq('id', 1)
  return error?.message ?? null
}

// "Chiudi": la TV torna alla serata (brano, classifiche). Toglie solo uno spettacolo, mai un gioco.
export async function chiudiSpettacolo(): Promise<string | null> {
  const { error } = await supabase.from('serata').update({ gioco_attivo: null }).eq('id', 1).in('gioco_attivo', [...SPETTACOLI])
  return error?.message ?? null
}

// ---------------------------------------------------------------- pagelle
export type Pagella = {
  profilo_id: string
  numero: number | null
  nome: string
  soprannome: string | null
  foto_path: string | null
  voto: string
  voto_numero: number | null
  commento: string
}

// Pagelle in ordine di numero di biglietto (chi non ha biglietto in fondo).
export async function caricaPagelle(): Promise<Pagella[]> {
  const [pg, pr, bg] = await Promise.all([
    supabase.from('profili_pagelle').select('profilo_id, voto, voto_numero, commento'),
    supabase.from('profili').select('id, nome, soprannome, foto_path'),
    supabase.from('biglietti').select('profilo_id, numero'),
  ])
  const profili = new Map(((pr.data ?? []) as { id: string; nome: string; soprannome: string | null; foto_path: string | null }[]).map((p) => [p.id, p]))
  const numeri = new Map(((bg.data ?? []) as { profilo_id: string; numero: number }[]).map((b) => [b.profilo_id, b.numero]))
  return ((pg.data ?? []) as { profilo_id: string; voto: string; voto_numero: number | null; commento: string }[])
    .filter((p) => profili.has(p.profilo_id))
    .map((p) => {
      const pf = profili.get(p.profilo_id)!
      return { ...p, numero: numeri.get(p.profilo_id) ?? null, nome: pf.nome, soprannome: pf.soprannome, foto_path: pf.foto_path }
    })
    .sort((a, b) => (a.numero ?? 999) - (b.numero ?? 999) || a.nome.localeCompare(b.nome))
}

// ---------------------------------------------------------------- dashboard
export type Conteggio = { nome: string; n: number }
export type DatiDashboard = {
  partecipanti: number
  iscritti: number
  disertori: number
  con_foto: number
  profili_completi: number
  artisti: Conteggio[]
  anni: { nome: string; anni: number }[]
  anni_media: number | null
  anni_mediana: number | null
  anni_media_umani: number | null
  anni_max: number | null
  anni_min: number | null
  bersagli: Conteggio[] | null
  bestemmie_lunghezza_media: number | null
  bestemmia_piu_lunga: string | null
  mannaggia: number
  padre_pio: Conteggio[] | null
  arrivi: { inizio: number; prima_cena: number; dopo_cena: number }
  bevande: { sbibbo: number; yuno_bianco: number; yuno_rosso: number; onnivori: number }
  voto_palese: number
  voto_segreto: number
  voto_aperto: boolean
  voti: number
  votanti: number
  ori: number
  top_brani: { titolo: string; punti: number }[] | null
}

// Slide della dashboard, nell'ordine di proiezione. La chiave serve per i testi in spettacolo_testi
// ("dashboard.<chiave>": titolo e insight scritti da Claude, modificabili dalla regia).
export const SLIDE_DASHBOARD = [
  { chiave: 'copertina', nome: 'Copertina' },
  { chiave: 'kpi', nome: 'KPI' },
  { chiave: 'artisti', nome: 'Artista preferito' },
  { chiave: 'anni', nome: 'Anni di odio per Gesù' },
  { chiave: 'bestemmie', nome: 'Bestemmie' },
  { chiave: 'padre_pio', nome: 'Padre Pio' },
  { chiave: 'logistica', nome: 'Arrivi e consumi' },
  { chiave: 'voto', nome: 'Voto' },
  { chiave: 'raccomandazioni', nome: 'Raccomandazioni' },
] as const

export type TestoSpettacolo = { chiave: string; titolo: string | null; testo: string }

export async function caricaTesti(prefisso: string): Promise<Map<string, TestoSpettacolo>> {
  const { data } = await supabase.from('spettacolo_testi').select('chiave, titolo, testo').like('chiave', `${prefisso}%`)
  return new Map(((data ?? []) as TestoSpettacolo[]).map((t) => [t.chiave, t]))
}

// ---------------------------------------------------------------- Ultima Cena
export const FOTO_ULTIMA_CENA = 'ultima-cena/ultima-cena-2026.jpg'
export type FaseFoto = 'posa' | 'scatto'
