import { Op } from 'sequelize'
import sequelize from '../config/database.js'
import { Producto, Equipo, Prestamo, Usuario } from '../models/relaciones.js'
import { ErrorPrestamo } from '../utils/prestamos.validation.js'
import { unidadesDisponibles, validarRangoSolicitud } from '../utils/disponibilidadPrestamos.js'
import { hoyEnLima } from '../utils/validarFechas.js'

export async function encargadoActual(id, transaction) {
  const actor = await Usuario.findByPk(id, { transaction })
  if (!actor || actor.rol !== 'encargado' || actor.estado !== 'activo') throw new ErrorPrestamo(403, 'La cuenta del encargado no está habilitada.')
  return actor
}

export async function conPrestamoBloqueado(id, operacion) {
  return sequelize.transaction(async (transaction) => {
    const referencia = await Prestamo.findByPk(id, { transaction })
    if (!referencia) throw new ErrorPrestamo(404, 'La solicitud no existe.')
    const equipoPrevio = referencia.equipoId ? await Equipo.findByPk(referencia.equipoId, { transaction }) : null
    const productoId = referencia.productoId || equipoPrevio?.productoId
    // El mismo orden que HU2: producto, unidades por id y finalmente préstamo.
    const producto = productoId ? await Producto.findByPk(productoId, { transaction, lock: transaction.LOCK.UPDATE }) : null
    const unidades = await Equipo.findAll({ where: productoId ? { productoId } : { id: referencia.equipoId || 0 }, transaction,
      lock: transaction.LOCK.UPDATE, order: [['id','ASC']] })
    const prestamo = await Prestamo.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE })
    if (!prestamo) throw new ErrorPrestamo(404, 'La solicitud fue retirada.')
    if (prestamo.productoId !== referencia.productoId || prestamo.equipoId !== referencia.equipoId) throw new ErrorPrestamo(409, 'La solicitud cambió. Vuelve a consultarla.')
    const usuario = await Usuario.findByPk(prestamo.usuarioId, { transaction, lock: transaction.LOCK.UPDATE })
    if (!usuario) throw new ErrorPrestamo(409, 'El solicitante ya no existe.')
    return operacion({ prestamo, producto, unidades, usuario, transaction })
  })
}

export async function consultarCompromisos(producto, unidades, transaction) {
  return Prestamo.findAll({ where: { estado: { [Op.in]: ['aprobado','activo'] },
    [Op.or]: [ ...(producto ? [{ productoId: producto.id }] : []), { equipoId: { [Op.in]: unidades.map((u) => u.id) } } ] }, transaction })
}
function exigirPendiente(prestamo) {
  if (prestamo.estado !== 'pendiente') throw new ErrorPrestamo(409, 'Solo se puede resolver una solicitud pendiente.')
}
function comprobarProducto(producto, prestamo) {
  if (prestamo.productoId && (!producto || producto.eliminado)) throw new ErrorPrestamo(409, 'El producto ya no está disponible.')
}
