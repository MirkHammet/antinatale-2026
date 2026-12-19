// Funzione edge "grafica-serata": serve a preparare da riga di comando le immagini degli spettacoli
// (foto dell'Ultima Cena). Protetta dal token_import in impostazioni; si usa da riga di comando, mai dall'app.
// Corpo:
//   { token, azione: "facce" }  -> URL firmati (10 minuti) delle facce dei partecipanti, con numero di biglietto
//   { token, azione: "carica", nome: "ultima-cena/xxx.jpg", base64 } -> carica nel bucket privato "grafica"
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

function chiaveSegreta(): string {
  const nuove = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (nuove) {
    try {
      const k = JSON.parse(nuove)['default']
      if (k) return k
    } catch (_) { /* chiave legacy */ }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
}

const json = (stato: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status: stato, headers: { 'Content-Type': 'application/json' } })

// Solo la cartella degli spettacoli: il resto della grafica non si tocca da qui.
const NOME_VALIDO = /^(ultima-cena|spettacoli)\/[a-z0-9][a-z0-9-]*\.(jpg|png)$/

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { errore: 'metodo' })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, chiaveSegreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const corpo = await req.json().catch(() => null) as
    { token?: string; azione?: string; nome?: string; base64?: string } | null
  const { data: tok } = await admin.from('impostazioni').select('valore').eq('chiave', 'token_import').maybeSingle()
  if (!tok?.valore || !corpo || corpo.token !== tok.valore) return json(403, { errore: 'token' })

  if (corpo.azione === 'facce') {
    const { data, error } = await admin.from('biglietti')
      .select('numero, profili!inner(id, nome, slug, foto_path)')
      .order('numero')
    if (error) return json(500, { errore: error.message })
    const righe = (data ?? []) as unknown as { numero: number; profili: { id: string; nome: string; slug: string; foto_path: string | null } }[]
    const percorsi = righe.map((r) => r.profili.foto_path).filter((p): p is string => !!p)
    const { data: firme } = await admin.storage.from('facce').createSignedUrls(percorsi, 600)
    const url = new Map((firme ?? []).map((f) => [f.path, f.signedUrl]))
    return json(200, {
      facce: righe.map((r) => ({
        numero: r.numero, nome: r.profili.nome, slug: r.profili.slug,
        url: r.profili.foto_path ? url.get(r.profili.foto_path) ?? null : null,
      })),
    })
  }

  if (corpo.azione === 'carica') {
    if (!corpo.nome || !NOME_VALIDO.test(corpo.nome) || !corpo.base64) return json(400, { errore: 'nome o file' })
    const byte = Uint8Array.from(atob(corpo.base64), (c) => c.charCodeAt(0))
    const tipo = corpo.nome.endsWith('.png') ? 'image/png' : 'image/jpeg'
    const { error } = await admin.storage.from('grafica').upload(corpo.nome, byte, { contentType: tipo, upsert: true })
    if (error) return json(500, { errore: error.message })
    return json(200, { caricato: corpo.nome })
  }

  return json(400, { errore: 'azione' })
})
