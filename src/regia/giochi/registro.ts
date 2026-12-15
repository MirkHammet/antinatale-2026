import type { ComponentType } from 'react'
import PannelloPlayer from '../player/PannelloPlayer'
import PannelloScaletta from '../player/PannelloScaletta'
import PannelloQuiz from '../quiz/PannelloQuiz'
import PannelloRuota from '../ruota/PannelloRuota'

// Registro dei pannelli di regia aggiunti dai sotto task (player, tombola, quiz, ruota). Una riga a testa.
export type PannelloRegia = { id: string; nome: string; Componente: ComponentType }

export const PANNELLI_REGIA: PannelloRegia[] = [
  { id: 'player', nome: 'Player', Componente: PannelloPlayer },
  { id: 'scaletta', nome: 'Scaletta', Componente: PannelloScaletta },
  { id: 'quiz', nome: 'Quiz', Componente: PannelloQuiz },
  { id: 'ruota', nome: 'Ruota della fortuna', Componente: PannelloRuota },
]
