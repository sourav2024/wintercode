import * as vscode from 'vscode';
import type { ReduceMotion } from '../webview/protocol';
import { CONFIG_SECTION, SETTING_KEYS, sanitizeConfig, type RawSettings, type SettingKey, type WinterConfig } from './schema';

export function readConfig(): WinterConfig {
  const section = vscode.workspace.getConfiguration(CONFIG_SECTION);
  const raw: RawSettings = {};
  for (const key of Object.values(SETTING_KEYS)) {
    raw[key] = section.get<unknown>(key);
  }
  return sanitizeConfig(raw);
}

export function readReduceMotion(): ReduceMotion {
  const value = vscode.workspace.getConfiguration('workbench').get<unknown>('reduceMotion');
  return value === 'on' || value === 'off' ? value : 'auto';
}

/**
 * Picks the scope that actually wins for a setting, so writing it has a
 * visible effect even if the user pinned it in workspace settings.
 */
export function effectiveTarget(section: vscode.WorkspaceConfiguration, key: string): vscode.ConfigurationTarget {
  const info = section.inspect(key);
  if (info?.workspaceFolderValue !== undefined) {
    return vscode.ConfigurationTarget.WorkspaceFolder;
  }
  if (info?.workspaceValue !== undefined) {
    return vscode.ConfigurationTarget.Workspace;
  }
  return vscode.ConfigurationTarget.Global;
}

export async function updateSetting(key: SettingKey, value: unknown): Promise<void> {
  const section = vscode.workspace.getConfiguration(CONFIG_SECTION);
  await section.update(key, value, effectiveTarget(section, key));
}

export function affectsWinterCode(e: vscode.ConfigurationChangeEvent): boolean {
  return e.affectsConfiguration(CONFIG_SECTION);
}
