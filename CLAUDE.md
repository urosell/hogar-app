# hogar-app

PWA React + Vite + Tailwind + Firebase. Toda la lógica de Firestore va en `src/firebase/firebaseService.js`; los cálculos puros en `src/data/*.js`. Textos en `src/data/i18n.js` con dos bloques paralelos (ES y CA): cualquier clave nueva va en los dos. No reescribir ficheros fuente con PowerShell `Set-Content` (rompe los acentos).

## Módulo Carrera (media maratón)

- Datos en `data/running/` (**fuera de git**, el repo es público): `plan.json`, `runs.json`, `inbox/` (capturas por procesar), `processed/`, `.target.json` (destino del seed).
- Firestore, personal por `uid`: `hogares/{id}/carreraPlanes`, `carreraSesiones`, `carreraRuns`. Se sube con `node scripts/seed-running.cjs` (idempotente, `--dry-run` para simular).
- Para añadir una salida: comando `/run` (`.claude/commands/run.md`).
- Lógica pura: `src/data/carrera.js` (km planificados, eficiencia, latidos/km, Riegel). Página: `src/pages/Carrera.jsx`.

### Reglas del plan (Mitja Marató de Barcelona, 14 feb 2027, objetivo sub 2h)

- **Zonas buenas** (las de `plan.zones`; las zonas de Huawei están por defecto y NO se usan para conclusiones):
  - Suave: FC ≤150, 6:50-7:30/km. Si pasa de 150, frena; caminar solo si pasa de 160. Primeros 2 km a 7:15-7:30.
  - Larga: FC ≤155, 6:45-7:15/km. Tramos finales a ritmo objetivo cuando lo diga el plan.
  - Ritmo carrera: 5:35-5:40/km, FC 165-175.
- **Tests**: 5K el 31 dic (≤26:00 = en camino del sub 2h) · 10K el 24 ene (≤54:30 = sub 2h realista; ≤57:00 → objetivo 2:00-2:05 saliendo a 5:45).
- **Regla de la rodilla** (izquierda): dolor >3/10 o que empeora → parar; cambiar calidad por suave o descansar.
- **Días sin gimnasio**: ese día se hace el rodaje suave del viernes y el viernes se descansa. Piernas el siguiente día de gimnasio, nunca miércoles (al día siguiente hay series). Calidad y larga no se mueven. Gimnasio solo lu-ma-mi. Última sesión de piernas: 1 de febrero.
- Cadencia objetivo 160-170 pasos/min.
