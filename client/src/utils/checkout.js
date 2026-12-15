// Opens the provider's payment window. Its "success" is not believed: the server records money
// only when the provider's signed webhook arrives.
import { api } from '../services/api.js';

const SRC = 'https://checkout.razorpay.com/v1/checkout.js';

const loadScript = () =>
  new Promise((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const tag = document.createElement('script');
    tag.src = SRC;
    tag.onload = resolve;
    tag.onerror = () => reject(new Error('The payment window could not be loaded'));
    document.head.append(tag);
  });

export async function payOnline(studentId, amount) {
  const order = await api.post(`/fees/students/${studentId}/orders`, { amount });
  await loadScript();
  return new Promise((resolve, reject) => {
    new window.Razorpay({
      key: order.key,
      order_id: order.orderId,
      amount: order.amountPaise,
      currency: order.currency,
      handler: resolve,
      modal: { ondismiss: () => reject(new Error('Payment window closed')) },
    }).open();
  });
}
