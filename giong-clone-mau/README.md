# Giọng clone (tuỳ chọn)

Đọc phim bằng giọng **của chính bạn**, hoặc của người đã đồng ý rõ ràng. Không lấy giọng MC, YouTuber hay bất kỳ ai chưa cho phép.

1. Chép thư mục này thành `giong-clone/`, đặt cạnh `scripts/`.
2. Thu 10 đến 12 giây, một người nói, không nhạc nền, không vang. Lưu thành `giong-clone/toi.wav`. Đọc đúng kiểu bạn muốn nghe trong phim: giọng mẫu hăng thì phim hăng.
3. Cài máy đọc (cần `uv`), chạy trong `giong-clone/`:

```
uv venv --python 3.11 .venv-vi
uv pip install --python .venv-vi/Scripts/python.exe vieneu soundfile numpy librosa faster-whisper
```

macOS và Linux: đổi `Scripts/python.exe` thành `bin/python`, cả trong `voices.json`.

4. Trong `story.json` ghi `"voice": "clone:toi"`.

Lần đầu máy tải model khoảng 2 GB. Máy nghe lại từng câu để lấy mốc chữ, nên phụ đề và động tác khớp đúng lời. `temperature` từ 0.7 tới 1.0: càng cao, giọng càng lên xuống.

Từ tiếng Anh hay bị đọc sai thì khai cách đọc trong `story.json`, phụ đề vẫn hiện chữ gốc:

```json
"doc": { "freeship": "phờ-ri-síp", "shop": "sốp" }
```
