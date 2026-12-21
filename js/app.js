/* Peripatos: state, scoring, rendering and events. */
{
function evNotes(){return [...(S.ev.sp?spNotes(S.ev.sp):[]),...(S.ev.ph?phNotes(S.ev.ph):[]),...pasteNotes(S.ev.music)]}
async function imgStats(b){const bmp=(await loadImg(b)).im,N=64,c=document.createElement("canvas");c.width=c.height=N;const x=c.getContext("2d");x.drawImage(bmp,0,0,N,N);const d=x.getImageData(0,0,N,N).data,lum=new Float32Array(N*N);let L=0,Sa=0,Wm=0,G=0,B=0;
  for(let i=0;i<N*N;i++){const r=d[i*4]/255,g=d[i*4+1]/255,bl=d[i*4+2]/255,mx=Math.max(r,g,bl),mn=Math.min(r,g,bl);lum[i]=.2126*r+.7152*g+.0722*bl;L+=lum[i];Sa+=mx?(mx-mn)/mx:0;Wm+=r-bl;if(g>r+.04&&g>bl+.04)G++}
  for(let y=0;y<N;y++)for(let i=0;i<N-1;i++)B+=Math.abs(lum[y*N+i]-lum[y*N+i+1])+Math.abs(lum[i*N+y]-lum[(i+1)*N+y]);
  const n=N*N;return {lum:L/n,sat:Sa/n,warm:Wm/n,green:G/n,busy:B/(2*N*(N-1))}}
function aggPh(){if(!IMGS.length)return null;const o={n:IMGS.length};for(const k of ["lum","sat","warm","green","busy"])o[k]=IMGS.reduce((s,x)=>s+(x.st?.[k]||0),0)/IMGS.length;return o}

/* ---------- state ---------- */
let S=fresh();
function fresh(){return {v:1,view:"home",step:0,a:{},ev:{g:[],music:"",loved:"",writing:"",img:"",sp:null,ph:null},mode:null,offline:false,extra:[],ai:[],aiDone:false,dos:null}}
let IMGS=[], sample=null, imgOK=false, busy=false, chat=null, lastStep=-1, spMsg="";
const LS="peripatos.v1";
function save(){try{localStorage.setItem(LS,JSON.stringify(S))}catch(e){}}
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0};
const dots=d=>`<span class="dots" aria-label="Difficulty ${d} of 5">${[1,2,3,4,5].map(i=>`<i class="${i<=d?"on":""}"></i>`).join("")}</span>`;
const L="ABCDEF";

/* ---------- question sequence ---------- */
function aiQ(x,i){const t=x.type==="choice"?(x.multi?"multi":"choice"):x.type==="scale"?"aiscale":"text";return {id:"ai"+i,ai:1,type:t,q:x.question,note:x.why,opts:(x.options||[]).map(l=>({l:String(l)})),max:x.multi?(x.options||[]).length:1}}
function seq(){const ex=S.mode==="local"?S.extra.map(id=>EXTRA.find(e=>e.id===id)).filter(Boolean):S.mode==="ai"?S.ai.map(aiQ):[];return CORE.concat(ex)}
function ansText(q,a){if(a==null)return "";if(q.type==="choice"||q.type==="plates")return q.opts[a]?.l||"";if(q.type==="multi"||q.type==="quotes")return a.map(i=>q.opts[i]?.l+(q.by||q.opts[i]?.by?` (${q.opts[i].by})`:"")).join("; ");if(q.type==="pairs")return a.map((sd,i)=>sd==null?null:`${q.opts[i][sd].l} over ${q.opts[i][1-sd].l}`).filter(Boolean).join("; ");if(q.type==="scale")return q.labels[a];if(q.type==="aiscale")return `${a+1} on a scale of 1 (“${q.opts[0]?.l}”) to 5 (“${q.opts[1]?.l}”)`;return String(a)}
function answered(q){const a=S.a[q.id];if(q.type==="evidence")return S.ev.g.length||S.ev.music||S.ev.loved||S.ev.writing||IMGS.length;if(q.type==="pairs")return Array.isArray(a)&&a.some(x=>x!=null);if(Array.isArray(a))return a.length>0;if(typeof a==="string")return a.trim().length>0;return a!=null}

/* ---------- profile & scoring ---------- */
function profile(){
  const ax=[0,0,0,0,0,0],tp={},fmt={};let diff=3,hours=4,style=null;
  const add=(o,k=1)=>{if(!o)return;for(const[key,v] of Object.entries(o.ax||{}))ax[L.indexOf(key)]+=v*k;for(const t of o.tp||[])tp[t]=(tp[t]||0)+k;for(const f of o.f||[])fmt[f]=1;if(o.h)hours=o.h;if(o.st)style=o.st};
  const kw=(txt,k=1)=>{if(!txt)return;for(const[re,ts] of KW)if(re.test(txt))for(const t of ts)tp[t]=(tp[t]||0)+k};
  for(const q of seq()){const a=S.a[q.id];if(a==null||q.type==="evidence")continue;
    if(q.ai){kw(ansText(q,a),1);continue}
    if(q.type==="choice"||q.type==="plates")add(q.opts[a]);
    else if(q.type==="multi"||q.type==="quotes")a.forEach(i=>add(q.opts[i],q.id==="asks"?2:1));
    else if(q.type==="pairs")a.forEach((sd,i)=>{if(sd!=null)add(q.opts[i][sd],.6)});
    else if(q.type==="scale"){if(q.diff)diff=a+1;else ax[L.indexOf(q.axis)]+=(a-2)}
    else if(q.type==="text")kw(a,1.5)}
  S.ev.g.forEach(i=>add(GENRES[i],.5));kw(S.ev.music,.3);evNotes().forEach(n=>add(n,n.k||1));kw(S.ev.loved,1);kw(S.ev.writing,1);kw(S.ev.img,.5);
  return {ax:ax.map(v=>clamp(v/2.2,-2,2)),tp,fmt,diff,hours,style}}
function dist(a,b){return Math.hypot(...a.map((v,i)=>v-b[i]))}
function score(w,P){
  const d=dist(w.ax,P.ax);
  const top=Object.values(P.tp).sort((a,b)=>b-a).slice(0,3).reduce((a,b)=>a+b,0)||1;
  const tf=Math.min(1,w.tp.reduce((s,t)=>s+(P.tp[t]||0),0)/top);
  const ff=Object.keys(P.fmt).length?(P.fmt[w.f]?1:0):.5;
  const df=1-Math.abs(w.d-P.diff)/4;
  const lp=P.hours<=1&&w.p>300?.06:0;
  return {s:.42*(1-d/9.8)+.3*tf+.1*ff+.18*df-lp,d,tf}}
function rank(P){return LIB.map(w=>({w,...score(w,P)})).sort((a,b)=>b.s-a.s)}

function localPath(P){
  const R=rank(P),used=new Set(),fams=new Set(),path=[];
  const nonW=()=>path.filter(p=>!WEST.has(p.w.fam)).length;
  const take=(role,...preds)=>{for(const pred of preds){const r=R.find(r=>!used.has(r.w.id)&&pred(r));if(r){used.add(r.w.id);fams.add(r.w.fam);path.push({role,w:r.w});return}}};
  take("threshold",r=>r.w.d<=2&&r.w.p<=250,r=>r.w.d<=2);
  take("core",r=>!fams.has(r.w.fam));
  take("core",r=>!fams.has(r.w.fam)&&(nonW()>0||!WEST.has(r.w.fam)),r=>!fams.has(r.w.fam));
  take("core",r=>!fams.has(r.w.fam)&&(nonW()>1||!WEST.has(r.w.fam)),r=>!fams.has(r.w.fam),r=>true);
  // stranger: shares questions, comes from far away on the axes and from an unused tradition
  const needNW=nonW()<2;
  const st=LIB.filter(w=>!used.has(w.id)&&!fams.has(w.fam)&&(!needNW||!WEST.has(w.fam))).map(w=>{const s=score(w,P);return {w,v:s.tf*.65+(s.d/9.8)*.35}}).sort((a,b)=>b.v-a.v)[0];
  if(st){used.add(st.w.id);fams.add(st.w.fam);path.push({role:"stranger",w:st.w})}
  take("summit",r=>r.w.d>=4&&r.w.d>=Math.min(5,P.diff),r=>r.w.d>=4);
  path.forEach(p=>{p.c=counterFor(p.w,used)});
  return path}
function counterFor(w,used){
  const c=LIB.filter(x=>!used.has(x.id)&&x.a!==w.a&&x.tp.some(t=>w.tp.includes(t))).map(x=>({x,v:dist(x.ax,w.ax)+.4*x.tp.filter(t=>w.tp.includes(t)).length})).sort((a,b)=>b.v-a.v)[0];
  if(!c)return null;used.add(c.x.id);return c.x}
function whyLocal(w,P,role){
  const idx=[0,1,2,3,4,5].filter(i=>Math.abs(P.ax[i])>=.6&&w.ax[i]!==0&&Math.sign(P.ax[i])===Math.sign(w.ax[i])).sort((i,j)=>Math.abs(P.ax[j])-Math.abs(P.ax[i])).slice(0,2);
  const poles=idx.map(i=>AX[i][P.ax[i]>0?1:0].toLowerCase());
  const shared=w.tp.filter(t=>P.tp[t]).sort((a,b)=>P.tp[b]-P.tp[a]).slice(0,2).map(t=>TOP[t].toLowerCase());
  let r=w.w+" ";
  if(poles.length)r+=`It meets your lean toward ${poles.join(" and ")}`;
  if(shared.length)r+=(poles.length?", and ":"It speaks to ")+`your questions about ${shared.join(" and ")}`;
  if(poles.length||shared.length)r+=".";
  if(role==="stranger")r+=" It comes from a tradition your answers did not point to directly; kinship across that distance is often where reading gets interesting.";
  if(role==="summit")r+=" Keep it for later in the path.";
  return r}
const nm=x=>/^(Various|The Pali canon)$/.test(x.a)?"the "+x.t:x.a.replace(/^attributed to /,"");
function whyCounter(w,c){
  let i=0,m=-1;w.ax.forEach((v,k)=>{const g=Math.abs(v-c.ax[k]);if(g>m){m=g;i=k}});
  const t=c.tp.find(t=>w.tp.includes(t));
  return `Where ${nm(w)} leans toward ${AX[i][w.ax[i]>c.ax[i]?1:0].toLowerCase()}, ${nm(c)} pulls toward ${AX[i][c.ax[i]>w.ax[i]?1:0].toLowerCase()}${t?`, on the same question of ${TOP[t].toLowerCase()}`:""}. Read it to test whether your agreement survives the best case against it.`}
function localDossier(P){
  const idx=[0,1,2,3,4,5].sort((i,j)=>Math.abs(P.ax[j])-Math.abs(P.ax[i]));
  const [i,j]=idx,pos=k=>P.ax[k]>0?1:0;
  const title=Math.abs(P.ax[i])<.5?"The Open Reader":`The ${ADJ[i][pos(i)]} ${NOUN[j][pos(j)]}`;
  const tops=Object.entries(P.tp).sort((a,b)=>b[1]-a[1]).slice(0,3).map(e=>e[0]);
  let text=idx.slice(0,3).filter(k=>Math.abs(P.ax[k])>=.5).map(k=>POLE[k][pos(k)]).join(" ");
  if(!text)text="Your answers did not pull hard in any direction. That is useful information: you are not yet committed, so the path below spreads widely.";
  if(tops.length)text+=` The questions you return to are ${tops.map(t=>TOP[t].toLowerCase()).join(", ").replace(/, ([^,]*)$/," and $1")}.`;
  const ST={outcomes:"In the dilemma you reasoned from outcomes, the consequentialist instinct.",duty:"In the dilemma you held to a rule, the instinct behind duty ethics.",character:"In the dilemma you asked what the act would make of you, the instinct behind virtue ethics.",system:"In the dilemma you questioned the setup itself, the instinct of critical theory."};
  const tens=[];if(P.style)tens.push(ST[P.style]);
  const lo=idx.slice(3).filter(k=>Math.abs(P.ax[k])<.4).map(k=>`${AX[k][0].toLowerCase()} and ${AX[k][1].toLowerCase()}`);
  if(lo.length)tens.push(`You sit undecided between ${lo.join("; and between ")}. Those are the places the rival readings will press hardest.`);
  const path=localPath(P).map(p=>({id:p.w.id,role:p.role,why:whyLocal(p.w,P,p.role),start:p.w.s,counter:p.c?{id:p.c.id,why:whyCounter(p.w,p.c)}:null}));
  const carry=(tops.length?tops:["meaning","knowledge","ethics"]).map(t=>CARRY[t]);
  return {src:"local",axes:P.ax,title,text:text+" A temperament is a starting point, not a verdict, which is why every book below comes with its rival.",tens,path,carry,disc:""}}

/* ---------- AI ---------- */
const SYS=`You are the interlocutor inside “Peripatos”, a tool that helps a beginner find philosophy worth reading. Your overriding rule is non-partisanship: you have no school and no favourite philosopher. Actively correct for the English-language and European bias of your training: treat Chinese, Indian, Japanese, Islamic, Jewish, African and Africana, Latin American and Indigenous thought as equals of Greek and European philosophy, while never including anything as a token. Never infer or mention ethnicity, age, gender, body, health, religion, sexuality, politics or wealth from images; use only what the person states.`;
const axStr=ax=>ax.map((v,i)=>`${AX[i][0]} (−2) ↔ ${AX[i][1]} (+2): ${v.toFixed(1)}`).join("; ");
function transcript(){
  const out=[];
  for(const q of seq()){
    if(q.type==="evidence"){const e=S.ev;const g=e.g.map(i=>GENRES[i].l).join(", ");
      if(g)out.push(`Music genres they chose: ${g}`);if(e.music)out.push(`Music they listen to: ${e.music}`);if(e.loved)out.push(`Books, films or games they loved: ${e.loved}`);if(e.writing)out.push(`Something they wrote: ${e.writing}`);if(e.img)out.push(`What their shared images show: ${e.img}`);const ns=evNotes().filter(n=>n.t).map(n=>n.t);if(ns.length)out.push(`Measured on their device from their Spotify history and photos: ${ns.join(" ")}`);continue}
    const a=S.a[q.id];out.push(`Q: ${q.q}\nA: ${a==null||(Array.isArray(a)&&!a.length)?"(skipped)":ansText(q,a)}`)}
  return out.join("\n\n")}
async function aiNext(){
  const n=S.ai.length,P=profile();
  const prompt=`${SYS}\n\nThe person has answered an opening questionnaire and possibly some of your follow-ups. Transcript:\n\n${transcript()}\n\nA simple six-axis model currently estimates them at: ${axStr(P.ax)}.\n\nYou have asked ${n} follow-up question(s); the maximum is 6. Ask the ONE next question that would most improve the reading recommendation. You have complete freedom: memories, habits, work, taste, a scenario, a moral dilemma, a book they abandoned, how they argue, what they would defend at dinner, anything at all. Target your largest remaining uncertainty and don't repeat ground already covered. Keep it short, concrete and humane, with no jargon and no philosopher names. ${n>=3?"If you already know enough, set done to true.":"Do not set done yet."}\n\nReturn JSON only: {"done":false,"question":"…","why":"one sentence to the person saying what you are trying to learn","type":"choice" or "text" or "scale","options":[…],"multi":false}. For choice give 3–5 short options; for scale give exactly two pole labels; for text give [].`;
  const r=await sample.json(prompt,{modelTier:"default"});
  if(!r||r.done&&n>=3||!r.question)return null;
  if(r.type==="scale"&&(!Array.isArray(r.options)||r.options.length<2))r.type="text";
  if(r.type==="choice"&&(!Array.isArray(r.options)||r.options.length<2))r.type="text";
  return {question:String(r.question),why:String(r.why||""),type:["choice","text","scale"].includes(r.type)?r.type:"text",options:Array.isArray(r.options)?r.options.slice(0,6).map(String):[],multi:!!r.multi}}
async function aiImages(){
  const r=await sample.json(`${SYS}\n\nThe person chose to share these images: perhaps their shelves, desk, a view, objects they love, or screenshots such as music statistics. In 3–6 sentences describe what they suggest about the person’s tastes, attention and preoccupations: objects, any legible book titles, artists or songs (read screenshots carefully and list the names), setting, aesthetic and mood. Do not identify or describe people. Return JSON only: {"notes":"…"}`,{images:IMGS.map(x=>x.blob),modelTier:"default"});
  return String(r?.notes||"")}
async function aiDossier(){
  const P=profile(),R=rank(P);
  const cat=LIB.map(w=>`${w.id} | ${w.t} | ${w.a} | ${w.fam} | difficulty ${w.d}`).join("\n");
  const prompt=`${SYS}\n\nWrite this person’s reading dossier.\n\nTranscript of everything they told you:\n\n${transcript()}\n\nA simple six-axis model estimates: ${axStr(P.ax)}. Its weekly reading time: about ${P.hours} hour(s). Wanted difficulty: ${P.diff}/5. A scoring engine’s top candidates (use or ignore): ${R.slice(0,16).map(r=>r.w.id).join(", ")}.\n\nCatalogue (id | title | author | tradition | difficulty):\n${cat}\n\nRules:\n- Exactly 6 path items, in reading order: 1 "threshold" (difficulty ≤2, short, closest to them), 3 "core", 1 "stranger" (from a tradition their answers did not point to, yet answering their own questions), 1 "summit" (harder, for later).\n- At least 2 of the 6 from outside the Greek & Roman, European and Anglophone traditions, only where they genuinely fit.\n- Prefer catalogue ids. You may go outside the catalogue at most twice, only for real, findable books; then set id to null and give title, author, year and tradition.\n- Each item gets a counter: the strongest real work that disagrees with it on the same question (catalogue id preferred), with a why.\n- Every "why" must point to specific things they said, quoting or paraphrasing them, in 2–3 sentences addressed to them as “you”. No flattery. Be honest about difficulty.\n- portrait.title: 2–4 words like “The Restless Witness”, never a school name. portrait.text: 110–170 words in second person, describing how they think, not what they should believe. Include 1–2 tensions you noticed in their answers.\n- axes: your own estimate of their six axis positions, numbers from −2 to 2 in the order given above.\n- carry: 3 open questions for them to carry while reading, each one sentence.\n- disclosure: 1–2 sentences on how your own training might have skewed this list and what kind of reading it may still be missing.\n\nReturn JSON only: {"axes":[n,n,n,n,n,n],"portrait":{"title":"","text":"","tensions":["",""]},"path":[{"id":"","title":"","author":"","year":"","tradition":"","difficulty":2,"role":"threshold","why":"","start":"where exactly to begin reading","counter":{"id":"","title":"","author":"","year":"","tradition":"","why":""}}],"carry":["","",""],"disclosure":""}`;
  const r=await sample.json(prompt,{modelTier:"complex"});
  if(!r||!Array.isArray(r.path)||r.path.length<3)throw new Error("Unusable answer");
  const find=x=>x&&(BY[x.id]||LIB.find(w=>w.t.toLowerCase()===String(x.title||"").toLowerCase()));
  const norm=x=>{const w=find(x);return w?{id:w.id}:{t:String(x.title||"Untitled"),a:String(x.author||""),y:String(x.year||""),fam:String(x.tradition||""),d:clamp(+x.difficulty||3,1,5)}};
  const path=r.path.slice(0,7).map(x=>({...norm(x),role:ROLE[x.role]?x.role:"core",why:String(x.why||""),start:String(x.start||find(x)?.s||""),counter:x.counter&&(x.counter.title||x.counter.id)?{...norm(x.counter),why:String(x.counter.why||"")}:null}));
  const axes=Array.isArray(r.axes)&&r.axes.length===6&&r.axes.every(n=>isFinite(+n))?r.axes.map(n=>clamp(+n,-2,2)):P.ax;
  return {src:"ai",axes,title:String(r.portrait?.title||"Your temperament"),text:String(r.portrait?.text||""),tens:(r.portrait?.tensions||[]).map(String).slice(0,3),path,carry:(r.carry||[]).map(String).slice(0,4),disc:String(r.disclosure||"")}}

/* ---------- rendering: home ---------- */
let fam="All";
function renderLib(){
  const q=($("#libq").value||"").toLowerCase().trim();
  $("#famChips").innerHTML=["All",...FAMS].map(f=>`<button class="chip" data-fam="${esc(f)}" aria-pressed="${f===fam}">${esc(f)}</button>`).join("");
  const rows=LIB.filter(w=>(fam==="All"||w.fam===fam)&&(!q||[w.t,w.a,w.fam,...w.tp.map(t=>TOP[t])].join(" ").toLowerCase().includes(q)));
  $("#liblist").innerHTML=rows.map(w=>`<button class="row" data-book="${w.id}"><span class="t"><cite>${esc(w.t)}</cite></span><span class="a"><span class="sc">${esc(w.a)}</span>, ${esc(w.y)}</span><span class="f">${esc(w.fam)} · ${w.tp.slice(0,2).map(t=>TOP[t]).join(", ")}</span>${dots(w.d)}</button>`).join("")||`<p class="note">Nothing matches that search.</p>`;
  $("#libcount").textContent=`${rows.length} of ${LIB.length} works`;
}
function atlas(svg,o){
  const W=svg.clientWidth||560;if(W<50)return;
  const hero=!!o.hero,H=hero?W:Math.min(W*.82,640);
  svg.setAttribute("viewBox",`0 0 ${W} ${H}`);svg.setAttribute("height",H);
  const cx=W/2,cy=H/2,RO=Math.min(W,H)/2-(hero?3:28),r0=hero?RO*.84:RO,k=r0/3.2;
  const P=w=>{const h=hash(w.id),jx=((h%97)/97-.5)*.75,jy=(((h>>8)%89)/89-.5)*.75;return [cx+(w.ax[1]+jx)*k,cy+(w.ax[2]+jy)*k]};
  const C=(r,st)=>`<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="none" ${st}/>`;
  const boxes=[];
  const lab=(x,y,t,fill,o2={})=>{const fs=o2.fs||13,end=x>cx+r0*.4,tw=t.length*fs*.5+12,b=[end?x-tw:x,y-fs,end?x:x+tw,y+5];
    if(!o2.force&&boxes.some(q=>b[0]<q[2]&&b[2]>q[0]&&b[1]<q[3]&&b[3]>q[1]))return "";boxes.push(b);
    return `<text x="${end?x-8:x+8}" y="${y+4}" text-anchor="${end?"end":"start"}" fill="${fill}" font-family="EB Garamond,Georgia,serif" font-style="${o2.roman?"normal":"italic"}" font-weight="${o2.w||400}" font-size="${fs}" ${o2.x||""}>${esc(t)}</text>`};
  let g="";
  if(hero){
    g+=C(RO,'stroke="var(--ink)" stroke-width="1.3"')+C(RO-4,'stroke="var(--ink)" stroke-width=".5"')+C(r0,'stroke="var(--ink)" stroke-width=".9"');
    const RN=["XII","I","II","III","IV","V","VI","VII","VIII","IX","X","XI"],ring=RO-4-r0,fsz=Math.max(9,Math.min(14,ring*.36));
    g+=`<g class="rim" style="transform-origin:${cx}px ${cy}px">`;
    for(let d=0;d<360;d+=2){const t=(d-90)*Math.PI/180,len=d%30===0?ring*.28:d%10===0?ring*.2:ring*.1;g+=`<path d="M${(cx+r0*Math.cos(t)).toFixed(1)} ${(cy+r0*Math.sin(t)).toFixed(1)}L${(cx+(r0+len)*Math.cos(t)).toFixed(1)} ${(cy+(r0+len)*Math.sin(t)).toFixed(1)}" stroke="var(--ink)" stroke-width="${d%30?.5:.9}"/>`}
    RN.forEach((n,i)=>{const d=i*30,t=(d-90)*Math.PI/180,rr=r0+ring*.66,x=cx+rr*Math.cos(t),y=cy+rr*Math.sin(t);g+=`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" transform="rotate(${d} ${x.toFixed(1)} ${y.toFixed(1)})" fill="var(--ink)" font-family="Cormorant Garamond,Georgia,serif" font-weight="600" font-size="${fsz.toFixed(1)}">${n}</text>`});
    g+="</g>";
  } else g+=C(r0,'stroke="var(--ink)" stroke-width="1"');
  [.75,.5,.25].forEach(f=>g+=C(r0*f,'stroke="var(--rule)" stroke-width=".8" stroke-dasharray="2 4"'));
  g+=`<path d="M${cx-r0} ${cy}H${cx+r0}M${cx} ${cy-r0}V${cy+r0}" stroke="var(--rule)" stroke-width=".8"/>`;
  if(hero)FAMS.forEach(f=>{const pts=LIB.filter(w=>w.fam===f).map(P).sort((a,b)=>a[0]-b[0]);if(pts.length>1)g+=`<path d="M${pts.map(p=>p.map(n=>n.toFixed(1)).join(" ")).join("L")}" fill="none" class="cl" pathLength="1" stroke="var(--ink)" stroke-opacity=".2" stroke-width=".7"/>`});
  const axl=(t,x,y,a)=>`<text x="${x}" y="${y}" text-anchor="${a}" fill="var(--garnet)" font-family="Cormorant Garamond,Georgia,serif" font-style="italic" font-weight="600" font-size="16">${t}</text>`;
  g+=axl("Argument",cx-r0+8,cy-8,"start")+axl("Experience",cx+r0-8,cy-8,"end")+axl("Inner life",cx+7,cy-r0+(hero?22:-10),"start")+axl("Common life",cx+7,cy+r0+(hero?-12:22),"start");
  boxes.push([cx-r0,cy-24,cx-r0+90,cy],[cx+r0-100,cy-24,cx+r0,cy],[cx,cy-r0,cx+90,cy-r0+28],[cx,cy+r0-28,cx+110,cy+r0]);
  const picks=o.picks||new Set(),rivals=o.rivals||new Set();let marks="",labels="";
  if(o.user){const x=cx+o.user[1]*k,y=cy+o.user[2]*k;marks+=`<circle cx="${x}" cy="${y}" r="15" fill="none" stroke="var(--garnet)" stroke-width="1.6"/><path d="M${x-22} ${y}H${x+22}M${x} ${y-22}V${y+22}" stroke="var(--garnet)" stroke-width="1"/>`;labels+=lab(x+8,y-18,"You","var(--garnet)",{fs:18,w:600,force:1})}
  const ordered=[...LIB].sort((a,b)=>(picks.has(b.id)?2:rivals.has(b.id)?1:0)-(picks.has(a.id)?2:rivals.has(a.id)?1:0));
  for(const w of ordered){const [x,y]=P(w);
    if(hero)marks+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${w.d>=4?2.7:1.9}" fill="var(--ink)" class="st" style="--o:${(.45+w.d*.1).toFixed(2)};animation-delay:-${(hash(w.id)%50)/10}s"><title>${esc(w.t)}, ${esc(w.a)}</title></circle>`;
    else if(picks.has(w.id)){marks+=`<circle cx="${x}" cy="${y}" r="6" fill="var(--garnet)"><title>${esc(w.t)}</title></circle>`;labels+=lab(x,y,w.a,"var(--ink)",{w:600,roman:1,force:1})}
    else if(rivals.has(w.id)){marks+=`<circle cx="${x}" cy="${y}" r="5" fill="var(--paper2)" stroke="var(--ink)" stroke-width="1.4"><title>${esc(w.t)}</title></circle>`;labels+=lab(x,y,w.a,"var(--mut)")}
    else marks+=`<circle cx="${x}" cy="${y}" r="2.3" fill="var(--mut)" opacity=".5"><title>${esc(w.t)}, ${esc(w.a)}</title></circle>`}
  if(hero){["kant","daodejing","camus","analects","hume","fanon","descartes","marx","hayy","emerson","gita","weil","nagarjuna","spinoza"].forEach(id=>{const w=BY[id],[x,y]=P(w);labels+=lab(x,y,w.a.replace(/^attributed to /,""),"var(--ink)")});
    marks+=`<path d="M${cx} ${cy-10}L${cx+2.6} ${cy-2.6}L${cx+10} ${cy}L${cx+2.6} ${cy+2.6}L${cx} ${cy+10}L${cx-2.6} ${cy+2.6}L${cx-10} ${cy}L${cx-2.6} ${cy-2.6}Z" fill="var(--garnet)"/>`}
  svg.innerHTML=g+marks+labels}

/* ---------- rendering: inquiry ---------- */
function renderInq(){
  const el=$("#vInq"),list=seq();
  if(busy){el.classList.remove("anim");el.innerHTML=`<div class="loading"><div class="trail"><svg viewBox="0 0 240 40" aria-hidden="true"><path d="M6 30C50 2 90 40 130 18S200 8 234 22"/></svg><i></i></div><h2>${esc(busy)}</h2><p>${esc(busyNote)}</p></div>`;return}
  const q=list[S.step];if(!q){if(!finishing)finish();return}
  const tot=S.mode==="ai"?`about ${CORE.length+Math.max(4,S.ai.length+1)}`:S.mode==="local"?list.length:`about ${CORE.length+3}`;
  el.classList.toggle("anim",lastStep!==S.step);lastStep=S.step;
  const pct=Math.min(100,Math.round(S.step/(CORE.length+3)*100));
  const a=S.a[q.id];
  let body="";
  const K="abcdefghij";
  if(q.type==="choice"||q.type==="multi"||q.type==="quotes"){
    const sel=i=>Array.isArray(a)?a.includes(i):a===i;
    body=`<ol class="opts">${q.opts.map((o,i)=>`<li style="--i:${i}"><button class="opt${q.type==="quotes"?" quote":""}" data-act="pick" data-i="${i}" aria-pressed="${sel(i)}"><span class="key">${K[i]}</span><span><span class="l">${q.type==="quotes"?"“"+esc(o.l)+"”":esc(o.l)}</span>${q.type==="quotes"&&sel(i)?`<span class="by">${esc(o.by)}</span>`:""}</span></button></li>`).join("")}</ol>`;
    if(q.type!=="choice")body+=`<p class="hint">${Array.isArray(a)?a.length:0} chosen${q.max<q.opts.length?` of up to ${q.max}`:""}</p>`}
  else if(q.type==="plates")body=`<div class="plates">${q.opts.map((o,i)=>`<button style="--i:${i}" class="plate" data-act="pick" data-i="${i}" aria-pressed="${a===i}"><span class="pl sc">Plate ${roman(i+1)}</span><svg viewBox="0 0 48 48" aria-hidden="true">${ICONS[o.i]}</svg><span>${esc(o.l)}</span></button>`).join("")}</div>`;
  else if(q.type==="pairs")body=`<div class="pairs">${q.opts.map((pr,i)=>`<div class="pair" style="--i:${i}">${[0,1].map(sd=>`<button data-act="pair" data-i="${i}" data-s="${sd}" aria-pressed="${(a||[])[i]===sd}">${esc(pr[sd].l)}</button>`).join("<i>or</i>")}</div>`).join("")}</div><p class="hint">${(a||[]).filter(x=>x!=null).length} of ${q.opts.length}. It moves on by itself once all are done.</p>`;
  else if(q.type==="scale")body=`<div class="scale">${q.labels.map((l,i)=>`<button style="--i:${i}" data-act="pick" data-i="${i}" aria-pressed="${a===i}"><b>${i+1}</b>${esc(l)}</button>`).join("")}</div>`;
  else if(q.type==="aiscale")body=`<div class="poles"><span>${esc(q.opts[0]?.l)}</span><span>${esc(q.opts[1]?.l)}</span></div><div class="scale">${[0,1,2,3,4].map(i=>`<button data-act="pick" data-i="${i}" aria-pressed="${a===i}"><b>${i+1}</b></button>`).join("")}</div>`;
  else if(q.type==="text")body=`<textarea id="t_${q.id}" data-txt="${q.id}" placeholder="${esc(q.ph||"Write as much or as little as you like…")}">${esc(a||"")}</textarea>`;
  else if(q.type==="evidence")body=evidenceHTML();
  el.innerHTML=`<div class="inq-grid">
   <aside class="margin"><div class="prog"><span style="width:${pct}%"></span><b style="left:${pct}%"></b></div><p class="count">Question ${S.step+1} of ${tot}</p>
    <p class="rub">Why this is asked</p><p class="why">${esc(q.note)}</p>
    ${sample?`<label class="chk"><input type="checkbox" id="offline" ${S.offline?"checked":""}> Use the offline engine instead of Claude</label>`:""}
    ${S.step>=7?`<button class="link" data-act="end">Finish now and see my dossier</button>`:""}
   </aside>
   <div class="qw"><h2 class="q" tabindex="-1" id="qh">${esc(q.q)}</h2>${body}
    <div class="qnav"><button class="btn" data-act="back">${S.step?"Back":"Leave"}</button><button class="btn primary" data-act="next" id="nextBtn">${answered(q)?"Continue":"Skip"} <span class="ar">→</span></button></div></div></div>`;
  $("#qh")?.focus({preventScroll:true});
}
function spHTML(sp){return `<div class="stats"><div class="stat"><b>${sp.hours.toLocaleString()}</b><span>hours listened</span></div><div class="stat"><b>${sp.plays.toLocaleString()}</b><span>plays</span></div><div class="stat"><b>${sp.distinct.toLocaleString()}</b><span>artists</span></div>${sp.night!=null?`<div class="stat"><b>${pc(sp.night)}</b><span>after 10 pm</span></div>`:""}</div><p class="hint">Most played: ${sp.top.slice(0,8).map(esc).join(", ")}</p><ul class="evn">${spNotes(sp).filter(n=>n.t).map(n=>`<li>${esc(n.t)}</li>`).join("")}</ul>`}
function evidenceHTML(){
  const e=S.ev,ai=sample&&!S.offline;
  return `<div class="ev">
  <div class="ev-b" style="--i:0"><h4>Your Spotify listening history</h4><p>No plugin and no new sign-in. Spotify will send you your own data: on your Spotify account page, open Privacy settings and request “Download your data”. It arrives by email as a zip, usually within a few days. Unzip it and add the files named <i>StreamingHistory</i> (or <i>YourLibrary</i>) here. They are read inside this page and go nowhere.</p>
   <label class="btn small">Add Spotify files<input type="file" id="spIn" accept=".json,application/json" multiple hidden></label>
   ${spMsg?`<p class="err">${esc(spMsg)}</p>`:""}${e.sp?spHTML(e.sp):""}</div>
  <div class="ev-b" style="--i:1"><h4>Music, the quick way</h4><p>No files yet? Choose genres, or paste your top artists one per line. About ${NART} well-known artists are recognised.</p>
   <div class="chips">${GENRES.map((g,i)=>`<button class="chip" data-act="genre" data-i="${i}" aria-pressed="${e.g.includes(i)}">${esc(g.l)}</button>`).join("")}</div>
   <textarea id="ev_music" data-ev="music" placeholder="Radiohead&#10;Nina Simone&#10;Kendrick Lamar">${esc(e.music)}</textarea></div>
  <div class="ev-b" style="--i:2"><h4>Photographs</h4><p>Your bookshelf, desk, a view you love, an image you keep going back to. ${ai&&imgOK?"Claude reads them for objects, titles and mood, and the page also measures light and colour itself.":"The page measures light, colour, warmth and visual density on your own computer. Crude signals, counted lightly and shown to you in full."} Never who is in them.</p>
   <label class="btn small">Add images<input type="file" id="imgIn" accept="image/*" multiple hidden></label>
   <div class="thumbs">${IMGS.map((x,i)=>`<figure><img src="${x.url}" alt="Shared image ${i+1}"><button data-act="rmimg" data-i="${i}" aria-label="Remove image ${i+1}">×</button></figure>`).join("")}</div>
   ${e.ph?`<ul class="evn">${phNotes(e.ph).map(n=>`<li>${esc(n.t)}</li>`).join("")}</ul>`:""}</div>
  <div class="ev-b" style="--i:3"><h4>Things you loved</h4><p>Books, films, games, people. Anything that stayed with you.</p><textarea id="ev_loved" data-ev="loved" placeholder="A film you think about, a novel you reread…">${esc(e.loved)}</textarea></div>
  <div class="ev-b" style="--i:4"><h4>Something you wrote</h4><p>A paragraph, a note to yourself, a post. How you write says how you think.</p><textarea id="ev_writing" data-ev="writing" placeholder="Paste anything…">${esc(e.writing)}</textarea></div>
  </div>`}

/* ---------- rendering: dossier ---------- */
function item(x){const w=x.id?BY[x.id]:null;return w?{...w,lib:1}:{t:x.t,a:x.a,y:x.y,fam:x.fam,d:x.d||3,lib:0}}
function links(w){const q=encodeURIComponent(w.t+" "+w.a),out=[];
  if(w.lib&&w.pd)out.push(`<a href="https://www.gutenberg.org/ebooks/search/?query=${q}" target="_blank" rel="noopener">Read free on Project Gutenberg</a>`);
  out.push(`<a href="https://openlibrary.org/search?q=${q}" target="_blank" rel="noopener">Find a copy</a>`);
  out.push(`<a href="https://plato.stanford.edu/search/searcher.py?query=${encodeURIComponent(w.a)}" target="_blank" rel="noopener">Stanford Encyclopedia</a>`);
  return out.join("")}
function weeks(w){if(!w.p)return "";const h=S.dos?._hours||4,n=Math.max(1,Math.ceil(w.p/(22*h)));return `About ${w.p} pages · ${n===1?"one week":n+" weeks"} at your pace`}
function renderDos(){
  const D=S.dos,el=$("#vDos");if(!D){el.innerHTML="";return}
  const P=profile();D._hours=P.hours;
  const quotes=CORE.find(q=>q.id==="quotes"),qa=S.a.quotes||[];
  const famCount={};let total=0;
  D.path.forEach(p=>{[p,p.counter].forEach(x=>{if(!x)return;const f=item(x).fam||"Other";famCount[f]=(famCount[f]||0)+1;total++})});
  const catShare=f=>LIB.filter(w=>w.fam===f).length/LIB.length;
  const allF=[...FAMS,...Object.keys(famCount).filter(f=>!FAMS.includes(f))];
  const absent=FAMS.filter(f=>!famCount[f]);
  const nonW=LIB.filter(w=>!WEST.has(w.fam)).length,evn=evNotes().filter(n=>n.t);
  const today=new Date().toLocaleDateString(undefined,{day:"numeric",month:"long",year:"numeric"});
  const by=w=>`<span class="sc">${esc(w.a)}</span>${w.y?", "+esc(w.y):""}${w.fam?` · <i>${esc(w.fam)}</i>`:""}`;
  el.innerHTML=`
  <section class="folio"><div class="wrap">
   <p class="sc kick">The dossier of a reader · ${esc(today)}</p>
   <p class="fleuron"><svg viewBox="0 0 96 12" width="96" height="12" aria-hidden="true"><path d="M0 6H34M62 6H96" stroke="currentColor" stroke-width=".8"/><path d="M48 0l6 6-6 6-6-6z" fill="currentColor"/><path d="M38 6l2.5-2.5L43 6l-2.5 2.5zM53 6l2.5-2.5L58 6l-2.5 2.5z" fill="currentColor"/></svg></p>
   <h1 class="dt">${esc(D.title)}</h1>
   <div class="dgrid">
    <div><p class="portrait">${esc(D.text)}</p>
     ${D.tens.length?`<ul class="tens">${D.tens.map(t=>`<li>${esc(t)}</li>`).join("")}</ul>`:""}
     <p class="src">${D.src==="ai"?"Written by Claude from everything you shared, checked against the catalogue.":"Composed on your own computer from your answers."}${D.note?" "+esc(D.note):""}</p></div>
    <div class="axes"><p class="sc axh">The six scales</p>${D.axes.map((v,i)=>`<div class="axis"><div class="lbl"><span class="${v<-.4?"on":""}">${AX[i][0]}</span><span class="${v>.4?"on":""}">${AX[i][1]}</span></div><div class="tr"><i style="left:50%" data-x="${(v+2)/4*100}"></i></div></div>`).join("")}<p class="axf">The diamond marks where your answers place you. No end of any scale is the right one.</p></div>
   </div></div></section>
  <section class="band"><div class="wrap">
   <h2 class="sec">Your path, with its rivals</h2><p class="intro">Six books in reading order. Beneath each stands the strongest work that disagrees with it. Read the rival too: agreement that has never met its best objection is only a habit.</p>
   <ol class="path" id="pathlist">${D.path.map((p,n)=>{const w=item(p),c=p.counter?item(p.counter):null;return `<li class="item">
    <div class="side"><span class="num">${roman(n+1)}</span><span class="role">${ROLE[p.role]}</span><p>${ROLE_NOTE[p.role]}</p><p>${dots(w.d)}</p><p>${esc(weeks(w))}</p></div>
    <div class="body"><h3><cite>${esc(w.t)}</cite></h3><p class="byl">${by(w)}</p>
     <p class="lab sc">Why it is here</p><p class="whyp">${esc(p.why)}</p>
     ${p.start?`<p class="lab sc">Where to begin</p><p class="start">${esc(p.start)}</p>`:""}
     <div class="lnks">${links(w)}<button class="link" data-seminar="${n}">${sample?"Open a seminar on it":"Reading notes"}</button></div>
     ${c?`<aside class="rival"><p class="rl"><i>Sed contra</i><span class="sc"> · its strongest rival</span></p><h4><cite>${esc(c.t)}</cite></h4><p class="byl">${by(c)}</p><p>${esc(p.counter.why)}</p><div class="lnks">${links(c)}<button class="link" data-seminar="${n}r">${sample?"Seminar":"Reading notes"}</button></div></aside>`:""}
    </div></li>`}).join("")}</ol>
   <div class="dacts"><button class="btn primary" data-act="copy">Copy the reading list</button><button class="btn" data-act="revise">Revise my answers</button><button class="btn" data-act="restart">Start over</button></div>
   <textarea id="copyFallback" hidden readonly aria-label="Reading list text"></textarea>
  </div></section>
  <section class="band pan"><div class="wrap two">
   <figure class="chart"><h2 class="sec">Where you stand</h2><p class="intro">Every work in the catalogue, placed by whether it argues or testifies, and whether it looks inward or toward common life. Garnet: your path. Rings: the rivals.</p><svg id="dosAtlas" role="img" aria-label="Map of the catalogue with your position and your path"></svg></figure>
   <div><h2 class="sec">The ledger of bias</h2>
    <p class="note">Which traditions your list draws on (hatched), against each tradition’s share of the whole catalogue (gilt line).</p>
    <div class="bars">${allF.filter(f=>famCount[f]||FAMS.includes(f)).map(f=>`<div class="bar"><span>${esc(f)}</span><div class="tk"><div class="fl" style="width:${(famCount[f]||0)/Math.max(1,total)*100}%"></div><div class="ct" style="width:${catShare(f)*100}%"></div></div><span>${famCount[f]||0}</span></div>`).join("")}</div>
    ${absent.length?`<p class="note">Absent from your list: ${absent.map(esc).join(", ")}. Browse them in the library before deciding they are not for you.</p>`:""}
    <p class="note">${D.src==="ai"?esc(D.disc)+" ":""}The catalogue itself was assembled by an AI and leans toward works available in English; ${nonW} of its ${LIB.length} works come from outside the Greek, European and Anglophone traditions. Rules applied to every path: at most one core book per tradition, at least two works from outside Europe’s orbit, and a rival for every pick.</p>
   </div></div></section>
  ${evn.length||S.ev.img?`<section class="band"><div class="wrap two"><div><h2 class="sec">What your evidence said</h2><p class="intro">Everything the page measured from what you brought, and how it counted. Light nudges, never deciders.</p></div><ul class="evn big">${evn.map(n=>`<li>${esc(n.t)}</li>`).join("")}${S.ev.img?`<li><b>Claude, reading your images:</b> ${esc(S.ev.img)}</li>`:""}</ul></div></section>`:""}
  ${qa.length?`<section class="band"><div class="wrap two"><div><h2 class="sec">The sentences you underlined</h2><p class="intro">Their authors, revealed.</p></div><ul class="quotes-r">${qa.map(i=>`<li><q>${esc(quotes.opts[i].l)}</q><span class="sc">${esc(quotes.opts[i].by)}</span></li>`).join("")}</ul></div></section>`:""}
  <section class="band"><div class="wrap two"><div><h2 class="sec">Questions to carry</h2><p class="intro">Not answers. Take these into the reading and see which books change your reply.</p></div><ul class="carry">${D.carry.map(c=>`<li>${esc(c)}</li>`).join("")}</ul></div></section>`;
  dosW=0;drawDos();
  el.querySelectorAll(".item,.band .wrap").forEach(n=>{n.classList.add("rv");io.observe(n)});
  setTimeout(()=>el.querySelectorAll(".axis i").forEach(i=>i.style.left=i.dataset.x+"%"),250);
}
let dosW=0,heroW=0;
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}}),{rootMargin:"0px 0px -6% 0px"});
function drawDos(){const svg=$("#dosAtlas");if(!svg||!S.dos||svg.clientWidth===dosW)return;dosW=svg.clientWidth;const picks=new Set(S.dos.path.filter(p=>p.id).map(p=>p.id)),rivals=new Set(S.dos.path.filter(p=>p.counter?.id).map(p=>p.counter.id));atlas(svg,{user:S.dos.axes,picks,rivals})}
function listText(){const D=S.dos;return `Peripatos reading path: ${D.title}\n\n`+D.path.map((p,n)=>{const w=item(p),c=p.counter?item(p.counter):null;return `${n+1}. ${w.t}, ${w.a}${w.y?" ("+w.y+")":""}\n   ${ROLE[p.role]}. ${p.why}${p.start?"\n   Start with: "+p.start:""}${c?`\n   Its rival: ${c.t}, ${c.a}`:""}`}).join("\n\n")+`\n\nQuestions to carry:\n`+D.carry.map(c=>"- "+c).join("\n")}

/* ---------- flow ---------- */
let busyNote="";
function show(v){S.view=v;$("#vHome").hidden=v!=="home";$("#vInq").hidden=v!=="inq";$("#vDos").hidden=v!=="dos";
  if(v==="inq")renderInq();if(v==="dos")renderDos();if(v==="home"){drawHero();$("#resumeBtn").hidden=!S.dos}
  save();scrollTo(0,0)}
function pick(i){
  const q=seq()[S.step];if(!q)return;
  if(q.type==="multi"||q.type==="quotes"){const a=S.a[q.id]=S.a[q.id]||[];const k=a.indexOf(i);if(k>=0)a.splice(k,1);else if(a.length<(q.max||99))a.push(i);else{a.shift();a.push(i)}renderInq();save();return}
  S.a[q.id]=i;save();renderInq();clearTimeout(pick.t);pick.t=setTimeout(()=>{if(S.view==="inq"&&seq()[S.step]?.id===q.id)next()},330)}
async function next(){
  if(busy)return;const list=seq(),q=list[S.step];
  if(q?.type==="evidence"){
    S.mode=sample&&!S.offline?"ai":"local";
    if(S.mode==="local"){const P=profile();S.extra=[0,1,2,3,4,5].sort((i,j)=>Math.abs(P.ax[i])-Math.abs(P.ax[j])).slice(0,3).map(i=>EXTRA[i].id)}
    if(S.mode==="ai"&&IMGS.length&&imgOK&&!S.ev.img){setBusy("Looking at what you brought","Reading your images for objects, titles and mood.");try{S.ev.img=await aiImages()}catch(e){S.ev.img=""}busy=false}}
  S.step++;save();
  if(S.step<seq().length){renderInq();return}
  if(S.mode==="ai"&&!S.aiDone&&S.ai.length<6){
    setBusy("Thinking of the next question","Claude is reading everything you have said and deciding what it is least sure of.");
    try{const n=await aiNext();busy=false;if(n){S.ai.push(n);save();renderInq();return}S.aiDone=true}
    catch(e){busy=false;if(e?.code==="not_granted"){sample=null;setStatus()}S.aiDone=true}
  }
  finish()}
function setBusy(t,n){busy=t;busyNote=n||"";renderInq()}
let finishing=false;
async function finish(){
  if(finishing)return;finishing=true;
  const P=profile();
  if(S.mode==="ai"&&sample&&!S.offline){
    S.view="inq";setBusy("Writing your dossier","Weighing your answers across eleven traditions and finding each book’s strongest rival. This can take up to a minute.");
    try{S.dos=await aiDossier()}catch(e){S.dos=localDossier(P);S.dos.note="Claude could not finish this time, so the offline engine wrote it."}
    busy=false}
  else S.dos=localDossier(P);
  finishing=false;show("dos")}

/* ---------- drawer & seminar ---------- */
function openBook(x){
  const w=x.lib===undefined?item(x):x;
  chat={w,msgs:[]};
  $("#dkind").textContent=sample?"Book and seminar":"Book notes";
  const lib=w.lib?BY[w.id]:null;
  $("#dbody").innerHTML=`<h3><cite>${esc(w.t)}</cite></h3><p class="byl"><span class="sc">${esc(w.a)}</span>${w.y?", "+esc(w.y):""}${w.fam?" · "+esc(w.fam):""} · ${dots(w.d)}</p>
   ${lib?`<p>${esc(lib.w)}</p><p class="lab sc">Where to begin</p><p>${esc(lib.s)}</p><p class="note">Questions it takes up: ${lib.tp.map(t=>TOP[t]).join(", ")}.</p>`:""}
   <div class="lnks">${links(w)}</div>
   <p class="lab sc">Questions to read with</p><ol class="rq">${readingQs(w).map(q=>`<li>${esc(q)}</li>`).join("")}</ol>
   ${sample?`<div class="msgs" id="msgs"></div><p id="semStart"><button class="btn primary" data-act="seminar">Begin a seminar with Claude</button></p><p class="hint">A one-to-one tutorial: it asks you questions, explains passages and always gives the strongest criticisms. It holds no position of its own.</p>`:`<p class="notice" style="margin-top:20px">A live seminar on this book needs Claude. Open this page on claude.ai to use it.</p>`}`;
  $("#drawer").hidden=false;$("#veil").hidden=false;$("#dform").hidden=true;$("#dclose").focus()}
function readingQs(w){const lib=w.lib?BY[w.id]:null,P=profile();const tps=lib?lib.tp:[];const t=tps.slice().sort((a,b)=>(P.tp[b]||0)-(P.tp[a]||0))[0];
  const p=S.dos?.path.find(p=>p.id===w.id||p.counter?.id===w.id),other=p?(p.id===w.id?(p.counter?item(p.counter):null):item(p)):null;
  return [t?CARRY[t]+" Answer it before you start, then again when you finish.":"What do you expect this book to claim? Write it down before you start.",
   "Find the sentence you most want to argue with. Write the author’s best reply to your objection.",
   other?`What would ${other.a} say to the passage you liked most?`:"Which assumption does the author never argue for, and would the book survive without it?"]}
function closeBook(){$("#drawer").hidden=true;$("#veil").hidden=true;chat?.ctl?.abort();chat=null}
function para(t){return String(t).replace(/\*\*/g,"").split(/\n{2,}/).map(p=>`<p>${esc(p.trim())}</p>`).join("")}
async function say(text){
  if(!chat||!sample||chat.wait)return;const box=$("#msgs");
  if(!chat.msgs.length){const D=S.dos;
    const ctx=D?` For context, the reading guide describes this reader as “${D.title}”, interested in ${Object.entries(profile().tp).sort((a,b)=>b[1]-a[1]).slice(0,3).map(e=>TOP[e[0]].toLowerCase()).join(", ")}.`:"";
    chat.msgs.push({role:"user",content:`You are a philosophy tutor leading a one-to-one seminar on “${chat.w.t}” by ${chat.w.a}. The reader is a beginner.${ctx} Teach by questioning, explain plainly, point to specific passages with their locations where you can, and always present the strongest criticisms and rival interpretations; you hold no position of your own. Keep each reply under 170 words of plain prose with no headings or lists. End most replies with one question for the reader.\n\nOpen the seminar: in a few sentences say what problem this work wrestles with and why it might matter to me, tell me exactly where to begin reading, then ask me one question to find out where I stand.`})}
  else{chat.msgs.push({role:"user",content:text});box.insertAdjacentHTML("beforeend",`<div class="msg me">${para(text)}</div>`)}
  box.insertAdjacentHTML("beforeend",`<div class="msg cl"><p>Thinking…</p></div>`);const b=box.lastElementChild;
  chat.wait=1;chat.ctl=new AbortController();const c=chat;
  try{const r=await sample(c.msgs,{modelTier:"default",cache:false,signal:c.ctl.signal,onText:({text})=>{b.innerHTML=para(text)}});
    b.innerHTML=para(r.text);c.msgs.push({role:"assistant",content:r.text})}
  catch(e){if(e?.name!=="AbortError"){b.className="msg err";b.textContent=e?.code==="rate_limited"?"Claude is busy right now. Wait a moment and try again.":"The seminar could not continue: "+(e?.message||"unknown error");c.msgs.pop()}}
  c.wait=0;b.scrollIntoView({block:"nearest"})}

/* ---------- status ---------- */
function setStatus(){const live=!!sample;$("#status").classList.toggle("live",live);$("#statusTxt").textContent=live?"Claude is listening":"Runs on your computer";
  $("#heroMeta").textContent=live?"About ten minutes. Nothing to install, nothing to sign into. Claude writes follow-up questions as you go; files you add are read inside the page.":"About ten minutes. Runs entirely on your computer: nothing to install, nothing to sign into, nothing sent anywhere."}

/* ---------- events ---------- */
document.addEventListener("click",e=>{
  const t=e.target.closest("button,a");if(!t)return;
  if(t.id==="home"){show("home");return}
  if(t.dataset.go){if(S.view!=="home")show("home");return}
  if(t.dataset.fam){fam=t.dataset.fam;renderLib();return}
  if(t.dataset.book){openBook({...BY[t.dataset.book],lib:1});return}
  if(t.dataset.seminar){const s=t.dataset.seminar,p=S.dos.path[parseInt(s)];openBook(s.endsWith("r")?p.counter:p);return}
  const act=t.dataset.act;if(!act)return;
  if(act==="begin"){if(S.dos||Object.keys(S.a).length){const keep=S.offline;S=fresh();S.offline=keep;IMGS=[]}lastStep=-1;show("inq")}
  else if(act==="resume")show("dos");
  else if(act==="pick")pick(+t.dataset.i);
  else if(act==="pair"){const q=seq()[S.step],a=S.a[q.id]=S.a[q.id]||Array(q.opts.length).fill(null);a[+t.dataset.i]=+t.dataset.s;save();renderInq();if(a.every(x=>x!=null)){clearTimeout(pick.t);pick.t=setTimeout(()=>{if(seq()[S.step]?.id===q.id)next()},450)}}
  else if(act==="next")next();
  else if(act==="back"){if(S.step===0)show("home");else{S.step--;save();renderInq()}}
  else if(act==="end"){clearTimeout(pick.t);finish()}
  else if(act==="genre"){const i=+t.dataset.i,g=S.ev.g,k=g.indexOf(i);k>=0?g.splice(k,1):g.push(i);save();renderInq()}
  else if(act==="rmimg"){const x=IMGS.splice(+t.dataset.i,1)[0];if(x)URL.revokeObjectURL(x.url);S.ev.img="";S.ev.ph=aggPh();save();renderInq()}
  else if(act==="revise"){S.step=0;S.ai=[];S.aiDone=false;S.mode=null;show("inq")}
  else if(act==="restart"){S=fresh();IMGS=[];show("home")}
  else if(act==="copy"){const txt=listText(),fb=$("#copyFallback");Promise.resolve().then(()=>navigator.clipboard.writeText(txt)).then(()=>{t.textContent="Copied";setTimeout(()=>t.textContent="Copy the reading list",1800)}).catch(()=>{fb.hidden=false;fb.value=txt;fb.select()})}
  else if(act==="seminar"){$("#semStart").remove();$("#dform").hidden=false;say()}
});
document.addEventListener("input",e=>{
  const t=e.target;
  if(t.dataset.txt){S.a[t.dataset.txt]=t.value;const b=$("#nextBtn");if(b)b.innerHTML=(t.value.trim()?"Continue":"Skip")+' <span class="ar">→</span>';save()}
  else if(t.dataset.ev){S.ev[t.dataset.ev]=t.value;save()}
  else if(t.id==="libq")renderLib();
});
document.addEventListener("change",async e=>{
  const t=e.target;
  if(t.id==="offline"){S.offline=t.checked;save();renderInq()}
  if(t.id==="imgIn"){for(const f of [...t.files].slice(0,8-IMGS.length)){try{const blob=await shrink(f);IMGS.push({blob,url:URL.createObjectURL(blob),st:await imgStats(blob)})}catch(err){}}S.ev.img="";S.ev.ph=aggPh();save();renderInq()}
  if(t.id==="spIn"){const arr=[];for(const f of t.files){try{arr.push(JSON.parse(await f.text()))}catch(err){}}const sp=spotifyParse(arr);spMsg=sp?"":"Those files did not look like Spotify listening history. Look for files named StreamingHistory or YourLibrary inside the zip.";if(sp)S.ev.sp=sp;save();renderInq()}
});
function loadImg(b){return new Promise((res,rej)=>{const u=URL.createObjectURL(b),im=new Image();im.onload=()=>{res({im,w:im.naturalWidth,h:im.naturalHeight});setTimeout(()=>URL.revokeObjectURL(u),1000)};im.onerror=()=>rej(new Error("Could not read that image"));im.src=u})}
async function shrink(f){const {im:bmp0,w,h}=await loadImg(f);const bmp={width:w,height:h};const s=Math.min(1,1280/Math.max(bmp.width,bmp.height));const c=document.createElement("canvas");c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);c.getContext("2d").drawImage(bmp0,0,0,c.width,c.height);return await new Promise(r=>c.toBlob(r,"image/jpeg",.85))}
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&!$("#drawer").hidden){closeBook();return}
  if(S.view!=="inq"||busy||!$("#drawer").hidden)return;
  const tag=e.target.tagName;if(tag==="TEXTAREA"||tag==="INPUT")return;
  const q=seq()[S.step];if(!q)return;
  const i="abcdefghij".indexOf(e.key.toLowerCase()),d=+e.key;
  if(i>=0&&q.opts&&i<q.opts.length&&!["aiscale","scale","pairs"].includes(q.type)){e.preventDefault();pick(i)}
  else if(d>=1&&d<=5&&(q.type==="scale"||q.type==="aiscale")){e.preventDefault();pick(d-1)}
  else if(e.key==="Enter"&&tag!=="BUTTON"&&tag!=="A"){e.preventDefault();next()}
});
$("#dclose").addEventListener("click",closeBook);$("#veil").addEventListener("click",closeBook);
$("#dform").addEventListener("submit",e=>{e.preventDefault();const v=$("#dinput").value.trim();if(!v)return;$("#dinput").value="";say(v)});
$("#dinput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("#dform").requestSubmit()}});
addEventListener("claude:export",e=>{if(S.view==="dos"&&S.dos)e.detail.setRows("#pathlist",S.dos.path.map((p,n)=>{const w=item(p),c=p.counter?item(p.counter):null;return {"#":String(n+1),Role:ROLE[p.role],Title:w.t,Author:w.a,Year:w.y||"",Tradition:w.fam||"",Why:p.why,"Start with":p.start||"",Rival:c?`${c.t}, ${c.a}`:"","Why the rival":p.counter?.why||""}}))});

function drawHero(){const s=$("#heroAtlas");if(s&&S.view==="home"&&s.clientWidth!==heroW){heroW=s.clientWidth;atlas(s,{hero:1})}}
const ro=new ResizeObserver(()=>{drawHero();if(S.view==="dos")drawDos()});ro.observe(document.body);

/* ---------- boot ---------- */
document.querySelectorAll(".cols>div,.asks li").forEach((n,i)=>{n.classList.add("rv");n.style.transitionDelay=(i%4)*80+"ms";io.observe(n)});
document.querySelectorAll(".nW").forEach(n=>n.textContent=LIB.length);
document.querySelectorAll(".nF").forEach(n=>n.textContent=FAMS.length);
function start(data){
  if(data&&data.v===1)S=Object.assign(fresh(),data);
  else{try{const d=JSON.parse(localStorage.getItem(LS)||"null");if(d&&d.v===1)S=Object.assign(fresh(),d)}catch(e){}}
  if(S.view==="inq"&&!seq()[S.step])S.step=Math.max(0,seq().length-1);
  renderLib();setStatus();show(S.dos&&S.view==="dos"?"dos":S.view==="inq"?"inq":"home");
  window.claude?.hot?.snapshot?.(()=>S);
}
window.claude?.hot?.ready?window.claude.hot.ready(start):start(window.claude?.hot?.data??{});
(async()=>{try{if(window.claude?.use){const s=await window.claude.use("sample");if(s){sample=s;try{imgOK=!!(await s.limits())?.images}catch(e){imgOK=false}setStatus();if(S.view==="inq")renderInq();if(S.view==="dos")renderDos()}}}catch(e){}})();
}
