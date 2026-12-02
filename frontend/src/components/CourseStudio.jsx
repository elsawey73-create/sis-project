import { useState } from 'react';
import api from '../api/axios';
import { useLanguage } from '../context/LanguageContext';
import useFetch from '../hooks/useFetch';
import { Tag } from './ui';

function GradeRow({ row, onSaved }) {
  const { t, pick } = useLanguage();
  const [grade, setGrade] = useState(row.grade ?? '');
  return (
    <form className="row" onSubmit={async (event) => {
      event.preventDefault();
      await api.put(`/coursework/submissions/${row.id}/grade`, { grade: Number(grade) });
      onSaved();
    }}>
      <span>{pick(row.full_name_ar, row.full_name_en)} <bdi>{row.student_code}</bdi></span>
      <input value={grade} onChange={(event) => setGrade(event.target.value)} placeholder={t('portal.grade')} inputMode="numeric" />
      <button className="b b-ghost">{t('common.save')}</button>
    </form>
  );
}

function Submissions({ id, title }) {
  const rows = useFetch(`/coursework/assignments/${id}/submissions`);
  if (!rows.data) return null;
  return (
    <div>
      <strong>{title}</strong>
      {rows.data.map((row) => <GradeRow key={row.id} row={row} onSaved={rows.reload} />)}
    </div>
  );
}

export default function CourseStudio({ offeringId }) {
  const { t, pick } = useLanguage();
  const overview = useFetch(`/coursework/offerings/${offeringId}/overview`);
  const [title, setTitle] = useState('');
  const [quizTitle, setQuizTitle] = useState('');
  const [materialTitle, setMaterialTitle] = useState('');
  const assignments = useFetch(`/coursework/offerings/${offeringId}/assignments`);
  if (overview.loading || overview.error || !overview.data) return null;
  const pct = overview.data.attendancePct;
  async function addAssignment(event) {
    event.preventDefault();
    await api.post(`/coursework/offerings/${offeringId}/assignments`, { title });
    setTitle('');
    assignments.reload();
  }
  async function addMaterial(event) {
    event.preventDefault();
    const file = event.target.file.files[0];
    const body = { title: materialTitle };
    if (file) {
      body.file_name = file.name;
      body.file_mime = file.type || 'application/octet-stream';
      body.file_base64 = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(file);
      });
    }
    await api.post(`/coursework/offerings/${offeringId}/materials`, body);
    setMaterialTitle('');
  }
  async function addQuiz(event) {
    event.preventDefault();
    await api.post(`/coursework/offerings/${offeringId}/quizzes`, {
      title: quizTitle,
      questions: [
        { kind: 'tf', prompt: 'I attended the orientation.', answer: 'true' },
        { kind: 'mcq', prompt: '2 + 2 = ?', choices: ['3', '4'], answer: '4' },
      ],
    });
    setQuizTitle('');
  }
  return (
    <section className="portal-grid gap-top">
      <div className="portal-card">
        <h3 className="m0">{t('portal.activity')}</h3>
        <div className="row">
          <div className="ring" style={{ '--p': pct || 0 }}><span>{pct ?? '—'}%</span></div>
          <div>
            {(overview.data.students || []).map((student) => (
              <p key={student.id}>
                {pick(student.full_name_ar, student.full_name_en)} <bdi>{student.student_code}</bdi>
                {student.course && <Tag kind={student.course.risk === 'high' ? 'err' : student.course.risk === 'medium' ? 'warn' : 'ok'}>{t('pred.' + student.course.risk)}</Tag>}
                {student.course && <span className="muted small"> {student.course.attendance.absentPct}%</span>}
              </p>
            ))}
          </div>
        </div>
      </div>
      <div className="portal-card">
        <h3 className="m0">{t('portal.assignments')}</h3>
        <form className="row" onSubmit={addAssignment}>
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t('portal.assignments')} />
          <button className="b b-primary">{t('common.add')}</button>
        </form>
        {(assignments.data || []).map((item) => <Submissions key={item.id} id={item.id} title={item.title} />)}
        <h3>{t('portal.materials')}</h3>
        <form className="row" onSubmit={addMaterial}>
          <input value={materialTitle} onChange={(event) => setMaterialTitle(event.target.value)} placeholder={t('portal.materials')} />
          <input name="file" type="file" />
          <button className="b b-ghost">{t('common.add')}</button>
        </form>
        <h3>{t('portal.quizzes')}</h3>
        <form className="row" onSubmit={addQuiz}>
          <input value={quizTitle} onChange={(event) => setQuizTitle(event.target.value)} placeholder={t('portal.quizzes')} />
          <button className="b b-ghost">{t('common.add')}</button>
        </form>
      </div>
    </section>
  );
}
