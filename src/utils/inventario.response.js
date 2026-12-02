export function responderErrorInventario(res, error) {
  let status = error.status || 500
  let message = error.message
  if (error.name === 'SequelizeUniqueConstraintError') { status = 409; message = 'El código o la combinación de marca y modelo ya existe.' }
  if (error.name === 'SequelizeForeignKeyConstraintError') { status = 409; message = 'El registro tiene relaciones que impiden esta operación.' }
  if (status === 500) message = 'No se pudo completar la operación de inventario.'
  return res.status(status).json({ success: false, message, ...(error.errores && Object.keys(error.errores).length ? { errores: error.errores } : {}) })
}
