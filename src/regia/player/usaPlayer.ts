import { useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { CANALE_PLAYER, EVENTO_STATO, inviaComando, type Comando, type StatoPlayer } from '../../comune/player'

// Stato istantaneo del player sul Mac, ricevuto in broadcast ogni secondo. null = player spento o irraggiungibile.
let ultimo: StatoPlayer | null = null
const ascoltatori = new Set<(s: StatoPlayer | null) => void>()
let canale: ReturnType<typeof supabase.channel> | null = null
let controllo: number | null = null

function avviaAscolto() {
  if (canale) return
  canale = supabase
    .channel(CANALE_PLAYER)
    .on('broadcast', { event: EVENTO_STATO }, ({ payload }) => {
      ultimo = { ...(payload as StatoPlayer), inviato_il: Date.now() }
      ascoltatori.forEach((f) => f(ultimo))
    })
    .subscribe()
  controllo = window.setInterval(() => {
    if (ultimo && Date.now() - ultimo.inviato_il > 5000) {
      ultimo = null
      ascoltatori.forEach((f) => f(null))
    }
  }, 1000)
}

export function useStatoPlayer(): StatoPlayer | null {
  const [stato, setStato] = useState<StatoPlayer | null>(ultimo)
  useEffect(() => {
    avviaAscolto()
    ascoltatori.add(setStato)
    return () => {
      ascoltatori.delete(setStato)
      if (!ascoltatori.size && canale) {
        supabase.removeChannel(canale)
        canale = null
        if (controllo) clearInterval(controllo)
      }
    }
  }, [])
  return stato
}

// Invio di un comando con un piccolo stato di errore per il pulsante.
export function useComando() {
  const [errore, setErrore] = useState<string | null>(null)
  async function invia<C extends Comando>(comando: C['comando'], argomenti?: C['argomenti']) {
    const e = await inviaComando(comando, argomenti)
    setErrore(e)
    if (e) window.setTimeout(() => setErrore(null), 5000)
  }
  return { invia, errore }
}
