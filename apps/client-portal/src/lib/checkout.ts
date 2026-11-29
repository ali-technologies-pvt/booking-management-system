import type { Checkout } from '@platform/contracts';

/**
 * Sends the client to the payment page. Stripe gives a link; PayFast needs a form POSTed to its
 * page, so a hidden form is built and submitted.
 */
export const goToCheckout = (checkout: Checkout) => {
  if (!checkout.fields) {
    window.location.assign(checkout.url);
    return;
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = checkout.url;
  form.style.display = 'none';
  for (const [name, value] of Object.entries(checkout.fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
};
