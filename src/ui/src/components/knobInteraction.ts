import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, WheelEvent } from 'react';
import { FLASH_MS, FULL_RANGE_PX, clamp, fromNorm, snap, toNorm } from './knobMath';

export interface KnobInteractionOptions {
  value: number;
  min: number;
  max: number;
  log: boolean;
  step?: number;
  disabled: boolean;
  editable: boolean;
  defaultValue?: number;
  // keep a transient local drag value for immediate visual feedback; mapped
  // knobs disable this so the dot reflects the redirected macro value.
  localDrag?: boolean;
  onChange: (v: number) => void;
  onChangeEnd?: (v: number) => void;
}

// Shared pointer/wheel/keyboard/type-to-edit behaviour for Knob and MappedParamKnob.
export function useKnobInteraction({
  value,
  min,
  max,
  log,
  step,
  disabled,
  editable,
  defaultValue,
  localDrag = true,
  onChange,
  onChangeEnd,
}: KnobInteractionOptions) {
  const dragRef = useRef<{ id: number; startY: number; startNorm: number; value: number; changed: boolean } | null>(null);
  const flashTimer = useRef<number | null>(null);
  const [active, setActive] = useState(false);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const displayed = localDrag ? (dragValue ?? value) : value;
  const ratio = toNorm(displayed, min, max, log);

  function set(v: number): number {
    const next = snap(clamp(v, min, max), step);
    onChange(next);
    return next;
  }

  function flash() {
    setActive(true);
    if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setActive(false), FLASH_MS);
  }

  useEffect(
    () => () => {
      if (flashTimer.current != null) window.clearTimeout(flashTimer.current);
    },
    []
  );

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // pointer capture can fail (e.g. pointer already released); drag still works
    }
    dragRef.current = {
      id: e.pointerId,
      startY: e.clientY,
      startNorm: toNorm(displayed, min, max, log),
      value: displayed,
      changed: false,
    };
    if (localDrag) setDragValue(displayed);
    setActive(true);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    const dy = d.startY - e.clientY; // up = +
    const fine = e.shiftKey ? 0.25 : 1;
    const n = clamp(d.startNorm + (dy / FULL_RANGE_PX) * fine, 0, 1);
    const next = set(fromNorm(n, min, max, log));
    d.value = next;
    d.changed = true;
    if (localDrag) setDragValue(next);
  }

  function endDrag(e: PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.id) return;
    dragRef.current = null;
    if (d.changed) onChangeEnd?.(d.value);
    setDragValue(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // noop
    }
    flash();
  }

  function onWheel(e: WheelEvent<HTMLDivElement>) {
    if (disabled) return;
    const dir = e.deltaY < 0 ? 1 : -1;
    const inc = step ?? (max - min) / 100;
    const prev = displayed;
    const next = set(displayed + dir * inc * (e.shiftKey ? 0.25 : 1));
    if (next !== prev) onChangeEnd?.(next);
    flash();
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const inc = step ?? (max - min) / 100;
    const prev = displayed;
    let next = prev;
    let handled = true;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      next = set(displayed + inc);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      next = set(displayed - inc);
    } else if (e.key === 'Home') {
      next = set(min);
    } else if (e.key === 'End') {
      next = set(max);
    } else {
      handled = false;
    }
    if (handled) {
      e.preventDefault();
      if (next !== prev) onChangeEnd?.(next);
      flash();
    }
  }

  function resetDefault() {
    if (disabled) return;
    const prev = displayed;
    const next = set(defaultValue ?? min);
    if (next !== prev) onChangeEnd?.(next);
  }

  function startEdit() {
    if (disabled || !editable) return;
    setDraft(String(displayed));
    setEditing(true);
  }

  function commitEdit() {
    const parsed = Number(draft);
    if (Number.isFinite(parsed)) {
      const prev = displayed;
      const next = set(parsed);
      if (next !== prev) onChangeEnd?.(next);
    }
    setEditing(false);
  }

  function cancelEdit() {
    setEditing(false);
  }

  return {
    displayed,
    ratio,
    dragging: dragValue !== null,
    active,
    editing,
    draft,
    setDraft,
    startEdit,
    commitEdit,
    cancelEdit,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onLostPointerCapture: endDrag,
      onWheel,
      onKeyDown,
      onDoubleClick: resetDefault,
    },
  };
}
