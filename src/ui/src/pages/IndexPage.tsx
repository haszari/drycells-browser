import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchIndex } from '../data/client';

export default function IndexPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['drycells'],
    queryFn: fetchIndex,
  });

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Failed to load drycells.</p>;

  return (
    <table>
      <thead>
        <tr>
          <th>Title</th>
          <th className="col-num">Tempo</th>
          <th>Key</th>
          <th>Tags</th>
        </tr>
      </thead>
      <tbody>
        {data.items.map((d) => (
          <tr key={d.id}>
            <td className="col-title">
              <Link to={`/drycells/${d.id}`}>{d.title}</Link>
            </td>
            <td className="col-num">{d.bpm ?? '—'}</td>
            <td>{d.key ?? '—'}</td>
            <td>{d.tags.join(' · ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
