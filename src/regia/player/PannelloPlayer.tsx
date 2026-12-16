import { useCallback, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { formattaTempo, type VistaTv } from '../../comune/player'
import { useRicaricaSu, useSerata } from '../../comune/usaDati'
import type { Proiezione } from '../../comune/tipi'
import { useComando, useStatoPlayer } from './usaPlayer'

const VISTE: { id: VistaTv; nome: string }[] = [
  { id: 'auto', nome: 'Automatica' },
  { id: 'testo', nome: 'Testo' },
  { id: 'classifica', nome: 'Classifica' },
  { id: 'logo', nome: 'Logo' },
]

// Telecomando del player per il tablet: pulsanti grandi, volume, cosa mostra la TV, proiezioni.
export default function PannelloPlayer() {
  const stato = useStatoPlayer()
  const serata = useSerata()
  const { invia, errore } = useComando()
  const [proiezioni, setProiezioni] = useState<Proiezione[]>([])
  const [erroreSerata, setErroreSerata] = useState<string | null>(null)

  const carica = useCallback(async () => {
    const { data } = await supabase.from('proiezioni').select('*').order('disponibile', { ascending: false }).order('titolo')
    setProiezioni((data as Proiezione[]) ?? [])
  }, [])
  useRicaricaSu(['proiezioni'], carica)

  async function spegniGioco() {
    const { error } = await supabase.from('serata').update({ gioco_attivo: null }).eq('id', 1)
    setErroreSerata(error?.message ?? null)
  }

  const avanzamento = stato?.durata_s ? stato.posizione_s / stato.durata_s : 0

  return (
    <>
      <section className="pannello">
        <h2 className="sezione">Player</h2>
        {!stato && <p className="errore">Il player sul Mac non risponde. Doppio clic su “Antinatale Player” (o premi Ricarica TV se è acceso).</p>}
        <div className="ora-in-onda">
          <strong>{stato?.media === 'estratto' ? '🎧 Estratto dello Squizz' : stato?.titolo ?? 'Niente in riproduzione'}</strong>
          {stato?.sottotitolo && <small>{stato.sottotitolo}</small>}
          {stato?.prossimo && <small>Poi: {stato.prossimo}{stato.pausa_tra_brani_s != null ? ` (tra ${stato.pausa_tra_brani_s} s)` : ''}</small>}
        </div>
        <Cursore max={Math.max(1, Math.round(stato?.durata_s ?? 0))} valore={Math.round(stato?.posizione_s ?? 0)}
          disabilitato={!stato?.durata_s} etichetta="Posizione" quandoRilasci={(v) => invia('cerca', { posizione_s: v })} />
        <p className="nota tempi">{formattaTempo(stato?.posizione_s)} / {formattaTempo(stato?.durata_s)} · {Math.round(avanzamento * 100)}%</p>
        <div className="trasporto">
          <button className="secondario" onClick={() => invia('precedente')}>⏮<small>Indietro</small></button>
          <button className="secondario" onClick={() => invia('cerca', { delta_s: -10 })}>⏪<small>−10 s</small></button>
          <button className="primario grande" onClick={() => invia('play_pausa')}>{stato?.in_riproduzione ? '⏸' : '▶'}<small>{stato?.in_riproduzione ? 'Pausa' : 'Play'}</small></button>
          <button className="secondario" onClick={() => invia('cerca', { delta_s: 10 })}>⏩<small>+10 s</small></button>
          <button className="secondario" onClick={() => invia('prossimo')}>⏭<small>Avanti</small></button>
        </div>
        <label>
          Volume {stato ? Math.round(stato.volume * 100) : ''}
          <div className="riga">
            <button className="secondario" onClick={() => invia('volume', { delta: -0.05 })}>−</button>
            <Cursore max={100} valore={Math.round((stato?.volume ?? 0.8) * 100)} etichetta="Volume"
              quandoRilasci={(v) => invia('volume', { valore: v / 100 })} />
            <button className="secondario" onClick={() => invia('volume', { delta: 0.05 })}>+</button>
          </div>
        </label>
        <div className="riga a-capo">
          <button className={stato?.auto ? 'primario' : 'secondario'} onClick={() => invia('auto', { attivo: !stato?.auto })}>
            Automatico {stato?.auto ? 'ON' : 'OFF'}
          </button>
          <button className="pericolo" onClick={() => invia('stop')}>⏹ Stop</button>
        </div>
        <p className="nota">Automatico ON: a fine brano la TV mostra la classifica per 10 secondi, poi parte il prossimo della scaletta.</p>
        {(errore || stato?.errore) && <p className="errore">{errore ?? stato?.errore}</p>}
      </section>

      <section className="pannello">
        <h2 className="sezione">Cosa mostra la TV</h2>
        {serata?.gioco_attivo && (
          <div className="riga a-capo">
            <p className="nota">Gioco attivo: <strong>{serata.gioco_attivo}</strong>. La TV mostra il gioco.</p>
            <button className="primario" onClick={spegniGioco}>Torna alla musica</button>
          </div>
        )}
        <div className="viste">
          {VISTE.map((v) => (
            <button key={v.id} className={stato?.vista === v.id ? 'primario' : 'secondario'} onClick={() => invia('vista', { vista: v.id })}>{v.nome}</button>
          ))}
        </div>
        <p className="nota">Automatica: testo durante il brano, classifiche tra un brano e l'altro.</p>
        <button className="secondario" onClick={() => invia('ricarica')}>↻ Ricarica TV</button>
        {erroreSerata && <p className="errore">{erroreSerata}</p>}
      </section>

      <section className="pannello">
        <div className="riga spazio">
          <h2 className="sezione">Proiezioni</h2>
          <button className="secondario" onClick={() => invia('rileggi_proiezioni')}>↻ Rileggi cartella</button>
        </div>
        {!proiezioni.length && <p className="nota">Nessun video: il player legge la cartella Proiezioni quando si accende.</p>}
        <ul className="registro">
          {proiezioni.map((p) => (
            <li key={p.id} className={p.disponibile ? '' : 'spenta'}>
              <span>{p.titolo}{p.durata_s ? ` · ${formattaTempo(p.durata_s)}` : ''}{p.disponibile ? '' : ' · manca il file'}</span>
              <button className="primario" disabled={!p.disponibile} onClick={() => invia('proiezione', { proiezione_id: p.id })}>▶</button>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

// Cursore che segue il player ma, mentre lo trascini, aspetta il rilascio prima di mandare il comando.
function Cursore(p: { max: number; valore: number; disabilitato?: boolean; etichetta: string; quandoRilasci: (v: number) => void }) {
  const [trascino, setTrascino] = useState<number | null>(null)
  const rilascia = () => {
    if (trascino != null) p.quandoRilasci(trascino)
    setTrascino(null)
  }
  return (
    <input type="range" min={0} max={p.max} step={1} value={trascino ?? p.valore} disabled={p.disabilitato} aria-label={p.etichetta}
      style={{ accentColor: 'var(--oro)' }}
      onChange={(e) => setTrascino(Number(e.target.value))}
      onPointerUp={rilascia} onKeyUp={rilascia} onBlur={() => setTrascino(null)} />
  )
}
