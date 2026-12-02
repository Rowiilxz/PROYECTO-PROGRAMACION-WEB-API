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

export async function aprobarSolicitud(id, datos, actorId) {
  return conPrestamoBloqueado(id, async ({ prestamo, producto, unidades, usuario, transaction }) => {
    await encargadoActual(actorId, transaction)
    exigirPendiente(prestamo)
    comprobarProducto(producto, prestamo)
    if (usuario.estado !== 'activo' || !Number.isFinite(Number(usuario.deudaPendiente)) || Number(usuario.deudaPendiente) > 0) throw new ErrorPrestamo(409, 'El solicitante no está habilitado o tiene deuda pendiente.')
    validarRangoSolicitud(prestamo, producto)
    if (producto?.requiereAutorizacion && !datos.autorizacionVerificada) throw new ErrorPrestamo(400, 'Confirma la autorización adicional del equipo.', { autorizacionVerificada: 'Debes verificar la autorización del docente.' })
    const compromisos = await consultarCompromisos(producto, unidades, transaction)
    if (!unidadesDisponibles(prestamo, unidades, compromisos).some((u) => u.id === datos.equipoId)) throw new ErrorPrestamo(409, 'La unidad no pertenece al modelo o ya no está libre en todo el rango.')
    return prestamo.update({ estado: 'aprobado', equipoId: datos.equipoId, productoId: producto?.id || prestamo.productoId,
      codigo: prestamo.codigo || `PRE-${hoyEnLima().slice(0,4)}-${String(prestamo.id).padStart(4,'0')}`,
      aprobadoPor: actorId, aprobadoEn: new Date(), motivoAprobacion: datos.motivoAprobacion }, { transaction })
  })
}

export async function rechazarSolicitud(id, datos, actorId) {
  return conPrestamoBloqueado(id, async ({ prestamo, transaction }) => {
    await encargadoActual(actorId, transaction)
    exigirPendiente(prestamo)
    return prestamo.update({ estado: 'rechazado', motivoRechazo: datos.motivoRechazo }, { transaction })
  })
}

export async function reprogramarSolicitud(id, datos, actorId) {
  return conPrestamoBloqueado(id, async ({ prestamo, producto, unidades, transaction }) => {
    await encargadoActual(actorId, transaction)
    exigirPendiente(prestamo)
    comprobarProducto(producto, prestamo)
    const propuesta = { ...prestamo.toJSON(), ...datos }
    validarRangoSolicitud(propuesta, producto)
    const compromisos = await consultarCompromisos(producto, unidades, transaction)
    if (!unidadesDisponibles(propuesta, unidades, compromisos).length) throw new ErrorPrestamo(409, 'No hay una unidad libre durante las fechas propuestas.')
    return prestamo.update({ fechaInicio: datos.fechaInicio, fechaDevolucion: datos.fechaDevolucion }, { transaction })
  })
}
