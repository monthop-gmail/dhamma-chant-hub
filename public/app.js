// หน้าเว็บนี้ไม่ผูกกับบทสวดใดบทหนึ่ง: อ่านทุกอย่างจาก /api/v1 แล้วแสดงเท่าที่ฉบับนั้นมีข้อมูล
const API = "/api/v1";
const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...children) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...children.flat().filter(Boolean));
  return n;
};
const getJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json();
};
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// พฤติกรรมของโหมดตาม tag ของเสียง — tag ที่ไม่รู้จักก็ยังแสดงเป็นโหมดได้ แค่ไม่มีเสียงให้จังหวะเฉพาะตัว
const MODE_BY_TAG = {
  chanting: { sound: "bell", soundLabel: "ระฆัง" },
  walking_meditation: { sound: "wood", soundLabel: "เกราะไม้" },
  sitting_meditation: { sound: "bowl", soundLabel: "ขันทิเบต", every: 4, dim: true, mindBell: true },
};
const CANON_LABEL = {
  canonical: "อยู่ในพระไตรปิฎก",
  canonical_compiled: "คัดจากพระไตรปิฎกมาเรียบเรียง",
  other_canon: "อยู่ในคัมภีร์ฝ่ายมหายาน",
  post_canonical: "แต่งขึ้นภายหลัง",
  modern: "แต่งร่วมสมัย",
};
const CERTAINTY_LABEL = {
  documented: "มีหลักฐาน",
  hypothesis: "ข้อสันนิษฐาน",
  unsettled: "ยังไม่ยุติ",
  unverified: "ยังไม่ได้ตรวจแหล่ง",
};
const TRADITION_LABEL = { theravada: "เถรวาท", mahayana: "มหายาน", vajrayana: "วัชรยาน" };
const SECTION_TAG = { intro: "Intro", verse: "Verse", chorus: "Chorus", bridge: "Bridge", outro: "Outro" };

const state = { work: null, ed: null, tab: "chant", mode: null, filter: "all", query: "", timeline: null, books: null, book: null, jump: null };
const GLOBAL_TABS = ["timeline", "books"];
const PENDING_LABEL = { pending: " (ยังไม่มีเนื้อบท)", in_books: " (มีในหนังสือ)", available: "" };

// ---------- เสียงให้จังหวะ (สังเคราะห์ในเบราว์เซอร์ ไม่ใช้ไฟล์เสียง) ----------
let audioCtx = null;
let beatTimer = null;
function strike(kind) {
  audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
  const t = audioCtx.currentTime;
  const partials = {
    bell: [[880, 0.22, 1.4], [1760, 0.06, 0.7]],
    wood: [[420, 0.4, 0.08], [840, 0.12, 0.05]],
    bowl: [[216, 0.28, 5], [432, 0.14, 4], [648, 0.04, 2.5]],
  }[kind];
  for (const [freq, vol, dur] of partials) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = kind === "wood" ? "triangle" : "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur);
  }
}
function stopBeat() {
  clearInterval(beatTimer);
  beatTimer = null;
}
function toggleBeat(mode) {
  if (beatTimer) return stopBeat();
  const ms = (60000 / mode.bpm) * (mode.every ?? 1);
  strike(mode.sound);
  beatTimer = setInterval(() => strike(mode.sound), ms);
}

// ---------- โหลดข้อมูล ----------
async function init() {
  const index = await getJson(`${API}/index.json`);
  // รายการเลือก: แบ่งกลุ่มตามสถานะเนื้อบท ในแต่ละกลุ่มเรียงตามชื่อ (API เรียง ก–ฮ มาแล้ว)
  const groups = [["available", "มีเนื้อบท"], ["in_books", "มีในหนังสือสวดมนต์"], ["pending", "ยังไม่มีเนื้อบท"]];
  // บทของนิกายอื่นแยกเป็นกลุ่มท้ายสุด
  const other = index.works.filter((w) => w.group === "other_traditions");
  const main = index.works.filter((w) => w.group !== "other_traditions");
  $("work").replaceChildren(
    ...[...groups.map(([status, label]) => [label, main.filter((w) => w.text_status === status)]), ["บทสวดในนิกายอื่น", other]]
      .filter(([, list]) => list.length)
      .map(([label, list]) =>
        el("optgroup", { label: `${label} (${list.length})` }, list.map((w) => el("option", { value: w.id, text: w.title_th }))),
      ),
  );
  $("work").onchange = () => loadWork($("work").value);
  $("edition").onchange = () => loadEdition($("edition").value);
  const params = new URLSearchParams(location.search);
  if (GLOBAL_TABS.includes(params.get("view"))) state.tab = params.get("view");
  state.bookId = params.get("book");
  const first = index.works.some((w) => w.id === params.get("work"))
    ? params.get("work")
    : (index.works.find((w) => w.id === index.default_work) ?? index.works.find((w) => w.text_status === "available") ?? index.works[0])?.id;
  if (!first) return $("panel-chant").replaceChildren(el("p", { text: "ยังไม่มีบทสวดในคลัง" }));
  $("work").value = first;
  await loadWork(first, params.get("edition"));
}

async function loadWork(id, editionId) {
  state.work = await getJson(`${API}/works/${id}.json`);
  $("edition-wrap").hidden = !state.work.editions.length;
  if (!state.work.editions.length) {
    // บทที่ยังไม่มีเนื้อบท: แสดงเฉพาะประวัติการแต่งและเส้นเวลา
    stopBeat();
    state.ed = null;
    if (!GLOBAL_TABS.includes(state.tab)) state.tab = "studio";
    history.replaceState(null, "", `?work=${id}`);
    return render();
  }
  $("edition").replaceChildren(
    ...state.work.editions.map((e) => el("option", { value: e.id, text: e.label_th ?? e.id })),
  );
  const pick = state.work.editions.some((e) => e.id === editionId) ? editionId : state.work.default_edition;
  $("edition").value = pick;
  await loadEdition(pick);
}

async function loadEdition(id) {
  stopBeat();
  const ed = await getJson(`${API}/works/${state.work.id}/editions/${id}.json`);
  state.ed = ed;
  history.replaceState(null, "", `?work=${state.work.id}&edition=${id}`);

  // จัดกลุ่มเสียงเป็น "โหมด": ไฟล์ที่ต่างกันแค่ variant (a/b) อยู่โหมดเดียวกัน
  const modes = new Map();
  for (const t of ed.audio ?? []) {
    const key = t.id.endsWith(`-${t.variant}`) ? t.id.slice(0, -(t.variant.length + 1)) : t.id;
    if (!modes.has(key)) {
      const known = (t.tags ?? []).map((tag) => MODE_BY_TAG[tag]).find(Boolean) ?? {};
      modes.set(key, { key, label: t.label_th, bpm: t.bpm_target ?? null, ...known, tracks: [] });
    }
    modes.get(key).tracks.push(t);
  }
  ed.modes = [...modes.values()];
  ed.people = ed.sections.flatMap((s) =>
    s.lines.flatMap((line) => (line.disciples ?? []).map((d) => ({ ...d, section: s, line }))),
  );
  state.mode = ed.modes[0]?.key ?? null;
  state.filter = "all";
  state.query = "";
  if (state.tab === "directory" && !ed.people.length) state.tab = "chant";
  render();
}

// ---------- แสดงผล ----------
function render() {
  const { ed } = state;
  const tabs = [
    ed && ["chant", "บทสวด"],
    ed?.people.length && ["directory", `ทำเนียบ (${ed.people.length})`],
    ["studio", "ประวัติและที่มา"],
    ["timeline", "ลำดับเวลา"],
    ["books", "หนังสือสวดมนต์"],
  ].filter(Boolean);
  const isGlobal = GLOBAL_TABS.includes(state.tab);
  $("controls").hidden = isGlobal;
  $("tabs").replaceChildren(
    ...tabs.map(([key, label]) =>
      el("button", {
        role: "tab", "aria-selected": String(state.tab === key), text: label,
        onclick: () => { state.tab = key; render(); },
      }),
    ),
  );
  for (const key of ["chant", "directory", "studio", "timeline", "books"]) $(`panel-${key}`).hidden = state.tab !== key;
  renderTimeline();
  renderBooks();
  if (!ed) {
    document.body.classList.remove("dim");
    $("notice").replaceChildren(
      el("div", { class: "notice", hidden: isGlobal },
        el("strong", { text: state.work.title_th }),
        state.work.text_status === "in_books"
          ? " — ยังไม่มีฉบับของบทนี้โดยตรง แต่มีตัวบทอยู่ในหนังสือสวดมนต์ ดูรายการด้านล่าง"
          : ` — ${state.work.text_note_th ?? "ยังไม่มีเนื้อบทในระบบ"}`,
      ),
    );
    return renderStudio();
  }

  const p = ed.provenance;
  const reviewed = p.review.status === "reviewed";
  $("notice").replaceChildren(
    el("div", { class: "notice", hidden: isGlobal },
      el("strong", { text: ed.title_th }),
      ` — ${p.ai_composed ? `แต่งด้วย AI (${p.tool}) ไม่ใช่บทสวดโบราณ` : `ที่มา: ${p.tool ?? "-"}`} · ` +
      (reviewed ? `ตรวจทานแล้วโดย ${p.review.reviewed_by}` : "ยังไม่ผ่านการตรวจทาน"),
    ),
  );
  const mode = ed.modes.find((m) => m.key === state.mode);
  document.body.classList.toggle("dim", Boolean(mode?.dim));
  renderChant(mode);
  if (ed.people.length) renderDirectory();
  renderStudio();
}

function toggleButton(label, cls, invert) {
  const on = invert ? !document.body.classList.contains(cls) : document.body.classList.contains(cls);
  return el("button", {
    "aria-pressed": String(on), text: label,
    onclick: (e) => {
      const next = e.currentTarget.getAttribute("aria-pressed") !== "true";
      e.currentTarget.setAttribute("aria-pressed", String(next));
      document.body.classList.toggle(cls, invert ? !next : next);
    },
  });
}

function renderChant(mode) {
  const { ed } = state;
  const root = $("panel-chant");
  root.replaceChildren();

  if (ed.modes.length) {
    const card = el("div", { class: "card" },
      el("h2", { text: "โหมดและเสียง" }),
      el("div", { class: "row" },
        ed.modes.map((m) =>
          el("button", {
            "aria-pressed": String(m.key === state.mode), text: m.label,
            onclick: () => { stopBeat(); state.mode = m.key; render(); },
          }),
        ),
      ),
    );
    if (mode?.bpm && mode.sound) {
      const beatBtn = el("button", {
        class: "primary", text: `▶ เสียงให้จังหวะ ${mode.soundLabel} ${mode.bpm} BPM`,
        onclick: () => {
          toggleBeat(mode);
          beatBtn.textContent = beatTimer ? "■ หยุดเสียงให้จังหวะ" : `▶ เสียงให้จังหวะ ${mode.soundLabel} ${mode.bpm} BPM`;
        },
      });
      card.append(
        el("div", { class: "row" }, beatBtn,
          mode.mindBell && el("button", { text: "🔔 เคาะระฆังสติ", onclick: () => strike("bell") }),
        ),
      );
    }
    for (const t of mode?.tracks ?? []) {
      card.append(
        el("div", { class: "track" },
          el("div", { class: "meta" },
            el("div", { text: `แบบ ${t.variant.toUpperCase()}` }),
            el("small", { text: `ยาว ${mmss(t.duration_sec)}` }),
          ),
          t.url
            ? el("audio", { controls: true, preload: "none", src: t.url })
            : t.source?.url && el("a", { href: t.source.url, target: "_blank", rel: "noopener", text: "ฟังบน Suno ↗" }),
        ),
      );
    }
    root.append(card);
  }

  const hasTr = ed.sections.some((s) => s.lines.some((l) => l.translation?.th));
  root.append(
    el("div", { class: "row", style: "margin-bottom:12px" },
      hasTr && toggleButton("คำแปล", "no-tr", true),
      ed.sections.some((s) => s.lines.some((l) => l.note_th)) && toggleButton("หมายเหตุ", "no-notes", true),
      ed.people.length > 0 && toggleButton("ชื่อพระสาวก", "no-names", true),
      toggleButton("ตัวใหญ่", "large", false),
    ),
  );

  if (ed.expanded_note_th) root.append(el("p", { class: "hint expanded-hint", text: ed.expanded_note_th }));
  // แสดงทั้งบทตามลำดับการสวด ให้เลื่อนอ่านหรือสวดตามเอง (ไม่มีตัววิ่ง)
  const byId = new Map(ed.sections.map((s) => [s.id, s]));
  const seen = new Set();
  for (const sid of ed.arrangement ?? ed.sections.map((s) => s.id)) {
    const s = byId.get(sid);
    const repeat = seen.has(sid);
    seen.add(sid);
    root.append(
      el("div", { class: "card" },
        el("h2", { text: s.title_th + (repeat ? " (สวดซ้ำ)" : "") }),
        s.lines.map((line) =>
          line.direction_th ? el("div", { class: "line direction", text: line.direction_th }) :
          el("div", { class: line.expanded ? "line expanded" : "line", id: repeat ? null : `L-${sid}-${line.no}` },
            line.label_th && el("div", { class: "cue", text: line.label_th }),
            line.original && el("div", { class: "orig", text: line.original }),
            el("div", { class: "pali", text: line.pali_thai }),
            line.translation?.th && el("div", { class: "tr", text: line.translation.th }),
            line.note_th && el("div", { class: "note", text: `หมายเหตุ: ${line.note_th}` }),
            line.disciples && el("div", { class: "chips" },
              line.disciples.map((d) =>
                el("button", {
                  class: "chip", title: d.epithet_th, text: `${d.order}. ${d.name_th}`,
                  onclick: () => { state.tab = "directory"; state.filter = "all"; state.query = d.name_th; render(); },
                }),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

function renderDirectory() {
  const { ed } = state;
  const root = $("panel-directory");
  const groups = ed.sections.filter((s) => s.lines.some((l) => l.disciples));
  const list = el("div", { class: "card" });
  const count = el("p", { class: "hint" });
  const draw = () => {
    const q = state.query.trim().toLowerCase();
    const hits = ed.people.filter(
      (d) =>
        (state.filter === "all" || d.section.id === state.filter) &&
        (!q || [d.name_th, d.epithet_th, d.id, d.line.pali_thai.replace(/\s+/g, "")]
          .some((v) => v?.toLowerCase().includes(q.replace(/\s+/g, "")))),
    );
    count.textContent = `พบ ${hits.length} จาก ${ed.people.length} องค์ · แตะชื่อเพื่อไปยังบรรทัดในบทสวด`;
    list.replaceChildren(
      ...hits.map((d) =>
        el("button", { class: "person", onclick: () => jumpTo(d) },
          el("span", { class: "no", text: d.order }),
          el("span", { class: "who" },
            el("strong", { text: d.name_th }),
            el("small", { text: [d.epithet_th, d.line.pali_thai].filter(Boolean).join(" · ") }),
          ),
        ),
      ),
    );
    if (!hits.length) list.append(el("p", { class: "hint", text: "ไม่พบชื่อที่ค้นหา" }));
  };
  const chips = el("div", { class: "row" });
  const drawChips = () =>
    chips.replaceChildren(
      ...[{ id: "all", title_th: "ทั้งหมด" }, ...groups].map((g) =>
        el("button", {
          "aria-pressed": String(state.filter === g.id), text: g.title_th.split(":")[0],
          title: g.title_th,
          onclick: () => { state.filter = g.id; drawChips(); draw(); },
        }),
      ),
    );
  const search = el("input", {
    type: "search", placeholder: "ค้นหาชื่อ คำบาลี หรือเอตทัคคะ", "aria-label": "ค้นหาในทำเนียบ", value: state.query,
    oninput: (e) => { state.query = e.target.value; draw(); },
  });
  root.replaceChildren(el("div", { class: "card" }, search, el("div", { class: "row" }, chips), count), list);
  drawChips();
  draw();
}

function jumpTo(d) {
  state.tab = "chant";
  render();
  const target = $(`L-${d.section.id}-${d.line.no}`);
  if (!target) return;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.classList.add("flash");
  setTimeout(() => target.classList.remove("flash"), 2500);
}

function copyButton(getText) {
  return el("button", {
    text: "คัดลอก",
    onclick: async (e) => {
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(getText());
        btn.textContent = "คัดลอกแล้ว";
      } catch {
        btn.textContent = "คัดลอกไม่ได้ เลือกข้อความเองได้";
      }
      setTimeout(() => (btn.textContent = "คัดลอก"), 1800);
    },
  });
}

function lyricsText(ed) {
  const byId = new Map(ed.sections.map((s) => [s.id, s]));
  let verse = 0;
  const numbered = new Map();
  return (ed.arrangement ?? ed.sections.map((s) => s.id))
    .map((sid) => {
      const s = byId.get(sid);
      let tag = SECTION_TAG[s.kind] ?? s.kind;
      if (s.kind === "verse") {
        if (!numbered.has(sid)) numbered.set(sid, ++verse);
        tag += ` ${numbered.get(sid)}`;
      }
      return `[${tag}]\n${s.lines.filter((l) => l.pali_thai).map((l) => l.pali_thai).join("\n")}`;
    })
    .join("\n\n");
}

function yearRange(c) {
  if (c.year_from_be == null) return null;
  return c.year_from_be === c.year_to_be ? `พ.ศ. ${c.year_from_be}` : `พ.ศ. ${c.year_from_be}–${c.year_to_be}`;
}

// การ์ดประวัติการแต่งของตัวบท ใช้ทั้งในแท็บประวัติและแท็บลำดับเวลา
function compositionCard(title, c, extra) {
  return el("div", { class: "card" },
    el("h2", { text: title }),
    el("div", { class: "row" },
      el("span", { class: `tag canon-${c.canon_status}`, text: CANON_LABEL[c.canon_status] }),
      el("span", { class: `tag cert-${c.certainty}`, text: CERTAINTY_LABEL[c.certainty] }),
      (c.traditions ?? []).map((t) => el("span", { class: "tag tradition", text: TRADITION_LABEL[t] })),
      (c.occasions ?? []).map((o) => el("span", { class: "tag occasion", text: `วัน${o}` })),
    ),
    el("p", { class: "when", text: c.period_th }),
    el("p", { text: c.summary_th }),
    c.hypotheses?.length > 0 && el("ul", { class: "hyp" },
      c.hypotheses.map((h) => el("li", { text: [h.label_th, yearRange(h)].filter(Boolean).join(" · ") })),
    ),
    el("p", { class: "hint", text: [c.place_th && `ที่แต่ง: ${c.place_th}`, c.author_th && `ผู้แต่ง: ${c.author_th}`].filter(Boolean).join(" · ") }),
    c.sort_note_th && el("p", { class: "hint", text: c.sort_note_th }),
    c.sources?.length > 0
      ? el("p", { class: "hint" }, "แหล่งอ้างอิง: ",
          c.sources.flatMap((s, i) => [i > 0 && " · ", el("a", { href: s.url, target: "_blank", rel: "noopener", text: s.title })]))
      : c.certainty === "unverified" && el("p", { class: "hint", text: "ยังไม่มีแหล่งอ้างอิงในระบบ" }),
    extra,
  );
}

async function renderTimeline() {
  const root = $("panel-timeline");
  if (state.tab !== "timeline") return;
  state.timeline ??= await getJson(`${API}/timeline.json`);
  if (state.tab !== "timeline") return;
  const occasions = [...new Set(state.timeline.works.flatMap((w) => w.composition.occasions ?? []))];
  const traditions = Object.keys(TRADITION_LABEL).filter((t) => state.timeline.works.some((w) => (w.composition.traditions ?? []).includes(t)));
  const shown = state.timeline.works.filter((w) =>
    (!state.occasion || (w.composition.occasions ?? []).includes(state.occasion)) &&
    (!state.tradition || (w.composition.traditions ?? []).includes(state.tradition)));
  root.replaceChildren(
    el("p", { class: "hint", text: "เรียงบทสวดตามสมัยที่แต่งหรือรวบรวม จากเก่าไปใหม่ บทที่ระบุปีไม่ได้วางตามค่าประมาณ" }),
    occasions.length > 0 && el("div", { class: "row", style: "margin-bottom:12px" },
      [null, ...occasions].map((o) =>
        el("button", {
          "aria-pressed": String((state.occasion ?? null) === o), text: o ? `วัน${o}` : `ทั้งหมด (${state.timeline.works.length})`,
          onclick: () => { state.occasion = o; state.tradition = null; renderTimeline(); },
        }),
      ),
      traditions.map((t) =>
        el("button", {
          "aria-pressed": String(state.tradition === t), text: `ใช้ใน${TRADITION_LABEL[t]}`,
          onclick: () => { state.tradition = state.tradition === t ? null : t; state.occasion = null; renderTimeline(); },
        }),
      ),
    ),
    el("div", { class: "timeline" },
      shown.map((w) =>
        compositionCard(w.title_th, w.composition,
          el("div", { class: "row" },
            el("button", {
              class: w.text_status === "available" ? "primary" : null,
              text: { available: "เปิดบทสวด", in_books: "ดูประวัติ (มีในหนังสือสวดมนต์)", pending: "ดูประวัติ (ยังไม่มีเนื้อบท)" }[w.text_status],
              onclick: () => {
                state.tab = w.text_status === "available" ? "chant" : "studio";
                $("work").value = w.id;
                loadWork(w.id);
                window.scrollTo(0, 0);
              },
            }),
          ),
        ),
      ),
    ),
  );
}

function openBook(bookId, jump) {
  state.tab = "books";
  state.bookId = bookId;
  state.book = null;
  state.jump = jump ?? null;
  render();
}

function openWork(workId) {
  state.tab = "studio";
  $("work").value = workId;
  loadWork(workId);
  window.scrollTo(0, 0);
}

// หนังสือสวดมนต์: เลือกเล่ม แล้วแสดงทุกบทตามลำดับในเล่ม ให้เลื่อนสวดตามได้
async function renderBooks() {
  const root = $("panel-books");
  if (state.tab !== "books") return;
  state.books ??= (await getJson(`${API}/books.json`)).books;
  if (!state.books.length) return root.replaceChildren(el("p", { class: "hint", text: "ยังไม่มีหนังสือสวดมนต์ในคลัง" }));
  state.bookId = state.books.some((b) => b.id === state.bookId) ? state.bookId : state.books[0].id;
  if (state.book?.id !== state.bookId) state.book = await getJson(`${API}/books/${state.bookId}.json`);
  if (state.tab !== "books") return;
  const book = state.book;
  history.replaceState(null, "", `?view=books&book=${book.id}`);

  const picker = el("select", { "aria-label": "หนังสือสวดมนต์", onchange: (e) => openBook(e.target.value) },
    state.books.map((b) => el("option", { value: b.id, selected: b.id === book.id, text: [b.temple_th, b.title_th].filter(Boolean).join(" · ") })),
  );
  root.replaceChildren(
    el("div", { class: "card" },
      el("div", { class: "row" }, picker),
      el("p", { class: "when", text: [book.temple_th, book.title_th].filter(Boolean).join(" · ") }),
      book.temple_confirmed === false && el("div", { class: "note", text: book.temple_note_th ?? "ยังไม่ได้ยืนยันชื่อวัด" }),
      el("p", { class: "hint", text: `มี ${book.item_count} บท นำเข้าเนื้อบทแล้ว ${book.text_count} บท` }),
      book.source?.note_th && el("p", { class: "hint", text: book.source.note_th }),
      el("div", { class: "row" },
        book.parts.map((p) => el("button", { text: p.title_th, onclick: () => $(`part-${p.id}`).scrollIntoView({ behavior: "smooth" }) })),
        toggleButton("ตัวใหญ่", "large", false),
        toggleButton("เฉพาะบทที่มีเนื้อ", "only-text", false),
      ),
    ),
  );
  for (const part of book.parts) {
    root.append(
      el("h2", { class: "part", id: `part-${part.id}`, text: part.title_th }),
      part.note_th && el("p", { class: "hint", text: part.note_th }),
    );
    for (const item of part.items) {
      const w = item.work_info;
      root.append(
        el("div", { class: `card item${item.has_text ? "" : " no-text"}`, id: `item-${part.id}-${item.index}` },
          el("h2", { text: [item.no && `${item.no}.`, item.title_th].filter(Boolean).join(" ") }),
          item.purpose_th && el("p", { class: "hint", text: item.purpose_th }),
          w
            ? el("button", { class: "origin", onclick: () => openWork(w.id) },
                el("span", { class: `tag canon-${w.canon_status}`, text: CANON_LABEL[w.canon_status] }),
                el("span", { text: ` ${w.title_th} · ${w.period_th}` }),
              )
            : el("p", { class: "hint", text: "ยังไม่ได้จับคู่กับบทในคลัง จึงยังไม่มีประวัติ" }),
          item.has_text
            ? item.lines.map((line) =>
                line.direction_th
                  ? el("div", { class: "line direction", text: line.direction_th })
                  : el("div", { class: "line" },
                  el("div", { class: "pali" },
                    line.prefix_th && el("span", { class: "cue", text: `${line.prefix_th} ` }),
                    line.pali_thai,
                    line.after_th && el("span", { class: "cue", text: ` ${line.after_th}` }),
                  ),
                  line.note_th && el("div", { class: "note", text: `หมายเหตุ: ${line.note_th}` }),
                ),
              )
            : el("p", { class: "hint", text: "ยังไม่ได้นำเข้าเนื้อบท" }),
        ),
      );
    }
  }
  if (state.jump) {
    const target = $(`item-${state.jump}`);
    state.jump = null;
    target?.scrollIntoView({ block: "start" });
    target?.classList.add("flash");
    setTimeout(() => target?.classList.remove("flash"), 2500);
  }
}

function renderStudio() {
  const { ed, work } = state;
  const root = $("panel-studio");
  const related = (work.composition.related_works ?? []).map((id) => [...$("work").options].find((o) => o.value === id)).filter(Boolean)
    .sort((a, b) => a.textContent.localeCompare(b.textContent, "th"));
  root.replaceChildren(
    compositionCard("ประวัติการแต่ง", work.composition,
      related.length > 0 && el("div", { class: "row" },
        el("span", { class: "hint", text: "บทที่เกี่ยวข้อง:" }),
        related.map((o) => el("button", { text: o.textContent, onclick: () => { $("work").value = o.value; loadWork(o.value); } })),
      ),
    ),
  );
  if (work.in_books?.length) {
    root.append(
      el("div", { class: "card" },
        el("h2", { text: `พบในหนังสือสวดมนต์ (${work.in_books.length} รายการ)` }),
        work.in_books.map((x) =>
          el("button", { class: "person", onclick: () => openBook(x.book_id, `${x.part_id}-${x.index}`) },
            el("span", { class: "no", text: x.no ?? "•" }),
            el("span", { class: "who" },
              el("strong", { text: x.title_th }),
              el("small", { text: [x.temple_th, x.book_title_th, x.part_title_th, x.has_text ? "มีเนื้อบท" : "ยังไม่มีเนื้อบท"].filter(Boolean).join(" · ") }),
            ),
          ),
        ),
      ),
    );
  }
  if (!ed) return;
  const p = ed.provenance;
  root.append(
    el("div", { class: "card" },
      el("h2", { text: "ที่มาของฉบับนี้" }),
      el("div", {}, `เครื่องมือ: ${p.tool ?? "-"} · สร้างเมื่อ ${ed.created ?? "-"}` + (p.derived_from ? ` · แก้จากฉบับ ${p.derived_from}` : "")),
      p.review.note && el("p", { class: "hint", text: p.review.note }),
      p.translation?.th && el("p", { class: "hint", text: `คำแปลไทย: ${p.translation.th.by} · ${p.translation.th.note}` }),
      p.changelog?.length > 0 && el("details", {},
        el("summary", { text: `สิ่งที่แก้จากฉบับก่อน (${p.changelog.length} ข้อ)` }),
        el("ul", {}, p.changelog.map((c) => el("li", { text: c }))),
      ),
      el("div", { class: "row" },
        ed.audio_playlist_url && el("a", { href: ed.audio_playlist_url, target: "_blank", rel: "noopener", text: "เพลย์ลิสต์เสียง ↗" }),
        el("a", { href: `${API}/works/${state.work.id}/editions/${ed.id}.json`, text: "JSON ของฉบับนี้" }),
      ),
    ),
  );
  const styles = Object.entries(ed.suno_styles ?? {});
  if (styles.length) {
    root.append(
      el("div", { class: "card" },
        el("h2", { text: "Style of Music สำหรับ Suno" }),
        styles.map(([key, text]) =>
          el("div", { style: "margin-top:10px" },
            el("div", { class: "row" }, el("strong", { text: ed.modes.find((m) => m.key === key)?.label ?? key }), copyButton(() => text)),
            el("pre", { text }),
          ),
        ),
      ),
    );
  }
  const lyrics = lyricsText(ed);
  root.append(
    el("div", { class: "card" },
      el("div", { class: "row" }, el("h2", { text: "เนื้อร้องพร้อมป้ายท่อน", style: "margin:0" }), copyButton(() => lyrics)),
      el("pre", { text: lyrics }),
    ),
  );
}

init().catch((e) => {
  $("panel-chant").replaceChildren(el("p", { text: `โหลดข้อมูลไม่สำเร็จ: ${e.message}` }));
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
