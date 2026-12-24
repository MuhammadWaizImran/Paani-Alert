import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  turbopack: { root: process.cwd() },
  experimental: { cpus: 1 },
  distDir: process.env.PAANI_BUILD_DIR || ".next",
  async headers(){
    return [{source: '/:path*',headers:[
      {key:'X-Frame-Options',value:'DENY'},
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
      {key:'Permissions-Policy',value:'camera=(), microphone=(self), geolocation=()'}
    ]},{source:'/orbit/:path*',headers:[{key:'X-Frame-Options',value:'SAMEORIGIN'}]},
    {source:'/Paani-Alert.apk',headers:[
      {key:'Content-Type',value:'application/vnd.android.package-archive'},
      {key:'Content-Disposition',value:'attachment; filename="Paani-Alert.apk"'},
      {key:'Cache-Control',value:'no-store'}
    ]}]
  },
};
export default config;
