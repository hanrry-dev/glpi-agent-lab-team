import { IconSun, IconMoon } from "./Icons";
import "./ThemeToggle.css";

export default function ThemeToggle({ theme, onToggle, showLabel = false, size = "md" }) {
  const isDark = theme === "dark";

  return (
    <div className={`theme-toggle-wrapper size-${size}`}>
      <button
        type="button"
        className={`theme-toggle-track ${isDark ? "is-dark" : "is-light"}`}
        onClick={onToggle}
        role="switch"
        aria-checked={isDark}
        aria-label={isDark ? "Tema escuro ativo. Clique para alternar para tema claro" : "Tema claro ativo. Clique para alternar para tema escuro"}
        title={isDark ? "Alternar para tema claro" : "Alternar para tema escuro"}
      >
        {/* Indicador deslizante animado */}
        <span className="theme-toggle-thumb" aria-hidden="true">
          {isDark ? (
            <IconMoon size={size === "sm" ? 14 : 16} className="thumb-icon moon" />
          ) : (
            <IconSun size={size === "sm" ? 14 : 16} className="thumb-icon sun" />
          )}
        </span>

        {/* Ícones de fundo nos dois lados */}
        <span className="toggle-bg-icon light" aria-hidden="true">
          <IconSun size={size === "sm" ? 12 : 14} />
        </span>
        <span className="toggle-bg-icon dark" aria-hidden="true">
          <IconMoon size={size === "sm" ? 12 : 14} />
        </span>
      </button>

      {showLabel && (
        <span className="theme-toggle-label">
          {isDark ? "Modo Escuro" : "Modo Claro"}
        </span>
      )}
    </div>
  );
}
