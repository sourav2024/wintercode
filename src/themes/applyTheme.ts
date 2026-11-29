import * as vscode from 'vscode';
import { effectiveTarget } from '../configuration/config';
import type { WinterThemeId } from '../configuration/schema';
import { PALETTES } from './palettes';

const COLOR_THEME_KEY = 'colorTheme';

function workbench(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration('workbench');
}

export function currentColorTheme(): string | undefined {
  return workbench().get<string>(COLOR_THEME_KEY);
}

/** Sets `workbench.colorTheme` in the scope that wins, if it is not already set. */
export async function setColorTheme(label: string): Promise<void> {
  if (currentColorTheme() === label) {
    return;
  }
  const section = workbench();
  await section.update(COLOR_THEME_KEY, label, effectiveTarget(section, COLOR_THEME_KEY));
}

export async function applyWinterTheme(id: WinterThemeId): Promise<void> {
  await setColorTheme(PALETTES[id].label);
}

/**
 * Captures the exact stored value of `workbench.colorTheme` so a cancelled
 * preview can put it back (including "not set at all").
 */
export function snapshotColorTheme(): () => Promise<void> {
  const section = workbench();
  const target = effectiveTarget(section, COLOR_THEME_KEY);
  const info = section.inspect<string>(COLOR_THEME_KEY);
  const stored =
    target === vscode.ConfigurationTarget.WorkspaceFolder
      ? info?.workspaceFolderValue
      : target === vscode.ConfigurationTarget.Workspace
        ? info?.workspaceValue
        : info?.globalValue;
  return async () => {
    await workbench().update(COLOR_THEME_KEY, stored, target);
  };
}
