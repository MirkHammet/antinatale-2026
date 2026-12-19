import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useSerata } from '../../comune/usaDati'
import {
  aggiornaSpettacolo, avviaSpettacolo, caricaPagelle, chiudiSpettacolo, FOTO_ULTIMA_CENA, SLIDE_DASHBOARD,
  useSpettacolo, type IdSpettacolo, type Pagella, type TestoSpettacolo,
} from '../../comune/spettacoli'
import './spettacoli.css'

// Scheda "Spettacoli" della regia: pagelle, dashboard executive e foto dell'Ultima Cena sulla TV.
export default function PannelloSpettacoli() {
  const serata = useSerata()
  const sp = useSpettacolo()
  const [errore, setErrore] = useState<string | null>(null)
  const inOnda = serata?.gioco_attivo ?? null

  async function esegui(p: Promise<string | null>) {
    setErrore(await p)
  }

  return (
    <div className="spettacoli-regia">
      <section className="pannello pannello-largo">
        <div className="riga spazio a-capo">
          <h2 className="sezione">🎭 Spettacoli in TV</h2>
          <button className="pericolo" disabled={!['pagelle', 'dashboard', 'ultima_cena', 'torneo'].includes(inOnda ?? '')}
            onClick={() => esegui(chiudiSpettacolo())}>✖ Chiudi: la TV torna alla serata</button>
        </div>
        <p className="nota">
          In onda: <strong>{nomeInOnda(inOnda)}</strong>. Avviare uno spettacolo toglie dalla TV il gioco attivo (la musica continua: mettila in pausa dal player se serve).
        </p>
        {errore && <p className="errore">{errore}</p>}
      </section>
      <Pagelle inOnda={inOnda === 'pagelle'} passo={sp?.passo ?? 0} esegui={esegui} />
      <Dashboard inOnda={inOnda === 'dashboard'} passo={sp?.passo ?? 0} esegui={esegui} />
      <UltimaCena inOnda={inOnda === 'ultima_cena'} dati={sp?.dati ?? {}} esegui={esegui} />
    </div>
  )
}

function nomeInOnda(g: string | null) {
  const nomi: Record<string, string> = {
    pagelle: 'Pagelle', dashboard: 'Dashboard', ultima_cena: 'Ultima Cena', torneo: 'Torneo',
    tombola: 'Trombola (gioco)', quiz: 'Squizz (gioco)', ruota: 'Rota (gioco)',
  }
  return g ? nomi[g] ?? g : 'niente, la TV segue la serata'
}

type Esegui = (p: Promise<string | null>) => void

function Avanzamento({ passo, totale, esegui, etichetta }: { passo: number; totale: number; esegui: Esegui; etichetta: string }) {
  return (
    <div className="spett-avanza">
      <button className="secondario grande" disabled={passo <= 0} onClick={() => esegui(aggiornaSpettacolo({ passo: passo - 1 }))}>◀ Indietro</button>
      <span className="anton">{etichetta}</span>
      <button className="primario grande" disabled={passo >= totale - 1} onClick={() => esegui(aggiornaSpettacolo({ passo: passo + 1 }))}>Avanti ▶</button>
    </div>
  )
}

// ---------------------------------------------------------------- pagelle
function Pagelle({ inOnda, passo, esegui }: { inOnda: boolean; passo: number; esegui: Esegui }) {
  const [pagelle, setPagelle] = useState<Pagella[]>([])
  const [modifica, setModifica] = useState<string | null>(null)
  const carica = useCallback(() => { caricaPagelle().then(setPagelle) }, [])
  useEffect(carica, [carica])

  const totale = pagelle.length + 2 // copertina + profili + chiusura
  const etichetta = passo === 0 ? 'Copertina' : passo > pagelle.length ? 'Chiusura' : `${passo}/${pagelle.length}: ${pagelle[passo - 1]?.nome}`

  return (
    <section className="pannello">
      <h2 className="sezione">🎓 Pagelle</h2>
      {!inOnda ? (
        <button className="primario grande" disabled={!pagelle.length} onClick={() => esegui(avviaSpettacolo('pagelle'))}>
          Avvia pagelle ({pagelle.length})
        </button>
      ) : (
        <Avanzamento passo={passo} totale={totale} esegui={esegui} etichetta={etichetta} />
      )}
      {!pagelle.length && <p className="nota">Nessuna pagella nel database (tabella profili_pagelle).</p>}
      <ol className="spett-lista">
        {pagelle.map((p, i) => (
          <li key={p.profilo_id} className={inOnda && passo === i + 1 ? 'corrente' : ''}>
            <button className="spett-voce" onClick={() => (inOnda ? esegui(aggiornaSpettacolo({ passo: i + 1 })) : setModifica(modifica === p.profilo_id ? null : p.profilo_id))}>
              <b>{p.nome}</b> · {p.voto}
            </button>
            <button className="secondario spett-matita" title="Correggi" aria-label={`Correggi la pagella di ${p.nome}`}
              onClick={() => setModifica(modifica === p.profilo_id ? null : p.profilo_id)}>✏️</button>
            {modifica === p.profilo_id && <ModificaPagella p={p} fatto={() => { setModifica(null); carica() }} esegui={esegui} />}
          </li>
        ))}
      </ol>
    </section>
  )
}

function ModificaPagella({ p, fatto, esegui }: { p: Pagella; fatto: () => void; esegui: Esegui }) {
  const [voto, setVoto] = useState(p.voto)
  const [numero, setNumero] = useState(p.voto_numero == null ? '' : String(p.voto_numero))
  const [commento, setCommento] = useState(p.commento)
  async function salva() {
    const n = numero.trim() === '' ? null : Number(numero.replace(',', '.'))
    const { error } = await supabase.from('profili_pagelle')
      .update({ voto, voto_numero: Number.isFinite(n) ? n : null, commento, generato_il: new Date().toISOString() })
      .eq('profilo_id', p.profilo_id)
    esegui(Promise.resolve(error?.message ?? null))
    if (!error) {
      await aggiornaSpettacolo({}) // la TV ricarica le pagelle
      fatto()
    }
  }
  return (
    <div className="modulo-regia spett-modifica">
      <label>Voto (come si legge)<input value={voto} onChange={(e) => setVoto(e.target.value)} /></label>
      <label>Voto in numero (colore; vuoto = fuori scala)<input value={numero} inputMode="decimal" onChange={(e) => setNumero(e.target.value)} /></label>
      <label>Commento<textarea rows={4} value={commento} onChange={(e) => setCommento(e.target.value)} /></label>
      <button className="primario" onClick={salva}>Salva</button>
    </div>
  )
}

// ---------------------------------------------------------------- dashboard
function Dashboard({ inOnda, passo, esegui }: { inOnda: boolean; passo: number; esegui: Esegui }) {
  const [testi, setTesti] = useState<TestoSpettacolo[]>([])
  const [modifica, setModifica] = useState<string | null>(null)
  const carica = useCallback(() => {
    supabase.from('spettacolo_testi').select('chiave, titolo, testo').like('chiave', 'dashboard.%').order('chiave')
      .then(({ data }) => setTesti((data as TestoSpettacolo[]) ?? []))
  }, [])
  useEffect(carica, [carica])

  const totale = SLIDE_DASHBOARD.length
  return (
    <section className="pannello">
      <h2 className="sezione">📊 Dashboard executive</h2>
      {!inOnda ? (
        <button className="primario grande" onClick={() => esegui(avviaSpettacolo('dashboard'))}>Avvia dashboard ({totale} slide)</button>
      ) : (
        <Avanzamento passo={passo} totale={totale} esegui={esegui} etichetta={`${passo + 1}/${totale}: ${SLIDE_DASHBOARD[passo]?.nome ?? ''}`} />
      )}
      <ol className="spett-lista">
        {SLIDE_DASHBOARD.map((s, i) => (
          <li key={s.chiave} className={inOnda && passo === i ? 'corrente' : ''}>
            <button className="spett-voce" disabled={!inOnda} onClick={() => esegui(aggiornaSpettacolo({ passo: i }))}>{s.nome}</button>
          </li>
        ))}
      </ol>
      <details>
        <summary className="nota">Testi della dashboard ({testi.length})</summary>
        <ul className="spett-lista">
          {testi.map((t) => (
            <li key={t.chiave}>
              <button className="spett-voce" onClick={() => setModifica(modifica === t.chiave ? null : t.chiave)}>
                <b>{t.chiave.replace('dashboard.', '')}</b> · {t.titolo ?? ''}
              </button>
              {modifica === t.chiave && <ModificaTesto t={t} fatto={() => { setModifica(null); carica() }} esegui={esegui} />}
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}

function ModificaTesto({ t, fatto, esegui }: { t: TestoSpettacolo; fatto: () => void; esegui: Esegui }) {
  const [titolo, setTitolo] = useState(t.titolo ?? '')
  const [testo, setTesto] = useState(t.testo)
  async function salva() {
    const { error } = await supabase.from('spettacolo_testi').update({ titolo: titolo || null, testo }).eq('chiave', t.chiave)
    esegui(Promise.resolve(error?.message ?? null))
    if (!error) {
      await aggiornaSpettacolo({})
      fatto()
    }
  }
  return (
    <div className="modulo-regia spett-modifica">
      <label>Titolo<input value={titolo} onChange={(e) => setTitolo(e.target.value)} /></label>
      <label>Testo<textarea rows={4} value={testo} onChange={(e) => setTesto(e.target.value)} /></label>
      <button className="primario" onClick={salva}>Salva</button>
    </div>
  )
}

// ---------------------------------------------------------------- Ultima Cena
function UltimaCena({ inOnda, dati, esegui }: { inOnda: boolean; dati: Record<string, unknown>; esegui: Esegui }) {
  const [conto, setConto] = useState(5)
  const [immagine, setImmagine] = useState<string>((dati.immagine as string) || FOTO_ULTIMA_CENA)
  const [disponibili, setDisponibili] = useState<string[]>([FOTO_ULTIMA_CENA])

  useEffect(() => {
    supabase.storage.from('grafica').list('ultima-cena').then(({ data }) => {
      const nomi = (data ?? []).filter((f) => /\.(jpe?g|png)$/i.test(f.name)).map((f) => `ultima-cena/${f.name}`)
      if (nomi.length) setDisponibili(nomi)
    })
  }, [])

  const fase = inOnda ? (dati.fase as string) ?? 'posa' : null
  const avvia = (f: 'posa' | 'scatto', secondi = 0) => {
    const d = { fase: f, conto: secondi, immagine }
    return esegui(inOnda ? aggiornaSpettacolo({ dati: d }) : avviaSpettacolo('ultima_cena' as IdSpettacolo, d))
  }

  return (
    <section className="pannello">
      <h2 className="sezione">📸 Foto dell'Ultima Cena</h2>
      <button className="secondario grande" onClick={() => avvia('posa')}>🙏 Mettetevi in posa</button>
      <div className="riga">
        <button className="secondario" onClick={() => avvia('posa', conto)}>⏱ In posa con conto alla rovescia</button>
        <select value={conto} onChange={(e) => setConto(Number(e.target.value))} aria-label="Secondi">
          {[3, 5, 10].map((s) => <option key={s} value={s}>{s} s</option>)}
        </select>
      </div>
      <button className="primario grande" onClick={() => avvia('scatto')}>📸 Scatta</button>
      {disponibili.length > 1 && (
        <label className="nota">Foto da proiettare
          <select value={immagine} onChange={(e) => setImmagine(e.target.value)}>
            {disponibili.map((d) => <option key={d} value={d}>{d.replace('ultima-cena/', '')}</option>)}
          </select>
        </label>
      )}
      <p className="nota">
        {fase === 'posa' ? 'In TV: tutti in posa. Premi Scatta (o aspetta il conto alla rovescia).' : fase === 'scatto' ? 'In TV: la foto ricordo. Chiudi quando avete finito di ridere.' : 'Flash, rumore di otturatore e poi la foto in TV.'}
      </p>
    </section>
  )
}
