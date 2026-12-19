import { useCallback, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu, useSerata } from '../../comune/usaDati'
import { PIATTI, descriviEsito, rimastiPerPiatto, type GadgetAssegnato, type Giro, type PremioStato } from '../../comune/ruota'
import { useRuota } from '../../comune/usaRuota'
import './ruota.css'

type Persona = { id: string; nome: string; soprannome: string | null }

// Pannello di regia della ruota: abilita un ospite, accende la ruota sulla TV, gestisce premi e penitenze.
export default function PannelloRuota() {
  const r = useRuota()
  const serata = useSerata()
  const [persone, setPersone] = useState<Persona[]>([])
  const [vincite, setVincite] = useState<Giro[]>([])
  const [gadget, setGadget] = useState<GadgetAssegnato[]>([])
  const [ultimiGiri, setUltimiGiri] = useState<Giro[]>([])
  const [chi, setChi] = useState('')
  const [errore, setErrore] = useState<string | null>(null)

  const carica = useCallback(async () => {
    const [p, v, ga, ug] = await Promise.all([
      supabase.from('profili').select('id, nome, soprannome').order('nome'),
      supabase.from('ruota_giri').select('*').eq('tipo', 'premio').is('premio_annullato_il', null).order('creato_il', { ascending: false }),
      supabase.from('gadget_assegnati').select('*').is('annullato_il', null).order('creato_il', { ascending: false }),
      supabase.from('ruota_giri').select('*').order('id', { ascending: false }).limit(12),
    ])
    setPersone((p.data as Persona[]) ?? [])
    setVincite((v.data as Giro[]) ?? [])
    setGadget((ga.data as GadgetAssegnato[]) ?? [])
    setUltimiGiri((ug.data as Giro[]) ?? [])
  }, [])
  useRicaricaSu(['ruota_giri', 'profili', 'gadget_assegnati'], carica)

  async function esegui(promessa: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await promessa
    setErrore(error ? error.message : null)
    r.ricarica()
    carica()
    return !error
  }

  // il giro non ancora annunciato dalla TV resta coperto anche qui (il tablet lo vedono tutti)
  const pendenteId = r.pendente?.id
  const vinciteVisibili = vincite.filter((v) => v.id !== pendenteId)
  const haPremio = new Set(vinciteVisibili.map((v) => v.profilo_id))
  const nome = (id: string) => {
    const p = r.nomi.get(id)
    return p ? p.soprannome || p.nome : '?'
  }
  const inCorso = r.turno?.stato === 'in_corso'
  const accesa = serata?.gioco_attivo === 'ruota'
  const premi = [...r.premi.values()]
  const rimasti = premi.filter((p) => p.attivo).reduce((s, p) => s + p.rimasti, 0)
  const perPiatto = rimastiPerPiatto(r.premi)
  const libera = !!r.libera?.libera
  const nomeGioco: Record<string, string> = { tombola: 'Trombola', quiz: 'Squizz', torneo: 'Torneo', regia: 'Regia' }

  return (
    <section className="pannello pannello-ruota">
      <h2 className="sezione">Rota del Porcoddio</h2>

      <button className={accesa ? 'secondario' : 'primario'}
        onClick={() => esegui(supabase.from('serata').update({ gioco_attivo: accesa ? null : 'ruota' }).eq('id', 1))}>
        {accesa ? 'Togli la Rota dalla TV' : 'Metti la Rota sulla TV'}
      </button>

      <div className="ruota-libera">
        <label className="ruota-interruttore">
          <input type="checkbox" checked={libera}
            onChange={(e) => esegui(supabase.rpc('ruota_libera', { p_accesa: e.target.checked }))} />
          <span className="anton">Tutti possono girare</span>
        </label>
        {libera && (
          <>
            <p className="nota">
              {r.occupata ? `Sta girando ${r.turno ? nome(r.turno.profilo_id) : 'qualcuno'}: leva bloccata per tutti.` : 'Leva libera: il primo che tira gira.'}
              {' '}Chi ha già il premio gira solo per penitenze e punti.
            </p>
            <button className="secondario" onClick={() => esegui(supabase.rpc('ruota_sblocca'))}>Sblocca la ruota</button>
          </>
        )}
      </div>

      {libera ? null : inCorso && r.turno ? (
        <div className="ruota-regia-turno">
          <p className="anton">Gira: {nome(r.turno.profilo_id)} · giri fatti {r.giriTurno.length}{r.animazione ? ' · sta girando...' : ''}</p>
          <button className="pericolo" onClick={() => confirm('Annullo il turno?') && esegui(supabase.rpc('ruota_annulla'))}>
            Annulla turno
          </button>
        </div>
      ) : (
        <div className="modulo-regia">
          <select value={chi} onChange={(e) => setChi(e.target.value)}>
            <option value="">Chi gira?</option>
            {persone.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}{p.soprannome ? ` (${p.soprannome})` : ''}{haPremio.has(p.id) ? ' · ha già vinto, gira senza premio' : ''}
              </option>
            ))}
          </select>
          <button className="primario grande" disabled={!chi}
            onClick={async () => (await esegui(supabase.rpc('ruota_abilita', { p_profilo: chi }))) && setChi('')}>
            Abilita la leva
          </button>
          <p className="nota">Abilitare accende anche la Rota sulla TV. Premi rimasti: {rimasti}.</p>
        </div>
      )}

      {libera && ultimiGiri.length > 0 && (
        <ul className="registro">
          {ultimiGiri.map((g) => {
            if (g.id === pendenteId) return <li key={g.id}><span>{nome(g.profilo_id)} ({g.numero}° giro): sta girando...</span></li>
            const e = descriviEsito(g, r.premi, r.penitenze)
            return <li key={g.id}><span>{nome(g.profilo_id)} ({g.numero}° giro): {e.titolo}: {e.dettaglio}</span></li>
          })}
        </ul>
      )}

      {!libera && r.giriTurno.length > 0 && r.turno && (
        <ul className="registro">
          {!inCorso && <li className="nota">Ultimo turno: {nome(r.turno.profilo_id)}</li>}
          {r.giriTurno.map((g) => {
            if (g.id === pendenteId) return <li key={g.id}><span>{g.numero}. sta girando...</span></li>
            const e = descriviEsito(g, r.premi, r.penitenze)
            return <li key={g.id}><span>{g.numero}. {e.titolo}: {e.dettaglio}</span></li>
          })}
        </ul>
      )}
      {errore && <p className="errore">{errore}</p>}

      <details>
        <summary className="anton">Gadget ({rimasti} rimasti: {PIATTI.map((p) => `${p.emoji} ${perPiatto[p.id] ?? 0}`).join(' ')})</summary>
        <p className="nota">Pila unica per tutti i giochi: la Rota estrae per serie (spicchio), Trombola, Torneo e Squizz a caso.</p>
        <Premi premi={premi} esegui={esegui} />
        {gadget.length > 0 && (
          <ul className="registro">
            {gadget.map((x) => (
              <li key={`g${x.id}`}>
                <span>{nomeGioco[x.gioco] ?? x.gioco}: {x.profilo_id ? nome(x.profilo_id) : '?'}: {r.premi.get(x.premio_id)?.nome}</span>
                <button className="secondario"
                  onClick={() => confirm(`Annullo il gadget di ${x.profilo_id ? nome(x.profilo_id) : '?'}? Torna nella pila.`) &&
                    esegui(supabase.rpc('gadget_annulla', { p_id: x.id }))}>
                  Annulla
                </button>
              </li>
            ))}
          </ul>
        )}
        {vinciteVisibili.length > 0 && (
          <ul className="registro">
            {vinciteVisibili.map((v) => (
              <li key={v.id}>
                <span>Rota: {nome(v.profilo_id)}: {r.premi.get(v.premio_id ?? 0)?.nome}</span>
                <button className="secondario"
                  onClick={() => confirm(`Annullo il premio di ${nome(v.profilo_id)}? Torna in palio e potrà vincerne un altro.`) &&
                    esegui(supabase.rpc('ruota_annulla_premio', { p_giro: v.id }))}>
                  Annulla premio
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>

      <details>
        <summary className="anton">Penitenze ({[...r.penitenze.values()].filter((p) => p.attiva).length} attive)</summary>
        <Penitenze penitenze={[...r.penitenze.values()].sort((a, b) => a.id - b.id)} esegui={esegui} />
      </details>
    </section>
  )
}

type Esegui = (p: PromiseLike<{ error: { message: string } | null }>) => Promise<boolean>

function Premi({ premi, esegui }: { premi: PremioStato[]; esegui: Esegui }) {
  const [nuovo, setNuovo] = useState({ nome: '', emoji: '🎁', quantita: '1' })
  return (
    <div className="modulo-regia">
      {premi.filter((p) => p.attivo || p.assegnati > 0).map((p) => (
        <div key={`${p.id}-${p.nome}-${p.quantita}-${p.emoji}`} className="ruota-premio">
          <input className="emoji" defaultValue={p.emoji} maxLength={4}
            onBlur={(e) => e.target.value !== p.emoji && esegui(supabase.from('ruota_premi').update({ emoji: e.target.value || '🎁' }).eq('id', p.id))} />
          <input defaultValue={p.nome} maxLength={60}
            onBlur={(e) => e.target.value.trim() && e.target.value !== p.nome && esegui(supabase.from('ruota_premi').update({ nome: e.target.value.trim() }).eq('id', p.id))} />
          <input type="number" min={p.assegnati} defaultValue={p.quantita} className="quantita"
            onBlur={(e) => Number(e.target.value) !== p.quantita && esegui(supabase.from('ruota_premi').update({ quantita: Math.max(Number(e.target.value), 0) }).eq('id', p.id))} />
          <span className="nota">{PIATTI.find((x) => x.id === p.piatto)?.emoji ?? ''} {p.assegnati} dati</span>
          {p.assegnati === 0 && (
            <button className="secondario" onClick={() => esegui(supabase.from('ruota_premi').delete().eq('id', p.id))}>✕</button>
          )}
        </div>
      ))}
      <form className="ruota-premio" onSubmit={async (e) => {
        e.preventDefault()
        if (await esegui(supabase.from('ruota_premi').insert({ nome: nuovo.nome.trim(), emoji: nuovo.emoji || '🎁', quantita: Number(nuovo.quantita) }))) {
          setNuovo({ nome: '', emoji: '🎁', quantita: '1' })
        }
      }}>
        <input className="emoji" value={nuovo.emoji} maxLength={4} onChange={(e) => setNuovo({ ...nuovo, emoji: e.target.value })} />
        <input value={nuovo.nome} placeholder="Nuovo premio" maxLength={60} required onChange={(e) => setNuovo({ ...nuovo, nome: e.target.value })} />
        <input type="number" min={0} className="quantita" value={nuovo.quantita} onChange={(e) => setNuovo({ ...nuovo, quantita: e.target.value })} />
        <button className="secondario">＋</button>
      </form>
    </div>
  )
}

function Penitenze({ penitenze, esegui }: { penitenze: { id: number; testo: string; attiva: boolean }[]; esegui: Esegui }) {
  const [testo, setTesto] = useState('')
  return (
    <div className="modulo-regia">
      <ul className="registro">
        {penitenze.map((p) => (
          <li key={p.id} className={p.attiva ? '' : 'spenta'}>
            <span>{p.testo}</span>
            <button className="secondario" onClick={() => esegui(supabase.from('ruota_penitenze').update({ attiva: !p.attiva }).eq('id', p.id))}>
              {p.attiva ? 'Togli' : 'Rimetti'}
            </button>
          </li>
        ))}
      </ul>
      <form className="riga" onSubmit={async (e) => {
        e.preventDefault()
        if (await esegui(supabase.from('ruota_penitenze').insert({ testo: testo.trim() }))) setTesto('')
      }}>
        <input value={testo} placeholder="Nuova penitenza" maxLength={300} required onChange={(e) => setTesto(e.target.value)} />
        <button className="secondario">＋</button>
      </form>
    </div>
  )
}
