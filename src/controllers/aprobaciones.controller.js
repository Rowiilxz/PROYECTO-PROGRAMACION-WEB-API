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
