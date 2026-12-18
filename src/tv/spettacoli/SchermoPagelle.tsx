import { useEffect, useState } from 'react'
import { urlFacce } from '../../comune/grafica'
import { caricaPagelle, useSpettacolo, type Pagella } from '../../comune/spettacoli'
import './spettacoli.css'

// Pagelle in TV (serata.gioco_attivo = 'pagelle'): passo 0 = copertina, 1..n = un profilo per volta
// in ordine di biglietto, n+1 = chiusura. Avanti e indietro li comanda la regia.
export default function SchermoPagelle() {
  const sp = useSpettacolo()
  const [pagelle, setPagelle] = useState<Pagella[] | null>(null)
  const [facce, setFacce] = useState<Record<string, string>>({})

  useEffect(() => {
    caricaPagelle().then((p) => {
      setPagelle(p)
      urlFacce(p.map((x) => x.foto_path ?? '')).then(setFacce)
    })
  }, [sp?.aggiornato_il])

  if (!pagelle || !sp) return <div className="schermo-centrale"><p className="marker">Preparo le pagelle...</p></div>
  const passo = Math.max(0, Math.min(sp.passo, pagelle.length + 1))

  if (passo === 0) {
    return (
      <div className="tv-spett tv-pagelle-copertina">
        <p className="marker tv-spett-sopra">Scrutinio di fine anno · Antinatale 2026</p>
        <h1 className="titolo-bangers tv-spett-titolone">LE PAGELLE</h1>
        <p className="anton tv-spett-sotto">{pagelle.length} peccatori sotto esame. Nessuno verrà promosso.</p>
      </div>
    )
  }
  if (passo > pagelle.length) {
    return (
      <div className="tv-spett tv-pagelle-copertina">
        <h1 className="titolo-bangers tv-spett-titolone">BOCCIATI TUTTI</h1>
        <p className="anton tv-spett-sotto">Si ripete l'anno. Ci vediamo all'Antinatale 2027.</p>
      </div>
    )
  }

  const p = pagelle[passo - 1]
  const foto = p.foto_path ? facce[p.foto_path] : undefined
  const n = p.voto_numero
  const classe = n == null ? 'assurdo' : n >= 8 ? 'alto' : n >= 6 ? 'medio' : 'basso'
  return (
    <div className="tv-spett tv-pagella" key={p.profilo_id}>
      <div className="tv-pagella-faccia">
        {foto ? <img src={foto} alt="" /> : <div className="tv-pagella-vuota">😈</div>}
        {p.numero != null && <span className="tv-pagella-numero anton">#{p.numero}</span>}
      </div>
      <div className="tv-pagella-testo">
        <h1 className="titolo-bangers tv-pagella-nome">{p.nome}</h1>
        {p.soprannome && <p className="marker tv-pagella-soprannome">“{p.soprannome}”</p>}
        <div className={`tv-pagella-voto voto-${classe}`}>
          <span className="tv-pagella-voto-etichetta anton">VOTO</span>
          <span className="tv-pagella-voto-valore titolo-bangers">{p.voto}</span>
        </div>
        <p className="tv-pagella-commento">{p.commento}</p>
      </div>
      <p className="tv-spett-contatore anton">{passo} / {pagelle.length}</p>
    </div>
  )
}
