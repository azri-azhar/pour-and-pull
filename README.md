# Tuang dan Tarik

Tuang dan Tarik is a single-page V60 and espresso workbench. Pick a recipe, compare it with an adaptation, brew against a timer, then log the measured result and one adjustment for next time.

[Open the live demo](https://azri-azhar.github.io/pour-and-pull/)

## Screenshots

**Desktop:** The V60 recipe library sits beside the brew setup.

![Desktop workbench with the V60 recipe library and editable brew parameters side by side](./docs/screenshots/desktop-workbench.png)

**Mobile:** Kasuya's 4:6 pour schedule shows cumulative scale targets above the guided timer.

<img src="./docs/screenshots/mobile-brew-guide.png" width="390" alt="Mobile 4:6 pour schedule with five cumulative scale targets and the guided brew timer">

## Run and deploy

From the repository root, run `python3 -m http.server 8765 --bind 127.0.0.1` and open <http://127.0.0.1:8765/>. There are no dependencies or build step. Use HTTP rather than opening `index.html` directly: the browser fetches the recipe library as JSON.

Deploy the site as static files, including `index.html`, `styles.css`, `config.mjs`, `app.mjs`, `brew.mjs`, `recipes.json` and `art/`. The provisional name lives in [`config.mjs`](./config.mjs).

**Free public demo:** In the repository's **Settings → Pages**, choose **Deploy from a branch**, then **`main` → `/ (root)` → Save**. Use the `github.io` URL shown there after deployment. A custom domain isn't needed. See [GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

Saved recipes and logs are local to the browser and site origin. Save explicitly before closing an adaptation. **Reset** only resets the current draft; **Duplicate** creates a separate saved adaptation. Share links carry a copy of the brew targets in the fragment, not the bean profile, private notes or logs. No account, server-side saving, or machine control.

## Edit the library

Edit [`recipes.json`](./recipes.json) to add, change or remove baselines. **Redeploy the app** to make those changes live. Avoid changing a published recipe's ID or reusing it for another recipe: saved adaptations and share links refer to that ID. A substantially different version should get a new ID. Removed baselines aren't silently substituted for saved adaptations.

The file is a JSON array. Each entry has:

| Field | Format |
| --- | --- |
| `id`, `name`, `creator` | Unique lowercase hyphenated ID, display name, and attribution. `House editorial` displays the product name followed by “editorial.” |
| `method`, `style`, `description` | `v60` or `espresso`, filterable style, and a short original description. |
| `verification` | `verified` (checked edition), `partial` (some published facts, some editorial parameters), `illustrative` (example, not a transcription), or `template` (editorial starting point). |
| `source` | `title`, `publisher`, HTTPS `url`, `version`, `date` (`YYYY-MM-DD`, `YYYY-MM`, or `null`), and `retrieved` (`YYYY-MM-DD`). |
| `equipment`, `published`, `limits`, `editorial` | Equipment and separate original summaries of published directions, uncertainties, and app-only interpretation. Link to sources rather than copying their text or media. |
| `settings`, `steps` | Method-specific fields described below. Use `null` where a nullable setting is unknown; don't invent precise values. |

- **Both methods:** `settings.dose` and `settings.amount` are grams, to one decimal place. `settings.temperature` is °C or `null`. The ratio is derived rather than duplicated in JSON.
- **V60:** `amount` is total water. Set `ice`, `bypass` (grams, zero if unused), `bloom` (seconds until the first main pour, zero if none), `finish` (seconds or `null`), and `allocation`. Use `proportional` for ordinary schedules and `four-six`, `hoffmann`, or `hedrick` only for the supported named allocation structures. Each step has `kind` (`bloom` or `pour`; only the first may be a bloom), `grams`, `start` (seconds from first water), nullable `duration` (active pour seconds), nullable `pattern` (`center`, `circular`, or `combined`), `agitation` (`none`, `swirl`, `stir`, or `stir + swirl`, following the pour), and `note` (may be empty). Missing durations are not treated as zero-length pours.
- **Espresso:** `amount` is beverage yield. Set `timeMin`, `timeMax` and `preinfusion` (seconds, `preinfusion` may be `null`), and `profile` (`none`, `pressure` or `flow`; the latter two also require numeric `profileFrom` and `profileTo`). For an adjustable profile, the endpoints describe a linear target after pre-infusion, not machine commands. Steps are objects with a `text` instruction. Unless documented otherwise, time is pump-on to pump-off.

[`brew.mjs`](./brew.mjs) validates the library on load. A malformed library stops loading and reports the recipe index/ID and reason; it doesn't quietly omit bad recipes.

## Calculation rules

- **V60:** `total water = dose × ratio` when holding ratio. Brew water through the bed is `total water − ice − bypass`; rinse water doesn't count. The timeline's cumulative targets count just water added through the bed, tared after adding ice to the server.
- **Dose scaling:** Hold ratio to scale mass; hold water or yield to keep that mass and derive the ratio. Water splits scale with the total. Ordinary pours keep their proportions; supported named methods keep their specific rules. Whole tenths of a gram are apportioned so the sum stays exact. A custom mass edit offsets another pour as shown in the step editor. Brew durations do not scale with dose, and impossible combinations are rejected.
- **4:6 taste adjustment:** In **My adaptation**, preview a smaller first pour for sweetness or a larger one for acidity, following [Kasuya's directional guidance](https://www.hario-europe.com/blogs/hario-community/v60-ambassadors-tetsu-kasuya). **Apply pour split** offsets the second pour to keep the first two at 40% of hot water through the bed. The final three equal pours and all timings stay unchanged. This is an experiment, not a prediction or a body control.
- **Espresso:** `beverage yield = dose × ratio` when holding ratio. Yield and dose never calculate shot time.
- **Extraction:** With measured dry dose, beverage mass and beverage TDS (%), estimated extraction yield (%) is `beverage mass × TDS (%) ÷ dry dose`. Strength means dissolved concentration, not perceived acidity, bitterness, sweetness, body or total extraction.

## Evidence and scope

The seed has five checked V60 editions (two distinct Hoffmann versions, Kasuya’s HARIOLOGY 4:6 and HARIO USA MUGEN, and Hedrick’s 2021 video description), an illustrative Rao-inspired single pour, and a partly sourced Japanese-style iced Fretta recipe. Manufacturer and creator materials take precedence; coverage favors distinct schedules and accessible starting points rather than popularity rankings. The Rao blog did not establish a complete timed baseline, and Fretta's written recipe lacked a pour schedule. Espresso’s four templates use editorial targets, not universal categories or a reconstruction of the turbo study. No exact championship routines or later Hedrick variants were reconstructed.

Calibration across grinders, broader imports, machine integrations, cloud sync, and community recipes are deferred. Advice is directional and depends on beans, equipment and technique; taste is best compared in a one-variable-at-a-time experiment.

## Validate

Run `node test/brew.test.mjs` from the repository root (Node 20+) or on macOS, `/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc -m test/brew.test.mjs`. The suite covers JSON validation, locked targets, dose and ratio math, named allocations, iced water, timing overlaps, espresso capability checks, persistence round trips and measured extraction. In a browser, also check keyboard tabs/sliders, mobile stacking, read-only Original and Reset, saving across reload, share links, and the timer-to-log workflow.
