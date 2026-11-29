import { memo } from 'react'
import { SPRITES, PALETA, rectangulos } from '../../data/sprites'
import { OBJETOS, ATRIBUTOS, JEFES } from '../../data/heroe'

// Colores del medallón según el rango.
const RANGO_COLOR = {
  bronce: ['#C98A4B', '#8A5A2B'],
  plata: ['#D5DEE1', '#8FA7AD'],
  oro: ['#F2C14E', '#C98A1E'],
  platino: ['#9FE0E6', '#4FA3AD'],
  diamante: ['#8EC5FF', '#3E7BC9'],
  leyenda: ['#D3A8FF', '#8A5BC9'],
}

// Objetos, atributos, jefes… → id del sprite (casi todos se llaman igual).
const ALIAS = { auraFuego: 'llama' }

export function idSprite(id) {
  return ALIAS[id] || id
}

export function tieneSprite(id) {
  return !!SPRITES[idSprite(id)]
}

// Pinta un sprite pixel-art. `tam` = alto en px (el ancho sale solo).
// `paleta` pisa colores concretos; `rango` colorea el medallón.
function SpriteBase({ id, tam = 20, paleta, rango, className = '', titulo, style }) {
  const filas = SPRITES[idSprite(id)]
  if (!filas) return null
  let pal = PALETA
  if (rango && RANGO_COLOR[rango]) pal = { ...pal, m: RANGO_COLOR[rango][0], M: RANGO_COLOR[rango][1] }
  if (paleta) pal = { ...pal, ...paleta }
  const w = Math.max(...filas.map((f) => f.length))
  const h = filas.length
  // El lado mayor mide `tam`. En tamaños grandes se redondea a píxeles enteros
  // para que todos los "píxeles" midan igual.
  let px = tam / Math.max(h, w)
  if (px >= 2) px = Math.round(px)
  return (
    <svg
      width={Math.round(w * px)}
      height={Math.round(h * px)}
      viewBox={`0 0 ${w} ${h}`}
      shapeRendering="crispEdges"
      className={`inline-block shrink-0 align-middle ${className}`}
      style={style}
      role={titulo ? 'img' : undefined}
      aria-label={titulo}
      aria-hidden={titulo ? undefined : true}
    >
      {rectangulos(filas, pal).map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  )
}

const Sprite = memo(SpriteBase)
export default Sprite

// Fila de corazones: cada corazón = 10 de vida (medio = 5).
export function Corazones({ hp, max, tam = 14, className = '' }) {
  const total = Math.ceil(max / 10)
  const items = []
  for (let i = 0; i < total; i++) {
    const resto = hp - i * 10
    items.push(resto >= 10 ? 'corazon' : resto >= 5 ? 'corazonMedio' : 'corazonVacio')
  }
  return (
    <div className={`flex flex-wrap gap-[2px] ${className}`} style={{ maxWidth: (tam + 4) * 10 }}>
      {items.map((id, i) => (
        <Sprite key={i} id={id} tam={tam} />
      ))}
    </div>
  )
}

// ── Texto con emojis → texto con sprites ──
// Los textos traducidos llevan emojis (🪙, ❤️, 🔥…). Aquí se cambian por su
// sprite al pintarlos, sin tocar las traducciones.
const EMOJI_SPRITE = {
  '🪙': 'moneda', '❤': 'corazon', '💔': 'corazonVacio', '⭐': 'estrella', '🔥': 'llama', '⚡': 'rayo',
  '🎁': 'cofre', '🎯': 'diana', '💀': 'calavera', '🏳': 'bandera', '⏳': 'reloj', '🧪': 'pocion',
  '🎒': 'mochila', '🏆': 'medalla', '💥': 'golpe', '✅': 'check', '💤': 'zzz', '⚔': 'espada', '🩸': 'corazonVacio',
}
for (const o of OBJETOS) if (!EMOJI_SPRITE[o.emoji.replace(/️/g, '')]) EMOJI_SPRITE[o.emoji.replace(/️/g, '')] = o.id
for (const [id, a] of Object.entries(ATRIBUTOS)) EMOJI_SPRITE[a.emoji.replace(/️/g, '')] = id
for (const j of JEFES) EMOJI_SPRITE[j.emoji.replace(/️/g, '')] = j.id
const RE_EMOJI = new RegExp(
  '(' + Object.keys(EMOJI_SPRITE).sort((a, b) => b.length - a.length).join('|') + ')',
  'gu'
)

export function TextoPixel({ texto, tam = 14 }) {
  if (texto == null) return null
  const partes = String(texto).replace(/️/g, '').split(RE_EMOJI)
  return (
    <>
      {partes.map((p, i) =>
        i % 2 === 1 ? (
          <Sprite key={i} id={EMOJI_SPRITE[p]} tam={tam} rango={p === '🏆' ? 'oro' : undefined} className="mx-[1px] -mt-[2px]" />
        ) : (
          p
        )
      )}
    </>
  )
}
