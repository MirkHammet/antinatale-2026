import { useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../../comune/supabase'
import { caricaTesti, SLIDE_DASHBOARD, useSpettacolo, type DatiDashboard, type TestoSpettacolo } from '../../comune/spettacoli'
import { Barre, Torta } from './grafici'
import './spettacoli.css'

const BEVANDE: Record<string, string> = { sbibbo: 'Sbibbo', yuno_bianco: 'Yuno bianco', yuno_rosso: 'Yuno rosso' }
const fmt = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toLocaleString('it-IT'))

// Dashboard executive (serata.gioco_attivo = 'dashboard'): parodia di un executive summary aziendale.
// Numeri calcolati dal vivo (rpc spettacolo_dashboard, solo staff), testi ironici in spettacolo_testi
// ("dashboard.<slide>": titolo e insight), passo = indice della slide, comandato dalla regia.
export default function SchermoDashboard() {
  const sp = useSpettacolo()
  const [dati, setDati] = useState<DatiDashboard | null>(null)
  const [testi, setTesti] = useState<Map<string, TestoSpettacolo>>(new Map())
  const [errore, setErrore] = useState<string | null>(null)

  useEffect(() => {
    supabase.rpc('spettacolo_dashboard').then(({ data, error }) => {
      if (error) setErrore(error.message)
      else setDati(data as DatiDashboard)
    })
    caricaTesti('dashboard.').then(setTesti)
  }, [sp?.aggiornato_il])

  if (errore) return <div className="schermo-centrale"><p className="errore">Dashboard: {errore}</p></div>
  if (!dati || !sp) return <div className="schermo-centrale"><p className="marker">Il CdA sta arrivando...</p></div>

  const passo = Math.max(0, Math.min(sp.passo, SLIDE_DASHBOARD.length - 1))
  const slide = SLIDE_DASHBOARD[passo]
  const t = (k: string) => testi.get(`dashboard.${k}`)
  const titolo = t(slide.chiave)?.titolo ?? slide.nome
  const insight = t(slide.chiave)?.testo

  if (slide.chiave === 'copertina') {
    return (
      <div className="tv-spett tv-dash tv-dash-copertina">
        <p className="tv-dash-azienda anton">ANTINATALE HOLDING S.p.A. · DIVISIONE PECCATI</p>
        <h1 className="titolo-bangers tv-spett-titolone">{t('copertina')?.titolo ?? 'Q4 2026 ANAL REVIEW'}</h1>
        <p className="anton tv-spett-sotto">Executive summary per il Consiglio di Amministrazione</p>
        {insight && <p className="tv-dash-copertina-nota">{insight}</p>}
        <p className="tv-dash-riservato">STRICTLY CONFIDENTIAL · NON DIVULGARE AI PELLEGRINI</p>
      </div>
    )
  }

  let corpo: ReactNode = null
  switch (slide.chiave) {
    case 'kpi':
      corpo = (
        <div className="tv-dash-kpi">
          <Kpi valore={dati.partecipanti} nome="Peccatori confermati" delta="crescita a doppia cifra*" />
          <Kpi valore={dati.disertori} nome="Disertori" delta="churn rate inaccettabile" negativo />
          <Kpi valore={`${Math.round((dati.profili_completi / Math.max(1, dati.partecipanti)) * 100)}%`} nome="Profili completi" delta={`${dati.partecipanti - dati.profili_completi} non pervenuti`} />
          <Kpi valore={dati.voti} nome="Voti espressi" delta={`${dati.votanti} votanti, ${dati.ori} ori`} />
          <Kpi valore={dati.con_foto} nome="Facce brutte caricate" delta="100% compliance estetica" />
          <Kpi valore={`${dati.bevande.onnivori}`} nome="Bevono tutto" delta="Sbibbo + Yuno bianco + rosso" />
        </div>
      )
      break
    case 'artisti':
      corpo = <Torta voci={dati.artisti} />
      break
    case 'anni':
      corpo = (
        <div className="tv-dash-due">
          <Barre voci={dati.anni.map((a) => ({ nome: a.nome, n: a.anni }))} log unita=" anni" evidenzia={(v) => v.n > 120} />
          <div className="tv-dash-numeri">
            <Kpi valore={fmt(dati.anni_media)} nome="Media (anni)" delta="dato tecnicamente corretto" />
            <Kpi valore={dati.anni_mediana == null ? '—' : dati.anni_mediana.toLocaleString('it-IT', { maximumFractionDigits: 1 })} nome="Mediana" delta="il dato vero" />
            <Kpi valore={fmt(dati.anni_media_umani)} nome="Media dei mortali" delta="esclusi gli outlier sopra 120" />
            <Kpi valore={fmt(dati.anni_max)} nome="Record" delta="outlier certificato" negativo />
          </div>
        </div>
      )
      break
    case 'bestemmie':
      corpo = (
        <div className="tv-dash-due">
          <Barre voci={dati.bersagli ?? []} unita="" />
          <div className="tv-dash-numeri">
            <Kpi valore={dati.mannaggia} nome="“Mannaggia” in apertura" delta="il classico non tramonta" />
            <Kpi valore={fmt(dati.bestemmie_lunghezza_media)} nome="Caratteri medi" delta="per bestemmia" />
            <Kpi valore={dati.bestemmia_piu_lunga ?? '—'} nome="Bestemmia più lunga" delta="premio prolissità" piccolo />
          </div>
        </div>
      )
      break
    case 'padre_pio':
      corpo = <Torta voci={dati.padre_pio ?? []} />
      break
    case 'logistica':
      corpo = (
        <div className="tv-dash-due">
          <div>
            <h3 className="tv-dash-sottotitolo anton">Orari di arrivo</h3>
            <Barre voci={[
              { nome: "Dall'inizio", n: dati.arrivi.inizio },
              { nome: 'Prima di cena', n: dati.arrivi.prima_cena },
              { nome: 'Dopo cena', n: dati.arrivi.dopo_cena },
            ]} />
          </div>
          <div>
            <h3 className="tv-dash-sottotitolo anton">Consumi previsti</h3>
            <Barre voci={Object.entries(BEVANDE).map(([k, nome]) => ({ nome, n: dati.bevande[k as keyof typeof dati.bevande] }))} />
          </div>
        </div>
      )
      break
    case 'voto':
      corpo = (
        <div className="tv-dash-due">
          <Torta voci={[{ nome: 'Voto palese', n: dati.voto_palese }, { nome: 'Voto segreto', n: dati.voto_segreto }]} dimensione={40} />
          <div>
            {dati.top_brani && dati.top_brani.length > 0 ? (
              <>
                <h3 className="tv-dash-sottotitolo anton">Top 5 della setlist</h3>
                <Barre voci={dati.top_brani.map((b) => ({ nome: b.titolo, n: b.punti }))} unita=" pt" />
              </>
            ) : (
              <div className="tv-dash-numeri">
                <Kpi valore={dati.voti} nome="Voti espressi" delta={dati.voto_aperto ? 'voto ancora aperto' : 'voto chiuso'} />
                <Kpi valore={dati.votanti} nome="Votanti" delta={`su ${dati.partecipanti} partecipanti`} />
              </div>
            )}
          </div>
        </div>
      )
      break
    case 'raccomandazioni':
      corpo = (
        <ol className="tv-dash-raccomandazioni">
          {[1, 2, 3, 4, 5].map((i) => t(`raccomandazioni.${i}`)).filter(Boolean).map((r) => (
            <li key={r!.chiave}><b>{r!.titolo}</b> {r!.testo}</li>
          ))}
        </ol>
      )
      break
  }

  return (
    <div className="tv-spett tv-dash" key={slide.chiave}>
      <header className="tv-dash-testa">
        <span className="anton">ANTINATALE HOLDING S.p.A.</span>
        <span>Q4 2026 Anal Review</span>
        <span className="tv-dash-riservato-piccolo">CONFIDENZIALE</span>
      </header>
      <h2 className="tv-dash-titolo anton">{titolo}</h2>
      <div className={`tv-dash-corpo ${insight && slide.chiave !== 'raccomandazioni' ? 'con-insight' : ''}`}>
        <div className="tv-dash-grafico">{corpo}</div>
        {insight && slide.chiave !== 'raccomandazioni' && (
          <aside className="tv-dash-insight">
            <span className="anton">💡 KEY INSIGHT</span>
            <p>{insight}</p>
          </aside>
        )}
      </div>
      <footer className="tv-dash-piede">
        <span>Fonte: Ufficio Statistiche del Mentulatore su dati dei profili. *Dato non verificato dalla Consob.</span>
        <span className="anton">{passo + 1} / {SLIDE_DASHBOARD.length}</span>
      </footer>
    </div>
  )
}

function Kpi({ valore, nome, delta, negativo, piccolo }: { valore: ReactNode; nome: string; delta?: string; negativo?: boolean; piccolo?: boolean }) {
  return (
    <div className="tv-dash-kpi-scheda">
      <div className={`tv-dash-kpi-valore anton ${piccolo ? 'piccolo' : ''}`}>{valore}</div>
      <div className="tv-dash-kpi-nome">{nome}</div>
      {delta && <div className={`tv-dash-kpi-delta ${negativo ? 'neg' : ''}`}>{negativo ? '▼' : '▲'} {delta}</div>}
    </div>
  )
}
