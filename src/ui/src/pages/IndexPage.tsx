import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Drum,
  FileCheck,
  Piano,
  Star,
  Tag,
} from 'lucide-react';
import { fetchIndex } from '../data/client';
import { usePageTitle } from '../data/usePageTitle';
import type { DrycellIndexItem } from '../data/types';

type SortKey = 'title' | 'bpm' | 'key' | 'yml' | 'rating' | 'tags';

const COLUMNS: { key: SortKey; label: string; icon?: typeof Drum; className?: string }[] = [
  { key: 'title', label: 'Title' },
  { key: 'bpm', label: 'Tempo', icon: Drum, className: 'IndexCol--center' },
  { key: 'key', label: 'Key', icon: Piano, className: 'IndexCol--center' },
  { key: 'yml', label: 'YML', icon: FileCheck, className: 'IndexCol--center' },
  { key: 'rating', label: 'Rating', icon: Star, className: 'IndexCol--center' },
  { key: 'tags', label: 'Style tags', icon: Tag, className: 'IndexCol--center' },
];

function sortValue(d: DrycellIndexItem, key: SortKey): string | number | boolean | null {
  switch (key) {
    case 'title':
      return d.title.toLowerCase();
    case 'bpm':
      return d.bpm;
    case 'key':
      return d.key ? d.key.toLowerCase() : null;
    case 'yml':
      return d.yml;
    case 'rating':
      return d.rating;
    case 'tags':
      return d.tags.join(' · ').toLowerCase();
  }
}

export default function IndexPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['drycells'],
    queryFn: fetchIndex,
  });
  usePageTitle('Drycells');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'title', dir: 'asc' });
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Failed to load drycells.</p>;

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  }

  function toggleTag(tag: string) {
    setSelectedTags((ts) => (ts.includes(tag) ? ts.filter((t) => t !== tag) : [...ts, tag]));
  }

  const items = data.items
    .filter((d) => selectedTags.every((t) => d.tags.includes(t)))
    .slice()
    .sort((a, b) => {
      const av = sortValue(a, sort.key);
      const bv = sortValue(b, sort.key);
      let cmp = 0;
      if (av === null && bv !== null) cmp = 1;
      else if (av !== null && bv === null) cmp = -1;
      else if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
      else if (typeof av === 'boolean' && typeof bv === 'boolean') cmp = Number(av) - Number(bv);
      else cmp = String(av ?? '').localeCompare(String(bv ?? ''));
      if (cmp === 0) cmp = a.title.localeCompare(b.title);
      return sort.dir === 'asc' ? cmp : -cmp;
    });

  const tagCounts = new Map<string, number>();
  for (const d of data.items) {
    for (const tag of d.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  }
  const allTags = [...tagCounts.keys()].sort((a, b) => a.localeCompare(b));
  const maxTagCount = Math.max(1, ...tagCounts.values());
  const minTagCount = Math.min(...tagCounts.values(), maxTagCount);

  function tagSize(count: number): number {
    if (maxTagCount === minTagCount) return 0.9;
    const t = Math.sqrt((count - minTagCount) / (maxTagCount - minTagCount));
    return 0.72 + t * 0.68;
  }

  return (
    <>
      <table>
        <thead>
          <tr>
            {COLUMNS.map((col) => {
              const Icon = col.icon;
              const active = sort.key === col.key;
              return (
                <th key={col.key} className={col.className}>
                  <button
                    type="button"
                    className={`IndexSort${active ? ' IndexSort--active' : ''}`}
                    title={`Sort by ${col.label.toLowerCase()}`}
                    aria-label={`Sort by ${col.label.toLowerCase()}`}
                    onClick={() => toggleSort(col.key)}
                  >
                    {Icon ? <Icon size={14} /> : col.label.toLowerCase()}
                    {active &&
                      (sort.dir === 'asc' ? <ChevronUp size={10} /> : <ChevronDown size={10} />)}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {items.map((d) => (
            <tr
              key={d.id}
              className="IndexRow"
              onClick={() => navigate(`/drycells/${d.id}`)}
            >
              <td className="col-title">{d.title}</td>
              <td className="IndexCol--center">{d.bpm != null ? Math.round(d.bpm) : ''}</td>
              <td className="IndexCol--center">{d.key ?? ''}</td>
              <td className="IndexCol--center">
                {d.yml && <Check size={14} aria-label="yml" />}
              </td>
              <td className="IndexCol--center">{d.rating > 0 ? d.rating : ''}</td>
              <td className="IndexCol--center">{d.tags.join(' · ')}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {allTags.length > 0 && (
        <div className="TagCloud">
          {allTags.map((tag) => {
            const active = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                className={`TagCloud-tag${active ? ' TagCloud-tag--active' : ''}`}
                style={{ fontSize: `${tagSize(tagCounts.get(tag) ?? 1)}em` }}
                aria-pressed={active}
                onClick={() => toggleTag(tag)}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
