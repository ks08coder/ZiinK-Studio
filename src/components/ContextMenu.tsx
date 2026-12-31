import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  heading?: string;
}

/**
 * Unified archival right-click context menu for ZiinK Studio.
 * Automatically clamps to the viewport, closes on Escape / outside click / scroll,
 * and matches light/dark/high-contrast theme variables.
 */
export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, items, onClose, heading }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({
      left: Math.max(pad, Math.min(x, maxLeft)),
      top: Math.max(pad, Math.min(y, maxTop)),
    });
  }, [x, y, items.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const onWheel = () => onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', onWheel, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', onWheel, true);
    };
  }, [onClose]);

  return (
    <>
      <div
        className="fixed inset-0 z-[90]"
        onMouseDown={(e) => {
          e.preventDefault();
          onClose();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        ref={menuRef}
        role="menu"
        style={{ left: pos.left, top: pos.top }}
        onContextMenu={(e) => e.preventDefault()}
        className="fixed z-[100] min-w-[208px] max-w-[270px] max-h-[80dvh] overflow-y-auto no-scrollbar rounded-xl border zk-border zk-card shadow-2xl p-1 text-xs select-none"
      >
        {heading && (
          <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider zk-muted truncate">
            {heading}
          </div>
        )}
        {items.map((item) => (
          <React.Fragment key={item.id}>
            {item.separatorBefore && <div className="my-1 border-t zk-border-soft" />}
            <button
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onMouseDown={(e) => {
                // Keep focus/selection on underlying editors when possible
                e.preventDefault();
              }}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                item.onSelect();
              }}
              className={`w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                item.disabled
                  ? 'opacity-40 cursor-not-allowed'
                  : item.danger
                  ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                  : 'zk-hover'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                {item.icon && <span className="shrink-0 opacity-75">{item.icon}</span>}
                <span className="truncate font-medium">{item.label}</span>
              </span>
              {item.shortcut && (
                <span className="text-[10px] font-mono zk-muted shrink-0">{item.shortcut}</span>
              )}
            </button>
          </React.Fragment>
        ))}
      </div>
    </>
  );
};
