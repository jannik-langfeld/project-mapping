import { strokes } from './net/art';

/** Symbole im Bedienfenster, als Striche auf 24 mal 24. Farbe und Größe kommen aus `desk.css`. */
const SYMBOLS = {
  select: 'M6 3l13 8-6 1.500-3 6z',
  quad: 'M5 6l15-2-2 15-14-2zM5 6v.1M20 4v.1M18 19v.1M4 17v.1',
  ellipse: 'M12 4a8 8 0 100 16 8 8 0 000-16z',
  polygon: 'M12 3l8 6-3 11H6L4 10z',
  paint: 'M20 4c-5 1-10 6-12 10l2 2c4-2 9-7 10-12zM8 14c-3 0-3 3-5 5 3 1 7 0 7-3',
  line: 'M5 19L19 5M3 19a2 2 0 104 0 2 2 0 00-4 0M17 5a2 2 0 104 0 2 2 0 00-4 0',
  step: 'M3 16h5M10 16h4M16 16h5M12 11V4M9 8l3 3 3-3',
  field: 'M3 8V4h5M16 4h5v4M21 16v4h-5M8 20H3v-4',
  scan: 'M8 2h8v20H8zM11 19h2M2 8v8M22 8v8',
  beamer: 'M2 8h20v9H2zM5 17v3M19 17v3M15 9.500a3 3 0 100 6 3 3 0 000-6zM5 12h4M12 5V2M7 5L6 3M17 5l1-2',
  show: 'M12 3l2 6.500L20.500 12 14 14.500 12 21l-2-6.500L3.500 12 10 9.500zM19 3v4M17 5h4',
  game: 'M7 8h10l4 9-3 2-3-4H9l-3 4-3-2zM8 10v4M6 12h4M16 11v.1M18 13v.1',
  undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-4',
  redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 000 10h4',
  eye: 'M2 12c3-5 6.500-7 10-7s7 2 10 7c-3 5-6.500 7-10 7s-7-2-10-7zM12 9a3 3 0 100 6 3 3 0 000-6z',
  hidden: 'M2 12c3 5 6.500 7 10 7s7-2 10-7M5 17l-2 2M19 17l2 2M12 19v3',
  up: 'M12 19V5M6 11l6-6 6 6',
  close: 'M6 6l12 12M18 6L6 18',
};
export type SymbolName = keyof typeof SYMBOLS;
export const symbol = (name: SymbolName): SVGSVGElement => strokes(SYMBOLS[name]);
