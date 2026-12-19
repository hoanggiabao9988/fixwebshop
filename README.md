# Shop link bán hàng

Shop bán hàng thân thiện với điện thoại, lấy cảm hứng từ các trang thương mại xã hội. Người mua mở link sản phẩm, chọn phân loại/số lượng, nhập thông tin giao hàng và đặt COD. Admin tạo sản phẩm, đặt giá bán và phần trăm giảm, sửa hoặc ẩn sản phẩm, xem đơn và cập nhật trạng thái.

## Giá khuyến mãi

Admin nhập **giá bán** và **% giảm**. Giá gốc tự tính theo công thức `giá bán × (1 + % giảm / 100)`, làm tròn đến đồng gần nhất. Ví dụ giá bán 200.000đ và giảm 35% thì trang sản phẩm hiện giá bán 200.000đ cùng giá niêm yết 270.000đ bị gạch ngang.

## Chức năng

- Link riêng cho mỗi sản phẩm, thư viện ảnh, biến thể và tồn kho.
- Tìm sản phẩm, trang giỏ hàng riêng có tăng/giảm số lượng, xóa, lưu mua sau và sản phẩm gợi ý; giỏ được giữ tạm trong tab rồi xóa khi đóng tab.
- Giao diện ưu tiên mobile với tổng tiền và nút thanh toán cố định phía dưới; desktop hiển thị tóm tắt đơn ở cột bên cạnh.
- Thông báo nổi ngay trong giao diện cho giỏ trống, thêm giỏ, chọn phân loại và lỗi đặt đơn; thanh thông báo nằm trên thanh mua cố định của điện thoại và hiển thị phù hợp trên desktop.
- Thu thập tên, điện thoại, tỉnh/thành, quận/huyện và xã/phường bằng danh sách chọn nối tiếp từ dữ liệu địa giới trước 1/7/2025; server xác minh mã cha/con trước khi nhận đơn.
- Bộ dữ liệu địa chỉ dùng nhánh `legacy` của `vn-local-divisions` (MIT), lấy trạng thái GSO ngay trước đợt sắp xếp 2025.
- Phí vận chuyển mặc định 30.000₫, có thể chỉnh trong admin. Mỗi phiên web nhận voucher freeship 80% hoặc 100% ngẫu nhiên; voucher tự mất khi phiên đóng và server xác minh mức giảm khi tạo đơn.
- Dùng ảnh logo TikTok Shop do chủ shop cung cấp.
- Mã đơn được hiện sau khi đặt; tra cứu lại danh sách đơn bằng số điện thoại, có giới hạn lượt và không trả về địa chỉ giao hàng.
- Admin có mật khẩu băm bcrypt, cookie phiên HTTP-only, CSRF, giới hạn yêu cầu, CSP, kiểm tra nguồn đăng nhập, kiểm tra giá/tồn kho/voucher freeship ở server và ghi dữ liệu bằng câu lệnh tham số hóa.
- Lưu dữ liệu sản phẩm, đơn, tài khoản và session trong MySQL.

## Chạy thử local (không cần MySQL)

Cài Node.js 20+, mở terminal tại thư mục dự án rồi chạy:

```bash
npm install
npm run dev
```

Mở `http://127.0.0.1:3000`. Bản preview có sẵn 3 sản phẩm mẫu, cho phép đặt thử, xem đơn ở admin và lưu thay đổi trong `data/shop-demo-data.json` trên máy này. Tài khoản admin preview là `admin`, mật khẩu `local-demo-2026`. Server preview chỉ lắng nghe trên máy local. Dữ liệu preview được tách khỏi MySQL; không đưa đơn demo vào dữ liệu production.

## Chạy với MySQL

Cần Node.js 20+ và MySQL 8+. Tạo database và user riêng, không dùng tài khoản MySQL root cho ứng dụng. Sao chép `.env.example` thành `.env`, điền thông tin MySQL và tạo hai secret ngẫu nhiên khác nhau, mỗi secret dài ít nhất 32 ký tự. Sau đó chạy:

```bash
npm install
npm run db:init
npm run admin:create
npm start
```

## Triển khai lên Vercel

Vercel chạy Express trong Node Function. Dự án đã có `api/index.js` và rewrite để phục vụ cả API, trang sản phẩm và trang admin từ Express. Trước khi nhận đơn thật:

1. Đưa thư mục dự án này lên GitHub và import repository vào Vercel.
2. Tạo MySQL ở một dịch vụ cho phép kết nối TCP từ Vercel Functions; MySQL của InfinityFree không truy cập từ ngoài hosting được.
3. Chạy `npm run db:init` từ máy có thể kết nối database đó và tạo admin bằng `npm run admin:create`.
4. Khai báo trong Vercel Project Settings → Environment Variables: `NODE_ENV=production`, `TRUST_PROXY=1`, `COOKIE_SECURE=true`, `SESSION_SECRET`, `CSRF_SECRET`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `PUBLIC_BASE_URL`.
5. Tạo hai secret ngẫu nhiên mạnh khác nhau; không đưa `.env`, mật khẩu admin hay dump database lên GitHub. Chỉ bật HTTPS và dùng database credentials có quyền tối thiểu.

Để tăng bảo vệ admin, đặt Cloudflare Access trước cả hai đường dẫn `/admin*` và `/api/admin*`, giới hạn email được phép vào và yêu cầu MFA. Giữ đăng nhập trong ứng dụng làm lớp xác thực thứ hai; không dùng mật khẩu preview trên môi trường công khai.

Miền `.vercel.app` được cấp khi deploy; có thể gắn custom domain sau. InfinityFree miễn phí chỉ chạy PHP phía server nên cần một bản backend PHP riêng mới tương thích trực tiếp. Không dùng localStorage làm kho đơn hàng.

## Ghi chú vận hành

- Phương thức thanh toán hiện có là COD. Không nhập hoặc lưu thông tin thẻ ngân hàng.
- Thông tin người mua là dữ liệu cá nhân. Trước khi mở công khai, thêm thông tin liên hệ, điều khoản và thông báo quyền riêng tư phù hợp; hạn chế người có quyền admin và sao lưu database.
- Tra cứu bằng số điện thoại tiện hơn nhưng yếu hơn xác minh OTP; để mở công khai, nên thêm OTP SMS hoặc email trước khi trả danh sách đơn.
- Giao diện dùng các mẫu thương mại phổ biến, không dùng logo hoặc tài sản độc quyền của TikTok.
