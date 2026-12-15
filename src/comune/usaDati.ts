import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Serata } from './tipi'

// Stato della serata in diretta (riga unica), aggiornato in Realtime.
export function useSerata(): Serata | null {
  const [serata, setSerata] = useState<Serata | null>(null)
  useEffect(() => {
    let vivo = true
    supabase.from('serata').select('*').eq('id', 1).single().then(({ data }) => vivo && setSerata(data as Serata))
    const canale = supabase
      .channel(`serata-${Math.random().toString(36).slice(2)}`) // nome unico: più componenti usano useSerata insieme
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'serata' }, (p) => setSerata(p.new as Serata))
      .subscribe()
    return () => {
      vivo = false
      supabase.removeChannel(canale)
    }
  }, [])
  return serata
}

// Ricarica una query quando cambia una tabella (Realtime): semplice e robusto per 15 persone.
export function useRicaricaSu(tabelle: string[], carica: () => void, deps: unknown[] = []) {
  useEffect(() => {
    carica()
    const canale = supabase.channel(`ricarica-${tabelle.join('-')}-${Math.random().toString(36).slice(2)}`)
    for (const t of tabelle) {
      canale.on('postgres_changes', { event: '*', schema: 'public', table: t }, () => carica())
    }
    canale.subscribe()
    const visibile = () => document.visibilityState === 'visible' && carica()
    document.addEventListener('visibilitychange', visibile)
    return () => {
      supabase.removeChannel(canale)
      document.removeEventListener('visibilitychange', visibile)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}
