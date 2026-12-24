// node tools/shot.mjs <url> <out.png> [w] [h] [waitMs]
import {chromium} from 'playwright-core';
const [url,out,w=1420,h=1350,wait=300]=process.argv.slice(2);
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:+w,height:+h}});await p.goto(url);await p.waitForTimeout(+wait);await p.screenshot({path:out});await b.close();
