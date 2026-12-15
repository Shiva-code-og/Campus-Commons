// A small set of matching line icons (24×24, drawn with strokes), used instead of emoji so pages look consistent
// on every phone and computer. icon(name, tone) returns markup; tones set the coloured tile behind it.
const PATHS = {
  trophy: 'M8 21h8 M12 17v4 M7 4h10v5a5 5 0 0 1-10 0z M7 6H4a3 3 0 0 0 3 4 M17 6h3a3 3 0 0 1-3 4',
  briefcase: 'M3 7h18v12H3z M9 7V5h6v2 M3 12h18 M11 12v2h2v-2',
  tools: 'M14.5 6.5a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z M4 4l4 4 M3 7l4-4',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M15.5 8.5l-2 5-5 2 2-5z',
  flask: 'M9 3h6 M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3 M7.5 15h9',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  people: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M2 20a6 6 0 0 1 12 0 M13 15.5a6 6 0 0 1 9 4.5',
  campus: 'M2 9l10-5 10 5-10 5z M6 11v5c3 2.2 9 2.2 12 0v-5 M22 9v6',
  save: 'M5 3h11l3 3v15H5z M8 3v5h7V3 M8 21v-7h8v7',
  history: 'M3 12a9 9 0 1 0 2.6-6.4 M3 4v5h5 M12 7v5l3 2',
  branch: 'M6 3v12 M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 9a9 9 0 0 1-9 9',
  cloud: 'M7 18a5 5 0 0 1-.6-10A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z M12 17v-6 M9.5 13.5 12 11l2.5 2.5',
  conflict: 'M3 12h5 M16 12h5 M6 9l3 3-3 3 M18 9l-3 3 3 3 M12 4v4 M12 16v4',
  gamepad: 'M6 9h12a4 4 0 0 1 3.9 4.9l-.8 3.3a2.5 2.5 0 0 1-4.4.8L15 16H9l-1.7 2a2.5 2.5 0 0 1-4.4-.8l-.8-3.3A4 4 0 0 1 6 9z M8 11.5v3 M6.5 13h3 M15.5 12.5h.01 M17.5 14h.01',
  laptop: 'M4 5h16v10H4z M2 19h20 M10 17h4',
  book: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z',
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h3v16H7z M14 4h3v16h-3z',
  prev: 'M5 5v14 M19 5 9 12l10 7z',
  next: 'M19 5v14 M5 5l10 7-10 7z',
  restart: 'M3 12a9 9 0 1 0 3-6.7 M3 4v5h5',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  check: 'M4 12l5 5L20 6',
  star: 'M12 3l2.7 5.6 6.1.8-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.8z',
  terminal: 'M3 4h18v16H3z M7 9l3 3-3 3 M12 15h5',
}
export function icon(name, tone = '') {
  return `<span class="ui-icon${tone ? ' tone-' + tone : ''}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${PATHS[name] || PATHS.sparkle}"/></svg></span>`
}
// Icons and colours for each Learn Git part, by world id.
export const PART_ICONS = { basics: ['save', 'amber'], history: ['history', 'blue'], branches: ['branch', 'green'], remote: ['cloud', 'violet'], conflicts: ['conflict', 'red'] }
