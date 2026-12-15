/* pd-856-sanitary-permit-food — THE report layout. This is the only file that decides what a
 * printed self-assessment looks like; app.js renders the blocks this file returns and adds
 * nothing of its own.
 *
 * The layout is THIS TOOL'S OWN WORKING LAYOUT. It is not a prescribed form, it is not the
 * inspection report a sanitary inspector fills in, and it must not be handed to anybody as
 * one. Check it against whatever your city or municipal health office actually asks for
 * before you use it for anything but your own preparation.
 *
 * It never prints a letter on its own — the grade only appears inside a sentence that says
 * whose assessment it is, and every page carries the stamp.
 *
 * Loaded as a browser global (window.Report) and as a CommonJS module for node --test.
 */
(function (root) {
  "use strict";

  var Audit = (typeof module === "object" && module.exports) ? require("./audit.js") : root.Audit;

  var LAYOUT = {
    version: "selfassessment-layout-v1",
    prescribed: false,
    title: "Food establishment — sanitary self-assessment",
    stamp: "SELF-ASSESSMENT · NOT A SANITARY RATING · NOT AN INSPECTION RESULT",
    disclaimer:
      "This sheet was produced by the establishment itself against a checklist the establishment " +
      "loaded. A sanitary rating and a sanitary permit are determinations made by a health officer " +
      "or sanitary inspector after an inspection under Presidential Decree No. 856 and its " +
      "Implementing Rules and Regulations. Nothing on this sheet predicts that determination, " +
      "replaces it, or binds anybody. The layout of this sheet is the tool's own and is not a " +
      "prescribed form."
  };

  function kv(k, v) { return { k: k, v: v == null || v === "" ? "—" : String(v) }; }

  /* state = { establishment, lgu, assessedOn, checklistSource, checklistSourceDate,
               items, bands, permits } ; today = "YYYY-MM-DD" */
  function buildReport(state, today) {
    var s = state || {};
    var items = s.items || [], bands = s.bands || [], permits = s.permits || [];
    var a = Audit.assess(items, bands);
    var defs = Audit.defects(items);
    var blocks = [];

    blocks.push({
      type: "kv", heading: "Establishment", rows: [
        kv("Establishment", s.establishment),
        kv("City / municipality", s.lgu),
        kv("Self-assessed on", s.assessedOn || today),
        kv("Checklist loaded from", s.checklistSource),
        kv("Date / edition of that copy", s.checklistSourceDate),
        kv("Items on the checklist", items.length ? String(items.length) : "none loaded")
      ]
    });

    /* The outcome, in words, never as a bare letter. */
    var outcome = [
      kv("Outcome of this self-assessment", a.headline),
      kv("What that means", a.detail || "—"),
      kv("Checked and meets it", a.counts.pass + " of " + a.counts.total),
      kv("Checked and a defect found", String(a.counts.fail)),
      kv("NOT CHECKED (nobody looked)", String(a.counts.notChecked)),
      kv("Not applicable", String(a.counts.notApplicable)),
      kv("Points", a.score.possible ? (a.score.earned + " of " + a.score.possible + " (" + Audit.formatTenths(a.percentTenths) + ")") : "no scorable items")
    ];
    if (a.band) {
      outcome.push(kv("Band these answers reach, in the bands this establishment loaded",
        String(a.band.letter).trim() + " — " + String(a.band.meaning || "").trim() +
        " (loaded from: " + (String(a.band.source || "").trim() || Audit.NO_SOURCE) + ")"));
    } else {
      outcome.push(kv("Band", "none — this tool will not put a letter on this assessment"));
    }
    blocks.push({ type: "kv", heading: "Self-assessment", rows: outcome, status: a.status, draft: a.draft });

    if (a.blockers.length) {
      blocks.push({ type: "list", heading: "Why no band is shown", tone: "bad", lines: a.blockers });
    }
    if (a.warnings.length) {
      blocks.push({ type: "list", heading: "Read these", tone: "warn", lines: a.warnings });
    }

    blocks.push({
      type: "table", heading: "Defects to fix before an inspection",
      cols: ["Item", "Requirement", "Found", "Fix by", "Source of the requirement"],
      rows: defs.map(function (d) {
        return [
          (d.critical ? "CRITICAL · " : "") + d.code,
          d.text,
          d.finding || "(no finding written down)",
          d.fixBy || "—",
          d.source + (d.sourceDate ? " (copy of " + d.sourceDate + ")" : "")
        ];
      }),
      empty: items.length === 0
        ? "No checklist is loaded, so no defect list can exist. This is not a clean sheet."
        : (a.counts.notChecked > 0
          ? "No defect among the items checked so far — but " + Audit.plural(a.counts.notChecked, "item has", "items have") + " not been checked at all."
          : "Every item was checked and none was marked a defect. That is this establishment's own reading of its own checklist, nothing more."),
      note: a.counts.notChecked > 0 && items.length
        ? Audit.plural(a.counts.notChecked, "item has", "items have") + " not been checked, so this list is incomplete by " + a.counts.notChecked + " item(s). Finish the walk-through before acting on it."
        : ""
    });

    blocks.push({
      type: "table", heading: "Sanitary permit and health certificates",
      cols: ["Document", "Expiry used", "Status", "Renewal", "Required by"],
      rows: permits.map(function (p) {
        var st = Audit.permitStatus(Audit.withItemSource(p, items), today);
        return [
          p.label || "(unnamed record)",
          st.effectiveExpiry || "—",
          st.headline + (st.detail ? " — " + st.detail : ""),
          st.renewal || "—",
          st.itemRef
        ];
      }),
      empty: "No permit or health certificate is recorded in this tool. Nothing is being tracked — this is not a statement that the documents are in order."
    });

    blocks.push({
      type: "list", heading: "What this sheet is not", tone: "bad", lines: [
        "Not a sanitary rating. A rating is given by a health officer or sanitary inspector, not by the establishment and not by this tool.",
        "Not a prediction. The score here depends entirely on the checklist and the bands this establishment loaded and on its own answers.",
        "Not a prescribed form. The layout is this tool's own; check it against what your health office asks for.",
        "Not compliance. Producing this sheet makes nobody compliant, permitted or rated."
      ]
    });

    return {
      layoutVersion: LAYOUT.version,
      title: LAYOUT.title,
      stamp: LAYOUT.stamp,
      disclaimer: LAYOUT.disclaimer,
      draft: a.draft,
      status: a.status,
      generatedOn: today,
      blocks: blocks
    };
  }

  var api = { LAYOUT: LAYOUT, buildReport: buildReport };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Report = api;
})(typeof self !== "undefined" ? self : this);
