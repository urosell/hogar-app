import { OBJETO_POR_ID } from '../../data/heroe'
import Sprite from './Sprite'

// Retrato del héroe: el avatar del usuario dentro de un círculo con el color
// del aura equipada, el sombrero encima, el objeto de mano a la derecha y la
// mascota a sus pies. `tam` en px.
export default function RetratoHeroe({ icono, equipado = {}, tam = 88, herido = false, className = '' }) {
  const cabeza = OBJETO_POR_ID[equipado.cabeza]
  const mano = OBJETO_POR_ID[equipado.mano]
  const mascota = OBJETO_POR_ID[equipado.mascota]
  const aura = OBJETO_POR_ID[equipado.aura]
  const color = aura?.color || '#2E6575'
  const f = tam / 88 // factor de escala de los complementos
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: tam, height: tam }} aria-hidden="true">
      <div
        className={`absolute inset-0 rounded-[22%] ${aura ? 'aura-heroe' : ''}`}
        style={{
          background: `radial-gradient(circle at 50% 40%, ${color}EE, ${color}88 60%, ${color}33)`,
          boxShadow: `inset 0 0 0 ${Math.max(2, 3 * f)}px #1B1B2F, inset 0 0 0 ${Math.max(3, 5 * f)}px ${color}${aura ? `, 0 0 ${18 * f}px ${color}AA` : ''}`,
        }}
      />
      <span
        className={`absolute inset-0 flex items-center justify-center ${herido ? 'grayscale' : ''}`}
        style={{ fontSize: 46 * f, lineHeight: 1 }}
      >
        {icono || '🙂'}
      </span>
      {cabeza && (
        <span className="absolute left-1/2 -translate-x-1/2" style={{ top: -16 * f, lineHeight: 0 }}>
          <Sprite id={cabeza.id} tam={28 * f} />
        </span>
      )}
      {mano && (
        <span className="absolute" style={{ right: -10 * f, bottom: 4 * f, lineHeight: 0 }}>
          <Sprite id={mano.id} tam={30 * f} />
        </span>
      )}
      {mascota && (
        <span className="mascota-heroe absolute" style={{ left: -12 * f, bottom: -6 * f, lineHeight: 0 }}>
          <Sprite id={mascota.id} tam={26 * f} />
        </span>
      )}
    </div>
  )
}
