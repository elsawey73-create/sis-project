import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { LoadError, Loading, Tag } from '../../components/ui';
import { isNativeApp } from '../../native/platform';
import api from '../../api/axios';
import { useState } from 'react';

function Shell({ title, children }) {
  const native = isNativeApp();
  return <div className={native ? 'native-stack' : 'stack'}>{title ? <h2 className="m0">{title}</h2> : null}{children}</div>;
}

export function StudyPlan() {
  const { t, pick } = useLanguage();
  const plan = useFetch('/student/plan');
  if (plan.loading) return <Loading />;
  if (plan.error || !plan.data) return <LoadError error={plan.error} onRetry={plan.reload} />;
  const data = plan.data;
  return (
    <Shell title={t('portal.plan')}>
      <section className="portal-card row between">
        <div>
          <p className="portal-kicker">{t('portal.progress')}</p>
          <div className="portal-value">{data.progressPct}%</div>
          <p className="muted">{data.doneHours} / {data.planHours}</p>
        </div>
        <div className="ring" style={{ '--p': data.progressPct }}><span>{data.progressPct}%</span></div>
      </section>
      <section className="portal-card">
        <h3 className="m0">{t('portal.recommend')}</h3>
        {data.recommendations.length === 0 && <p className="muted">{t('portal.none')}</p>}
        {data.recommendations.map((course) => (
          <p key={course.id}>{course.code} {pick(course.name_ar, course.name_en)} {course.retake ? <Tag kind="warn">{t('portal.retake')}</Tag> : null}</p>
        ))}
      </section>
      <section className="portal-card">
        <h3 className="m0">{t('portal.remaining')}</h3>
        {data.remaining.map((course) => <p key={course.id} className="muted">{course.code} {pick(course.name_ar, course.name_en)} · {course.credit_hours}</p>)}
      </section>
      <section className="portal-card">
        <h3 className="m0">{t('portal.completed')}</h3>
        {data.completed.map((course) => <p key={course.id}>{course.code} {pick(course.name_ar, course.name_en)}</p>)}
      </section>
    </Shell>
  );
}

export function GpaTracker() {
  const { t, pick } = useLanguage();
  const transcript = useFetch('/student/transcript');
  if (transcript.loading) return <Loading />;
  if (transcript.error || !transcript.data) return <LoadError error={transcript.error} onRetry={transcript.reload} />;
  const { standing, semesters } = transcript.data;
  const letters = {};
  semesters.forEach((term) => term.courses.forEach((course) => {
    const letter = course.letter || '—';
    letters[letter] = (letters[letter] || 0) + 1;
  }));
  const maxGpa = Math.max(1, ...semesters.map((term) => Number(term.gpa) || 0));
  return (
    <Shell title={t('portal.gpa')}>
      <div className="portal-stats">
        <article className="portal-card"><p className="portal-kicker">GPA</p><div className="portal-value">{standing.cgpa ?? '—'}</div></article>
        <article className="portal-card"><p className="portal-kicker">{t('stat.creditsEarned')}</p><div className="portal-value">{standing.credits_earned}</div></article>
      </div>
      <section className="portal-card">
        <h3 className="m0">{t('portal.termGpa')}</h3>
        {semesters.map((term) => (
          <div key={term.id} className="bar-row">
            <span>{pick(term.name_ar, term.name_en)}</span>
            <div className="bar-track"><span style={{ width: `${((Number(term.gpa) || 0) / maxGpa) * 100}%` }} /></div>
            <strong>{term.gpa ?? '—'}</strong>
          </div>
        ))}
      </section>
      <section className="portal-card">
        <h3 className="m0">{t('portal.distribution')}</h3>
        {Object.entries(letters).map(([letter, count]) => (
          <div key={letter} className="bar-row">
            <span>{letter}</span>
            <div className="bar-track"><span style={{ width: `${count * 12}%` }} /></div>
            <strong>{count}</strong>
          </div>
        ))}
      </section>
    </Shell>
  );
}

export function ExamSchedule() {
  const { t, pick } = useLanguage();
  const exams = useFetch('/student/exams');
  if (exams.loading) return <Loading />;
  if (exams.error) return <LoadError error={exams.error} onRetry={exams.reload} />;
  return (
    <Shell title={t('portal.exams')}>
      {(exams.data || []).length === 0 && <p className="muted">{t('portal.none')}</p>}
      {(exams.data || []).map((exam) => (
        <article key={exam.id} className="slot">
          <strong>{exam.code}</strong> {pick(exam.name_ar, exam.name_en)}
          <div>{exam.title}</div>
          <div className="muted">{String(exam.exam_at).replace('T', ' ').slice(0, 16)}</div>
        </article>
      ))}
    </Shell>
  );
}

export function CourseworkPage() {
  const { t } = useLanguage();
  const work = useFetch('/coursework/mine');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');
  if (work.loading) return <Loading />;
  if (work.error || !work.data) return <LoadError error={work.error} onRetry={work.reload} />;
  async function submitAssignment(id, file) {
    const body = { note };
    if (file) {
      body.file_name = file.name;
      body.file_mime = file.type || 'application/octet-stream';
      body.file_base64 = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(file);
      });
    }
    await api.post(`/coursework/assignments/${id}/submit`, body);
    setMsg(t('common.saved'));
    work.reload();
  }
  return (
    <Shell title={t('portal.work')}>
      {msg && <p className="muted">{msg}</p>}
      <h3>{t('portal.assignments')}</h3>
      {work.data.assignments.map((item) => (
        <article key={item.id} className="portal-card">
          <strong>{item.code} · {item.title}</strong>
          <p className="muted small">{item.due_at ? String(item.due_at).replace('T', ' ').slice(0, 16) : ''}</p>
          {item.submission_id ? <Tag kind="ok">{t('portal.submitted')} {item.grade ?? ''}</Tag> : (
            <form onSubmit={(event) => { event.preventDefault(); submitAssignment(item.id, event.target.file.files[0]); }}>
              <input value={note} onChange={(event) => setNote(event.target.value)} placeholder={t('portal.note')} />
              <input name="file" type="file" />
              <button className="b b-primary">{t('portal.submit')}</button>
            </form>
          )}
        </article>
      ))}
      <h3>{t('portal.quizzes')}</h3>
      {work.data.quizzes.map((quiz) => <QuizCard key={quiz.id} quiz={quiz} onDone={work.reload} />)}
      <h3>{t('portal.materials')}</h3>
      {work.data.materials.map((item) => (
        <p key={item.id}>
          <button type="button" className="b b-ghost" onClick={async () => {
            const response = await api.get(`/coursework/materials/${item.id}/file`, { responseType: 'blob' });
            const url = URL.createObjectURL(response.data);
            const link = document.createElement('a');
            link.href = url;
            link.download = item.file_name || item.title;
            link.click();
            URL.revokeObjectURL(url);
          }}>{item.code} · {item.title}</button>
        </p>
      ))}
    </Shell>
  );
}

function QuizCard({ quiz, onDone }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [paper, setPaper] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [score, setScore] = useState(quiz.score);
  async function load() {
    const response = await api.get(`/coursework/quizzes/${quiz.id}`);
    setPaper(response.data);
    setAnswers(response.data.questions.map(() => ''));
    setOpen(true);
  }
  async function submit(event) {
    event.preventDefault();
    const response = await api.post(`/coursework/quizzes/${quiz.id}/submit`, { answers });
    setScore(response.data.score);
    setOpen(false);
    onDone();
  }
  return (
    <article className="portal-card">
      <strong>{quiz.code} · {quiz.title}</strong>
      {score != null && <Tag kind="info">{score}</Tag>}
      {!open && <button type="button" className="b b-ghost" onClick={load}>{t('portal.takeQuiz')}</button>}
      {open && paper && (
        <form onSubmit={submit}>
          {paper.questions.map((question, index) => (
            <label key={question.id} className="field">
              <span>{question.prompt}</span>
              {question.kind === 'tf' ? (
                <select value={answers[index]} onChange={(event) => setAnswers((current) => current.map((value, i) => i === index ? event.target.value : value))}>
                  <option value="" />
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : (
                <select value={answers[index]} onChange={(event) => setAnswers((current) => current.map((value, i) => i === index ? event.target.value : value))}>
                  <option value="" />
                  {(question.choices || []).map((choice) => <option key={choice} value={choice}>{choice}</option>)}
                </select>
              )}
            </label>
          ))}
          <button className="b b-primary">{t('portal.submit')}</button>
        </form>
      )}
    </article>
  );
}
