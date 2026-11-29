/**
 * The three WinterCode palettes. Every colour in the generated themes and in
 * the snow scene comes from here. Contrast is verified by tests/unit/themes.test.ts.
 */
import type { WinterThemeId } from '../configuration/schema';
import type { ScenePalette } from '../webview/protocol';

export interface SyntaxPalette {
  comment: string;
  keyword: string;
  control: string;
  storage: string;
  string: string;
  number: string;
  constant: string;
  function: string;
  type: string;
  variable: string;
  parameter: string;
  property: string;
  operator: string;
  punctuation: string;
  tag: string;
  attribute: string;
  regexp: string;
  escape: string;
  decorator: string;
  heading: string;
  link: string;
  invalid: string;
}

export interface WinterPalette {
  id: WinterThemeId;
  label: string;
  description: string;
  /** Editor background. */
  bg: string;
  /** Side bar, panel, inactive tabs. */
  bgAlt: string;
  /** Activity bar, title bar, status bar. */
  bgDeep: string;
  /** Widgets, dropdowns, inputs, hovers. */
  bgRaised: string;
  border: string;
  fg: string;
  fgMuted: string;
  fgSubtle: string;
  accent: string;
  accent2: string;
  /** Text drawn on top of `accent`. */
  onAccent: string;
  selection: string;
  selectionHighlight: string;
  findMatch: string;
  lineHighlight: string;
  error: string;
  warning: string;
  info: string;
  hint: string;
  added: string;
  modified: string;
  deleted: string;
  ignored: string;
  syntax: SyntaxPalette;
  /** black, red, green, yellow, blue, magenta, cyan, white — normal then bright. */
  ansi: readonly [string, string, string, string, string, string, string, string];
  ansiBright: readonly [string, string, string, string, string, string, string, string];
  scene: ScenePalette;
}

export const MIDNIGHT_SNOW: WinterPalette = {
  id: 'midnight-snow',
  label: 'WinterCode Midnight Snow',
  description: 'Deep navy with icy blue accents and soft white highlights.',
  bg: '#0d1626',
  bgAlt: '#0a1220',
  bgDeep: '#08101b',
  bgRaised: '#13203a',
  border: '#1c2b45',
  fg: '#d6e2f0',
  fgMuted: '#8ea3bf',
  fgSubtle: '#5d7192',
  accent: '#7cc4ff',
  accent2: '#b9e3ff',
  onAccent: '#06121f',
  selection: '#2b4f7e99',
  selectionHighlight: '#3a5f8f55',
  findMatch: '#d6a24a66',
  lineHighlight: '#14223a',
  error: '#ff7b8a',
  warning: '#f3c77a',
  info: '#7cc4ff',
  hint: '#8ee0c4',
  added: '#7fd8b0',
  modified: '#7cb6ff',
  deleted: '#ff8a99',
  ignored: '#5d7192',
  syntax: {
    comment: '#6a82a6',
    keyword: '#8fb8ff',
    control: '#a5c4ff',
    storage: '#8fb8ff',
    string: '#a8e6cf',
    number: '#f5c2a8',
    constant: '#f5c2a8',
    function: '#7cd4ff',
    type: '#c3b5ff',
    variable: '#d6e2f0',
    parameter: '#e8d5b0',
    property: '#a9c7e8',
    operator: '#8fd3e8',
    punctuation: '#8ea3bf',
    tag: '#8fb8ff',
    attribute: '#c3b5ff',
    regexp: '#f0a6c6',
    escape: '#f0a6c6',
    decorator: '#ffd59e',
    heading: '#7cc4ff',
    link: '#7cd4ff',
    invalid: '#ff7b8a',
  },
  ansi: ['#1a2840', '#ff7b8a', '#7fd8b0', '#f3c77a', '#7cb6ff', '#c3b5ff', '#7cd4ff', '#c4d2e4'],
  ansiBright: ['#5d7192', '#ff9ca8', '#a8e6cf', '#ffd59e', '#a5c8ff', '#d7ccff', '#b9e3ff', '#f2f7fc'],
  scene: {
    skyTop: '#050b16',
    skyMid: '#0b1729',
    skyBottom: '#1a2d4a',
    stars: '#dce9ff',
    moon: '#eef5ff',
    mountainFar: '#203656',
    mountainNear: '#0e1a2e',
    mountainSnow: '#c9dcf2',
    aurora: ['#2a8f9a', '#3d5fa8', '#5b4d9c'],
    snow: '#f4f9ff',
    cabin: false,
    cabinLight: '#ffc779',
  },
};

export const ARCTIC_AURORA: WinterPalette = {
  id: 'arctic-aurora',
  label: 'WinterCode Arctic Aurora',
  description: 'Deep blue and violet with aurora greens and cyan highlights.',
  bg: '#12122a',
  bgAlt: '#0f0f24',
  bgDeep: '#0b0b1c',
  bgRaised: '#1c1b3c',
  border: '#28264f',
  fg: '#e2e0ff',
  fgMuted: '#a09cd0',
  fgSubtle: '#6a679f',
  accent: '#5ef1e3',
  accent2: '#b48cff',
  onAccent: '#08131a',
  selection: '#4a3f8a99',
  selectionHighlight: '#5a4fa055',
  findMatch: '#5ef1e344',
  lineHighlight: '#1a1938',
  error: '#ff6b8b',
  warning: '#ffd68a',
  info: '#5ef1e3',
  hint: '#7dffb2',
  added: '#7dffb2',
  modified: '#8fb4ff',
  deleted: '#ff7d9c',
  ignored: '#6a679f',
  syntax: {
    comment: '#7774b0',
    keyword: '#c792ff',
    control: '#d6a8ff',
    storage: '#c792ff',
    string: '#7dffb2',
    number: '#ff9ecf',
    constant: '#ff9ecf',
    function: '#5ef1e3',
    type: '#8fb4ff',
    variable: '#e2e0ff',
    parameter: '#ffd68a',
    property: '#b8c4ff',
    operator: '#7fd8f0',
    punctuation: '#a09cd0',
    tag: '#ff8fb8',
    attribute: '#c792ff',
    regexp: '#ffd68a',
    escape: '#ff9ecf',
    decorator: '#ffd68a',
    heading: '#5ef1e3',
    link: '#5ef1e3',
    invalid: '#ff6b8b',
  },
  ansi: ['#24224a', '#ff6b8b', '#7dffb2', '#ffd68a', '#8fb4ff', '#c792ff', '#5ef1e3', '#cfccf0'],
  ansiBright: ['#6a679f', '#ff92ab', '#a8ffcc', '#ffe3ab', '#b0caff', '#dcb8ff', '#9ef7ee', '#f5f4ff'],
  scene: {
    skyTop: '#07061a',
    skyMid: '#120f33',
    skyBottom: '#251c52',
    stars: '#eae6ff',
    moon: '#f2f0ff',
    mountainFar: '#2a2560',
    mountainNear: '#120f2e',
    mountainSnow: '#d9d4ff',
    aurora: ['#3dffb0', '#2fd9e8', '#a46bff'],
    snow: '#f6f5ff',
    cabin: false,
    cabinLight: '#ffd68a',
  },
};

export const COZY_WINTER: WinterPalette = {
  id: 'cozy-winter',
  label: 'WinterCode Cozy Winter',
  description: 'Warm browns and muted tones with soft cream highlights.',
  bg: '#241c18',
  bgAlt: '#1f1814',
  bgDeep: '#1a1411',
  bgRaised: '#2f2520',
  border: '#3b2f28',
  fg: '#eadfcf',
  fgMuted: '#b09f92',
  fgSubtle: '#806e62',
  accent: '#e8b878',
  accent2: '#d9a37f',
  onAccent: '#211710',
  selection: '#5e483999',
  selectionHighlight: '#6e574655',
  findMatch: '#9cc4b255',
  lineHighlight: '#2b221d',
  error: '#ff8a78',
  warning: '#e8b878',
  info: '#9cc4b2',
  hint: '#b8c98a',
  added: '#b8c98a',
  modified: '#e8b878',
  deleted: '#ff8a78',
  ignored: '#806e62',
  syntax: {
    comment: '#8f7c6e',
    keyword: '#e39b7b',
    control: '#eba98b',
    storage: '#e39b7b',
    string: '#b8c98a',
    number: '#d8aacb',
    constant: '#d8aacb',
    function: '#9cc4b2',
    type: '#e6c08a',
    variable: '#eadfcf',
    parameter: '#f0c9a8',
    property: '#d8c3a5',
    operator: '#cfae92',
    punctuation: '#a8968a',
    tag: '#e39b7b',
    attribute: '#e6c08a',
    regexp: '#9cc4b2',
    escape: '#d8aacb',
    decorator: '#e8b878',
    heading: '#e8b878',
    link: '#9cc4b2',
    invalid: '#ff8a78',
  },
  ansi: ['#3b2f28', '#ff8a78', '#b8c98a', '#e8b878', '#9cb8d4', '#d8aacb', '#9cc4b2', '#d6c9b8'],
  ansiBright: ['#806e62', '#ffab9d', '#cfdcaa', '#f2cf9d', '#b9cfe4', '#e7c4dd', '#bcdccd', '#f6efe4'],
  scene: {
    skyTop: '#120d10',
    skyMid: '#221a1f',
    skyBottom: '#3a2c2c',
    stars: '#fbeee0',
    moon: '#fff2df',
    mountainFar: '#3b2f33',
    mountainNear: '#1c1517',
    mountainSnow: '#efe2d2',
    aurora: ['#7a5a48', '#8c6a52', '#6e5468'],
    snow: '#fff8ef',
    cabin: true,
    cabinLight: '#ffc779',
  },
};

export const PALETTES: Readonly<Record<WinterThemeId, WinterPalette>> = {
  'midnight-snow': MIDNIGHT_SNOW,
  'arctic-aurora': ARCTIC_AURORA,
  'cozy-winter': COZY_WINTER,
};

/** Returns the palette whose theme label matches `workbench.colorTheme`, if any. */
export function paletteForColorTheme(colorTheme: unknown): WinterPalette | undefined {
  if (typeof colorTheme !== 'string') {
    return undefined;
  }
  return Object.values(PALETTES).find((p) => p.label === colorTheme);
}
