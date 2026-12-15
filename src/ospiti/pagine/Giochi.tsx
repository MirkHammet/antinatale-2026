import { useState } from 'react'
import { GIOCHI_OSPITE } from '../giochi/registro'
import { useSerata } from '../../comune/usaDati'

// Elenco dei giochi registrati in src/ospiti/giochi/registro.ts; apre da solo il gioco attivo della serata.
export default function Giochi() {
  const serata = useSerata()
  const [scelto, setScelto] = useState<string | null>(null)
  const id = scelto ?? serata?.gioco_attivo ?? GIOCHI_OSPITE[0]?.id ?? null
  const gioco = GIOCHI_OSPITE.find((g) => g.id === id)

  if (!GIOCHI_OSPITE.length) {
    return (
      <section>
        <h2 className="sezione">Giochi della serata</h2>
        <p className="vuoto marker">Tombola Antinatale, quiz e ruota della fortuna si accendono sabato.</p>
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
