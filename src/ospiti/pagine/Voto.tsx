import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useSerata } from '../../comune/usaDati'
import { useSessione } from '../../comune/sessione'
import type { Peso } from '../../comune/tipi'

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

export default function Voto() {
  const { profilo } = useSessione()
  const serata = useSerata()
  const [brani, setBrani] = useState<BranoVoto[]>([])
  const [voti, setVoti] = useState<Record<string, Peso>>({})
  const [filtro, setFiltro] = useState<(typeof GRUPPI)[number]>('Tutti')
  const [cerca, setCerca] = useState('')
  const [avviso, setAvviso] = useState<string | null>(null)
  const [occupato, setOccupato] = useState(false)

  const caricaVoti = useCallback(async () => {
    const { data } = await supabase.from('voti').select('brano_id, peso').eq('profilo_id', profilo!.id)
    setVoti(Object.fromEntries((data ?? []).map((v) => [v.brano_id, v.peso as Peso])))
  }, [profilo])

  useEffect(() => {
    supabase
      .from('brani')
      .select('id, titolo, gruppo, gruppi, anno, traccia, album:album_id (id, titolo, anno)')
      .eq('votabile', true)
      .then(({ data }) => setBrani((data as unknown as BranoVoto[]) ?? []))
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
    return { oro: v.filter((p) => p === 5).length, argento: v.filter((p) => p === 3).length, totale: v.length }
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

  async function premi(branoId: string, tipo: Peso) {
    if (!aperto || occupato) return
    const attuale = voti[branoId] ?? 0
    let errore = null
    setOccupato(true)
    try {
      if (tipo === 1) {
        errore = await scrivi(branoId, attuale === 1 ? 0 : 1)
      } else if (tipo === 3) {
        if (attuale === 3) errore = await scrivi(branoId, 1)
        else if (conta.argento >= 3) setAvviso('Hai già usato i 3 argenti: toglilo da un altro brano')
        else errore = await scrivi(branoId, 3)
      } else {
        if (attuale === 5) errore = await scrivi(branoId, 1)
        else {
          const vecchioOro = Object.entries(voti).find(([, p]) => p === 5)?.[0]
          if (vecchioOro) errore = await scrivi(vecchioOro, 1)
          if (!errore) errore = await scrivi(branoId, 5)
          if (!errore && vecchioOro) setAvviso('Preservativo d’oro spostato')
        }
      }
      if (errore) setAvviso(errore.message.includes('argento') ? 'Hai già usato i 3 argenti' : 'Voto non salvato, riprova')
    } finally {
      await caricaVoti()
      setOccupato(false)
    }
  }

  const chiude = serata ? new Date(serata.voto_chiude_il) : null

  return (
    <section>
      <h2 className="sezione">Vota la setlist</h2>
      <p className="chiusura">
        {aperto && chiude
          ? `Si vota fino a ${chiude.toLocaleString('it-IT', { weekday: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' })}. Il voto è segreto.`
          : 'Il voto è chiuso: la scaletta è decisa.'}
      </p>
      <div className="contatori">
        <div className="contatore oro">{1 - conta.oro} / 1<small>oro, vale 5</small></div>
        <div className="contatore argento">{3 - conta.argento} / 3<small>argento, vale 3</small></div>
        <div className="contatore base">{conta.totale}<small>brani votati</small></div>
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
              <div key={b.id} className={`brano ${p ? 'votato' : ''}`}>
                <div>
                  <div className="titolo">{b.titolo}</div>
                  <div className="info">{b.gruppo}</div>
                </div>
                <div className="pulsanti-voto">
                  <button className={`pv ${p >= 1 ? 'si base' : ''}`} disabled={!aperto} aria-pressed={p >= 1} onClick={() => premi(b.id, 1)} title="Preservativo, vale 1">+1</button>
                  <button className={`pv ${p === 3 ? 'si argento' : ''}`} disabled={!aperto} aria-pressed={p === 3} onClick={() => premi(b.id, 3)} title="Argento, vale 3">ARG</button>
                  <button className={`pv ${p === 5 ? 'si oro' : ''}`} disabled={!aperto} aria-pressed={p === 5} onClick={() => premi(b.id, 5)} title="Oro, vale 5">ORO</button>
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
