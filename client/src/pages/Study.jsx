import { useCallback, useEffect, useState } from 'react';
import { listDocuments } from '../services/documentService';
import {
  createQuiz, listQuizzes, getQuiz, submitQuiz, deleteQuiz,
  createFlashcards, listFlashcards, getFlashcards, deleteFlashcards, errorMessage,
} from '../services/featureService';
import ErrorBanner from '../components/ErrorBanner';
import Loader from '../components/Loader';

const TYPE_OPTIONS = [['mcq', 'Multiple choice'], ['tf', 'True / False'], ['short', 'Short answer']];

function useReadyDocuments() {
  const [docs, setDocs] = useState([]);
  useEffect(() => {
    listDocuments(1, 100).then((d) => setDocs((d.documents || []).filter((x) => x.status === 'ready'))).catch(() => {});
  }, []);
  return docs;
}

/* ------------------------------- Quiz ------------------------------- */

function QuizTab({ docs }) {
  const [quizzes, setQuizzes] = useState([]);
  const [form, setForm] = useState({ documentId: '', count: 5, difficulty: 'medium', types: ['mcq'] });
  const [quiz, setQuiz] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(() => listQuizzes().then(setQuizzes).catch(() => {}), []);
  useEffect(() => { refresh(); }, [refresh]);

  const toggleType = (t) => setForm((f) => ({ ...f, types: f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t] }));

  function begin(q) {
    setQuiz(q);
    setAnswers(new Array(q.questions.length).fill(null));
    setResult(null);
  }

  async function generate(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const q = await createQuiz(form);
      begin(q);
      refresh();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  async function open(id) {
    setError('');
    try { begin(await getQuiz(id)); } catch (err) { setError(errorMessage(err)); }
  }

  async function submit() {
    setBusy(true);
    setError('');
    try {
      setResult(await submitQuiz(quiz.id, answers));
      refresh();
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  async function remove(id) {
    if (!window.confirm('Delete this quiz?')) return;
    await deleteQuiz(id).catch((e) => setError(errorMessage(e)));
    if (quiz?.id === id) setQuiz(null);
    refresh();
  }

  const setAnswer = (i, v) => setAnswers((a) => a.map((x, idx) => (idx === i ? v : x)));

  return (
    <>
      <ErrorBanner message={error} />
      {!quiz && (
        <div className="panel">
          <h2>Generate a quiz</h2>
          <form className="fx-form" onSubmit={generate}>
            <label>Document
              <select value={form.documentId} onChange={(e) => setForm({ ...form, documentId: e.target.value })} required>
                <option value="">Select a document</option>
                {docs.map((d) => <option key={d.id} value={d.id}>{d.file_name}</option>)}
              </select>
            </label>
            <label>Questions
              <input type="number" min="1" max="15" value={form.count} onChange={(e) => setForm({ ...form, count: Number(e.target.value) })} />
            </label>
            <label>Difficulty
              <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}>
                <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
              </select>
            </label>
            <fieldset className="fx-types">
              <legend>Question types</legend>
              {TYPE_OPTIONS.map(([v, l]) => (
                <label key={v} className="fx-check"><input type="checkbox" checked={form.types.includes(v)} onChange={() => toggleType(v)} />{l}</label>
              ))}
            </fieldset>
            <button className="btn btn--primary" disabled={busy || !form.documentId || form.types.length === 0}>
              {busy ? 'Generating… this can take a minute' : 'Generate quiz'}
            </button>
          </form>
        </div>
      )}

      {quiz && (
        <div className="panel">
          <div className="fx-panel-head">
            <h2>{quiz.title} <span className="badge badge--gray">{quiz.difficulty}</span></h2>
            <button className="btn btn--secondary" onClick={() => setQuiz(null)}>Back</button>
          </div>
          {quiz.requested && quiz.generated < quiz.requested && (
            <p className="text-muted">The model produced {quiz.generated} valid question(s) out of the {quiz.requested} requested.</p>
          )}
          {result && <div className="fx-score">Score: {result.score} / {result.total} ({Math.round((result.score / Math.max(1, result.total)) * 100)}%)</div>}

          {quiz.questions.map((q, i) => {
            const d = result?.details[i];
            return (
              <div key={i} className={`fx-q ${d ? (d.correct ? 'fx-q--right' : 'fx-q--wrong') : ''}`}>
                <div className="fx-q__text"><strong>{i + 1}.</strong> {q.question}</div>
                {q.type === 'mcq' && q.options.map((o, k) => (
                  <label key={k} className="fx-check fx-q__opt">
                    <input type="radio" name={`q${i}`} disabled={!!result} checked={answers[i] === k} onChange={() => setAnswer(i, k)} />{o}
                  </label>
                ))}
                {q.type === 'tf' && [true, false].map((v) => (
                  <label key={String(v)} className="fx-check fx-q__opt">
                    <input type="radio" name={`q${i}`} disabled={!!result} checked={answers[i] === v} onChange={() => setAnswer(i, v)} />{v ? 'True' : 'False'}
                  </label>
                ))}
                {q.type === 'short' && (
                  <input type="text" disabled={!!result} value={answers[i] || ''} placeholder="Your answer" onChange={(e) => setAnswer(i, e.target.value)} />
                )}
                {d && (
                  <div className="fx-q__result">
                    <div>{d.correct ? '✓ Correct' : '✗ Incorrect'} — correct answer: <strong>{String(d.type === 'tf' ? (d.correctAnswer ? 'True' : 'False') : d.correctAnswer)}</strong></div>
                    {d.explanation && <div className="text-muted">{d.explanation}</div>}
                  </div>
                )}
              </div>
            );
          })}

          {!result ? (
            <button className="btn btn--primary" disabled={busy} onClick={submit}>{busy ? 'Scoring…' : 'Submit answers'}</button>
          ) : (
            <button className="btn btn--secondary" onClick={() => begin(quiz)}>Retake</button>
          )}
        </div>
      )}

      {!quiz && quizzes.length > 0 && (
        <div className="panel">
          <h2>Your quizzes</h2>
          <div className="fx-list">
            {quizzes.map((q) => (
              <div key={q.id} className="fx-list__row">
                <div>
                  <strong>{q.file_name}</strong> <span className="badge badge--gray">{q.difficulty}</span>
                  <div className="text-muted fx-small">{q.question_count} questions · {new Date(q.created_at).toLocaleDateString()}{q.best_ratio != null ? ` · best ${Math.round(q.best_ratio * 100)}%` : ''}</div>
                </div>
                <div className="fx-actions">
                  <button className="btn btn--secondary" onClick={() => open(q.id)}>Take</button>
                  <button className="btn btn--danger" onClick={() => remove(q.id)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/* ----------------------------- Flashcards ----------------------------- */

function FlashcardsTab({ docs }) {
  const [sets, setSets] = useState([]);
  const [form, setForm] = useState({ documentId: '', count: 10, topic: '' });
  const [set, setSet] = useState(null);
  const [order, setOrder] = useState([]);
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(() => listFlashcards().then(setSets).catch(() => {}), []);
  useEffect(() => { refresh(); }, [refresh]);

  function begin(s) {
    setSet(s);
    setOrder(s.cards.map((_, i) => i));
    setPos(0);
    setFlipped(false);
    setKnown({});
  }

  async function generate(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { begin(await createFlashcards(form)); refresh(); } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  async function open(id) {
    setError('');
    try { begin(await getFlashcards(id)); } catch (err) { setError(errorMessage(err)); }
  }

  async function remove(id) {
    if (!window.confirm('Delete this flashcard set?')) return;
    await deleteFlashcards(id).catch((e) => setError(errorMessage(e)));
    if (set?.id === id) setSet(null);
    refresh();
  }

  const shuffle = () => { setOrder((o) => [...o].sort(() => Math.random() - 0.5)); setPos(0); setFlipped(false); };
  const go = (d) => { setPos((p) => Math.min(order.length - 1, Math.max(0, p + d))); setFlipped(false); };
  const mark = (v) => { setKnown((k) => ({ ...k, [order[pos]]: v })); if (pos < order.length - 1) go(1); };

  const card = set ? set.cards[order[pos]] : null;
  const knownCount = Object.values(known).filter(Boolean).length;

  return (
    <>
      <ErrorBanner message={error} />
      {!set && (
        <div className="panel">
          <h2>Generate flashcards</h2>
          <form className="fx-form" onSubmit={generate}>
            <label>Document
              <select value={form.documentId} onChange={(e) => setForm({ ...form, documentId: e.target.value })} required>
                <option value="">Select a document</option>
                {docs.map((d) => <option key={d.id} value={d.id}>{d.file_name}</option>)}
              </select>
            </label>
            <label>Cards
              <input type="number" min="1" max="30" value={form.count} onChange={(e) => setForm({ ...form, count: Number(e.target.value) })} />
            </label>
            <label>Topic (optional)
              <input type="text" maxLength={200} placeholder="Focus on a topic from the document" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} />
            </label>
            <button className="btn btn--primary" disabled={busy || !form.documentId}>{busy ? 'Generating… this can take a minute' : 'Generate flashcards'}</button>
          </form>
        </div>
      )}

      {set && card && (
        <div className="panel">
          <div className="fx-panel-head">
            <h2>{set.title}</h2>
            <button className="btn btn--secondary" onClick={() => setSet(null)}>Back</button>
          </div>
          <div className="text-muted fx-small">Card {pos + 1} of {order.length} · {knownCount} marked as known</div>
          <button type="button" className={`fx-card ${flipped ? 'fx-card--flipped' : ''}`} onClick={() => setFlipped((f) => !f)} aria-label="Flip card">
            <span className="fx-card__label">{flipped ? 'Answer' : 'Question / term'}</span>
            <span className="fx-card__text">{flipped ? card.back : card.front}</span>
            <span className="fx-card__hint">Click to {flipped ? 'see the question' : 'reveal the answer'}</span>
          </button>
          <div className="fx-actions">
            <button className="btn btn--secondary" disabled={pos === 0} onClick={() => go(-1)}>Previous</button>
            <button className="btn btn--secondary" onClick={() => mark(false)}>Review again</button>
            <button className="btn btn--primary" onClick={() => mark(true)}>Got it</button>
            <button className="btn btn--secondary" disabled={pos === order.length - 1} onClick={() => go(1)}>Next</button>
            <button className="btn btn--secondary" onClick={shuffle}>Shuffle</button>
          </div>
        </div>
      )}

      {!set && sets.length > 0 && (
        <div className="panel">
          <h2>Your flashcard sets</h2>
          <div className="fx-list">
            {sets.map((s) => (
              <div key={s.id} className="fx-list__row">
                <div><strong>{s.file_name}</strong>{s.topic && <span className="badge badge--gray">{s.topic}</span>}
                  <div className="text-muted fx-small">{s.card_count} cards · {new Date(s.created_at).toLocaleDateString()}</div></div>
                <div className="fx-actions">
                  <button className="btn btn--secondary" onClick={() => open(s.id)}>Review</button>
                  <button className="btn btn--danger" onClick={() => remove(s.id)}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export default function Study() {
  const docs = useReadyDocuments();
  const [tab, setTab] = useState('quiz');
  return (
    <div>
      <div className="page-header"><h1>Study</h1></div>
      <div className="fx-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'quiz'} className={tab === 'quiz' ? 'active' : ''} onClick={() => setTab('quiz')}>Quizzes</button>
        <button role="tab" aria-selected={tab === 'cards'} className={tab === 'cards' ? 'active' : ''} onClick={() => setTab('cards')}>Flashcards</button>
      </div>
      {docs.length === 0 && <p className="text-muted">Upload and process a document first — quizzes and flashcards are generated from your documents.</p>}
      {tab === 'quiz' ? <QuizTab docs={docs} /> : <FlashcardsTab docs={docs} />}
    </div>
  );
}
