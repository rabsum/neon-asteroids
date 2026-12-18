# neon-asteroids

A polished Canvas/HTML5 neon arcade shooter with glowing particles, splitting asteroids, waves, combos and a local high score. Built as a single static page with no external assets, fonts or CDNs.

## Play

Open `index.html` directly, or serve the folder:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Rotate | `←` / `→` or `A` / `D` | Left / right pads |
| Thrust | `↑` or `W` | Thrust pad |
| Fire | `Space` | Fire pad |
| Pause | `P` or `Esc` | Pause button |
| Mute | `M` | Sound button |

## Features

- Delta-time game loop with screen wrap and crisp DPR-aware rendering.
- Asteroids split into smaller rocks; UFOs appear on every third wave.
- Particle bursts, floating score text, screen shake and combo multiplier.
- Lives, extra life every 10,000 points, persistent best score in `localStorage`.
- Synthesised WebAudio effects with a mute toggle; audio starts on first input.
- Responsive layout, on-screen touch controls and reduced-motion support.

## Development

```bash
test -f index.html && grep -qi '<title>' index.html && for f in *.js; do node --check "$f" || exit 1; done
```

## License

MIT
