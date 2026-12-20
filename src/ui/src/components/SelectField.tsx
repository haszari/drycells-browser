import { forwardRef } from 'react';
import { Select, type SelectProps } from '@mantine/core';

interface SelectFieldProps extends SelectProps {
  align?: 'left' | 'right';
}

// Select with an explicit text-alignment option. The flat theme keeps Mantine
// inputs borderless, and table cells want right-aligned values while pickers
// want left-aligned titles — so alignment is a per-usage argument, not global.
const SelectField = forwardRef<HTMLInputElement, SelectFieldProps>(function SelectField(
  { align = 'left', styles, ...rest },
  ref
) {
  if (typeof styles === 'function') {
    const resolve = styles;
    return (
      <Select
        {...rest}
        ref={ref}
        styles={(theme, props, ctx) => {
          const resolved = resolve(theme, props, ctx);
          return { ...resolved, input: { textAlign: align, ...resolved?.input } };
        }}
      />
    );
  }
  return (
    <Select {...rest} ref={ref} styles={{ ...styles, input: { textAlign: align, ...styles?.input } }} />
  );
});

export default SelectField;
