#!/usr/bin/env node
// Server locale del player Antinatale (gira sul Mac collegato alla TV). Nessuna dipendenza: solo Node.
//
// - /media/<percorso>      file della cartella antinatale (MP3, video), con richieste Range per saltare avanti
// - /api/proiezioni        cosa c'è nella cartella Proiezioni (video, segnaposto .lnk, video da convertire)
// - /api/stato             salute del server e conversioni in corso
// - /antinatale-2026/...   l'app (tv.html): dalla cartella dist se c'è, altrimenti da GitHub Pages con copia locale
//
// Variabili: ANTINATALE_DIR (cartella dei media), ANTINATALE_PORTA (8026), ANTINATALE_DIST (build locale dell'app).

import http from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const QUI = path.dirname(fileURLToPath(import.meta.url))
const CARTELLA = path.resolve(process.env.ANTINATALE_DIR ?? '/Users/mirkobiancone/workspaces/mirko/antinatale')
const PORTA = Number(process.env.ANTINATALE_PORTA ?? 8026)
const BASE = '/antinatale-2026/'
const SITO = 'https://mirkhammet.github.io/antinatale-2026/'
const DIST = [process.env.ANTINATALE_DIST, path.join(QUI, 'app'), path.join(QUI, '..', 'dist')]
  .filter(Boolean)
  .find((d) => fs.existsSync(path.join(d, 'tv.html')))
const CACHE = path.join(os.homedir(), '.antinatale-player', 'sito')
const CARTELLA_PROIEZIONI = 'Proiezioni'

const TIPI = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
}
const VIDEO_OK = new Set(['.mp4', '.m4v', '.webm', '.mov', '.mkv'])
const VIDEO_DA_CONVERTIRE = new Set(['.avi', '.wmv', '.mpg', '.mpeg', '.flv', '.divx', '.vob', '.3gp', '.ts'])

const FFMPEG = trovaProgramma('ffmpeg')
const conversioni = new Map() // percorso relativo sorgente -> { stato, destinazione, errore, avanzamento }

function trovaProgramma(nome) {
  const candidati = [process.env[`ANTINATALE_${nome.toUpperCase()}`], `/opt/homebrew/bin/${nome}`, `/usr/local/bin/${nome}`, path.join(QUI, nome)]
  for (const c of candidati) if (c && fs.existsSync(c)) return c
  const r = spawnSync('/usr/bin/env', ['which', nome], { encoding: 'utf8' })
  return r.status === 0 ? r.stdout.trim() : null
}

// --------------------------------------------------------------- media
function percorsoSicuro(relativo) {
  const assoluto = path.resolve(CARTELLA, relativo)
  if (assoluto !== CARTELLA && !assoluto.startsWith(CARTELLA + path.sep)) return null
  return assoluto
}

async function serviFile(req, res, assoluto, extraIntestazioni = {}) {
  let st
  try {
    st = await fsp.stat(assoluto)
  } catch {
    return rispondi(res, 404, 'File non trovato')
  }
  if (!st.isFile()) return rispondi(res, 404, 'Non è un file')
  const tipo = TIPI[path.extname(assoluto).toLowerCase()] ?? 'application/octet-stream'
  const intestazioni = { 'Content-Type': tipo, 'Accept-Ranges': 'bytes', 'Last-Modified': st.mtime.toUTCString(), ...extraIntestazioni }
  const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
  if (range) {
    let inizio = range[1] === '' ? st.size - Number(range[2]) : Number(range[1])
    let fine = range[1] !== '' && range[2] !== '' ? Number(range[2]) : st.size - 1
    inizio = Math.max(0, inizio)
    fine = Math.min(fine, st.size - 1)
    if (inizio > fine) {
      res.writeHead(416, { 'Content-Range': `bytes */${st.size}` })
      return res.end()
    }
    res.writeHead(206, { ...intestazioni, 'Content-Range': `bytes ${inizio}-${fine}/${st.size}`, 'Content-Length': fine - inizio + 1 })
    if (req.method === 'HEAD') return res.end()
    return fs.createReadStream(assoluto, { start: inizio, end: fine }).pipe(res)
  }
  res.writeHead(200, { ...intestazioni, 'Content-Length': st.size })
  if (req.method === 'HEAD') return res.end()
  fs.createReadStream(assoluto).pipe(res)
}

// --------------------------------------------------------------- proiezioni
async function elencaProiezioni() {
  const radice = path.join(CARTELLA, CARTELLA_PROIEZIONI)
  const voci = []
  async function scorri(dir) {
    let elementi = []
    try {
      elementi = await fsp.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of elementi) {
      if (e.name.startsWith('.') || e.name.includes('.in-conversione.')) continue
      const assoluto = path.join(dir, e.name)
      if (e.isDirectory()) {
        await scorri(assoluto)
        continue
      }
      const est = path.extname(e.name).toLowerCase()
      // macOS può restituire i nomi accentati scomposti (NFD): li normalizzo, APFS li ritrova comunque.
      const percorso = path.relative(CARTELLA, assoluto).split(path.sep).join('/').normalize('NFC')
      const nome = nomePulito(e.name.slice(0, e.name.length - est.length).normalize('NFC'))
      const st = await fsp.stat(assoluto).catch(() => null)
      if (VIDEO_OK.has(est)) voci.push({ percorso, nome, tipo: 'video', byte: st?.size ?? 0 })
      else if (est === '.lnk') voci.push({ percorso, nome, tipo: 'segnaposto', byte: 0 })
      else if (VIDEO_DA_CONVERTIRE.has(est)) {
        const conv = conversioni.get(percorso)
        voci.push({ percorso, nome, tipo: 'da-convertire', byte: st?.size ?? 0, conversione: conv ?? null })
      }
    }
  }
  await scorri(radice)
  // Un video vero nasconde l'originale da convertire e il segnaposto con lo stesso nome.
  const conVideo = new Set(voci.filter((v) => v.tipo === 'video').map((v) => v.nome.toLowerCase()))
  return voci
    .filter((v) => v.tipo === 'video' || !conVideo.has(v.nome.toLowerCase()))
    .sort((a, b) => a.percorso.localeCompare(b.percorso, 'it'))
}

// I collegamenti di Windows si chiamano "Film.avi - Shortcut" o "Film.avi - Collegamento": resta "Film".
function nomePulito(nome) {
  return nome
    .replace(/\s*-\s*(shortcut|collegamento|scorciatoia)$/i, '')
    .replace(/\.(avi|mp4|m4v|mkv|mov|wmv|mpg|mpeg|webm|divx)$/i, '')
    .trim()
}

// Converte in MP4 H.264/AAC i video che il browser non legge (gli AVI dei film Ceppaflex), uno alla volta.
let codaConversioni = Promise.resolve()
async function avviaConversioni() {
  const voci = await elencaProiezioni()
  for (const v of voci.filter((x) => x.tipo === 'da-convertire')) {
    if (conversioni.has(v.percorso)) continue
    const destinazione = v.percorso.replace(/\.[^./]+$/, '.mp4')
    if (!FFMPEG) {
      conversioni.set(v.percorso, { stato: 'manca-ffmpeg', destinazione })
      continue
    }
    conversioni.set(v.percorso, { stato: 'in-coda', destinazione, avanzamento: 0 })
    codaConversioni = codaConversioni.then(() => converti(v.percorso, destinazione))
  }
}

function converti(sorgente, destinazione) {
  return new Promise((risolvi) => {
    const stato = conversioni.get(sorgente)
    const tmp = path.join(CARTELLA, destinazione.replace(/\.mp4$/, '.in-conversione.mp4'))
    stato.stato = 'in-corso'
    log(`Converto ${sorgente} → ${destinazione}`)
    const args = ['-hide_banner', '-y', '-i', path.join(CARTELLA, sorgente),
      '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k', '-ac', '2', '-movflags', '+faststart', tmp]
    const p = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let durata = 0
    let coda = ''
    p.stderr.on('data', (b) => {
      const s = b.toString()
      coda = (coda + s).slice(-2000)
      const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(s)
      if (d) durata = +d[1] * 3600 + +d[2] * 60 + +d[3]
      const t = /time=(\d+):(\d+):([\d.]+)/.exec(s)
      if (t && durata) stato.avanzamento = Math.min(1, (+t[1] * 3600 + +t[2] * 60 + +t[3]) / durata)
    })
    p.on('close', async (codice) => {
      if (codice === 0) {
        await fsp.rename(tmp, path.join(CARTELLA, destinazione))
        stato.stato = 'fatta'
        stato.avanzamento = 1
        log(`Conversione finita: ${destinazione}`)
      } else {
        await fsp.rm(tmp, { force: true })
        stato.stato = 'errore'
        stato.errore = coda.split('\n').filter(Boolean).slice(-3).join(' | ')
        log(`Conversione fallita: ${sorgente}: ${stato.errore}`)
      }
      risolvi()
    })
  })
}

// --------------------------------------------------------------- app
async function serviApp(req, res, relativo) {
  if (relativo === '' || relativo.endsWith('/')) relativo += 'tv.html'
  if (DIST) {
    const assoluto = path.resolve(DIST, relativo)
    if (assoluto.startsWith(path.resolve(DIST) + path.sep) && fs.existsSync(assoluto)) {
      return serviFile(req, res, assoluto, { 'Cache-Control': 'no-cache' })
    }
    return rispondi(res, 404, 'Non trovato')
  }
  // Senza build locale: l'app arriva da GitHub Pages, con una copia su disco se internet fa i capricci.
  const copia = path.resolve(CACHE, relativo)
  if (!copia.startsWith(CACHE + path.sep)) return rispondi(res, 400, 'Percorso non valido')
  const immutabile = relativo.startsWith('assets/')
  if (immutabile && fs.existsSync(copia)) return serviFile(req, res, copia, { 'Cache-Control': 'max-age=31536000, immutable' })
  try {
    const r = await fetch(SITO + relativo, { signal: AbortSignal.timeout(8000), cache: 'no-store' })
    if (!r.ok) throw new Error(`GitHub Pages risponde ${r.status}`)
    const corpo = Buffer.from(await r.arrayBuffer())
    await fsp.mkdir(path.dirname(copia), { recursive: true })
    await fsp.writeFile(copia, corpo)
    res.writeHead(200, {
      'Content-Type': TIPI[path.extname(relativo).toLowerCase()] ?? r.headers.get('content-type') ?? 'application/octet-stream',
      'Content-Length': corpo.length,
      'Cache-Control': immutabile ? 'max-age=31536000, immutable' : 'no-cache',
    })
    res.end(req.method === 'HEAD' ? undefined : corpo)
  } catch (e) {
    if (fs.existsSync(copia)) {
      log(`Uso la copia locale di ${relativo} (${e.message})`)
      return serviFile(req, res, copia, { 'Cache-Control': 'no-cache' })
    }
    rispondi(res, 502, `Non riesco a scaricare l'app da GitHub Pages e non ho una copia locale: ${e.message}`)
  }
}

// --------------------------------------------------------------- server
function rispondi(res, codice, testo) {
  res.writeHead(codice, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end(testo)
}
function json(res, dati) {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(dati))
}
function log(...a) {
  console.log(new Date().toLocaleTimeString('it-IT'), ...a)
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    const p = decodeURIComponent(url.pathname)
    if (req.method !== 'GET' && req.method !== 'HEAD') return rispondi(res, 405, 'Solo GET')
    if (p === '/' || p === '/tv' || p === BASE.slice(0, -1)) {
      res.writeHead(302, { Location: `${BASE}tv.html` })
      return res.end()
    }
    if (p.startsWith('/media/')) {
      const assoluto = percorsoSicuro(p.slice('/media/'.length))
      if (!assoluto) return rispondi(res, 400, 'Percorso non valido')
      return await serviFile(req, res, assoluto, { 'Cache-Control': 'no-cache' })
    }
    if (p === '/api/proiezioni') {
      await avviaConversioni()
      return json(res, await elencaProiezioni())
    }
    if (p === '/api/stato') {
      return json(res, {
        ok: true, cartella: CARTELLA, cartella_esiste: fs.existsSync(CARTELLA), ffmpeg: FFMPEG,
        app: DIST ? `locale: ${DIST}` : SITO, conversioni: Object.fromEntries(conversioni),
      })
    }
    if (p.startsWith(BASE)) return await serviApp(req, res, p.slice(BASE.length))
    rispondi(res, 404, 'Non trovato')
  } catch (e) {
    log('Errore', e)
    if (!res.headersSent) rispondi(res, 500, String(e?.message ?? e))
    else res.end()
  }
})

server.listen(PORTA, '127.0.0.1', () => {
  log(`Player Antinatale su http://localhost:${PORTA}/`)
  log(`Media da ${CARTELLA}${fs.existsSync(CARTELLA) ? '' : '  (ATTENZIONE: la cartella non esiste!)'}`)
  log(`App da ${DIST ?? SITO}`)
  log(FFMPEG ? `ffmpeg: ${FFMPEG}` : 'ffmpeg non trovato: gli AVI non verranno convertiti')
  avviaConversioni().catch((e) => log('Errore conversioni', e))
})
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') log(`La porta ${PORTA} è già occupata: il player è forse già acceso.`)
  else log('Errore del server', e)
  process.exit(1)
})
