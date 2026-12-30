import { useRef, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';
import { ActionIcon, Button, Checkbox, Group, Modal, NumberInput, TextInput } from '@mantine/core';
import { Play, Plus, Trash2 } from 'lucide-react';
import type { CategoryConfig, EffectUnit, Macro, MacroMapping } from '../data/types';
import { cutoffUnit, formatCutoff, fxTargets, type FxTarget } from '../../../shared/effects';
import {
  changeMappingTarget,
  chooseDefaultTarget,
  clampToSpec,
  mappingValue,
  setEffectParamByTarget,
  targetCategory,
  targetSpec,
} from '../data/macroMappings';
import { blendCategoryColors, contrastColor } from '../data/categories';
import { engineStore } from '../audio/deckController';
import SelectField from './SelectField';
import Knob from './Knob';

const FULL_KNOB_SIZE = 48;
const MAPPING_KNOB_SIZE = Math.round(FULL_KNOB_SIZE * 0.7);
const EMPTY_MACRO_KNOBS: Record<string, number> = {};

interface Props {
  deckId: string;
  effects: EffectUnit[];
  macros: Macro[];
  categoryConfig: CategoryConfig;
  lastTouchedTarget?: string | null;
  onChange: (macros: Macro[], effects?: EffectUnit[]) => void;
  // live audition: drives the deck's knob so the mapping is heard as it is set
  onMoveKnob: (slug: string, value: number) => void;
}

interface PendingDelete {
  slug: string;
  index: number;
}

function uniqueSlug(macros: Macro[]): string {
  const used = new Set(macros.map((m) => m.slug));
  let n = 1;
  while (used.has(`macro${n}`)) n++;
  return `macro${n}`;
}

function newMapping(target: FxTarget): MacroMapping {
  return { target: target.value, segment: [0, 1], range: target.range, curve: target.curve };
}

interface MacroPanelProps {
  macro: Macro;
  isFirst: boolean;
  effects: EffectUnit[];
  targets: FxTarget[];
  targetOwners: Map<string, { slug: string; index: number }[]>;
  canAddMapping: boolean;
  onRename: (oldSlug: string, raw: string) => string;
  onAddMapping: () => void;
  onPatchMapping: (index: number, patch: Partial<MacroMapping>) => void;
  onToggleDisabled: (index: number, disabled: boolean) => void;
  onTargetChange: (index: number, v: string | null) => void;
  onRemoveMapping: (index: number) => void;
}

function RangeKnob({
  ariaLabel,
  value,
  effects,
  target,
  onChange,
}: {
  ariaLabel: string;
  value: number;
  effects: EffectUnit[];
  target: string;
  onChange: (v: number) => void;
}) {
  const spec = targetSpec(effects, target);
  const scale = spec?.scale ?? 1;
  const min = spec?.min ?? -100;
  const max = spec?.max ?? 100;
  const isCutoff = spec?.key === 'cutoff';
  return (
    <Knob
      label={ariaLabel}
      mode="value"
      format={isCutoff ? formatCutoff : undefined}
      value={value * scale}
      min={min * scale}
      max={max * scale}
      step={(spec?.step ?? 0.01) * scale}
      defaultValue={value * scale}
      log={spec?.log ?? false}
      decimals={spec?.decimals ?? 2}
      unit={isCutoff ? cutoffUnit(value) : spec?.unit}
      size={MAPPING_KNOB_SIZE}
      onChange={(v) => onChange(v / scale)}
    />
  );
}

// One macro's settings + mapping table. Keyed by the committed slug so
// switching macros resets local state; the slug input edits local text and
// commits on blur/Enter (no key churn while typing).
function MacroPanel({
  macro,
  isFirst,
  effects,
  targets,
  targetOwners,
  canAddMapping,
  onRename,
  onAddMapping,
  onPatchMapping,
  onToggleDisabled,
  onTargetChange,
  onRemoveMapping,
}: MacroPanelProps) {
  const [slugDraft, setSlugDraft] = useState(macro.slug);
  const skipCommit = useRef(false);

  function commitSlug() {
    const committed = onRename(macro.slug, slugDraft);
    setSlugDraft(committed);
  }

  function cancelSlug() {
    skipCommit.current = true;
    setSlugDraft(macro.slug);
  }

  function targetDataFor(rowIndex: number): { value: string; label: string; disabled?: boolean }[] {
    return targets.map((t) => {
      const owners = targetOwners.get(t.value) ?? [];
      const takenByOther = owners.some(
        (o) => !(o.slug === macro.slug && o.index === rowIndex)
      );
      return { value: t.value, label: t.label, disabled: takenByOther || undefined };
    });
  }

  return (
    <div className={`MacroEditor-panel${isFirst ? ' MacroEditor-panel--first' : ''}`}>
      <div className="MacroEditor-settings">
        <TextInput
          size="xs"
          aria-label="macro slug"
          value={slugDraft}
          onChange={(e) => setSlugDraft(e.target.value)}
          onBlur={() => {
            if (skipCommit.current) {
              skipCommit.current = false;
              setSlugDraft(macro.slug);
              return;
            }
            commitSlug();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancelSlug();
              e.currentTarget.blur();
            }
          }}
        />
      </div>

      <div className="MacroEditor-table">
        <div className="DataTable-head MacroEditor-head">
          <span />
          <span className="DataTable-th DataTable-th--right">curve</span>
          <span className="DataTable-th DataTable-th--right">start pos</span>
          <span className="DataTable-th DataTable-th--right">end pos</span>
          <span className="DataTable-th">target</span>
          <span className="DataTable-th DataTable-th--right">min</span>
          <span className="DataTable-th DataTable-th--right">max</span>
          <span />
        </div>

        {macro.mappings.map((mm, j) => {
          const seg = mm.segment ?? [0, 1];
          return (
            <div
              className={`DataTable-row MacroEditor-row-item${mm.disabled ? ' MacroEditor-row-item--disabled' : ''}`}
              key={j}
            >
              <Checkbox
                size="xs"
                aria-label="enabled"
                checked={!mm.disabled}
                onChange={(e) => onToggleDisabled(j, !e.currentTarget.checked)}
              />
              <NumberInput
                size="xs"
                aria-label="curve"
                value={mm.curve}
                min={-10}
                max={10}
                step={1}
                hideControls
                onChange={(v) => typeof v === 'number' && onPatchMapping(j, { curve: v })}
              />
              <NumberInput
                size="xs"
                aria-label="start pos"
                value={seg[0]}
                min={0}
                max={1}
                step={0.01}
                decimalScale={2}
                hideControls
                onChange={(v) => typeof v === 'number' && onPatchMapping(j, { segment: [v, seg[1]] })}
              />
              <NumberInput
                size="xs"
                aria-label="end pos"
                value={seg[1]}
                min={0}
                max={1}
                step={0.01}
                decimalScale={2}
                hideControls
                onChange={(v) => typeof v === 'number' && onPatchMapping(j, { segment: [seg[0], v] })}
              />
              <SelectField
                size="xs"
                searchable
                data={targetDataFor(j)}
                value={mm.target}
                onChange={(v) => onTargetChange(j, v)}
                mode="cell"
                align="left"
              />
              <RangeKnob
                ariaLabel="value min"
                value={mm.range[0]}
                effects={effects}
                target={mm.target}
                onChange={(v) => onPatchMapping(j, { range: [v, mm.range[1]] })}
              />
              <RangeKnob
                ariaLabel="value max"
                value={mm.range[1]}
                effects={effects}
                target={mm.target}
                onChange={(v) => onPatchMapping(j, { range: [mm.range[0], v] })}
              />
              <ActionIcon
                size="sm"
                variant="transparent"
                aria-label="remove mapping"
                onClick={() => onRemoveMapping(j)}
              >
                <Trash2 size={14} />
              </ActionIcon>
            </div>
          );
        })}
      </div>

      <Group gap="xs" mt="xs">
        <Button
          size="xs"
          variant="subtle"
          leftSection={<Plus size={14} />}
          onClick={onAddMapping}
          disabled={!canAddMapping}
        >
          Add mapping
        </Button>
      </Group>
    </div>
  );
}

export default function MacroEditor({
  deckId,
  effects,
  macros,
  categoryConfig,
  lastTouchedTarget,
  onChange,
  onMoveKnob,
}: Props) {
  const macroKnobs = useStore(engineStore, (s) => s.macroKnobs[deckId] ?? EMPTY_MACRO_KNOBS);
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingDelete | null>(null);

  const targets = fxTargets(effects);
  const defaultTarget = chooseDefaultTarget(effects, macros, lastTouchedTarget);

  const targetOwners = new Map<string, { slug: string; index: number }[]>();
  for (const macro of macros) {
    macro.mappings.forEach((mapping, index) => {
      const list = targetOwners.get(mapping.target) ?? [];
      list.push({ slug: macro.slug, index });
      targetOwners.set(mapping.target, list);
    });
  }

  function addMacro() {
    if (!defaultTarget) return;
    const slug = uniqueSlug(macros);
    onChange([...macros, { slug, default: 0.5, mappings: [newMapping(defaultTarget)] }]);
    setOpen(slug);
  }

  function patchMacro(slug: string, patch: Partial<Macro>) {
    onChange(macros.map((m) => (m.slug === slug ? { ...m, ...patch } : m)));
  }

  // Returns the committed slug: the trimmed new value when valid and unique,
  // otherwise the current slug (invalid input reverts in the panel).
  function renameMacro(oldSlug: string, raw: string): string {
    const next = raw.trim();
    const valid = next.length > 0 && !macros.some((m) => m.slug !== oldSlug && m.slug === next);
    if (!valid) return oldSlug;
    if (next !== oldSlug) {
      onChange(macros.map((m) => (m.slug === oldSlug ? { ...m, slug: next } : m)));
      if (open === oldSlug) setOpen(next);
    }
    return next;
  }

  function knobChange(macro: Macro, v: number) {
    // live audition only; the default is persisted on gesture end
    onMoveKnob(macro.slug, v);
  }

  function knobCommit(macro: Macro, v: number) {
    patchMacro(macro.slug, { default: v });
  }

  function addMapping(slug: string) {
    if (!defaultTarget) return;
    const macro = macros.find((m) => m.slug === slug);
    if (!macro) return;
    patchMacro(slug, { mappings: [...macro.mappings, newMapping(defaultTarget)] });
  }

  function patchMapping(slug: string, index: number, patch: Partial<MacroMapping>) {
    const macro = macros.find((m) => m.slug === slug);
    if (!macro) return;
    patchMacro(slug, {
      mappings: macro.mappings.map((mm, j) => (j === index ? { ...mm, ...patch } : mm)),
    });
  }

  function toggleMappingDisabled(slug: string, index: number, disabled: boolean) {
    const macro = macros.find((m) => m.slug === slug);
    const mapping = macro?.mappings[index];
    if (!macro || !mapping) return;
    let nextEffects: EffectUnit[] | undefined;
    if (disabled) {
      // Stamp the currently applied macro value as the static param value so
      // disabling does not jump the sound; the knob becomes static/editable.
      const spec = targetSpec(effects, mapping.target);
      const appliedPosition = macroKnobs[macro.slug] ?? macro.default ?? 0.5;
      const applied = clampToSpec(
        spec,
        mappingValue(appliedPosition, mapping.segment, mapping.range, mapping.curve)
      );
      const patched = setEffectParamByTarget(effects, mapping.target, applied);
      if (patched !== effects) nextEffects = patched;
    }
    const nextMacros = macros.map((m) =>
      m.slug !== slug
        ? m
        : {
            ...m,
            mappings: m.mappings.map((mm, j) => {
              if (j !== index) return mm;
              if (disabled) return { ...mm, disabled: true };
              const { disabled: _removed, ...rest } = mm;
              return rest;
            }),
          }
    );
    onChange(nextMacros, nextEffects);
  }

  function changeTarget(slug: string, index: number, v: string | null) {
    if (!v) return;
    const macro = macros.find((m) => m.slug === slug);
    const mapping = macro?.mappings[index];
    if (!macro || !mapping) return;
    // One mapping per target: taken params are not selectable for another row.
    const taken = (targetOwners.get(v) ?? []).some((o) => !(o.slug === slug && o.index === index));
    if (taken) return;
    const t = targets.find((x) => x.value === v);
    if (!t) {
      patchMapping(slug, index, { target: v });
      return;
    }
    patchMapping(slug, index, changeMappingTarget(mapping, t));
  }

  function confirmDelete() {
    if (!confirm) return;
    const { slug, index } = confirm;
    setConfirm(null);
    const macro = macros.find((m) => m.slug === slug);
    if (!macro) return;
    if (macro.mappings.length === 1) {
      onChange(macros.filter((m) => m.slug !== slug));
      if (open === slug) setOpen(null);
    } else {
      patchMacro(slug, { mappings: macro.mappings.filter((_, j) => j !== index) });
    }
  }

  const openMacro = macros.find((m) => m.slug === open) ?? null;
  const openCategories = openMacro
    ? openMacro.mappings.filter((mm) => !mm.disabled).map((mm) => targetCategory(mm.target))
    : [];
  const openColor = blendCategoryColors(categoryConfig, openCategories);
  const openContrast = contrastColor(openColor);
  const confirmingLast = confirm
    ? (macros.find((m) => m.slug === confirm.slug)?.mappings.length ?? 0) === 1
    : false;

  return (
    <div
      className="MacroEditor"
      style={{ '--macro-color': openColor, '--macro-contrast': openContrast } as CSSProperties}
    >
      <div className="MacroEditor-row">
        {macros.map((m) => (
          <div
            key={m.slug}
            className={`MacroEditor-knob${open === m.slug ? ' MacroEditor-knob--open' : ''}`}
          >
            <Knob
              label={m.slug}
              value={macroKnobs[m.slug] ?? m.default}
              defaultValue={0.5}
              format={(v) => String(Math.round(v * 100))}
              unit="%"
              onChange={(v) => knobChange(m, v)}
              onChangeEnd={(v) => knobCommit(m, v)}
            />
            <button
              type="button"
              className={`MacroEditor-disclosure${open === m.slug ? ' MacroEditor-disclosure--open' : ''}`}
              aria-label={`${m.slug} settings`}
              aria-expanded={open === m.slug}
              onClick={() => setOpen(open === m.slug ? null : m.slug)}
            >
              <Play size={12} fill="currentColor" strokeWidth={0} />
            </button>
          </div>
        ))}
        <Button
          size="xs"
          variant="subtle"
          leftSection={<Plus size={14} />}
          onClick={addMacro}
          disabled={!defaultTarget}
        >
          Add macro
        </Button>
      </div>

      {openMacro && (
        <MacroPanel
          key={openMacro.slug}
          macro={openMacro}
          isFirst={openMacro === macros[0]}
          effects={effects}
          targets={targets}
          targetOwners={targetOwners}
          canAddMapping={!!defaultTarget}
          onRename={renameMacro}
          onAddMapping={() => addMapping(openMacro.slug)}
          onPatchMapping={(index, patch) => patchMapping(openMacro.slug, index, patch)}
          onToggleDisabled={(index, disabled) => toggleMappingDisabled(openMacro.slug, index, disabled)}
          onTargetChange={(index, v) => changeTarget(openMacro.slug, index, v)}
          onRemoveMapping={(index) => setConfirm({ slug: openMacro.slug, index })}
        />
      )}

      <Modal
        opened={confirm !== null}
        onClose={() => setConfirm(null)}
        title="Delete mapping?"
        centered
        size="sm"
      >
        <p className="Drycell-sub">
          {confirmingLast
            ? 'This is the last mapping — the macro is deleted with it.'
            : 'This removes the mapping.'}
        </p>
        <div className="Modal-actions">
          <Button size="xs" variant="filled" onClick={confirmDelete}>
            Delete
          </Button>
          <Button size="xs" variant="subtle" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
        </div>
      </Modal>
    </div>
  );
}
