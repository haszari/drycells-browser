interface TagPillsProps {
  tags: string[];
}

// Static style tags as filled pills. Nothing renders for no tags (no
// empty-state junk — DESIGN.md UI principles).
export default function TagPills({ tags }: TagPillsProps) {
  if (tags.length === 0) return null;
  return (
    <span className="TagPills">
      {tags.map((t) => (
        <span key={t} className="TagPill">
          {t}
        </span>
      ))}
    </span>
  );
}
