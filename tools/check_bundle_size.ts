import { readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';

function tree(path:string):{path:string;bytes:number}[] {
  if(!existsSync(path))return [];
  if(!statSync(path).isDirectory())return [{path,bytes:statSync(path).size}];
  return readdirSync(path).flatMap(name=>tree(join(path,name)));
}
const mb=(n:number)=>(n/1_000_000).toFixed(2);
const dirs=['dist','assets/data','assets/portraits','assets/audio','assets/backgrounds'];
const sizes=dirs.map(path=>({path,files:tree(path),exists:existsSync(path)}));
console.table(sizes.map(({path,files,exists})=>({path,files:files.length,MB:mb(files.reduce((s,f)=>s+f.bytes,0)),status:exists?'present':'missing'})));
const dist=sizes[0]!;
const byType=new Map<string,number>();
for(const f of dist.files){const key=extname(f.path)||'(other)';byType.set(key,(byType.get(key)??0)+f.bytes);}
console.table([...byType].sort((a,b)=>b[1]-a[1]).map(([extension,bytes])=>({extension,MB:mb(bytes)})));
if(!dist.exists){console.error('Build dist first: npm run build');process.exitCode=1;}
else {
  const total=dist.files.reduce((s,f)=>s+f.bytes,0);
  console.log('Packaged web assets (do not double-count source directories): '+mb(total)+' MB; target 300–800 MB.');
  if(total>800_000_000){console.error('FAIL: exceeds 800 MB');process.exitCode=1;}
  else if(total>750_000_000)console.warn('WARN: exceeds 750 MB');
  else if(total<300_000_000)console.warn('Below preview target; catalog/audio may still be pending.');
}
