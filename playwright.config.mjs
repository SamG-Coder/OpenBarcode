import {defineConfig} from "@playwright/test";
const local="http://127.0.0.1:4141/OpenBarcode/";
export default defineConfig({
  testDir:"tests",testMatch:"*.spec.mjs",timeout:90000,workers:1,reporter:"list",
  use:{
    baseURL: process.env.OPENBARCODE_URL||local,
    channel:process.platform==="win32"?"msedge":undefined,
    launchOptions:{args:["--enable-unsafe-swiftshader"]},
    screenshot:"only-on-failure"
  },
  webServer:process.env.OPENBARCODE_URL?undefined:{command:"node scripts/serve.mjs",url:local,reuseExistingServer:true}
});
