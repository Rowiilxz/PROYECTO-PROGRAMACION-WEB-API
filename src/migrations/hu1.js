import { pathToFileURL } from 'node:url'
import sequelize from '../config/database.js'

// HU1: datos de perfil del estudiante y del encargado. Aditiva e idempotente: columnas opcionales,
// así las cuentas ya existentes (y el seed) siguen funcionando sin cambios.
export async function migrarUsuarios() {
  await sequelize.query(`ALTER TABLE usuarios
    ADD COLUMN IF NOT EXISTS apellidos VARCHAR(255),
    ADD COLUMN IF NOT EXISTS carrera VARCHAR(255),
    ADD COLUMN IF NOT EXISTS ciclo INTEGER,
    ADD COLUMN IF NOT EXISTS almacen VARCHAR(255),
    ADD COLUMN IF NOT EXISTS anexo VARCHAR(255),
    ADD COLUMN IF NOT EXISTS celular VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "recuperacionHash" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "recuperacionExpira" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "recuperacionIntentos" INTEGER NOT NULL DEFAULT 0`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  migrarUsuarios()
    .then(() => console.log('Migración HU1 completada.'))
    .catch(() => { console.error('No se pudo migrar HU1. Comprueba la conexión y los permisos.'); process.exitCode = 1 })
    .finally(() => sequelize.close())
}
