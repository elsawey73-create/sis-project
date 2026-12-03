import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import api from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { errorText } from '../utils/format';
import AssistantBlocks, { MarkdownText } from './AssistantBlocks';

const LIMIT = 500;

function chatKey(userId) {
  return `acu-chat:${userId}`;
}

function clearedKey(userId) {
  return `acu-chat-cleared:${userId}`;
}

function readStored(userId) {
  try {
    const raw = localStorage.getItem(chatKey(userId));
    if (raw == null) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function pageContext(pathname) {
  const offering = pathname.match(/\/doctor\/offerings\/(\d+)/);
  const student = pathname.match(/\/advisor\/students\/(\d+)/);
  return {
    path: pathname,
    offeringId: offering ? Number(offering[1]) : null,
    studentId: student ? Number(student[1]) : null,
  };
}

function SparkIcon() {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
      <path fill="currentColor" d="M12 2.2 13.7 8l5.8 1.7L13.7 11.4 12 17.2 10.3 11.4 4.5 9.7 10.3 8 12 2.2Z" />
      <path fill="currentColor" d="M18.2 13.4 19 16l2.6.8L19 17.6l-.8 2.6-.8-2.6-2.6-.8 2.6-.8.8-2.6Z" />
    </svg>
  );
}

function BulbIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.2 11.1c.5.4.8 1 .9 1.6h4.6c.1-.6.4-1.2.9-1.6A6 6 0 0 0 12 3Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M5 7h14M9.5 7V5.2h5V7M8.2 7l.7 12h6.2l.7-12" />
    </svg>
  );
}

export default function ChatWidget() {
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [readyFor, setReadyFor] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [insights, setInsights] = useState([]);
  const [votes, setVotes] = useState({});
  const logRef = useRef(null);
  const page = pageContext(location.pathname);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const stored = readStored(userId);
    setMessages(stored || []);
    setShowSuggestions(false);
    setReadyFor(userId);
  }, [userId]);

  useEffect(() => {
    if (!userId || readyFor !== userId) return;
    try {
      if (!messages.length) localStorage.removeItem(chatKey(userId));
      else {
        localStorage.setItem(chatKey(userId), JSON.stringify(messages));
        localStorage.removeItem(clearedKey(userId));
      }
    } catch {
      /* A full disk should not block the conversation on screen. */
    }
  }, [messages, readyFor, userId]);

  useEffect(() => {
    const node = logRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [messages, typing, open, insights, showSuggestions]);

  useEffect(() => {
    if (!open) return undefined;
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const apply = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty('--kb', `${Math.round(inset)}px`);
    };
    apply();
    viewport.addEventListener('resize', apply);
    viewport.addEventListener('scroll', apply);
    return () => {
      viewport.removeEventListener('resize', apply);
      viewport.removeEventListener('scroll', apply);
      document.documentElement.style.setProperty('--kb', '0px');
    };
  }, [open]);

  useEffect(() => {
    if (!open || !userId) return undefined;
    let alive = true;
    api.get('/chat/history').then((response) => {
      if (!alive) return;
      setSuggestions(response.data.suggestions || []);
      setInsights(response.data.insights || []);
      setMessages((current) => {
        if (current.length) return current;
        try {
          if (localStorage.getItem(clearedKey(userId)) === '1') return current;
          const stored = readStored(userId);
          if (stored) return stored;
        } catch {
          return response.data.messages || [];
        }
        return response.data.messages || [];
      });
    }).catch((err) => { if (alive) setError(errorText(err, t)); });
    return () => { alive = false; };
  }, [open, t, userId, location.pathname]);

  if (!user || !['student', 'instructor', 'advisor', 'admin'].includes(user.role)) return null;

  function clearChat() {
    try {
      localStorage.removeItem(chatKey(userId));
      localStorage.setItem(clearedKey(userId), '1');
    } catch {
      /* The on-screen thread is still cleared. */
    }
    setMessages([]);
    setInsights([]);
    setError('');
    setText('');
    setVotes({});
    setShowSuggestions(false);
  }

  async function send(message, confirm) {
    const value = String(message || '').trim().slice(0, LIMIT);
    if ((!value && !confirm) || busy) return;
    setBusy(true);
    setTyping(true);
    setError('');
    setText('');
    if (value) setMessages((current) => [...current, { role: 'user', content: value }]);
    const draft = { role: 'assistant', content: '', blocks: [] };
    setMessages((current) => [...current, draft]);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${api.defaults.baseURL}/chat/stream`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: value, page, confirm, lang }),
      });
      if (!response.ok) {
        let data = {};
        try { data = await response.json(); } catch { data = {}; }
        const error = new Error('STREAM');
        error.response = { status: response.status, data };
        throw error;
      }
      if (!response.body) throw new Error('STREAM');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assembled = '';
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';
        for (const part of parts) {
          const line = part.split('\n').find((item) => item.startsWith('data: '));
          if (!line) continue;
          const event = JSON.parse(line.slice(6));
          if (event.type === 'typing') setTyping(true);
          if (event.type === 'delta') {
            assembled += event.text;
            setTyping(false);
            setMessages((current) => current.map((item, index) => index === current.length - 1 ? { ...item, content: assembled } : item));
          }
          if (event.type === 'done') {
            setTyping(false);
            setSuggestions(event.suggestions || []);
            setInsights(event.insights || []);
            setMessages((current) => current.map((item, index) => index === current.length - 1
              ? {
                role: 'assistant',
                content: event.reply || assembled,
                blocks: event.blocks || [],
                id: event.message_id,
                engine: event.engine,
                degraded: event.degraded === true,
              }
              : item));
          }
        }
      }
    } catch (err) {
      setError(errorText(err, t));
      setMessages((current) => current.slice(0, -1));
    } finally {
      setBusy(false);
      setTyping(false);
    }
  }

  function listen() {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      setError(t('asst.noVoice'));
      return;
    }
    const recognition = new Speech();
    recognition.lang = lang === 'ar' ? 'ar-EG' : 'en-US';
    recognition.onresult = (event) => {
      const said = event.results?.[0]?.[0]?.transcript || '';
      setText(said.slice(0, LIMIT));
    };
    recognition.start();
  }

  async function vote(messageId, value) {
    setVotes((current) => ({ ...current, [messageId]: value }));
    try { await api.post('/chat/feedback', { message_id: messageId, vote: value }); } catch (err) { setError(errorText(err, t)); }
  }

  const chips = suggestions.length ? suggestions : [t('chat.suggest.schedule'), t('chat.suggest.absence')];

  return (
    <div className={`chat-dock${open ? ' is-open' : ''}`}>
      {open && (
        <section className="chat-panel" aria-label={t('nav.chat')}>
          <header className="chat-head">
            <img src="/assets/acu-crest.png" alt="" />
            <div>
              <strong>{t('nav.chat')}</strong>
              <small>ACU</small>
            </div>
            <div className="chat-head-actions">
              <button type="button" className="chat-clear" onClick={clearChat} aria-label={t('chat.clear')} title={t('chat.clear')}>
                <TrashIcon />
              </button>
              <button type="button" className="chat-x" onClick={() => setOpen(false)} aria-label={t('native.close')}>×</button>
            </div>
          </header>
          <div className="chat-log" ref={logRef}>
            {insights.length > 0 && (
              <div className="asst-card">
                <strong>{t('asst.insights')}</strong>
                {insights.map((item) => <p key={(item.code || '') + (item.kind || item.text)}>{item.text || (item.kind === 'absence' ? `${item.code} ${t('asst.near')}` : `${item.code} ${t('pred.high')} ${item.letter || ''}`)}</p>)}
              </div>
            )}
            {messages.length === 0 && <p className="muted small">{t('chat.empty')}</p>}
            {messages.map((item, index) => (
              <div key={item.id || `${item.role}-${index}`} className={`chat-row${item.role === 'user' ? ' is-user' : ''}`}>
                {item.role !== 'user' && <span className="chat-avatar" aria-hidden="true">U</span>}
                <div>
                  {item.role === 'assistant' && item.engine && (
                    <span className="asst-engine">{item.engine === 'llm' ? t('asst.ai') : t('asst.basic')}</span>
                  )}
                  {item.role === 'assistant' && item.degraded && (
                    <p className="chat-degraded">{t('asst.degraded')}</p>
                  )}
                  {item.role === 'assistant' ? <MarkdownText text={item.content} /> : <p className="chat-bubble is-user">{item.content}</p>}
                  {item.role === 'assistant' && <AssistantBlocks blocks={item.blocks} onConfirm={(block) => send(t('asst.confirm'), { tool: block.tool, args: block.args })} />}
                  {item.role === 'assistant' && item.id && (
                    <span className="row">
                      <button type="button" className="b b-ghost" aria-pressed={votes[item.id] === 1} onClick={() => vote(item.id, 1)}>👍</button>
                      <button type="button" className="b b-ghost" aria-pressed={votes[item.id] === -1} onClick={() => vote(item.id, -1)}>👎</button>
                    </span>
                  )}
                </div>
              </div>
            ))}
            {typing && <p className="muted small">{t('asst.typing')}</p>}
          </div>
          <div className="chat-composer">
            {error && <p className="error">{error}</p>}
            <button
              type="button"
              className="chat-suggest-toggle"
              aria-expanded={showSuggestions}
              onClick={() => setShowSuggestions((value) => !value)}
            >
              <BulbIcon />
              {t('chat.suggestions')}
            </button>
            {showSuggestions && (
              <div className="chat-chips">
                {chips.map((item) => (
                  <button key={item} type="button" className="chat-chip" disabled={busy} onClick={() => send(item)}>{item}</button>
                ))}
              </div>
            )}
            <form className="row" onSubmit={(event) => { event.preventDefault(); send(text); }}>
              <input maxLength={LIMIT} value={text} onChange={(event) => setText(event.target.value.slice(0, LIMIT))} placeholder={t('chat.placeholder')} aria-label={t('nav.chat')} />
              <button type="button" className="b b-ghost" onClick={listen} aria-label={t('asst.voice')}>{t('asst.voice')}</button>
              <button className="b b-primary" disabled={busy || !text.trim()}>{t('chat.send')}</button>
            </form>
            <div className="chat-meta">
              <span>{t('chat.disclaimer')}</span>
              <span>{text.length}/{LIMIT}</span>
            </div>
          </div>
        </section>
      )}
      <button type="button" className="chat-launcher" onClick={() => setOpen((value) => !value)} aria-label={t('nav.chat')}>
        <SparkIcon />
      </button>
    </div>
  );
}
