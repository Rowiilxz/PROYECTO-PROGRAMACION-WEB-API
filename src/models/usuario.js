import sequelize from '../config/database.js'
import { DataTypes } from 'sequelize'

const Usuario = sequelize.define('usuario', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING, allowNull: false },
  correo: { type: DataTypes.STRING, allowNull: false, unique: true },
  password: { type: DataTypes.STRING, allowNull: false },
  // HU1: opcionales en la tabla para no romper cuentas previas; el registro los exige según el rol.
  apellidos: { type: DataTypes.STRING, allowNull: true },
  carrera: { type: DataTypes.STRING, allowNull: true }, // estudiante
  ciclo: { type: DataTypes.INTEGER, allowNull: true }, // estudiante, 1-10
  almacen: { type: DataTypes.STRING, allowNull: true }, // encargado
  anexo: { type: DataTypes.STRING, allowNull: true }, // encargado, 4 dígitos
  celular: { type: DataTypes.STRING, allowNull: true }, // estudiante, opcional, 9 dígitos
  // Recuperación de contraseña: solo el hash del código temporal, nunca el código.
  recuperacionHash: { type: DataTypes.STRING, allowNull: true },
  recuperacionExpira: { type: DataTypes.DATE, allowNull: true },
  recuperacionIntentos: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  rol: {
    type: DataTypes.ENUM('estudiante', 'profesor', 'encargado'),
    allowNull: false,
  },
  // Saldo que HU5 podrá actualizar al registrar penalidades o su regularización.
  deudaPendiente: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
  estado: {
    type: DataTypes.ENUM('pendiente', 'activo'),
    defaultValue: 'activo',
  },
})

export default Usuario