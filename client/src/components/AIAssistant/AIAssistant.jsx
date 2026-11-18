import {
  FaRobot,
  FaHistory,
  FaEllipsisH,
  FaTimes,
  FaPaperclip,
  FaImage,
  FaCode,
  FaPlus,
  FaPaperPlane,
  FaThumbsUp,
  FaThumbsDown,
} from "react-icons/fa";

import "./AIAssistant.css";

const AIAssistant = () => {
  return (
    <aside className="ai-panel">

      {/* Header */}

      <div className="ai-header">

        <div className="ai-title">

          <div className="ai-icon">
            <FaRobot />
          </div>

          <div>
            <h2>MindVault Assistant</h2>
            <span>Document Intelligence</span>
          </div>

        </div>

        <div className="ai-header-actions">
          <button>
            <FaHistory />
          </button>

          <button>
            <FaEllipsisH />
          </button>

          <button>
            <FaTimes />
          </button>
        </div>

      </div>

      {/* Chat */}

      <div className="ai-chat">

        {/* User */}

        <div className="message user-message">

          <p>
            What are the primary recommendations
            for optimizing cloud infrastructure
            security according to this report?
          </p>

          <span>2:38 AM</span>

        </div>

        {/* AI */}

        <div className="assistant-message">

          <div className="assistant-name">

            <div className="small-ai-icon">
              <FaRobot />
            </div>

            <strong>MindVault AI</strong>

          </div>

          <div className="answer">

            <p>
              Based on the technical report,
              the primary recommendations include:
            </p>

            <ol>

              <li>
                Enhance multi-factor authentication
                (MFA) protocols for all administrative
                access.
              </li>

              <li>
                Conduct quarterly security audits
                and vulnerability assessments.
              </li>

              <li>
                Implement real-time threat detection
                and response automation.
              </li>

            </ol>

            <div className="citations">

              <span>Citations</span>

              <button>
                Source: Page 12, Sec 4.2
              </button>

              <button>
                Source: Page 13, Sec 4.5
              </button>

              <button>
                Source: Page 14, Sec 5.1
              </button>

            </div>

          </div>

          <div className="message-feedback">

            <button>
              <FaThumbsUp />
            </button>

            <button>
              <FaThumbsDown />
            </button>

          </div>

        </div>

      </div>

      {/* Input */}

      <div className="ai-input-area">

        <div className="ai-input">

          <input
            type="text"
            placeholder="Ask anything about your knowledge..."
          />

          <div className="input-actions">

            <button>
              <FaPaperclip />
            </button>

            <button>
              <FaImage />
            </button>

            <button>
              <FaCode />
            </button>

            <button>
              <FaPlus />
            </button>

            <button className="send-button">
              <FaPaperPlane />
            </button>

          </div>

        </div>

      </div>

    </aside>
  );
};

export default AIAssistant;