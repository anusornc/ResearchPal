# Design

## Source of truth

Active for the reader and first-use flow, reviewed 2026-12-28. The reader and resume screenshots in `docs/`, `src/styles.css`, `src/responsive.css`, `src/components/ResumePaper.tsx` and the privacy section of `README.md` establish the existing patterns.

## Brand

ResearchPal is a quiet study tool. Keep the book mark, clear headings and green actions. Explain when data leaves the device and avoid unsupported privacy promises.

## Product goals

Help readers review terms once, open a paper and find their saved place. Returning readers should see their reading workflow immediately. An account, payment and AI setup are outside the first-use flow.

## Personas and jobs

Students and researchers read English and Thai papers on laptops or phones. Some work on confidential papers, share a computer or cannot keep browser storage.

## Information architecture

Before opening a PDF, offer English and Thai terms, privacy information, the original license and a commercial inquiry link. After agreement, enter the requested sample, library or current paper. Keep these documents reachable from the reader, resume screen and AI settings.

## Design principles

Separate agreeing to the software license from sending a passage. Make declining reversible. Preserve the paper, notes and reading position during review.

## Visual language

Reuse Inter, system Thai fonts, ink, green and mint from `src/styles.css`. Use a light surface, softly rounded corners, restrained shadows and a single illustrated paper on larger screens. Allow extra line height for Thai. Keep the reading surface free from promotional panels.

## Components

Reuse the brand, primary and secondary buttons, Lucide icons and native dialogs. Scope first-use layout, document navigation and language switching to the legal components.

## Accessibility

Aim for WCAG AA contrast. Use visible keyboard focus, named controls, native checkbox and dialog semantics, language attributes and scrollable text. Keep the illustration decorative. No animation is needed.

## Responsive behavior

Use two columns when space permits and a single scrollable flow on phones. Prioritize the consent controls over the illustration. Check 320px width, short landscape windows, long translations and zoom. Avoid hover-only actions.

## Interaction states

Begin unchecked. Allow review before acceptance, a clear decline state and a return path. Show when acceptance cannot be saved. Bundle the terms so a slow or unavailable provider never blocks local reading.

## Content voice

Use direct, specific labels and plain examples. Name the provider where sharing happens. Mark translated explanations as guidance and keep the official license text intact.

## Implementation constraints

Use the existing React and TypeScript stack. Mount the reader only after acceptance. Verify fresh visits, returning readers and offline behavior in Playwright, with synthetic keys only.

## Open questions

A future hosted or paid edition will need its own agreement and account flow. This screen covers the local reader.
