export function textoPeticiones(cantidad: number): string {
  return `${cantidad} ${cantidad === 1 ? "petición" : "peticiones"}`;
}

export function segundosRestantes(hasta: number, ahora: number): number {
  return Math.max(0, Math.ceil((hasta - ahora) / 1000));
}
