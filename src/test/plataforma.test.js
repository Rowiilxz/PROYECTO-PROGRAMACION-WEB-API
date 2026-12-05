// Despliegue (Render + Vercel): CORS, modo de sync, rutas inexistentes, JSON malformado y /health.
// No necesita base de datos: usa una DATABASE_URL inalcanzable a propósito (prueba también el 503 de /health).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'

process.env.DATABASE_URL = 'postgresql://sin-base:sin-clave@127.0.0.1:1/inexistente'
process.env.DATABASE_SSL = 'false'
process.env.JWT_SECRET = 'plataforma-solo-pruebas'
process.env.CORS_ORIGINS = 'https://mi-front.vercel.app, https://*.vercel.app ,http://localhost:5173/'

const { leerOrigenes, origenPermitido, opcionesCors, ORIGENES_LOCALES } = await import('../config/cors.js')
const { syncConAlter } = await import('../config/entorno.js')
const { default: app } = await import('../../app.js')
const { default: sequelize } = await import('../config/database.js')

let server, base
before(async () => {
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`
})
after(async () => {
  server.closeAllConnections()
  await new Promise((r) => server.close(r))
  await sequelize.close()
})

// Cambia variables de entorno solo durante fn.
function conEntorno(variables, fn) {
  const antes = Object.fromEntries(Object.keys(variables).map((k) => [k, process.env[k]]))
  try {
    for (const [k, v] of Object.entries(variables)) if (v === undefined) delete process.env[k]; else process.env[k] = v
    return fn()
  } finally {
    for (const [k, v] of Object.entries(antes)) if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
}

test('CORS_ORIGINS: normaliza, valida y por defecto solo acepta los orígenes locales de Vite', () => {
  const leido = leerOrigenes(' https://Mi-Front.vercel.app/ ,https://*.vercel.app, ftp://x.com, https://a.com/ruta, nada, http://localhost:5173')
  assert.deepEqual(leido.origenes, ['https://mi-front.vercel.app', 'https://*.vercel.app', 'http://localhost:5173'])
  assert.deepEqual(leido.invalidos, ['ftp://x.com', 'https://a.com/ruta', 'nada'])
  assert.equal(leido.porDefecto, false)
  for (const vacio of [undefined, '', '   ']) {
    const defecto = conEntorno({ CORS_ORIGINS: vacio }, () => leerOrigenes())
    assert.equal(defecto.porDefecto, true)
    assert.deepEqual(defecto.origenes, ORIGENES_LOCALES)
  }
  assert.ok(ORIGENES_LOCALES.every((o) => /^http:\/\/(localhost|127\.0\.0\.1):(5173|4173)$/.test(o)))
})

test('CORS: coincidencia exacta, comodín de subdominio y peticiones sin Origin', () => {
  const lista = ['https://mi-front.vercel.app', 'https://*.vercel.app', 'http://localhost:5173']
  for (const ok of ['https://mi-front.vercel.app', 'HTTPS://MI-FRONT.VERCEL.APP', 'https://pr-12-mi-front.vercel.app', 'https://a.b.vercel.app', 'http://localhost:5173', undefined]) {
    assert.equal(origenPermitido(ok, lista), true, String(ok))
  }
  for (const no of ['https://vercel.app', 'http://pr.vercel.app', 'https://evilvercel.app', 'https://vercel.app.evil.com', 'http://localhost:3000', 'https://mi-front.vercel.app.evil.com', 'null']) {
    assert.equal(origenPermitido(no, lista), false, no)
  }
  const opciones = opcionesCors(lista)
  assert.deepEqual(opciones.allowedHeaders, ['Content-Type', 'Authorization'])
  opciones.origin('https://evil.com', (error, permitido) => { assert.equal(error, null); assert.equal(permitido, false) })
})

test('DB_SYNC_ALTER: explícito manda; sin definir, alter solo fuera de producción; otro valor es error', () => {
  const casos = [
    [undefined, undefined, true], ['', undefined, true], [undefined, 'development', true], [undefined, 'production', false], ['  ', 'production', false],
    ['true', 'production', true], ['false', undefined, false], ['false', 'development', false],
  ]
  for (const [valor, entorno, esperado] of casos) {
    assert.equal(conEntorno({ DB_SYNC_ALTER: valor, NODE_ENV: entorno }, syncConAlter), esperado, `DB_SYNC_ALTER=${valor} NODE_ENV=${entorno}`)
  }
  for (const malo of ['sí', 'TRUE', '1', 'alter']) {
    assert.throws(() => conEntorno({ DB_SYNC_ALTER: malo, NODE_ENV: 'production' }, syncConAlter), /DB_SYNC_ALTER/)
  }
})

test('CORS en la app: el origen configurado recibe cabeceras y uno ajeno no', async () => {
  const preflight = (origen) => fetch(base + '/auth/login', { method: 'OPTIONS', headers: { Origin: origen, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' } })
  for (const origen of ['https://mi-front.vercel.app', 'https://pr-7.vercel.app', 'http://localhost:5173']) {
    const r = await preflight(origen)
    assert.equal(r.headers.get('access-control-allow-origin'), origen)
    assert.match(r.headers.get('access-control-allow-headers'), /Authorization/i)
  }
  const ajeno = await preflight('https://evil.example.com')
  assert.equal(ajeno.headers.get('access-control-allow-origin'), null)
  // localhost:4173 no está en esta lista explícita (solo entra por defecto cuando CORS_ORIGINS no existe).
  assert.equal((await preflight('http://localhost:4173')).headers.get('access-control-allow-origin'), null)
  assert.notEqual((await fetch(base + '/', { headers: { Origin: 'https://evil.example.com' } })).headers.get('access-control-allow-origin'), '*')
})

test('rutas inexistentes responden 404 en JSON', async () => {
  for (const [method, path] of [['GET', '/no-existe'], ['POST', '/auth/no-existe'], ['DELETE', '/productos/1/nada']]) {
    const r = await fetch(base + path, { method })
    assert.equal(r.status, 404, `${method} ${path}`)
    assert.match(r.headers.get('content-type'), /application\/json/)
    assert.deepEqual(await r.json(), { success: false, message: 'Ruta no encontrada.' })
  }
})

test('JSON malformado responde 400 en JSON también en /auth y /usuarios', async () => {
  for (const [method, path] of [['POST', '/auth/registro'], ['POST', '/auth/login'], ['POST', '/auth/recuperar'], ['PUT', '/auth/perfil'], ['PUT', '/usuarios/1/aprobar'], ['POST', '/productos']]) {
    const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: '{"correo":' })
    assert.equal(r.status, 400, `${method} ${path}`)
    assert.match(r.headers.get('content-type'), /application\/json/)
    const datos = await r.json()
    assert.deepEqual(datos, { success: false, message: 'El cuerpo debe ser JSON válido.' })
  }
  const grande = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ x: 'a'.repeat(200_000) }) })
  assert.equal(grande.status, 413)
  assert.equal((await grande.json()).success, false)
})

test('/health sin base responde 503 sin detalles internos', async () => {
  const r = await fetch(base + '/health')
  assert.equal(r.status, 503)
  const texto = await r.text()
  assert.deepEqual(JSON.parse(texto), { db: 'error' })
  for (const fuga of ['ECONNREFUSED', '127.0.0.1', 'inexistente', 'sin-clave', 'detalle', 'tablas']) assert.equal(texto.includes(fuga), false, fuga)
})

test('GET /catalogos: público y con las mismas listas que validan los controladores', async () => {
  const { CATEGORIAS } = await import('../utils/inventario.validation.js')
  const { CARRERAS, ALMACENES } = await import('../utils/usuarios.validation.js')
  const res = await fetch(`${base}/catalogos`)
  assert.equal(res.status, 200)
  const datos = await res.json()
  assert.deepEqual(Object.keys(datos).sort(), ['almacenes', 'carreras', 'categorias', 'ciclos', 'cursos', 'motivosRechazo', 'recojo', 'ubicaciones'])
  assert.deepEqual(datos.categorias.map((c) => c.id), CATEGORIAS)
  assert.ok(datos.categorias.every((c) => c.nombre && c.etiqueta))
  assert.deepEqual(datos.carreras, CARRERAS)
  assert.deepEqual(datos.almacenes, ALMACENES)
  assert.ok(datos.cursos.length > 0 && datos.motivosRechazo.includes('Otro'))
  assert.ok(datos.recojo.lugar && datos.recojo.horario)
  assert.ok(datos.ubicaciones.includes(datos.recojo.lugar))
})
