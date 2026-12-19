import { useEffect, useState } from 'react'
import { urlGrafica } from './grafica'
import { PIATTI, type Piatto } from './ruota'
import './gadget.css'

// Gadget della pila condivisa (statuina stampata in 3D) vinto in un gioco: Trombola, Squizz, Torneo.
// Le anteprime stanno nel bucket privato "grafica" (gadget/<slug>.webp), mai nel repository.
export type GadgetVinto = {
  id: number
  annullato_il: string | null
  ruota_premi: { nome: string; etichetta: string | null; piatto: Piatto | null; immagine: string | null; emoji: string } | null
}

// Da usare negli embed di PostgREST: `gadget:gadget_id (${CAMPI_GADGET})`.
export const CAMPI_GADGET = 'id, annullato_il, ruota_premi (nome, etichetta, piatto, immagine, emoji)'

// Gadget ancora valido (non annullato dalla regia).
export function gadgetValido(g: GadgetVinto | null | undefined): GadgetVinto | null {
  return g && !g.annullato_il && g.ruota_premi ? g : null
}

export function nomeGadget(g: GadgetVinto | null | undefined): string {
  return g?.ruota_premi?.nome ?? 'un gadget'
}

export function nomePiatto(p: Piatto | null | undefined): string | null {
  return PIATTI.find((x) => x.id === p)?.nome ?? null
}

export function useImmagineGadget(percorso: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!percorso) return
    let vivo = true
    urlGrafica(percorso).then((u) => { if (vivo) setUrl(u) })
    return () => { vivo = false }
  }, [percorso])
  return percorso ? url : null
}

// Scheda del gadget: foto, nome e piatto. `grande` per la TV e gli annunci a tutto schermo.
export function SchedaGadget({ gadget, grande, titolo }: { gadget: GadgetVinto; grande?: boolean; titolo?: string }) {
  const p = gadget.ruota_premi
  const url = useImmagineGadget(p?.immagine)
  return (
    <div className={`scheda-gadget ${grande ? 'grande' : ''} piatto-${p?.piatto ?? 'nessuno'}`}>
      {url ? <img src={url} alt="" /> : <span className="segnaposto" aria-hidden="true">{p?.emoji ?? '🎁'}</span>}
      <div className="testi">
        {titolo && <small className="titolo">{titolo}</small>}
        <strong>{p?.nome ?? 'Gadget'}</strong>
        {p?.piatto && <small>{nomePiatto(p.piatto)}</small>}
      </div>
    </div>
  )
}
