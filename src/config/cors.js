// CORS con lista explícita de orígenes (CORS_ORIGINS, separados por comas).
// Ejemplo: CORS_ORIGINS=http://localhost:5173,https://mi-front.vercel.app,https://*.vercel.app
// Una entrada "https://*.dominio" acepta cualquier subdominio (útil para las vistas previas de Vercel).
// Sin CORS_ORIGINS solo se aceptan los orígenes locales de Vite (desarrollo).

export const ORIGENES_LOCALES = [
  'http://localhost:5173', 'http://127.0.0.1:5173', // npm run dev (Vite)
  'http://localhost:4173', 'http://127.0.0.1:4173', // npm run preview (Vite)
]

const normalizar = (origen) => origen.trim().replace(/\/+$/, '').toLowerCase()

// Devuelve { origenes, invalidos }. Una entrada válida es protocolo http(s) + host (+ puerto), sin ruta.
export function leerOrigenes(valor = process.env.CORS_ORIGINS) {
  if (valor === undefined || !valor.trim()) return { origenes: [...ORIGENES_LOCALES], invalidos: [], porDefecto: true }
  const origenes = []
  const invalidos = []
  for (const crudo of valor.split(',').map(normalizar).filter(Boolean)) {
    const sinComodin = crudo.replace('://*.', '://comodin.')
    let url
    try { url = new URL(sinComodin) } catch { invalidos.push(crudo); continue }
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== sinComodin) { invalidos.push(crudo); continue }
    origenes.push(crudo)
  }
  return { origenes, invalidos, porDefecto: false }
}

export function origenPermitido(origen, origenes) {
  // Sin cabecera Origin: no es un navegador entre dominios (curl, Render health check, servidor a servidor).
  if (!origen) return true
  const buscado = normalizar(origen)
  return origenes.some((permitido) => {
    if (!permitido.includes('://*.')) return permitido === buscado
    const [protocolo, dominio] = permitido.split('://*.')
    return buscado.startsWith(`${protocolo}://`) && buscado.endsWith(`.${dominio}`) && buscado.length > `${protocolo}://.${dominio}`.length
  })
}

// Opciones para el middleware cors(). Un origen no permitido no recibe cabeceras CORS (el navegador lo bloquea).
export function opcionesCors(origenes = leerOrigenes().origenes) {
  return {
    origin: (origen, listo) => listo(null, origenPermitido(origen, origenes)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }
}
