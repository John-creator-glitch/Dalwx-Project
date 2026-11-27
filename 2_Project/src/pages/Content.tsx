import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { CONTENT_STATUSES, PLATFORMS, type ContentItem } from '@/lib/types';
import { CONTENT_STATUS_LABEL, PLATFORM_LABEL, PLATFORM_SHORT, addDays, dayLabel, localToday, mondayOf } from '@/lib/format';
import ContentEditor from '@/components/ContentEditor';

const WEEKS = 5;
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Content() {
  const today = localToday();
  const [start, setStart] = useState(mondayOf(today));
  const [platform, setPlatform] = useState('');
  const [status, setStatus] = useState('');
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState<{ item: ContentItem | null; date: string } | null>(null);
  const reqId = useRef(0);
  const end = addDays(start, WEEKS * 7 - 1);

  const load = useCallback(() => {
    const id = ++reqId.current;
    setLoading(true); setError('');
    api.contentList({ from: start, to: end, platform, status })
      .then((r) => { if (id === reqId.current) setItems(r.data); })
      .catch((e: ApiError) => { if (id === reqId.current) setError(e.message); })
      .finally(() => { if (id === reqId.current) setLoading(false); });
  }, [start, end, platform, status]);
  useEffect(load, [load]);

  const days = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));
  const byDay = (d: string) => items.filter((c) => c.date === d);
  const counts = CONTENT_STATUSES.map((s) => [s, items.filter((c) => c.status === s).length] as const);

  return (
    <>
      <header className="page-head">
        <div><h1>Content calendar</h1><p className="muted">Plan posts, get them reviewed by a person, and give each one a tracking link.</p></div>
        <button className="btn primary" onClick={() => setEditor({ item: null, date: today >= start && today <= end ? today : start })}><Plus size={16} />New post</button>
      </header>
      <p className="banner">Planning tool only. Posts are published by hand on each platform. “Posted” records that a person did it.</p>

      <section className="card flush">
        <div className="toolbar">
          <div className="row">
            <button className="icon-btn" onClick={() => setStart(addDays(start, -WEEKS * 7))} aria-label="Previous 5 weeks"><ChevronLeft size={18} /></button>
            <strong className="range">{dayLabel(start)} to {dayLabel(end)}</strong>
            <button className="icon-btn" onClick={() => setStart(addDays(start, WEEKS * 7))} aria-label="Next 5 weeks"><ChevronRight size={18} /></button>
            <button className="btn ghost" onClick={() => setStart(mondayOf(today))}>Today</button>
          </div>
          <select aria-label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            <option value="">All platforms</option>{PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
          </select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>{CONTENT_STATUSES.map((s) => <option key={s} value={s}>{CONTENT_STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <p className="legend small muted">{items.length} posts in this range · {counts.filter(([, n]) => n).map(([s, n]) => `${CONTENT_STATUS_LABEL[s]} ${n}`).join(' · ')}</p>

        {error ? <div className="empty" role="alert"><p>{error}</p><button className="btn" onClick={load}>Try again</button></div> : (
          <div className="cal" aria-busy={loading}>
            {DOW.map((d) => <div key={d} className="cal-dow" aria-hidden="true">{d}</div>)}
            {days.map((d) => {
              const list = byDay(d);
              return (
                <div key={d} className={`day${d === today ? ' today' : ''}${list.length ? '' : ' empty'}`}>
                  <div className="day-top">
                    <span className="day-num">{d === start || d.endsWith('-01') ? dayLabel(d) : Number(d.slice(8))}</span>
                    <button className="add-day" onClick={() => setEditor({ item: null, date: d })} aria-label={`Add a post on ${dayLabel(d)}`}><Plus size={14} /></button>
                  </div>
                  {list.map((c) => (
                    <button key={c.id} className={`cchip plat-${c.platform}`} onClick={() => setEditor({ item: c, date: c.date })}>
                      <i className={`dot cs-${c.status}`} aria-hidden="true" />
                      <b aria-hidden="true">{PLATFORM_SHORT[c.platform]}</b>
                      <span className="sr">{PLATFORM_LABEL[c.platform]} {c.format}, {CONTENT_STATUS_LABEL[c.status]}: </span><span>{c.title}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        )}
        {!loading && !error && items.length === 0 && <div className="empty"><p>No posts in this range.</p></div>}
      </section>

      {editor && <ContentEditor key={editor.item?.id ?? `new-${editor.date}`} item={editor.item} defaultDate={editor.date} onClose={() => setEditor(null)} onChanged={load} />}
    </>
  );
}
