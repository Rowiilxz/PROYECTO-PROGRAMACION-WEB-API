import * as hu4 from './aprobaciones.controller.js'
import { objetoPrestamo, ErrorPrestamo, idDeCampo, validarDatosSolicitud, validarFiltrosMisSolicitudes } from '../utils/prestamos.validation.js'
import { retirarPendiente, exigirSolicitanteHabilitado, unidadesLibresParaSolicitud } from '../repositories/aprobaciones.repository.js'
import { validarId } from '../utils/prestamos.validation.js'
import { responderErrorPrestamo } from '../utils/prestamos.response.js'
import repository from '../repositories/prestamos.repository.js'
import equiposRepository from '../repositories/equipos.repository.js'
import productosRepository from '../repositories/productos.repository.js'
import { validarFechasPrestamo } from '../utils/validarFechas.js'

// El encargado ve todos los préstamos; los demás, solo los suyos ("Mis solicitudes", HU3).
// Sin parámetros: lista completa (forma previa). ?estado= filtra y sigue devolviendo una lista.
// Con ?page= o ?limit=: { data, meta, contadores } paginado.
const findAll = async (req, res) => {
  try {
    const filtros = validarFiltrosMisSolicitudes(req.query)
    const usuarioId = req.usuario.rol === 'encargado' ? undefined : req.usuario.id
    if (!filtros.paginado) return res.json(await repository.listar({ usuarioId, estado: filtros.estado }))
    return res.json(await repository.listarPaginado({ usuarioId, ...filtros }))
  } catch (error) { return responderErrorPrestamo(res, error) }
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
  try {
    const { equipoId, productoId, fechaInicio, fechaDevolucion, curso, motivo } = req.body || {}
    const enviado = (valor) => valor !== undefined && valor !== null && valor !== ''

    if ((!enviado(equipoId) && !enviado(productoId)) || !fechaInicio) {
      throw new ErrorPrestamo(400, 'Faltan el equipo (o producto) o la fecha de inicio.')
    }
    // 400: ids con formato inválido (antes de consultar la base)
    const idEquipo = enviado(equipoId) ? idDeCampo(equipoId, 'equipoId') : null
    const idProducto = !idEquipo && enviado(productoId) ? idDeCampo(productoId, 'productoId') : null
    // 400: curso obligatorio y motivo de al menos 20 caracteres (como el formulario del front)
    const datosSolicitud = validarDatosSolicitud({ curso, motivo })

    let equipo = null
    let producto = null
    if (idEquipo) {
      equipo = await equiposRepository.findOne(idEquipo)
      if (!equipo) throw new ErrorPrestamo(404, 'El equipo no existe.')
      if (equipo.estado !== 'disponible') throw new ErrorPrestamo(409, 'El equipo no está disponible.')
      if (equipo.productoId) producto = await productosRepository.findOne(equipo.productoId)
    } else {
      producto = await productosRepository.findOne(idProducto)
      if (!producto) throw new ErrorPrestamo(404, 'El producto no existe.')
    }

    // Fechas y duración (el límite sale del producto; null = sin límite)
    const errorFechas = validarFechasPrestamo({ fechaInicio, fechaDevolucion }, producto ? producto.duracionMax : null)
    if (errorFechas) throw new ErrorPrestamo(400, errorFechas)

    // 409: solicitante activo y sin deuda; disponibilidad real en todo el rango
    await exigirSolicitanteHabilitado(req.usuario.id)
    const libres = await unidadesLibresParaSolicitud({ producto, equipo, fechaInicio, fechaDevolucion })
    if (!libres.length) {
      throw new ErrorPrestamo(409, equipo
        ? 'El equipo ya está comprometido en las fechas solicitadas.'
        : 'No hay unidades libres de este producto en las fechas solicitadas.')
    }

    const prestamo = await repository.create({
      usuarioId: req.usuario.id, // sale del token, no del body
      equipoId: equipo ? equipo.id : null,
      productoId: producto ? producto.id : null,
      fechaInicio,
      fechaDevolucion,
      ...datosSolicitud,
    })

    if (!prestamo) throw new ErrorPrestamo(400, 'No se pudo crear.')
    return res.status(201).json(prestamo)
  } catch (error) { return responderErrorPrestamo(res, error) }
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
