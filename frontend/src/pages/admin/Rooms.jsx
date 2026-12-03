import { useState } from 'react';
import api from '../../api/axios';
import { useLanguage } from '../../context/LanguageContext';
import useFetch from '../../hooks/useFetch';
import { LoadError, Loading } from '../../components/ui';

export default function Rooms() {
  const { t } = useLanguage();
  const rooms = useFetch('/admin/rooms');
  const [form, setForm] = useState({ code: '', building: '', floor_label: '' });
  if (rooms.loading) return <Loading />;
  if (rooms.error) return <LoadError error={rooms.error} onRetry={rooms.reload} />;
  async function add(event) {
    event.preventDefault();
    await api.post('/admin/rooms', form);
    setForm({ code: '', building: '', floor_label: '' });
    rooms.reload();
  }
  return (
    <div className="stack">
      <h2 className="m0">{t('portal.rooms')}</h2>
      <form className="portal-card row" onSubmit={add}>
        <input required placeholder={t('col.code')} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
        <input required placeholder={t('portal.building')} value={form.building} onChange={(event) => setForm({ ...form, building: event.target.value })} />
        <input placeholder={t('portal.floor')} value={form.floor_label} onChange={(event) => setForm({ ...form, floor_label: event.target.value })} />
        <button className="b b-primary">{t('common.add')}</button>
      </form>
      {(rooms.data || []).map((room) => (
        <article key={room.id} className="portal-card row between">
          <span><strong>{room.code}</strong> {room.building} {room.floor_label || ''}</span>
          <button type="button" className="b b-ghost" onClick={async () => { await api.delete(`/admin/rooms/${room.id}`); rooms.reload(); }}>{t('common.delete')}</button>
        </article>
      ))}
    </div>
  );
}
