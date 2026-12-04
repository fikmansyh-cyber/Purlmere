import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import Icon, { type IconName } from './Icon';
import BrandLockup from './BrandLockup';
import ChartTitle from './ChartTitle';

export function PanelDrawer({
  label,
  side,
  onClose,
  children,
}: {
  label: string;
  side: 'left' | 'right';
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={'ed-drawer ' + side}
      aria-label={label}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect();
        if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom)
          onClose();
      }}
    >
      {children}
    </dialog>
  );
}

interface BarProps {
  name: string;
  onRename: (name: string) => void;
  saving: boolean;
  saveError: boolean;
  fileOpen: boolean;
  propertiesOpen: boolean;
  toggleFile: () => void;
  toggleProperties: () => void;
  onNew: () => void;
  onSetup: () => void;
  onPhoto: () => void;
  onDrafts: () => void;
  onImport: () => void;
  onExport: () => void;
}
export default function WorkspaceBar({
  name,
  onRename,
  saving,
  saveError,
  fileOpen,
  propertiesOpen,
  toggleFile,
  toggleProperties,
  onNew,
  onSetup,
  onPhoto,
  onDrafts,
  onImport,
  onExport,
}: BarProps) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(event.target as Node))
        menu.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  const items: [IconName, string, () => void][] = [
    ['plus', 'New blank chart', onNew],
    ['grid', 'New chart with settings', onSetup],
    ['photo', 'Chart a photo', onPhoto],
    ['folder', 'Open saved designs', onDrafts],
    ['upload', 'Import project', onImport],
  ];
  const saved = saveError ? 'Backup needed' : saving ? 'Saving…' : 'Saved locally';
  return (
    <header className="ed-bar">
      <a className="ed-brand" href="/" aria-label="Purlmere home">
        <BrandLockup compact />
      </a>
      <details
        ref={menu}
        className="ed-file-menu"
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node))
            e.currentTarget.open = false;
        }}
      >
        <summary title="File menu" aria-label="File menu">
          <Icon name="chevron" size={14} />
        </summary>
        <div>
          {items.map(([icon, label, run]) => (
            <button
              key={label}
              onClick={() => {
                if (menu.current) {
                  menu.current.open = false;
                  menu.current.querySelector('summary')?.focus();
                }
                run();
              }}
            >
              <Icon name={icon} size={16} />
              {label}
            </button>
          ))}
        </div>
      </details>
      <div className="ed-bar-divider" />
      <button
        className="ed-square ed-nav-toggle"
        onClick={toggleFile}
        aria-label="Pattern navigator"
        aria-expanded={fileOpen}
        title="Pattern navigator"
      >
        <Icon name="leftRail" size={17} />
      </button>
      <div className="ed-document">
        <button className="ed-drafts" onClick={onDrafts}>
          Drafts
        </button>
        <span className="ed-slash" aria-hidden="true">
          /
        </span>
        <ChartTitle name={name} onRename={onRename} />
      </div>
      <span
        className={'ed-save' + (saveError ? ' failed' : '')}
        role="status"
        title={saved}
        aria-label={saved}
      >
        <i aria-hidden="true" />
        <span>{saved}</span>
      </span>
      <div className="ed-bar-actions">
        <button className="ed-new" onClick={onNew} aria-label="New chart" title="New blank chart">
          <Icon name="plus" size={15} />
          <span>New chart</span>
        </button>
        <button className="ed-export" onClick={onExport} aria-label="Export" title="Export design">
          <Icon name="download" size={15} />
          <span>Export</span>
        </button>
        <button
          className="ed-square"
          onClick={toggleProperties}
          aria-label="Properties"
          aria-expanded={propertiesOpen}
          title="Properties"
        >
          <Icon name="rightRail" size={17} />
        </button>
      </div>
    </header>
  );
}
