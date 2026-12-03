import repository from '../repositories/usuarios.repository.js'
import { usuarioPublico, ErrorUsuario } from '../utils/usuarios.validation.js'
import { responderErrorUsuario } from './auth.controller.js'

const idDeRuta = (valor) => {
  if (!/^[1-9]\d{0,9}$/.test(valor) || Number(valor) > 2147483647) throw new ErrorUsuario(400, 'El id debe ser un entero positivo.')
  return Number(valor)
}

const findAll = async (req, res) => {
  const lista = await repository.findAll()
  if (!lista) return res.status(500).json({ success: false, message: 'Error al listar.' })
  return res.json(lista)
}

// El encargado aprueba a un encargado pendiente (HU1). Solo cuentas de encargado y solo si siguen pendientes.
const aprobar = async (req, res) => {
  try {
    const id = idDeRuta(req.params.id)
    const usuario = await repository.findOne(id)
    if (!usuario) throw new ErrorUsuario(404, 'No se encontró la cuenta.')
    if (usuario.rol !== 'encargado') throw new ErrorUsuario(409, 'Solo se aprueban cuentas de encargado.')
    if (usuario.estado !== 'pendiente') throw new ErrorUsuario(409, 'La cuenta ya está activa.')
    const actualizado = await repository.update({ estado: 'activo' }, id)
    if (!actualizado) throw new ErrorUsuario(400, 'No se pudo aprobar.')
    return res.json(usuarioPublico(actualizado))
  } catch (error) {
    return responderErrorUsuario(res, error)
  }
}

const remove = async (req, res) => {
  try {
    const id = idDeRuta(req.params.id)
    if (id === req.usuario.id) throw new ErrorUsuario(400, 'No puedes eliminar tu propia cuenta.')
    const resultado = await repository.remove(id)
    if (!resultado) throw new ErrorUsuario(404, 'No se encontró.')
    return res.json(resultado)
  } catch (error) {
    return responderErrorUsuario(res, error)
  }
}

export default { findAll, aprobar, remove }
