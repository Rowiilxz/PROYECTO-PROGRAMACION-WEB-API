// Punto de entrada del servidor: npm run dev / npm start en local y en Render (Start Command: npm start).
// app.js solo define la aplicación Express; las pruebas la importan sin abrir este arranque.
import { variablesFaltantes, mensajeFaltantes, avisarDatabaseSsl, syncConAlter, esProduccion } from './src/config/entorno.js'
import { leerOrigenes } from './src/config/cors.js'

// Se valida antes de cargar app.js y la base, para no terminar en ERR_INVALID_ARG_TYPE dentro de Sequelize.
const faltantes = variablesFaltantes(['DATABASE_URL', 'JWT_SECRET'])
if (faltantes.length > 0) {
  console.error(mensajeFaltantes(faltantes))
  process.exit(1)
}
avisarDatabaseSsl()

let alter
try {
  alter = syncConAlter()
} catch (error) {
  console.error(error.message)
  process.exit(1)
}

const cors = leerOrigenes()
if (cors.invalidos.length) console.warn(`Aviso: CORS_ORIGINS tiene entradas ignoradas (usa protocolo + dominio, sin ruta): ${cors.invalidos.join(', ')}`)
if (cors.porDefecto && esProduccion()) console.warn('Aviso: CORS_ORIGINS no está definida; solo se aceptan orígenes locales. Agrega el dominio de Vercel.')

const { default: app } = await import('./app.js')
const { default: sequelize } = await import('./src/config/database.js')
await import('./src/models/relaciones.js')

async function main() {
  try {
    // Sin alter: solo crea tablas que falten. Las columnas nuevas llegan por las migraciones (npm run migrate:hu4).
    await sequelize.sync(alter ? { alter: true } : {})
    console.log(`Base de datos sincronizada (${alter ? 'sync con alter' : 'sync sin alter'}). Modelos: ${Object.keys(sequelize.models).join(', ')}`)
    console.log(`CORS: ${cors.origenes.join(', ')}${cors.porDefecto ? ' (por defecto, solo desarrollo)' : ''}`)
  } catch (error) {
    // Sin base no se abre el puerto: Render marca el despliegue como fallido en lugar de quedar a medias.
    console.error('No se pudo iniciar: falló la conexión o sincronización con la base de datos.')
    console.error(error.message)
    await sequelize.close().catch(() => {})
    process.exit(1)
  }

  const PORT = process.env.PORT || 3000
  const server = app.listen(PORT, () => console.log('Aplicación ejecutándose en el puerto ' + PORT))
  server.on('error', (error) => {
    console.error(`No se pudo abrir el puerto ${PORT}: ${error.code === 'EADDRINUSE' ? 'ya está en uso' : error.message}`)
    process.exit(1)
  })
}

main()
