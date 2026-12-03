import { pathToFileURL } from 'node:url'
import sequelize from '../config/database.js'
import '../models/relaciones.js'
import { migrarUsuarios } from './hu1.js'

// Aditiva e idempotente. Nunca usa force, DROP, TRUNCATE ni sync({ alter:true }).
export async function migrarInventario() {
  await sequelize.sync()
  // Las columnas HU1 de usuarios deben existir antes de que HU2/HU4 lean o creen usuarios.
  await migrarUsuarios()
  // PostgreSQL debe confirmar el nuevo valor ENUM antes de utilizarlo.
  await sequelize.query(`ALTER TYPE "enum_equipos_estado" ADD VALUE IF NOT EXISTS 'de_baja'`)
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(`ALTER TABLE productos
      ADD COLUMN IF NOT EXISTS fotos JSONB NOT NULL DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS accesorios JSONB NOT NULL DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS eliminado BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "requiereAutorizacion" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "admiteRenovacion" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS penalizacion NUMERIC(10,2) NOT NULL DEFAULT 15`, { transaction })
    await sequelize.query(`ALTER TABLE productos ALTER COLUMN imagen TYPE TEXT`, { transaction })
    await sequelize.query(`ALTER TABLE equipos
      ADD COLUMN IF NOT EXISTS ubicacion VARCHAR(255),
      ADD COLUMN IF NOT EXISTS observaciones TEXT,
      ADD COLUMN IF NOT EXISTS "motivoEstado" TEXT,
      ADD COLUMN IF NOT EXISTS "historialEstados" JSONB NOT NULL DEFAULT '[]'`, { transaction })
    await sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS productos_marca_modelo_hu2
      ON productos (lower(btrim(marca)), lower(btrim(modelo)))
      WHERE eliminado = false AND marca IS NOT NULL AND modelo IS NOT NULL
        AND btrim(marca) <> '' AND btrim(modelo) <> ''`, { transaction })
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  migrarInventario()
    .then(() => console.log('Migración HU2 completada.'))
    .catch(() => { console.error('No se pudo migrar HU2. Comprueba la conexión, permisos y posibles marcas/modelos duplicados.'); process.exitCode = 1 })
    .finally(() => sequelize.close())
}
