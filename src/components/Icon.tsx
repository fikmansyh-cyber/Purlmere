import type { CSSProperties } from 'react';
const paths = {
  leftRail: 'M3 4h18v16H3z M9 4v16',
  rightRail: 'M3 4h18v16H3z M15 4v16',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  rows: 'M4 5h16 M4 12h16 M4 19h16 M3 9l4 3-4 3',
  split: 'M3 4h18v16H3z M3 12h18',
  photo: 'M3 4h18v16H3z M3 16l6-6 5 5 3-3 4 4 M15 8h.02',
  external: 'M14 4h6v6 M20 4l-9 9 M10 6H5v13h13v-6',
  arrow: 'M4 12h15 M13 6l6 6-6 6',
  studio: 'M3 4h18v16H3z M9 4v16 M9 12h12',
  folder: 'M3 7V5h6l2 2h10v12H3z',
  palette: 'M3 5h12v14H3z M7 5v14 M11 5v14 M15 9h5v10h-5',
  help: 'M9.5 9a2.6 2.6 0 0 1 5 .9c0 1.9-2.5 2.1-2.5 4 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  plus: 'M12 5v14 M5 12h14',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 16v4h16v-4',
  upload: 'M12 16V3 M7 8l5-5 5 5 M4 16v4h16v-4',
  sliders: 'M3 7h5m4 0h9M3 17h10m4 0h4 M8 4v6 M16 14v6',
  chevron: 'M7 10l5 5 5-5',
  close: 'M6 6l12 12 M18 6L6 18',
  check: 'M4 12l5 5L20 6',
  save: 'M4 4h13l3 3v13H4z M8 4v6h8V4 M8 20v-6h8v6',
  lock: 'M6 10h12v10H6z M8.5 10V7a3.5 3.5 0 1 1 7 0v3',
  grid: 'M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18',
  gauge: 'M3 16l13-13 5 5L8 21z M13 6l3 3 M10 9l2 2 M7 12l3 3',
  yarn: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M5 7c6 1 10 6 12 12 M8 4c6 2 9 6 12 11 M3 12c5 0 9 4 11 9 M9 14l-4 4 M12 17l-3 3 M14 5l2-2',
  edit: 'M4 20l4-1 11-11-3-3L5 16z M14 7l3 3',
  panel: 'M3 4h18v16H3z M9 4v16 M16 9l-3 3 3 3',
  search: 'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  duplicate: 'M8 8h12v13H8z M16 8V3H3v13h5',
  more: 'M4 12h.1 M12 12h.1 M20 12h.1',
  swatch: 'M3 4h18v16H3z M7 9l2 2 2-2 M13 9l2 2 2-2 M7 13l2 2 2-2 M13 13l2 2 2-2',
  print: 'M6 8V3h12v5 M6 17H3V9h18v8h-3 M7 14h10v7H7z',
  file: 'M5 3h9l5 5v13H5z M14 3v6h5',
  shirt: 'M8 3l-6 4 3 5 3-2v11h8V10l3 2 3-5-6-4q-4 5-8 0',
  book: 'M3 4q5-1 9 2 4-3 9-2v15q-5-1-9 2-4-3-9-2z M12 6v15',
  trash: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
};
export type IconName = keyof typeof paths;
export default function Icon({
  name,
  size = 18,
  style,
}: {
  name: IconName;
  size?: number;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={style}
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function StitchMark() {
  return (
    <svg
      aria-hidden="true"
      width="37"
      height="37"
      viewBox="0 0 42 42"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M20 35C13 32 5 26 5 19c0-3 2-4 4-2 6 4 10 11 11 18Zm2 0c7-3 15-9 15-16 0-3-2-4-4-2-6 4-10 11-11 18Z" />
      <path d="M21 25c-5-3-10-9-10-14 0-3 2-3 4-1l6 8 6-8c2-2 4-2 4 1 0 5-5 11-10 14Z" />
      <path d="M21 12V5" stroke="#d7b486" />
    </svg>
  );
}
