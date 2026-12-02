import { listarBandeja, listarVigentes } from '../repositories/bandeja.repository.js'
import { validarFiltrosPrestamo, ErrorPrestamo, objetoPrestamo } from '../utils/prestamos.validation.js'
import * as repository from '../repositories/aprobaciones.repository.js'
import { validarId, validarAprobacion, validarRechazo, validarEntrega, validarReprogramacion } from '../utils/prestamos.validation.js'
import { responderErrorPrestamo } from '../utils/prestamos.response.js'

export const aprobar = async (req, res) => {
  try { return res.json(await repository.aprobarSolicitud(validarId(req.params.id), validarAprobacion(req.body), req.usuario.id)) }
  catch (error) { return responderErrorPrestamo(res, error) }
}
export const rechazar = async (req, res) => {
  try { return res.json(await repository.rechazarSolicitud(validarId(req.params.id), validarRechazo(req.body), req.usuario.id)) }
  catch (error) { return responderErrorPrestamo(res, error) }
}
export const entregar = async (req, res) => {
  try { return res.json(await repository.registrarEntrega(validarId(req.params.id), validarEntrega(req.body), req.usuario.id)) }
  catch (error) { return responderErrorPrestamo(res, error) }
}
export const reprogramar = async (req, res) => {
  try { return res.json(await repository.reprogramarSolicitud(validarId(req.params.id), validarReprogramacion(req.body), req.usuario.id)) }
  catch (error) { return responderErrorPrestamo(res, error) }
}

export const bandeja = async (req, res) => {
  try {
    const filtros = validarFiltrosPrestamo(req.query)
    if (filtros.vencimiento) throw new ErrorPrestamo(400, 'El filtro de vencimiento pertenece a préstamos vigentes.')
    return res.json(await listarBandeja(filtros, req.usuario.id))
  } catch (error) { return responderErrorPrestamo(res, error) }
}
export const vigentes = async (req, res) => {
  try {
    const filtros = validarFiltrosPrestamo(req.query)
    if (!['todos','activo'].includes(filtros.estado)) throw new ErrorPrestamo(400, 'Préstamos vigentes solo admite estado activo.')
    return res.json(await listarVigentes(filtros, req.usuario.id))
  } catch (error) { return responderErrorPrestamo(res, error) }
}
export const constancia = async (req, res) => {
  try { return res.json(await repository.consultarConstancia(validarId(req.params.id), req.usuario.id)) }
  catch (error) { return responderErrorPrestamo(res, error) }
}
export const unidades = async (req, res) => {
  try { return res.json(await repository.consultarUnidades(validarId(req.params.id), req.usuario.id)) }
  catch (error) { return responderErrorPrestamo(res, error) }
}

export const devolver = async (req, res) => {
  try {
    objetoPrestamo(req.body, ['fechaDevolucionReal'])
    const valor = req.body.fechaDevolucionReal
    if (valor !== undefined && (typeof valor !== 'string' || !/T.*(Z|[+-]\d{2}:\d{2})$/.test(valor) || !Number.isFinite(Date.parse(valor)))) throw new ErrorPrestamo(400, 'Envía fechaDevolucionReal en formato ISO con zona horaria.')
    return res.json(await repository.devolverCompatible(validarId(req.params.id), valor ? new Date(valor) : new Date(), req.usuario.id))
  } catch (error) { return responderErrorPrestamo(res, error) }
}
