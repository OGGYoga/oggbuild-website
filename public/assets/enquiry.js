(() => {
  const form = document.querySelector('#quote-form');
  const status = document.querySelector('#form-status');
  const button = form.querySelector('button[type="submit"]');
  const files = form.elements.photos;
  const fallback = 'Online enquiries are temporarily unavailable. Please call or email us using the details below.';
  let widgetId = null;
  let token = '';
  let busy = false;
  const setStatus = (message, state = '') => { status.textContent = message; status.dataset.state = state; };
  const updateButton = () => { button.disabled = busy || !token; };
  document.querySelector('#explore-services')?.addEventListener('click', () => {
    document.querySelector('#services-list').open = true;
  });
  function resetVerification() {
    token = '';
    updateButton();
    if (widgetId !== null && window.turnstile) window.turnstile.reset(widgetId);
  }
  function validateFiles() {
    const selected = Array.from(files.files);
    const permitted = /\.(jpe?g|png|webp|pdf)$/i;
    const valid = selected.length <= 3 && selected.every(file => file.size > 0 && file.size <= 2 * 1024 * 1024 && permitted.test(file.name));
    files.setCustomValidity(valid ? '' : 'Choose up to 3 JPG, PNG, WebP or PDF files, no larger than 2 MB each.');
    return valid;
  }
  files.addEventListener('change', () => { validateFiles(); files.reportValidity(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !token || !validateFiles() || !form.reportValidity()) return;
    busy = true;
    updateButton();
    setStatus('Sending your enquiry…');
    const data = new FormData(form);
    data.set('cf-turnstile-response', token);
    try {
      const response = await fetch('/api/enquiry', {method:'POST', body:data, credentials:'same-origin'});
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.message || 'Unable to send your enquiry. Please try again.');
      form.reset();
      setStatus('Thank you. Your enquiry has been sent. We’ll be in touch.', 'success');
    } catch (error) {
      setStatus(error.message === 'Failed to fetch' ? 'Unable to connect. Please try again or contact us directly.' : error.message, 'error');
    } finally {
      busy = false;
      resetVerification();
    }
  });
  async function initialise() {
    try {
      const response = await fetch('/api/enquiry', {cache:'no-store'});
      const data = await response.json();
      if (!response.ok || !data.enabled || !data.sitekey) throw new Error('Not configured');
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = false;
      script.onload = () => {
        if (!window.turnstile) { setStatus(fallback, 'error'); return; }
        window.turnstile.ready(() => {
          widgetId = window.turnstile.render('#verification', {
            sitekey: data.sitekey, action:'quotation', theme:'light',
            callback: value => { token = value; updateButton(); if (!status.dataset.state) setStatus(''); },
            'expired-callback': () => { token = ''; updateButton(); },
            'error-callback': () => { token = ''; updateButton(); setStatus('Verification could not load. Please refresh the page or contact us directly.', 'error'); }
          });
          setStatus('Complete the security check to send your enquiry.');
        });
      };
      script.onerror = () => setStatus(fallback, 'error');
      document.head.append(script);
    } catch {
      setStatus(fallback);
    }
  }
  initialise();
})();
