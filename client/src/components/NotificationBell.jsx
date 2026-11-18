import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listNotifications, markNotificationRead, markAllNotificationsRead } from '../services/featureService';

const ICON = { document_uploaded: '⬆', processing_started: '⏳', processing_completed: '✓', ocr_completed: '🔎', processing_failed: '⚠', ai_failed: '⚠', document_shared: '⇄', document_updated: '✎' };

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ notifications: [], unread: 0 });
  const ref = useRef(null);
  const navigate = useNavigate();

  const load = useCallback(() => listNotifications().then(setData).catch(() => {}), []);

  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  async function openItem(n) {
    setOpen(false);
    if (!n.is_read) { markNotificationRead(n.id).then(load); }
    if (n.link) navigate(n.link);
  }

  return (
    <div className="fx-bell" ref={ref}>
      <button className="topbar-icon-button notification-button" title="Notifications" aria-label="Notifications" onClick={() => { setOpen((o) => !o); if (!open) load(); }}>
        ♢
        {data.unread > 0 && <span className="notification-dot"></span>}
      </button>
      {open && (
        <div className="fx-bell__panel">
          <div className="fx-bell__head">
            <strong>Notifications</strong>
            {data.unread > 0 && <button type="button" onClick={() => markAllNotificationsRead().then(load)}>Mark all read</button>}
          </div>
          {data.notifications.length === 0 && <div className="fx-bell__empty">You're all caught up.</div>}
          {data.notifications.map((n) => (
            <button key={n.id} type="button" className={`fx-bell__item ${n.is_read ? '' : 'fx-bell__item--unread'}`} onClick={() => openItem(n)}>
              <span className="fx-bell__icon">{ICON[n.type] || '•'}</span>
              <span>
                <strong>{n.title}</strong>
                {n.message && <span className="fx-bell__msg">{n.message}</span>}
                <span className="fx-bell__time">{new Date(n.created_at).toLocaleString()}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
