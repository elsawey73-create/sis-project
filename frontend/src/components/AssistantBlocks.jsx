import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { downloadFile } from '../utils/download';
import { Gauge, Meter, RiskChip } from './ds';

const POINTS = { 'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, F: 0 };

function liveGpa(block, picks) {
  let quality = Number(block.earnedQuality) || 0;
  let hours = Number(block.earnedHours) || 0;
  (block.courses || []).forEach((course) => {
    const letter = picks[course.code];
    const points = letter ? POINTS[letter] : null;
    if (points == null || !course.credits) return;
    quality += points * Number(course.credits);
    hours += Number(course.credits);
  });
  return hours ? Math.round((quality / hours) * 100) / 100 : null;
}

function Simulator({ block }) {
  const { t, pick } = useLanguage();
  const initial = {};
  (block.courses || []).forEach((course) => { if (course.chosen) initial[course.code] = course.chosen; });
  const [picks, setPicks] = useState(initial);
  const cgpa = useMemo(() => liveGpa(block, picks), [block, picks]);
  const letters = block.letters || Object.keys(POINTS);
  return (
    <div className="asst-card">
      <strong>{t('asst.simulator')}</strong>
      <div className="asst-kpi">{cgpa ?? '—'}</div>
      {(block.courses || []).map((course) => (
        <label key={course.code} className="asst-line">
          <span>{course.code} {pick(course.name_ar, course.name_en)}</span>
          <select value={picks[course.code] || ''} onChange={(event) => setPicks({ ...picks, [course.code]: event.target.value })}>
            <option value="">{t('asst.grade')}</option>
            {letters.map((letter) => <option key={letter} value={letter}>{letter}</option>)}
          </select>
        </label>
      ))}
    </div>
  );
}

function Checklist({ block }) {
  const [done, setDone] = useState({});
  return (
    <div className="asst-card">
      <strong>{block.title}</strong>
      {(block.items || []).map((item) => (
        <label key={item.id} className="asst-line">
          <input type="checkbox" checked={!!done[item.id]} onChange={(event) => setDone({ ...done, [item.id]: event.target.checked })} />
          <span>{item.text}</span>
        </label>
      ))}
    </div>
  );
}

export default function AssistantBlocks({ blocks, onConfirm }) {
  const { t, pick } = useLanguage();
  if (!blocks?.length) return null;
  return (
    <div className="asst-blocks">
      {blocks.map((block, index) => {
        if (block.type === 'kpis') {
          return (
            <div key={index} className="asst-kpis">
              <div><span>GPA</span><strong>{block.cgpa ?? '—'}</strong></div>
              <div><span>{t('stat.creditsEarned')}</span><strong>{block.earned ?? '—'} / {block.required ?? 174}</strong></div>
              <Gauge value={block.attendancePct} caption={block.attendancePct == null ? '—' : `${block.attendancePct}%`} sub={t('home.attendance')} />
            </div>
          );
        }
        if (block.type === 'attendance') {
          return (
            <div key={index} className="asst-card">
              {(block.courses || []).map((course) => (
                <div key={course.code} className="asst-line">
                  <span>{course.code} {course.near ? '· ' + t('asst.near') : ''}</span>
                  <span>{course.pct == null ? '—' : `${course.pct}%`}<Meter value={course.pct} /></span>
                </div>
              ))}
            </div>
          );
        }
        if (block.type === 'lecture') {
          return (
            <div key={index} className="asst-card">
              <strong>{block.code}</strong> {pick(block.name_ar, block.name_en)}
              <div className="muted">{block.day} {block.start}–{block.end}</div>
              <div><span className="v3-pill">{block.room || '—'}</span>{block.building ? <span className="v3-pill">{block.building}</span> : null}</div>
              <Link to={block.to || '/student/schedule'}>{t('asst.locator')}</Link>
            </div>
          );
        }
        if (block.type === 'exams') {
          return (
            <div key={index} className="asst-card">
              {(block.exams || []).map((exam) => (
                <p key={exam.id}><strong>{exam.code}</strong> {exam.title}<br /><span className="muted">{String(exam.exam_at).replace('T', ' ').slice(0, 16)}</span></p>
              ))}
              {(block.exams || []).length === 0 && <p className="muted">{t('portal.none')}</p>}
            </div>
          );
        }
        if (block.type === 'courses' || block.type === 'recommendations') {
          return (
            <div key={index} className="asst-card">
              {(block.courses || []).map((course) => (
                <div key={course.code + (course.name_en || '')} className="asst-line">
                  <div>
                    <strong>{course.code}</strong> {pick(course.name_ar, course.name_en)}
                    {course.letter ? <span> · {course.letter}</span> : null}
                    {course.reasons?.length > 0 && <div className="muted">{course.reasons.map((reason) => t('pred.reason.' + reason)).join(' · ')}</div>}
                  </div>
                  {course.risk && <RiskChip risk={course.risk}>{t('pred.' + course.risk)}</RiskChip>}
                </div>
              ))}
            </div>
          );
        }
        if (block.type === 'distribution') {
          const entries = Object.entries(block.letters || {});
          return (
            <div key={index} className="asst-card">
              {entries.map(([letter, count]) => (
                <div key={letter} className="bar-row"><span>{letter}</span><div className="bar-track"><span style={{ width: `${Number(count) * 18}%` }} /></div><strong>{count}</strong></div>
              ))}
            </div>
          );
        }
        if (block.type === 'gpa_chart') {
          return (
            <div key={index} className="asst-card">
              {(block.terms || []).map((term) => (
                <div key={term.label} className="bar-row"><span>{term.label}</span><div className="bar-track"><span style={{ width: `${(Number(term.gpa) || 0) * 20}%` }} /></div><strong>{term.count || term.gpa || '—'}</strong></div>
              ))}
            </div>
          );
        }
        if (block.type === 'gpa_simulator') return <Simulator key={index} block={block} />;
        if (block.type === 'checklist') return <Checklist key={index} block={block} />;
        if (block.type === 'confirm') {
          return (
            <button key={index} type="button" className="b b-primary" onClick={() => onConfirm?.(block)}>{block.label || t('asst.confirm')}</button>
          );
        }
        if (block.type === 'links') {
          return (
            <div key={index} className="asst-card">
              {(block.links || []).map((link) => (
                <div key={link.to + link.label}>
                  <Link to={link.to}>{link.label}</Link>
                  {link.download && (
                    <button type="button" className="b b-ghost" onClick={() => downloadFile(link.download, link.filename || 'download')}>{t('asst.download')}</button>
                  )}
                </div>
              ))}
            </div>
          );
        }
        if (block.type === 'registration_result') {
          return (
            <div key={index} className="asst-card">
              {(block.results || []).map((row) => <p key={row.offeringId}>{row.approval || row.error}</p>)}
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

export function MarkdownText({ text }) {
  const lines = String(text || '').split('\n');
  return lines.map((line, index) => {
    const safe = line.replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
    const html = safe.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    return <p key={index} className="chat-bubble" dangerouslySetInnerHTML={{ __html: html || '&nbsp;' }} />;
  });
}
