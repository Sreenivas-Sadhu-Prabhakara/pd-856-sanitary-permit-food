/* pd-856-sanitary-permit-food — the engine. Pure functions: no DOM, no storage, no network.
 *
 * Three rules are built into every answer this file gives:
 *   1. An unchecked item is not a passed item. not-checked is counted separately and, while
 *      anything is unchecked, the tool refuses to estimate a band and says how many are left.
 *   2. Nothing here is a sanitary rating. A rating is an inspector's determination. The best
 *      this file produces is "the band your own loaded bands put your own answers in".
 *   3. A failure is never quiet. An empty checklist, an unparseable file, a date that is not a
 *      date, a score below every band you loaded — each gets its own loud state, never an
 *      empty result that reads as "all clear".
 *
 * Percentages are whole numbers of TENTHS of a percent (integers). Band comparison is done by
 * cross-multiplication on integers, so a score exactly on a band boundary is decided exactly
 * and no binary float is ever involved.
 *
 * Loaded as a browser global (window.Audit) and as a CommonJS module for node --test.
 */
(function (root) {
  "use strict";

  var ANSWERS = ["not-checked", "pass", "fail", "not-applicable"];
  var ANSWER_LABEL = {
    "not-checked": "Not checked",
    "pass": "Checked — meets it",
    "fail": "Checked — defect",
    "not-applicable": "Not applicable"
  };
  var NO_SOURCE = "no source recorded";

  /* ---- dates ----------------------------------------------------------------------
     Days since 1970-01-01 in UTC. A local-time Date shifts a plain calendar date across a
     day boundary either side of midnight, which is how "expires today" becomes "expired
     yesterday" for a user in Manila. Everything here is UTC and date-only. */

  function parseDay(text) {
    var s = String(text == null ? "" : text).trim();
    if (s === "") return { days: null, empty: true, error: null };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      return { days: null, empty: false, error: "“" + s + "” is not a date in YYYY-MM-DD form." };
    }
    var y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
    var ms = Date.UTC(y, m - 1, d);
    var back = new Date(ms);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() + 1 !== m || back.getUTCDate() !== d) {
      return { days: null, empty: false, error: "“" + s + "” is not a real calendar date." };
    }
    return { days: Math.round(ms / 86400000), empty: false, error: null };
  }

  function formatDay(days) {
    if (days == null) return "";
    var d = new Date(days * 86400000);
    var p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate());
  }

  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }

  /* ---- percentages as integer tenths ------------------------------------------------ */

  /* "92.5" -> 925 tenths. String surgery, so no float ever touches a threshold. */
  function parsePercentTenths(text) {
    var raw = String(text == null ? "" : text).trim();
    var s = raw.replace(/[\s%]/g, "");
    if (s === "") return { tenths: null, empty: true, error: null };
    if (!/^\d{1,3}(\.\d+)?$/.test(s)) {
      return { tenths: null, empty: false, error: "“" + raw + "” is not a percentage. Enter digits only, 0 to 100, no minus sign." };
    }
    var parts = s.split(".");
    var frac = parts[1] || "";
    if (frac.length > 1) {
      return { tenths: null, empty: false, error: "“" + raw + "” has more than one decimal place. Thresholds are held to 0.1%." };
    }
    var tenths = parseInt(parts[0], 10) * 10 + parseInt((frac + "0").slice(0, 1), 10);
    if (tenths > 1000) return { tenths: null, empty: false, error: "“" + raw + "” is more than 100%." };
    return { tenths: tenths, empty: false, error: null };
  }

  function formatTenths(tenths) {
    if (tenths == null) return "—";
    var whole = Math.floor(tenths / 10), frac = tenths % 10;
    return whole + (frac ? "." + frac : "") + "%";
  }

  /* Display only. Half-up to one decimal place; the band decision never uses this. */
  function scorePercentTenths(earned, possible) {
    if (!possible) return null;
    return Math.floor((earned * 2000 + possible) / (2 * possible));
  }

  /* ---- counting ---------------------------------------------------------------------- */

  function answerOf(item) {
    var a = item && item.answer;
    return ANSWERS.indexOf(a) === -1 ? "not-checked" : a;
  }

  function pointsOf(item) {
    var p = item && item.points;
    if (typeof p === "string") p = parseInt(p, 10);
    if (typeof p !== "number" || !isFinite(p) || p < 0) return 0;
    return Math.floor(p);
  }

  function sourceOf(item) {
    var s = String((item && item.source) || "").trim();
    return s === "" ? "" : s;
  }

  function tally(items) {
    var t = {
      total: 0, pass: 0, fail: 0, notChecked: 0, notApplicable: 0,
      criticalTotal: 0, criticalFail: 0, criticalNotChecked: 0,
      unsourced: 0, unsourcedChecked: 0, zeroPoints: 0
    };
    (items || []).forEach(function (it) {
      t.total++;
      var a = answerOf(it);
      if (a === "pass") t.pass++;
      else if (a === "fail") t.fail++;
      else if (a === "not-applicable") t.notApplicable++;
      else t.notChecked++;
      if (it && it.critical) {
        t.criticalTotal++;
        if (a === "fail") t.criticalFail++;
        if (a === "not-checked") t.criticalNotChecked++;
      }
      if (!sourceOf(it)) {
        t.unsourced++;
        if (a !== "not-checked") t.unsourcedChecked++;
      }
      if (pointsOf(it) === 0 && a !== "not-applicable") t.zeroPoints++;
    });
    return t;
  }

  /* Points are integers. "not-applicable" leaves the item out of both halves, which is what a
     checklist means by N/A — it does not quietly award the points. */
  function score(items) {
    var earned = 0, possible = 0, scorable = 0;
    (items || []).forEach(function (it) {
      var a = answerOf(it);
      if (a === "not-applicable") return;
      var p = pointsOf(it);
      possible += p;
      scorable++;
      if (a === "pass") earned += p;
    });
    return { earned: earned, possible: possible, scorable: scorable };
  }

  /* ---- bands --------------------------------------------------------------------------- */

  function bandTenths(b) {
    var v = b && b.minPercentTenths;
    if (typeof v === "string") { var p = parsePercentTenths(v); v = p.error ? null : p.tenths; }
    return (typeof v === "number" && isFinite(v)) ? v : null;
  }

  /* Every reason a loaded band set cannot be used, named one by one. */
  function bandIssues(bands) {
    var list = bands || [], out = [];
    if (!list.length) return [{ kind: "none", text: "No rating bands are loaded." }];
    var seen = {};
    list.forEach(function (b, i) {
      var where = "Band " + (i + 1) + (b && b.letter ? " (" + b.letter + ")" : "");
      var letter = String((b && b.letter) || "").trim();
      if (!letter) out.push({ kind: "letter", text: where + ": no grade letter recorded." });
      else if (seen[letter.toUpperCase()]) out.push({ kind: "duplicate", text: where + ": the grade “" + letter + "” is used by more than one band." });
      else seen[letter.toUpperCase()] = true;
      if (bandTenths(b) == null) out.push({ kind: "threshold", text: where + ": no minimum score recorded." });
      if (!String((b && b.meaning) || "").trim()) out.push({ kind: "meaning", text: where + ": no meaning recorded — what does your copy say this grade means?" });
      if (!String((b && b.source) || "").trim()) out.push({ kind: "source", text: where + ": " + NO_SOURCE + "." });
      if (!String((b && b.effectiveDate) || "").trim()) out.push({ kind: "date", text: where + ": no effective date or edition date recorded." });
      else {
        var d = parseDay(b.effectiveDate);
        if (d.error) out.push({ kind: "date", text: where + ": " + d.error });
      }
      if (!(b && b.confirmed)) out.push({ kind: "confirm", text: where + ": not confirmed against the document yet." });
    });
    var ts = list.map(bandTenths).filter(function (v) { return v != null; });
    var dupT = {};
    ts.forEach(function (v) {
      if (dupT[v]) out.push({ kind: "overlap", text: "Two bands share the same minimum score of " + formatTenths(v) + " — the tool cannot tell which one a score on that boundary falls in." });
      dupT[v] = true;
    });
    return out;
  }

  function bandsUsable(bands) {
    return bandIssues(bands).length === 0;
  }

  /* The band with the highest minimum the score reaches. earned/possible >= min/1000 is tested
     as earned*1000 >= min*possible: integers only, so a score exactly on the boundary is in. */
  function bandFor(bands, earned, possible) {
    if (!possible) return null;
    var best = null, bestT = -1;
    (bands || []).forEach(function (b) {
      var t = bandTenths(b);
      if (t == null) return;
      if (earned * 1000 >= t * possible && t > bestT) { best = b; bestT = t; }
    });
    return best;
  }

  function lowestBand(bands) {
    var best = null, bestT = Infinity;
    (bands || []).forEach(function (b) {
      var t = bandTenths(b);
      if (t != null && t < bestT) { best = b; bestT = t; }
    });
    return best;
  }

  /* ---- the assessment -------------------------------------------------------------------
     status is one of:
       no-checklist      nothing loaded — assessing nothing
       nothing-scorable  items loaded but every one is not-applicable, or all carry 0 points
       incomplete        at least one item not checked — no estimate, count of what is left
       bands-blocked     checklist complete but the bands are missing or unconfirmed
       below-bands       complete and bands usable, but the score reaches no band you loaded
       draft             a band is reached, but something the answer rests on is unsourced
       self-assessed     a band is reached and every item and band carries a source
     An estimate is present only for below-bands (as null + the lowest band named), draft and
     self-assessed. It is never called a rating. */

  function assess(items, bands) {
    var counts = tally(items);
    var sc = score(items);
    var out = {
      status: "no-checklist",
      headline: "No checklist loaded",
      detail: "",
      counts: counts,
      score: sc,
      percentTenths: scorePercentTenths(sc.earned, sc.possible),
      band: null,
      blockers: [],
      warnings: [],
      isEstimate: false,
      draft: true
    };

    if (counts.total === 0) {
      out.detail = "This tool is assessing nothing. Load the food-establishment checklist from your own copy of PD 856 and its IRR before you read anything here as an assessment.";
      out.blockers.push("The checklist is empty.");
      return out;
    }

    if (counts.criticalFail > 0) {
      out.warnings.push(
        plural(counts.criticalFail, "item you marked critical has", "items you marked critical have") +
        " failed. Sanitary codes often cap or void a grade when a critical item fails. This tool does not know what your copy says about that and applies no cap of its own — read your copy."
      );
    }
    if (counts.unsourcedChecked > 0) {
      out.warnings.push(plural(counts.unsourcedChecked, "answered item has", "answered items have") + " " + NO_SOURCE + ".");
    }
    if (counts.zeroPoints > 0) {
      out.warnings.push(plural(counts.zeroPoints, "item carries", "items carry") + " zero points, so it cannot affect the score. Check the weight you entered.");
    }

    if (counts.notChecked > 0) {
      out.status = "incomplete";
      out.headline = plural(counts.notChecked, "item still not checked", "items still not checked");
      out.detail = "No band is estimated while anything is unchecked. An unchecked item is not a passed item — it is an item nobody has looked at. " +
        counts.notChecked + " of " + counts.total + " to go" +
        (counts.criticalNotChecked ? ", " + counts.criticalNotChecked + " of them marked critical" : "") + ".";
      out.blockers.push(plural(counts.notChecked, "item is", "items are") + " not checked.");
      return out;
    }

    if (sc.scorable === 0 || sc.possible === 0) {
      out.status = "nothing-scorable";
      out.headline = "Nothing to score";
      out.detail = sc.scorable === 0
        ? "Every item on the checklist is marked not applicable, so there is nothing to score and nothing to assess."
        : "Every applicable item carries zero points, so the score has no denominator. Enter the weight your copy gives each item (use 1 for every item if your copy gives no weights).";
      out.blockers.push(out.detail);
      return out;
    }

    var issues = bandIssues(bands);
    if (issues.length) {
      out.status = "bands-blocked";
      out.headline = "No band — the bands are not ready";
      out.detail = "Your answers are complete and the score is " + sc.earned + " of " + sc.possible +
        " points, but this tool will not put a letter on that until the bands are loaded from your copy and confirmed.";
      issues.forEach(function (i) { out.blockers.push(i.text); });
      return out;
    }

    var band = bandFor(bands, sc.earned, sc.possible);
    if (!band) {
      var low = lowestBand(bands);
      out.status = "below-bands";
      out.headline = "Below every band you loaded";
      out.detail = "The score is " + sc.earned + " of " + sc.possible + " points (" + formatTenths(out.percentTenths) +
        "), under the lowest band you loaded" + (low ? " — " + String(low.letter).trim() + " at " + formatTenths(bandTenths(low)) : "") +
        ". That is not a pass and it is not a clean result; it means your own bands do not cover this score.";
      out.blockers.push("The score reaches no loaded band.");
      return out;
    }

    out.band = band;
    out.isEstimate = true;
    var unsourcedBand = !String(band.source || "").trim();
    out.draft = counts.unsourcedChecked > 0 || counts.unsourced > 0 || unsourcedBand;
    out.status = out.draft ? "draft" : "self-assessed";
    out.headline = "Self-assessment: band " + String(band.letter).trim();
    out.detail = sc.earned + " of " + sc.possible + " points (" + formatTenths(out.percentTenths) + ") reaches the band you recorded at " +
      formatTenths(bandTenths(band)) + " — “" + String(band.meaning || "").trim() + "”. " +
      "This is your own answers measured against your own loaded bands. It is not a sanitary rating, it predicts nothing, and it binds nobody.";
    if (out.draft) out.warnings.push("Marked DRAFT: not everything this answer rests on carries a source.");
    return out;
  }

  /* ---- defects --------------------------------------------------------------------------
     Every failed item, critical first, each naming the checklist item and where it came from.
     A defect with a correction recorded is still a defect until the item is re-checked. */

  function defects(items) {
    var out = [];
    (items || []).forEach(function (it, i) {
      if (answerOf(it) !== "fail") return;
      out.push({
        index: i,
        id: it.id,
        code: String(it.code || "").trim() || "(no item number)",
        area: String(it.area || "").trim(),
        text: String(it.text || "").trim() || "(no requirement text recorded)",
        source: sourceOf(it) || NO_SOURCE,
        sourceDate: String(it.sourceDate || "").trim(),
        critical: !!it.critical,
        points: pointsOf(it),
        finding: String(it.finding || "").trim(),
        fixBy: String(it.fixBy || "").trim(),
        fixedOn: String(it.fixedOn || "").trim(),
        photos: (it.photos || []).length
      });
    });
    out.sort(function (a, b) {
      if (a.critical !== b.critical) return a.critical ? -1 : 1;
      if (b.points !== a.points) return b.points - a.points;
      return a.index - b.index;
    });
    return out;
  }

  /* Items answered but with no source — reported separately so an unsourced item can never
     pass unnoticed into a defect list or a band. */
  function unsourcedItems(items) {
    return (items || []).filter(function (it) {
      return !sourceOf(it) && answerOf(it) !== "not-checked";
    }).map(function (it) {
      return { id: it.id, code: String(it.code || "").trim() || "(no item number)", text: String(it.text || "").trim() };
    });
  }

  /* ---- permits and health certificates ---------------------------------------------------
     state is one of: error, no-expiry, expired, expires-today, due, valid.
     A renewal that has been applied for but not granted never improves the state. */

  function permitStatus(rec, todayText) {
    var r = rec || {};
    var today = parseDay(todayText);
    var res = {
      state: "error", headline: "", detail: "", daysLeft: null, daysElapsed: null,
      effectiveExpiry: "", renewal: "", itemRef: "", errors: []
    };
    if (today.error || today.empty) {
      res.errors.push("Today's date is not readable: " + (today.error || "it is empty."));
      res.headline = "Cannot work out a status";
      res.detail = res.errors[0];
      return res;
    }

    res.itemRef = String(r.itemSource || "").trim() || NO_SOURCE;

    var applied = parseDay(r.renewalAppliedOn);
    var granted = parseDay(r.renewalGrantedOn);
    var renewed = parseDay(r.renewedExpiresOn);
    var printed = parseDay(r.expiresOn);
    [["expiry date", printed], ["renewal application date", applied], ["renewal grant date", granted], ["renewed expiry date", renewed]]
      .forEach(function (p) { if (p[1].error) res.errors.push("The " + p[0] + " cannot be read: " + p[1].error); });
    if (res.errors.length) {
      res.headline = "Cannot work out a status";
      res.detail = res.errors.join(" ") + " A date this tool cannot read is never treated as no date.";
      return res;
    }

    var useDays = printed.days, useFrom = "the expiry printed on the document";
    if (!granted.empty) {
      if (renewed.empty) {
        res.errors.push("A renewal is recorded as granted on " + formatDay(granted.days) + " but no new expiry date has been entered, so the status below still uses the old expiry.");
      } else {
        useDays = renewed.days;
        useFrom = "the expiry on the renewal granted " + formatDay(granted.days);
        res.renewal = "Renewal granted " + formatDay(granted.days) + "; new expiry " + formatDay(renewed.days) + ".";
      }
    } else if (!applied.empty) {
      /* The whole point: applying is not being granted. */
      res.renewal = "Renewal applied for on " + formatDay(applied.days) + " but not yet granted — this does not change the status below. Until it is granted the document on file is the one that counts.";
    }

    if (useDays == null) {
      res.state = "no-expiry";
      res.headline = "No expiry recorded";
      res.detail = "This record has no expiry date, so this tool cannot say anything about it. That is not the same as valid. Copy the expiry from the document, or write down that the document shows none.";
      return res;
    }

    res.effectiveExpiry = formatDay(useDays);
    var lead = r.leadDays;
    if (typeof lead === "string") lead = parseInt(lead, 10);
    if (typeof lead !== "number" || !isFinite(lead) || lead < 0) lead = 30;

    var diff = useDays - today.days;
    if (diff < 0) {
      res.state = "expired";
      res.daysElapsed = -diff;
      res.headline = "Expired " + plural(-diff, "day", "days") + " ago";
      res.detail = "Expired on " + res.effectiveExpiry + ", which was " + plural(-diff, "day", "days") + " before " + formatDay(today.days) +
        ". Read from " + useFrom + ". It has no days left — it is past.";
    } else if (diff === 0) {
      res.state = "expires-today";
      res.daysLeft = 0;
      res.headline = "Expires today";
      res.detail = "The last day is " + res.effectiveExpiry + " (" + useFrom + ").";
    } else if (diff <= lead) {
      res.state = "due";
      res.daysLeft = diff;
      res.headline = plural(diff, "day left", "days left");
      res.detail = "Expires " + res.effectiveExpiry + ", inside the " + plural(lead, "day", "days") + " warning you set (" + useFrom + ").";
    } else {
      res.state = "valid";
      res.daysLeft = diff;
      res.headline = plural(diff, "day left", "days left");
      res.detail = "Expires " + res.effectiveExpiry + " (" + useFrom + ").";
    }
    return res;
  }

  /* Attach the checklist item that requires a document, so a status names its rule. */
  function withItemSource(rec, items) {
    var out = {}, k;
    for (k in rec) if (Object.prototype.hasOwnProperty.call(rec, k)) out[k] = rec[k];
    var found = null;
    (items || []).forEach(function (it) { if (it && it.id && it.id === rec.itemId) found = it; });
    out.itemSource = found
      ? ("checklist item " + (String(found.code || "").trim() || found.id) + " — " + (sourceOf(found) || NO_SOURCE))
      : "not linked to a checklist item — " + NO_SOURCE;
    return out;
  }

  /* ---- loading a checklist file ------------------------------------------------------- */

  var FILE_KIND = "pd856-selfaudit";

  /* A bad file must not land as an empty checklist that reads as "nothing wrong". */
  function parseFile(text) {
    var res = { ok: false, errors: [], items: null, bands: null, permits: null, meta: null };
    var raw = String(text == null ? "" : text);
    if (raw.trim() === "") { res.errors.push("The file is empty."); return res; }
    var data;
    try { data = JSON.parse(raw); }
    catch (e) { res.errors.push("This is not readable JSON: " + e.message); return res; }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      res.errors.push("The file must be a JSON object with checklist / bands / permits keys.");
      return res;
    }
    if (data.kind && data.kind !== FILE_KIND) {
      res.errors.push("This file says it is “" + String(data.kind) + "”, not a " + FILE_KIND + " file.");
      return res;
    }
    var pick = function (key) {
      if (data[key] == null) return [];
      if (!Array.isArray(data[key])) { res.errors.push("“" + key + "” must be a list."); return []; }
      return data[key];
    };
    var items = pick("checklist"), bands = pick("bands"), permits = pick("permits");
    if (res.errors.length) return res;

    var seenIds = {};
    items = items.map(function (it, i) {
      if (!it || typeof it !== "object") { res.errors.push("Checklist row " + (i + 1) + " is not an object."); return null; }
      var id = String(it.id || "").trim() || ("i-" + (i + 1));
      if (seenIds[id]) { res.errors.push("Checklist row " + (i + 1) + " repeats the id “" + id + "”."); }
      seenIds[id] = true;
      if (!String(it.text || "").trim()) res.errors.push("Checklist row " + (i + 1) + " has no requirement text.");
      if (it.answer != null && ANSWERS.indexOf(String(it.answer)) === -1) {
        res.errors.push("Checklist row " + (i + 1) + " has answer “" + String(it.answer) + "”, which is not one of " + ANSWERS.join(", ") + ".");
      }
      if (it.points != null && !/^\d+$/.test(String(it.points).trim())) {
        res.errors.push("Checklist row " + (i + 1) + " has points “" + String(it.points) + "”, which is not a whole number.");
      }
      return {
        id: id,
        code: String(it.code || "").trim(),
        area: String(it.area || "").trim(),
        text: String(it.text || "").trim(),
        source: String(it.source || "").trim(),
        sourceDate: String(it.sourceDate || "").trim(),
        points: it.points == null ? 1 : Math.floor(Number(it.points)) || 0,
        critical: !!it.critical,
        answer: ANSWERS.indexOf(String(it.answer)) === -1 ? "not-checked" : String(it.answer),
        finding: String(it.finding || "").trim(),
        fixBy: String(it.fixBy || "").trim(),
        fixedOn: String(it.fixedOn || "").trim(),
        photos: Array.isArray(it.photos) ? it.photos.slice() : []
      };
    });

    bands = bands.map(function (b, i) {
      if (!b || typeof b !== "object") { res.errors.push("Band row " + (i + 1) + " is not an object."); return null; }
      var t = null;
      if (b.minPercentTenths != null && /^\d+$/.test(String(b.minPercentTenths))) t = parseInt(b.minPercentTenths, 10);
      else if (b.minPercent != null && String(b.minPercent).trim() !== "") {
        var p = parsePercentTenths(b.minPercent);
        if (p.error) res.errors.push("Band row " + (i + 1) + ": " + p.error);
        else t = p.tenths;
      }
      return {
        id: String(b.id || "").trim() || ("b-" + (i + 1)),
        letter: String(b.letter || "").trim(),
        minPercentTenths: t,
        meaning: String(b.meaning || "").trim(),
        source: String(b.source || "").trim(),
        effectiveDate: String(b.effectiveDate || "").trim(),
        confirmed: !!b.confirmed
      };
    });

    permits = permits.map(function (p, i) {
      if (!p || typeof p !== "object") { res.errors.push("Permit row " + (i + 1) + " is not an object."); return null; }
      return {
        id: String(p.id || "").trim() || ("p-" + (i + 1)),
        kind: ["sanitary-permit", "health-certificate", "other"].indexOf(String(p.kind)) === -1 ? "other" : String(p.kind),
        label: String(p.label || "").trim(),
        number: String(p.number || "").trim(),
        holder: String(p.holder || "").trim(),
        issuedOn: String(p.issuedOn || "").trim(),
        expiresOn: String(p.expiresOn || "").trim(),
        renewalAppliedOn: String(p.renewalAppliedOn || "").trim(),
        renewalGrantedOn: String(p.renewalGrantedOn || "").trim(),
        renewedExpiresOn: String(p.renewedExpiresOn || "").trim(),
        itemId: String(p.itemId || "").trim(),
        leadDays: /^\d+$/.test(String(p.leadDays)) ? parseInt(p.leadDays, 10) : 30
      };
    });

    if (res.errors.length) return res;
    res.ok = true;
    res.items = items;
    res.bands = bands;
    res.permits = permits;
    res.meta = {
      source: String(data.checklistSource || "").trim(),
      sourceDate: String(data.checklistSourceDate || "").trim()
    };
    return res;
  }

  var api = {
    ANSWERS: ANSWERS, ANSWER_LABEL: ANSWER_LABEL, NO_SOURCE: NO_SOURCE, FILE_KIND: FILE_KIND,
    parseDay: parseDay, formatDay: formatDay, plural: plural,
    parsePercentTenths: parsePercentTenths, formatTenths: formatTenths, scorePercentTenths: scorePercentTenths,
    answerOf: answerOf, pointsOf: pointsOf,
    tally: tally, score: score,
    bandTenths: bandTenths, bandIssues: bandIssues, bandsUsable: bandsUsable, bandFor: bandFor, lowestBand: lowestBand,
    assess: assess, defects: defects, unsourcedItems: unsourcedItems,
    permitStatus: permitStatus, withItemSource: withItemSource,
    parseFile: parseFile
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Audit = api;
})(typeof self !== "undefined" ? self : this);
