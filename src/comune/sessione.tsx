import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { emailDaSlug, slugNome } from './slug'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config'
import type { Profilo } from './tipi'

type Contesto = {
  sessione: Session | null
  profilo: Profilo | null
  ricaricaProfilo: () => Promise<void>
  esci: () => Promise<void>
}

const ContestoSessione = createContext<Contesto | null>(null)

export function useSessione(): Contesto {
  const c = useContext(ContestoSessione)
  if (!c) throw new Error('useSessione fuori da ProviderSessione')
  return c
}

const CHIAVE_INVITO = 'antinatale-2026-invito'

// Il codice invito arriva nel link privato (?invito=...) e resta sul telefono.
function leggiInvito(): string {
  const dalLink = new URLSearchParams(window.location.search).get('invito')
  if (dalLink) {
    localStorage.setItem(CHIAVE_INVITO, dalLink)
    const pulito = new URL(window.location.href)
    pulito.searchParams.delete('invito')
    window.history.replaceState(null, '', pulito.toString())
    return dalLink
  }
  return localStorage.getItem(CHIAVE_INVITO) ?? ''
}

export async function entra(nome: string, password: string): Promise<string | null> {
  const slug = slugNome(nome)
  if (!slug) return 'Scrivi il tuo nome'
  if (password.length < 6) return 'La password deve avere almeno 6 caratteri'
  const email = emailDaSlug(slug)
  const primo = await supabase.auth.signInWithPassword({ email, password })
  if (!primo.error) return null
  if (primo.error.message && !/invalid login credentials/i.test(primo.error.message)) {
    return 'Il server non risponde, riprova tra poco'
  }
  // Nome nuovo (o password sbagliata): la funzione accesso crea il profilo o dice che il nome esiste.
  const r = await fetch(`${SUPABASE_URL}/functions/v1/accesso`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_PUBLISHABLE_KEY },
    body: JSON.stringify({ nome, password, invito: leggiInvito() }),
  })
  const corpo = await r.json().catch(() => ({}))
  if (!r.ok) return corpo.messaggio ?? 'Qualcosa è andato storto'
  const secondo = await supabase.auth.signInWithPassword({ email, password })
  return secondo.error ? 'Profilo creato, ma l’accesso non è riuscito: riprova' : null
}

export function ProviderSessione({ children }: { children: ReactNode }) {
  const [sessione, setSessione] = useState<Session | null>(null)
  const [profilo, setProfilo] = useState<Profilo | null>(null)
  const [pronta, setPronta] = useState(false)

  useEffect(() => {
    leggiInvito()
    supabase.auth.getSession().then(({ data }) => {
      setSessione(data.session)
      setPronta(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSessione(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const ricaricaProfilo = useCallback(async () => {
    if (!sessione) {
      setProfilo(null)
      return
    }
    const { data } = await supabase.from('profili').select('*').eq('id', sessione.user.id).maybeSingle()
    setProfilo((data as Profilo) ?? null)
  }, [sessione])

  useEffect(() => {
    ricaricaProfilo()
  }, [ricaricaProfilo])

  const esci = useCallback(async () => {
    // scope 'local': esce solo da questo dispositivo. Il default ('global') revoca le sessioni dello stesso
    // profilo ovunque, compresa la TV sul Mac che usa l'account di Mirko (18/12 il player si è sloggato così).
    await supabase.auth.signOut({ scope: 'local' })
    setProfilo(null)
  }, [])

  if (!pronta) return <div className="schermo-centrale"><p className="marker">Un attimo...</p></div>
  return (
    <ContestoSessione.Provider value={{ sessione, profilo, ricaricaProfilo, esci }}>
      {children}
    </ContestoSessione.Provider>
  )
}

const PASSWORD_PROPOSTA = 'porcodio1'

export function SchermoAccesso({ sottotitolo }: { sottotitolo?: string }) {
  const [nome, setNome] = useState('')
  const [password, setPassword] = useState(PASSWORD_PROPOSTA)
  const [vedi, setVedi] = useState(false)
  const [errore, setErrore] = useState<string | null>(null)
  const [attesa, setAttesa] = useState(false)

  async function invia(e: React.FormEvent) {
    e.preventDefault()
    setAttesa(true)
    setErrore(await entra(nome, password))
    setAttesa(false)
  }

  return (
    <div className="schermo-centrale">
      <Neve />
      <form className="scheda accesso" onSubmit={invia}>
        <h1 className="titolo-bangers">ANTINATALE<br /><span className="anno">2026</span></h1>
        <p className="marker">{sottotitolo ?? 'sabato 19 dicembre · ore 15.30'}</p>
        <label>
          Il tuo nome
          <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="username" maxLength={40} required />
        </label>
        <label>
          Password
          <div className="riga">
            <input type={vedi ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
              // la password proposta si svuota quando tocchi il campo, così scrivi la tua;
              // se esci dal campo senza scrivere niente torna quella proposta
              onFocus={() => { if (password === PASSWORD_PROPOSTA) setPassword('') }}
              onBlur={() => { if (password === '') setPassword(PASSWORD_PROPOSTA) }}
              autoComplete="current-password" minLength={6} required />
            <button type="button" className="secondario" onClick={() => setVedi(!vedi)}>{vedi ? 'Nascondi' : 'Mostra'}</button>
          </div>
        </label>
        <p className="nota">Scegli nome e password e il profilo si crea da solo. La password proposta è porcodio1, puoi cambiarla oppure lasciarla com'è, tanto chi cazzo lo vole l'account de merda tuo.</p>
        {errore && <p className="errore">{errore}</p>}
        <button className="primario" disabled={attesa}>{attesa ? 'Entro...' : 'Entra'}</button>
      </form>
    </div>
  )
}

export function Neve() {
  return <div className="neve" aria-hidden="true" />
}
