# VeggieAI Mobile

Ứng dụng React Native / Expo SDK 58, ưu tiên Android. Khách có thể tìm công thức, bốc món cùng Veggie và đọc cộng đồng. Tài khoản người dùng có thể lên thực đơn, chỉnh khẩu phần, ghi nhật ký và hỏi Veggie về ngày hoặc bữa đã chọn.

## Chạy trên Android

```sh
npm ci
npm run start
```

Quét mã QR bằng Expo Go tương thích SDK 58. Thiết bị và máy chạy Metro cần nhìn thấy nhau qua mạng. Nếu dùng emulator Android đã cài, chạy `npm run android`.

API mặc định là `https://veggieai-api.onrender.com/api`. Có thể đặt `EXPO_PUBLIC_API_URL` trong `.env.local` để dùng môi trường khác. Biến này được đưa vào bundle nên chỉ chứa URL công khai.

## Kiểm tra

```sh
npx expo-doctor
node --test tests/*.test.mjs
npx expo export --platform android
```

Expo export kiểm tra bundle JavaScript và assets. Cần thiết bị hoặc emulator để kiểm quyền camera, bàn phím, nút Back và cài đặt ứng dụng. Bài cộng đồng gửi media bằng liên kết HTTPS vì API bài viết nhận JSON. Video mở bằng trình phát hoặc trình duyệt hệ thống.

Ảnh đầu trang khách là minh họa. Ảnh trong mục bốc món, kho công thức và bài viết lấy từ API. Linh vật dùng chung sprite Veggie với web.

## Giao diện Android

- Giữ React Navigation Native Stack, thanh tab và nút Back của hệ thống. Sheet chọn thực đơn dùng Modal của React Native và có nút đóng riêng. Kiểm cả điều hướng cử chỉ và ba nút vì Android từ API 35 đặt nội dung edge-to-edge. [React Navigation](https://reactnavigation.org/docs/native-stack-navigator/) · [Android Developers](https://developer.android.com/codelabs/edge-to-edge)
- Chat dùng Keyboard Controller và ẩn thanh tab khi nhập. Khi kiểm Android, thử nhập nhiều dòng, gửi, đóng bàn phím bằng Back và mở lại sheet. [Expo Keyboard handling](https://docs.expo.dev/guides/keyboard-handling/)
- Kho món và lịch sử chat dùng FlatList. Cảnh lật nắp dùng transform và opacity qua native driver, rồi hiển thị công thức lấy từ API. Khi bật giảm chuyển động, Veggie hiện kết quả ngay. [React Native Performance](https://reactnative.dev/docs/performance)
