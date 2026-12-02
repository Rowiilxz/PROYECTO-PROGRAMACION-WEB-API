import { pathToFileURL } from 'node:url'
import sequelize from '../config/database.js'
import { migrarInventario } from './hu2.js'

export async function migrarAprobaciones() {
  await migrarInventario()
  await sequelize.query(`ALTER TYPE "enum_prestamos_estado" ADD VALUE IF NOT EXISTS 'aprobado'`)
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS "deudaPendiente" NUMERIC(10,2) NOT NULL DEFAULT 0`, { transaction })
    await sequelize.query(`ALTER TABLE prestamos
      ADD COLUMN IF NOT EXISTS codigo VARCHAR(255),
      ADD COLUMN IF NOT EXISTS "aprobadoEn" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "aprobadoPor" INTEGER REFERENCES usuarios(id),
      ADD COLUMN IF NOT EXISTS "motivoAprobacion" TEXT,
      ADD COLUMN IF NOT EXISTS "fechaEntrega" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "entregadoPor" INTEGER REFERENCES usuarios(id),
      ADD COLUMN IF NOT EXISTS "accesoriosEntregados" JSONB NOT NULL DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS "observacionesEntrega" TEXT,
      ADD COLUMN IF NOT EXISTS constancia JSONB,
      ADD COLUMN IF NOT EXISTS "fechaDevolucionReal" TIMESTAMPTZ`, { transaction })
    await sequelize.query(`UPDATE prestamos SET codigo = 'PRE-' || to_char(COALESCE("createdAt", now()), 'YYYY') || '-' ||
      lpad(id::text, GREATEST(4, length(id::text)), '0') WHERE codigo IS NULL AND estado IN ('aprobado','activo','devuelto')`, { transaction })
    await sequelize.query(`CREATE UNIQUE INDEX IF NOT EXISTS prestamos_codigo_hu4 ON prestamos(codigo) WHERE codigo IS NOT NULL`, { transaction })
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  migrarAprobaciones().then(() => console.log('Migración HU4 completada.'))
    .catch(() => { console.error('No se pudo migrar HU4. Revisa conexión, permisos y códigos duplicados.'); process.exitCode = 1 })
    .finally(() => sequelize.close())
}
