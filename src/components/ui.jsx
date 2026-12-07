// Componentes de UI reutilizables y pequeños iconos SVG.
import { useIdioma } from '../context/IdiomaContext'

export function Cargando({ texto }) {
  const { t } = useIdioma()
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 text-oliva-oscuro">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-salvia/40 border-t-oliva" />
      <p className="font-bold">{texto || t('common.cargando')}</p>
    </div>
  )
}

export function Avatar({ icono, nombre, size = 'md', activo = false }) {
  const sizes = {
    sm: 'h-8 w-8 text-lg',
    md: 'h-11 w-11 text-2xl',
    lg: 'h-16 w-16 text-4xl',
    xl: 'h-24 w-24 text-6xl',
  }
  return (
    <div
      title={nombre}
      className={`flex shrink-0 items-center justify-center rounded-full bg-salvia-claro/60 ${
        sizes[size]
      } ${activo ? 'ring-4 ring-oliva' : ''}`}
    >
      <span>{icono || '🙂'}</span>
    </div>
  )
}

// `alto="fijo"` reserva siempre el mismo alto en vez de ajustarse al contenido,
// y deja que sea el hijo quien scrollee. Es para los modales cuyo contenido
// encoge mientras se escribe (un buscador que va filtrando): al ser una hoja
// anclada abajo, encogerse arrastra los controles hacia el borde inferior, que
// en móvil es justo donde está el teclado. Con alto fijo, lo que se pone arriba
// se queda arriba.
export function Modal({ abierto, onCerrar, titulo, children, alto }) {
  if (!abierto) return null
  const fijo = alto === 'fijo'
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      onClick={onCerrar}
    >
      <div
        className={`fade-in w-full max-w-md rounded-t-3xl bg-crema-claro p-5 shadow-tarjeta sm:rounded-3xl ${
          fijo
            ? 'flex h-[80dvh] flex-col overflow-hidden sm:h-[min(80dvh,36rem)]'
            : 'max-h-[90vh] overflow-y-auto'
        }`}
        style={{ paddingBottom: 'calc(1.25rem + var(--safe-bottom))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-12 shrink-0 rounded-full bg-crema-oscuro sm:hidden" />
        {titulo && <h2 className="mb-4 shrink-0 text-xl font-bold text-bosque">{titulo}</h2>}
        {fijo ? <div className="flex min-h-0 flex-1 flex-col">{children}</div> : children}
      </div>
    </div>
  )
}

// Sección plegable. Sin recuadro: solo una línea de separación, para que la
// lista de ajustes se lea de un vistazo. La cabecera enseña el título y un
// resumen de lo que hay dentro, para decidir si merece la pena abrirla.
// `abierto`/`onToggle` vienen de fuera: así quien la usa decide si solo puede
// haber una abierta a la vez (acordeón) o varias.
export function Desplegable({ titulo, resumen, abierto, onToggle, children }) {
  return (
    <section className="border-b border-borde/15">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={abierto}
        className="flex w-full items-center gap-3 py-3.5 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-bosque">{titulo}</span>
          {resumen && <span className="mt-0.5 block truncate text-xs text-oliva-oscuro/70">{resumen}</span>}
        </span>
        <IconoFlecha
          dir={abierto ? 'up' : 'down'}
          className="h-5 w-5 shrink-0 text-oliva-oscuro/50"
        />
      </button>
      {abierto && <div className="fade-in pb-4">{children}</div>}
    </section>
  )
}

// Bloque de carga reutilizable. `className` define forma/tamaño (alto, ancho, radio).
export function Skeleton({ className = 'h-4 w-full' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

// Skeleton con forma de tarjeta, para listas mientras llegan los datos de Firestore.
export function SkeletonTarjetas({ filas = 3 }) {
  const { t } = useIdioma()
  return (
    <div className="space-y-3" aria-busy="true" aria-label={t('common.cargando')}>
      {Array.from({ length: filas }).map((_, i) => (
        <div key={i} className="tarjeta flex items-center gap-3">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/3 rounded-lg" />
            <Skeleton className="h-3 w-1/3 rounded-lg" />
          </div>
          <Skeleton className="h-9 w-20 rounded-2xl" />
        </div>
      ))}
    </div>
  )
}

export function Vacio({ emoji = '🌱', titulo, texto }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl2 bg-crema-claro/60 px-6 py-12 text-center">
      <span className="text-5xl">{emoji}</span>
      <p className="text-lg font-bold text-bosque">{titulo}</p>
      {texto && <p className="text-sm text-oliva-oscuro/80">{texto}</p>}
    </div>
  )
}

// Una fila del histórico de movimientos de puntos (tareas ganadas y canjes).
// `mov` = { tipo:'tarea'|'canje', concepto, icono, puntos (con signo), fecha }.
export function MovimientoRow({ mov, quien }) {
  const { idioma } = useIdioma()
  const puntos = mov.puntos || 0
  const positivo = puntos >= 0
  const icono = mov.tipo === 'canje' || mov.tipo === 'carrera' ? (mov.icono || '🎁') : '✅'
  const fecha = mov.fecha?.toDate?.()
  const locale = idioma === 'ca' ? 'ca-ES' : 'es-ES'
  const cuando = fecha
    ? `${fecha.toLocaleDateString(locale, { day: 'numeric', month: 'short' })} · ${fecha.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}`
    : ''
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-crema-claro/60 px-3 py-2.5">
      <span className="text-2xl">{icono}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-bosque">
          {quien?.icono || '🙂'} {quien?.nombre || '—'} · {mov.concepto || '—'}
        </p>
        {cuando && <p className="text-xs text-oliva-oscuro/50">{cuando}</p>}
      </div>
      <span className={`shrink-0 text-sm font-extrabold ${positivo ? 'text-oliva' : 'text-marron'}`}>
        {positivo ? '+' : ''}{puntos}
      </span>
    </div>
  )
}

// ─── Iconos (SVG con currentColor) ───
const ic = 'h-6 w-6'
export function IconoTareas({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  )
}
export function IconoCampana({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  )
}
export function IconoCasa({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      {/* Casa rellena; la puerta es un hueco (fill-rule evenodd) */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.5 2.5 10.25V20a2 2 0 0 0 2 2H19.5a2 2 0 0 0 2-2v-9.75L12 2.5Zm-1.5 19.5V15a1.5 1.5 0 0 1 3 0v7h-3Z"
      />
    </svg>
  )
}
export function IconoCompra({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="21" r="1" />
      <circle cx="20" cy="21" r="1" />
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
    </svg>
  )
}
export function IconoGym({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.5 6.5l11 11" />
      <path d="M21 21l-1-1" />
      <path d="M3 3l1 1" />
      <path d="M18 22l4-4" />
      <path d="M2 6l4-4" />
      <path d="M3 10l7-7" />
      <path d="M14 21l7-7" />
    </svg>
  )
}
export function IconoRegalo({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 12 20 22 4 22 4 12" />
      <rect x="2" y="7" width="20" height="5" />
      <line x1="12" y1="22" x2="12" y2="7" />
      <path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" />
      <path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" />
    </svg>
  )
}
export function IconoAjustes({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  )
}
export function IconoSol({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  )
}
export function IconoLuna({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  )
}
export function IconoMas({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  )
}
export function IconoFlecha({ className = ic, dir = 'left' }) {
  const d = {
    left: 'M15 18l-6-6 6-6',
    right: 'M9 18l6-6-6-6',
    up: 'M18 15l-6-6-6 6',
    down: 'M6 9l6 6 6-6',
  }[dir]
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  )
}
export function IconoPapelera({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  )
}
export function IconoProyectos({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <rect x="9" y="3" width="6" height="4" rx="1" />
      <path d="M9 12h6M9 16h4" />
    </svg>
  )
}
export function IconoEnlace({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  )
}
export function IconoCalendario({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  )
}
export function IconoCandado({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  )
}
export function IconoAlarma({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2 2" />
      <path d="M5 3 2 6" />
      <path d="M22 6l-3-3" />
      <path d="M6 19l-2 2" />
      <path d="M18 19l2 2" />
    </svg>
  )
}
export function IconoDieta({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {/* Tenedor y cuchillo */}
      <path d="M7 2v7a3 3 0 0 1-6 0V2" />
      <path d="M4 2v20" />
      <path d="M18 2c-1.7 1.2-3 3.4-3 5.8 0 2 1.2 3.6 3 4.2V2Z" />
      <path d="M18 12v10" />
    </svg>
  )
}
export function IconoPuntos({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  )
}
export function IconoHistorial({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3v5h5" />
      <path d="M3.05 13A9 9 0 1 0 6 5.3L3 8" />
      <path d="M12 7v5l4 2" />
    </svg>
  )
}
export function IconoEstrella({ className = ic, relleno = false }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={relleno ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 3.5l2.6 5.3 5.9.9-4.2 4.1 1 5.8-5.3-2.8-5.3 2.8 1-5.8L3.5 9.7l5.9-.9z" />
    </svg>
  )
}

// Icono de una sección por su id. Centraliza el mapa para que la barra, la
// hoja de "Más" y Ajustes no repitan la lista.
// Espada (módulo Misiones).
export function IconoEspada({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
      <path d="m13 19 6-6M16 16l4 4M19 21l2-2" />
    </svg>
  )
}

// Zapatilla (módulo Carrera).
export function IconoCarrera({ className = ic }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="14" cy="4" r="2" />
      <path d="M8 21l3-6 3 2v5" />
      <path d="M6 12l3-4 4 1 3 4 3 1" />
      <path d="M11 15l2-5" />
    </svg>
  )
}

const ICONOS_MODULO = {
  carrera: IconoCarrera,
  misiones: IconoEspada,
  tareas: IconoCasa,
  compra: IconoCompra,
  dietas: IconoDieta,
  calendario: IconoCalendario,
  gym: IconoGym,
  proyectos: IconoProyectos,
  recordatorios: IconoAlarma,
  marketplace: IconoRegalo,
}
export function IconoModulo({ id, className = ic }) {
  const Icono = ICONOS_MODULO[id] || IconoPuntos
  return <Icono className={className} />
}
