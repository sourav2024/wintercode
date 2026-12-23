/** Every command WinterCode contributes. Verified against package.json in tests. */
export const COMMANDS = {
  enableSnowfall: 'wintercode.enableSnowfall',
  disableSnowfall: 'wintercode.disableSnowfall',
  toggleSnowfall: 'wintercode.toggleSnowfall',
  changeIntensity: 'wintercode.changeIntensity',
  changeTheme: 'wintercode.changeTheme',
  openSettings: 'wintercode.openSettings',
  snowstorm: 'wintercode.snowstorm',
  openSnowWindow: 'wintercode.openSnowWindow',
  showSnowGlobe: 'wintercode.showSnowGlobe',
  changeExperience: 'wintercode.changeExperience',
  toggleKites: 'wintercode.toggleKites',
  changeKiteWind: 'wintercode.changeKiteWind',
} as const;

export type CommandId = (typeof COMMANDS)[keyof typeof COMMANDS];

/** Context key used by `when` clauses in package.json menus. */
export const CONTEXT_SNOWFALL_ENABLED = 'wintercode.snowfallEnabled';
/** True while a kite experience (Patangbazi or Lohri) is selected. */
export const CONTEXT_KITE_EXPERIENCE = 'wintercode.kiteExperience';
/** True while kites are switched on. */
export const CONTEXT_KITES_ENABLED = 'wintercode.kitesEnabled';

/** Webview view (Snow Globe) and webview panel (Snow Window) identifiers. */
export const SNOW_VIEW_ID = 'wintercode.snowView';
export const SNOW_WINDOW_VIEW_TYPE = 'wintercode.snowWindow';
