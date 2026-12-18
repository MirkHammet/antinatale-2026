// Funzione edge "accesso": crea il profilo di un ospite (nome + password + codice invito).
// Con codice_invito vuoto in impostazioni le iscrizioni sono chiuse: nessun profilo nuovo (dal 18/12 sera).
// Il login vero e proprio lo fa il client con signInWithPassword sull'email derivata dal nome.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

// Deve restare identica a src/comune/slug.ts.
export function slugNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
}

export function emailDaSlug(slug: string): string {
  return `${slug}@ospiti.antinatale.app`
}

function risposta(stato: number, corpo: Record<string, unknown>): Response {
  return new Response(JSON.stringify(corpo), {
    status: stato,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

function chiaveSegreta(): string {
  const nuove = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (nuove) {
    try {
      const k = JSON.parse(nuove)['default']
      if (k) return k
    } catch (_) { /* si passa alla chiave legacy */ }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return risposta(405, { errore: 'metodo' })

  let corpo: { nome?: string; password?: string; invito?: string }
  try {
    corpo = await req.json()
  } catch (_) {
    return risposta(400, { errore: 'richiesta', messaggio: 'Richiesta non valida' })
  }

  const nome = (corpo.nome ?? '').trim().replace(/\s+/g, ' ')
  const password = corpo.password ?? ''
  const invito = (corpo.invito ?? '').trim()
  const slug = slugNome(nome)

  if (!nome || nome.length > 40 || !slug) {
    return risposta(400, { errore: 'nome', messaggio: 'Scrivi un nome (massimo 40 caratteri)' })
  }
  if (password.length < 6) {
    return risposta(400, { errore: 'password', messaggio: 'La password deve avere almeno 6 caratteri' })
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, chiaveSegreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: imp, error: errImp } = await admin
    .from('impostazioni')
    .select('chiave, valore')
    .in('chiave', ['codice_invito', 'staff'])
  if (errImp) return risposta(500, { errore: 'server', messaggio: 'Impostazioni non leggibili' })
  const valori = Object.fromEntries((imp ?? []).map((r) => [r.chiave, r.valore]))

  // Prima il nome esistente: chi ha già il profilo e sbaglia la password deve leggere che la password è sbagliata.
  const { data: esistente } = await admin.from('profili').select('id').eq('slug', slug).maybeSingle()
  if (esistente) {
    return risposta(409, { errore: 'esiste', messaggio: 'Questo nome esiste già: la password non è giusta' })
  }

  if (!valori.codice_invito) {
    return risposta(403, {
      errore: 'chiuse',
      messaggio: 'Le iscrizioni sono chiuse: possono entrare solo i profili già creati. Controlla di aver scritto il nome come la prima volta.',
    })
  }
  if (invito !== valori.codice_invito) {
    return risposta(403, { errore: 'invito', messaggio: 'Serve il link di invito che ti ha mandato Mirko' })
  }

  const email = emailDaSlug(slug)
  const { data: creato, error: errCrea } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { slug },
    user_metadata: { nome },
  })
  if (errCrea || !creato.user) {
    return risposta(409, { errore: 'esiste', messaggio: 'Questo nome esiste già: la password non è giusta' })
  }

  const staff = (valori.staff ?? '').split(',').map((s: string) => s.trim()).filter(Boolean)
  const { error: errProfilo } = await admin.from('profili').insert({
    id: creato.user.id,
    nome,
    slug,
    ruolo: staff.includes(slug) ? 'staff' : 'ospite',
  })
  if (errProfilo) {
    await admin.auth.admin.deleteUser(creato.user.id)
    return risposta(500, { errore: 'server', messaggio: 'Profilo non creato, riprova' })
  }

  return risposta(200, { ok: true, email })
})
