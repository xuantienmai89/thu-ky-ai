Bộ nghe tiếng Việt chạy ngay trên máy, không gửi tiếng nói đi đâu.
- Mô hình: zzasdf/viet_iter3_pseudo_label (Zipformer 68M), bản int8 do k2-fsa đóng gói: sherpa-onnx-zipformer-vi-int8-2025-04-20.
- Bộ chạy: sherpa-onnx 2.0.4 (WebAssembly), giấy phép Apache-2.0, https://github.com/k2-fsa/sherpa-onnx
- Đã sửa 2 chỗ trong sherpa-onnx-wasm-nodejs.js: chỉ dùng hệ thống file của Node khi chạy trong Node, để chạy được trong trình duyệt.
