import * as vscode from 'vscode';
import { EXPERIENCE_LABELS, INTENSITY_LABELS, KITE_WIND_LABELS, isKiteExperience } from '../configuration/schema';
import { COMMANDS } from '../commands/ids';
import type { SnowHub } from './snowHub';

/** A small ❄ toggle on the right of the status bar. */
export class SnowStatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private readonly subscription: vscode.Disposable;

  constructor(private readonly hub: SnowHub) {
    this.item = vscode.window.createStatusBarItem('wintercode.status', vscode.StatusBarAlignment.Right, 90);
    this.item.name = 'WinterCode Snowfall';
    this.item.command = COMMANDS.toggleSnowfall;
    this.subscription = hub.onDidChange(() => this.update());
    this.update();
  }

  update(): void {
    const c = this.hub.current;
    if (!c.effects.statusBar) {
      this.item.hide();
      return;
    }
    const level = INTENSITY_LABELS[c.intensity].label;
    if (isKiteExperience(c.experience)) {
      // Kite experiences: the same spot toggles the kites instead of the snow.
      const name = EXPERIENCE_LABELS[c.experience].label;
      this.item.command = COMMANDS.toggleKites;
      this.item.text = c.kites.enabled ? '🪁' : '🪁 Off';
      this.item.tooltip = c.kites.enabled
        ? `WinterCode: ${name}, ${KITE_WIND_LABELS[c.kites.wind].label.toLowerCase()} wind. Click to rest the kites.`
        : `WinterCode: ${name} is paused. Click to fly the kites.`;
      this.item.accessibilityInformation = { label: String(this.item.tooltip), role: 'button' };
      this.item.show();
      return;
    }
    this.item.command = COMMANDS.toggleSnowfall;
    if (!c.enabled) {
      this.item.text = '❄ Off';
      this.item.tooltip = 'WinterCode: snowfall is off. Click to let it snow.';
    } else if (this.hub.stormActive) {
      this.item.text = '$(zap) ❄';
      this.item.tooltip = 'WinterCode: snowstorm in progress. Click to pause snowfall.';
    } else {
      this.item.text = '❄';
      this.item.tooltip = `WinterCode: ${level}. Click to pause snowfall.`;
    }
    this.item.accessibilityInformation = { label: String(this.item.tooltip), role: 'button' };
    this.item.show();
  }

  dispose(): void {
    this.subscription.dispose();
    this.item.dispose();
  }
}
