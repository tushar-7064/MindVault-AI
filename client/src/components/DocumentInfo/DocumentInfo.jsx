import { FaFilePdf, FaCheckCircle } from "react-icons/fa";

import "./DocumentInfo.css";

const DocumentInfo = () => {
  return (
    <section className="document-info">

      <div className="info-title">
        <h3>Document Information</h3>

        <FaCheckCircle className="info-check" />
      </div>

      <div className="info-grid">

        <div>
          <span>Size</span>
          <strong>1.2 MB</strong>
        </div>

        <div>
          <span>Type</span>
          <strong>
            <FaFilePdf /> PDF
          </strong>
        </div>

        <div>
          <span>Pages</span>
          <strong>28</strong>
        </div>

        <div>
          <span>Status</span>
          <strong className="indexed">
            Indexed
          </strong>
        </div>

      </div>

    </section>
  );
};

export default DocumentInfo;