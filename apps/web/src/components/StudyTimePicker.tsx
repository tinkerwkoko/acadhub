import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Clock } from 'lucide-react';
import {
  groupTimeOptionsByHour,
  type TimeSlotOption
} from '../features/timer/studyController';

interface StudyTimePickerProps {
  id: string;
  label: string;
  value: string;
  options: readonly TimeSlotOption[];
  disabled?: boolean;
  hasConflict?: boolean;
  onChange: (nextValue: string) => void;
}

/**
 * Microsoft Teams-inspired compact 12-hour AM/PM time picker.
 * Renders a single clean trigger button + scrollable hour-grouped listbox popover
 * with full keyboard navigation, duration hints, and booked-slot indicators.
 */
export function StudyTimePicker({
  id,
  label,
  value,
  options,
  disabled = false,
  hasConflict = false,
  onChange
}: StudyTimePickerProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const grouped = useMemo(() => groupTimeOptionsByHour(options), [options]);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value]
  );

  // Close popover on outside pointer down
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  // Auto-scroll active/selected option into view when opening
  useEffect(() => {
    if (!open) return;
    const targetIdx =
      selectedIndex >= 0
        ? selectedIndex
        : Math.max(
            0,
            options.findIndex((o) => !o.disabled)
          );
    setHighlightedIndex(targetIdx);
    const targetOpt = options[targetIdx];
    if (targetOpt) {
      requestAnimationFrame(() => {
        const el = optionRefs.current.get(targetOpt.value);
        el?.scrollIntoView({ block: 'nearest' });
      });
    }
  }, [open, selectedIndex, options]);

  const moveHighlight = (direction: 1 | -1) => {
    if (options.length === 0) return;
    let idx = highlightedIndex >= 0 ? highlightedIndex : Math.max(0, selectedIndex);
    for (let step = 0; step < options.length; step += 1) {
      idx = (idx + direction + options.length) % options.length;
      if (!options[idx]?.disabled) {
        setHighlightedIndex(idx);
        const opt = options[idx];
        if (opt) optionRefs.current.get(opt.value)?.scrollIntoView({ block: 'nearest' });
        return;
      }
    }
  };

  const handleSelectOption = (opt: TimeSlotOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveHighlight(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveHighlight(-1);
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      const first = options.findIndex((o) => !o.disabled);
      if (first >= 0) {
        setHighlightedIndex(first);
        optionRefs.current.get(options[first]!.value)?.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i]?.disabled) {
          setHighlightedIndex(i);
          optionRefs.current.get(options[i]!.value)?.scrollIntoView({ block: 'nearest' });
          break;
        }
      }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = options[highlightedIndex];
      if (opt && !opt.disabled) {
        handleSelectOption(opt);
      }
    }
  };

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <label htmlFor={id} className="block text-xs font-semibold text-ink mb-1.5">
        {label}
      </label>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-body border text-left text-xs font-semibold text-ink flex items-center justify-between gap-2 cursor-pointer transition-colors disabled:opacity-50 ${
          hasConflict
            ? 'border-wine bg-wineSoft/30'
            : open
              ? 'border-wine ring-2 ring-wine/15'
              : 'border-divider hover:border-stoneWarm'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Clock size={14} className="text-wine shrink-0" aria-hidden="true" />
          <span className="font-mono text-[13px] truncate">{value}</span>
        </span>
        <ChevronDown
          size={14}
          className={`text-stoneWarm shrink-0 transition-transform motion-reduce:transition-none ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="absolute z-40 mt-1.5 w-full min-w-[210px] max-h-64 overflow-y-auto overscroll-contain rounded-2xl bg-white border border-divider shadow-xl py-1.5"
        >
          {grouped.length === 0 ? (
            <p className="px-3.5 py-3 text-xs text-slateWarm">No available times for this start.</p>
          ) : (
            grouped.map((group) => (
              <div key={group.groupLabel} role="group" aria-label={group.groupLabel}>
                <div className="sticky top-0 z-10 px-3 py-1 bg-body/95 backdrop-blur-xs text-[10px] font-bold uppercase tracking-wider text-stoneWarm border-y border-divider/40 first:border-t-0">
                  {group.groupLabel}
                </div>
                {group.options.map((opt) => {
                  const isSelected = opt.value === value;
                  const idx = options.indexOf(opt);
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={opt.value}
                      ref={(el) => {
                        if (el) optionRefs.current.set(opt.value, el);
                        else optionRefs.current.delete(opt.value);
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={opt.disabled || undefined}
                      disabled={opt.disabled}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightedIndex(idx);
                      }}
                      onClick={() => handleSelectOption(opt)}
                      className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                        opt.disabled
                          ? 'text-stoneWarm/60 bg-body/40 cursor-not-allowed'
                          : isSelected
                            ? 'bg-wineSoft text-wineSoftInk font-bold cursor-pointer'
                            : isHighlighted
                              ? 'bg-oat text-ink font-semibold cursor-pointer'
                              : 'text-ink hover:bg-oatSoft cursor-pointer'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span className="font-mono">{opt.value}</span>
                        {isSelected ? (
                          <Check size={12} className="text-wine shrink-0" aria-hidden="true" />
                        ) : null}
                      </span>
                      {opt.conflictLabel ? (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-oat text-stoneWarm truncate max-w-[110px]">
                          {opt.conflictLabel}
                        </span>
                      ) : opt.durationLabel ? (
                        <span className="text-[11px] text-slateWarm shrink-0">
                          ({opt.durationLabel})
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
