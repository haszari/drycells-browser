import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchDrycell } from '../data/client';
import Deck from '../components/Deck';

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
        <Link to="/" className="Drycell-sub">
          ← index
        </Link>
      </div>

      <Deck id={id} drycell={data} />

      {data.regions.length === 0 && (
        <p className="Drycell-sub">No regions yet — edit mode + segmentation next.</p>
      )}
    </div>
  );
}
