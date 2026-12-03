import { crearConstancia } from '../utils/constanciaPrestamo.js'
import { diaPlanificado } from '../utils/disponibilidadPrestamos.js'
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
const ESTADO_LEGIBLE = { aprobado: 'aprobada', rechazado: 'rechazada', activo: 'entregada', devuelto: 'devuelta' }

// Quien solicita debe tener la cuenta activa y sin deuda (mismo criterio que la aprobación).
export async function exigirSolicitanteHabilitado(id) {
  const usuario = await Usuario.findByPk(id)
  if (!usuario || usuario.estado !== 'activo') throw new ErrorPrestamo(409, 'Tu cuenta no está habilitada para solicitar préstamos.')
  const deuda = Number(usuario.deudaPendiente)
  if (!Number.isFinite(deuda) || deuda !== 0) {
    throw new ErrorPrestamo(409, `Tienes una deuda pendiente de S/ ${Number.isFinite(deuda) ? deuda.toFixed(2) : '?'}. Regulariza el pago antes de solicitar un préstamo.`)
  }
  return usuario
}

// Unidades libres en todo el rango para una solicitud nueva, con el mismo criterio que la aprobación.
// Si se pide una unidad concreta (equipo), solo cuenta esa unidad.
export async function unidadesLibresParaSolicitud({ producto, equipo, fechaInicio, fechaDevolucion }) {
  const unidades = producto
    ? await Equipo.findAll({ where: { productoId: producto.id }, order: [['id','ASC']] })
    : [equipo]
  const compromisos = await consultarCompromisos(producto, unidades)
  const libres = unidadesDisponibles({ id: null, fechaInicio, fechaDevolucion }, unidades, compromisos)
  return equipo ? libres.filter((u) => u.id === equipo.id) : libres
}

function exigirPendiente(prestamo) {
  if (prestamo.estado !== 'pendiente') throw new ErrorPrestamo(409, 'Solo se puede resolver una solicitud pendiente.')
}
function comprobarProducto(producto, prestamo) {
  if (producto?.eliminado || (prestamo.productoId && !producto)) throw new ErrorPrestamo(409, 'El producto ya no está disponible.')
}

export async function aprobarSolicitud(id, datos, actorId) {
  return conPrestamoBloqueado(id, async ({ prestamo, producto, unidades, usuario, transaction }) => {
    await encargadoActual(actorId, transaction)
    exigirPendiente(prestamo)
    comprobarProducto(producto, prestamo)
    if (usuario.estado !== 'activo' || !Number.isFinite(Number(usuario.deudaPendiente)) || Number(usuario.deudaPendiente) !== 0) throw new ErrorPrestamo(409, 'El solicitante no está habilitado o tiene deuda pendiente.')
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

export async function registrarEntrega(id, entrega, actorId) {
  return conPrestamoBloqueado(id, async ({ prestamo, producto, unidades, usuario, transaction }) => {
    const encargado = await encargadoActual(actorId, transaction)
    if (prestamo.estado !== 'aprobado' || prestamo.fechaEntrega || prestamo.constancia) throw new ErrorPrestamo(409, 'Solo se entrega una solicitud aprobada que no tenga entrega registrada.')
    comprobarProducto(producto, prestamo)
    if (usuario.estado !== 'activo') throw new ErrorPrestamo(409, 'El solicitante no está habilitado.')
    const unidad = unidades.find((u) => u.id === prestamo.equipoId)
    if (!unidad || unidad.estado !== 'disponible') throw new ErrorPrestamo(409, 'La unidad ya no está disponible para entregar.')
    const diaEntrega = entrega.fechaEntrega.toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
    if (entrega.fechaEntrega > new Date() || diaEntrega < diaPlanificado(prestamo.fechaInicio) || diaEntrega > diaPlanificado(prestamo.fechaDevolucion)) {
      throw new ErrorPrestamo(400, 'La entrega debe estar dentro del rango aprobado y no ser futura.', { fechaEntrega: 'Revisa la fecha y hora de entrega.' })
    }
    const accesorios = producto?.accesorios || []
    if (accesorios.length !== entrega.accesoriosEntregados.length || accesorios.some((nombre) => !entrega.accesoriosEntregados.some((a) => a.nombre === nombre))) {
      throw new ErrorPrestamo(400, 'Indica cuáles de los accesorios del equipo fueron entregados.', { accesoriosEntregados: 'La lista debe corresponder a los accesorios actuales del producto.' })
    }
    const compromisos = await consultarCompromisos(producto, unidades, transaction)
    if (!unidadesDisponibles(prestamo, unidades, compromisos).some((u) => u.id === unidad.id)) throw new ErrorPrestamo(409, 'La unidad tiene otro compromiso en el rango aprobado.')
    const codigo = prestamo.codigo || `PRE-${hoyEnLima().slice(0,4)}-${String(prestamo.id).padStart(4,'0')}`
    const constancia = crearConstancia({ prestamo: { ...prestamo.toJSON(), codigo }, usuario, producto, unidad, encargado, entrega })
    await unidad.update({ estado: 'prestado', motivoEstado: 'Entrega registrada', historialEstados: [ ...(unidad.historialEstados || []),
      { anterior: unidad.estado, estado: 'prestado', motivo: 'Entrega registrada', fecha: new Date().toISOString() } ] }, { transaction })
    return prestamo.update({ estado: 'activo', codigo, ...entrega, entregadoPor: actorId, constancia }, { transaction })
  })
}

export async function consultarConstancia(id, actorId) {
  const prestamo = await Prestamo.findByPk(id)
  if (!prestamo) throw new ErrorPrestamo(404, 'El préstamo no existe.')
  const actor = await Usuario.findByPk(actorId)
  if (!actor || actor.estado !== 'activo' || (actor.rol !== 'encargado' && prestamo.usuarioId !== actor.id)) throw new ErrorPrestamo(403, 'No puedes consultar esta constancia.')
  if (!prestamo.constancia) throw new ErrorPrestamo(404, 'Este préstamo no tiene una constancia de entrega registrada.')
  return prestamo.constancia
}

export async function consultarUnidades(id, actorId) {
  return conPrestamoBloqueado(id, async ({ prestamo, producto, unidades, transaction }) => {
    await encargadoActual(actorId, transaction)
    exigirPendiente(prestamo)
    comprobarProducto(producto, prestamo)
    const compromisos = await consultarCompromisos(producto, unidades, transaction)
    return unidadesDisponibles(prestamo, unidades, compromisos).map((u) => ({ id: u.id, codigo: u.codigo, estado: u.estado, ubicacion: u.ubicacion }))
  })
}

export async function retirarPendiente(id, actorId, administrador = false) {
  return conPrestamoBloqueado(id, async ({ prestamo, transaction }) => {
    if (administrador) await encargadoActual(actorId, transaction)
    else if (prestamo.usuarioId !== actorId) throw new ErrorPrestamo(403, 'Solo puedes retirar tus propias solicitudes.')
    if (prestamo.estado !== 'pendiente') {
      const accion = administrador ? 'eliminar' : 'retirar'
      throw new ErrorPrestamo(409, `La solicitud ya fue ${ESTADO_LEGIBLE[prestamo.estado] || prestamo.estado}; solo se puede ${accion} mientras está pendiente.`)
    }
    if (prestamo.constancia) throw new ErrorPrestamo(409, 'Un préstamo con constancia no se elimina.')
    await prestamo.destroy({ transaction })
    return { eliminado: true }
  })
}

// Compatibilidad con la devolución básica anterior. Daños, penalidades y
// renovación siguen correspondiendo a HU5 y no se implementan en este método.
export async function devolverCompatible(id, fecha, actorId) {
  return conPrestamoBloqueado(id, async ({ prestamo, unidades, transaction }) => {
    await encargadoActual(actorId, transaction)
    if (prestamo.estado !== 'activo') throw new ErrorPrestamo(409, 'Solo se devuelve un préstamo activo.')
    const unidad = unidades.find((u) => u.id === prestamo.equipoId)
    if (!unidad || unidad.estado !== 'prestado') throw new ErrorPrestamo(409, 'El estado de la unidad no coincide con el préstamo activo.')
    const otro = await Prestamo.count({ where: { equipoId: unidad.id, estado: 'activo', id: { [Op.ne]: prestamo.id } }, transaction })
    if (otro) throw new ErrorPrestamo(409, 'Hay otro préstamo activo asociado a esta unidad.')
    if (fecha > new Date() || (prestamo.fechaEntrega && fecha < prestamo.fechaEntrega)) throw new ErrorPrestamo(400, 'La fecha real de devolución no es válida.')
    await unidad.update({ estado: 'disponible', motivoEstado: 'Devolución registrada', historialEstados: [...(unidad.historialEstados || []),
      { anterior: 'prestado', estado: 'disponible', motivo: 'Devolución registrada', fecha: new Date().toISOString() }] }, { transaction })
    return prestamo.update({ estado: 'devuelto', fechaDevolucionReal: fecha }, { transaction })
  })
}
