import { supabase } from '../comune/supabase'
import { CANALE_PLAYER, EVENTO_STATO, type StatoPlayer, type VistaTv } from '../comune/player'
import type { Album, Brano, DitaStato, ListaScaletta, Proiezione, Versione, VoceScaletta } from '../comune/tipi'
import { NUMERO_DITA, numeroDito, scegliVersione } from '../comune/versioni'
import type { TestoDito } from '../comune/TestoDita'

// Motore del player: suona brani (anche in più parti), estratti del quiz e proiezioni sul Mac collegato alla TV,
// esegue i comandi della regia da comandi_regia e tiene aggiornata la riga serata.
// Non dipende da React: la TV si abbona ai cambi con ascolta().

type Parte = { percorso: string; durata_s: number | null }
type Riga = { id: number; comando: string; argomenti: Record<string, unknown>; creato_il: string }

export type Corrente =
  | {
      tipo: 'brano'
      brano: Brano
      versione: Versione
      album: Album | null
      testo: string | null
      scalettaId: number | null
      /** Durante una Dita (singola o recap): Dito in riproduzione, fin dove arriva e testi dal primo fino a lì. */
      dita: InfoDita | null
    }
  | { tipo: 'proiezione'; proiezione: Proiezione }

export type InfoDita = { numero: number; fino: number; testi: TestoDito[] }

export type Istantanea = {
  corrente: Corrente | null
  stato: StatoPlayer
  serveClic: boolean
  connesso: boolean
  serverOk: boolean
  avvisi: string[]
}

const PAUSA_TRA_BRANI_PREDEFINITA_S = 10
const COMANDI_SCADUTI_MS = 60_000
const FADE_MS = 300
const CHIAVE_IMPOSTAZIONI = 'antinatale-player-impostazioni'
const ATTESA_RECAP_MS = 10_000

export function urlMedia(percorso: string): string {
  return '/media/' + percorso.split('/').map(encodeURIComponent).join('/')
}

function messaggioFileMancante(el: HTMLMediaElement): string {
  const nome = decodeURIComponent((el.getAttribute('src') ?? '').replace('/media/', ''))
  return `Non riesco a suonare ${nome}: il file c'è nella cartella antinatale?`
}

export class Motore {
  readonly audio = new Audio()
  readonly estratto = new Audio()
  readonly video: HTMLVideoElement

  private brani = new Map<string, Brano & { intro_di: string | null }>()
  private versioni = new Map<number, Versione>()
  private versioniPerBrano = new Map<string, Versione[]>()
  private album = new Map<string, Album>()

  private corrente: Corrente | null = null
  private parti: Parte[] = []
  private indiceParte = 0
  private volume = 0.8
  private auto = true
  private pausaBrani = PAUSA_TRA_BRANI_PREDEFINITA_S
  private vista: VistaTv = 'auto'
  private errore: string | null = null
  private serveClic = false
  private connesso = false
  private serverOk = true
  private avvisi: string[] = []

  private estrattoAttivo = false
  private timerEstratto: number | null = null
  private timerFade: number | null = null
  private timerPausa: number | null = null
  private finePausa: number | null = null
  private prossimoTitolo: string | null = null

  // Dita: Dito ancora da suonare nella sequenza in corso (recap), fin dove arriva, voce della scaletta dell'intervallo.
  private codaDita: number[] = []
  private ditaFino: number | null = null
  private ditaScalettaId: number | null = null
  private testiDita: TestoDito[] = []
  // Domanda "Recap delle Dita?" in attesa di risposta dalla regia (10 s, poi parte senza recap).
  private domandaDita: { scalettaId: number; timer: number } | null = null

  private eseguiti = new Set<number>()
  private codaComandi: Promise<void> = Promise.resolve()
  private ascoltatori = new Set<() => void>()
  private canaleStato = supabase.channel(CANALE_PLAYER)
  private canaleComandi = supabase.channel('player-comandi')
  private intervalli: number[] = []
  private istantanea: Istantanea

  constructor() {
    const imp = JSON.parse(localStorage.getItem(CHIAVE_IMPOSTAZIONI) ?? '{}')
    if (typeof imp.volume === 'number') this.volume = imp.volume
    if (typeof imp.auto === 'boolean') this.auto = imp.auto
    if (typeof imp.pausaBrani === 'number') this.pausaBrani = imp.pausaBrani

    this.video = document.createElement('video')
    this.video.className = 'video-tv'
    this.video.playsInline = true
    document.body.appendChild(this.video)

    for (const el of [this.audio, this.video, this.estratto]) {
      el.preload = 'auto'
      el.addEventListener('error', () => this.segnalaErroreMedia(el))
    }
    this.audio.addEventListener('ended', () => this.parteFinita())
    this.video.addEventListener('ended', () => this.mediaFinito())
    for (const ev of ['play', 'pause', 'timeupdate', 'durationchange'] as const) {
      this.audio.addEventListener(ev, () => this.notifica())
      this.video.addEventListener(ev, () => this.notifica())
    }
    this.applicaVolume()
    this.istantanea = this.calcolaIstantanea()
  }

  // ------------------------------------------------------------------ avvio
  async avvia() {
    await this.caricaCatalogo()
    await supabase.from('serata').update({ in_riproduzione: false }).eq('id', 1)
    await supabase.from('dita_stato').update({ domanda_scaletta_id: null, domanda_scade_il: null }).eq('id', 1)

    this.canaleComandi
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'comandi_regia' }, (p) => this.accoda(p.new as Riga))
      .subscribe((stato) => {
        this.connesso = stato === 'SUBSCRIBED'
        if (this.connesso) this.recuperaComandi(false)
        this.notifica()
      })
    this.canaleStato.subscribe()

    await this.recuperaComandi(true)
    this.intervalli.push(
      window.setInterval(() => this.recuperaComandi(false), 4000),
      window.setInterval(() => this.inviaStato(), 1000),
      window.setInterval(() => this.controllaServer(), 15000),
    )
  }

  ferma() {
    this.intervalli.forEach(clearInterval)
    supabase.removeChannel(this.canaleComandi)
    supabase.removeChannel(this.canaleStato)
    this.audio.pause()
    this.video.pause()
    this.estratto.pause()
    this.video.remove()
  }

  private async caricaCatalogo() {
    const [b, v, a] = await Promise.all([
      supabase.from('brani').select('id, titolo, gruppo, gruppi, album_id, anno, traccia, tipo, votabile, testo_id, intro_di'),
      supabase.from('versioni').select('id, brano_id, percorso, album_id, durata_s, tipo, testo_id, parti').order('id'),
      supabase.from('album').select('id, titolo, gruppo, anno'),
    ])
    if (b.error || v.error || a.error) throw new Error(b.error?.message ?? v.error?.message ?? a.error?.message)
    this.brani = new Map((b.data as (Brano & { intro_di: string | null })[]).map((x) => [x.id, x]))
    this.versioni = new Map((v.data as Versione[]).map((x) => [x.id, x]))
    this.album = new Map((a.data as Album[]).map((x) => [x.id, x]))
    this.versioniPerBrano.clear()
    for (const x of this.versioni.values()) {
      const l = this.versioniPerBrano.get(x.brano_id) ?? []
      l.push(x)
      this.versioniPerBrano.set(x.brano_id, l)
    }
  }

  private async controllaServer() {
    try {
      const r = await fetch('/api/stato', { cache: 'no-store' })
      this.serverOk = r.ok
    } catch {
      this.serverOk = false
    }
    this.notifica()
  }

  // ------------------------------------------------------------------ comandi
  private async recuperaComandi(avvio: boolean) {
    const { data } = await supabase
      .from('comandi_regia')
      .select('id, comando, argomenti, creato_il')
      .is('eseguito_il', null)
      .order('id')
      .limit(50)
    for (const r of (data as Riga[]) ?? []) {
      if (avvio && Date.now() - new Date(r.creato_il).getTime() > COMANDI_SCADUTI_MS) {
        this.eseguiti.add(r.id)
        await supabase.from('comandi_regia').update({ eseguito_il: new Date().toISOString(), errore: 'Scaduto: arrivato prima che il player si accendesse' }).eq('id', r.id)
        continue
      }
      this.accoda(r)
    }
  }

  private accoda(r: Riga) {
    if (this.eseguiti.has(r.id)) return
    this.eseguiti.add(r.id)
    this.codaComandi = this.codaComandi.then(async () => {
      let errore: string | null = null
      try {
        await this.esegui(r.comando, r.argomenti ?? {})
      } catch (e) {
        errore = e instanceof Error ? e.message : String(e)
        this.avvisa(errore)
      }
      await supabase.from('comandi_regia').update({ eseguito_il: new Date().toISOString(), errore }).eq('id', r.id)
    })
  }

  /** Esegue un comando: lo usano sia la regia (via database) sia le scorciatoie da tastiera. */
  async esegui(comando: string, a: Record<string, unknown> = {}) {
    switch (comando) {
      case 'play':
        return this.suona({
          branoId: a.brano_id as string | undefined,
          versioneId: a.versione_id as number | undefined,
          scalettaId: a.scaletta_id as number | undefined,
          conIntro: a.con_intro !== false,
        })
      case 'play_pausa':
        return this.playPausa()
      case 'pausa':
        return this.pausa()
      case 'riprendi':
        return this.riprendi()
      case 'stop':
        return this.stop()
      case 'prossimo':
        return this.prossimo()
      case 'precedente':
        return this.precedente()
      case 'volume': {
        const v = typeof a.valore === 'number' ? a.valore : this.volume + (typeof a.delta === 'number' ? a.delta : 0)
        return this.impostaVolume(v)
      }
      case 'cerca':
        return this.cerca(typeof a.posizione_s === 'number' ? a.posizione_s : this.posizione() + Number(a.delta_s ?? 0))
      case 'proiezione':
        return this.proietta(String(a.proiezione_id))
      case 'estratto':
        return this.suonaEstratto(String(a.percorso ?? this.versioni.get(Number(a.versione_id))?.percorso ?? ''), Number(a.inizio_s ?? 0), Number(a.durata_s ?? 10))
      case 'auto':
        this.auto = Boolean(a.attivo)
        if (!this.auto) this.annullaPausa()
        this.salvaImpostazioni()
        return this.notifica()
      case 'pausa_brani':
        // secondi di classifica tra un brano e l'altro con l'automatico acceso (0-120)
        this.pausaBrani = Math.max(0, Math.min(120, Math.round(Number(a.secondi ?? PAUSA_TRA_BRANI_PREDEFINITA_S))))
        this.salvaImpostazioni()
        return this.notifica()
      case 'vista':
        this.vista = (['auto', 'testo', 'classifica', 'logo'] as VistaTv[]).includes(a.vista as VistaTv) ? (a.vista as VistaTv) : 'auto'
        return this.notifica()
      case 'dita':
        return this.comandoDita(Boolean(a.recap), a.avanza !== false, typeof a.scaletta_id === 'number' ? a.scaletta_id : null)
      case 'scaletta_attiva':
        return this.cambiaScaletta(a.lista === 'intervallo' ? 'intervallo' : 'principale', Boolean(a.subito))
      case 'ricarica':
        window.setTimeout(() => window.location.reload(), 300)
        return
      case 'rileggi_proiezioni':
        window.dispatchEvent(new Event('antinatale-rileggi-proiezioni'))
        return
      default:
        throw new Error(`Comando sconosciuto: ${comando}`)
    }
  }

  // ------------------------------------------------------------------ brani
  /** Versione automatica: la live se c'è (regola unica in src/comune/versioni.ts, la stessa che mostra la regia). */
  scegliVersione(branoId: string): Versione | null {
    return scegliVersione(this.versioniPerBrano.get(branoId) ?? [], this.brani.get(branoId)?.album_id)
  }

  private introPer(versione: Versione): Parte[] {
    for (const b of this.brani.values()) {
      if (b.tipo !== 'intro' || b.intro_di !== versione.brano_id) continue
      const v = (this.versioniPerBrano.get(b.id) ?? []).find((x) => x.album_id === versione.album_id)
      if (v) return [{ percorso: v.percorso, durata_s: v.durata_s }]
    }
    return []
  }

  private async suona(o: { branoId?: string; versioneId?: number; scalettaId?: number; conIntro: boolean; dita?: { numero: number; fino: number } }): Promise<void> {
    let { branoId, versioneId, conIntro } = o
    const scalettaId = o.scalettaId ?? null
    if (scalettaId != null && !branoId) {
      const { data } = await supabase.from('scaletta').select('brano_id, versione_id, tipo, lista').eq('id', scalettaId).single()
      if (!data) throw new Error('Voce della scaletta non trovata')
      if (data.tipo === 'dita') return this.intervalloDita(scalettaId)
      branoId = data.brano_id ?? undefined
      versioneId = versioneId ?? data.versione_id ?? undefined
      if (data.lista === 'intervallo') conIntro = false // scaletta secondaria: niente intro staccate
    }
    if (!o.dita) this.annullaDita()
    this.annullaDomandaDita()
    let versione = versioneId != null ? this.versioni.get(versioneId) ?? null : null
    if (!versione && versioneId != null) {
      await this.caricaCatalogo()
      versione = this.versioni.get(versioneId) ?? null
    }
    if (!branoId && versione) branoId = versione.brano_id
    if (!branoId) throw new Error('Quale brano?')
    if (!this.brani.has(branoId)) await this.caricaCatalogo()
    const brano = this.brani.get(branoId)
    if (!brano) throw new Error(`Brano sconosciuto: ${branoId}`)
    versione = versione ?? this.scegliVersione(branoId)
    if (!versione) throw new Error(`Nessun file per "${brano.titolo}"`)

    this.annullaPausa()
    this.fermaEstratto()
    this.video.pause()
    this.video.removeAttribute('src')
    this.errore = null

    const principali: Parte[] = versione.parti?.length
      ? versione.parti.map((p) => ({ percorso: p.percorso, durata_s: p.durata_s }))
      : [{ percorso: versione.percorso, durata_s: versione.durata_s }]
    this.parti = [...(conIntro ? this.introPer(versione) : []), ...principali]
    this.indiceParte = 0
    this.corrente = {
      tipo: 'brano', brano, versione,
      album: this.album.get(versione.album_id ?? brano.album_id ?? '') ?? null,
      testo: null, scalettaId,
      dita: o.dita ? { ...o.dita, testi: this.testiDita } : null,
    }
    if (this.vista === 'testo' || this.vista === 'classifica') this.vista = 'auto'
    try {
      await this.caricaParte(0, true)
    } catch (e) {
      // File mancante o illeggibile: la TV non deve restare sul titolo di un brano che non suona.
      this.corrente = null
      this.parti = []
      this.notifica()
      throw e
    }

    const ora = new Date().toISOString()
    await supabase.from('serata').update({
      media_tipo: 'brano', brano_id: brano.id, versione_id: versione.id, proiezione_id: null,
      scaletta_id: scalettaId, in_riproduzione: true, iniziato_il: ora,
    }).eq('id', 1)
    if (scalettaId != null) await supabase.from('scaletta').update({ suonato_il: ora }).eq('id', scalettaId)

    const testoId = versione.testo_id ?? brano.testo_id
    if (testoId) {
      const { data } = await supabase.from('testi').select('testo').eq('id', testoId).single()
      if (this.corrente?.tipo === 'brano' && this.corrente.versione.id === versione.id) {
        this.corrente = { ...this.corrente, testo: data?.testo ?? null }
      }
    }
    if (!o.dita) supabase.from('dita_stato').update({ fino_a: null }).eq('id', 1).not('fino_a', 'is', null).then(() => undefined)
    this.aggiornaProssimo()
    this.notifica()
  }

  private async caricaParte(i: number, suona: boolean) {
    this.indiceParte = i
    this.audio.src = urlMedia(this.parti[i].percorso)
    this.audio.currentTime = 0
    if (suona) await this.playSicuro(this.audio)
  }

  private async parteFinita() {
    if (this.indiceParte + 1 < this.parti.length) {
      await this.caricaParte(this.indiceParte + 1, true)
      return
    }
    await this.mediaFinito()
  }

  private async mediaFinito() {
    const eraProiezione = this.corrente?.tipo === 'proiezione'
    await supabase.from('serata').update({ in_riproduzione: false }).eq('id', 1)
    if (eraProiezione) {
      this.corrente = null
      this.video.removeAttribute('src')
      await supabase.from('serata').update({ media_tipo: null, proiezione_id: null }).eq('id', 1)
    } else if (this.codaDita.length) {
      // Recap delle Dita: i Dito vanno di fila, senza pausa.
      await this.suonaProssimoDito().catch((e) => this.avvisa(e.message))
    } else {
      // Fine del brano: la TV mostra la classifica e, se l'automatico è acceso, dopo una pausa parte il prossimo.
      const finito = this.corrente?.tipo === 'brano' ? this.corrente.scalettaId : null
      this.corrente = null
      this.parti = []
      this.annullaDita()
      if (this.auto) {
        const prossimo = await this.trovaVicino(+1, finito)
        if (prossimo) {
          this.finePausa = Date.now() + this.pausaBrani * 1000
          this.timerPausa = window.setTimeout(async () => {
            this.timerPausa = null
            this.finePausa = null
            // Si ricalcola adesso: nel frattempo la regia può aver cambiato scaletta (principale/intervallo).
            const p = (await this.trovaVicino(+1, finito).catch(() => null)) ?? prossimo
            this.suona({ scalettaId: p.id, conIntro: true }).catch((e) => this.avvisa(e.message))
          }, this.pausaBrani * 1000)
        }
      }
    }
    this.notifica()
  }

  private annullaPausa() {
    if (this.timerPausa != null) clearTimeout(this.timerPausa)
    this.timerPausa = null
    this.finePausa = null
  }

  /**
   * Voce della scaletta attiva (principale o intervallo) prima (-1) o dopo (+1) quella corrente; se la corrente non è
   * in quella lista, la prima non ancora suonata (così cambiando scaletta si riparte da dove era rimasta).
   * L'intervallo ricomincia da capo quando finisce.
   */
  private async trovaVicino(verso: 1 | -1, riferimento?: number | null): Promise<VoceScaletta | null> {
    const { data: s } = await supabase.from('serata').select('scaletta_id, scaletta_attiva').eq('id', 1).single()
    const attiva: ListaScaletta = s?.scaletta_attiva === 'intervallo' ? 'intervallo' : 'principale'
    const { data } = await supabase.from('scaletta').select('id, posizione, brano_id, versione_id, suonato_il, tipo, lista')
      .eq('lista', attiva).order('posizione').order('id')
    const lista = (data as VoceScaletta[]) ?? []
    const rif = riferimento ?? (this.corrente?.tipo === 'brano' ? this.corrente.scalettaId : null) ?? s?.scaletta_id ?? null
    const i = rif != null ? lista.findIndex((v) => v.id === rif) : -1
    let trovata = i >= 0 ? lista[i + verso] ?? null : verso === 1 ? lista.find((v) => !v.suonato_il) ?? null : null
    if (!trovata && verso === 1 && attiva === 'intervallo' && lista.length) {
      await supabase.from('scaletta').update({ suonato_il: null }).eq('lista', 'intervallo').not('suonato_il', 'is', null)
      trovata = lista[0]
    }
    return trovata
  }

  private titoloVoce(v: VoceScaletta): string | null {
    if (v.tipo === 'dita') return '🖕 Dita dei San Culamo'
    return this.brani.get(v.brano_id ?? '')?.titolo ?? null
  }

  private async aggiornaProssimo() {
    const p = this.codaDita.length ? null : await this.trovaVicino(+1)
    this.prossimoTitolo = this.codaDita.length ? `Dito ${this.codaDita[0]}` : p ? this.titoloVoce(p) : null
    this.notifica()
  }

  private async prossimo() {
    this.annullaPausa()
    if (this.codaDita.length) return this.suonaProssimoDito()
    const p = await this.trovaVicino(+1)
    if (!p) {
      await this.stop()
      throw new Error('La scaletta è finita')
    }
    await this.suona({ scalettaId: p.id, conIntro: true })
  }

  private async precedente() {
    if (this.corrente && this.posizione() > 5) return this.cerca(0)
    this.annullaPausa()
    const p = await this.trovaVicino(-1)
    if (!p) return this.cerca(0)
    await this.suona({ scalettaId: p.id, conIntro: true })
  }

  // ------------------------------------------------------------------ scaletta attiva
  /** Principale ↔ intervallo: il brano in corso finisce (o si salta subito) e si riparte da dove quella scaletta era rimasta. */
  private async cambiaScaletta(lista: ListaScaletta, subito: boolean) {
    const { error } = await supabase.from('serata').update({ scaletta_attiva: lista }).eq('id', 1)
    if (error) throw new Error(error.message)
    if (subito) {
      this.annullaDita()
      return this.prossimo()
    }
    await this.aggiornaProssimo()
  }

  // ------------------------------------------------------------------ Dita dei San Culamo
  private async leggiDita(): Promise<DitaStato> {
    const { data, error } = await supabase.from('dita_stato').select('*').eq('id', 1).single()
    if (error || !data) throw new Error('Stato delle Dita non trovato')
    return data as DitaStato
  }

  /** Arrivato a un intervallo Dita della scaletta: chiede il recap alla regia (se l'interruttore è acceso) o parte subito. */
  private async intervalloDita(scalettaId: number): Promise<void> {
    this.annullaPausa()
    const st = await this.leggiDita()
    if (st.prossimo > NUMERO_DITA) {
      // Dita finite: l'intervallo si salta.
      await supabase.from('scaletta').update({ suonato_il: new Date().toISOString() }).eq('id', scalettaId)
      this.avvisa('Le Dita sono finite: salto l\'intervallo')
      const p = await this.trovaVicino(+1, scalettaId)
      if (p) return this.suona({ scalettaId: p.id, conIntro: true })
      return
    }
    if (st.recap === 'mai') return this.avviaDita(false, true, scalettaId)
    if (st.recap === 'sempre') return this.avviaDita(true, true, scalettaId)
    // In attesa della risposta il brano in corso (se c'è) si ferma.
    this.audio.pause()
    this.annullaDomandaDita()
    const timer = window.setTimeout(() => {
      if (this.domandaDita?.scalettaId !== scalettaId) return
      this.avviaDita(false, true, scalettaId).catch((e) => this.avvisa(e.message))
    }, ATTESA_RECAP_MS)
    this.domandaDita = { scalettaId, timer }
    await supabase.from('dita_stato').update({
      domanda_scaletta_id: scalettaId, domanda_scade_il: new Date(Date.now() + ATTESA_RECAP_MS).toISOString(),
    }).eq('id', 1)
    this.prossimoTitolo = `Dito ${st.prossimo}`
    this.notifica()
  }

  private async comandoDita(recap: boolean, avanza: boolean, scalettaId: number | null) {
    if (scalettaId != null && this.domandaDita?.scalettaId !== scalettaId) {
      throw new Error('Troppo tardi: le Dita sono già partite senza recap')
    }
    await this.avviaDita(recap, avanza, scalettaId ?? null)
  }

  /** avanza: il prossimo Dito (recap = dal primo fino a lui), poi avanza; senza avanzare: recap fino all'ultimo suonato. */
  private async avviaDita(recap: boolean, avanza: boolean, scalettaId: number | null) {
    this.annullaDomandaDita()
    const st = await this.leggiDita()
    let fino: number
    if (avanza) {
      fino = st.prossimo
      if (fino > NUMERO_DITA) throw new Error('Le Dita sono finite: sono già stati suonati tutti e 14')
      const { error } = await supabase.from('dita_stato').update({ prossimo: fino + 1, fino_a: fino }).eq('id', 1)
      if (error) throw new Error(error.message)
    } else {
      fino = Math.min(NUMERO_DITA, st.prossimo - 1)
      if (fino < 1) throw new Error('Nessun Dito ancora suonato: niente da ricapitolare')
      await supabase.from('dita_stato').update({ fino_a: fino }).eq('id', 1)
    }
    await this.caricaTestiDita(fino)
    const da = recap ? 1 : fino
    this.codaDita = Array.from({ length: fino - da + 1 }, (_, i) => da + i)
    this.ditaFino = fino
    this.ditaScalettaId = scalettaId
    await this.suonaProssimoDito()
  }

  private async suonaProssimoDito() {
    const numero = this.codaDita.shift()
    if (numero == null || this.ditaFino == null) return
    await this.suona({ branoId: `dito-${numero}`, scalettaId: this.ditaScalettaId ?? undefined, conIntro: false, dita: { numero, fino: this.ditaFino } })
  }

  private async caricaTestiDita(fino: number) {
    const ids = Array.from({ length: fino }, (_, i) => `dito-${i + 1}`)
    const testoDi = new Map<number, string | null>()
    const idTesti = ids.map((id) => this.brani.get(id)?.testo_id).filter((x): x is string => !!x)
    if (idTesti.length) {
      const { data } = await supabase.from('testi').select('id, testo').in('id', idTesti)
      const perId = new Map(((data as { id: string; testo: string }[]) ?? []).map((t) => [t.id, t.testo]))
      for (const id of ids) testoDi.set(numeroDito(id)!, perId.get(this.brani.get(id)?.testo_id ?? '') ?? null)
    }
    this.testiDita = ids.map((id) => ({ numero: numeroDito(id)!, testo: testoDi.get(numeroDito(id)!) ?? null }))
  }

  private annullaDita() {
    this.codaDita = []
    this.ditaFino = null
    this.ditaScalettaId = null
  }

  private annullaDomandaDita() {
    if (!this.domandaDita) return
    clearTimeout(this.domandaDita.timer)
    this.domandaDita = null
    supabase.from('dita_stato').update({ domanda_scaletta_id: null, domanda_scade_il: null }).eq('id', 1).then(() => undefined)
  }

  // ------------------------------------------------------------------ trasporto
  private elementoAttivo(): HTMLMediaElement | null {
    if (!this.corrente) return null
    return this.corrente.tipo === 'proiezione' ? this.video : this.audio
  }

  private async playPausa() {
    if (this.estrattoAttivo) return this.fermaEstratto()
    const el = this.elementoAttivo()
    if (!el) return this.prossimo()
    return el.paused ? this.riprendi() : this.pausa()
  }

  private async pausa() {
    this.annullaPausa()
    this.fermaEstratto()
    const el = this.elementoAttivo()
    if (el && !el.paused) el.pause()
    await supabase.from('serata').update({ in_riproduzione: false }).eq('id', 1)
    this.notifica()
  }

  private async riprendi() {
    const el = this.elementoAttivo()
    if (!el) return this.prossimo()
    this.fermaEstratto()
    await this.playSicuro(el)
    await supabase.from('serata').update({ in_riproduzione: true }).eq('id', 1)
    this.notifica()
  }

  private async stop() {
    this.annullaPausa()
    this.annullaDita()
    this.annullaDomandaDita()
    this.fermaEstratto()
    this.audio.pause()
    this.video.pause()
    this.video.removeAttribute('src')
    this.corrente = null
    this.parti = []
    await supabase.from('serata').update({
      media_tipo: null, brano_id: null, versione_id: null, proiezione_id: null, scaletta_id: null, in_riproduzione: false,
    }).eq('id', 1)
    this.notifica()
  }

  private posizione(): number {
    if (this.corrente?.tipo === 'proiezione') return this.video.currentTime || 0
    let s = 0
    for (let i = 0; i < this.indiceParte; i++) s += this.parti[i].durata_s ?? 0
    return s + (this.audio.currentTime || 0)
  }

  private durata(): number {
    if (this.corrente?.tipo === 'proiezione') return Number.isFinite(this.video.duration) ? this.video.duration : 0
    if (!this.parti.length) return 0
    if (this.parti.length === 1) return Number.isFinite(this.audio.duration) && this.audio.duration ? this.audio.duration : this.parti[0].durata_s ?? 0
    return this.parti.reduce((t, p) => t + (p.durata_s ?? 0), 0)
  }

  private async cerca(s: number) {
    if (this.corrente?.tipo === 'proiezione') {
      this.video.currentTime = Math.max(0, s)
      return this.notifica()
    }
    if (!this.parti.length) return
    let resto = Math.max(0, s)
    for (let i = 0; i < this.parti.length; i++) {
      const d = this.parti[i].durata_s ?? Infinity
      if (resto < d || i === this.parti.length - 1) {
        if (i !== this.indiceParte) await this.caricaParte(i, !this.audio.paused)
        this.audio.currentTime = resto
        break
      }
      resto -= d
    }
    this.notifica()
  }

  private impostaVolume(v: number) {
    this.volume = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100
    this.applicaVolume()
    this.salvaImpostazioni()
    this.notifica()
  }

  private applicaVolume() {
    this.audio.volume = this.volume
    this.video.volume = this.volume
    if (!this.timerFade) this.estratto.volume = this.estrattoAttivo ? this.volume : 0
  }

  private salvaImpostazioni() {
    localStorage.setItem(CHIAVE_IMPOSTAZIONI, JSON.stringify({ volume: this.volume, auto: this.auto, pausaBrani: this.pausaBrani }))
  }

  private async playSicuro(el: HTMLMediaElement) {
    try {
      await el.play()
      this.serveClic = false
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') {
        this.serveClic = true
        this.notifica()
        throw new Error('Il browser blocca l’audio: clicca una volta sulla TV')
      }
      if (e instanceof DOMException && e.name === 'AbortError') return
      if (e instanceof DOMException && e.name === 'NotSupportedError') throw new Error(messaggioFileMancante(el))
      throw e
    }
  }

  /** Dopo un clic sulla pagina il browser permette l'audio: riprende ciò che era bloccato. */
  async sbloccaAudio() {
    this.serveClic = false
    const el = this.estrattoAttivo ? this.estratto : this.elementoAttivo()
    if (el && el.paused && el.src) await el.play().catch(() => undefined)
    this.notifica()
  }

  // ------------------------------------------------------------------ proiezioni
  private async proietta(id: string) {
    const { data, error } = await supabase.from('proiezioni').select('*').eq('id', id).single()
    if (error || !data) throw new Error('Proiezione non trovata')
    const p = data as Proiezione
    if (!p.disponibile) throw new Error(`"${p.titolo}" non è ancora nella cartella Proiezioni`)
    this.annullaPausa()
    this.fermaEstratto()
    this.audio.pause()
    this.parti = []
    this.corrente = { tipo: 'proiezione', proiezione: p }
    this.video.src = urlMedia(p.percorso)
    this.video.currentTime = 0
    await this.playSicuro(this.video)
    await supabase.from('serata').update({
      media_tipo: 'proiezione', proiezione_id: p.id, brano_id: null, versione_id: null, scaletta_id: null,
      in_riproduzione: true, iniziato_il: new Date().toISOString(),
    }).eq('id', 1)
    this.notifica()
  }

  // ------------------------------------------------------------------ estratto del quiz
  // Non tocca serata.brano_id né la TV: la risposta resta segreta.
  private async suonaEstratto(percorso: string, inizio: number, durata: number) {
    if (!percorso) throw new Error('Estratto senza percorso')
    this.annullaPausa()
    this.fermaEstratto()
    const el = this.elementoAttivo()
    if (el && !el.paused) {
      el.pause()
      await supabase.from('serata').update({ in_riproduzione: false }).eq('id', 1)
    }
    this.estrattoAttivo = true
    this.estratto.volume = 0
    this.estratto.src = urlMedia(percorso)
    await new Promise<void>((ok, ko) => {
      const pronto = () => {
        this.estratto.removeEventListener('loadedmetadata', pronto)
        this.estratto.removeEventListener('error', errore)
        ok()
      }
      const errore = () => {
        this.estratto.removeEventListener('loadedmetadata', pronto)
        ko(new Error(`Non trovo il file dell'estratto: ${percorso}`))
      }
      this.estratto.addEventListener('loadedmetadata', pronto)
      this.estratto.addEventListener('error', errore)
    })
    this.estratto.currentTime = Math.max(0, inizio)
    await this.playSicuro(this.estratto)
    this.dissolvi(this.volume)
    this.timerEstratto = window.setTimeout(() => {
      this.dissolvi(0, () => this.fermaEstratto())
    }, Math.max(0, durata * 1000 - FADE_MS))
    this.notifica()
  }

  private dissolvi(verso: number, fatto?: () => void) {
    if (this.timerFade) clearInterval(this.timerFade)
    const da = this.estratto.volume
    const t0 = performance.now()
    this.timerFade = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / FADE_MS)
      this.estratto.volume = Math.min(1, Math.max(0, da + (verso - da) * k))
      if (k >= 1) {
        clearInterval(this.timerFade!)
        this.timerFade = null
        fatto?.()
      }
    }, 30)
  }

  private fermaEstratto() {
    if (this.timerEstratto) clearTimeout(this.timerEstratto)
    if (this.timerFade) clearInterval(this.timerFade)
    this.timerEstratto = null
    this.timerFade = null
    if (this.estrattoAttivo) {
      this.estratto.pause()
      this.estratto.removeAttribute('src')
      this.estrattoAttivo = false
      this.notifica()
    }
  }

  // ------------------------------------------------------------------ stato
  private segnalaErroreMedia(el: HTMLMediaElement) {
    if (!el.getAttribute('src')) return
    this.avvisa(messaggioFileMancante(el))
  }

  avvisa(testo: string) {
    if (this.avvisi.includes(testo)) return
    this.errore = testo
    this.avvisi = [...this.avvisi.slice(-2), testo]
    this.notifica()
    window.setTimeout(() => {
      this.avvisi = this.avvisi.filter((a) => a !== testo)
      if (this.errore === testo) this.errore = null
      this.notifica()
    }, 8000)
  }

  private calcolaStato(): StatoPlayer {
    const c = this.corrente
    const el = this.elementoAttivo()
    return {
      media: this.estrattoAttivo ? 'estratto' : c?.tipo ?? null,
      titolo: c ? (c.tipo === 'brano' ? c.brano.titolo : c.proiezione.titolo) : null,
      sottotitolo: c?.tipo === 'brano' ? [c.brano.gruppo, c.album?.titolo].filter(Boolean).join(' · ') : null,
      in_riproduzione: this.estrattoAttivo || (!!el && !el.paused),
      posizione_s: this.posizione(),
      durata_s: this.durata(),
      volume: this.volume,
      auto: this.auto,
      pausa_brani_s: this.pausaBrani,
      vista: this.vista,
      prossimo: this.prossimoTitolo,
      dita: c?.tipo === 'brano' && c.dita ? { numero: c.dita.numero, fino: c.dita.fino } : null,
      pausa_tra_brani_s: this.finePausa ? Math.max(0, Math.ceil((this.finePausa - Date.now()) / 1000)) : null,
      errore: this.errore,
      inviato_il: Date.now(),
    }
  }

  private calcolaIstantanea(): Istantanea {
    return {
      corrente: this.corrente,
      stato: this.calcolaStato(),
      serveClic: this.serveClic,
      connesso: this.connesso,
      serverOk: this.serverOk,
      avvisi: this.avvisi,
    }
  }

  private inviaStato() {
    this.notifica()
    this.canaleStato.send({ type: 'broadcast', event: EVENTO_STATO, payload: this.istantanea.stato })
  }

  private notifica() {
    this.istantanea = this.calcolaIstantanea()
    this.ascoltatori.forEach((f) => f())
  }

  leggi = (): Istantanea => this.istantanea

  ascolta = (f: () => void) => {
    this.ascoltatori.add(f)
    return () => {
      this.ascoltatori.delete(f)
    }
  }
}
