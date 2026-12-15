import type { ComponentType } from 'react'
import SchermoTombola from '../tombola/SchermoTombola'
import SchermoQuiz from '../quiz/SchermoQuiz'
import SchermoRuota from '../ruota/SchermoRuota'

// Schermate TV dei giochi: la TV mostra quella di serata.gioco_attivo quando è impostato. Una riga a testa.
export const SCHERMI_TV: Partial<Record<'tombola' | 'quiz' | 'ruota', ComponentType>> = {
  tombola: SchermoTombola,
  quiz: SchermoQuiz,
  ruota: SchermoRuota,
}
