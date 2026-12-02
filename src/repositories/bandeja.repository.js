import { Op } from 'sequelize'
import { Prestamo, Usuario, Producto, Equipo } from '../models/relaciones.js'
import { encargadoActual } from './aprobaciones.repository.js'

export const incluirBandeja = [
  { model: Usuario, attributes: ['id','nombre','correo','estado','deudaPendiente'] },
  { model: Producto, attributes: ['id','nombre','codigo','marca','modelo'] },
  { model: Equipo, attributes: ['id','nombre','codigo','ubicacion'] }
]
export function condicionesBandeja(filtros) {
  const where = {}
  if (filtros.estado && filtros.estado !== 'todos') where.estado = filtros.estado
  for (const campo of ['productoId','equipoId']) if (filtros[campo]) where[campo] = filtros[campo]
  if (filtros.desde) where.fechaDevolucion = { [Op.gte]: new Date(`${filtros.desde}T00:00:00Z`) }
  if (filtros.hasta) where.fechaInicio = { [Op.lte]: new Date(`${filtros.hasta}T23:59:59.999Z`) }
  if (filtros.q) {
    const patron = `%${filtros.q.replace(/[\\%_]/g, '\\$&')}%`
    where[Op.or] = ['codigo','curso','motivo','$usuario.nombre$','$usuario.correo$','$producto.nombre$','$producto.codigo$','$equipo.codigo$'].map((campo) => ({ [campo]: { [Op.iLike]: patron } }))
  }
  return where
}
export async function listarBandeja(filtros, actorId) {
  await encargadoActual(actorId)
  const where = condicionesBandeja(filtros)
  const { rows, count } = await Prestamo.findAndCountAll({ where, include: incluirBandeja, distinct: true,
    order: [['createdAt','DESC'],['id','DESC']], limit: filtros.limit, offset: (filtros.page - 1) * filtros.limit })
  const contadores = {}
  for (const estado of ['pendiente','aprobado','activo','rechazado','devuelto']) {
    contadores[estado] = await Prestamo.count({ where: condicionesBandeja({ ...filtros, estado }),
      include: incluirBandeja.map((i) => ({ ...i, attributes: [] })), distinct: true, col: 'id' })
  }
  return { data: rows, meta: { total: count, page: filtros.page, limit: filtros.limit, totalPages: Math.max(1, Math.ceil(count / filtros.limit)) }, contadores }
}
