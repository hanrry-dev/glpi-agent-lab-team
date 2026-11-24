import { useEffect, useRef, useState } from "react";
import {
  IconAlert,
  IconClose,
  IconInfo,
  IconList,
  IconLogout,
  IconMenu,
  IconPlus,
  IconSearch,
  IconSend,
  IconSun,
  IconMoon,
  IconCheck,
} from "./Icons";
import "./App.css";
import Login from "./Login";
import MarkdownRenderer from "./MarkdownRenderer";
import TicketDetails from "./TicketDetails";
import ThemeToggle from "./ThemeToggle";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:3000";

const suggestions = [
  { Icon: IconList, text: "Quantos chamados estão abertos?" },
  { Icon: IconSearch, text: "Listar chamados com detalhes" },
  { Icon: IconSearch, text: "Como redefinir a senha do e-mail?" },
  { Icon: IconPlus, text: "Quero abrir um chamado" },
];

const welcomeMessage = {
  role: "assistant",
  type: "welcome",
  text: "Olá! Sou o GLPILoto, seu assistente de suporte de TI.",
  detail:
    "Posso ajudar com procedimentos, consultas de chamados em tempo real e abertura de solicitações.",
};

const mockChatHistory = [
  {
    id: "1",
    title: "Consulta de Chamados",
    messages: [
      { role: "user", text: "Quantos chamados estão abertos?" },
      {
        role: "assistant",
        type: "stats",
        title: "Resumo real dos chamados",
        description: "Dados consultados no GLPI.",
        stats: [
          { label: "Abertos", value: "3" },
          { label: "Em atendimento", value: "1" },
          { label: "Resolvidos/fechados", value: "5" },
        ],
        source: "Dados reais do GLPI",
      },
    ],
  },
  {
    id: "2",
    title: "Troca de senha de e-mail",
    messages: [
      { role: "user", text: "Como redefinir a senha do e-mail?" },
      {
        role: "assistant",
        type: "article",
        title: "Como redefinir a senha do e-mail",
        markdown: `### Passo a passo para recuperação de senha

1. Acesse o **portal de recuperação de senha** da sua organização.
2. Informe seu **e-mail corporativo** completo.
3. Siga as instruções enviadas para o seu método de recuperação de segurança.
4. Caso tenha dificuldades, abra um chamado com a categoria **E-mail**.`,
        source: "Artigo — Base de Conhecimento",
      },
    ],
  },
];

const initialTicket = {
  title: "Acesso ao e-mail corporativo",
  category: "Software",
  description: "Não consigo acessar minha conta de e-mail corporativo.",
  urgency: "Média",
};

function normalizeText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function getAnswer(message) {
  const text = normalizeText(message);

  if (text.includes("senha") || text.includes("redefinir")) {
    return {
      type: "article",
      title: "Como redefinir a senha do e-mail",
      markdown: `### Procedimento de Redefinição de Senha

1. Acesse o portal corporativo de autoatendimento.
2. Digite seu **usuário ou e-mail institucional**.
3. Confirme o código de verificação enviado por SMS ou app autenticador.
4. Crie uma nova senha forte (mínimo de 8 caracteres, maiúsculas e números).
5. Se persistir a dificuldade, solicite suporte à equipe de TI abrindo um chamado.`,
      source: "Base de Conhecimento de TI",
    };
  }

  if (text.includes("cancelar")) {
    return {
      type: "notice",
      title: "Abertura cancelada",
      description: "A criação do chamado foi cancelada com sucesso.",
    };
  }

  if (
    text.includes("abrir chamado") ||
    text.includes("criar chamado") ||
    text.includes("novo chamado") ||
    text.includes("abrir um chamado")
  ) {
    return {
      type: "ticket",
      title: "Novo chamado de suporte",
      description: "Preencha os dados abaixo para registrar sua solicitação no sistema.",
    };
  }

  return {
    type: "fallback",
    title: "Como posso ajudar?",
    markdown:
      "Ainda não encontrei uma resposta exata para sua solicitação. Você pode experimentar uma das **sugestões rápidas** ou me pedir para **consultar chamados** ou **abrir um chamado**.",
  };
}

function capitalizeFirstLetter(text) {
  const str = String(text || "");
  const index = str.search(/\p{L}/u);
  if (index === -1) return str;

  return (
    str.slice(0, index) +
    str[index].toLocaleUpperCase("pt-BR") +
    str.slice(index + 1)
  );
}

function buildChatTitleFromMessage(rawText) {
  const cleaned = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "Nova conversa";

  const normalized = normalizeText(cleaned);

  if (normalized.includes("senha") || normalized.includes("redefinir")) {
    return "Redefinição de senha";
  }
  if (
    normalized.includes("abrir chamado") ||
    normalized.includes("criar chamado") ||
    normalized.includes("novo chamado") ||
    normalized.includes("abrir um chamado")
  ) {
    return "Abertura de chamado";
  }
  if (
    normalized.includes("quantos chamados") ||
    normalized.includes("listar chamados") ||
    normalized.includes("chamados")
  ) {
    return "Consulta de chamados";
  }

  const maxLength = 38;
  const shortened =
    cleaned.length <= maxLength ? cleaned : `${cleaned.slice(0, maxLength).trimEnd()}…`;

  return capitalizeFirstLetter(shortened);
}

function App() {
  // Persistência de tema (Dark / Light)
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("glpiloto_theme") || "dark";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("glpiloto_theme", theme);
  }, [theme]);

  function toggleTheme() {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }

  // Persistência de sessão (usuário e token)
  const [token, setToken] = useState(() => {
    return localStorage.getItem("glpiloto_token") || "";
  });
  const [username, setUsername] = useState(() => {
    return localStorage.getItem("glpiloto_user") || "";
  });
  const [loggedIn, setLoggedIn] = useState(() => {
    return Boolean(localStorage.getItem("glpiloto_token"));
  });

  const [loadingTickets, setLoadingTickets] = useState(false);
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [glpiError, setGlpiError] = useState("");

  const [chatHistory, setChatHistory] = useState(mockChatHistory);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([welcomeMessage]);

  const [input, setInput] = useState("");
  const [ticket, setTicket] = useState(initialTicket);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);

  // Rola até a última mensagem
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollTo({ top: panel.scrollHeight, behavior: reduceMotion ? "auto" : "smooth" });
  }, [messages, loadingTickets]);

  // Menu lateral acessível
  useEffect(() => {
    if (!sidebarOpen) return;
    closeButtonRef.current?.focus();
    function onKeyDown(event) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sidebarOpen]);

  function closeSidebar() {
    setSidebarOpen(false);
    menuButtonRef.current?.focus();
  }

  function focusInput() {
    if (window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
  }

  function handleLogin(user, authToken) {
    localStorage.setItem("glpiloto_token", authToken);
    localStorage.setItem("glpiloto_user", user);
    setUsername(user);
    setToken(authToken);
    setLoggedIn(true);
    setGlpiError("");
  }

  function handleLogout() {
    localStorage.removeItem("glpiloto_token");
    localStorage.removeItem("glpiloto_user");
    setLoggedIn(false);
    setUsername("");
    setToken("");
    setGlpiError("");
    resetChat();
  }

  // Consulta de chamados no GLPI com suporte a paginação
  async function fetchGlpiTickets() {
    setLoadingTickets(true);
    setGlpiError("");

    try {
      const allTickets = [];
      const limit = 100;
      let start = 0;
      let total = null;

      while (total === null || start < total) {
        const response = await fetch(
          `${API_BASE_URL}/api/glpi/tickets?start=${start}&limit=${limit}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 401) {
          handleLogout();
          throw new Error("Sua sessão expirou. Faça login novamente.");
        }

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || result.detail || "Falha ao consultar o GLPI.");
        }

        const batch = Array.isArray(result.tickets) ? result.tickets : [];
        allTickets.push(...batch);

        const match = String(result.contentRange || "").match(/\/(\d+)$/);
        if (match) {
          total = Number(match[1]);
        } else if (batch.length < limit) {
          break;
        }

        if (batch.length === 0) break;
        start += batch.length;
      }

      return allTickets;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Não foi possível consultar o GLPI.";
      setGlpiError(message);
      return { error: message };
    } finally {
      setLoadingTickets(false);
    }
  }

  // Criação real de chamado conectada ao backend
  async function handleCreateTicket() {
    if (!ticket.title.trim() || !ticket.description.trim()) {
      alert("Por favor, preencha o título e a descrição do chamado.");
      return;
    }

    setSubmittingTicket(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/tickets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(ticket),
      });

      if (response.status === 401) {
        handleLogout();
        throw new Error("Sua sessão expirou. Faça login novamente.");
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || data.detail || "Erro ao registrar chamado no backend.");
      }

      const created = data.ticket || {};
      const ticketId = created.id ? `#${created.id}` : "registrado";

      // Adiciona mensagem de confirmação com suporte a Markdown
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          type: "ticket_success",
          markdown: `### ✅ Chamado ${ticketId} aberto com sucesso!

- **Título:** ${created.title || ticket.title}
- **Categoria:** ${created.category || ticket.category}
- **Urgência:** ${created.urgency || ticket.urgency}
- **Status:** Aberto
- **Horário:** ${new Date().toLocaleTimeString()}

Sua solicitação foi registrada no sistema. Nossa equipe técnica entrará em contato em breve.`,
        },
      ]);

      // Reseta o formulário
      setTicket({ ...initialTicket });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Falha ao enviar chamado para o backend.";
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          type: "notice",
          title: "Erro ao criar chamado",
          description: msg,
        },
      ]);
    } finally {
      setSubmittingTicket(false);
    }
  }

  async function sendMessage(value = input) {
    await processMessage(value);
    focusInput();
  }

  async function processMessage(value) {
    const question = value.trim();
    if (!question || loadingTickets) return;

    setInput("");

    const newMessagesUser = [...messages, { role: "user", text: question }];
    setMessages(newMessagesUser);

    const nextTitle = buildChatTitleFromMessage(question);

    if (activeChatId) {
      setChatHistory((prev) =>
        prev.map((chat) =>
          chat.id === activeChatId && chat.title === "Nova conversa"
            ? { ...chat, title: nextTitle }
            : chat
        )
      );
    }

    const normalized = normalizeText(question);

    const asksDetailedList =
      normalized.includes("listar chamados") ||
      normalized.includes("mostrar chamados") ||
      normalized.includes("ver chamados") ||
      normalized.includes("detalhes dos chamados") ||
      normalized.includes("detalhamento") ||
      normalized.includes("tabela de chamados");

    const asksResolved = /\b(resolvid|fechad|solucionad)/.test(normalized);
    const asksInService = /\b(em atendimento|em andamento|em tratamento)\b/.test(normalized);
    const asksOpen = /\b(aberto|aberta|abertos|abertas|pendente|pendentes)\b/.test(normalized);

    const asksForStats =
      asksDetailedList ||
      asksResolved ||
      asksInService ||
      asksOpen ||
      normalized.includes("quantos chamados") ||
      normalized.includes("quantidade de chamados") ||
      normalized.includes("estatistica") ||
      normalized.includes("estatisticas") ||
      normalized.includes("resumo dos chamados");

    if (asksForStats) {
      const tickets = await fetchGlpiTickets();

      let updatedMessages = [...newMessagesUser];

      if (!Array.isArray(tickets)) {
        updatedMessages.push({
          role: "assistant",
          type: "notice",
          title: "Não foi possível consultar o GLPI",
          description:
            tickets?.error ||
            "Verifique se o backend está rodando e se sua sessão continua válida.",
        });
        setMessages(updatedMessages);
        return;
      }

      // Se o usuário pediu a lista detalhada diretamente
      if (asksDetailedList) {
        updatedMessages.push({
          role: "assistant",
          type: "tickets_detail",
          title: "Detalhamento dos Chamados",
          tickets,
          source: "Dados reais do GLPI",
        });
        setMessages(updatedMessages);
        return;
      }

      // Estatísticas resumidas
      const getStatus = (item) =>
        normalizeText(typeof item.status === "object" ? item.status?.name : item.status);

      const isClosed = (s) => s.includes("fech") || s.includes("resolv") || s.includes("solucion");
      const isInService = (s) => s.includes("atend") || s.includes("andam") || s.includes("tratam");

      const openCount = tickets.filter((t) => !isClosed(getStatus(t)) && !isInService(getStatus(t))).length;
      const inServiceCount = tickets.filter((t) => isInService(getStatus(t))).length;
      const resolvedOrClosedCount = tickets.filter((t) => isClosed(getStatus(t))).length;

      let title = "Resumo dos chamados";
      let stats = [
        { label: "Abertos", value: String(openCount) },
        { label: "Em atendimento", value: String(inServiceCount) },
        { label: "Resolvidos/fechados", value: String(resolvedOrClosedCount) },
      ];

      if (asksResolved) {
        title = "Chamados resolvidos/fechados";
        stats = [{ label: "Resolvidos/fechados", value: String(resolvedOrClosedCount) }];
      } else if (asksInService) {
        title = "Chamados em atendimento";
        stats = [{ label: "Em atendimento", value: String(inServiceCount) }];
      } else if (asksOpen) {
        title = "Chamados abertos";
        stats = [{ label: "Abertos", value: String(openCount) }];
      }

      updatedMessages.push({
        role: "assistant",
        type: "stats",
        title,
        description: `Dados consultados na API do GLPI. Total: ${tickets.length} chamados.`,
        stats,
        tickets, // Armazena a lista para expansão sob demanda
        source: "Dados reais do GLPI",
      });

      setMessages(updatedMessages);
      return;
    }

    const answer = getAnswer(question);
    const updatedMessages = [...newMessagesUser, { role: "assistant", ...answer }];
    setMessages(updatedMessages);
  }

  function resetChat() {
    const newChatId = String(Date.now());
    const newHistoryItem = {
      id: newChatId,
      title: "Nova conversa",
      messages: [welcomeMessage],
    };

    setChatHistory([newHistoryItem, ...chatHistory]);
    setActiveChatId(newChatId);
    setMessages([welcomeMessage]);
    setTicket({ ...initialTicket });
    setInput("");
    setGlpiError("");
  }

  function selectChat(id) {
    const selected = chatHistory.find((item) => item.id === id);
    if (selected) {
      setActiveChatId(id);
      setMessages(selected.messages);
      setGlpiError("");
    }
  }
    


  const [openMenuId, setOpenMenuId] = useState(null);

  useEffect(() => {
    if (!openMenuId) return;
    function handleOutsideClick(event) {
      if (!event.target.closest(".history-item-wrapper")) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, [openMenuId]);

  function deleteChat(id, event) {
    event.stopPropagation();
    setOpenMenuId(null);

    setChatHistory((prev) => prev.filter((chat) => chat.id !== id));

    if (activeChatId === id) {
      setActiveChatId(null);
      setMessages([welcomeMessage]);
      setTicket({ ...initialTicket });
      setGlpiError("");
    }
  }

  if (!loggedIn) {
    return <Login onLogin={handleLogin} theme={theme} onToggleTheme={toggleTheme} />;
  }

  return (
    <div className="app-shell">
      <aside
        className={`sidebar ${sidebarOpen ? "open" : ""}`}
        id="sidebar"
        aria-label="Menu lateral"
      >
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">
            G
          </div>

          <div>
            <strong>
              GLPI<span>Loto</span>
            </strong>
            <small lang="en">IT SUPPORT ASSISTANT</small>
          </div>

          <button
            type="button"
            className="sidebar-close"
            ref={closeButtonRef}
            onClick={closeSidebar}
            aria-label="Fechar menu"
          >
            <IconClose />
          </button>
        </div>

        <button
          className="new-chat"
          onClick={() => {
            resetChat();
            closeSidebar();
          }}
        >
          <IconPlus size={16} /> Nova conversa
        </button>

        <div className="demo-badge">
          <span className="status-dot" />
          GLPI Integrado
        </div>

        <div className="side-label">HISTÓRICO DE CHATS</div>

        <div className="history-list">
          {chatHistory.map((item) => {
            const isMenuOpen = openMenuId === item.id;

            return (
              <div
                key={item.id}
                className={`history-item-wrapper ${activeChatId === item.id ? "active" : ""}`}
              >
                <button
                  type="button"
                  className="history-item"
                  aria-current={activeChatId === item.id ? "true" : undefined}
                  onClick={() => {
                    setOpenMenuId(null);
                    selectChat(item.id);
                    closeSidebar();
                  }}
                >
                  <span className="history-title">{item.title}</span>
                </button>

                <div className="history-menu-container">
                  <button
                    type="button"
                    className="history-more-btn"
                    aria-label={`Opções do chat ${item.title}`}
                    aria-expanded={isMenuOpen}
                    onClick={(event) => {
                      event.stopPropagation();
                      setOpenMenuId((prev) => (prev === item.id ? null : item.id));
                    }}
                  >
                    ⋮
                  </button>

                  {isMenuOpen && (
                    <div className="history-dropdown" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        className="history-delete-btn"
                        onClick={(event) => deleteChat(item.id, event)}
                      >
                        Apagar chat
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="side-label">SUGESTÕES</div>

        <div className="suggestion-list">
          {suggestions.map((item) => (
            <button
              className="side-suggestion"
              key={item.text}
              onClick={() => {
                sendMessage(item.text);
                closeSidebar();
              }}
              disabled={loadingTickets}
            >
              <span className="suggestion-icon">
                <item.Icon size={16} />
              </span>
              <span>{item.text}</span>
            </button>
          ))}
        </div>

        <div className="sidebar-bottom">
          <div className="profile-avatar" aria-hidden="true">
            {username.slice(0, 2).toUpperCase()}
          </div>

          <div className="profile-text">
            <strong>{username}</strong>
            <small>Conectado</small>
          </div>

          <span className="online-dot" />

          <button
            className="logout-button"
            onClick={handleLogout}
            title="Sair da conta"
            aria-label="Sair da conta"
          >
            <IconLogout size={18} />
          </button>
        </div>
      </aside>

      <div
        className={`sidebar-backdrop ${sidebarOpen ? "open" : ""}`}
        onClick={closeSidebar}
        aria-hidden="true"
      />

      <main className="chat-panel" ref={panelRef}>
        <header className="topbar">
          <button
            type="button"
            className="menu-button"
            ref={menuButtonRef}
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir menu"
            aria-expanded={sidebarOpen}
            aria-controls="sidebar"
          >
            <IconMenu />
          </button>

          <div className="topbar-title">
            <div className="breadcrumb">
              Workspace <span>/</span> Assistente
            </div>
            <h1>Assistente virtual</h1>
          </div>

          <div className="topbar-actions">
            {/* Alternador de Tema Elegante e Animado */}
            <ThemeToggle theme={theme} onToggle={toggleTheme} />

            <div className="connection-status">
              <span className="status-dot" />
              <span className="status-text">
                {loadingTickets ? "Consultando GLPI..." : "Backend conectado"}
              </span>
            </div>
          </div>
        </header>

        {glpiError && (
          <div className="demo-banner" role="alert">
            <span className="banner-icon">
              <IconAlert size={18} />
            </span>
            <div>
              <strong>Atenção</strong>
              <p>{glpiError}</p>
            </div>
          </div>
        )}

        <div className="conversation" aria-live="polite">
          {messages.map((message, index) => (
            <div
              className={`message-row ${message.role === "user" ? "user-row" : ""}`}
              key={index}
            >
              {message.role === "assistant" && (
                <div className="bot-avatar" aria-hidden="true">
                  G
                </div>
              )}

              <div className="message-content">
                {message.role === "assistant" && (
                  <div className="message-author">
                    GLPILoto <span>Assistente</span>
                  </div>
                )}

                {message.role === "user" ? (
                  <div className="user-bubble">{message.text}</div>
                ) : (
                  <div className="bot-message">
                    {message.type === "welcome" && (
                      <>
                        <h2>{message.text}</h2>
                        <p>{message.detail}</p>

                        <div className="welcome-hint">Como posso ajudar você hoje?</div>

                        <div className="inline-suggestions">
                          {suggestions.map((item) => (
                            <button
                              key={item.text}
                              onClick={() => sendMessage(item.text)}
                              disabled={loadingTickets}
                            >
                              <item.Icon size={15} /> {item.text}
                            </button>
                          ))}
                        </div>
                      </>
                    )}

                    {/* Resposta de Estatísticas com opção de abrir Detalhamento */}
                    {message.type === "stats" && (
                      <>
                        <h3>{message.title}</h3>
                        <p>{message.description}</p>

                        <div className="stats-grid">
                          {message.stats.map((stat) => (
                            <div className="stat-card" key={stat.label}>
                              <strong>{stat.value}</strong>
                              <span>{stat.label}</span>
                            </div>
                          ))}
                        </div>

                        {/* Detalhamento e Filtro de Chamados Reais */}
                        {message.tickets && message.tickets.length > 0 && (
                          <div className="stats-details-wrap">
                            <TicketDetails tickets={message.tickets} />
                          </div>
                        )}

                        <div className="source-chip">
                          <IconList size={14} /> {message.source}
                        </div>
                      </>
                    )}

                    {/* Exibição direta da Lista Detalhada com Filtro */}
                    {message.type === "tickets_detail" && (
                      <>
                        <h3>{message.title}</h3>
                        <TicketDetails tickets={message.tickets} />
                        <div className="source-chip">
                          <IconList size={14} /> {message.source}
                        </div>
                      </>
                    )}

                    {/* Artigos com Markdown */}
                    {message.type === "article" && (
                      <>
                        <h3>{message.title}</h3>
                        {message.markdown ? (
                          <MarkdownRenderer content={message.markdown} />
                        ) : (
                          message.steps && (
                            <ol className="steps-list">
                              {message.steps.map((step) => (
                                <li key={step}>{step}</li>
                              ))}
                            </ol>
                          )
                        )}
                        <div className="source-chip">
                          <IconList size={14} /> {message.source}
                        </div>
                      </>
                    )}

                    {/* Sucesso na criação de chamado com Markdown */}
                    {message.type === "ticket_success" && (
                      <MarkdownRenderer content={message.markdown} />
                    )}

                    {/* Formulário de Criação Real de Chamado */}
                    {message.type === "ticket" && (
                      <>
                        <h3>{message.title}</h3>
                        <p>{message.description}</p>

                        <div className="ticket-preview">
                          <label htmlFor={`ticket-title-${index}`}>Título</label>
                          <input
                            id={`ticket-title-${index}`}
                            value={ticket.title}
                            placeholder="Ex: Problema com teclado"
                            disabled={submittingTicket}
                            onChange={(event) =>
                              setTicket({
                                ...ticket,
                                title: event.target.value,
                              })
                            }
                          />

                          <label htmlFor={`ticket-category-${index}`}>Categoria</label>
                          <select
                            id={`ticket-category-${index}`}
                            value={ticket.category}
                            disabled={submittingTicket}
                            onChange={(event) =>
                              setTicket({
                                ...ticket,
                                category: event.target.value,
                              })
                            }
                          >
                            <option>Software</option>
                            <option>Hardware</option>
                            <option>Rede</option>
                            <option>E-mail</option>
                            <option>Acessos e Permissões</option>
                          </select>

                          <label htmlFor={`ticket-description-${index}`}>Descrição detalhada</label>
                          <textarea
                            id={`ticket-description-${index}`}
                            value={ticket.description}
                            placeholder="Descreva o problema de forma clara..."
                            disabled={submittingTicket}
                            onChange={(event) =>
                              setTicket({
                                ...ticket,
                                description: event.target.value,
                              })
                            }
                          />

                          <label htmlFor={`ticket-urgency-${index}`}>Urgência</label>
                          <select
                            id={`ticket-urgency-${index}`}
                            value={ticket.urgency}
                            disabled={submittingTicket}
                            onChange={(event) =>
                              setTicket({
                                ...ticket,
                                urgency: event.target.value,
                              })
                            }
                          >
                            <option>Baixa</option>
                            <option>Média</option>
                            <option>Alta</option>
                          </select>

                          <div className="ticket-actions">
                            <button
                              type="button"
                              className="cancel-button"
                              disabled={submittingTicket}
                              onClick={() => sendMessage("Quero cancelar a abertura do chamado")}
                            >
                              Cancelar
                            </button>

                            <button
                              type="button"
                              className="confirm-button"
                              disabled={submittingTicket}
                              onClick={handleCreateTicket}
                            >
                              {submittingTicket ? "Enviando chamado..." : "Confirmar e Abrir Chamado"}
                            </button>
                          </div>
                        </div>
                      </>
                    )}

                    {message.type === "fallback" && (
                      <>
                        <h3>{message.title}</h3>
                        <MarkdownRenderer content={message.markdown} />
                      </>
                    )}

                    {message.type === "notice" && (
                      <>
                        <h3>{message.title}</h3>
                        <p>{message.description}</p>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loadingTickets && (
            <div className="message-row">
              <div className="bot-avatar" aria-hidden="true">
                G
              </div>
              <div className="message-content">
                <div className="message-author">
                  GLPILoto <span>Assistente</span>
                </div>
                <div className="typing" role="status">
                  <span className="typing-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>Consultando chamados no GLPI…</span>
                </div>
              </div>
            </div>
          )}
        </div>

        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            sendMessage();
          }}
        >
          <div className="input-wrap">
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={
                loadingTickets ? "Consultando chamados..." : "Pergunte algo ou peça para abrir um chamado..."
              }
              aria-label="Mensagem para o GLPILoto"
              aria-busy={loadingTickets}
            />

            <span className="input-shortcut" aria-hidden="true">
              Enter ↵
            </span>

            <button
              className="send-button"
              type="submit"
              aria-label="Enviar mensagem"
              disabled={loadingTickets || !input.trim()}
            >
              <IconSend size={20} />
            </button>
          </div>

          <p>O GLPILoto consulta dados em tempo real. Confira as informações antes de agir.</p>
        </form>
      </main>
    </div>
  );
}

export default App;
