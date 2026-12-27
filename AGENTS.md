# ResearchPal

Use rtk commands where practical to reduce token usage.

ResearchPal is a local TypeScript application. The [ECC guide](docs/ECC.md) maps development tasks to the relevant guidance in the requested ECC repository.

- Use the existing TypeScript stack for the reader, server, tests and sample generator. The server uses native Node.js type stripping.
- Reproduce changes through a public behavior. Use Vitest for contracts and HTTP behavior, and Playwright for real PDF text selection and the reading workflow.
- Preserve the local reading boundary. Keep PDF bytes in the browser and keep credentials out of persistent storage, logs, exported notes and test fixtures.
- Use only synthetic keys and controlled responses in tests. The Playwright test preload replaces external provider calls.
- Run `npm run check` for end-to-end verification. The project scripts and local run instructions are in [README.md](README.md).
