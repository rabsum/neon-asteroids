# neon-asteroids

Polished Canvas/HTML5 neon arcade shooter with particles, waves and local high scores.

## Live demo

After publishing, the site is served from GitHub Pages (GitHub Actions source).

## Development

```bash
test -f index.html && grep -qi '<title>' index.html && for f in *.js; do node --check "$f" || exit 1; done
```

## License

MIT
