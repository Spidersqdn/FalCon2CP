# FalCon2CP Desktop (Offline)

โปรแกรม Desktop แท้ (Electron) สำหรับ Windows และ macOS ใช้โค้ดหน้าเว็บเดียวกับ [index.html](../index.html) โดยฝังแผนที่และข้อมูลไว้ใช้แบบ 100% Offline:

- แผนที่ตั้งต้นในตัว: `JOG 1:250,000` (`map250k.pmtiles`), `TPC 1:500,000` (`map500k.pmtiles`)
- ข้อมูลความสูงภูมิประเทศ: `elevation.pmtiles`
- ข้อมูลสนามบินและสถานที่: `CoWork/` (`AP.txt`, `AD.txt`, `สนามบิน ทบ.txt`, `places.json`)

## ฟีเจอร์เฉพาะ Desktop
- **เพิ่มแผนที่ (`.pmtiles`):** กด `📁 IMPORT MAP` เพื่อเลือก **ก๊อปเก็บในโฟลเดอร์ `maps/`** หรือ **ลิงก์จากตำแหน่งเดิม** หรือกด `📂 โฟลเดอร์ maps` แล้วโยนไฟล์ `.pmtiles` ใส่โดยตรง
- **Login ครั้งเดียว:** ถามรหัสผ่าน (`PASS_HASH`) เฉพาะครั้งแรกที่เปิดโปรแกรมแล้วจำสถานะปลดล็อกไว้ในเครื่อง
- **อัปเดตไว (~1 MB):** กด `🌐 อัปเดตแอป/CoWork` (ออนไลน์) หรือ `📦 จากไฟล์ .zip` (`FalCon2CP-update.zip`) เพื่ออัปเดตตัวแอปและข้อมูลสนามบินโดยไม่ต้องโหลดแผนที่ 410 MB ใหม่

## วิธีบิลด์บน GitHub Actions (ฟรี)
1. **ออกตัวติดตั้งเต็ม (Windows Portable `.zip` + Installer `.exe` และ macOS `.dmg`):**
   ไปที่ GitHub → **Actions** → **Build Desktop App (Windows & macOS)** → **Run workflow** (หรือ push tag `desktop-v1.0.0`)
2. **แพ็กอัปเดตเล็ก (`FalCon2CP-update.zip`):**
   สร้างให้อัตโนมัติบน Release `desktop-update-latest` ทุกครั้งที่ merge การแก้หน้าเว็บลง `main`

## วิธีรันทดสอบในเครื่องพัฒนา
```bash
cd desktop
npm install
npm run prepare-assets:web   # หรือ npm run prepare-assets เพื่อโหลดแผนที่+elevation ด้วย
npm start
```
