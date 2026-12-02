import { hoyEnLima, validarFechasPrestamo } from './validarFechas.js'
import { ErrorPrestamo } from './prestamos.validation.js'

export function diaPlanificado(valor) {
  const fecha = new Date(valor)
  return valor && Number.isFinite(fecha.getTime()) ? fecha.toISOString().slice(0,10) : ''
}
export function validarRangoSolicitud(prestamo, producto) {
  const error = validarFechasPrestamo({ fechaInicio: diaPlanificado(prestamo.fechaInicio), fechaDevolucion: diaPlanificado(prestamo.fechaDevolucion) }, producto?.duracionMax ?? null)
  if (error) throw new ErrorPrestamo(409, error)
}
export function ocupaRango(otro, inicio, fin, hoy = hoyEnLima()) {
  const desde = diaPlanificado(otro.fechaInicio)
  const hasta = diaPlanificado(otro.fechaDevolucion)
  if (!desde || !hasta || desde > hasta) return true
  // Una unidad vencida y no devuelta sigue ocupada hasta regularizarse.
  if (otro.estado === 'activo') return hasta < hoy || inicio <= hasta
  return desde <= fin && hasta >= inicio
}
export function unidadesDisponibles(prestamo, unidades, compromisos, hoy = hoyEnLima()) {
  const desde = diaPlanificado(prestamo.fechaInicio)
  const hasta = diaPlanificado(prestamo.fechaDevolucion)
  if (!desde || !hasta || desde > hasta || hasta < hoy) return []
  const otros = compromisos.filter((p) => p.id !== prestamo.id && ['aprobado','activo'].includes(p.estado))
  if (otros.some((p) => !p.equipoId && ocupaRango(p, desde, hasta, hoy))) return []
  return unidades.filter((unidad) => {
    if (!['disponible','prestado'].includes(unidad.estado)) return false
    if (unidad.estado === 'prestado' && !otros.some((p) => p.equipoId === unidad.id && p.estado === 'activo')) return false
    return !otros.some((p) => p.equipoId === unidad.id && ocupaRango(p, desde, hasta, hoy))
  })
}
