// Labels (translated with t()) and colours of the statuses the API names.

export type StatusLabel = { label: string; tone: string };

/** OrderStatus enum names. */
export const ORDER_STATUS: Record<string, StatusLabel> = {
  New: { label: "Mới", tone: "bg-sky-50 text-sky-700" },
  OnHold: { label: "Tạm giữ", tone: "bg-amber-50 text-amber-700" },
  PendingPayment: { label: "Chờ thanh toán", tone: "bg-amber-50 text-amber-700" },
  PaymentReceived: { label: "Đã thanh toán", tone: "bg-emerald-50 text-emerald-700" },
  PaymentFailed: { label: "Thanh toán lỗi", tone: "bg-red-50 text-red-700" },
  Invoiced: { label: "Đã xuất hoá đơn", tone: "bg-sky-50 text-sky-700" },
  Shipping: { label: "Đang giao", tone: "bg-sky-50 text-sky-700" },
  Shipped: { label: "Đã gửi hàng", tone: "bg-sky-50 text-sky-700" },
  Complete: { label: "Hoàn thành", tone: "bg-emerald-50 text-emerald-700" },
  Canceled: { label: "Đã huỷ", tone: "bg-stone-100 text-stone-600" },
  Refunded: { label: "Đã hoàn tiền", tone: "bg-stone-100 text-stone-600" },
  Closed: { label: "Đã đóng", tone: "bg-stone-100 text-stone-600" },
};

/** ReturnRequestStatus names. */
export const RETURN_STATUS: Record<string, StatusLabel> = {
  Pending: { label: "Chờ xử lý", tone: "bg-amber-50 text-amber-700" },
  Received: { label: "Đã nhận hàng trả", tone: "bg-sky-50 text-sky-700" },
  ReturnAuthorized: { label: "Đã chấp nhận trả hàng", tone: "bg-sky-50 text-sky-700" },
  ItemsRepaired: { label: "Đã sửa chữa", tone: "bg-emerald-50 text-emerald-700" },
  ItemsRefunded: { label: "Đã hoàn tiền", tone: "bg-emerald-50 text-emerald-700" },
  RequestRejected: { label: "Bị từ chối", tone: "bg-red-50 text-red-700" },
  Cancelled: { label: "Đã huỷ", tone: "bg-stone-100 text-stone-600" },
};

/** ShipmentStatus numbers. */
export const SHIPMENT_STATUS: Record<string, StatusLabel> = {
  10: { label: "Chờ lấy hàng", tone: "bg-amber-50 text-amber-700" },
  20: { label: "Đang lấy hàng", tone: "bg-sky-50 text-sky-700" },
  30: { label: "Đang vận chuyển", tone: "bg-sky-50 text-sky-700" },
  40: { label: "Đang giao", tone: "bg-sky-50 text-sky-700" },
  50: { label: "Đã giao", tone: "bg-emerald-50 text-emerald-700" },
  60: { label: "Giao không thành công", tone: "bg-red-50 text-red-700" },
  70: { label: "Đang hoàn về shop", tone: "bg-amber-50 text-amber-700" },
  80: { label: "Đã hoàn về shop", tone: "bg-stone-100 text-stone-600" },
  90: { label: "Đã huỷ", tone: "bg-stone-100 text-stone-600" },
  95: { label: "Sự cố giao hàng", tone: "bg-red-50 text-red-700" },
};
