# Attributions

Agent Office 3D is released under the [MIT License](LICENSE) © 2026 Vitor Menoli.
This file lists third-party software, fonts and trademarks used by the project, and credits its
inspirations.

## Original work

- **All 3D models are procedural and original.** Every desk, chair, plant, wall and character is
  built from primitive geometry and materials in code (`src/office/`). No third-party 3D models,
  textures, HDR environments or animations are used or downloaded.
- **Icons and logo** are original inline SVG drawings.
- **No third-party code was copied** into this repository; dependencies are used through npm.

## Runtime dependencies

These are bundled into the application or run in the local service.

| Package | License | Project |
| --- | --- | --- |
| react, react-dom | MIT | <https://react.dev/> |
| three | MIT | <https://threejs.org/> |
| @react-three/fiber | MIT | <https://github.com/pmndrs/react-three-fiber> |
| @react-three/drei | MIT | <https://github.com/pmndrs/drei> |
| @react-three/postprocessing | MIT | <https://github.com/pmndrs/react-postprocessing> |
| postprocessing | Zlib | <https://github.com/pmndrs/postprocessing> |
| zustand | MIT | <https://github.com/pmndrs/zustand> |
| ws | MIT | <https://github.com/websockets/ws> |
| @fontsource-variable/space-grotesk | OFL-1.1 | <https://fontsource.org/fonts/space-grotesk> |
| @fontsource-variable/jetbrains-mono | OFL-1.1 | <https://fontsource.org/fonts/jetbrains-mono> |

Transitive dependencies keep their own licenses; see `node_modules/<package>/LICENSE` or
`npm ls --all`.

## Fonts

- **Space Grotesk** — © The Space Grotesk Project Authors, licensed under the
  [SIL Open Font License 1.1](https://openfontlicense.org/).
- **JetBrains Mono** — © The JetBrains Mono Project Authors, licensed under the
  [SIL Open Font License 1.1](https://openfontlicense.org/).

Both fonts are self-hosted from the bundle (via Fontsource); no font is loaded from a CDN.

## Development dependencies

Used to build, lint and test; not shipped to users.

| Package | License |
| --- | --- |
| vite, @vitejs/plugin-react | MIT |
| tailwindcss, @tailwindcss/vite | MIT |
| typescript | Apache-2.0 |
| esbuild | MIT |
| vitest, jsdom | MIT |
| eslint, @eslint/js, typescript-eslint, eslint-plugin-react-hooks, globals | MIT |
| @types/* | MIT |

## Trademarks

- "Claude" and "Claude Code" are trademarks of **Anthropic, PBC**. Agent Office 3D is an
  independent project and is **not affiliated with, endorsed by or sponsored by Anthropic**. The
  names are used only to describe compatibility.
- "Codex", "OpenCode", "Gemini CLI", "OpenClaw", "GitHub", "Node.js", "Windows", "macOS" and other
  names are trademarks of their respective owners and are used only descriptively.

## Inspirations

Agent Office 3D was **conceptually** inspired by **Claw3D** and by office-simulation games — the
idea of watching workers move around a cozy office. It has its own visual identity, code and
assets; nothing was copied from those works.

## Thanks

To the maintainers of React, three.js, the Poimandres (pmndrs) ecosystem, Vite, Tailwind CSS, ws,
Fontsource and every other open source project this one stands on.
