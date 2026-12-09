# Ứng dụng đặt xe Chi Cục Chăn Nuôi và Thú y TPHCM

Hệ thống đặt xe công tác nội bộ cho **Điện thoại** và **Máy tính bảng** (PWA), hỗ trợ đặt xe nhanh không cần đăng nhập cho cán bộ các Phòng/Trạm và bảng điều khiển riêng cho Trưởng phòng, Điều phối viên, Tài xế và Quản trị viên.

## 1. Chạy thử trên máy tính / mạng LAN

```powershell
npm.cmd run build
npm.cmd start
```

Mở `http://localhost:3000` trên máy tính hoặc địa chỉ **LAN IP** hiển thị trong terminal trên điện thoại/tablet cùng Wi-Fi.

## 2. Triển khai miễn phí 24/7 lên GitHub + Vercel (Dữ liệu dùng Turso)

### Bước A: Tạo Database miễn phí trên Turso
1. Truy cập https://turso.tech → đăng nhập bằng tài khoản **GitHub** (miễn phí, không cần thẻ Visa).
2. Bấm **Create Database** (ví dụ đặt tên `dat-xe-chicuc-tphcm`, chọn vùng gần nhất như Tokyo/Singapore).
3. Lấy 2 thông số:
   - `TURSO_DATABASE_URL` (dạng `libsql://...turso.io`)
   - Bấm **Create Token** lấy `TURSO_AUTH_TOKEN`.

### Bước B: Đẩy mã nguồn lên GitHub
Mở PowerShell tại `C:\Users\Admin\Documents\DU AN MO DAT XE`:

```powershell
git init
git add .
git commit -m "Ung dung dat xe Chi Cuc Chan Nuoi va Thu y TPHCM"
git branch -M main
git remote add origin https://github.com/TEN-TAI-KHOAN/dat-xe-chi-cuc-tphcm.git
git push -u origin main
```

### Bước C: Deploy trên Vercel
1. Vào https://vercel.com → đăng nhập bằng **GitHub** → bấm **Add New → Project** → chọn repository vừa đẩy.
2. Mở mục **Environment Variables**, thêm 3 biến:
   - `TURSO_DATABASE_URL`: dán URL từ Turso
   - `TURSO_AUTH_TOKEN`: dán Token từ Turso
   - `JWT_SECRET`: nhập một chuỗi bí mật bất kỳ (ví dụ `ChiCucCNTY_TPHCM_Secret_2026!`)
3. Bấm **Deploy**. Sau ~1 phút, Vercel cấp link `https://...vercel.app` chạy 24/7.
4. *(Tùy chọn)* Khi mở link lần đầu, đăng nhập Quản trị (`AD001` / `123456`) → đổi mật khẩu các tài khoản mẫu, cập nhật danh sách xe thật và gắn Google Apps Script Webhook để đồng bộ Google Sheet.
