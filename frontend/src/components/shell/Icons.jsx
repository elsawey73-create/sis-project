const PATHS = {
  star: 'M12 3.2 14.1 8.6l5.7.4-4.4 3.6 1.4 5.5L12 15.6 7.2 18.1l1.4-5.5L4.2 9l5.7-.4L12 3.2Z',
  cap: 'M3 10 12 5l9 5-9 5-9-5Zm3.2 2.4V16c1.6 1.6 3.8 2.4 5.8 2.4s4.2-.8 5.8-2.4v-3.6',
  check: 'M8 12.2 10.8 15 16.5 8.5M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z',
  book: 'M5 5.5h6.2A2.8 2.8 0 0 1 14 8.3V19a2.2 2.2 0 0 0-2.2-2.2H5V5.5Zm14 0h-6.2A2.8 2.8 0 0 0 10 8.3V19a2.2 2.2 0 0 1 2.2-2.2H19V5.5Z',
  calendar: 'M7 4v2.5M17 4v2.5M4.5 9.5h15M6 5.5h12A1.5 1.5 0 0 1 19.5 7v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 19V7A1.5 1.5 0 0 1 6 5.5Z',
  mega: 'M5 10v4l9 3V7L5 10Zm9 1.2V16a2.2 2.2 0 0 0 2.2-2.4A2.2 2.2 0 0 0 14 11.2ZM7 14.2 8.2 18a1.2 1.2 0 0 0 2.2-.6L9.4 14',
  info: 'M12 16.5v-5M12 8h.01M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z',
  doc: 'M8 4.5h6l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-8.5A1.5 1.5 0 0 1 6.5 19V6A1.5 1.5 0 0 1 8 4.5Z M14 4.5V9h4.2',
  bell: 'M6.5 16.5h11l-1.1-1.6a5 5 0 0 1-.7-2.6V10a3.7 3.7 0 0 0-7.4 0v2.3a5 5 0 0 1-.7 2.6L6.5 16.5ZM10 16.5a2 2 0 0 0 4 0',
  user: 'M12 12.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM5.6 19.2a6.4 6.4 0 0 1 12.8 0',
  chevron: 'm7 10 5 5 5-5',
  home: 'M4 11.2 12 4.5l8 6.7V20a1 1 0 0 1-1 1h-5.2v-5.2H10.2V21H5a1 1 0 0 1-1-1v-8.8Z',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
};

export default function Glyph({ name, className }) {
  const d = PATHS[name] || PATHS.info;
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function IconCircle({ name }) {
  return (
    <span className="ico" aria-hidden="true">
      <Glyph name={name} />
    </span>
  );
}
