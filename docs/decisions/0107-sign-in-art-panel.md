# 0107: Sign-in art panel and one-screen layout

Owner request, 2026-12-06. Replaces the stand-in photograph on the sign-in, forgot-password and set-password screens. PRD links: none (presentation only).

- **Art panel.** `src/features/auth/AuthArt.tsx`: black and gold with blurred glows and the Help grain, and a GSAP loop. It follows the theme: black with the dark tokens in dark mode, and warm cream with a gold glow, frosted white cards and warm shadows in light mode (`.auth-art` rules in `src/index.css`). Light mode was added 2026-12-06 after first shipping dark only. Mock data is fictional. The window and cards are built from the real home widgets (`StatCard`, `Ring`, `Meter`, `DateTile`, `ChangeLabel`, `Sparkline`) so they stay in step with the app.
- **Desktop.** An inset rounded panel. The window floats, and two corner pop-ups swap their cards one at a time with an empty pause between. Entrances and exits only fade and scale, and happen while the float falls, so the float never lifts a card. The headline shows only when the window is 42rem tall or more; otherwise the group is centred. The group zooms down to fit a narrow or short panel.
- **Phones and tablets.** A full-width band with one row of landscape widget cards scrolling left forever (no edge fade). The band fills what the form leaves of the screen, between 8rem and 20% of its height, and the cards scale to it (65 to 85%). The page scrolls only when the screen is shorter than the form plus the minimum band.
- **Theme switch.** The sign-in screens use the app's `SegmentedControl` with the sun and moon icons. The app header still uses `ThemeToggle`.
- **Dev test accounts.** The local-only cog sits in the bottom right corner.
- **Shortcuts.** Random pauses between pop-ups are chosen once per page load. The mobile band is centred in whatever height it gets, so it can look empty on very tall tablets. `gsap` 3.15.1 is bundled into the main chunk.
- **Not checked by eye:** every screen above, in both themes (the light panel in particular), at phone, tablet and desktop sizes, and with reduced motion.
