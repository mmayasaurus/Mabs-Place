'use client';

import { useRef } from 'react';
import {
  ItemDetailContent,
  type ItemDetailContentProps,
} from '@/components/lists/item-detail-panel';
import { useDialogA11y } from '@/hooks/use-dialog-a11y';

export interface ItemDetailSheetProps extends ItemDetailContentProps {
  open?: boolean;
}

export function ItemDetailSheet({ open = true, ...props }: ItemDetailSheetProps) {
  const { onClose } = props;
  const sheetRef = useRef<HTMLDivElement>(null);

  useDialogA11y({
    open,
    onClose,
    containerRef: sheetRef,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 md:backdrop-blur-[2px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${props.item.title} details`}
        className="max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border border-border-subtle bg-surface px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-xl"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-border-subtle"
        />
        <ItemDetailContent {...props} />
      </div>
    </div>
  );
}
