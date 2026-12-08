const fs=require('fs'),path=require('path'),vm=require('vm'),{JSDOM}=require('jsdom');
const root=path.resolve(__dirname,".."); const wait=ms=>new Promise(r=>setTimeout(r,ms));
// ---- background worker with stubbed chrome ----
const store={countries:['nl','uk','ca','dk','ae','de'],autoDetect:true,showPossible:true,showInfo:true,dimOthers:false};
const changeListeners=[]; let listener;
const chrome={runtime:{getURL:p=>p,onMessage:{addListener:f=>listener=f},onInstalled:{addListener(){}},
   sendMessage:m=>new Promise(res=>listener(m,{},res))},
 storage:{sync:{get:async d=>({...d,...store}),set:async o=>{Object.assign(store,o);changeListeners.forEach(f=>f(o,'sync'))}},local:{get:async()=>({}),set:async()=>{}},
   onChanged:{addListener:f=>changeListeners.push(f)}},
 alarms:{create(){},onAlarm:{addListener(){}}}};
const bg={chrome,console:{...console,warn(){}},fetch:async p=>({json:async()=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'))})};
bg.globalThis=bg; bg.importScripts=(...f)=>f.forEach(x=>vm.runInContext(fs.readFileSync(path.join(root,'src',x),'utf8'),bg));
vm.createContext(bg); vm.runInContext(fs.readFileSync(path.join(root,'src/background.js'),'utf8'),bg);
// ---- mock LinkedIn page ----
const card=(id,co,loc)=>`<li data-occludable-job-id="${id}"><div class="job-card-container"><div class="artdeco-entity-lockup">
 <div class="artdeco-entity-lockup__title">Engineer</div><div class="artdeco-entity-lockup__subtitle"><span>${co}</span></div>
 <div class="artdeco-entity-lockup__caption"><ul><li class="job-card-container__metadata-item">${loc}</li></ul></div></div></div></li>`;
const html=`<!DOCTYPE html><body><ul class="jobs-list">${[card(1,'ASN Bank','The Randstad, Netherlands'),card(2,'Monzo','London, England, United Kingdom (Hybrid)'),
 card(3,'Amazon','Seattle, WA'),card(4,'Xyzzy Widgets','Amsterdam, NL'),card(5,'Booking.com','European Union (Remote)'),
 card(6,'Emirates Group','Dubai, United Arab Emirates'),card(7,'Novo Nordisk','Bagsværd, Capital Region of Denmark, Denmark'),
 card(8,'Systems Ltd','Karachi, Sindh, Pakistan'),card(9,'Siemens','Berlin, Germany')].join('')}</ul>
 <div class="job-details-jobs-unified-top-card"><div class="job-details-jobs-unified-top-card__company-name"><a href="#">ASN Bank</a></div>
 <div class="job-details-jobs-unified-top-card__primary-description-container"><span>The Randstad, Netherlands · Reposted 1 week ago · Over 100 people clicked apply</span></div></div>
 <div class="feed"><div class="artdeco-entity-lockup__subtitle">ASN Bank</div></div></body>`;
const dom=new JSDOM(html,{url:'https://www.linkedin.com/jobs/search/?keywords=java',runScripts:'outside-only',pretendToBeVisual:true});
dom.window.chrome=chrome; dom.window.eval(fs.readFileSync(path.join(root,'src/content.js'),'utf8'));
const doc=dom.window.document;
const badges=sel=>[...doc.querySelectorAll(sel)].map(e=>e.closest('[data-occludable-job-id]')?.dataset.occludableJobId+': '+[...e.parentElement.querySelectorAll('.gvc-badge')].map(b=>b.textContent+' ('+b.className.split(' ')[1]+')').join(', '));
let fails=0; const check=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c)fails++;};
(async()=>{
 await wait(900);
 const text=id=>{const li=doc.querySelector(`[data-occludable-job-id="${id}"]`);return [...li.querySelectorAll('.gvc-badge')].map(b=>b.textContent).join(' | ')};
 for(const i of [1,2,3,4,5,6,7,8,9]) console.log('  card',i,'->',text(i)||'(none)');
 check(text(1)==='🇳🇱 IND Recognised Sponsor','ASN Bank card gets NL badge');
 check(text(2)==='🇬🇧 Possible UK sponsor','Monzo gets possible UK badge');
 check(text(3)==='','Seattle job checked against nothing');
 check(text(4)==='','Amsterdam, NL is not treated as US; unknown company gets no badge');
 check(text(5).includes('🇳🇱')&&text(5).includes('🇬🇧'),'Remote EU job checked against all selected');
 const top=doc.querySelector('.job-details-jobs-unified-top-card');
 check(top.querySelectorAll('.gvc-badge').length===1,'detail top card gets exactly one badge');
 check(doc.querySelector('.feed .gvc-badge')===null,'lockup outside a job card is ignored');
 const b6=doc.querySelector('[data-occludable-job-id="6"] .gvc-badge');
 check(text(6)==='🇦🇪 Employer-sponsored work visa'&&b6.classList.contains('gvc-info'),'Dubai job gets GCC info badge (blue)');
 check(/sponsored by the employer/.test(b6.title)&&/can't be checked/.test(b6.title),'GCC tooltip explains employer sponsorship and no list');
 check(text(7)==='🇩🇰 SIRI Fast-track certified','Novo Nordisk A/S matched in Denmark list');
 check(text(8)==='','Pakistan job (excluded) gets no badge');
 check(text(9)==='🇩🇪 EU Blue Card / skilled worker','Berlin job gets Germany info badge');
 check(doc.querySelectorAll('.gvc-badges').length===7,'no duplicate badge groups ('+doc.querySelectorAll('.gvc-badges').length+')');
 // LinkedIn reuses a card node for another job (text-only change)
 doc.querySelector('[data-occludable-job-id="1"] .artdeco-entity-lockup__subtitle span').firstChild.data='Deloitte';
 doc.querySelector('[data-occludable-job-id="1"] .job-card-container__metadata-item').firstChild.data='Manchester, United Kingdom';
 await wait(900);
 check(text(1)==='🇬🇧 UK Licensed Sponsor','reused card re-checked after text change -> '+text(1));
 // settings change: dim others, NL only, no possible
 await chrome.storage.sync.set({countries:['nl'],dimOthers:true,showPossible:false}); await wait(900);
 const li=id=>doc.querySelector(`[data-occludable-job-id="${id}"] .job-card-container`);
 check(text(2)===''&&text(1)==='','UK badges removed after unselecting UK');
 check(li(2).classList.contains('gvc-dim')===false,'UK job not dimmed when only NL selected (it was not checked)');
 check(li(4).classList.contains('gvc-dim'),'Amsterdam non-sponsor dimmed');
 check(text(6)===''&&text(9)==='','info badges gone for unselected countries');
 check(text(5)==='🇳🇱 IND Recognised Sponsor','remote job now NL only');
 // no infinite loop: scans settle
 let n=0; const orig=chrome.runtime.sendMessage; chrome.runtime.sendMessage=m=>{n++;return orig(m)}; await wait(1500);
 check(n===0,'no further lookups once idle ('+n+')');
 console.log(fails?`\n${fails} FAILED`:'\nALL PASSED'); process.exit(fails?1:0);
})();
