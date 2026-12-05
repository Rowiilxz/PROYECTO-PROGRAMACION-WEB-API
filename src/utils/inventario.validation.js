import { CATEGORIAS as LISTA_CATEGORIAS } from '../data/catalogos.js'

export const CATEGORIAS = LISTA_CATEGORIAS.map((c) => c.id)
export const ESTADOS = ['disponible', 'prestado', 'mantenimiento', 'de_baja']

export class ErrorInventario extends Error {
  constructor(status, message, errores = {}) {
    super(message)
    this.status = status
    this.errores = errores
  }
}

export function validarId(valor) {
  const id = Number(valor)
  if (!/^[1-9]\d*$/.test(String(valor)) || !Number.isSafeInteger(id) || id > 2147483647) {
    throw new ErrorInventario(400, 'El id debe ser un entero positivo.')
  }
  return id
}

function objeto(datos, campos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) throw new ErrorInventario(400, 'Se esperaba un objeto JSON.')
  if (Object.keys(datos).some((clave) => !campos.includes(clave))) throw new ErrorInventario(400, 'Hay campos no admitidos.')
  if (!Object.keys(datos).length) throw new ErrorInventario(400, 'No hay datos para guardar.')
}

function texto(valor, campo, requerido = false, max = 255) {
  if (typeof valor !== 'string' || valor.trim().length > max || (requerido && !valor.trim())) {
    throw new ErrorInventario(400, 'Revisa los campos del formulario.', { [campo]: `Ingresa un texto ${requerido ? 'no vacío ' : ''}de hasta ${max} caracteres.` })
  }
  return valor.trim()
}

function imagen(valor, campo) {
  const ruta = texto(valor, campo, true, 2048)
  if (!/^https?:\/\//i.test(ruta) && !/^\/(?!\/)/.test(ruta)) throw new ErrorInventario(400, 'La imagen debe ser una URL HTTP o una ruta local.', { [campo]: 'No se admiten archivos ni imágenes base64.' })
  if (/^https?:/i.test(ruta)) {
    try { const url = new URL(ruta); if (!url.hostname) throw new Error() }
    catch { throw new ErrorInventario(400, 'La URL de imagen no es válida.', { [campo]: 'Revisa la dirección de la imagen.' }) }
  }
  return ruta
}

export function validarProducto(datos, parcial = false) {
  const campos = ['codigo', 'nombre', 'marca', 'modelo', 'categoria', 'descripcion', 'imagen', 'fotos', 'accesorios']
  objeto(datos, campos)
  const limpio = {}
  for (const campo of ['nombre', 'marca', 'modelo', 'categoria']) {
    if (!parcial || datos[campo] !== undefined) limpio[campo] = texto(datos[campo], campo, true)
  }
  if (limpio.categoria && !CATEGORIAS.includes(limpio.categoria)) throw new ErrorInventario(400, 'Categoría inválida.', { categoria: CATEGORIAS.join(', ') })
  if (datos.codigo !== undefined) limpio.codigo = texto(datos.codigo, 'codigo', true, 60)
  if (datos.descripcion !== undefined) limpio.descripcion = texto(datos.descripcion, 'descripcion', false, 5000)
  if (datos.imagen !== undefined) limpio.imagen = datos.imagen === null || datos.imagen === '' ? null : imagen(datos.imagen, 'imagen')
  if (datos.fotos !== undefined) {
    if (!Array.isArray(datos.fotos) || datos.fotos.length > 8) throw new ErrorInventario(400, 'Se admiten hasta 8 fotografías.', { fotos: 'Usa una lista de rutas.' })
    limpio.fotos = [...new Set(datos.fotos.map((foto) => imagen(foto, 'fotos')))]
    limpio.imagen = limpio.fotos[0] || null
  }
  if (datos.accesorios !== undefined) {
    if (!Array.isArray(datos.accesorios) || datos.accesorios.length > 30) throw new ErrorInventario(400, 'Se admiten hasta 30 accesorios.')
    limpio.accesorios = [...new Set(datos.accesorios.map((nombre) => texto(nombre, 'accesorios', true, 120)))]
  }
  return limpio
}

export function validarCondiciones(datos) {
  objeto(datos, ['duracionMax', 'requiereAutorizacion', 'admiteRenovacion', 'penalizacion'])
  const limpio = {}
  if (datos.duracionMax !== undefined) {
    if (datos.duracionMax !== null && (!Number.isInteger(datos.duracionMax) || datos.duracionMax < 1 || datos.duracionMax > 365)) {
      throw new ErrorInventario(400, 'Duración inválida.', { duracionMax: 'Usa de 1 a 365 días o null para indicar sin límite.' })
    }
    limpio.duracionMax = datos.duracionMax
  }
  for (const campo of ['requiereAutorizacion', 'admiteRenovacion']) {
    if (datos[campo] !== undefined) {
      if (typeof datos[campo] !== 'boolean') throw new ErrorInventario(400, 'Condición inválida.', { [campo]: 'Debe ser true o false.' })
      limpio[campo] = datos[campo]
    }
  }
  if (datos.penalizacion !== undefined) {
    if (typeof datos.penalizacion !== 'number' || !Number.isFinite(datos.penalizacion) || datos.penalizacion < 0 || datos.penalizacion > 99999999.99 || Math.abs(datos.penalizacion * 100 - Math.round(datos.penalizacion * 100)) > 0.000001) {
      throw new ErrorInventario(400, 'Penalidad inválida.', { penalizacion: 'Ingresa un monto no negativo, con hasta dos decimales.' })
    }
    limpio.penalizacion = datos.penalizacion
  }
  return limpio
}

export function validarUnidad(datos, parcial = false, anidada = false) {
  objeto(datos, ['codigo', 'ubicacion', 'observaciones', 'productoId', 'nombre', 'categoria', 'descripcion', 'estado'])
  const limpio = {}
  if (!parcial || datos.codigo !== undefined) limpio.codigo = texto(datos.codigo, 'codigo', true, 60).toUpperCase()
  if (datos.productoId !== undefined) limpio.productoId = validarId(datos.productoId)
  for (const campo of ['ubicacion', 'observaciones']) {
    if (!parcial || datos[campo] !== undefined) limpio[campo] = texto(datos[campo] ?? '', campo, campo === 'ubicacion', campo === 'observaciones' ? 2000 : 255)
  }
  if (!anidada && datos.productoId === undefined && !parcial) limpio.nombre = texto(datos.nombre, 'nombre', true)
  for (const campo of ['nombre', 'categoria', 'descripcion']) {
    if (datos[campo] !== undefined) limpio[campo] = texto(datos[campo], campo, campo === 'nombre', campo === 'descripcion' ? 5000 : 255)
  }
  if (limpio.categoria && !CATEGORIAS.includes(limpio.categoria)) throw new ErrorInventario(400, 'Categoría de unidad inválida.')
  if (datos.estado !== undefined && (parcial || datos.estado !== 'disponible')) throw new ErrorInventario(400, 'Usa el endpoint de estado para cambiar la unidad.')
  return limpio
}

export function validarCambioEstado(datos) {
  objeto(datos, ['estado', 'motivo'])
  if (!ESTADOS.includes(datos.estado) || datos.estado === 'prestado') throw new ErrorInventario(400, 'El estado prestado solo se asigna desde el flujo de préstamos.')
  return { estado: datos.estado, motivo: texto(datos.motivo, 'motivo', true, 1000) }
}
