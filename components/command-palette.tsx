'use client';

import React, { useMemo, useState } from 'react';
import { Command, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: PaletteCommand[];
}

export function CommandPalette({ open, onClose, commands }: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [commands, query]);

  const handleClose = () => {
    setQuery('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-12 sm:pt-20 px-3"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            onClick={handleClose}
            className="absolute inset-0 bg-black/60"
          />

          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className="relative w-full max-w-lg rounded-xl border shadow-2xl overflow-hidden"
            style={{
              backgroundColor: 'var(--acode-primary)',
              borderColor: 'var(--acode-border)',
              color: 'var(--acode-text)',
            }}
          >
            <div
              className="flex items-center gap-2.5 px-3.5 h-12 border-b"
              style={{ borderColor: 'var(--acode-border)' }}
            >
              <Command className="w-4 h-4 shrink-0" style={{ color: 'var(--acode-active)' }} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') handleClose();
                  if (e.key === 'Enter' && filtered.length > 0) {
                    filtered[0].run();
                    handleClose();
                  }
                }}
                placeholder="Type a command..."
                aria-label="Filter commands"
                autoFocus
                className="flex-1 bg-transparent text-sm outline-none placeholder:opacity-50"
              />
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close command palette"
                className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-white/[0.06]"
                style={{ color: 'var(--acode-text-secondary)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[55vh] overflow-y-auto py-1.5">
              {filtered.length === 0 ? (
                <p className="px-4 py-6 text-xs text-center" style={{ color: 'var(--acode-text-muted)' }}>
                  No matching commands.
                </p>
              ) : (
                filtered.map((cmd) => {
                  const Icon = cmd.icon;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        cmd.run();
                        handleClose();
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors hover:bg-white/[0.06]"
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium truncate">{cmd.label}</div>
                        <div className="text-[11px] truncate" style={{ color: 'var(--acode-text-muted)' }}>
                          {cmd.category}
                        </div>
                      </div>
                      {cmd.shortcut && (
                        <span
                          className="text-[10px] editor-font px-1.5 py-0.5 rounded border shrink-0"
                          style={{
                            borderColor: 'var(--acode-border)',
                            color: 'var(--acode-text-secondary)',
                          }}
                        >
                          {cmd.shortcut}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
