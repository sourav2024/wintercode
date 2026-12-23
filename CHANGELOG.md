# Changelog

## 1.1.1

- Fixed the rooftop skyline in Patangbazi and Lohri Celebration stretching too tall in narrow, portrait-shaped views.

## 1.1.0

Patangbazi Edition 🪁. Everything here is opt-in: after updating, your snowfall, color theme and settings are exactly as they were.

- New setting `wintercode.experience` and command **Change Seasonal Experience**: **Midnight Snow** (the original snowfall, still the default), **Patangbazi** and **Lohri Celebration**.
- Patangbazi: paper kites on long strings over a winter-afternoon rooftop skyline, shown in the Snow Globe and the Snow Window.
- Five kite designs: traditional diamond, colour-blocked Punjabi patang, four-colour, pastel, and a crimson-and-gold Lohri kite.
- Wind-driven flight: each kite has its own pace and path, leans into its movement, changes height now and then, and enters and leaves past the edges of the scene.
- Three wind levels (Calm, Breeze, Windy) with the command **Change Kite Wind**, and three densities (up to 5, 9 or 14 kites; fewer in small scenes).
- Lohri Celebration: golden-hour sky, lit windows, slow embers and an occasional small spray of sparks. `wintercode.lohri.effects` turns the embers and sparks off.
- Optional easter egg (`wintercode.kites.interactive`, off by default): click a kite for a tug, a wobble and a puff of confetti.
- New command **Toggle Kites**; in a kite experience the status bar item shows 🪁 and toggles the kites.
- Kite scenes follow the existing quality tiers and reduced-motion setting, and slow down while the VS Code window is in the background.
- No existing setting, command, theme or view was renamed or removed. No settings are migrated or written on upgrade.

## 1.0.0

- Snow Globe view (Explorer) and Snow Window (editor tab) with a layered, wind-driven Canvas snow simulation.
- Light, Normal, Heavy and Blizzard intensities, plus Snowstorm Mode.
- Snow that settles in a thin, self-melting layer along the bottom edge.
- Three color themes: Midnight Snow, Arctic Aurora and Cozy Winter.
- Settings for flake size, speed, wind, opacity, quality and individual effects.
- Auto, High, Balanced and Low quality tiers. Auto switches to Low on slow machines.
- Follows `workbench.reduceMotion` and the OS reduced-motion preference.
- Status bar ❄ toggle and a Getting Started walkthrough.
