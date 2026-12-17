// Testo della domanda del round.
// "Completa il verso" arriva come "Titolo\nverso\n…": titolo piccolo, verso grande.
// "Domanda da veri fan" (tipo lore) è una domanda scritta: tutta grande.
export default function DomandaVerso({ testo, tipo, className }: { testo: string; tipo?: string; className?: string }) {
  if (tipo === 'lore') {
    return <div className={className}><div className="domanda-verso">{testo}</div></div>
  }
  const [titolo, ...resto] = testo.split('\n')
  return (
    <div className={className}>
      <div className="domanda-titolo marker">{titolo}</div>
      <div className="domanda-verso">{resto.join('\n')}</div>
    </div>
  )
}
