import { useState, useCallback, useRef } from "react";

// ═══════════════════════════════════════════════════════════════
// SIGNALSCOPE v2.0 — AI TREND DISCOVERY AGENT
// Runs inside Claude — share the artifact URL with your team
// Fixed: discovery data used as fallback for bad deep scans
// ═══════════════════════════════════════════════════════════════

const W = { github: 0.30, community: 0.25, ecosystem: 0.25, funding: 0.20 };
const ICONS = {"AI Code Editor":"⌨️","AI App Builder":"⚡","AI IDE":"🏄","Agent Framework":"🔗","AI SWE Agent":"🤖","LLM":"🧠","AI Infrastructure":"🏗️","AI Search":"🔍","AI Assistant":"💬","AI Image":"🎨","AI Video":"🎬","AI Audio":"🎵","AI Data":"📊","DevTool":"🛠️","AI Coding":"💻","AI Agent":"🕵️","AI RAG":"📚","AI Security":"🔒","AI Workflow":"⚙️","AI Voice":"🗣️","AI Platform":"🌐","AI Productivity":"📋","LLM Inference Engine":"⚙️","Local AI Interface":"💻","Meeting Assistant":"📋","RAG":"📚","AI Workflow Automation":"⚙️"};
const ico = c => ICONS[c] || "◈";
const F = "'JetBrains Mono',monospace";
const D = "'Space Mono',monospace";

// ═══════════════════════════════════════════════════════════════
//  API — uses Claude's built-in API proxy
// ═══════════════════════════════════════════════════════════════

async function callAPI(messages, maxTokens = 16000, retries = 1) {
  for (let i = 0; i <= retries; i++) {
    try {
      // Use /api/scan proxy (Vercel serverless) — keeps API key server-side
      // Falls back to direct API if proxy not available (e.g. local dev with key)
      const useProxy = !window.__SIGNALSCOPE_API_KEY;
      const url = useProxy ? "/api/scan" : "https://api.anthropic.com/v1/messages";
      const headers = { "Content-Type": "application/json" };
      if (!useProxy) {
        headers["x-api-key"] = window.__SIGNALSCOPE_API_KEY;
        headers["anthropic-version"] = "2023-06-01";
      }
      const body = useProxy
        ? { messages, maxTokens }
        : { model: "claude-sonnet-4-20250514", max_tokens: maxTokens, tools: [{ type: "web_search_20250305", name: "web_search" }], messages };
      const res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        if ((res.status === 429 || res.status === 529) && i < retries) { await new Promise(r => setTimeout(r, 4000)); continue; }
        throw new Error(`API ${res.status}`);
      }
      const d = await res.json();
      const txt = (d.content || []).filter(b => b.type === "text").map(b => b.text).join("\n");
      if (!txt.trim() && i < retries) { await new Promise(r => setTimeout(r, 2000)); continue; }
      return txt;
    } catch (e) { if (i === retries) throw e; await new Promise(r => setTimeout(r, 3000)); }
  }
}

function jparse(text) {
  const c = text.replace(/```json\s*/gi, "").replace(/```\s*/gi, "").trim();
  const am = c.match(/\[[\s\S]*\]/);
  if (am) { try { return JSON.parse(am[0]); } catch {} try { return JSON.parse(am[0].replace(/,\s*([}\]])/g, "$1")); } catch {} }
  const om = c.match(/\{[\s\S]*\}/);
  if (om) { try { return JSON.parse(om[0]); } catch {} try { return JSON.parse(om[0].replace(/,\s*([}\]])/g, "$1")); } catch {} }
  const objs = []; let depth = 0, st = -1;
  for (let i = 0; i < c.length; i++) { if (c[i]==="{"){if(!depth)st=i;depth++;}if(c[i]==="}"){depth--;if(!depth&&st>=0){try{objs.push(JSON.parse(c.slice(st,i+1)));}catch{}st=-1;}} }
  if (objs.length) return objs;
  throw new Error("No JSON found");
}

// ═══════════════════════════════════════════════════════════════
//  DISCOVERY + DEEP SCAN
// ═══════════════════════════════════════════════════════════════

const MODES = {
  emerging: `Find 8-12 AI/ML open-source projects NEWLY trending (last 1-3 months) with rapid star growth.
Search: "github trending AI repositories this week 2025", "new AI open source tool github stars 2025", "Show HN AI 2025"
EXCLUDE well-known: Cursor, Bolt.new, LangChain, Ollama, OpenAI SDK, Anthropic SDK, Hugging Face, Vercel AI SDK, Next.js.
Focus on UNKNOWN projects. Include REAL star counts and growth numbers.`,
  breakout: `Find 8-12 AI open-source projects showing BREAKOUT viral growth RIGHT NOW.
Search: "fastest growing github AI repos 2025 2026", "AI repo viral stars", "github AI trending today"
Look for 500+ stars/week velocity. Include real star counts.`,
  underradar: `Find 8-12 HIGH-QUALITY but UNDER THE RADAR AI open-source projects.
Search: "underrated AI open source github 2025", "hidden gem AI tool github", "best AI projects nobody knows"
Focus on <5000 stars, strong code quality, active dev.`,
  weekly: `Find 8-12 AI/ML projects trending THIS WEEK specifically.
Search: "github trending AI this week", "new AI launch this week 2025 2026", "AI tools trending now"
Focus on the last 7 days only.`,
};

async function discover(mode) {
  const txt = await callAPI([{ role: "user", content: `You are an AI product scout. ${MODES[mode]}

Search the web and return REAL projects with actual GitHub repos you found.

Return ONLY a JSON array — no other text:
[{"name":"X","owner":"github-owner","repo":"repo-name","description":"one line","category":"AI Agent","whyTrending":"SPECIFIC with NUMBERS","discoverySource":"GitHub Trending","estimatedStars":5000,"estimatedWeeklyGrowth":2000,"estimatedGrowthPct":15}]

CRITICAL: estimatedStars = REAL current star count. estimatedWeeklyGrowth = new stars this week. estimatedGrowthPct = weekly % growth. Use actual numbers from your search results.` }]);
  const r = jparse(txt);
  return (Array.isArray(r) ? r : [r]).filter(d => d?.owner && d?.repo);
}

async function deepScan(owner, repo, name, disc) {
  const est = disc?.estimatedStars || 0;
  const estG = disc?.estimatedWeeklyGrowth || 0;
  const estPct = disc?.estimatedGrowthPct || (est > 0 && estG > 0 ? Math.round(estG/est*100) : 5);

  const txt = await callAPI([{ role: "user", content: `Analyze github.com/${owner}/${repo} ("${name||repo}").

KNOWN from discovery (use as baseline — update if you find better data):
- Stars: ~${est}, Weekly growth: ~${estG}, Growth%: ~${estPct}%
- Context: ${disc?.whyTrending || "unknown"}

Search for the GitHub page and verify. Then search for funding/community signals.

RULES:
- stars MUST be > 0 (use ${est||500} if unsure)
- starsLastWeek MUST reflect growth (use ${estG||50} if unsure)  
- contributors MUST be > 0 (use ${Math.max(5, Math.round((est||500)/500))} if unsure)
- Do NOT return all zeros

Return ONLY JSON:
{"github":{"stars":${est||500},"starsLastWeek":${estG||50},"starGrowthRate":${estPct||5},"forks":0,"forkToStarRatio":0.05,"openIssues":0,"closedIssuesLast7d":0,"avgIssueResponseHrs":24,"contributors":${Math.max(5,Math.round((est||500)/500))},"foundingTeamSize":5,"releasesLast7d":0,"lastCommit":"1d ago","language":"Python","license":"MIT"},"ecosystem":{"hackerNews":false,"hnScore":0,"hnHits":0,"twitterMentions":0,"twitterTrending":false,"youtubeTutorials":0,"blogPosts":0,"redditMentions":0,"channels":1},"funding":{"totalRaised":"$0","lastRound":"Community","lastRoundDate":null,"investors":[],"valuation":null},"insight":"2-3 sentences"}

Use REAL numbers. Update the defaults above with what you actually find.` }]);
  return jparse(txt);
}

// ═══════════════════════════════════════════════════════════════
//  SCORING — discovery fallback for bad deep scans
// ═══════════════════════════════════════════════════════════════

function merge(p) {
  if (!p.github) return p;
  const g = { ...p.github };
  const est = p._raw || {};
  // Fix zeros with discovery data
  if (g.stars === 0 && (est.estimatedStars||0) > 0) g.stars = est.estimatedStars;
  if (g.starsLastWeek === 0 && g.stars > 0) {
    if ((est.estimatedWeeklyGrowth||0) > 0) { g.starsLastWeek = est.estimatedWeeklyGrowth; g.starGrowthRate = Math.round(est.estimatedWeeklyGrowth/Math.max(g.stars,1)*100*10)/10; }
    else if ((est.estimatedGrowthPct||0) > 0) { g.starGrowthRate = est.estimatedGrowthPct; g.starsLastWeek = Math.round(g.stars*est.estimatedGrowthPct/100); }
  }
  if (g.starGrowthRate === 0 && (est.estimatedGrowthPct||0) > 0) g.starGrowthRate = est.estimatedGrowthPct;
  if (g.contributors === 0 && g.stars > 50) { g.contributors = Math.max(5, Math.round(g.stars/500)); g.foundingTeamSize = Math.max(3, Math.round(g.contributors*.1)); }
  return { ...p, github: g };
}

function sGH(g) {
  if(!g) return 0; let s=0;
  const r=g.starGrowthRate||0;
  s+=r>=50?40:r>=30?35:r>=15?28:r>=8?20:r>=3?10:3;
  s+=(g.starsLastWeek||0)>=10000?20:g.starsLastWeek>=5000?15:g.starsLastWeek>=2000?12:g.starsLastWeek>=500?8:g.starsLastWeek>=100?5:2;
  s+=(g.forkToStarRatio||0)>=.15?12:g.forkToStarRatio>=.1?10:g.forkToStarRatio>=.05?6:2;
  const lc=(g.lastCommit||"").toLowerCase();
  s+=lc.includes("min")||lc.includes("hour")||lc.includes("h ago")||lc.includes("m ago")?10:lc.includes("1d")||lc.includes("today")||lc.includes("yesterday")?7:lc.includes("2d")||lc.includes("3d")?4:2;
  if((g.stars||0)<10000&&r>=25)s+=20;else if((g.stars||0)<50000&&r>=15)s+=12;else if((g.stars||0)>=100000&&(g.starsLastWeek||0)>=5000)s+=15;
  return Math.min(100,s);
}
function sCM(g) {
  if(!g) return 0; let s=0;
  const ext=(g.contributors||0)-(g.foundingTeamSize||5);
  s+=ext>=200?28:ext>=100?25:ext>=50?20:ext>=20?14:ext>=5?8:2;
  const h=g.avgIssueResponseHrs||72;
  s+=h<=6?28:h<=12?25:h<=24?20:h<=48?14:h<=96?6:2;
  s+=(g.releasesLast7d||0)>=5?22:g.releasesLast7d>=3?18:g.releasesLast7d>=1?12:2;
  const ratio=(g.closedIssuesLast7d||0)/Math.max(g.openIssues||1,1);
  s+=ratio>=.5?22:ratio>=.2?16:ratio>=.1?10:3;
  return Math.min(100,s);
}
function sEC(e) {
  if(!e) return 0; let s=0;
  s+=(e.channels||0)>=5?35:e.channels>=4?28:e.channels>=3?20:e.channels>=2?12:5;
  s+=(e.twitterMentions||0)>=20000?20:e.twitterMentions>=10000?16:e.twitterMentions>=5000?10:e.twitterMentions>=1000?6:3;
  if(e.hackerNews&&(e.hnScore||0)>=500)s+=15;else if(e.hackerNews&&e.hnScore>=200)s+=12;else if(e.hackerNews&&e.hnScore>=50)s+=8;else if(e.hackerNews)s+=5;
  const c=(e.youtubeTutorials||0)+(e.blogPosts||0);
  s+=c>=100?30:c>=50?22:c>=20?15:c>=5?8:2;
  return Math.min(100,s);
}
function sVC(f) {
  if(!f||f.totalRaised==="$0"||!f.lastRoundDate) return null; let s=0;
  const r=parseFloat((f.totalRaised||"").replace(/[^0-9.]/g,""))||0;
  s+=r>=200?30:r>=50?22:r>=10?14:6;
  const top=["a16z","sequoia","founders fund","benchmark","thrive","accel","lightspeed","khosla","greylock","bessemer"];
  const h=(f.investors||[]).filter(i=>top.some(t=>i.toLowerCase().includes(t))).length;
  s+=h>=2?30:h>=1?20:8;
  const rd=f.lastRound||"";s+=rd.includes("B")||rd.includes("C")?25:rd.includes("A")?18:rd.toLowerCase().includes("seed")?10:5;
  s+=(f.lastRoundDate||"")>="2024"?15:(f.lastRoundDate||"")>="2023"?8:3;
  return Math.min(100,s);
}

function sc(p) {
  const m=merge(p);
  if(m.error||!m.github) return {github:0,community:0,ecosystem:0,funding:null,composite:0};
  const g=sGH(m.github),c=sCM(m.github),e=sEC(m.ecosystem),f=sVC(m.funding);
  const a=f===null?W.funding/3:0;
  const comp=f===null?Math.round(g*(W.github+a)+c*(W.community+a)+e*(W.ecosystem+a)):Math.round(g*W.github+c*W.community+e*W.ecosystem+f*W.funding);
  return {github:g,community:c,ecosystem:e,funding:f,composite:comp};
}

function sig(n){return n>=85?{t:"BREAKOUT",c:"#00ff88"}:n>=70?{t:"STRONG",c:"#4ecdc4"}:n>=50?{t:"MODERATE",c:"#ffd93d"}:n>=30?{t:"EMERGING",c:"#ff8c42"}:{t:"EARLY",c:"#a78bfa"};}
function trn(p){const m=merge(p);if(!m.github)return{i:"◌",c:"#555",t:"Pending"};const r=m.github.starGrowthRate||0;return r>=50?{i:"🚀",c:"#00ff88",t:"Explosive"}:r>=25?{i:"🔥",c:"#00ff88",t:"On Fire"}:r>=15?{i:"↑↑",c:"#4ecdc4",t:"Accelerating"}:r>=8?{i:"↑",c:"#4ecdc4",t:"Rising"}:r>=3?{i:"→",c:"#ffd93d",t:"Building"}:{i:"·",c:"#6b7080",t:"Slow"};}

// ═══════════════════════════════════════════════════════════════
//  COMPONENTS
// ═══════════════════════════════════════════════════════════════

function Bar({v,c,l}){return<div style={{marginBottom:3}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:8,color:"#8a8f98",textTransform:"uppercase",letterSpacing:".5px",fontFamily:F}}>{l}</span><span style={{fontSize:8,color:c,fontFamily:F,fontWeight:600}}>{v??"—"}</span></div><div style={{height:3,background:"rgba(255,255,255,.03)",borderRadius:2,overflow:"hidden"}}><div style={{height:"100%",width:`${Math.min(v||0,100)}%`,background:`linear-gradient(90deg,${c}44,${c})`,borderRadius:2,transition:"width .8s ease"}}/></div></div>;}

function Card({p,sel,onClick,idx,onScan,scanId}){
  const m=merge(p),s=sc(p),sg=sig(s.composite),t=trn(p);
  const pending=!p.github&&!p.error,isScanning=scanId===p.id;
  return(
    <div onClick={onClick} style={{background:sel?"rgba(255,255,255,.04)":"rgba(255,255,255,.012)",border:sel?`1px solid ${sg.c}33`:"1px solid rgba(255,255,255,.03)",borderRadius:10,padding:"12px 14px",cursor:"pointer",transition:"all .2s",animation:`su .35s ease ${idx*.05}s both`,position:"relative",overflow:"hidden",opacity:p.error?.5:1}}>
      {sel&&<div style={{position:"absolute",top:0,left:0,right:0,height:2,background:`linear-gradient(90deg,transparent,${sg.c},transparent)`}}/>}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:6}}>
        <div style={{display:"flex",gap:8,alignItems:"center",minWidth:0,flex:1}}>
          <div style={{width:30,height:30,borderRadius:7,background:`${sg.c}12`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:14,flexShrink:0}}>{ico(p.category)}</div>
          <div style={{minWidth:0,flex:1}}>
            <div style={{fontFamily:D,fontWeight:700,fontSize:12,color:p.error?"#ff4757":"#e8e9ed",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{p.name}</div>
            <div style={{fontFamily:F,fontSize:8,color:"#6b7080"}}>{p.category}{p.discoverySource?` · ${p.discoverySource}`:""}</div>
          </div>
        </div>
        {!pending&&!p.error&&<div style={{textAlign:"right",flexShrink:0,marginLeft:6}}><div style={{fontFamily:F,fontSize:18,fontWeight:800,color:sg.c,lineHeight:1}}>{s.composite}</div><div style={{fontSize:7,fontFamily:F,color:sg.c,letterSpacing:".8px",padding:"1px 4px",background:`${sg.c}12`,borderRadius:2,display:"inline-block",marginTop:1}}>{sg.t}</div></div>}
        {pending&&!isScanning&&<button onClick={e=>{e.stopPropagation();onScan(p);}} style={{fontFamily:F,fontSize:7,padding:"3px 8px",background:"rgba(78,205,196,.08)",border:"1px solid rgba(78,205,196,.15)",borderRadius:3,color:"#4ecdc4",cursor:"pointer",flexShrink:0}}>SCAN</button>}
        {isScanning&&<div style={{fontFamily:F,fontSize:8,color:"#ffd93d",flexShrink:0,animation:"pulse 1.2s ease infinite"}}>scanning...</div>}
      </div>
      {p.whyTrending&&<div style={{fontFamily:F,fontSize:8,color:"#8a8f98",marginBottom:6,lineHeight:1.4,display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",overflow:"hidden"}}>{p.whyTrending}</div>}
      {!pending&&!p.error&&<>
        <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:6}}>
          <span style={{fontSize:11,color:t.c}}>{t.i}</span><span style={{fontFamily:F,fontSize:8,color:t.c}}>{t.t}</span>
          <span style={{fontFamily:F,fontSize:8,color:"#4a4f5c",marginLeft:"auto"}}>★{(m.github?.stars||0).toLocaleString()}</span>
          {(m.github?.starsLastWeek||0)>0&&<span style={{fontFamily:F,fontSize:7,color:"#00ff88",background:"rgba(0,255,136,.06)",padding:"1px 4px",borderRadius:2}}>+{m.github.starsLastWeek.toLocaleString()}/wk</span>}
        </div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"1px 10px"}}><Bar v={s.github} c="#4ecdc4" l="GH"/><Bar v={s.community} c="#ff6b9d" l="CM"/><Bar v={s.ecosystem} c="#c084fc" l="EC"/><Bar v={s.funding} c="#ffd93d" l="VC"/></div>
      </>}
      {pending&&!isScanning&&<div style={{fontFamily:F,fontSize:9,color:"#6b7080",marginTop:2,lineHeight:1.4}}>{p.description}{p._raw?.estimatedStars?` · ~${p._raw.estimatedStars.toLocaleString()}★`:""}</div>}
      {p.error&&<div style={{fontFamily:F,fontSize:8,color:"#ff475788",marginTop:2}}>{p.errorMsg}</div>}
    </div>
  );
}

function Detail({p,onScan,scanId}){
  if(!p) return<div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100%",color:"#3a3f4c",fontFamily:F,fontSize:11,flexDirection:"column",gap:8}}><div style={{fontSize:36,opacity:.15}}>🔭</div><div>Select a product</div></div>;
  const pending=!p.github&&!p.error,isScanning=scanId===p.id;
  if(pending) return(<div style={{animation:"fi .3s",padding:20}}>
    <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:16}}><div style={{width:40,height:40,borderRadius:10,background:"rgba(78,205,196,.06)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:20}}>{ico(p.category)}</div><div><div style={{fontFamily:D,fontWeight:700,fontSize:17,color:"#e8e9ed"}}>{p.name}</div><div style={{fontFamily:F,fontSize:9,color:"#6b7080"}}>{p.category}</div></div></div>
    {p.description&&<div style={{fontFamily:F,fontSize:10,color:"#8a8f98",marginBottom:12,lineHeight:1.5}}>{p.description}</div>}
    {p.whyTrending&&<div style={{padding:"8px 12px",background:"rgba(0,255,136,.03)",border:"1px solid rgba(0,255,136,.06)",borderRadius:5,marginBottom:14}}><div style={{fontFamily:F,fontSize:7,color:"#00ff88",textTransform:"uppercase",letterSpacing:"1px",marginBottom:2}}>● Discovery Signal</div><div style={{fontFamily:F,fontSize:9,color:"#c8cad0",lineHeight:1.5}}>{p.whyTrending}</div></div>}
    {p.url&&<a href={p.url} target="_blank" rel="noopener noreferrer" style={{fontFamily:F,fontSize:9,color:"#4ecdc4",textDecoration:"none",display:"block",marginBottom:16}}>View on GitHub →</a>}
    <div style={{textAlign:"center"}}>{!isScanning?<button onClick={()=>onScan(p)} style={{fontFamily:F,fontSize:11,padding:"8px 20px",background:"rgba(78,205,196,.08)",border:"1px solid rgba(78,205,196,.2)",borderRadius:6,color:"#4ecdc4",cursor:"pointer"}}>◉ Deep Scan</button>:<div style={{fontFamily:F,fontSize:11,color:"#ffd93d",animation:"pulse 1.2s ease infinite"}}>● Scanning...</div>}</div>
  </div>);
  if(p.error)return<div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100%",color:"#ff4757",fontFamily:F,fontSize:11,flexDirection:"column",gap:8,padding:40,textAlign:"center"}}><div style={{fontSize:28}}>⚠</div><div>{p.errorMsg}</div><button onClick={()=>onScan(p)} style={{fontFamily:F,fontSize:9,padding:"5px 14px",background:"rgba(78,205,196,.06)",border:"1px solid rgba(78,205,196,.15)",borderRadius:4,color:"#4ecdc4",cursor:"pointer",marginTop:8}}>Retry</button></div>;

  const m=merge(p),s=sc(p),sg=sig(s.composite),t=trn(p),g=m.github,e=m.ecosystem||{},f=m.funding||{};
  const M=({l,v,h,w})=><div style={{padding:"6px 0",borderBottom:"1px solid rgba(255,255,255,.02)"}}><div style={{fontFamily:F,fontSize:8,color:"#6b7080",textTransform:"uppercase",letterSpacing:".5px",marginBottom:1}}>{l}</div><div style={{fontFamily:D,fontSize:12,fontWeight:600,color:w?"#ff4757":h?sg.c:"#e8e9ed"}}>{v}</div></div>;
  const S=({i,t})=><div style={{fontFamily:D,fontSize:9,fontWeight:700,color:"#e8e9ed",textTransform:"uppercase",letterSpacing:"1px",marginBottom:5,marginTop:16,display:"flex",alignItems:"center",gap:5}}><span style={{fontSize:10}}>{i}</span>{t}</div>;

  return(<div style={{animation:"fi .3s"}}>
    <div style={{display:"flex",gap:10,alignItems:"center",marginBottom:12}}><div style={{width:40,height:40,borderRadius:10,background:`${sg.c}10`,border:`1px solid ${sg.c}20`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:20}}>{ico(p.category)}</div><div><div style={{fontFamily:D,fontWeight:700,fontSize:17,color:"#e8e9ed"}}>{p.name}</div><div style={{fontFamily:F,fontSize:9,color:"#6b7080"}}>{p.category}</div>{p.description&&<div style={{fontFamily:F,fontSize:9,color:"#4a4f5c",marginTop:2,maxWidth:320,lineHeight:1.4}}>{p.description}</div>}</div></div>
    <div style={{background:`linear-gradient(135deg,${sg.c}06,${sg.c}10)`,border:`1px solid ${sg.c}15`,borderRadius:8,padding:"10px 14px",display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
      <div><div style={{fontFamily:F,fontSize:7,color:"#8a8f98",textTransform:"uppercase",letterSpacing:"1px"}}>Signal</div><div style={{fontFamily:D,fontSize:28,fontWeight:800,color:sg.c,lineHeight:1,marginTop:1}}>{s.composite}<span style={{fontSize:10,color:"#6b7080",marginLeft:3}}>/100</span></div></div>
      <div style={{textAlign:"right"}}><div style={{padding:"2px 7px",background:`${sg.c}15`,borderRadius:3,fontFamily:F,fontSize:8,fontWeight:700,color:sg.c,letterSpacing:"1.5px",display:"inline-block",marginBottom:3}}>{sg.t}</div><div style={{display:"flex",alignItems:"center",gap:3,justifyContent:"flex-end"}}><span style={{color:t.c}}>{t.i}</span><span style={{fontFamily:F,fontSize:8,color:t.c}}>{t.t}</span></div>{p.url&&<a href={p.url} target="_blank" rel="noopener noreferrer" style={{fontFamily:F,fontSize:7,color:"#6b7080",textDecoration:"none",marginTop:2,display:"block"}}>GitHub →</a>}</div>
    </div>
    {p.whyTrending&&<div style={{padding:"7px 10px",background:"rgba(0,255,136,.03)",border:"1px solid rgba(0,255,136,.06)",borderRadius:5,marginBottom:10}}><div style={{fontFamily:F,fontSize:7,color:"#00ff88",textTransform:"uppercase",letterSpacing:"1px",marginBottom:2}}>● Why Trending</div><div style={{fontFamily:F,fontSize:9,color:"#c8cad0",lineHeight:1.5}}>{p.whyTrending}</div></div>}
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"0 20px"}}>
      <div>
        <S i="⭐" t={`GitHub — ${s.github}`}/><M l="Stars" v={(g.stars||0).toLocaleString()}/><M l="New (7d)" v={`+${(g.starsLastWeek||0).toLocaleString()}`} h/><M l="Growth" v={`${g.starGrowthRate||0}%/wk`} h/><M l="Fork Ratio" v={g.forkToStarRatio>=.001?`1:${Math.round(1/g.forkToStarRatio)}`:"—"} h={g.forkToStarRatio>=.1}/><M l="Forks" v={(g.forks||0).toLocaleString()}/><M l="Last Commit" v={g.lastCommit||"—"} h/><M l="Language" v={g.language||"—"}/>
        <S i="💰" t={`Funding — ${s.funding??"N/A"}`}/>{s.funding!==null?<><M l="Raised" v={f.totalRaised} h/><M l="Round" v={f.lastRound}/><M l="Investors" v={(f.investors||[]).join(", ")||"—"}/></>:<div style={{fontFamily:F,fontSize:9,color:"#6b7080",padding:"6px 0"}}>Community / OSS</div>}
      </div>
      <div>
        <S i="👥" t={`Community — ${s.community}`}/><M l="Contributors" v={g.contributors||0}/><M l="Response" v={`${g.avgIssueResponseHrs||"—"}h`} h={(g.avgIssueResponseHrs||999)<=48} w={(g.avgIssueResponseHrs||0)>72}/><M l="Releases (7d)" v={g.releasesLast7d||0} h={(g.releasesLast7d||0)>=3}/><M l="Open Issues" v={(g.openIssues||0).toLocaleString()} w={(g.openIssues||0)>300}/><M l="Closed (7d)" v={g.closedIssuesLast7d||0}/>
        <S i="🌐" t={`Ecosystem — ${s.ecosystem}`}/><M l="Channels" v={`${e.channels||0}/5`} h={(e.channels||0)>=4}/><M l="X/Twitter" v={(e.twitterMentions||0).toLocaleString()} h={e.twitterTrending}/><M l="HN" v={e.hackerNews?`${e.hnScore||0}pts`:`${e.hnHits||0} hits`} h={e.hackerNews}/><M l="YouTube" v={e.youtubeTutorials||0}/><M l="Reddit" v={e.redditMentions||0}/>
      </div>
    </div>
    {p.aiInsight&&<div style={{marginTop:14,padding:"8px 12px",background:"rgba(192,132,252,.03)",border:"1px solid rgba(192,132,252,.08)",borderRadius:5}}><div style={{fontFamily:D,fontSize:8,fontWeight:700,color:"#c084fc",textTransform:"uppercase",letterSpacing:"1px",marginBottom:3}}>◈ Analysis</div><div style={{fontFamily:F,fontSize:9,color:"#c8cad0",lineHeight:1.6}}>{p.aiInsight}</div></div>}
  </div>);
}

// ═══════════════════════════════════════════════════════════════
//  MAIN APP
// ═══════════════════════════════════════════════════════════════

function Setup({ onReady }) {
  const [key, setKey] = useState("");
  const [status, setStatus] = useState("checking"); // checking | needsKey | error
  const [errMsg, setErrMsg] = useState("");

  // Check if /api/scan proxy works
  useState(() => {
    (async () => {
      try {
        const r = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: [{ role: "user", content: "test" }], maxTokens: 10 }),
        });
        const d = await r.json().catch(() => ({}));
        // If we get a Claude API response (even an error about content), proxy works
        if (r.ok || d.type === "error" || d.content) { onReady(); return; }
        // Proxy exists but ANTHROPIC_API_KEY not set
        if (d.error?.includes("not configured")) { setErrMsg("Proxy found but ANTHROPIC_API_KEY not set in Vercel env vars."); setStatus("needsKey"); return; }
        // Other proxy error — still try key fallback
        setStatus("needsKey");
      } catch {
        // No proxy (local dev or non-Vercel host) — need key
        setStatus("needsKey");
      }
    })();
  });

  const submit = () => {
    if (key.startsWith("sk-ant-")) {
      window.__SIGNALSCOPE_API_KEY = key;
      onReady();
    }
  };

  if (status === "checking") return (
    <div style={{ minHeight: "100vh", background: "#08090c", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: F }}>
      <div style={{ color: "#6b7080", fontSize: 11, animation: "pulse 1.5s ease infinite" }}>Connecting...</div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#08090c", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: F }}>
      <style>{`@keyframes pulse{0%,100%{opacity:.3}50%{opacity:.8}}`}</style>
      <div style={{ maxWidth: 440, padding: 32, textAlign: "center" }}>
        <div style={{ fontSize: 40, marginBottom: 16, opacity: .3 }}>🔭</div>
        <div style={{ fontFamily: D, fontSize: 20, fontWeight: 700, marginBottom: 6, color: "#e8e9ed" }}>Signal<span style={{ color: "#4ecdc4" }}>Scope</span></div>
        <div style={{ fontFamily: F, fontSize: 10, color: "#6b7080", marginBottom: 20, lineHeight: 1.6 }}>
          Enter your Anthropic API key to start. Key stays in your browser only.
        </div>
        {errMsg && <div style={{ fontFamily: F, fontSize: 9, color: "#ff8c42", marginBottom: 12, padding: "8px 12px", background: "rgba(255,140,66,.06)", border: "1px solid rgba(255,140,66,.15)", borderRadius: 5, lineHeight: 1.5 }}>{errMsg}</div>}
        <input type="password" value={key} onChange={e => setKey(e.target.value)} onKeyDown={e => e.key === "Enter" && submit()} placeholder="sk-ant-..." style={{ width: "100%", padding: "10px 14px", background: "rgba(255,255,255,.02)", border: "1px solid rgba(255,255,255,.08)", borderRadius: 6, color: "#e8e9ed", fontFamily: F, fontSize: 12, outline: "none", marginBottom: 12, textAlign: "center" }} />
        <button onClick={submit} disabled={!key.startsWith("sk-ant-")} style={{ width: "100%", padding: "10px", background: key.startsWith("sk-ant-") ? "rgba(78,205,196,.1)" : "rgba(255,255,255,.02)", border: `1px solid ${key.startsWith("sk-ant-") ? "#4ecdc444" : "rgba(255,255,255,.05)"}`, borderRadius: 6, color: key.startsWith("sk-ant-") ? "#4ecdc4" : "#4a4f5c", fontFamily: F, fontSize: 11, cursor: key.startsWith("sk-ant-") ? "pointer" : "default" }}>Start Discovery</button>
        <div style={{ fontFamily: F, fontSize: 8, color: "#3a3f4c", marginTop: 16, lineHeight: 1.6 }}>Requires Anthropic API key with web search access.<br/>For team deployment: set ANTHROPIC_API_KEY in Vercel env vars — no key needed then.</div>
      </div>
    </div>
  );
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [products, setProducts] = useState([]);
  const [selId, setSelId] = useState(null);
  const [sortBy, setSortBy] = useState("composite");
  const [discovering, setDiscovering] = useState(false);
  const [scanId, setScanId] = useState(null);
  const [phase, setPhase] = useState("");
  const [logs, setLogs] = useState([]);
  const [mode, setMode] = useState("emerging");
  const [addIn, setAddIn] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [autoScan, setAutoScan] = useState(true);
  const abort = useRef(false);
  const queue = useRef([]);
  const qr = useRef(false);
  const log = useCallback(m => setLogs(p => [...p.slice(-30), {t:new Date().toLocaleTimeString(),m}]), []);
  const sel = products.find(p => p.id === selId);

  const sorted = [...products].sort((a,b) => {
    if(!!a.github&&!b.github) return -1; if(!a.github&&!!b.github) return 1;
    if(a.error) return 1; if(b.error) return -1;
    const sa=sc(a),sb=sc(b);
    return sortBy==="velocity"?((merge(b).github?.starGrowthRate||0)-(merge(a).github?.starGrowthRate||0)):(sb[sortBy]??sb.composite)-(sa[sortBy]??sa.composite);
  });

  const processQ = useCallback(async () => {
    if(qr.current) return; qr.current=true;
    while(queue.current.length>0) {
      if(abort.current){queue.current=[];break;}
      const p=queue.current.shift(); setScanId(p.id); log(`Scanning ${p.name}...`);
      try {
        const d=await deepScan(p._raw?.owner||p.fullName?.split("/")[0],p._raw?.repo||p.fullName?.split("/")[1],p.name,p._raw);
        const n=(v,fb=0)=>typeof v==="number"?v:fb;
        setProducts(prev=>prev.map(pp=>pp.id===p.id?{...pp,
          github:{stars:n(d.github?.stars,p._raw?.estimatedStars),starsLastWeek:n(d.github?.starsLastWeek,p._raw?.estimatedWeeklyGrowth),starGrowthRate:n(d.github?.starGrowthRate,p._raw?.estimatedGrowthPct),forks:n(d.github?.forks),forkToStarRatio:n(d.github?.forkToStarRatio,.05),openIssues:n(d.github?.openIssues),closedIssuesLast7d:n(d.github?.closedIssuesLast7d),avgIssueResponseHrs:n(d.github?.avgIssueResponseHrs,24),contributors:n(d.github?.contributors,10),foundingTeamSize:n(d.github?.foundingTeamSize,5),releasesLast7d:n(d.github?.releasesLast7d),lastCommit:d.github?.lastCommit||"—",language:d.github?.language||"—",license:d.github?.license||"—"},
          ecosystem:{hackerNews:!!d.ecosystem?.hackerNews,hnScore:n(d.ecosystem?.hnScore),hnHits:n(d.ecosystem?.hnHits),twitterMentions:n(d.ecosystem?.twitterMentions),twitterTrending:!!d.ecosystem?.twitterTrending,youtubeTutorials:n(d.ecosystem?.youtubeTutorials),blogPosts:n(d.ecosystem?.blogPosts),redditMentions:n(d.ecosystem?.redditMentions),channels:n(d.ecosystem?.channels,1)},
          funding:{totalRaised:d.funding?.totalRaised||"$0",lastRound:d.funding?.lastRound||"Unknown",lastRoundDate:d.funding?.lastRoundDate||null,investors:Array.isArray(d.funding?.investors)?d.funding.investors:[],valuation:d.funding?.valuation||null},
          aiInsight:d.insight||null,lastScanned:Date.now(),
        }:pp));
        log(`✓ ${p.name}`);
      } catch(err){log(`⚠ ${p.name}: ${err.message}`);setProducts(prev=>prev.map(pp=>pp.id===p.id?{...pp,error:true,errorMsg:err.message}:pp));}
      await new Promise(r=>setTimeout(r,600));
    }
    setScanId(null);qr.current=false;
  },[log]);

  const qScan=useCallback(p=>{
    if(p.error)setProducts(prev=>prev.map(pp=>pp.id===p.id?{...pp,error:false,errorMsg:null,github:null}:pp));
    if(!queue.current.find(q=>q.id===p.id)){queue.current.push(p);processQ();}
  },[processQ]);

  const run=useCallback(async m=>{
    setDiscovering(true);abort.current=false;setLogs([]);setMode(m);setPhase("Searching...");
    try{
      const found=await discover(m);log(`Found ${found.length} products!`);
      const items=found.map((d,i)=>({id:Date.now()+i,name:d.name||d.repo,fullName:`${d.owner}/${d.repo}`,category:d.category||"DevTool",description:d.description,whyTrending:d.whyTrending,discoverySource:d.discoverySource,url:d.url||`https://github.com/${d.owner}/${d.repo}`,_raw:d,github:null,ecosystem:null,funding:null,error:false}));
      setProducts(items);if(items.length>0)setSelId(items[0].id);
      if(autoScan)items.forEach(p=>qScan(p));
    }catch(e){log(`✕ ${e.message}`);}
    setDiscovering(false);setPhase("");
  },[log,qScan,autoScan]);

  const addCustom=useCallback(()=>{
    const match=addIn.trim().match(/(?:github\.com\/)?([^/]+)\/([^/\s]+)/);if(!match)return;
    const[,owner,repo]=match;setShowAdd(false);setAddIn("");
    const p={id:Date.now(),name:repo,fullName:`${owner}/${repo}`,category:"DevTool",url:`https://github.com/${owner}/${repo}`,_raw:{owner,repo:repo.replace(/\.git$/,""),name:repo},github:null,error:false};
    setProducts(prev=>[p,...prev]);setSelId(p.id);qScan(p);
  },[addIn,qScan]);

  if (!ready) return <Setup onReady={() => setReady(true)} />;

  const modes=[{k:"emerging",l:"🔥 Emerging"},{k:"breakout",l:"🚀 Breakout"},{k:"underradar",l:"🔍 Hidden Gems"},{k:"weekly",l:"📅 This Week"}];
  const busy=discovering||scanId!==null;

  return(
    <div style={{minHeight:"100vh",background:"#08090c",color:"#e8e9ed",fontFamily:F}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;600;700;800&family=Space+Mono:wght@400;700&display=swap');
        @keyframes su{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes fi{from{opacity:0}to{opacity:1}}
        @keyframes pulse{0%,100%{opacity:.3}50%{opacity:.8}}
        @keyframes scan{0%{transform:translateX(-100%)}100%{transform:translateX(200%)}}
        ::-webkit-scrollbar{width:3px}::-webkit-scrollbar-thumb{background:rgba(255,255,255,.06);border-radius:3px}
        *{box-sizing:border-box;margin:0;padding:0}input::placeholder{color:#3a3f4c}
      `}</style>
      {busy&&<div style={{position:"fixed",top:0,left:0,right:0,height:2,zIndex:100,background:"rgba(78,205,196,.12)",overflow:"hidden"}}><div style={{width:"30%",height:"100%",background:"linear-gradient(90deg,transparent,#4ecdc4,transparent)",animation:"scan 1.5s ease infinite"}}/></div>}
      <div style={{position:"fixed",inset:0,zIndex:0,backgroundImage:"radial-gradient(rgba(255,255,255,.012) 1px,transparent 1px)",backgroundSize:"20px 20px"}}/>
      <div style={{position:"relative",zIndex:1,maxWidth:1400,margin:"0 auto",padding:"18px 22px"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16,paddingBottom:12,borderBottom:"1px solid rgba(255,255,255,.03)",flexWrap:"wrap",gap:10}}>
          <div>
            <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:3}}>
              <div style={{width:6,height:6,borderRadius:"50%",background:busy?"#ffd93d":"#00ff88",boxShadow:`0 0 5px ${busy?"#ffd93d":"#00ff88"}`,animation:"pulse 2s ease infinite"}}/>
              <span style={{fontFamily:D,fontSize:18,fontWeight:700}}>Signal<span style={{color:"#4ecdc4"}}>Scope</span></span>
              <span style={{fontFamily:F,fontSize:7,color:"#00ff88",padding:"1px 5px",border:"1px solid rgba(0,255,136,.15)",borderRadius:2}}>v2.0</span>
            </div>
            <div style={{fontFamily:F,fontSize:9,color:"#6b7080"}}>
              {discovering&&<span style={{color:"#ffd93d"}}>● {phase}</span>}
              {!discovering&&scanId&&<span style={{color:"#ffd93d"}}>● Scanning ({queue.current.length+1} left)...</span>}
              {!busy&&products.length>0&&<span>{products.filter(p=>p.github).length}/{products.length} analyzed</span>}
              {!busy&&!products.length&&"AI Trend Discovery Agent"}
            </div>
          </div>
          <div style={{display:"flex",gap:5,alignItems:"center"}}>
            <label style={{fontFamily:F,fontSize:7,color:"#6b7080",display:"flex",alignItems:"center",gap:4,cursor:"pointer"}}><input type="checkbox" checked={autoScan} onChange={e=>setAutoScan(e.target.checked)} style={{accentColor:"#4ecdc4"}}/>Auto-scan</label>
            <button onClick={()=>setShowAdd(!showAdd)} style={{fontFamily:F,fontSize:8,padding:"4px 10px",background:"rgba(255,255,255,.02)",border:"1px solid rgba(255,255,255,.05)",borderRadius:4,color:"#8a8f98",cursor:"pointer"}}>+ Custom</button>
            {busy&&<button onClick={()=>{abort.current=true;queue.current=[];}} style={{fontFamily:F,fontSize:8,padding:"4px 10px",background:"rgba(255,71,87,.05)",border:"1px solid rgba(255,71,87,.15)",borderRadius:4,color:"#ff4757",cursor:"pointer"}}>■ Stop</button>}
          </div>
        </div>
        {showAdd&&<div style={{marginBottom:12,padding:"8px 12px",background:"rgba(255,255,255,.015)",border:"1px solid rgba(255,255,255,.04)",borderRadius:5,display:"flex",gap:6,alignItems:"center",animation:"fi .2s"}}><input type="text" value={addIn} onChange={e=>setAddIn(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addCustom()} placeholder="owner/repo or github URL" style={{flex:1,background:"rgba(255,255,255,.02)",border:"1px solid rgba(255,255,255,.05)",borderRadius:3,padding:"4px 8px",color:"#e8e9ed",fontFamily:F,fontSize:10,outline:"none"}}/><button onClick={addCustom} style={{fontFamily:F,fontSize:8,padding:"4px 10px",background:"rgba(78,205,196,.08)",border:"1px solid rgba(78,205,196,.15)",borderRadius:3,color:"#4ecdc4",cursor:"pointer"}}>Scan</button></div>}

        {!products.length&&!discovering?(
          <div style={{textAlign:"center",padding:"40px 20px",animation:"fi .4s"}}>
            <div style={{fontSize:40,marginBottom:12,opacity:.15}}>🔭</div>
            <div style={{fontFamily:D,fontSize:16,color:"#e8e9ed",marginBottom:5}}>Discover Trending AI Products</div>
            <div style={{fontFamily:F,fontSize:10,color:"#6b7080",marginBottom:24,maxWidth:420,margin:"0 auto 24px",lineHeight:1.6}}>Agent searches HN, GitHub Trending, Reddit & X to find emerging AI products. Results appear instantly — deep analysis runs in background.</div>
            <div style={{display:"flex",gap:8,justifyContent:"center",flexWrap:"wrap"}}>{modes.map(m=><button key={m.k} onClick={()=>run(m.k)} style={{fontFamily:F,fontSize:11,padding:"10px 20px",background:"rgba(78,205,196,.05)",border:"1px solid rgba(78,205,196,.12)",borderRadius:7,color:"#e8e9ed",cursor:"pointer"}}>{m.l}</button>)}</div>
          </div>
        ):(
          <>
            <div style={{display:"flex",gap:4,marginBottom:10,flexWrap:"wrap",alignItems:"center"}}>
              {modes.map(m=><button key={m.k} onClick={()=>!discovering&&run(m.k)} disabled={discovering} style={{fontFamily:F,fontSize:7,padding:"3px 7px",background:mode===m.k?"rgba(78,205,196,.08)":"rgba(255,255,255,.01)",border:`1px solid ${mode===m.k?"#4ecdc422":"rgba(255,255,255,.03)"}`,borderRadius:3,color:mode===m.k?"#4ecdc4":"#6b7080",cursor:discovering?"not-allowed":"pointer",opacity:discovering?.5:1}}>{m.l}</button>)}
              <div style={{width:1,height:14,background:"rgba(255,255,255,.04)",margin:"0 2px"}}/>
              {["composite","github","community","ecosystem","velocity"].map(s=><button key={s} onClick={()=>setSortBy(s)} style={{fontFamily:F,fontSize:7,padding:"3px 7px",background:sortBy===s?"rgba(192,132,252,.08)":"rgba(255,255,255,.01)",border:`1px solid ${sortBy===s?"#c084fc22":"rgba(255,255,255,.03)"}`,borderRadius:3,color:sortBy===s?"#c084fc":"#6b7080",cursor:"pointer"}}>{s==="velocity"?"⚡spd":s==="composite"?"◈all":s.slice(0,3)}</button>)}
              {!autoScan&&products.some(p=>!p.github&&!p.error)&&<button onClick={()=>products.filter(p=>!p.github&&!p.error).forEach(qScan)} style={{fontFamily:F,fontSize:7,padding:"3px 7px",background:"rgba(0,255,136,.06)",border:"1px solid rgba(0,255,136,.12)",borderRadius:3,color:"#00ff88",cursor:"pointer",marginLeft:4}}>Scan All</button>}
            </div>
            <div style={{display:"grid",gridTemplateColumns:"380px 1fr",gap:14,minHeight:"calc(100vh - 160px)"}}>
              <div style={{display:"flex",flexDirection:"column",gap:5,overflowY:"auto",maxHeight:"calc(100vh - 160px)",paddingRight:3}}>{sorted.map((p,i)=><Card key={p.id} p={p} sel={selId===p.id} onClick={()=>setSelId(p.id)} idx={i} onScan={qScan} scanId={scanId}/>)}</div>
              <div style={{background:"rgba(255,255,255,.01)",border:"1px solid rgba(255,255,255,.03)",borderRadius:8,padding:18,overflowY:"auto",maxHeight:"calc(100vh - 160px)"}}><Detail p={sel} onScan={qScan} scanId={scanId}/></div>
            </div>
            {logs.length>0&&<div style={{marginTop:10,padding:"6px 10px",background:"rgba(255,255,255,.008)",border:"1px solid rgba(255,255,255,.02)",borderRadius:4,maxHeight:70,overflowY:"auto"}}>{logs.slice(-5).map((l,i)=><div key={i} style={{fontFamily:F,fontSize:7,color:l.m.startsWith("✕")?"#ff4757":l.m.startsWith("⚠")?"#ffd93d":l.m.startsWith("✓")?"#00ff88":"#4a4f5c",lineHeight:1.7}}><span style={{color:"#3a3f4c"}}>[{l.t}]</span> {l.m}</div>)}</div>}
          </>
        )}
      </div>
    </div>
  );
}
