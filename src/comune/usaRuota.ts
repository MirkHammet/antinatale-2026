import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useRicaricaSu } from './usaDati'
import { DURATA_GIRO_MS, type Giro, type Penitenza, type PremioStato, type Spicchio, type Turno } from './ruota'

export type StatoRuota = {
  pronto: boolean
  spicchi: Spicchio[]
  turno: Turno | null // il turno in corso, o l'ultimo concluso
  giriTurno: Giro[] // giri del turno mostrato, in ordine
  ultimoGiro: Giro | null
  premi: Map<number, PremioStato>
  penitenze: Map<number, Penitenza>
  nomi: Map<string, { nome: string; soprannome: string | null; foto_path: string | null }>
  vincitori: Set<string> // chi ha un premio valido: se gira, gira senza premio
  // true mentre l'ultimo giro è ancora in animazione su questo dispositivo (contato da quando è arrivato qui,
  // così non contano gli orologi sballati dei telefoni)
  animazione: boolean
  ricarica: () => void
}

// Stato completo della ruota, seguito in Realtime. Lo usano telefono, regia e TV.
// ritardoMs allunga l'animazione su questo dispositivo: il telefono svela l'esito dopo la TV.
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
  const visti = useRef<Set<number> | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const ultimaRichiesta = useRef(0)

  const carica = useCallback(async () => {
    // più eventi Realtime arrivano insieme: vale solo la risposta dell'ultima richiesta
    const richiesta = ++ultimaRichiesta.current
    const [sp, tu, pr, pe, pf, vi] = await Promise.all([
      supabase.from('ruota_spicchi').select('*').eq('attivo', true).order('ordine'),
      supabase.from('ruota_turni').select('*').order('id', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('ruota_premi_stato').select('*').order('id'),
      supabase.from('ruota_penitenze').select('id, testo, attiva'),
      supabase.from('profili').select('id, nome, soprannome, foto_path'),
      supabase.from('ruota_giri').select('profilo_id').eq('tipo', 'premio').is('premio_annullato_il', null),
    ])
    const t = (tu.data as Turno | null) ?? null
    let giri: Giro[] = []
    if (t) {
      const g = await supabase.from('ruota_giri').select('*').eq('turno_id', t.id).order('numero')
      giri = (g.data as Giro[]) ?? []
    }
    if (richiesta !== ultimaRichiesta.current) return
    setSpicchi((sp.data as Spicchio[]) ?? [])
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
      avviaAnimazione()
    }
    setPronto(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function avviaAnimazione() {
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
        avviaAnimazione()
      })
      .subscribe()
    return () => {
      supabase.removeChannel(canale)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])
  useRicaricaSu(['ruota_turni', 'ruota_giri', 'ruota_premi'], carica)

  return {
    pronto, spicchi, turno, giriTurno, ultimoGiro: giriTurno[giriTurno.length - 1] ?? null,
    premi, penitenze, nomi, vincitori, animazione, ricarica: carica,
  }
}
