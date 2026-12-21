// Circulo verde sobre el avatar de quien esta en linea. El contenedor tiene que ser `relative`.
export default function OnlineDot({ size = 14 }: { size?: number }) {
  return (
    <span
      role="img"
      aria-label="En línea"
      style={{ width: size, height: size }}
      className="absolute bottom-0 right-0 rounded-full border-2 border-white bg-green-500"
    />
  )
}
