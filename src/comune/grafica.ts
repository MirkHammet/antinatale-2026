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

export async function urlFacce(percorsi: string[]): Promise<Record<string, string>> {
  const validi = percorsi.filter(Boolean)
  if (!validi.length) return {}
  const { data } = await supabase.storage.from('facce').createSignedUrls(validi, 60 * 60 * 6)
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]))
}
