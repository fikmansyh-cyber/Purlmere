import { useEffect, useRef, type MouseEvent } from 'react';
import Icon from './Icon';
import BrandLockup from './BrandLockup';

interface HeaderProps {
  inStudio?: boolean;
  onBook?: () => void;
  onYarns?: () => void;
  onNew?: () => void;
  onNewOptions?: () => void;
  onPhoto?: () => void;
  onGuide?: () => void;
}

export default function SiteHeader({
  inStudio,
  onBook,
  onYarns,
  onNew,
  onNewOptions,
  onPhoto,
  onGuide,
}: HeaderProps) {
  const options = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (options.current?.open && !options.current.contains(event.target as Node))
        options.current.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !options.current?.open) return;
      options.current.open = false;
      options.current.querySelector('summary')?.focus();
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  function follow(event: MouseEvent<HTMLAnchorElement>, action?: () => void) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.button !== 0)
      return;
    if (options.current) options.current.open = false;
    if (action) {
      event.preventDefault();
      action();
    }
  }

  return (
    <header className={'pm-mast atelier-mast' + (inStudio ? ' in-studio' : '')}>
      <div className="pm-mast-inner">
        <a href="/" className="pm-brand" aria-label="Purlmere home">
          <BrandLockup />
        </a>
        <nav aria-label="Main navigation">
          <a href="/swatch/" className="mast-studio" aria-current={inStudio ? 'page' : undefined}>
            Studio
          </a>
          <a
            href="/swatch/?panel=library"
            aria-label="Pattern book"
            onClick={(e) => follow(e, onBook)}
          >
            Pattern book
          </a>
          <a href="/swatch/?panel=yarn" className="mast-yarns" onClick={(e) => follow(e, onYarns)}>
            Yarns
          </a>
        </nav>
        <div className="pm-mast-actions">
          {onGuide && (
            <button
              type="button"
              className="pm-guide"
              onClick={onGuide}
              title="Studio guide"
              aria-label="Studio guide"
            >
              <Icon name="book" size={17} />
            </button>
          )}
          <div className="new-chart-actions">
            <a
              className="pm-new"
              href="/swatch/?new=blank"
              aria-label="New chart"
              onClick={(e) => follow(e, onNew)}
            >
              <Icon name="plus" size={15} />
              <span>New chart</span>
            </a>
            <details
              ref={options}
              className="new-chart-options"
              onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node))
                  e.currentTarget.open = false;
              }}
            >
              <summary aria-label="More ways to start a chart" title="More ways to start a chart">
                <Icon name="chevron" size={14} />
              </summary>
              <div className="creation-menu">
                <a href="/swatch/?panel=new" onClick={(e) => follow(e, onNewOptions)}>
                  <Icon name="grid" size={17} />
                  Chart setup
                </a>
                <a href="/swatch/?panel=library" onClick={(e) => follow(e, onBook)}>
                  <Icon name="book" size={17} />
                  Start from a pattern
                </a>
                <a href="/swatch/?panel=photo" onClick={(e) => follow(e, onPhoto)}>
                  <Icon name="photo" size={17} />
                  Chart a photo
                </a>
              </div>
            </details>
          </div>
        </div>
      </div>
    </header>
  );
}
