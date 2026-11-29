import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../context/AppContext'
import { useIdioma } from '../context/IdiomaContext'
import {
  escucharMisiones,
  escucharMisionesCerradas,
  crearMision,
  actualizarMision,
  eliminarMision,
  completarMision,
  abandonarMision,
  revisarHeroe,
  comprarEnTienda,
  equiparObjeto,
} from '../firebase/firebaseService'
import {
  DIFICULTADES,
  ORDEN_DIFICULTAD,
  ATRIBUTOS,
  ORDEN_ATRIBUTOS,
  OBJETOS,
  RAREZAS,
  SLOTS,
  TIENDA,
  JEFES,
  RETO_POR_ID,
  PREMIO_RETO,
  GOLPE_JEFE,
  PROB_CRITICO,
  COMBO_MS,
  claveDia,
  sumarDias,
  diasEntre,
  deClave,
  lunesDe,
  resumenHeroe,
  danoAbandono,
  nivelAtributo,
  frecuenciaDe,
  tocaHoy,
  puedeHacerHoy,
  cuotaSemana,
  habitoEnRiesgo,
} from '../data/heroe'
import { emitirHeroe, sonidoActivo, setSonidoActivo } from '../servicios/efectosHeroe'
import { Modal, Vacio, IconoMas, SkeletonTarjetas, Desplegable } from '../components/ui'
import RetratoHeroe from '../components/heroe/RetratoHeroe'
import { MESES_CORTO, DIAS_SEMANA } from '../data/i18n'

const JEFE_POR_ID = Object.fromEntries(JEFES.map((j) => [j.id, j]))
const MINUTOS_BORRAR_GRATIS = 10

// Día de hoy que se refresca al volver a la app o al pasar la medianoche.
function useHoy() {
  const [hoy, setHoy] = useState(claveDia)
  useEffect(() => {
    const comprobar = () => setHoy(claveDia())
    const id = setInterval(comprobar, 60 * 1000)
    document.addEventListener('visibilitychange', comprobar)
    window.addEventListener('focus', comprobar)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', comprobar)
      window.removeEventListener('focus', comprobar)
    }
  }, [])
  return hoy
}

// Centro de un elemento en pantalla (de ahí sale el confeti).
function centroDe(el) {
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

export default function Misiones({ activo }) {
  const { hogarId, uid, usuario } = useApp()
  const { t } = useIdioma()
  const hoy = useHoy()
  const heroe = resumenHeroe(usuario?.heroe)
  const [visitado, setVisitado] = useState(false)
  const [misiones, setMisiones] = useState([])
  const [cerradas, setCerradas] = useState([])
  const [cargado, setCargado] = useState(false)
  const [saliendo, setSaliendo] = useState(null)
  const [modal, setModal] = useState(null) // null | { mision? } para crear/editar
  const [detalle, setDetalle] = useState(null)
  const [mochila, setMochila] = useState(false)
  const [ayuda, setAyuda] = useState(false)
  const [verHoy, setVerHoy] = useState(false)
  const revisando = useRef(false)

  useEffect(() => {
    if (activo) setVisitado(true)
  }, [activo])

  // Revista diaria: castigos por lo vencido, retos nuevos, jefe de la semana.
  // Excepción DELIBERADA a "no escribir al montar": el castigo tiene que
  // llegar al abrir la app aunque no entres en Misiones (si no, bastaría con
  // no mirar para librarse). Solo se monta si el módulo está activo, y la
  // función no escribe nada si ya está todo al día.
  useEffect(() => {
    if (!hogarId || !uid || revisando.current) return
    revisando.current = true
    revisarHeroe(hogarId, uid)
      .then((r) => emitirHeroe(r.eventos))
      .catch((e) => console.error('revisarHeroe', e))
      .finally(() => { revisando.current = false })
  }, [hogarId, uid, hoy])

  useEffect(() => {
    if (!hogarId || !uid || !visitado) return
    return escucharMisiones(hogarId, uid, (m) => {
      setMisiones(m)
      setCargado(true)
    })
  }, [hogarId, uid, visitado])

  useEffect(() => {
    if (!hogarId || !uid || !visitado) return
    return escucharMisionesCerradas(hogarId, uid, hoy, setCerradas)
  }, [hogarId, uid, visitado, hoy])

  const habitos = useMemo(
    () => misiones.filter((m) => m.repetir === 'diaria').sort((a, b) => !puedeHacerHoy(a, hoy) - !puedeHacerHoy(b, hoy) || (a.ultimaHecha === hoy) - (b.ultimaHecha === hoy) || (a.creadaMs || 0) - (b.creadaMs || 0)),
    [misiones, hoy]
  )
  const unaVez = useMemo(
    () =>
      misiones
        .filter((m) => m.repetir !== 'diaria')
        .sort(
          (a, b) =>
            (a.fechaLimite || '9999') .localeCompare(b.fechaLimite || '9999') ||
            ORDEN_DIFICULTAD.indexOf(b.dificultad) - ORDEN_DIFICULTAD.indexOf(a.dificultad) ||
            (a.creadaMs || 0) - (b.creadaMs || 0)
        ),
    [misiones]
  )
  const hechosHoy = cerradas.filter((m) => m.estado === 'hecha').length + habitos.filter((m) => m.ultimaHecha === hoy).length

  async function completar(m, e) {
    const origen = centroDe(e?.currentTarget)
    if (m.repetir !== 'diaria') setSaliendo(m.id)
    try {
      const r = await completarMision(hogarId, uid, m.id)
      emitirHeroe(r.eventos, origen)
    } catch (err) {
      console.error(err)
      setSaliendo(null)
    }
  }

  async function abandonar(m) {
    setDetalle(null)
    const r = await abandonarMision(hogarId, uid, m.id)
    emitirHeroe(r.eventos)
  }

  return (
    <div className="space-y-5">
      <CabeceraHeroe heroe={heroe} usuario={usuario} onMochila={() => setMochila(true)} onAyuda={() => setAyuda(true)} />

      {heroe.jefe && <TarjetaJefe jefe={heroe.jefe} hoy={hoy} />}

      {heroe.hoy?.fecha === hoy && heroe.hoy.retos?.length > 0 && <RetosHoy dia={heroe.hoy} />}

      {!cargado ? (
        <SkeletonTarjetas filas={3} />
      ) : misiones.length === 0 && cerradas.length === 0 ? (
        <Vacio emoji="⚔️" titulo={t('mis.vacioTitulo')} texto={t('mis.vacioTexto')} />
      ) : (
        <>
          {habitos.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-lg text-bosque">{t('mis.habitos')}</h2>
              {habitos.map((m) => (
                <MisionFila key={m.id} m={m} hoy={hoy} onCompletar={(e) => completar(m, e)} onAbrir={() => setDetalle(m)} />
              ))}
            </section>
          )}
          {unaVez.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-lg text-bosque">{t('mis.misiones')}</h2>
              {unaVez.map((m) => (
                <MisionFila key={m.id} m={m} hoy={hoy} saliendo={saliendo === m.id} onCompletar={(e) => completar(m, e)} onAbrir={() => setDetalle(m)} />
              ))}
            </section>
          )}
          {cerradas.length > 0 && (
            <Desplegable
              titulo={t('mis.hoyCerradas', { n: cerradas.length })}
              resumen={t('mis.hoyResumen', { hechas: hechosHoy, xp: heroe.hoy?.fecha === hoy ? heroe.hoy.xp : 0 })}
              abierto={verHoy}
              onToggle={() => setVerHoy((v) => !v)}
            >
              <ul className="space-y-1.5">
                {cerradas
                  .sort((a, b) => (b.cerradaMs || 0) - (a.cerradaMs || 0))
                  .map((m) => (
                    <li key={m.id} className="flex items-center gap-2 text-sm">
                      <span>{m.estado === 'hecha' ? (m.critico ? '💥' : '✅') : m.estado === 'fallada' ? '💀' : '🏳️'}</span>
                      <span className={`min-w-0 flex-1 truncate ${m.estado === 'hecha' ? 'text-bosque' : 'text-oliva-oscuro line-through'}`}>{m.titulo}</span>
                      <span className={`shrink-0 text-xs font-bold ${m.estado === 'hecha' ? 'text-oliva' : 'text-marron'}`}>
                        {m.estado === 'hecha'
                          ? `+${m.xpGanada || 0} XP`
                          : `−${m.estado === 'fallada' ? DIFICULTADES[m.dificultad]?.dano : danoAbandono(m.dificultad)} ❤️`}
                      </span>
                    </li>
                  ))}
              </ul>
            </Desplegable>
          )}
        </>
      )}

      <button
        onClick={() => setModal({})}
        className="fixed bottom-24 right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-dorado text-contorno shadow-tarjeta active:scale-95 lg:bottom-8 lg:right-8"
        style={{ marginBottom: 'var(--safe-bottom)' }}
        aria-label={t('mis.nueva')}
      >
        <IconoMas className="h-7 w-7" />
      </button>

      <MisionModal
        abierto={!!modal}
        mision={modal?.mision}
        hoy={hoy}
        onCerrar={() => setModal(null)}
        onGuardar={async (datos) => {
          if (modal?.mision) await actualizarMision(hogarId, modal.mision.id, datos)
          else await crearMision(hogarId, uid, datos)
          setModal(null)
        }}
      />

      <Modal abierto={!!detalle} onCerrar={() => setDetalle(null)} titulo={detalle?.titulo}>
        {detalle && (
          <DetalleMision
            m={detalle}
            hoy={hoy}
            onEditar={() => { setModal({ mision: detalle }); setDetalle(null) }}
            onAbandonar={() => abandonar(detalle)}
            onEliminar={async () => { await eliminarMision(hogarId, detalle.id); setDetalle(null) }}
          />
        )}
      </Modal>

      <Modal abierto={mochila} onCerrar={() => setMochila(false)} titulo={t('mis.mochila')}>
        <Mochila heroe={heroe} uid={uid} />
      </Modal>

      <Modal abierto={ayuda} onCerrar={() => setAyuda(false)} titulo={t('mis.ayudaTitulo')}>
        <Ayuda />
      </Modal>
    </div>
  )
}

// ── Cabecera con el héroe ──
function Barra({ icono, valor, max, color, fondo = 'rgba(255,255,255,0.15)' }) {
  const pct = max ? Math.max(0, Math.min(100, (valor / max) * 100)) : 0
  return (
    <div className="flex items-center gap-2">
      <span className="w-5 text-center text-sm">{icono}</span>
      <div className="relative h-3.5 flex-1 overflow-hidden rounded-full" style={{ background: fondo }}>
        <div className="h-full rounded-full transition-all duration-700 ease-out" style={{ width: `${pct}%`, background: color }} />
        <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white drop-shadow">
          {valor}/{max}
        </span>
      </div>
    </div>
  )
}

function CabeceraHeroe({ heroe, usuario, onMochila, onAyuda }) {
  const { t } = useIdioma()
  const [, forzar] = useState(0)
  // El combo caduca solo: refrescamos para que la pastilla desaparezca a tiempo.
  useEffect(() => {
    if (!heroe.comboActivo) return
    const falta = COMBO_MS - (Date.now() - heroe.ultimaMs)
    const id = setTimeout(() => forzar((n) => n + 1), Math.max(1000, falta))
    return () => clearTimeout(id)
  }, [heroe.comboActivo, heroe.ultimaMs])
  const herido = heroe.hp / heroe.hpMax < 0.3
  return (
    <div className="relative -mx-4 overflow-hidden rounded-b-[32px] px-5 pb-5 pt-3 text-white" style={{ background: '#1D4E5B' }}>
      <svg className="pointer-events-none absolute -right-8 -top-2" width="150" height="110" viewBox="0 0 150 110" aria-hidden="true">
        <circle cx="120" cy="30" r="46" fill="#2E6575" />
        <circle cx="52" cy="84" r="10" fill="#F2C14E" />
      </svg>
      <div className="relative flex items-center gap-4">
        <button onClick={onMochila} className="rounded-full p-1 active:scale-95" aria-label={t('mis.mochila')}>
          <RetratoHeroe icono={usuario?.icono} equipado={heroe.equipado} tam={84} herido={herido} />
        </button>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div>
            <p className="truncate text-xl font-bold leading-tight">{usuario?.nombre}</p>
            <p className="truncate text-xs" style={{ color: '#D5E3E7' }}>
              {t('heroe.nivelN', { n: heroe.nivel })} · {heroe.rango.emoji} {t('heroe.rango.' + heroe.rango.id)}
              {heroe.principal && ` ${t('heroe.epiteto.' + heroe.principal)}`}
            </p>
          </div>
          <Barra icono="❤️" valor={heroe.hp} max={heroe.hpMax} color={herido ? '#E5574F' : '#E07A6B'} />
          <Barra icono="⭐" valor={heroe.xp} max={heroe.xpSiguiente} color="#F2C14E" />
        </div>
      </div>
      <div className="relative mt-3 flex flex-wrap items-center gap-2">
        <span className="chip bg-white/10">🪙 {heroe.oro}</span>
        <span className="chip bg-white/10" title={t('mis.rachaMejor', { n: heroe.mejorRacha })}>
          🔥 {t('mis.rachaDias', { n: heroe.racha })}
        </span>
        {heroe.comboActivo >= 2 && <span className="chip bg-dorado text-contorno">⚡ {t('heroe.comboCorto', { n: heroe.comboActivo })}</span>}
        <span className="flex-1" />
        <button onClick={onAyuda} className="chip bg-white/10 active:scale-95" aria-label={t('mis.ayudaTitulo')}>?</button>
        <button onClick={onMochila} className="chip bg-dorado text-contorno active:scale-95">🎒 {t('mis.mochila')}</button>
      </div>
    </div>
  )
}

// ── Jefe semanal ──
function TarjetaJefe({ jefe, hoy }) {
  const { t } = useIdioma()
  const info = JEFE_POR_ID[jefe.id] || JEFES[0]
  const previo = useRef(jefe.hp)
  const [golpe, setGolpe] = useState(0)
  useEffect(() => {
    if (jefe.hp < previo.current) setGolpe(Date.now())
    previo.current = jefe.hp
  }, [jefe.hp])
  const quedan = Math.max(0, diasEntre(hoy, sumarDias(lunesDe(hoy), 7)))
  const pct = (jefe.hp / jefe.hpMax) * 100
  return (
    <section className={`tarjeta flex items-center gap-4 ${jefe.derrotado ? 'opacity-70' : ''}`}>
      <span key={golpe} className={`text-5xl ${golpe ? 'jefe-golpe' : 'jefe-flota'} ${jefe.derrotado ? 'grayscale' : ''}`} aria-hidden="true">
        {info.emoji}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-oliva-oscuro">{t('mis.jefeSemana')}</p>
        <p className="truncate font-bold text-bosque">{t('heroe.jefe.' + jefe.id)}</p>
        <div className="relative h-3 overflow-hidden rounded-full bg-crema-oscuro">
          <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: '#C9775A' }} />
        </div>
        <p className="text-xs text-oliva-oscuro">
          {jefe.derrotado
            ? t('mis.jefeVencido')
            : t('mis.jefeQuedan', { hp: jefe.hp, max: jefe.hpMax, n: quedan, golpe: GOLPE_JEFE })}
        </p>
      </div>
    </section>
  )
}

// ── Retos de hoy ──
function RetosHoy({ dia }) {
  const { t } = useIdioma()
  const hechos = dia.retosHechos || []
  return (
    <section className="tarjeta space-y-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold text-bosque">{t('mis.retosHoy')}</h2>
        <span className="text-xs font-semibold text-oliva-oscuro">
          {hechos.length}/{dia.retos.length} · {dia.cofreRetos ? '🎁✓' : '🎁'}
        </span>
      </div>
      {dia.retos.map((id) => {
        const r = RETO_POR_ID[id]
        if (!r) return null
        const hecho = hechos.includes(id)
        const val = Math.min(dia[r.cont] || 0, r.meta)
        return (
          <div key={id} className="flex items-center gap-3">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm ${hecho ? 'bg-salvia text-white' : 'bg-crema-oscuro text-oliva-oscuro'}`}>
              {hecho ? '✓' : r.atributo ? ATRIBUTOS[r.atributo].emoji : '🎯'}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`truncate text-sm ${hecho ? 'text-oliva-oscuro line-through' : 'text-bosque'}`}>{t('heroe.reto.' + id, { meta: r.meta })}</p>
              {r.meta > 1 && !hecho && (
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-crema-oscuro">
                  <div className="h-full rounded-full bg-oliva transition-all" style={{ width: `${(val / r.meta) * 100}%` }} />
                </div>
              )}
            </div>
            <span className="shrink-0 text-xs font-bold text-oliva">{r.meta > 1 && !hecho ? `${val}/${r.meta}` : `+${PREMIO_RETO.xp} XP`}</span>
          </div>
        )
      })}
    </section>
  )
}

// ── Fila de misión ──
function textoFecha(t, idioma, fecha, hoy) {
  if (!fecha) return null
  const n = diasEntre(hoy, fecha)
  if (n <= 0) return { texto: t('mis.venceHoy'), urgente: true }
  if (n === 1) return { texto: t('mis.venceManana'), urgente: true }
  const d = deClave(fecha)
  return { texto: n < 7 ? t('mis.venceEn', { n }) : `${d.getDate()} ${MESES_CORTO[idioma][d.getMonth()]}`, urgente: false }
}

// "Cada día", "L · X · V" o "3× semana".
function textoFrecuencia(t, idioma, m) {
  const f = frecuenciaDe(m)
  if (f.modo === 'dias') return f.dias.map((d) => DIAS_SEMANA[idioma][d]).join(' · ')
  if (f.modo === 'semana') return t('mis.vecesSemanaCorto', { n: f.veces })
  return t('mis.cadaDiaCorto')
}

function MisionFila({ m, hoy, saliendo, onCompletar, onAbrir }) {
  const { t, idioma } = useIdioma()
  const dif = DIFICULTADES[m.dificultad] || DIFICULTADES.facil
  const attr = ATRIBUTOS[m.atributo] || ATRIBUTOS.hogar
  const habito = m.repetir === 'diaria'
  const hechaHoy = habito && m.ultimaHecha === hoy
  const descanso = habito && !hechaHoy && !tocaHoy(m, hoy)
  const bloqueada = hechaHoy || descanso
  const cuota = habito ? cuotaSemana(m, hoy) : null
  const fecha = textoFecha(t, idioma, m.fechaLimite, hoy)
  const [pop, setPop] = useState(false)
  // En riesgo: lo que te costará no hacerla (hábitos y misiones con fecha).
  const enRiesgo = habito ? habitoEnRiesgo(m, hoy) : !!m.fechaLimite
  return (
    <div className={`tarjeta flex items-center gap-3 py-3 ${saliendo ? 'salida-completado' : ''} ${bloqueada ? 'opacity-60' : ''}`}>
      <button
        onClick={(e) => {
          if (bloqueada) return
          setPop(true)
          setTimeout(() => setPop(false), 400)
          onCompletar(e)
        }}
        disabled={bloqueada}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[3px] text-lg font-bold transition-colors ${pop ? 'check-pop' : ''}`}
        style={{
          borderColor: dif.color,
          background: hechaHoy || pop ? dif.color : 'transparent',
          color: hechaHoy || pop ? '#fff' : dif.color,
        }}
        aria-label={t('mis.completar', { titulo: m.titulo })}
      >
        {hechaHoy || pop ? '✓' : descanso ? '💤' : ''}
      </button>
      <button onClick={onAbrir} className="min-w-0 flex-1 text-left">
        <p className={`truncate font-semibold ${hechaHoy ? 'text-oliva-oscuro line-through' : 'text-bosque'}`}>{m.titulo}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-oliva-oscuro">
          <span>{attr.emoji} {t('heroe.dif.' + m.dificultad)}</span>
          <span className="font-semibold text-oliva">+{dif.xp} XP</span>
          {habito && <span>{textoFrecuencia(t, idioma, m)}</span>}
          {cuota && <span className={cuota.faltan === 0 ? 'font-semibold text-oliva' : ''}>{cuota.hechas}/{cuota.veces}</span>}
          {habito && m.rachaHabito > 0 && <span>🔥 {m.rachaHabito}</span>}
          {fecha && <span className={fecha.urgente ? 'font-bold text-marron' : ''}>⏳ {fecha.texto}</span>}
        </p>
      </button>
      {enRiesgo && <span className="shrink-0 text-xs font-bold text-marron/80">−{dif.dano}❤️</span>}
    </div>
  )
}

// ── Detalle (editar / abandonar / borrar) ──
function DetalleMision({ m, hoy, onEditar, onAbandonar, onEliminar }) {
  const { t, idioma } = useIdioma()
  const [confirmar, setConfirmar] = useState(false)
  const dif = DIFICULTADES[m.dificultad] || DIFICULTADES.facil
  const gratis = Date.now() - (m.creadaMs || 0) < MINUTOS_BORRAR_GRATIS * 60 * 1000
  return (
    <div className="space-y-4">
      {m.notas && <p className="whitespace-pre-wrap text-sm text-bosque">{m.notas}</p>}
      <div className="grid grid-cols-3 gap-2 text-center">
        <Dato titulo={t('mis.recompensa')} valor={`+${dif.xp} XP`} sub={`+${dif.oro} 🪙`} />
        <Dato titulo={t('mis.siFallas')} valor={m.repetir === 'diaria' || m.fechaLimite ? `−${dif.dano} ❤️` : '—'} sub={m.repetir === 'diaria' ? t('mis.castigo.' + frecuenciaDe(m).modo) : ''} />
        <Dato titulo={t('mis.atributo')} valor={ATRIBUTOS[m.atributo]?.emoji} sub={t('heroe.attr.' + m.atributo)} />
      </div>
      {m.repetir === 'diaria' && (
        <p className="text-sm text-oliva-oscuro">
          {textoFrecuencia(t, idioma, m)} · {m.ultimaHecha === hoy ? t('mis.habitoHechoHoy') : !tocaHoy(m, hoy) ? t('mis.habitoDescanso') : t('mis.habitoPendiente')}
          {cuotaSemana(m, hoy) && ` · ${t('mis.estaSemanaN', { n: cuotaSemana(m, hoy).hechas, de: cuotaSemana(m, hoy).veces })}`} · 🔥 {m.rachaHabito || 0}
        </p>
      )}
      <button onClick={onEditar} className="btn btn-secundario w-full">{t('mis.editar')}</button>
      {gratis ? (
        <button onClick={onEliminar} className="btn btn-fantasma w-full">{t('mis.borrarGratis')}</button>
      ) : !confirmar ? (
        <button onClick={() => setConfirmar(true)} className="btn btn-fantasma w-full text-marron">
          🏳️ {t('mis.abandonar', { n: danoAbandono(m.dificultad) })}
        </button>
      ) : (
        <div className="space-y-2 rounded-2xl bg-crema-oscuro p-3">
          <p className="text-sm text-bosque">{t('mis.abandonarSeguro', { n: danoAbandono(m.dificultad) })}</p>
          <div className="flex gap-2">
            <button onClick={() => setConfirmar(false)} className="btn btn-secundario flex-1">{t('mis.cancelar')}</button>
            <button onClick={onAbandonar} className="btn flex-1 bg-marron text-white">{t('mis.abandonarSi')}</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Dato({ titulo, valor, sub }) {
  return (
    <div className="rounded-2xl bg-crema-oscuro px-2 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wide text-oliva-oscuro">{titulo}</p>
      <p className="text-base font-bold text-bosque">{valor}</p>
      {sub && <p className="text-[11px] text-oliva-oscuro">{sub}</p>}
    </div>
  )
}

// ── Formulario crear/editar ──
function MisionModal({ abierto, mision, hoy, onCerrar, onGuardar }) {
  const { t, idioma } = useIdioma()
  const [titulo, setTitulo] = useState('')
  const [notas, setNotas] = useState('')
  const [dificultad, setDificultad] = useState('facil')
  const [atributo, setAtributo] = useState('hogar')
  const [repetir, setRepetir] = useState(null)
  const [modoFrec, setModoFrec] = useState('diaria')
  const [diasFrec, setDiasFrec] = useState([0, 2, 4])
  const [vecesFrec, setVecesFrec] = useState(3)
  const [fecha, setFecha] = useState(null)
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!abierto) return
    setTitulo(mision?.titulo || '')
    setNotas(mision?.notas || '')
    setDificultad(mision?.dificultad || 'facil')
    setAtributo(mision?.atributo || 'hogar')
    setRepetir(mision?.repetir || null)
    const f = frecuenciaDe(mision)
    setModoFrec(f.modo)
    setDiasFrec(f.modo === 'dias' ? f.dias : [0, 2, 4])
    setVecesFrec(f.modo === 'semana' ? f.veces : 3)
    setFecha(mision?.fechaLimite || null)
    setGuardando(false)
  }, [abierto, mision])

  const domingo = sumarDias(lunesDe(hoy), 6)
  const atajos = [
    [null, t('mis.sinFecha')],
    [hoy, t('mis.hoy')],
    [sumarDias(hoy, 1), t('mis.manana')],
    ...(domingo > sumarDias(hoy, 1) ? [[domingo, t('mis.estaSemana')]] : []),
  ]
  const dif = DIFICULTADES[dificultad]

  async function guardar(e) {
    e.preventDefault()
    if (!titulo.trim() || guardando) return
    setGuardando(true)
    try {
      const frecuencia = modoFrec === 'dias' ? { modo: 'dias', dias: diasFrec } : modoFrec === 'semana' ? { modo: 'semana', veces: vecesFrec } : null
      await onGuardar({ titulo, notas, dificultad, atributo, repetir, frecuencia, fechaLimite: fecha })
    } finally {
      setGuardando(false)
    }
  }

  const pastilla = (activo) =>
    `rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${activo ? 'bg-oliva text-crema-claro' : 'bg-crema-oscuro text-bosque'}`

  return (
    <Modal abierto={abierto} onCerrar={onCerrar} titulo={mision ? t('mis.editarTitulo') : t('mis.nueva')}>
      <form onSubmit={guardar} className="space-y-4">
        <div>
          <label className="etiqueta">{t('mis.campoTitulo')}</label>
          <input className="input" value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder={t('mis.campoTituloPh')} autoFocus maxLength={80} />
        </div>

        <div>
          <label className="etiqueta">{t('mis.dificultad')}</label>
          <div className="grid grid-cols-4 gap-1.5">
            {ORDEN_DIFICULTAD.map((d) => (
              <button
                type="button"
                key={d}
                onClick={() => setDificultad(d)}
                className="rounded-xl px-1 py-2 text-xs font-bold transition-colors"
                style={dificultad === d ? { background: DIFICULTADES[d].color, color: '#fff' } : undefined}
              >
                <span className={dificultad === d ? '' : 'text-bosque'}>{t('heroe.dif.' + d)}</span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-oliva-oscuro">
            {t('mis.difResumen', { xp: dif.xp, oro: dif.oro, dano: dif.dano })}
          </p>
        </div>

        <div>
          <label className="etiqueta">{t('mis.atributo')}</label>
          <div className="flex flex-wrap gap-1.5">
            {ORDEN_ATRIBUTOS.map((a) => (
              <button type="button" key={a} onClick={() => setAtributo(a)} className={pastilla(atributo === a)}>
                {ATRIBUTOS[a].emoji} {t('heroe.attr.' + a)}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="etiqueta">{t('mis.tipo')}</label>
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setRepetir(null)} className={pastilla(!repetir)}>{t('mis.unaVez')}</button>
            <button type="button" onClick={() => setRepetir('diaria')} className={pastilla(repetir === 'diaria')}>🔁 {t('mis.diaria')}</button>
          </div>
        </div>

        {repetir === 'diaria' && (
          <div>
            <label className="etiqueta">{t('mis.frecuencia')}</label>
            <div className="flex flex-wrap gap-1.5">
              {['diaria', 'dias', 'semana'].map((mo) => (
                <button type="button" key={mo} onClick={() => setModoFrec(mo)} className={pastilla(modoFrec === mo)}>{t('mis.frec.' + mo)}</button>
              ))}
            </div>
            {modoFrec === 'dias' && (
              <div className="mt-2 grid grid-cols-7 gap-1">
                {DIAS_SEMANA[idioma].map((nombre, d) => {
                  const on = diasFrec.includes(d)
                  return (
                    <button
                      type="button"
                      key={d}
                      onClick={() => setDiasFrec((l) => (on ? (l.length > 1 ? l.filter((x) => x !== d) : l) : [...l, d].sort()))}
                      className={`h-10 rounded-xl text-sm font-bold transition-colors ${on ? 'bg-oliva text-crema-claro' : 'bg-crema-oscuro text-bosque'}`}
                      aria-pressed={on}
                    >
                      {nombre}
                    </button>
                  )
                })}
              </div>
            )}
            {modoFrec === 'semana' && (
              <div className="mt-2 flex items-center gap-3">
                <button type="button" onClick={() => setVecesFrec((v) => Math.max(1, v - 1))} disabled={vecesFrec <= 1} className="h-10 w-10 rounded-full bg-crema-oscuro text-lg font-bold text-bosque disabled:opacity-40" aria-label="−">−</button>
                <span className="min-w-[7rem] text-center font-bold text-bosque">{t('mis.vecesSemana', { n: vecesFrec })}</span>
                <button type="button" onClick={() => setVecesFrec((v) => Math.min(6, v + 1))} disabled={vecesFrec >= 6} className="h-10 w-10 rounded-full bg-crema-oscuro text-lg font-bold text-bosque disabled:opacity-40" aria-label="+">+</button>
              </div>
            )}
            <p className="mt-1.5 text-xs text-oliva-oscuro">{t('mis.frecAyuda.' + (modoFrec === 'dias' && diasFrec.length === 7 ? 'diaria' : modoFrec), { dano: dif.dano })}</p>
          </div>
        )}

        {!repetir && (
          <div>
            <label className="etiqueta">{t('mis.fechaLimite')}</label>
            <div className="flex flex-wrap gap-1.5">
              {atajos.map(([v, txt]) => (
                <button type="button" key={txt} onClick={() => setFecha(v)} className={pastilla(fecha === v)}>{txt}</button>
              ))}
              <input
                type="date"
                min={hoy}
                value={fecha && !atajos.some(([v]) => v === fecha) ? fecha : ''}
                onChange={(e) => setFecha(e.target.value || null)}
                className="rounded-xl bg-crema-oscuro px-2 py-2 text-sm text-bosque"
                aria-label={t('mis.otraFecha')}
              />
            </div>
            <p className="mt-1.5 text-xs text-oliva-oscuro">{fecha ? t('mis.fechaAyuda', { dano: dif.dano }) : t('mis.sinFechaAyuda')}</p>
          </div>
        )}

        <div>
          <label className="etiqueta">{t('mis.notas')}</label>
          <textarea className="input min-h-[4rem]" value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={500} />
        </div>

        <button type="submit" disabled={!titulo.trim() || guardando} className="btn btn-primario w-full">
          {mision ? t('mis.guardar') : t('mis.crear')}
        </button>
      </form>
    </Modal>
  )
}

// ── Mochila: equipo, atributos y tienda ──
function Mochila({ heroe, uid }) {
  const { t } = useIdioma()
  const [pestana, setPestana] = useState('equipo')
  const [sonido, setSonido] = useState(sonidoActivo)
  const [aviso, setAviso] = useState(null)

  async function comprar(articulo, e) {
    const origen = centroDe(e.currentTarget)
    const r = await comprarEnTienda(uid, articulo)
    if (r.error) setAviso(t('mis.tiendaError.' + r.error))
    else { setAviso(null); emitirHeroe(r.eventos, origen) }
  }

  const tabs = [['equipo', t('mis.tabEquipo')], ['atributos', t('mis.tabAtributos')], ['tienda', t('mis.tabTienda')]]
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5">
        {tabs.map(([id, txt]) => (
          <button key={id} onClick={() => setPestana(id)} className={`flex-1 rounded-xl py-2 text-sm font-semibold ${pestana === id ? 'bg-bosque text-crema' : 'bg-crema-oscuro text-bosque'}`}>
            {txt}
          </button>
        ))}
      </div>

      {pestana === 'equipo' && (
        <div className="space-y-4">
          <p className="text-xs text-oliva-oscuro">{t('mis.equipoAyuda', { n: heroe.inventario.length, total: OBJETOS.length })}</p>
          {SLOTS.map((slot) => (
            <div key={slot}>
              <p className="etiqueta">{t('heroe.slot.' + slot)}</p>
              <div className="grid grid-cols-5 gap-2">
                {OBJETOS.filter((o) => o.slot === slot).map((o) => {
                  const tiene = heroe.inventario.includes(o.id)
                  const puesto = heroe.equipado[slot] === o.id
                  return (
                    <button
                      key={o.id}
                      disabled={!tiene}
                      onClick={() => equiparObjeto(uid, o.id)}
                      className={`relative flex aspect-square items-center justify-center rounded-2xl text-2xl transition-transform active:scale-90 ${puesto ? 'ring-2 ring-oliva' : ''}`}
                      style={{ background: tiene ? RAREZAS[o.rareza].color + '33' : 'rgb(var(--crema-oscuro))', borderBottom: `3px solid ${RAREZAS[o.rareza].color}` }}
                      title={tiene ? `${t('heroe.obj.' + o.id)} · ${t('heroe.rareza.' + o.rareza)}` : t('heroe.rareza.' + o.rareza)}
                      aria-label={tiene ? t('heroe.obj.' + o.id) : t('mis.bloqueado')}
                    >
                      <span className={tiene ? '' : 'opacity-25 grayscale'}>{tiene ? o.emoji : '❔'}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {pestana === 'atributos' && (
        <div className="space-y-3">
          {ORDEN_ATRIBUTOS.map((a) => {
            const v = heroe.atributos[a] || 0
            const n = nivelAtributo(v)
            const desde = 5 * n * n
            const hasta = 5 * (n + 1) * (n + 1)
            return (
              <div key={a}>
                <div className="flex justify-between text-sm">
                  <span className="font-semibold text-bosque">{ATRIBUTOS[a].emoji} {t('heroe.attr.' + a)}</span>
                  <span className="font-bold text-bosque">{n}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-crema-oscuro">
                  <div className="h-full rounded-full" style={{ width: `${((v - desde) / (hasta - desde)) * 100}%`, background: ATRIBUTOS[a].color }} />
                </div>
              </div>
            )
          })}
          <div className="grid grid-cols-3 gap-2 pt-2 text-center">
            <Dato titulo={t('mis.statHechas')} valor={heroe.stats.completadas} />
            <Dato titulo={t('mis.statFalladas')} valor={heroe.stats.falladas + heroe.stats.abandonadas} />
            <Dato titulo={t('mis.statCriticos')} valor={heroe.stats.criticos} />
            <Dato titulo={t('mis.statJefes')} valor={heroe.stats.jefes} />
            <Dato titulo={t('mis.statMejorRacha')} valor={heroe.mejorRacha} />
            <Dato titulo={t('mis.statCaidas')} valor={heroe.stats.muertes} />
          </div>
        </div>
      )}

      {pestana === 'tienda' && (
        <div className="space-y-3">
          <p className="text-sm font-bold text-bosque">🪙 {heroe.oro}</p>
          {Object.entries(TIENDA).map(([id, a]) => (
            <div key={id} className="flex items-center gap-3 rounded-2xl bg-crema-oscuro p-3">
              <span className="text-3xl">{a.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-bosque">{t('mis.tienda.' + id)}</p>
                <p className="text-xs text-oliva-oscuro">{t('mis.tienda.' + id + 'Desc', { n: a.cura })}</p>
              </div>
              <button onClick={(e) => comprar(id, e)} disabled={heroe.oro < a.precio} className="btn btn-primario px-3 py-2 text-sm">
                {a.precio} 🪙
              </button>
            </div>
          ))}
          {aviso && <p className="text-sm text-marron">{aviso}</p>}
        </div>
      )}

      <label className="flex items-center justify-between border-t border-borde pt-3 text-sm text-bosque">
        {t('mis.sonido')}
        <input
          type="checkbox"
          checked={sonido}
          onChange={(e) => { setSonido(e.target.checked); setSonidoActivo(e.target.checked) }}
          className="h-5 w-5 accent-[rgb(var(--oliva))]"
        />
      </label>
    </div>
  )
}

function Ayuda() {
  const { t } = useIdioma()
  const filas = [
    ['⭐', t('mis.ayuda.xp')],
    ['❤️', t('mis.ayuda.vida')],
    ['💀', t('mis.ayuda.caer')],
    ['🔥', t('mis.ayuda.racha')],
    ['⚡', t('mis.ayuda.combo')],
    ['💥', t('mis.ayuda.critico', { n: Math.round(PROB_CRITICO * 100) })],
    ['🎁', t('mis.ayuda.botin')],
    ['🎯', t('mis.ayuda.retos')],
    ['👾', t('mis.ayuda.jefe', { golpe: GOLPE_JEFE })],
    ['🏠', t('mis.ayuda.casa')],
  ]
  return (
    <ul className="space-y-3">
      {filas.map(([e, txt]) => (
        <li key={e} className="flex gap-3 text-sm text-bosque">
          <span className="text-xl">{e}</span>
          <span className="leading-relaxed">{txt}</span>
        </li>
      ))}
    </ul>
  )
}
