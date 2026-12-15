# Drycells Player

Local tool for browsing, playing, and annotating **drycells** — audio files holding a song's loops and one-shots, with a YAML sidecar for metadata. Effects are applied at playback.

## Run

```bash
cp .env.example .env                             # set DRYCELLS_DIR
cd src/api && npm install && npm run dev         # API  → http://localhost:7615
cd src/ui  && npm install && npm run dev         # UI   → http://localhost:7614
```

Open http://localhost:7614.

## Docs

- [USAGE.md](./USAGE.md) — what you can do on each page
- [docs/data-format.md](./docs/data-format.md) — audio folder + sidecar YAML
- [docs/schema-example.yaml](./docs/schema-example.yaml) — annotated sidecar example
- [CONTEXT.md](./CONTEXT.md) — design rationale
