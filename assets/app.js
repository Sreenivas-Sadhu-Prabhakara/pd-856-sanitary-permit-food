/* pd-856-sanitary-permit-food — the UI. All logic lives in audit.js; the printed layout lives
 * in report.js. This file only renders and stores.
 *
 * Storage: this browser, this device, nothing else. No fetch, no XHR, no form submission —
 * the page's CSP sets connect-src 'none' and form-action 'none', so an accidental upload is
 * not possible. A photo is read with FileReader and shrunk on a canvas; it never leaves here.
 */
(function () {
  "use strict";

  var D = window.Pd856Data, A = window.Audit, Rep = window.Report;
  var KEY = "pd856-selfaudit-v1", PKEY = "pd856-photos-v1";
  var PHOTO_MAX_EDGE = 1024, PHOTO_QUALITY = 0.72;

  function $(id) { return document.getElementById(id); }

  function h(tag, attrs, kids) {
    var n = document.createElement(tag), k;
    if (attrs) for (k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "html") n.innerHTML = attrs[k];
      else if (attrs[k] != null && attrs[k] !== false) n.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function todayISO() {
    var d = new Date(), p = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  /* ---- state ------------------------------------------------------------------------ */

  var BLANK = {
    version: D.DATA_VERSION, establishment: "", lgu: "", assessedOn: todayISO(),
    checklistSource: "", checklistSourceDate: "", items: [], bands: [], permits: [], seq: 0
  };

  function loadState() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return JSON.parse(JSON.stringify(BLANK));
      var s = JSON.parse(raw);
      Object.keys(BLANK).forEach(function (k) { if (s[k] == null) s[k] = BLANK[k]; });
      return s;
    } catch (e) { return JSON.parse(JSON.stringify(BLANK)); }
  }
  function loadPhotos() {
    try { return JSON.parse(localStorage.getItem(PKEY) || "{}") || {}; } catch (e) { return {}; }
  }

  var S = loadState();
  var PH = loadPhotos();

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); return true; }
    catch (e) { ioMsg("This browser refused to save your work: " + e.message + ". Export the JSON now, before you lose it.", true); return false; }
  }
  function savePhotos() {
    try { localStorage.setItem(PKEY, JSON.stringify(PH)); return true; }
    catch (e) { return false; }
  }
  function nextId(prefix) { S.seq = (S.seq || 0) + 1; return prefix + "-" + S.seq + "-" + Math.random().toString(36).slice(2, 6); }

  function coll(name) { return name === "items" ? S.items : name === "bands" ? S.bands : S.permits; }
  function find(name, id) {
    var list = coll(name), i;
    for (i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ---- messages ----------------------------------------------------------------------- */

  function msgList(node, lines) {
    clear(node);
    lines.forEach(function (m) {
      node.appendChild(h("li", { text: typeof m === "string" ? m : m.text, "class": (m && m.bad) ? "bad" : null }));
    });
  }
  function ioMsg(text, bad) { msgList($("io-msgs"), [{ text: text, bad: !!bad }]); }

  /* ---- shape tables (the published shape, in place of an example file) ----------------- */

  function renderShape(boxId, shape) {
    var body = $(boxId).querySelector("tbody");
    clear(body);
    shape.forEach(function (f) {
      body.appendChild(h("tr", null, [
        h("td", { "class": "key", text: f.key }),
        h("td", { "class": "ty", text: f.type + (f.required ? " · required" : "") }),
        h("td", { text: f.about })
      ]));
    });
  }

  /* ---- generic editable field --------------------------------------------------------- */

  function field(c, rec, key, label, opts) {
    var o = opts || {};
    var id = "f-" + c + "-" + rec.id + "-" + key;
    var input;
    if (o.textarea) {
      input = h("textarea", { id: id, rows: o.rows || 2, maxlength: o.maxlength || 400, placeholder: o.placeholder || "" });
      input.value = rec[key] == null ? "" : String(rec[key]);
    } else if (o.select) {
      input = h("select", { id: id });
      o.select.forEach(function (opt) {
        var el = h("option", { value: opt.value, text: opt.label });  /* explicit value, always */
        if (String(rec[key] == null ? "" : rec[key]) === opt.value) el.setAttribute("selected", "");
        input.appendChild(el);
      });
      input.value = String(rec[key] == null ? "" : rec[key]);
    } else {
      input = h("input", { id: id, type: o.type || "text", maxlength: o.maxlength || 200, autocomplete: "off", inputmode: o.inputmode || null, placeholder: o.placeholder || "" });
      input.value = o.display ? o.display(rec[key]) : (rec[key] == null ? "" : String(rec[key]));
    }
    input.setAttribute("data-c", c);
    input.setAttribute("data-i", rec.id);
    input.setAttribute("data-k", key);
    if (o.parse) input.setAttribute("data-parse", o.parse);
    var lab = h("label", { "for": id, text: label });
    if (o.hint) lab.appendChild(h("span", { "class": "hint", text: " " + o.hint }));
    var wrap = h("div", { "class": "field" + (o.wide ? " wide" : "") }, [lab, input]);
    if (o.note) wrap.appendChild(h("p", { "class": "fine", text: o.note }));
    wrap.appendChild(h("p", { "class": "fine bad-text", id: id + "-err" }));
    return wrap;
  }

  function tick(c, rec, key, label, disabled, hint) {
    var box = h("input", { type: "checkbox" });
    box.checked = !!rec[key];
    if (disabled) box.disabled = true;
    box.setAttribute("data-c", c); box.setAttribute("data-i", rec.id); box.setAttribute("data-k", key);
    var l = h("label", { "class": "tick" }, [box, h("span", { text: label })]);
    var wrap = h("div", { "class": "field" }, [l]);
    if (hint != null) wrap.appendChild(h("p", { "class": "fine bad-text", id: "hint-" + rec.id, text: disabled ? hint : "" }));
    return wrap;
  }

  /* The chips, the band confirmation and the permit status all depend on what is typed. They
     are patched in place rather than by rebuilding the row: rebuilding a list on blur throws
     the user out of the field they just tabbed into. */
  function chipBox(rec, chips) {
    return h("span", { "class": "chipbox", id: "chips-" + rec.id }, chips);
  }

  function chipsFor(c, rec) {
    var out = [];
    if (c === "items") {
      if (rec.critical) out.push(h("span", { "class": "chip bad", text: "critical" }));
      if (!String(rec.source || "").trim()) out.push(h("span", { "class": "chip warn", text: "unsourced" }));
      if (A.answerOf(rec) === "not-checked") out.push(h("span", { "class": "chip warn", text: "not checked" }));
    } else if (c === "bands") {
      var ok = rec.confirmed && !bandMissing(rec).length;
      out.push(h("span", { "class": "chip " + (ok ? "ok" : "warn"), text: ok ? "confirmed" : "unconfirmed" }));
    } else {
      var st = A.permitStatus(A.withItemSource(rec, S.items), todayISO());
      var tone = st.state === "valid" ? "ok" : (st.state === "due" || st.state === "expires-today") ? "warn" : "bad";
      out.push(h("span", { "class": "chip " + tone, text: st.headline }));
    }
    return out;
  }

  function bandMissing(b) {
    var m = [];
    if (!String(b.letter || "").trim()) m.push("the grade");
    if (A.bandTenths(b) == null) m.push("the minimum score");
    if (!String(b.meaning || "").trim()) m.push("what it means");
    if (!String(b.source || "").trim()) m.push("where you read it");
    if (!String(b.effectiveDate || "").trim()) m.push("the effective date");
    return m;
  }

  function refreshRow(c, rec) {
    var chips = $("chips-" + rec.id);
    if (chips) { clear(chips); chipsFor(c, rec).forEach(function (x) { chips.appendChild(x); }); }
    if (c === "bands") {
      var missing = bandMissing(rec);
      var box = document.querySelector('input[data-c="bands"][data-i="' + rec.id + '"][data-k="confirmed"]');
      if (box) {
        box.disabled = missing.length > 0;
        if (missing.length && rec.confirmed) { rec.confirmed = false; box.checked = false; }
      }
      var hint = $("hint-" + rec.id);
      if (hint) hint.textContent = missing.length ? "You cannot confirm this band until you fill in " + missing.join(", ") + "." : "";
    }
    if (c === "permits") {
      var block = $("status-" + rec.id);
      if (block) { clear(block); statusLines(rec).forEach(function (p) { block.appendChild(p); }); }
    }
  }

  function delBtn(c, id, label) {
    var b = h("button", { type: "button", "class": "btn ghost del", text: label || "Remove" });
    b.setAttribute("data-del", c); b.setAttribute("data-i", id);
    return b;
  }

  /* ---- checklist ---------------------------------------------------------------------- */

  var ANSWER_OPTS = A.ANSWERS.map(function (a) { return { value: a, label: A.ANSWER_LABEL[a] }; });

  function itemCard(it, n) {
    var cls = "rowcard" + (it.critical ? " crit" : "") + (A.answerOf(it) === "fail" ? " failrow" : "");
    var head = h("div", { "class": "rowcard-head" }, [
      h("span", { "class": "code", text: "item " + n + (it.code ? " · " + it.code : "") }),
      chipBox(it, chipsFor("items", it)),
      h("span", { "class": "sp" }), delBtn("items", it.id)
    ]);

    return h("div", { "class": cls }, [
      head,
      field("items", it, "answer", "Your answer", { select: ANSWER_OPTS }),
      field("items", it, "text", "The requirement, in the words of your document", { textarea: true, rows: 2, placeholder: "copy it, do not paraphrase from memory" }),
      h("div", { "class": "row2" }, [
        field("items", it, "code", "Item number on your copy", { maxlength: 40, placeholder: "e.g. 7(b)" }),
        field("items", it, "area", "Heading it sits under", { maxlength: 60, placeholder: "e.g. Water supply" })
      ]),
      h("div", { "class": "row2" }, [
        field("items", it, "points", "Points this item carries", { type: "text", inputmode: "numeric", parse: "int", maxlength: 5, hint: "whole number" }),
        tick("items", it, "critical", "My copy marks this item critical")
      ]),
      h("div", { "class": "row2" }, [
        field("items", it, "source", "Where you read it", { maxlength: 200, placeholder: "document, chapter, section, page" }),
        field("items", it, "sourceDate", "Date / edition of that copy", { maxlength: 60, placeholder: "e.g. 2026-01" })
      ])
    ]);
  }

  function renderChecklist() {
    var box = $("checklist");
    clear(box);
    if (!S.items.length) {
      box.appendChild(h("div", { "class": "empty", text: D.EMPTY_WARNINGS.checklist }));
      return;
    }
    var areas = [], byArea = {};
    S.items.forEach(function (it) {
      var a = String(it.area || "").trim() || "No heading";
      if (!byArea[a]) { byArea[a] = []; areas.push(a); }
      byArea[a].push(it);
    });
    var n = 0;
    areas.forEach(function (a) {
      box.appendChild(h("div", { "class": "area-head", text: a }));
      byArea[a].forEach(function (it) { n++; box.appendChild(itemCard(it, n)); });
    });
  }

  /* ---- bands ---------------------------------------------------------------------------- */

  function bandCard(b, n) {
    var missing = bandMissing(b);
    return h("div", { "class": "rowcard" }, [
      h("div", { "class": "rowcard-head" }, [
        h("span", { "class": "code", text: "band " + n }), chipBox(b, chipsFor("bands", b)),
        h("span", { "class": "sp" }), delBtn("bands", b.id)
      ]),
      h("div", { "class": "row2" }, [
        field("bands", b, "letter", "Grade as your document writes it", { maxlength: 12, placeholder: "copy it from your copy" }),
        field("bands", b, "minPercentTenths", "Lowest score in this band", {
          inputmode: "decimal", maxlength: 7, parse: "percent", placeholder: "%, one decimal place",
          display: function (v) { return v == null ? "" : (Math.floor(v / 10) + (v % 10 ? "." + (v % 10) : "")); }
        })
      ]),
      field("bands", b, "meaning", "What your document says this grade means", { textarea: true, rows: 2 }),
      h("div", { "class": "row2" }, [
        field("bands", b, "source", "Where you read it", { maxlength: 200, placeholder: "document, chapter, section, page" }),
        field("bands", b, "effectiveDate", "Effective date / date of that copy", { type: "date" })
      ]),
      tick("bands", b, "confirmed", "I have checked this band against the document itself", missing.length > 0,
        "You cannot confirm this band until you fill in " + missing.join(", ") + ".")
    ]);
  }

  function renderBands() {
    var box = $("bands");
    clear(box);
    if (!S.bands.length) { box.appendChild(h("div", { "class": "empty", text: D.EMPTY_WARNINGS.bands })); return; }
    /* What is still missing is listed live in the self-assessment card, so it is not
       repeated here where it would go stale between renders. */
    S.bands.forEach(function (b, i) { box.appendChild(bandCard(b, i + 1)); });
  }

  /* ---- defects and the photo record ------------------------------------------------------ */

  function photoStrip(it) {
    var strip = h("div", { "class": "photos" });
    (it.photos || []).forEach(function (pid) {
      var url = PH[pid];
      if (!url) {
        strip.appendChild(h("div", { "class": "photo" }, [h("div", { "class": "cap bad-text", text: "a photo for this item is missing from this browser's storage" })]));
        return;
      }
      var del = h("button", { type: "button", title: "Delete this photo", text: "×" });
      del.setAttribute("data-photo-del", pid); del.setAttribute("data-i", it.id);
      strip.appendChild(h("div", { "class": "photo" }, [h("img", { src: url, alt: "Correction photo for checklist item " + (it.code || it.id) }), del]));
    });
    var fid = "ph-" + it.id;
    var inp = h("input", { type: "file", id: fid, accept: "image/*", "class": "sr" });
    inp.setAttribute("data-photo-add", it.id);
    strip.appendChild(h("div", { "class": "photo" }, [
      h("label", { "class": "btn ghost filelabel", "for": fid, text: "+ Photo" }), inp
    ]));
    return strip;
  }

  function renderDefects() {
    var box = $("defects");
    clear(box);
    var a = A.assess(S.items, S.bands);
    if (!S.items.length) {
      box.appendChild(h("div", { "class": "empty", text: "No checklist is loaded, so there is no defect list. That is not a clean kitchen — it is an empty tool." }));
      return;
    }
    var defs = A.defects(S.items);
    if (a.counts.notChecked > 0) {
      box.appendChild(h("div", { "class": "empty", text: A.plural(a.counts.notChecked, "item has", "items have") + " not been checked yet, so this list is incomplete. Finish the walk-through before you act on it." }));
    }
    if (!defs.length) {
      box.appendChild(h("div", { "class": a.counts.notChecked ? "note" : "note ok", text: a.counts.notChecked ? "No defect among the items you have checked so far." : "Every item was checked and none was marked a defect. That is your own reading of your own checklist — not an inspection result." }));
      return;
    }
    defs.forEach(function (d) {
      var it = find("items", d.id);
      box.appendChild(h("div", { "class": "rowcard " + (d.critical ? "crit" : "failrow") }, [
        h("div", { "class": "rowcard-head" }, [
          d.critical ? h("span", { "class": "chip bad", text: "critical" }) : null,
          h("span", { "class": "code", text: d.code + " · " + A.plural(d.points, "point", "points") }),
          h("span", { "class": "sp" })
        ]),
        h("p", { text: d.text }),
        h("p", { "class": "fine" + (d.source === A.NO_SOURCE ? " warn" : ""), text: "Source: " + d.source + (d.sourceDate ? " (copy of " + d.sourceDate + ")" : "") }),
        field("items", it, "finding", "What you found", { textarea: true, rows: 2, placeholder: "e.g. no soap at the handwashing point in the prep area" }),
        h("div", { "class": "row2" }, [
          field("items", it, "fixBy", "Fix by", { type: "date" }),
          field("items", it, "fixedOn", "Corrected on", { type: "date" })
        ]),
        h("p", { "class": "fine", text: "Photos of the correction (kept on this device only). Recording a correction does not change the answer — re-check the item above." }),
        photoStrip(it)
      ]));
    });
  }

  function photoUsage() {
    var bytes = 0, k;
    for (k in PH) if (Object.prototype.hasOwnProperty.call(PH, k)) bytes += PH[k].length;
    var count = Object.keys(PH).length;
    $("photo-usage").textContent = count
      ? count + " photo" + (count === 1 ? "" : "s") + " stored in this browser, about " + Math.round(bytes / 1024) + " KB. Browser storage is small and is not a backup — keep the originals in your phone's gallery too."
      : "No photos stored. Photos are shrunk in the browser and saved on this device only; they are never uploaded.";
  }

  /* ---- permits -------------------------------------------------------------------------- */

  var KIND_OPTS = [
    { value: "sanitary-permit", label: "Sanitary permit (the establishment)" },
    { value: "health-certificate", label: "Health certificate (a food handler)" },
    { value: "other", label: "Other document" }
  ];

  function itemOptions() {
    return [{ value: "", label: "— not linked to a checklist item —" }].concat(S.items.map(function (it) {
      return { value: it.id, label: (String(it.code || "").trim() || it.id) + " · " + String(it.text || "").slice(0, 60) };
    }));
  }

  function statusLines(p) {
    var st = A.permitStatus(A.withItemSource(p, S.items), todayISO());
    var lines = [h("p", { "class": "fine", text: st.detail })];
    if (st.renewal) lines.push(h("p", { "class": "fine warn", text: st.renewal }));
    st.errors.forEach(function (e) { lines.push(h("p", { "class": "fine bad-text", text: e })); });
    lines.push(h("p", { "class": "fine", text: "Required by: " + st.itemRef }));
    return lines;
  }

  function permitCard(p, n) {
    return h("div", { "class": "rowcard" }, [
      h("div", { "class": "rowcard-head" }, [
        h("span", { "class": "code", text: "record " + n }),
        chipBox(p, chipsFor("permits", p)),
        h("span", { "class": "sp" }), delBtn("permits", p.id)
      ]),
      h("div", { id: "status-" + p.id }, statusLines(p)),
      h("div", { "class": "row2" }, [
        field("permits", p, "label", "What this record is", { maxlength: 120, placeholder: "e.g. sanitary permit, or health certificate — cook" }),
        field("permits", p, "kind", "Kind", { select: KIND_OPTS })
      ]),
      h("div", { "class": "row2" }, [
        field("permits", p, "number", "Number on the document", { maxlength: 60 }),
        field("permits", p, "holder", "Held by", { maxlength: 90, hint: "personal data — stays on this device" })
      ]),
      field("permits", p, "itemId", "Checklist item that requires it", { select: itemOptions() }),
      h("div", { "class": "row2" }, [
        field("permits", p, "issuedOn", "Issued on", { type: "date" }),
        field("permits", p, "expiresOn", "Expires on", { type: "date", hint: "leave empty if the document shows none" })
      ]),
      h("div", { "class": "row2" }, [
        field("permits", p, "renewalAppliedOn", "Renewal applied for on", { type: "date" }),
        field("permits", p, "renewalGrantedOn", "Renewal granted on", { type: "date" })
      ]),
      h("div", { "class": "row2" }, [
        field("permits", p, "renewedExpiresOn", "New expiry on the renewal", { type: "date" }),
        field("permits", p, "leadDays", "Warn me this many days ahead", { inputmode: "numeric", parse: "int", maxlength: 4, hint: "your own number" })
      ])
    ]);
  }

  function renderPermits() {
    var box = $("permits");
    clear(box);
    if (!S.permits.length) { box.appendChild(h("div", { "class": "empty", text: D.EMPTY_WARNINGS.permits })); return; }
    S.permits.forEach(function (p, i) { box.appendChild(permitCard(p, i + 1)); });
  }

  /* ---- the self-assessment card ------------------------------------------------------- */

  function renderVerdict() {
    var a = A.assess(S.items, S.bands);
    var card = $("verdict");
    card.setAttribute("data-status", a.status);
    $("v-kicker").textContent = a.status === "draft" ? "DRAFT self-assessment · not a rating"
      : a.isEstimate ? "Self-assessment · not a rating" : "No band · not a rating";
    $("v-headline").textContent = a.headline;
    $("v-detail").textContent = a.detail;

    var counts = $("v-counts");
    clear(counts);
    [
      { n: a.counts.pass, l: "checked — meets it", c: "ps" },
      { n: a.counts.fail, l: "checked — defect", c: "fl" },
      { n: a.counts.notChecked, l: "NOT CHECKED", c: "nc" },
      { n: a.counts.notApplicable, l: "not applicable", c: "" }
    ].forEach(function (x) {
      counts.appendChild(h("div", { "class": "count " + x.c }, [h("b", { text: String(x.n) }), h("span", { text: x.l })]));
    });
    if (a.score.possible) {
      counts.appendChild(h("div", { "class": "count" }, [
        h("b", { text: a.score.earned + "/" + a.score.possible }),
        h("span", { text: "points · " + A.formatTenths(a.percentTenths) })
      ]));
    }

    msgList($("v-msgs"), a.blockers.map(function (b) { return { text: b, bad: true }; })
      .concat(a.warnings.map(function (w) { return { text: w, bad: false }; })));
  }

  /* ---- the printable sheet (layout comes from report.js) --------------------------------- */

  function renderSheet() {
    var r = Rep.buildReport({
      establishment: S.establishment, lgu: S.lgu, assessedOn: S.assessedOn,
      checklistSource: S.checklistSource, checklistSourceDate: S.checklistSourceDate,
      items: S.items, bands: S.bands, permits: S.permits
    }, todayISO());
    var box = $("sheet");
    clear(box);
    box.appendChild(h("h2", { text: r.title }));
    box.appendChild(h("div", { "class": "sheet-stamp", text: r.stamp }));
    if (r.draft) box.appendChild(h("div", { "class": "sheet-draft", text: "DRAFT — not everything this sheet rests on carries a source" }));
    box.appendChild(h("p", { text: r.disclaimer }));

    r.blocks.forEach(function (b) {
      box.appendChild(h("h3", { text: b.heading }));
      if (b.type === "kv") {
        var t = h("table", { "class": "sheet-table" });
        b.rows.forEach(function (row) {
          t.appendChild(h("tr", null, [h("th", { "class": "kcol", text: row.k }), h("td", { text: row.v })]));
        });
        box.appendChild(t);
      } else if (b.type === "list") {
        var ul = h("ul", { "class": "sheet-list" + (b.tone === "bad" ? " bad" : "") });
        b.lines.forEach(function (l) { ul.appendChild(h("li", { text: l })); });
        box.appendChild(ul);
      } else if (b.type === "table") {
        if (!b.rows.length) {
          box.appendChild(h("div", { "class": "sheet-empty", text: b.empty }));
        } else {
          var tb = h("table", { "class": "sheet-table" });
          tb.appendChild(h("tr", null, b.cols.map(function (c) { return h("th", { text: c }); })));
          b.rows.forEach(function (row) { tb.appendChild(h("tr", null, row.map(function (c) { return h("td", { text: c }); }))); });
          box.appendChild(tb);
        }
        if (b.note) box.appendChild(h("div", { "class": "sheet-empty", text: b.note }));
      }
    });
    box.appendChild(h("div", { "class": "sheet-foot", text: "Produced by the Open MSME PD 856 self-audit tool, layout " + r.layoutVersion + ", on " + r.generatedOn + ". The tool's own layout, not a prescribed form. No figure on this sheet was supplied by the tool." }));
  }

  /* ---- render everything ------------------------------------------------------------------ */

  function renderAll() {
    renderChecklist(); renderBands(); renderDefects(); renderPermits(); renderVerdict(); renderSheet(); photoUsage();
  }
  function renderDerived() { renderVerdict(); renderSheet(); }

  /* ---- editing ---------------------------------------------------------------------------- */

  function setField(node) {
    var c = node.getAttribute("data-c"), id = node.getAttribute("data-i"), k = node.getAttribute("data-k");
    var rec = find(c, id);
    if (!rec) return false;
    var err = document.getElementById(node.id + "-err");
    if (err) err.textContent = "";
    node.removeAttribute("aria-invalid");

    if (node.type === "checkbox") { rec[k] = node.checked; return true; }
    var parse = node.getAttribute("data-parse");
    if (parse === "percent") {
      var p = A.parsePercentTenths(node.value);
      if (p.error) { rec[k] = null; if (err) err.textContent = p.error; node.setAttribute("aria-invalid", "true"); }
      else rec[k] = p.empty ? null : p.tenths;
    } else if (parse === "int") {
      var raw = String(node.value).trim();
      if (raw === "") rec[k] = k === "leadDays" ? 30 : 0;
      else if (!/^\d+$/.test(raw)) { if (err) err.textContent = "“" + raw + "” is not a whole number."; node.setAttribute("aria-invalid", "true"); }
      else rec[k] = parseInt(raw, 10);
    } else {
      rec[k] = node.value;
      if (node.type === "date" && node.value) {
        var d = A.parseDay(node.value);
        if (d.error) { if (err) err.textContent = d.error; node.setAttribute("aria-invalid", "true"); }
      }
    }
    return true;
  }

  /* Typing updates the record, that row's own chips and status, and the derived panels.
     It never rebuilds a list: rebuilding one under the cursor throws the user out of the box
     they are typing in, and on blur it throws them out of the box they just tabbed into. */
  function edited(n) {
    if (!setField(n)) return;
    var rec = find(n.getAttribute("data-c"), n.getAttribute("data-i"));
    if (rec) refreshRow(n.getAttribute("data-c"), rec);  /* may un-confirm a band, so save after */
    save();
    renderDerived();
  }

  document.addEventListener("input", function (ev) {
    var n = ev.target;
    if (!n || !n.getAttribute || !n.getAttribute("data-c")) return;
    if (n.type === "checkbox" || n.tagName === "SELECT") return;
    edited(n);
  });

  /* A select or a tick changes which rows exist and how they read: full re-render, and the
     control the user clicked is not one they are typing into. */
  document.addEventListener("change", function (ev) {
    var n = ev.target;
    if (!n || !n.getAttribute) return;
    if (n.getAttribute("data-c")) {
      if (n.type === "checkbox" || n.tagName === "SELECT") {
        if (setField(n)) { save(); renderAll(); }
      } else {
        edited(n);
      }
      return;
    }
    var addTo = n.getAttribute("data-photo-add");
    if (addTo && n.files && n.files[0]) { addPhoto(addTo, n.files[0]); n.value = ""; }
  });

  document.addEventListener("click", function (ev) {
    var n = ev.target;
    if (!n || !n.getAttribute) return;
    var dc = n.getAttribute("data-del");
    if (dc) {
      var id = n.getAttribute("data-i");
      var list = coll(dc), i;
      for (i = 0; i < list.length; i++) if (list[i].id === id) {
        if (dc === "items") (list[i].photos || []).forEach(function (pid) { delete PH[pid]; });
        list.splice(i, 1); break;
      }
      if (dc === "items") savePhotos();
      save(); renderAll();
      return;
    }
    var pid = n.getAttribute("data-photo-del");
    if (pid) {
      var it = find("items", n.getAttribute("data-i"));
      if (it) it.photos = (it.photos || []).filter(function (x) { return x !== pid; });
      delete PH[pid];
      savePhotos(); save(); renderAll();
    }
  });

  /* ---- photos: read, shrink, store — all in this browser --------------------------------- */

  function addPhoto(itemId, file) {
    var it = find("items", itemId);
    if (!it) return;
    if (!/^image\//.test(file.type)) { ioMsg("“" + file.name + "” is not an image, so it was not added.", true); return; }
    var fr = new FileReader();
    fr.onerror = function () { ioMsg("This browser could not read that file. Nothing was saved.", true); };
    fr.onload = function () {
      var img = new Image();
      img.onerror = function () { ioMsg("That file could not be opened as an image. Nothing was saved.", true); };
      img.onload = function () {
        var sc = Math.min(1, PHOTO_MAX_EDGE / Math.max(img.width, img.height));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * sc));
        c.height = Math.max(1, Math.round(img.height * sc));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        var url;
        try { url = c.toDataURL("image/jpeg", PHOTO_QUALITY); }
        catch (e) { ioMsg("This browser refused to process that photo: " + e.message, true); return; }
        var pid = nextId("ph");
        PH[pid] = url;
        if (!savePhotos()) {           /* a failed save must never look like a saved photo */
          delete PH[pid];
          savePhotos();
          ioMsg("There is no room left in this browser's storage, so that photo was NOT saved. Delete some photos, or export and clear.", true);
          return;
        }
        it.photos = (it.photos || []).concat([pid]);
        save(); renderAll();
        ioMsg("Photo attached to item " + (it.code || it.id) + ", stored on this device only.", false);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  /* ---- import / export / blank ------------------------------------------------------------ */

  function download(name, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = h("a", { href: url, download: name });   /* generic name: no establishment, number or person in it */
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportObj(withPhotos) {
    var o = {
      kind: A.FILE_KIND, dataVersion: D.DATA_VERSION, exportedOn: todayISO(),
      establishment: S.establishment, lgu: S.lgu, assessedOn: S.assessedOn,
      checklistSource: S.checklistSource, checklistSourceDate: S.checklistSourceDate,
      checklist: S.items,
      bands: S.bands.map(function (b) {
        var copy = JSON.parse(JSON.stringify(b));
        copy.minPercent = b.minPercentTenths == null ? "" : A.formatTenths(b.minPercentTenths).replace("%", "");
        return copy;
      }),
      permits: S.permits
    };
    if (withPhotos) o.photos = PH;
    return o;
  }

  function blankFile() {
    return {
      kind: A.FILE_KIND, dataVersion: D.DATA_VERSION,
      _readMe: [
        "This file is blank on purpose. This tool ships no checklist and no rating bands, not even an example.",
        "Fill it from your own copy of PD 856 and its Implementing Rules and Regulations, or from the inspection form your city or municipal health office uses.",
        "Every checklist item needs a source. Every band needs a source, an effective date and a confirmation.",
        "Nothing here is a sanitary rating. A rating is an inspector's determination."
      ],
      _shape: { checklistItem: D.ITEM_SHAPE, band: D.BAND_SHAPE, permit: D.PERMIT_SHAPE },
      checklistSource: "", checklistSourceDate: "",
      checklist: [], bands: [], permits: []
    };
  }

  function importFile(file) {
    var fr = new FileReader();
    fr.onerror = function () { ioMsg("This browser could not read that file. Nothing was changed.", true); };
    fr.onload = function () {
      var res = A.parseFile(fr.result);
      if (!res.ok) {
        msgList($("io-msgs"), [{ text: "That file was not loaded. Nothing was changed.", bad: true }]
          .concat(res.errors.map(function (e) { return { text: e, bad: true }; })));
        return;
      }
      S.items = res.items; S.bands = res.bands; S.permits = res.permits;
      if (res.meta.source) S.checklistSource = res.meta.source;
      if (res.meta.sourceDate) S.checklistSourceDate = res.meta.sourceDate;
      var data = JSON.parse(fr.result);
      if (data.establishment) S.establishment = String(data.establishment);
      if (data.lgu) S.lgu = String(data.lgu);
      var photoFail = false;
      if (data.photos && typeof data.photos === "object") {
        Object.keys(data.photos).forEach(function (k) { if (typeof data.photos[k] === "string") PH[k] = data.photos[k]; });
        photoFail = !savePhotos();
      }
      save(); bindSetup(); renderAll();
      var lines = [{ text: "Loaded " + S.items.length + " checklist item(s), " + S.bands.length + " band(s) and " + S.permits.length + " permit record(s). Every answer stays not-checked unless the file said otherwise.", bad: false }];
      if (photoFail) lines.push({ text: "The photos in that file did not fit in this browser's storage and were NOT saved.", bad: true });
      msgList($("io-msgs"), lines);
    };
    fr.readAsText(file);
  }

  /* ---- setup fields and buttons -------------------------------------------------------- */

  var SETUP = ["establishment", "lgu", "assessedOn", "checklistSource", "checklistSourceDate"];

  function bindSetup() {
    SETUP.forEach(function (k) {
      var el = $("f-" + k);
      if (!el) return;
      el.value = S[k] == null ? "" : S[k];
      if (!el.getAttribute("data-bound")) {
        el.setAttribute("data-bound", "1");
        el.addEventListener("input", function () { S[k] = el.value; save(); renderSheet(); });
      }
    });
  }

  function start() {
    renderShape("shape-item", D.ITEM_SHAPE);
    renderShape("shape-band", D.BAND_SHAPE);
    renderShape("shape-permit", D.PERMIT_SHAPE);
    $("reg-note").textContent = D.REG.note;
    $("rating-note").textContent = D.RATING_NOTE;

    $("add-item").addEventListener("click", function () {
      S.items.push({ id: nextId("i"), code: "", area: "", text: "", source: "", sourceDate: S.checklistSourceDate || "", points: 1, critical: false, answer: "not-checked", finding: "", fixBy: "", fixedOn: "", photos: [] });
      save(); renderAll();
    });
    $("add-band").addEventListener("click", function () {
      S.bands.push({ id: nextId("b"), letter: "", minPercentTenths: null, meaning: "", source: "", effectiveDate: "", confirmed: false });
      save(); renderAll();
    });
    $("add-permit").addEventListener("click", function () {
      S.permits.push({ id: nextId("p"), kind: "sanitary-permit", label: "", number: "", holder: "", issuedOn: "", expiresOn: "", renewalAppliedOn: "", renewalGrantedOn: "", renewedExpiresOn: "", itemId: "", leadDays: 30 });
      save(); renderAll();
    });
    $("export").addEventListener("click", function () { download("pd-856-self-assessment.json", exportObj(false)); });
    $("export-photos").addEventListener("click", function () { download("pd-856-self-assessment-with-photos.json", exportObj(true)); });
    $("blank").addEventListener("click", function () { download("pd-856-blank-checklist.json", blankFile()); });
    $("import").addEventListener("change", function () { if (this.files && this.files[0]) { importFile(this.files[0]); this.value = ""; } });
    $("print-sheet").addEventListener("click", function () { window.print(); });
    $("go-report").addEventListener("click", function () { $("step-report").scrollIntoView({ block: "start" }); });
    $("clear-all").addEventListener("click", function () {
      if (!window.confirm("Delete every checklist item, band, permit record and photo from this browser? This cannot be undone. Export first if you want a copy.")) return;
      S = JSON.parse(JSON.stringify(BLANK)); PH = {};
      try { localStorage.removeItem(KEY); localStorage.removeItem(PKEY); } catch (e) {}
      bindSetup(); renderAll();
      ioMsg("Everything was deleted from this browser.", false);
    });

    bindSetup();
    renderAll();
  }

  start();
})();
