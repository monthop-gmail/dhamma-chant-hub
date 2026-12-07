# dhamma-chant-hub

คลังกลางบทสวดและเสียงธรรมะ ทำงานบน Cloudflare Workers: หน้าเว็บ PWA และ static JSON API ที่แอปอื่น (สวดมนต์ เดินจงกรม นั่งสมาธิ) ดึงไปใช้ได้

คลังมีทั้งบทดั้งเดิม (เช่น อิติปิโส มงคลสูตร รัตนสูตร) และบทแต่งใหม่ บทแรกที่นำเข้าคือ **อสีติมหาสาวก (พระมหาสาวก 80 องค์)** มี 2 ฉบับ ทั้งสองฉบับแต่งด้วย AI และยังไม่ผ่านการตรวจทานกับคัมภีร์ ไม่ใช่บทสวดโบราณ

## แนวคิดข้อมูล

**บทสวด (work) → ฉบับ (edition) → หมวด (section) → บรรทัด (line)**

- บทสวดหนึ่งบทมีได้หลายฉบับ ฉบับใหม่ไม่ทับฉบับเก่า `work.json` ชี้ `default_edition`
- แต่ละฉบับมี `provenance` ของตัวเอง: เครื่องมือ ลิงก์ต้นทาง แก้มาจากฉบับไหน (`derived_from`) แก้อะไร (`changelog`) และสถานะตรวจทาน (`review`)
- เสียงผูกกับฉบับ เพราะเพลงร้องตามเนื้อของฉบับนั้น แต่ละไฟล์มี `tags` อิสระ (กิจกรรม เช่น `walking_meditation` หรือแนวดนตรี เช่น `style:epic-orchestral`)
- ทำเนียบพระสาวกอยู่ที่ `content/disciples.json` บรรทัดอ้างด้วย `id` ฉบับที่ชื่อยังคลาดเคลื่อนไม่ต้องผูกก็ได้
- หมายเหตุรายบรรทัดใส่ที่ `note_th` (เช่น จุดที่ต้นฉบับคลาดเคลื่อน) และถ้าคำแปลเพิ่มภายหลังให้ระบุที่ `provenance.translation`
- ฟิลด์เสริมที่ยังไม่ได้ใส่แต่ใส่ได้เลย: `pali_roman`, `start_sec` (เวลาซิงค์บรรทัด), `translation.en`

## ประวัติการแต่งและเส้นเวลา

แต่ละบทมี `composition` ใน `work.json` เก็บประวัติของตัวบท (แยกจาก `provenance` ซึ่งเป็นที่มาของแต่ละฉบับ):

- `canon_status`: `canonical` (อยู่ในพระไตรปิฎก), `canonical_compiled` (คัดจากพระไตรปิฎกมาเรียบเรียง), `post_canonical` (แต่งขึ้นภายหลัง), `modern` (แต่งร่วมสมัย)
- `certainty`: `documented` (มีหลักฐาน), `hypothesis` (ข้อสันนิษฐาน), `unsettled` (ยังไม่ยุติ), `unverified` (ยังไม่ได้ตรวจแหล่ง)
- `year_from_be` / `year_to_be`: ช่วงปี พ.ศ. ใส่ `null` ได้ถ้าระบุไม่ได้ ส่วน `sort_be` ใช้เรียงลำดับบนเส้นเวลาเท่านั้น
- `hypotheses`: ข้อสันนิษฐานหลายทาง แต่ละทางมีช่วงปีของตัวเองได้
- `sources`: แหล่งอ้างอิงของข้อมูลประวัติ
- `related_works`: บทอื่นในคลังที่เกี่ยวข้อง
- `occasions`: วันสำคัญที่บทนี้เกี่ยวข้อง เช่น `["มาฆบูชา"]` ใช้กรองในแท็บลำดับเวลา

บทที่ยังไม่มีเนื้อบทในระบบใส่ `"text_status": "pending"` และ `"editions": []` ได้ จะปรากฏบนเส้นเวลาพร้อมประวัติ แต่ยังไม่มีแท็บบทสวด

## หนังสือสวดมนต์

หนังสือสวดมนต์ของแต่ละวัดอยู่ที่ `content/books/{id}/book.json` แต่ละเล่มมี:

- ข้อมูลเล่ม: `title_th`, `temple_th`, `temple_confirmed`, `source` (ที่มาของไฟล์และวิธีถอดข้อความ)
- `parts` → `items`: สารบัญตามลำดับในเล่ม แต่ละรายการมี `no` (เลขบทในเล่ม ถ้ามี), `title_th`, `purpose_th`
- `work`: id ของบทในคลังที่รายการนั้นเป็นส่วนหนึ่ง ใช้ดึงประวัติและตำแหน่งบนเส้นเวลา ใส่ `null` ได้ถ้ายังไม่มีบทในคลัง
- `lines`: ตัวบทของเล่มนั้น (`pali_thai`, `prefix_th` เช่น (นำ) (รับ), `after_th` เช่น (กราบ), `note_th`) หรือบรรทัดคำบอกวิธีสวด (`direction_th`) ยังไม่ใส่ก็ได้ รายการจะขึ้นว่ายังไม่ได้นำเข้าเนื้อบท
- `review`: สถานะตรวจทานของตัวบทในรายการนั้น

หน้าเว็บมีแท็บ "หนังสือสวดมนต์" แสดงทุกบทตามลำดับในเล่มให้เลื่อนสวดตาม แต่ละบทมีปุ่มไปยังประวัติ และหน้าประวัติของบทจะบอกว่าพบในหนังสือเล่มไหนบ้าง

## โครงสร้าง

```
content/
  disciples.json                     ทำเนียบพระสาวก
  works/asiti-mahasavaka/
    work.json
    editions/6908-gemini.json        ฉบับแรก (คงตัวสะกดเดิมให้ตรงกับเสียง คำแปลและหมายเหตุเพิ่มภายหลัง)
    editions/6912-vertex.json        ฉบับตรวจแก้ ครบ 80 องค์ พร้อมคำแปล
scripts/build.mjs                    ตรวจ content แล้วสร้าง public/api/v1/
src/index.js                         Worker: CORS ของ /api, สตรีม /audio จาก R2
public/                              PWA (index.html, app.js, app.css, sw.js)
```

## API

| เส้นทาง | เนื้อหา |
|---|---|
| `/api/v1/index.json` | สารบัญบทสวด |
| `/api/v1/works/{work}.json` | ข้อมูลบทสวดและรายการฉบับ |
| `/api/v1/works/{work}/editions/{edition}.json` | เนื้อเต็มของฉบับ พร้อมข้อมูลพระสาวกรายบรรทัดและรายการเสียง |
| `/api/v1/timeline.json` | บทสวดทั้งหมดเรียงตามสมัยที่แต่ง พร้อมประวัติและแหล่งอ้างอิง |
| `/api/v1/books.json` | รายการหนังสือสวดมนต์ |
| `/api/v1/books/{book}.json` | สารบัญและตัวบทของหนังสือ พร้อมข้อมูลประวัติของแต่ละบท |
| `/api/v1/disciples.json` | ทำเนียบพระสาวก |
| `/audio/{key}` | ไฟล์เสียงจาก R2 (รองรับ Range) |

ทุกเส้นทางเปิด CORS

## นำเข้าบทจากพระไตรปิฎก

บทที่เป็นพุทธพจน์นำเข้าจากพระไตรปิฎกบาลีฉบับมหาสังคีติ อักษรโรมัน (SuttaCentral `bilara-data` สาธารณสมบัติ) แล้วปริวรรตเป็นอักษรไทยแบบคำอ่านด้วย `tools/pali_thai.py`

```sh
python3 tools/pali_thai.py "Dveme, bhikkhave, antā pabbajitena na sevitabbā."
# เท๎วเม ภิกขะเว อันตา ปัพพะชิเตนะ นะ เสวิตัพพา ฯ
```

ฉบับที่ได้ใช้ id `mahasangiti-thai` เก็บทั้ง `pali_thai` และ `pali_roman` ส่วนที่พระไตรปิฎกย่อไว้ (เปยยาล) ถ้าขยายเต็มให้ใส่ `"expanded": true` ที่บรรทัดนั้น หน้าเว็บจะแสดงเส้นประด้านซ้าย

## ใช้งาน

```sh
npm install
npm run check     # ตรวจ content
npm run dev       # build แล้วรัน wrangler dev
npm run deploy
```

## Deploy

เลือกทางใดทางหนึ่ง:

- **Workers Builds**: ใน Cloudflare dashboard สร้าง Worker แบบ Import a repository แล้วเลือก repo นี้ ทุก push เข้า `main` จะ deploy เอง และ branch อื่นได้ preview URL
- **GitHub Actions**: ตั้ง repository secrets `CLOUDFLARE_API_TOKEN` และ `CLOUDFLARE_ACCOUNT_ID` แล้ว `.github/workflows/deploy.yml` จะ deploy ทุก push เข้า `main` (ถ้ายังไม่ตั้ง workflow จะข้ามไปเอง)

## หน้าเว็บ

หน้าเว็บไม่ผูกกับบทสวดใดบทหนึ่ง อ่านจาก API แล้วแสดงเท่าที่ฉบับนั้นมีข้อมูล:

- แท็บบทสวด: เลือกโหมดจากกลุ่มเสียงของฉบับ แสดงทั้งบทให้เลื่อนอ่านหรือสวดตาม (ไม่มีตัววิ่ง) เปิดปิดคำแปล ชื่อพระสาวก และตัวใหญ่
- เสียงให้จังหวะ: มีเมื่อไฟล์เสียงระบุ `bpm_target` และมี tag กิจกรรมที่รู้จัก (`chanting`, `walking_meditation`, `sitting_meditation`) โหมดนั่งสมาธิเปลี่ยนเป็นโทนมืด
- แท็บทำเนียบ: มีเมื่อฉบับผูกบรรทัดกับทำเนียบ ค้นหา กรองตามหมวด แตะชื่อเพื่อไปยังบรรทัด
- แท็บที่มาและ Prompt: ที่มา รายการสิ่งที่แก้ Style of Music และเนื้อร้องพร้อมป้ายท่อนสำหรับคัดลอก

## ไฟล์เสียง

ตอนนี้ทั้ง 12 ไฟล์ชี้ไปที่หน้าเพลงบน Suno (`source.url`) และ `file` เป็น `null` เมื่อพร้อมย้ายขึ้น R2:

1. `npx wrangler r2 bucket create dhamma-chant-audio` แล้วเปิดบรรทัด `r2_buckets` ใน `wrangler.jsonc`
2. อัปโหลด เช่น `npx wrangler r2 object put dhamma-chant-audio/asiti-mahasavaka/6912-vertex/chanting-a.mp3 --file chanting-a.mp3 --remote`
3. ใส่ key ลงใน `file` ของ track นั้น (`"file": "asiti-mahasavaka/6912-vertex/chanting-a.mp3"`) API จะส่ง `url: "/audio/…"` ให้เอง

ไฟล์เสียงไม่เก็บใน git

## เพิ่มบทสวดหรือฉบับใหม่

บทที่เปิดเป็นค่าเริ่มต้นของหน้าเว็บตั้งที่ `content/site.json` (`default_work`) รายการเลือกบทสวดเรียงตามชื่อไทยและแบ่งกลุ่มตามสถานะเนื้อบทให้เอง

- ฉบับใหม่: เพิ่มไฟล์ใน `editions/` แล้วใส่ id ลงใน `editions` ของ `work.json`
- บทใหม่: สร้างโฟลเดอร์ `content/works/{id}/` พร้อม `work.json` และอย่างน้อยหนึ่งฉบับ
- `npm run check` จะตรวจ id ซ้ำ การอ้างพระสาวก และฟิลด์ที่มาให้

## ที่มาของเนื้อหา

ไฟล์ต้นทาง (บทสนทนากับ AI, prompt ของ Suno, ต้นแบบ `dev-1.html`) อยู่ใน Google Drive โฟลเดอร์ `dhamma-chant-hub/อสีติมหาสาวก/` (`6908/` และ `6912/`) เพลย์ลิสต์เสียง: <https://suno.com/playlist/93dcd0ea-750e-4d39-8a54-24671156ea6a>
