import { useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useSerata } from '../../comune/usaDati'

type Corrente = { titolo: string; gruppo: string; album: string | null; testo: string | null }

// Testo del brano in riproduzione: arriva da solo quando la regia cambia brano.
export default function Live() {
  const serata = useSerata()
  const [corrente, setCorrente] = useState<Corrente | null>(null)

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
      let testoId: string | null = b?.testo_id ?? null
      if (serata.versione_id) {
        const { data: v } = await supabase.from('versioni').select('testo_id').eq('id', serata.versione_id).single()
        testoId = v?.testo_id ?? testoId
      }
      const testo = testoId ? (await supabase.from('testi').select('testo').eq('id', testoId).single()).data?.testo ?? null : null
      if (vivo && b) {
        const album = (b.album as unknown as { titolo: string } | null)?.titolo ?? null
        setCorrente({ titolo: b.titolo, gruppo: b.gruppo, album, testo })
        window.scrollTo({ top: 0 })
      }
    })()
    return () => {
      vivo = false
    }
  }, [serata?.brano_id, serata?.versione_id, serata?.media_tipo])

  if (!serata) return <p className="vuoto">Carico...</p>
  if (serata.media_tipo === 'proiezione') return <p className="vuoto marker">Silenzio in sala: si guarda la proiezione!</p>
  if (!corrente) return <p className="vuoto marker">Ancora niente in riproduzione. Il testo del brano apparirà qui. Attenzione alle bestemmie subliminali.</p>

  return (
    <section>
      <h2 className="sezione">{corrente.titolo}</h2>
      <p className="nota">{corrente.gruppo}{corrente.album ? ` · ${corrente.album}` : ''}</p>
      {corrente.testo ? <div className="testo-brano">{corrente.testo}</div> : <p className="vuoto">Per questo brano non c’è il testo: improvvisa.</p>}
    </section>
  )
}
