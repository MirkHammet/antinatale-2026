import { useCallback, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu } from '../../comune/usaDati'
import type { DitaStato } from '../../comune/tipi'

// Riga unica dita_stato in Realtime.
export function useDitaStato(): DitaStato | null {
  const [stato, setStato] = useState<DitaStato | null>(null)
  const carica = useCallback(async () => {
    const { data } = await supabase.from('dita_stato').select('*').eq('id', 1).single()
    setStato((data as DitaStato) ?? null)
  }, [])
  useRicaricaSu(['dita_stato'], carica)
  return stato
}
