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
} from "./Icons";
import "./App.css";
import Login from "./Login";

const suggestions = [
  { Icon: IconList, text: "Quantos chamados estão abertos?" },
  { Icon: IconSearch, text: "Como redefinir a senha do e-mail?" },
  { Icon: IconPlus, text: "Quero abrir um chamado" },
];

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:3000";

const welcomeMessage = {
  role: "assistant",
  type: "welcome",
  text: "Olá! Sou o GLPILoto, seu assistente de suporte de TI.",
  detail:
    "Consulte chamados com IA ou abra uma solicitação manualmente.",
};

const initialTicket = {
  title: "",
  categoryId: "",
  description: "",
  urgency: "Média",
};

function normalizeText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function isTicketRequest(message) {
  const text = normalizeText(message);
  return (
    text.includes("abrir chamado") ||
    text.includes("abrir um chamado") ||
    text.includes("criar chamado") ||
    text.includes("criar um chamado") ||
    text.includes("novo chamado")
  );
}

function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [username, setUsername] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendingTicket, setSendingTicket] = useState(false);
  const [ticketCategories, setTicketCategories] = useState([]);
  const [ticketError, setTicketError] = useState("");

  const [chatHistory, setChatHistory] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null); 
  const [messages, setMessages] = useState([welcomeMessage]);

  const [input, setInput] = useState("");
  const [ticket, setTicket] = useState(initialTicket);
  const [confirmed, setConfirmed] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const panelRef = useRef(null);
  const inputRef = useRef(null);
  const menuButtonRef = useRef(null);
  const closeButtonRef = useRef(null);

  // Rola até a última mensagem sempre que a conversa muda (ou o indicador aparece).
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollTo({ top: panel.scrollHeight, behavior: reduceMotion ? "auto" : "smooth" });
  }, [messages, busy]);

  // Menu lateral no celular: foco vai para dentro ao abrir; Esc fecha e devolve o foco ao botão.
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
    // Em telas de toque, focar o campo abriria o teclado a cada resposta.
    if (window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
  }

  function handleLogin(user, authToken) {
    setUsername(user);
    setToken(authToken);
    setLoggedIn(true);
  }

  function handleLogout() {
    setLoggedIn(false);
    setUsername("");
    setToken("");
    resetChat();
  }

  async function sendMessage(value = input) {
    await processMessage(value);
    focusInput();
  }

  async function processMessage(value) {
    const question = value.trim();

    if (!question || busy) return;

    setInput("");

    const newMessages = [
      ...messages,
      { role: "user", text: question },
    ];
    setMessages(newMessages);

    if (isTicketRequest(question)) {
      setBusy(true);
      setTicketError("");

      try {
        const response = await fetch(`${API_BASE_URL}/api/glpi/categories`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.detail || "Não foi possível carregar as categorias.");
        }

        if (!Array.isArray(result.categories)) {
          throw new Error("O backend retornou categorias inválidas.");
        }
        if (result.categories.length === 0) {
          throw new Error("O GLPI não possui categorias disponíveis.");
        }

        setTicketCategories(result.categories);
        setTicket({ ...initialTicket });
        setConfirmed(false);
        setMessages([
          ...newMessages,
          {
            role: "assistant",
            type: "ticket",
            title: "Abrir chamado no GLPI",
            description: "Preencha os dados e confirme o envio.",
          },
        ]);
      } catch (error) {
        setMessages([
          ...newMessages,
          {
            role: "assistant",
            type: "notice",
            title: "Não foi possível abrir o formulário",
            description:
              error instanceof Error
                ? error.message
                : "Falha ao carregar as categorias do GLPI.",
          },
        ]);
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const history = messages
        .filter((item) => item.role === "user" || item.type === "response")
        .slice(-10)
        .map((item) => ({
          role: item.role,
          content: item.text,
        }));
      const response = await fetch(`${API_BASE_URL}/api/ai/chat`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: question, history }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.detail || "Não foi possível consultar a IA.");
      }

      if (typeof result.response !== "string" || !result.response.trim()) {
        throw new Error("A IA retornou uma resposta inválida.");
      }

      setMessages([
        ...newMessages,
        { role: "assistant", type: "response", text: result.response },
      ]);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Não foi possível consultar a IA.";
      setMessages([
        ...newMessages,
        {
          role: "assistant",
          type: "notice",
          title: "Falha na solicitação",
          description: message,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function resetChat() {
    const newChatId = String(Date.now());
    const newHistoryItem = { 
      id: newChatId, 
      title: "Nova conversa",
      messages: [welcomeMessage] 
    };
    
    setChatHistory([newHistoryItem, ...chatHistory]);
    setActiveChatId(newChatId);
    setMessages([welcomeMessage]);
    setConfirmed(false);
    setTicket({ ...initialTicket });
    setInput("");
    setTicketError("");
  }

  function selectChat(id) {
    const selected = chatHistory.find((item) => item.id === id);
    if (selected) {
      setActiveChatId(id);
      setMessages(selected.messages);
      setConfirmed(false);
    }
  }

  async function confirmTicket() {
    if (confirmed || sendingTicket) return;

    setSendingTicket(true);
    setTicketError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/glpi/tickets`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: ticket.title,
          description: ticket.description,
          category_id: Number(ticket.categoryId),
          urgency: ticket.urgency,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.detail || "Não foi possível criar o chamado.");
      }

      setConfirmed(true);
      const ticketId = result.ticket?.id;
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          type: "notice",
          title: "Chamado enviado ao GLPI",
          description: ticketId
            ? `Chamado #${ticketId} criado com sucesso.`
            : "Chamado criado com sucesso.",
        },
      ]);
    } catch (error) {
      setTicketError(
        error instanceof Error
          ? error.message
          : "Não foi possível criar o chamado."
      );
    } finally {
      setSendingTicket(false);
    }
  }

  function cancelTicket() {
    setMessages((current) => [
      ...current.filter((item) => item.type !== "ticket"),
      {
        role: "assistant",
        type: "notice",
        title: "Abertura cancelada",
        description: "Nenhum chamado foi enviado ao GLPI.",
      },
    ]);
    setTicket({ ...initialTicket });
  }

  if (!loggedIn) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <div className="app-shell">
      <aside
        className={`sidebar ${sidebarOpen ? "open" : ""}`}
        id="sidebar"
        aria-label="Menu lateral"
      >
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">G</div>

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
          Integração GLPI
        </div>

        <div className="side-label">HISTÓRICO DE CHATS</div>

        <div className="history-list">
          {chatHistory.map((item) => (
            <button
              key={item.id}
              className={`history-item ${activeChatId === item.id ? "active" : ""}`}
              aria-current={activeChatId === item.id ? "true" : undefined}
              onClick={() => {
                selectChat(item.id);
                closeSidebar();
              }}
            >
              <span className="history-title">{item.title}</span>
            </button>
          ))}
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
              disabled={busy}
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
            <small>Usuário conectado</small>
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

          <div className="connection-status">
            <span className="status-dot" />
            <span className="status-text">
              {busy ? "Processando solicitação..." : "Assistente conectado"}
            </span>
          </div>
        </header>

        <div className="demo-banner">
          <span className="banner-icon"><IconInfo size={18} /></span>

          <div>
            <strong>IA para consultas e abertura manual</strong>
            <p>
              A IA consulta dados do GLPI. A criação de chamados é feita pelo
              formulário e confirmada por você.
            </p>
          </div>
        </div>

        <div className="conversation" aria-live="polite">
          {messages.map((message, index) => (
            <div
              className={`message-row ${
                message.role === "user" ? "user-row" : ""
              }`}
              key={index}
            >
              {message.role === "assistant" && (
                <div className="bot-avatar" aria-hidden="true">G</div>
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

                        <div className="welcome-hint">
                          Como posso ajudar você hoje?
                        </div>

                        <div className="inline-suggestions">
                          {suggestions.map((item) => (
                            <button
                              key={item.text}
                              onClick={() => sendMessage(item.text)}
                              disabled={busy}
                            >
                              <item.Icon size={15} /> {item.text}
                            </button>
                          ))}
                        </div>
                      </>
                    )}

                    {message.type === "response" && <p>{message.text}</p>}

                    {message.type === "ticket" && (
                      <>
                        <h3>{message.title}</h3>
                        <p>{message.description}</p>

                        <form
                          className="ticket-preview"
                          onSubmit={(event) => {
                            event.preventDefault();
                            confirmTicket();
                          }}
                        >
                          <label htmlFor={`ticket-title-${index}`}>
                            Título
                          </label>

                          <input
                            id={`ticket-title-${index}`}
                            value={ticket.title}
                            maxLength={200}
                            required
                            onChange={(event) =>
                              setTicket({
                                ...ticket,
                                title: event.target.value,
                              })
                            }
                          />

                          <label htmlFor={`ticket-category-${index}`}>
                            Categoria
                          </label>

                          <select
                            id={`ticket-category-${index}`}
                            value={ticket.categoryId}
                            required
                            onChange={(event) =>
                              setTicket({
                                ...ticket,
                                categoryId: event.target.value,
                              })
                            }
                          >
                            <option value="">Selecione uma categoria</option>
                            {ticketCategories.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.name}
                              </option>
                            ))}
                          </select>

                          <label htmlFor={`ticket-description-${index}`}>
                            Descrição
                          </label>

                          <textarea
                            id={`ticket-description-${index}`}
                            value={ticket.description}
                            maxLength={10000}
                            required
                            onChange={(event) =>
                              setTicket({
                                ...ticket,
                                description: event.target.value,
                              })
                            }
                          />

                          <label htmlFor={`ticket-urgency-${index}`}>
                            Urgência
                          </label>

                          <select
                            id={`ticket-urgency-${index}`}
                            value={ticket.urgency}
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
                              onClick={cancelTicket}
                              disabled={sendingTicket}
                            >
                              Cancelar
                            </button>

                            <button
                              type="submit"
                              className="confirm-button"
                              disabled={
                                confirmed ||
                                sendingTicket ||
                                !ticketCategories.length
                              }
                            >
                              {sendingTicket
                                ? "Enviando..."
                                : confirmed
                                  ? "Chamado enviado"
                                  : "Enviar ao GLPI"}
                            </button>
                          </div>
                          </form>

                          {ticketError && (
                            <small className="ticket-error" role="alert">
                              <IconAlert size={14} /> {ticketError}
                            </small>
                          )}

                          <small className="ticket-note">
                            O usuário conectado será identificado na descrição.
                          </small>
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

          {busy && (
            <div className="message-row">
              <div className="bot-avatar" aria-hidden="true">G</div>
              <div className="message-content">
                <div className="message-author">
                  GLPILoto <span>Assistente</span>
                </div>
                <div className="typing" role="status">
                  <span className="typing-dots" aria-hidden="true">
                    <i /><i /><i />
                  </span>
                  <span>Processando com o assistente…</span>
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
                busy
                  ? "Aguarde..."
                  : "Pergunte algo ao GLPILoto..."
              }
              aria-label="Mensagem para o GLPILoto"
              aria-busy={busy}
            />

            <span className="input-shortcut" aria-hidden="true">
              Enter ↵
            </span>

            <button
              className="send-button"
              type="submit"
              aria-label="Enviar mensagem"
              disabled={busy}
            >
              <IconSend size={20} />
            </button>
          </div>

          <p>
            O GLPILoto pode cometer erros. Confira as informações antes de
            agir.
          </p>
        </form>
      </main>
    </div>
  );
}

export default App;