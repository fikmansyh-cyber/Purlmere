import './brand-lockup.css';

/** The stitch initial is part of the lettering. It stands alone in the compact editor. */
export default function BrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <svg className="purlmere-signature" viewBox="0 0 158 40" width="158" height="40" aria-hidden="true" focusable="false">
        <use href="/purlmere-signature.svg#signature" />
      </svg>
      {compact && (
        <svg className="purlmere-initial" viewBox="0 0 40 40" width="30" height="30" aria-hidden="true" focusable="false">
          <use href="/purlmere-signature.svg#stitch-initial" />
        </svg>
      )}
    </>
  );
}
