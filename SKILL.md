---
name: hoat-hinh-3d-cpp
description: Làm video hoạt hình 3D dọc 9:16 bằng code C++, có giọng đọc, phụ đề và nhạc nền tiếng Việt. Thư viện 630 phong cách chạy được ngay, gồm đất sét, giấy bìa, anime, chibi, rối stop-motion, pixel, tranh khắc gỗ, sơn mài, cyberpunk, robot, chữ bóng bay, quay sản phẩm. Không cần card đồ hoạ, không cần API tạo video. Dùng khi người dùng muốn video hoạt hình, phim ngắn kể chuyện, video "mỗi cảnh một phong cách", clip sản phẩm 3D, intro logo, hoặc đưa một chủ đề và nhờ làm hoạt hình cho TikTok, Reels, Shorts.
---

# Hoạt hình 3D bằng C++

Mỗi cảnh là một chương trình C++ nhỏ tự dựng hình, tự chiếu sáng, tự quay. Lấy một phong cách từ thư viện, sửa cho hợp câu chuyện, rồi ghép với lời đọc.

## Chuẩn bị (một lần)

Cần Node 20 trở lên, `uv`, ffmpeg, Chrome hoặc Edge. Windows cần thêm Git for Windows. Rồi chạy:

```
npm install
node scripts/hh.mjs cai
```

## Quy trình

1. **Viết lời trước.** 8 tới 16 câu, mỗi câu 2 tới 5 giây, một câu một hình ảnh. Câu đầu nêu chuyện ngay, câu cuối là câu hỏi cho người xem. Con số thật thì ghi nguồn cho người dùng.
2. **Chọn phong cách cho từng câu.** Xem bốn tấm ảnh trong `docs/` và bảng `docs/phong-cach.md`. Chưa thấy thì `node scripts/hh.mjs tim "<tiếng Anh: chất liệu, ánh sáng, chuyển động>"`. Hai lối phim:
   - *Nhiều phong cách*: mỗi câu một thế giới. Hợp danh sách, "bạn thuộc kiểu nào", so sánh.
   - *Một phong cách*: một nhân vật xuyên suốt. Phải viết thêm cảnh từ cùng một mẫu, lâu hơn nhiều. Nói trước với người dùng.
3. **Lấy mã**: `node scripts/hh.mjs lay 370 du-an/<tên>/canh/01`.
4. **Sửa** theo `docs/sua-canh.md`. Cảnh mở đầu và cảnh chứa ý chính nên được sửa cho đúng chuyện. Cảnh lấy nguyên mẫu thì nói rõ với người dùng, vì người khác có gói này cũng có cảnh đó.
5. **Ảnh thử**: `node scripts/hh.mjs anh du-an/<tên>/canh/01 0,72,143 --rong 432`. Mở ra nhìn. Cho người dùng xem trước khi quay cả phim.
6. **`story.json`** trong `du-an/<tên>/`, chép khung từ `examples/cuoi-thang/`:
   - `shots[]`: `say` là lời đọc, `*chữ*` để tô vàng; `canh` là thư mục cảnh; `tu` là khung bắt đầu (0 tới 143) khi muốn lấy đoạn giữa.
   - `nhan[]`: nhãn hai dòng phía trên, từ câu `tu` tới câu `den` (câu đầu là 0), `mau` là `vang` hoặc `do`.
   - `voice`: `nam-vi`, `nu-vi`, `ke-chuyen-vi`, hoặc `clone:<tên>` theo `giong-clone-mau/README.md`. Chỉ clone giọng của chính họ hoặc của người đã cho phép.
   - `nhac`: đường dẫn nhạc riêng. Bỏ trống thì máy tự tổng hợp nhạc nền.
7. **Quay**: `node scripts/hh.mjs phim du-an/<tên>`. Ra `ra.mp4` 1080×1920. Cảnh đã quay được giữ lại, sửa cảnh nào quay lại cảnh đó. Mặc định quay 720 rồi phóng lên; muốn nét hơn thì thêm `--rong 1088`, lâu khoảng gấp đôi.
8. **Soát** rồi giao: file, độ dài, câu nào lấy nguyên mẫu, gợi ý caption là một câu hỏi.

Chỉ cần một clip không lời: `node scripts/hh.mjs quay <cảnh>`, thêm `--ngang` cho khung 16:9.

## Soát

- Tắt tiếng vẫn hiểu đại ý từng cảnh.
- Phụ đề và nhãn không che mặt nhân vật hay con số.
- Cảnh không đứng hình: lệnh `phim` báo "giữ khung cuối" thì tách câu hoặc rút lời.
- Hai cảnh liền nhau khác màu nền hoặc khác cỡ cảnh.
- Không dựng nhân vật có bản quyền, logo thật, mặt người thật khi chưa được phép.

## Thời gian

Báo trước cho người dùng: biên dịch lần đầu khoảng 10 giây mỗi cảnh; quay chậm hay nhanh tuỳ phong cách, xem số đo trong README. Chạy từng phim một, đừng chạy song song việc nặng khác.
