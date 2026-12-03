import Sequelize from 'sequelize'
import pg from 'pg'
// entorno.js carga .env (dotenv) y explica qué falta si DATABASE_URL no está definida.
import { requerirVariable } from './entorno.js'

const sequelize = new Sequelize(requerirVariable('DATABASE_URL'), {
  dialect: 'postgres',
  dialectModule: pg,
  logging: false,
  dialectOptions: {
    ssl: process.env.DATABASE_SSL === 'false' ? false : { require: true, rejectUnauthorized: false },
  },
})

export default sequelize
