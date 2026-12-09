// ─────────────────────────────────────────────────────────────────────────
// Módulo Carrera (plan de media maratón + salidas de Huawei Salud).
// Cálculos puros, sin React ni Firestore → testeables con node.
//
// Fuente de los datos: data/running/plan.json y runs.json, que el script
// scripts/seed-running.cjs sube a Firestore. Ritmos y duraciones en segundos.
// ─────────────────────────────────────────────────────────────────────────

export const TIPOS = ['gym', 'easy', 'quality', 'long', 'test', 'optional', 'rest', 'race']
export const TIPOS_CLAVE = ['quality', 'long', 'test', 'race']

// Puntos del hogar al marcar una sesión como hecha (una sola vez por sesión). Ahora desactivado con CARRERA_DA_PUNTOS.
// Desactivado de momento: solo una persona del hogar usa Carrera y los puntos
// se comparten con el marketplace. Poner a true para volver a darlos.
export const CARRERA_DA_PUNTOS = false
export const PUNTOS_SESION = { easy: 10, quality: 15, long: 20, test: 20, race: 50, optional: 5, gym: 5, rest: 0 }

// Ritmo con el que se estiman los km de las sesiones que van por minutos.
export const RITMO_ESTIMACION = 420 // 7:00/km

// ── Formato ──────────────────────────────────────────────────────────────

export function fmtRitmo(seg) {
  if (!seg || !isFinite(seg)) return '–'
  const s = Math.round(seg)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function fmtDuracion(seg) {
  if (!seg && seg !== 0) return '–'
  const s = Math.round(seg)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

export function fmtKm(km) {
  if (km == null || !isFinite(km)) return '–'
  return (Math.round(km * 10) / 10).toLocaleString('es-ES', { maximumFractionDigits: 1 })
}

// ── Fechas (claves YYYY-MM-DD en hora local) ────────────────────────────

export function claveDe(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function fechaDe(clave) {
  const [y, m, d] = clave.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function sumarDias(clave, n) {
  const d = fechaDe(clave)
  d.setDate(d.getDate() + n)
  return claveDe(d)
}

export function lunesDe(clave) {
  const d = fechaDe(clave)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return claveDe(d)
}

export function diasEntre(desde, hasta) {
  return Math.round((fechaDe(hasta) - fechaDe(desde)) / 86400000)
}

// ── Plan ─────────────────────────────────────────────────────────────────

// Km estimados de una sesión a partir del título del plan:
//   "Tirada llarga 9 km" → 9 · "Rodatge suau 35'" → 35' a 7:00 → 5
//   "10' suau + 5×3' a ritme (rec. 2' trotant) + 10' suau" → (10+15+8+10)' / 7
//   "TEST 10K: 2 km suau + 10 km a tope + 1 km suau" → 13
export function kmPlanificados(sesion, plan) {
  if (!sesion) return 0
  if (sesion.type === 'race') return plan?.raceDistanceKm || 21.0975
  if (sesion.type === 'gym' || sesion.type === 'rest') return 0
  if (sesion.plannedKm != null) return sesion.plannedKm
  const titulo = (sesion.title || '').replace(/\s+/g, ' ')
  // El calentamiento de cal·listènia etc. va después de un "+", pero sin unidad
  // no suma nada: solo cuentan los trozos con km o minutos.
  let km = 0
  let min = 0
  for (const trozo of titulo.split('+')) {
    const serie = trozo.match(/(\d+)\s*×\s*(\d+(?:[.,]\d+)?)\s*(km|')/)
    if (serie) {
      const n = Number(serie[1])
      const v = Number(serie[2].replace(',', '.'))
      if (serie[3] === 'km') km += n * v
      else min += n * v
      const rec = trozo.match(/rec\.?\s*(\d+)'(\d+)?/)
      if (rec) min += (n - 1) * (Number(rec[1]) + Number(rec[2] || 0) / 60)
      continue
    }
    const k = trozo.match(/(\d+(?:[.,]\d+)?)\s*km\b/)
    if (k) {
      km += Number(k[1].replace(',', '.'))
      continue
    }
    const m = trozo.match(/(\d+)(?:\s*-\s*(\d+))?'(?!\d)/)
    if (m) min += m[2] ? (Number(m[1]) + Number(m[2])) / 2 : Number(m[1])
  }
  return Math.round((km + (min * 60) / RITMO_ESTIMACION) * 10) / 10
}

// El día en que toca de verdad una sesión (si se movió, el nuevo día).
export function diaEfectivo(sesion, estado) {
  return estado?.movedTo || sesion.date
}

// Sesiones que caen un día concreto (teniendo en cuenta las movidas).
export function sesionesDelDia(plan, estados, clave) {
  return (plan?.sessions || []).filter((s) => diaEfectivo(s, estados[s.date]) === clave)
}

export function estadoSesion(estado) {
  if (estado?.done) return 'hecha'
  if (estado?.skipped) return 'saltada'
  return 'pendiente'
}

// Próxima sesión clave (calidad, larga, test o carrera) a partir de mañana.
export function proximaClave(plan, estados, hoy) {
  return (plan?.sessions || [])
    .filter((s) => TIPOS_CLAVE.includes(s.type))
    .map((s) => ({ s, dia: diaEfectivo(s, estados[s.date]) }))
    .filter(({ s, dia }) => dia > hoy && estadoSesion(estados[s.date]) === 'pendiente')
    .sort((a, b) => (a.dia < b.dia ? -1 : 1))[0] || null
}

// Semanas del plan: [{ semana, lunes, dias: [7 claves], sesiones }].
export function semanasPlan(plan) {
  const sesiones = plan?.sessions || []
  if (!sesiones.length) return []
  const primero = lunesDe(sesiones[0].date)
  const ultimo = sesiones[sesiones.length - 1].date
  const semanas = []
  for (let lunes = primero, n = 1; lunes <= ultimo; lunes = sumarDias(lunes, 7), n++) {
    const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i))
    semanas.push({ semana: n, lunes, dias })
  }
  return semanas
}

// ── Salidas ──────────────────────────────────────────────────────────────

// Ritmo en movimiento: solo los km completos (el resto suele incluir caminar).
export function ritmoMovimiento(run) {
  const sp = run?.splitsSecPerKm || []
  if (sp.length) return sp.reduce((a, b) => a + b, 0) / sp.length
  return run?.distanceKm ? run.durationSec / run.distanceKm : null
}

export function ritmoMedio(run) {
  return run?.distanceKm ? run.durationSec / run.distanceKm : null
}

// Eficiencia aeróbica: velocidad (m/min) ÷ FC media. Debe subir.
export function eficiencia(run) {
  const r = ritmoMovimiento(run)
  if (!r || !run?.avgHr) return null
  return (1000 / (r / 60)) / run.avgHr
}

// Latidos por km: FC media × ritmo (min/km). Debe bajar.
export function latidosKm(run) {
  const r = ritmoMovimiento(run)
  if (!r || !run?.avgHr) return null
  return run.avgHr * (r / 60)
}

// ¿Cuadran splits + resto con la duración total? (±15 s, como pide el /run)
export function cuadraDuracion(run, margen = 15) {
  const suma = (run.splitsSecPerKm || []).reduce((a, b) => a + b, 0) + (run.remainder?.durationSec || 0)
  return Math.abs(suma - run.durationSec) <= margen
}

// Tipo de sesión de una salida (null = salida libre / antes del plan).
export function tipoDeRun(run, plan) {
  if (!run?.planSessionId) return null
  return plan?.sessions?.find((s) => s.id === run.planSessionId)?.type || null
}

// Comparación con el objetivo de la sesión. Devuelve
// { ok: true|false|null, motivo: clave i18n, valores } — null = no aplica.
export function cumplimiento(run, plan) {
  const tipo = tipoDeRun(run, plan)
  const z = plan?.zones || {}
  if (tipo === 'easy' || tipo === 'long') {
    const lim = z[tipo]?.hrMax
    if (!lim || !run.avgHr) return { ok: null }
    return { ok: run.avgHr <= lim, motivo: 'car.cumpleFC', valores: { fc: run.avgHr, lim } }
  }
  if (tipo === 'quality') {
    // Sin datos por segundo no se ven las series: se mira el mejor km.
    const objetivo = plan?.goal?.trainingPaceSecPerKm?.[1] || plan?.goal?.paceSecPerKm
    const mejor = Math.min(...(run.splitsSecPerKm || [Infinity]))
    if (!objetivo || !isFinite(mejor)) return { ok: null }
    return { ok: mejor <= objetivo + 5, motivo: 'car.cumpleSerie', valores: { mejor: fmtRitmo(mejor), obj: fmtRitmo(objetivo) } }
  }
  if (tipo === 'test') {
    const test = plan?.tests?.find((t) => t.date === run.planSessionId)
    const tramo = tramoTest(run)
    if (!test || !tramo) return { ok: null }
    const tiempo = tramo.durationSec * (test.distanceKm / tramo.distanceKm)
    return { ok: tiempo <= test.onTrackIfSecLte, motivo: 'car.cumpleTest', valores: { t: fmtDuracion(tiempo), lim: fmtDuracion(test.onTrackIfSecLte) } }
  }
  if (tipo === 'race') {
    return { ok: run.durationSec <= (plan?.goal?.timeSec || 7200), motivo: 'car.cumpleCarrera', valores: { t: fmtDuracion(run.durationSec) } }
  }
  return { ok: null }
}

// El tramo "a tope" de un test. Si la salida no lo trae (testSegment), se usa
// la salida entera (incluye calentamiento → predicción pesimista).
export function tramoTest(run) {
  if (run?.testSegment?.distanceKm && run?.testSegment?.durationSec) return run.testSegment
  if (run?.distanceKm && run?.durationSec) return { distanceKm: run.distanceKm, durationSec: run.durationSec }
  return null
}

// ── Predicción (Riegel) ─────────────────────────────────────────────────

export function riegel(t1, d1, d2 = 21.0975, exp = 1.06) {
  return t1 * Math.pow(d2 / d1, exp)
}

// Predicciones de media a partir de las salidas de test/carrera.
export function predicciones(runs, plan) {
  return runs
    .filter((r) => ['test', 'race'].includes(tipoDeRun(r, plan)) || r.isTest)
    .map((r) => {
      const tramo = tramoTest(r)
      return tramo && { id: r.id, fecha: r.id, distanciaKm: tramo.distanceKm, tiempoSec: tramo.durationSec, prediccionSec: riegel(tramo.durationSec, tramo.distanceKm, plan?.raceDistanceKm) }
    })
    .filter(Boolean)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
}

// ── Progreso ─────────────────────────────────────────────────────────────

// Km por semana (lunes): reales y planificados. Incluye las semanas anteriores
// al plan que tengan salidas, para ver de dónde se parte.
export function kmSemanales(runs, plan, estados = {}) {
  const map = new Map()
  const fila = (lunes) => {
    if (!map.has(lunes)) map.set(lunes, { lunes, real: 0, plan: 0, semana: null })
    return map.get(lunes)
  }
  semanasPlan(plan).forEach((s) => (fila(s.lunes).semana = s.semana))
  ;(plan?.sessions || []).forEach((s) => {
    fila(lunesDe(diaEfectivo(s, estados[s.date]))).plan += kmPlanificados(s, plan)
  })
  runs.forEach((r) => (fila(lunesDe(r.id.slice(0, 10))).real += r.distanceKm || 0))
  return [...map.values()]
    .sort((a, b) => (a.lunes < b.lunes ? -1 : 1))
    .map((f) => ({ ...f, real: Math.round(f.real * 10) / 10, plan: Math.round(f.plan * 10) / 10 }))
}

// Serie por salida para las gráficas de tendencia.
export function seriesProgreso(runs, plan) {
  return [...runs]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((r) => {
      const tipo = tipoDeRun(r, plan)
      return {
        id: r.id,
        fecha: r.id.slice(0, 10),
        tipo,
        // Eficiencia y latidos/km solo en suaves y largas (y las libres de
        // antes del plan, que son la referencia de partida).
        eficiencia: !tipo || tipo === 'easy' || tipo === 'long' ? redondear(eficiencia(r), 3) : null,
        latidosKm: !tipo || tipo === 'easy' || tipo === 'long' ? redondear(latidosKm(r), 0) : null,
        cadencia: r.avgCadence || null,
        vo2: r.vo2maxEstimate || null,
        recuperacion: r.recoveryHr?.drop1min ?? null,
      }
    })
}

// % de salidas suaves con FC media dentro de la zona.
export function cumplimientoSuave(runs, plan) {
  const lim = plan?.zones?.easy?.hrMax || 150
  const suaves = runs.filter((r) => tipoDeRun(r, plan) === 'easy')
  if (!suaves.length) return { pct: null, dentro: 0, total: 0 }
  const dentro = suaves.filter((r) => r.avgHr <= lim).length
  return { pct: Math.round((dentro / suaves.length) * 100), dentro, total: suaves.length }
}

function redondear(v, dec) {
  if (v == null || !isFinite(v)) return null
  const f = Math.pow(10, dec)
  return Math.round(v * f) / f
}
