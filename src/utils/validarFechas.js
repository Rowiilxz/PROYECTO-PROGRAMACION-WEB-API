// Validación de las fechas y la duración de una solicitud de préstamo.
// Las fechas llegan como "AAAA-MM-DD" (como las manda el front) o como fecha ISO con hora.

const FORMATO = /^\d{4}-\d{2}-\d{2}/

const soloFecha = (valor) => String(valor).slice(0, 10)

const esFechaValida = (valor) => FORMATO.test(String(valor)) && !Number.isNaN(Date.parse(valor))

// Días de calendario entre dos fechas (ignora la hora)
const diasEntre = (desde, hasta) => {
  const [a1, m1, d1] = soloFecha(desde).split('-').map(Number)
  const [a2, m2, d2] = soloFecha(hasta).split('-').map(Number)
  return Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000)
}

// "Hoy" en Lima, porque el servidor puede estar en otra zona horaria
export const hoyEnLima = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' })

// Devuelve el mensaje de error, o null si todo está bien.
// duracionMax: días máximos del producto (null = sin límite).
export function validarFechasPrestamo({ fechaInicio, fechaDevolucion }, duracionMax, hoy = hoyEnLima()) {
  if (!esFechaValida(fechaInicio)) return 'La fecha de inicio no es válida.'
  if (!fechaDevolucion) return 'Falta la fecha de devolución.'
  if (!esFechaValida(fechaDevolucion)) return 'La fecha de devolución no es válida.'

  if (soloFecha(fechaInicio) < hoy) return 'La fecha de inicio no puede ser anterior a hoy.'

  if (Date.parse(fechaDevolucion) <= Date.parse(fechaInicio)) {
    return 'La devolución debe ser posterior a la fecha de inicio.'
  }

  const dias = diasEntre(fechaInicio, fechaDevolucion)
  if (duracionMax !== null && duracionMax !== undefined && dias > duracionMax) {
    return `La duración máxima de este equipo es de ${duracionMax} días.`
  }

  return null
}
