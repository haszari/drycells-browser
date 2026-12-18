import { TagsInput } from '@mantine/core';

interface Props {
  value: string[];
  suggestions: string[];
  onChange: (value: string[]) => void;
}

export default function TagField({ value, suggestions, onChange }: Props) {
  return (
    <TagsInput
      size="xs"
      variant="unstyled"
      className="TagField"
      classNames={{ pill: 'TagField-pill', pillsList: 'TagField-pills', inputField: 'TagField-input' }}
      data={suggestions}
      value={value}
      onChange={onChange}
      aria-label="style tags"
    />
  );
}
