# Módulo "Carrera" para Hogar app — spec para Claude Code

## Objetivo
Llevar a Hogar app el plan de la Mitja Marató de Barcelona (14 feb 2027, objetivo sub 2h) y el seguimiento de las salidas a correr, con análisis de progresión. Sustituye al Sheet actual como fuente de verdad.

Stack habitual: React + Vite + Tailwind + Firebase, tema oscuro con acento `#F5A623`. **Antes de nada, revisa cómo está montado el gym tracker existente** (estructura de Firestore, rutas, componentes, sistema de puntos) y sigue esas mismas convenciones.

## Archivos de entrada
- `plan.json` — plan completo: meta (carrera, objetivo, zonas, tests, reglas, colores por tipo) + 70 sesiones (una por día, 7 dic → 14 feb). `type` ∈ gym | easy | quality | long | test | optional | rest | race. Los textos están en catalán; se muestran tal cual.
- `runs.json` — 6 salidas ya registradas (16 oct → 7 dic), extraídas de capturas de Huawei Salud. Ritmos y duraciones en segundos.

Cópialos a `data/running/` en el repo.

## Modelo de datos (adaptar a las convenciones existentes)
- `runningPlans/{planId}` — meta del plan (todo `plan.json` salvo `sessions`).
- `runningPlans/{planId}/sessions/{YYYY-MM-DD}` — una sesión por día: `done`, `runId`, `skipped`, `movedTo`, `notes`.
- `runs/{runId}` — una salida (esquema de `runs.json`). `planSessionId` enlaza con la sesión del día.
- Solo el usuario ve y edita sus datos de carrera (no es compartido con la pareja salvo que se decida lo contrario).

Script `scripts/seed-running.js` (firebase-admin) que suba `plan.json` y `runs.json`. Idempotente: si ya existen, actualiza sin duplicar.

## Pantallas
1. **Hoy** — sesión del día (título, objetivo de ritmo/FC, color de tipo), botón "hecho", días que faltan para la carrera, y la próxima sesión clave (calidad o larga).
2. **Plan** — calendario de 10 semanas, una fila por semana, días coloreados por tipo (`plan.colors`). Tocar un día abre detalle, permite marcarlo hecho, saltarlo o moverlo a otro día. Mostrar `plan.rules` en una sección "Guía".
3. **Salidas** — lista de runs (fecha, km, ritmo, FC media, tipo de sesión). Detalle con splits por km en barras y comparación con el objetivo de la sesión (✓ si cumplió el límite de FC o el ritmo objetivo).
4. **Progreso** — gráficas (ver métricas abajo).

## Métricas
- **Km semanales**: reales vs. planificados (los planificados se estiman de la sesión: km explícitos o minutos ÷ 7:00/km).
- **Eficiencia aeróbica**: velocidad (m/min) ÷ FC media, solo en sesiones `easy` y `long`. Debe subir con las semanas. Es la métrica principal del plan.
- **Latidos por km**: FC media × ritmo (min/km). Debe bajar.
- **Cumplimiento de zona suave**: % de salidas `easy` con FC media ≤150.
- **Ritmo en movimiento**: calcular con los splits de km completos, excluyendo el `remainder` (que suele incluir caminar o parar).
- **Cadencia** y **VO2máx estimado**: tendencia.
- **Recuperación de FC**: `drop1min`, tendencia.
- **Predicción de media maratón**: con Riegel `T2 = T1 × (21,0975 / d1)^1,06` a partir de los tests (5K el 31 dic, 10K el 24 ene) y de cualquier salida marcada como test. Mostrar contra la línea de 2:00:00 y los umbrales de `plan.tests`.
- No usar las zonas de Huawei (`hrZoneMinutesHuawei`) para conclusiones: están configuradas por defecto. Las zonas buenas son las de `plan.zones`.

## Flujo para añadir una salida (lo más importante)
El usuario deja capturas de Huawei Salud en `data/running/inbox/` y te pide "procesa el run". Entonces:
1. Lee la imagen y extrae los campos del esquema de `runs.json` (distancia, duración, cadencia, zancada, FC media/máx, desnivel, splits por km, resto parcial, recuperación de FC, VO2máx). Comprueba que la suma de splits + resto ≈ duración total (±15 s); si no cuadra, pregunta.
2. Enlaza con la sesión del plan de esa fecha (`planSessionId`) y márcala hecha.
3. Añade la salida a `runs.json` y súbela a Firestore con el script.
4. Mueve la captura a `data/running/processed/`.
5. Escribe un análisis breve (3-5 líneas): ¿cumplió el objetivo de la sesión?, comparación con salidas similares (eficiencia, latidos/km), y una recomendación para la siguiente sesión. Guárdalo en `notes` del run.

Crea un comando `/run` en `.claude/commands/run.md` con estos pasos, y una sección en `CLAUDE.md` con las reglas del plan (zonas, tests, regla del genoll, regla de días sin gimnasio).

## Integración con lo existente
- Sesión de carrera completada → suma puntos igual que una sesión de gym (reutilizar el sistema de puntos y el marketplace).
- Los días `gym` del plan pueden enlazar con el gym tracker existente.

## Fuera de alcance por ahora
- Importación automática desde Huawei (no tiene API pública sencilla). Más adelante se puede probar Health Sync para exportar FIT/GPX y tener datos por segundo.
