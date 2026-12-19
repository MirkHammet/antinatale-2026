import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useRicaricaSu } from '../../comune/usaDati'
import {
  ICONE_CATEGORIA, NOME_PREMIO, TESTO_STATO, TIPI_PREMIO, nomeDi, ora, useNuoviPremi, useTombola, type Premio,
} from '../../comune/tombola'
import { SchedaGadget, gadgetValido } from '../../comune/Gadget'
import './tombola-tv.css'

type Conteggio = { profilo_id: string; segnata_il: string | null; posizione: number; profili: { nome: string; soprannome: string | null } | null }
type Vicino = { id: string; nome: string; totale: number; rigaMax: number }

// Schermata TV della tombola: premi con i vincitori, chi è più vicino, registro che scorre, annunci a tutto schermo.
export default function SchermoTombola() {
  const { stato, valori, premi, registro, caricato } = useTombola(9)
  const [vicini, setVicini] = useState<Vicino[]>([])
  const [annuncio, setAnnuncio] = useState<Premio | null>(null)
  const coda = useRef<Premio[]>([])

  const partita = stato?.partita
  const caricaVicini = useCallback(async () => {
    if (!partita) return
    const { data } = await supabase
      .from('tombola_caselle')
      .select('profilo_id, segnata_il, posizione, profili (nome, soprannome)')
      .eq('partita', partita)
    const per = new Map<string, { nome: string; righe: number[] }>()
    for (const c of (data as unknown as Conteggio[]) ?? []) {
      const p = per.get(c.profilo_id) ?? { nome: nomeDi(c.profili), righe: [0, 0, 0] }
      if (c.segnata_il) p.righe[Math.floor(c.posizione / 5)]++
      per.set(c.profilo_id, p)
    }
    setVicini(
      [...per.entries()]
        .map(([id, p]) => ({ id, nome: p.nome, totale: p.righe.reduce((a, b) => a + b, 0), rigaMax: Math.max(...p.righe) }))
        .sort((a, b) => b.totale - a.totale || b.rigaMax - a.rigaMax)
        .slice(0, 8),
    )
  }, [partita])
  useRicaricaSu(['tombola_caselle'], caricaVicini, [caricaVicini])

  // Gli annunci arrivano in coda, uno dopo l'altro, 8 secondi ciascuno.
  useNuoviPremi(premi, caricato, (p) => {
    coda.current.push(p)
    setAnnuncio((a) => a ?? coda.current.shift() ?? null)
  })
  useEffect(() => {
    if (!annuncio) return
    const t = window.setTimeout(() => setAnnuncio(coda.current.shift() ?? null), 8000)
    return () => window.clearTimeout(t)
  }, [annuncio])

  if (!stato) return null
  return (
    <div className="tv-tombola">
      <header>
        <h1 className="titolo-bangers">TROMBOLA ANTINATALE</h1>
        <p className={`tv-stato ${stato.stato}`}>{TESTO_STATO[stato.stato]}</p>
      </header>

      <div className="tv-colonne">
        <section className="tv-premi">
          {TIPI_PREMIO.map((t) => {
            const p = premi.find((x) => x.tipo === t)
            const v = valori.find((x) => x.tipo === t)
            const g = gadgetValido(p?.gadget)
            return (
              <div key={t} className={`tv-premio ${p ? 'vinto' : ''}`}>
                <span className="tipo">{NOME_PREMIO[t]}</span>
                <span className="chi">
                  {p ? nomeDi(p.profili) : 'in palio'}
                  {g ? <em> · 🎁 {g.ruota_premi?.etichetta ?? g.ruota_premi?.nome}</em> : !p && v?.gadget ? <em> + 🎁 gadget</em> : null}
                </span>
                <span className="pt">{p?.punti ?? v?.punti ?? '?'} pt</span>
              </div>
            )
          })}
        </section>

        <section className="tv-vicini">
          <h2 className="anton">Chi è più vicino</h2>
          {vicini.length === 0 && <p className="marker">Nessuna cartella ancora</p>}
          {vicini.map((v) => (
            <div key={v.id} className="tv-vicino">
              <span className="nome">{v.nome}</span>
              <span className="barra"><span style={{ width: `${(v.totale / 15) * 100}%` }} /></span>
              <span className="num">{v.totale}/15 · {v.rigaMax} in una riga</span>
            </div>
          ))}
        </section>
      </div>

      <section className="tv-registro">
        {registro.map((r) => (
          <span key={`${r.profilo_id}-${r.posizione}`}>
            <b>{ora(r.segnata_il)}</b> {nomeDi(r.profili)}: {ICONE_CATEGORIA[r.tombola_voci?.categoria ?? '']} {r.tombola_voci?.testo}
          </span>
        ))}
      </section>

      {annuncio && (
        <div className="tv-annuncio" key={`${annuncio.tipo}-${annuncio.creato_il}`}>
          <div className="titolo-bangers grande">{NOME_PREMIO[annuncio.tipo].toUpperCase()}!</div>
          <div className="anton chi">{nomeDi(annuncio.profili)}</div>
          <div className="marker">+{annuncio.punti} punti{annuncio.tombola_voci ? ` con «${annuncio.tombola_voci.testo}»` : ''}</div>
          {gadgetValido(annuncio.gadget) && (
            <div className="tv-annuncio-gadget"><SchedaGadget gadget={annuncio.gadget!} grande titolo="Si porta a casa" /></div>
          )}
        </div>
      )}
    </div>
  )
}
