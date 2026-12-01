import { ErrorInventario } from './inventario.validation.js'

export const TRANSICIONES = {
  disponible: ['mantenimiento', 'de_baja'],
  mantenimiento: ['disponible', 'de_baja'],
  prestado: [],
  de_baja: []
}

// Al retirar capacidad no se deben dejar sin unidad las solicitudes por producto.
// Los préstamos asignados a la unidad se comprueban antes, en el repositorio.
export function comprobarCapacidad(unidades, prestamos, excluida) {
  const pendientes = prestamos.filter((p) => p.estado === 'pendiente')
  const fechas = pendientes.flatMap((p) => [new Date(p.fechaInicio).getTime(), new Date(p.fechaDevolucion).getTime()])
  if (fechas.some((fecha) => !Number.isFinite(fecha))) throw new ErrorInventario(409, 'Hay solicitudes con fechas incompletas; revísalas antes de retirar la unidad.')
  for (const fecha of fechas) {
    const coincidentes = pendientes.filter((p) => new Date(p.fechaInicio).getTime() <= fecha && new Date(p.fechaDevolucion).getTime() >= fecha)
    const asignados = prestamos.filter((p) => p.estado === 'activo' || coincidentes.includes(p))
    const libres = unidades.filter((u) => u.id !== excluida && u.estado === 'disponible' && !asignados.some((p) => p.equipoId === u.id)).length
    const sinUnidad = asignados.filter((p) => !p.equipoId).length
    if (libres < sinUnidad) throw new ErrorInventario(409, 'La unidad es necesaria para solicitudes pendientes del producto.')
  }
}
