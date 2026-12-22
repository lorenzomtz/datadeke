# Coding Standards

Review-only judgement calls that tooling cannot fully enforce. Tool-enforced rules (types, tests, formatting) stay with their tools. Use the domain vocabulary in `GLOSSARY.md` and the design-system reference in `docs/design-system.md`.

## Reuse shared primitives

- Use shared primitives from `src/components/ui` (`Card`, `Button`, `Chip`, `StatePanel`, `Badge`, `DataTable`, etc.) instead of creating Page-local copies of buttons, cards, badges, tables, controls, or state panels.
- When a Page needs a missing pattern, extend the shared primitive or add a reusable one before adding Page-local markup/styles. Keep Page-local styles exceptional and specific to layout, not a parallel component system.
- Keep provider and status presentation on shared primitives and provider/status tokens so Pages stay consistent.

## Keep Glacier tokens in one source

- Design tokens live only in `src/styles/tokens.css`. Do not hard-code duplicate palette, spacing, radius, shadow, motion, chart-series, provider-badge, or state colours elsewhere.
- Consume tokens through the `--dd-*` custom properties. Put shared primitive styles in `src/styles/ui.css` and shell/Page layout styles in `src/styles/global.css`; do not introduce alternate themes.
- When a token changes, update `src/styles/tokens.test.ts` and keep token documentation aligned. Extend the existing token source instead of defining a Page-local token.

## Define complete interaction states

- Every new interactive control defines visible `:focus-visible`, `:hover`, `:active`, and `:disabled`/inactive states, using shared focus-ring and state tokens. Do not ship controls with only a default state.
- Respect `prefers-reduced-motion` for transitions, animations, and loading indicators; never make motion the only feedback.
- Use native semantics and accessible labels/attributes (for example `aria-pressed`, labelled radio groups, and `aria-current`), and keep keyboard behavior intact. Charts and status indicators must not rely on colour alone.
- Implement states in shared primitives so Pages inherit them rather than re-declaring interaction states per Page.

## Keep documentation claims verified

- Documentation and comments must match verified behavior in code, tests, configuration, or CLI output. Do not describe planned flags, endpoints, environment variables, Provider statuses, Capabilities, or workflows as already existing.
- Update docs, examples, and commands in the same change when behavior or contracts change; every command/example should be runnable and contain no credentials.
- Link to canonical docs instead of duplicating token tables, component docs, or provider matrices. If a claim cannot be verified, qualify it as planned or remove it.
