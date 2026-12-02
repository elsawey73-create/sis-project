import { useState } from 'react';
import api from '../../api/axios';
import { Alert, Field } from '../../components/ui';
import { Tabs } from '../../components/ds';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { errorText } from '../../utils/format';

export default function Curriculum() {
  const { t, pick } = useLanguage();
  const faculties = useFetch('/features/faculties');
  const programs = useFetch('/features/programs');
  const graph = useFetch('/features/curriculum/graph');
  const departments = useFetch('/departments');
  const [tab, setTab] = useState('faculty');
  const [msg, setMsg] = useState(null);
  const [faculty, setFaculty] = useState({ code: '', name_ar: '', name_en: '' });
  const [program, setProgram] = useState({ code: '', name_ar: '', name_en: '', department_id: '', total_credits: 140 });
  const [programId, setProgramId] = useState('');
  const requirements = useFetch(programId ? `/features/programs/${programId}/requirements` : '');
  const [req, setReq] = useState({ course_id: '', kind: 'required', min_credits: 3, elective_group: 'general' });
  const [coreq, setCoreq] = useState({ course_id: '', corequisite_id: '' });
  const [weights, setWeights] = useState({ course_id: '', coursework: 30, midterm: 20, practical: 0, final_exam: 50 });

  async function run(fn) {
    setMsg(null);
    try {
      await fn();
      setMsg({ type: 'success', text: t('feat.saved') });
      faculties.reload();
      programs.reload();
      graph.reload();
      requirements.reload();
    } catch (error) {
      setMsg({ type: 'error', text: errorText(error, t) });
    }
  }

  const courses = graph.data?.courses || [];
  return (
    <div className="stack">
      <section className="card">
        <h2 className="m0">{t('feat.curriculum')}</h2>
        <Alert type={msg?.type}>{msg?.text}</Alert>
        <Tabs tabs={[
          { id: 'faculty', label: t('feat.faculties') },
          { id: 'program', label: t('feat.programs') },
          { id: 'rules', label: t('feat.rules') },
        ]} value={tab} onChange={setTab} />
      </section>
      {tab === 'faculty' && (
        <form className="card" onSubmit={(event) => { event.preventDefault(); run(() => api.post('/features/faculties', faculty)); }}>
          <div className="grid-3">
            <Field label={t('col.code')}><input required value={faculty.code} onChange={(event) => setFaculty({ ...faculty, code: event.target.value })} /></Field>
            <Field label={t('feat.nameAr')}><input required value={faculty.name_ar} onChange={(event) => setFaculty({ ...faculty, name_ar: event.target.value })} /></Field>
            <Field label={t('feat.nameEn')}><input required value={faculty.name_en} onChange={(event) => setFaculty({ ...faculty, name_en: event.target.value })} /></Field>
          </div>
          <button className="b b-primary gap-top">{t('feat.save')}</button>
          <ul>{(faculties.data || []).map((item) => <li key={item.id}>{item.code} · {pick(item.name_ar, item.name_en)}</li>)}</ul>
        </form>
      )}
      {tab === 'program' && (
        <form className="card" onSubmit={(event) => { event.preventDefault(); run(() => api.post('/features/programs', { ...program, department_id: Number(program.department_id), total_credits: Number(program.total_credits) })); }}>
          <div className="grid-2">
            <Field label={t('col.code')}><input required value={program.code} onChange={(event) => setProgram({ ...program, code: event.target.value })} /></Field>
            <Field label={t('col.department')}>
              <select required value={program.department_id} onChange={(event) => setProgram({ ...program, department_id: event.target.value })}>
                <option value="">{t('feat.choose')}</option>
                {(departments.data || []).map((dept) => <option key={dept.id} value={dept.id}>{dept.code}</option>)}
              </select>
            </Field>
            <Field label={t('feat.nameAr')}><input required value={program.name_ar} onChange={(event) => setProgram({ ...program, name_ar: event.target.value })} /></Field>
            <Field label={t('feat.nameEn')}><input required value={program.name_en} onChange={(event) => setProgram({ ...program, name_en: event.target.value })} /></Field>
          </div>
          <button className="b b-primary gap-top">{t('feat.save')}</button>
          <ul>{(programs.data || []).map((item) => <li key={item.id}>{item.code} · {pick(item.name_ar, item.name_en)} · {item.total_credits}</li>)}</ul>
        </form>
      )}
      {tab === 'rules' && (
        <div className="stack">
          <section className="card">
            <Field label={t('feat.program')}>
              <select value={programId} onChange={(event) => setProgramId(event.target.value)}>
                <option value="">{t('feat.choose')}</option>
                {(programs.data || []).map((item) => <option key={item.id} value={item.id}>{item.code}</option>)}
              </select>
            </Field>
            {(requirements.data || []).map((row) => (
              <div key={row.id} className="row between">
                <span>{row.code} · {t('feat.kind.' + row.kind)}</span>
                <button className="btn-small" onClick={() => run(() => api.delete(`/features/requirements/${row.id}`))}>{t('common.cancel')}</button>
              </div>
            ))}
            <div className="grid-2">
              <Field label={t('col.course')}>
                <select value={req.course_id} onChange={(event) => setReq({ ...req, course_id: event.target.value })}>
                  <option value="">{t('feat.choose')}</option>
                  {courses.map((course) => <option key={course.id} value={course.id}>{course.code}</option>)}
                </select>
              </Field>
              <Field label={t('feat.kind')}>
                <select value={req.kind} onChange={(event) => setReq({ ...req, kind: event.target.value })}>
                  <option value="required">{t('feat.kind.required')}</option>
                  <option value="elective">{t('feat.kind.elective')}</option>
                  <option value="project">{t('feat.kind.project')}</option>
                </select>
              </Field>
            </div>
            <button className="b b-primary" disabled={!programId || !req.course_id} onClick={() => run(() => api.post(`/features/programs/${programId}/requirements`, { ...req, course_id: Number(req.course_id), min_credits: Number(req.min_credits) }))}>{t('feat.addReq')}</button>
          </section>
          <section className="card">
            <h3 className="m0">{t('feat.coreq')}</h3>
            <div className="grid-2">
              <Field label={t('col.course')}>
                <select value={coreq.course_id} onChange={(event) => setCoreq({ ...coreq, course_id: event.target.value })}>
                  <option value="">{t('feat.choose')}</option>
                  {courses.map((course) => <option key={course.id} value={course.id}>{course.code}</option>)}
                </select>
              </Field>
              <Field label={t('feat.coreq')}>
                <select value={coreq.corequisite_id} onChange={(event) => setCoreq({ ...coreq, corequisite_id: event.target.value })}>
                  <option value="">{t('feat.choose')}</option>
                  {courses.map((course) => <option key={course.id} value={course.id}>{course.code}</option>)}
                </select>
              </Field>
            </div>
            <button className="b b-ghost" disabled={!coreq.course_id || !coreq.corequisite_id} onClick={() => run(() => api.put(`/features/courses/${coreq.course_id}/coreqs`, { corequisite_ids: [Number(coreq.corequisite_id)] }))}>{t('feat.save')}</button>
            <h3>{t('feat.weights')}</h3>
            <Field label={t('col.course')}>
              <select value={weights.course_id} onChange={(event) => setWeights({ ...weights, course_id: event.target.value })}>
                <option value="">{t('feat.choose')}</option>
                {courses.map((course) => <option key={course.id} value={course.id}>{course.code}</option>)}
              </select>
            </Field>
            <div className="grid-2">
              {['coursework', 'midterm', 'practical', 'final_exam'].map((key) => (
                <Field key={key} label={t('feat.w.' + key)}>
                  <input type="number" value={weights[key]} onChange={(event) => setWeights({ ...weights, [key]: Number(event.target.value) })} />
                </Field>
              ))}
            </div>
            <button className="b b-ghost" disabled={!weights.course_id} onClick={() => run(() => api.put(`/features/courses/${weights.course_id}/weights`, { weights }))}>{t('feat.save')}</button>
          </section>
          <section className="card">
            <h3 className="m0">{t('feat.graph')}</h3>
            {(graph.data?.prerequisites || []).map((edge) => {
              const course = courses.find((item) => item.id === edge.course_id);
              const need = courses.find((item) => item.id === edge.prerequisite_id);
              return <p key={`p-${edge.course_id}-${edge.prerequisite_id}`} className="m0">{course?.code} ← {need?.code} ({t('feat.prereq')})</p>;
            })}
            {(graph.data?.corequisites || []).map((edge) => {
              const course = courses.find((item) => item.id === edge.course_id);
              const need = courses.find((item) => item.id === edge.corequisite_id);
              return <p key={`c-${edge.course_id}-${edge.corequisite_id}`} className="m0">{course?.code} ↔ {need?.code} ({t('feat.coreq')})</p>;
            })}
          </section>
        </div>
      )}
    </div>
  );
}
