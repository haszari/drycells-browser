import { useEffect, useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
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
import TagPills from '../components/TagPills';

type SortKey = 'title' | 'bpm' | 'key' | 'yml' | 'rating' | 'tags';

const COLUMNS: { key: SortKey; label: string; icon?: typeof Drum; className?: string; defaultDir?: 'asc' | 'desc' }[] = [
  { key: 'title', label: 'Title' },
  { key: 'bpm', label: 'Tempo', icon: Drum, className: 'IndexCol--center' },
  { key: 'key', label: 'Key', icon: Piano, className: 'IndexCol--center' },
  { key: 'yml', label: 'YML', icon: FileCheck, className: 'IndexCol--center', defaultDir: 'desc' },
  { key: 'rating', label: 'Rating', icon: Star, className: 'IndexCol--center', defaultDir: 'desc' },
  { key: 'tags', label: 'Style tags', icon: Tag, defaultDir: 'desc' },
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
      return d.yml ? true : null;
    case 'rating':
      return d.rating > 0 ? d.rating : null;
    case 'tags':
      return d.tags.length ? d.tags.join(' · ').toLowerCase() : null;
  }
}

// persist filter/sort across visits (lightweight, browser localStorage)
const SORT_KEY = 'drycells.index.sort';
const TAGS_KEY = 'drycells.index.tags';

function loadSort(): { key: SortKey; dir: 'asc' | 'desc' } {
  try {
    const raw = localStorage.getItem(SORT_KEY);
    if (raw) {
      const p = JSON.parse(raw) as { key?: unknown; dir?: unknown };
      if (COLUMNS.some((c) => c.key === p.key) && (p.dir === 'asc' || p.dir === 'desc')) {
        return { key: p.key as SortKey, dir: p.dir };
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return { key: 'title', dir: 'asc' };
}

function loadTags(): string[] {
  try {
    const raw = localStorage.getItem(TAGS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (Array.isArray(p) && p.every((t) => typeof t === 'string')) return p;
    }
  } catch {
    // ignore corrupt storage
  }
  return [];
}

export default function IndexPage() {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['drycells'],
    queryFn: fetchIndex,
  });
  usePageTitle('Drycells');
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>(loadSort);
  const [selectedTags, setSelectedTags] = useState<string[]>(loadTags);

  useEffect(() => {
    localStorage.setItem(SORT_KEY, JSON.stringify(sort));
  }, [sort]);

  useEffect(() => {
    localStorage.setItem(TAGS_KEY, JSON.stringify(selectedTags));
  }, [selectedTags]);

  if (isLoading) return <p>Loading…</p>;
  if (isError || !data) return <p>Failed to load drycells.</p>;

  function toggleSort(key: SortKey) {
    setSort((s) => {
      if (s.key === key) return { key, dir: s.dir === 'asc' ? 'desc' : 'asc' };
      const defaultDir = COLUMNS.find((c) => c.key === key)?.defaultDir ?? 'asc';
      return { key, dir: defaultDir };
    });
  }

  function toggleTag(tag: string) {
    setSelectedTags((ts) => (ts.includes(tag) ? ts.filter((t) => t !== tag) : [...ts, tag]));
  }

  // Row click navigates like the title link; modifier clicks open the same URL
  // the way a link does (cmd/ctrl = new tab, shift = new window).
  function onRowClick(e: MouseEvent, id: string) {
    if ((e.target as HTMLElement).closest('a,button')) return; // the inner link/button handles itself
    const href = `/drycells/${id}`;
    if (e.metaKey || e.ctrlKey) window.open(href, '_blank', 'noopener');
    else if (e.shiftKey) window.open(href, '_blank', 'noopener,popup');
    else navigate(href);
  }

  const items = data.items
    .filter((d) => selectedTags.every((t) => d.tags.includes(t)))
    .slice()
    .sort((a, b) => {
      const av = sortValue(a, sort.key);
      const bv = sortValue(b, sort.key);
      // empty always sorts last, regardless of direction
      if (av === null && bv === null) return a.title.localeCompare(b.title);
      if (av === null) return 1;
      if (bv === null) return -1;
      let cmp = 0;
      if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
      else if (typeof av === 'boolean' && typeof bv === 'boolean') cmp = Number(av) - Number(bv);
      else cmp = String(av).localeCompare(String(bv));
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
              onClick={(e) => onRowClick(e, d.id)}
            >
              <td className="col-title">
                <Link to={`/drycells/${d.id}`}>{d.title}</Link>
              </td>
              <td className="IndexCol--center">{d.bpm != null ? Math.round(d.bpm) : ''}</td>
              <td className="IndexCol--center">{d.key ?? ''}</td>
              <td className="IndexCol--center">
                {d.yml && <Check size={14} aria-label="yml" />}
              </td>
              <td className="IndexCol--center">{d.rating > 0 ? d.rating : ''}</td>
              <td>
                <TagPills tags={d.tags} />
              </td>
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
