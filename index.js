// Arranque local (npm run dev / npm start). Vercel usa app.js directamente.
import { variablesFaltantes, mensajeFaltantes, avisarDatabaseSsl } from './src/config/entorno.js'

// Se valida antes de cargar app.js y la base, para no terminar en ERR_INVALID_ARG_TYPE dentro de Sequelize.
const faltantes = variablesFaltantes(['DATABASE_URL', 'JWT_SECRET'])
if (faltantes.length > 0) {
  console.error(mensajeFaltantes(faltantes))
  process.exit(1)
}
avisarDatabaseSsl()

const { default: app } = await import('./app.js')
const { default: sequelize } = await import('./src/config/database.js')
await import('./src/models/relaciones.js')

// prueba
async function main() {
  try {
    await sequelize.sync({ alter: true })
    console.log('Modelos registrados:', Object.keys(sequelize.models))
    console.log('Base de datos sincronizada!')

    const PORT = process.env.PORT || 3000
    app.listen(PORT, () => {
      console.log('Aplicación ejecutándose en el puerto ' + PORT)
    })
  } catch (error) {
    console.log(error)
  }
}

main()
