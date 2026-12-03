import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import repository from '../repositories/usuarios.repository.js'
import {
  validarRegistro, validarPerfil, validarCambioPassword, validarSolicitudRecuperacion,
  validarConfirmacionRecuperacion, normalizarCorreo, usuarioPublico, ErrorUsuario,
} from '../utils/usuarios.validation.js'

const MINUTOS_RECUPERACION = 15
const MAX_INTENTOS_RECUPERACION = 5

export const responderErrorUsuario = (res, error) => {
  if (error instanceof ErrorUsuario) {
    const cuerpo = { success: false, message: error.message }
    if (Object.keys(error.errores).length) cuerpo.errores = error.errores
    return res.status(error.status).json(cuerpo)
  }
  console.log(error)
  return res.status(500).json({ success: false, message: 'Error interno.' })
}

const registro = async (req, res) => {
  try {
    const datos = validarRegistro(req.body)
    if (await repository.findByCorreo(datos.correo)) {
      throw new ErrorUsuario(409, 'Ese correo ya está registrado.', { correo: 'Este correo ya tiene un registro.' })
    }
    const estado = datos.rol === 'encargado' ? 'pendiente' : 'activo'
    const usuario = await repository.create({ ...datos, password: await bcrypt.hash(datos.password, 10), estado })
    if (!usuario) throw new ErrorUsuario(400, 'No se pudo registrar.')
    return res.status(201).json(usuarioPublico(usuario))
  } catch (error) {
    return responderErrorUsuario(res, error)
  }
}

const login = async (req, res) => {
  const { correo, password } = req.body ?? {}
  // Sin reglas de formato aquí: las cuentas creadas antes de HU1 deben poder seguir entrando.
  const usuario = await repository.findByCorreo(normalizarCorreo(correo))

  if (!usuario || typeof password !== 'string' || !(await bcrypt.compare(password, usuario.password))) {
    return res.status(401).json({ success: false, message: 'Correo o contraseña incorrectos.' })
  }
  if (usuario.estado === 'pendiente') {
    return res.status(403).json({ success: false, message: 'Tu cuenta está pendiente de aprobación.' })
  }

  const token = jwt.sign(
    { id: usuario.id, rol: usuario.rol },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  )
  return res.json({ token, usuario: usuarioPublico(usuario) })
}

const cuentaActual = async (req) => {
  const usuario = await repository.findOne(req.usuario.id)
  if (!usuario) throw new ErrorUsuario(404, 'No se encontró tu cuenta.')
  return usuario
}

const perfil = async (req, res) => {
  try {
    return res.json(usuarioPublico(await cuentaActual(req)))
  } catch (error) {
    return responderErrorUsuario(res, error)
  }
}

// Los campos editables dependen del rol guardado en la base (no del cuerpo de la petición).
const editarPerfil = async (req, res) => {
  try {
    const usuario = await cuentaActual(req)
    const cambios = validarPerfil(req.body, usuario.rol)
    if (cambios.correo && cambios.correo !== usuario.correo) {
      const otro = await repository.findByCorreo(cambios.correo)
      if (otro && otro.id !== usuario.id) {
        throw new ErrorUsuario(409, 'Ese correo ya está registrado.', { correo: 'Este correo ya tiene un registro.' })
      }
    }
    const actualizado = await repository.update(cambios, usuario.id)
    if (!actualizado) throw new ErrorUsuario(400, 'No se pudo actualizar.')
    return res.json(usuarioPublico(actualizado))
  } catch (error) {
    return responderErrorUsuario(res, error)
  }
}

const cambiarPassword = async (req, res) => {
  try {
    const { actual, nueva } = validarCambioPassword(req.body)
    const usuario = await cuentaActual(req)
    if (!(await bcrypt.compare(actual, usuario.password))) {
      throw new ErrorUsuario(400, 'La contraseña actual no es correcta.', { actual: 'La contraseña actual no es correcta.' })
    }
    await repository.update({ password: await bcrypt.hash(nueva, 10) }, usuario.id)
    return res.json({ success: true, message: 'Contraseña actualizada.' })
  } catch (error) {
    return responderErrorUsuario(res, error)
  }
}

const hashCodigo = (codigo) => createHash('sha256').update(codigo).digest()

// Paso 1: genera un código de 6 dígitos válido 15 minutos. No hay envío de correo real:
// el código solo se devuelve en la respuesta cuando NODE_ENV=development.
// La respuesta es la misma exista o no la cuenta, para no revelar qué correos están registrados.
const solicitarRecuperacion = async (req, res) => {
  try {
    const { correo } = validarSolicitudRecuperacion(req.body)
    const respuesta = { success: true, message: `Si el correo está registrado, se generó un código de recuperación válido por ${MINUTOS_RECUPERACION} minutos.` }
    const usuario = await repository.findByCorreo(correo)
    if (usuario) {
      const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0')
      await repository.update({
        recuperacionHash: hashCodigo(codigo).toString('hex'),
        recuperacionExpira: new Date(Date.now() + MINUTOS_RECUPERACION * 60_000),
        recuperacionIntentos: 0,
      }, usuario.id)
      if (process.env.NODE_ENV === 'development') respuesta.codigoDesarrollo = codigo
    }
    return res.json(respuesta)
  } catch (error) {
    return responderErrorUsuario(res, error)
  }
}

// Paso 2: con el código correcto y vigente se guarda la nueva contraseña. Tras 5 intentos fallidos el código se anula.
const confirmarRecuperacion = async (req, res) => {
  try {
    const { correo, codigo, nueva } = validarConfirmacionRecuperacion(req.body)
    const invalido = new ErrorUsuario(400, 'El código no es válido o ya venció. Solicita uno nuevo.', { codigo: 'Código inválido o vencido.' })
    const usuario = await repository.findByCorreo(correo)
    if (!usuario || !usuario.recuperacionHash || !usuario.recuperacionExpira ||
      new Date(usuario.recuperacionExpira) < new Date() || usuario.recuperacionIntentos >= MAX_INTENTOS_RECUPERACION) throw invalido
    if (!timingSafeEqual(hashCodigo(codigo), Buffer.from(usuario.recuperacionHash, 'hex'))) {
      await usuario.increment('recuperacionIntentos')
      throw invalido
    }
    await repository.update({
      password: await bcrypt.hash(nueva, 10),
      recuperacionHash: null, recuperacionExpira: null, recuperacionIntentos: 0,
    }, usuario.id)
    return res.json({ success: true, message: 'Contraseña restablecida. Ya puedes iniciar sesión.' })
  } catch (error) {
    return responderErrorUsuario(res, error)
  }
}

export default { registro, login, perfil, editarPerfil, cambiarPassword, solicitarRecuperacion, confirmarRecuperacion }
