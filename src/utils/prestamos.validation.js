import { validarId, CATEGORIAS } from './inventario.validation.js'
export { validarId }

export class ErrorPrestamo extends Error {
  constructor(status, message, errores = {}) { super(message); this.status = status; this.errores = errores }
}
// Id obligatorio de un campo del body, con mensaje que nombra el campo.
export function idDeCampo(valor, campo) {
  if (valor === undefined || valor === null || valor === '') {
    throw new ErrorPrestamo(400, `Falta el campo ${campo}.`, { [campo]: 'Este campo es obligatorio.' })
  }
  try { return validarId(valor) } catch {
    throw new ErrorPrestamo(400, `${campo} debe ser un entero positivo.`, { [campo]: 'Debe ser un entero positivo.' })
  }
}
export function objetoPrestamo(datos, campos) {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos) || Object.keys(datos).some((c) => !campos.includes(c))) {
    throw new ErrorPrestamo(400, 'Revisa los campos de la solicitud.')
  }
}
export function textoPrestamo(valor, campo, requerido = false, max = 2000) {
  if (valor === undefined && !requerido) return ''
  if (typeof valor !== 'string' || valor.trim().length > max || (requerido && !valor.trim())) {
    throw new ErrorPrestamo(400, 'Revisa los campos del formulario.', { [campo]: `Ingresa un texto ${requerido ? 'no vacío ' : ''}de hasta ${max} caracteres.` })
  }
  return valor.trim()
}
export function fechaDia(valor, campo = 'fecha') {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor) || !Number.isFinite(Date.parse(valor)) || new Date(valor).toISOString().slice(0,10) !== valor) {
    throw new ErrorPrestamo(400, 'Fecha inválida.', { [campo]: 'Usa una fecha válida AAAA-MM-DD.' })
  }
  return valor
}
export function validarFiltrosPrestamo(query) {
  const permitidos = ['q','estado','productoId','equipoId','categoria','desde','hasta','page','limit','vencimiento']
  if (Object.keys(query).some((k) => !permitidos.includes(k)) || Object.values(query).some((v) => typeof v !== 'string')) throw new ErrorPrestamo(400, 'Filtros no admitidos.')
  const filtros = { q: (query.q || '').trim().slice(0,100), estado: query.estado || 'todos', page: 1, limit: 10 }
  if (!['todos','pendiente','aprobado','activo','rechazado','devuelto'].includes(filtros.estado)) throw new ErrorPrestamo(400, 'Estado de préstamo inválido.')
  for (const campo of ['productoId','equipoId']) if (query[campo] !== undefined) filtros[campo] = validarId(query[campo])
  // categoria: una de las categorías del inventario (HU2); 'todas' o vacío no filtra.
  if (query.categoria !== undefined) {
    const categoria = query.categoria.trim().toLowerCase()
    if (categoria && categoria !== 'todas') {
      if (!CATEGORIAS.includes(categoria)) throw new ErrorPrestamo(400, 'Categoría inválida.', { categoria: `Usa una de: ${CATEGORIAS.join(', ')}.` })
      filtros.categoria = categoria
    }
  }
  for (const campo of ['desde','hasta']) if (query[campo]) filtros[campo] = fechaDia(query[campo], campo)
  if (filtros.desde && filtros.hasta && filtros.desde > filtros.hasta) throw new ErrorPrestamo(400, 'El rango de fechas está invertido.')
  for (const [campo,max] of [['page',100000],['limit',50]]) {
    if (query[campo] !== undefined) {
      if (!/^[1-9]\d*$/.test(query[campo]) || Number(query[campo]) > max) throw new ErrorPrestamo(400, `${campo} fuera de rango.`)
      filtros[campo] = Number(query[campo])
    }
  }
  if (query.vencimiento !== undefined) {
    if (!['todos','hoy','vencidos','proximos'].includes(query.vencimiento)) throw new ErrorPrestamo(400, 'Vencimiento inválido.')
    filtros.vencimiento = query.vencimiento
  }
  return filtros
}

export function validarAprobacion(datos) {
  objetoPrestamo(datos, ['equipoId','motivoAprobacion','autorizacionVerificada'])
  if (datos.autorizacionVerificada !== undefined && typeof datos.autorizacionVerificada !== 'boolean') throw new ErrorPrestamo(400, 'autorizacionVerificada debe ser un booleano.')
  return { equipoId: idDeCampo(datos.equipoId, 'equipoId'),
    motivoAprobacion: textoPrestamo(datos.motivoAprobacion, 'motivoAprobacion', false, 1000) || 'Unidad disponible para el rango solicitado.',
    autorizacionVerificada: datos.autorizacionVerificada === true }
}
export function validarRechazo(datos) {
  objetoPrestamo(datos, ['motivoRechazo','detalle'])
  const motivo = textoPrestamo(datos.motivoRechazo, 'motivoRechazo', true, 1000)
  const detalle = textoPrestamo(datos.detalle, 'detalle', motivo.toLowerCase() === 'otro', 1000)
  return { motivoRechazo: detalle ? `${motivo}: ${detalle}` : motivo }
}

export function validarEntrega(datos) {
  objetoPrestamo(datos, ['fechaEntrega','accesoriosEntregados','observacionesEntrega'])
  const fechaEntrega = fechaHora(datos.fechaEntrega, 'fechaEntrega')
  if (!Array.isArray(datos.accesoriosEntregados) || datos.accesoriosEntregados.length > 30) throw new ErrorPrestamo(400, 'Revisa los accesorios.', { accesoriosEntregados: 'Envía una lista de hasta 30 accesorios.' })
  const accesoriosEntregados = datos.accesoriosEntregados.map((a) => {
    objetoPrestamo(a, ['nombre','entregado'])
    if (typeof a.entregado !== 'boolean') throw new ErrorPrestamo(400, 'Cada accesorio debe indicar entregado: true o false.')
    return { nombre: textoPrestamo(a.nombre, 'accesoriosEntregados', true, 120), entregado: a.entregado }
  })
  if (new Set(accesoriosEntregados.map((a) => a.nombre)).size !== accesoriosEntregados.length) throw new ErrorPrestamo(400, 'Hay accesorios repetidos.')
  return { fechaEntrega, accesoriosEntregados,
    observacionesEntrega: textoPrestamo(datos.observacionesEntrega, 'observacionesEntrega', false, 3000) }
}
export function validarReprogramacion(datos) {
  objetoPrestamo(datos, ['fechaInicio','fechaDevolucion'])
  return { fechaInicio: fechaDia(datos.fechaInicio, 'fechaInicio'), fechaDevolucion: fechaDia(datos.fechaDevolucion, 'fechaDevolucion') }
}

export function fechaHora(valor, campo) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(valor) || !Number.isFinite(Date.parse(valor))) {
    throw new ErrorPrestamo(400, 'Fecha y hora inválidas.', { [campo]: 'Envía fecha y hora ISO con zona horaria.' })
  }
  fechaDia(valor.slice(0,10), campo)
  return new Date(valor)
}

// HU3: datos de la solicitud alineados con FormularioSolicitud.jsx (curso elegido y motivo de al menos 20 caracteres).
export const MIN_MOTIVO = 20
export function validarDatosSolicitud({ curso, motivo }) {
  const errores = {}
  if (typeof curso !== 'string' || !curso.trim() || curso.trim().length > 200) errores.curso = 'Selecciona el curso asociado (máximo 200 caracteres).'
  if (typeof motivo !== 'string' || motivo.trim().length < MIN_MOTIVO || motivo.trim().length > 2000) errores.motivo = `Escribe un motivo de al menos ${MIN_MOTIVO} caracteres (máximo 2000).`
  if (Object.keys(errores).length) throw new ErrorPrestamo(400, 'Revisa los campos del formulario.', errores)
  return { curso: curso.trim(), motivo: motivo.trim() }
}

// HU3 "Mis solicitudes": GET /prestamos?estado=&page=&limit=. Sin page/limit se responde la lista (forma previa).
export function validarFiltrosMisSolicitudes(query) {
  const permitidos = ['estado', 'page', 'limit']
  if (Object.keys(query).some((k) => !permitidos.includes(k)) || Object.values(query).some((v) => typeof v !== 'string')) {
    throw new ErrorPrestamo(400, `Filtros no admitidos. Usa: ${permitidos.join(', ')}.`)
  }
  const filtros = { estado: query.estado || 'todos', paginado: query.page !== undefined || query.limit !== undefined, page: 1, limit: 10 }
  if (!['todos', 'pendiente', 'aprobado', 'activo', 'rechazado', 'devuelto'].includes(filtros.estado)) {
    throw new ErrorPrestamo(400, 'Estado de préstamo inválido. Usa pendiente, aprobado, activo, devuelto o rechazado.')
  }
  for (const [campo, max] of [['page', 100000], ['limit', 50]]) {
    if (query[campo] !== undefined) {
      if (!/^[1-9]\d*$/.test(query[campo]) || Number(query[campo]) > max) throw new ErrorPrestamo(400, `${campo} fuera de rango.`)
      filtros[campo] = Number(query[campo])
    }
  }
  return filtros
}
