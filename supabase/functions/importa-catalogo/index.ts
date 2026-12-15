// Funzione edge "importa-catalogo": carica brani.json (album, testi, brani, versioni) nel database.
// Protetta dal token_import in impostazioni; si usa da riga di comando, mai dall'app.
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

// deno-lint-ignore no-explicit-any
type Qualsiasi = any

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { errore: 'metodo' })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, chiaveSegreta(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const corpo: Qualsiasi = await req.json()
  const { data: tok } = await admin.from('impostazioni').select('valore').eq('chiave', 'token_import').maybeSingle()
  if (!tok?.valore || corpo.token !== tok.valore) return json(403, { errore: 'token' })

  const cat = corpo.catalogo
  const passi: Record<string, unknown> = {}
  const controlla = (nome: string, r: { error: Qualsiasi }) => {
    if (r.error) throw new Error(`${nome}: ${r.error.message}`)
  }

  try {
    const album = cat.album.map((a: Qualsiasi) => ({
      id: a.id, titolo: a.titolo, gruppo: a.gruppo, anno: a.anno ?? null, tipo: a.tipo ?? null, cartella: a.cartella,
    }))
    controlla('album', await admin.from('album').upsert(album))
    passi.album = album.length

    const testi = Object.entries(cat.testi).map(([id, t]: [string, Qualsiasi]) => ({
      id, testo: t.testo, fonte: t.fonte ?? null,
    }))
    controlla('testi', await admin.from('testi').upsert(testi))
    passi.testi = testi.length

    const brani = cat.brani.map((b: Qualsiasi) => ({
      id: b.id, titolo: b.titolo, gruppo: b.gruppo, gruppi: b.gruppi ?? [], album_id: b.album_id ?? null,
      anno: b.anno ?? null, traccia: b.traccia ?? null, tipo: b.tipo, votabile: !!b.votabile,
      testo_id: b.testo_id ?? null, intro_di: null,
    }))
    controlla('brani', await admin.from('brani').upsert(brani))
    const conIntro = cat.brani.filter((b: Qualsiasi) => b.intro_di)
    for (const b of conIntro) {
      controlla('intro_di', await admin.from('brani').update({ intro_di: b.intro_di }).eq('id', b.id))
    }
    passi.brani = brani.length

    const versioni = cat.brani.flatMap((b: Qualsiasi) => b.versioni.map((v: Qualsiasi) => ({
      brano_id: b.id, percorso: v.percorso, album_id: v.album_id ?? null, gruppo: v.gruppo ?? null,
      anno: v.anno ?? null, disco: v.disco ?? null, traccia: v.traccia ?? null, durata_s: v.durata_s ?? null,
      tipo: v.tipo, testo_id: v.testo_id ?? null, parti: v.parti ?? null,
    })))
    controlla('versioni', await admin.from('versioni').upsert(versioni, { onConflict: 'percorso' }))
    passi.versioni = versioni.length

    // Via cio che non e piu nel catalogo.
    const percorsi = new Set(versioni.map((v: Qualsiasi) => v.percorso))
    const { data: tutte } = await admin.from('versioni').select('id, percorso')
    const daTogliere = (tutte ?? []).filter((v) => !percorsi.has(v.percorso)).map((v) => v.id)
    if (daTogliere.length) controlla('versioni via', await admin.from('versioni').delete().in('id', daTogliere))
    const idBrani = new Set(brani.map((b: Qualsiasi) => b.id))
    const { data: tuttiB } = await admin.from('brani').select('id')
    const braniVia = (tuttiB ?? []).filter((b) => !idBrani.has(b.id)).map((b) => b.id)
    if (braniVia.length) controlla('brani via', await admin.from('brani').delete().in('id', braniVia))
    passi.tolti = { versioni: daTogliere.length, brani: braniVia.length }

    return json(200, { ok: true, passi })
  } catch (e) {
    return json(500, { errore: String(e), passi })
  }
})
