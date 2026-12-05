// Listas fijas del sistema (antes estaban escritas en el front).
// El front las pide con GET /catalogos y las validaciones del API usan estas mismas listas.

export const CATEGORIAS = [
  { id: 'robotica', nombre: 'Robótica', etiqueta: 'ROBÓTICA' },
  { id: 'medicion', nombre: 'Medición', etiqueta: 'MEDICIÓN' },
  { id: 'audiovisual', nombre: 'Audiovisual', etiqueta: 'AUDIOVISUAL' },
  { id: 'computo', nombre: 'Cómputo', etiqueta: 'CÓMPUTO' },
  { id: 'redes', nombre: 'Redes', etiqueta: 'REDES' },
  { id: 'fisica', nombre: 'Laboratorio de física', etiqueta: 'LAB. FÍSICA' }
]

export const CARRERAS = ['Ingeniería Civil', 'Ingeniería Electrónica', 'Ingeniería Industrial', 'Ingeniería de Sistemas']

export const CICLOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

export const ALMACENES = ['Almacén H-102', 'Almacén N-005', 'Laboratorio de Electrónica H-210']

// Ubicaciones posibles de una unidad física (registro de unidades, HU-2)
export const UBICACIONES = [
  'Almacén H-102',
  'Almacén H-102 · anaquel 3',
  'Almacén N-005',
  'Lab. Electrónica H-210',
  'Servicio técnico externo'
]

export const CURSOS = [
  'IN324 Laboratorio de Circuitos Electrónicos · Ing. Elena Rivas',
  'IN251 Sistemas Digitales · Ing. Marco Paredes',
  'IN418 Instrumentación y Control · Ing. Lucía Salazar',
  'IN305 Redes de Computadoras · Ing. Jorge Valdivia',
  'IN132 Física Experimental · Ing. Patricia Núñez'
]

export const MOTIVOS_RECHAZO = ['Penalidad pendiente', 'Sin unidades disponibles', 'Equipo en mantenimiento', 'Datos incompletos', 'Otro']

export const RECOJO = {
  lugar: 'Almacén H-102',
  horario: 'lunes a viernes de 08:00 a 19:00'
}
