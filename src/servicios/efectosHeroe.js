// ─────────────────────────────────────────────────────────────────────────
// Efectos del héroe: un "bus" de eventos (los que devuelve src/data/heroe.js)
// + sonidos sintetizados con WebAudio (sin ficheros) + vibración.
//
// Quien completa algo llama a `emitirHeroe(eventos, { x, y })` y la capa
// global <CapaHeroe /> (montada en App) se encarga de celebrarlo: así una
// tarea de casa completada desde Tareas también suena y sube de nivel.
// ─────────────────────────────────────────────────────────────────────────

const oyentes = new Set()

export function escucharHeroe(fn) {
  oyentes.add(fn)
  return () => oyentes.delete(fn)
}

// origen: punto de pantalla desde el que sale el confeti (p. ej. el check).
export function emitirHeroe(eventos, origen = null) {
  if (!eventos || eventos.length === 0) return
  for (const fn of oyentes) fn(eventos, origen)
}

// ── Preferencia de sonido (local, por dispositivo) ──
const CLAVE_SONIDO = 'heroe.sonido'
export function sonidoActivo() {
  try {
    return localStorage.getItem(CLAVE_SONIDO) !== 'off'
  } catch {
    return true
  }
}
export function setSonidoActivo(v) {
  try {
    localStorage.setItem(CLAVE_SONIDO, v ? 'on' : 'off')
  } catch {
    /* ignore */
  }
}

// ── WebAudio ──
let ctx = null
function audio() {
  if (!sonidoActivo()) return null
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  } catch {
    return null
  }
}

// Una nota corta con envolvente (ataque rápido, caída exponencial).
function nota(ac, freq, inicio, dur = 0.14, tipo = 'square', vol = 0.08) {
  const o = ac.createOscillator()
  const g = ac.createGain()
  o.type = tipo
  o.frequency.setValueAtTime(freq, ac.currentTime + inicio)
  g.gain.setValueAtTime(0.0001, ac.currentTime + inicio)
  g.gain.exponentialRampToValueAtTime(vol, ac.currentTime + inicio + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + inicio + dur)
  o.connect(g).connect(ac.destination)
  o.start(ac.currentTime + inicio)
  o.stop(ac.currentTime + inicio + dur + 0.02)
}

// Escala de Do mayor en Hz (para arpegios que "suben").
const DO = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.51]

export const sonidos = {
  // Completar: arpegio ascendente; con combo sube más alto (más dopamina).
  completar(combo = 1) {
    const ac = audio(); if (!ac) return
    const salto = Math.min(combo - 1, 4)
    ;[0, 2, 4].forEach((g, i) => nota(ac, DO[g + salto], i * 0.07, 0.16))
  },
  critico() {
    const ac = audio(); if (!ac) return
    ;[7, 9, 7, 9].forEach((g, i) => nota(ac, DO[g], 0.22 + i * 0.05, 0.09, 'square', 0.08))
  },
  botin() {
    const ac = audio(); if (!ac) return
    ;[4, 6, 8, 9].forEach((g, i) => nota(ac, DO[g], 0.3 + i * 0.06, 0.2, 'square', 0.07))
  },
  nivel() {
    const ac = audio(); if (!ac) return
    const melodia = [[0, 0], [2, 0.12], [4, 0.24], [7, 0.36], [4, 0.5], [7, 0.62]]
    melodia.forEach(([g, t]) => nota(ac, DO[g], t, 0.22, 'square', 0.09))
    nota(ac, DO[7] / 2, 0.62, 0.6, 'triangle', 0.15)
  },
  reto() {
    const ac = audio(); if (!ac) return
    ;[5, 7, 9].forEach((g, i) => nota(ac, DO[g], 0.15 + i * 0.09, 0.18, 'square', 0.07))
  },
  dano() {
    const ac = audio(); if (!ac) return
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(220, ac.currentTime)
    o.frequency.exponentialRampToValueAtTime(55, ac.currentTime + 0.35)
    g.gain.setValueAtTime(0.2, ac.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.4)
    o.connect(g).connect(ac.destination)
    o.start()
    o.stop(ac.currentTime + 0.42)
  },
  muerte() {
    const ac = audio(); if (!ac) return
    ;[4, 3, 2, 0].forEach((g, i) => nota(ac, DO[g] / 2, i * 0.22, 0.3, 'triangle', 0.18))
  },
  jefe() {
    const ac = audio(); if (!ac) return
    nota(ac, 110, 0, 0.12, 'square', 0.12)
  },
}

export function vibrar(patron) {
  try {
    navigator.vibrate?.(patron)
  } catch {
    /* ignore */
  }
}
