import type { ComponentType } from 'react'
import SchermoTombola from '../tombola/SchermoTombola'
import SchermoQuiz from '../quiz/SchermoQuiz'
import SchermoRuota from '../ruota/SchermoRuota'
import SchermoPagelle from '../spettacoli/SchermoPagelle'
import SchermoDashboard from '../spettacoli/SchermoDashboard'
import SchermoUltimaCena from '../spettacoli/SchermoUltimaCena'
import SchermoTorneo from '../torneo/SchermoTorneo'

// Schermate TV dei giochi e degli spettacoli: la TV mostra quella di serata.gioco_attivo quando è impostato.
// Una riga a testa. Gli spettacoli (pagelle, dashboard, ultima_cena, torneo) leggono lo stato da public.spettacolo.
export const SCHERMI_TV: Record<string, ComponentType | undefined> = {
  tombola: SchermoTombola,
  quiz: SchermoQuiz,
  ruota: SchermoRuota,
  pagelle: SchermoPagelle,
  dashboard: SchermoDashboard,
  ultima_cena: SchermoUltimaCena,
  torneo: SchermoTorneo,
}
