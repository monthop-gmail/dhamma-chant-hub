const API = "/api/v1";
const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...children) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else n.setAttribute(k, v);
  }
  n.append(...children.filter(Boolean));
  return n;
};
const getJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json();
};
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

let work = null;

async function init() {
  const index = await getJson(`${API}/index.json`);
  for (const w of index.works) $("work").append(el("option", { value: w.id, text: w.title_th }));
  $("work").onchange = () => loadWork($("work").value);
  $("edition").onchange = () => loadEdition($("edition").value);
  bindToggle("toggle-tr", "no-tr", true);
  bindToggle("toggle-large", "large", false);
  const params = new URLSearchParams(location.search);
  const first = params.get("work") ?? index.works[0]?.id;
  if (first) {
    $("work").value = first;
    await loadWork(first, params.get("edition"));
  }
}

function bindToggle(id, cls, invert) {
  $(id).onclick = () => {
    const on = $(id).getAttribute("aria-pressed") !== "true";
    $(id).setAttribute("aria-pressed", String(on));
    document.body.classList.toggle(cls, invert ? !on : on);
  };
}

async function loadWork(id, editionId) {
  work = await getJson(`${API}/works/${id}.json`);
  $("edition").replaceChildren(
    ...work.editions.map((e) => el("option", { value: e.id, text: e.label_th ?? e.id })),
  );
  const pick = work.editions.some((e) => e.id === editionId) ? editionId : work.default_edition;
  $("edition").value = pick;
  await loadEdition(pick);
}

async function loadEdition(id) {
  const ed = await getJson(`${API}/works/${work.id}/editions/${id}.json`);
  history.replaceState(null, "", `?work=${work.id}&edition=${id}`);
  const root = $("content");
  root.replaceChildren();

  const p = ed.provenance;
  const reviewed = p.review.status === "reviewed";
  root.append(
    el("div", { class: "notice" },
      el("strong", { text: ed.title_th }),
      document.createTextNode(
        ` — ${p.ai_composed ? `แต่งด้วย AI (${p.tool})` : "ที่มา: " + (p.tool ?? "-")} · ` +
        (reviewed ? `ตรวจทานแล้วโดย ${p.review.reviewed_by}` : "ยังไม่ผ่านการตรวจทาน") +
        (p.review.note ? ` · ${p.review.note}` : ""),
      ),
    ),
  );

  if (ed.audio?.length) {
    const card = el("div", { class: "card" }, el("h2", { text: `เสียง (${ed.audio.length} ไฟล์)` }));
    for (const t of ed.audio) {
      const meta = el("div", { class: "meta" },
        el("div", { text: `${t.label_th} · แบบ ${t.variant.toUpperCase()}` }),
        el("small", { text: [mmss(t.duration_sec), t.bpm_target && `เป้า ${t.bpm_target} BPM`].filter(Boolean).join(" · ") }),
      );
      const row = el("div", { class: "track" }, meta);
      if (t.url) row.append(el("audio", { controls: "", preload: "none", src: t.url }));
      else if (t.source?.url) row.append(el("a", { href: t.source.url, target: "_blank", rel: "noopener", text: "ฟังบน Suno ↗" }));
      card.append(row);
    }
    root.append(card);
  }

  const byId = new Map(ed.sections.map((s) => [s.id, s]));
  const shown = new Set();
  for (const sid of ed.arrangement ?? ed.sections.map((s) => s.id)) {
    const s = byId.get(sid);
    const card = el("div", { class: "card" }, el("h2", { text: s.title_th + (shown.has(sid) ? " (ซ้ำ)" : "") }));
    shown.add(sid);
    for (const line of s.lines) {
      card.append(
        el("div", { class: "line" },
          el("div", { class: "pali", text: line.pali_thai }),
          line.translation?.th && el("div", { class: "tr", text: line.translation.th }),
          line.disciples && el("div", { class: "chips" },
            ...line.disciples.map((d) => el("span", { class: "chip", title: d.epithet_th ?? "", text: `${d.order}. ${d.name_th}` })),
          ),
        ),
      );
    }
    root.append(card);
  }

  if (p.changelog?.length) {
    root.append(
      el("details", {},
        el("summary", { text: `สิ่งที่แก้จากฉบับ ${p.derived_from ?? "ก่อนหน้า"}` }),
        el("ul", {}, ...p.changelog.map((c) => el("li", { text: c }))),
      ),
    );
  }
}

init().catch((e) => {
  $("content").replaceChildren(el("p", { text: `โหลดข้อมูลไม่สำเร็จ: ${e.message}` }));
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
