(() => {
  const el = id => document.getElementById(id);
  const config = window.ZOMEAL_CONFIG;
  const storageKey = 'zomeal_reset_verifier';
  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.slice(1));
  const form = el('resetForm'), submit = el('resetSubmit'), back = el('resetBack');
  let access = null;
  function message(text, error = false) {
    el('resetMessage').textContent = text;
    el('resetMessage').style.color = error ? '#a32720' : '#006444';
  }
  function showReset() {
    el('loginForm').classList.add('hidden');
    el('resetSuccess').classList.add('hidden');
    form.classList.remove('hidden');
    el('resetEmail').value = el('email').value.trim();
    el('resetEmail').focus();
  }
  function busy(state) {
    submit.disabled = back.disabled = state;
    el('resetEmail').disabled = state || Boolean(access);
  }
  async function auth(path, body, bearer) {
    const headers = {apikey:config.supabaseAnonKey,'Content-Type':'application/json'};
    if (bearer) headers.Authorization = 'Bearer ' + bearer;
    const res = await fetch(config.supabaseUrl + '/auth/v1/' + path, {
      method: bearer ? 'PUT' : 'POST', headers, body:JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(), {status:res.status,code:data.code || data.error_code});
    return data;
  }
  async function sendLink() {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const verifier = Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    const redirect = location.origin + '/?reset-password=1';
    const store = localStorage;
    await auth('recover?redirect_to=' + encodeURIComponent(redirect), {
        email:el('resetEmail').value.trim(),code_challenge:challenge,code_challenge_method:'s256'
    });
    store.setItem(storageKey,JSON.stringify({verifier, at:Date.now()}));
    message('If this email is registered, check your inbox and spam folder. Open the latest link in this browser.');
    submit.textContent = 'Resend link';
  }
  async function redeem() {
    window.adminRecoveryActive = true;
    history.replaceState(null,'',location.pathname);
    sessionStorage.removeItem('zomeal_admin_session');
    showReset();
    busy(true);
    message('Checking your link…');
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (!query.get('code') || !saved?.verifier || Date.now()-saved.at > 3600000) throw Error();
      const session = await auth('token?grant_type=pkce',{auth_code:query.get('code'),code_verifier:saved.verifier});
      if (!session.access_token) throw Error();
      localStorage.removeItem(storageKey);
      access = session.access_token;
      el('resetHeading').textContent = 'Choose a new password';
      el('resetHelp').textContent = 'Use at least 12 characters and a password you haven’t used before.';
      el('resetAddress').classList.add('hidden');
      el('newCredentials').classList.remove('hidden');
      el('resetNew').disabled = el('resetConfirm').disabled = false;
      submit.textContent = 'Update password';
      message('');
      el('resetNew').focus();
    } catch {
      message('This link is no longer valid or was opened in a different browser. Request a fresh link here.',true);
    } finally { busy(false); }
  }
  el('forgotPassword').onclick = showReset;
  back.onclick = () => location.replace(location.pathname);
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const password = el('resetNew').value;
    if (access && password !== el('resetConfirm').value) return message('Passwords do not match.',true);
    busy(true);
    message(access ? 'Updating password…' : 'Sending link…');
    try {
      if (!access) return await sendLink();
      const user = await auth('user',{password},access);
      if (!user.id) throw Error();
      access = null;
      form.reset();
      form.classList.add('hidden');
      el('loginForm').classList.remove('hidden');
      el('resetSuccess').classList.remove('hidden');
      el('password').value = '';
      el('email').value = user.email || '';
      el('password').focus();
      el('resetAddress').classList.remove('hidden');
      el('newCredentials').classList.add('hidden');
      el('resetNew').disabled = el('resetConfirm').disabled = true;
      el('resetHeading').textContent = 'Reset password';
      el('resetHelp').textContent = 'Open the latest reset link in this browser.';
      submit.textContent = 'Send reset link';
      message('');
    } catch(e) {
      if (e.status === 429) message('Too many attempts. Wait a few minutes and try again.',true);
      else if (access && [400,422].includes(e.status)) message('Choose a different, stronger password and try again.',true);
      else if (access) message('Could not confirm the change. Go back to sign in or request another link.',true);
      else message('Could not send the link. Check your connection and try again later.',true);
    } finally { busy(false); }
  };
  if (query.has('reset-password') || hash.get('type') === 'recovery' ||
      (query.has('code') && !query.has('staff-invite'))) redeem();
})();
