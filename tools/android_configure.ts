import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const base = resolve('android/app/src/main');
const manifest = resolve(base, 'AndroidManifest.xml');
const styles = resolve(base, 'res/values/styles.xml');
if (!existsSync(manifest) || !existsSync(styles)) throw Error('Run npx cap add android first.');
let xml = readFileSync(manifest, 'utf8');
let matched = false;
xml = xml.replace(/<activity\b[^>]*>/g, tag => {
  if (!/android:name="(?:\.MainActivity|[^"]+\.MainActivity)"/.test(tag)) return tag;
  matched = true;
  return /android:screenOrientation=/.test(tag)
    ? tag.replace(/android:screenOrientation="[^"]*"/, 'android:screenOrientation="landscape"')
    : tag.replace(/>$/, ' android:screenOrientation="landscape">');
});
if (!matched) throw Error('MainActivity not found; configure orientation in AndroidManifest.xml.');
let theme = readFileSync(styles, 'utf8');
function setStyle(name: string, values: Record<string,string>) {
  let found = false;
  theme = theme.replace(/<style\b[^>]*\bname="([^"]+)"[^>]*>[\s\S]*?<\/style>/g,(block, styleName: string) => {
    if(styleName!==name)return block;
    found=true;
    for(const [key,value] of Object.entries(values)){
      const escaped=key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const pattern=new RegExp('<item\\s+name="'+escaped+'"[^>]*>[\\s\\S]*?<\\/item>');
      const item='<item name="'+key+'">'+value+'</item>';
      block=pattern.test(block)?block.replace(pattern,item):block.replace('</style>','    '+item+'\n    </style>');
    }
    return block;
  });
  if(!found)throw Error('Missing native style: '+name);
}
setStyle('AppTheme.NoActionBar', {'android:windowBackground':'#0B1725','android:statusBarColor':'#0B1725','android:windowLightStatusBar':'false'});
setStyle('AppTheme.NoActionBarLaunch', {'windowSplashScreenBackground':'#0B1725','windowSplashScreenAnimatedIcon':'@android:color/transparent','android:windowBackground':'#0B1725','android:background':'#0B1725','postSplashScreenTheme':'@style/AppTheme.NoActionBar'});
writeFileSync(manifest,xml);
writeFileSync(styles,theme);
console.log('Android landscape orientation and dark launch theme configured.');
