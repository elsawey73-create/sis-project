import { useState } from 'react';
import api from '../../api/axios';
import { Alert, Field } from '../../components/ui';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { isNativeApp } from '../../native/platform';
import { errorText } from '../../utils/format';

export default function WhatIf() {
  const { t, pick } = useLanguage();
  const programs = useFetch('/features/admissions/programs');
  const audit = useFetch('/features/audit/me');
  const [withdraw, setWithdraw] = useState([]);
  const [programId, setProgramId] = useState('');
  const [letter, setLetter] = useState('B');
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const [msg, setMsg] = useState(null);
  const card = isNativeApp() ? 'native-card' : 'card';
  const current = (audit.data?.plan?.required || []).filter((row) => row.status === 'in_progress')
    .concat((audit.data?.plan?.electives || []).flatMap((group) => group.options.filter((row) => row.status === 'in_progress')));

  function toggle(item) {
    setWithdraw((list) => list.includes(item) ? list.filter((codeItem) => codeItem !== item) : [...list, item]);
  }

  async function run(event) {
    event.preventDefault();
    setMsg(null);
    try {
      const picks = code ? { [code.trim().toUpperCase()]: letter } : {};
      const response = await api.post('/features/what-if', {
        withdraw,
        programId: programId ? Number(programId) : null,
        picks,
      });
      setResult(response.data);
    } catch (error) {
      setMsg({ type: 'error', text: errorText(error, t) });
    }
  }

  return (
    <form className={card} onSubmit={run}>
      <h2 className="m0">{t('feat.whatif')}</h2>
      <p className="muted">{t('feat.whatifLead')}</p>
      <Alert type={msg?.type}>{msg?.text}</Alert>
      <Field label={t('feat.changeProgram')}>
        <select value={programId} onChange={(event) => setProgramId(event.target.value)}>
          <option value="">{t('feat.keepProgram')}</option>
          {(programs.data || []).map((program) => (
            <option key={program.id} value={program.id}>{pick(program.name_ar, program.name_en)}</option>
          ))}
        </select>
      </Field>
      <p className="m0">{t('feat.withdraw')}</p>
      {current.map((course) => (
        <label key={course.code} className="row">
          <input type="checkbox" checked={withdraw.includes(course.code)} onChange={() => toggle(course.code)} />
          <span>{course.code} · {pick(course.name_ar, course.name_en)}</span>
        </label>
      ))}
      <div className="grid-2 gap-top">
        <Field label={t('col.code')}><input dir="ltr" value={code} onChange={(event) => setCode(event.target.value)} placeholder="CS102" /></Field>
        <Field label={t('asst.grade')}>
          <select value={letter} onChange={(event) => setLetter(event.target.value)}>
            {['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F'].map((item) => <option key={item}>{item}</option>)}
          </select>
        </Field>
      </div>
      <button className="b b-primary gap-top">{t('feat.simulate')}</button>
      {result && (
        <div className="grid-3 gap-top">
          <p><span className="muted">{t('feat.gpaNow')}</span><br /><strong>{result.gpaNow ?? '—'}</strong></p>
          <p><span className="muted">{t('feat.gpaProjected')}</span><br /><strong>{result.projected.cgpa ?? '—'}</strong></p>
          <p><span className="muted">{t('feat.gradNow')}</span><br /><strong>{result.baseline.graduationDate}</strong></p>
          <p><span className="muted">{t('feat.gradNext')}</span><br /><strong>{result.projected.graduationDate}</strong></p>
          <p><span className="muted">{t('portal.remaining')}</span><br /><strong>{result.projected.remainingCredits}</strong></p>
          <p><span className="muted">{t('pred.terms')}</span><br /><strong>{result.projected.remainingTerms}</strong></p>
        </div>
      )}
    </form>
  );
}
