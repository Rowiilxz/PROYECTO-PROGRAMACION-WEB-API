export function responderErrorPrestamo(res, error) {
  const status = error.status || (error.name === 'SequelizeUniqueConstraintError' ? 409 : 500)
  const message = error.name === 'SequelizeUniqueConstraintError' ? 'El código del préstamo ya existe.' : status === 500 ? 'No se pudo completar la operación del préstamo.' : error.message
  return res.status(status).json({ success: false, message, ...(error.errores ? { errores: error.errores } : {}) })
}
