import type { ReactNode } from 'react';
export const Bar = ({ value, max, label, right }: { value: number; max: number; label: ReactNode; right?: ReactNode }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 70px', gap: 8, alignItems: 'center', margin: '6px 0' }}>
    <span style={{ textTransform: 'capitalize' }}>{label}</span>
    <div style={{ background: '#e9edf2', height: 10, borderRadius: 5 }}><div style={{ width: `${max ? (value / max) * 100 : 0}%`, height: 10, borderRadius: 5, background: '#1f3a5f' }} /></div>
    <b>{right ?? value}</b>
  </div>
);
export const Kpi = ({ label, value, alert }: { label: string; value: ReactNode; alert?: boolean }) => (
  <div className={alert ? 'kpi alert' : 'kpi'}><span>{label}</span><b>{value}</b></div>
);
