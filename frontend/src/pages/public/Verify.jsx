import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import api from '../../api/axios';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import { Alert, Tag } from '../../components/ui';
import { useLanguage } from '../../context/LanguageContext';
import { errorText } from '../../utils/format';

export default function Verify() {
  const { serial: routeSerial } = useParams();
  const { t, pick } = useLanguage();
  const [serial, setSerial] = useState(routeSerial || '');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  async function lookup(event, value = serial) {
    event?.preventDefault();
    const code = String(value || '').trim();
    if (!code) return;
    setError('');
    setResult(null);
    try {
      const response = await api.get(`/features/verify/${encodeURIComponent(code)}`);
      setResult(response.data);
    } catch (err) {
      setError(errorText(err, t));
    }
  }

  useEffect(() => {
    if (routeSerial) lookup(null, routeSerial);
    // The serial in the address is the document to check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSerial]);

  const doc = result?.document;
  const url = `${window.location.origin}/verify/${result?.serial || serial}`;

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
        <form className="card" onSubmit={lookup}>
          <h1 className="m0">{t('feat.verifyTitle')}</h1>
          <p className="muted">{t('feat.verifyLead')}</p>
          <div className="row">
            <input dir="ltr" value={serial} onChange={(event) => setSerial(event.target.value)} placeholder="ACU-…" required />
            <button className="b b-primary">{t('feat.verify')}</button>
          </div>
          {error && <Alert>{error}</Alert>}
          {result && (
            <div className="gap-top">
              <Tag kind={result.valid ? 'ok' : 'err'}>{result.valid ? t('feat.valid') : t('feat.invalid')}</Tag>
              {doc && (
                <div className="grid-2 gap-top">
                  <div><span className="muted">{t('feat.nameEn')}</span><br /><strong>{pick(doc.name_ar, doc.name_en)}</strong></div>
                  <div><span className="muted">{t('student.code')}</span><br /><bdi>{doc.student_code}</bdi></div>
                  <div><span className="muted">{t('portal.gpa')}</span><br /><strong>{doc.cgpa ?? '—'}</strong></div>
                  <div><span className="muted">{t('feat.hash')}</span><br /><bdi className="small">{result.hash}</bdi></div>
                </div>
              )}
              {result.valid && <div className="gap-top"><QRCodeSVG value={url} size={112} /></div>}
            </div>
          )}
        </form>
      </main>
    </div>
  );
}
