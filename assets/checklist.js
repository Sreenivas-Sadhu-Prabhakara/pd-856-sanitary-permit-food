/* pd-856-sanitary-permit-food — THE data file: shapes only, no data.
 *
 * This tool ships with an EMPTY checklist and EMPTY rating bands, on purpose.
 *
 * The food-establishment checklist an LGU sanitary inspector works from, and the score bands
 * that turn an inspection into an A / B / C / D sanitary rating, are published regulation —
 * Presidential Decree No. 856, the Code on Sanitation of the Philippines, and its Implementing
 * Rules and Regulations (the part dealing with food establishments). They are NOT written here
 * from memory, and no example checklist is shipped either: an example gets copied, and a
 * copied-from-memory checklist tells an owner they are ready when they are not. That is the
 * exact failure this tool exists to prevent.
 *
 * You load the items and the bands from your own copy of the Code and its IRR — or from the
 * inspection form your city or municipal health office hands out — and you record, on every
 * single line, which document you took it from and the date of the copy you read. The shape
 * each record must have is below, and the UI shows it too; "Download a blank file" writes this
 * shape out with no rows in it.
 *
 * Loaded as a browser global (window.Pd856Data) and as a CommonJS module for node --test.
 */
(function (root) {
  "use strict";

  var DATA_VERSION = "pd856-selfaudit-v1";

  /* What is asserted about the regulation, and nothing more. No chapter number, no section
     number, no fee, no validity period, no penalty and no score threshold is stated by this
     tool anywhere — each of those is a field you fill in from your own copy. */
  var REG = {
    name: "Presidential Decree No. 856, Code on Sanitation of the Philippines",
    short: "PD 856",
    irr: "the Implementing Rules and Regulations of PD 856 (the part dealing with food establishments)",
    note:
      "PD 856 and its IRR are real and are the basis of the LGU sanitary permit and the " +
      "sanitary inspection of food establishments. This tool does not reproduce them. Record " +
      "the exact chapter, section and page you read each item from, and the date of the copy " +
      "you read, against that item."
  };

  var RATING_NOTE =
    "A sanitary rating is a determination made by a health officer or sanitary inspector after " +
    "an inspection. This tool cannot make one, does not predict one, and binds nobody. What it " +
    "produces is a self-assessment against the checklist YOU loaded.";

  /* ---------------------------------------------------------------------------
     SHAPES — rendered in the UI and written into the blank export.
     --------------------------------------------------------------------------- */

  var ITEM_SHAPE = [
    { key: "code", type: "text", required: true, about: "Your own reference for the item, copied from your copy of the checklist (for example the item number the inspection form prints)." },
    { key: "area", type: "text", required: false, about: "The heading the item sits under on your copy — water supply, food handlers, refuse, and so on. Used only to group the list." },
    { key: "text", type: "text", required: true, about: "The requirement itself, in the words of the document you copied it from." },
    { key: "source", type: "text", required: true, about: "Which document, chapter and section this item came from. Written by you. An item with no source is reported as unsourced on every output." },
    { key: "sourceDate", type: "date", required: true, about: "The date, edition or revision of the copy you read it from." },
    { key: "points", type: "integer", required: true, about: "The weight the checklist gives this item, as a whole number. If your copy gives no weights, use 1 for every item and say so." },
    { key: "critical", type: "boolean", required: false, about: "True if your copy marks this item critical / demerit-heavy. This tool reports a failed critical item loudly; it does not apply a cap or a penalty of its own." },
    { key: "answer", type: "enum", required: true, about: "One of: not-checked, pass, fail, not-applicable. Starts not-checked. An unchecked item is NOT a passed item." },
    { key: "finding", type: "text", required: false, about: "What you actually found, for a failed item. Appears on the defect list." },
    { key: "fixBy", type: "date", required: false, about: "The date you intend the defect to be corrected by." },
    { key: "fixedOn", type: "date", required: false, about: "The date you corrected it. Recording a correction does not change the answer — re-check the item." }
  ];

  var BAND_SHAPE = [
    { key: "letter", type: "text", required: true, about: "The grade this band carries in your copy (an LGU sanitary rating is commonly written as a letter — A, B, C or D). Copy what your document says; this tool ships no letters." },
    { key: "minPercent", type: "decimal", required: true, about: "The lowest score, as a percentage, that falls in this band, read off your copy. Held to one decimal place as an exact whole number of tenths — never a binary float." },
    { key: "meaning", type: "text", required: true, about: "What your copy says the band means. Not written by this tool." },
    { key: "source", type: "text", required: true, about: "Which document, chapter and section the band came from." },
    { key: "effectiveDate", type: "date", required: true, about: "The date the band took effect, or the date of the copy you read." },
    { key: "confirmed", type: "boolean", required: true, about: "You tick this after checking the figure against the document. Until every band is confirmed the tool refuses to name a band at all." }
  ];

  var PERMIT_SHAPE = [
    { key: "kind", type: "enum", required: true, about: "sanitary-permit, health-certificate or other." },
    { key: "label", type: "text", required: true, about: "What this record is — the establishment's sanitary permit, or whose health certificate." },
    { key: "number", type: "text", required: false, about: "The number printed on the permit or certificate. Stays in this browser; it is never put in an exported file name." },
    { key: "issuedOn", type: "date", required: false, about: "Date of issue as printed." },
    { key: "expiresOn", type: "date", required: true, about: "Expiry date as printed. If your document shows no expiry, leave this empty — the tool reports 'no expiry recorded', never 'valid'." },
    { key: "renewalAppliedOn", type: "date", required: false, about: "The date you applied to renew. An application that has not been granted does NOT improve the status." },
    { key: "renewalGrantedOn", type: "date", required: false, about: "The date the renewal was actually granted. Only a granted renewal moves the expiry." },
    { key: "renewedExpiresOn", type: "date", required: false, about: "The expiry printed on the renewed permit or certificate. Required once a renewal is granted." },
    { key: "itemId", type: "text", required: false, about: "The checklist item that requires this document, so the status can name the rule it comes from." },
    { key: "leadDays", type: "integer", required: false, about: "How many days before expiry you want to be warned. Your own working number, not a statutory one." }
  ];

  /* Ships empty. All three. */
  var CHECKLIST = [];
  var BANDS = [];
  var PERMITS = [];

  var EMPTY_WARNINGS = {
    checklist:
      "No checklist is loaded. This tool is assessing nothing. Load the food-establishment " +
      "checklist from your own copy of PD 856 and its IRR, or from the inspection form your " +
      "city or municipal health office uses, one item at a time or as a JSON file in the shape " +
      "shown below.",
    bands:
      "No rating bands are loaded. A score with nothing to compare it against is not a rating, " +
      "so this tool will not name a band until you load the bands from your copy and confirm each one.",
    permits:
      "No permits or health certificates are recorded. An empty list is not a clean list — " +
      "nothing is being tracked."
  };

  var api = {
    DATA_VERSION: DATA_VERSION,
    REG: REG,
    RATING_NOTE: RATING_NOTE,
    ITEM_SHAPE: ITEM_SHAPE,
    BAND_SHAPE: BAND_SHAPE,
    PERMIT_SHAPE: PERMIT_SHAPE,
    CHECKLIST: CHECKLIST,
    BANDS: BANDS,
    PERMITS: PERMITS,
    EMPTY_WARNINGS: EMPTY_WARNINGS
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Pd856Data = api;
})(typeof self !== "undefined" ? self : this);
