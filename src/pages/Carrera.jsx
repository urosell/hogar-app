import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../context/AppContext'
import { useTheme } from '../context/ThemeContext'
import { useIdioma } from '../context/IdiomaContext'
import {
  escucharPlanesCarrera,
  escucharSesionesCarrera,
  escucharRunsCarrera,
  cambiarSesionCarrera,
} from '../firebase/firebaseService'
import {
  PUNTOS_SESION,
  CARRERA_DA_PUNTOS,
  fmtRitmo,
  fmtDuracion,
  fmtKm,
  claveDe,
  fechaDe,
  sumarDias,
  lunesDe,
  diasEntre,
  kmPlanificados,
  diaEfectivo,
  sesionesDelDia,
  estadoSesion,
  proximaClave,
  semanasPlan,
  ritmoMovimiento,
  ritmoMedio,
  eficiencia,
  latidosKm,
  tipoDeRun,
  cumplimiento,
  predicciones,
  kmSemanales,
  seriesProgreso,
  cumplimientoSuave,
} from '../data/carrera'
import { Modal, Vacio, Skeleton } from '../components/ui'
import { MESES_CORTO } from '../data/i18n'
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, Legend,
} from 'recharts'

const PETROLEO = '#1D4E5B'
const MOSTAZA = '#F2C14E'
const TERRACOTA = '#C9775A'
const TEXTO_CHIP = '#17323A'

const GRAFICO = {
  night: { grid: '#22454F', tick: '#A9C3CA', tipBg: '#17363F', tipText: '#F3EEE4', tipBorder: '#2E5560', linea: MOSTAZA, plan: '#4F7480' },
  day: { grid: '#F1EADF', tick: '#5B6B70', tipBg: '#FFFFFF', tipText: '#17323A', tipBorder: '#E6DED0', linea: PETROLEO, plan: '#C9D6D9' },
}

const VISTAS = ['hoy', 'plan', 'salidas', 'progreso']
const DIAS_CORTOS = { es: ['L', 'M', 'X', 'J', 'V', 'S', 'D'], ca: ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'] }

function useHoy() {
  const [hoy, setHoy] = useState(() => claveDe())
  useEffect(() => {
    const comprobar = () => setHoy(claveDe())
    const id = setInterval(comprobar, 60 * 1000)
    document.addEventListener('visibilitychange', comprobar)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', comprobar)
    }
  }, [])
  return hoy
}

function fechaCorta(idioma, clave) {
  const d = fechaDe(clave)
  return `${d.getDate()} ${MESES_CORTO[idioma][d.getMonth()].toLowerCase()}`
}

// Píldora con el color del tipo de sesión (colores pastel del plan).
function ChipTipo({ plan, tipo, children }) {
  const { t } = useIdioma()
  return (
    <span className="inline-flex items-center rounded-lg px-2 py-0.5 text-xs font-semibold" style={{ background: plan?.colors?.[tipo] || '#efefef', color: TEXTO_CHIP }}>
      {children || t(`car.tipo.${tipo || 'libre'}`)}
    </span>
  )
}

export default function Carrera({ activo }) {
  const { hogarId, uid } = useApp()
  const { idioma, t } = useIdioma()
  const hoy = useHoy()
  const [visitado, setVisitado] = useState(false)
  const [vista, setVista] = useState('hoy')
  const [planes, setPlanes] = useState(null)
  const [estados, setEstados] = useState({})
  const [runs, setRuns] = useState(null)
  const [sesionAbierta, setSesionAbierta] = useState(null) // fecha original
  const [runAbierto, setRunAbierto] = useState(null) // id
  const [aviso, setAviso] = useState(null)

  // Como Dietas: no se escucha nada hasta la primera visita.
  useEffect(() => {
    if (activo) setVisitado(true)
  }, [activo])

  useEffect(() => {
    if (!visitado || !hogarId || !uid) return
    const a = escucharPlanesCarrera(hogarId, uid, setPlanes)
    const b = escucharRunsCarrera(hogarId, uid, setRuns)
    return () => { a(); b() }
  }, [visitado, hogarId, uid])

  // El plan vigente: el de la próxima carrera; si ya pasaron todas, el último.
  const plan = useMemo(() => {
    if (!planes?.length) return null
    const orden = [...planes].sort((x, y) => (x.raceDate < y.raceDate ? -1 : 1))
    return orden.find((p) => p.raceDate >= hoy) || orden[orden.length - 1]
  }, [planes, hoy])

  useEffect(() => {
    if (!plan || !hogarId || !uid) return
    return escucharSesionesCarrera(hogarId, uid, plan.id, setEstados)
  }, [plan?.id, hogarId, uid])

  function mostrarAviso(texto) {
    setAviso(texto)
    setTimeout(() => setAviso(null), 2600)
  }

  async function cambiar(sesion, cambios) {
    try {
      const puntos = CARRERA_DA_PUNTOS && cambios.done ? PUNTOS_SESION[sesion.type] || 0 : 0
      const dia = cambios.movedTo || diaEfectivo(sesion, estados[sesion.date])
      const dio = await cambiarSesionCarrera(hogarId, uid, plan, { ...sesion, dia }, cambios, puntos)
      if (dio) mostrarAviso(t('car.puntosGanados', { n: puntos }))
    } catch (e) {
      console.error(e)
      mostrarAviso(t('car.error'))
    }
  }

  if (!visitado || planes === null || runs === null) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-40 w-full rounded-xl2" />
        <Skeleton className="h-28 w-full rounded-xl2" />
      </div>
    )
  }

  if (!plan) {
    return <Vacio emoji="🏃" titulo={t('car.sinPlan')} texto={t('car.sinPlanTexto')} />
  }

  const faltan = diasEntre(hoy, plan.raceDate)
  const sesionModal = sesionAbierta && plan.sessions.find((s) => s.date === sesionAbierta)
  const runModal = runAbierto && runs.find((r) => r.id === runAbierto)

  return (
    <div className="space-y-5">
      {/* Cabecera petróleo: cuenta atrás + selector de vista */}
      <div className="relative -mx-4 overflow-hidden rounded-b-[32px] px-5 pb-5 pt-2 text-white" style={{ background: PETROLEO }}>
        <svg className="pointer-events-none absolute -right-10 -top-8" width="170" height="170" viewBox="0 0 170 170" aria-hidden="true">
          <circle cx="85" cy="80" r="66" fill="#2E6575" />
          <circle cx="22" cy="96" r="12" fill={TERRACOTA} />
        </svg>
        <div className="relative">
          <p className="text-sm" style={{ color: '#D5E3E7' }}>{plan.name}</p>
          <p className="mt-0.5 text-3xl font-bold leading-tight">
            {faltan > 0 ? t('car.faltan', { n: faltan }) : faltan === 0 ? t('car.esHoy') : t('car.terminada')}
          </p>
          <p className="mt-1 text-sm" style={{ color: MOSTAZA }}>
            {t('car.objetivo', { obj: plan.goal?.label, ritmo: fmtRitmo(plan.goal?.paceSecPerKm) })}
          </p>
        </div>
        <div className="relative mt-4 grid grid-cols-4 gap-1 rounded-2xl bg-white/10 p-1" role="tablist">
          {VISTAS.map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={vista === v}
              onClick={() => setVista(v)}
              className="rounded-xl py-2 text-xs font-semibold transition-colors"
              style={vista === v ? { background: MOSTAZA, color: TEXTO_CHIP } : { color: '#D5E3E7' }}
            >
              {t(`car.vista.${v}`)}
            </button>
          ))}
        </div>
      </div>

      {vista === 'hoy' && (
        <VistaHoy plan={plan} estados={estados} runs={runs} hoy={hoy} onAbrir={setSesionAbierta} onCambiar={cambiar} onRun={setRunAbierto} />
      )}
      {vista === 'plan' && <VistaPlan plan={plan} estados={estados} hoy={hoy} onAbrir={setSesionAbierta} />}
      {vista === 'salidas' && <VistaSalidas plan={plan} runs={runs} onAbrir={setRunAbierto} />}
      {vista === 'progreso' && <VistaProgreso plan={plan} estados={estados} runs={runs} />}

      <Modal abierto={!!sesionModal} onCerrar={() => setSesionAbierta(null)} titulo={sesionModal ? fechaCorta(idioma, diaEfectivo(sesionModal, estados[sesionModal.date])) : ''}>
        {sesionModal && (
          <DetalleSesion
            plan={plan}
            sesion={sesionModal}
            estado={estados[sesionModal.date]}
            runs={runs}
            onCambiar={(c) => cambiar(sesionModal, c)}
            onRun={(id) => { setSesionAbierta(null); setRunAbierto(id) }}
          />
        )}
      </Modal>

      <Modal abierto={!!runModal} onCerrar={() => setRunAbierto(null)} titulo={runModal ? fechaCorta(idioma, runModal.id.slice(0, 10)) : ''}>
        {runModal && <DetalleRun plan={plan} run={runModal} />}
      </Modal>

      {aviso && (
        <div className="fixed inset-x-0 bottom-28 z-50 flex justify-center px-4" role="status">
          <div className="rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-tarjeta" style={{ background: MOSTAZA, color: TEXTO_CHIP }}>{aviso}</div>
        </div>
      )}
    </div>
  )
}

// ─────────────────────────────── Hoy ─────────────────────────────────────

function VistaHoy({ plan, estados, runs, hoy, onAbrir, onCambiar, onRun }) {
  const { idioma, t } = useIdioma()
  const deHoy = sesionesDelDia(plan, estados, hoy)
  const proxima = proximaClave(plan, estados, hoy)
  const semana = kmSemanales(runs, plan, estados).find((f) => f.lunes === lunesDe(hoy))

  return (
    <div className="space-y-4">
      <section className="space-y-3">
        <h2 className="text-lg text-bosque">{t('car.hoyToca')}</h2>
        {deHoy.length === 0 && (
          <div className="tarjeta text-sm text-oliva-oscuro/80">
            {hoy < plan.sessions[0]?.date ? t('car.aunNoEmpieza', { fecha: fechaCorta(idioma, plan.sessions[0].date) }) : t('car.nadaHoy')}
          </div>
        )}
        {deHoy.map((s) => {
          const e = estados[s.date]
          const st = estadoSesion(e)
          const run = e?.runId && runs.find((r) => r.id === e.runId)
          return (
            <div key={s.date} className="tarjeta space-y-3" style={{ borderLeft: `6px solid ${plan.colors?.[s.type] || '#efefef'}` }}>
              <div className="flex items-center justify-between gap-2">
                <ChipTipo plan={plan} tipo={s.type}>{s.typeLabel}</ChipTipo>
                {e?.movedTo && <span className="text-xs text-oliva-oscuro/70">{t('car.movidaDesde', { fecha: fechaCorta(idioma, s.date) })}</span>}
              </div>
              <button className="block w-full text-left" onClick={() => onAbrir(s.date)}>
                <p className="text-lg font-bold leading-snug text-bosque">{s.title}</p>
                {s.target && <p className="mt-1 text-sm font-semibold" style={{ color: TERRACOTA }}>{s.target}</p>}
                {kmPlanificados(s, plan) > 0 && <p className="mt-1 text-xs text-oliva-oscuro/70">{t('car.kmAprox', { km: fmtKm(kmPlanificados(s, plan)) })}</p>}
              </button>
              {run && (
                <button onClick={() => onRun(run.id)} className="flex w-full items-center justify-between rounded-2xl bg-crema-oscuro px-3 py-2 text-sm text-oliva-oscuro">
                  <span>🏃 {fmtKm(run.distanceKm)} km · {fmtRitmo(ritmoMovimiento(run))}/km · {run.avgHr} ppm</span>
                  <span aria-hidden="true">›</span>
                </button>
              )}
              {st === 'pendiente' ? (
                <div className="flex gap-2">
                  <button className="btn btn-primario flex-1" onClick={() => onCambiar(s, { done: true })}>✓ {t('car.hecho')}</button>
                  <button className="btn btn-secundario" onClick={() => onAbrir(s.date)}>{t('car.mas')}</button>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-bosque">{st === 'hecha' ? `✅ ${t('car.estado.hecha')}` : `⏭️ ${t('car.estado.saltada')}`}</span>
                  <button className="text-sm text-oliva-oscuro/70 underline" onClick={() => onCambiar(s, { done: false, skipped: false })}>{t('car.deshacer')}</button>
                </div>
              )}
            </div>
          )
        })}
      </section>

      <div className="grid grid-cols-2 gap-3">
        <div className="tarjeta">
          <p className="text-xs text-oliva-oscuro/70">{t('car.kmSemana')}</p>
          <p className="mt-1 text-2xl font-bold text-bosque">{fmtKm(semana?.real || 0)}<span className="text-sm font-semibold text-oliva-oscuro/60"> / {fmtKm(semana?.plan || 0)} km</span></p>
        </div>
        <div className="tarjeta">
          <p className="text-xs text-oliva-oscuro/70">{t('car.salidasTotal')}</p>
          <p className="mt-1 text-2xl font-bold text-bosque">{runs.length}</p>
        </div>
      </div>

      {proxima && (
        <section className="space-y-2">
          <h2 className="text-lg text-bosque">{t('car.proximaClave')}</h2>
          <button className="tarjeta block w-full text-left" onClick={() => onAbrir(proxima.s.date)}>
            <div className="flex items-center justify-between gap-2">
              <ChipTipo plan={plan} tipo={proxima.s.type}>{proxima.s.typeLabel}</ChipTipo>
              <span className="text-xs font-semibold text-oliva-oscuro/70">
                {fechaCorta(idioma, proxima.dia)} · {t('car.enDias', { n: diasEntre(hoy, proxima.dia) })}
              </span>
            </div>
            <p className="mt-2 font-bold text-bosque">{proxima.s.title}</p>
            {proxima.s.target && <p className="mt-0.5 text-sm" style={{ color: TERRACOTA }}>{proxima.s.target}</p>}
          </button>
        </section>
      )}
    </div>
  )
}

// ─────────────────────────────── Plan ────────────────────────────────────

function VistaPlan({ plan, estados, hoy, onAbrir }) {
  const { idioma, t } = useIdioma()
  const semanas = semanasPlan(plan)
  // Qué sesión cae en cada día (contando las movidas).
  const porDia = {}
  plan.sessions.forEach((s) => {
    const d = diaEfectivo(s, estados[s.date])
    ;(porDia[d] = porDia[d] || []).push(s)
  })

  return (
    <div className="space-y-4">
      <div className="tarjeta space-y-1.5 px-3">
        <div className="grid grid-cols-[2.5rem_repeat(7,1fr)] gap-1 text-center text-[11px] font-semibold text-oliva-oscuro/60">
          <span />
          {DIAS_CORTOS[idioma].map((d) => <span key={d}>{d}</span>)}
        </div>
        {semanas.map((sem) => (
          <div key={sem.lunes} className="grid grid-cols-[2.5rem_repeat(7,1fr)] items-center gap-1">
            <span className="text-xs font-bold text-bosque">S{sem.semana}</span>
            {sem.dias.map((d) => {
              const ses = porDia[d] || []
              const s = ses[0]
              const e = s && estados[s.date]
              const st = s ? estadoSesion(e) : null
              const esHoy = d === hoy
              return (
                <button
                  key={d}
                  disabled={!s}
                  onClick={() => s && onAbrir(s.date)}
                  aria-label={s ? `${fechaCorta(idioma, d)}: ${s.title}` : fechaCorta(idioma, d)}
                  className="relative flex aspect-square flex-col items-center justify-center rounded-lg text-[11px] font-semibold"
                  style={{
                    background: s ? plan.colors?.[s.type] : 'transparent',
                    color: TEXTO_CHIP,
                    opacity: st === 'saltada' ? 0.4 : d < hoy && st === 'pendiente' && s.type !== 'rest' ? 0.7 : 1,
                    outline: esHoy ? `2px solid ${TERRACOTA}` : 'none',
                    outlineOffset: 1,
                  }}
                >
                  <span className={st === 'saltada' ? 'line-through' : ''}>{fechaDe(d).getDate()}</span>
                  {st === 'hecha' && <span className="absolute -right-0.5 -top-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8px] text-white" style={{ background: PETROLEO }}>✓</span>}
                  {e?.movedTo && <span className="absolute -bottom-0.5 -left-0.5 text-[9px]" aria-hidden="true">↪</span>}
                  {ses.length > 1 && <span className="absolute bottom-0 right-0.5 text-[9px]">+{ses.length - 1}</span>}
                </button>
              )
            })}
          </div>
        ))}
        <div className="flex flex-wrap gap-1.5 pt-2">
          {['easy', 'quality', 'long', 'test', 'gym', 'rest', 'race'].map((tp) => <ChipTipo key={tp} plan={plan} tipo={tp} />)}
        </div>
      </div>

      <section className="tarjeta space-y-3">
        <h2 className="text-lg text-bosque">{t('car.guia')}</h2>
        <ul className="space-y-2 text-sm text-oliva-oscuro">
          {(plan.rules || []).map((r, i) => <li key={i} className="flex gap-2"><span style={{ color: TERRACOTA }}>•</span><span>{r}</span></li>)}
        </ul>
        <h3 className="pt-2 font-bold text-bosque">{t('car.zonas')}</h3>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {Object.entries(plan.zones || {}).map(([k, z]) => (
            <div key={k} className="rounded-2xl bg-crema-oscuro px-3 py-2 text-oliva-oscuro">
              <p className="font-bold text-bosque">{t(`car.zona.${k}`)}</p>
              {z.hrMax && <p>FC ≤{z.hrMax}</p>}
              {z.hr && <p>FC {z.hr[0]}-{z.hr[1]}</p>}
              {z.paceSecPerKm && <p>{fmtRitmo(z.paceSecPerKm[0])}{z.paceSecPerKm[1] !== z.paceSecPerKm[0] ? `-${fmtRitmo(z.paceSecPerKm[1])}` : ''}/km</p>}
            </div>
          ))}
        </div>
        <h3 className="pt-2 font-bold text-bosque">{t('car.tests')}</h3>
        <ul className="space-y-1.5 text-sm text-oliva-oscuro">
          {(plan.tests || []).map((x) => (
            <li key={x.date}>
              <b>{fechaCorta(idioma, x.date)} · {x.distanceKm}K</b> — {t('car.testOk', { t: fmtDuracion(x.onTrackIfSecLte) })}
              {x.fallbackIfSecLte && <> · {t('car.testPlanB', { t: fmtDuracion(x.fallbackIfSecLte), plan: x.fallbackGoal })}</>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function DetalleSesion({ plan, sesion, estado, runs, onCambiar, onRun }) {
  const { idioma, t } = useIdioma()
  const st = estadoSesion(estado)
  const [mover, setMover] = useState(false)
  const [nuevoDia, setNuevoDia] = useState(diaEfectivo(sesion, estado))
  const [notas, setNotas] = useState(estado?.notes || '')
  const run = estado?.runId && runs.find((r) => r.id === estado.runId)
  const km = kmPlanificados(sesion, plan)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ChipTipo plan={plan} tipo={sesion.type}>{sesion.typeLabel}</ChipTipo>
        <span className="text-xs text-oliva-oscuro/70">{t('car.semana', { n: sesion.week })}</span>
        <span className="text-xs font-semibold text-bosque">{t(`car.estado.${st}`)}</span>
      </div>
      <div>
        <p className="text-lg font-bold leading-snug text-bosque">{sesion.title}</p>
        {sesion.target && <p className="mt-1 font-semibold" style={{ color: TERRACOTA }}>{sesion.target}</p>}
        {km > 0 && <p className="mt-1 text-sm text-oliva-oscuro/70">{t('car.kmAprox', { km: fmtKm(km) })}</p>}
        {estado?.movedTo && <p className="mt-1 text-sm text-oliva-oscuro/70">{t('car.movidaDesde', { fecha: fechaCorta(idioma, sesion.date) })}</p>}
      </div>

      {run && (
        <button onClick={() => onRun(run.id)} className="flex w-full items-center justify-between rounded-2xl bg-crema-oscuro px-3 py-2.5 text-sm text-oliva-oscuro">
          <span>🏃 {fmtKm(run.distanceKm)} km · {fmtRitmo(ritmoMovimiento(run))}/km · {run.avgHr} ppm</span>
          <span aria-hidden="true">›</span>
        </button>
      )}

      <div className="grid grid-cols-2 gap-2">
        {st === 'hecha' ? (
          <button className="btn btn-secundario" onClick={() => onCambiar({ done: false })}>{t('car.desmarcar')}</button>
        ) : (
          <button className="btn btn-primario" onClick={() => onCambiar({ done: true })}>✓ {t('car.hecho')}</button>
        )}
        {st === 'saltada' ? (
          <button className="btn btn-secundario" onClick={() => onCambiar({ skipped: false })}>{t('car.recuperar')}</button>
        ) : (
          <button className="btn btn-secundario" onClick={() => onCambiar({ skipped: true })} disabled={st === 'hecha'}>⏭️ {t('car.saltar')}</button>
        )}
      </div>
      {CARRERA_DA_PUNTOS && PUNTOS_SESION[sesion.type] > 0 && !estado?.puntosDados && st !== 'hecha' && (
        <p className="-mt-2 text-center text-xs text-oliva-oscuro/60">{t('car.daPuntos', { n: PUNTOS_SESION[sesion.type] })}</p>
      )}

      {mover ? (
        <div className="flex gap-2">
          <input type="date" className="input flex-1" value={nuevoDia} min={sumarDias(sesion.date, -7)} max={plan.raceDate} onChange={(e) => setNuevoDia(e.target.value)} />
          <button
            className="btn btn-primario"
            disabled={!nuevoDia}
            onClick={() => { onCambiar({ movedTo: nuevoDia === sesion.date ? null : nuevoDia }); setMover(false) }}
          >
            {t('car.mover')}
          </button>
        </div>
      ) : (
        <button className="btn btn-fantasma w-full" onClick={() => setMover(true)}>📅 {t('car.moverA')}</button>
      )}

      <div>
        <label className="text-sm font-semibold text-bosque" htmlFor="notas-sesion">{t('car.notas')}</label>
        <textarea
          id="notas-sesion"
          className="input mt-1 min-h-[4.5rem] w-full"
          value={notas}
          onChange={(e) => setNotas(e.target.value)}
          onBlur={() => notas !== (estado?.notes || '') && onCambiar({ notes: notas })}
          placeholder={t('car.notasPh')}
        />
      </div>
    </div>
  )
}

// ────────────────────────────── Salidas ──────────────────────────────────

function VistaSalidas({ plan, runs, onAbrir }) {
  const { idioma, t } = useIdioma()
  if (!runs.length) return <Vacio emoji="👟" titulo={t('car.sinSalidas')} texto={t('car.sinSalidasTexto')} />
  return (
    <div className="space-y-2.5">
      {runs.map((r) => {
        const tipo = tipoDeRun(r, plan)
        const c = cumplimiento(r, plan)
        return (
          <button key={r.id} onClick={() => onAbrir(r.id)} className="tarjeta flex w-full items-center gap-3 text-left">
            <div className="w-12 shrink-0 text-center">
              <p className="text-lg font-bold leading-none text-bosque">{fechaDe(r.id.slice(0, 10)).getDate()}</p>
              <p className="text-xs text-oliva-oscuro/70">{MESES_CORTO[idioma][fechaDe(r.id.slice(0, 10)).getMonth()]}</p>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <ChipTipo plan={plan} tipo={tipo} />
                {c.ok === true && <span className="text-sm" title={t('car.cumple')}>✅</span>}
                {c.ok === false && <span className="text-sm" title={t('car.noCumple')}>⚠️</span>}
              </div>
              <p className="mt-1 text-sm font-semibold text-bosque">
                {fmtKm(r.distanceKm)} km · {fmtRitmo(ritmoMovimiento(r))}/km · ♥ {r.avgHr}
              </p>
            </div>
            <span className="text-oliva-oscuro/50" aria-hidden="true">›</span>
          </button>
        )
      })}
    </div>
  )
}

function Dato({ etiqueta, valor, sub }) {
  return (
    <div className="rounded-2xl bg-crema-oscuro px-3 py-2">
      <p className="text-[11px] text-oliva-oscuro/70">{etiqueta}</p>
      <p className="font-bold text-bosque">{valor}</p>
      {sub && <p className="text-[11px] text-oliva-oscuro/60">{sub}</p>}
    </div>
  )
}

function DetalleRun({ plan, run }) {
  const { t } = useIdioma()
  const tipo = tipoDeRun(run, plan)
  const c = cumplimiento(run, plan)
  const sesion = run.planSessionId && plan.sessions.find((s) => s.id === run.planSessionId)
  const splits = run.splitsSecPerKm || []
  // Referencia de ritmo para pintar las barras: el rango de la zona del tipo.
  const zona = plan.zones?.[tipo === 'quality' || tipo === 'test' || tipo === 'race' ? 'race' : tipo] || null
  // Escala de las barras: del km más lento (+30 s) al más rápido (−30 s).
  const lento = Math.max(...splits, 1) + 30
  const rapido = Math.min(...splits, lento) - 30

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ChipTipo plan={plan} tipo={tipo} />
        {sesion && <span className="text-sm text-oliva-oscuro">{sesion.title}</span>}
      </div>
      {c.ok !== null && c.ok !== undefined && (
        <div className="rounded-2xl px-3 py-2 text-sm font-semibold" style={{ background: c.ok ? '#dcf1da' : '#fde3c8', color: TEXTO_CHIP }}>
          {c.ok ? '✅' : '⚠️'} {t(c.motivo, c.valores)}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <Dato etiqueta={t('car.distancia')} valor={`${fmtKm(run.distanceKm)} km`} />
        <Dato etiqueta={t('car.tiempo')} valor={fmtDuracion(run.durationSec)} />
        <Dato etiqueta={t('car.ritmoMov')} valor={`${fmtRitmo(ritmoMovimiento(run))}`} sub={t('car.ritmoMedio', { r: fmtRitmo(ritmoMedio(run)) })} />
        <Dato etiqueta={t('car.fc')} valor={`${run.avgHr} / ${run.maxHr}`} sub={t('car.mediaMax')} />
        <Dato etiqueta={t('car.cadencia')} valor={run.avgCadence ?? '–'} sub={`${run.avgStrideCm ?? '–'} cm`} />
        <Dato etiqueta={t('car.desnivel')} valor={`+${Math.round(run.elevGainM || 0)} m`} sub={`−${Math.round(run.elevLossM || 0)} m`} />
        <Dato etiqueta={t('car.eficiencia')} valor={eficiencia(run)?.toFixed(2) ?? '–'} sub="m/min ÷ ppm" />
        <Dato etiqueta={t('car.latidosKm')} valor={Math.round(latidosKm(run) || 0) || '–'} />
        <Dato etiqueta={t('car.recuperacion')} valor={run.recoveryHr?.drop1min ? `−${run.recoveryHr.drop1min}` : run.recoveryHr?.drop1min ?? '–'} sub={`VO2 ${run.vo2maxEstimate ?? '–'}`} />
      </div>

      {splits.length > 0 && (
        <section>
          <h3 className="mb-2 font-bold text-bosque">{t('car.splits')}</h3>
          <div className="space-y-1.5">
            {splits.map((s, i) => {
              // Sin zona (salida libre) todas van en petróleo.
              const enZona = !zona?.paceSecPerKm || (s >= zona.paceSecPerKm[0] - 5 && s <= zona.paceSecPerKm[1] + 5)
              return (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-6 text-right font-semibold text-oliva-oscuro/70">{i + 1}</span>
                  <div className="h-5 flex-1 overflow-hidden rounded-md bg-crema-oscuro">
                    {/* Más larga = más rápido */}
                    <div className="h-full rounded-md" style={{ width: `${Math.max(8, ((lento - s) / (lento - rapido)) * 100)}%`, background: enZona ? PETROLEO : TERRACOTA }} />
                  </div>
                  <span className="w-10 font-semibold text-bosque">{fmtRitmo(s)}</span>
                </div>
              )
            })}
            {run.remainder?.km > 0 && (
              <div className="flex items-center gap-2 text-xs text-oliva-oscuro/60">
                <span className="w-6 text-right">+{fmtKm(run.remainder.km)}</span>
                <span className="flex-1">{t('car.resto', { t: fmtDuracion(run.remainder.durationSec), r: fmtRitmo(run.remainder.durationSec / run.remainder.km) })}</span>
              </div>
            )}
          </div>
          {zona?.paceSecPerKm && (
            <p className="mt-2 text-[11px] text-oliva-oscuro/60">
              <span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: PETROLEO }} />{t('car.enZona', { r: `${fmtRitmo(zona.paceSecPerKm[0])}-${fmtRitmo(zona.paceSecPerKm[1])}` })}
              <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: TERRACOTA }} />{t('car.fueraZona')}
            </p>
          )}
        </section>
      )}

      {run.notes && (
        <section>
          <h3 className="mb-1 font-bold text-bosque">{t('car.analisis')}</h3>
          <p className="whitespace-pre-line text-sm text-oliva-oscuro">{run.notes}</p>
        </section>
      )}
    </div>
  )
}

// ────────────────────────────── Progreso ─────────────────────────────────

function Grafica({ titulo, ayuda, children }) {
  return (
    <section className="tarjeta">
      <h2 className="text-base font-bold text-bosque">{titulo}</h2>
      {ayuda && <p className="mb-2 text-xs text-oliva-oscuro/70">{ayuda}</p>}
      {children}
    </section>
  )
}

function VistaProgreso({ plan, estados, runs }) {
  const { idioma, t } = useIdioma()
  const { theme } = useTheme()
  const g = GRAFICO[theme] || GRAFICO.night
  const semanas = kmSemanales(runs, plan, estados).map((f) => ({ ...f, nombre: f.semana ? `S${f.semana}` : fechaCorta(idioma, f.lunes) }))
  const serie = seriesProgreso(runs, plan).map((p) => ({ ...p, nombre: fechaCorta(idioma, p.fecha) }))
  const suave = cumplimientoSuave(runs, plan)
  const preds = predicciones(runs, plan)
  const meta = plan.goal?.timeSec || 7200
  const ejes = {
    x: { dataKey: 'nombre', tick: { fontSize: 10, fill: g.tick }, axisLine: false, tickLine: false },
    y: { tick: { fontSize: 10, fill: g.tick }, axisLine: false, tickLine: false, width: 36 },
  }
  const tip = { contentStyle: { borderRadius: 12, border: `1px solid ${g.tipBorder}`, backgroundColor: g.tipBg, color: g.tipText, fontSize: 12 } }
  const linea = (dataKey, nombre, dominio, decimales = 0) => (
    <ResponsiveContainer width="100%" height={170}>
      <LineChart data={serie.filter((p) => p[dataKey] != null)} margin={{ top: 6, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid stroke={g.grid} vertical={false} />
        <XAxis {...ejes.x} />
        <YAxis {...ejes.y} domain={dominio || ['auto', 'auto']} tickFormatter={(v) => v.toFixed(decimales)} />
        <Tooltip {...tip} formatter={(v) => [v, nombre]} />
        <Line type="linear" dataKey={dataKey} name={nombre} stroke={g.linea} strokeWidth={2} dot={{ r: 4, fill: g.linea, stroke: g.tipBg, strokeWidth: 2 }} activeDot={{ r: 6 }} />
      </LineChart>
    </ResponsiveContainer>
  )

  return (
    <div className="space-y-4">
      {/* Predicción de media maratón (Riegel) */}
      <section className="tarjeta">
        <h2 className="text-base font-bold text-bosque">{t('car.prediccion')}</h2>
        <p className="mb-3 text-xs text-oliva-oscuro/70">{t('car.prediccionAyuda')}</p>
        {preds.length === 0 ? (
          <p className="text-sm text-oliva-oscuro">{t('car.sinTests', { fechas: (plan.tests || []).map((x) => fechaCorta(idioma, x.date)).join(' · ') })}</p>
        ) : (
          <div className="space-y-2">
            {preds.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-2xl bg-crema-oscuro px-3 py-2">
                <span className="text-sm text-oliva-oscuro">{fechaCorta(idioma, p.fecha)} · {fmtKm(p.distanciaKm)} km en {fmtDuracion(p.tiempoSec)}</span>
                <span className="text-lg font-bold" style={{ color: p.prediccionSec <= meta ? PETROLEO : TERRACOTA }}>
                  {fmtDuracion(p.prediccionSec)} {p.prediccionSec <= meta ? '✓' : ''}
                </span>
              </div>
            ))}
          </div>
        )}
        <p className="mt-2 text-xs text-oliva-oscuro/60">{t('car.meta', { t: fmtDuracion(meta) })}</p>
      </section>

      <Grafica titulo={t('car.gKm')} ayuda={t('car.gKmAyuda')}>
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={semanas} margin={{ top: 6, right: 4, left: -8, bottom: 0 }} barGap={2}>
            <CartesianGrid stroke={g.grid} vertical={false} />
            <XAxis {...ejes.x} interval={0} angle={semanas.length > 10 ? -40 : 0} textAnchor={semanas.length > 10 ? 'end' : 'middle'} height={semanas.length > 10 ? 40 : 24} />
            <YAxis {...ejes.y} />
            <Tooltip {...tip} cursor={{ fill: g.grid, opacity: 0.5 }} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            <Bar dataKey="plan" name={t('car.planificados')} fill={g.plan} radius={[4, 4, 0, 0]} />
            <Bar dataKey="real" name={t('car.reales')} fill={g.linea} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Grafica>

      <Grafica titulo={t('car.gEficiencia')} ayuda={t('car.gEficienciaAyuda')}>{linea('eficiencia', t('car.eficiencia'), null, 2)}</Grafica>
      <Grafica titulo={t('car.gLatidos')} ayuda={t('car.gLatidosAyuda')}>{linea('latidosKm', t('car.latidosKm'))}</Grafica>

      <div className="tarjeta flex items-center gap-4">
        <p className="text-3xl font-bold" style={{ color: suave.pct == null ? undefined : suave.pct >= 80 ? PETROLEO : TERRACOTA }}>
          {suave.pct == null ? '–' : `${suave.pct}%`}
        </p>
        <div>
          <p className="font-bold text-bosque">{t('car.gSuave')}</p>
          <p className="text-xs text-oliva-oscuro/70">{t('car.gSuaveAyuda', { d: suave.dentro, n: suave.total, lim: plan.zones?.easy?.hrMax || 150 })}</p>
        </div>
      </div>

      <Grafica titulo={t('car.gCadencia')} ayuda={t('car.gCadenciaAyuda')}>
        <ResponsiveContainer width="100%" height={170}>
          <LineChart data={serie.filter((p) => p.cadencia)} margin={{ top: 6, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid stroke={g.grid} vertical={false} />
            <XAxis {...ejes.x} />
            <YAxis {...ejes.y} domain={[100, 180]} />
            <Tooltip {...tip} />
            <ReferenceLine y={160} stroke={TERRACOTA} strokeDasharray="4 4" />
            <Line type="linear" dataKey="cadencia" name={t('car.cadencia')} stroke={g.linea} strokeWidth={2} dot={{ r: 4, fill: g.linea, stroke: g.tipBg, strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </Grafica>
      <Grafica titulo={t('car.gRecuperacion')} ayuda={t('car.gRecuperacionAyuda')}>{linea('recuperacion', t('car.recuperacion'))}</Grafica>
      <Grafica titulo={t('car.gVo2')}>{linea('vo2', 'VO2máx')}</Grafica>
      <p className="px-1 text-xs text-oliva-oscuro/60">{t('car.avisoZonas')}</p>
    </div>
  )
}
