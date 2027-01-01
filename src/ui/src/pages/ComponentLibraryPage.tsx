import { useState } from 'react';
import { ActionIcon, Autocomplete, Button, Checkbox, NumberInput, TextInput } from '@mantine/core';
import { Play, Plus, Save, Settings, Trash2, X } from 'lucide-react';
import { cutoffUnit, formatCutoff } from '../../../shared/effects';
import { usePageTitle } from '../data/usePageTitle';
import Knob, { EnumKnob } from '../components/Knob';
import MappedParamKnob from '../components/MappedParamKnob';
import CompactKnob from '../components/CompactKnob';
import PillToggle from '../components/PillToggle';
import PillRadio, { type PillRadioOption } from '../components/PillRadio';
import SelectField from '../components/SelectField';
import IconButton from '../components/IconButton';
import RatingStars from '../components/RatingStars';
import Tag from '../components/Tag';
import TagPills from '../components/TagPills';
import TagField from '../components/TagField';
import VocabPill from '../components/VocabPill';

const TAG_SUGGESTIONS = ['deep', 'dub', 'hard', 'minimal', 'acid', 'ambient'];
const FILTER_OPTIONS: PillRadioOption<string>[] = [
  { value: 'lo', label: 'lo' },
  { value: 'band', label: 'band' },
  { value: 'hi', label: 'hi' },
  { value: 'off', label: 'off' },
];
const SELECT_OPTIONS = ['drums', 'bass', 'lead', 'chords'];

function Note({ children }: { children: string }) {
  return <span className="ComponentLibrary-note">{children}</span>;
}

function Item({ children, note }: { children: React.ReactNode; note?: string }) {
  return (
    <div className="ComponentLibrary-item">
      {children}
      {note ? <Note>{note}</Note> : null}
    </div>
  );
}

function KnobDemos() {
  const [level, setLevel] = useState(0.5);
  const [tempo, setTempo] = useState(120);
  const [cutoff, setCutoff] = useState(1200);
  return (
    <div className="ComponentLibrary-row">
      <Item note="label mode">
        <Knob
          label="level"
          value={level}
          onChange={setLevel}
          format={(v) => String(Math.round(v * 100))}
          unit="%"
        />
      </Item>
      <Item note="value mode">
        <Knob
          label="tempo"
          value={tempo}
          min={50}
          max={200}
          step={0.5}
          mode="value"
          format={(v) => v.toFixed(1)}
          unit="bpm"
          onChange={setTempo}
        />
      </Item>
      <Item note="small">
        <Knob label="small" value={level} onChange={setLevel} size={43} />
      </Item>
      <Item note="log / cutoff">
        <Knob
          label="cutoff"
          value={cutoff}
          min={20}
          max={20000}
          step={1}
          log
          format={formatCutoff}
          unit={cutoffUnit(cutoff)}
          onChange={setCutoff}
        />
      </Item>
      <Item note="disabled">
        <Knob label="disabled" value={0.4} onChange={() => {}} disabled />
      </Item>
      <Item note="read only">
        <Knob label="read only" value={0.6} onChange={() => {}} editable={false} />
      </Item>
    </div>
  );
}

function EnumKnobDemos() {
  const options = [
    { value: 0.25, label: '1/16' },
    { value: 0.5, label: '1/8' },
    { value: 0.75, label: '3/16' },
    { value: 1, label: '1/4' },
  ];
  const [value, setValue] = useState(0.75);
  return (
    <div className="ComponentLibrary-row">
      <Item note="editable">
        <EnumKnob value={value} onChange={setValue} options={options} defaultValue={0.75} />
      </Item>
      <Item note="small">
        <EnumKnob value={value} onChange={setValue} options={options} defaultValue={0.75} size={43} />
      </Item>
      <Item note="disabled">
        <EnumKnob value={0.5} onChange={() => {}} options={options} defaultValue={0.75} disabled />
      </Item>
    </div>
  );
}

function MappedKnobDemos() {
  const [a, setA] = useState(1200);
  const [b, setB] = useState(1200);
  return (
    <div className="ComponentLibrary-row">
      <Item note="label mode">
        <MappedParamKnob
          label="mapped cutoff"
          value={a}
          defaultValue={200}
          min={20}
          max={20000}
          step={1}
          size={48}
          log
          format={formatCutoff}
          unit={cutoffUnit(a)}
          arc={[0.333, 0.926]}
          onChange={setA}
        />
      </Item>
      <Item note="value mode">
        <MappedParamKnob
          label="mapped cutoff"
          value={b}
          defaultValue={200}
          min={20}
          max={20000}
          step={1}
          size={48}
          log
          format={formatCutoff}
          unit={cutoffUnit(b)}
          arc={[0.333, 0.926]}
          mode="value"
          onChange={setB}
        />
      </Item>
    </div>
  );
}

function CompactKnobDemos() {
  const [pct, setPct] = useState(50);
  const [cutoff, setCutoff] = useState(1200);
  return (
    <div className="ComponentLibrary-row">
      <Item note="percent">
        <CompactKnob
          label="compact percent"
          value={pct}
          defaultValue={0}
          min={0}
          max={100}
          step={1}
          unit="%"
          decimals={0}
          onChange={setPct}
        />
      </Item>
      <Item note="cutoff">
        <CompactKnob
          label="compact cutoff"
          value={cutoff}
          defaultValue={200}
          min={20}
          max={20000}
          step={1}
          log
          format={formatCutoff}
          unit={cutoffUnit(cutoff)}
          onChange={setCutoff}
        />
      </Item>
    </div>
  );
}

function PillToggles() {
  const [level, setLevel] = useState(true);
  const [delay, setDelay] = useState(false);
  return (
    <div className="ComponentLibrary-row">
      <PillToggle label="level" on={level} onChange={setLevel} />
      <PillToggle label="delay" on={delay} onChange={setDelay} />
      <PillToggle label="disabled off" on={false} onChange={() => {}} disabled />
      <PillToggle label="disabled on" on onChange={() => {}} disabled />
    </div>
  );
}

function PillRadioDemo({
  labelSide = 'right',
  size = 'md',
  disabled = false,
}: {
  labelSide?: 'left' | 'right';
  size?: 'md' | 'sm';
  disabled?: boolean;
}) {
  const [value, setValue] = useState('lo');
  return (
    <PillRadio
      options={FILTER_OPTIONS}
      value={value}
      onChange={setValue}
      label="filter"
      labelSide={labelSide}
      size={size}
      disabled={disabled}
    />
  );
}

function SelectDemos() {
  const [left, setLeft] = useState<string | null>('drums');
  const [right, setRight] = useState<string | null>('drums');
  const [cellLeft, setCellLeft] = useState<string | null>('drums');
  const [cellRight, setCellRight] = useState<string | null>('drums');
  const data = SELECT_OPTIONS.map((o) => ({ value: o, label: o }));
  return (
    <div className="ComponentLibrary-row">
      <Item note="field left">
        <SelectField size="xs" data={data} value={left} onChange={setLeft} w={180} mode="field" align="left" />
      </Item>
      <Item note="field right">
        <SelectField size="xs" data={data} value={right} onChange={setRight} w={180} mode="field" align="right" />
      </Item>
      <Item note="cell left">
        <SelectField size="xs" data={data} value={cellLeft} onChange={setCellLeft} w={120} mode="cell" align="left" />
      </Item>
      <Item note="cell right">
        <SelectField size="xs" data={data} value={cellRight} onChange={setCellRight} w={120} mode="cell" align="right" />
      </Item>
      <Item note="disabled">
        <SelectField size="xs" data={data} value="drums" onChange={() => {}} w={180} mode="field" align="left" disabled />
      </Item>
    </div>
  );
}

function TextInputDemos() {
  const [text, setText] = useState('acoustic');
  return (
    <div className="ComponentLibrary-row">
      <Item note="editable">
        <TextInput size="xs" aria-label="text" value={text} onChange={(e) => setText(e.target.value)} w={180} />
      </Item>
      <Item note="disabled">
        <TextInput size="xs" aria-label="disabled text" value="disabled" disabled w={180} />
      </Item>
    </div>
  );
}

function NumberInputDemos() {
  const [num, setNum] = useState(16);
  return (
    <div className="ComponentLibrary-row">
      <Item note="editable">
        <NumberInput
          size="xs"
          aria-label="number"
          value={num}
          onChange={(v) => setNum(typeof v === 'number' ? v : 0)}
          hideControls
          decimalScale={2}
          w={110}
        />
      </Item>
      <Item note="disabled">
        <NumberInput size="xs" aria-label="disabled number" value={8} hideControls disabled w={110} />
      </Item>
    </div>
  );
}

function AutocompleteDemos() {
  const [scene, setScene] = useState('verse');
  return (
    <div className="ComponentLibrary-row">
      <Item note="editable">
        <Autocomplete
          size="xs"
          aria-label="scene"
          data={['verse', 'chorus', 'bridge']}
          value={scene}
          onChange={setScene}
          comboboxProps={{ position: 'bottom-start', offset: 0 }}
          w={180}
        />
      </Item>
      <Item note="disabled">
        <Autocomplete
          size="xs"
          aria-label="disabled scene"
          data={['verse', 'chorus', 'bridge']}
          value="verse"
          disabled
          w={180}
        />
      </Item>
    </div>
  );
}

function CheckboxDemos() {
  const [a, setA] = useState(true);
  const [b, setB] = useState(false);
  return (
    <div className="ComponentLibrary-row">
      <Checkbox label="checked" checked={a} onChange={(e) => setA(e.currentTarget.checked)} />
      <Checkbox label="unchecked" checked={b} onChange={(e) => setB(e.currentTarget.checked)} />
      <Checkbox label="disabled checked" checked onChange={() => {}} disabled />
      <Checkbox label="disabled unchecked" checked={false} onChange={() => {}} disabled />
    </div>
  );
}

function ButtonDemos() {
  return (
    <div className="ComponentLibrary-row">
      <Button size="xs" variant="filled" leftSection={<Save size={14} />} onClick={() => {}}>
        Filled
      </Button>
      <Button size="xs" variant="subtle" leftSection={<Plus size={14} />} onClick={() => {}}>
        Subtle
      </Button>
      <Button size="xs" variant="default" onClick={() => {}}>
        Default
      </Button>
      <Button size="xs" variant="subtle" disabled onClick={() => {}}>
        Disabled
      </Button>
    </div>
  );
}

function ActionIconDemos() {
  return (
    <div className="ComponentLibrary-row">
      <Item note="xs">
        <ActionIcon size="xs" variant="transparent" aria-label="settings" onClick={() => {}}>
          <Settings size={12} />
        </ActionIcon>
      </Item>
      <Item note="sm">
        <ActionIcon size="sm" variant="transparent" aria-label="play" onClick={() => {}}>
          <Play size={14} />
        </ActionIcon>
      </Item>
      <Item note="trash">
        <ActionIcon size="sm" variant="transparent" aria-label="remove" onClick={() => {}}>
          <Trash2 size={14} />
        </ActionIcon>
      </Item>
      <Item note="disabled">
        <ActionIcon size="sm" variant="transparent" aria-label="disabled" onClick={() => {}} disabled>
          <X size={14} />
        </ActionIcon>
      </Item>
    </div>
  );
}

function RatingDemos() {
  const [value, setValue] = useState(3);
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="ComponentLibrary-row">
      <Item note="interactive">
        <RatingStars value={value} hover={hover} onHover={setHover} onChange={setValue} />
      </Item>
      <Item note="static">
        <RatingStars value={4} ariaLabel="4 stars" />
      </Item>
      <Item note="zero">
        <RatingStars value={0} ariaLabel="no rating" />
      </Item>
    </div>
  );
}

function TagDemos() {
  const [selected, setSelected] = useState(false);
  const [removable, setRemovable] = useState(['deep', 'dub']);
  return (
    <div className="ComponentLibrary-row">
      <Tag>display</Tag>
      <Tag variant="filter" selected={selected} onClick={() => setSelected((s) => !s)}>
        filter
      </Tag>
      {removable.map((tag) => (
        <Tag key={tag} variant="removable" onRemove={() => setRemovable((ts) => ts.filter((t) => t !== tag))}>
          {tag}
        </Tag>
      ))}
    </div>
  );
}

function TagFieldDemo() {
  const [tags, setTags] = useState(['deep', 'dub']);
  return <TagField value={tags} suggestions={TAG_SUGGESTIONS} onChange={setTags} />;
}

function VocabPillDemo({
  initial,
  tone,
  drag = false,
  colourClass,
}: {
  initial: string;
  tone?: 'category' | 'tag';
  drag?: boolean;
  colourClass?: string;
}) {
  const [value, setValue] = useState(initial);
  const [removed, setRemoved] = useState(false);
  if (removed) return <Note>removed</Note>;
  const pill = (
    <VocabPill
      value={value}
      onChange={setValue}
      onRemove={() => setRemoved(true)}
      inputLabel={tone === 'tag' ? 'style tag' : 'category name'}
      removeLabel={tone === 'tag' ? 'remove tag' : 'remove category'}
      tone={tone}
      drag={
        drag
          ? {
              onDragStart: (e) => e.dataTransfer.setData('text/plain', value),
              onDragEnd: () => {},
            }
          : undefined
      }
    />
  );
  return colourClass ? <div className={`ComponentLibrary-colourbox ${colourClass}`}>{pill}</div> : pill;
}

export default function ComponentLibraryPage() {
  usePageTitle('Components · Drycells');
  return (
    <div className="ComponentLibrary">
      <h1 className="ComponentLibrary-title">Components</h1>

      <section className="ComponentLibrary-section">
        <h2>Knob</h2>
        <KnobDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>EnumKnob</h2>
        <EnumKnobDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>MappedParamKnob</h2>
        <MappedKnobDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>CompactKnob</h2>
        <CompactKnobDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>PillToggle</h2>
        <PillToggles />
      </section>
      <section className="ComponentLibrary-section">
        <h2>PillRadio</h2>
        <div className="ComponentLibrary-row">
          <Item note="md / label right">
            <PillRadioDemo />
          </Item>
          <Item note="md / label left">
            <PillRadioDemo labelSide="left" />
          </Item>
          <Item note="sm / label left">
            <PillRadioDemo size="sm" labelSide="left" />
          </Item>
          <Item note="disabled">
            <PillRadioDemo disabled />
          </Item>
        </div>
      </section>
      <section className="ComponentLibrary-section">
        <h2>SelectField</h2>
        <SelectDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>TextInput</h2>
        <TextInputDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>NumberInput</h2>
        <NumberInputDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>Autocomplete</h2>
        <AutocompleteDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>Checkbox</h2>
        <CheckboxDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>Button</h2>
        <ButtonDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>ActionIcon</h2>
        <ActionIconDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>IconButton</h2>
        <div className="ComponentLibrary-row">
          <IconButton label="remove" onClick={() => {}}>
            <X size={12} />
          </IconButton>
          <IconButton label="trash" onClick={() => {}}>
            <Trash2 size={12} />
          </IconButton>
        </div>
      </section>
      <section className="ComponentLibrary-section">
        <h2>RatingStars</h2>
        <RatingDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>Tag</h2>
        <TagDemos />
      </section>
      <section className="ComponentLibrary-section">
        <h2>TagPills</h2>
        <TagPills tags={['deep', 'dub', 'hard']} />
      </section>
      <section className="ComponentLibrary-section">
        <h2>TagField</h2>
        <TagFieldDemo />
      </section>
      <section className="ComponentLibrary-section">
        <h2>VocabPill</h2>
        <div className="ComponentLibrary-row">
          <Item note="neutral on colour">
            <VocabPillDemo initial="drums" colourClass="ComponentLibrary-colourbox--blue" />
          </Item>
          <Item note="neutral on colour">
            <VocabPillDemo initial="bass" colourClass="ComponentLibrary-colourbox--red" />
          </Item>
          <Item note="draggable">
            <VocabPillDemo initial="lead" drag colourClass="ComponentLibrary-colourbox--yellow" />
          </Item>
          <Item note="tag tone">
            <VocabPillDemo initial="deep" tone="tag" />
          </Item>
          <Item note="tag tone">
            <VocabPillDemo initial="dub" tone="tag" />
          </Item>
        </div>
      </section>
    </div>
  );
}
