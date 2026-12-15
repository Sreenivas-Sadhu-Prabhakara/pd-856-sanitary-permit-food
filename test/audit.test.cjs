"use strict";
const test = require("node:test");
const assert = require("node:assert");
const A = require("../assets/audit.js");
const R = require("../assets/report.js");
const D = require("../assets/checklist.js");

/* Helpers: build items and bands with everything sourced unless a test says otherwise. */
let n = 0;
function item(over) {
  n += 1;
  return Object.assign({
    id: "i-" + n, code: "III-" + n, area: "Premises",
    text: "Requirement " + n + " as copied from my own document",
    source: "my copy of the IRR, p." + n, sourceDate: "2024-01-01",
    points: 1, critical: false, answer: "not-checked",
    finding: "", fixBy: "", fixedOn: "", photos: []
  }, over || {});
}
function band(letter, tenths, over) {
  return Object.assign({
    id: "b-" + letter, letter: letter, minPercentTenths: tenths,
    meaning: "what my copy says " + letter + " means",
    source: "my copy of the IRR, rating table", effectiveDate: "2024-01-01", confirmed: true
  }, over || {});
}
const BANDS = [band("A", 900), band("B", 700), band("C", 500), band("D", 0)];

/* ------------------------------------------------------------------ ships empty */

test("the tool ships no checklist, no bands and no permits", () => {
  assert.deepStrictEqual(D.CHECKLIST, []);
  assert.deepStrictEqual(D.BANDS, []);
  assert.deepStrictEqual(D.PERMITS, []);
  assert.ok(/PD 856/.test(D.REG.short + D.REG.name));
});

test("no checklist loaded assesses nothing and never reads as a pass", () => {
  const a = A.assess([], BANDS);
  assert.strictEqual(a.status, "no-checklist");
  assert.strictEqual(a.band, null);
  assert.strictEqual(a.isEstimate, false);
  assert.match(a.headline, /No checklist loaded/);
  assert.match(a.detail, /assessing nothing/);
  assert.ok(a.blockers.length > 0);
});

test("no checklist with no bands either is still the empty-checklist state", () => {
  const a = A.assess([], []);
  assert.strictEqual(a.status, "no-checklist");
  assert.strictEqual(a.counts.total, 0);
  assert.strictEqual(a.percentTenths, null);
});

/* --------------------------------------------- an unchecked item is not a passed item */

test("not-checked is counted on its own and is never folded into pass", () => {
  const t = A.tally([
    item({ answer: "pass" }), item({ answer: "fail" }),
    item({ answer: "not-checked" }), item({ answer: "not-applicable" }), item({})
  ]);
  assert.strictEqual(t.total, 5);
  assert.strictEqual(t.pass, 1);
  assert.strictEqual(t.fail, 1);
  assert.strictEqual(t.notChecked, 2); // the explicit one and the default
  assert.strictEqual(t.notApplicable, 1);
});

test("an unknown answer value falls back to not-checked, not to pass", () => {
  assert.strictEqual(A.answerOf({ answer: "yes" }), "not-checked");
  assert.strictEqual(A.answerOf({}), "not-checked");
  assert.strictEqual(A.tally([item({ answer: "compliant" })]).notChecked, 1);
});

test("one unchecked item blocks the estimate and the count is named", () => {
  const items = [item({ answer: "pass" }), item({ answer: "pass" }), item({ answer: "not-checked" })];
  const a = A.assess(items, BANDS);
  assert.strictEqual(a.status, "incomplete");
  assert.strictEqual(a.band, null);
  assert.strictEqual(a.isEstimate, false);
  assert.strictEqual(a.counts.notChecked, 1);
  assert.match(a.headline, /^1 item still not checked/);
  assert.match(a.detail, /1 of 3 to go/);
  assert.match(a.detail, /not a passed item/);
});

test("unchecked critical items are called out in the remaining count", () => {
  const a = A.assess([item({ answer: "pass" }), item({ critical: true })], BANDS);
  assert.strictEqual(a.status, "incomplete");
  assert.strictEqual(a.counts.criticalNotChecked, 1);
  assert.match(a.detail, /1 of them marked critical/);
});

/* ------------------------------------------------------------------- scoring, exactly */

test("points are integers, N/A leaves the item out of both halves", () => {
  const s = A.score([
    item({ answer: "pass", points: 5 }),
    item({ answer: "fail", points: 3 }),
    item({ answer: "not-applicable", points: 10 })
  ]);
  assert.deepStrictEqual(s, { earned: 5, possible: 8, scorable: 2 });
});

test("a score exactly on a band boundary falls inside that band", () => {
  // 7 of 10 = 70.0% exactly, band B starts at 70.0%
  const items = [];
  for (let i = 0; i < 7; i++) items.push(item({ answer: "pass" }));
  for (let i = 0; i < 3; i++) items.push(item({ answer: "fail" }));
  const a = A.assess(items, BANDS);
  assert.strictEqual(a.band.letter, "B");
  assert.strictEqual(a.percentTenths, 700);
});

test("one point under the boundary drops to the band below", () => {
  const items = [];
  for (let i = 0; i < 69; i++) items.push(item({ answer: "pass" }));
  for (let i = 0; i < 31; i++) items.push(item({ answer: "fail" }));
  const a = A.assess(items, BANDS);
  assert.strictEqual(a.band.letter, "C");
  assert.strictEqual(a.percentTenths, 690);
});

test("band comparison uses integers, so a repeating fraction is decided exactly", () => {
  // 2 of 3 = 66.666...%, must not reach a 66.7% band but must reach a 66.6% one
  assert.strictEqual(A.bandFor([band("X", 667)], 2, 3), null);
  assert.strictEqual(A.bandFor([band("X", 666)], 2, 3).letter, "X");
  assert.strictEqual(A.scorePercentTenths(2, 3), 667); // display rounds half-up to 1dp
});

test("percentage parsing is string surgery and rejects junk", () => {
  assert.strictEqual(A.parsePercentTenths("92.5").tenths, 925);
  assert.strictEqual(A.parsePercentTenths(" 100 % ").tenths, 1000);
  assert.strictEqual(A.parsePercentTenths("70").tenths, 700);
  assert.strictEqual(A.parsePercentTenths("").empty, true);
  assert.match(A.parsePercentTenths("ninety").error, /not a percentage/);
  assert.match(A.parsePercentTenths("90.25").error, /more than one decimal place/);
  assert.match(A.parsePercentTenths("101").error, /more than 100/);
  assert.match(A.parsePercentTenths("-5").error, /not a percentage/);
});

test("every item not applicable means nothing to score, not a top band", () => {
  const a = A.assess([item({ answer: "not-applicable" }), item({ answer: "not-applicable" })], BANDS);
  assert.strictEqual(a.status, "nothing-scorable");
  assert.strictEqual(a.band, null);
  assert.match(a.detail, /nothing to score/);
});

test("items that all carry zero points give no denominator, not 100%", () => {
  const a = A.assess([item({ answer: "pass", points: 0 }), item({ answer: "pass", points: 0 })], BANDS);
  assert.strictEqual(a.status, "nothing-scorable");
  assert.strictEqual(a.band, null);
  assert.match(a.detail, /no denominator/);
});

/* ------------------------------------------------------------------------- the bands */

test("no bands loaded blocks the letter even when every item is checked", () => {
  const a = A.assess([item({ answer: "pass" })], []);
  assert.strictEqual(a.status, "bands-blocked");
  assert.strictEqual(a.band, null);
  assert.match(a.blockers.join(" "), /No rating bands are loaded/);
});

test("an unconfirmed band blocks the letter and names what is missing", () => {
  const a = A.assess([item({ answer: "pass" })], [band("A", 900, { confirmed: false })]);
  assert.strictEqual(a.status, "bands-blocked");
  assert.strictEqual(a.band, null);
  assert.match(a.blockers.join(" "), /not confirmed against the document/);
});

test("a band missing its source, meaning, date or threshold is each named", () => {
  const issues = A.bandIssues([{ id: "b-1", letter: "", minPercentTenths: null, meaning: "", source: "", effectiveDate: "", confirmed: false }]);
  const text = issues.map((i) => i.kind).sort();
  assert.deepStrictEqual(text, ["confirm", "date", "letter", "meaning", "source", "threshold"]);
});

test("two bands with the same letter or the same threshold are reported", () => {
  const dup = A.bandIssues([band("A", 900), band("A", 800)]);
  assert.ok(dup.some((i) => i.kind === "duplicate"));
  const over = A.bandIssues([band("A", 900), band("B", 900)]);
  assert.ok(over.some((i) => i.kind === "overlap"));
  assert.strictEqual(A.bandsUsable(BANDS), true);
});

test("a score under every loaded band is a loud state, not a quiet pass", () => {
  const items = [];
  for (let i = 0; i < 4; i++) items.push(item({ answer: "fail" }));
  items.push(item({ answer: "pass" })); // 20%
  const a = A.assess(items, [band("A", 900), band("B", 700)]);
  assert.strictEqual(a.status, "below-bands");
  assert.strictEqual(a.band, null);
  assert.match(a.headline, /Below every band/);
  assert.match(a.detail, /not a pass/);
});

/* ------------------------------------------------------- the estimate, and its wording */

test("a complete, fully sourced checklist gives a self-assessment, never a rating", () => {
  const items = [];
  for (let i = 0; i < 9; i++) items.push(item({ answer: "pass" }));
  items.push(item({ answer: "fail" }));
  const a = A.assess(items, BANDS);
  assert.strictEqual(a.status, "self-assessed");
  assert.strictEqual(a.draft, false);
  assert.strictEqual(a.band.letter, "A");
  assert.match(a.headline, /^Self-assessment: band A$/);
  assert.match(a.detail, /not a sanitary rating/);
  assert.match(a.detail, /predicts nothing/);
});

test("an answered item with no source stamps the assessment DRAFT", () => {
  const items = [item({ answer: "pass" }), item({ answer: "pass", source: "" })];
  const a = A.assess(items, BANDS);
  assert.strictEqual(a.status, "draft");
  assert.strictEqual(a.draft, true);
  assert.ok(a.band); // the band is still shown, but marked
  assert.match(a.warnings.join(" "), /no source recorded/);
  assert.match(a.warnings.join(" "), /Marked DRAFT/);
});

test("a failed critical item is flagged without the tool inventing a cap", () => {
  const items = [item({ answer: "pass" }), item({ answer: "fail", critical: true })];
  const a = A.assess(items, BANDS);
  assert.strictEqual(a.counts.criticalFail, 1);
  const w = a.warnings.join(" ");
  assert.match(w, /critical/);
  assert.match(w, /applies no cap of its own/);
});

/* ---------------------------------------------------------------------- defect list */

test("defects name the checklist item and its source, critical first", () => {
  const items = [
    item({ answer: "fail", code: "A-1", points: 1, finding: "no soap at the sink" }),
    item({ answer: "pass" }),
    item({ answer: "fail", code: "A-2", critical: true, points: 3, finding: "rat droppings in the store" })
  ];
  const d = A.defects(items);
  assert.strictEqual(d.length, 2);
  assert.strictEqual(d[0].code, "A-2");
  assert.strictEqual(d[0].critical, true);
  assert.match(d[0].source, /my copy of the IRR/);
  assert.strictEqual(d[1].code, "A-1");
});

test("a failed item with no source says so instead of leaving it blank", () => {
  const d = A.defects([item({ answer: "fail", source: "" })]);
  assert.strictEqual(d[0].source, A.NO_SOURCE);
});

test("recording a correction does not remove the defect", () => {
  const d = A.defects([item({ answer: "fail", fixedOn: "2026-03-01" })]);
  assert.strictEqual(d.length, 1);
  assert.strictEqual(d[0].fixedOn, "2026-03-01");
});

test("unsourced answered items are listable on their own", () => {
  const u = A.unsourcedItems([item({ answer: "pass", source: "" }), item({ answer: "not-checked", source: "" }), item({ answer: "fail" })]);
  assert.strictEqual(u.length, 1);
});

/* --------------------------------------------------------------- dates and expiry */

test("dates are parsed strictly in UTC and junk is an error, not an empty date", () => {
  assert.strictEqual(A.parseDay("2026-12-15").days, 20802);
  assert.strictEqual(A.parseDay("").empty, true);
  assert.match(A.parseDay("15/12/2026").error, /YYYY-MM-DD/);
  assert.match(A.parseDay("2026-02-30").error, /not a real calendar date/);
  assert.match(A.parseDay("2026-13-01").error, /not a real calendar date/);
  assert.strictEqual(A.formatDay(A.parseDay("2026-01-01").days), "2026-01-01");
});

test("an expired permit reads as expired with days elapsed, never days left", () => {
  const st = A.permitStatus({ expiresOn: "2026-11-30", leadDays: 30 }, "2026-12-15");
  assert.strictEqual(st.state, "expired");
  assert.strictEqual(st.daysElapsed, 15);
  assert.strictEqual(st.daysLeft, null);
  assert.match(st.headline, /^Expired 15 days ago$/);
  assert.doesNotMatch(st.headline + st.detail, /0 days left/);
});

test("the day of expiry is 'expires today', not expired", () => {
  const st = A.permitStatus({ expiresOn: "2026-12-15" }, "2026-12-15");
  assert.strictEqual(st.state, "expires-today");
  assert.strictEqual(st.daysLeft, 0);
  assert.match(st.headline, /Expires today/);
});

test("a renewal applied for but not granted does not improve the status", () => {
  const expired = { expiresOn: "2026-10-01", leadDays: 30 };
  const base = A.permitStatus(expired, "2026-12-15");
  const applied = A.permitStatus(Object.assign({}, expired, { renewalAppliedOn: "2026-09-20" }), "2026-12-15");
  assert.strictEqual(applied.state, base.state);
  assert.strictEqual(applied.daysElapsed, base.daysElapsed);
  assert.match(applied.renewal, /not yet granted/);
  assert.match(applied.renewal, /does not change the status/);
});

test("only a granted renewal with a new expiry moves the date", () => {
  const rec = { expiresOn: "2026-10-01", renewalAppliedOn: "2026-09-20", renewalGrantedOn: "2026-10-05", renewedExpiresOn: "2027-10-01", leadDays: 30 };
  const st = A.permitStatus(rec, "2026-12-15");
  assert.strictEqual(st.state, "valid");
  assert.strictEqual(st.effectiveExpiry, "2027-10-01");
  assert.match(st.renewal, /Renewal granted/);
});

test("a renewal granted with no new expiry keeps the old status and says why", () => {
  const st = A.permitStatus({ expiresOn: "2026-10-01", renewalGrantedOn: "2026-10-05" }, "2026-12-15");
  assert.strictEqual(st.state, "expired");
  assert.match(st.detail + st.errors.join(" "), /no new expiry date/);
});

test("no expiry recorded says exactly that, and never 'valid'", () => {
  const st = A.permitStatus({ label: "health certificate", expiresOn: "" }, "2026-12-15");
  assert.strictEqual(st.state, "no-expiry");
  assert.strictEqual(st.daysLeft, null);
  assert.match(st.headline, /^No expiry recorded$/);
  assert.match(st.detail, /not the same as valid/);
});

test("an unreadable expiry is an error, not treated as no expiry", () => {
  const st = A.permitStatus({ expiresOn: "soon" }, "2026-12-15");
  assert.strictEqual(st.state, "error");
  assert.match(st.detail, /never treated as no date/);
});

test("the warning window and a far-off expiry are distinguished", () => {
  assert.strictEqual(A.permitStatus({ expiresOn: "2026-12-31", leadDays: 30 }, "2026-12-15").state, "due");
  assert.strictEqual(A.permitStatus({ expiresOn: "2027-12-31", leadDays: 30 }, "2026-12-15").state, "valid");
  assert.strictEqual(A.permitStatus({ expiresOn: "2026-12-31", leadDays: 5 }, "2026-12-15").state, "valid");
});

test("a status names the checklist item that requires the document", () => {
  const items = [item({ id: "i-perm", code: "V-1", source: "my copy, sanitary permit section" })];
  const st = A.permitStatus(A.withItemSource({ itemId: "i-perm", expiresOn: "2026-12-31" }, items), "2026-12-15");
  assert.match(st.itemRef, /checklist item V-1/);
  assert.match(st.itemRef, /sanitary permit section/);
  const loose = A.permitStatus(A.withItemSource({ itemId: "", expiresOn: "2026-12-31" }, items), "2026-12-15");
  assert.match(loose.itemRef, /not linked to a checklist item/);
  assert.match(loose.itemRef, /no source recorded/);
});

/* ------------------------------------------------------------------- loading a file */

test("a broken file is an error, not an empty checklist", () => {
  assert.match(A.parseFile("").errors[0], /empty/);
  assert.match(A.parseFile("{nope}").errors[0], /not readable JSON/);
  assert.match(A.parseFile("[]").errors[0], /must be a JSON object/);
  assert.match(A.parseFile('{"kind":"something-else"}').errors[0], /not a pd856-selfaudit file/);
  assert.match(A.parseFile('{"checklist":"x"}').errors[0], /must be a list/);
  assert.strictEqual(A.parseFile("{}").ok, true); // an explicitly empty file is legal and loads nothing
  assert.deepStrictEqual(A.parseFile("{}").items, []);
});

test("bad rows are reported by row number and nothing is loaded", () => {
  const bad = A.parseFile(JSON.stringify({ kind: "pd856-selfaudit", checklist: [{ text: "ok" }, { text: "" }] }));
  assert.strictEqual(bad.ok, false);
  assert.match(bad.errors.join(" "), /row 2 has no requirement text/);
  assert.strictEqual(bad.items, null);

  const badAnswer = A.parseFile(JSON.stringify({ checklist: [{ text: "ok", answer: "compliant" }] }));
  assert.strictEqual(badAnswer.ok, false);
  assert.match(badAnswer.errors.join(" "), /not one of not-checked/);

  const dupId = A.parseFile(JSON.stringify({ checklist: [{ id: "x", text: "a" }, { id: "x", text: "b" }] }));
  assert.strictEqual(dupId.ok, false);
  assert.match(dupId.errors.join(" "), /repeats the id/);
});

test("a loaded file keeps answers at not-checked and percentages as tenths", () => {
  const f = A.parseFile(JSON.stringify({
    kind: "pd856-selfaudit",
    checklistSource: "photocopy of the IRR from the city health office",
    checklist: [{ code: "1", text: "Potable water supply", source: "p.4", points: 2 }],
    bands: [{ letter: "A", minPercent: "90", meaning: "excellent", source: "p.9", effectiveDate: "2024-01-01", confirmed: true }],
    permits: [{ kind: "sanitary-permit", label: "Permit", expiresOn: "2026-12-31" }]
  }));
  assert.strictEqual(f.ok, true);
  assert.strictEqual(f.items[0].answer, "not-checked");
  assert.strictEqual(f.items[0].points, 2);
  assert.strictEqual(f.bands[0].minPercentTenths, 900);
  assert.strictEqual(f.permits[0].kind, "sanitary-permit");
  assert.match(f.meta.source, /photocopy/);
});

test("a file whose band percentage is junk fails loudly", () => {
  const f = A.parseFile(JSON.stringify({ bands: [{ letter: "A", minPercent: "ninety" }] }));
  assert.strictEqual(f.ok, false);
  assert.match(f.errors.join(" "), /Band row 1/);
});

/* -------------------------------------------------------------------- the report */

test("every report carries the stamp and the disclaimer", () => {
  const r = R.buildReport({ items: [], bands: [], permits: [] }, "2026-12-15");
  assert.match(r.stamp, /NOT A SANITARY RATING/);
  assert.match(r.disclaimer, /Presidential Decree No\. 856/);
  assert.match(r.disclaimer, /not a prescribed form/);
  assert.strictEqual(r.layoutVersion, "selfassessment-layout-v1");
});

test("a report with no checklist says the defect list cannot exist", () => {
  const r = R.buildReport({ items: [], bands: [], permits: [] }, "2026-12-15");
  const defects = r.blocks.find((b) => b.heading === "Defects to fix before an inspection");
  assert.strictEqual(defects.rows.length, 0);
  assert.match(defects.empty, /not a clean sheet/);
  const permits = r.blocks.find((b) => b.heading === "Sanitary permit and health certificates");
  assert.match(permits.empty, /not a statement that the documents are in order/);
});

test("a report with an incomplete checklist prints no band at all", () => {
  const r = R.buildReport({ items: [item({ answer: "pass" }), item({})], bands: BANDS, permits: [] }, "2026-12-15");
  const sa = r.blocks.find((b) => b.heading === "Self-assessment");
  const bandRow = sa.rows.find((x) => x.k === "Band");
  assert.match(bandRow.v, /will not put a letter/);
  assert.ok(sa.rows.some((x) => /NOT CHECKED/.test(x.k) && x.v === "1"));
});

test("a report that does reach a band spells out whose assessment it is", () => {
  const items = [];
  for (let i = 0; i < 10; i++) items.push(item({ answer: "pass" }));
  const r = R.buildReport({ establishment: "Aling Nena Carinderia", items: items, bands: BANDS, permits: [] }, "2026-12-15");
  const sa = r.blocks.find((b) => b.heading === "Self-assessment");
  const row = sa.rows.find((x) => /Band these answers reach/.test(x.k));
  assert.match(row.k, /this establishment loaded/);
  assert.match(row.v, /^A —/);
  assert.strictEqual(r.draft, false);
});

test("the report shows an expired permit and the ungranted renewal together", () => {
  const items = [item({ id: "i-p", code: "V-1" })];
  const r = R.buildReport({
    items: items, bands: BANDS,
    permits: [{ id: "p1", label: "Sanitary permit", itemId: "i-p", expiresOn: "2026-10-01", renewalAppliedOn: "2026-09-25" }]
  }, "2026-12-15");
  const t = r.blocks.find((b) => b.heading === "Sanitary permit and health certificates");
  assert.match(t.rows[0][2], /Expired 75 days ago/);
  assert.match(t.rows[0][3], /not yet granted/);
  assert.match(t.rows[0][4], /checklist item V-1/);
});
