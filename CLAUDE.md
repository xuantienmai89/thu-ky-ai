# Thư Ký (Orion): hướng dẫn cho Claude Code

App thư ký cá nhân tiếng Việt, dùng trên iPhone. App tĩnh, không máy chủ, không bước build ngoài CSS.
Bản đang chạy: https://xuantienmai89.github.io/thu-ky-ai/ . Nhánh `main` CHÍNH LÀ bản đang chạy (GitHub Pages, cập nhật sau khoảng 2 phút).

## Làm việc với chủ dự án
- Trả lời tiếng Việt, gọi "Sếp", xưng "em". Nói dễ hiểu, kết luận trước. Sếp không đọc code.
- Mỗi yêu cầu là một nhánh và một PR. KHÔNG đẩy thẳng lên `main`. Sếp bấm Merge, hoặc nói rõ "đưa lên" thì mới merge.
- PR viết bằng tiếng Việt: đổi gì, Sếp thử thế nào trên iPhone, điều gì chưa thử được.
- Sếp báo "nói câu X mà Orion hiểu sai": thêm câu X vào `tests/local.test.js` cho HỎNG trước, rồi mới sửa.

## Định nghĩa xong
1. `npm test` đạt.
2. `npm run test:app` đạt (cần `npm install` và Chrome). Có tính năng mới thì có bài thử mới.
3. Thêm class Tailwind mới thì chạy `npm run css`.
4. Đã đổi app thì `npm run bump -- X.Y.Z` và thêm mục "Có gì mới ở vX.Y" trong README. Quên tăng số thì iPhone vẫn chạy file cũ.
5. Nói thật phần chưa thử: iPhone thật, giọng Sếp, Gemini và Google thật.

## Luật không được phá
- Kho này CÔNG KHAI. Không commit API key, mật khẩu, dữ liệu cá nhân, tên khách hàng. Dữ liệu thử dùng tên bịa. Không bảo Sếp dán key hay mật khẩu vào chat.
- Dữ liệu khách hàng không ra AI, máy chủ hay tên sự kiện Google Calendar. Giữ nguyên các chốt `needsConfirm`, `needsConfirmSpoken`, `aiSafe` trong `js/core.js`. Mục **Mật** không gửi AI, không đọc thành tiếng.
- Không dùng dịch vụ trả phí cho phần nghe và nói. Bộ nghe chạy trên máy (`asr/`), âm thanh không rời điện thoại.
- Không đọc email, không tự gửi tin thay Sếp.
- Việc sửa bằng lời phải có Hoàn tác. Xóa, hoặc sửa từ 3 mục, phải hỏi trước.
- Không mất dữ liệu cũ: trường mới phải là tùy chọn, dữ liệu bản cũ vẫn mở được. Không đổi các khóa `thuky_workspace_v2`, `thuky_outbox`, `orion-asr-1`.

## Bản đồ mã
| File | Việc |
|---|---|
| `index.html` | Giao diện, chat (`handleChatSubmit`), dữ liệu, `applyAIActions`, Cài đặt |
| `js/core.js` | Ngày giờ, bộ lọc dữ liệu nhạy cảm (hàm thuần) |
| `js/local.js` | Hiểu lệnh ngay trên máy, sửa chữ nghe na ná (hàm thuần). Không chắc thì trả `null` để AI lo |
| `js/commands.js` | Áp lệnh, Hoàn tác, hỏi lại, báo trùng giờ, trả lời câu hỏi trên máy |
| `js/planner.js` | Thẻ Hôm nay, kế hoạch, khép ngày, xả việc, biên bản |
| `js/office.js` | Giao ban, lời đã hứa, kết luận họp, chuẩn bị họp |
| `js/outbox.js` | Hàng chờ khi mất mạng hoặc Gemini bận |
| `js/voice.js`, `js/ear.js`, `js/ear-worklet.js`, `js/asr-worker.js` | Trò chuyện và bộ nghe trên máy |
| `js/vault.js` | Lưu trữ, sao lưu mã hóa lên Drive |
| `js/gcal-sync.js` | Đẩy một chiều sang lịch "Thư Ký" |
| `sw.js` | Mở app khi không có mạng, luôn ưu tiên bản mới trên mạng |

## Bẫy đã gặp
- Safari trên iPhone: nhận dạng giọng nói có sẵn bị điếc từ lượt thứ hai. Đừng quay lại dùng nó.
- Các file `js/` là script thường, dùng chung biến toàn cục của `index.html`; thứ tự nạp có ý nghĩa.
- Bài thử `ear` cần file giọng mẫu ngoài kho: `SAY=/đường/dẫn npm run test:app -- ear`.
- Màu xanh nước biển nằm dưới tên lớp `emerald` và `teal` trong `tools/tailwind.config.js`.
- iPhone nhớ dữ liệu theo app trên màn hình chính: đừng bảo Sếp xóa app để "làm mới".

## Hướng đi
Thư ký là vai chính. Đã bỏ: mục tiêu quý, sổ quyết định, theo dõi chứng khoán. Hiện ưu tiên sửa theo câu Sếp dùng thật, không thêm tính năng khi chưa được yêu cầu.
