import { useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useSerata } from '../../comune/usaDati'
import { numeroDito } from '../../comune/versioni'
import TestoCanzone from '../../comune/TestoCanzone'
import TestoDita, { type TestoDito } from '../../comune/TestoDita'
import { useBestemmie } from '../../comune/subliminali'

type Corrente = {
  titolo: string
  gruppo: string
  album: string | null
  testo: string | null
  /** Id del testo: seme delle bestemmie subliminali. */
  testoId: string | null
  /** Durante le Dita: Dito in riproduzione e testi dal primo fino a quello arrivato. */
  dita: { numero: number; testi: TestoDito[] } | null
}

// Testi cumulativi delle Dita: dal Dito 1 fino a dita_stato.fino_a (o al Dito in corso).
async function caricaDita(numero: number): Promise<TestoDito[]> {
  const { data: st } = await supabase.from('dita_stato').select('fino_a').eq('id', 1).single()
  const fino = Math.max(numero, st?.fino_a ?? numero)
  const ids = Array.from({ length: fino }, (_, i) => `dito-${i + 1}`)
  const { data: brani } = await supabase.from('brani').select('id, testo_id').in('id', ids)
  const idTesti = ((brani as { id: string; testo_id: string | null }[]) ?? []).map((b) => b.testo_id).filter((x): x is string => !!x)
  const { data: testi } = idTesti.length ? await supabase.from('testi').select('id, testo').in('id', idTesti) : { data: [] }
  const perTesto = new Map(((testi as { id: string; testo: string }[]) ?? []).map((t) => [t.id, t.testo]))
  const perBrano = new Map(((brani as { id: string; testo_id: string | null }[]) ?? []).map((b) => [b.id, perTesto.get(b.testo_id ?? '') ?? null]))
  return ids.map((id, i) => ({ numero: i + 1, testo: perBrano.get(id) ?? null }))
}

// Testo del brano in riproduzione: arriva da solo quando la regia cambia brano.
export default function Live() {
  const serata = useSerata()
  const [corrente, setCorrente] = useState<Corrente | null>(null)
  const bestemmie = useBestemmie()

  useEffect(() => {
    if (!serata?.brano_id || serata.media_tipo !== 'brano') {
      setCorrente(null)
      return
    }
    let vivo = true
    ;(async () => {
      const { data: b } = await supabase
        .from('brani')
        .select('titolo, gruppo, testo_id, album:album_id (titolo)')
        .eq('id', serata.brano_id!)
        .single()
      const numero = numeroDito(serata.brano_id)
      const dita = numero ? { numero, testi: await caricaDita(numero) } : null
      let testoId: string | null = b?.testo_id ?? null
      if (serata.versione_id) {
        const { data: v } = await supabase.from('versioni').select('testo_id').eq('id', serata.versione_id).single()
        testoId = v?.testo_id ?? testoId
      }
      const testo = !dita && testoId ? (await supabase.from('testi').select('testo').eq('id', testoId).single()).data?.testo ?? null : null
      if (vivo && b) {
        const album = (b.album as unknown as { titolo: string } | null)?.titolo ?? null
        setCorrente({ titolo: b.titolo, gruppo: b.gruppo, album, testo, testoId, dita })
        if (!dita) window.scrollTo({ top: 0 })
      }
    })()
    return () => {
      vivo = false
    }
  }, [serata?.brano_id, serata?.versione_id, serata?.media_tipo, serata?.iniziato_il])

  if (!serata) return <p className="vuoto">Carico...</p>
  if (serata.media_tipo === 'proiezione') return <p className="vuoto marker">Silenzio in sala: si guarda la proiezione!</p>
  if (!corrente) return <p className="vuoto marker">Ancora niente in riproduzione. Il testo del brano apparirà qui. Attenzione alle bestemmie subliminali.</p>

  if (corrente.dita) {
    return (
      <section>
        <h2 className="sezione">Dita dei San Culamo</h2>
        <p className="nota">{corrente.titolo} · {corrente.gruppo}{corrente.album ? ` · ${corrente.album}` : ''}</p>
        <TestoDita testi={corrente.dita.testi} numero={corrente.dita.numero} />
      </section>
    )
  }

  return (
    <section>
      <h2 className="sezione">{corrente.titolo}</h2>
      <p className="nota">{corrente.gruppo}{corrente.album ? ` · ${corrente.album}` : ''}</p>
      {corrente.testo ? <TestoCanzone testo={corrente.testo} className="testo-brano"
        subliminale={corrente.testoId ? { seme: corrente.testoId, bestemmie } : undefined} /> : <p className="vuoto">Per questo brano non c’è il testo: improvvisa.</p>}
    </section>
  )
}
