/**
 * The five WinterCode kites. Pure data: the webview's kite renderer turns
 * each design into a small pre-rendered sprite.
 *
 * Shapes follow the classic North Indian paper patang: a diamond slightly
 * wider than it is tall, a straight bamboo spine, a bowed cross spar and a
 * small paper tail at the bottom corner.
 */

export type KiteLayout =
  /** One sheet of paper. */
  | 'solid'
  /** Top triangle in one colour, the lower left and right in two more. */
  | 'blocks'
  /** Four quarters, one colour each. */
  | 'quarters'
  /** One sheet with a paler band set in from the edge. */
  | 'band'
  /** One sheet with a round "chand" (moon) in the middle and a trimmed edge. */
  | 'chand';

export interface KiteDesign {
  id: string;
  name: string;
  layout: KiteLayout;
  /** Paper colours, in the order the layout uses them. */
  colors: readonly string[];
  /** Bamboo spine and spar. */
  frame: string;
  /** The small paper tail. */
  tail: string;
  /** How often the design appears, relative to the others. */
  weight: number;
  /** Relative weight in the Lohri Celebration scene. */
  lohriWeight: number;
}

export const KITE_DESIGNS: readonly KiteDesign[] = [
  {
    id: 'diamond',
    name: 'Traditional diamond',
    layout: 'solid',
    colors: ['#d8492c'],
    frame: '#7a2414',
    tail: '#f2c14a',
    weight: 26,
    lohriWeight: 18,
  },
  {
    id: 'punjabi',
    name: 'Colour-blocked Punjabi patang',
    layout: 'blocks',
    colors: ['#f0b429', '#c8336f', '#1f8f6b'],
    frame: '#5e3a10',
    tail: '#c8336f',
    weight: 24,
    lohriWeight: 22,
  },
  {
    id: 'rangeen',
    name: 'Vibrant multicolour',
    layout: 'quarters',
    colors: ['#e0424f', '#f4c542', '#2f93cf', '#3da868'],
    frame: '#3d3a4a',
    tail: '#f4c542',
    weight: 24,
    lohriWeight: 22,
  },
  {
    id: 'pastel',
    name: 'Minimal pastel',
    layout: 'band',
    colors: ['#cfe7dc', '#dccdf0'],
    frame: '#8d9aa6',
    tail: '#dccdf0',
    weight: 20,
    lohriWeight: 8,
  },
  {
    id: 'lohri',
    name: 'Lohri celebration',
    layout: 'chand',
    colors: ['#a5182f', '#f5b83d'],
    frame: '#5c0d1a',
    tail: '#f5b83d',
    weight: 6,
    lohriWeight: 30,
  },
];

/** Kite height as a fraction of its width. */
export const KITE_ASPECT = 0.94;
/** Where the cross spar sits, measured from the top as a fraction of the height. */
export const KITE_SPAR_AT = 0.42;
