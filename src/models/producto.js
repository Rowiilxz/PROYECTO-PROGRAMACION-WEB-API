import sequelize from '../config/database.js'
import { DataTypes } from 'sequelize'

// Un producto es el "tipo" de equipo que se ve en el catálogo (ej. Osciloscopio TBS1052B).
// Cada unidad física de ese producto es un Equipo.
const Producto = sequelize.define('producto', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  codigo: { type: DataTypes.STRING, allowNull: false, unique: true }, // INV-0001
  nombre: { type: DataTypes.STRING, allowNull: false },
  marca: { type: DataTypes.STRING },
  modelo: { type: DataTypes.STRING },
  categoria: { type: DataTypes.STRING }, // robotica, medicion...
  descripcion: { type: DataTypes.TEXT },
  imagen: { type: DataTypes.STRING }, // ruta de la foto
  fotos: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  accesorios: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  eliminado: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  requiereAutorizacion: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  admiteRenovacion: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  penalizacion: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 15 },
  duracionMax: { type: DataTypes.INTEGER, allowNull: true }, // días; null = sin límite
})

export default Producto