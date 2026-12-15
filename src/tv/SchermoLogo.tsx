import { useEffect, useState } from 'react'
import { urlGrafica } from '../comune/grafica'

// Schermata di attesa: logo e titolo della serata.
export default function SchermoLogo() {
  const [logo, setLogo] = useState<string | null>(null)
  useEffect(() => {
    urlGrafica('logo.png').then(setLogo)
  }, [])
  return (
    <div className="tv-logo">
      {logo && <img src={logo} alt="" />}
      <h1 className="titolo-bangers tv-titolo-grande">ANTINATALE<br /><span className="anno">2026</span></h1>
      <p className="marker">IV edizione · omaggio ai Prophilax</p>
    </div>
  )
}
