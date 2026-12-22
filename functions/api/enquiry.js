// Cloudflare Pages Function. Secrets belong in Cloudflare, never in Git.
const MAX_FILE = 2 * 1024 * 1024;
const MAX_BODY = 7 * 1024 * 1024;
const REQUIRED = ['RESEND_API_KEY','ENQUIRY_FROM','ENQUIRY_TO','TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY','ENQUIRY_HOSTS'];
const configured = env => REQUIRED.every(key => typeof env[key] === 'string' && env[key].trim());
const reply = (data, status = 200) => Response.json(data, {status, headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail = (message, status = 400) => reply({ok:false,message}, status);

export function onRequestGet({env}) {
  return reply({enabled:Boolean(configured(env)),sitekey:configured(env) ? env.TURNSTILE_SITE_KEY : null});
}

const allowedHosts = env => env.ENQUIRY_HOSTS.split(',').map(host => host.trim().toLowerCase()).filter(Boolean);
const field = (form, name, max) => {
  const value = form.get(name);
  return typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : null;
};
const starts = (bytes, sequence, offset = 0) => sequence.every((value, i) => bytes[i + offset] === value);
function fileExtension(bytes) {
  if (starts(bytes, [0xff,0xd8,0xff])) return 'jpg';
  if (starts(bytes, [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) return 'png';
  if (starts(bytes, [82,73,70,70]) && starts(bytes, [87,69,66,80],8)) return 'webp';
  if (starts(bytes, [37,80,68,70,45])) return 'pdf';
  return null;
}
function toBase64(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  const parts = [];
  for (let i=0; i<bytes.length; i+=16384) parts.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
  return btoa(parts.join(''));
}
async function readBounded(request) {
  if (!request.body) throw new Error('Empty request');
  const length = Number(request.headers.get('content-length'));
  if (length > MAX_BODY) throw new Error('Too large');
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY) { await reader.cancel(); throw new Error('Too large'); }
    chunks.push(value);
  }
  return new Response(new Blob(chunks), {headers:{'content-type':request.headers.get('content-type')}}).formData();
}

export async function onRequestPost({request, env}) {
  if (!configured(env)) return fail('Online enquiries are not available yet. Please contact us by phone or email.',503);
  const url = new URL(request.url);
  if (!allowedHosts(env).includes(url.hostname.toLowerCase()) || request.headers.get('origin') !== url.origin) {
    return fail('Unsupported request origin.',403);
  }
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data;')) return fail('Invalid form submission.',415);
  let form;
  try { form = await readBounded(request); }
  catch { return fail('The form could not be read. Please ensure each attachment is 2 MB or smaller.',400); }
  if (form.get('website')) return fail('Unable to process this enquiry.',400);
  const name = field(form,'name',100), email = field(form,'email',254), phone = field(form,'phone',40), project = field(form,'project',3000);
  if (!name || !email || !phone || !project || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[+0-9() .-]{5,40}$/.test(phone)) {
    return fail('Please enter your name, valid email, telephone number and a brief project description.');
  }
  const token = field(form,'cf-turnstile-response',2048);
  if (!token) return fail('Please complete the security check and try again.',403);
  try {
    const validation = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:token})
    });
    const result = await validation.json();
    if (!validation.ok || !result.success || result.action !== 'quotation' || result.hostname !== url.hostname) {
      return fail('Security verification expired or failed. Please try again.',403);
    }
  } catch { return fail('Security verification is unavailable. Please try again later.',503); }

  const files = form.getAll('photos').filter(file => typeof file !== 'string' && file.size > 0);
  if (files.length > 3 || files.some(file => file.size > MAX_FILE)) return fail('Attach no more than 3 files, each 2 MB or smaller.');
  const attachments = [];
  for (const [index, file] of files.entries()) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const ext = fileExtension(bytes);
    const suffix = file.name.split('.').pop()?.toLowerCase().replace(/^jpeg$/,'jpg');
    if (!ext || suffix !== ext) return fail('Only JPG, PNG, WebP and PDF attachments are supported.');
    attachments.push({filename:'project-'+(index+1)+'.'+ext,content:toBase64(bytes)});
  }
  const text = ['New quotation enquiry — OGG Decorating & Building','','Name: '+name,'Email: '+email,'Telephone: '+phone,'','Project details:',project,'','Attachments: '+attachments.length,'Treat attachments as untrusted files and scan before opening.'].join('\n');
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({from:env.ENQUIRY_FROM,to:[env.ENQUIRY_TO],reply_to:email,subject:'New OGG Build quotation enquiry',text,attachments})
    });
    if (!response.ok) return fail('We could not send your enquiry right now. Please try again or contact us directly.',502);
    const result = await response.json();
    if (!result.id) return fail('We could not confirm delivery. Please contact us directly.',502);
    return reply({ok:true});
  } catch { return fail('Unable to connect to the enquiry service. Please contact us directly.',502); }
}
