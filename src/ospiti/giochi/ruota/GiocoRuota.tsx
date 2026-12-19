import { useCallback, useRef, useState } from 'react'
import { supabase } from '../../../comune/supabase'
import { useSessione } from '../../../comune/sessione'
import { useRicaricaSu } from '../../../comune/usaDati'
import { descriviEsito, nuovoIdRichiesta, type Giro } from '../../../comune/ruota'
import { useRuota } from '../../../comune/usaRuota'
import Leva from './Leva'
import { useImmagineGadget } from '../../../comune/Gadget'
import './ruota.css'

// Ruota della fortuna, lato telefono: quando la regia ti abilita tiri la leva, la ruota gira sulla TV.
export default function GiocoRuota() {
  const { profilo } = useSessione()
  // l'esito sul telefono arriva appena la TV lo annuncia (useRuota tiene nascosto il giro pendente)
  const r = useRuota()
  const [mioPremio, setMioPremio] = useState<Giro | null>(null)
  const [invio, setInvio] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)
  const [partecipo, setPartecipo] = useState(false)
  // id del tiro in corso: se la rete fa le bizze si ritenta con lo stesso id e il giro resta uno solo
  const richiesta = useRef<string | null>(null)

  const caricaPartecipo = useCallback(async () => {
    if (!profilo) return
    const { data } = await supabase.from('presenze').select('partecipa').eq('profilo_id', profilo.id).maybeSingle()
    setPartecipo(!!(data as { partecipa: boolean } | null)?.partecipa)
  }, [profilo])
  useRicaricaSu(['presenze'], caricaPartecipo, [profilo?.id])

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
    else await r.ricarica()
    setInvio(false)
  }

  // Modalità libera: stesso id per i tentativi dello stesso tiro (doppio tocco, rete lenta).
  async function tiraLibera(forza: number) {
    if (invio) return
    setInvio(true)
    setErrore(null)
    richiesta.current ??= nuovoIdRichiesta()
    let errore: string | null = null
    for (let tentativo = 0; tentativo < 3; tentativo++) {
      const { error } = await supabase.rpc('ruota_gira_libera', { p_richiesta: richiesta.current, p_forza: forza })
      if (!error) {
        errore = null
        break
      }
      errore = error.message
      // errore del database (ruota occupata, premio già vinto...): inutile ritentare
      if (error.code) break
      await new Promise((ok) => setTimeout(ok, 1200))
    }
    if (errore) setErrore(errore.includes('fetch') ? 'Rete ballerina: riprova a tirare.' : errore)
    if (!errore || !errore.includes('fetch')) richiesta.current = null
    await r.ricarica()
    await caricaPremio()
    setInvio(false)
  }

  const fotoPremio = useImmagineGadget(r.ultimoGiro?.tipo === 'premio' ? r.premi.get(r.ultimoGiro.premio_id ?? 0)?.immagine : null)

  if (!r.pronto || !profilo) return <p className="vuoto marker">Carico la Rota...</p>

  const turno = r.turno
  const mio = turno?.profilo_id === profilo.id
  const inCorso = turno?.stato === 'in_corso'
  const chi = turno ? r.nomi.get(turno.profilo_id) : undefined
  const nomeChi = chi?.soprannome || chi?.nome || 'qualcuno'
  const ultimo = r.ultimoGiro
  // gira finché la TV non ha annunciato l'esito (o al massimo 20 s se la TV è spenta)
  const gira = r.animazione || !!r.pendente
  // l'esito si mostra solo a chi ha girato (gli altri lo vedono sulla TV), dopo l'annuncio della TV
  const esito = mio && ultimo && !gira ? descriviEsito(ultimo, r.premi, r.penitenze) : null
  const tirata = mio && (invio || gira)
  const posso = mio && inCorso && !gira && !invio
  const premioVisibile = mioPremio && mioPremio.id !== r.pendente?.id ? mioPremio : null
  const senzaPremio = !!turno && r.vincitori.has(turno.profilo_id)
  // modalità libera: la leva c'è per tutti i partecipanti (chi ha già vinto gira per penitenze e punti),
  // se nessuno è stato chiamato dalla regia
  const libera = !!r.libera?.libera && !inCorso
  const giaVinto = !!premioVisibile || r.vincitori.has(profilo.id)
  const levaLibera = libera && partecipo
  const giraAltro = libera && r.occupata && !!turno && !mio
  const tirataLibera = levaLibera && mio && (invio || gira)
  const possoLibera = levaLibera && !r.occupata && !invio && !gira

  return (
    <div className="ruota-ospite">
      <h2 className="sezione">Rota del Porcoddio</h2>

      {esito && ultimo && turno && (
        <div className={`scheda ruota-esito esito-${ultimo.tipo}`} key={ultimo.id}>
          <div className="titolo-bangers ruota-esito-titolo">{esito.titolo}</div>
          <div className="ruota-esito-dettaglio">{esito.dettaglio}</div>
          {ultimo.tipo === 'premio' && fotoPremio && <img className="ruota-esito-foto" src={fotoPremio} alt="" />}
        </div>
      )}

      {mio && inCorso && (
        <div className="scheda ruota-turno">
          <p className="anton ruota-tocca">TOCCA A TE!</p>
          {!gira && (
            <p className="nota">
              {senzaPremio
                ? 'Il premio l’hai già vinto: questo è un giro solo, per penitenze e punti.'
                : 'Si gira finché non esce un premio.'}
            </p>
          )}
          <Leva attiva={posso} molla={tirata} onTira={tira} />
          {tirata && <p className="marker ruota-guarda">Guarda la TV! 📺</p>}
        </div>
      )}

      {!mio && inCorso && <p className="scheda marker">Sta girando {nomeChi}. Guarda la TV!</p>}

      {levaLibera && (
        <div className="scheda ruota-turno">
          <p className="anton ruota-tocca">{possoLibera ? 'TIRA LA LEVA!' : giraAltro ? `GIRA ${nomeChi.toUpperCase()}` : 'ASPETTA...'}</p>
          <p className="nota">
            {possoLibera
              ? giaVinto
                ? 'Tutti possono girare, uno alla volta. Il premio l’hai già vinto: per te solo penitenze e punti.'
                : 'Tutti possono girare: uno alla volta, mettetevi d’accordo a voce.'
              : giraAltro ? 'Qualcuno sta girando, aspetta che la Rota si fermi.' : 'La Rota si sta fermando...'}
          </p>
          <Leva attiva={possoLibera} molla={tirataLibera} onTira={tiraLibera} />
          {tirataLibera && <p className="marker ruota-guarda">Guarda la TV! 📺</p>}
        </div>
      )}

      {libera && !levaLibera && (
        <p className="scheda nota ruota-attesa">Tutti possono girare, ma solo chi partecipa alla festa.</p>
      )}
      {!inCorso && !libera && (
        <p className="scheda nota ruota-attesa">
          {premioVisibile
            ? 'Il tuo premio l’hai già vinto. Se la regia ti richiama giri ancora, ma solo per penitenze e punti.'
            : 'Quando la regia ti chiama, qui compare la leva.'}
        </p>
      )}


      {premioVisibile && (
        <p className="ok">
          Hai vinto: {r.premi.get(premioVisibile.premio_id ?? 0)?.emoji} {r.premi.get(premioVisibile.premio_id ?? 0)?.nome ?? 'un premio'}. Ritiralo dalla regia.
        </p>
      )}
      {errore && <p className="errore">{errore}</p>}
    </div>
  )
}
