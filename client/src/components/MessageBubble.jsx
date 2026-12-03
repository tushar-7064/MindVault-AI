
import { Link } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import EditPreview from "./EditPreview";
import { useSpeechSynthesis } from "../hooks/useSpeech";
import { getActiveChatId } from "../utils/chatSession";

function SpeakButtons({ text }) {
  const tts = useSpeechSynthesis(text);

  if (!tts.supported) return null;

  return (
    <div className="message__speech">
      {tts.speaking ? (
        <button type="button" onClick={tts.stop} title="Stop reading aloud">
          ■ Stop
        </button>
      ) : (
        <button type="button" onClick={tts.play} title="Read this answer aloud">
          🔊 Play
        </button>
      )}

      <button type="button" onClick={tts.replay} title="Read again from the start">
        ↻ Replay
      </button>
    </div>
  );
}

export default function MessageBubble({ message, conversationId }) {
  const isUser = message.role === "user";

  const editRef =
    message.metadata && message.metadata.type === "edit_proposal"
      ? message.metadata
      : null;

  const sources = Array.isArray(message.sources)
    ? message.sources
    : (() => {
      try {
        return message.sources ? JSON.parse(message.sources) : [];
      } catch {
        return [];
      }
    })();

  const effectiveConvoId =
    conversationId ||
    getActiveChatId() ||
    null;

  return (
    <div
      id={message.id ? `msg-${message.id}` : undefined}
      className={`message ${isUser ? "message--user" : "message--ai"}`}
    >
      <div className="message__content">
        <div className="message__bubble">
          {message.content ? (
            <ReactMarkdown remarkPlugins={[remarkBreaks]}>
              {message.content}
            </ReactMarkdown>
          ) : message.streaming ? (
            <span className="streaming-cursor" />
          ) : null}
        </div>

        {/* Edit Proposal Preview Card */}
        {editRef && (
          <EditPreview
            documentId={editRef.document_id}
            proposalId={editRef.proposal_id}
          />
        )}

        {/* Read the answer aloud */}
        {!isUser && !message.streaming && message.content && (
          <SpeakButtons text={message.content} />
        )}

        {/* Sources */}
        {!isUser && sources.length > 0 && (
          <div className="message__sources">
            <div className="message__sources-title">
              <span>📄</span>
              <span>Sources</span>
            </div>

            <div className="message__source-list">
              {sources.map((source, index) => {
                const location = [
                  source.page ? `Page ${source.page}` : null,
                  source.section || null,
                ]
                  .filter(Boolean)
                  .join(" · ");

                const queryParams = new URLSearchParams();
                if (source.page) queryParams.set("page", source.page);
                queryParams.set("from", "chat");

                const href = source.documentId
                  ? `/documents/${source.documentId}?${queryParams.toString()}`
                  : null;

                const body = (
                  <>
                    <span className="message__source-icon">
                      {source.n || index + 1}
                    </span>

                    <div className="message__source-info">
                      <div className="message__source-name">
                        {source.fileName || "Document"}
                        {location ? ` — ${location}` : ""}
                      </div>

                      {source.snippet && (
                        <div className="message__source-snippet">
                          {source.snippet}
                        </div>
                      )}

                      <div className="message__source-match">
                        {Math.round((source.similarity || 0) * 100)}
                        % match
                      </div>
                    </div>
                  </>
                );

                return href ? (
                  <Link
                    className="message__source message__source--link"
                    key={index}
                    to={href}
                    state={{ from: "chat", fromChat: true, conversationId: effectiveConvoId }}
                    title="View referenced document page"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="message__source" key={index}>
                    {body}
                  </div>
                );
              })}
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
