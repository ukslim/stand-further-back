import { MOON_RATIO, fmtTimes } from './optics';
import { diagrams, type Diagram, type Theme } from './diagrams';
import { BOX_GAP } from './scenes/rule';
import { TREE_H } from './scenes/moon';
import { MOUNTAIN_AWAY, MOUNTAIN_H, VILLAGE_H } from './scenes/village';
import { GAP } from './scenes/beach';

export type WorldKey = 'moon' | 'rule' | 'village' | 'beach' | 'jaws';

/** Camera position for one step of the story. `f` is omitted where the lens is slaved to distance. */
export interface Key { d: number; f?: number; full?: boolean; /** draw the crop this lens would take */ crop?: number }

export interface Chapter {
  id: string;
  world: WorldKey;
  theme: Theme;
  dark: boolean;
  keys: Key[];
  d: [number, number];
  f: [number, number];
  /** focal length per metre that holds the subject at a constant size */
  lock?: number;
  lockLabel?: string;
  diagram?: Diagram;
  diagramAlt?: string;
  readout?: (d: number, f: number) => string;
  marks?: { m: string; text: string; side: -1 | 1; second?: boolean }[];
}

const night: Theme = { bg: '#14152e', ink: '#f6ecdf', accent: '#ffb66e', second: '#a9a3e6' };

const moonTimes = (d: number) => {
  const r = d / MOON_RATIO / TREE_H;
  return r >= 0.96 && r <= 1.04 ? 'The moon and the tree look <b>the same</b> height' : r > 1 ? `The moon looks <b>${fmtTimes(r)}</b> the height of the tree` : `The tree looks <b>${fmtTimes(1 / r)}</b> the height of the moon`;
};

export const chapters: Chapter[] = [
  {
    id: 'hero', world: 'moon', theme: night, dark: true, d: [20, 3000], f: [16, 2000],
    keys: [{ d: 1400, f: 1560, full: true }, { d: 1400, f: 1560, full: true }, { d: 28, f: 31.2, full: true }, { d: 1400, f: 1560, full: true }],
  },
  {
    id: 'rule', world: 'rule', theme: { bg: '#d5e6e6', ink: '#142a2c', accent: '#c4161c', second: '#22707f' }, dark: false, d: [3, 118], f: [16, 800],
    keys: [{ d: 5, f: 24, full: true }, { d: 4, f: 26 }, { d: 8, f: 26 }, { d: 80, f: 26, crop: 480 }, { d: 80, f: 480 }, { d: 80, f: 480 }],
    diagram: diagrams.rule, diagramAlt: 'Side view: lines of sight from the camera to a near phone box and a far one.',
    readout: (d) => `The near box looks <b>${fmtTimes((d + BOX_GAP) / d)}</b> the height of the far one`,
    marks: [{ m: 'near', text: 'near', side: -1 }, { m: 'far', text: 'far', side: 1, second: true }],
  },
  {
    id: 'moon', world: 'moon', theme: night, dark: true, d: [20, 3000], f: [16, 2000],
    keys: [{ d: 34, f: 30, full: true }, { d: 40, f: 42 }, { d: 1103, f: 60, crop: 1250 }, { d: 1103, f: 1250 }, { d: 2206, f: 1900 }],
    diagram: diagrams.moon, diagramAlt: 'Side view: the moon’s half-degree cone of vision widening past the tree as the camera moves away.',
    readout: moonTimes,
    marks: [{ m: 'tree', text: '10 m tree', side: -1, second: true }, { m: 'moon', text: 'moon', side: 1 }],
  },
  {
    id: 'mountain', world: 'village', theme: { bg: '#ead9cb', ink: '#2e2430', accent: '#b5452c', second: '#54708c' }, dark: false, d: [400, 5000], f: [16, 420], lock: 0.08, lockLabel: 'Keep the village the same size',
    keys: [{ d: 4000, full: true }, { d: 600 }, { d: 2000 }, { d: 4000 }, { d: 4000 }],
    diagram: diagrams.mountain, diagramAlt: 'Side view: lines of sight from the camera over the village to the mountain 17.3 kilometres behind it.',
    readout: (d) => { const r = MOUNTAIN_H / (d + MOUNTAIN_AWAY) / (VILLAGE_H / d); return `The mountain looks <b>${fmtTimes(r)}</b> the height of the village`; },
    marks: [{ m: 'village', text: '45 m', side: -1 }, { m: 'mountain', text: '1,085 m', side: 1, second: true }],
  },
  {
    id: 'beach', world: 'beach', theme: { bg: '#f7dc97', ink: '#2a2415', accent: '#cf3320', second: '#2f8fa6' }, dark: false, d: [4.5, 165], f: [18, 760], lock: 4.4, lockLabel: 'Keep the red parasol the same size',
    keys: [{ d: 150, full: true }, { d: 6 }, { d: 150 }, { d: 150 }, { d: 150 }],
    diagram: diagrams.beach, diagramAlt: 'Plan of the beach from above, with the camera’s field of view and everyone inside it picked out.',
    readout: (d) => `${GAP} metres of sand looks <b>${Math.round((GAP / (d + GAP)) * 100)}%</b> as tall as a person`,
  },
  {
    id: 'shark', world: 'jaws', theme: { bg: '#0d4654', ink: '#fbf0d8', accent: '#ffc53d', second: '#7fd0cf' }, dark: true, d: [1.3, 14], f: [20, 260], lock: 18.5, lockLabel: 'Keep the chief the same size',
    keys: [{ d: 5, full: true }, { d: 12 }, { d: 1.35 }, { d: 1.35 }],
    diagram: diagrams.shark, diagramAlt: 'Plan from above: the camera’s field of view widening as it approaches a man in front of two rows of beach huts.',
    readout: (d) => { const w = (2 * 18 * (d + 30)) / (18.5 * d); return `30 metres behind him, the frame is <b>${w < 10 ? w.toFixed(1) : Math.round(w)} m</b> wide`; },
    marks: [{ m: 'man', text: 'same size', side: -1 }],
  },
  {
    id: 'shot', world: 'moon', theme: { ...night, bg: '#0d0d20' }, dark: true, d: [20, 3000], f: [16, 2000],
    keys: [{ d: 1800, f: 1750, full: true }, { d: 60, f: 70 }, { d: 1400, f: 1560, full: true }],
    diagram: diagrams.moon, diagramAlt: 'Side view: the moon’s half-degree cone of vision passing the tree.',
    readout: moonTimes,
  },
];
