# Drycells Browser

Working title. Local tool for browsing, playing and annotating drycells: audio files holding a song's loops and one-shots, with a YAML sidecar for metadata. Effects are applied at playback.

## Run

```bash
cp .env.example .env                             # set DRYCELLS_DIR
cd src/api && npm install && npm run dev         # API  http://localhost:7615
cd src/ui  && npm install && npm run dev         # UI   http://localhost:7614
```

Open http://localhost:7614.

## Docs

- [USAGE.md](./USAGE.md): what you can do on each page
- [docs/data-format.md](./docs/data-format.md): audio folder, sidecar YAML, filename hints
- [docs/schema-example.yaml](./docs/schema-example.yaml): annotated sidecar example
- [DESIGN.md](./DESIGN.md): product intent, domain model, design rationale

## Development

- [docs/architecture.md](./docs/architecture.md): technical architecture
- [docs/style-guide.md](./docs/style-guide.md): tokens, typography, layout, component rules, reference UIs
- [docs/standards.md](./docs/standards.md): code standards and practices
- [docs/decisions.md](./docs/decisions.md): decision record
- [TODO.md](./TODO.md): backlog
- [AGENTS.md](./AGENTS.md): agent working rules
