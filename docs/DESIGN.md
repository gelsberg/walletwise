# Design system

**Direction: "plum & coral".** A warm, friendly finance dashboard: blush canvas, soft cream cards with large radii (16–24px) and plum-tinted shadows, a floating **deep plum** sidebar, one plum-gradient **statement card** per screen, and **coral** as the warm highlight. Pastel tints (coral, sage, lilac) mark feature cards and chips. Headings and headline figures use **Manrope** (bold/extra-bold); body and UI text use **Geist**. Buttons, chips, tabs and the month picker are pills. Green / amber / red stay reserved for status.

### Brand

- **Name:** Walletwise (renamed from SalaryWise on 2026-12-08; internal identifiers such as the database name, package names and `sw-*` storage keys were kept).
- **Wordmark:** "Walletwi**$**e", rendered by `Wordmark` in `components/brand.tsx`: Fraunces Variable at weight 800 with `SOFT 100, WONK 1`. The "s" is a `$` in `--brand-green` (`#13965F` light, `#34D399` dark, `#5EE3A1` on plum). Screen readers hear "Walletwise".
- **Mark:** `public/favicon.svg` is a plum squircle holding a ribbon "W". Its strokes fade from coral (left) through a darker fold and pale peach, and the last stroke rises into a green arrow that matches the green "$" in the wordmark. Based on a sketch the user supplied. The PWA and Apple touch icons are rendered from it. `BrandMark` and `Logo` use it everywhere.
- **Sign-in panel:** the plum right-hand panel on sign-in, register and password pages shows the headline above `AuthIllustration` (`features/auth/auth-illustration.tsx`). It's a hand-drawn SVG of a man planning his month on a whiteboard, in the chart palette, and it shrinks to fit shorter screens.
- **Legal pages:** `/privacy`, `/cookies` and `/contact` are public. Their contact details live in `src/lib/site.ts`. `SiteFooter` links them from the landing page, sign-in pages and policy pages. Inside the app they're reached from Settings › Privacy & AI and the command menu, not the shell.

| Role | Light | Dark |
| --- | --- | --- |
| Primary (`primary`, `brand`) — main buttons | `#5E1F50` plum | `#F4A585` coral |
| Accent (`iris-strong`) — links, focus, emphasis | `#8A2F78` | `#E49AC9` |
| Accent wash (`iris-soft`) | `#F8E9F1` | `#2F1530` |
| Peach on plum (`iris`) | `#F9B296` | `#F9B296` |
| Background (`background`, `canvas`) | `#FAF3EF` | `#160A14` |
| Cards (`card`) | `#FFFCFA` | `#1E101B` |
| Sidebar (`sidebar-from` → `sidebar-to`) | `#4F1846` → `#2C0C27` | `#2A1026` → `#170914` |
| Border (`border`) | `#EEDFD8` | `#33202F` |
| Main text (`foreground`) | `#2B1426` | `#F7EAF1` |
| Secondary text (`muted-foreground`) | `#7B6573` | `#B39AA9` |
| Tints (`coral-soft` / `sage-soft` / `lilac-soft`) | `#FDE8DE` / `#E7F1E9` / `#F1E7F8` | `#3A1C1A` / `#142A1E` / `#2A1838` |
| Good / warning / danger | `#13965F` / `#D97706` / `#D23B3B` | `#34D399` / `#FBBF24` / `#F87171` |

All text pairs above meet WCAG AA (body text ≥ 4.5:1). Legacy token names (`brand`, `iris*`) are kept so components did not need renaming.

### Layout rules (what keeps screens aligned)

- **Page header:** title (24px, `leading-9`) left, actions right on the *same 36px row*; the month picker always lives in the header actions, next to any view switch (Portfolio and Reports: picker + Monthly / Annual, and on Annual it becomes `YearPicker`; Simulator: picker + Budget scenario / Savings projection). Its label opens a year stepper + 12-month grid, so any month of any year is two clicks away; the arrows step one month. View switches such as Monthly / Annual are header actions too, never a separate row above the content.
- **Cards:** `rounded-2xl`, `shadow-card`, `px-5` content padding everywhere; `CardTitle` and `ChartCard` take an optional leading plum icon. Card-header links use `variant="inline"`, which is forced to `px-0` at any size so they sit flush with the card edge.
- **Tables in cards** run edge to edge (`CardContent className="p-0"`); first/last cells take `pl-5`/`pr-5`, so column text lines up with the card title. Headers are sentence case, not uppercase.
- **KPIs:** label → figure → hint, left-aligned; `StatCard` draws an optional icon chip and `emphasis` gives a lilac card with a plum figure.
- **Progress rows:** fixed-width status label so every bar in a list has the same length.
- **Sidebar:** floating deep-plum panel (240px, inset 12px, `rounded-3xl`), 40px rows, small uppercase group labels, a "Smart insights → Explore AI" promo, and the account menu at its foot.
- **Dashboard:** salary statement card (salary · allocated / left to spend · a spending-pace bar at its foot: share of the expense budget spent, with a white "today" marker; amber when ahead of the month, red when over budget) + monthly cashflow · month KPIs · budget breakdown donut + savings goal (sage) · recent transactions + key insight (coral) · planned vs actual + savings chart · trends.

## Tokens & theming (`apps/web/src/index.css`)

- Every colour is a CSS variable defined in `:root` and overridden in `.dark`. Tailwind's `slate`, `sky`, `red`, `amber` and `emerald` ramps are mapped to variables too (inverted in dark mode), so utilities like `bg-red-50 text-red-700` stay readable in both themes without `dark:` variants.
- `iris` (`#F9B296`) is the peach tint used on plum surfaces in both modes; `iris-strong` is the text-safe plum accent on cards.
- `.brand-surface` — the plum-gradient statement surface with a soft coral glow (dashboard salary card, auth panel, landing bands); text on it is white in both themes. `.sidebar-surface` — the plum sidebar gradient. `.tint-sage` / `.tint-coral` / `.tint-lilac` — pastel feature cards. These live in `@layer components` so Tailwind utilities (e.g. `fixed`, `hidden`) still override them. `.figure` — Manrope bold figures for headline money values.
- Theme is `light` or `dark` only (no "system" option; light is the default). It lives in `localStorage` (`sw-theme`) via `lib/theme.ts`; `ThemeToggle` is a single button that switches between the two. `public/theme-init.js` applies it before first paint (an external file so the CSP's `script-src 'self'` stays strict). `ThemeToggle` sits in the app top bar, landing nav and auth pages.
- Buttons are pills: `default` (plum, the main CTA), `accent` (white — for plum surfaces), `outline`, `secondary`, `ghost`, `link`, and `inline` (card-header "View all →" links with no padding, so they align with the card edge).
- Chart series — fixed order, **colour follows the entity on every screen** (light / dark):
  - slot 1 `#8A2F78` / `#B45AA1` — income / planned (plum)
  - slot 2 `#E2683F` / `#E8744A` — expenses / actual (coral)
  - slot 3 `#2C78D8` / `#4A8BE0` — savings (blue)
  - slot 4 `#2F9466` / `#2FA073` — investments (green)
  Validated with the dataviz palette checks on the pairs that share a chart (income + expenses + savings on Portfolio; savings + investments on the dashboard; savings + planned in the simulator): lightness band, chroma floor, CVD ΔE ≥ 8, normal-vision ΔE ≥ 15, contrast ≥ 3:1, in both modes. Coral and green never share a chart — they fail protan separation, so keep it that way. Re-run the validator if a slot changes. Every chart keeps its legend, hover tooltips and a table view (Chart/Table toggle).

## Chart rules

All chart components live in `apps/web/src/components/charts/charts.tsx`; every chart sits in a `ChartCard` with a Chart/Table toggle.

**Pick the form by the job:**

| Job | Component |
| --- | --- |
| Compare a few series per period (income vs expenses, saved vs invested) | `GroupedBarChart` — columns |
| Did actual stay within plan, per period? | `PlanActualColumnChart` — bullet: plan is the neutral track (`--chart-track`), actual a slim bar inside it; overspend pokes out of the top |
| Part-to-whole of the month's plan (spending / savings / investments / unallocated) | `DonutChart` — ≤ 5 slices, surface gaps, total in the hole, legend list with figures and % chips |
| Plan vs actual per category | `PlanActualList` — shared-scale bullet rows (track length = plan, fill = spent, figure column, "over" icon) |
| Rank categories by amount | `RankedBarList` — one hue, largest first, amount printed per row, tail folded into "Other" |
| Trend over time (projections, balances) | `TrendAreaChart` — 2px line + 10% wash, crosshair, end value labelled |
| Several ratios against their own limit | Meter list (dashboard planned vs actual, goal progress, portfolio savings) — track is a lighter step of the fill's hue |

**Marks & chrome:** one y-axis (never dual) · round ticks from `niceTicks` (0 / 10K / 20K…) · solid hairline grid · columns ≤ 24px with a 4px rounded data end and a square baseline · 2px surface gap between neighbours, never an outline around a mark · legend (HTML row above the plot) for ≥ 2 series, none for one · selective direct labels only (row amounts in lists, the end of a trend line).

**Data honesty:** leading periods with no records are trimmed and captioned ("No records before Oct 2026") instead of drawing empty months.

**Interaction:** tooltips lead with the value, then the series name, keyed by a short line; plan charts add "₹X under / over plan". Hover band has no outline. Changing the period keeps the previous render at reduced opacity (`keepPreviousData`) — no skeleton flash.

**Figures:** headline numbers (`.figure`) use proportional digits; `tabular-nums` is for aligned columns only. Money uses Indian digit grouping (₹1,25,000; axes ₹12K / ₹1.5L / ₹3.2Cr). Category identity is icon + name, never 16 colours.

## Components

shadcn-style primitives on Radix (`components/ui`): Button (with loading), Input/Textarea/NativeSelect, MoneyInput (numeric keypad, ₹ prefix, string value), Card, Badge, Dialog (bottom sheet on mobile, modal on desktop), Checkbox, Switch, Tabs, DropdownMenu, Progress, Alert, Table, Skeleton. Shared: PageHeader (optional `eyebrow`), MonthPicker, StatCard, HealthBadge, EmptyState, ErrorState, ConfirmDialog, Field, CategoryIcon.

## Layout & responsiveness

- Public landing page at `/welcome` (signed-out visitors to `/` are sent there; deep links still go to sign-in). Product previews on it are labelled as example figures.
- Desktop/tablet (≥ 768px): floating plum sidebar with the account menu at its foot, sticky 64px translucent top bar in three columns: a search / command field centred (max 576px; ⌘K, Ctrl+K or "/": search expenses, jump to any page, run quick actions), and theme, settings and notifications on the right (round outlined buttons). Settings is not in the sidebar; content max 1240px. The account menu appears once: in the sidebar on desktop, in the top bar on mobile only. "Add expense" is a page action, only on the Dashboard and Expenses headers (plus the mobile nav's centre button), not in the global top bar.
- Mobile: bottom navigation (Home, Expenses, central **+ Add**, Budget, More), dialogs become bottom sheets, tables collapse to lists, safe-area padding for installed PWAs.
- Every async view has loading (skeleton), error (retry) and meaningful empty states; new users see a 3-step getting-started card instead of zeros.
- Accessibility: visible focus rings, labelled controls, `aria-live` for live totals, status never conveyed by colour alone, reduced-motion respected.

## Data tables and inputs

- Analytical tables (Portfolio → Category-wise allocations, Expenses) are built from `components/ui/data-table.tsx` and get a toolbar (a wide search field first, then every filter, all left-aligned; only "Reset columns" sits on the right), click-to-sort headers (numbers sort high → low first, a third click clears), drag-to-resize column edges (widths saved in `localStorage`, double-click or "Reset columns" restores), and a totals footer that follows the active filters.
- Walletwise AI: the chat fills the page, with no history side panel. Its header has **History** (opens `/assistant/history`, a list of saved chats with delete) and **New chat**. Each saved chat has its own address, `/assistant/:id`, so a history row opens that exact conversation.
- A field that takes "a common choice or your own words" is one `Combobox` (`components/ui/combobox.tsx`), never a select beside a text box.
- A field that must be one value from a long list (country, state, currency, calling code) is a `SearchSelect` (`components/ui/search-select.tsx`): a select-style button that opens a searchable list. Lists show the first 100 matches; typing narrows them.
- Dependent fields reset downstream: a new country clears state and city, a new state clears city. During onboarding, currency and calling code follow the country until the person picks their own. In Settings, changing country never changes currency, because existing amounts aren't converted.
- Expenses: the month picker and "All time" sit in the page header beside Import CSV and Add expense. Sorting is server-side (`sortBy` = date, amount, description, category, paymentMethod). There is no Recurring tab: recurring is a checkbox in the expense form, a "Recurring" filter chip in the table, and a strip above the table only when one is due (Log payment / Stop).
- What-if simulator: no preset chips. Results update live (debounced) as the form changes, and the current plan shows before any change. Signed changes use an Increase / Decrease switch next to the amount, never a typed minus sign.
- Toasts (sonner) sit top-right just under the top-bar buttons (offset 72px top, 32px right). They are an ink card (deep plum with light text in light mode; light card with ink text in dark mode), with the status shown only by the icon colour and the close button inside on the right. Never use sonner `richColors`.

## Dashboard and Budget planner (user-first rules)

- An approved budget is a spending guide, not a list: it leads with "left to spend" and a daily amount, gives at most three concrete suggestions (cover an overspend from X, slow down to ₹Y/day, move savings now), and every row shows used / left.
- Setup asks only what the budget uses. Commitments are picked as chips and only picked ones get an amount field; a running "left for everything else" total is always visible.

- Dashboard answers, in order: what's left to spend and the pace (one statement card, with income / spent / saved & invested / left in account beside it), spending by category (most urgent first, says "₹X left" or "over by ₹X"), savings goals (up to 3), the 6-month income vs spending chart, and recent expenses. Each number appears once. No decorative illustrations, no second time control; deeper analysis lives in Portfolio and Reports.
- Expenses are shown in normal text colour; only refunds (green) and over-budget states (red) get colour.
- Budget planner: one primary action (Approve budget) plus Save draft. Reset to suggestions, Rebuild suggestions and Discard sit in a "More" (⋯) menu, each with a one-line description. Approved view: Edit budget, Plan next month, and More.
- Allocation rows are one line: checkbox, name, a lock for required commitments, an ⓘ popover for "Why this amount?", and the amount. No "Optional" chips. Only categories the user added get a remove button; suggested rows are unticked instead.
- Plain words over system words: "Draft" + "You're editing a copy…", not "Draft v2 · Revision of approved v1"; never show engine versions to users.

## Landing page ("payday payslip")

- The public landing page (`features/landing/landing-page.tsx`) uses a retro paper look scoped to `.paper-site` (tokens and helpers at the end of `index.css`): linen paper background, typewriter headings (Special Elite), Courier Prime for labels, Caveat for hand-written accents, rubber `stamp` labels, `hard-shadow` buttons, `receipt-edges` torn receipts with dotted `leader` lines, and `paper-tape` strips.
- Colours stay in the brand: plum ink for primary buttons, coral-red for stamps and hand notes, sage for "good" figures. It follows the app's light / dark theme (dark = carbon paper with coral ink).
- These fonts and effects are for the landing page only. Inside the app, keep Geist / Manrope and the standard cards.
- Example figures (the payslip receipt, the AI conversation) are always labelled as examples.
