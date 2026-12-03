// Carga y valida las variables de entorno.
// En local se leen del archivo .env (carpeta desde donde se ejecuta el comando);
// en Vercel se configuran en Settings → Environment Variables.
import 'dotenv/config'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PLANTILLA = path.join(RAIZ, '.env.example')

export class ErrorDeEntorno extends Error {
  constructor(faltantes) {
    super(mensajeFaltantes(faltantes))
    this.name = 'ErrorDeEntorno'
    this.faltantes = faltantes
  }
}

const estaVacia = (nombre) => !process.env[nombre] || !process.env[nombre].trim()

export function variablesFaltantes(nombres) {
  return nombres.filter(estaVacia)
}

// Líneas de ejemplo tomadas de .env.example (solo marcadores, nunca valores reales).
function ejemplosDePlantilla(nombres) {
  try {
    const lineas = readFileSync(PLANTILLA, 'utf8').split(/\r?\n/)
    return nombres.map((n) => lineas.find((l) => l.startsWith(`${n}=`)) || `${n}=...`)
  } catch {
    return nombres.map((n) => `${n}=...`)
  }
}

export function mensajeFaltantes(faltantes) {
  const archivoEnv = path.join(process.cwd(), '.env')
  const estadoEnv = existsSync(archivoEnv)
    ? `Existe ${archivoEnv}, pero no define: ${faltantes.join(', ')}.`
    : `No se encontró ${archivoEnv} (dotenv lo busca en la carpeta desde donde ejecutas el comando).`
  return [
    `Faltan variables de entorno: ${faltantes.join(', ')}`,
    estadoEnv,
    '',
    'Cómo configurarlas en local:',
    '  1. En la carpeta del API, crea .env a partir de la plantilla:',
    '       PowerShell:  Copy-Item .env.example .env',
    '       Bash:        cp .env.example .env',
    '  2. Completa en .env (formato de .env.example):',
    ...ejemplosDePlantilla(faltantes).map((l) => `       ${l}`),
    '  3. DATABASE_SSL=true para Neon; false solo para PostgreSQL local sin TLS. PORT es opcional (3000 por defecto).',
    '  4. Vuelve a ejecutar el comando (npm run dev) desde esa carpeta.',
    'En Vercel se configuran en Settings → Environment Variables (no se leen archivos .env).'
  ].join('\n')
}

// Devuelve el valor de una variable obligatoria o lanza un error con instrucciones.
export function requerirVariable(nombre) {
  if (estaVacia(nombre)) throw new ErrorDeEntorno([nombre])
  return process.env[nombre]
}

// DATABASE_SSL: cualquier valor distinto de 'false' activa SSL (comportamiento existente).
// Solo se avisa si el valor no es 'true' ni 'false', sin cambiar cómo se interpreta.
export function avisarDatabaseSsl() {
  const valor = process.env.DATABASE_SSL
  if (valor !== undefined && valor !== 'true' && valor !== 'false') {
    console.warn(`Aviso: DATABASE_SSL="${valor}" no es "true" ni "false"; se usará SSL. Usa false solo para PostgreSQL local sin TLS.`)
  }
}
