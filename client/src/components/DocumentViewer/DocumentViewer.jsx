import {
  FaSearchPlus,
  FaFilePdf,
  FaDownload,
  FaExpand,
  FaChevronLeft,
  FaChevronRight,
} from "react-icons/fa";

import "./DocumentViewer.css";

const DocumentViewer = () => {
  return (
    <section className="document-viewer-card">

      <div className="document-header">

        <div>
          <h2>
            Q3 Technical Report: Cloud Security and Compliance
          </h2>

          <p>
            Page 4 of 28 &nbsp; | &nbsp;
            Doc ID: MV-98124 &nbsp; | &nbsp;
            Uploaded: 2026-08-20
          </p>
        </div>

      </div>

      <div className="viewer-toolbar">

        <span>Page 4 of 28</span>

        <div className="viewer-actions">

          <button>
            <FaSearchPlus />
          </button>

          <button>
            <FaFilePdf />
          </button>

          <button>
            <FaDownload />
          </button>

          <button>
            <FaExpand />
          </button>

        </div>

      </div>

      <div className="document-pages">

        <div className="fake-page">

          <div className="page-heading">
            Q3 Technical Report
          </div>

          <div className="fake-chart">

            <div className="chart-bars">
              <span style={{ height: "35%" }}></span>
              <span style={{ height: "50%" }}></span>
              <span style={{ height: "42%" }}></span>
              <span style={{ height: "70%" }}></span>
              <span style={{ height: "62%" }}></span>
              <span style={{ height: "82%" }}></span>
            </div>

          </div>

          <div className="fake-lines">
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
          </div>

        </div>

        <div className="fake-page">

          <div className="page-heading">
            Cloud Security and Compliance
          </div>

          <div className="fake-title-line"></div>

          <div className="fake-lines">
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
            <i></i>
          </div>

          <div className="fake-box"></div>

        </div>

        <div className="fake-page">

          <div className="page-heading">
            Security Recommendations
          </div>

          <div className="fake-table">

            <div></div>
            <div></div>
            <div></div>
            <div></div>
            <div></div>
            <div></div>

          </div>

          <div className="fake-lines">
            <i></i>
            <i></i>
            <i></i>
            <i></i>
          </div>

        </div>

        <div className="fake-page">

          <div className="page-heading">
            Architecture Overview
          </div>

          <div className="architecture">

            <span>Cloud</span>
            <b>→</b>
            <span>Security</span>
            <b>→</b>
            <span>Compliance</span>

          </div>

          <div className="fake-lines">
            <i></i>
            <i></i>
            <i></i>
            <i></i>
          </div>

        </div>

      </div>

      <div className="viewer-pagination">

        <button>
          <FaChevronLeft />
        </button>

        <span>4 / 28</span>

        <button>
          <FaChevronRight />
        </button>

      </div>

    </section>
  );
};

export default DocumentViewer;