import { supabase } from '../comune/supabase'
import { urlMedia } from './motore'

// Il player rilegge la cartella Proiezioni (tramite il server locale) e aggiorna la tabella proiezioni:
// i video diventano disponibili, i segnaposto .lnk e gli AVI non ancora convertiti restano in elenco ma non si possono avviare.

type VoceCartella = { percorso: string; nome: string; tipo: 'video' | 'segnaposto' | 'da-convertire' }

export function idProiezione(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/_(\d{3,4}p)$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

export function titoloProiezione(nome: string): string {
  return nome
    .replace(/_(\d{3,4}p)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/(?<=\S)-(?=\S)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function durataVideo(percorso: string): Promise<number | null> {
  return new Promise((ok) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    const fine = (d: number | null) => {
      v.removeAttribute('src')
      v.load()
      ok(d)
    }
    v.onloadedmetadata = () => fine(Number.isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : null)
    v.onerror = () => fine(null)
    window.setTimeout(() => fine(null), 10000)
    v.src = urlMedia(percorso)
  })
}

export async function sincronizzaProiezioni(): Promise<string | null> {
  let voci: VoceCartella[]
  try {
    const r = await fetch('/api/proiezioni', { cache: 'no-store' })
    if (!r.ok) return `Il server locale risponde ${r.status}`
    voci = await r.json()
  } catch {
    return 'Server locale del player non raggiungibile: hai aperto la TV dal doppio clic su "Antinatale Player"?'
  }
  const { data: esistenti } = await supabase.from('proiezioni').select('id, percorso, durata_s')
  const vecchie = new Map((esistenti ?? []).map((p) => [p.id as string, p as { id: string; percorso: string; durata_s: number | null }]))

  const righe = []
  const visti = new Set<string>()
  for (const v of voci) {
    const id = idProiezione(v.nome)
    if (!id || visti.has(id)) continue
    visti.add(id)
    const disponibile = v.tipo === 'video'
    const prima = vecchie.get(id)
    const durata = disponibile ? (prima?.percorso === v.percorso && prima.durata_s) || (await durataVideo(v.percorso)) : null
    righe.push({
      id, titolo: titoloProiezione(v.nome) + (v.tipo === 'da-convertire' ? ' (in conversione)' : ''),
      percorso: v.percorso, durata_s: durata, disponibile, aggiornato_il: new Date().toISOString(),
    })
  }
  if (righe.length) {
    // Un percorso già usato da un'altra riga (file rinominato) va liberato prima dell'upsert: percorso è unico.
    for (const r of righe) {
      for (const p of vecchie.values()) {
        if (p.percorso === r.percorso && p.id !== r.id) {
          await supabase.from('proiezioni').update({ percorso: `${p.percorso}#vecchio-${p.id}`, disponibile: false }).eq('id', p.id)
        }
      }
    }
    const { error } = await supabase.from('proiezioni').upsert(righe, { onConflict: 'id' })
    if (error) return `Aggiornamento proiezioni: ${error.message}`
  }
  const sparite = [...vecchie.keys()].filter((id) => !visti.has(id))
  if (sparite.length) await supabase.from('proiezioni').update({ disponibile: false }).in('id', sparite)
  return null
}
