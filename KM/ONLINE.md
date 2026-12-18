# เอา Route Map ขึ้นเว็บ (แผนที่ทั้งชุด 3 GB)

แนวทาง: แปลงแผนที่เป็น **ไฟล์เดียว `map.pmtiles`** แล้วเอาขึ้น **GitHub Pages ของ repo FalCon2CP**
browser จะดึงเฉพาะส่วนที่ดูอยู่ ไม่ต้องโหลดทั้ง 3 GB

## A) สร้าง map.pmtiles (เลือก 1 วิธี)
**วิธี 1 – QGIS (แนะนำ, รวมได้หลายระวาง)**
1. ลาก `A.TOC` เข้า QGIS > เลือกชุด TPC/JOG ที่ต้องการ
2. Processing Toolbox > `Generate XYZ tiles (MBTiles)`
   - Extent: คำนวณจาก layer, Min zoom 7, Max zoom 12 (JOG = 13)
   - Tile format: JPG, Quality 75 > Output `map.mbtiles`
3. ดาวน์โหลด `pmtiles.exe` จาก github.com/protomaps/go-pmtiles/releases แล้วรัน
   ```
   pmtiles convert map.mbtiles map.pmtiles
   ```
**วิธี 2 – Command line (1 ชุดแผนที่)** ใน OSGeo4W Shell
```
make_pmtiles.bat "C:\...\RPF\A.TOC"
```

## B) เอาขึ้น online (repo FalCon2CP, GitHub Pages)
1. github.com/Spidersqdn/FalCon2CP > Releases > `falcon2cp-maps` > Edit
2. ลบไฟล์เก่า (ถ้ามี) แล้วลากไฟล์ `.pmtiles` ใหม่ใส่ > Update release
3. Actions > **Deploy FalCon2CP maps and app** > Run workflow
4. ไฟล์จะอยู่ที่ `https://spidersqdn.github.io/FalCon2CP/maps/<ชื่อไฟล์>.pmtiles` (ถ้าเป็นไฟล์ใหม่ ให้เพิ่ม URL ใน `config.js`)
- ข้อจำกัด: ไฟล์ละไม่เกิน 2 GB, ทั้งเว็บ FalCon2CP ไม่เกิน 1 GB (แผนที่ 250k/500k รวมประมาณ 309 MB), 1:50k ไม่เอาขึ้น online

### การสลับจาก DataBase (ครั้งเดียว)
- PR ย้ายข้อมูลจะคัดลอกทั้งสอง Release assets โดยตรวจ SHA-256 ว่าตรงกัน และไม่ลบต้นฉบับ
- หลัง Merge ให้ตั้ง Settings > Pages > Source เป็น GitHub Actions แล้ว Run workflow หากยังไม่ deploy
- ตรวจ URL ใหม่ว่าตอบ HTTP 206 ด้วย Range และแอปจริงเปิดทั้งสองแผนที่ได้ ก่อนให้ DataBase หยุดเผยแพร่สำเนาเดิม
- ตัวแอปใน Git ยังใช้ URL เดิมเพื่อให้ branch Pages เดิมไม่เสียหาย; Workflow จะเขียน URL ใหม่ใน config ของ Pages artifact เท่านั้น

## ความปลอดภัย
- GitHub Pages = สาธารณะ ใครมีลิงก์ก็เปิดได้
- เส้นทางที่วาด **ไม่ถูกอัปโหลด** เก็บใน browser ของแต่ละเครื่องเท่านั้น (ส่งต่อด้วย Export CSV/KML)
- ตรวจสอบสิทธิ์การเผยแพร่แผนที่ CADRG กับหน่วยก่อน

## หมายเหตุ
- ใช้ในเครื่อง (offline) แบบ pmtiles ต้องใช้ server ที่รองรับ Range เช่น `npx http-server -p 8000`
  (python http.server ใช้ไม่ได้กับ pmtiles; ใช้โฟลเดอร์ `tiles/` แทนได้)
- เปิดแผนที่ไฟล์อื่น: `index.html?map=ชื่อไฟล์.pmtiles`
