# VeggieAI trên web người dùng

## Luồng đã nối

- Chat mở trực tiếp từ Thực đơn và gửi ID thực đơn khi tạo cuộc trò chuyện. Máy chủ xác minh quyền sở hữu và đọc các bữa, món và khẩu phần đã lưu. Khi không gắn thực đơn, câu hỏi hôm nay hoặc ngày mai tra thực đơn đang hoạt động theo ngày Việt Nam.
- Chat đọc nhật ký hôm nay hoặc hôm qua từ dịch vụ dinh dưỡng. Có mục tiêu thì hiện số đã ghi và mục tiêu cạnh nhau. Ngày chưa ghi bữa hiện trạng thái thiếu dữ liệu và đường dẫn tới đúng ngày trong Nhật ký.
- Web mở công thức hoặc nhật ký từ thẻ nguồn do BE trả về. BE lưu nguồn cùng tin nhắn để khi tải lại lịch sử, web giữ liên kết và Android giữ thông tin nguồn. Tin nhắn cũ giữ nguồn dạng chữ.
- Khi câu trả lời có nguồn công thức, nút “Cách nấu món thứ 1/2” điền vào ô hỏi. BE tra theo thứ tự nguồn của câu trả lời trước và kiểm lại món đã duyệt cùng bộ lọc dị ứng. Khi thiếu nguồn, Veggie hỏi tên món.
- Khi luồng trả lời bị ngắt, FE giữ câu hỏi. Lần bấm gửi lại trong cùng phiên, FE tìm lượt đã lưu trước khi phát yêu cầu mới. Web chỉ chuyển sang API JSON cũ khi máy chủ thiếu đường dẫn stream. Cơ chế dò lịch sử còn giới hạn nếu người dùng tải lại hoặc hai tab gửi đồng thời.
- Chat hiện cả câu trả lời ngay khi máy chủ gửi xong. Câu dài mở từ đầu, vị trí đọc tin cũ được giữ, có nút về tin mới. Lỗi giới hạn lượt giữ bản nháp và hiện thời gian chờ nếu BE cung cấp. Câu như “Tối nay ăn gì trong thực đơn?” tra đúng bữa đã lên lịch.
- Veggie xuất hiện ở màn chào Chat, lúc Chat xử lý, và trong trạng thái chờ tạo thực đơn, đổi món hoặc quét ảnh. Biểu tượng nổi trên các trang đã đăng nhập có thể kéo thả bằng chuột hoặc cảm ứng, di chuyển bằng phím mũi tên và đặt lại bằng Escape. Tiến độ theo sự kiện của BE. Hệ thống bật giảm chuyển động sẽ thấy sprite tĩnh.
- Art direction: hạt đậu mầm với khăn màu đất nung, minh họa gouache. Bốn khung thở nhẹ và chớp mắt, cùng tỉ lệ và chân đế. Atlas WebP trong public/images/brand/veggie-sprite.webp.

## Thực đơn và linh vật

- Tạo nhanh chọn 1, 3 hoặc 7 ngày, mặc định 3 ngày, với ba bữa chính từ hôm nay. Tùy chỉnh chọn ngày, bữa chính và cách chọn món. Mục tiêu và sở thích nằm trong mục thu gọn. Cả hai lưu bản nháp để người dùng duyệt trước khi áp dụng. Bữa phụ đã lưu vẫn hiện trong lịch sử.
- Người dùng xác nhận trước khi kích hoạt hoặc dừng thực đơn. Khi kích hoạt, BE kiểm lại ngày kết thúc, món hợp lệ và dị ứng. Thực đơn active trùng ngày ngừng áp dụng. Nhật ký giữ nguyên. Web chỉ cho ghi bữa từ thực đơn đang dùng hoặc đã hoàn thành, tới ngày hiện tại.
- Mỗi ngày có thể thêm món từ kho hoặc món đã lưu. Từng bữa có thể đổi ngày, loại bữa, khẩu phần, công thức hoặc nhờ Veggie đổi món. Bữa đã ghi chỉnh trong Nhật ký. Danh sách đi chợ cập nhật theo thực đơn mới.
- Từ một ngày hoặc bữa, mở Chat với thực đơn được gắn và câu hỏi điền sẵn, chờ người dùng bấm gửi. Trong Chat có thể chọn thực đơn đã lưu và mở lại đúng lịch. Menu Veggie thay đổi thao tác theo trang, gồm kho món, cộng đồng, nhật ký và thực đơn.
- Tạo thực đơn chọn được từng bữa và cách chọn món. Cân bằng xếp món theo bữa và mục tiêu. Đổi vị ưu tiên hạn chế lặp giữa hai ngày liên tiếp khi kho món có lựa chọn gần năng lượng. Món đã lưu ưu tiên món của chính tài khoản sau khi lọc kho đã duyệt và dị ứng.
- Mục tiêu của ngày được chia theo những bữa có trong lịch. Nếu một ngày chênh mục tiêu đáng kể, BE báo theo số ngày bị lệch. FE chỉ hiện nhãn món đã lưu hoặc nguyên liệu có sẵn khi BE xác nhận. Thông tin lý do bổ sung hiện ngay sau lượt tạo.
- Veggie có dáng giật mình khi nhấc, nghiêng theo hướng kéo và nảy nhẹ lúc thả. Kéo gần mép thì Veggie đậu vào mép. Bấm mở thao tác nhanh đến Chat, Tạo thực đơn hoặc Nhật ký. Atlas phản ứng dùng cùng nhận diện: hạt đậu mầm gouache, khăn đất nung, bốn khung nhấc lên và tiếp đất trên nền khóa màu.

## Các luồng tiếp theo

| Người dùng hỏi | Nguồn cần đọc | Giao diện trả lời |
| --- | --- | --- |
| “Tối nay có món nào nấu được từ ảnh vừa quét?” | ID lần quét thuộc tài khoản, nguyên liệu đã xác nhận, kho món đã duyệt và hồ sơ dị ứng | Thẻ món có nguyên liệu đang có và nguyên liệu còn thiếu |
| “So với tuần trước, tôi ghi đủ bữa hơn không?” | Xu hướng và số bữa đã ghi theo từng ngày | So sánh theo các ngày có nhật ký, kèm ngày thiếu dữ liệu |
| “Đổi bữa tối sang món ít cay, tránh món tôi dị ứng” | Món hiện tại, bộ lọc hồ sơ, kho công thức và món đã lưu nếu phù hợp | Xem trước món cũ, món mới và chênh lệch theo khẩu phần. Chỉ đổi sau khi người dùng xác nhận |

Dùng ChatService để chọn luồng và gọi dịch vụ nghiệp vụ có sẵn. BE giữ các phép tính, quyền sở hữu và kiểm tra dị ứng. Bộ lọc bắt buộc áp dụng trước khi xếp hạng sở thích. Mô hình nhận dữ liệu tối thiểu cần cho câu hỏi và chỉ trích những ID được BE cấp. Ưu tiên kết quả từ kho công thức đã duyệt. Nguồn bài viết cộng đồng chỉ phù hợp với mục đích khám phá nội dung.

## Ưu tiên nâng chất lượng AI

1. Thêm `clientRequestId` cho gửi chat và tạo thực đơn. BE lưu theo tài khoản, trả lại kết quả đã lưu khi FE gửi lại cùng ID. Cần kiểm thử mất mạng sau khi đã lưu và hai tab gửi cùng lúc. Luồng SSE hiện dùng POST qua fetch, nên việc gửi lại do ứng dụng quản lý. [Đặc tả SSE của WHATWG](https://html.spec.whatwg.org/multipage/server-sent-events.html)
2. Dùng đầu ra có cấu trúc để phân loại câu hỏi mở thành nghiệp vụ đã có, ví dụ tra thực đơn theo ngày hoặc tìm món theo nguyên liệu. Chỉ cung cấp hàm đọc tương ứng từng nhu cầu. BE xác minh tham số, quyền, dị ứng và nguồn trước khi hiển thị. Nếu thiếu dữ liệu, hỏi đúng thông tin còn thiếu. Đổi món qua câu chat cần bước xem trước và xác nhận riêng. [Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling) · [Gemini structured output](https://ai.google.dev/gemini-api/docs/structured-output)
3. Đo chất lượng với bộ câu hỏi tiếng Việt có dấu, không dấu và câu nối tiếp. Kiểm đúng ngày Việt Nam, đúng tài khoản, nguồn còn mở được, món bị gỡ hoặc có nguyên liệu dị ứng, nhật ký trống và mất mạng giữa chừng. Với thực đơn, đo tỷ lệ bữa đủ món, độ lệch mục tiêu theo bữa, số món lặp và số lần người dùng phải đổi món.

## Kiểm tra trước khi phát hành

Build web và BE đã qua, 27 unit test đạt. Smoke trên Chrome dùng API giả lập theo hợp đồng để kiểm tra phản hồi dài, Markdown, timeout, giới hạn lượt, mất kết nối và khôi phục, lịch sử, hai giao diện sáng/tối, kéo Veggie và mở lại thực đơn sau khi rời trang. Kiểm thử dịch vụ BE dùng cơ sở dữ liệu cục bộ để đối chiếu quyền, nguồn, bữa đã ghi, món trùng và mục tiêu theo số bữa.

- Hỏi món hôm nay khi không có thực đơn, hỏi một ngày ngoài khoảng của thực đơn, mở thực đơn của tài khoản khác.
- Tải lại phiên chat và kiểm tra thẻ nguồn còn mở được. Công thức mất quyền công khai cần hiển thị trạng thái không khả dụng.
- Chạy bộ câu hỏi tiếng Việt có và không dấu trên hồ sơ có dị ứng. Đo tỷ lệ đúng nguồn, tỷ lệ hỏi lại và thời gian nhận kết quả. Kiểm việc gửi lại khi mất mạng trước khi thêm thao tác ghi.
- Áp dụng migration cộng thêm cột nguồn khi phát hành BE. Ghép bản BE và web mới trước khi xác nhận tính năng trên Render và Vercel.
