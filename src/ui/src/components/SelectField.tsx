import { forwardRef } from 'react';
import { Select, type SelectProps } from '@mantine/core';
import { ChevronDown } from 'lucide-react';

interface SelectFieldProps extends SelectProps {
  // semantic context: 'field' = stand-alone form control, 'cell' = inline grid/table cell
  mode?: 'field' | 'cell';
  // text alignment; the chevron always sits on the side opposite the text
  align?: 'left' | 'right';
}

// Select with semantic context and text alignment as separate options. The
// chevron is always shown, on the side opposite the text so it never collides
// with the value (styling lives in index.scss: `.SelectField--*`).
const SelectField = forwardRef<HTMLInputElement, SelectFieldProps>(function SelectField(
  { mode = 'field', align = 'left', className, comboboxProps, ...rest },
  ref
) {
  const chevron = <ChevronDown size={14} />;
  const classes = ['SelectField', `SelectField--${mode}`, `SelectField--align-${align}`, className]
    .filter(Boolean)
    .join(' ');
  return (
    <Select
      {...rest}
      comboboxProps={{
        position: align === 'right' ? 'bottom-end' : 'bottom-start',
        offset: 0,
        ...comboboxProps,
      }}
      ref={ref}
      className={classes}
      // chevron on the side opposite the text; null suppresses Mantine's default
      // right chevron when the chevron moves left
      leftSection={align === 'right' ? chevron : undefined}
      rightSection={align === 'right' ? null : chevron}
    />
  );
});

export default SelectField;
