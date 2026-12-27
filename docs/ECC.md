# Using ECC with ResearchPal

[ECC in the requested repository](https://github.com/anusornc/ECC) supplies workflows for coding assistants. ResearchPal uses its development guidance. At runtime, [PDF.js](https://mozilla.github.io/pdf.js/) displays the paper and the TypeScript server sends an excerpt to the provider chosen by the reader. No ECC installation, coding-agent session or developer API key is needed to use the reader.

## Which parts apply here?

| Guidance in the repository | How to apply it in ResearchPal |
| --- | --- |
| [TypeScript coding style](https://github.com/anusornc/ECC/blob/main/rules/typescript/coding-style.md) | Define a shared request type and validate untrusted input at the server boundary. |
| [Test-driven workflow](https://github.com/anusornc/ECC/blob/main/skills/tdd-workflow/SKILL.md) | Reproduce one user-visible behavior in a failing test, then implement that behavior and rerun the test. |
| [TypeScript testing](https://github.com/anusornc/ECC/blob/main/rules/typescript/testing.md) and [browser testing](https://github.com/anusornc/ECC/blob/main/skills/e2e-testing/SKILL.md) | Use Playwright against a locally generated PDF. Exercise text selection, zoom, reopening, auto-explain, errors and exports. |
| [Security review](https://github.com/anusornc/ECC/blob/main/skills/security-review/SKILL.md) | Trace the key and document data from the dialog to the provider. Review allowed hosts, request limits, saved fields and responses. |
| [Verification workflow](https://github.com/anusornc/ECC/blob/main/skills/verification-loop/SKILL.md) | Run `npm run check`. Report which tests ran, what was simulated and any remaining gaps. |

The project-specific instructions in [AGENTS.md](../AGENTS.md) make that workflow available to a coding assistant in this folder. They do not change global hooks or credentials.

## Example task for Codex

> Add another provider to ResearchPal using the existing TypeScript adapter pattern. Start with a failing adapter test using a synthetic response. Keep the destination fixed on the server, make sure changing providers clears the key, and exercise the browser-to-server path using the Playwright provider fixture. Run npm run check and report any limitations.

For that task, start in `src/shared/contracts.ts`, `server/providers.ts` and `tests/providers.test.ts`. Extend `tests/e2e/fixture-provider.ts` so that an unintended external request fails the test. No document upload endpoint is involved.

## Optional Codex plugin

If you want the full ECC skill catalog in Codex, the [repository's Codex section](https://github.com/anusornc/ECC#codex-app-and-cli) points to the upstream marketplace. Its documented native setup is shown below for reference.

```sh
codex plugin marketplace add affaan-m/ECC
codex plugin add ecc@ecc
codex plugin list --json
```

These commands change your Codex environment. They have not been run for this project. Review the plugin and any hook trust prompts before enabling them. Do not combine the native plugin with the legacy configuration sync in the same Codex home. The project works independently of both.

Inside a configured Codex installation, use `$configure-ecc` for the plugin's setup. The provider selected there controls the development assistant. The provider selected in **ResearchPal → AI settings** controls paper explanations.
