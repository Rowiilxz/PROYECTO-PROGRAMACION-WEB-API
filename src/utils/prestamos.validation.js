import { validarId } from './inventario.validation.js'
export { validarId }

export class ErrorPrestamo extends Error {
  constructor(status, message, errores = {}) { super(message); this.status = status; this.errores = errores }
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
  const permitidos = ['q','estado','productoId','equipoId','desde','hasta','page','limit','vencimiento']
  if (Object.keys(query).some((k) => !permitidos.includes(k)) || Object.values(query).some((v) => typeof v !== 'string')) throw new ErrorPrestamo(400, 'Filtros no admitidos.')
  const filtros = { q: (query.q || '').trim().slice(0,100), estado: query.estado || 'todos', page: 1, limit: 10 }
  if (!['todos','pendiente','aprobado','activo','rechazado','devuelto'].includes(filtros.estado)) throw new ErrorPrestamo(400, 'Estado de préstamo inválido.')
  for (const campo of ['productoId','equipoId']) if (query[campo] !== undefined) filtros[campo] = validarId(query[campo])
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
  return { equipoId: validarId(datos.equipoId),
    motivoAprobacion: textoPrestamo(datos.motivoAprobacion, 'motivoAprobacion', false, 1000) || 'Unidad disponible para el rango solicitado.',
    autorizacionVerificada: datos.autorizacionVerificada === true }
}
export function validarRechazo(datos) {
  objetoPrestamo(datos, ['motivoRechazo','detalle'])
  const motivo = textoPrestamo(datos.motivoRechazo, 'motivoRechazo', true, 1000)
  const detalle = textoPrestamo(datos.detalle, 'detalle', motivo.toLowerCase() === 'otro', 1000)
  return { motivoRechazo: detalle ? `${motivo}: ${detalle}` : motivo }
}
