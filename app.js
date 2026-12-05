import express from 'express'
import cors from 'cors'
import sequelize from './src/config/database.js'
import authRouter from './src/routes/auth.routes.js'
import equiposRouter from './src/routes/equipos.routes.js'
import prestamosRouter from './src/routes/prestamos.routes.js'
import productosRouter from './src/routes/productos.routes.js'
import usuariosRouter from './src/routes/usuarios.routes.js'
import catalogosRouter from './src/routes/catalogos.routes.js'
import { verificarToken } from './src/middlewares/auth.js'
import { opcionesCors } from './src/config/cors.js'

const app = express()
// Solo los orígenes de CORS_ORIGINS (o los locales de Vite si no está definida).
app.use(cors(opcionesCors()))
app.use(express.json())

app.get('/', (req, res) => res.json({ message: 'HEALTHY', code: 200 }))

// Estado público: no expone tablas ni mensajes internos (el detalle queda en el log del servidor).
app.get('/health', async (req, res) => {
  try {
    await sequelize.authenticate()
    res.json({ db: 'conectada' })
  } catch (error) {
    console.error('Health check: sin conexión a la base de datos.', error.message)
    res.status(503).json({ db: 'error' })
  }
})

// Público: registro y login
app.use('/auth', authRouter)

// Público: listas fijas (categorías, carreras, almacenes, cursos, motivos de rechazo y recojo)
app.use('/catalogos', catalogosRouter)
app.use('/productos', productosRouter)
// Protegido: hace falta sesión (y luego cada ruta filtra por rol)
app.use('/equipos', verificarToken, equiposRouter)
app.use('/prestamos', verificarToken, prestamosRouter)
app.use('/usuarios', verificarToken, usuariosRouter)

// Ruta inexistente: JSON en lugar de la página HTML de Express.
app.use((req, res) => res.status(404).json({ success: false, message: 'Ruta no encontrada.' }))

// Todos los errores en JSON y sin detalles internos (el detalle queda en el log del servidor).
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  if (error.type === 'entity.parse.failed') return res.status(400).json({ success: false, message: 'El cuerpo debe ser JSON válido.' })
  if (error.type === 'entity.too.large') return res.status(413).json({ success: false, message: 'El cuerpo de la solicitud es demasiado grande.' })
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500 ? error.status : 500
  if (status === 500) console.error(error)
  return res.status(status).json({ success: false, message: status === 500 ? 'Error interno del servidor.' : 'Solicitud inválida.' })
})

export default app
