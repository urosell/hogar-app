// Sube el plan de carrera y las salidas a Firestore (módulo Carrera).
//
//   node scripts/seed-running.cjs            → sube plan.json y runs.json
//   node scripts/seed-running.cjs --dry-run  → solo enseña lo que haría
//
// Idempotente: el plan y cada salida se sobrescriben con lo que hay en los
// JSON (ids fijos, nunca se duplica). El estado de las sesiones se FUSIONA:
// marca como hechas las que tienen salida enlazada (o `done` en plan.json),
// sin pisar lo que se haya cambiado desde la app (saltos, movidas, notas).
// La primera vez que una sesión queda hecha suma sus puntos del hogar, igual
// que desde la app (flag puntosDados).
//
// Lee la configuración de data/running/.target.json (fuera de git):
//   { "serviceAccount": "C:/…/adminsdk.json", "hogarId": "…", "uid": "…" }
// En vez de "uid" puede ir "email" y se busca en Firebase Auth.
const fs = require('fs')
const path = require('path')
const admin = require(path.join(__dirname, '..', 'functions', 'node_modules', 'firebase-admin'))

const DIR = path.join(__dirname, '..', 'data', 'running')
const SECO = process.argv.includes('--dry-run')
// Mismos valores que CARRERA_DA_PUNTOS / PUNTOS_SESION en src/data/carrera.js.
const CARRERA_DA_PUNTOS = false
const PUNTOS_SESION = { easy: 10, quality: 15, long: 20, test: 20, race: 50, optional: 5, gym: 5, rest: 0 }

function leer(nombre) {
  return JSON.parse(fs.readFileSync(path.join(DIR, nombre), 'utf8'))
}

// Firestore no admite `undefined`.
function limpio(o) {
  return JSON.parse(JSON.stringify(o))
}

async function main() {
  const cfg = leer('.target.json')
  admin.initializeApp({ credential: admin.credential.cert(require(cfg.serviceAccount)) })
  const db = admin.firestore()
  const uid = cfg.uid || (await admin.auth().getUserByEmail(cfg.email)).uid
  const hogar = db.collection('hogares').doc(cfg.hogarId)
  const usuario = db.collection('usuarios').doc(uid)
  if (!(await usuario.get()).exists) throw new Error(`No existe usuarios/${uid}`)

  const plan = leer('plan.json')
  const runs = leer('runs.json')

  // ── Plan: meta + sesiones (contenido estático) ──
  const { sessions, ...meta } = plan
  const sesiones = sessions.map(({ done, runId, movedTo, ...s }) => s)
  console.log(`Plan ${plan.id}: ${sesiones.length} sesiones`)
  if (!SECO) {
    await hogar.collection('carreraPlanes').doc(`${uid}_${plan.id}`).set(limpio({ ...meta, sessions: sesiones, uid, subido: new Date().toISOString() }))
  }

  // ── Salidas ──
  for (const r of runs) {
    const suma = (r.splitsSecPerKm || []).reduce((a, b) => a + b, 0) + (r.remainder?.durationSec || 0)
    const desfase = suma - r.durationSec
    console.log(`Salida ${r.id}: ${r.distanceKm} km${Math.abs(desfase) > 15 ? `  ⚠️ splits+resto no cuadran (${desfase > 0 ? '+' : ''}${desfase} s)` : ''}`)
    if (!SECO) await hogar.collection('carreraRuns').doc(`${uid}_${r.id}`).set(limpio({ ...r, uid }))
  }

  // ── Sesiones movidas de día (`movedTo` en plan.json) ──
  for (const s of sessions.filter((x) => x.movedTo)) {
    console.log(`  Sesión ${s.date} → movida al ${s.movedTo}`)
    if (!SECO) {
      await hogar.collection('carreraSesiones').doc(`${uid}_${plan.id}_${s.date}`)
        .set({ uid, planId: plan.id, fecha: s.date, movedTo: s.movedTo }, { merge: true })
    }
  }

  // ── Estado de las sesiones hechas ──
  const hechas = new Map() // fecha → runId
  sessions.filter((s) => s.done).forEach((s) => hechas.set(s.date, s.runId || null))
  runs.filter((r) => r.planSessionId).forEach((r) => hechas.set(r.planSessionId, r.id))

  for (const [fecha, runId] of hechas) {
    const sesion = sessions.find((s) => s.date === fecha)
    if (!sesion) {
      console.log(`  ⚠️ ${fecha}: no hay sesión con esa fecha en el plan`)
      continue
    }
    const ref = hogar.collection('carreraSesiones').doc(`${uid}_${plan.id}_${fecha}`)
    const puntos = CARRERA_DA_PUNTOS ? PUNTOS_SESION[sesion.type] || 0 : 0
    if (SECO) {
      console.log(`  Sesión ${fecha} → hecha${runId ? ` (salida ${runId})` : ''}`)
      continue
    }
    const dio = await db.runTransaction(async (tx) => {
      const previo = (await tx.get(ref)).data() || {}
      const datos = { uid, planId: plan.id, fecha, done: true, skipped: false, actualizada: admin.firestore.FieldValue.serverTimestamp() }
      if (runId) datos.runId = runId
      const dar = puntos > 0 && !previo.puntosDados
      if (dar) {
        datos.puntosDados = true
        tx.update(usuario, { puntos: admin.firestore.FieldValue.increment(puntos) })
        tx.set(hogar.collection('movimientos').doc(), {
          tipo: 'carrera', uid, concepto: sesion.title, icono: '🏃', puntos,
          fecha: admin.firestore.FieldValue.serverTimestamp(),
        })
      }
      tx.set(ref, datos, { merge: true })
      return dar
    })
    console.log(`  Sesión ${fecha} → hecha${runId ? ` (salida ${runId})` : ''}${dio ? `  +${puntos} pts` : ''}`)
  }
  console.log(SECO ? 'Simulación: no se ha escrito nada.' : 'Listo.')
}

main().then(() => process.exit(0)).catch((e) => {
  console.error(e)
  process.exit(1)
})
