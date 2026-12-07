// ตรวจ content/ แล้วสร้าง static JSON API ลง public/api/v1/
// ใช้: node scripts/build.mjs [--check]   (--check = ตรวจอย่างเดียว ไม่เขียนไฟล์)
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const contentDir = join(root, "content");
const outDir = join(root, "public", "api", "v1");
const checkOnly = process.argv.includes("--check");
const API = "/api/v1";

const errors = [];
const err = (where, msg) => errors.push(`${where}: ${msg}`);
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CANON_STATUS = ["canonical", "canonical_compiled", "post_canonical", "modern"];
const CERTAINTY = ["documented", "hypothesis", "unsettled", "unverified"];

// ---- ทำเนียบพระสาวก ----
const disciplesDoc = readJson(join(contentDir, "disciples.json"));
const disciples = new Map();
for (const d of disciplesDoc.disciples) {
  if (!ID_RE.test(d.id ?? "")) err("disciples.json", `id ไม่ถูกรูปแบบ: ${d.id}`);
  if (disciples.has(d.id)) err("disciples.json", `id ซ้ำ: ${d.id}`);
  if (!d.name_th) err("disciples.json", `${d.id} ไม่มี name_th`);
  disciples.set(d.id, d);
}

// ---- บทสวดและฉบับ ----
const works = [];
const worksDir = join(contentDir, "works");
for (const workId of readdirSync(worksDir).sort()) {
  const wdir = join(worksDir, workId);
  if (!existsSync(join(wdir, "work.json"))) continue;
  const work = readJson(join(wdir, "work.json"));
  const W = `works/${workId}`;
  if (work.id !== workId) err(W, `id (${work.id}) ไม่ตรงกับชื่อโฟลเดอร์`);
  if (!work.title_th) err(W, "ไม่มี title_th");
  work.editions ??= [];
  if (work.editions.length) {
    if (!work.editions.includes(work.default_edition)) err(W, "default_edition ไม่อยู่ใน editions");
  } else if (work.text_status !== "pending") {
    err(W, "บทที่ยังไม่มีฉบับต้องระบุ text_status: \"pending\"");
  }
  // ประวัติการแต่งของตัวบท (ต่างจาก provenance ของฉบับ)
  const c = work.composition;
  if (!c) err(W, "ไม่มี composition");
  else {
    if (!CANON_STATUS.includes(c.canon_status)) err(W, `composition.canon_status ไม่ถูกต้อง: ${c.canon_status}`);
    if (!CERTAINTY.includes(c.certainty)) err(W, `composition.certainty ไม่ถูกต้อง: ${c.certainty}`);
    if (typeof c.sort_be !== "number") err(W, "composition.sort_be ต้องเป็นตัวเลข (พ.ศ. สำหรับเรียงลำดับ)");
    if (!c.period_th || !c.summary_th) err(W, "composition ต้องมี period_th และ summary_th");
    if (c.year_from_be != null && c.year_to_be != null && c.year_from_be > c.year_to_be) err(W, "composition: year_from_be มากกว่า year_to_be");
    for (const s of c.sources ?? []) if (!s.title || !/^https?:\/\//.test(s.url ?? "")) err(W, `composition.sources ไม่ครบ: ${s.title}`);
  }

  const editions = [];
  for (const edId of work.editions ?? []) {
    const E = `${W}/editions/${edId}`;
    const file = join(wdir, "editions", `${edId}.json`);
    if (!existsSync(file)) { err(E, "ไม่พบไฟล์"); continue; }
    const ed = readJson(file);
    if (ed.id !== edId) err(E, `id (${ed.id}) ไม่ตรงกับชื่อไฟล์`);
    if (typeof ed.provenance?.ai_composed !== "boolean") err(E, "ต้องระบุ provenance.ai_composed");
    if (!ed.provenance?.review?.status) err(E, "ต้องระบุ provenance.review.status");
    const from = ed.provenance?.derived_from;
    if (from && !work.editions.includes(from)) err(E, `derived_from ชี้ฉบับที่ไม่มี: ${from}`);

    const sectionIds = new Set();
    const seen = new Map();
    for (const s of ed.sections ?? []) {
      if (sectionIds.has(s.id)) err(E, `section id ซ้ำ: ${s.id}`);
      sectionIds.add(s.id);
      s.lines.forEach((line, i) => {
        line.no = i + 1;
        if (!line.pali_thai) err(E, `${s.id} บรรทัด ${i + 1} ไม่มี pali_thai`);
        for (const id of line.disciples ?? []) {
          if (!disciples.has(id)) err(E, `${s.id} บรรทัด ${i + 1} อ้างพระสาวกที่ไม่มีในทำเนียบ: ${id}`);
          if (seen.has(id)) err(E, `พระสาวกซ้ำในฉบับเดียวกัน: ${id}`);
          seen.set(id, s.id);
        }
      });
    }
    for (const a of ed.arrangement ?? []) {
      if (!sectionIds.has(a)) err(E, `arrangement อ้าง section ที่ไม่มี: ${a}`);
    }
    const trackIds = new Set();
    for (const t of ed.audio ?? []) {
      if (trackIds.has(t.id)) err(E, `audio id ซ้ำ: ${t.id}`);
      trackIds.add(t.id);
      // file = key ใน R2 (เช่น asiti-mahasavaka/6912-vertex/chanting-a.mp3); ยังไม่อัปโหลด = null
      t.url = t.file ? `/audio/${t.file}` : null;
    }

    // ขยายข้อมูลพระสาวกลงในบรรทัด ให้แอปปลายทางไม่ต้องดึงทำเนียบแยก
    let order = 0;
    for (const s of ed.sections ?? []) {
      for (const line of s.lines) {
        if (line.disciples) {
          line.disciples = line.disciples.map((id) => ({ order: ++order, ...disciples.get(id) }));
        }
      }
    }
    editions.push({ ...ed, work_id: workId, disciple_count: order });
  }
  works.push({ work, editions });
}

const workIds = new Set(works.map((w) => w.work.id));
for (const { work } of works) {
  for (const r of work.composition?.related_works ?? []) {
    if (!workIds.has(r)) err(`works/${work.id}`, `related_works อ้างบทที่ไม่มี: ${r}`);
  }
}

if (errors.length) {
  console.error(`พบข้อผิดพลาด ${errors.length} จุด:\n- ` + errors.join("\n- "));
  process.exit(1);
}
if (checkOnly) {
  console.log(`content ผ่านการตรวจ: ${works.length} บท, ${disciples.size} พระสาวก`);
  process.exit(0);
}

// ---- เขียน API ----
rmSync(outDir, { recursive: true, force: true });
const write = (rel, data) => {
  const p = join(outDir, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(data));
};
const edSummary = (workId, e) => ({
  id: e.id,
  title_th: e.title_th,
  label_th: e.label_th,
  created: e.created,
  ai_composed: e.provenance.ai_composed,
  review_status: e.provenance.review.status,
  derived_from: e.provenance.derived_from ?? null,
  disciple_count: e.disciple_count,
  audio_tags: [...new Set((e.audio ?? []).flatMap((t) => t.tags ?? []))],
  audio_count: (e.audio ?? []).length,
  url: `${API}/works/${workId}/editions/${e.id}.json`,
});

write("index.json", {
  api_version: 1,
  generated_at: new Date().toISOString(),
  disciples_url: `${API}/disciples.json`,
  works: works.map(({ work, editions }) => ({
    id: work.id,
    title_th: work.title_th,
    kind: work.kind,
    categories: work.categories ?? [],
    default_edition: work.default_edition ?? null,
    edition_count: editions.length,
    text_status: editions.length ? "available" : "pending",
    period_th: work.composition.period_th,
    canon_status: work.composition.canon_status,
    url: `${API}/works/${work.id}.json`,
  })),
});
write("disciples.json", disciplesDoc);
// เส้นเวลา: เรียงบทสวดตามสมัยที่แต่งหรือรวบรวม
write("timeline.json", {
  note_th: "เรียงตาม composition.sort_be บทที่ระบุปีไม่ได้ใช้ค่าประมาณเพื่อจัดลำดับเท่านั้น",
  works: works
    .map(({ work, editions }) => ({
      id: work.id,
      title_th: work.title_th,
      description_th: work.description_th ?? null,
      text_status: editions.length ? "available" : "pending",
      edition_count: editions.length,
      composition: work.composition,
      url: `${API}/works/${work.id}.json`,
    }))
    .sort((a, b) => a.composition.sort_be - b.composition.sort_be),
});
for (const { work, editions } of works) {
  write(`works/${work.id}.json`, {
    ...work,
    text_status: editions.length ? "available" : "pending",
    editions: editions.map((e) => edSummary(work.id, e)),
  });
  for (const e of editions) write(`works/${work.id}/editions/${e.id}.json`, e);
}
console.log(`สร้าง API แล้ว: ${works.length} บท, ${works.reduce((n, w) => n + w.editions.length, 0)} ฉบับ → public/api/v1/`);
