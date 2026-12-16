import type { Profilo } from '../comune/tipi'

// Quante risposte mancano al profilo (faccia compresa): servono per il pallino rosso e il banner.
export function risposteMancanti(p: Profilo | null): number {
  if (!p) return 0
  return [
    p.foto_path,
    p.soprannome,
    p.bestemmia_preferita,
    p.anni_odio_gesu,
    p.gruppo_preferito,
    p.perche_odi_padre_pio,
  ].filter((v) => v === null || v === undefined || v === '').length
}
