import { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../api/axios';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import { Alert, Field } from '../../components/ui';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { errorText } from '../../utils/format';

const empty = {
  full_name_ar: '', full_name_en: '', email: '', phone: '', national_id: '',
  program_id: '', qualification: '', qualification_score: '',
};

async function filePayload(file, kind) {
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return { kind, file_name: file.name, file_mime: file.type || 'application/octet-stream', data };
}

export default function Apply() {
  const { t, pick } = useLanguage();
  const programs = useFetch('/features/admissions/programs');
  const [form, setForm] = useState(empty);
  const [idFile, setIdFile] = useState(null);
  const [certificate, setCertificate] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const documents = [];
      if (idFile) documents.push(await filePayload(idFile, 'id'));
      if (certificate) documents.push(await filePayload(certificate, 'certificate'));
      const response = await api.post('/features/admissions/apply', { ...form, program_id: Number(form.program_id), documents });
      setMsg({ type: 'success', text: `${t('feat.applied')} #${response.data.id}` });
      setForm(empty);
      setIdFile(null);
      setCertificate(null);
    } catch (error) {
      setMsg({ type: 'error', text: errorText(error, t) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="public-page">
      <header className="acu-nav">
        <div className="acu-brand">
          <img src="/assets/acu-crest.png" alt="" />
          <span className="acu-wordmark">{t('app.wordmark')}</span>
        </div>
        <div className="acu-tools"><LanguageSwitcher /></div>
      </header>
      <main className="acu-main">
        <form className="card" onSubmit={submit}>
          <h1 className="m0">{t('feat.applyTitle')}</h1>
          <p className="muted">{t('feat.applyLead')}</p>
          <Alert type={msg?.type}>{msg?.text}</Alert>
          <div className="grid-2">
            <Field label={t('feat.nameAr')}><input required value={form.full_name_ar} onChange={set('full_name_ar')} /></Field>
            <Field label={t('feat.nameEn')}><input value={form.full_name_en} onChange={set('full_name_en')} /></Field>
            <Field label={t('feat.email')}><input required type="email" dir="ltr" value={form.email} onChange={set('email')} /></Field>
            <Field label={t('feat.phone')}><input dir="ltr" value={form.phone} onChange={set('phone')} /></Field>
            <Field label={t('feat.nationalId')}><input dir="ltr" value={form.national_id} onChange={set('national_id')} /></Field>
            <Field label={t('feat.program')}>
              <select required value={form.program_id} onChange={set('program_id')}>
                <option value="">{t('feat.choose')}</option>
                {(programs.data || []).map((program) => (
                  <option key={program.id} value={program.id}>{program.code} · {pick(program.name_ar, program.name_en)}</option>
                ))}
              </select>
            </Field>
            <Field label={t('feat.qualification')}><input value={form.qualification} onChange={set('qualification')} /></Field>
            <Field label={t('feat.score')}><input type="number" min="0" max="100" step="0.01" value={form.qualification_score} onChange={set('qualification_score')} /></Field>
            <Field label={t('feat.idDoc')}><input type="file" onChange={(event) => setIdFile(event.target.files?.[0] || null)} /></Field>
            <Field label={t('feat.certificate')}><input type="file" onChange={(event) => setCertificate(event.target.files?.[0] || null)} /></Field>
          </div>
          <div className="row gap-top">
            <button className="b b-primary" disabled={busy}>{busy ? t('common.loading') : t('feat.submitApp')}</button>
            <Link to="/login">{t('feat.haveAccount')}</Link>
          </div>
        </form>
      </main>
    </div>
  );
}
