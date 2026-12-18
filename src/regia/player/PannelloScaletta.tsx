import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { formattaTempo } from '../../comune/player'
import { useRicaricaSu, useSerata } from '../../comune/usaDati'
import type { Album, Brano, ListaScaletta, Versione, VoceScaletta } from '../../comune/tipi'
import { NUMERO_DITA, scegliVersione } from '../../comune/versioni'
import { useComando } from './usaPlayer'
import { creaIntervallo, intercalaDita } from './scalette'
import SelettoreScaletta from './SelettoreScaletta'

// D3 di Mirko: un intervallo Dita ogni 3 brani (i 14 Dito nei primi 45 brani circa).
const DITA_OGNI = 3
const CHIAVE_LUNGHEZZA = 'antinatale-regia-lunghezza-principale'
const LUNGHEZZE = [40, 50, 60, 80, 100, 0]

type Catalogo = { brani: Map<string, Brano>; versioni: Map<string, Versione[]>; album: Map<string, Album> }

// Scaletta della serata: nasce dalla classifica del voto (chiusura sabato 15:00), poi la regia la riordina,
// sceglie le versioni (live di default, o studio), aggiunge o toglie brani.
// Due liste: la principale (dal voto, con gli intervalli Dita) e l'intervallo (giochi, sigarette, cena), che non
// consuma la principale: tutte le altre canzoni, prima le votate rimaste fuori, poi le altre mescolate.
export default function PannelloScaletta() {
  const serata = useSerata()
  const { invia, errore: erroreComando } = useComando()
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null)
  const [tutte, setTutte] = useState<VoceScaletta[]>([])
  const [scheda, setScheda] = useState<ListaScaletta>('principale')
  const [lunghezza, setLunghezza] = useState(() => Number(localStorage.getItem(CHIAVE_LUNGHEZZA) ?? 60))
  const voci = useMemo(() => tutte.filter((v) => v.lista === scheda), [tutte, scheda])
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
    const { data, error } = await supabase.from('scaletta').select('id, posizione, brano_id, versione_id, suonato_il, tipo, lista').order('posizione').order('id')
    if (error) setErrore(error.message)
    setTutte((data as VoceScaletta[]) ?? [])
  }, [])
  useRicaricaSu(['scaletta'], carica)

  const principali = tutte.filter((v) => v.lista === 'principale')
  const daSuonarePrincipale = principali.filter((v) => !v.suonato_il).length

  // All'apertura della scheda porta la lista al brano in onda (o al primo da suonare), una volta per scheda.
  const lista = useRef<HTMLOListElement>(null)
  const giaScorso = useRef<ListaScaletta | null>(null)
  useEffect(() => {
    if (giaScorso.current === scheda || !serata || !voci.length || !catalogo) return
    giaScorso.current = scheda
    const bersaglio = voci.find((v) => v.id === serata.scaletta_id) ?? voci.find((v) => !v.suonato_il)
    if (!bersaglio) return
    const el = lista.current?.querySelector(`[data-voce="${bersaglio.id}"]`)
    requestAnimationFrame(() => el?.scrollIntoView({ block: 'center' }))
  }, [serata, voci, catalogo, scheda])

  // La scheda segue la scaletta attiva quando la regia la cambia.
  const attiva = serata?.scaletta_attiva
  useEffect(() => {
    if (attiva) setScheda(attiva)
  }, [attiva])

  async function esegui(f: () => Promise<{ error: { message: string } | null } | void>) {
    setOccupato(true)
    const r = await f()
    setErrore(r && r.error ? r.error.message : null)
    setOccupato(false)
    carica()
  }

  async function leggiClassifica() {
    return supabase
      .from('classifica_brani').select('brano_id, punti, voti').gt('voti', 0)
      .order('punti', { ascending: false }).order('voti', { ascending: false })
  }

  // Intervallo: tutte le canzoni (votabili) che non sono nella principale; prima le votate in ordine di classifica.
  async function scriviIntervallo(classifica: string[], principale: Set<string>) {
    const canzoni = [...(catalogo?.brani.values() ?? [])].filter((b) => b.tipo === 'canzone' && b.votabile).map((b) => b.id)
    const ids = creaIntervallo(classifica, principale, canzoni)
    const canc = await supabase.from('scaletta').delete().eq('lista', 'intervallo')
    if (canc.error) return canc
    if (!ids.length) return { error: { message: 'Tutte le canzoni sono già nella principale: l\'intervallo è vuoto' } }
    return supabase.from('scaletta').insert(ids.map((id, i) => ({ brano_id: id, posizione: (i + 1) * 10, tipo: 'brano', lista: 'intervallo' })))
  }

  // Classifica del voto → scaletta principale (con un intervallo Dita ogni 3 brani) e scaletta dell'intervallo.
  // I brani già suonati restano, il resto si rifà in ordine di punti.
  async function creaDallaClassifica() {
    if (daSuonarePrincipale > 0 && !conferma) {
      setConferma(true)
      window.setTimeout(() => setConferma(false), 5000)
      return
    }
    setConferma(false)
    setScheda('principale')
    await esegui(async () => {
      if (!catalogo) return { error: { message: 'Catalogo non ancora caricato: riprova tra un attimo' } }
      const { data: classifica, error } = await leggiClassifica()
      if (error) return { error }
      const { data: dita } = await supabase.from('dita_stato').select('prossimo').eq('id', 1).single()
      const canc = await supabase.from('scaletta').delete().is('suonato_il', null).eq('lista', 'principale')
      if (canc.error) return canc
      const gia = principali.filter((v) => v.suonato_il)
      const suonati = new Set(gia.flatMap((v) => (v.brano_id ? [v.brano_id] : [])))
      const base = Math.max(0, ...gia.map((v) => v.posizione))
      const ordine = (classifica ?? []).map((c) => c.brano_id as string)
      let nuovi = ordine.filter((id) => !suonati.has(id))
      if (lunghezza > 0) nuovi = nuovi.slice(0, Math.max(0, lunghezza - suonati.size))
      if (!nuovi.length) return { error: { message: 'La classifica è vuota: nessuno ha ancora votato' } }
      const ditaRimaste = Math.max(0, NUMERO_DITA + 1 - (dita?.prossimo ?? 1))
      const righe = intercalaDita(nuovi, DITA_OGNI, ditaRimaste).map((v, i) => ({
        brano_id: v.tipo === 'brano' ? v.brano_id : null, tipo: v.tipo, lista: 'principale', posizione: base + (i + 1) * 10,
      }))
      const ins = await supabase.from('scaletta').insert(righe)
      if (ins.error) return ins
      return scriviIntervallo(ordine, new Set([...suonati, ...nuovi]))
    })
  }

  async function rigeneraIntervallo() {
    setScheda('intervallo')
    await esegui(async () => {
      if (!catalogo) return { error: { message: 'Catalogo non ancora caricato: riprova tra un attimo' } }
      const { data: classifica, error } = await leggiClassifica()
      if (error) return { error }
      const principale = new Set(principali.flatMap((v) => (v.brano_id ? [v.brano_id] : [])))
      return scriviIntervallo((classifica ?? []).map((c) => c.brano_id as string), principale)
    })
  }

  function cambiaLunghezza(n: number) {
    setLunghezza(n)
    localStorage.setItem(CHIAVE_LUNGHEZZA, String(n))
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

  async function aggiungi(branoId: string | null, dove: 'coda' | 'dopo') {
    const corrente = voci.findIndex((v) => v.id === serata?.scaletta_id)
    const voce = { brano_id: branoId, tipo: branoId ? 'brano' : 'dita', lista: scheda }
    await esegui(async () => {
      if (dove === 'dopo' && corrente >= 0) {
        const qui = voci[corrente].posizione
        const poi = voci[corrente + 1]?.posizione ?? qui + 20
        if (poi - qui >= 2) return supabase.from('scaletta').insert({ ...voce, posizione: Math.floor((qui + poi) / 2) })
        // Nessuno spazio: sposto avanti tutti quelli dopo.
        for (const v of voci.slice(corrente + 1)) {
          const r = await supabase.from('scaletta').update({ posizione: v.posizione + 10 }).eq('id', v.id)
          if (r.error) return r
        }
        return supabase.from('scaletta').insert({ ...voce, posizione: qui + 5 })
      }
      const ultima = voci.length ? voci[voci.length - 1].posizione : 0
      return supabase.from('scaletta').insert({ ...voce, posizione: ultima + 10 })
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

  function nomeAutomatica(b: Brano | undefined, versioni: Versione[]): string {
    const v = scegliVersione(versioni, b?.album_id)
    return v ? `Automatica: ${nomeVersione(v)}` : 'Automatica'
  }

  function nomeVersione(v: Versione): string {
    const album = catalogo?.album.get(v.album_id ?? '')?.titolo ?? 'senza album'
    return `${album} · ${v.tipo}${v.durata_s ? ` · ${formattaTempo(v.durata_s)}` : ''}`
  }

  return (
    <section className="pannello pannello-largo">
      <div className="riga spazio a-capo">
        <h2 className="sezione">Scaletta</h2>
        <button className={conferma ? 'pericolo' : 'primario'} disabled={occupato || !catalogo} onClick={creaDallaClassifica}>
          {conferma ? 'Sicuro? Rifà i brani non suonati' : 'Crea dalla classifica del voto'}
        </button>
      </div>
      <div className="riga a-capo">
        <span className="nota">Brani nella principale:</span>
        {LUNGHEZZE.map((n) => (
          <button key={n} className={lunghezza === n ? 'primario' : 'secondario'} onClick={() => cambiaLunghezza(n)}>{n || 'Tutti'}</button>
        ))}
      </div>
      <p className="nota">Crea la principale dai primi {lunghezza || 'tutti i'} brani votati con un intervallo 🖕 Dita ogni {DITA_OGNI} brani, e l'intervallo con tutte le altre canzoni (prima le votate rimaste fuori, poi le altre mescolate).</p>
      <SelettoreScaletta />
      <div className="schede-scaletta riga">
        {(['principale', 'intervallo'] as const).map((l) => (
          <button key={l} className={scheda === l ? 'primario' : 'secondario'} onClick={() => setScheda(l)}>
            {l === 'principale' ? 'Principale' : 'Intervallo'} ({tutte.filter((v) => v.lista === l && !v.suonato_il).length} da suonare)
            {serata?.scaletta_attiva === l ? ' 🔊' : ''}
          </button>
        ))}
      </div>
      {scheda === 'intervallo' && (
        <div className="riga spazio a-capo">
          <p className="nota">Per giochi, sigarette e cena: non tocca la principale né le Dita, versione live, niente intro; finita, ricomincia da capo.</p>
          <button className="secondario" disabled={occupato || !catalogo} onClick={rigeneraIntervallo}>↻ Rigenera l'intervallo</button>
        </div>
      )}
      {serata && (serata.voto_aperto && new Date(serata.voto_chiude_il) > new Date()) && (
        <p className="nota">Il voto è ancora aperto: puoi creare la scaletta adesso e rifarla dopo la chiusura.</p>
      )}
      <label>
        Aggiungi un brano
        <input value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca titolo o album" />
      </label>
      {scheda === 'principale' && (
        <div className="riga a-capo">
          <button className="secondario" disabled={occupato} onClick={() => aggiungi(null, 'dopo')}>🖕 Dita dopo il brano in onda</button>
          <button className="secondario" disabled={occupato} onClick={() => aggiungi(null, 'coda')}>🖕 Dita in coda</button>
        </div>
      )}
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
      {!voci.length && <p className="nota">Scaletta {scheda === 'principale' ? 'principale' : "dell'intervallo"} vuota. Creala dalla classifica o aggiungi brani a mano.</p>}
      <ol className="scaletta" ref={lista}>
        {voci.map((v, i) => {
          const b = catalogo?.brani.get(v.brano_id ?? '')
          const versioni = catalogo?.versioni.get(v.brano_id ?? '') ?? []
          const inOnda = serata?.scaletta_id === v.id
          return (
            <li key={v.id} data-voce={v.id} className={`${inOnda ? 'in-onda' : ''} ${v.suonato_il ? 'suonato' : ''}`}>
              <span className="numero">{inOnda ? '🔊' : v.suonato_il ? '✓' : i + 1}</span>
              <div className="voce">
                <strong>{v.tipo === 'dita' ? '🖕 Intervallo Dita' : b?.titolo ?? v.brano_id}</strong>
                {v.tipo === 'dita' ? (
                  <small className="nota">Il prossimo Dito non ancora suonato (recap: scheda 🖕)</small>
                ) : versioni.length > 1 ? (
                  <select value={v.versione_id ?? ''} onChange={(e) => esegui(async () =>
                    supabase.from('scaletta').update({ versione_id: e.target.value ? Number(e.target.value) : null }).eq('id', v.id))}>
                    <option value="">{nomeAutomatica(b, versioni)}</option>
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
        <button className="secondario" disabled={occupato} onClick={() => esegui(async () => supabase.from('scaletta').update({ suonato_il: null }).eq('lista', scheda).not('suonato_il', 'is', null))}>
          Segna tutto come non suonato
        </button>
      )}
    </section>
  )
}
