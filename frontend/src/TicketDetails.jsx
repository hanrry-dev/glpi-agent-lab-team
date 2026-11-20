import { useState, useMemo } from "react";
import { IconSearch, IconFilter, IconChevronDown, IconChevronUp } from "./Icons";

function normalizeText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function getStatusBadge(status) {
  const norm = normalizeText(typeof status === "object" ? status?.name : status);

  if (norm.includes("fech") || norm.includes("resolv") || norm.includes("solucion") || norm === "5" || norm === "6") {
    return { label: typeof status === "object" ? status.name : "Resolvido/Fechado", variant: "badge-closed" };
  }
  if (norm.includes("atend") || norm.includes("andam") || norm.includes("tratam") || norm === "2" || norm === "3" || norm === "4") {
    return { label: typeof status === "object" ? status.name : "Em atendimento", variant: "badge-progress" };
  }
  return { label: typeof status === "object" ? status.name : "Aberto", variant: "badge-open" };
}

function formatDate(dateString) {
  if (!dateString) return "Data não informada";
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return String(dateString);
    return new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(d);
  } catch {
    return String(dateString);
  }
}

export default function TicketDetails({ tickets = [], onClose }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'open' | 'progress' | 'closed'
  const [expandedId, setExpandedId] = useState(null);

  const statsCounts = useMemo(() => {
    let open = 0;
    let progress = 0;
    let closed = 0;

    for (const t of tickets) {
      const { variant } = getStatusBadge(t.status);
      if (variant === "badge-open") open++;
      else if (variant === "badge-progress") progress++;
      else if (variant === "badge-closed") closed++;
    }

    return { total: tickets.length, open, progress, closed };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const q = normalizeText(search);

    return tickets.filter((t) => {
      const { variant } = getStatusBadge(t.status);

      if (statusFilter === "open" && variant !== "badge-open") return false;
      if (statusFilter === "progress" && variant !== "badge-progress") return false;
      if (statusFilter === "closed" && variant !== "badge-closed") return false;

      if (!q) return true;

      const title = normalizeText(t.name || t.title || "");
      const id = String(t.id || "");
      const desc = normalizeText(t.content || t.description || "");
      const cat = normalizeText(t.category || "");

      return title.includes(q) || id.includes(q) || desc.includes(q) || cat.includes(q);
    });
  }, [tickets, search, statusFilter]);

  function toggleExpand(id) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  return (
    <div className="ticket-details-box" role="region" aria-label="Detalhamento dos chamados">
      <div className="ticket-details-header">
        <div>
          <h4>Chamados do GLPI ({filteredTickets.length} de {tickets.length})</h4>
          <p className="ticket-details-subtitle">
            Consulte os chamados em tempo real com filtros por status e pesquisa de texto.
          </p>
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="ticket-filter-bar">
        <div className="ticket-search-input">
          <IconSearch size={16} />
          <input
            type="text"
            placeholder="Buscar por ID, título ou conteúdo..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar chamados"
          />
          {search && (
            <button
              type="button"
              className="clear-search-btn"
              onClick={() => setSearch("")}
              aria-label="Limpar busca"
            >
              ✕
            </button>
          )}
        </div>

        <div className="ticket-status-pills" role="tablist" aria-label="Filtrar por status">
          <button
            type="button"
            className={`pill-btn ${statusFilter === "all" ? "active" : ""}`}
            onClick={() => setStatusFilter("all")}
          >
            Todos ({statsCounts.total})
          </button>
          <button
            type="button"
            className={`pill-btn pill-open ${statusFilter === "open" ? "active" : ""}`}
            onClick={() => setStatusFilter("open")}
          >
            Abertos ({statsCounts.open})
          </button>
          <button
            type="button"
            className={`pill-btn pill-progress ${statusFilter === "progress" ? "active" : ""}`}
            onClick={() => setStatusFilter("progress")}
          >
            Em atendimento ({statsCounts.progress})
          </button>
          <button
            type="button"
            className={`pill-btn pill-closed ${statusFilter === "closed" ? "active" : ""}`}
            onClick={() => setStatusFilter("closed")}
          >
            Resolvidos ({statsCounts.closed})
          </button>
        </div>
      </div>

      {/* Lista de Chamados */}
      <div className="ticket-cards-list">
        {filteredTickets.length === 0 ? (
          <div className="ticket-empty-state">
            <IconFilter size={32} />
            <p>Nenhum chamado encontrado para os filtros selecionados.</p>
          </div>
        ) : (
          filteredTickets.slice(0, 50).map((item) => {
            const badge = getStatusBadge(item.status);
            const isExpanded = expandedId === item.id;
            const description = item.content || item.description || "";

            return (
              <div key={item.id} className={`ticket-item-card ${isExpanded ? "expanded" : ""}`}>
                <div
                  className="ticket-card-main"
                  onClick={() => toggleExpand(item.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleExpand(item.id);
                    }
                  }}
                  aria-expanded={isExpanded}
                >
                  <div className="ticket-card-top">
                    <span className="ticket-id-tag">#{item.id}</span>
                    <span className={`ticket-status-badge ${badge.variant}`}>{badge.label}</span>
                    {item.urgency && (
                      <span className="ticket-meta-pill">Urgência: {item.urgency}</span>
                    )}
                    {item.category && (
                      <span className="ticket-meta-pill">{item.category}</span>
                    )}
                    <span className="ticket-date">
                      {formatDate(item.date_creation || item.date || item.created_at)}
                    </span>
                  </div>

                  <div className="ticket-card-title-row">
                    <strong className="ticket-card-title">
                      {item.name || item.title || "Sem título"}
                    </strong>
                    <button
                      type="button"
                      className="ticket-expand-btn"
                      aria-label={isExpanded ? "Recolher detalhes" : "Expandir detalhes"}
                    >
                      {isExpanded ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="ticket-card-body">
                    {description ? (
                      <div
                        className="ticket-card-desc"
                        dangerouslySetInnerHTML={{
                          __html: description.replace(/<[^>]+>/g, " ").trim() || description,
                        }}
                      />
                    ) : (
                      <p className="ticket-card-no-desc">Nenhuma descrição detalhada informada.</p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
