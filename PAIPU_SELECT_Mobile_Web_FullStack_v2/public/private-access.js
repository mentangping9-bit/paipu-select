(() => {
 'use strict';
 const brand = document.getElementById('accessBrand');
 const form = document.getElementById('accessForm');
 const password = document.getElementById('accessPassword');
 const submit = document.getElementById('accessEnter');
 const error = document.getElementById('accessError');
 let taps = 0;
 let lastTap = 0;

 brand.addEventListener('click', () => {
  if (!form.hidden) return;
  const now = Date.now();
  taps = now - lastTap <= 1800 ? taps + 1 : 1;
  lastTap = now;
  if (taps < 3) return;
  form.hidden = false;
  brand.setAttribute('aria-expanded', 'true');
  password.focus();
 });

 form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  error.hidden = true;
  try {
   const response = await fetch('/api/access/login', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({password: password.value}),
   });
   const data = await response.json();
   if (!response.ok || data.ok !== true) throw Error(data.error);
   password.value = '';
   location.replace('/');
  } catch (failure) {
   error.textContent = failure.message || '입장 요청을 완료하지 못했습니다. 다시 시도해 주세요.';
   error.hidden = false;
  } finally {
   submit.disabled = false;
  }
 });
})();
