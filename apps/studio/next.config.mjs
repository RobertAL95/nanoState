const local = process.env.NANOSTATE_LOCAL === '1';
export default {
  reactStrictMode: true,
  env: { NEXT_PUBLIC_STUDIO_LOCAL: local ? '1' : '0' },
  async headers() {
    return [{source:'/:path*',headers:[
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'X-Frame-Options',value:'DENY'},
      {key:'Referrer-Policy',value:'no-referrer'}
    ]}];
  }
};
