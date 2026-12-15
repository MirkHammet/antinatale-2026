import type { ComponentType } from 'react'
import SchermoRuota from '../ruota/SchermoRuota'

// Schermate TV dei giochi: la TV mostra quella di serata.gioco_attivo quando è impostato. Una riga a testa.
export const SCHERMI_TV: Partial<Record<'tombola' | 'quiz' | 'ruota', ComponentType>> = {
  // tombola: SchermoTombola,
  ruota: SchermoRuota,
}
