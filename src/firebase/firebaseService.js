// ─────────────────────────────────────────────────────────────────────────
// Capa de servicio de Firebase.
// TODA la lógica de Firestore/Auth vive aquí. Los componentes NUNCA importan
// firebase directamente: solo consumen estas funciones. Así el resto de la app
// queda desacoplada del backend.
// ─────────────────────────────────────────────────────────────────────────
import {
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth'
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  increment,
  arrayUnion,
  arrayRemove,
  Timestamp,
  writeBatch,
  runTransaction,
  deleteField,
} from 'firebase/firestore'
import { auth, db, googleProvider } from './config'
import {
  aplicarCompletado,
  aplicarDano,
  alDia,
  comprar as comprarHeroe,
  equipar,
  claveDia,
  sumarDias,
  danoAbandono,
  diasHabitoPerdidos,
  normalizarFrecuencia,
  puedeHacerHoy,
  marcarHabito,
  estaVencida,
  normalizarHeroe,
  dificultadPorPuntos,
  DIFICULTADES,
} from '../data/heroe'
import { ORDEN_MODULOS } from '../data/modulos'

// ───────────────────────────── Autenticación ─────────────────────────────

export function suscribirseAuth(callback) {
  return onAuthStateChanged(auth, callback)
}

export async function entrarConGoogle() {
  const res = await signInWithPopup(auth, googleProvider)
  return res.user
}

export async function salir() {
  await signOut(auth)
}

// ─────────────────────────────── Usuarios ────────────────────────────────

export function refUsuario(uid) {
  return doc(db, 'usuarios', uid)
}

export async function obtenerUsuario(uid) {
  const snap = await getDoc(refUsuario(uid))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

export function escucharUsuario(uid, cb) {
  return onSnapshot(refUsuario(uid), (snap) => {
    cb(snap.exists() ? { id: snap.id, ...snap.data() } : null)
  })
}

// Crea el documento de usuario si no existe (al primer login).
export async function asegurarUsuario(user) {
  const ref = refUsuario(user.uid)
  const snap = await getDoc(ref)
  if (!snap.exists()) {
    await setDoc(ref, {
      email: user.email || null,
      nombre: '',
      icono: '',
      hogarId: null,
      puntos: 0,
      puntosGastados: 0, // reservado para el futuro marketplace
      objetosDesbloqueados: [], // reservado para el futuro marketplace
      notificaciones: { tareas: true, compra: true, gym: true, marketplace: true },
      fcmTokens: [],
      creadoEn: serverTimestamp(),
    })
  }
  return obtenerUsuario(user.uid)
}

export async function guardarPerfil(uid, { nombre, icono }) {
  await updateDoc(refUsuario(uid), { nombre, icono })
}

export async function actualizarNotificaciones(uid, notificaciones) {
  await updateDoc(refUsuario(uid), { notificaciones })
}

// Preferencia PERSONAL de secciones: qué módulos usa este usuario y cuáles
// salen en la barra de abajo. Ver src/data/modulos.js.
export async function guardarModulos(uid, { activos, principales }) {
  // `conocidos`: los módulos que existían cuando el usuario guardó. Uno nuevo
  // que no esté aquí sale activado (ver normalizarModulos).
  await updateDoc(refUsuario(uid), { modulos: { activos, principales, conocidos: ORDEN_MODULOS } })
}

// Cada dispositivo recuerda (localStorage) el último token que guardó. Si el
// token ha cambiado, se quita el viejo además de añadir el nuevo: antes solo se
// añadían y `fcmTokens` crecía sin fin; cada token viejo que siguiera vivo en el
// mismo móvil era un aviso repetido.
const CLAVE_TOKEN_FCM = 'hogar.fcmToken'

export async function guardarTokenFcm(uid, token) {
  if (!token) return
  let anterior = null
  try {
    anterior = localStorage.getItem(`${CLAVE_TOKEN_FCM}.${uid}`)
  } catch {
    /* sin localStorage: solo se añade */
  }
  // Aunque el token no haya cambiado se vuelve a añadir (arrayUnion no
  // duplica): así, si alguien vacía `fcmTokens` a mano para limpiar, el
  // dispositivo se re-apunta solo al abrir la app.
  const batch = writeBatch(db)
  if (anterior && anterior !== token) {
    batch.update(refUsuario(uid), { fcmTokens: arrayRemove(anterior) })
  }
  batch.update(refUsuario(uid), { fcmTokens: arrayUnion(token) })
  await batch.commit()
  try {
    localStorage.setItem(`${CLAVE_TOKEN_FCM}.${uid}`, token)
  } catch {
    /* no pasa nada: la próxima vez solo se repite el arrayUnion */
  }
}

export async function quitarTokenFcm(uid, token) {
  if (!token) return
  await updateDoc(refUsuario(uid), { fcmTokens: arrayRemove(token) })
}

// Perfil nutricional: sexo, edad, altura, peso, nivel de actividad y objetivo.
// Va en el propio doc de usuario, así que llega gratis con el listener que ya
// existe y también dentro de `miembros` — el hogar lo ve, que es lo pedido.
// Solo su dueño puede escribirlo (regla `uid == request.auth.uid`).
export async function guardarPerfilNutricional(uid, perfil) {
  await updateDoc(refUsuario(uid), {
    perfilNutricional: {
      sexo: perfil.sexo || null,
      edad: Number(perfil.edad) || 0,
      altura: Number(perfil.altura) || 0,
      peso: Number(perfil.peso) || 0,
      actividad: perfil.actividad || 'moderado',
      objetivo: perfil.objetivo || 'mantener',
      actualizadoEn: serverTimestamp(),
    },
  })
}

// ──────────────────────────────── Hogares ────────────────────────────────

function generarCodigo() {
  // Código alfanumérico legible (sin caracteres ambiguos 0/O/1/I).
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let c = ''
  for (let i = 0; i < 6; i++) c += abc[Math.floor(Math.random() * abc.length)]
  return c
}

async function codigoLibre(codigo) {
  const q = query(collection(db, 'hogares'), where('codigo', '==', codigo))
  const snap = await getDocs(q)
  return snap.empty
}

export async function crearHogar(uid, maxMiembros = 2) {
  let codigo = generarCodigo()
  // Reintenta en el (improbable) caso de colisión.
  for (let i = 0; i < 5 && !(await codigoLibre(codigo)); i++) codigo = generarCodigo()

  // Límite de personas del hogar (2–4). Hogares creados antes de esta versión
  // no llevan el campo → se tratan como 2 al leerlos.
  const limite = Math.min(4, Math.max(2, Number(maxMiembros) || 2))
  const ref = await addDoc(collection(db, 'hogares'), {
    codigo,
    miembros: [uid],
    maxMiembros: limite,
    creadoPor: uid,
    creadoEn: serverTimestamp(),
  })
  await updateDoc(refUsuario(uid), { hogarId: ref.id })
  return { id: ref.id, codigo }
}

export async function unirseAHogar(uid, codigo) {
  const limpio = (codigo || '').trim().toUpperCase()
  const q = query(collection(db, 'hogares'), where('codigo', '==', limpio))
  const snap = await getDocs(q)
  // Mensajes como códigos; la traducción se hace en la capa de UI.
  if (snap.empty) throw new Error('hogar/no-existe')

  const hogar = snap.docs[0]
  const miembros = hogar.data().miembros || []
  const maxMiembros = hogar.data().maxMiembros || 2 // hogares antiguos = 2
  if (!miembros.includes(uid) && miembros.length >= maxMiembros) {
    throw new Error('hogar/lleno')
  }
  await updateDoc(doc(db, 'hogares', hogar.id), { miembros: arrayUnion(uid) })
  await updateDoc(refUsuario(uid), { hogarId: hogar.id })
  return { id: hogar.id, codigo: limpio }
}

export function escucharHogar(hogarId, cb) {
  return onSnapshot(doc(db, 'hogares', hogarId), (snap) => {
    cb(snap.exists() ? { id: snap.id, ...snap.data() } : null)
  })
}

// Escucha los perfiles de todos los miembros del hogar (para mostrar nombres/iconos/puntos).
export function escucharMiembros(hogarId, cb) {
  const q = query(collection(db, 'usuarios'), where('hogarId', '==', hogarId))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// ─────────────────────────────── Tareas ──────────────────────────────────

function tareasCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'tareas')
}

// Próxima ocurrencia (medianoche local) de un día de la semana (0=Dom .. 6=Sáb).
// incluyeHoy=true: si hoy ya es ese día, devuelve hoy (para programar al aprobar).
// incluyeHoy=false: siempre salta a la semana siguiente si hoy es ese día (al completar).
function proximoDiaSemana(diaSemana, incluyeHoy) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  let suma = (diaSemana - d.getDay() + 7) % 7
  if (suma === 0 && !incluyeHoy) suma = 7
  d.setDate(d.getDate() + suma)
  return Timestamp.fromMillis(d.getTime())
}

export async function crearTarea(hogarId, { nombre, periodicidadDias, puntos, diaSemana, permanente }, uid) {
  return addDoc(tareasCol(hogarId), {
    nombre: nombre.trim(),
    periodicidadDias: periodicidadDias ?? null, // null = definitiva o semanal
    diaSemana: diaSemana ?? null, // 0-6 (cada semana ese día); null = no aplica
    permanente: permanente ?? false, // true = no desaparece al completarla (varias/día)
    puntos: Number(puntos) || 0,
    estado: 'pendiente_aprobacion',
    creadaPor: uid,
    aprobadaPorUids: [], // uids que ya la han aprobado (se activa con la unanimidad)
    asignadoA: null, // uid del miembro responsable, o null = sin asignar
    proximaAparicion: null,
    ultimoCompletadoPor: null,
    ultimoCompletadoFecha: null,
    creadaEn: serverTimestamp(),
  })
}

export function escucharTareas(hogarId, cb) {
  // Traemos todas las tareas no completadas; el filtrado activa/pendiente/descansando
  // se hace en cliente para no necesitar índices compuestos.
  const q = query(tareasCol(hogarId), where('estado', 'in', ['activa', 'pendiente_aprobacion']))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// Aprueba una tarea propuesta. Se activa solo cuando la han aprobado TODAS las
// demás personas del hogar (unanimidad; quien la propuso no cuenta). Va en una
// transacción para no perder aprobaciones si dos personas aprueban a la vez.
// `miembrosIds` = ids de los miembros actuales del hogar.
export async function aprobarTarea(hogarId, tarea, uid, miembrosIds = []) {
  const ref = doc(db, 'hogares', hogarId, 'tareas', tarea.id)
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists()) return false
    const data = snap.data()
    // Aprobaciones previas (compat con el campo antiguo `aprobadaPor` único).
    const previas = data.aprobadaPorUids || (data.aprobadaPor ? [data.aprobadaPor] : [])
    const aprobados = new Set(previas)
    aprobados.add(uid)
    // Requeridos = todos los miembros menos quien la propuso.
    const requeridos = (miembrosIds || []).filter((id) => id !== data.creadaPor)
    const completo = requeridos.length === 0 || requeridos.every((id) => aprobados.has(id))
    const cambios = { aprobadaPorUids: [...aprobados] }
    if (completo) {
      // Semanal → se programa a su próximo día (hoy incluido); el resto disponible ya.
      cambios.estado = 'activa'
      cambios.proximaAparicion = data.diaSemana != null ? proximoDiaSemana(data.diaSemana, true) : null
    }
    tx.update(ref, cambios)
    return completo
  })
}

export async function rechazarTarea(hogarId, tareaId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'tareas', tareaId))
}

// Elimina una tarea ya activa (la quita para siempre del hogar).
export async function eliminarTarea(hogarId, tareaId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'tareas', tareaId))
}

// Reactiva una tarea recurrente que estaba "descansando" (marcada por error):
// vuelve a estar disponible ahora mismo y se deshace la última suma de puntos
// (con tope en 0 para no dejar puntos negativos).
export async function reactivarTarea(hogarId, tarea) {
  await updateDoc(doc(db, 'hogares', hogarId, 'tareas', tarea.id), {
    proximaAparicion: null,
    ultimoCompletadoPor: null,
    ultimoCompletadoFecha: null,
  })
  const quien = tarea.ultimoCompletadoPor
  const puntos = Number(tarea.puntos) || 0
  if (quien && puntos > 0) {
    const snap = await getDoc(refUsuario(quien))
    const actual = snap.exists() ? snap.data().puntos || 0 : 0
    await updateDoc(refUsuario(quien), { puntos: Math.max(0, actual - puntos) })
    // Movimiento negativo: deshace los puntos otorgados al completarla.
    await registrarMovimiento(hogarId, {
      tipo: 'tarea',
      uid: quien,
      concepto: tarea.nombre,
      puntos: -puntos,
    })
  }
}

// Asigna la tarea a un miembro (uid) o la deja sin asignar (null).
export async function asignarTarea(hogarId, tareaId, asignadoA) {
  await updateDoc(doc(db, 'hogares', hogarId, 'tareas', tareaId), {
    asignadoA: asignadoA ?? null,
  })
}

// Edita los datos base de una tarea (nombre, puntos, periodicidad, día semanal).
export async function actualizarTarea(hogarId, tareaId, { nombre, puntos, periodicidadDias, diaSemana, permanente }) {
  await updateDoc(doc(db, 'hogares', hogarId, 'tareas', tareaId), {
    nombre: nombre.trim(),
    puntos: Number(puntos) || 0,
    periodicidadDias: periodicidadDias ?? null,
    diaSemana: diaSemana ?? null,
    permanente: permanente ?? false,
  })
}

export async function completarTarea(hogarId, tarea, uid) {
  const ref = doc(db, 'hogares', hogarId, 'tareas', tarea.id)
  const ahora = Timestamp.now()

  if (tarea.permanente) {
    // Permanente: sigue disponible tras completarla (cosas de varias veces al
    // día). Solo registra quién/cuándo y suma puntos; no descansa nunca.
    await updateDoc(ref, {
      ultimoCompletadoPor: uid,
      ultimoCompletadoFecha: ahora,
      proximaAparicion: null,
    })
  } else if (tarea.diaSemana != null) {
    // Semanal: reaparece en la próxima ocurrencia de ese día (sin contar hoy).
    await updateDoc(ref, {
      ultimoCompletadoPor: uid,
      ultimoCompletadoFecha: ahora,
      proximaAparicion: proximoDiaSemana(tarea.diaSemana, false),
    })
  } else if (tarea.periodicidadDias == null) {
    // Definitiva: desaparece para siempre.
    await updateDoc(ref, {
      estado: 'completada',
      ultimoCompletadoPor: uid,
      ultimoCompletadoFecha: ahora,
    })
  } else {
    // Periódica: reaparece por DÍAS de calendario, no por horas.
    // Da igual la hora a la que se complete (mañana o tarde): la tarea
    // vuelve a la medianoche del día resultante = hoy + periodicidadDias.
    const medianoche = new Date()
    medianoche.setHours(0, 0, 0, 0)
    medianoche.setDate(medianoche.getDate() + tarea.periodicidadDias)
    const proxima = Timestamp.fromMillis(medianoche.getTime())
    await updateDoc(ref, {
      ultimoCompletadoPor: uid,
      ultimoCompletadoFecha: ahora,
      proximaAparicion: proxima,
    })
  }
  // Suma los puntos al usuario.
  await updateDoc(refUsuario(uid), { puntos: increment(tarea.puntos || 0) })
  // Registra el movimiento en el ledger (histórico de actividad).
  await registrarMovimiento(hogarId, {
    tipo: 'tarea',
    uid,
    concepto: tarea.nombre,
    puntos: Number(tarea.puntos) || 0,
  })
}

// ─────────────────────────── Ledger de movimientos ───────────────────────
// Registro inmutable de cada cambio de puntos (tareas completadas y canjes).
// Alimenta la "actividad reciente" y, en el futuro, gráficas de evolución.
// `puntos` va CON SIGNO: +N al ganar (tarea), −N al gastar (canje) o deshacer.
// Solo captura desde su implementación en adelante (lo pasado no se registró).

function movimientosCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'movimientos')
}

export function registrarMovimiento(hogarId, { tipo, uid, concepto, icono = null, puntos }) {
  return addDoc(movimientosCol(hogarId), {
    tipo,                         // 'tarea' | 'canje'
    uid,                          // quién lo generó
    concepto: (concepto || '').trim(),
    icono,                        // emoji (canjes); las tareas usan icono por tipo en la UI
    puntos: Number(puntos) || 0,  // con signo
    fecha: serverTimestamp(),
  })
}

// Últimos movimientos del hogar, más nuevos primero (orderBy simple, sin índice compuesto).
export function escucharMovimientos(hogarId, cb, max = 40) {
  const q = query(movimientosCol(hogarId), orderBy('fecha', 'desc'), limit(max))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// ──────────────────────────── Lista de la compra ─────────────────────────

function listasCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'listas')
}

export async function crearLista(hogarId, nombre, uid) {
  return addDoc(listasCol(hogarId), {
    nombre: nombre.trim(),
    creadaPor: uid,
    creadaEn: serverTimestamp(),
  })
}

export async function eliminarLista(hogarId, listaId) {
  // Borra los items primero (Firestore no borra subcolecciones en cascada).
  const itemsSnap = await getDocs(collection(db, 'hogares', hogarId, 'listas', listaId, 'items'))
  await Promise.all(itemsSnap.docs.map((d) => deleteDoc(d.ref)))
  await deleteDoc(doc(db, 'hogares', hogarId, 'listas', listaId))
}

export function escucharListas(hogarId, cb) {
  const q = query(listasCol(hogarId), orderBy('creadaEn', 'desc'))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

function itemsCol(hogarId, listaId) {
  return collection(db, 'hogares', hogarId, 'listas', listaId, 'items')
}

export async function anadirItem(hogarId, listaId, { nombre, categoria, cantidad }, uid) {
  const limpio = nombre.trim()
  await addDoc(itemsCol(hogarId, listaId), {
    nombre: limpio,
    categoria: categoria || 'Otros',
    // Cantidad ya formateada ("500 g", "3 ud"). Opcional: los items escritos a
    // mano no la llevan; los generados desde el menú de dietas, sí.
    cantidad: cantidad || null,
    anadidoPor: uid,
    comprado: false,
    compradoPor: null,
    compradoEn: null,
    creadoEn: serverTimestamp(),
  })
  // Registra/incrementa el producto frecuente.
  await registrarFrecuente(hogarId, limpio, categoria || 'Otros')
}

// Añade varios items de golpe (lo usa "generar compra" del menú semanal).
// No toca productosFrecuentes: son decenas de escrituras y estos items vienen
// del menú, no de lo que la persona suele teclear.
export async function anadirItemsLote(hogarId, listaId, items, uid) {
  if (!items?.length) return 0
  const batch = writeBatch(db)
  items.forEach((i) => {
    batch.set(doc(itemsCol(hogarId, listaId)), {
      nombre: (i.nombre || '').trim(),
      categoria: i.categoria || 'Otros',
      cantidad: i.cantidad || null,
      anadidoPor: uid,
      comprado: false,
      compradoPor: null,
      compradoEn: null,
      creadoEn: serverTimestamp(),
    })
  })
  await batch.commit()
  return items.length
}

export function escucharItems(hogarId, listaId, cb) {
  const q = query(itemsCol(hogarId, listaId), where('comprado', '==', false))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

export function escucharHistorial(hogarId, listaId, cb) {
  const q = query(itemsCol(hogarId, listaId), where('comprado', '==', true))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

export async function marcarComprado(hogarId, listaId, itemId, comprado, uid) {
  await updateDoc(doc(db, 'hogares', hogarId, 'listas', listaId, 'items', itemId), {
    comprado,
    compradoPor: comprado ? uid : null,
    compradoEn: comprado ? serverTimestamp() : null,
  })
}

export async function eliminarItem(hogarId, listaId, itemId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'listas', listaId, 'items', itemId))
}

// Edita nombre, cantidad y/o categoría de un producto. Si cambia la categoría,
// se recuerda también en el frecuente, para que la próxima vez salga bien.
export async function actualizarItem(hogarId, listaId, itemId, { nombre, cantidad, categoria }) {
  const datos = {}
  if (nombre != null) datos.nombre = nombre.trim()
  if (cantidad !== undefined) datos.cantidad = cantidad ? String(cantidad).trim() : null
  if (categoria) datos.categoria = categoria
  await updateDoc(doc(db, 'hogares', hogarId, 'listas', listaId, 'items', itemId), datos)
  if (categoria && datos.nombre) {
    const snap = await getDocs(query(frecuentesCol(hogarId), where('clave', '==', datos.nombre.toLowerCase())))
    if (!snap.empty) await updateDoc(snap.docs[0].ref, { categoria })
  }
}

// Borra para siempre todo lo comprado de una lista (vaciar el historial).
export async function vaciarHistorial(hogarId, listaId) {
  const snap = await getDocs(query(itemsCol(hogarId, listaId), where('comprado', '==', true)))
  if (snap.empty) return
  const batch = writeBatch(db)
  snap.docs.forEach((d) => batch.delete(d.ref))
  await batch.commit()
}

// Devuelve TODO el historial a la lista (deshace todos los comprados de golpe).
export async function deshacerHistorial(hogarId, listaId) {
  const q = query(itemsCol(hogarId, listaId), where('comprado', '==', true))
  const snap = await getDocs(q)
  if (snap.empty) return
  const batch = writeBatch(db)
  snap.docs.forEach((d) =>
    batch.update(d.ref, { comprado: false, compradoPor: null, compradoEn: null })
  )
  await batch.commit()
}

// ─────────────────────────── Productos frecuentes ────────────────────────

function frecuentesCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'productosFrecuentes')
}

async function registrarFrecuente(hogarId, nombre, categoria) {
  const clave = nombre.toLowerCase()
  const q = query(frecuentesCol(hogarId), where('clave', '==', clave))
  const snap = await getDocs(q)
  if (snap.empty) {
    await addDoc(frecuentesCol(hogarId), {
      clave,
      nombre,
      categoria,
      vecesUsado: 1,
    })
  } else {
    await updateDoc(snap.docs[0].ref, { vecesUsado: increment(1), categoria })
  }
}

export function escucharFrecuentes(hogarId, cb) {
  // Los más usados primero; suficientes para sugerencias rápidas.
  const q = query(frecuentesCol(hogarId), orderBy('vecesUsado', 'desc'), limit(20))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// ───────────────────────── Marketplace (recompensas) ─────────────────────
// Sistema de doble contador de puntos:
//   - usuarios/{uid}.puntos         = acumulado histórico (= nivel, NUNCA decrece)
//   - usuarios/{uid}.puntosGastados = total gastado en canjes
//   - monedero disponible           = puntos - puntosGastados (se calcula en UI)

function recompensasCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'recompensas')
}
function canjesCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'canjes')
}

export async function crearRecompensa(hogarId, { nombre, descripcion, icono, precio, tipo }, uid) {
  return addDoc(recompensasCol(hogarId), {
    nombre: nombre.trim(),
    descripcion: (descripcion || '').trim(),
    icono: icono || '🎁',
    precio: Number(precio) || 0,
    tipo: tipo === 'una_vez' ? 'una_vez' : 'permanente',
    creadaPor: uid,
    activa: true, // false cuando una "una_vez" ya ha sido canjeada
    creadaEn: serverTimestamp(),
  })
}

export function escucharRecompensas(hogarId, cb) {
  // Solo las activas; el orden se hace en cliente para no requerir índice compuesto.
  const q = query(recompensasCol(hogarId), where('activa', '==', true))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

export async function actualizarRecompensa(hogarId, recompensaId, { nombre, descripcion, icono, precio, tipo }) {
  await updateDoc(doc(db, 'hogares', hogarId, 'recompensas', recompensaId), {
    nombre: nombre.trim(),
    descripcion: (descripcion || '').trim(),
    icono: icono || '🎁',
    precio: Number(precio) || 0,
    tipo: tipo === 'una_vez' ? 'una_vez' : 'permanente',
  })
}

export async function eliminarRecompensa(hogarId, recompensaId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'recompensas', recompensaId))
}

// Canjea una recompensa de forma atómica: registra el canje (pendiente), suma
// los puntos al gastado del usuario y, si es "una_vez", desactiva la recompensa.
export async function canjearRecompensa(hogarId, recompensa, uid) {
  const batch = writeBatch(db)
  const canjeRef = doc(canjesCol(hogarId)) // id autogenerado
  batch.set(canjeRef, {
    recompensaId: recompensa.id,
    recompensaNombre: recompensa.nombre,
    recompensaIcono: recompensa.icono || '🎁',
    canjeadoPor: uid,
    canjeadoEn: serverTimestamp(),
    precio: Number(recompensa.precio) || 0,
    estado: 'pendiente',
    cumplidoEn: null,
  })
  batch.update(refUsuario(uid), { puntosGastados: increment(Number(recompensa.precio) || 0) })
  // Movimiento del ledger (atómico con el canje): puntos gastados en negativo.
  const movRef = doc(movimientosCol(hogarId))
  batch.set(movRef, {
    tipo: 'canje',
    uid,
    concepto: (recompensa.nombre || '').trim(),
    icono: recompensa.icono || '🎁',
    puntos: -(Number(recompensa.precio) || 0),
    fecha: serverTimestamp(),
  })
  if (recompensa.tipo === 'una_vez') {
    batch.update(doc(db, 'hogares', hogarId, 'recompensas', recompensa.id), { activa: false })
  }
  await batch.commit()
}

export function escucharCanjes(hogarId, cb) {
  // Todos los canjes ordenados por fecha; la UI separa pendientes/historial.
  const q = query(canjesCol(hogarId), orderBy('canjeadoEn', 'desc'))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

export async function marcarCanjeCumplido(hogarId, canjeId) {
  await updateDoc(doc(db, 'hogares', hogarId, 'canjes', canjeId), {
    estado: 'cumplido',
    cumplidoEn: serverTimestamp(),
  })
}

// ──────────────────────────────── Proyectos ──────────────────────────────
// Proyectos del hogar (ej. "Dormitorio"): cada uno tiene una subcolección de
// items (cosas que hacer). Los items pueden:
//   - llevar notas de texto libre y un enlace (URL),
//   - tener una fechaClave (Timestamp) — se guarda consultable para la futura
//     pestaña de Calendario,
//   - depender de otros items (array de ids). La dependencia es solo un AVISO
//     visual: no impide marcar el item como hecho.

function proyectosCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'proyectos')
}
function itemsProyectoCol(hogarId, proyectoId) {
  return collection(db, 'hogares', hogarId, 'proyectos', proyectoId, 'items')
}

// Convierte 'YYYY-MM-DD' (input date) a Timestamp a medianoche local, o null.
function fechaClaveATimestamp(str) {
  if (!str) return null
  const [y, m, d] = String(str).split('-').map(Number)
  if (!y || !m || !d) return null
  return Timestamp.fromMillis(new Date(y, m - 1, d).getTime())
}

// Número o null a partir de lo tecleado ("1.250,50" → 1250.5).
function importe(v) {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  let s = String(v).replace(/[^\d.,-]/g, '')
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  const n = Number(s)
  return s && Number.isFinite(n) ? n : null
}

function limpiarFases(fases) {
  if (!Array.isArray(fases)) return []
  return [...new Set(fases.map((f) => String(f || '').trim()).filter(Boolean))].slice(0, 8)
}

export async function crearProyecto(hogarId, { nombre, icono, presupuesto, fases, estado }, uid) {
  return addDoc(proyectosCol(hogarId), {
    nombre: nombre.trim(),
    icono: icono || '📦',
    estado: estado || 'activo',
    presupuesto: importe(presupuesto),
    fases: limpiarFases(fases),
    creadoPor: uid,
    creadoEn: serverTimestamp(),
    ultimaActividad: serverTimestamp(),
  })
}

// Actualización parcial: solo cambia los campos que vienen.
export async function actualizarProyecto(hogarId, proyectoId, { nombre, icono, presupuesto, fases, estado }) {
  const datos = { ultimaActividad: serverTimestamp() }
  if (nombre != null) datos.nombre = nombre.trim()
  if (icono != null) datos.icono = icono || '📦'
  if (presupuesto !== undefined) datos.presupuesto = importe(presupuesto)
  if (fases !== undefined) datos.fases = limpiarFases(fases)
  if (estado) datos.estado = estado
  await updateDoc(doc(db, 'hogares', hogarId, 'proyectos', proyectoId), datos)
}

function tocarProyecto(hogarId, proyectoId) {
  return updateDoc(doc(db, 'hogares', hogarId, 'proyectos', proyectoId), { ultimaActividad: serverTimestamp() })
}

export async function eliminarProyecto(hogarId, proyectoId) {
  // Borra los items primero (Firestore no borra subcolecciones en cascada).
  const itemsSnap = await getDocs(itemsProyectoCol(hogarId, proyectoId))
  await Promise.all(itemsSnap.docs.map((d) => deleteDoc(d.ref)))
  await deleteDoc(doc(db, 'hogares', hogarId, 'proyectos', proyectoId))
}

export function escucharProyectos(hogarId, cb) {
  const q = query(proyectosCol(hogarId), orderBy('creadoEn', 'desc'))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// Deja los enlaces en forma [{ nombre, url }], descartando los que no tengan URL.
function limpiarEnlaces(enlaces) {
  if (!Array.isArray(enlaces)) return []
  return enlaces
    .map((e) => ({ nombre: (e?.nombre || '').trim(), url: (e?.url || '').trim() }))
    .filter((e) => e.url)
}

// Opciones de presupuesto de un paso: [{ id, nombre, importe, notas }].
function limpiarOpciones(opciones) {
  if (!Array.isArray(opciones)) return []
  return opciones
    .map((o) => ({
      id: o?.id || Math.random().toString(36).slice(2, 10),
      nombre: (o?.nombre || '').trim(),
      importe: importe(o?.importe),
      notas: (o?.notas || '').trim(),
    }))
    .filter((o) => o.nombre || o.importe != null)
}

// Campos "de ficha" de un paso, comunes a crear y editar.
function camposItem({ nombre, notas, enlaces, fechaClave, dependencias, fase, costePrevisto, costeReal, opciones, opcionElegida, responsable, cuando, puntos }) {
  const ops = limpiarOpciones(opciones)
  return {
    nombre: nombre.trim(),
    notas: (notas || '').trim(),
    enlaces: limpiarEnlaces(enlaces),
    fechaClave: fechaClaveATimestamp(fechaClave),
    dependencias: Array.isArray(dependencias) ? dependencias : [],
    fase: fase || null,
    costePrevisto: importe(costePrevisto),
    costeReal: importe(costeReal),
    opciones: ops,
    opcionElegida: ops.some((o) => o.id === opcionElegida) ? opcionElegida : null,
    responsable: responsable || null,
    cuando: fechaClaveATimestamp(cuando),
    puntos: Math.max(0, Math.round(Number(puntos) || 0)),
  }
}

export async function crearItemProyecto(hogarId, proyectoId, datos, uid) {
  const ref = await addDoc(itemsProyectoCol(hogarId, proyectoId), {
    ...camposItem(datos),
    estado: 'pendiente',
    hecho: false,
    hechoPor: null,
    hechoEn: null,
    // Al final de la lista (el orden manual se reescribe al mover).
    orden: Date.now(),
    creadoPor: uid,
    creadoEn: serverTimestamp(),
  })
  await tocarProyecto(hogarId, proyectoId)
  return ref
}

export async function actualizarItemProyecto(hogarId, proyectoId, itemId, datos) {
  await updateDoc(doc(db, 'hogares', hogarId, 'proyectos', proyectoId, 'items', itemId), {
    ...camposItem(datos),
    enlace: deleteField(), // migra el campo antiguo de enlace único
    actualizadoEn: serverTimestamp(),
  })
  await tocarProyecto(hogarId, proyectoId)
}

export async function eliminarItemProyecto(hogarId, proyectoId, itemId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'proyectos', proyectoId, 'items', itemId))
}

// Cambia el estado de un paso ('pendiente' | 'curso' | 'hecho'), manteniendo
// `hecho` sincronizado (lo lee el Calendario). Si el paso da puntos, se suman
// la PRIMERA vez que se completa (desmarcar y volver a marcar no suma más).
export async function cambiarEstadoItemProyecto(hogarId, proyecto, item, estado, uid) {
  const hecho = estado === 'hecho'
  const ref = doc(db, 'hogares', hogarId, 'proyectos', proyecto.id, 'items', item.id)
  const datos = {
    estado,
    hecho,
    hechoPor: hecho ? uid : null,
    hechoEn: hecho ? serverTimestamp() : null,
  }
  const puntos = Math.max(0, Number(item.puntos) || 0)
  const darPuntos = hecho && puntos > 0 && !item.puntosDados
  if (darPuntos) datos.puntosDados = true
  await updateDoc(ref, datos)
  if (darPuntos) {
    await updateDoc(refUsuario(uid), { puntos: increment(puntos) })
    await registrarMovimiento(hogarId, {
      tipo: 'proyecto',
      uid,
      concepto: `${item.nombre} · ${proyecto.nombre}`,
      icono: proyecto.icono || '📦',
      puntos,
    })
  }
  await tocarProyecto(hogarId, proyecto.id)
}

// Compatibilidad: marcar/desmarcar como antes.
export async function alternarItemProyecto(hogarId, proyectoId, itemId, hecho, uid) {
  await updateDoc(doc(db, 'hogares', hogarId, 'proyectos', proyectoId, 'items', itemId), {
    estado: hecho ? 'hecho' : 'pendiente',
    hecho,
    hechoPor: hecho ? uid : null,
    hechoEn: hecho ? serverTimestamp() : null,
  })
}

// Reescribe el orden manual (y la fase) de los pasos: `orden` = [{ id, fase }]
// ya en el orden final.
export async function reordenarItemsProyecto(hogarId, proyectoId, orden) {
  const batch = writeBatch(db)
  orden.forEach(({ id, fase }, i) => {
    batch.update(doc(db, 'hogares', hogarId, 'proyectos', proyectoId, 'items', id), { orden: i * 10, fase: fase || null })
  })
  await batch.commit()
  await tocarProyecto(hogarId, proyectoId)
}

export function escucharItemsProyecto(hogarId, proyectoId, cb) {
  const q = query(itemsProyectoCol(hogarId, proyectoId), orderBy('creadoEn', 'asc'))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// ──────────────────────────────── Calendario ─────────────────────────────
// Eventos sueltos del calendario (ej. "cena con amigos", "cita médico").
// Las fechas clave de proyectos y los días de gym se muestran también en el
// calendario, pero NO se guardan aquí: se leen de sus propias colecciones.

function eventosCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'eventos')
}

// Convierte 'YYYY-MM-DD' + 'HH:MM' (opcional) a Timestamp local, o null.
function fechaHoraATimestamp(fechaStr, horaStr) {
  if (!fechaStr) return null
  const [y, m, d] = String(fechaStr).split('-').map(Number)
  if (!y || !m || !d) return null
  let hh = 0, mm = 0
  if (horaStr) {
    const [h, mi] = String(horaStr).split(':').map(Number)
    hh = h || 0; mm = mi || 0
  }
  return Timestamp.fromMillis(new Date(y, m - 1, d, hh, mm).getTime())
}

// Fecha fin de un evento de varios días: solo cuenta si es un día posterior al
// de inicio. Se guarda a las 00:00 (el rango es a nivel de día, sin hora).
function fechaFinATimestamp(fechaStr, fechaFinStr) {
  if (!fechaFinStr || fechaFinStr <= fechaStr) return null
  return fechaHoraATimestamp(fechaFinStr, '')
}

export async function crearEvento(hogarId, { titulo, notas, fecha, fechaFin, hora, anual, quien }, uid) {
  return addDoc(eventosCol(hogarId), {
    titulo: titulo.trim(),
    notas: (notas || '').trim(),
    fecha: fechaHoraATimestamp(fecha, hora),
    // Un aniversario es siempre de un solo día (se repite cada año).
    fechaFin: anual ? null : fechaFinATimestamp(fecha, fechaFin),
    tieneHora: !!hora,
    anual: !!anual, // aniversario: se repite cada año en el mismo día/mes
    quien: quien || 'pareja', // uid de un miembro o 'pareja' (compartido)
    creadoPor: uid,
    creadoEn: serverTimestamp(),
  })
}

export async function actualizarEvento(hogarId, eventoId, { titulo, notas, fecha, fechaFin, hora, anual, quien }) {
  await updateDoc(doc(db, 'hogares', hogarId, 'eventos', eventoId), {
    titulo: titulo.trim(),
    notas: (notas || '').trim(),
    fecha: fechaHoraATimestamp(fecha, hora),
    fechaFin: anual ? null : fechaFinATimestamp(fecha, fechaFin),
    tieneHora: !!hora,
    anual: !!anual,
    quien: quien || 'pareja',
  })
}

export async function eliminarEvento(hogarId, eventoId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'eventos', eventoId))
}

// Escucha los eventos en un rango [desde, hasta]. Acepta Date o Timestamp.
// Para el mes visible del calendario.
export function escucharEventosRango(hogarId, desde, hasta, cb) {
  const d = desde instanceof Date ? Timestamp.fromDate(desde) : desde
  const h = hasta instanceof Date ? Timestamp.fromDate(hasta) : hasta
  const q = query(
    eventosCol(hogarId),
    where('fecha', '>=', d),
    where('fecha', '<=', h),
    orderBy('fecha', 'asc')
  )
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// Escucha TODOS los eventos anuales (aniversarios). Se proyectan sobre el mes
// visible por su día/mes, sin importar el año en que se crearon.
export function escucharEventosAnuales(hogarId, cb) {
  const q = query(eventosCol(hogarId), where('anual', '==', true))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// ─────────────────────────────────── Gym ─────────────────────────────────

export function claveFecha(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// ────────────────────────────── Recordatorios ────────────────────────────
// Recordatorios tipo "alarma": a una hora fija (local) salta una notificación;
// si la persona no confirma, un Cron del Cloudflare Worker re-notifica cada
// `intervaloMin` minutos hasta `maxAvisos` avisos. En el ÚLTIMO aviso, si
// `avisarPareja`, también se avisa a la otra persona del hogar.
//
// El estado del día vive en el propio documento (lo actualiza el Worker):
//   estadoFecha      "YYYY-MM-DD" al que se refieren los contadores de hoy
//   avisosEnviados   nº de avisos ya enviados hoy
//   ultimoAvisoEn    Timestamp del último aviso (para respetar el intervalo)
//   escaladoEnviado  ya se avisó a la pareja hoy
//   confirmadoFecha  "YYYY-MM-DD" del último día confirmado → corta los avisos
//
// La app solo ESCRIBE la confirmación; el resto lo gestiona el Worker.

function recordatoriosCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'recordatorios')
}

export async function crearRecordatorio(hogarId, { nombre, mensaje, hora, intervaloMin, maxAvisos, avisarPareja, uid: destinatario }, uid) {
  return addDoc(recordatoriosCol(hogarId), {
    nombre: nombre.trim(),
    mensaje: (mensaje || '').trim(),
    hora: hora || '09:00',                    // "HH:MM" hora local (Europe/Madrid)
    intervaloMin: Number(intervaloMin) || 15,
    maxAvisos: Number(maxAvisos) || 4,
    avisarPareja: avisarPareja !== false,
    uid: destinatario || uid,                 // quién recibe los avisos y confirma
    activa: true,
    // runtime (lo gestiona el Worker; la confirmación la escribe la app):
    estadoFecha: null,
    avisosEnviados: 0,
    ultimoAvisoEn: null,
    escaladoEnviado: false,
    confirmadoFecha: null,
    creadoPor: uid,
    creadoEn: serverTimestamp(),
  })
}

export async function actualizarRecordatorio(hogarId, id, { nombre, mensaje, hora, intervaloMin, maxAvisos, avisarPareja, uid: destinatario }) {
  const cambios = {
    nombre: nombre.trim(),
    mensaje: (mensaje || '').trim(),
    hora: hora || '09:00',
    intervaloMin: Number(intervaloMin) || 15,
    maxAvisos: Number(maxAvisos) || 4,
    avisarPareja: avisarPareja !== false,
  }
  if (destinatario) cambios.uid = destinatario
  await updateDoc(doc(db, 'hogares', hogarId, 'recordatorios', id), cambios)
}

export async function eliminarRecordatorio(hogarId, id) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'recordatorios', id))
}

export async function alternarRecordatorioActivo(hogarId, id, activa) {
  await updateDoc(doc(db, 'hogares', hogarId, 'recordatorios', id), { activa: !!activa })
}

// La persona marca que ya lo ha hecho hoy → corta las re-notificaciones del día.
export async function confirmarRecordatorio(hogarId, id, fechaClave) {
  await updateDoc(doc(db, 'hogares', hogarId, 'recordatorios', id), {
    confirmadoFecha: fechaClave,
    confirmadoEn: serverTimestamp(),
  })
}

// Deshace la confirmación de hoy (si se marcó por error).
export async function desconfirmarRecordatorio(hogarId, id) {
  await updateDoc(doc(db, 'hogares', hogarId, 'recordatorios', id), {
    confirmadoFecha: null,
  })
}

export function escucharRecordatorios(hogarId, cb) {
  // Ordenados por hora (campo simple, sin índice compuesto).
  const q = query(recordatoriosCol(hogarId), orderBy('hora', 'asc'))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// ──────────────────────────────── Dietas ─────────────────────────────────
// Tres colecciones que se apoyan una en otra:
//
//   alimentos  catálogo nutricional del hogar. Es la pieza central: la semilla
//              de básicos y todo lo que se elige en Open Food Facts acaba aquí,
//              así que buscar un alimento ya usado NO vuelve a llamar a la API.
//   recetas    nombre + raciones + ingredientes (→ alimentos) + pasos. Guardan
//              `porRacion` ya calculado para no tener que leer el catálogo
//              entero solo para pintar las kcal de un día.
//   menus      un documento por DÍA (id 'YYYY-MM-DD', como el gym), con las
//              entradas de cada comida. Cada entrada lleva `para`: 'hogar' o
//              un array de uids si solo la come parte de la casa.

function alimentosCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'alimentos')
}
function recetasCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'recetas')
}
function menusCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'menus')
}

// ── Alimentos ──

export function escucharAlimentos(hogarId, cb) {
  const q = query(alimentosCol(hogarId), orderBy('nombre', 'asc'))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

export async function crearAlimento(hogarId, alimento, uid) {
  const ref = await addDoc(alimentosCol(hogarId), {
    nombre: (alimento.nombre || '').trim(),
    marca: (alimento.marca || '').trim(),
    categoria: alimento.categoria || 'Otros',
    unidad: alimento.unidad || 'g',
    pesoUnidad: alimento.pesoUnidad ?? null,
    por100: {
      kcal: Number(alimento.por100?.kcal) || 0,
      prot: Number(alimento.por100?.prot) || 0,
      grasa: Number(alimento.por100?.grasa) || 0,
      hidratos: Number(alimento.por100?.hidratos) || 0,
    },
    origen: alimento.origen || 'manual',
    offId: alimento.offId || null,
    creadoPor: uid,
    creadoEn: serverTimestamp(),
  })
  return ref.id
}

export async function actualizarAlimento(hogarId, alimentoId, alimento) {
  await updateDoc(doc(db, 'hogares', hogarId, 'alimentos', alimentoId), {
    nombre: (alimento.nombre || '').trim(),
    marca: (alimento.marca || '').trim(),
    categoria: alimento.categoria || 'Otros',
    unidad: alimento.unidad || 'g',
    pesoUnidad: alimento.pesoUnidad ?? null,
    por100: {
      kcal: Number(alimento.por100?.kcal) || 0,
      prot: Number(alimento.por100?.prot) || 0,
      grasa: Number(alimento.por100?.grasa) || 0,
      hidratos: Number(alimento.por100?.hidratos) || 0,
    },
  })
}

export async function eliminarAlimento(hogarId, alimentoId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'alimentos', alimentoId))
}

// Importa la tabla de alimentos básicos la primera vez que se abre Dietas.
// La marca de "ya sembrado" se pone en el doc del hogar DENTRO de una
// transacción, así dos personas abriendo la pestaña a la vez no duplican el
// catálogo. `semilla` viene de data/alimentos-semilla.js (el servicio no
// importa datos de UI).
export async function sembrarAlimentos(hogarId, semilla, version, uid) {
  const hogarRef = doc(db, 'hogares', hogarId)
  const hazlo = await runTransaction(db, async (tx) => {
    const snap = await tx.get(hogarRef)
    if (!snap.exists()) return false
    if ((snap.data().semillaDietas || 0) >= version) return false
    tx.update(hogarRef, { semillaDietas: version })
    return true
  })
  if (!hazlo) return 0

  // Firestore admite 500 operaciones por lote.
  for (let i = 0; i < semilla.length; i += 400) {
    const batch = writeBatch(db)
    semilla.slice(i, i + 400).forEach((a) => {
      batch.set(doc(alimentosCol(hogarId)), {
        ...a,
        creadoPor: uid,
        creadoEn: serverTimestamp(),
      })
    })
    await batch.commit()
  }
  return semilla.length
}

// ── Recetas ──

// Siembra el recetario inicial. Mismo patrón que `sembrarAlimentos`: la marca
// va en el doc del hogar dentro de una transacción para que dos personas
// abriendo Dietas a la vez no dupliquen las recetas.
//
// Se siembra DESPUÉS del catálogo y con las recetas ya resueltas (los
// ingredientes apuntan a ids que Firestore genera al sembrar los alimentos, así
// que no se pueden conocer de antemano; los resuelve data/recetas-semilla.js).
export async function sembrarRecetas(hogarId, recetas, version, uid) {
  if (!recetas?.length) return 0
  const hogarRef = doc(db, 'hogares', hogarId)
  const hazlo = await runTransaction(db, async (tx) => {
    const snap = await tx.get(hogarRef)
    if (!snap.exists()) return false
    if ((snap.data().semillaRecetas || 0) >= version) return false
    tx.update(hogarRef, { semillaRecetas: version })
    return true
  })
  if (!hazlo) return 0

  const batch = writeBatch(db)
  recetas.forEach((r) => {
    batch.set(doc(recetasCol(hogarId)), {
      nombre: (r.nombre || '').trim(),
      emoji: r.emoji || '🍽️',
      bloques: limpiarBloques(r.bloques),
      raciones: Math.max(1, Number(r.raciones) || 1),
      tiempoMin: Number(r.tiempoMin) || 0,
      ingredientes: limpiarIngredientes(r.ingredientes),
      pasos: (r.pasos || []).map((p) => String(p).trim()).filter(Boolean),
      notas: (r.notas || '').trim(),
      porRacion: r.porRacion || { kcal: 0, prot: 0, grasa: 0, hidratos: 0 },
      creadaPor: uid,
      creadaEn: serverTimestamp(),
    })
  })
  await batch.commit()
  return recetas.length
}

// `porRacion` llega ya calculado (data/nutricion.js) para poder pintar las
// kcal de un día sin leer el catálogo de alimentos entero.
export async function crearReceta(hogarId, receta, uid) {
  const ref = await addDoc(recetasCol(hogarId), {
    nombre: (receta.nombre || '').trim(),
    emoji: receta.emoji || '🍽️',
    bloques: limpiarBloques(receta.bloques),
    raciones: Math.max(1, Number(receta.raciones) || 1),
    tiempoMin: Number(receta.tiempoMin) || 0,
    ingredientes: limpiarIngredientes(receta.ingredientes),
    pasos: (receta.pasos || []).map((p) => String(p).trim()).filter(Boolean),
    notas: (receta.notas || '').trim(),
    porRacion: receta.porRacion || { kcal: 0, prot: 0, grasa: 0, hidratos: 0 },
    creadaPor: uid,
    creadaEn: serverTimestamp(),
  })
  return ref.id
}

export async function actualizarReceta(hogarId, recetaId, receta) {
  await updateDoc(doc(db, 'hogares', hogarId, 'recetas', recetaId), {
    nombre: (receta.nombre || '').trim(),
    emoji: receta.emoji || '🍽️',
    bloques: limpiarBloques(receta.bloques),
    raciones: Math.max(1, Number(receta.raciones) || 1),
    tiempoMin: Number(receta.tiempoMin) || 0,
    ingredientes: limpiarIngredientes(receta.ingredientes),
    pasos: (receta.pasos || []).map((p) => String(p).trim()).filter(Boolean),
    notas: (receta.notas || '').trim(),
    porRacion: receta.porRacion || { kcal: 0, prot: 0, grasa: 0, hidratos: 0 },
  })
}

// Comidas del día para las que se propone la receta. Lista vacía = vale para
// cualquiera: el filtro del menú nunca esconde una receta sin clasificar.
const BLOQUES_VALIDOS = ['desayuno', 'comida', 'merienda', 'cena', 'otros']

function limpiarBloques(bloques) {
  if (!Array.isArray(bloques)) return []
  return BLOQUES_VALIDOS.filter((b) => bloques.includes(b))
}

// Deja los ingredientes en forma { alimentoId, nombre, cantidad, unidad },
// descartando los que no apunten a un alimento. El `nombre` va duplicado a
// propósito: si alguien borra el alimento del catálogo, la receta sigue siendo
// legible (solo pierde el cálculo de macros).
function limpiarIngredientes(ingredientes) {
  if (!Array.isArray(ingredientes)) return []
  return ingredientes
    .filter((i) => i?.alimentoId)
    .map((i) => ({
      alimentoId: i.alimentoId,
      nombre: (i.nombre || '').trim(),
      cantidad: Number(i.cantidad) || 0,
      unidad: i.unidad || 'g',
    }))
}

export async function eliminarReceta(hogarId, recetaId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'recetas', recetaId))
}

export function escucharRecetas(hogarId, cb) {
  const q = query(recetasCol(hogarId), orderBy('nombre', 'asc'))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
  })
}

// ── Menú semanal ──

// Escucha los días de un rango (claves 'YYYY-MM-DD'). Devuelve un mapa
// { '2026-08-03': { desayuno: [...], comida: [...] }, … }.
export function escucharMenuRango(hogarId, desdeClave, hastaClave, cb) {
  const q = query(
    menusCol(hogarId),
    where('fecha', '>=', desdeClave),
    where('fecha', '<=', hastaClave),
    orderBy('fecha', 'asc')
  )
  return onSnapshot(q, (snap) => {
    const mapa = {}
    snap.docs.forEach((d) => {
      mapa[d.id] = { id: d.id, ...d.data() }
    })
    cb(mapa)
  })
}

// Añade una entrada a una comida de un día. `arrayUnion` evita pisar lo que
// haya añadido otra persona a la vez.
export async function anadirEntradaMenu(hogarId, claveDia, comida, entrada) {
  await setDoc(
    doc(db, 'hogares', hogarId, 'menus', claveDia),
    { fecha: claveDia, [comida]: arrayUnion(entrada) },
    { merge: true }
  )
}

// Quita una entrada. Se le pasa el objeto TAL CUAL vino del snapshot para que
// `arrayRemove` lo case exactamente. De paso se lleva su confirmación, que si
// no se quedaría de basura en el mapa para siempre.
export async function eliminarEntradaMenu(hogarId, claveDia, comida, entrada) {
  await updateDoc(doc(db, 'hogares', hogarId, 'menus', claveDia), {
    [comida]: arrayRemove(entrada),
    ...(entrada?.id ? { [`confirmado.${entrada.id}`]: deleteField() } : {}),
  })
}

// Cambia una entrada ya puesta (raciones, cantidad, para quién es…).
//
// Va en transacción reescribiendo el array entero en vez de arrayRemove +
// arrayUnion, por dos motivos: Firestore no admite las dos transformaciones
// sobre el mismo campo en un solo update, y arrayUnion la mandaría al final,
// cambiando el orden de la comida. Se **conserva el id** para que la marca de
// "esto me lo he comido" siga apuntando a la misma entrada.
export async function editarEntradaMenu(hogarId, claveDia, comida, entradaId, nueva) {
  const ref = doc(db, 'hogares', hogarId, 'menus', claveDia)
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists()) return
    const lista = snap.data()[comida] || []
    const i = lista.findIndex((e) => e.id === entradaId)
    if (i === -1) return // la borraron mientras se editaba
    const copia = [...lista]
    copia[i] = { ...nueva, id: entradaId }
    tx.update(ref, { [comida]: copia })
  })
}

// ── Confirmar lo que se ha comido de verdad ──
// Las confirmaciones NO van dentro de las entradas: viven en un mapa aparte del
// mismo documento, `confirmado: { idEntrada: [uid, …] }`. Así marcar un plato
// es una única operación atómica sobre su clave, en vez de reescribir el array
// entero — que chocaría con el `arrayRemove` del borrado y haría que dos
// personas confirmando a la vez se pisaran.
export async function confirmarEntradaMenu(hogarId, claveDia, entradaId, uid, comida) {
  if (!entradaId) return
  await updateDoc(doc(db, 'hogares', hogarId, 'menus', claveDia), {
    [`confirmado.${entradaId}`]: comida ? arrayUnion(uid) : arrayRemove(uid),
  })
}

// Marca (o desmarca) de golpe todas las entradas de una comida. Un solo write.
export async function confirmarComidaMenu(hogarId, claveDia, entradas, uid, comida) {
  const cambios = {}
  for (const e of entradas || []) {
    if (e?.id) cambios[`confirmado.${e.id}`] = comida ? arrayUnion(uid) : arrayRemove(uid)
  }
  if (Object.keys(cambios).length === 0) return
  await updateDoc(doc(db, 'hogares', hogarId, 'menus', claveDia), cambios)
}

// Vacía un día entero del menú.
export async function vaciarDiaMenu(hogarId, claveDia) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'menus', claveDia))
}

// Copia el menú de un día a otro (para repetir la semana pasada sin rehacerla).
export async function copiarDiaMenu(hogarId, origenClave, destinoClave, comidas) {
  const snap = await getDoc(doc(db, 'hogares', hogarId, 'menus', origenClave))
  if (!snap.exists()) return false
  const datos = snap.data()
  const copia = { fecha: destinoClave }
  comidas.forEach((c) => {
    copia[c] = datos[c] || []
  })
  await setDoc(doc(db, 'hogares', hogarId, 'menus', destinoClave), copia, { merge: true })
  return true
}

// ─────────────────────────────────── Gym ─────────────────────────────────

export async function alternarGym(hogarId, fechaClave, uid, asistio) {
  const ref = doc(db, 'hogares', hogarId, 'gym', fechaClave)
  if (asistio) {
    await setDoc(ref, { asistentes: arrayUnion(uid), fecha: fechaClave }, { merge: true })
  } else {
    await setDoc(ref, { asistentes: arrayRemove(uid) }, { merge: true })
  }
}

// Escucha un rango de días (por clave string YYYY-MM-DD), válido para mes y para histórico.
export function escucharGymRango(hogarId, desdeClave, hastaClave, cb) {
  const col = collection(db, 'hogares', hogarId, 'gym')
  // El id del documento es la fecha; filtramos por el campo "fecha" para ordenar/consultar.
  const q = query(
    col,
    where('fecha', '>=', desdeClave),
    where('fecha', '<=', hastaClave),
    orderBy('fecha', 'asc')
  )
  return onSnapshot(q, (snap) => {
    const mapa = {}
    snap.docs.forEach((d) => {
      mapa[d.id] = d.data().asistentes || []
    })
    cb(mapa)
  })
}

// ──────────────────────────── Misiones (héroe RPG) ───────────────────────
// Misiones PERSONALES en `hogares/{id}/misiones` (campo `uid` = dueño) y el
// héroe de cada uno en `usuarios/{uid}.heroe`. Toda la mecánica (XP, daño,
// botín, jefe…) es pura y vive en src/data/heroe.js; aquí solo se lee y se
// escribe en transacción para que dos dispositivos no se pisen.
// Las consultas usan solo igualdades (uid + estado / uid + cerradaDia):
// Firestore las resuelve sin índices compuestos.

function misionesCol(hogarId) {
  return collection(db, 'hogares', hogarId, 'misiones')
}

export function escucharMisiones(hogarId, uid, cb) {
  const q = query(misionesCol(hogarId), where('uid', '==', uid), where('estado', '==', 'pendiente'))
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
}

// Las que se cerraron (hechas, falladas o abandonadas) un día concreto.
export function escucharMisionesCerradas(hogarId, uid, dia, cb) {
  const q = query(misionesCol(hogarId), where('uid', '==', uid), where('cerradaDia', '==', dia))
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }))))
}

export async function crearMision(hogarId, uid, { titulo, notas, dificultad, atributo, repetir, frecuencia, fechaLimite }) {
  const ahora = new Date()
  await addDoc(misionesCol(hogarId), {
    uid,
    titulo: titulo.trim(),
    notas: (notas || '').trim(),
    dificultad,
    atributo,
    repetir: repetir || null,
    frecuencia: repetir ? normalizarFrecuencia(frecuencia) : null,
    fechaLimite: repetir ? null : fechaLimite || null,
    estado: 'pendiente',
    creada: serverTimestamp(),
    creadaMs: ahora.getTime(),
    creadaDia: claveDia(ahora),
    ultimaHecha: null,
    revisadaHasta: null,
    rachaHabito: 0,
  })
}

export async function actualizarMision(hogarId, misionId, { titulo, notas, dificultad, atributo, repetir, frecuencia, fechaLimite }) {
  await updateDoc(doc(db, 'hogares', hogarId, 'misiones', misionId), {
    // Cambiar la frecuencia no castiga hacia atrás: se cuenta desde hoy.
    ...(repetir ? { revisadaHasta: sumarDias(claveDia(), -1) } : {}),
    titulo: titulo.trim(),
    notas: (notas || '').trim(),
    dificultad,
    atributo,
    repetir: repetir || null,
    frecuencia: repetir ? normalizarFrecuencia(frecuencia) : null,
    fechaLimite: repetir ? null : fechaLimite || null,
  })
}

// Borrar sin castigo (solo se ofrece justo después de crearla, para erratas).
export async function eliminarMision(hogarId, misionId) {
  await deleteDoc(doc(db, 'hogares', hogarId, 'misiones', misionId))
}

export async function completarMision(hogarId, uid, misionId) {
  const refM = doc(db, 'hogares', hogarId, 'misiones', misionId)
  return runTransaction(db, async (tx) => {
    const [sU, sM] = await Promise.all([tx.get(refUsuario(uid)), tx.get(refM)])
    if (!sM.exists()) return { eventos: [] }
    const m = sM.data()
    const ahora = new Date()
    const hoy = claveDia(ahora)
    if (m.estado !== 'pendiente' || (m.repetir === 'diaria' && !puedeHacerHoy(m, hoy))) return { eventos: [] }
    const r = aplicarCompletado(sU.data()?.heroe, {
      dificultad: m.dificultad, atributo: m.atributo, ahora, uid,
    })
    tx.update(refUsuario(uid), { heroe: r.heroe })
    if (m.repetir === 'diaria') {
      // revisadaHasta no se toca: en los de "N por semana" la semana se
      // evalúa al acabar (y diasHabitoPerdidos ya mira ultimaHecha).
      tx.update(refM, marcarHabito(m, hoy))
    } else {
      tx.update(refM, { estado: 'hecha', cerradaDia: hoy, cerradaMs: ahora.getTime(), xpGanada: r.xp, critico: !!r.critico })
    }
    return { eventos: r.eventos }
  })
}

// Abandonar = cancelar con castigo (la mitad del daño de fallarla).
export async function abandonarMision(hogarId, uid, misionId) {
  const refM = doc(db, 'hogares', hogarId, 'misiones', misionId)
  return runTransaction(db, async (tx) => {
    const [sU, sM] = await Promise.all([tx.get(refUsuario(uid)), tx.get(refM)])
    if (!sM.exists() || sM.data().estado !== 'pendiente') return { eventos: [] }
    const m = sM.data()
    const hoy = claveDia()
    const r = aplicarDano(sU.data()?.heroe, { n: danoAbandono(m.dificultad), motivo: 'abandono', titulo: m.titulo, hoy, uid })
    tx.update(refUsuario(uid), { heroe: r.heroe })
    tx.update(refM, { estado: 'abandonada', cerradaDia: hoy, cerradaMs: Date.now() })
    return { eventos: r.eventos }
  })
}

// Pasa revista al abrir la app: misiones vencidas, hábitos que se quedaron
// sin hacer, cambio de día/semana (retos, racha, jefe). Idempotente: se puede
// llamar las veces que haga falta; cada castigo se aplica una sola vez porque
// la transacción vuelve a comprobar el estado de cada misión.
export async function revisarHeroe(hogarId, uid) {
  const hoy = claveDia()
  const snap = await getDocs(query(misionesCol(hogarId), where('uid', '==', uid), where('estado', '==', 'pendiente')))
  const candidatas = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((m) => estaVencida(m, hoy) || (m.repetir === 'diaria' && diasHabitoPerdidos(m, hoy) > 0))
  return runTransaction(db, async (tx) => {
    const sU = await tx.get(refUsuario(uid))
    const refs = candidatas.map((m) => doc(db, 'hogares', hogarId, 'misiones', m.id))
    const snaps = await Promise.all(refs.map((r) => tx.get(r)))
    const antes = sU.data()?.heroe
    let { heroe, eventos } = alDia(antes, { hoy, uid })
    snaps.forEach((s, i) => {
      if (!s.exists()) return
      const m = s.data()
      const dif = DIFICULTADES[m.dificultad] || DIFICULTADES.facil
      if (estaVencida(m, hoy)) {
        const r = aplicarDano(heroe, { n: dif.dano, motivo: 'vencida', titulo: m.titulo })
        heroe = r.heroe; eventos = eventos.concat(r.eventos)
        tx.update(refs[i], { estado: 'fallada', cerradaDia: hoy, cerradaMs: Date.now() })
      } else if (m.repetir === 'diaria' && m.estado === 'pendiente') {
        const dias = diasHabitoPerdidos(m, hoy)
        if (dias > 0) {
          const r = aplicarDano(heroe, { n: dif.dano * dias, motivo: 'habito', titulo: m.titulo })
          heroe = r.heroe; eventos = eventos.concat(r.eventos)
          tx.update(refs[i], { revisadaHasta: sumarDias(hoy, -1), rachaHabito: 0 })
        }
      }
    })
    // Ya revisado hoy y nada vencido: no escribimos.
    if (eventos.length === 0 && antes && JSON.stringify(normalizarHeroe(antes)) === JSON.stringify(heroe)) return { eventos }
    tx.update(refUsuario(uid), { heroe })
    return { eventos }
  })
}

// Tarea de casa completada → también da XP al héroe (atributo Hogar).
export async function heroePorTareaCasa(uid, puntos) {
  return runTransaction(db, async (tx) => {
    const sU = await tx.get(refUsuario(uid))
    const r = aplicarCompletado(sU.data()?.heroe, {
      dificultad: dificultadPorPuntos(puntos), atributo: 'hogar', fuente: 'casa',
      xpBase: Math.max(1, Number(puntos) || 0), uid,
    })
    tx.update(refUsuario(uid), { heroe: r.heroe })
    return { eventos: r.eventos }
  })
}

export async function comprarEnTienda(uid, articulo) {
  return runTransaction(db, async (tx) => {
    const sU = await tx.get(refUsuario(uid))
    const r = comprarHeroe(sU.data()?.heroe, articulo)
    if (r.error) return { eventos: [], error: r.error }
    tx.update(refUsuario(uid), { heroe: r.heroe })
    return { eventos: r.eventos }
  })
}

export async function equiparObjeto(uid, objetoId) {
  return runTransaction(db, async (tx) => {
    const sU = await tx.get(refUsuario(uid))
    tx.update(refUsuario(uid), { heroe: equipar(sU.data()?.heroe, objetoId) })
  })
}

// ─────────────────────── Carrera (plan de media maratón) ──────────────────
// Datos PERSONALES (campo `uid`), como Misiones, bajo el hogar para no tocar
// las reglas de Firestore:
//   carreraPlanes/{uid}_{planId}           meta del plan + `sessions` (estático,
//                                          lo sube scripts/seed-running.cjs)
//   carreraSesiones/{uid}_{planId}_{fecha} estado de cada día: done, runId,
//                                          skipped, movedTo, notes, puntosDados
//   carreraRuns/{uid}_{runId}              una salida (esquema de runs.json)
// Consultas solo por igualdad de `uid` → sin índices compuestos.

function carreraCol(hogarId, nombre) {
  return collection(db, 'hogares', hogarId, nombre)
}

export function escucharPlanesCarrera(hogarId, uid, cb) {
  const q = query(carreraCol(hogarId, 'carreraPlanes'), where('uid', '==', uid))
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ docId: d.id, ...d.data() }))))
}

// Mapa fecha original de la sesión → estado.
export function escucharSesionesCarrera(hogarId, uid, planId, cb) {
  const q = query(carreraCol(hogarId, 'carreraSesiones'), where('uid', '==', uid), where('planId', '==', planId))
  return onSnapshot(q, (snap) => {
    const mapa = {}
    snap.docs.forEach((d) => (mapa[d.data().fecha] = d.data()))
    cb(mapa)
  })
}

export function escucharRunsCarrera(hogarId, uid, cb) {
  const q = query(carreraCol(hogarId, 'carreraRuns'), where('uid', '==', uid))
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => d.data()).sort((a, b) => (a.id < b.id ? 1 : -1)))
  })
}

// Cambia el estado de una sesión del plan. `cambios` ⊂ { done, skipped,
// movedTo, notes }. Al marcarla hecha por PRIMERA vez suma los puntos del
// hogar (flag puntosDados, como los pasos de Proyectos). Un día de gym hecho
// también se apunta en el contador de Gym.
export async function cambiarSesionCarrera(hogarId, uid, plan, sesion, cambios, puntos = 0) {
  const ref = doc(db, 'hogares', hogarId, 'carreraSesiones', `${uid}_${plan.id}_${sesion.date}`)
  const darPuntos = await runTransaction(db, async (tx) => {
    const s = await tx.get(ref)
    const previo = s.exists() ? s.data() : {}
    const datos = { uid, planId: plan.id, fecha: sesion.date, ...cambios, actualizada: serverTimestamp() }
    if (cambios.done) datos.skipped = false
    if (cambios.skipped) datos.done = false
    const dar = !!cambios.done && puntos > 0 && !previo.puntosDados
    if (dar) {
      datos.puntosDados = true
      tx.update(refUsuario(uid), { puntos: increment(puntos) })
      tx.set(doc(movimientosCol(hogarId)), {
        tipo: 'carrera',
        uid,
        concepto: sesion.title,
        icono: '🏃',
        puntos,
        fecha: serverTimestamp(),
      })
    }
    tx.set(ref, datos, { merge: true })
    return dar
  })
  if (sesion.type === 'gym' && cambios.done != null) {
    // `sesion.dia` = día efectivo (si se movió), lo añade la página.
    await alternarGym(hogarId, sesion.dia || sesion.date, uid, !!cambios.done)
  }
  return darPuntos
}
