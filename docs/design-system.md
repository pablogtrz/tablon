# Tablon design system

Dark-only v0.1. Svelte 5 + TypeScript + Vite + Tailwind CSS v4 + shadcn-svelte.

Tokens and base styles live in `frontend/src/app.css`. This file explains how to use them. Change both together.

## Where things live

| Path | Purpose |
|---|---|
| `frontend/src/app.css` | Tokens, shadcn bridge, base styles, glass/focus utilities. |
| `frontend/src/lib/components/tablon/` | StatusCell, PriorityBadge, Select, MarkdownRenderer, MarkdownEditor, IssueId, IdChip, AgentChip, IssueTable, BoardCard, IssueBoard, IssueStatusCounts, BlockedHint, EpicList, LogoPicker, GradientMaker, EmojiPicker, ProjectNav, CommentsSection, CommentItem, CodeBlockDialog, LiveIndicator. |
| `frontend/src/lib/components/ui/` | shadcn-svelte components, added on demand. |
| `frontend/src/lib/utils.ts` | `cn()` helper. |
| `frontend/src/lib/types.ts` | Status/priority unions, labels and tones. |
| `frontend/src/lib/meta.ts` | Status/priority icons, tones and select options. |
| `frontend/src/lib/issue-grouping.ts` | List grouping by none, epic, status or agent. |
| `frontend/src/lib/blocking.ts` | Blocked-issue helpers and `Blocked by` labels. |
| `frontend/src/lib/preferences.ts` | Typed, best-effort localStorage preferences. |
| `frontend/src/lib/emoji.ts` | Emoji categories, labels and grapheme helper for `EmojiPicker`. |
| `frontend/src/lib/logo.ts` | Shared custom-gradient helpers for logo previews and pickers. |
| `frontend/public/fonts/roboto-mono/OFL.txt` | Bundled Roboto Mono font license. |
| `frontend/src/lib/confetti.ts` | One-shot canvas completion burst; reduced motion is a no-op. |
| `frontend/src/lib/markdown.ts` | Markdown render, sanitization, code block affordances and task toggling. |
| `frontend/src/lib/editor-theme.ts` | CodeMirror theme and custom Markdown decorations. |
| `frontend/components.json` | shadcn-svelte config. |

Do not create a parallel style folder.

## Rules

1. Accent is `#FFA443`. Use it only for brand, primary actions, active indices/icons, focus and progress. Never for workflow status.
2. No left color accent bars. Active nav uses a neutral surface + amber index/icon.
3. Glass only on large surfaces: app shell, sheets, project cards, dialogs, toasts. Chips and badges are flat.
4. Issue status is a tinted status cell with icon + label. Priority is a soft tone-tinted icon + label badge. No colored borders, glows or colored-only signals.
5. Canonical issue statuses: Backlog, Todo, In Progress, In Review, Done, Canceled. API slugs: `backlog`, `todo`, `in-progress`, `in-review`, `done`, `canceled`.
6. Epic statuses: Backlog, In Progress, Done. API slugs: `backlog`, `in-progress`, `done`.
7. Project statuses: Planning, Active, Archived, Done. Tones: Planning `--status-backlog`, Active `--status-progress`, Done `--status-done`, Archived `--text-3`.
8. Done is green. Amber is brand/action. Cyan is agent. Red is only Urgent, destructive actions, errors and the documented blocked-issue surface/hint exception. Blocked state is never a workflow status and never uses a colored border or glow.
9. Fewer elements per screen. No stat strips or activity feeds in the main shell.
10. Dark only. No light theme in v0.1.
11. No React, Radix, dnd-kit, TanStack, date-fns or similar in the Svelte app.
12. Use `Select.svelte` for status/priority controls. It relies on native `appearance: base-select` with a plain native fallback. Inline list status cells use the `status-select` variant: a status-tinted pill at `--status-cell-w` with the accessible name `Status for <ID>`. It is 26px on fine pointers, 40px on `(pointer: coarse)` and 30px in the native fallback; the picker chevron is omitted so the fixed width never clips the label. The status picker is not constrained to the pill width: it sizes to its option content (`width: max-content`, minimum `max(anchor-size(width), 11rem)`, maximum `min(20rem, calc(100vw - 16px))`) so every option label is never truncated and the menu can extend beyond the status column, capped to the viewport; other rich-select pickers keep the anchor width.
13. Issue descriptions render Markdown through `MarkdownRenderer`. External images are https-only; GFM tables and task lists are supported; raw HTML is stripped.
14. Icons use Lucide via `@lucide/svelte`, imported per icon. Primary actions carry icon + label; compact secondary actions are icon-only with an accessible name.
15. Interactive controls use `cursor: pointer`; disabled controls use `cursor: not-allowed`.

## Color

- Canvas: `--bg`, elevated `--bg-2`, surfaces `--surface-1/2/3`, borders `--border` / `--border-strong`, text `--text` / `--text-2` / `--text-3`.
- Brand: `--brand`, `--brand-hover`, `--brand-active`, `--brand-contrast`, `--brand-soft`, `--brand-line`, `--ring`.
- Semantic: `--status-*`, `--status-*-soft`, `--priority-*`, `--priority-*-soft`, `--epic-done-bg`, `--epic-done-border`, `--agent`, `--danger`, `--blocked-bg`, `--blocked-bg-hover`, `--blocked-text`. Values live in `app.css`.
- Blocked issues: rows and cards use `--blocked-bg` (hover `--blocked-bg-hover`) with the `Blocked by <ID>` hint in `--blocked-text`; the icon and text carry the meaning, never the tint alone. Over `--bg` the surface composites to a muted dark red; `--blocked-text` is >7:1 and body `--text` / `--text-2` stay ≥4.5:1. No colored borders or glows.
- `--accent` in shadcn is a hover surface, not the brand. Use `--brand` / `bg-primary`.
- Body text ≥ 4.5:1 on its surface. Amber fills use dark ink.
- Text selection uses the brand at 32% opacity and keeps `--text` (editor: brand mix with `--text`) so selected text stays readable. The CodeMirror caret uses `--text`; never a raw blue selection or black caret on the dark surface.

## Type

- Inter Variable, 14px base, line-height 1.55.
- Brand wordmark: lowercase `tablon` in Roboto Mono (`font-brand`, `--brand-font`), 15px medium. Use it only for the banner; body and UI labels stay Inter.
- Roboto Mono is self-hosted through Fontsource under the SIL Open Font License 1.1; the bundled license is `frontend/public/fonts/roboto-mono/OFL.txt`.
- Three sizes per view maximum. Weight before size.
- Sentence case for titles, labels and buttons. No all-caps labels.
- Mono only for the brand wordmark, IDs, branches, URLs, CLI and tabular data.
- Lucide outline icons, 1.6px stroke, when a component needs icons.

## Space, shape, glass

- 4px spacing base. Controls 36px; small 30px; large 42px; mobile target 40px.
- Status cells use `--status-cell-w` (104px) so every status badge has one fixed width; never `w-full`. Badges are 26px tall on fine pointers and 40px on `(pointer: coarse)` to keep the touch target. The inline status editor is the same pill rendered as a native select, so width matches and heights stay identical on `base-select` browsers (30px in the native fallback).
- Radii: 6 / 8 / 10 / 12 / 16 / 20 / 28 / full. Controls 8-10, cards 12-20, dialogs 16.
- Glass: white 6.5% → 2.2%, 1px border, `blur(20px) saturate(140%)`, inset top highlight.
- Blur only on large surfaces. Cap at two blurred layers per screen; never blur scrolling lists.
- Ambient: near-black base + amber glow top-right + cool slate glow left + grain. Fixed decoration.
- Project logo: curated gradient tile by default, or a custom two-stop gradient from `GradientMaker`; an emoji sits on top. The eight curated pairs live in `app.css` in this order: amber, blue, violet, green, cyan, yellow, slate, indigo. Use `LogoPicker` for both curated and custom; custom colours are project data, not theme tokens.

## Layout

- Desktop sidebar 248px; tablet rail 64px; mobile off-canvas drawer. Content max 1360px.
- Sidebar: brand, workspace views, a Projects disclosure listing each project with its logo/emoji, then Settings. The disclosure is open by default on Projects routes and collapses on Settings; the Projects link and the chevron are separate controls. Keep agent/idle detail out of the default sidebar.
- Top bar: breadcrumb, one live/SSE state, one primary action (`New issue`). The shell shows one quiet `LiveIndicator` (connecting, live, offline, token required) while a project stream is active.
- Project header: logo, title, status icon + label, one quiet meta line. Issue lists lead with a split ID (muted project prefix, highlighted number), tinted status cell, priority badge, then title.
- List: flat rows on the page surface, no glass panel. `Group by` supports None, Epic, Status and Agent; group headers are quiet full-width bands with icon, label and count. Persist the choice in localStorage. Every grouped header is a `<button type="button">` inside the group `<h3>` with a chevron that rotates when expanded, `aria-expanded`, and `aria-controls` pointing at the group body id; count and pin stay visible siblings outside the heading. Collapsing hides the body (desktop table and stacked mobile list) with the `hidden` attribute without remounting it, keeps focus on the toggle, and works with Enter/Space, a visible focus ring, pointer cursor, 40px coarse target and reduced-motion-safe chevron transition. Collapsed state persists per project identifier and grouping mode in localStorage as `list.collapsedGroups.<projectRef>.<groupBy>` holding a JSON array of stable group keys (`todo`, epic id, `no-epic`, agent id, `unassigned`); stale keys are ignored without pruning, and `None` grouping has no toggles. Below `sm` (<640px), grouped sections keep flat rows on the page surface under a rounded `--surface-1` header strip with a 1px border and 10px horizontal padding; groups have 20px gaps, expanded bodies sit 4px below the strip, and collapsed groups leave the header strip alone. At `sm` and above the header strip resets to the quiet full-width header layout with a single bottom divider and the 24px section gap; no glass, existing tokens only. In Epic grouping each epic header carries an icon-only pin (24px, 40px on coarse pointers) with `aria-pressed` and a filled/outline glyph, so state never relies on colour alone. Pinned epics sort above unpinned ones. Multiple epics can be pinned; they keep the epic list's relative order, never click order. Pins are stored per project identifier in localStorage, are epic-only, and the `No epic` bucket is never pinnable. Empty groups, pinned or not, stay hidden. Blocked rows use the `--blocked-bg` / `--blocked-bg-hover` surface and show a `Blocked by <ID>` hint (Ban icon + text; multiple blockers show the first ID + `+N` with the full list for assistive tech and in `title`) below the title on desktop and mobile. The hint is non-interactive and never intercepts row navigation.
- Board: four exact columns `Todo`, `In Progress`, `In Review`, `Done`; counts in headers. Backlog can be shown as an optional fifth column via a labelled checkbox persisted in localStorage; Canceled stays reachable from the card move menu. Cards show split ID, title, priority and one owner/category at most. Done previews the first 10 cards with `See all` / `Show less`. No glass on cards or scrolling columns. Blocked cards keep the neutral border, switch to the `--blocked-bg` / `--blocked-bg-hover` surface and show the same `Blocked by <ID>` hint below the metadata row.
- Board: four exact columns `Todo`, `In Progress`, `In Review`, `Done`; counts in headers. Backlog can be shown as an optional fifth column via a labelled checkbox persisted in localStorage; Canceled stays reachable from the card move menu. Cards show split ID, title, priority and one owner/category at most. Done previews the first 10 cards with `See all` / `Show less`. No glass on cards or scrolling columns.
- Epics: 1-column mobile, 2-column desktop. Card shows title, updated time, large tinted status, plain 2-line description excerpt, a prominent done/total and percentage, an 8px native `<progress>` rail, and number-first task counts per status (one labelled number stack per status, no split bar). Done epics recede with a desaturated green-tinted surface and muted text while the green status badge and fill stay as the done cue. The card has a single stretched title link and no actions; Edit/Delete live in the epic detail view, which also renders the full Markdown description and task table.
- Mobile: board snaps horizontally and exposes the move menu; tables stack; drawer nav. The emoji picker is a bottom sheet below 640px and an anchored popover above it.

## Components

- Buttons: primary amber fill + dark ink; secondary flat + border; ghost text; danger red tint. One primary action per view. Loading keeps its label. Icon + label for primary actions; icon-only secondary actions need `aria-label`.
- Inputs: 36px, 10px radius, `surface-1`, visible labels, amber focus ring.
- Status/priority: use `StatusCell`, `PriorityBadge`, `ProjectStatusBadge`, `EpicStatusBadge`. Use `Select` for status/priority controls. Do not recreate their CSS inline. Status cells keep a fixed `--status-cell-w` width across every status and cell; the label truncates only as a safety net. In list views the status cell is a `Select.status-select` pill that saves on change with an optimistic patch, reverts and announces politely on failure, and returns focus to the same issue's pill. Its open picker sizes to its option labels (at least `max(anchor-size(width), 11rem)`, capped by `min(20rem, calc(100vw - 16px))`) so all six status labels render untruncated and the menu can overflow the status column without causing page overflow; other rich-select pickers keep the anchor width. Priority badges are 26px with a soft tone background, tone icon and tone text; keep the label.
- Cards: glass only for large items; project and epic cards use 20px padding with 16–24px between header, description and progress groups. Project card: logo, name, ID, status icon + label, an 8px progress rail, a prominent done/total and epic count, updated time. Epic card: as described under Layout, with a single stretched title link and no edit/delete controls.
- Progress: use native `<progress class="tablon-progress">` with an accessible label. The rail is `--progress-h` (8px); amber fill is the default, Done epic/project fills use `--status-done`, and value changes animate except under reduced motion.
- Status counts: use `IssueStatusCounts` for epic cards and epic detail. It renders one label-above-number stack per present status with a tone dot; do not recreate a split status bar.
- Project identity: use `LogoPicker` for the eight approved gradient pairs or a custom gradient, and `EmojiPicker` for the optional emoji. `LogoPicker` keeps the custom maker behind a ninth Custom option and uses native radios. `EmojiPicker` is a searchable, categorised grid with recents, a custom emoji input and `aria-pressed` selection; it opens as a bottom sheet below 640px. Selection is never conveyed by colour alone.
- Issue detail: the main title/description column sits directly on the page canvas with no glass shell; only the properties and comment items use quiet surface panels. Properties includes a `Blocked by` list: each blocker row uses the `--blocked-bg` surface, a `Ban` icon in `--blocked-text`, a link to the blocker detail (split ID + truncated title) and a separate remove `X` button (`aria-label="Remove blocker <ID>"`, 24px fine / 40px coarse) that is never nested in the link. An `Add blocker` `Select` lists same-project issues excluding the current issue and existing blockers; controls disable while saving, failures render an inline `role="alert"` box (`data-blocker-error`) while the blockers stay unchanged, cycles are rejected by the server, and focus returns to the add control after add or remove. Empty state reads `Not blocked.`
- Markdown: `MarkdownRenderer` for read mode and preview; `MarkdownEditor` for editing. Task checkboxes toggle the source; https images, tables and task lists are allowed; malformed HTML is sanitized. Unordered lists show `disc` / `circle` / `square` by depth and ordered lists `decimal` / `lower-alpha` / `lower-roman`; markers inherit body text color with no separate token, and task lists stay marker-less with checkboxes.
- Editor: CodeMirror 6 core with custom Markdown decorations. No textarea editing surface. Headings, emphasis, inline code, links, lists and fenced blocks are styled in source while the Markdown markers stay visible. Keep the editor in the lazy IssueView chunk. The drawn caret and focused selection follow the Color rule above, including in comment editors.
- Code blocks: insert through `CodeBlockDialog` with an optional language. Rendered blocks get a language header and Copy action. No language-specific syntax highlighting in v0.1.
- Issue identity copy: `CopyIdButton` sits 8px beside the ID in list tables, stacked mobile rows and the issue detail header. It is an icon-only 24px target (40px on coarse pointers) that copies only the identifier, swaps Copy→Check for about 1.6s, announces politely and never navigates the row. The ID text stays plain and selectable.
- Comments: full-width section on issue detail, chronological, agent chip or `Local`, edited marker, inline Markdown edit, confirm delete, compact composer.
- Board interactions: native HTML5 drag on desktop; every card also has a 40px move menu with all six statuses; `Alt+ArrowLeft/Right` moves across visible columns and restores focus.
- Native dialog: `<dialog>` with `showModal()`, accessible name, `closedby="any"`, `<form method="dialog">`. No manual focus trap or Esc handler. Visible close button. Entry motion uses `@starting-style`, `transition-behavior: allow-discrete` and `overlay`.
- Tables: region + `tabindex="0"` + caption; flat surface with row hover, no card shell; stacked divided rows below 640px.
- Toasts: bottom-right, polite live region, keyboard-focusable close, pause on hover/focus.
- Skeletons: match final layout; shimmer only when reduced motion is not requested.

## Motion

- Durations: 120 / 180 / 240 / 320ms. Standard `cubic-bezier(.2,.8,.2,1)`, enter `cubic-bezier(.16,1,.3,1)`.
- Animate opacity and transform only. No decorative loops or scroll-jacking.
- One exception for completion feedback: moving an issue to Done on the board may fire a one-shot canvas confetti burst (~1.2s, pointer-events none, aria-hidden). It is skipped entirely when reduced motion is requested.
- Route content enters with a 6px/180ms fade-slide. Project tab panels stay mounted and keep grouping, pins, filters, the current rows and focus, so switching between Issues, Board and Epics does not remount content or replay entry motion. The window scroll is never explicitly reset, but a shorter target panel can clamp it. Dialogs, drawers and select pickers use top-layer entry motion.
- After route changes, scroll to the top and focus the new page heading/region.
- Reduced motion: remove spatial transforms, shorten fades, keep color transitions. Never apply a global `animation-duration: .01ms` reset.

## Accessibility

- Focus-visible: amber ring, 2px offset, always visible.
- Status and priority: icon or glyph plus label; never color alone. Status cells and priority badges add soft tinted backgrounds.
- 40px mobile targets (24px minimum for secondary dismiss controls); 8px between actions.
- Native dialog handles focus, Esc and return-to-invoker.
- Tables and Markdown tables expose a region, caption/label and keyboard scrolling.
- Custom selects use the native select keyboard contract; unsupported browsers get the native picker.
- SSE updates use a polite live region; do not block the UI when the stream is unavailable. Announce issue/comment changes only while the document is visible.
- Returning to a browser tab or switching project tabs reconciles in the background: no skeleton, no scroll or focus reset, no announcement. A visibility return always reconciles the active tab silently (events may have been missed); inactive tabs are marked stale and refreshed when selected. A tab switch skips the request when the target tab is loaded and synced within the last five seconds.
- CodeMirror content is labelled (`aria-label`) and keyboard operable. Copy feedback uses a polite status, not a toast.
- Copy actions keep a stable accessible name (`Copy issue id <ID>`), keep focus on the control, and announce success or failure through a polite status. The button is never nested in a link.

## Svelte 5

- Use `$props()`, `$state()`, `$derived()`, `$effect()`. No stores for local component state.
- `$lib` is aliased in `vite.config.ts` and `tsconfig.app.json`.
- Keep classes static for Tailwind scanning; use `cn()` for variants.
- Custom primitives live in `$lib/components/tablon`; generic UI in `$lib/components/ui`.

## Review checklist

- [ ] Accent is `#FFA443`; no ad-hoc UI colours, gradients or shadows. Curated logo gradients use the approved palette; custom gradients are project data entered through `GradientMaker`.
- [ ] The banner wordmark is lowercase `tablon` in Roboto Mono; body and UI labels remain Inter.
- [ ] No left color accent bar.
- [ ] Glass only on large surfaces; chips and badges flat.
- [ ] Issue status uses a tinted status cell with icon + label; priority uses a soft tinted icon + label badge.
- [ ] Blocked list rows and board cards use the `--blocked-bg` / `--blocked-bg-hover` surface with a `Blocked by <ID>` hint (Ban icon + text, full list for assistive tech), `data-blocked="true"`, no colored border/glow and no color-only signal; unblocked rows/cards are unchanged.
- [ ] Issue detail's Properties lists blockers with linked IDs + titles, separate remove buttons (`aria-label="Remove blocker <ID>"`, 24/40px), an `Add blocker` Select, disabled saving state, inline `role="alert"` on failure (blockers unchanged) and focus returns to the add control after add/remove.
- [ ] Status badges share `--status-cell-w` in every viewport and cell; the cell never stretches the badge and no label is clipped.
- [ ] Status/priority selects use `Select` and keep visible labels. Inline list status pills are keyboard operable, labelled `Status for <ID>`, keep focus after a change, and announce failures politely.
- [ ] The inline status pill matches the badge width and pointer heights; a failed save reverts the cell without moving the layout.
- [ ] The open list status picker sizes to its option labels (viewport-capped) and may extend beyond the status column while the pill stays `--status-cell-w`; all status labels are visible and the page has no horizontal overflow.
- [ ] Issue IDs render as plain split text: muted project prefix, highlighted number.
- [ ] Issue IDs in list tables, stacked rows and issue detail have an adjacent copy button that copies only the identifier, swaps to Check and does not navigate.
- [ ] List grouping, the optional Backlog column and the Done preview keep localStorage preferences and remain keyboard accessible.
- [ ] Epic pins are keyboard operable, expose `aria-pressed`, sort pinned epics first in epic order, persist per project in localStorage and never render an empty pinned header.
- [ ] Grouped list headers are buttons inside the `<h3>` with `aria-expanded`/`aria-controls`, keep the count and pin visible, hide collapsed bodies with `hidden`, persist per project and grouping mode in localStorage, ignore stale keys without pruning and remove the chevron transition under reduced motion.
- [ ] Below `sm`, grouped list rows stay flat on the page surface under a rounded `--surface-1` header strip; groups have at least 16px gaps, collapsed groups leave just the strip, and at `sm+` the strip resets to the quiet full-width header (no glass, existing tokens only).
- [ ] Project and browser tab switches preserve grouping, pins, filters and focus without skeletons or remounts; SSE events and reconnects reconcile silently, and tab switches skip tabs synced in the last five seconds.
- [ ] Epic cards and epic detail show a prominent done/total, a `tablon-progress` rail and `IssueStatusCounts`; no split status bar remains.
- [ ] Done epic cards are visibly muted; epic cards have no actions, while the detail view owns Edit/Delete.
- [ ] Project cards use the same progress rail and prominent done/total; project create/settings expose `LogoPicker` (curated or custom) and `EmojiPicker`.
- [ ] The emoji picker searches, remembers recents, supports custom emoji, closes on Esc/light dismiss, and becomes a bottom sheet on mobile.
- [ ] The Projects disclosure is open on Projects routes, collapses on Settings, lists logo/emoji rows and marks the active project with `aria-current`.
- [ ] Issue detail's main column has no glass shell; properties and comments keep their surface panels.
- [ ] Markdown descriptions sanitize HTML, allow https images, and support tables and task lists.
- [ ] Markdown list markers render by depth, task lists stay marker-less, and the editor caret and selection are readable on the dark surface.
- [ ] Route entry/top-layer motion respects reduced motion and focus moves to the new heading.
- [ ] One primary action per view; fewer elements than the last pass.
- [ ] 360, 390 and 768px checked; no horizontal overflow.
- [ ] Tables stack below 640px; dialogs use native `<dialog>`.
- [ ] Board has four default columns, optional Backlog, native drag, a keyboard/menu alternative and no horizontal page overflow. Done previews 10 cards.
- [ ] Comments are chronological, sanitized, editable and deletable with focus restoration.
- [ ] Editing uses CodeMirror, not a textarea; headings and code fences are visually distinct without hiding Markdown markers.
- [ ] Code blocks expose a language header and keyboard-accessible Copy action.
- [ ] Focus, labels, keyboard path and reduced motion checked.
- [ ] UI text uses canonical labels and sentence case.
- [ ] Interactive controls show pointer cursor; disabled controls show not-allowed.

## Changing the system

Change `frontend/src/app.css` and this file together. A new value without a token and a documented rule is a regression.
