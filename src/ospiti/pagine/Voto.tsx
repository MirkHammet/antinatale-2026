import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PostgrestError } from '@supabase/supabase-js'
import { supabase } from '../../comune/supabase'
import { useSerata } from '../../comune/usaDati'
import { useSessione } from '../../comune/sessione'
import type { Peso } from '../../comune/tipi'
import Preservativo, { type TipoPreservativo } from '../../comune/Preservativo'

type BranoVoto = {
  id: string
  titolo: string
  gruppo: string
  gruppi: string[]
  anno: number | null
  traccia: number | null
  album: { id: string; titolo: string; anno: number | null } | null
}

const GRUPPI = ['Tutti', 'Prophilax', 'San Culamo', 'Pizza e Fichi', 'I miei voti'] as const

const PULSANTI: { peso: Peso; tipo: TipoPreservativo; nome: string }[] = [
  { peso: 1, tipo: 'bianco', nome: 'Preservativo normale, vale 1' },
  { peso: 3, tipo: 'argento', nome: 'Preservativo d’argento, vale 3' },
  { peso: 5, tipo: 'oro', nome: 'Preservativo d’oro, vale 5' },
]
const TIPO_DI: Record<Peso, TipoPreservativo> = { 1: 'bianco', 3: 'argento', 5: 'oro' }

// L'elenco dei brani non cambia durante la serata: lo tengo in memoria tra un cambio di scheda e l'altro.
let braniInMemoria: BranoVoto[] | null = null

export default function Voto() {
  const { profilo, ricaricaProfilo } = useSessione()
  const serata = useSerata()
  const [palese, setPalese] = useState(profilo?.voto_palese ?? false)
  const [brani, setBrani] = useState<BranoVoto[]>(braniInMemoria ?? [])
  const [voti, setVoti] = useState<Record<string, Peso>>({})
  const [filtro, setFiltro] = useState<(typeof GRUPPI)[number]>('Tutti')
  const [cerca, setCerca] = useState('')
  const [avviso, setAvviso] = useState<string | null>(null)
  // Le scritture partono una dopo l'altra, ma lo schermo si aggiorna subito (aggiornamento ottimista).
  const coda = useRef<Promise<void>>(Promise.resolve())

  const caricaVoti = useCallback(async () => {
    const { data } = await supabase.from('voti').select('brano_id, peso').eq('profilo_id', profilo!.id)
    setVoti(Object.fromEntries((data ?? []).map((v) => [v.brano_id, v.peso as Peso])))
  }, [profilo])

  useEffect(() => {
    if (!braniInMemoria) {
      supabase
        .from('brani')
        .select('id, titolo, gruppo, gruppi, anno, traccia, album:album_id (id, titolo, anno)')
        .eq('votabile', true)
        .then(({ data }) => {
          if (data?.length) braniInMemoria = data as unknown as BranoVoto[]
          setBrani((data as unknown as BranoVoto[]) ?? [])
        })
    }
    caricaVoti()
  }, [caricaVoti])

  useEffect(() => {
    if (!avviso) return
    const t = setTimeout(() => setAvviso(null), 3500)
    return () => clearTimeout(t)
  }, [avviso])

  const aperto = !!serata && serata.voto_aperto && new Date(serata.voto_chiude_il) > new Date()
  const conta = useMemo(() => {
    const v = Object.values(voti)
    return { oro: v.filter((p) => p === 5).length, argento: v.filter((p) => p === 3).length, base: v.filter((p) => p === 1).length }
  }, [voti])

  const gruppiAlbum = useMemo(() => {
    const q = cerca.trim().toLowerCase()
    const visibili = brani.filter((b) => {
      if (q && !b.titolo.toLowerCase().includes(q)) return false
      if (filtro === 'I miei voti') return !!voti[b.id]
      if (filtro === 'Tutti') return true
      return b.gruppo === filtro || b.gruppi.includes(filtro)
    })
    const mappa = new Map<string, { titolo: string; anno: number | null; brani: BranoVoto[] }>()
    for (const b of visibili) {
      const chiave = b.album?.id ?? 'altro'
      if (!mappa.has(chiave)) mappa.set(chiave, { titolo: b.album?.titolo ?? 'Altro', anno: b.album?.anno ?? null, brani: [] })
      mappa.get(chiave)!.brani.push(b)
    }
    const lista = [...mappa.values()].sort((a, b) => (a.anno ?? 9999) - (b.anno ?? 9999) || a.titolo.localeCompare(b.titolo))
    for (const a of lista) a.brani.sort((x, y) => (x.traccia ?? 0) - (y.traccia ?? 0))
    return lista
  }, [brani, voti, filtro, cerca])

  async function scrivi(branoId: string, peso: Peso | 0) {
    if (peso === 0) {
      const { error } = await supabase.from('voti').delete().eq('profilo_id', profilo!.id).eq('brano_id', branoId)
      return error
    }
    const { error } = await supabase.from('voti').upsert({ profilo_id: profilo!.id, brano_id: branoId, peso })
    return error
  }

  // Aggiorna subito lo schermo e mette in coda le scritture; se il database rifiuta, rilegge i voti veri.
  function cambia(nuovi: Record<string, Peso | 0>, avvisoOk?: string) {
    setVoti((prima) => {
      const dopo = { ...prima }
      for (const [id, peso] of Object.entries(nuovi)) {
        if (peso) dopo[id] = peso
        else delete dopo[id]
      }
      return dopo
    })
    if (avvisoOk) setAvviso(avvisoOk)
    const scritture = Object.entries(nuovi)
    coda.current = coda.current.then(async () => {
      let errore: PostgrestError | null = null
      for (const [id, peso] of scritture) {
        errore = await scrivi(id, peso)
        if (errore) break
      }
      if (errore) {
        setAvviso(errore.message.includes('argento') ? 'Hai già usato i 3 argenti' : 'Voto non salvato, riprova')
        await caricaVoti()
      }
    })
  }

  function premi(branoId: string, peso: Peso) {
    if (!aperto) return
    const attuale = voti[branoId] ?? 0
    if (attuale === peso) return cambia({ [branoId]: 0 }) // secondo tocco: tolgo il voto
    if (peso === 3 && conta.argento >= 3) return setAvviso('Hai già usato i 3 argenti: toglilo da un altro brano')
    if (peso === 5) {
      const vecchioOro = Object.entries(voti).find(([, p]) => p === 5)?.[0]
      // L'oro è uno solo: il brano che lo aveva resta con un preservativo normale (prima lo declasso, poi assegno).
      if (vecchioOro) return cambia({ [vecchioOro]: 1, [branoId]: 5 }, 'Oro spostato: il brano di prima resta con un preservativo normale')
    }
    cambia({ [branoId]: peso })
  }

  async function impostaPalese(valore: boolean) {
    if (valore === palese) return
    setPalese(valore)
    const { error } = await supabase.from('profili').update({ voto_palese: valore }).eq('id', profilo!.id)
    if (error) {
      setPalese(!valore)
      setAvviso('Scelta non salvata, riprova')
    } else ricaricaProfilo()
  }

  const chiude = serata ? new Date(serata.voto_chiude_il) : null

  return (
    <section>
      <h2 className="sezione">Vota la setlist</h2>
      <p className="chiusura">
        {aperto && chiude
          ? `Si vota fino a ${chiude.toLocaleString('it-IT', { weekday: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' })}.`
          : 'Il voto è chiuso: la scaletta è decisa.'}
      </p>
      <div className="contatori">
        <Contatore tipo="oro" usati={conta.oro} totale={1} etichetta="oro, vale 5" />
        <Contatore tipo="argento" usati={conta.argento} totale={3} etichetta="argento, vale 3" />
        <Contatore tipo="bianco" usati={conta.base} totale={null} etichetta="normali, vale 1" />
      </div>
      <div className="scelta-palese">
        <span className="etichetta">Il tuo voto è</span>
        <div className="interruttore" role="group" aria-label="Voto palese o segreto">
          <button className={!palese ? 'attivo' : ''} aria-pressed={!palese} onClick={() => impostaPalese(false)}>🤫 Segreto</button>
          <button className={palese ? 'attivo' : ''} aria-pressed={palese} onClick={() => impostaPalese(true)}>📢 Palese</button>
        </div>
        <small>{palese ? 'In classifica tutti vedono cosa hai votato, con la tua faccia.' : 'Conta solo nel totale: nessuno vede cosa hai votato.'}</small>
      </div>
      <div className="filtri">
        <input placeholder="Cerca un titolo" value={cerca} onChange={(e) => setCerca(e.target.value)} />
        <div className="chip-riga">
          {GRUPPI.map((g) => (
            <button key={g} className={`chip ${g === filtro ? 'attivo' : ''}`} onClick={() => setFiltro(g)}>{g}</button>
          ))}
        </div>
      </div>
      {!brani.length && <p className="vuoto">Carico i brani...</p>}
      {gruppiAlbum.map((a) => (
        <div key={`${a.titolo}-${a.anno}`}>
          <h3 className="album-titolo">{a.titolo}{a.anno ? ` (${a.anno})` : ''}</h3>
          {a.brani.map((b) => {
            const p = voti[b.id] ?? 0
            return (
              <div key={b.id} className={`brano ${p ? `votato votato-${TIPO_DI[p]}` : ''}`}>
                <div>
                  <div className="titolo">{b.titolo}</div>
                  <div className="info">{b.gruppo}</div>
                </div>
                <div className="pulsanti-voto">
                  {PULSANTI.map((pu) => (
                    <button
                      key={pu.peso}
                      className={`pv pv-${pu.tipo} ${p === pu.peso ? 'si' : ''}`}
                      disabled={!aperto}
                      aria-pressed={p === pu.peso}
                      aria-label={pu.nome}
                      title={pu.nome}
                      onClick={() => premi(b.id, pu.peso)}
                    >
                      <Preservativo tipo={pu.tipo} aperto={p === pu.peso} dimensione={34} />
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ))}
      {avviso && <p className="errore avviso">{avviso}</p>}
    </section>
  )
}

// Contatore in alto: le bustine chiuse sono i preservativi ancora da usare, quelle sbiadite quelli già dati.
function Contatore({ tipo, usati, totale, etichetta }: { tipo: TipoPreservativo; usati: number; totale: number | null; etichetta: string }) {
  const bustine = totale ?? 1
  return (
    <div className={`contatore ${tipo}`}>
      <div className="bustine">
        {Array.from({ length: bustine }, (_, i) => (
          <Preservativo key={i} tipo={tipo} dimensione={totale === 3 ? 27 : 32} spento={totale !== null && i >= totale - usati} />
        ))}
      </div>
      <div className="numeri">{usati}/{totale ?? '∞'}</div>
      <small>{etichetta}</small>
    </div>
  )
}
