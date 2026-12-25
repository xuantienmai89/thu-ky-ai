# Thư Ký — Trợ lý Điều hành AI

Web app chạy trên Google Gemini (có thể đổi sang ChatGPT, DeepSeek, OpenRouter): chat ra lệnh tiếng Việt, giao việc @Tên, công việc và bước con, lịch họp, sổ tay biên bản, tổng kết tuần. Từ v3 có thêm **đồng bộ Google Calendar**, nên điện thoại vẫn nhắc lịch họp và hạn chót khi app đang tắt.

Link app: **https://xuantienmai89.github.io/thu-ky-ai/**

## Có gì mới ở v9.2
Sửa theo biên bản thật đầu tiên ghi trên iPhone:
- **Giờ bắt đầu, giờ kết thúc** tự điền vào biên bản Word theo giờ ghi âm khi cuộc họp không có trong lịch, trước đây để dòng chấm.
- **Tên biên bản lấy theo nội dung** khi Sếp chưa đặt tên, thay cho "Cuộc họp 18:48". Sửa được lúc duyệt. Đã đặt tên hoặc đã chọn cuộc trong lịch thì giữ nguyên.
- AI được dặn sửa **chữ máy nghe nhầm gần âm** ("gửi âm" thành "ghi âm") và ngắt câu lại theo nghĩa; con số và tên riêng không tự sửa, chỗ chưa chắc ghi [?].
- Nói "42 trên 42", "25 tháng 12" mà biên bản viết 42/42, 25/12 thì không còn bị báo nhầm là số chưa khớp.

## Có gì mới ở v9.1
- **Dấu tác giả "Design by Mai Xuân Tiến"**: chữ ký dưới hàng nút trên điện thoại (tab nào cũng thấy, không chiếm thêm chỗ trên iPhone) và ở màn hình khóa; con dấu nghiêng ở đầu trang trên máy tính; con dấu tròn đỏ cuối trang Cài đặt. Không in vào biên bản Word và tin nhắn gửi đi.

## Có gì mới ở v9.0
**Ghi âm họp ngay trong app** (`js/rec.js`), bấm Dừng là ra biên bản. Trước bản này phải ghi bằng app khác rồi chọn file.
- **Mở nhanh**: nút **🎙 Ghi âm họp** ở màn hình Trợ lý, nút **🎙 Ghi âm** trên khung nhắc đúng giờ họp và trong bảng Chuẩn bị họp, hoặc nói, gõ "ghi âm cuộc họp", "ghi âm họp giao ban". Đang có họp trong lịch thì app tự chọn cuộc đó.
- **Trong lúc ghi**: thanh đỏ trên đầu app có đồng hồ, nút **⭐ Đánh dấu** và **Dừng**; vẫn dùng app bình thường, vẫn **Ghi nhanh** được. **Màn hình tối** để đỡ tốn pin và không chạm nhầm. Tạm dừng rồi ghi tiếp vào cùng một bản.
- **Không mất bản ghi**: cứ 5 giây cất một khúc trên máy. App bị đóng, hết pin thì mở lại là thấy bản dở, làm biên bản hoặc ghi tiếp; chỉ mất vài giây cuối. Máy hết chỗ thì báo và giữ các khúc tới khi xong biên bản.
- **Bị ngắt thì nói thật**: có cuộc gọi, khóa máy, micro bị rút thì app tự mở lại micro và nhớ quãng bị mất. Quãng đó hiện trong bảng duyệt, được dặn AI đừng đoán, và từ 30 giây trở lên thì thành một ý "Còn treo".
- **Chỗ Sếp đánh dấu** được dặn AI phải có trong biên bản, và có nút nghe lại đúng đoạn khi duyệt.
- Người ngồi xa micro được nâng tiếng. File MP3 khoảng 21 MB một giờ, có nút lưu ra máy.
- Đang ghi thì chuông nhắc không kêu (vẫn hiện chữ), Orion không đọc thành tiếng, không mở trò chuyện và không tự tải bản mới.
- Tiếng nằm trên máy, chỉ gửi lên Gemini khi bấm **Làm biên bản**. Mỗi lúc chỉ một cửa sổ được ghi.
- Không làm được: iPhone khóa máy hoặc sang app khác thì có thể bị ngắt micro, cần khóa máy thì dùng app Ghi âm rồi chọn file như trước. iPhone cũ hơn iOS 18.4 không cho app giữ sáng màn hình, app sẽ nhắc tắt Tự động khóa. Họp trực tuyến đeo tai nghe thì chỉ ghi được tiếng của Sếp.
- Nén MP3 bằng [lamejs](https://github.com/shijinyu/lamejs) 1.2.7 (LGPL 3.0) đặt nguyên bản trong `js/vendor/`, chỉ nạp khi ghi âm.

## Có gì mới ở v8.9
- **Biên bản từ file ghi âm** (`js/meet.js`): độ dài file m4a và wav được đọc thẳng trong file, không chờ trình duyệt báo. Trước đây máy chậm thì có lúc app không biết file dài bao nhiêu, nên chép cả file một lượt và không tách được người nói.
- Bài kiểm thử `v60` và các bài có hạn chờ ngắn không còn báo hỏng oan khi máy kiểm thử chạy chậm.

## Có gì mới ở v8.8
**Chuông nhắc** (`js/bell.js`). Trước bản này, tới giờ app chỉ hiện một dòng nhỏ khoảng 10 giây, không có tiếng, và đang ở app khác thì không thấy gì.
- **App đang mở**: khung nhắc giữ nguyên tới khi Sếp bấm, kèm chuông. Đúng giờ mà chưa bấm thì kêu thêm hai lần. Nút bấm ngay trên khung: Đã biết, Chuẩn bị hoặc Ghi nhanh, Đã xong, Nhắc lại sau. Mở app muộn thì báo cuộc họp đang diễn ra.
- **Khóa máy hoặc đã đóng app**: máy vẫn kêu và hiện thông báo, trễ nhiều nhất khoảng một phút. Miễn phí, bật ở Cài đặt → **Chuông nhắc**. Có nút **Thử khi khóa máy**.
  - Cần Kết nối vĩnh viễn và cập nhật đoạn mã Google một lần trên máy tính (khoảng 2 phút). Trên iPhone, app phải nằm ở Màn hình chính, iOS 16.4 trở lên.
  - Đoạn mã trong tài khoản Google của chính Sếp canh giờ mỗi phút rồi gõ cửa máy. Gói gõ cửa rỗng, Apple và Google chỉ biết có tiếng gõ; lời nhắc do app tự tra trên máy. Mục Mật chỉ hiện "một lịch Mật".
  - Hai máy đồng bộ thì cả hai cùng kêu, kể cả lịch vừa ghi ở máy kia.
  - Báo cả lịch cả ngày (20:00 hôm trước) và việc đến hạn trong ngày mà không có giờ (8:30 sáng, gộp một lời).
- Hỏi "sao không thấy nhắc", nói "thử chuông", "tắt chuông" là làm ngay trên máy.
- Không làm được: máy tắt nguồn hoặc mất mạng thì báo khi có lại; iPhone gạt im lặng hoặc bật Tập trung thì chỉ hiện chữ; trên máy tính Chrome phải đang chạy; quá 14 ngày không mở app thì phải mở lại một lần để chuông chạy tiếp.

## Có gì mới ở v8.7
Ba phần dưới đây hiểu câu nói và chạy ngay trên máy, không gọi AI, mất mạng vẫn dùng được. Câu lạ thì vẫn chuyển cho AI như trước.
- **Xếp lịch** (`js/sched.js`)
  - *Tìm giờ trống nhiều ngày*: "tìm 3 khung giờ tuần sau gặp Minh 1 tiếng", bấm số để đặt, hoặc soạn luôn tin gửi các khung giờ cho người ta chọn.
  - *Xếp việc vào lịch*: "xếp việc vào lịch tuần này". Việc gần hạn xếp trước, chen quanh cuộc họp. Có họp mới chèn vào thì ô làm việc tự dời và báo; việc xong thì ô tự bỏ.
  - *Dời, hủy cả loạt*: "lùi hết lịch chiều nay 30 phút", "chuyển hết họp ngày mai sang thứ hai". Luôn hỏi trước khi làm, có Hoàn tác.
  - *Giữ giờ*: "giữ chiều thứ sáu không họp", "thêm 15 phút nghỉ giữa các cuộc họp". Đặt vào giờ đã giữ thì báo, không chặn. "Tuần này anh họp bao nhiêu tiếng" để xem tải.
- **Nhắc việc** (`js/nudge.js`)
  - Nút và câu **nhắc lại sau** ("lát nhắc lại", "3 giờ chiều nhắc lại"); **nhắc tới khi xong** ("cứ 30 phút nhắc anh ký hồ sơ tới khi xong"); **nhắc trước hạn** ("nhắc trước hạn 3 ngày"). Nói "xong rồi" là đóng việc vừa nhắc.
  - *Đôn đốc người khác*: "chiều mai hỏi lại Minh vụ hồ sơ", "nhắc Lan nộp báo cáo" (mở tin soạn sẵn). App không tự biết người kia đã xong chưa nên nói thật và hẹn giờ hỏi.
  - Mở app thì báo bù những lần nhắc bị lỡ. Đã nối Google Calendar thì các mốc này có trên lịch Google; app đóng vẫn báo qua Google.
- **Họp và biên bản** (`js/minutes.js`)
  - **Ghi nhanh trong họp**: "ghi vào biên bản: chốt …", hoặc mở sổ họp, chọn Ý chính, Chốt, Giao việc, Còn treo. Họp xong bấm **Lập biên bản**: máy tự chia mục, nhận ra ai làm gì, hạn ngày nào.
  - **📄 Xuất Word**: quốc hiệu, thành phần, kết luận, bảng phân công, chỗ ký; khổ A4, chữ Times New Roman 13. Trình bày theo cách ghi của Nghị định 30/2020, điền sẵn từ lịch và danh bạ, chỗ chưa biết để dòng chấm. Đơn vị, chủ trì, thư ký nhớ cho lần sau.
  - **📨 Gửi kết quả họp**: tin chung cho cả nhóm, tin riêng cho từng người chỉ có việc của họ.
  - **Hỏi lại cuộc họp**: "họp hôm qua giao Lan việc gì", "tháng này họp chốt những gì", "Lan nói gì về hạn mức" (có nút nghe đúng đoạn nếu họp có ghi âm).
  - **Trước họp**: "soạn chương trình họp giao ban" tự lấy việc và vấn đề còn treo kỳ trước; "mời Lan và Minh họp 9 giờ sáng mai" vừa đặt lịch vừa soạn lời mời.
- Ô giữ giờ làm việc không còn bị đếm là cuộc họp trong bản tin sáng và báo cáo.
- Không làm được: app web bị đóng thì không tự nhắc (cần Google Calendar); tin nhắn chỉ soạn sẵn, Sếp bấm gửi; biên bản cần người soát trước khi ký.

## Có gì mới ở v8.6
- **Hỏi đáp với tài liệu, kiểu NotebookLM** (`js/doctalk.js`): mở một tài liệu trong 📚 Kho, bật **Cho AI đọc tài liệu này**. Từ đó hỏi trong khung chat thì AI đọc các đoạn sát nhất rồi trả lời bằng lời, mỗi ý kèm số nguồn; bấm vào nguồn thì mở đúng đoạn. Hỏi nối tiếp được ("thế còn cá nhân thì sao").
- Trong khung tài liệu có ô **Hỏi tài liệu này** và nút **Tóm tắt** kèm ba câu gợi ý. Tài liệu ngắn (khoảng 20 trang) thì AI đọc cả bài, nên hỏi khác chữ vẫn ra.
- **Máy soi lại câu trả lời**: nguồn không có thật thì bỏ, con số không thấy trong đoạn trích thì cảnh báo. AI thấy không đủ căn cứ, AI bận hoặc mất mạng thì hiện nguyên văn như trước.
- **Mặc định tắt cho từng tài liệu.** Chưa bật thì tài liệu không rời máy. Đã bật thì các đoạn liên quan gửi tới AI đang dùng; với khóa Gemini miễn phí, Google có thể dùng nội dung đó để cải thiện dịch vụ, nên đừng bật với văn bản nội bộ. Câu hỏi có tên khách hàng hoặc số tiền lớn thì không tự gửi.

## Có gì mới ở v8.5
- **Kho tri thức hiểu cách nói thường ngày** (`js/know.js`), không cần hỏi đúng chữ trong văn bản. Có hai lớp:
  - Trên máy, không cần mạng: bảng khoảng 35 nhóm cách nói cùng ý, như "để lại bao nhiêu tiền" là ký quỹ, "trả sớm" là trả nợ trước hạn, "ai ký" là thẩm quyền.
  - Máy vẫn không thấy thì câu hỏi đi AI như trước, nhưng AI kèm thêm vài cụm chữ văn bản hay dùng cho ý đó, rồi **máy tự tìm lại trong kho**. AI chỉ thấy câu hỏi, không thấy tài liệu. Tìm ra thì hiện đoạn trong kho, ghi rõ "em hiểu ý Sếp là …", kèm nút **Xem AI trả lời**. Không tốn thêm lượt gọi AI.
- **Hiểu một lần thì nhớ**: lần sau hỏi tương tự ra ngay, kể cả mất mạng. Bấm "Xem AI trả lời" thì app bỏ cách hiểu đó.
- Mất mạng, hoặc câu có chữ nhạy cảm chưa được gửi AI, thì app đưa đoạn gần nhất và nói rõ là chưa chắc.

## Có gì mới ở v8.4
- **📚 Kho tri thức trên máy** (`js/know.js`): nạp file Word (.docx), PDF có chữ, .txt hoặc dán chữ, rồi hỏi như bình thường. Khớp rõ thì app hiện **nguyên văn** đoạn đó, kèm tên tài liệu, số trang và ngày văn bản, không cần mạng, không gọi AI. Chưa chắc thì đưa đoạn gần nhất kèm nút **Hỏi AI**. Không khớp thì AI trả lời như trước; nếu kho có đoạn dính tới thì dưới câu trả lời có thêm nút mở đoạn đó.
- Nói "tra trong kho…" để chỉ tìm trong kho, kể cả ghi chú và biên bản trong Sổ tay (trừ mục Mật). Nói "Điều 12 nói gì" để tìm thẳng theo số điều. Mất mạng thì app tự tra cả kho lẫn Sổ tay.
- **Làm giàu hằng ngày**: "nhớ giúp anh…" ghi ngay trên máy, trước đây phải chờ AI; "lưu vào kho: …"; "lưu câu này vào kho" cất câu trả lời vừa rồi, sau này lấy ra có ghi "chưa kiểm chứng".
- Nạp lại tài liệu cùng tên thì bản mới thay bản cũ, có nút **Giữ cả bản cũ**. Ngày văn bản tự đọc từ dòng "ngày … tháng … năm …", sửa được.
- **Nội dung kho không gửi cho AI**, không đi theo các câu hỏi sau, không đọc bằng giọng Gemini, không đồng bộ sang máy kia. Có trong bản sao lưu; Xóa dữ liệu thì xóa cả kho.
- Tìm theo chữ nên hỏi khác từ quá xa thì có thể không thấy. Đo trên 1.190 câu hỏi tiếng Việt của bộ XQuAD: 75% trả lời ngay từ kho và 98% số đó đúng đoạn; 1,5% câu ngoài kho bị nhận nhầm.
- Chưa đọc được: PDF chụp ảnh, file .doc đời cũ, phông chữ kiểu cũ (TCVN3, VNI). App báo rõ từng file. Sức chứa khoảng 2.500 trang.
- Đọc PDF bằng [PDF.js](https://github.com/mozilla/pdf.js) 4.10.38 (Apache 2.0) đặt sẵn trong `js/vendor/`, chỉ nạp khi cần.
- Thông báo có nút bấm nay nằm trên khung đang mở, trước đây bị khung che nên không bấm được.

## Có gì mới ở v8.3
Bản rà soát chuyên sâu lần hai, chỉ sửa lỗi:
- **Không mất chữ Sếp đã gõ hoặc đã nói**: ghi chú, việc bị xóa (ở máy này hoặc máy kia) đúng lúc đang sửa thì lưu thành mục mới, trước đây báo "Đã lưu" mà không lưu gì. Khung Xả việc và Đọc biên bản (`js/planner.js`) lỡ bấm đóng vẫn mở lại được, bấm Lưu hai lần không ra hai bản, bản đã lưu không quay lại thành bản nháp.
- **Đổi tên một người** trong hồ sơ thì việc đã giao và lời hứa đổi theo, trước đây các việc đó rời khỏi hồ sơ. Mỗi tên chỉ còn một hồ sơ.
- **Quét ảnh và Nạp nhanh AI**: lịch thiếu ngày hoặc giờ thì để ô trống cho Sếp điền, không tự đặt 9 giờ hôm nay. Hạn của việc thành ngày hạn thật nên có nhắc. AI biết cả thứ trong tuần. Đổi ảnh khác thì bỏ kết quả của ảnh cũ.
- **Giờ đọc bằng chữ** (`js/core.js`): "mười ba giờ" là 13:00 (trước ra 3:00), "hai giờ ba mươi" là 2:30, "họp 3 giờ 10 người" là 3:00.
- **AI trả lời hỏng hoặc chậm**: không lưu báo cáo tuần rỗng; tin nhắc soạn cho người trước không đè lên người sau; đổi API key thì app thử lại AI ngay, không bắt key mới chờ phần nghỉ của key cũ; câu nói lúc câu trước chưa xong thì chờ, không bị bỏ rơi.
- **Đồng bộ và sao lưu** (`js/twin.js`, `js/vault.js`): cùng một lịch cả ngày ghi tay ở hai máy thì gộp làm một; bản chụp trước khi gộp hai máy được giữ riêng; hai lệnh sao lưu cùng lúc chỉ chạy một.
- App làm ngầm không giật con trỏ khỏi ô đang gõ. Cuộc họp ngay sau nửa đêm không bị nhắc hai lần.

## Có gì mới ở v8.2
- **Báo lỗi / Góp ý** (`js/report.js`): nút ở cuối Cài đặt, nút **Báo lỗi** ngay trên thông báo khi app gặp sự cố, hoặc nói "báo lỗi", "góp ý", "app bị lỗi rồi". Người dùng ghi một câu, app điền sẵn số bản, loại máy, trạng thái đồng bộ và vài dòng lỗi gần nhất.
- **Không tự gửi gì đi.** Khung có mục "Xem đúng những gì sẽ gửi", bỏ dấu tích là không kèm phần kỹ thuật. Chữ trong ngoặc kép (tên việc, tên lịch), email, đường link, khóa và dãy số dài được che ngay khi ghi lại. Câu có vẻ chứa dữ liệu khách hàng thì app hỏi lại trước khi gửi.
- Nút Gửi mở biểu mẫu Tally đã điền sẵn, người gửi xem lại rồi bấm Gửi, kèm được ảnh chụp màn hình, không cần tài khoản. Nơi nhận nằm ở `FORM` đầu `js/report.js`: link biểu mẫu và tên hai trường ẩn nhận nội dung. Để trống thì nút Gửi mở bảng Chia sẻ của máy (Zalo, tin nhắn), máy không có thì chép để dán.

## Có gì mới ở v8.1
Bản rà soát toàn bộ, chỉ sửa lỗi:
- **Đồng bộ Google Calendar bền hơn** (`js/gcal-sync.js`, `js/glink.js`): Google lỗi đúng lúc hỏi danh sách lịch thì không còn tạo thêm lịch "Thư Ký" thứ hai (nguyên nhân bị nhắc đôi); mạng treo thì tự bỏ chờ rồi gửi lại; một mục hỏng không chặn các mục khác; việc lỗi đã đánh dấu xong thì hết báo lỗi; lỡ xóa lịch "Thư Ký" trên Google thì app tự tạo lại; kết nối trục trặc thoáng qua thì tự nối lại. Lịch mới chỉ gửi một lần; trước đây lần lưu sau lại đóng giờ sửa mới, nên khi dùng hai máy, bản cũ có thể đè bản vừa sửa ở máy kia.
- **Đang có hai lịch "Thư Ký" bị nhắc đôi**: thẻ Hôm nay hiện nút **Dọn luôn**, chỉ xóa mục trùng ở lịch cũ.
- **Lịch lặp lại** (`js/planner.js`, `js/commands.js`): xóa thì hỏi "buổi này" hay "cả các buổi sau", bằng nút hoặc bằng lời. Trước đây xóa buổi cuối là cả chuỗi lặng lẽ dừng, dời buổi cuối là cả chuỗi bị kéo theo.
- **Hiểu đúng thêm**: "ngày mốt" (trước hiểu thành ngày 1 tháng sau), "14h họp thử" không nói ngày thì đặt hôm nay, "nhờ Hương in tài liệu sáng mai" giữ chữ "sáng", "ghi chú vào họp thử…" không còn tạo nhầm ghi chú mới.
- Nút **Đăng nhập** ở đầu trang không còn chết khi mạng chặn máy chủ ngoài; mở app nhẹ hơn vì bỏ tải bộ Firebase không dùng tới. Sao lưu Drive và xem thời tiết không còn treo mãi khi mạng đứng. Dán link họp dài vào tên hay địa điểm không còn làm trang tràn ngang trên iPhone.

## Có gì mới ở v8.0
- **Sửa lỗi "Lỗi đồng bộ lịch" khi dùng Kết nối vĩnh viễn** (`js/glink.js`, `js/gcal-sync.js`): đoạn mã Google Script cũ chỉ được Google cho quyền *xem* lịch, nên lịch đặt trong app không lên Google và điện thoại không nhắc khi app đóng. Google xin quyền theo các lệnh có trong mã, mà mã cũ chỉ nhắc tên lệnh đọc.
- App tự nhận ra trường hợp này: không bỏ mục nào, xin đăng nhập Google một lần để lịch lên ngay. Mục đã báo lỗi ở bản cũ tự đẩy lại.
- Muốn khỏi đăng nhập lại mỗi giờ: trên máy tính vào **Cài đặt → Kết nối vĩnh viễn → Cấp quyền ghi lịch**, bốn bước, liên kết giữ nguyên nên điện thoại không phải làm gì.
- Nút **Kiểm tra** nay thử cả quyền ghi (không ghi gì lên lịch), trước đây chỉ thử quyền xem nên vẫn báo chạy tốt.

## Có gì mới ở v7.9
- **Lịch họp nhắc hai lần, kể cả khi app đóng**: trước giờ và đúng giờ. Trước đây Google chỉ nhắc một lần trước giờ. Lịch đã đặt từ trước được đẩy lại lên Google một lần để có thêm nhắc đúng giờ.
- **Chọn mức nhắc cho từng lịch bằng lời** (`js/remind.js`, `js/local.js`): "đặt lịch họp với Minh 9h mai, nhắc trước 1 tiếng", "họp này nhắc từ tối hôm trước", "nhắc anh trước 30 phút họp với Minh". Việc có giờ cũng được. Hoặc bấm **Sửa** ở lịch đó. Lịch lặp thì áp dụng cho cả các buổi sau.
- **Họp ở xa thì nhắc giờ phải đi**: "mai 14h họp ở Thủ Đức, đi mất 40 phút" thì nhắc lúc 13:05 và 13:20. Giờ phải đi hiện trên thẻ lịch và trong tên sự kiện Google.
- **Nhắc lại việc chưa xong**: việc có giờ mà quá 30 phút chưa đánh dấu xong thì nhắc thêm một lần, bấm **Đã xong** ngay trên lời nhắc. Trên lịch Google là một mục "Nhắc lại", tự mất khi việc xong. Đổi hoặc tắt trong Cài đặt → Google Calendar.
- Mốc nhắc đã qua thì Orion nói thật, không hứa suông. "Nhắc anh trước 3h họp với Minh" (3 tiếng hay 3 giờ chiều) thì hỏi lại.
- Sửa lỗi nhỏ: biên bản vừa làm xong vẫn có lúc nhảy đè lên ô Sếp vừa mở (v7.8 mới chặn được một phần).

## Có gì mới ở v7.8
- **Đặt được lịch cả ngày và lịch nhiều ngày**: nói "đi Hải Phòng từ 26 đến 28", "mai tiếp đoàn kiểm tra cả ngày", "mai anh nghỉ phép", "đi Đà Nẵng 3 ngày từ thứ hai", hoặc tick **Cả ngày** ở tab Lịch. Sửa, dời, xóa, hoàn tác, sao lưu, đồng bộ hai máy như lịch thường. Lên Google thành sự kiện cả ngày, nhắc 20:00 tối hôm trước. Những ngày đó đang có lịch họp thì Orion kể ra để Sếp dời.
- **Hiểu thêm mà không cần AI** (`js/local.js`): việc và lịch lặp ("mỗi sáng thứ hai gửi báo cáo tuần", "ngày 25 hằng tháng trả lãi vay"); "cuối tháng nộp báo cáo" (ngày làm việc cuối cùng của tháng); "đẩy việc nộp báo cáo sang tuần sau" (cùng thứ đó tuần sau); "9 giờ sáng mai anh có bận không"; "Lan đã nộp báo cáo".
- Câu nào có hai cách hiểu thì vẫn để AI hỏi lại: "đi Hải Phòng từ 5 đến 8" (giờ hay ngày), "làm báo cáo cuối tháng" (tên việc hay hạn).
- Sửa lỗi nhỏ: biên bản vừa làm xong không còn nhảy đè lên ô Sếp vừa mở.
- Bàn phím tự viết hoa "Mai 9h họp…" thì vẫn hiểu là ngày mai, trừ khi danh bạ có người tên Mai.

## Có gì mới ở v7.7
- Hiểu thêm cách nói giờ (`js/local.js`): "họp chi nhánh 14h-15h30 ngày mai", "nhắc anh sau 2 tiếng uống thuốc".
- "Cả ngày mai" không còn bị ghi thành tên lịch cụt chữ; câu này để AI xếp.

## Có gì mới ở v7.6
- **Nói gọn hơn mà không phải chờ AI** (`js/local.js`): "mai 9h họp với phòng tín dụng", "mai nhớ nộp tiền điện", "10 phút nữa nhắc anh tắt bếp", "họp 2 tiếng với Lan 9 giờ sáng thứ ba". Đã có lịch đúng giờ đó thì để AI xem, không đặt trùng.
- Sửa lỗi cắt tên việc: "rà soát nợ quá hạn" từng thành "Rà soát nợ quá"; "vay ngắn hạn", "quá hạn 90 ngày" cũng vậy.
- Sửa lỗi giờ nhắc: nói "chiều nay" lúc đã 16:20 thì nhắc 17:00, không còn đặt 14:00 đã qua. Hết buổi thì chỉ ghi ngày.
- **Sao lưu có cả lời chép cuộc họp** (không có tiếng). File tải về máy vẫn không mã hóa, bản trên Google Drive thì có.
- **Xóa dữ liệu** xóa luôn bản ghi âm và lời chép trên máy; Hoàn tác lấy lại đủ.

## Có gì mới ở v7.5
- **Nói với Siri là được nhắc, kể cả khi chưa mở app** (`js/glink.js`): câu có giờ rõ trong hôm nay, ngày mai hoặc kiểu "2 tiếng nữa" thì đoạn mã Google đặt ngay một nhắc tạm trên lịch Thư Ký và Siri đọc lại giờ sẽ nhắc. Mở app, Orion xếp câu đó thành mục chính thức rồi gỡ nhắc tạm. Câu không chắc giờ thì không đoán, chờ app xếp như trước.
- Câu có dữ liệu nhạy cảm (số tài khoản, số dư, "mật") thì nhắc tạm không hiện nội dung.
- Sửa đồng bộ hai máy: đang gửi mà đứt mạng hoặc kho đầy thì lần sau gửi lại, không còn báo "Đã đồng bộ" khi chưa gửi xong.
- Cần cập nhật mã Google Script một lần. Ai chưa cập nhật cho v7.2 hoặc v7.4 thì chỉ làm một lần này là đủ.

## Có gì mới ở v7.4
- **Nói với Siri là ghi** (`js/inbox.js`): "Siri ơi, nhờ thư ký", đọc việc, không cần mở app. Câu nằm trong kho chung của Kết nối vĩnh viễn; mở app là Orion làm luôn như câu gõ, tính ngày giờ theo lúc nói, đúng một máy nhận. Để quá 12 giờ thì Orion hỏi lại.
- **Dán tin Zalo** (nút **📩 Dán tin** ở khung chat): Orion đọc tin rồi xếp thành việc, lịch, việc giao để xem trước khi lưu. Dùng được ngay trên điện thoại và máy tính. Tin là lời người khác nên không bao giờ được coi là lệnh.
- **Gõ hai cái vào lưng iPhone** để gửi tin vừa chép mà không rời Zalo; tin chờ ở thẻ Hôm nay.
- Cài ở Cài đặt → **Cài Siri và Zalo**, có hướng dẫn từng bước và tự báo khi nhận được câu đầu tiên. Cần Kết nối vĩnh viễn; ai chưa cập nhật mã cho bản này thì app dẫn cập nhật một lần trên máy tính.
- Giới hạn: Orion chỉ xếp khi app được mở, nên câu nhắn qua Siri chưa thành lời nhắc cho tới lúc đó (v7.5 đã có nhắc tạm). Hộp nhận chứa 20 câu, mỗi câu 2000 chữ cái.

## Có gì mới ở v7.3
- **Đọc đủ lịch Google** (`js/daycal.js`):
  - **Lịch cả ngày**: công tác, nghỉ phép, sinh nhật, ngày lễ. Hiện ở thẻ Hôm nay, tab Lịch, giao ban sáng, tin cuối ngày; hỏi "mai có lịch gì", "mai có rảnh không" Orion đều tính tới. Lịch cả ngày không báo trùng giờ và không nhắc trước.
  - **Lịch khác trong cùng tài khoản và lịch người khác chia sẻ**: cần **Kết nối vĩnh viễn** trên máy đó. App theo ô tick bên Google Calendar: lịch của mình thì tính là lịch họp, lịch người khác thì chỉ hiện. Đổi ở Cài đặt → **Chọn lịch** (Lịch của Sếp, Chỉ hiện, Không đọc), hai máy dùng chung lựa chọn.
  - App chỉ đọc, không ghi vào các lịch này. Không cần cập nhật lại mã Google Script.
- Chưa đọc: lịch chỉ cho xem bận hay rảnh, và quá 20 lịch.

## Có gì mới ở v7.2
- **Đồng bộ điện thoại với máy tính** (`js/twin.js`): việc, lịch, ghi chú, việc giao, danh bạ, trí nhớ và báo cáo tuần ghi ở máy này thì có ở máy kia. Các máy dùng chung **Kết nối vĩnh viễn** là tự đồng bộ: vài giây sau khi ghi, khi mở app và mỗi phút khi app đang mở.
  - Ai đã nối trước v7.2 cần **cập nhật mã một lần** trên máy tính (thẻ Hôm nay hoặc Cài đặt → **Đồng bộ hai máy**), liên kết giữ nguyên.
  - Ghép theo từng mục, bản sửa sau thắng; mục ghi tay trùng ở cả hai máy được gộp làm một. Máy kia xóa từ 5 mục trở lên thì báo và lấy lại được. Xóa sạch một máy thì máy kia giữ nguyên.
  - Dữ liệu nằm trong kho của đoạn mã thuộc tài khoản Google của người dùng, nén lại, tối đa khoảng 215 KB sau nén. Không đồng bộ: trò chuyện, file ghi âm và bản chép lời, cài đặt, khóa AI.
- Hai máy từng tạo hai lịch "Thư Ký" trên Google thì dồn về một lịch, khỏi nhắc đôi.

## Có gì mới ở v7.1
- **Trang Kết nối vĩnh viễn dễ làm hơn:** điện thoại chỉ còn hai việc (mở app trên máy tính, dán liên kết mang về). Máy tính đi từng bước một, có hình minh họa chỗ cần bấm; kiểm tra lỗi thì có nút về đúng bước phải làm lại.

## Có gì mới ở v7.0
- **App tự báo khi có bản mới:** iPhone giữ app chạy ngầm nhiều ngày nên hay dùng mãi bản cũ. Giờ mỗi lần quay lại app, app xem số phiên bản trên mạng; có bản mới thì hiện dòng **"Có bản mới. Chạm để cập nhật"** ở đầu app. Chạm mới tải lại, chữ đang gõ dở trong ô chat được giữ. Bấm × thì 6 giờ sau báo lại.
  - Dòng báo dựa vào `#app-version`, nên mỗi lần đưa bản mới lên phải tăng số này.
- **Trang quyền riêng tư** (`privacy.html`), mở từ cuối Cài đặt.

## Có gì mới ở v6.9
- **Kết nối Google Calendar vĩnh viễn** (Cài đặt → Google Calendar → **Kết nối vĩnh viễn**): làm một lần trên máy tính khoảng 5 phút, sau đó app không hỏi đăng nhập lại. App đưa sẵn một đoạn mã để dán vào Google Apps Script trong tài khoản của chính bạn; đoạn mã ghi lịch giúp app. Miễn phí, không cần máy chủ, không cần nằm trong danh sách Test users.
  - Đoạn mã chỉ ghi vào lịch phụ, lịch chính chỉ đọc. Phiên Google không rời khỏi Google. Liên kết và khóa chỉ nằm trong máy, không vào file sao lưu; giữ kín như mật khẩu.
  - Sao lưu lên Google Drive vẫn dùng cách đăng nhập cũ.
- **Không dùng kết nối vĩnh viễn thì cũng ít phải đăng nhập hơn:** app nhớ phiên tới khi hết hạn nên đóng mở lại không mất, xin phiên mới ngay trong lần chạm Lưu, và không bắt chọn lại tài khoản.

## Có gì mới ở v6.8
- **Nút Kiểm tra khóa AI nói rõ lý do** thay cho "Kết nối thất bại": khóa sai, khóa mới tạo chưa chạy, khóa bị Google chặn, dự án cần xác minh bằng điện thoại (kèm nút mở đúng trang), hết lượt, mất mạng, sai model, kèm cách xử lý. Khoảng trắng dính khi dán được tự bỏ. Model chính bận mà model dự phòng chạy được thì báo khóa vẫn tốt.
- **Số phiên bản trong Cài đặt đúng với bản đang dùng** (trước đây đứng ở v5.9). Số chỉ còn ghi một chỗ, `#app-version` trong `index.html`; bài kiểm thử báo lỗi nếu nó khác mục mới nhất ở đây.

## Có gì mới ở v6.7
- **Biểu tượng app là robot Orion**, dựng từ chính `js/robot.js` bằng `node tools/make-icons.js`.
- **Sao lưu ra file trên iPhone** mở bảng Chia sẻ để Lưu vào Tệp; đóng bảng thì báo là chưa sao lưu.

## Có gì mới ở v6.6
- **Robot 3D cạnh tên Orion** thay cho hình ngọn núi (`js/robot.js`): nhìn quanh, chớp mắt, thở. Khi Orion đang nghĩ thì nghiêng đầu, lõi trước ngực chuyển vàng; chạm vào thì gật đầu cười. Vẽ bằng WebGL, không thư viện; app ẩn thì dừng, máy bật Giảm chuyển động thì đứng yên.

## Có gì mới ở v6.5
- **Giao việc cho người chưa có trong danh bạ:** "giao Lan làm báo cáo, thứ sáu nộp" làm ngay trên máy, không chờ Gemini; tên mới được thêm vào danh bạ. Danh bạ có nhiều Lan thì hỏi. Chữ "nộp", "phải xong" sau ngày không còn dính vào tên việc. Hiểu thêm "bảo Lan…", "dặn Hùng…".
- **Câu có chữ như "hồ sơ vay"** mà máy tự làm được thì làm luôn, không hỏi "có gửi cho AI không" nữa.
- **Câu đang chờ AI:** nói trong hôm nay mà máy tự hiểu được thì làm luôn khi bấm Thử lại hoặc khi app thử lại.

## Có gì mới ở v6.4
- **Soát lời AI cho cả việc và giao việc:** ngày, giờ, người nhận, đã xóa, đã xong. AI bỏ sót hạn mà Sếp đã nói thì app điền; AI nói khác điều vừa ghi thì Orion nói lại đúng. Giao việc mà chưa rõ người nhận thì hỏi.
- **Tin cần theo dõi:** lịch Google như "[Vĩ mô] Mỹ công bố GDP", hoặc mục đặt là Rảnh, vẫn hiện nhưng không tính là họp, không báo trùng, không chiếm giờ trống. Trong tab Lịch có nút đổi "Chỉ là tin" / "Tính là họp" cho cả nhóm.

## Có gì mới ở v6.3
- **Hiểu cách nói giờ tắt:** "bảy giờ bốn lăm" là 7:45, "ba mốt" là 31, "không năm" là 05. Còn con số chưa hiểu thì không tự đặt.
- **Chữa giờ ngay sau khi đặt:** "không, 7 giờ 45 cơ", "sửa lại thành 8 giờ" sửa đúng lịch vừa đặt, không cần AI.
- Giờ AI nói ra khác giờ trong lịch thì app sửa theo lời Sếp, hoặc nói lại đúng sự thật. Tên ghi một giờ mà lịch đặt giờ khác thì Orion báo.

## Có gì mới ở v6.2
- **Không báo "đã đặt" khi chưa đặt:** lịch thiếu ngày hoặc giờ thì Orion hỏi lại đúng phần thiếu; AI nói đã làm mà app không có gì thay đổi thì Orion nói thật.
- "Đặt lịch cho anh bảy giờ bốn mươi lăm ngày mai ăn sáng" được hiểu ngay trên máy, không cần AI. AI lỡ ghi suy luận vào tên lịch thì app tự lọc lại.

## Có gì mới ở v6.1
- **Đọc lịch Google chính:** Sếp chạm "Cho phép" một lần (thẻ Hôm nay hoặc Cài đặt) thì Orion thấy lịch 14 ngày trước và 60 ngày tới, để báo trùng giờ, nhắc chuẩn bị, tìm giờ trống, khớp file ghi âm. Quyền xin là `calendar.events.owned.readonly`: chỉ xem. Lịch đó không sửa, xóa được từ app và không bị đẩy ngược lên Google.
- Chưa đọc lịch đã từ chối (lịch cả ngày và lịch chia sẻ có từ v7.3). Phiên Google khoảng 1 giờ; quá 4 giờ chưa đọc lại thì app xin đăng nhập ở lần chạm kế tiếp.

## Có gì mới ở v6.0
- **Ghi âm cuộc họp thành biên bản** (`js/meet.js`): ghi bằng app Ghi âm của iPhone, đưa file vào app. Gemini chép lời, tách người nói, viết điều đã chốt, việc giao kèm hạn, lời hứa, điểm còn treo. Mỗi ý có nút nghe lại đúng đoạn; ý có số hoặc câu dẫn không khớp chữ chép thì tự đánh dấu ⚠. Sếp duyệt rồi mới vào sổ. Mất mạng hay đóng app thì lần mở sau làm tiếp.
- File ghi âm được gửi lên Gemini và xóa khỏi Google khi làm xong (không xóa được thì Google tự xóa sau 48 giờ). Trên máy: tiếng giữ 30 ngày sau khi lưu, chữ chép giữ lại. Từ v7.6 bản sao lưu có biên bản và chữ chép, không có tiếng.
- **Vá nhắc lịch:** đóng màn hình trò chuyện là tự mở đăng nhập lại Google nếu còn lịch chưa đẩy lên; trong lúc trò chuyện cũng báo rõ là chưa có nhắc, kèm nút đăng nhập.
- **Tắt được phần hỏi trước khi gửi AI** trong Cài đặt, hoặc chạm "Gửi luôn, từ nay khỏi hỏi". Mục đánh dấu Mật vẫn không gửi.

## Có gì mới ở v5.9
- **AI dự phòng, tự động hoàn toàn:** model chính nghẽn, hết lượt hoặc quá chậm thì app tự chuyển sang `gemini-3.5-flash-lite`, rồi `gemma-4-31b-it`; model chính ổn lại thì tự quay về. Cùng key Gemini, đều có gói miễn phí, vẫn qua lớp che dữ liệu nhạy cảm. Dòng dưới tên Orion ghi rõ khi đang dùng dự phòng.
- **Model mặc định mới `gemini-3.8-flash`:** máy đang để model mặc định cũ được đổi một lần; model tự chọn khác thì giữ nguyên.
- **Sửa tra Google miễn phí:** từ 1/12/2026 Google chuyển `gemini-2.5-flash` sang model không tra miễn phí được, nên app chỉ còn dùng `gemini-2.5-flash-lite`.

## Có gì mới ở v5.8
- **Làm ngầm có tra mạng:** "tìm hiểu X rồi báo anh" thì Orion tra Google qua Gemini, viết báo cáo vào Sổ tay kèm nguồn bấm được. Key không được phép tra hoặc AI không thật sự tra thì ghi rõ là chưa tra được mạng. Chỉ gửi nội dung việc, không gửi lịch, việc hay điều Orion nhớ về Sếp.
- Câu hỏi về lịch và việc trong app ("tổng hợp việc tuần này rồi báo anh") không còn bị hiểu là việc làm ngầm.

## Có gì mới ở v5.7
- **Sửa lỗi micrô trên iPhone:** chạm nút micrô nhỏ là xin quyền ngay trong cú chạm. Báo đúng nguyên nhân (chưa cho phép, tắt Đọc chính tả, micrô bận) và có nút "Chép lỗi", không chứa lời nói.
- **Nút Sửa trong tab Lịch:** đổi tên, ngày, giờ, thời lượng, địa điểm; báo ngay nếu trùng giờ; hoàn tác được. Lịch lặp thì chỉ đổi buổi đó.

## Có gì mới ở v5.6
- **Orion tự soi** (`js/scout.js`): báo lịch có tên và ngày giờ mâu thuẫn, trùng giờ, hai nơi sát giờ, giờ lạ, thiếu địa điểm, lời hứa mai tới hạn, việc giao im ắng, rằm và mùng 1. Hiện trong thẻ Hôm nay, có nút Sửa và Bỏ qua. Hỏi "có gì cần để mắt không".
- **Nhắn trước**: buổi sáng, 30 phút trước họp (kèm những gì đã chốt lần trước), cuối ngày. Nói "đừng báo rằm nữa" hay "đừng tự báo nữa" để tắt. Chỉ khi app đang mở; tin 7h45 trên Google Calendar có thêm số lịch nên xem lại.
- **Làm ngầm**: "tìm hiểu X rồi báo anh" thì Orion tự làm bằng AI, cất vào Sổ tay rồi báo.
- **Trò chuyện nhanh hơn**: đặt lịch mà thiếu ngày hoặc giờ ("đặt lịch sáng mai ăn sáng với Lan") thì Orion hỏi "Mấy giờ ạ?" ngay trên máy, không qua AI. AI trả lời quá 12 giây thì thử lại một lần, vẫn chậm thì giữ câu đó để làm sau, không treo ở "Em đang nghĩ…".

## Có gì mới ở v5.5
- **Giọng Gemini có nhấn nhá** (`js/cloud-voice.js`): 10 giọng trong ⚙️ Cài đặt → Giọng đọc, dùng key Gemini có sẵn. Tắt cho tới khi chọn. Lời đọc được gửi lên Google; câu có dữ liệu khách hàng, số định danh, số điện thoại hoặc nhắc tới mục Mật luôn đọc bằng giọng trên máy. Hết lượt miễn phí, mất mạng hay quá chậm thì tự về giọng trên máy.

## Có gì mới ở v5.4
- **Lịch âm Việt Nam** (`js/lunar.js`): hiện ngay đầu app dưới ngày dương, và trong từng lịch họp. Tính trên máy, múi giờ +7. Hỏi "hôm nay bao nhiêu âm" thì Orion trả lời theo đúng lịch này.

## Có gì mới ở v5.3
- **Nhắc giờ khi app đang mở** (`js/remind.js`): theo đúng mức nhắc trong Cài đặt (trước đây luôn là 15 phút), nhắc thêm lúc tới giờ, và nhắc cả việc có giờ cụ thể. Đang trò chuyện thì Orion nói ra và hiện trong màn hình đó.
- Thông báo hệ thống trên iPhone đi qua service worker (cách cũ iPhone không cho).
- Hỏi "sao chưa nhắc" thì Orion trả lời đúng cách app nhắc, không đoán.
- App đóng hoặc khóa màn hình: Google Calendar nhắc; từ v8.8 có thêm Chuông nhắc của app (Cài đặt → Chuông nhắc).

## Có gì mới ở v5.2
- **Chọn giọng đọc:** ⚙️ Cài đặt → Giọng đọc, bấm Nghe thử rồi Lưu. Danh sách là các giọng tiếng Việt có sẵn trên máy, nên mỗi máy một khác và lựa chọn chỉ lưu trên máy đó. Giọng ghi "đọc qua mạng" thì trình duyệt gửi lời đọc lên máy chủ của hãng.

## Có gì mới ở v5.1
Nghe đúng hơn, làm ngay, không mất lệnh:
- **Làm ngay trên máy** (`js/local.js`): thêm, dời, xong, xóa, giao việc, lời hứa, ghi chú, hỏi lịch, hỏi giờ rảnh, việc quá hạn. Chỉ nhận khi hiểu trọn câu; câu mơ hồ vẫn để AI lo. Hiểu chưa đúng thì chạm "Để Gemini hiểu lại".
- **Nghe na ná:** chữ do bộ nghe chép ra được sửa tên người và câu lệnh theo âm ("rời" là "dời", "chuẩn bị học" là "chuẩn bị họp"). Chưa chắc thì Orion hỏi lại.
- **Hàng chờ** (`js/outbox.js`): mất mạng hoặc Gemini bận thì giữ câu lại, có mạng là làm tiếp, có nhớ câu được nói lúc nào. Quá 12 giờ thì hỏi lại. Câu có dữ liệu khách hàng không được giữ ở đây.
- **Mở được khi không có mạng** (`sw.js`): luôn hỏi mạng trước để lấy bản mới nhất; mạng chậm quá 4 giây mới dùng bản đã lưu. Số `?v=` do máy tự gắn, xem mục Kiểm thử.
- **Báo trùng giờ** ngay khi đặt hoặc dời lịch, kèm giờ trống gần nhất.
- **Nhắc bật sao lưu** mỗi tuần trong thẻ Hôm nay.

## Có gì mới ở v5.0
Ba thói quen giúp Orion làm thư ký tốt hơn, tính ngay trên máy, không gọi AI (`js/office.js`):
- **Lời Sếp đã hứa:** nói "anh hứa gửi Lan bản kế hoạch thứ Năm" là được ghi, có hạn và được nhắc. Hỏi "anh đang hứa gì với ai", "anh còn nợ Lan gì". Lọc "Tôi đã hứa" trong Công việc. Mục "đã hứa với ai" không được đẩy lên Google Calendar.
- **Kết luận họp gắn với việc:** việc sinh ra từ biên bản tự nối về cuộc họp. Hỏi "họp hôm thứ Hai chốt gì, xong tới đâu". Sổ tay hiện số việc đã xong. Biên bản Mật chỉ mở trên màn hình, không đọc ra.
- **Giao ban 1 phút:** nút mặt trời ở đầu app, hoặc nói "giao ban": họp, việc chính, điều đáng lo nhất, một câu cần quyết.
- Nút "Chuẩn bị" trước họp nay có: lần trước chốt gì, họ còn nợ gì, Sếp đã hứa gì, cần chốt gì.

## Có gì mới ở v4.4
- Đổi màu chủ đạo sang xanh nước biển (bảng màu ở `tools/tailwind.config.js`).

## Có gì mới ở v4.3
- **Bộ nghe tiếng Việt chạy ngay trên iPhone** (`js/ear.js`, `js/asr-worker.js`, `asr/`), thay mic hay điếc của Safari. Miễn phí, tiếng nói không rời máy. Tải một lần ~94 MB sau khi bấm đồng ý. Dùng cho Trò chuyện, nút mic, Xả việc, Đọc biên bản.

## Có gì mới ở v4.2
- **Trò chuyện hai chiều trên iPhone:** Orion chào thành tiếng, nói xong mới nghe, nghe xong trả lời rồi nghe tiếp. Tránh lỗi mic iPhone "điếc" từ lượt thứ hai (WebKit 321436).
- Không nghe được thì nói và báo rõ; có ô gõ/đọc bằng micrô bàn phím ngay trong màn hình trò chuyện; có nhật ký lỗi chỉ ghi sự kiện, không ghi lời nói.

## Có gì mới ở v4.1
- **Thẻ Hôm nay:** họp, việc đến hạn, quá hạn, cần đôn đốc; cảnh báo khi quá tải. **Kế hoạch sáng** chọn 3 việc chính và gợi ý giờ trống (chỉ đặt lịch khi đồng ý). **Khép ngày** rà việc dở, dời sang mai.
- **Xả việc:** nói một mạch, danh sách hiện dần, sửa bằng lời rồi lưu. **Đọc biên bản:** giữ nguyên văn, tách người làm và hạn.
- **Đôn đốc:** hỏi "Hùng còn nợ gì", soạn tin Zalo gộp nhiều việc, đúng xưng hô; chỉ tính là đã nhắc khi bấm "Đã gửi rồi".
- **Lặp lại** cho việc và lịch họp. **Nhắc 7h45** thứ 2–6 qua Google Calendar, chỉ ghi số lượng; cập nhật mỗi khi app có phiên Google.

## Có gì mới ở v4.0
- **Trò chuyện:** bấm "Trò chuyện với Thư Ký" rồi nói qua lại rảnh tay. Chạm vòng tròn để ngắt lời hoặc gửi ngay; nói "thôi nhé em" để dừng.
- **Ra lệnh bằng lời:** dời, đổi giờ, hoàn thành, mở lại, xóa; một câu nhiều lệnh; hiện cũ → mới và nút Hoàn tác. Trùng tên thì hỏi, xóa thì xác nhận.
- **Lưu trọn dữ liệu:** toàn bộ lịch sử chat nằm trên máy (IndexedDB), tự giữ bản sao 14 ngày. Sao lưu lên Google Drive, mã hóa bằng mật khẩu riêng trước khi gửi (`js/vault.js`). Dự án Google Cloud phải bật **Google Drive API**.
- File "Sao lưu" tải về máy KHÔNG mã hóa.

## Có gì mới ở v3.7 (vá an toàn)
- Câu nói có dấu hiệu dữ liệu khách hàng được giữ lại và hỏi trước, chưa gửi cho AI. Tên việc, lịch họp, việc đã giao và ghi chú nhạy cảm được thay bằng mã; số CCCD, tài khoản, điện thoại cũng vậy. Bộ lọc dựa trên từ khóa nên **không bắt được mọi trường hợp**; ảnh gửi cho AI không được kiểm tra.
- Đồng bộ lịch: không còn mất thay đổi khi sửa trong lúc đang gửi, không để sự kiện ma, không tạo lịch trùng; lỗi được báo trên chip.
- Hoàn tác đúng từng mục. "AI Biên bản" luôn giữ bản gốc. Hiểu "3 giờ chiều". Đầy bộ nhớ thì báo đỏ.
- Trước lần chạy đầu, app tự cất một bản sao dữ liệu v3.6 (`thuky_backup_pre_v37`).

Kiểm thử: `node --test tests/*.test.js`; giao diện: `node tests/ui.manual.js` , `node tests/v4.manual.js`, `node tests/v41.manual.js`, `node tests/iphone.manual.js`, `node tests/ear.manual.js`, `node tests/v50.manual.js`, `node tests/v51.manual.js`, `node tests/v52.manual.js`, `node tests/v53.manual.js`, `node tests/v55.manual.js`, `node tests/v56.manual.js` (cần `playwright-core` và Chrome).

**Số `?v=`:** sau khi sửa file trong `js/` hay `css/`, chạy `node tools/bump-versions.js`. Script gắn `?v=` theo nội dung file, file nào đổi thì số của file đó đổi. Muốn tự chạy trước mỗi commit thì bật một lần cho mỗi bản clone: `git config core.hooksPath tools/hooks`.

**CI** (`.github/workflows/test.yml`): mỗi lần đẩy mã, GitHub tự chạy bài kiểm thử, kiểm thử giao diện và kiểm tra `?v=`. Riêng `ear.manual.js` cần file giọng mẫu không nằm trong repo nên vẫn chạy bằng tay.

## Bắt đầu
1. Mở link trên điện thoại (iPhone dùng Safari, Android dùng Chrome), rồi chọn **Thêm vào màn hình chính**.
2. Vào ⚙️ **Cài đặt → Bộ não AI**, dán **Gemini API key** (lấy tại https://aistudio.google.com/apikey), bấm **Kiểm tra** rồi **Lưu cài đặt**.
3. Vào ⚙️ **Cài đặt → Google Calendar**, bấm **Kết nối Google** (Client ID của app đã có sẵn).

## Bộ não AI
- **Chọn AI trả lời chat:** Google Gemini (mặc định), ChatGPT (OpenAI), DeepSeek hoặc OpenRouter (một key dùng được Claude, GPT, Llama…). Mỗi nhà cung cấp có ô key riêng, chỉ lưu trên máy.
- **Tra cứu web:** hỏi thời tiết, tin tức, giá vàng, tỷ giá, chứng khoán… thì Thư Ký tự tra Google (Gemini + Google Search) rồi trả lời kèm nguồn. Ô **Nơi ở** dùng làm địa điểm mặc định khi hỏi thời tiết. Phần tra cứu dùng model Gemini đang chọn (kể cả Pro) khi tài khoản API đã bật thanh toán; nếu chưa, app tự chuyển sang `gemini-2.5-flash-lite` (miễn phí khoảng 500 lượt/ngày) và nhớ lựa chọn này trong 6 giờ.
- **Đọc ảnh và tra cứu web luôn chạy bằng Gemini**, kể cả khi chat dùng AI khác. Nên giữ key Gemini.
- Nếu một nhà cung cấp chặn gọi trực tiếp từ trình duyệt, app báo lỗi kết nối; khi đó chọn OpenRouter hoặc quay về Gemini.

Dữ liệu, API key và phiên đăng nhập Google chỉ nằm trong trình duyệt của thiết bị đang dùng. Repo này không chứa dữ liệu cá nhân.

## Kết nối Google Calendar

App đã có sẵn Client ID nên bạn chỉ cần làm **Bước 4**. Bước 1–3 dành cho ai muốn tự tạo Client ID riêng (ví dụ khi tự host app ở tên miền khác). App chỉ xin quyền `calendar.app.created`: nó tự tạo một lịch riêng tên **"Thư Ký"** và chỉ ghi trên lịch đó, **không bao giờ sửa lịch chính** của bạn. Nếu bạn cho phép đọc lịch chính (v6.1), app xin thêm `calendar.events.owned.readonly`, quyền chỉ xem.

### Bước 1. Tạo dự án và bật Calendar API
1. Vào https://console.cloud.google.com, đăng nhập bằng tài khoản Google bạn dùng lịch.
2. Ở thanh trên cùng, bấm chọn dự án → **New Project**, đặt tên `Thu Ky`, bấm **Create**, rồi chọn dự án vừa tạo.
3. Vào menu ☰ → **APIs & Services → Library**, tìm **Google Calendar API** và bấm **Enable**.

### Bước 2. Màn hình xin quyền (OAuth consent)
1. Vào menu ☰ → **Google Auth Platform** (một số tài khoản hiển thị là *APIs & Services → OAuth consent screen*). Bấm **Get started**.
2. **App name**: `Thư Ký`; **User support email**: email của bạn. Bấm **Next**.
3. **Audience**: chọn **External**, bấm **Next**. Điền email liên hệ, đồng ý điều khoản, bấm **Create**.
4. Mở mục **Audience → Test users → Add users**, thêm chính địa chỉ Gmail của bạn, rồi **Save**.
5. Mở mục **Data Access → Add or remove scopes**, tìm và tick `https://www.googleapis.com/auth/calendar.app.created` (thêm `https://www.googleapis.com/auth/calendar.events.owned.readonly` nếu muốn app đọc lịch chính), rồi **Update → Save**.

App để ở chế độ **Testing** là đủ dùng cá nhân, không cần gửi Google xét duyệt.

### Bước 3. Tạo OAuth Client ID
1. Mở mục **Clients** (hoặc *Credentials → Create credentials → OAuth client ID*).
2. **Application type**: **Web application**; **Name**: `Thu Ky web`.
3. Ở **Authorized JavaScript origins**, bấm **Add URI** và nhập đúng `https://xuantienmai89.github.io`. Không thêm dấu `/` ở cuối, không thêm đường dẫn.
4. Bấm **Create** rồi sao chép **Client ID** (có dạng `…apps.googleusercontent.com`).

### Bước 4. Kết nối trong app
1. Trong app, vào ⚙️ **Cài đặt → Google Calendar**, bấm **Kết nối Google** (ô Client ID để trống là dùng Client ID có sẵn).
2. Chọn tài khoản. Google sẽ báo *"Google hasn't verified this app"*: bấm **Continue**. Đây là app của chính bạn ở chế độ Testing.
3. Tick quyền "lịch do Thư Ký tạo" rồi bấm **Continue**. Lịch **"Thư Ký"** sẽ xuất hiện trong Google Calendar.
4. Nếu bạn dùng app Lịch của iPhone thay cho Google Calendar, hãy bật lịch "Thư Ký" trong **Cài đặt → Lịch → Tài khoản → Gmail** để iPhone nhắc.

### Cách hoạt động
| Trong Thư Ký | Trên Google Calendar |
|---|---|
| Lịch họp (ngày + giờ + thời lượng) | Sự kiện có nhắc trước 15 phút (đổi được trong Cài đặt) |
| Việc có **ngày hạn chót** | Sự kiện `⏰ Hạn: …` vào giờ ghi trong ô hạn (ví dụ "17h30"; nếu không ghi giờ thì đặt 08:30), nhắc đúng giờ và trước 1 giờ |
| Sửa, dời hạn | Sự kiện được cập nhật, không tạo bản trùng |
| Hoàn thành, xóa | Sự kiện được gỡ (bấm **Hoàn tác** thì sự kiện quay lại) |
| Việc **Mật** hoặc có dữ liệu khách hàng (MST, số tiền, tờ trình, hạn mức…) | Tên bị che thành `Việc #XXXX`, hoặc dùng **"Tên hiện trên Google Calendar"** bạn đặt trong ô sửa việc |

- **Phiên đăng nhập Google hết hạn sau khoảng 1 giờ** (giữ trong máy tới khi hết hạn). Muốn khỏi đăng nhập lại, dùng **Kết nối vĩnh viễn** (v6.9). Khi app có mục chưa đẩy lên, chip ở đầu trang sẽ báo **"⚠ Đăng nhập lại Google (n)"**. Chạm vào chip là đẩy tiếp, không mất mục nào.
- Lịch "Thư Ký" chỉ **đẩy một chiều** (app → Google): sửa trong lịch đó trên Google thì app không biết. Lịch chính thì ngược lại, app chỉ đọc.

## Khuyến nghị bảo mật
- Giới hạn Gemini API key: vào https://console.cloud.google.com/apis/credentials, chọn key, đặt **Application restrictions → Websites** = `https://xuantienmai89.github.io/*` và **API restrictions** = *Generative Language API*. Nên đặt thêm cảnh báo ngân sách (budget alert).
- Ở gói Gemini miễn phí, Google có thể dùng nội dung gửi lên để cải thiện sản phẩm. Vì vậy không nên đưa hồ sơ khách hàng vào phần chat AI khi chưa cân nhắc quy chế nơi làm việc.

## Cấu trúc mã nguồn
| Tệp | Vai trò |
|---|---|
| `index.html` | Giao diện và toàn bộ tính năng chính |
| `js/gcal-sync.js` | Schema v3 (tem thay đổi, tombstone, outbox) và đồng bộ Google Calendar |
| `js/glink.js` | Kết nối Google Calendar vĩnh viễn qua Apps Script |
| `js/daycal.js` | Lịch cả ngày, chọn lịch Google nào được đọc |
| `js/twin.js` | Đồng bộ điện thoại với máy tính qua kho của đoạn mã Apps Script |
| `js/report.js` | Báo lỗi / Góp ý, che dữ liệu riêng trước khi ghi lại |
| `js/update.js` | Tự báo khi có bản mới, tải lại khi người dùng chạm |
| `privacy.html` | Trang quyền riêng tư, Google đòi có thì mới cho công khai app |
| `css/app.css` | Tailwind build sẵn (không phụ thuộc CDN) |
| `js/vendor/lucide-0.460.0.min.js` | Bộ icon, ghim phiên bản |
| `js/rec.js`, `js/rec-worker.js` | Ghi âm họp trong app: thu tiếng, cất từng khúc, nối lại khi bị ngắt; nén MP3 |
| `js/vendor/lame-1.2.7.min.js` | Bộ nén MP3 (LGPL 3.0), giữ nguyên bản gốc |
| `manifest.webmanifest`, `icons/` | Cài app lên màn hình chính |
| `tools/` | Cấu hình build CSS |

Sau khi sửa giao diện (thêm class Tailwind mới), cần build lại CSS:
```
npx tailwindcss@3 -c tools/tailwind.config.js -i tools/tailwind.input.css -o css/app.css --minify
```
