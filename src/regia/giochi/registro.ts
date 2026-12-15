import type { ComponentType } from 'react'
import PannelloQuiz from '../quiz/PannelloQuiz'

// Registro dei pannelli di regia aggiunti dai sotto task (player, tombola, quiz, ruota). Una riga a testa.
export type PannelloRegia = { id: string; nome: string; Componente: ComponentType }

export const PANNELLI_REGIA: PannelloRegia[] = [
  { id: 'quiz', nome: 'Quiz', Componente: PannelloQuiz },
  // { id: 'tombola', nome: 'Tombola', Componente: PannelloTombola },
]
