import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { compressFinishedPhoto, garmentSignature, maxCaption } from '../lib/finished-photo';
import type { Project } from '../lib/model';
import { Dialog } from './StudioDialogs';
import Icon from './Icon';
import './finished-photo.css';

type Props = { project: Project; onChange?: (p: Project) => void };

export function FinishedPhoto({ project, onChange }: Props) {
  const photo = project.finishedPhoto;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<'view' | 'edit' | null>(null);
  const [caption, setCaption] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const latest = useRef({ project, onChange });
  latest.current = { project, onChange };
  const signature = useMemo(() => (photo ? garmentSignature(project) : ''), [photo, project]);
  const changed = !!photo && photo.signature !== signature;
  useEffect(() => {
    setError('');
    setBusy(false);
    setModal(null);
    return () => {
      generation.current++;
    };
  }, [project.id]);
  async function attach(file?: File) {
    if (!file || !onChange) return;
    const run = ++generation.current;
    const attachedTo = garmentSignature(project);
    setBusy(true);
    setError('');
    try {
      const dataUrl = await compressFinishedPhoto(file);
      if (run !== generation.current || latest.current.project.id !== project.id) return;
      const current = latest.current;
      current.onChange?.({
        ...current.project,
        finishedPhoto: {
          dataUrl,
          signature: attachedTo,
          caption:
            (modal === 'edit' ? caption.trim() : '') ||
            current.project.finishedPhoto?.caption ||
            'My finished sweater',
        },
      });
      setModal(null);
    } catch (problem) {
      if (run === generation.current)
        setError(
          problem instanceof Error ? problem.message : 'This photograph could not be opened.',
        );
    } finally {
      if (run === generation.current) setBusy(false);
    }
  }
  const selectFile = () => {
    setError('');
    input.current?.click();
  };
  const openEditor = () => {
    setError('');
    setCaption(photo?.caption || '');
    setModal('edit');
  };
  return (
    <div
      className={'finished-photo' + (photo ? ' has-photo' : '')}
      aria-label="Finished sweater photograph"
    >
      {onChange && (
        <input
          hidden
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Choose finished sweater photo"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void attach(file);
          }}
        />
      )}
      {photo ? (
        <>
          <button
            type="button"
            className="finished-image"
            onClick={() => setModal('view')}
            aria-label="Enlarge finished sweater photo"
          >
            <img src={photo.dataUrl} alt={photo.caption} />
          </button>
          <div className="finished-notes">
            <div>
              <strong>{photo.caption}</strong>
              {changed && (
                <span className="finished-revision">Design changed since attachment.</span>
              )}
            </div>
            {onChange && (
              <button type="button" className="finished-edit" onClick={openEditor}>
                Edit photo
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="finished-empty">
          <Icon name="photo" size={28} />
          {onChange ? (
            <>
              <button type="button" className="secondary-btn" disabled={busy} onClick={selectFile}>
                {busy ? 'Preparing photo…' : 'Add sweater photo'}
              </button>
              <span>Choose a photograph of your finished piece.</span>
            </>
          ) : (
            <span>No sweater photograph attached.</span>
          )}
        </div>
      )}
      {error && modal !== 'edit' && (
        <p role="alert" className="finished-error">
          {error}
        </p>
      )}
      {modal &&
        photo &&
        createPortal(
          <Dialog
            title={modal === 'view' ? 'Finished sweater photograph' : 'Edit sweater photo'}
            onClose={() => setModal(null)}
          >
            {modal === 'view' ? (
              <figure className="finished-full">
                <img src={photo.dataUrl} alt={photo.caption} />
                <figcaption>
                  {photo.caption}
                  {changed && <small>Design changed since attachment.</small>}
                </figcaption>
              </figure>
            ) : (
              <form
                className="finished-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!caption.trim() || !onChange) return;
                  if (caption.trim() !== photo.caption)
                    onChange({ ...project, finishedPhoto: { ...photo, caption: caption.trim() } });
                  setModal(null);
                }}
              >
                <img src={photo.dataUrl} alt={photo.caption} />
                <label className="field">
                  Photo caption
                  <input
                    required
                    maxLength={maxCaption}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                  />
                </label>
                <p>
                  The photograph is stored with this design and included in its editable project
                  file.
                </p>
                {error && (
                  <p role="alert" className="finished-error">
                    {error}
                  </p>
                )}
                <div className="dialog-actions wrap">
                  <button type="submit" className="primary-btn" disabled={busy || !caption.trim()}>
                    Save caption
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    disabled={busy}
                    onClick={selectFile}
                  >
                    {busy ? 'Preparing…' : 'Replace photo'}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() => {
                      if (!onChange) return;
                      const { finishedPhoto: _photo, ...rest } = project;
                      onChange(rest);
                      setModal(null);
                    }}
                  >
                    Remove photo
                  </button>
                </div>
              </form>
            )}
          </Dialog>,
          document.body,
        )}
    </div>
  );
}
