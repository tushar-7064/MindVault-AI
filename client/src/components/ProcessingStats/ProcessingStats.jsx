import {
  FaFileAlt,
  FaDatabase,
  FaProjectDiagram,
} from "react-icons/fa";

import "./ProcessingStats.css";

const ProcessingStats = () => {
  return (
    <section className="processing-card">

      <div className="processing-header">
        <h3>AI Processing & RAG Statistics</h3>
        <span>Live</span>
      </div>

      <div className="processing-grid">

        {/* Pages */}
        <div className="stat-box">

          <div className="stat-heading">
            <div>
              <span>Pages Processed</span>
              <strong>28 / 28</strong>
            </div>

            <FaFileAlt />
          </div>

          <div className="mini-bars">
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
          </div>

        </div>

        {/* Chunks */}
        <div className="stat-box">

          <div className="stat-heading">
            <div>
              <span>Knowledge Chunks</span>
              <strong>648</strong>
            </div>

            <FaDatabase />
          </div>

          <div className="wave-line">
            <i></i>
          </div>

        </div>

        {/* Vector */}
        <div className="stat-box">

          <div className="stat-heading">
            <div>
              <span>Vector Database</span>
              <strong className="success">
                Complete
              </strong>
            </div>

            <FaDatabase />
          </div>

          <div className="progress">
            <span></span>
          </div>

          <small>
            648 embeddings stored
          </small>

        </div>

        {/* Semantic */}
        <div className="stat-box">

          <div className="stat-heading">
            <div>
              <span>Semantic Index</span>
              <strong className="success">
                Ready
              </strong>
            </div>

            <FaProjectDiagram />
          </div>

          <div className="wave-line second">
            <i></i>
          </div>

        </div>

      </div>

    </section>
  );
};

export default ProcessingStats;