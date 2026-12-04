import { useRef, useState } from 'react';
import Icon from './Icon';

export default function ChartTitle({
  name,
  onRename,
}: {
  name: string;
  onRename: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const cancel = useRef(false);

  return draft === null ? (
    <h1 className="chart-title" aria-label={name}>
      <button
        ref={button}
        title="Rename chart"
        aria-label={'Rename chart, ' + name}
        onClick={() => {
          cancel.current = false;
          setDraft(name);
        }}
      >
        <span>{name}</span>
        <Icon name="edit" size={15} />
      </button>
    </h1>
  ) : (
    <input
      className="chart-title-input"
      aria-label="Chart name"
      value={draft}
      maxLength={100}
      ref={(el) => {
        if (el && el !== document.activeElement) {
          el.focus();
          el.select();
        }
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const value = draft.trim();
        if (!cancel.current && value && value !== name) onRename(value);
        setDraft(null);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        cancel.current = e.key === 'Escape';
        e.currentTarget.blur();
        requestAnimationFrame(() => button.current?.focus({ preventScroll: true }));
      }}
    />
  );
}
