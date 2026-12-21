import { forwardRef } from 'react';
import { Select, type SelectProps } from '@mantine/core';
import { ChevronDown } from 'lucide-react';

interface SelectFieldProps extends SelectProps {
  align?: 'left' | 'right';
  // picker affordance: show the chevron in the right section. Narrow table
  // cells pass false — semantic per-usage control, not a global CSS rule.
  chevron?: boolean;
}

// Select with explicit per-usage options: text alignment and the chevron
// affordance (the flat theme keeps Mantine inputs borderless).
const SelectField = forwardRef<HTMLInputElement, SelectFieldProps>(function SelectField(
  { align = 'left', chevron = true, styles, ...rest },
  ref
) {
  const rightSection = chevron ? <ChevronDown size={14} /> : null;
  if (typeof styles === 'function') {
    const resolve = styles;
    return (
      <Select
        {...rest}
        ref={ref}
        rightSection={rightSection}
        styles={(theme, props, ctx) => {
          const resolved = resolve(theme, props, ctx);
          return { ...resolved, input: { textAlign: align, ...resolved?.input } };
        }}
      />
    );
  }
  return (
    <Select
      {...rest}
      ref={ref}
      rightSection={rightSection}
      styles={{ ...styles, input: { textAlign: align, ...styles?.input } }}
    />
  );
});

export default SelectField;
