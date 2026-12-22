import test from 'node:test';
import assert from 'node:assert/strict';
import {onRequestGet,onRequestPost} from '../functions/api/enquiry.js';

const origin = 'https://oggbuild.co.uk';
const env = {
  RESEND_API_KEY:'mock-api', ENQUIRY_FROM:'OGG Build <test@oggbuild.co.uk>', ENQUIRY_TO:'test@example.com',
  TURNSTILE_SITE_KEY:'public-key', TURNSTILE_SECRET_KEY:'private-key', ENQUIRY_HOSTS:'oggbuild.co.uk,www.oggbuild.co.uk'
};
function makeForm(overrides={}) {
  const form = new FormData();
  for (const [key,value] of Object.entries({name:'Test Customer',email:'test@example.org',phone:'01234 567890',project:'Test request',website:'','cf-turnstile-response':'mock-token',...overrides})) {
    form.set(key,value);
  }
  return form;
}
function request(form, headers = {}) {
  return new Request(origin+'/api/enquiry',{method:'POST',body:form,headers:{origin,...headers}});
}
function mockFetch(t,{turnstile = {success:true,action:'quotation',hostname:'oggbuild.co.uk'},resendOK=true}={}) {
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options) => {
    calls.push({url,options});
    if(url.includes('siteverify')) return Response.json(turnstile);
    if(url === 'https://api.resend.com/emails') return Response.json(resendOK?{id:'mock-id'}:{message:'Error'},{status:resendOK?200:400});
    throw Error('Unexpected HTTP request');
  });
  return calls;
}
test('configuration reports only public key', async () => {
  const res = await onRequestGet({env});
  assert.deepEqual(await res.json(),{enabled:true,sitekey:'public-key'});
  assert.deepEqual(await onRequestGet({env:{}}).json(),{enabled:false,sitekey:null});
});
test('unconfigured enquiry disabled', async () => {
  const res=await onRequestPost({request:request(makeForm()),env:{}});
  assert.equal(res.status,503);
});
test('rejects other origins',async () => {
  const res=await onRequestPost({request:request(makeForm(),{origin:'https://evil.example'}),env});
  assert.equal(res.status,403);
});
test('valid text enquiry with correct reply-to',async t => {
  const calls=mockFetch(t);
  const res=await onRequestPost({request:request(makeForm()),env});
  assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{ok:true});
  const email=JSON.parse(calls[1].options.body);
  assert.equal(email.reply_to,'test@example.org');
  assert.deepEqual(email.to,['test@example.com']);
  assert.match(email.text,/Test request/);
  assert.equal(email.attachments.length,0);
});
test('valid PDF attachment',async t => {
  const calls=mockFetch(t);
  const form=makeForm();
  form.append('photos',new File(['%PDF-1.4\nfixture'],'plan.pdf',{type:'application/pdf'}));
  const res=await onRequestPost({request:request(form),env});
  assert.equal(res.status,200);
  const payload=JSON.parse(calls[1].options.body);
  assert.equal(payload.attachments[0].filename,'project-1.pdf');
  assert.match(Buffer.from(payload.attachments[0].content,'base64').toString(),/^%PDF-/);
});
test('missing contact fields rejected',async t=>{
  const calls=mockFetch(t);
  const res=await onRequestPost({request:request(makeForm({email:'not-an-email'})),env});
  assert.equal(res.status,400); assert.equal(calls.length,0);
});
test('spam honeypot rejected',async t=>{
  const calls=mockFetch(t);
  const res=await onRequestPost({request:request(makeForm({website:'spam'})),env});
  assert.equal(res.status,400); assert.equal(calls.length,0);
});
test('Turnstile failure never sends email',async t=>{
  const calls=mockFetch(t,{turnstile:{success:false}});
  const res=await onRequestPost({request:request(makeForm()),env});
  assert.equal(res.status,403); assert.equal(calls.length,1);
});
test('wrong Turnstile hostname rejected',async t=>{
  const calls=mockFetch(t,{turnstile:{success:true,action:'quotation',hostname:'evil.example'}});
  const res=await onRequestPost({request:request(makeForm()),env});
  assert.equal(res.status,403); assert.equal(calls.length,1);
});
test('disguised executable rejected',async t=>{
  const calls=mockFetch(t);
  const form=makeForm();
  form.append('photos',new File(['MZfake'],'plan.pdf',{type:'application/pdf'}));
  const res=await onRequestPost({request:request(form),env});
  assert.equal(res.status,400); assert.equal(calls.length,1);
});
test('oversized individual file rejected',async t=>{
  const calls=mockFetch(t);
  const form=makeForm();
  form.append('photos',new File([new Uint8Array(2*1024*1024+1)],'plan.pdf',{type:'application/pdf'}));
  const res=await onRequestPost({request:request(form),env});
  assert.equal(res.status,400); assert.equal(calls.length,1);
});
test('mail failure is not shown as success',async t=>{
  mockFetch(t,{resendOK:false});
  const res=await onRequestPost({request:request(makeForm()),env});
  assert.equal(res.status,502);
  assert.equal((await res.json()).ok,false);
});
