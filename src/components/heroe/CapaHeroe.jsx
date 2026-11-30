import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../context/AppContext'
import { useIdioma } from '../../context/IdiomaContext'
import { escucharHeroe, sonidos, vibrar } from '../../servicios/efectosHeroe'
import { OBJETO_POR_ID, RAREZAS, JEFES, RETO_POR_ID, hpMaxima } from '../../data/heroe'
import RetratoHeroe from './RetratoHeroe'
import Sprite, { TextoPixel } from './Sprite'

// Capa global (montada en App) que celebra lo que pasa al héroe: confeti,
// avisos flotantes, sonidos, vibración, destello rojo al recibir daño y las
// pantallas grandes de subir de nivel, caer y derrotar al jefe.

const COLORES_CONFETI = ['#F2C14E', '#E59C7E', '#5FC2A6', '#3E8FA3', '#F6D27E', '#9C6FB5']
const JEFE_POR_ID = Object.fromEntries(JEFES.map((j) => [j.id, j]))

function sinMovimiento() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

// ── Confeti en canvas (sin dependencias) ──
function useConfeti() {
  const canvasRef = useRef(null)
  const particulas = useRef([])
  const animando = useRef(false)

  function bucle() {
    const c = canvasRef.current
    if (!c) { animando.current = false; return }
    const g = c.getContext('2d')
    g.clearRect(0, 0, c.width, c.height)
    const dpr = window.devicePixelRatio || 1
    particulas.current = particulas.current.filter((p) => p.vida > 0)
    for (const p of particulas.current) {
      p.vx *= 0.985
      p.vy = p.vy * 0.985 + 0.32
      p.x += p.vx
      p.y += p.vy
      p.rot += p.vr
      p.vida -= 1
      g.save()
      g.globalAlpha = Math.min(1, p.vida / 30)
      g.translate(p.x * dpr, p.y * dpr)
      g.rotate(p.rot)
      g.fillStyle = p.color
      if (p.forma === 0) g.fillRect(-p.t * dpr, -p.t * 0.5 * dpr, p.t * 2 * dpr, p.t * dpr)
      else { g.beginPath(); g.arc(0, 0, p.t * 0.7 * dpr, 0, Math.PI * 2); g.fill() }
      g.restore()
    }
    if (particulas.current.length) requestAnimationFrame(bucle)
    else animando.current = false
  }

  function lanzar({ x, y, n = 40, fuerza = 9, colores = COLORES_CONFETI, abanico = Math.PI * 2 }) {
    if (sinMovimiento()) return
    const c = canvasRef.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    if (c.width !== window.innerWidth * dpr) {
      c.width = window.innerWidth * dpr
      c.height = window.innerHeight * dpr
    }
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * abanico
      const v = fuerza * (0.4 + Math.random() * 0.8)
      particulas.current.push({
        x, y,
        vx: Math.cos(ang) * v,
        vy: Math.sin(ang) * v,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 0.4,
        t: 3 + Math.random() * 4,
        color: colores[Math.floor(Math.random() * colores.length)],
        forma: Math.random() < 0.6 ? 0 : 1,
        vida: 70 + Math.random() * 50,
      })
    }
    if (!animando.current) {
      animando.current = true
      requestAnimationFrame(bucle)
    }
  }

  // Lluvia desde arriba a todo lo ancho (subir de nivel, jefe derrotado).
  function lluvia(n = 140) {
    const w = window.innerWidth
    for (let i = 0; i < 5; i++) {
      setTimeout(() => lanzar({ x: (w / 6) * (i + 1), y: window.innerHeight * 0.35, n: Math.round(n / 5), fuerza: 14, abanico: Math.PI * 0.9 }), i * 90)
    }
  }

  return { canvasRef, lanzar, lluvia }
}

function temblar() {
  if (sinMovimiento()) return
  const raiz = document.getElementById('root')
  if (!raiz) return
  raiz.classList.remove('temblor')
  void raiz.offsetWidth // reinicia la animación
  raiz.classList.add('temblor')
  setTimeout(() => raiz.classList.remove('temblor'), 450)
}

export default function CapaHeroe() {
  const { t } = useIdioma()
  const { usuario } = useApp()
  const { canvasRef, lanzar, lluvia } = useConfeti()
  const [avisos, setAvisos] = useState([]) // toasts flotantes
  const [grandes, setGrandes] = useState([]) // cola de pantallas grandes
  const [flash, setFlash] = useState(0)
  const tRef = useRef(t)
  tRef.current = t

  useEffect(() => {
    let seq = 0
    function avisar(texto, estilo = 'oro', retraso = 0) {
      const id = ++seq + '-' + Date.now()
      setTimeout(() => {
        setAvisos((a) => [...a.slice(-4), { id, texto, estilo }])
        setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), 2600)
      }, retraso)
    }

    return escucharHeroe((eventos, origen) => {
      const t = tRef.current
      const o = origen || { x: window.innerWidth / 2, y: window.innerHeight * 0.45 }
      let r = 0 // retraso escalonado entre avisos: se leen como una secuencia
      const paso = () => (r += 260)
      const combo = eventos.find((e) => e.tipo === 'combo')?.n || 1
      const danos = eventos.filter((e) => e.tipo === 'dano')
      const nuevosGrandes = []

      for (const e of eventos) {
        switch (e.tipo) {
          case 'xp':
            sonidos.completar(combo)
            vibrar(25)
            lanzar({ x: o.x, y: o.y, n: 28 + combo * 8 })
            avisar(`+${e.n} XP · +${e.oro} 🪙${e.mult > 1 ? `  ×${e.mult}` : ''}`, 'oro', 0)
            break
          case 'critico':
            sonidos.critico()
            vibrar([30, 40, 30])
            setTimeout(() => lanzar({ x: o.x, y: o.y, n: 60, fuerza: 13 }), 200)
            avisar(t('heroe.critico'), 'critico', paso())
            break
          case 'combo':
            avisar(t('heroe.comboN', { n: e.n }), 'combo', paso())
            break
          case 'racha':
            if (e.n > 1) avisar(t('heroe.rachaN', { n: e.n }), 'combo', paso())
            break
          case 'botin': {
            const ob = OBJETO_POR_ID[e.objeto]
            sonidos.botin()
            setTimeout(() => lanzar({ x: o.x, y: o.y, n: 50, colores: [RAREZAS[e.rareza].color, '#F2C14E', '#FFFFFF'] }), 300)
            avisar(t('heroe.botin', { emoji: ob.emoji, nombre: t('heroe.obj.' + ob.id), rareza: t('heroe.rareza.' + e.rareza) }), 'botin', paso())
            break
          }
          case 'botinOro':
            sonidos.botin()
            avisar(t('heroe.botinOro', { n: e.n }), 'botin', paso())
            break
          case 'reto':
            sonidos.reto()
            avisar(t('heroe.retoHecho', { reto: t('heroe.reto.' + e.reto, { meta: RETO_POR_ID[e.reto]?.meta }) }), 'reto', paso())
            break
          case 'retosTodos':
            avisar(t('heroe.retosTodos'), 'reto', paso())
            break
          case 'jefeDano':
            sonidos.jefe()
            if (!eventos.some((x) => x.tipo === 'jefeDerrotado')) avisar(t('heroe.jefeDano', { n: e.n }), 'jefe', paso())
            break
          case 'jefeDerrotado':
            nuevosGrandes.push({ tipo: 'jefe', jefe: e.jefe, xp: e.xp, oro: e.oro })
            break
          case 'jefeNuevo':
            avisar(t('heroe.jefeNuevo', { jefe: t('heroe.jefe.' + e.jefe) }), 'jefe', paso())
            break
          case 'nivel':
            nuevosGrandes.push({ tipo: 'nivel', nivel: e.nivel })
            break
          case 'dano':
            if (danos.length === 1) {
              avisar(`−${e.n} ❤️ · ${t('heroe.motivo.' + e.motivo)}${e.titulo ? `: ${e.titulo}` : ''}`, 'dano', paso())
            }
            break
          case 'muerte':
            nuevosGrandes.push({ tipo: 'muerte', ...e })
            break
          case 'rachaRota':
            avisar(t('heroe.rachaRota', { n: e.racha }), 'dano', paso())
            break
          case 'cura':
            avisar(`+${e.n} ❤️`, 'reto', 0)
            break
          case 'error':
            avisar(t('mis.errorGuardar'), 'dano', 0)
            break
          default:
        }
      }

      if (danos.length) {
        sonidos.dano()
        vibrar([90, 50, 90])
        temblar()
        setFlash(Date.now())
        // Varios golpes de golpe (al abrir la app tras días sin hacer nada):
        // un informe en vez de una ráfaga de avisos.
        if (danos.length > 1) nuevosGrandes.unshift({ tipo: 'informe', danos })
      }
      if (nuevosGrandes.some((g) => g.tipo === 'muerte')) sonidos.muerte()
      if (nuevosGrandes.some((g) => g.tipo === 'nivel' || g.tipo === 'jefe')) {
        setTimeout(() => {
          sonidos.nivel()
          vibrar([60, 40, 60, 40, 160])
          lluvia()
        }, 450)
      }
      if (nuevosGrandes.length) setTimeout(() => setGrandes((g) => [...g, ...nuevosGrandes]), 450)
    })
  }, [])

  const grande = grandes[0]
  const cerrar = () => setGrandes((g) => g.slice(1))
  const heroe = usuario?.heroe

  return (
    <>
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-[70] h-full w-full" aria-hidden="true" />

      {flash > 0 && <div key={flash} className="flash-dano pointer-events-none fixed inset-0 z-[65]" aria-hidden="true" />}

      <div
        className="pointer-events-none fixed inset-x-0 z-[66] flex flex-col items-center gap-1.5 px-4"
        style={{ top: 'calc(4.5rem + var(--safe-top))' }}
        aria-live="polite"
      >
        {avisos.map((a) => (
          <div key={a.id} className={`aviso-heroe aviso-${a.estilo} panel-pixel px-4 py-2 text-sm font-bold`}>
            <TextoPixel texto={a.texto} />
          </div>
        ))}
      </div>

      {grande && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-6" onClick={cerrar}>
          <div className="nivel-pop panel-pixel w-full max-w-xs bg-crema-claro p-6 text-center" onClick={(e) => e.stopPropagation()}>
            {grande.tipo === 'nivel' && (
              <>
                <div className="relative mx-auto mb-4 flex h-32 w-32 items-center justify-center">
                  <div className="rayos-heroe absolute inset-0 rounded-full" />
                  <RetratoHeroe icono={usuario?.icono} equipado={heroe?.equipado} tam={96} />
                </div>
                <p className="text-sm font-bold uppercase tracking-widest text-oliva">{t('heroe.subeNivel')}</p>
                <p className="font-pixel text-6xl text-bosque">{grande.nivel}</p>
                <p className="mt-2 text-sm text-oliva-oscuro">{t('heroe.subeNivelTexto', { hp: hpMaxima(grande.nivel) })}</p>
              </>
            )}
            {grande.tipo === 'jefe' && (
              <>
                <p className="mb-3 flex items-center justify-center gap-2"><Sprite id={grande.jefe} tam={72} /><Sprite id="golpe" tam={40} /></p>
                <p className="text-sm font-bold uppercase tracking-widest text-oliva">{t('heroe.jefeDerrotado')}</p>
                <p className="text-2xl font-bold text-bosque">{t('heroe.jefe.' + grande.jefe)}</p>
                <p className="mt-2 text-sm text-oliva-oscuro"><TextoPixel texto={`+${grande.xp} XP · +${grande.oro} 🪙 · 🎁`} /></p>
              </>
            )}
            {grande.tipo === 'muerte' && (
              <>
                <p className="mb-3 flex justify-center"><Sprite id="calavera" tam={72} /></p>
                <p className="text-2xl font-bold text-marron">{t('heroe.caido')}</p>
                <ul className="mt-3 space-y-1 text-sm text-oliva-oscuro">
                  {grande.rachaPerdida > 0 && <li>{t('heroe.caidoRacha', { n: grande.rachaPerdida })}</li>}
                  <li>{t('heroe.caidoXp', { n: grande.xpPerdida })}</li>
                  {grande.oroPerdido > 0 && <li>{t('heroe.caidoOro', { n: grande.oroPerdido })}</li>}
                </ul>
                <p className="mt-3 text-xs text-oliva-oscuro">{t('heroe.caidoTexto')}</p>
              </>
            )}
            {grande.tipo === 'informe' && (
              <>
                <p className="mb-3 flex justify-center"><Sprite id="corazonVacio" tam={56} /></p>
                <p className="text-xl font-bold text-marron">{t('heroe.informeTitulo')}</p>
                <ul className="mt-3 max-h-60 space-y-1.5 overflow-y-auto text-left text-sm">
                  {grande.danos.map((d, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span className="truncate text-bosque">
                        {t('heroe.motivo.' + d.motivo)}{d.titulo ? `: ${d.titulo}` : d.jefe ? `: ${t('heroe.jefe.' + d.jefe)}` : ''}
                      </span>
                      <span className="shrink-0 font-bold text-marron"><TextoPixel texto={`−${d.n} ❤️`} tam={12} /></span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 border-t border-borde pt-2 text-right text-sm font-bold text-marron">
                  {t('heroe.informeTotal', { n: grande.danos.reduce((s, d) => s + d.n, 0) })}
                </p>
              </>
            )}
            <button onClick={cerrar} className="btn btn-primario mt-5 w-full">
              {grande.tipo === 'muerte' || grande.tipo === 'informe' ? t('heroe.levantarse') : t('heroe.genial')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
