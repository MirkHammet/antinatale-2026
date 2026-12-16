import type { ComponentType } from 'react'
import PannelloPlayer from '../player/PannelloPlayer'
import PannelloScaletta from '../player/PannelloScaletta'
import PannelloTombola from '../tombola/PannelloTombola'
import PannelloQuiz from '../quiz/PannelloQuiz'
import PannelloRuota from '../ruota/PannelloRuota'
import PannelloPresenze from '../presenze/PannelloPresenze'
import PannelloIngresso from '../biglietti/PannelloIngresso'

// Registro dei pannelli di regia aggiunti dai sotto task (player, tombola, quiz, ruota). Una riga a testa.
export type PannelloRegia = { id: string; nome: string; Componente: ComponentType }

export const PANNELLI_REGIA: PannelloRegia[] = [
  { id: 'player', nome: 'Player', Componente: PannelloPlayer },
  { id: 'scaletta', nome: 'Scaletta', Componente: PannelloScaletta },
  { id: 'tombola', nome: 'Trombola', Componente: PannelloTombola },
  { id: 'quiz', nome: 'Squizz', Componente: PannelloQuiz },
  { id: 'ruota', nome: 'Rota del Porcoddio', Componente: PannelloRuota },
  { id: 'presenze', nome: 'Presenze', Componente: PannelloPresenze },
  { id: 'ingresso', nome: 'Ingresso', Componente: PannelloIngresso },
]
