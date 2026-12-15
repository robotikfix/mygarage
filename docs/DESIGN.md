# Robotik MyGarage — design system (v5.2)

One design language for the app (`index.html`), the public portal, the provider dashboard, the control centre and the privacy page. It is built from the reviewer's proposed palette, adjusted where a colour failed the WCAG 2.2 AA contrast checks.

## 1. Principles
- **Vehicle first.** Home answers three questions in this order: how is my vehicle, what needs attention, and what do I want to do now.
- **Progressive disclosure.** Home shows at most three items that need attention. Everything else sits one tap away, in Wallet, Services or More.
- **One accent.** In the restrained look, teal is the only action colour. Red, amber and green are used only to show status.
- **No decoration for its own sake.** No 3D, gradients or heavy shadows in the restrained look. Motion is limited to short, functional transitions (under 150 ms), and it is switched off when the phone asks for reduced motion.
- **Nothing removed.** Every v4.x module is still reachable. The navigation test checks this on every SIMLAB run.

## 2. Looks
| Look | Who gets it | What changes |
|---|---|---|
| **Restrained** (`calm`) | 50% of phones (beta test) | The palette below, flat outline icons and a white header |
| **Colour** (`colour`) | The other 50% | The same layout, with Robotik colours: a colour for each service group, a gradient vehicle card and a blue–purple header |

- Each phone is assigned one look at random the first time it opens v5.1 or later. Users can change it in More → Settings → Look.
- Both looks have a light and a dark mode.
- Both looks pass the same accessibility tests.

## 3. Colour tokens (restrained look)
| Token | Light | Dark | Use | Contrast |
|---|---|---|---|---|
| Primary navy | `#142C45` | `#E2E8F0` (text) | Brand, vehicle card, headings | 14.2 : 1 white on navy |
| Accent teal (brand) | `#16877C` | `#2DD4BF` | Icons, rings, chart highlights, non-text accents | 3 : 1 minimum for graphics |
| Accent teal (text and buttons) | `#0F766E` | `#2DD4BF` | Links, primary buttons, active tab | 5.5 : 1 on white, 5.2 : 1 on background |
| Background | `#F8FAFC` | `#0B1220` | Page | — |
| Card | `#FFFFFF` | `#111A2B` | Cards, lists, sheets | — |
| Secondary text | `#556275` | `#94A3B8` | Captions, hints | 5.9 : 1 / 6.8 : 1 |
| Critical | `#DC2626` (fills), `#B91C1C` (text on tint) | `#F87171` | Expired, overdue, badges | 5.9 : 1 on `#FEF2F2` |
| Warning | `#B45309`, `#92400E` (text on tint) | `#FCD34D` | Due soon | 6.8 : 1 on `#FFFBEB` |
| Success | `#047857` | `#6EE7B7` | Valid, done | 5.2 : 1 on `#ECFDF5` |
| Focus ring | `#2563EB` | `#93C5FD` | Keyboard focus, 3 px outline | — |

**Change from the proposal:** the proposed teal `#16877C` measures 4.38 : 1 with white text and 4.19 : 1 on the page background. Both are below the 4.5 : 1 that AA requires for normal text. So `#16877C` is kept for icons and graphics, and the slightly darker `#0F766E` is used wherever there is text. Secondary grey was darkened from `#64748B` to `#556275` for the same reason.

## 4. Typography
- **Typeface:** Inter, self-hosted in `fonts/` under the SIL Open Font License, so there are no outside requests. The weights used are 400, 500, 600 and 700.
- **Scale:**

| Use | Size and weight |
|---|---|
| Page title | 22 px / 700 |
| Section title | 17 px / 700 |
| Card title | 15 px / 600 |
| Body | 15 px / 400 |
| Caption | 13 px / 400–500 |
| Tag | 11.5 px / 700 |

- **Wordmark:** "ROBOTIK" in 13 px / 700 with 0.18 em letter spacing, in navy, over "MyGarage" in 17 px / 600, in teal.

## 5. Spacing, shape and touch targets
- **Spacing:** 4-px grid. Steps of 4, 8, 12, 16, 20 and 24. Phones have 16 px side margins; desktops have 32 px.
- **Corner radius:**

| Element | Radius |
|---|---|
| Vehicle card | 20 px |
| Cards and lists | 16 px |
| Buttons and inputs | 12 px |
| Tags | 6 px |

- **Touch targets:**
  - Primary controls are at least 44 × 44 px.
  - Everything clickable is at least 24 × 24 px (WCAG 2.2, 2.5.8). The responsive test checks this on every screen and every size.
- **Borders:** 1 px in `--line`. The restrained look uses no shadows.

## 6. Icons
- Outline icons on a 24 px grid with a 1.8 px stroke, round caps and joins, drawn in `currentColor`. The set is in `services.js` (`G3`).
- Dashboard warning-light symbols use Material Design Icons (Apache 2.0); see `icons/LICENSE-MaterialDesignIcons.txt`.
- Emoji are no longer used as interface icons. Records, reminders and search results are mapped to line icons.

## 7. Components
| Component | Class or function | Notes |
|---|---|---|
| Header | `header.top`, `.brand`, `.wm`, `#bell`, `#me`, `#sbtn` | Wordmark, search, notifications, account |
| Bottom navigation (phones) / side rail (900 px and wider) | `nav.bottom` | 5 tabs: Home, Vehicles, Wallet, Services, More. Wallet shows the number of expired papers. |
| Vehicle card | `.vhero` | Year and make, name, odometer and plate, photo (or a car outline), health ring and status line. Swipes when there are several vehicles. |
| Vehicle switcher | `vehicleSwitcher()` | A sheet listing "All vehicles", each vehicle with its photo, and "Add a vehicle" |
| Stat cards | `.stats2 .stat` | Vehicle documents (X of Y valid) and spending this month |
| Attention rows | `.alist .arow` | Icon, title, when, status tag, chevron. Coloured by level. |
| Notification centre | `popupReminders(true)` | Grouped Overdue / Due soon / To do / Coming up, with Snooze or Ask Robotik Fix, and today's warning-light tip |
| Menu list | `.menu2` | Grouped settings-style rows with captions |
| Status tag and chip | `.tag.ok/.warn/.bad`, `.chip.c-*` | Contrast-checked in both themes |
| Buttons | `.btn`, `.btn.or` (primary), `.btn.ghost`, `.btn.wa`, `.btn.red` | 44 px tall (34 px for `.sm`) |
| Forms | `label.f`, `.segf` (choice buttons) | Visible labels, 46 px fields, focus ring |
| Sheets | `sheet()` | Bottom sheet on phones, centred dialog on desktops |

## 8. Layouts
| Width | Layout |
|---|---|
| Up to 899 px | Phone layout with the bottom bar. Under 380 px the header drops "by Robotik Fix". Under 360 px the header search button hides, because Home has a search bar. |
| 900 px and wider | Side navigation rail, fixed header, content up to 1080 px wide, two vehicle cards side by side |

Tested sizes: 320, 360, 390, 430, 768, 1024, 1280 and 1440 px (`simlab/ui/responsive.py`).

## 9. Web pages (portal, provider, control centre, privacy)
- `web/web.css` uses the same tokens, Inter, 44 px controls and the same focus ring.
- Dark mode follows the device setting.
- Wide tables scroll inside their card.

## 10. Accessibility rules (WCAG 2.2 AA)
- Text contrast is at least 4.5 : 1; graphics and focus indicators at least 3 : 1.
- Every control is a real `<button>`, `<a>` or form field. Icon-only buttons have an `aria-label`, and any label must contain the visible text.
- The current tab is marked with `aria-current="page"`. Badges include hidden text, for example "1 expired".
- Status is never shown by colour alone: tags always carry words (Overdue, Soon, Valid).
- Reduced motion is honoured.
- `simlab/ui/a11y.py` runs axe-core with the WCAG 2.0, 2.1 and 2.2 A/AA rules on 22 screens × 2 looks × light and dark, plus the 4 web pages in light and dark (96 screens in total).
