import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useRicaricaSu } from './usaDati'
import {
  DURATA_GIRO_MS, LIBERA_MAX_MS, LIBERA_MIN_MS, spicchiEffettivi,
  type Giro, type Penitenza, type PremioStato, type Spicchio, type StatoLibera, type Turno,
} from './ruota'

export type StatoRuota = {
  pronto: boolean
  spicchi: Spicchio[] // come vanno disegnati ora (serie esaurita = penitenza, statuina in palio sugli spicchi premio)
  libera: StatoLibera | null
  // modalità libera: la ruota è occupata da un giro (contato da quando il giro è arrivato su questo dispositivo)
  occupata: boolean
  // giro non ancora annunciato dalla TV: il suo esito resta nascosto ovunque (premi, rimasti, vincitori)
  pendente: Giro | null
  turno: Turno | null // il turno in corso, o l'ultimo concluso
  giriTurno: Giro[] // giri del turno mostrato, in ordine
  ultimoGiro: Giro | null
  premi: Map<number, PremioStato> // come se il giro pendente non fosse ancora avvenuto
  penitenze: Map<number, Penitenza>
  nomi: Map<string, { nome: string; soprannome: string | null; foto_path: string | null }>
  vincitori: Set<string> // chi ha un premio valido: se gira, gira senza premio
  // true mentre l'ultimo giro è ancora in animazione su questo dispositivo (contato da quando è arrivato qui,
  // così non contano gli orologi sballati dei telefoni)
  animazione: boolean
  ricarica: () => void
}

// Stato completo della ruota, seguito in Realtime. Lo usano telefono, regia e TV.
// Niente spoiler: l'esito di un giro si vede solo dopo che la TV lo ha annunciato (ruota_stato.finito_il).
export function useRuota({ ritardoMs = 0 }: { ritardoMs?: number } = {}): StatoRuota {
  const [spicchi, setSpicchi] = useState<Spicchio[]>([])
  const [turno, setTurno] = useState<Turno | null>(null)
  const [giriTurno, setGiriTurno] = useState<Giro[]>([])
  const [premi, setPremi] = useState<Map<number, PremioStato>>(new Map())
  const [penitenze, setPenitenze] = useState<Map<number, Penitenza>>(new Map())
  const [nomi, setNomi] = useState<StatoRuota['nomi']>(new Map())
  const [vincitori, setVincitori] = useState<Set<string>>(new Set())
  const [pronto, setPronto] = useState(false)
  const [animazione, setAnimazione] = useState(false)
  const [libera, setLibera] = useState<StatoLibera | null>(null)
  const [, setTic] = useState(0)
  const arrivoGiro = useRef<Map<number, number>>(new Map()) // giro → quando è arrivato qui (performance.now)
  const visti = useRef<Set<number> | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const ultimaRichiesta = useRef(0)

  const carica = useCallback(async () => {
    // più eventi Realtime arrivano insieme: vale solo la risposta dell'ultima richiesta
    const richiesta = ++ultimaRichiesta.current
    const [sp, tu, pr, pe, pf, vi, st] = await Promise.all([
      supabase.from('ruota_spicchi').select('*').eq('attivo', true).order('ordine'),
      supabase.from('ruota_turni').select('*').order('id', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('ruota_premi_stato').select('*').order('id'),
      supabase.from('ruota_penitenze').select('id, testo, attiva'),
      supabase.from('profili').select('id, nome, soprannome, foto_path'),
      supabase.from('ruota_giri').select('profilo_id').eq('tipo', 'premio').is('premio_annullato_il', null),
      supabase.from('ruota_stato').select('libera, giro_id, girato_il, finito_il, in_palio').eq('id', 1).maybeSingle(),
    ])
    const t = (tu.data as Turno | null) ?? null
    let giri: Giro[] = []
    if (t) {
      const g = await supabase.from('ruota_giri').select('*').eq('turno_id', t.id).order('numero')
      giri = (g.data as Giro[]) ?? []
    }
    if (richiesta !== ultimaRichiesta.current) return
    setSpicchi((sp.data as Spicchio[]) ?? [])
    setLibera((st.data as StatoLibera | null) ?? null)
    setVincitori(new Set(((vi.data as { profilo_id: string }[]) ?? []).map((v) => v.profilo_id)))
    setTurno(t)
    setGiriTurno(giri)
    setPremi(new Map(((pr.data as PremioStato[]) ?? []).map((p) => [p.id, p])))
    setPenitenze(new Map(((pe.data as Penitenza[]) ?? []).map((p) => [p.id, p])))
    setNomi(new Map(((pf.data as { id: string; nome: string; soprannome: string | null; foto_path: string | null }[]) ?? [])
      .map((p) => [p.id, p])))

    // Al primo caricamento i giri esistenti sono già finiti; quelli nuovi partono con l'animazione.
    const ultimo = giri[giri.length - 1]
    if (!visti.current) {
      visti.current = new Set(giri.map((g) => g.id))
    } else if (ultimo && !visti.current.has(ultimo.id)) {
      visti.current.add(ultimo.id)
      avviaAnimazione(ultimo.id)
    }
    setPronto(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function avviaAnimazione(giroId?: number) {
    if (giroId && !arrivoGiro.current.has(giroId)) arrivoGiro.current.set(giroId, performance.now())
    setAnimazione(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setAnimazione(false), DURATA_GIRO_MS + ritardoMs)
  }

  // Il giro nuovo arriva già nell'evento Realtime: la ruota parte subito, senza aspettare di ricaricare tutto.
  useEffect(() => {
    const canale = supabase
      .channel(`ruota-giri-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ruota_giri' }, (p) => {
        const g = p.new as Giro
        if (!visti.current || visti.current.has(g.id)) return
        visti.current.add(g.id)
        setGiriTurno((prima) =>
          prima.length && prima[0].turno_id === g.turno_id ? [...prima.filter((x) => x.id !== g.id), g] : [g])
        avviaAnimazione(g.id)
      })
      .subscribe()
    return () => {
      supabase.removeChannel(canale)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])
  useRicaricaSu(['ruota_turni', 'ruota_giri', 'ruota_premi', 'ruota_stato', 'gadget_assegnati', 'ruota_penitenze'], carica)

  // Modalità libera: occupata almeno 9 s dal giro, poi finché la TV non conferma (al massimo 20 s).
  // Il tempo si conta da quando il giro è arrivato qui; un giro trovato già al caricamento usa l'orario del server.
  let occupata = false
  let inAttesa = false
  if (libera?.giro_id) {
    let arrivo = arrivoGiro.current.get(libera.giro_id)
    if (arrivo === undefined) {
      const fa = libera.girato_il ? Date.now() - Date.parse(libera.girato_il) : Infinity
      arrivo = performance.now() - Math.min(Math.max(fa, 0), LIBERA_MAX_MS * 3)
      arrivoGiro.current.set(libera.giro_id, arrivo)
    }
    const trascorso = performance.now() - arrivo
    inAttesa = !libera.finito_il && trascorso < LIBERA_MAX_MS
    occupata = trascorso < LIBERA_MIN_MS || inAttesa
  }
  const pendente = inAttesa ? giriTurno.find((g) => g.id === libera?.giro_id) ?? null : null
  useEffect(() => {
    if (!occupata) return
    const t = window.setInterval(() => setTic((x) => x + 1), 500)
    return () => window.clearInterval(t)
  }, [occupata])

  // Finché la TV non annuncia, il premio del giro pendente è ancora "in palio" per tutti.
  const premioNascosto = pendente?.tipo === 'premio' && !pendente.premio_annullato_il ? pendente.premio_id : null
  const premiVisibili = useMemo(() => {
    if (!premioNascosto || !premi.has(premioNascosto)) return premi
    const m = new Map(premi)
    const p = m.get(premioNascosto)!
    m.set(premioNascosto, { ...p, rimasti: Math.min(p.rimasti + 1, p.quantita), assegnati: Math.max(p.assegnati - 1, 0), assegnati_ruota: Math.max(p.assegnati_ruota - 1, 0) })
    return m
  }, [premi, premioNascosto])
  const vincitoriVisibili = useMemo(() => {
    if (!premioNascosto || !pendente) return vincitori
    const v = new Set(vincitori)
    v.delete(pendente.profilo_id)
    return v
  }, [vincitori, premioNascosto, pendente])

  // Mentre gira (e finché non è annunciato) lo spicchio resta com'era: statuina e colore cambiano a ruota ferma.
  const effettivi = useMemo(() => spicchiEffettivi(spicchi, premiVisibili, libera?.in_palio ?? {}),
    [spicchi, premiVisibili, libera?.in_palio])
  const congelati = useRef<Spicchio[]>([])
  if ((!animazione && !pendente) || congelati.current.length !== effettivi.length) congelati.current = effettivi

  return {
    pronto, spicchi: congelati.current, libera, occupata, pendente, turno, giriTurno, ultimoGiro: giriTurno[giriTurno.length - 1] ?? null,
    premi: premiVisibili, penitenze, nomi, vincitori: vincitoriVisibili, animazione, ricarica: carica,
  }
}
