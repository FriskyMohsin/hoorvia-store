// P2 tests: all 25 service pages match catalogue, order forms, no bid text,
// canonical/OG, FAQ schema, internal links, sitemap, WhatsApp ORDER URL.
import fs from 'fs'; import path from 'path'; import assert from 'assert';
const root = path.resolve(import.meta.dirname, '..');
const cat = JSON.parse(fs.readFileSync(path.join(root,'data/packages.json'),'utf8'));
let pass=0; const ok=(c,m)=>{assert.ok(c,m);pass++;};
const esc=s=>s.replace(/&/g,'&amp;');
for (const s of cat.services) {
  const h = fs.readFileSync(path.join(root,'services',s.id,'index.html'),'utf8');
  ok(h.includes('class="orderform"'), s.id+' orderform');
  ok(!h.includes('bidform') && !/\bbid\b/i.test(h.replace(/<script type="application\/ld\+json">.*?<\/script>/gs,'').replace(/bidform/g,'')), s.id+' no bid text');
  ok(h.includes('id="packages"'), s.id+' packages section');
  for (const p of s.packages) {
    ok(h.includes(`<p class="pkg-price">$${p.price_usd}</p>`), `${s.id} price $${p.price_usd}`);
    ok(h.includes(esc(p.deliverables)), `${s.id} deliverables ${p.name}`);
    ok(h.includes(`Turnaround: ${esc(p.turnaround)}`), `${s.id} turnaround`);
    ok(h.includes(`Revisions: ${esc(p.revisions)}`), `${s.id} revisions`);
    ok(h.includes(`value="${esc(p.name)} — $${p.price_usd}"`), `${s.id} option ${p.name}`);
  }
  ok(h.includes(esc(s.requirements)) && h.includes(esc(s.exclusions)), s.id+' req/excl');
  ok(h.includes(`<link rel="canonical" href="https://hoorvia.store/services/${s.id}/">`), s.id+' canonical');
  ok(h.includes('property="og:title"'), s.id+' og');
  ok(h.includes('"FAQPage"'), s.id+' faq schema');
  ok(h.includes('class="rel"') || h.includes('Related'), s.id+' related links');
}
// category page
const ch = fs.readFileSync(path.join(root,'categories/research-writing/index.html'),'utf8');
ok(ch.includes('class="orderform"') && !ch.includes('bidform'), 'category orderform');
// plagiarism rename, slug preserved
const ph = fs.readFileSync(path.join(root,'services/plagiarism-removal/index.html'),'utf8');
ok(ph.includes('<h1>Originality &amp; Citation Improvement</h1>'), 'plagiarism renamed H1');
ok(!/target under 10 percent/i.test(ph) && ph.includes('never promise detector scores'), 'no detector promise');
// site-wide visible bid text = 0 (html only)
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const htmls = walk(root).filter(f=>f.endsWith('.html'));
for (const f of htmls) {
  const h=fs.readFileSync(f,'utf8');
  ok(!/\bbid\b|bidform|your budget/i.test(h), 'no bid in '+path.relative(root,f));
}
// internal links resolve
let broken=[];
for (const f of htmls) {
  const h=fs.readFileSync(f,'utf8');
  for (const m of h.matchAll(/href="(\/[^"#?]*)/g)) {
    let u=m[1]; if(u.startsWith('//')) continue;
    let fp=path.join(root,u);
    if(u.endsWith('/')) fp=path.join(fp,'index.html');
    if(!fs.existsSync(fp)) broken.push(path.relative(root,f)+' -> '+u);
  }
}
ok(broken.length===0, 'broken internal links: '+broken.join('; '));
// sitemap covers all service+category+core pages
const sm=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');
for (const s of cat.services) ok(sm.includes(`https://hoorvia.store/services/${s.id}/`), 'sitemap '+s.id);
ok((sm.match(/<url>/g)||[]).length>=37,'sitemap count');
// WhatsApp ORDER URL construction (mirror js/main.js logic)
const main=fs.readFileSync(path.join(root,'js/main.js'),'utf8');
ok(main.includes("wa.me/966539198509") && main.includes("'NEW ORDER -- '"), 'main.js order URL');
ok(!main.includes('NEW BID'), 'main.js no bid');
const pkg='Standard — $59', price=(pkg.match(/\$(\d+)/)||[])[1];
const msg='NEW ORDER -- 3D Logo Design\nPackage: '+pkg+'\nPrice: $'+price+'\nName: Test\nContact: +966\nDetails: x';
const url='https://wa.me/966539198509?text='+encodeURIComponent(msg);
ok(decodeURIComponent(url.split('text=')[1])===msg && price==='59','order url roundtrip');
// packages.js mirrors catalogue
const pj=fs.readFileSync(path.join(root,'js/packages.js'),'utf8');
for (const s of cat.services) ok(pj.includes(`"id": "${s.id}"`),'packages.js '+s.id);
console.log(`P2 TESTS PASS (${pass} assertions, ${cat.services.length} services, ${htmls.length} html files)`);
