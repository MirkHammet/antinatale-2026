import { useEffect, useState } from 'react'
import { supabase } from '../../comune/supabase'
import { useSessione } from '../../comune/sessione'
import { urlFacce } from '../../comune/grafica'
import { descriviPresenza, useMiaPresenza } from '../../comune/presenze'
import { ModuloPresenza } from '../Presenza'
import { TastoInstalla } from '../Installa'
import { Biglietto } from '../biglietto/Biglietto'
import { risposteMancanti } from '../profiloCompleto'
import { Fotocamera } from '../Fotocamera'

const ARTISTI = ['Prophilax', 'San Culamo', 'Burzum', 'Orietta Berti', 'Sirvano al pianobar'] as const

async function ridimensiona(file: Blob, lato = 640): Promise<Blob> {
  const img = await createImageBitmap(file)
  const scala = Math.min(1, lato / Math.max(img.width, img.height))
  const tela = document.createElement('canvas')
  tela.width = Math.round(img.width * scala)
  tela.height = Math.round(img.height * scala)
  tela.getContext('2d')!.drawImage(img, 0, 0, tela.width, tela.height)
  return new Promise((ok, ko) => tela.toBlob((b) => (b ? ok(b) : ko(new Error('foto'))), 'image/jpeg', 0.85))
}

export default function Profilo() {
  const { profilo, ricaricaProfilo, esci } = useSessione()
  const [soprannome, setSoprannome] = useState(profilo?.soprannome ?? '')
  const [bestemmia, setBestemmia] = useState(profilo?.bestemmia_preferita ?? '')
  const [anni, setAnni] = useState(profilo?.anni_odio_gesu?.toString() ?? '')
  const [gruppo, setGruppo] = useState(profilo?.gruppo_preferito ?? '')
  const [padrePio, setPadrePio] = useState(profilo?.perche_odi_padre_pio ?? '')
  const [foto, setFoto] = useState<string | null>(null)
  const [nuovaPassword, setNuovaPassword] = useState('')
  const [messaggio, setMessaggio] = useState<{ ok: boolean; testo: string } | null>(null)
  const [attesa, setAttesa] = useState(false)
  const [moduloPresenza, setModuloPresenza] = useState(false)
  const [biglietto, setBiglietto] = useState(false)
  const [fotocamera, setFotocamera] = useState(false)
  const { caricata: presenzaCaricata, presenza } = useMiaPresenza(profilo?.id)

  useEffect(() => {
    if (profilo?.foto_path) urlFacce([profilo.foto_path]).then((m) => setFoto(m[profilo.foto_path!] ?? null))
  }, [profilo?.foto_path])

  if (!profilo) return null
  const incompleto = risposteMancanti(profilo) > 0

  async function salva(e: React.FormEvent) {
    e.preventDefault()
    setAttesa(true)
    const { error } = await supabase
      .from('profili')
      .update({
        soprannome: soprannome.trim() || null,
        bestemmia_preferita: bestemmia.trim() || null,
        anni_odio_gesu: anni === '' ? null : Number(anni),
        gruppo_preferito: gruppo || null,
        perche_odi_padre_pio: padrePio.trim() || null,
      })
      .eq('id', profilo!.id)
    setAttesa(false)
    setMessaggio(error ? { ok: false, testo: 'Non salvato, riprova' } : { ok: true, testo: 'Profilo salvato' })
    if (!error) ricaricaProfilo()
  }

  // Foto dalla fotocamera dell'app, dalla fotocamera del telefono o dalla galleria.
  async function caricaFoto(file: Blob) {
    setAttesa(true)
    try {
      const blob = await ridimensiona(file)
      const percorso = `${profilo!.id}/faccia-${Date.now()}.jpg`
      const { error } = await supabase.storage.from('facce').upload(percorso, blob, { contentType: 'image/jpeg' })
      if (error) throw error
      if (profilo!.foto_path) await supabase.storage.from('facce').remove([profilo!.foto_path])
      await supabase.from('profili').update({ foto_path: percorso }).eq('id', profilo!.id)
      await ricaricaProfilo()
      setMessaggio({ ok: true, testo: 'Che faccia! Salvata.' })
    } catch {
      setMessaggio({ ok: false, testo: 'Foto non caricata, riprova' })
    }
    setAttesa(false)
  }

  async function cambiaPassword() {
    if (nuovaPassword.length < 6) {
      setMessaggio({ ok: false, testo: 'Almeno 6 caratteri' })
      return
    }
    const { error } = await supabase.auth.updateUser({ password: nuovaPassword })
    setMessaggio(error ? { ok: false, testo: 'Password non cambiata' } : { ok: true, testo: 'Password cambiata' })
    if (!error) setNuovaPassword('')
  }

  return (
    <section className="modulo">
      <h2 className="sezione">Ciao {profilo.nome}</h2>
      {incompleto && <p className="marker">Completa il profilo: la regia ti giudicherà.</p>}

      {presenzaCaricata && (
        <div className="riepilogo-presenza">
          <div>
            <strong>La tua presenza anale</strong>
            <span>{presenza ? descriviPresenza(presenza) : 'Non hai ancora risposto'}</span>
          </div>
          <button type="button" className={presenza ? 'secondario' : 'primario'} onClick={() => setModuloPresenza(true)}>
            {presenza ? 'Cambia' : 'Rispondi'}
          </button>
        </div>
      )}
      {moduloPresenza && <ModuloPresenza chiudi={() => setModuloPresenza(false)} />}

      {presenza?.partecipa && (
        <button type="button" className="primario tasto-biglietto" onClick={() => setBiglietto(true)}>
          <span aria-hidden="true">🎟️</span> Il tuo biglietto
        </button>
      )}
      {biglietto && <Biglietto chiudi={() => setBiglietto(false)} />}

      <div className="faccia">{foto ? <img src={foto} alt="La tua faccia" className="faccia" /> : '🤡'}</div>
      <button type="button" className="secondario" onClick={() => setFotocamera(true)} disabled={attesa}>
        {foto ? 'Fai cacare. Clicca qui se vuoi fare peggio.' : 'Scatta la tua faccia più brutta'}
      </button>
      {fotocamera && <Fotocamera chiudi={() => setFotocamera(false)} usa={caricaFoto} />}

      <form className="modulo" onSubmit={salva}>
        <label>
          Soprannome
          <input value={soprannome} onChange={(e) => setSoprannome(e.target.value)} maxLength={40} placeholder="Come ti chiamano in carcere" />
        </label>
        <label>
          Bestemmia preferita
          <textarea rows={2} value={bestemmia} onChange={(e) => setBestemmia(e.target.value)} maxLength={120} placeholder="Non è ciò che facciamo che ci definisce, ma come bestemmiamo" />
        </label>
        <label>
          Da quanti anni odi Gesù?
          {/* niente tetto: fino a 15 cifre, oltre il telefono non tiene il numero esatto */}
          <input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={15} value={anni}
            onChange={(e) => setAnni(e.target.value.replace(/\D/g, '').slice(0, 15))} />
        </label>
        <label>
          Perché odi Padre Pio?
          <textarea rows={2} value={padrePio} onChange={(e) => setPadrePio(e.target.value)} maxLength={200} />
        </label>
        <label>
          Artista preferito
          <select value={gruppo} onChange={(e) => setGruppo(e.target.value)}>
            <option value="">Scegli...</option>
            {ARTISTI.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <button className="primario" disabled={attesa}>Salva il profilo</button>
      </form>

      {messaggio && <p className={messaggio.ok ? 'ok' : 'errore'}>{messaggio.testo}</p>}

      <details>
        <summary>Cambia password</summary>
        <div className="riga" style={{ marginTop: 8 }}>
          <input type="password" value={nuovaPassword} onChange={(e) => setNuovaPassword(e.target.value)} minLength={6} placeholder="Nuova password" autoComplete="new-password" />
          <button type="button" className="secondario" onClick={cambiaPassword}>Cambia</button>
        </div>
      </details>
      <TastoInstalla />
      <button className="pericolo" onClick={esci}>Esci</button>
    </section>
  )
}
