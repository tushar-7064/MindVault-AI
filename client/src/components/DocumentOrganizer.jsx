import { useEffect, useState } from 'react';
import { getCategories, listUserTags, setCategory, addTag, removeTag, errorMessage } from '../services/featureService';
import ErrorBanner from './ErrorBanner';

/** Category selector + tag editor for one document. */
export default function DocumentOrganizer({ document, onChange }) {
  const [categories, setCategories] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [category, setCat] = useState(document.category || 'Other');
  const [tags, setTags] = useState(document.tags || []);
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getCategories().then(setCategories).catch(() => {});
    listUserTags().then((t) => setSuggestions(t.map((x) => x.tag))).catch(() => {});
  }, []);

  async function changeCategory(value) {
    const previous = category;
    setCat(value);
    setError('');
    try {
      await setCategory(document.id, value);
      onChange?.({ category: value });
    } catch (err) {
      setCat(previous);
      setError(errorMessage(err));
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    const tag = input.trim();
    if (!tag || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await addTag(document.id, tag);
      setTags(res.tags);
      setInput('');
      onChange?.({ tags: res.tags });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(tag) {
    setError('');
    try {
      const res = await removeTag(document.id, tag);
      setTags(res.tags);
      onChange?.({ tags: res.tags });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="panel">
      <h2>Organize</h2>
      <ErrorBanner message={error} />
      <div className="fx-field">
        <label htmlFor="doc-category">Category</label>
        <select id="doc-category" value={category} onChange={(e) => changeCategory(e.target.value)}>
          {(categories.length ? categories : [category]).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div className="fx-field">
        <label htmlFor="doc-tag">Tags</label>
        <div className="fx-chips">
          {tags.length === 0 && <span className="text-muted">No tags yet</span>}
          {tags.map((t) => (
            <span key={t} className="fx-chip fx-chip--tag">
              {t}
              <button type="button" aria-label={`Remove tag ${t}`} onClick={() => handleRemove(t)}>×</button>
            </span>
          ))}
        </div>
        <form className="fx-inline-form" onSubmit={handleAdd}>
          <input id="doc-tag" list="tag-suggestions" value={input} maxLength={40} placeholder="Add a tag (e.g. AI, React, College)" onChange={(e) => setInput(e.target.value)} />
          <datalist id="tag-suggestions">{suggestions.filter((s) => !tags.includes(s)).map((s) => <option key={s} value={s} />)}</datalist>
          <button className="btn btn--secondary" disabled={busy || !input.trim()}>Add</button>
        </form>
      </div>
    </div>
  );
}
