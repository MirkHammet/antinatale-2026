import { supabase } from './supabase'

// Le immagini dei Prophilax non stanno nel repository pubblico: sono nel bucket privato "grafica",
// leggibile solo dagli ospiti dopo l'accesso.
const cache = new Map<string, Promise<string | null>>()

export function urlGrafica(nome: string): Promise<string | null> {
  if (!cache.has(nome)) {
    cache.set(
      nome,
      supabase.storage
        .from('grafica')
        .createSignedUrl(nome, 60 * 60 * 24)
        .then(({ data }) => data?.signedUrl ?? null),
    )
  }
  return cache.get(nome)!
}

// URL firmati delle foto profilo, tenuti in memoria finché non stanno per scadere: le classifiche si
// ricaricano spesso in diretta e così non richiedono ogni volta le stesse firme.
const DURATA_FIRMA_S = 60 * 60 * 6
const facceInMemoria = new Map<string, { url: string; scade: number }>()

export async function urlFacce(percorsi: string[]): Promise<Record<string, string>> {
  const adesso = Date.now()
  const validi = [...new Set(percorsi.filter(Boolean))]
  const mancanti = validi.filter((p) => (facceInMemoria.get(p)?.scade ?? 0) < adesso + 10 * 60 * 1000)
  if (mancanti.length) {
    const { data } = await supabase.storage.from('facce').createSignedUrls(mancanti, DURATA_FIRMA_S)
    for (const d of data ?? []) {
      if (d.path && d.signedUrl) facceInMemoria.set(d.path, { url: d.signedUrl, scade: adesso + DURATA_FIRMA_S * 1000 })
    }
  }
  return Object.fromEntries(validi.filter((p) => facceInMemoria.has(p)).map((p) => [p, facceInMemoria.get(p)!.url]))
}
