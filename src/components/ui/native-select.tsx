import React from 'react';
import { cn } from '@/lib/utils';
import { splitNativeSelectLayout } from '@/design-system/native-select-layout';

/** Keep the actual select, form association, native keyboard behavior and ref.
 * The chevron is a sibling, never a background on the text-bearing control. */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, multiple, size, ...props }, ref) => {
    const { frame, field } = splitNativeSelectLayout(cn(className));
    const decorated = !multiple && (size === undefined || size === 1);
    return (
      <span className={cn('ds-native-select-frame', frame)}>
        <select
          {...props}
          ref={ref}
          multiple={multiple}
          size={size}
          className={cn('ds-type-control ds-native-select-field', field)}
        >
          {children}
        </select>
        {decorated && <span className="ds-native-select-indicator" aria-hidden="true" />}
      </span>
    );
  }
);
NativeSelect.displayName = 'NativeSelect';
