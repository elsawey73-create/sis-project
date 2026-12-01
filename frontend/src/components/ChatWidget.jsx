import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { errorText } from '../utils/format';

export default function ChatWidget() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [remaining, setRemaining] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    api.get('/chat/history').then((response) => {
      if (!alive) return;
      setMessages(response.data.messages || []);
      setRemaining(response.data.remaining);
    }).catch((err) => { if (alive) setError(errorText(err, t)); });
    return () => { alive = false; };
  }, [open, t]);

  if (!user || user.role !== 'student') return null;

  async function send(event) {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError('');
    setText('');
    setMessages((current) => [...current, { role: 'user', content: message }]);
    try {
      const response = await api.post('/chat', { message });
      setMessages((current) => [...current, { role: 'assistant', content: response.data.reply }]);
      setRemaining(response.data.remaining);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat-dock">
      {open && (
        <section className="chat-panel card" aria-label={t('nav.chat')}>
          <div className="row between">
            <strong>{t('nav.chat')}</strong>
            <button type="button" className="b b-ghost" onClick={() => setOpen(false)}>{t('native.close')}</button>
          </div>
          {remaining != null && <p className="muted small">{t('chat.remaining')}: {remaining}</p>}
          <div className="chat-log">
            {messages.length === 0 && <p className="muted small">{t('chat.empty')}</p>}
            {messages.map((item, index) => (
              <p key={`${item.role}-${index}`} className={`chat-bubble${item.role === 'user' ? ' is-user' : ''}`}>{item.content}</p>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          <form className="row" onSubmit={send}>
            <input value={text} onChange={(event) => setText(event.target.value)} placeholder={t('chat.placeholder')} aria-label={t('nav.chat')} />
            <button className="b b-primary" disabled={busy}>{t('chat.send')}</button>
          </form>
        </section>
      )}
      <button type="button" className="chat-launcher b b-primary" onClick={() => setOpen((value) => !value)}>
        {t('nav.chat')}
      </button>
    </div>
  );
}
