import type { ComponentType } from 'react'
import Tombola from './tombola/Tombola'
import Quiz from './quiz/Quiz'
import GiocoRuota from './ruota/GiocoRuota'
import TorneoOspite from './torneo/TorneoOspite'

// Registro dei giochi lato ospite. Ogni sotto task aggiunge UNA riga con il suo gioco
// (cartella src/ospiti/giochi/<gioco>/), così i rami non si pestano i piedi.
export type GiocoOspite = { id: 'tombola' | 'quiz' | 'ruota' | 'torneo'; nome: string; Componente: ComponentType }

export const GIOCHI_OSPITE: GiocoOspite[] = [
  { id: 'tombola', nome: 'Trombola', Componente: Tombola },
  { id: 'quiz', nome: 'Squizz', Componente: Quiz },
  { id: 'ruota', nome: 'Rota del Porcoddio', Componente: GiocoRuota },
  { id: 'torneo', nome: 'Torneo', Componente: TorneoOspite },
]
