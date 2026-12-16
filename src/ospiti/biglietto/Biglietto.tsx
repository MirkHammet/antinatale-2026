import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { toBlob } from 'html-to-image'
import { useSessione } from '../../comune/sessione'
import { urlFacce, urlGrafica } from '../../comune/grafica'
import { ARRIVI, useMiaPresenza, type Bevanda } from '../../comune/presenze'
import {
  APERTURA, BATTUTA, DATA_BREVE, INGRESSO, LUOGO, SETTORE,
  codiceStampato, numeroBiglietto, useMioBiglietto, useQr,
} from '../../comune/biglietti'
import './biglietto.css'

const BEVANDE_BREVI: Record<Bevanda, string> = { sbibbo: 'Sbibbo', yuno_bianco: 'Y u no bianco', yuno_rosso: 'Y u no rosso' }

// Il biglietto è disegnato a misura fissa e poi scalato per stare tutto in una schermata, su qualsiasi telefono.
const LARGHEZZA = 360
const ALTEZZA = 680

function useImmagine(nome: string) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    urlGrafica(nome).then(setUrl)
  }, [nome])
  return url
}

export function Biglietto({ chiudi }: { chiudi: () => void }) {
  const { profilo } = useSessione()
  const { caricato, biglietto, totale } = useMioBiglietto(profilo?.id)
  const { presenza } = useMiaPresenza(profilo?.id)
  const qr = useQr(biglietto?.codice)
  const logo = useImmagine('logo.png')
  const mascotte = useImmagine('mascotte.jpg')
  const angelo = useImmagine('angelo.png')
  const [foto, setFoto] = useState<string | null>(null)
  const [scala, setScala] = useState(1)
  const [salvo, setSalvo] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  const carta = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (profilo?.foto_path) urlFacce([profilo.foto_path]).then((m) => setFoto(m[profilo.foto_path!] ?? null))
    else setFoto(null)
  }, [profilo?.foto_path])

  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    const misura = () => {
      // clientWidth/Height comprendono il padding dell'area: va tolto, altrimenti la carta esce dal bordo
      const st = getComputedStyle(el)
      const w = el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight)
      const h = el.clientHeight - parseFloat(st.paddingTop) - parseFloat(st.paddingBottom)
      setScala(Math.min(w / LARGHEZZA, h / ALTEZZA, 1.4))
    }
    misura()
    const oss = new ResizeObserver(misura)
    oss.observe(el)
    return () => oss.disconnect()
  }, [])

  async function salvaImmagine() {
    if (!carta.current || !biglietto) return
    setSalvo(true)
    try {
      const opzioni = { pixelRatio: 3, cacheBust: false, style: { transform: 'none' } }
      // Safari a volte non disegna le immagini al primo giro: il primo serve a caricarle.
      await toBlob(carta.current, opzioni).catch(() => null)
      const blob = await toBlob(carta.current, opzioni)
      if (!blob) throw new Error('immagine')
      const nome = `biglietto-antinatale-2026-${numeroBiglietto(biglietto.numero)}.png`
      const file = new File([blob], nome, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Biglietto Antinatale 2026' }).catch(() => undefined)
      } else {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = nome
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      }
    } catch {
      alert('Immagine non salvata: fai uno screenshot, porco il clero.')
    }
    setSalvo(false)
  }

  const arrivo = ARRIVI.find((a) => a.id === presenza?.arrivo)?.breve.toUpperCase() ?? '—'
  const consumazione = presenza?.bevande.length ? presenza.bevande.map((b) => BEVANDE_BREVI[b]).join(' + ').toUpperCase() : '—'

  return createPortal(
    <div className="foglio-biglietto" role="dialog" aria-modal="true" aria-label="Il tuo biglietto">
      <div className="biglietto-barra">
        <button className="biglietto-indietro" onClick={chiudi}>‹ Profilo</button>
        {biglietto && (
          <button className="biglietto-salva" onClick={salvaImmagine} disabled={salvo}>
            {salvo ? 'Preparo...' : 'Salva immagine'}
          </button>
        )}
      </div>
      <div className="biglietto-area" ref={area}>
        {!caricato && <p className="marker">Stampo il biglietto...</p>}
        {caricato && !biglietto && (
          <div className="scheda biglietto-vuoto">
            <p className="marker">Niente biglietto senza conferma.</p>
            <p>Il biglietto arriva quando confspermi la tua presenza anale dal profilo.</p>
          </div>
        )}
        {biglietto && profilo && (
          <div className="biglietto-scala" style={{ width: LARGHEZZA * scala, height: ALTEZZA * scala }}>
            <div className="biglietto-carta" ref={carta} style={{ width: LARGHEZZA, height: ALTEZZA, transform: `scale(${scala})` }}>
              {mascotte && <img className="bc-sfondo" src={mascotte} alt="" crossOrigin="anonymous" />}
              <div className="bc-dentro">
                <div className="bc-testa">
                  {logo && <img className="bc-logo" src={logo} alt="Prophilax" crossOrigin="anonymous" />}
                  <div className="bc-titolo">ANTINATALE<small>2026</small></div>
                  <div className="bc-timbro">IV EDIZIONE</div>
                  {angelo && <img className="bc-angelo" src={angelo} alt="" crossOrigin="anonymous" />}
                </div>
                <div className="bc-chi">
                  <div className="bc-foto">
                    {foto ? <img src={foto} alt="" crossOrigin="anonymous" /> : <span>faccia<br />brutta<br />qui</span>}
                  </div>
                  <div>
                    <div className="bc-nome">{profilo.nome}</div>
                    {profilo.soprannome && <div className="bc-soprannome">“{profilo.soprannome}”</div>}
                  </div>
                </div>
                <div className="bc-riga" />
                <Campo etichetta="SETTORE" valore={SETTORE} oro grande />
                <div className="bc-centro">
                  <div className="bc-colonna">
                    <Campo etichetta="DATA" valore={DATA_BREVE} />
                    <Campo etichetta="APERTURA" valore={APERTURA} />
                    <Campo etichetta="LUOGO" valore={LUOGO} />
                  </div>
                  <div className="bc-qr" dangerouslySetInnerHTML={{ __html: qr ?? '' }} />
                  <div className="bc-colonna">
                    <Campo etichetta="FILA" valore={biglietto.fila} />
                    <Campo etichetta="POSTO" valore={biglietto.posto.toUpperCase()} />
                    <Campo etichetta="BIGLIETTO" valore={`${numeroBiglietto(biglietto.numero)}${totale ? `/${totale}` : ''}`} />
                  </div>
                </div>
                <div className="bc-codice">{codiceStampato(biglietto.numero)}</div>
                <div className="bc-riga" />
                <Campo etichetta="INGRESSO" valore={INGRESSO} oro />
                <div className="bc-due">
                  <Campo etichetta="ARRIVO" valore={arrivo} />
                  <Campo etichetta="CONSUMAZIONE INCLUSA" valore={consumazione} />
                </div>
                <div className="bc-piede">{BATTUTA}<br /><span>Special guest San Culamo</span></div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

function Campo({ etichetta, valore, oro, grande }: { etichetta: string; valore: string; oro?: boolean; grande?: boolean }) {
  return (
    <div className={`bc-campo${grande ? ' grande' : ''}`}>
      <i>{etichetta}</i>
      <b className={oro ? 'bc-oro' : undefined}>{valore}</b>
    </div>
  )
}
