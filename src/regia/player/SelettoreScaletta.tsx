import { useSerata } from '../../comune/usaDati'
import type { ListaScaletta } from '../../comune/tipi'
import { useComando } from './usaPlayer'

const NOMI: Record<ListaScaletta, string> = { principale: 'Principale', intervallo: 'Intervallo' }

// "Scaletta attiva: Principale / Intervallo". Toccando l'altra lista il brano in corso finisce e poi si passa;
// "Subito" salta il brano in corso. Si riparte da dove quella scaletta era rimasta.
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
          title={l === attiva ? 'Scaletta attiva' : 'Passa a fine brano'}>
          {compatto ? (l === 'principale' ? '🎤' : '🚬') : ''} {NOMI[l]}
        </button>
      ))}
      <button className="secondario" disabled={!serata} onClick={() => invia('scaletta_attiva', { lista: altra, subito: true })}
        title={`Passa subito a ${NOMI[altra]}`}>⏭ {compatto ? 'Subito' : `Subito a ${NOMI[altra]}`}</button>
      {errore && <p className="errore">{errore}</p>}
    </div>
  )
}
