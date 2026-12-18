import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { gadgetValido } from '../../comune/Gadget'
import { ICONE_CATEGORIA, NOME_PREMIO, TESTO_STATO, TIPI_PREMIO, nomeDi, ora, useTombola, type TipoPremio } from '../../comune/tombola'

type Voce = { id: number; testo: string; dettaglio: string | null; categoria: string; attiva: boolean }
const CATEGORIE = ['canto', 'bestemmia', 'evento', 'frase'] as const

// Una riga dell'elenco voci: "- [categoria] testo | dettaglio" (lo stesso formato del file contenuti/tombola.md).
export function leggiVoci(testo: string): { testo: string; dettaglio: string | null; categoria: string }[] {
  const voci = []
  for (const riga of testo.split('\n')) {
    const m = riga.match(/^\s*[-*]\s*\[(\w+)\]\s*(.+?)\s*$/)
    if (!m || !(CATEGORIE as readonly string[]).includes(m[1].toLowerCase())) continue
    const [t, ...resto] = m[2].split('|')
    const dettaglio = resto.join('|').trim()
    voci.push({ testo: t.trim().slice(0, 60), dettaglio: dettaglio ? dettaglio.slice(0, 200) : null, categoria: m[1].toLowerCase() })
  }
  return voci
}

// Pannello regia della tombola: avvia/ferma, premi (con annullamento), registro, voci e valori.
export default function PannelloTombola() {
  const { stato, valori, premi, registro, ricarica } = useTombola(12)
  const [errore, setErrore] = useState<string | null>(null)
  const [conferma, setConferma] = useState<string | null>(null)
  const [voci, setVoci] = useState<Voce[]>([])
  const [mostraVoci, setMostraVoci] = useState(false)
  const [importa, setImporta] = useState('')
  const [esito, setEsito] = useState<string | null>(null)

  const caricaVoci = useCallback(async () => {
    const { data } = await supabase.from('tombola_voci').select('id, testo, dettaglio, categoria, attiva').order('categoria').order('id')
    setVoci((data as Voce[]) ?? [])
  }, [])
  // tombola_voci e tombola_valori non sono in Realtime: si ricaricano dopo ogni modifica fatta da qui.
  useEffect(() => {
    caricaVoci()
  }, [caricaVoci])

  useEffect(() => {
    if (!conferma) return
    const t = window.setTimeout(() => setConferma(null), 4000)
    return () => window.clearTimeout(t)
  }, [conferma])

  // Le azioni distruttive chiedono un secondo tocco (niente finestre di dialogo del browser).
  async function azione(nome: string, pericolosa = false) {
    if (pericolosa && conferma !== nome) {
      setConferma(nome)
      return
    }
    setConferma(null)
    const { error } = await supabase.rpc('tombola_regia', { p_azione: nome })
    setErrore(error ? error.message : null)
  }

  async function annulla(tipo: TipoPremio) {
    const chiave = `annulla-${tipo}`
    if (conferma !== chiave) {
      setConferma(chiave)
      return
    }
    setConferma(null)
    const { error } = await supabase.rpc('tombola_annulla_premio', { p_tipo: tipo })
    setErrore(error ? error.message : null)
  }

  async function cambiaValore(tipo: TipoPremio, cambio: { punti?: number; gadget?: boolean }) {
    const { error } = await supabase.from('tombola_valori').update(cambio).eq('tipo', tipo)
    setErrore(error ? error.message : null)
    ricarica()
  }

  async function attiva(v: Voce) {
    const { error } = await supabase.from('tombola_voci').update({ attiva: !v.attiva }).eq('id', v.id)
    setErrore(error ? error.message : null)
    caricaVoci()
  }

  // Importa l'elenco: le voci elencate restano o diventano attive, le altre si disattivano (non si cancellano,
  // perché possono stare in cartelle già distribuite). Le cartelle nuove useranno l'elenco aggiornato.
  async function importaVoci() {
    const nuove = leggiVoci(importa)
    if (nuove.length < 15) {
      setEsito(`Ho trovato ${nuove.length} voci: ne servono almeno 15. Formato: - [evento] Rutto | spiegazione`)
      return
    }
    const perTesto = new Map(voci.map((v) => [v.testo.toLowerCase(), v]))
    const tenute = new Set<number>()
    let aggiunte = 0
    let aggiornate = 0
    for (const n of nuove) {
      const esiste = perTesto.get(n.testo.toLowerCase())
      if (esiste) {
        tenute.add(esiste.id)
        if (!esiste.attiva || esiste.dettaglio !== n.dettaglio || esiste.categoria !== n.categoria) {
          const { error } = await supabase.from('tombola_voci').update({ ...n, attiva: true }).eq('id', esiste.id)
          if (error) return setEsito(error.message)
          aggiornate++
        }
      } else {
        const { error } = await supabase.from('tombola_voci').insert(n)
        if (error) return setEsito(error.message)
        aggiunte++
      }
    }
    const daSpegnere = voci.filter((v) => v.attiva && !tenute.has(v.id)).map((v) => v.id)
    if (daSpegnere.length) {
      const { error } = await supabase.from('tombola_voci').update({ attiva: false }).in('id', daSpegnere)
      if (error) return setEsito(error.message)
    }
    setEsito(`Fatto: ${aggiunte} aggiunte, ${aggiornate} aggiornate, ${daSpegnere.length} disattivate. Vale per le cartelle nuove (pulsante "Nuova partita").`)
    setImporta('')
    caricaVoci()
  }

  if (!stato) return <section className="pannello"><h2 className="sezione">Trombola</h2><p className="nota">Carico...</p></section>

  const attive = voci.filter((v) => v.attiva).length
  return (
    <section className="pannello">
      <h2 className="sezione">Trombola · partita {stato.partita}</h2>
      <p className="nota">
        <strong>{TESTO_STATO[stato.stato]}</strong> · {attive} voci attive ·{' '}
        {stato.cartelle_consegnate ? 'cartelle consegnate' : 'cartelle nascoste agli ospiti'}
      </p>
      <div className="riga" style={{ flexWrap: 'wrap' }}>
        {stato.stato === 'ferma' && <button className="primario" onClick={() => azione('avvia')}>Avvia</button>}
        {stato.stato === 'in_corso' && <button className="primario" onClick={() => azione('ferma')}>Ferma</button>}
        {stato.stato === 'finita' && <button className="secondario" onClick={() => azione('riapri')}>Riapri</button>}
        {stato.cartelle_consegnate
          ? <button className="secondario" onClick={() => azione('ritira')}>Nascondi le cartelle</button>
          : <button className="primario" onClick={() => azione('consegna')}>Consegna le cartelle</button>}
        <button className="secondario" onClick={() => azione('nuova', true)}>
          {conferma === 'nuova' ? 'Sicuro? Nuove cartelle' : 'Nuova partita'}
        </button>
        <button className="pericolo" onClick={() => azione('azzera', true)}>
          {conferma === 'azzera' ? 'Tocca ancora: cancello tutto' : 'Azzera tutto'}
        </button>
      </div>
      <p className="nota">Consegna le cartelle: gli ospiti le vedono sul telefono (Avvia le consegna da solo). Avvia mostra la Trombola sulla TV. Nuova partita: cartelle nuove, i punti restano. Azzera tutto: cancella cartelle, premi e punti della Trombola (dopo la prova generale).</p>
      {errore && <p className="errore">{errore}</p>}

      <ul className="registro">
        {TIPI_PREMIO.map((t) => {
          const p = premi.find((x) => x.tipo === t)
          const v = valori.find((x) => x.tipo === t)
          return (
            <li key={t}>
              <span>
                <strong style={{ textTransform: 'uppercase' }}>{NOME_PREMIO[t]}</strong>{' '}
                <input type="number" min={0} defaultValue={v?.punti} key={`${t}-${v?.punti}`} style={{ width: 64, padding: 4 }}
                  onBlur={(e) => Number(e.target.value) !== v?.punti && cambiaValore(t, { punti: Number(e.target.value) })} /> pt{' '}
                <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
                  <input type="checkbox" checked={!!v?.gadget} onChange={(e) => cambiaValore(t, { gadget: e.target.checked })} /> 🎁
                </label>
                {p && <> · {nomeDi(p.profili)} alle {ora(p.creato_il)}</>}
                {p && gadgetValido(p.gadget) && (
                  <> · <strong>🎁 da consegnare: {p.gadget!.ruota_premi?.nome}</strong> ({p.gadget!.ruota_premi?.piatto})</>
                )}
                {p?.gadget_esaurito && <> · <strong>pila gadget esaurita</strong>: vale solo i punti</>}
              </span>
              {p && (
                <button className="secondario" onClick={() => annulla(t)}>
                  {conferma === `annulla-${t}` ? 'Conferma' : 'Annulla'}
                </button>
              )}
            </li>
          )
        })}
      </ul>

      <p className="nota">🎁 = il premio dà anche una statuina a caso dalla pila dei gadget (vale per i premi vinti da adesso). Annullando il premio la statuina torna nella pila.</p>

      <details>
        <summary>Ultime caselle segnate</summary>
        <ul className="registro">
          {registro.map((r) => (
            <li key={`${r.profilo_id}-${r.posizione}`}>
              <span>{ora(r.segnata_il)} {nomeDi(r.profili)}: {r.tombola_voci?.testo}</span>
            </li>
          ))}
        </ul>
      </details>

      <button className="secondario" onClick={() => setMostraVoci(!mostraVoci)}>{mostraVoci ? 'Chiudi le voci' : 'Voci e importazione'}</button>
      {mostraVoci && (
        <div className="modulo-regia">
          <textarea rows={6} value={importa} onChange={(e) => setImporta(e.target.value)}
            placeholder={'Incolla l\'elenco, una voce per riga:\n- [evento] Rutto\n- [bestemmia] Dio scannato | spiegazione'} />
          <button className="primario" disabled={!importa.trim()} onClick={importaVoci}>Importa voci</button>
          {esito && <p className="nota">{esito}</p>}
          <ul className="registro">
            {voci.map((v) => (
              <li key={v.id} style={{ opacity: v.attiva ? 1 : 0.5 }}>
                <span>{ICONE_CATEGORIA[v.categoria]} {v.testo}</span>
                <button className="secondario" onClick={() => attiva(v)}>{v.attiva ? 'Spegni' : 'Accendi'}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
