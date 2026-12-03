import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { FetchBody, Tag } from '../../components/ui';

export default function Heatmap() {
  const { t, pick } = useLanguage();
  const query = useFetch('/features/heatmap');
  const [day, setDay] = useState('Sun');
  return (
    <FetchBody loading={query.loading} error={query.error} data={query.data} onRetry={query.reload}>
      {(data) => {
        const rooms = data.rooms || [];
        const hours = data.slots || [];
        return (
          <div className="stack">
            <section className="card">
              <h2 className="m0">{t('feat.heatmap')}</h2>
              <p className="muted">{t('feat.peak')}: {data.peak?.hour}:00 · {data.peak?.used}</p>
              <div className="row">
                {(data.days || []).map((item) => (
                  <button key={item} type="button" className={item === day ? 'b b-primary' : 'b b-ghost'} onClick={() => setDay(item)}>{t('day.' + item)}</button>
                ))}
              </div>
              <div className="gap-top">
                {rooms.map((room) => (
                  <div key={room.roomId} className="heat-row">
                    <strong>{room.code}</strong>
                    <div className="heat-grid" style={{ gridTemplateColumns: `repeat(${hours.length}, 1fr)` }}>
                      {hours.map((hour) => {
                        const on = (data.cells || []).some((cell) => cell.roomId === room.roomId && cell.day === day && cell.hour === hour && cell.used);
                        return <span key={hour} className={on ? 'heat-cell on' : 'heat-cell'} title={`${hour}:00`} />;
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section className="card">
              <h3 className="m0">{t('feat.underused')}</h3>
              {rooms.filter((room) => room.underused).map((room) => (
                <p key={room.roomId} className="m0">{room.code} · {pick(room.name_ar, room.name_en)} · {room.utilization}%</p>
              ))}
              <h3>{t('feat.suggestions')}</h3>
              {(data.suggestions || []).length === 0 && <p className="muted">{t('portal.none')}</p>}
              {(data.suggestions || []).map((item, index) => (
                <p key={index} className="m0"><Tag kind="warn">{item.from}</Tag> → {item.to} ({item.fromUtilization}% / {item.toUtilization}%)</p>
              ))}
            </section>
          </div>
        );
      }}
    </FetchBody>
  );
}
