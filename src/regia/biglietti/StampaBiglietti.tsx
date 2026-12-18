import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'
import { supabase } from '../../comune/supabase'
import { urlFacce, urlGrafica } from '../../comune/grafica'
import { ARRIVI, type Bevanda, type Presenza } from '../../comune/presenze'
import {
  APERTURA, BATTUTA, DATA_LUNGA, INGRESSO, LUOGO, SETTORE,
  codiceStampato, numeroBiglietto, urlIngresso, type Biglietto,
} from '../../comune/biglietti'

type Persona = { id: string; nome: string; soprannome: string | null; foto_path: string | null }

const BEVANDE_BREVI: Record<Bevanda, string> = { sbibbo: 'Sbibbo', yuno_bianco: 'Y u no bianco', yuno_rosso: 'Y u no rosso' }

// Biglietti fisici: 20 × 7,5 cm con tagliando di controllo, tre per foglio A4, pronti da plastificare.
export default function StampaBiglietti({ biglietti, persone, chiudi }: {
  biglietti: Biglietto[]
  persone: Map<string, Persona>
  chiudi: () => void
}) {
  const [grafica, setGrafica] = useState<{ logo: string | null; mascotte: string | null; angelo: string | null }>({ logo: null, mascotte: null, angelo: null })
  const [presenze, setPresenze] = useState<Map<string, Presenza>>(new Map())
  const [facce, setFacce] = useState<Record<string, string>>({})
  const [qr, setQr] = useState<Record<string, string>>({})

  useEffect(() => {
    Promise.all([urlGrafica('logo.png'), urlGrafica('mascotte.jpg'), urlGrafica('angelo.png')])
      .then(([logo, mascotte, angelo]) => setGrafica({ logo, mascotte, angelo }))
    supabase.from('presenze').select('*').then(({ data }) =>
      setPresenze(new Map(((data as Presenza[]) ?? []).map((p) => [p.profilo_id, p]))))
  }, [])

  useEffect(() => {
    urlFacce(biglietti.map((b) => persone.get(b.profilo_id)?.foto_path ?? '')).then(setFacce)
    Promise.all(biglietti.map(async (b) =>
      [b.codice, await QRCode.toString(urlIngresso(b.codice), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })] as const,
    )).then((coppie) => setQr(Object.fromEntries(coppie)))
  }, [biglietti, persone])

  const fogli: Biglietto[][] = []
  for (let i = 0; i < biglietti.length; i += 3) fogli.push(biglietti.slice(i, i + 3))

  return createPortal(
    <div className="stampa-biglietti">
      <div className="stampa-comandi">
        <button className="secondario" onClick={chiudi}>‹ Torna alla regia</button>
        <span>{biglietti.length} biglietti su {fogli.length} fogli A4. Nella finestra di stampa attiva “Grafica di sfondo” e scala 100%.</span>
        <button className="primario" onClick={() => window.print()}>🖨️ Stampa</button>
      </div>
      {fogli.map((foglio, i) => (
        <div className="stampa-foglio" key={i}>
          {foglio.map((b) => {
            const p = persone.get(b.profilo_id)
            const pr = presenze.get(b.profilo_id)
            const foto = p?.foto_path ? facce[p.foto_path] : undefined
            const arrivo = ARRIVI.find((a) => a.id === pr?.arrivo)?.breve.toUpperCase() ?? '—'
            const consumazione = pr?.bevande.length ? pr.bevande.map((x) => BEVANDE_BREVI[x]).join(' + ').toUpperCase() : '—'
            return (
              <div className="bf-taglio" key={b.codice}>
                <div className="bf">
                  <div className="bf-corpo">
                    {grafica.mascotte && <img className="bf-mascotte" src={grafica.mascotte} alt="" />}
                    {grafica.logo && <img className="bf-logo" src={grafica.logo} alt="" />}
                    <div className="bf-titolo">ANTINATALE<small>2026</small></div>
                    <div className="bf-timbro">IV EDIZIONE</div>
                    <div className="bf-guest">special guest<b>SAN CULAMO</b></div>
                    {grafica.angelo && <img className="bf-angelo" src={grafica.angelo} alt="" />}
                    <div className="bf-destra">
                      <div className="bf-chi">
                        <div className="bf-foto">{foto ? <img src={foto} alt="" /> : <span>faccia<br />brutta<br />qui</span>}</div>
                        <div>
                          <div className="bf-et">INTESTATO A</div>
                          <div className="bf-nome">{p?.nome ?? '?'}</div>
                          {p?.soprannome && <div className="bf-soprannome">“{p.soprannome}”</div>}
                        </div>
                      </div>
                      <div className="bf-griglia">
                        <Campo e="SETTORE" v={SETTORE} oro />
                        <Campo e="FILA" v={b.fila} />
                        <Campo e="POSTO" v={b.posto.toUpperCase()} />
                        <Campo e="DATA" v={DATA_LUNGA} />
                        <Campo e="APERTURA" v={APERTURA} />
                        <Campo e="LUOGO" v={LUOGO} />
                        <Campo e="INGRESSO" v={INGRESSO} oro largo />
                        <Campo e="ARRIVO · CONSUMAZIONE INCLUSA" v={`${arrivo} · ${consumazione}`} largo />
                      </div>
                    </div>
                    <div className="bf-piede">{BATTUTA}</div>
                  </div>
                  <div className="bf-tagliando">
                    <div className="bf-tagliando-titolo">TAGLIANDO DI CONTROLLO</div>
                    <div className="bf-qr" dangerouslySetInnerHTML={{ __html: qr[b.codice] ?? '' }} />
                    <div className="bf-numero">N. {numeroBiglietto(b.numero)}/{biglietti.length}</div>
                    <div className="bf-codice">{codiceStampato(b.numero)}</div>
                    <div className="bf-tagliando-nome">{p?.nome ?? '?'}</div>
                    <div className="bf-tagliando-posto">FILA {b.fila} · {b.posto.toUpperCase()}</div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ))}
    </div>,
    document.body,
  )
}

function Campo({ e, v, oro, largo }: { e: string; v: string; oro?: boolean; largo?: boolean }) {
  return (
    // testi lunghi (tre bevande) rimpiccioliti per stare su una riga
    <div className={`bf-campo${largo ? ' largo' : ''}${v.length > 46 ? ' lunghissimo' : v.length > 36 ? ' lungo' : ''}`}>
      <i>{e}</i>
      <b className={oro ? 'bf-oro' : undefined}>{v}</b>
    </div>
  )
}
