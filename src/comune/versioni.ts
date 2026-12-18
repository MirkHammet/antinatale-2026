import type { Versione } from './tipi'

// Scelta della versione quando nessuno ne ha indicata una (scaletta con versione_id null, play {brano_id}).
// Regola unica per player e regia: prima la live, poi lo studio dello stesso album del brano, poi uno studio
// qualsiasi, poi la prima; mai il karaoke. Lo Squizz sceglie per conto suo e non passa di qui.
export function scegliVersione(versioni: Versione[], albumBrano: string | null | undefined): Versione | null {
  const tutte = versioni.filter((v) => (v.tipo as string) !== 'karaoke')
  if (!tutte.length) return null
  return (
    tutte.find((v) => v.tipo === 'live') ??
    tutte.find((v) => v.tipo === 'studio' && v.album_id === albumBrano) ??
    tutte.find((v) => v.tipo === 'studio') ??
    tutte[0]
  )
}

export const NUMERO_DITA = 14

/** 'dito-7' → 7; null se non è un Dito. */
export function numeroDito(branoId: string | null | undefined): number | null {
  const m = /^dito-(\d+)$/.exec(branoId ?? '')
  const n = m ? Number(m[1]) : NaN
  return n >= 1 && n <= NUMERO_DITA ? n : null
}
