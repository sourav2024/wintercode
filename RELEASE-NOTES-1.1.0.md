# WinterCode 1.1.0: Patangbazi Edition 🪁

Release notes and Marketplace copy for 1.1.0. Nothing here has been published.

## Release notes

Winter in Punjab is kite season, and WinterCode now has a sky for it.

**Patangbazi** is a new seasonal experience for the Snow Globe and the Snow Window: colourful paper kites on long strings, drifting over a rooftop skyline on a clear winter afternoon. **Lohri Celebration** is the same sky at golden hour, with lit windows, slow embers and the odd small spray of sparks.

- Run **WinterCode: Change Seasonal Experience** and pick Midnight Snow, Patangbazi or Lohri Celebration. Each one previews live as you browse.
- Five kite designs, each with its own pace and path. Kites lean into their movement, change height now and then, and come and go past the edges of the scene.
- Three winds: Calm, Breeze and Windy (**WinterCode: Change Kite Wind**).
- Three densities: up to 5, 9 or 14 kites. Small scenes show fewer.
- An optional easter egg: turn on `wintercode.kites.interactive` and click a kite.
- Kite scenes use the existing quality tiers and reduced-motion setting, and slow down while VS Code is in the background.

**Updating is safe.** Patangbazi is opt-in. The default experience is still the original snowfall, and no setting, command, theme or view was renamed or removed. Nothing is migrated or rewritten: an automated test installs 1.0.0 with a full set of saved settings, upgrades, and checks that every setting, the color theme and `settings.json` itself are unchanged.

## Marketplace description

Short description (package.json `description`):

> A calm winter atmosphere for VS Code: a living snow globe, gentle snowfall, three handcrafted winter themes, and now Patangbazi: paper kites over a winter sky, with a Lohri celebration mode.

Long description: the Marketplace page shows `README.md`, which has been updated. Its key points:

- **The winter you already have.** Snow Globe, Snow Window, four snowfall intensities, Snowstorm Mode and three color themes (Midnight Snow, Arctic Aurora, Cozy Winter), all unchanged.
- **Patangbazi, a new seasonal experience.** Paper kites over winter rooftops under a clear blue sky.
- **Lohri Celebration.** Golden hour, richer light on the kites, soft embers and occasional sparks.
- **Kites you can tune.** Wind (Calm, Breeze, Windy), density (up to 5, 9 or 14), speed, Lohri effects on or off, and an optional click easter egg.
- **Performance controls.** High, Balanced and Low quality (Low is a performance mode with at most 6 kites at 24 FPS), reduced-motion support, and slower kite scenes while VS Code is in the background.
- **Still next to your code, never over it.** Only supported VS Code APIs, a strict Content Security Policy, no network access.

## Preview images

- `media/assets/patangbazi.png` (1200×560): the Patangbazi scene.
- `media/assets/lohri-celebration.png` (1200×560): the Lohri Celebration scene.

Both are screenshots of the real webview bundle rendered in Chromium, not mock-ups.

## Version

1.0.0 → **1.1.0** (minor): new, backward-compatible features; no breaking changes.

## Before publishing

1. `npm test`, `npm run test:integration`, `npm run test:upgrade` (see README → Development).
2. `npm run package` to build `wintercode-1.1.0.vsix`.
3. Install the VSIX in your own VS Code and look at both kite scenes on your machine.
4. Upload the VSIX on the publisher page (Azure DevOps PATs are retired, so use the web upload or `vsce publish --azure-credential`).
