import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { formattaTempo } from '../../comune/player'
import { useRicaricaSu, useSerata } from '../../comune/usaDati'
import type { Album, Brano, Versione, VoceScaletta } from '../../comune/tipi'
import { useComando } from './usaPlayer'

type Catalogo = { brani: Map<string, Brano>; versioni: Map<string, Versione[]>; album: Map<string, Album> }

// Scaletta della serata: nasce dalla classifica del voto (chiusura sabato 15:00), poi la regia la riordina,
// sceglie le versioni (studio o live), aggiunge o toglie brani.
export default function PannelloScaletta() {
  const serata = useSerata()
  const { invia, errore: erroreComando } = useComando()
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null)
  const [voci, setVoci] = useState<VoceScaletta[]>([])
  const [errore, setErrore] = useState<string | null>(null)
  const [conferma, setConferma] = useState(false)
  const [cerca, setCerca] = useState('')
  const [occupato, setOccupato] = useState(false)

  useEffect(() => {
    ;(async () => {
      const [b, v, a] = await Promise.all([
        supabase.from('brani').select('id, titolo, gruppo, gruppi, album_id, anno, traccia, tipo, votabile, testo_id').order('titolo'),
        supabase.from('versioni').select('id, brano_id, percorso, album_id, durata_s, tipo, testo_id, parti').order('id'),
        supabase.from('album').select('id, titolo, gruppo, anno'),
      ])
      const versioni = new Map<string, Versione[]>()
      for (const x of (v.data as Versione[]) ?? []) versioni.set(x.brano_id, [...(versioni.get(x.brano_id) ?? []), x])
      setCatalogo({
        brani: new Map(((b.data as Brano[]) ?? []).map((x) => [x.id, x])),
        versioni,
        album: new Map(((a.data as Album[]) ?? []).map((x) => [x.id, x])),
      })
    })()
  }, [])

  const carica = useCallback(async () => {
    const { data, error } = await supabase.from('scaletta').select('id, posizione, brano_id, versione_id, suonato_il').order('posizione').order('id')
    if (error) setErrore(error.message)
    setVoci((data as VoceScaletta[]) ?? [])
  }, [])
  useRicaricaSu(['scaletta'], carica)

  const daSuonare = voci.filter((v) => !v.suonato_il).length

  // All'apertura della scheda porta la lista al brano in onda (o al primo da suonare), una volta sola.
  const lista = useRef<HTMLOListElement>(null)
  const giaScorso = useRef(false)
  useEffect(() => {
    if (giaScorso.current || !serata || !voci.length || !catalogo) return
    giaScorso.current = true
    const bersaglio = voci.find((v) => v.id === serata.scaletta_id) ?? voci.find((v) => !v.suonato_il)
    if (!bersaglio) return
    const el = lista.current?.querySelector(`[data-voce="${bersaglio.id}"]`)
    requestAnimationFrame(() => el?.scrollIntoView({ block: 'center' }))
  }, [serata, voci, catalogo])

  async function esegui(f: () => Promise<{ error: { message: string } | null } | void>) {
    setOccupato(true)
    const r = await f()
    setErrore(r && r.error ? r.error.message : null)
    setOccupato(false)
    carica()
  }

  // Classifica del voto → scaletta: i brani già suonati restano, il resto si rifà in ordine di punti.
  async function creaDallaClassifica() {
    if (daSuonare > 0 && !conferma) {
      setConferma(true)
      window.setTimeout(() => setConferma(false), 5000)
      return
    }
    setConferma(false)
    await esegui(async () => {
      const { data: classifica, error } = await supabase
        .from('classifica_brani').select('brano_id, punti, voti').gt('voti', 0)
        .order('punti', { ascending: false }).order('voti', { ascending: false })
      if (error) return { error }
      const canc = await supabase.from('scaletta').delete().is('suonato_il', null)
      if (canc.error) return canc
      const suonati = new Set(voci.filter((v) => v.suonato_il).map((v) => v.brano_id))
      const base = Math.max(0, ...voci.filter((v) => v.suonato_il).map((v) => v.posizione))
      const righe = (classifica ?? [])
        .filter((c) => !suonati.has(c.brano_id))
        .map((c, i) => ({ brano_id: c.brano_id, posizione: base + (i + 1) * 10 }))
      if (!righe.length) return { error: { message: 'La classifica è vuota: nessuno ha ancora votato' } }
      return supabase.from('scaletta').insert(righe)
    })
  }

  async function sposta(i: number, verso: -1 | 1) {
    const j = i + verso
    if (j < 0 || j >= voci.length) return
    const a = voci[i]
    const b = voci[j]
    await esegui(async () => {
      if (a.posizione === b.posizione) {
        // Posizioni uguali: rinumero tutto per poter scambiare.
        const nuova = [...voci]
        ;[nuova[i], nuova[j]] = [nuova[j], nuova[i]]
        for (let k = 0; k < nuova.length; k++) {
          const r = await supabase.from('scaletta').update({ posizione: (k + 1) * 10 }).eq('id', nuova[k].id)
          if (r.error) return r
        }
        return
      }
      const r1 = await supabase.from('scaletta').update({ posizione: b.posizione }).eq('id', a.id)
      if (r1.error) return r1
      return supabase.from('scaletta').update({ posizione: a.posizione }).eq('id', b.id)
    })
  }

  async function aggiungi(branoId: string, dove: 'coda' | 'dopo') {
    const corrente = voci.findIndex((v) => v.id === serata?.scaletta_id)
    await esegui(async () => {
      if (dove === 'dopo' && corrente >= 0) {
        const qui = voci[corrente].posizione
        const poi = voci[corrente + 1]?.posizione ?? qui + 20
        if (poi - qui >= 2) return supabase.from('scaletta').insert({ brano_id: branoId, posizione: Math.floor((qui + poi) / 2) })
        // Nessuno spazio: sposto avanti tutti quelli dopo.
        for (const v of voci.slice(corrente + 1)) {
          const r = await supabase.from('scaletta').update({ posizione: v.posizione + 10 }).eq('id', v.id)
          if (r.error) return r
        }
        return supabase.from('scaletta').insert({ brano_id: branoId, posizione: qui + 5 })
      }
      const ultima = voci.length ? voci[voci.length - 1].posizione : 0
      return supabase.from('scaletta').insert({ brano_id: branoId, posizione: ultima + 10 })
    })
    setCerca('')
  }

  const risultati = useMemo(() => {
    const q = cerca.trim().toLowerCase()
    if (!catalogo || q.length < 2) return []
    return [...catalogo.brani.values()]
      .filter((b) => b.tipo !== 'intro' && (b.titolo.toLowerCase().includes(q) || (catalogo.album.get(b.album_id ?? '')?.titolo ?? '').toLowerCase().includes(q)))
      .slice(0, 12)
  }, [cerca, catalogo])

  function nomeVersione(v: Versione): string {
    const album = catalogo?.album.get(v.album_id ?? '')?.titolo ?? 'senza album'
    return `${album} · ${v.tipo}${v.durata_s ? ` · ${formattaTempo(v.durata_s)}` : ''}`
  }

  return (
    <section className="pannello pannello-largo">
      <div className="riga spazio a-capo">
        <h2 className="sezione">Scaletta ({daSuonare} da suonare)</h2>
        <button className={conferma ? 'pericolo' : 'primario'} disabled={occupato} onClick={creaDallaClassifica}>
          {conferma ? 'Sicuro? Rifà i brani non suonati' : 'Crea dalla classifica del voto'}
        </button>
      </div>
      {serata && (serata.voto_aperto && new Date(serata.voto_chiude_il) > new Date()) && (
        <p className="nota">Il voto è ancora aperto: puoi creare la scaletta adesso e rifarla dopo la chiusura.</p>
      )}
      <label>
        Aggiungi un brano
        <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca titolo o album" />
      </label>
      {risultati.length > 0 && (
        <ul className="registro risultati">
          {risultati.map((b) => (
            <li key={b.id}>
              <span>{b.titolo} <small className="nota">{b.gruppo}{b.tipo !== 'canzone' ? ` · ${b.tipo}` : ''}</small></span>
              <span className="riga">
                <button className="secondario" onClick={() => invia('play', { brano_id: b.id })}>▶ Ora</button>
                <button className="secondario" onClick={() => aggiungi(b.id, 'dopo')}>Dopo questo</button>
                <button className="primario" onClick={() => aggiungi(b.id, 'coda')}>+ In coda</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {(errore || erroreComando) && <p className="errore">{errore ?? erroreComando}</p>}
      {!voci.length && <p className="nota">Scaletta vuota. Creala dalla classifica o aggiungi brani a mano.</p>}
      <ol className="scaletta" ref={lista}>
        {voci.map((v, i) => {
          const b = catalogo?.brani.get(v.brano_id)
          const versioni = catalogo?.versioni.get(v.brano_id) ?? []
          const inOnda = serata?.scaletta_id === v.id
          return (
            <li key={v.id} data-voce={v.id} className={`${inOnda ? 'in-onda' : ''} ${v.suonato_il ? 'suonato' : ''}`}>
              <span className="numero">{inOnda ? '🔊' : v.suonato_il ? '✓' : i + 1}</span>
              <div className="voce">
                <strong>{b?.titolo ?? v.brano_id}</strong>
                {versioni.length > 1 ? (
                  <select value={v.versione_id ?? ''} onChange={(e) => esegui(async () =>
                    supabase.from('scaletta').update({ versione_id: e.target.value ? Number(e.target.value) : null }).eq('id', v.id))}>
                    <option value="">Versione automatica (studio)</option>
                    {versioni.map((x) => <option key={x.id} value={x.id}>{nomeVersione(x)}</option>)}
                  </select>
                ) : (
                  <small className="nota">{versioni[0] ? nomeVersione(versioni[0]) : 'nessun file'}</small>
                )}
              </div>
              <div className="azioni">
                <button className="primario" onClick={() => invia('play', { scaletta_id: v.id })} aria-label="Suona">▶</button>
                <button className="secondario" disabled={i === 0 || occupato} onClick={() => sposta(i, -1)} aria-label="Su">↑</button>
                <button className="secondario" disabled={i === voci.length - 1 || occupato} onClick={() => sposta(i, 1)} aria-label="Giù">↓</button>
                <button className="secondario" disabled={occupato} onClick={() => esegui(async () => supabase.from('scaletta').delete().eq('id', v.id))} aria-label="Togli">✕</button>
              </div>
            </li>
          )
        })}
      </ol>
      {voci.some((v) => v.suonato_il) && (
        <button className="secondario" disabled={occupato} onClick={() => esegui(async () => supabase.from('scaletta').update({ suonato_il: null }).not('suonato_il', 'is', null))}>
          Segna tutto come non suonato
        </button>
      )}
    </section>
  )
}
