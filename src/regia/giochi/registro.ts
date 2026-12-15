import type { ComponentType } from 'react'
import PannelloTombola from '../tombola/PannelloTombola'

// Registro dei pannelli di regia aggiunti dai sotto task (player, tombola, quiz, ruota). Una riga a testa.
export type PannelloRegia = { id: string; nome: string; Componente: ComponentType }

export const PANNELLI_REGIA: PannelloRegia[] = [
  { id: 'tombola', nome: 'Tombola', Componente: PannelloTombola },
]
