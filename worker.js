import {onRequestGet, onRequestPost} from './functions/api/enquiry.js';

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === '/api/enquiry' || path === '/api/enquiry/') {
      if (request.method === 'GET') return onRequestGet({request, env});
      if (request.method === 'POST') return onRequestPost({request, env});
      return new Response('Method not allowed', {status: 405});
    }
    return env.ASSETS.fetch(request);
  }
};
