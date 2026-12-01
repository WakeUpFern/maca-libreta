type MarcaProps = {
  tamano?: number;
  trabajando?: boolean;
};

export function Marca({ tamano = 20, trabajando = false }: MarcaProps) {
  return (
    <span className={trabajando ? "marca marca-trabajando" : "marca"} aria-hidden="true">
      <svg width={tamano} height={tamano} viewBox="0 0 24 24" fill="currentColor">
        <path d="M5 4a2 2 0 0 1 2-2h8.5L20 6.5V20a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z" />
        <path d="M15.5 2v3a1.5 1.5 0 0 0 1.5 1.5h3" fill="none" stroke="var(--maca-superficie)" strokeWidth="1.5" />
      </svg>
    </span>
  );
}
