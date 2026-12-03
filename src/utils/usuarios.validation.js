// HU1: reglas de cuenta alineadas con RegisterPage, RegistroEncargado, Cuenta, CuentaEncargado y Recuperar del front.
export class ErrorUsuario extends Error {
  constructor(status, message, errores = {}) { super(message); this.status = status; this.errores = errores }
}

export const CARRERAS = ['Ingeniería Civil', 'Ingeniería Electrónica', 'Ingeniería Industrial', 'Ingeniería de Sistemas']
export const CICLOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
export const ALMACENES = ['Almacén H-102', 'Almacén N-005', 'Laboratorio de Electrónica H-210']
// El profesor no tiene pantalla de registro en el front, pero el API ya lo admitía: se conserva con correo del personal.
export const DOMINIOS = { estudiante: 'aloe.ulima.edu.pe', encargado: 'ulima.edu.pe', profesor: 'ulima.edu.pe' }
// Datos propios de cada rol (además de nombres, apellidos y correo).
export const CAMPOS_ROL = { estudiante: ['carrera', 'ciclo', 'celular'], encargado: ['almacen', 'anexo'], profesor: [] }

const MENSAJE_PASSWORD = 'Mínimo 8 caracteres, una mayúscula y un número.'

// Lo único que se devuelve de un usuario: nunca contraseña, deuda ni datos de recuperación.
export const usuarioPublico = (u) => ({
  id: u.id,
  nombre: u.nombre,
  apellidos: u.apellidos ?? null,
  correo: u.correo,
  rol: u.rol,
  estado: u.estado,
  carrera: u.carrera ?? null,
  ciclo: u.ciclo ?? null,
  celular: u.celular ?? null,
  almacen: u.almacen ?? null,
  anexo: u.anexo ?? null,
})
export const COLUMNAS_PRIVADAS = ['password', 'recuperacionHash', 'recuperacionExpira', 'recuperacionIntentos']

// Devuelve el mensaje de error o null si la contraseña cumple las reglas del front.
export function errorPassword(valor) {
  if (typeof valor !== 'string' || !valor) return 'Ingresa una contraseña.'
  // bcrypt solo usa los primeros 72 bytes; más allá la contraseña no sería la que el usuario cree.
  if (valor.length < 8 || Buffer.byteLength(valor) > 72 || !/[A-Z]/.test(valor) || !/\d/.test(valor)) return MENSAJE_PASSWORD
  return null
}

export function normalizarCorreo(valor) {
  return typeof valor === 'string' ? valor.trim().toLowerCase() : ''
}

function objeto(body, mensaje) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ErrorUsuario(400, mensaje)
}
function lanzarSiHay(errores, mensaje) {
  if (Object.keys(errores).length) throw new ErrorUsuario(400, mensaje, errores)
}

// Validadores por campo: devuelven [valorLimpio, mensajeDeError | null].
const CAMPO = {
  nombres: (v) => texto(v) ? [texto(v), null] : [null, 'Ingresa tus nombres (máximo 100 caracteres).'],
  apellidos: (v) => texto(v) ? [texto(v), null] : [null, 'Ingresa tus apellidos (máximo 100 caracteres).'],
  carrera: (v) => CARRERAS.includes(v) ? [v, null] : [null, 'Selecciona una carrera válida.'],
  ciclo: (v) => {
    const n = Number(v)
    return CICLOS.includes(n) && /^\d+$/.test(String(v ?? '').trim()) ? [n, null] : [null, 'El ciclo debe ser un número del 1 al 10.']
  },
  // Opcional: vacío o null lo borra.
  celular: (v) => {
    if (v === null || v === '' ) return [null, null]
    const limpio = typeof v === 'string' ? v.trim() : ''
    return /^9\d{8}$/.test(limpio) ? [limpio, null] : [null, 'Ingresa un celular de 9 dígitos que empiece con 9.']
  },
  almacen: (v) => ALMACENES.includes(v) ? [v, null] : [null, `Selecciona el almacén asignado: ${ALMACENES.join(', ')}.`],
  anexo: (v) => {
    const limpio = typeof v === 'string' ? v.trim() : ''
    return /^\d{4}$/.test(limpio) ? [limpio, null] : [null, 'El anexo debe tener 4 dígitos.']
  },
}
function texto(valor, max = 100) {
  return typeof valor === 'string' && valor.trim() && valor.trim().length <= max ? valor.trim() : null
}
function correoDeRol(valor, rol) {
  const correo = normalizarCorreo(valor)
  const dominio = DOMINIOS[rol]
  if (!correo) return [correo, 'Ingresa tu correo institucional.']
  if (dominio && !new RegExp(`^[^\\s@]+@${dominio.replace(/\./g, '\\.')}$`).test(correo)) return [correo, `El correo debe terminar en @${dominio}`]
  return [correo, null]
}

// Acepta los nombres de campo del front (nombres, contrasena, confirmar…) y los del API (nombre, password).
export function validarRegistro(body) {
  objeto(body, 'Envía los datos del registro en JSON.')
  const errores = {}
  const rol = body.rol
  if (!Object.hasOwn(DOMINIOS, rol)) errores.rol = 'El rol debe ser estudiante o encargado.'
  const datos = { rol }
  const aplicar = (campo, [valor, error], destino = campo) => { if (error) errores[campo] = error; else datos[destino] = valor }

  aplicar('nombres', CAMPO.nombres(body.nombres ?? body.nombre), 'nombre')
  aplicar('apellidos', CAMPO.apellidos(body.apellidos))
  const [correo, errorCorreo] = correoDeRol(body.correo, rol)
  if (errorCorreo) errores.correo = errorCorreo
  datos.correo = correo

  const password = body.password ?? body.contrasena
  const problema = errorPassword(password)
  if (problema) errores.password = problema
  const confirmar = body.confirmar ?? body.confirmarContrasena
  if (!problema && confirmar !== undefined && confirmar !== password) errores.confirmar = 'Las contraseñas no coinciden.'
  datos.password = password

  // En el registro todos los datos del rol son obligatorios, salvo el celular.
  for (const campo of CAMPOS_ROL[rol] ?? []) {
    if (campo === 'celular' && (body.celular === undefined || body.celular === '')) continue
    aplicar(campo, CAMPO[campo](body[campo]))
  }

  lanzarSiHay(errores, 'Revisa los campos del registro.')
  return datos
}

// Edición parcial de la propia cuenta: solo los campos enviados, y solo los que corresponden al rol.
export function validarPerfil(body, rol) {
  objeto(body, 'Envía los cambios del perfil en JSON.')
  const editables = ['nombres', 'nombre', 'apellidos', 'correo', ...(CAMPOS_ROL[rol] ?? [])]
  const ajenos = Object.keys(body).filter((c) => !editables.includes(c))
  if (ajenos.length) {
    throw new ErrorUsuario(400, 'Hay campos que no se pueden editar desde el perfil.', Object.fromEntries(ajenos.map((c) => [c, 'No editable para tu cuenta.'])))
  }
  if (!Object.keys(body).length) throw new ErrorUsuario(400, 'No enviaste cambios.')
  if (body.nombres !== undefined && body.nombre !== undefined) throw new ErrorUsuario(400, 'Envía nombres o nombre, no ambos.')

  const errores = {}
  const cambios = {}
  for (const [campo, valor] of Object.entries(body)) {
    if (campo === 'correo') {
      const [correo, error] = correoDeRol(valor, rol)
      if (error) errores.correo = error; else cambios.correo = correo
      continue
    }
    const clave = campo === 'nombre' ? 'nombres' : campo
    const [limpio, error] = CAMPO[clave](valor)
    if (error) errores[clave] = error; else cambios[clave === 'nombres' ? 'nombre' : clave] = limpio
  }
  lanzarSiHay(errores, 'Revisa los campos del perfil.')
  return cambios
}

function nuevaPassword(body, errores) {
  const nueva = body.nueva ?? body.contrasena
  const problema = errorPassword(nueva)
  if (problema) errores.nueva = problema
  if (!problema && body.confirmar !== undefined && body.confirmar !== nueva) errores.confirmar = 'Las contraseñas no coinciden.'
  return nueva
}

export function validarCambioPassword(body) {
  objeto(body, 'Envía las contraseñas en JSON.')
  const errores = {}
  if (typeof body.actual !== 'string' || !body.actual) errores.actual = 'Ingresa tu contraseña actual.'
  const nueva = nuevaPassword(body, errores)
  if (!errores.nueva && nueva === body.actual) errores.nueva = 'Debe ser distinta de la actual.'
  lanzarSiHay(errores, 'Revisa las contraseñas.')
  return { actual: body.actual, nueva }
}

// Recuperación: acepta cualquiera de los dos dominios institucionales, como Recuperar.jsx.
export function validarSolicitudRecuperacion(body) {
  objeto(body, 'Envía tu correo en JSON.')
  const correo = normalizarCorreo(body.correo)
  if (!/^[^\s@]+@(?:aloe\.)?ulima\.edu\.pe$/.test(correo)) {
    throw new ErrorUsuario(400, 'Revisa tu correo.', { correo: 'Usa tu correo institucional (@aloe.ulima.edu.pe o @ulima.edu.pe).' })
  }
  return { correo }
}

export function validarConfirmacionRecuperacion(body) {
  const { correo } = validarSolicitudRecuperacion(body)
  const errores = {}
  const codigo = typeof body.codigo === 'string' ? body.codigo.trim() : ''
  if (!/^\d{6}$/.test(codigo)) errores.codigo = 'El código tiene 6 dígitos.'
  const nueva = nuevaPassword(body, errores)
  lanzarSiHay(errores, 'Revisa los datos de recuperación.')
  return { correo, codigo, nueva }
}
