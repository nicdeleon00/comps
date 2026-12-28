// Which identical-declaration groups #255 created, and which this PR removes.
const fs=require('fs'),path=require('path');
function rules(css){css=css.replace(/\/\*[\s\S]*?\*\//g,'');const out=[];let i=0,ctx=[];
 while(i<css.length){const br=css.indexOf('{',i);if(br<0)break;const head=css.slice(i,br).trim();
  if(/^@(media|supports|container|layer|scope)/.test(head)){ctx.push(head.replace(/\s+/g,' '));i=br+1;continue;}
  let d=1,j=br+1;while(j<css.length&&d){if(css[j]==='{')d++;else if(css[j]==='}')d--;j++;}
  if(!head.startsWith('@')){const de=css.slice(br+1,j-1).split(';').map(x=>x.trim().replace(/\s+/g,' ')).filter(Boolean)
    .map(x=>{const k=x.indexOf(':');return k<0?x:x.slice(0,k).trim()+':'+x.slice(k+1).trim();});
   if(de.length)out.push({sel:head.replace(/\s+/g,' '),ctx:ctx.join(' && '),key:[...de].sort().join('; ')});}
  i=j;while(ctx.length){const m=css.slice(i).match(/^\s*\}/);if(!m)break;ctx.pop();i+=m[0].length;}}
 return out;}
const sig=(dir)=>{const all=['styles.css','pages.css'].flatMap(f=>rules(fs.readFileSync(path.join(dir,f),'utf8')));
 const by=new Map();for(const r of all){const k=r.ctx+'||'+r.key;(by.get(k)||by.set(k,[]).get(k)).push(r.sel);}
 const m=new Map();for(const[k,v]of by){const s=[...new Set(v)];if(s.length>1)m.set(k,s);}return m;};
const A=sig(process.argv[2]),B=sig(process.argv[3]);
console.log(`${process.argv[2].split('/').pop()}: ${A.size} groups   ->   ${process.argv[3].split('/').pop()}: ${B.size} groups`);
for(const[k,v]of B)if(!A.has(k))console.log(`  + NEW   ${v.join('   |   ')}\n          = ${k.split('||')[1]}`);
for(const[k,v]of A)if(!B.has(k))console.log(`  - GONE  ${v.join('   |   ')}\n          = ${k.split('||')[1]}`);
