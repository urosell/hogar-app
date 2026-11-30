// ─────────────────────────────────────────────────────────────────────────
// Héroe RPG del módulo Misiones.
//
// Cada usuario tiene UN héroe en `usuarios/{uid}.heroe`. Sube de nivel con
// XP, tiene vida (HP) que pierde al fallar o abandonar misiones, oro para la
// tienda, atributos que crecen según el tipo de misión, racha diaria, combos,
// botín aleatorio, 3 retos diarios y un jefe semanal.
//
// Fichero PURO (sin React ni Firestore) para poder testearlo con node. Todas
// las funciones reciben un héroe y devuelven { heroe, eventos } sin mutar la
// entrada. Los `eventos` son lo que la UI celebra (o lamenta): sonido,
// confeti, avisos, pantalla de subida de nivel…
//
// El azar entra por `rng` (por defecto Math.random) para poder testear.
// ─────────────────────────────────────────────────────────────────────────

// ── Dificultades ──
// xp/oro al completar · daño al vencer sin hacer · vida que cura al completar.
export const DIFICULTADES = {
  trivial: { xp: 5, oro: 1, dano: 3, cura: 1, emoji: '🟢', color: '#5FA88E' },
  facil: { xp: 10, oro: 2, dano: 6, cura: 2, emoji: '🔵', color: '#3E8FA3' },
  media: { xp: 20, oro: 4, dano: 10, cura: 3, emoji: '🟠', color: '#E0A92E' },
  dificil: { xp: 40, oro: 8, dano: 16, cura: 5, emoji: '🔴', color: '#C9775A' },
}
export const ORDEN_DIFICULTAD = ['trivial', 'facil', 'media', 'dificil']

// ── Atributos ──
export const ATRIBUTOS = {
  fuerza: { emoji: '💪', color: '#C9775A' },
  mente: { emoji: '🧠', color: '#3E8FA3' },
  hogar: { emoji: '🏠', color: '#5FA88E' },
  social: { emoji: '💬', color: '#E0A92E' },
  creatividad: { emoji: '🎨', color: '#9C6FB5' },
}
export const ORDEN_ATRIBUTOS = Object.keys(ATRIBUTOS)

// Nivel de un atributo a partir de la XP acumulada en él (crece cada vez más lento).
export function nivelAtributo(valor = 0) {
  return Math.floor(Math.sqrt(valor / 5))
}

// ── Curva de niveles ──
// XP necesaria para pasar de `nivel` a `nivel + 1`.
export function xpParaSubir(nivel) {
  return 50 + 25 * (nivel - 1)
}
export function hpMaxima(nivel) {
  return Math.min(150, 50 + 5 * (nivel - 1))
}

// Rango por nivel (sin género, que el héroe es de quien sea).
export const RANGOS = [
  { id: 'bronce', min: 1, emoji: '🥉' },
  { id: 'plata', min: 5, emoji: '🥈' },
  { id: 'oro', min: 10, emoji: '🥇' },
  { id: 'platino', min: 15, emoji: '💠' },
  { id: 'diamante', min: 20, emoji: '💎' },
  { id: 'leyenda', min: 30, emoji: '🌟' },
]
export function rangoDe(nivel) {
  let r = RANGOS[0]
  for (const x of RANGOS) if (nivel >= x.min) r = x
  return r
}
// Atributo más alto (para el epíteto: "Rango Oro · del Saber"). null si todo a 0.
export function atributoPrincipal(atributos = {}) {
  let mejor = null
  for (const a of ORDEN_ATRIBUTOS) {
    if ((atributos[a] || 0) > (mejor ? atributos[mejor] : 0)) mejor = a
  }
  return mejor
}

// ── Multiplicadores ──
export const COMBO_MS = 15 * 60 * 1000 // ventana para encadenar misiones
export const PROB_CRITICO = 0.12
export function multRacha(racha) {
  return 1 + 0.05 * Math.min(racha, 10) // hasta ×1.5 con 10 días
}
export function multCombo(combo) {
  return 1 + 0.1 * Math.min(Math.max(combo - 1, 0), 5) // hasta ×1.5 con combo x6
}

// ── Botín ──
// slot: dónde se lleva en el héroe. aura = color de fondo del retrato.
export const RAREZAS = {
  comun: { peso: 60, oro: 10, color: '#8FA7AD' },
  rara: { peso: 28, oro: 20, color: '#3E8FA3' },
  epica: { peso: 10, oro: 40, color: '#9C6FB5' },
  legendaria: { peso: 2, oro: 80, color: '#E0A92E' },
}
export const ORDEN_RAREZAS = ['comun', 'rara', 'epica', 'legendaria']
export const OBJETOS = [
  { id: 'gorra', slot: 'cabeza', emoji: '🧢', rareza: 'comun' },
  { id: 'casco', slot: 'cabeza', emoji: '⛑️', rareza: 'comun' },
  { id: 'birrete', slot: 'cabeza', emoji: '🎓', rareza: 'rara' },
  { id: 'chistera', slot: 'cabeza', emoji: '🎩', rareza: 'rara' },
  { id: 'corona', slot: 'cabeza', emoji: '👑', rareza: 'legendaria' },
  { id: 'escoba', slot: 'mano', emoji: '🧹', rareza: 'comun' },
  { id: 'martillo', slot: 'mano', emoji: '🔨', rareza: 'comun' },
  { id: 'escudo', slot: 'mano', emoji: '🛡️', rareza: 'rara' },
  { id: 'arco', slot: 'mano', emoji: '🏹', rareza: 'rara' },
  { id: 'espada', slot: 'mano', emoji: '🗡️', rareza: 'epica' },
  { id: 'varita', slot: 'mano', emoji: '🪄', rareza: 'epica' },
  { id: 'tridente', slot: 'mano', emoji: '🔱', rareza: 'legendaria' },
  { id: 'pollito', slot: 'mascota', emoji: '🐥', rareza: 'comun' },
  { id: 'tortuga', slot: 'mascota', emoji: '🐢', rareza: 'comun' },
  { id: 'buho', slot: 'mascota', emoji: '🦉', rareza: 'rara' },
  { id: 'zorro', slot: 'mascota', emoji: '🦊', rareza: 'epica' },
  { id: 'dragon', slot: 'mascota', emoji: '🐉', rareza: 'legendaria' },
  { id: 'auraBosque', slot: 'aura', emoji: '🌿', rareza: 'comun', color: '#5FA88E' },
  { id: 'auraMar', slot: 'aura', emoji: '🌊', rareza: 'rara', color: '#3E8FA3' },
  { id: 'auraFuego', slot: 'aura', emoji: '🔥', rareza: 'epica', color: '#C9775A' },
  { id: 'auraEstelar', slot: 'aura', emoji: '✨', rareza: 'legendaria', color: '#9C6FB5' },
]
export const OBJETO_POR_ID = Object.fromEntries(OBJETOS.map((o) => [o.id, o]))
export const SLOTS = ['cabeza', 'mano', 'mascota', 'aura']

export const PROB_BOTIN = { trivial: 0.1, facil: 0.15, media: 0.2, dificil: 0.3 }

// ── Tienda ──
export const TIENDA = {
  pocion: { precio: 20, cura: 25, emoji: '🧪' },
  cofre: { precio: 45, emoji: '🎁' },
}

// ── Retos diarios ──
// cont = contador de `heroe.hoy` que miran; meta = cuánto hace falta.
export const RETOS = [
  { id: 'tres', cont: 'total', meta: 3 },
  { id: 'cinco', cont: 'total', meta: 5 },
  { id: 'dificil', cont: 'dificiles', meta: 1 },
  { id: 'temprano', cont: 'manana', meta: 1 },
  { id: 'casa', cont: 'casa', meta: 2 },
  { id: 'combo3', cont: 'maxCombo', meta: 3 },
  ...ORDEN_ATRIBUTOS.map((a) => ({ id: 'attr_' + a, cont: 'attr_' + a, meta: 1, atributo: a })),
]
export const RETO_POR_ID = Object.fromEntries(RETOS.map((r) => [r.id, r]))
export const PREMIO_RETO = { xp: 15, oro: 5 }

// ── Jefes semanales ──
export const JEFES = [
  { id: 'polvo', emoji: '👾' },
  { id: 'pereza', emoji: '🦥' },
  { id: 'caos', emoji: '🐙' },
  { id: 'olvido', emoji: '👻' },
  { id: 'desorden', emoji: '🦖' },
  { id: 'procrastinacion', emoji: '🐌' },
]
export const GOLPE_JEFE = 20 // daño si acaba la semana y sigue en pie
export const PREMIO_JEFE = { xp: 120, oro: 40 }
export function hpJefe(nivel) {
  return 150 + 25 * nivel
}

// ── Fechas (todas como 'YYYY-MM-DD' locales) ──
export function claveDia(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${dd}`
}
export function deClave(clave) {
  const [y, m, d] = clave.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function sumarDias(clave, n) {
  const d = deClave(clave)
  d.setDate(d.getDate() + n)
  return claveDia(d)
}
// Lunes de la semana del día dado (identifica la semana del jefe).
export function lunesDe(clave) {
  const d = deClave(clave)
  const dow = (d.getDay() + 6) % 7 // 0 = lunes
  d.setDate(d.getDate() - dow)
  return claveDia(d)
}
export function diasEntre(a, b) {
  return Math.round((deClave(b) - deClave(a)) / 86400000)
}

// ── Azar con semilla (retos y jefe iguales en todos los dispositivos) ──
function hash(str) {
  let h = 1779033703 ^ str.length
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return h >>> 0
}
export function rngSemilla(semilla) {
  let a = hash(semilla)
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function elegirRetos(uid, dia) {
  const rng = rngSemilla(`${uid}|${dia}`)
  const pool = [...RETOS]
  const elegidos = []
  while (elegidos.length < 3 && pool.length) {
    const r = pool.splice(Math.floor(rng() * pool.length), 1)[0]
    // No dos retos de "completa N" a la vez, ni dos de atributo.
    if (r.cont === 'total' && elegidos.some((e) => e.cont === 'total')) continue
    if (r.atributo && elegidos.some((e) => e.atributo)) continue
    elegidos.push(r)
  }
  return elegidos.map((r) => r.id)
}

// ── Estado inicial / normalización ──
function hoyVacio(fecha, retos = []) {
  return { fecha, total: 0, dificiles: 0, manana: 0, casa: 0, maxCombo: 0, retos, retosHechos: [], xp: 0 }
}

export function heroeInicial() {
  return {
    nivel: 1,
    xp: 0,
    hp: hpMaxima(1),
    oro: 0,
    racha: 0,
    mejorRacha: 0,
    ultimoDia: null, // último día con alguna misión hecha
    combo: 0,
    ultimaMs: 0, // cuándo se completó la última (para el combo)
    atributos: Object.fromEntries(ORDEN_ATRIBUTOS.map((a) => [a, 0])),
    inventario: [],
    equipado: {},
    hoy: hoyVacio(null),
    jefe: null,
    stats: { completadas: 0, falladas: 0, abandonadas: 0, muertes: 0, jefes: 0, criticos: 0 },
  }
}

// Mezcla lo guardado con los valores por defecto (por si faltan campos).
export function normalizarHeroe(h) {
  const base = heroeInicial()
  if (!h) return base
  return {
    ...base,
    ...h,
    atributos: { ...base.atributos, ...(h.atributos || {}) },
    inventario: [...(h.inventario || [])],
    equipado: { ...(h.equipado || {}) },
    hoy: { ...base.hoy, ...(h.hoy || {}) },
    jefe: h.jefe ? { ...h.jefe } : null,
    stats: { ...base.stats, ...(h.stats || {}) },
  }
}

// Ojo: quien nunca ha jugado no tiene `heroe` en Firestore (undefined), y
// JSON.parse(JSON.stringify(undefined)) revienta → normalizar sin clonar.
function clonar(h) {
  return normalizarHeroe(h ? JSON.parse(JSON.stringify(h)) : null)
}

// ── Piezas internas (mutan el clon) ──

function ganarXp(h, n, eventos) {
  h.xp += n
  let subio = false
  while (h.xp >= xpParaSubir(h.nivel)) {
    h.xp -= xpParaSubir(h.nivel)
    h.nivel += 1
    subio = true
  }
  if (subio) {
    h.hp = hpMaxima(h.nivel) // subir de nivel cura del todo
    eventos.push({ tipo: 'nivel', nivel: h.nivel })
  }
}

function sumarDano(h, n, motivo, eventos, extra = {}) {
  if (n <= 0) return
  h.hp -= n
  eventos.push({ tipo: 'dano', n, motivo, ...extra })
  if (h.hp <= 0) {
    // Caer: se pierde la racha, una cuarta parte del oro y la XP del nivel
    // actual (nunca se baja de nivel). Vuelves con la vida llena.
    const oroPerdido = Math.floor(h.oro * 0.25)
    eventos.push({ tipo: 'muerte', oroPerdido, xpPerdida: h.xp, rachaPerdida: h.racha })
    h.oro -= oroPerdido
    h.xp = 0
    h.racha = 0
    h.combo = 0
    h.hp = hpMaxima(h.nivel)
    h.stats.muertes += 1
  }
}

function elegirObjeto(h, rng, rarezaMin = 'comun') {
  const minIdx = ORDEN_RAREZAS.indexOf(rarezaMin)
  const candidatas = ORDEN_RAREZAS.slice(minIdx)
  const total = candidatas.reduce((s, r) => s + RAREZAS[r].peso, 0)
  let x = rng() * total
  let rareza = candidatas[candidatas.length - 1]
  for (const r of candidatas) {
    x -= RAREZAS[r].peso
    if (x < 0) { rareza = r; break }
  }
  const nuevos = OBJETOS.filter((o) => o.rareza === rareza && !h.inventario.includes(o.id))
  return { rareza, objeto: nuevos.length ? nuevos[Math.floor(rng() * nuevos.length)] : null }
}

// Da un objeto (o su valor en oro si ya los tienes todos de esa rareza).
function darBotin(h, rng, eventos, rarezaMin) {
  const { rareza, objeto } = elegirObjeto(h, rng, rarezaMin)
  if (objeto) {
    h.inventario.push(objeto.id)
    // Si ese hueco está vacío, se equipa solo: que se vea al momento.
    if (!h.equipado[objeto.slot]) h.equipado[objeto.slot] = objeto.id
    eventos.push({ tipo: 'botin', objeto: objeto.id, rareza })
  } else {
    h.oro += RAREZAS[rareza].oro
    eventos.push({ tipo: 'botinOro', n: RAREZAS[rareza].oro, rareza })
  }
}

function golpearJefe(h, n, rng, eventos) {
  const j = h.jefe
  if (!j || j.derrotado || n <= 0) return
  j.hp = Math.max(0, j.hp - n)
  eventos.push({ tipo: 'jefeDano', n, hp: j.hp, hpMax: j.hpMax })
  if (j.hp === 0) {
    j.derrotado = true
    h.stats.jefes += 1
    h.oro += PREMIO_JEFE.oro
    eventos.push({ tipo: 'jefeDerrotado', jefe: j.id, xp: PREMIO_JEFE.xp, oro: PREMIO_JEFE.oro })
    ganarXp(h, PREMIO_JEFE.xp, eventos)
    darBotin(h, rng, eventos, 'rara')
  }
}

function revisarRetos(h, rng, eventos) {
  for (const id of h.hoy.retos) {
    if (h.hoy.retosHechos.includes(id)) continue
    const r = RETO_POR_ID[id]
    if (!r) continue
    if ((h.hoy[r.cont] || 0) >= r.meta) {
      h.hoy.retosHechos.push(id)
      h.oro += PREMIO_RETO.oro
      eventos.push({ tipo: 'reto', reto: id, xp: PREMIO_RETO.xp, oro: PREMIO_RETO.oro })
      ganarXp(h, PREMIO_RETO.xp, eventos)
    }
  }
  if (h.hoy.retos.length && h.hoy.retosHechos.length === h.hoy.retos.length && !h.hoy.cofreRetos) {
    h.hoy.cofreRetos = true
    eventos.push({ tipo: 'retosTodos' })
    darBotin(h, rng, eventos, 'comun')
  }
}

// Pone al día el héroe: cambio de día (retos nuevos, racha rota) y cambio de
// semana (el jefe anterior te golpea si sigue vivo; aparece uno nuevo).
// Idempotente: llamarla dos veces el mismo día no hace nada la segunda.
function ponerAlDia(h, { hoy, uid }, eventos) {
  if (h.hoy.fecha !== hoy) {
    h.hoy = hoyVacio(hoy, elegirRetos(uid || 'x', hoy))
  }
  // Racha: si el último día activo fue antes de ayer, se rompe.
  if (h.racha > 0 && h.ultimoDia && h.ultimoDia < sumarDias(hoy, -1)) {
    eventos.push({ tipo: 'rachaRota', racha: h.racha })
    h.racha = 0
  }
  const semana = lunesDe(hoy)
  if (!h.jefe || h.jefe.semana !== semana) {
    const anterior = h.jefe
    if (anterior && !anterior.derrotado) {
      sumarDano(h, GOLPE_JEFE, 'jefe', eventos, { jefe: anterior.id })
    }
    const rng = rngSemilla(`${uid || 'x'}|${semana}`)
    const jefe = JEFES[Math.floor(rng() * JEFES.length)]
    const max = hpJefe(h.nivel)
    h.jefe = { id: jefe.id, semana, hp: max, hpMax: max, derrotado: false }
    if (anterior) eventos.push({ tipo: 'jefeNuevo', jefe: jefe.id })
  }
}

// ── API pública ──

// Solo pone al día (abrir la app un día nuevo).
export function alDia(heroe, { hoy, uid }) {
  const h = clonar(heroe)
  const eventos = []
  ponerAlDia(h, { hoy, uid }, eventos)
  return { heroe: h, eventos }
}

// Completar una misión (o una tarea de casa, con fuente 'casa').
//   dificultad: clave de DIFICULTADES (las de casa se mapean por puntos)
//   xpBase: opcional, sustituye la XP de la dificultad (tareas de casa)
export function aplicarCompletado(heroe, { dificultad = 'facil', atributo = 'hogar', fuente = 'mision', xpBase, ahora = new Date(), uid, rng = Math.random }) {
  const h = clonar(heroe)
  const eventos = []
  const hoy = claveDia(ahora)
  ponerAlDia(h, { hoy, uid }, eventos)
  const dif = DIFICULTADES[dificultad] || DIFICULTADES.facil
  const base = xpBase ?? dif.xp

  // Racha diaria.
  if (h.ultimoDia !== hoy) {
    h.racha = h.ultimoDia === sumarDias(hoy, -1) ? h.racha + 1 : 1
    h.mejorRacha = Math.max(h.mejorRacha, h.racha)
    h.ultimoDia = hoy
    eventos.push({ tipo: 'racha', n: h.racha })
  }

  // Combo: encadenar misiones en menos de 15 minutos.
  const ms = ahora.getTime()
  h.combo = h.ultimaMs && ms - h.ultimaMs <= COMBO_MS ? h.combo + 1 : 1
  h.ultimaMs = ms
  if (h.combo >= 2) eventos.push({ tipo: 'combo', n: h.combo })

  const critico = rng() < PROB_CRITICO
  if (critico) {
    h.stats.criticos += 1
    eventos.push({ tipo: 'critico' })
  }
  const mult = multRacha(h.racha) * multCombo(h.combo) * (critico ? 2 : 1)
  const xp = Math.round(base * mult)
  const oro = Math.max(1, Math.round((xpBase != null ? Math.ceil(base / 5) : dif.oro) * (critico ? 2 : 1)))

  eventos.unshift({ tipo: 'xp', n: xp, oro, mult: Math.round(mult * 100) / 100 })
  h.oro += oro
  h.hp = Math.min(hpMaxima(h.nivel), h.hp + dif.cura)
  h.atributos[atributo] = (h.atributos[atributo] || 0) + base
  h.stats.completadas += 1

  // Contadores del día para los retos.
  h.hoy.total += 1
  h.hoy.xp += xp
  if (dificultad === 'dificil') h.hoy.dificiles += 1
  if (ahora.getHours() < 12) h.hoy.manana += 1
  if (fuente === 'casa') h.hoy.casa += 1
  h.hoy['attr_' + atributo] = (h.hoy['attr_' + atributo] || 0) + 1
  h.hoy.maxCombo = Math.max(h.hoy.maxCombo, h.combo)

  ganarXp(h, xp, eventos)
  golpearJefe(h, Math.round(base * (critico ? 2 : 1)), rng, eventos)
  revisarRetos(h, rng, eventos)
  if (rng() < (PROB_BOTIN[dificultad] ?? 0.15)) darBotin(h, rng, eventos, 'comun')

  return { heroe: h, eventos, xp, oro, critico }
}

// Recibir daño: misión vencida ('vencida'), hábito diario sin hacer
// ('habito'), misión abandonada ('abandono').
export function aplicarDano(heroe, { n, motivo, titulo, hoy, uid }) {
  const h = clonar(heroe)
  const eventos = []
  if (hoy) ponerAlDia(h, { hoy, uid }, eventos)
  if (motivo === 'abandono') h.stats.abandonadas += 1
  else h.stats.falladas += 1
  h.combo = 0
  sumarDano(h, n, motivo, eventos, titulo ? { titulo } : {})
  return { heroe: h, eventos }
}

export function danoAbandono(dificultad) {
  return Math.ceil((DIFICULTADES[dificultad] || DIFICULTADES.facil).dano / 2)
}

// ── Frecuencia de los hábitos ──
// `repetir: 'diaria'` marca un hábito. `frecuencia` dice cuándo toca:
//   { modo: 'diaria' }                → cada día (lo de siempre; también si falta)
//   { modo: 'dias', dias: [0, 2, 4] } → días concretos (0 = lunes … 6 = domingo)
//   { modo: 'semana', veces: 3 }      → N veces por semana, el día que quieras
export function diaSemana(clave) {
  return (deClave(clave).getDay() + 6) % 7
}
export function frecuenciaDe(m) {
  const f = m?.frecuencia
  if (f?.modo === 'dias' && Array.isArray(f.dias) && f.dias.length > 0 && f.dias.length < 7) {
    return { modo: 'dias', dias: [...new Set(f.dias)].filter((d) => d >= 0 && d <= 6).sort() }
  }
  if (f?.modo === 'semana' && f.veces >= 1 && f.veces <= 6) return { modo: 'semana', veces: Math.round(f.veces) }
  return { modo: 'diaria' }
}
// Limpia lo que llega del formulario (7 días o 7 veces = cada día).
export function normalizarFrecuencia(f) {
  const n = frecuenciaDe({ frecuencia: f })
  return n.modo === 'diaria' ? null : n
}
// ¿Hoy toca? (los de "N por semana" se pueden hacer cualquier día)
export function tocaHoy(m, hoy) {
  const f = frecuenciaDe(m)
  return f.modo !== 'dias' || f.dias.includes(diaSemana(hoy))
}
// Veces hechas esta semana.
export function hechasSemana(m, hoy) {
  return m?.semanaClave === lunesDe(hoy) ? m.hechasSemana || 0 : 0
}
// ¿Se puede marcar hoy?
export function puedeHacerHoy(m, hoy) {
  return m.estado === 'pendiente' && m.ultimaHecha !== hoy && tocaHoy(m, hoy)
}
// Lo que falta de la cuota semanal y los días que quedan para cumplirla (hoy incluido).
export function cuotaSemana(m, hoy) {
  const f = frecuenciaDe(m)
  if (f.modo !== 'semana') return null
  const hechas = hechasSemana(m, hoy)
  const quedanDias = 7 - diaSemana(hoy)
  return { veces: f.veces, hechas, faltan: Math.max(0, f.veces - hechas), quedanDias }
}
// ¿Corre peligro hoy? (para pintar el −❤️ en la lista)
export function habitoEnRiesgo(m, hoy) {
  if (m.ultimaHecha === hoy || !tocaHoy(m, hoy)) return false
  const c = cuotaSemana(m, hoy)
  return !c || (c.faltan > 0 && c.faltan >= c.quedanDias)
}
// Último día programado antes de `hoy` (para saber si la racha sigue).
function anteriorProgramado(m, hoy) {
  for (let i = 1; i <= 7; i++) {
    const d = sumarDias(hoy, -i)
    if (tocaHoy(m, d)) return d
  }
  return sumarDias(hoy, -1)
}
// Racha y contador semanal tras completarlo hoy.
export function marcarHabito(m, hoy) {
  const f = frecuenciaDe(m)
  const lunes = lunesDe(hoy)
  const n = hechasSemana(m, hoy) + 1
  let racha = m.rachaHabito || 0
  if (f.modo === 'semana') {
    // Racha en semanas cumplidas: sube al llegar a la cuota.
    if (n === f.veces) racha += 1
  } else {
    racha = m.ultimaHecha === anteriorProgramado(m, hoy) ? racha + 1 : 1
  }
  return { ultimaHecha: hoy, rachaHabito: racha, semanaClave: lunes, hechasSemana: n }
}

// Veces que un hábito se quedó sin hacer, desde lo último revisado hasta AYER
// (hoy aún estás a tiempo). Máximo 3 para no hundir a nadie que vuelve de
// vacaciones. El día de creación no cuenta.
//   · cada día / días concretos: cada día que tocaba y no se hizo.
//   · N por semana: al acabar la semana, cada vez que faltó (en la semana de
//     creación solo se exige lo que cabía en los días que quedaban).
export function diasHabitoPerdidos(mision, hoy) {
  const ayer = sumarDias(hoy, -1)
  const f = frecuenciaDe(mision)
  if (f.modo === 'semana') {
    const desde = [
      mision.revisadaHasta ? sumarDias(mision.revisadaHasta, 1) : null,
      mision.creadaDia || null,
    ].filter(Boolean).sort().pop()
    if (!desde || desde > ayer) return 0
    let total = 0
    // Cada domingo entre desde y ayer cierra una semana.
    let domingo = sumarDias(lunesDe(desde), 6)
    for (let i = 0; domingo <= ayer && i < 60; i++, domingo = sumarDias(domingo, 7)) {
      const lunes = sumarDias(domingo, -6)
      let exigidas = f.veces
      if (mision.creadaDia && mision.creadaDia >= lunes) exigidas = Math.min(f.veces, diasEntre(mision.creadaDia, domingo))
      const hechas = mision.semanaClave === lunes ? mision.hechasSemana || 0 : 0
      total += Math.max(0, exigidas - hechas)
    }
    return Math.min(3, total)
  }
  const desde = [
    mision.revisadaHasta ? sumarDias(mision.revisadaHasta, 1) : null,
    mision.creadaDia ? sumarDias(mision.creadaDia, 1) : null,
    mision.ultimaHecha ? sumarDias(mision.ultimaHecha, 1) : null,
  ].filter(Boolean).sort().pop()
  if (!desde || desde > ayer) return 0
  if (f.modo === 'diaria') return Math.min(3, diasEntre(desde, ayer) + 1)
  // Días concretos: solo cuentan los programados (mirando como mucho 3 semanas).
  let total = 0
  let d = diasEntre(desde, ayer) > 21 ? sumarDias(ayer, -20) : desde
  for (; d <= ayer; d = sumarDias(d, 1)) if (f.dias.includes(diaSemana(d))) total++
  return Math.min(3, total)
}

// ¿Está vencida una misión de una sola vez?
export function estaVencida(mision, hoy) {
  return mision.repetir !== 'diaria' && mision.estado === 'pendiente' && !!mision.fechaLimite && mision.fechaLimite < hoy
}

// Tienda.
export function comprar(heroe, articulo, { rng = Math.random } = {}) {
  const h = clonar(heroe)
  const eventos = []
  const a = TIENDA[articulo]
  if (!a || h.oro < a.precio) return { heroe: h, eventos, error: 'sinOro' }
  if (articulo === 'pocion' && h.hp >= hpMaxima(h.nivel)) return { heroe: h, eventos, error: 'vidaLlena' }
  h.oro -= a.precio
  if (articulo === 'pocion') {
    const antes = h.hp
    h.hp = Math.min(hpMaxima(h.nivel), h.hp + a.cura)
    eventos.push({ tipo: 'cura', n: h.hp - antes })
  } else {
    darBotin(h, rng, eventos, 'comun')
  }
  return { heroe: h, eventos }
}

export function equipar(heroe, objetoId) {
  const h = clonar(heroe)
  const o = OBJETO_POR_ID[objetoId]
  if (!o || !h.inventario.includes(objetoId)) return h
  h.equipado[o.slot] = h.equipado[o.slot] === objetoId ? null : objetoId
  return h
}

// Resumen para pintar barras.
export function resumenHeroe(heroe) {
  const h = normalizarHeroe(heroe)
  return {
    ...h,
    hpMax: hpMaxima(h.nivel),
    xpSiguiente: xpParaSubir(h.nivel),
    rango: rangoDe(h.nivel),
    principal: atributoPrincipal(h.atributos),
    comboActivo: h.combo >= 1 && Date.now() - h.ultimaMs <= COMBO_MS ? h.combo : 0,
  }
}

// Tareas de casa → dificultad equivalente (por sus puntos), para el daño al
// jefe, la cura y los retos. La XP es la de sus puntos.
export function dificultadPorPuntos(puntos = 0) {
  if (puntos >= 30) return 'dificil'
  if (puntos >= 15) return 'media'
  if (puntos >= 6) return 'facil'
  return 'trivial'
}
