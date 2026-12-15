import type { ComponentType } from 'react'
import Tombola from './tombola/Tombola'
import Quiz from './quiz/Quiz'
import GiocoRuota from './ruota/GiocoRuota'

// Registro dei giochi lato ospite. Ogni sotto task aggiunge UNA riga con il suo gioco
// (cartella src/ospiti/giochi/<gioco>/), così i rami non si pestano i piedi.
export type GiocoOspite = { id: 'tombola' | 'quiz' | 'ruota'; nome: string; Componente: ComponentType }

export const GIOCHI_OSPITE: GiocoOspite[] = [
  { id: 'tombola', nome: 'Tombola', Componente: Tombola },
  { id: 'quiz', nome: 'Quiz', Componente: Quiz },
  { id: 'ruota', nome: 'Ruota', Componente: GiocoRuota },
]
