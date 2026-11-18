
import { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, useLocation, Link } from "react-router-dom";

import {
  streamMessage,
  getConversation,
  getConversationMessages,
  listConversations,
} from "../services/chatService";

import MessageBubble from "../components/MessageBubble";
import DocumentScope from "../components/DocumentScope";
import ErrorBanner from "../components/ErrorBanner";
import { useSpeechRecognition } from "../hooks/useSpeech";
import { downloadFile, errorMessage } from "../services/featureService";
import {
  getActiveChatId,
  setActiveChatId,
  clearActiveChatId,
} from "../utils/chatSession";

import "./AiChat.css";

export default function AiChat() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [statusText, setStatusText] = useState("");
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const baseInputRef = useRef("");
  const bottomRef = useRef(null);
  const chatContainerRef = useRef(null);
  const abortRef = useRef(null);
  const userScrolledUpRef = useRef(false);
  const isNearBottomRef = useRef(true);

  // Restore document focus or prompt when returning from a document reader
  useEffect(() => {
    if (location.state?.selectedDocId) {
      setSelectedDocIds((prev) => {
        if (prev.includes(location.state.selectedDocId)) return prev;
        return [...prev, location.state.selectedDocId];
      });
    }
    if (location.state?.page) {
      setInput((prev) => prev || `Regarding page ${location.state.page}: `);
    }
  }, [location.state]);

  const loadConversations = useCallback(async () => {
    try {
      const convos = await listConversations();
      setConversations(Array.isArray(convos) ? convos : []);
    } catch (err) {
      console.error("Conversation list error:", err);
      setError(err.message || "Failed to load conversations.");
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (abortRef.current) return;

    async function loadConversation() {
      const isExplicitNew =
        new URLSearchParams(location.search).get("new") === "true";

      // 1. If explicit new chat requested
      if (isExplicitNew) {
        clearActiveChatId();
        setMessages([]);
        setSelectedDocIds([]);
        return;
      }

      // 2. If no conversationId in URL:
      if (!conversationId) {
        const savedId = getActiveChatId();

        if (savedId) {
          // Restore previous active chat within current session
          navigate(`/chat/${savedId}`, { replace: true });
          return;
        }

        setMessages([]);
        setSelectedDocIds([]);
        return;
      }

      // 3. We have conversationId in URL: persist in session and load messages
      try {
        setError("");
        setActiveChatId(conversationId);

        const [msgs, convo] = await Promise.all([
          getConversationMessages(conversationId),
          getConversation(conversationId),
        ]);

        setMessages(Array.isArray(msgs) ? msgs : []);
        setSelectedDocIds(
          Array.isArray(convo?.document_ids) ? convo.document_ids : []
        );
      } catch (err) {
        console.error("Message loading error:", err);
        setError(err.message || "Failed to load messages.");
      }
    }

    loadConversation();
  }, [conversationId, location.search, navigate]);

  const speech = useSpeechRecognition({
    onText: (text) =>
      setInput(
        `${baseInputRef.current}${baseInputRef.current ? " " : ""}${text}`
      ),
    onError: (message) => setError(message),
  });

  function handleMic() {
    if (speech.listening) {
      speech.stop();
      return;
    }

    baseInputRef.current = input.trim();
    setError("");
    speech.start();
  }

  async function handleExport(format) {
    try {
      await downloadFile(
        `/conversations/${conversationId}/export`,
        `conversation.${format}`,
        { format }
      );
    } catch (err) {
      setError(errorMessage(err, "Export failed. Please try again."));
    }
  }

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleScroll = useCallback(() => {
    const el = chatContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isAtBottom = distanceFromBottom < 70;
    isNearBottomRef.current = isAtBottom;

    if (distanceFromBottom > 160) {
      userScrolledUpRef.current = true;
      setShowScrollBottom(true);
    } else {
      userScrolledUpRef.current = false;
      setShowScrollBottom(false);
    }
  }, []);

  const scrollToBottom = useCallback(() => {
    userScrolledUpRef.current = false;
    setShowScrollBottom(false);
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  // When switching or loading conversations, scroll to latest messages once
  useEffect(() => {
    if (!sending && messages.length > 0) {
      userScrolledUpRef.current = false;
      setShowScrollBottom(false);
      setTimeout(() => {
        if (chatContainerRef.current) {
          chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
      }, 50);
    }
  }, [conversationId]);

  function handleStop() {
    abortRef.current?.abort();
  }

  async function handleSend(e) {
    e.preventDefault();

    const question = input.trim();

    if (!question || sending) return;

    setInput("");
    setError("");
    setStatusText("");
    speech.stop();
    setSending(true);

    const stamp = Date.now();
    const userMsgId = `temp-user-${stamp}`;
    const aiId = `temp-ai-${stamp}`;

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: "user",
        content: question,
      },
      {
        id: aiId,
        role: "assistant",
        content: "",
        sources: [],
        streaming: true,
      },
    ]);

    userScrolledUpRef.current = false;
    setShowScrollBottom(false);

    // Smoothly scroll to the new question so reading starts from the top,
    // placing the AI's incoming answer immediately in direct view!
    setTimeout(() => {
      const userEl = document.getElementById(`msg-${userMsgId}`);
      if (userEl) {
        userEl.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (bottomRef.current) {
        bottomRef.current.scrollIntoView({ behavior: "smooth" });
      }
    }, 40);

    const updateAi = (patch) =>
      setMessages((prev) =>
        prev.map((message) =>
          message.id === aiId
            ? {
              ...message,
              ...(typeof patch === "function" ? patch(message) : patch),
            }
            : message
        )
      );

    const controller = new AbortController();
    abortRef.current = controller;

    let newConversationId = conversationId;
    let receivedText = false;

    try {
      await streamMessage(
        {
          question,
          conversationId,
          documentIds: selectedDocIds,
        },
        {
          signal: controller.signal,

          onMeta: (meta) => {
            newConversationId = meta.conversationId;
            if (meta.conversationId) {
              setActiveChatId(meta.conversationId);
              window.history.replaceState(null, "", `/chat/${meta.conversationId}`);
            }
            updateAi({ sources: meta.sources || [] });
          },

          onStatus: (text) => setStatusText(text),

          onToken: (text) => {
            receivedText = true;
            updateAi((message) => ({
              content: message.content + text,
            }));

            // Only gently follow if the user is following near the bottom.
            // If the user has scrolled up to read, DO NOT yank the scrollbar down!
            if (!userScrolledUpRef.current && isNearBottomRef.current && chatContainerRef.current) {
              const el = chatContainerRef.current;
              el.scrollTop = el.scrollHeight;
            }
          },

          onDone: ({ message }) => {
            if (message) {
              updateAi({ ...message, streaming: false });
            } else {
              updateAi({ streaming: false });
            }
          },
        }
      );
    } catch (err) {
      if (err.name !== "AbortError") {
        console.error("SEND MESSAGE ERROR:", err);
        setError(err.message || "Failed to get AI response.");
      }
    } finally {
      setMessages((prev) =>
        prev
          .filter((message) => !(message.id === aiId && !message.content))
          .map((message) =>
            message.id === aiId
              ? { ...message, streaming: false }
              : message
          )
      );

      abortRef.current = null;
      setStatusText("");
      setSending(false);

      if (!conversationId && newConversationId && receivedText) {
        navigate(`/chat/${newConversationId}`, { replace: true });
      }

      loadConversations();
    }
  }

  function handleClearConversation() {
    abortRef.current?.abort();

    clearActiveChatId();

    setMessages([]);
    setInput("");
    setError("");
    setSelectedDocIds([]);
    setStatusText("");

    navigate("/chat?new=true");
  }

  const showTyping =
    sending && !messages.some((message) => message.streaming && message.content);

  return (
    <div className="chat-layout">
      {/* Sidebar */}
      <aside className="chat-sidebar">
        <div className="chat-sidebar__brand">
          <div className="chat-sidebar__logo">M</div>
          <div>
            <h2>MindVault AI</h2>
            <span>Your knowledge assistant</span>
          </div>
        </div>

        <button
          type="button"
          className="chat-new-btn"
          onClick={handleClearConversation}
        >
          <span>＋</span> New Conversation
        </button>

        <div className="chat-sidebar__heading">
          <span>YOUR CONVERSATIONS</span>
          <span>{conversations.length}</span>
        </div>

        <div className="chat-sidebar__list">
          {conversations.length === 0 ? (
            <div className="chat-sidebar__empty">
              Your conversations will appear here.
            </div>
          ) : (
            conversations.map((conversation) => (
              <Link
                key={conversation.id}
                to={`/chat/${conversation.id}`}
                className={`chat-sidebar__item ${conversation.id === conversationId
                  ? "chat-sidebar__item--active"
                  : ""
                  }`}
              >
                <span className="chat-sidebar__item-icon">◈</span>
                <div className="chat-sidebar__item-content">
                  <div className="chat-sidebar__item-title">
                    {conversation.title || "New Conversation"}
                  </div>
                  <div className="chat-sidebar__item-preview">
                    {conversation.last_message || "No messages yet"}
                  </div>
                </div>
              </Link>
            ))
          )}
        </div>
        {/* 
        <div className="chat-sidebar__footer">
          <div className="chat-profile-avatar">T</div>
          <div className="chat-profile-info">
            <strong>Tushar</strong>
            <span>Personal Account</span>
          </div>
          <span className="chat-profile-status" title="Account">●</span>
        </div> */}
      </aside>

      {/* Main chat */}
      <main className="chat-main">
        <header className="chat-header">
          <div>
            <div className="chat-header__eyebrow">MINDVAULT WORKSPACE</div>
            <h1>AI Assistant</h1>
            <p>Ask questions about your knowledge</p>
          </div>

          <div className="chat-header__status">
            <span className="chat-online-dot" />
            AI Assistant
          </div>
        </header>

        <section className="chat-workspace">
          <div className="chat-toolbar">
            <div className="chat-toolbar__label">
              <span className="chat-toolbar__icon">▤</span>
              <div>
                <strong>Knowledge source</strong>
                <span>Choose which documents the AI can search</span>
              </div>
            </div>

            <div className="chat-toolbar__actions">
              <DocumentScope
                selectedIds={selectedDocIds}
                onChange={setSelectedDocIds}
                disabled={sending}
              >
                {conversationId && messages.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="doc-scope__toggle"
                      onClick={() => handleExport("txt")}
                      title="Export this conversation as a text file"
                    >
                      ↓ TXT
                    </button>

                    <button
                      type="button"
                      className="doc-scope__toggle"
                      onClick={() => handleExport("pdf")}
                      title="Export this conversation as a PDF"
                    >
                      ↓ PDF
                    </button>
                  </>
                )}
              </DocumentScope>
            </div>
          </div>

          <ErrorBanner message={error} />

          <div
            className="chat-messages"
            ref={chatContainerRef}
            onScroll={handleScroll}
          >
            {messages.length === 0 ? (
              <div className="chat-empty">
                <div className="chat-empty__icon">✧</div>
                <span className="chat-empty__badge">
                  YOUR PERSONAL AI
                </span>
                <h2>Ask MindVault AI</h2>
                <p>
                  Ask a question about your uploaded documents. I'll search
                  your knowledge base and answer with sources.
                </p>

                <div className="chat-suggestions">
                  <button
                    type="button"
                    onClick={() =>
                      setInput("Summarize my uploaded documents")
                    }
                  >
                    <span>✦</span>
                    Summarize my documents
                    <span className="chat-suggestion-arrow">↗</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setInput("What are the key points in my documents?")
                    }
                  >
                    <span>⌕</span>
                    Find key points
                    <span className="chat-suggestion-arrow">↗</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setInput("Compare the information in my documents")
                    }
                  >
                    <span>⇄</span>
                    Compare information
                    <span className="chat-suggestion-arrow">↗</span>
                  </button>
                </div>
              </div>
            ) : (
              messages
                .filter(
                  (message) => !(message.streaming && !message.content)
                )
                .map((message, index) => (
                  <MessageBubble
                    key={message.id || `message-${index}`}
                    message={message}
                    conversationId={conversationId}
                  />
                ))
            )}

            {showTyping && (
              <div className="message message--ai">
                <div className="message__bubble typing-indicator">
                  <span />
                  <span />
                  <span />
                  {statusText && (
                    <em className="fx-status">{statusText}</em>
                  )}
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {showScrollBottom && (
            <button
              type="button"
              className="chat-scroll-bottom-btn"
              onClick={scrollToBottom}
              title="Scroll to latest message"
              aria-label="Scroll to latest message"
            >
              <span className="scroll-btn-arrow">↓</span>
              {sending && <span className="scroll-pulse-dot" />}
            </button>
          )}

          <div className="chat-composer">
            <form className="chat-input" onSubmit={handleSend}>
              <input
                type="text"
                placeholder="Ask a question about your documents..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                aria-label="Ask a question about your documents"
              />

              {speech.supported && (
                <button
                  type="button"
                  className={`chat-input__mic ${speech.listening ? "chat-input__mic--on" : ""
                    }`}
                  onClick={handleMic}
                  disabled={sending}
                  title={
                    speech.listening
                      ? "Stop listening"
                      : "Speak your question"
                  }
                  aria-label={
                    speech.listening
                      ? "Stop listening"
                      : "Speak your question"
                  }
                >
                  {speech.listening ? "■" : "🎤"}
                </button>
              )}

              {sending ? (
                <button
                  type="button"
                  className="chat-send-btn chat-stop-btn"
                  onClick={handleStop}
                >
                  ■ Stop
                </button>
              ) : (
                <button
                  type="submit"
                  className="chat-send-btn"
                  disabled={!input.trim()}
                >
                  Send <span>↗</span>
                </button>
              )}
            </form>

            <div className="chat-input-hint">
              <span>✦</span>
              MindVault AI answers using your selected knowledge sources.
              <span className="chat-hint-shortcut">Enter to send</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
