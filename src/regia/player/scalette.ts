// Logica pura delle scalette (niente database): la usa "Crea dalla classifica" nel pannello Scaletta.

export type VoceNuova = { tipo: 'brano'; brano_id: string } | { tipo: 'dita' }

/**
 * Intervalli Dita distribuiti in modo uniforme: uno dopo ogni `ogni` brani, al massimo `quante`
 * (D3 di Mirko: ogni 3 brani, quindi i 14 Dito cadono nei primi 42-45 brani).
 */
export function intercalaDita(brani: string[], ogni: number, quante: number): VoceNuova[] {
  const voci: VoceNuova[] = []
  let messe = 0
  brani.forEach((id, i) => {
    voci.push({ tipo: 'brano', brano_id: id })
    if (ogni > 0 && messe < quante && (i + 1) % ogni === 0) {
      voci.push({ tipo: 'dita' })
      messe++
    }
  })
  return voci
}

/** Mescola una copia (Fisher-Yates). */
export function mescola<T>(lista: T[], caso: () => number = Math.random): T[] {
  const a = [...lista]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(caso() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Scaletta secondaria (intervallo): tutte le canzoni che non sono nella principale; prima quelle votate
 * in ordine di classifica, poi le altre mescolate.
 */
export function creaIntervallo(classifica: string[], principale: Set<string>, canzoni: string[], caso: () => number = Math.random): string[] {
  const votate = classifica.filter((id) => !principale.has(id))
  const giaMesse = new Set([...principale, ...votate])
  const altre = mescola(canzoni.filter((id) => !giaMesse.has(id)), caso)
  return [...new Set([...votate, ...altre])]
}
