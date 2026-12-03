import { Usuario } from '../models/relaciones.js'
import RepositoryBase from './RepositoryBase.js'
import { where, fn, col } from 'sequelize'
import { COLUMNAS_PRIVADAS } from '../utils/usuarios.validation.js'

const repository = new RepositoryBase(Usuario)

// Nunca devolvemos la contraseña en las listas
repository.findAll = async () => {
  try {
    return await Usuario.findAll({
      attributes: { exclude: COLUMNAS_PRIVADAS },
    })
  } catch (error) {
    console.log(error)
    return null
  }
}

repository.findByCorreo = async (correo) => {
  try {
    if (typeof correo !== 'string' || !correo) return null
    // Sin distinguir mayúsculas: "Ana@aloe…" y "ana@aloe…" son la misma cuenta.
    return await Usuario.findOne({ where: where(fn('lower', col('correo')), correo.trim().toLowerCase()) })
  } catch (error) {
    console.log(error)
    return null
  }
}

export default repository