# Sửa một cảnh cho thành của mình

`node scripts/hh.mjs lay 625 du-an/x/canh/01` in ra ba điều cần biết: điểm vào của mã, thứ nên giữ, thứ nên đổi. Mở đúng các hàm đó, đừng đọc cả thư mục.

Ba mức sửa, từ nhanh tới lâu:

1. **Đổi màu, ánh sáng, tốc độ.** Màu là các hằng `V{đỏ, lục, lam}` từ 0 tới 255, thường nằm trong hàm tô vật liệu của `main.cpp`. Vài phút.
2. **Đổi hình.** Thay một món đồ, một chữ, một trang phục. Giữ nguyên xương, nhịp và ánh sáng. Ví dụ có sẵn: `examples/cuoi-thang/canh/01-nam-chuc` là mẫu 625 chữ "UP" đỏ, đã đổi thành số "50" vàng. Sửa hai chỗ: hàm `Skin::channel` trong `skins.hpp` (khoảng cách từ một điểm tới nét chữ) và ba dòng màu trong `main.cpp`.
3. **Đổi nhân vật hoặc hành động.** Viết lại phần dựng hình và các mốc `smooth(t, từ, tới)`. `t` là số khung hình, 24 khung mỗi giây. Làm từng phần, sau mỗi phần chạy `anh` để nhìn.

Sau mỗi lần sửa:

```
node scripts/hh.mjs anh du-an/x/canh/01 0,72,143 --rong 432
```

Xem cả ba ảnh: khung đầu, giữa, cuối. Hỏng thì lùi lại bước vừa sửa.

## Giữ và đổi

- Giữ: chất liệu, cách ánh sáng ăn vào vật, nhịp chuyển động. Đó là phong cách.
- Đổi: chủ thể, bối cảnh, màu chủ đạo, chữ. Đó là câu chuyện của bạn.

## Lỗi hay gặp

- Chữ khó đọc: nét quá dày làm kín khoảng trống. Giảm bán kính nét trước khi đổi hình chữ.
- Vật bị cắt ở khung dọc: lùi máy quay (số cuối của `Lens`, tăng thêm 10 tới 20%).
- Biên dịch lỗi: đọc dòng `error:` đầu tiên, các dòng sau thường là hệ quả.
- Cảnh 6 giây mà lời dài hơn: tách câu thành hai cảnh. Không thì khung cuối đứng yên.

Tài liệu gốc của thư viện (tiếng Anh) ở `thu-vien/references/`: `motion.md`, `performance.md`, `photography.md` đáng đọc nhất khi viết cảnh mới.
