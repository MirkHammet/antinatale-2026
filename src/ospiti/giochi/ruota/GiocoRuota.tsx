import { useCallback, useState } from 'react'
import { supabase } from '../../../comune/supabase'
import { useSessione } from '../../../comune/sessione'
import { useRicaricaSu } from '../../../comune/usaDati'
import { descriviEsito, probabilitaGiro, type Giro } from '../../../comune/ruota'
import { useRuota } from '../../../comune/usaRuota'
import Leva from './Leva'
import './ruota.css'

// Ruota della fortuna, lato telefono: quando la regia ti abilita tiri la leva, la ruota gira sulla TV.
export default function GiocoRuota() {
  const { profilo } = useSessione()
  const r = useRuota()
  const [mioPremio, setMioPremio] = useState<Giro | null>(null)
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)

  const caricaPremio = useCallback(async () => {
    if (!profilo) return
    const { data } = await supabase.from('ruota_giri').select('*').eq('profilo_id', profilo.id).eq('tipo', 'premio').is('premio_annullato_il', null).maybeSingle()
    setMioPremio((data as Giro | null) ?? null)
  }, [profilo])
  useRicaricaSu(['ruota_giri'], caricaPremio, [profilo?.id])

  async function tira(forza: number) {
    setInvio(true)
    setErrore(null)
    const { error } = await supabase.rpc('ruota_gira', { p_forza: forza })
    if (error) setErrore(error.message)
    else r.ricarica()
    setInvio(false)
  }

  if (!r.pronto || !profilo) return <p className="vuoto marker">Carico la ruota...</p>

  const turno = r.turno
  const mio = turno?.profilo_id === profilo.id
  const inCorso = turno?.stato === 'in_corso'
  const chi = turno ? r.nomi.get(turno.profilo_id) : undefined
  const nomeChi = chi?.soprannome || chi?.nome || 'qualcuno'
  const ultimo = r.ultimoGiro
  const esito = ultimo && !r.animazione ? descriviEsito(ultimo, r.premi, r.penitenze) : null
  const prossimo = r.giriTurno.length + 1
  const posso = mio && inCorso && !r.animazione && !invio
  const senzaPremio = !!turno && r.vincitori.has(turno.profilo_id)

  return (
    <div className="ruota-ospite">
      <h2 className="sezione">Ruota della fortuna</h2>

      {esito && ultimo && turno && (
        <div className={`scheda ruota-esito esito-${ultimo.tipo}`} key={ultimo.id}>
          <div className="nota">{mio ? 'A te' : `A ${nomeChi}`}, giro {ultimo.numero}</div>
          <div className="titolo-bangers ruota-esito-titolo">{esito.titolo}</div>
          <div className="ruota-esito-dettaglio">{esito.dettaglio}</div>
        </div>
      )}

      {mio && inCorso && (
        <div className="scheda ruota-turno">
          <p className="anton ruota-tocca">TOCCA A TE!</p>
          {!r.animazione && (
            <p className="nota">
              {senzaPremio
                ? 'Il premio l’hai già vinto: questo è un giro solo, per penitenze e punti.'
                : `Giro ${prossimo}: premio al ${Math.round(probabilitaGiro(prossimo) * 100)}%.` +
                  (prossimo >= 4 ? ' Stavolta vinci per forza.' : ' Si gira finché non esce un premio.')}
            </p>
          )}
          <Leva attiva={posso} onTira={tira} />
          {(r.animazione || invio) && <p className="marker ruota-guarda">Guarda la TV! 📺</p>}
        </div>
      )}

      {!mio && inCorso && <p className="scheda marker">Sta girando {nomeChi}. Guarda la TV!</p>}
      {!inCorso && (
        <p className="scheda nota ruota-attesa">
          {mioPremio
            ? 'Il tuo premio l’hai già vinto. Se la regia ti richiama giri ancora, ma solo per penitenze e punti.'
            : 'Quando la regia ti chiama, qui compare la leva. Tienila d’occhio.'}
        </p>
      )}


      {mioPremio && (
        <p className="ok">
          Hai vinto: {r.premi.get(mioPremio.premio_id ?? 0)?.emoji} {r.premi.get(mioPremio.premio_id ?? 0)?.nome ?? 'un premio'}. Ritiralo dalla regia.
        </p>
      )}
      {errore && <p className="errore">{errore}</p>}
    </div>
  )
}
