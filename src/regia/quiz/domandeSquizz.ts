// Legge il file contenuti/squizz-quiz.md (incollato nel pannello) e lo trasforma nelle righe di quiz_domande.
// Formato: "### A. Nome filone", poi per ogni domanda "**12. ★★ Testo?**" e quattro righe
// "- ✅ giusta", "- 🎯 plausibile", "- 🙈 da ignoranti", "- 🤡 goliardica".
export type DomandaSquizz = {
  numero: number
  filone: string
  difficolta: number
  domanda: string
  giusta: string
  plausibile: string
  ignorante: string
  goliardica: string
}

const SIMBOLI: Record<string, 'giusta' | 'plausibile' | 'ignorante' | 'goliardica'> = {
  '✅': 'giusta', '🎯': 'plausibile', '🙈': 'ignorante', '🤡': 'goliardica',
}

export function leggiDomande(testo: string): { domande: DomandaSquizz[]; problemi: string[] } {
  const domande: DomandaSquizz[] = []
  const problemi: string[] = []
  let filone = '?'
  let corrente: Partial<DomandaSquizz> | null = null

  const chiudi = () => {
    if (!corrente) return
    const mancano = (['giusta', 'plausibile', 'ignorante', 'goliardica'] as const).filter((k) => !corrente![k])
    if (mancano.length) problemi.push(`Domanda ${corrente.numero}: manca ${mancano.join(', ')}`)
    else domande.push(corrente as DomandaSquizz)
    corrente = null
  }

  for (const grezza of testo.split(/\r?\n/)) {
    const riga = grezza.trim()
    const f = riga.match(/^#{2,4}\s*([A-Z])\.\s/)
    if (f) {
      chiudi()
      filone = f[1]
      continue
    }
    const d = riga.match(/^\*\*(\d+)\.\s*(★{1,3})?\s*(.+?)\*\*$/)
    if (d) {
      chiudi()
      corrente = { numero: Number(d[1]), filone, difficolta: d[2]?.length ?? 1, domanda: d[3].trim() }
      continue
    }
    const o = riga.match(/^-\s*(✅|🎯|🙈|🤡)\s*(.+)$/u)
    if (o && corrente) corrente[SIMBOLI[o[1]]] = o[2].trim()
  }
  chiudi()

  const visti = new Set<number>()
  for (const d of domande) {
    if (visti.has(d.numero)) problemi.push(`Numero ${d.numero} ripetuto`)
    visti.add(d.numero)
  }
  return { domande, problemi }
}

export const FILONI: Record<string, string> = {
  A: 'Personaggi e mitologia',
  B: 'San Culamo',
  C: 'Numeri e dettagli',
  D: 'Versioni e storia',
  E: 'Film Ceppaflex',
  F: 'Intervista a Dylan',
  G: 'Completa la frase',
  H: 'Vero o falso',
}
