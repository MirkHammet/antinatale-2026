import type { ComponentType } from 'react'
import PannelloPlayer from '../player/PannelloPlayer'
import PannelloScaletta from '../player/PannelloScaletta'
import PannelloTombola from '../tombola/PannelloTombola'
import PannelloQuiz from '../quiz/PannelloQuiz'
import PannelloRuota from '../ruota/PannelloRuota'
import PannelloPresenze from '../presenze/PannelloPresenze'
import PannelloIngresso from '../biglietti/PannelloIngresso'
import PannelloDita from '../dita/PannelloDita'
import PannelloAnalita from '../analita/PannelloAnalita'
import PannelloSpettacoli from '../spettacoli/PannelloSpettacoli'
import PannelloTorneo from '../torneo/PannelloTorneo'

// Registro dei pannelli di regia aggiunti dai sotto task (player, tombola, quiz, ruota). Una riga a testa.
// emoji: icona della scheda nella barra in alto (il nome resta come etichetta per l'accessibilità).
export type PannelloRegia = { id: string; nome: string; emoji: string; Componente: ComponentType }

export const PANNELLI_REGIA: PannelloRegia[] = [
  { id: 'player', nome: 'Player', emoji: '🎵', Componente: PannelloPlayer },
  { id: 'scaletta', nome: 'Scaletta', emoji: '📋', Componente: PannelloScaletta },
  { id: 'dita', nome: 'Dita', emoji: '🖕', Componente: PannelloDita },
  { id: 'tombola', nome: 'Trombola', emoji: '🎱', Componente: PannelloTombola },
  { id: 'quiz', nome: 'Squizz', emoji: '❓', Componente: PannelloQuiz },
  { id: 'ruota', nome: 'Rota del Porcoddio', emoji: '🎡', Componente: PannelloRuota },
  { id: 'torneo', nome: 'Torneo', emoji: '🥊', Componente: PannelloTorneo },
  { id: 'analita', nome: 'Analità', emoji: '🏆', Componente: PannelloAnalita },
  { id: 'spettacoli', nome: 'Spettacoli', emoji: '🎭', Componente: PannelloSpettacoli },
  { id: 'presenze', nome: 'Presenze', emoji: '👥', Componente: PannelloPresenze },
  { id: 'ingresso', nome: 'Ingresso', emoji: '🎟️', Componente: PannelloIngresso },
]
