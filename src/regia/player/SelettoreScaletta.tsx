import { useSerata } from '../../comune/usaDati'
import type { ListaScaletta } from '../../comune/tipi'
import { useComando } from './usaPlayer'

const NOMI: Record<ListaScaletta, string> = { principale: 'Principale', intervallo: 'Intervallo' }
const EMOJI: Record<ListaScaletta, string> = { principale: '🎤', intervallo: '🚬' }

// Scaletta attiva: Principale / Intervallo.
// Toccando l'altra lista il brano in corso finisce e poi si passa; "Salta ora" cambia interrompendo il brano in corso.
// In entrambi i casi si riparte da dove quella scaletta era rimasta.
export default function SelettoreScaletta({ compatto = false }: { compatto?: boolean }) {
  const serata = useSerata()
  const { invia, errore } = useComando()
  const attiva = serata?.scaletta_attiva ?? 'principale'
  const altra: ListaScaletta = attiva === 'principale' ? 'intervallo' : 'principale'
  return (
    <div className={`selettore-scaletta ${compatto ? 'compatto' : ''}`}>
      {!compatto && <span className="nota">Scaletta attiva:</span>}
      {(['principale', 'intervallo'] as const).map((l) => (
        <button key={l} className={attiva === l ? 'primario' : 'secondario'} disabled={!serata}
          onClick={() => l !== attiva && invia('scaletta_attiva', { lista: l, subito: false })}
          title={l === attiva ? 'Scaletta attiva' : `Passa a ${NOMI[l]} quando finisce il brano in corso`}>
          {EMOJI[l]} {NOMI[l]}
        </button>
      ))}
      <button className="secondario" disabled={!serata} onClick={() => invia('scaletta_attiva', { lista: altra, subito: true })}
        title={`Interrompe il brano in corso e parte subito ${NOMI[altra]}`}>
        ⏭ Salta ora a {EMOJI[altra]} {NOMI[altra]}
      </button>
      {!compatto && (
        <p className="nota selettore-spiega">
          Tocca una scaletta: si passa a quella quando finisce il brano in corso. "Salta ora" interrompe il brano e cambia subito.
          Ogni scaletta riparte da dove era rimasta.
        </p>
      )}
      {errore && <p className="errore">{errore}</p>}
    </div>
  )
}
