import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { audioUrl, fetchDrycell } from '../data/client';

export default function DrycellPage() {
  const { id = '' } = useParams();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['drycell', id],
    queryFn: () => fetchDrycell(id),
  });

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Failed to load drycell.</p>;

  const meta = data.drycell;

  return (
    <div>
      <div className="Drycell-meta">
        <span className="Drycell-title">{meta.title}</span>
        <span className="Drycell-sub">
          {meta.bpm ?? '—'} bpm · {meta.key ?? '—'}
        </span>
        <span className="Drycell-sub">{data.regions.length} regions</span>
        <span className="Drycell-sub">{Object.keys(data.instruments).length} instruments</span>
        <Link to="/" className="Drycell-sub">
          ← index
        </Link>
      </div>

      <audio controls src={audioUrl(id)} />

      {/* deck + edit surface land here (Phase 3+) */}
      <p className="Drycell-sub">
        {data.regions.length === 0
          ? 'No regions yet — edit mode + segmentation next.'
          : 'Regions present — timeline/deck next.'}
      </p>
    </div>
  );
}
