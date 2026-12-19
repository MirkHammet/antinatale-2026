import { useState } from 'react'
import { GIOCHI_OSPITE } from '../giochi/registro'
import { useSerata } from '../../comune/usaDati'

// Elenco dei giochi registrati in src/ospiti/giochi/registro.ts; apre da solo il gioco attivo della serata.
export default function Giochi() {
  const serata = useSerata()
  const [scelto, setScelto] = useState<string | null>(null)
  // gioco_attivo può valere anche uno spettacolo della TV (pagelle, dashboard, ultima_cena): qui conta solo
  // se è un gioco degli ospiti. Il torneo è sia spettacolo TV sia scheda (sola lettura) per gli ospiti.
  const attivo = GIOCHI_OSPITE.some((g) => g.id === serata?.gioco_attivo) ? serata!.gioco_attivo : null
  const id = scelto ?? attivo ?? GIOCHI_OSPITE[0]?.id ?? null
  const gioco = GIOCHI_OSPITE.find((g) => g.id === id)

  if (!GIOCHI_OSPITE.length) {
    return (
      <section>
        <h2 className="sezione">Giochi della serata</h2>
        <p className="vuoto marker">Trombola, Squizz e Rota del Porcoddio si accendono sabato.</p>
      </section>
    )
  }
  return (
    <section>
      <div className="chip-riga" style={{ marginBottom: 12 }}>
        {GIOCHI_OSPITE.map((g) => (
          <button key={g.id} className={`chip ${g.id === id ? 'attivo' : ''}`} onClick={() => setScelto(g.id)}>
            {g.nome}{serata?.gioco_attivo === g.id ? ' 🔴' : ''}
          </button>
        ))}
      </div>
      {gioco && <gioco.Componente />}
    </section>
  )
}
