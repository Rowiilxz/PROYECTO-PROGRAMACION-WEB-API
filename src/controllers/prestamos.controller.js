import * as hu4 from './aprobaciones.controller.js'
import { objetoPrestamo, ErrorPrestamo } from '../utils/prestamos.validation.js'
import { retirarPendiente } from '../repositories/aprobaciones.repository.js'
import { validarId } from '../utils/prestamos.validation.js'
import { responderErrorPrestamo } from '../utils/prestamos.response.js'
import repository from '../repositories/prestamos.repository.js'
import equiposRepository from '../repositories/equipos.repository.js'
import productosRepository from '../repositories/productos.repository.js'
import { validarFechasPrestamo } from '../utils/validarFechas.js'

const esId = (valor) => /^\d+$/.test(String(valor))
const textoOpcional = (valor) => (valor === undefined || valor === null ? null : String(valor).trim() || null)

// El encargado ve todos los préstamos; los demás, solo los suyos
const findAll = async (req, res) => {
  const lista =
    req.usuario.rol === 'encargado'
      ? await repository.findAll()
      : await repository.findByUsuario(req.usuario.id)

  if (!lista) return res.status(500).json({ success: false, message: 'Error al listar.' })
  return res.json(lista)
}

const findOne = async (req, res) => {
  try {
    const prestamo = await repository.findOne(validarId(req.params.id))
    if (!prestamo) return res.status(404).json({ success: false, message: 'No se encontró.' })
    if (req.usuario.rol !== 'encargado' && prestamo.usuarioId !== req.usuario.id) return res.status(403).json({ success: false, message: 'No tienes permiso para ver este préstamo.' })
    return res.json(prestamo)
  } catch (error) { return responderErrorPrestamo(res, error) }
}

// Estudiante o profesor solicita un equipo (una unidad con equipoId)
// o un producto (productoId): en ese caso el encargado elige la unidad al aprobar.
const create = async (req, res) => {
  const { equipoId, productoId, fechaInicio, fechaDevolucion, curso, motivo } = req.body

  if ((!equipoId && !productoId) || !fechaInicio) {
    return res
      .status(400)
      .json({ success: false, message: 'Faltan el equipo (o producto) o la fecha de inicio.' })
  }

  let equipo = null
  let producto = null

  if (equipoId) {
    equipo = await equiposRepository.findOne(equipoId)
    if (!equipo) return res.status(404).json({ success: false, message: 'El equipo no existe.' })
    if (equipo.estado !== 'disponible') {
      return res.status(409).json({ success: false, message: 'El equipo no está disponible.' })
    }
    if (equipo.productoId) producto = await productosRepository.findOne(equipo.productoId)
  } else {
    if (!esId(productoId)) {
      return res.status(400).json({ success: false, message: 'El productoId debe ser un número.' })
    }
    producto = await productosRepository.findOne(Number(productoId))
    if (!producto) return res.status(404).json({ success: false, message: 'El producto no existe.' })
    if (Number(producto.get('libres')) < 1) {
      return res
        .status(409)
        .json({ success: false, message: 'No hay unidades libres de este producto.' })
    }
  }

  // Fechas y duración (el límite sale del producto; null = sin límite)
  const errorFechas = validarFechasPrestamo(
    { fechaInicio, fechaDevolucion },
    producto ? producto.duracionMax : null
  )
  if (errorFechas) return res.status(400).json({ success: false, message: errorFechas })

  const prestamo = await repository.create({
    usuarioId: req.usuario.id, // sale del token, no del body
    equipoId: equipo ? equipo.id : null,
    productoId: producto ? producto.id : null,
    fechaInicio,
    fechaDevolucion,
    curso: textoOpcional(curso),
    motivo: textoOpcional(motivo),
  })

  if (!prestamo) return res.status(400).json({ success: false, message: 'No se pudo crear.' })
  return res.status(201).json(prestamo)
}

// La ruta previa delega en las mismas operaciones que los endpoints de HU4.
const cambiarEstado = async (req, res) => {
  try {
    objetoPrestamo(req.body, ['estado','equipoId','motivoAprobacion','autorizacionVerificada','motivoRechazo','detalle','fechaEntrega','accesoriosEntregados','observacionesEntrega','fechaDevolucionReal'])
    const { estado, ...datos } = req.body
    const acciones = { aprobado: hu4.aprobar, rechazado: hu4.rechazar, activo: hu4.entregar, devuelto: hu4.devolver }
    if (!Object.hasOwn(acciones, estado)) throw new ErrorPrestamo(400, 'Estado inválido. Usa aprobado, rechazado, activo o devuelto.')
    req.body = datos
    return acciones[estado](req, res)
  } catch (error) { return responderErrorPrestamo(res, error) }
}

// Retirar y resolver usan los mismos bloqueos para no perder una aprobación simultánea.
const retirar = async (req, res) => {
  try { return res.json(await retirarPendiente(validarId(req.params.id), req.usuario.id)) }
  catch (error) { return responderErrorPrestamo(res, error) }
}
const remove = async (req, res) => {
  try { return res.json(await retirarPendiente(validarId(req.params.id), req.usuario.id, true)) }
  catch (error) { return responderErrorPrestamo(res, error) }
}

export default { findAll, findOne, create, cambiarEstado, retirar, remove }
