// Funzione edge "carica-grafica": carica immagini nel bucket privato "grafica" (oggi solo gadget/<slug>.webp|png,
// le anteprime delle statuine). Protetta dal token_import in impostazioni; si usa da riga di comando, mai dall'app.
// Corpo: { token, file: [{ nome: "gadget/pirlipon.webp", base64: "..." }] }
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

const NOME_VALIDO = /^gadget\/[a-z0-9][a-z0-9-]*\.(png|webp)$/

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { errore: 'metodo' })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, chiaveSegreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const corpo = await req.json().catch(() => null) as
    { token?: string; file?: { nome: string; base64: string }[] } | null
  const { data: tok } = await admin.from('impostazioni').select('valore').eq('chiave', 'token_import').maybeSingle()
  if (!tok?.valore || !corpo || corpo.token !== tok.valore) return json(403, { errore: 'token' })
  if (!Array.isArray(corpo.file) || corpo.file.length === 0 || corpo.file.length > 30) {
    return json(400, { errore: 'file' })
  }

  const caricati: string[] = []
  for (const f of corpo.file) {
    if (!NOME_VALIDO.test(f.nome)) return json(400, { errore: `nome non valido: ${f.nome}` })
    const byte = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))
    const tipo = f.nome.endsWith('.webp') ? 'image/webp' : 'image/png'
    const { error } = await admin.storage.from('grafica').upload(f.nome, byte, {
      contentType: tipo, upsert: true, cacheControl: '3600',
    })
    if (error) return json(500, { errore: `${f.nome}: ${error.message}`, caricati })
    caricati.push(f.nome)
  }
  return json(200, { caricati })
})
