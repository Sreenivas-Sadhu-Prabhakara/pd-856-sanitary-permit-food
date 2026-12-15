# PD 856 sanitary permit & food-establishment self-audit

A free, offline, single-page tool that lets a Philippine food establishment walk its own kitchen
against the food-establishment checklist **it loads from its own copy** of the Code on Sanitation
and its Implementing Rules and Regulations, before the sanitary inspector does. Part of the
**Open MSME** family of free tools for micro and small businesses in India and the Philippines.

> **It does not tell you your sanitary rating.** A sanitary rating and a sanitary permit are
> determinations made by a health officer or sanitary inspector after an inspection. This tool
> makes neither, **predicts neither**, and binds nobody. What it produces is *your own
> self-assessment against the checklist you loaded*, and it says so in the UI, on the printed
> sheet and here.

## What it does

- **Holds the checklist you load.** You add each item in the words of your document, with the
  chapter / section / page you read it from and the date or edition of that copy. Items can be
  weighted and marked critical if your copy weights or marks them.
- **Counts three answers separately** — *checked and meets it*, *checked and a defect found*,
  and **not checked**. An unchecked item is not a passed item. While anything is unchecked the
  tool **refuses to estimate a band** and tells you how many are left, and how many of those you
  marked critical.
- **Scores exactly.** Points are whole numbers. A band is matched by cross-multiplying integers
  (`earned × 1000 ≥ minimum-tenths × possible`), so a score sitting exactly on a boundary is
  decided exactly and no rounded decimal ever moves a grade. Thresholds are held as whole
  numbers of tenths of a percent, never as binary floats. The percentage shown on screen is for
  reading only — rounded half-up to one decimal place — and is not what the comparison uses.
- **Lists the defects to fix**, critical first, each naming the checklist item and the document
  it came from (or saying `no source recorded`, loudly, when it has none).
- **Keeps a photo record of corrections**, shrunk in the browser and stored on the device only.
- **Tracks expiry** of the sanitary permit and of each food handler's health certificate, in
  plain calendar dates: an expired document reads *expired N days ago* and never "0 days left";
  a renewal **applied for but not granted** changes nothing; a record with no expiry reads
  **no expiry recorded**, which is not the same as valid.
- **Prints a self-assessment sheet** stamped *not a sanitary rating, not an inspection result*.

## What ships in the box: nothing

The checklist and the A / B / C / D rating bands are **not included — not even as an example.**
They are published regulation, and a checklist written from memory would tell an owner they are
ready when they are not, which is the exact failure this tool exists to prevent. Several other
tools in this catalog reached the same conclusion about example files: people copy them.

Instead, the tool **publishes the required shape** in the UI (a field-by-field table for a
checklist item, a rating band and a permit record) and will write you a **blank JSON file** in
that shape to fill in. You load the content from your own copy of PD 856 and its IRR, or from
the sanitary inspection form your city or municipal health office uses.

## Who it's for

Carinderias, restaurants, bakeries, caterers, canteens and food stalls operating under an LGU
sanitary permit in the Philippines — and the person in the business who has to get the kitchen
ready before an inspection.

## The named rules it implements

| What the tool asserts | Source | Status in the tool |
|---|---|---|
| A sanitary permit and a sanitary inspection of food establishments exist and are the basis of this work | **Presidential Decree No. 856, Code on Sanitation of the Philippines**, and its Implementing Rules and Regulations (the part dealing with food establishments) | Named, not reproduced. Nothing is quoted from it. |
| A sanitary rating is a determination by a health officer or sanitary inspector | Same | Stated as a limit on the tool, everywhere the tool shows a result |
| The checklist items | **your own copy** | You load them. Each carries your source and the date of your copy. Unsourced items are reported as unsourced on every output. |
| The rating bands (grade letters and minimum scores) | **your own copy** | You load them and confirm each one. Until every band is confirmed the tool will not put a letter on your assessment at all. |
| Fees, validity periods, penalties, chapter and section numbers, score thresholds | — | **The tool states none of these.** Every one is a field you fill in, and every output shows what you wrote. |
| The weighting and whether a failed critical item caps a grade | **your own copy** | The tool flags a failed critical item loudly and applies **no cap of its own**, because it does not know what your copy says. |
| The layout of the printed sheet | **this tool's own working layout** | Not a prescribed form. It lives in exactly one file, `assets/report.js`, and says so on every page it prints. |

## Install and run

It is a static page — no build step, no dependencies, no network calls. Open `index.html`
directly, or serve the folder:

```sh
python3 -m http.server 20623
```

Then visit <http://localhost:20623/>. The published copy is at
<https://sreenivas-sadhu-prabhakara.github.io/pd-856-sanitary-permit-food/>.

Tests (pure logic, no browser):

```sh
node --test
```

## Where your data lives, and who can read it

Everything you type and every photo you attach is stored in **this browser, on this device**,
under the local-storage keys `pd856-selfaudit-v1` and `pd856-photos-v1`. There is no account, no
server and no sync. The page's Content-Security-Policy sets `connect-src 'none'` and
`form-action 'none'`, so it cannot make a network call or submit a form even by accident.

**Who can read it: anyone who can unlock this device and open this browser profile.** That is
the whole list, and it includes anyone else who uses a shared back-office computer. The store
holds kitchen photos, your checklist answers, and whatever you recorded about your food
handlers' health certificates — names, certificate numbers and expiry dates, which are personal
data about your staff.

Exported files are named generically (`pd-856-self-assessment.json`,
`pd-856-blank-checklist.json`) and never carry the establishment's name, a permit number or a
person's name **in the file name** — but the file's *contents* do, so treat an export the way
you treat the paper documents. "Export with photos" produces a large, confidential file; the
plain export carries text only.

Photos are shrunk before storage, and if storage runs out the save **fails loudly** and the
photo is dropped rather than silently lost. Browser storage is not a backup: clearing site data
takes it with it. Export the JSON and keep photo originals in your phone's gallery too.

## Scope and accuracy — what it does NOT do

- **It does not tell you your sanitary rating, and does not predict one.** Only an inspection
  by a health officer or sanitary inspector does that.
- **It does not know the checklist.** With nothing loaded it says it is assessing nothing. It
  ships no example, because an invented checklist is worse than an empty one.
- **It will not estimate a band while an item is unchecked**, and it will not treat an unchecked
  item as a pass.
- **It will not put a letter on anything until the bands are confirmed** against your document,
  each with a source and an effective date.
- **It applies no cap or penalty when a critical item fails** — it flags it and tells you to read
  your copy.
- **It states no chapter, section, fee, validity period, score threshold or penalty**, and
  invents no form number.
- **It does not sync between devices.** Browser storage is per-browser, per-device. Export and
  import the JSON to move your work.
- **It is not an application, not an inspection and not legal advice.** Using it makes nobody
  compliant, permitted or rated.

## Related Open MSME tools

- [Food permit & licence renewal tracker](https://sreenivas-sadhu-prabhakara.github.io/food-permit-license-renewal-tracker/) — a fuller register of every permit and licence a food business holds.
- [FDA PH licence renewal tracker](https://sreenivas-sadhu-prabhakara.github.io/fda-ph-license-renewal-tracker/) — the FDA Licence to Operate, a separate requirement from the LGU sanitary permit.
- [FSSAI licence tier & display kit](https://sreenivas-sadhu-prabhakara.github.io/fssai-licence-tier-display-kit/) — the Indian counterpart.
- [All Open MSME tools](https://sreenivas-sadhu-prabhakara.github.io/openmsme/)

MIT licensed.
