import { useEffect, useState } from 'react';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { errorText } from '../utils/format';

const LIMIT = 500;

export default function ChatWidget() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [remaining, setRemaining] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [votes, setVotes] = useState({});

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

  async function send(message) {
    const value = String(message || '').trim().slice(0, LIMIT);
    if (!value || busy) return;
    setBusy(true);
    setError('');
    setText('');
    setSuggestions([]);
    setMessages((current) => [...current, { role: 'user', content: value }]);
    try {
      const response = await api.post('/chat', { message: value });
      setMessages((current) => [...current, { role: 'assistant', content: response.data.reply, id: response.data.message_id }]);
      setRemaining(response.data.remaining);
      setSuggestions(response.data.suggestions || []);
    } catch (err) {
      setError(errorText(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function vote(messageId, value) {
    if (!messageId) return;
    setVotes((current) => ({ ...current, [messageId]: value }));
    try {
      await api.post('/chat/feedback', { message_id: messageId, vote: value });
    } catch (err) {
      setError(errorText(err, t));
    }
  }

  const chips = suggestions.length
    ? suggestions
    : [t('chat.suggest.schedule'), t('chat.suggest.grades'), t('chat.suggest.absence'), t('chat.suggest.graduation'), t('chat.suggest.register')];

  return (
    <div className="chat-dock">
      {open && (
        <section className="chat-panel card" aria-label={t('nav.chat')}>
          <div className="row between">
            <span className="row"><span className="chat-avatar" aria-hidden="true">U</span><strong>{t('nav.chat')}</strong></span>
            <button type="button" className="b b-ghost" onClick={() => setOpen(false)}>{t('native.close')}</button>
          </div>
          {remaining != null && <p className="muted small">{t('chat.remaining')}: {remaining}</p>}
          <div className="chat-log">
            {messages.length === 0 && <p className="muted small">{t('chat.empty')}</p>}
            {messages.map((item, index) => (
              <div key={item.id || `${item.role}-${index}`} className={`chat-row${item.role === 'user' ? ' is-user' : ''}`}>
                {item.role !== 'user' && <span className="chat-avatar" aria-hidden="true">U</span>}
                <div>
                  <p className={`chat-bubble${item.role === 'user' ? ' is-user' : ''}`}>{item.content}</p>
                  {item.role === 'assistant' && item.id && (
                    <span className="row">
                      <button type="button" className="b b-ghost" aria-pressed={votes[item.id] === 1} onClick={() => vote(item.id, 1)}>👍</button>
                      <button type="button" className="b b-ghost" aria-pressed={votes[item.id] === -1} onClick={() => vote(item.id, -1)}>👎</button>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          {(suggestions.length > 0 || messages.length === 0) && (
            <div className="chat-chips">
              {chips.map((item) => (
                <button key={item} type="button" className="chat-chip" disabled={busy} onClick={() => send(item)}>{item}</button>
              ))}
            </div>
          )}
          <form className="row" onSubmit={(event) => { event.preventDefault(); send(text); }}>
            <input maxLength={LIMIT} value={text} onChange={(event) => setText(event.target.value.slice(0, LIMIT))} placeholder={t('chat.placeholder')} aria-label={t('nav.chat')} />
            <button className="b b-primary" disabled={busy || !text.trim()}>{t('chat.send')}</button>
          </form>
          <div className="chat-meta">
            <span>{t('chat.disclaimer')}</span>
            <span>{text.length}/{LIMIT}</span>
          </div>
        </section>
      )}
      <button type="button" className="chat-launcher b b-primary" onClick={() => setOpen((value) => !value)}>
        {t('nav.chat')}
      </button>
    </div>
  );
}
