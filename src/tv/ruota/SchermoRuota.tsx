import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { urlFacce } from '../../comune/grafica'
import { PIATTI, descriviEsito, rimastiPerPiatto } from '../../comune/ruota'
import { useRuota } from '../../comune/usaRuota'
import Ruota from './Ruota'
import './ruota.css'

// Schermata TV della ruota (serata.gioco_attivo = 'ruota').
export default function SchermoRuota() {
  const r = useRuota()
  const [foto, setFoto] = useState<string | null>(null)
  const chi = r.turno ? r.nomi.get(r.turno.profilo_id) : undefined
  const inCorso = r.turno?.stato === 'in_corso'
  const ultimo = r.ultimoGiro
  const esito = ultimo ? descriviEsito(ultimo, r.premi, r.penitenze) : null
  const rimasti = [...r.premi.values()].filter((p) => p.attivo).reduce((s, p) => s + p.rimasti, 0)
  const perPiatto = rimastiPerPiatto(r.premi)

  // Modalità libera: a ruota ferma la TV conferma la fine del giro, così la leva torna a tutti.
  // Vale anche dopo un ricaricamento della TV (giro rimasto aperto nel database).
  const confermato = useRef<number | null>(null)
  const giroAperto = r.libera?.giro_id && !r.libera.finito_il ? r.libera.giro_id : null
  useEffect(() => {
    if (!giroAperto || r.animazione || confermato.current === giroAperto) return
    confermato.current = giroAperto
    void supabase.rpc('ruota_giro_finito', { p_giro: giroAperto }).then(({ error }) => {
      if (error) confermato.current = null
    })
  }, [giroAperto, r.animazione])

  useEffect(() => {
    setFoto(null)
    if (chi?.foto_path) urlFacce([chi.foto_path]).then((m) => setFoto(m[chi.foto_path!] ?? null))
  }, [chi?.foto_path])

  if (!r.pronto) return <div className="schermo-centrale"><p className="marker">Carico la Rota...</p></div>

  return (
    <div className="tv-ruota">
      <div className="tv-ruota-sinistra">
        <Ruota spicchi={r.spicchi} giro={ultimo} anima={r.animazione} />
      </div>
      <div className="tv-ruota-destra">
        <h1 className="titolo-bangers">ROTA DEL<br />PORCODDIO</h1>
        {r.turno && chi ? (
          <div className="tv-ruota-chi">
            {foto ? <img src={foto} alt="" /> : <div className="tv-ruota-faccia">😈</div>}
            <div>
              <div className="anton tv-ruota-nome">{chi.soprannome || chi.nome}</div>
              {inCorso && !r.animazione && (
                <div className="marker">
                  {r.vincitori.has(r.turno.profilo_id)
                    ? 'Tira la leva dal telefono! Ha già vinto: giro solo per penitenze e punti'
                    : 'Tira la leva dal telefono!'}
                </div>
              )}
              {r.animazione && <div className="marker">Gira, gira, gira...</div>}
            </div>
          </div>
        ) : (
          <p className="marker tv-ruota-attesa">
            {r.libera?.libera ? 'Tutti possono girare: tirate la leva dal telefono, uno alla volta!' : 'La regia sta scegliendo il prossimo sfigato.'}
          </p>
        )}
        {r.turno && chi && r.libera?.libera && !inCorso && !r.animazione && !r.occupata && (
          <p className="marker tv-ruota-attesa">Tutti possono girare: tirate la leva dal telefono, uno alla volta!</p>
        )}

        {esito && ultimo && !r.animazione && (
          <div className={`tv-ruota-esito esito-${ultimo.tipo}`} key={ultimo.id}>
            <div className="titolo-bangers">{esito.titolo}</div>
            <div className="tv-ruota-dettaglio">{esito.dettaglio}</div>
          </div>
        )}

        {r.giriTurno.length > 0 && (
          <ul className="tv-ruota-storia">
            {r.giriTurno.map((g) => {
              if (g.id === ultimo?.id && r.animazione) return <li key={g.id}>Giro {g.numero}: ...</li>
              const e = descriviEsito(g, r.premi, r.penitenze)
              return <li key={g.id}>Giro {g.numero}: {g.tipo === 'penitenza' ? 'penitenza' : e.titolo.toLowerCase()}</li>
            })}
          </ul>
        )}
        <p className="tv-ruota-premi">
          Premi rimasti: {rimasti}
          {PIATTI.map((p) => ` · ${p.emoji} ${perPiatto[p.id] ?? 0}`).join('')}
        </p>
      </div>
    </div>
  )
}
