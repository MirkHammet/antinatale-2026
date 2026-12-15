// La domanda di "completa il verso" arriva come "Titolo\nverso\n…": titolo piccolo, verso grande.
export default function DomandaVerso({ testo, className }: { testo: string; className?: string }) {
  const [titolo, ...resto] = testo.split('\n')
  return (
    <div className={className}>
      <div className="domanda-titolo marker">{titolo}</div>
      <div className="domanda-verso">{resto.join('\n')}</div>
    </div>
  )
}
