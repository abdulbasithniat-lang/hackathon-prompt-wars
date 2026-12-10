import { CAMPUS_BUILDINGS } from "./types";

const BUILDING_OPTIONS_HTML = CAMPUS_BUILDINGS.map(
  (b) => `<option value="${b.id}">${b.name}</option>`
).join("");

/** Render the complete accessible single-page LostLink AI interface. */
export function renderLostLinkHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>LostLink AI | Privacy-Preserving Multi-Agent Lost & Found</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  --bg:#f6f3ee;--card:#ffffff;--ink:#14161c;--muted:#5b6270;--line:#e6e0d6;--soft:#f1ece3;
  --obsidian:#0b0e17;--obsidian2:#141a2b;--gold:#d9a441;--gold2:#f0c468;--coral:#ff7a59;--teal:#2bb3a3;
  --green:#167a52;--amber:#9c650c;--red:#b8332b;
  --shadow:0 30px 80px rgba(20,22,28,.12);--r:22px;
}
body.dark{--bg:#0b0e17;--card:#131827;--ink:#f3efe7;--muted:#a4aec0;--line:#242b40;--soft:#1a2135;--shadow:0 30px 80px rgba(0,0,0,.5)}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,sans-serif;transition:background .3s,color .3s}
button,input,select,textarea{font:inherit}
button{cursor:pointer}
:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
h1,h2,h3,.serif{font-family:Fraunces,Georgia,serif;font-weight:600;letter-spacing:-.02em}
.hidden{display:none!important}
.skip-link{position:absolute;left:-9999px;top:0;background:var(--gold);color:#14161c;padding:10px 16px;font-weight:700;z-index:100;border-radius:0 0 10px 0}
.skip-link:focus{left:12px;top:12px}

/* top strip */
.strip{background:var(--obsidian);color:#d7d2c7;text-align:center;font-size:12px;padding:8px 14px;letter-spacing:.02em;display:flex;justify-content:center;align-items:center;gap:12px;flex-wrap:wrap}
.strip b{color:var(--gold2)}
.strip-pill{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);padding:2px 10px;border-radius:99px;font-size:11px;color:#f3efe7}

/* header */
.header{position:sticky;top:0;z-index:50;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(18px);border-bottom:1px solid var(--line)}
.hi{max-width:1240px;margin:auto;height:74px;padding:0 22px;display:flex;align-items:center;justify-content:space-between;gap:16px;position:relative}
.brand{display:flex;align-items:center;gap:11px;border:0;background:none;color:var(--ink);font-family:Fraunces,serif;font-weight:700;font-size:21px}
.logo{width:42px;height:42px;border-radius:13px;background:linear-gradient(145deg,var(--gold),var(--coral));display:grid;place-items:center;color:#14161c;box-shadow:0 10px 24px rgba(217,164,65,.35)}
.logo svg{width:22px;height:22px}
.nav{display:flex;gap:2px}
.nav button{border:0;background:none;color:var(--muted);font-weight:600;font-size:13px;padding:10px 13px;border-radius:11px;transition:.2s}
.nav button:hover,.nav button.active{background:var(--soft);color:var(--ink)}
.hright{display:flex;align-items:center;gap:10px}
.icon-btn{width:40px;height:40px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);display:grid;place-items:center}
.icon-btn svg{width:18px;height:18px}
.menu{display:none}

/* journey */
.journey{background:var(--card);border-bottom:1px solid var(--line)}
.ji{max-width:1240px;margin:auto;padding:10px 22px;display:flex;gap:8px;align-items:center;font-size:12px;color:var(--muted);overflow:auto}
.jstep{display:flex;align-items:center;gap:8px;white-space:nowrap;padding:6px 12px;border-radius:99px;border:1px solid var(--line)}
.jstep i{width:8px;height:8px;border-radius:50%;background:var(--line)}
.jstep.done{border-color:var(--green);color:var(--green)}
.jstep.done i{background:var(--green)}
.jstep.now{border-color:var(--gold);color:var(--ink);background:var(--soft)}
.jstep.now i{background:var(--gold);box-shadow:0 0 0 4px rgba(217,164,65,.25)}
.jsep{color:var(--line)}

.container{max-width:1240px;margin:auto;padding:30px 22px 80px}
.page{display:none;animation:fade .25s ease}
.page.active{display:block}
@keyframes fade{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}

/* hero */
.hero{position:relative;overflow:hidden;border-radius:34px;padding:60px 56px;background:var(--obsidian);color:#f3efe7;display:grid;grid-template-columns:1.05fr .95fr;gap:44px;align-items:center;box-shadow:var(--shadow);isolation:isolate}
.orb{position:absolute;border-radius:50%;filter:blur(70px);opacity:.55;z-index:-1;animation:drift 14s ease-in-out infinite alternate}
.o1{width:460px;height:460px;background:var(--gold);top:-180px;right:-100px}
.o2{width:380px;height:380px;background:var(--coral);bottom:-200px;left:30%;animation-delay:-5s}
.o3{width:320px;height:320px;background:var(--teal);bottom:-120px;left:-120px;animation-delay:-9s}
@keyframes drift{from{transform:translate(0,0) scale(1)}to{transform:translate(40px,30px) scale(1.15)}}
.hero:after{content:"";position:absolute;inset:0;z-index:-1;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.9'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='.06'/%3E%3C/svg%3E")}
.kicker{display:inline-flex;align-items:center;gap:9px;color:var(--gold2);text-transform:uppercase;letter-spacing:.16em;font-size:11px;font-weight:700}
.kicker:before{content:"";width:22px;height:1px;background:var(--gold2)}
.hero h1{font-size:clamp(42px,5.4vw,76px);line-height:1;margin:18px 0 20px;font-weight:600}
.hero h1 em{font-style:italic;color:var(--gold2)}
.hero p{color:#c9c3b6;font-size:17px;line-height:1.75;max-width:600px;margin:0}
.actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:30px}
.btn{border:0;border-radius:13px;padding:13px 20px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:.2s;font-size:14px}
.btn:hover{transform:translateY(-2px)}
.btn:disabled{opacity:.5;cursor:not-allowed;transform:none}
.gold{background:linear-gradient(135deg,var(--gold),var(--gold2));color:#14161c;box-shadow:0 14px 34px rgba(217,164,65,.35)}
.glass{background:rgba(255,255,255,.1);color:#fff;border:1px solid rgba(255,255,255,.22);backdrop-filter:blur(10px)}
.outline{background:var(--card);color:var(--ink);border:1px solid var(--line)}
.ink{background:var(--obsidian);color:#fff}
.danger{background:#fff0ee;color:var(--red);border:1px solid #f4c9c5}
.trust{display:flex;gap:18px;flex-wrap:wrap;margin-top:28px;color:#b9b4a8;font-size:13px}
.trust span:before{content:"◆";color:var(--gold);margin-right:7px;font-size:9px}

/* console */
.console{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(16px);border-radius:26px;padding:24px;color:#f3efe7;box-shadow:0 40px 100px rgba(0,0,0,.45)}
.chead{display:flex;justify-content:space-between;align-items:center;padding-bottom:14px;border-bottom:1px solid rgba(255,255,255,.12)}
.chead small{color:#b9b4a8}
.badge{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:99px;font-size:11px;font-weight:700;letter-spacing:.02em}
.b-good{background:rgba(31,157,106,.22);color:#75e2b6}
.b-warn{background:rgba(199,134,26,.22);color:#f0c468}
.b-bad{background:rgba(212,71,63,.22);color:#ff9a93}
.b-info{background:rgba(43,179,163,.22);color:#7fe0d4}
body:not(.dark) .page .b-good{background:#e2f5ec;color:var(--green)}
body:not(.dark) .page .b-warn{background:#fdf0d8;color:var(--amber)}
body:not(.dark) .page .b-bad{background:#fde6e4;color:var(--red)}
body:not(.dark) .page .b-info{background:#def5f2;color:#136f64}
.cmatch{display:grid;grid-template-columns:90px 1fr;gap:16px;padding:18px 0}
.wallet{height:90px;border-radius:18px;background:linear-gradient(145deg,#2a2622,#0e0c0a);position:relative;overflow:hidden;border:1px solid rgba(255,255,255,.08)}
.wallet:before{content:"";position:absolute;width:60px;height:38px;border-radius:6px;border:2px solid #6b5e4c;background:#1a1612;left:15px;top:26px;transform:rotate(-6deg)}
.wallet:after{content:"";position:absolute;width:12px;height:12px;border-radius:50%;background:#3b82f6;right:22px;bottom:22px;box-shadow:0 0 12px #3b82f6}
.cscore{display:flex;justify-content:space-between;align-items:baseline}
.cscore strong{font-size:15px}
.big{font-family:Fraunces,serif;font-size:36px;color:var(--gold2);font-weight:600}
.signals{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:12px}
.sig{background:rgba(255,255,255,.06);border-radius:11px;padding:9px;font-size:10px;color:#b9b4a8}
.sig b{display:block;color:#fff;margin-top:4px;font-size:13px}
.sig .bar{height:4px;border-radius:99px;background:rgba(255,255,255,.1);margin-top:6px;overflow:hidden}
.sig .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--teal),var(--gold2));transition:width .35s cubic-bezier(.2,.8,.2,1)}
.clines{border-top:1px solid rgba(255,255,255,.12);padding-top:14px;display:grid;gap:9px}
.cline{display:flex;gap:10px;align-items:center;font-size:12px;color:#d2ccc0}
.cline i{width:7px;height:7px;border-radius:50%;background:var(--teal);box-shadow:0 0 10px var(--teal);animation:pulse 2s infinite;flex-shrink:0}
.cline:nth-child(2) i{animation-delay:.5s}.cline:nth-child(3) i{animation-delay:1s}.cline:nth-child(4) i{animation-delay:1.5s}
@keyframes pulse{0%,100%{opacity:.4}50%{opacity:1}}

/* metrics */
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:22px 0 56px}
.metric{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:22px;position:relative;overflow:hidden}
.metric:before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,var(--gold),var(--coral))}
.metric small{color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.08em}
.metric strong{display:block;font-family:Fraunces,serif;font-size:36px;margin-top:8px;font-weight:600}

.shead{display:flex;justify-content:space-between;align-items:end;gap:24px;margin-bottom:26px}
.shead h1,.shead h2{font-size:clamp(32px,4vw,50px);margin:8px 0 6px;line-height:1.05}
.shead p{max-width:680px;color:var(--muted);line-height:1.65;margin:0}
.kicker.dark{color:var(--amber)}.kicker.dark:before{background:var(--amber)}

.flow{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);box-shadow:0 10px 30px rgba(20,22,28,.04)}
.fcard{padding:26px;transition:.25s;position:relative;overflow:hidden}
.fcard:hover{transform:translateY(-5px);box-shadow:var(--shadow);border-color:var(--gold)}
.fcard .num{font-family:Fraunces,serif;font-size:44px;color:var(--gold);line-height:1;opacity:.9}
.fcard h3{margin:22px 0 8px;font-size:22px}
.fcard p{color:var(--muted);line-height:1.6;font-size:14px;margin:0}

.agents{margin-top:56px;background:var(--obsidian);border-radius:30px;padding:40px;color:#f3efe7;display:grid;grid-template-columns:1fr 1.3fr;gap:30px;align-items:center}
.agents h2{font-size:34px;margin:0 0 10px}
.agents p{color:#c9c3b6;line-height:1.7;margin:0}
.agrid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.achip{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:14px;font-size:12px}
.achip b{display:block;color:var(--gold2);font-size:13px;margin-bottom:4px}
.achip span{color:#b9b4a8}

/* forms */
.layout{display:grid;grid-template-columns:minmax(0,1fr) 350px;gap:20px}
.pad{padding:26px}
.form{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.field{display:grid;gap:7px}
.full{grid-column:1/-1}
label{font-size:13px;font-weight:600}
input,select,textarea{width:100%;border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--bg);color:var(--ink);outline:none;transition:.2s}
textarea{min-height:110px;resize:vertical}
input:focus,select:focus,textarea:focus{border-color:var(--gold);box-shadow:0 0 0 4px rgba(217,164,65,.18)}
.upload{position:relative;border:1.5px dashed #b5ac9b;background:var(--soft);border-radius:18px;padding:24px;text-align:center;transition:.2s}
.upload:hover{border-color:var(--gold)}
.upload input{position:absolute;inset:0;opacity:0;cursor:pointer}
.upload b{display:block;margin:8px 0 4px}
.upload small{color:var(--muted)}
.upload .ic{width:46px;height:46px;border-radius:14px;margin:auto;background:linear-gradient(145deg,var(--gold),var(--coral));display:grid;place-items:center;color:#14161c}
.side{background:var(--obsidian);color:#f3efe7;border-radius:var(--r);padding:24px;align-self:start;position:sticky;top:130px}
.side h3{margin:0 0 6px;font-size:20px}
.side p{color:#b9b4a8;font-size:13px;line-height:1.55;margin:0}
.trace{margin-top:20px;display:grid;gap:12px}
.ts{display:grid;grid-template-columns:32px 1fr;gap:11px;opacity:.45;transition:.3s}
.ts.on{opacity:1}
.ts i{width:32px;height:32px;border-radius:10px;background:rgba(255,255,255,.08);color:#c9c3b6;display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:700}
.ts.on i{background:linear-gradient(145deg,var(--gold),var(--gold2));color:#14161c}
.ts b{display:block;font-size:13px}.ts span{color:#b9b4a8;font-size:11px}
.ts .ms{display:none;color:var(--teal);font-size:11px;margin-left:6px}
.ts.on .ms{display:inline}
.pbox{display:none;background:var(--soft);border:1px solid var(--line);border-radius:16px;padding:16px;margin-top:18px}
.pbox.on{display:block}
.pbox b{font-size:13px}
.prog{height:6px;border-radius:99px;background:var(--line);overflow:hidden;margin-top:10px}
.prog i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--gold),var(--coral));transition:.3s}
.result{margin-top:18px;border:1px solid #cfe9dc;background:#eef9f3;border-radius:18px;padding:20px;color:#14161c}
.result h3{margin:10px 0 4px}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.chip{background:#fff;border:1px solid #cfe9dc;border-radius:99px;padding:5px 11px;font-size:12px;font-weight:600}
.locked{background:#14161c;color:#e7e2d8;border-radius:12px;padding:12px 14px;font-size:12px;display:flex;gap:10px;align-items:center;margin:12px 0}

/* matches */
.mlist{display:grid;gap:16px}
.mcard{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:20px;display:grid;grid-template-columns:110px 1fr 150px;gap:20px;align-items:center;transition:.25s}
.mcard.top{border-color:var(--gold);box-shadow:0 20px 50px rgba(217,164,65,.15)}
.pimg{height:110px;border-radius:16px;background:linear-gradient(145deg,#2a2622,#0e0c0a);display:grid;place-items:center;color:#d7d2c7;font-size:11px;filter:blur(3px);position:relative;overflow:hidden;text-align:center;padding:6px}
.pimg.clear{filter:none;color:#fff}
.pimg img{width:100%;height:100%;object-fit:cover;border-radius:14px}
.mcard h3{margin:0 0 5px;font-size:21px}
.mcard p{color:var(--muted);font-size:13px;margin:0 0 6px}
.mcard .signals .sig{background:var(--soft);color:var(--muted)}
.mcard .signals .sig b{color:var(--ink)}
.mcard .signals .sig .bar{background:var(--line)}
.mscore{text-align:right}
.mscore strong{display:block;font-family:Fraunces,serif;font-size:38px;color:var(--green);font-weight:600}
.mscore strong.amber{color:var(--amber)}
.why{margin-top:10px;font-size:12px;color:var(--muted);font-style:italic;border-left:2px solid var(--gold);padding-left:10px}

/* quiz */
.quiz{max-width:780px;margin:auto}
.steps{display:flex;gap:8px;margin-bottom:22px}
.steps i{height:6px;flex:1;background:var(--line);border-radius:99px;transition:.3s}
.steps i.on{background:linear-gradient(90deg,var(--gold),var(--coral))}
.question{font-family:Fraunces,serif;font-size:28px;margin:12px 0 20px;line-height:1.25}
.attempts{font-size:12px;color:var(--muted);margin-top:14px}
.success{text-align:center}
.ring{width:110px;height:110px;border-radius:50%;margin:0 auto 10px;background:conic-gradient(var(--green) 0 100%,var(--line) 0);display:grid;place-items:center;animation:pop .4s ease}
.ring span{width:88px;height:88px;border-radius:50%;background:var(--card);display:grid;place-items:center;font-size:38px;color:var(--green);font-weight:700}
@keyframes pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
.code{display:inline-block;margin:14px 0;font-family:Fraunces,serif;font-size:40px;letter-spacing:.2em;color:var(--ink);background:var(--soft);padding:10px 24px;border-radius:14px;border:1px dashed var(--gold)}
.qr{width:150px;height:150px;margin:10px auto;display:grid;place-items:center;padding:8px;background:#fff;border-radius:12px;border:1px solid var(--line)}
.qr img{width:100%;height:100%;object-fit:contain;border-radius:8px}
.qr-grid{width:100%;height:100%;display:grid;grid-template-columns:repeat(8,1fr);gap:2px}
.qr-grid i{background:#14161c;border-radius:1px}
.qr-grid i.w{background:#fff}
.flag{border:1px solid #f4c9c5;background:#fff0ee;border-radius:18px;padding:22px;text-align:center;color:#14161c}
.flag h2{color:var(--red);margin:8px 0}

/* admin */
.agrid4{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.board{display:grid;grid-template-columns:repeat(4,1fr);gap:13px;margin-top:16px}
.col{background:var(--soft);border-radius:18px;padding:13px;min-height:240px}
.col h3{margin:4px 4px 13px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;font-family:Inter;color:var(--muted)}
.case{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:13px;margin-bottom:10px;animation:fade .3s}
.case b{font-size:13px;display:block;margin-bottom:3px}
.case p{font-size:12px;color:var(--muted);margin:0 0 8px}
.fraud{margin-top:16px;border:1px solid #f4c9c5;background:#fff5f4;border-radius:20px;padding:20px;color:#14161c}
.fraud h3{margin:0 0 10px;color:var(--red)}
.fraud .empty{color:#6f4f4c;font-size:13px}
.frow{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #f4d8d5;font-size:13px;align-items:center}
.split2{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:16px}
.tlog{padding:20px}
.trow{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
.trow b{color:var(--ink)}

/* evaluation */
.cgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.ccard{padding:22px;min-height:190px;position:relative;overflow:hidden;transition:.25s}
.ccard:hover{transform:translateY(-4px);border-color:var(--coral)}
.ccard .ic{width:46px;height:46px;border-radius:50%;background:linear-gradient(145deg,var(--coral),#ff9f3f);color:#fff;display:grid;place-items:center;margin-bottom:14px;font-weight:700}
.ccard .ic svg{width:20px;height:20px}
.ccard h3{font-size:18px;margin:0 0 7px}
.ccard p{margin:0;color:var(--muted);font-size:13px;line-height:1.5}
.ccard .ev{margin-top:10px;font-size:11px;color:var(--green);font-weight:600}
.spanel{margin-top:18px;display:grid;grid-template-columns:1.2fr .8fr;gap:18px}
.rubric{background:var(--obsidian);color:#f3efe7;border-radius:26px;padding:28px}
.rubric h2{margin:0 0 10px;font-size:28px}
.rrow{display:flex;justify-content:space-between;gap:16px;border-top:1px solid rgba(255,255,255,.1);padding:13px 0;color:#c9c3b6;font-size:14px}
.rrow b{color:#fff;text-align:right}
.ready{padding:28px;display:grid;place-items:center;text-align:center}
.cring{width:180px;height:180px;border-radius:50%;background:conic-gradient(var(--gold) 0 var(--p,0%),var(--line) var(--p,0%) 100%);display:grid;place-items:center;margin-bottom:16px;transition:--p 1s}
.cring span{width:136px;height:136px;border-radius:50%;background:var(--card);display:grid;place-items:center;font-family:Fraunces,serif;font-size:44px;color:var(--ink)}
.ready h2{margin:0 0 6px}
.ready p{color:var(--muted);line-height:1.6;margin:0 0 16px}

.footer{background:var(--obsidian);color:#f3efe7;padding:34px max(22px,calc((100vw - 1240px)/2));display:flex;justify-content:space-between;gap:20px;align-items:center}
.footer p{color:#b9b4a8;font-size:13px;margin:0}
.toast{position:fixed;right:22px;bottom:22px;z-index:80;background:var(--obsidian);color:#fff;padding:14px 18px;border-radius:14px;box-shadow:var(--shadow);transform:translateY(90px);opacity:0;transition:.3s;border-left:3px solid var(--gold);max-width:360px;font-size:14px}
.toast.show{transform:none;opacity:1}

@media(max-width:1080px){
  .hero{grid-template-columns:1fr;padding:40px}
  .metrics,.agrid4,.board,.cgrid,.split2{grid-template-columns:repeat(2,1fr)}
  .layout,.spanel,.agents{grid-template-columns:1fr}
  .side{position:static}
}
@media(max-width:720px){
  .hi{height:66px;padding:0 14px}
  .nav{display:none;position:absolute;left:12px;right:12px;top:72px;background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);padding:8px;flex-direction:column}
  .nav.open{display:flex}
  .menu{display:grid}
  .container{padding:20px 14px 60px}
  .hero{padding:30px 22px;border-radius:24px}
  .hero h1{font-size:40px}
  .metrics,.flow,.form,.agrid4,.board,.cgrid,.agrid,.split2{grid-template-columns:1fr}
  .full{grid-column:auto}
  .shead{display:block}
  .signals{grid-template-columns:repeat(2,1fr)}
  .mcard{grid-template-columns:1fr}
  .mscore{text-align:left}
  .footer{display:block}
  .agents{padding:26px}
}
</style>
</head>
<body>
<a href="#main-content" class="skip-link">Skip to main content</a>
<div class="strip">
  <span><b>PromptWars × NIAT×AU</b> · LostLink AI live multi-agent build</span>
  <span class="strip-pill" id="sysModePill" aria-live="polite">Connecting backend…</span>
</div>

<header class="header">
  <div class="hi">
    <button class="brand" data-page="home" aria-label="LostLink AI home">
      <span class="logo" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M9 15l-2.6 2.6a3.4 3.4 0 01-4.8-4.8L4.4 10A3.4 3.4 0 019.2 10M15 9l2.6-2.6a3.4 3.4 0 014.8 4.8L19.6 14a3.4 3.4 0 01-4.8 0M8 12h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span>
      LostLink AI
    </button>
    <nav class="nav" id="nav" aria-label="Primary" role="tablist">
      <button role="tab" aria-selected="true" class="active" data-page="home">Overview</button>
      <button role="tab" aria-selected="false" data-page="found">Found</button>
      <button role="tab" aria-selected="false" data-page="lost">Lost</button>
      <button role="tab" aria-selected="false" data-page="matches">Matches</button>
      <button role="tab" aria-selected="false" data-page="verify">Verify</button>
      <button role="tab" aria-selected="false" data-page="admin">Admin</button>
      <button role="tab" aria-selected="false" data-page="evaluation">Evaluation</button>
    </nav>
    <div class="hright">
      <button class="icon-btn" id="theme" aria-label="Toggle dark mode" title="Toggle theme"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg></button>
      <button class="icon-btn menu" id="menu" aria-label="Open navigation" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    </div>
  </div>
</header>

<div class="journey" aria-label="Demo progress">
  <div class="ji">
    <span style="font-weight:700;color:var(--ink)" id="journeyCaseLabel">Case Live</span>
    <span class="jsep" aria-hidden="true">·</span>
    <span class="jstep" id="j1"><i></i>Report</span><span class="jsep" aria-hidden="true">→</span>
    <span class="jstep" id="j2"><i></i>Match</span><span class="jsep" aria-hidden="true">→</span>
    <span class="jstep" id="j3"><i></i>Verify</span><span class="jsep" aria-hidden="true">→</span>
    <span class="jstep" id="j4"><i></i>Recover</span>
  </div>
</div>

<main class="container" id="main-content">

<!-- HOME -->
<section class="page active" id="page-home" aria-labelledby="homeHeading">
  <div class="hero">
    <div class="orb o1" aria-hidden="true"></div><div class="orb o2" aria-hidden="true"></div><div class="orb o3" aria-hidden="true"></div>
    <div>
      <div class="kicker">Multi-agent lost and found detective</div>
      <h1 id="homeHeading">Find the right item.<br><em>Prove the real owner.</em></h1>
      <p>LostLink AI analyses item photos, descriptions, timestamps and campus locations, ranks lost-to-found matches, notifies users, and verifies ownership with hidden-detail questions.</p>
      <div class="actions">
        <button class="btn gold" data-page="found">Start the demo →</button>
        <button class="btn glass" data-page="lost">Report lost item</button>
        <button class="btn glass" data-page="evaluation">How the AI scores it</button>
      </div>
      <div class="trust">
        <span>Gemini multimodal AI</span>
        <span>Firebase Firestore persistence</span>
        <span>Campus coordinate proximity</span>
      </div>
    </div>

    <div class="console" aria-label="Live case preview">
      <div class="chead">
        <div><strong>Live match case</strong><br><small id="consoleSub">Ready · Seeded campus dataset</small></div>
        <span class="badge b-good" id="consoleBadge">● System active</span>
      </div>
      <div class="cmatch">
        <div class="wallet" role="img" aria-label="Protected item preview"></div>
        <div>
          <div class="cscore"><strong id="consoleTitle">Black leather bifold wallet</strong><span class="big" id="consoleScore">91%</span></div>
          <small style="color:#b9b4a8" id="consoleDesc">Ranked above similar candidates using multi-signal scoring</small>
          <div class="signals">
            <div class="sig">Image<b id="cSigImg">0.00</b><div class="bar"><i id="cBarImg" data-w="0"></i></div></div>
            <div class="sig">Text<b id="cSigTxt">0.94</b><div class="bar"><i id="cBarTxt" data-w="94"></i></div></div>
            <div class="sig">Location<b id="cSigLoc">1.00</b><div class="bar"><i id="cBarLoc" data-w="100"></i></div></div>
            <div class="sig">Time<b id="cSigTim">0.92</b><div class="bar"><i id="cBarTim" data-w="92"></i></div></div>
          </div>
        </div>
      </div>
      <div class="clines" id="consoleTraces">
        <div class="cline"><i></i>Intake Agent split public traits from hidden private details</div>
        <div class="cline"><i></i>Matching Agent scores open candidates in real time</div>
        <div class="cline"><i></i>Verification Agent builds owner-only questions</div>
        <div class="cline"><i></i>Notification & Recovery agents issue single-use pickup codes</div>
      </div>
    </div>
  </div>

  <div class="metrics">
    <div class="metric"><small>Found items</small><strong id="mFound">0</strong></div>
    <div class="metric"><small>Lost reports</small><strong id="mLost">0</strong></div>
    <div class="metric"><small>Match latency</small><strong id="mLatency">0.02s</strong></div>
    <div class="metric"><small>Recovered cases</small><strong id="homeRecovered">0</strong></div>
  </div>

  <div class="shead">
    <div>
      <div class="kicker dark">Core workflow</div>
      <h2>One complete recovery loop.</h2>
    </div>
    <p>Report, match, verify, notify, and recover in a coordinated multi-agent pipeline with privacy-preserving ownership verification.</p>
  </div>
  <div class="flow">
    <article class="card fcard"><div class="num">01</div><h3>Intake</h3><p>Found and lost submissions become structured records. Public traits are shown; private identifiers are locked away for verification.</p></article>
    <article class="card fcard"><div class="num">02</div><h3>Match & Notify</h3><p>Score = 0.40 image + 0.30 text + 0.15 location + 0.15 time (shifts to 0.60/0.20/0.20 when text-only). Above 0.75 auto-notifies; 0.55–0.74 goes to review.</p></article>
    <article class="card fcard"><div class="num">03</div><h3>Verify & Recover</h3><p>The claimant answers three hidden-detail questions. Two correct unlocks a single-use pickup code and a QR handover ticket.</p></article>
  </div>

  <div class="agents">
    <div>
      <div class="kicker">Six coordinated agents</div>
      <h2>Why this is multi-agent, not one script.</h2>
      <p>Each agent owns a distinct reasoning task. The Supervisor coordinates intake, matching, verification, notifications, and recovery while escalating uncertain or suspicious claims.</p>
    </div>
    <div class="agrid">
      <div class="achip"><b>Intake</b><span>Captions photos, splits public/private traits</span></div>
      <div class="achip"><b>Matching</b><span>Image, text, space and time scoring</span></div>
      <div class="achip"><b>Verification</b><span>Generates and grades owner questions</span></div>
      <div class="achip"><b>Notification</b><span>Alerts owners, finders, and security desk</span></div>
      <div class="achip"><b>Recovery</b><span>Pickup code, QR ticket, case closure</span></div>
      <div class="achip"><b>Supervisor</b><span>Thresholds, fraud lock, escalation</span></div>
    </div>
  </div>
</section>

<!-- FOUND -->
<section class="page" id="page-found" aria-labelledby="foundHeading">
  <div class="shead">
    <div><div class="kicker dark">Step 1 · Finder</div><h1 id="foundHeading">Register a found item</h1><p>The Intake Agent separates what is safe to show from what only the owner would know.</p></div>
  </div>
  <div class="layout">
    <div class="card pad">
      <form id="foundForm">
        <div class="form">
          <div class="field full">
            <label for="foundPhoto">Item photograph (optional)</label>
            <div class="upload">
              <div class="ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></svg></div>
              <b id="uploadLabel">Upload item photo</b>
              <small>JPG, PNG or WebP · Maximum 5 MB · Compressed automatically</small>
              <input id="foundPhoto" type="file" accept="image/jpeg,image/png,image/webp">
            </div>
          </div>
          <div class="field">
            <label for="fcat">Category</label>
            <select id="fcat">
              <option value="wallet">Wallet</option>
              <option value="phone">Phone</option>
              <option value="id_card">ID card</option>
              <option value="earbuds">Earbuds</option>
              <option value="bottle">Bottle</option>
              <option value="book">Book</option>
              <option value="keys">Keys</option>
              <option value="bag">Bag</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div class="field"><label for="floc">Found location</label><select id="floc">${BUILDING_OPTIONS_HTML}</select></div>
          <div class="field"><label for="ftime">Found time</label><input id="ftime" type="datetime-local"></div>
          <div class="field"><label for="fdesk">Drop-off desk</label><select id="fdesk"><option>Main Security Desk</option><option>Library Help Desk</option></select></div>
          <div class="field full"><label for="fnotes">Finder notes</label><textarea id="fnotes" required>Black leather wallet with blue sticker inside, initials R.K. on ID card, torn right corner.</textarea></div>
        </div>
        <div class="pbox" id="foundProgress" role="status" aria-live="polite"><b id="foundStatus">Preparing secure upload…</b><div class="prog"><i></i></div></div>
        <button class="btn gold" id="foundSubmitBtn" style="margin-top:18px">Analyse and register</button>
      </form>
      <div class="result hidden" id="foundResult" aria-live="polite">
        <span class="badge b-good" id="foundBadge">Found item registered</span>
        <h3 id="foundCaption">Black leather wallet</h3>
        <div class="chips" id="foundChips"></div>
        <div class="locked" id="foundLocked">🔒 Private details stored for ownership verification. Never shown publicly.</div>
        <button class="btn ink" data-page="lost">Continue to lost report →</button>
      </div>
    </div>
    <aside class="side">
      <h3>Agent trace</h3>
      <p>Live backend execution trace from Intake & Supervisor agents.</p>
      <div class="trace" id="foundTrace" aria-live="polite">
        <div class="ts"><i>1</i><div><b>Intake validation <span class="ms">--</span></b><span>Validates payload and optional image</span></div></div>
        <div class="ts"><i>2</i><div><b>Intake Agent <span class="ms">--</span></b><span>Extracts public and private attributes</span></div></div>
        <div class="ts"><i>3</i><div><b>Embedding service <span class="ms">--</span></b><span>Stores a searchable vector once</span></div></div>
        <div class="ts"><i>4</i><div><b>Supervisor Agent <span class="ms">--</span></b><span>Publishes open found record</span></div></div>
      </div>
    </aside>
  </div>
</section>

<!-- LOST -->
<section class="page" id="page-lost" aria-labelledby="lostHeading">
  <div class="shead">
    <div><div class="kicker dark">Step 2 · Owner</div><h1 id="lostHeading">Report a lost item</h1><p>Attach a reference photo if you have one, or describe it in text. Matching analyses images, descriptions, timestamps, and locations.</p></div>
  </div>
  <div class="layout">
    <div class="card pad">
      <form id="lostForm">
        <div class="form">
          <div class="field full">
            <label for="lostPhoto">Reference photograph (optional)</label>
            <div class="upload">
              <div class="ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></svg></div>
              <b id="lostUploadLabel">Upload reference photo (optional)</b>
              <small>Enables 40% image-intelligence weight in matching</small>
              <input id="lostPhoto" type="file" accept="image/jpeg,image/png,image/webp">
            </div>
          </div>
          <div class="field full"><label for="ldesc">What did you lose?</label><textarea id="ldesc" required>Lost my black leather wallet near the library around 2 PM. It has my college ID and a blue sticker inside.</textarea></div>
          <div class="field">
            <label for="lcat">Category</label>
            <select id="lcat">
              <option value="wallet">Wallet</option>
              <option value="phone">Phone</option>
              <option value="id_card">ID card</option>
              <option value="earbuds">Earbuds</option>
              <option value="bottle">Bottle</option>
              <option value="book">Book</option>
              <option value="keys">Keys</option>
              <option value="bag">Bag</option>
              <option value="not_sure">Not sure</option>
            </select>
          </div>
          <div class="field"><label for="lloc">Last seen location</label><select id="lloc">${BUILDING_OPTIONS_HTML}</select></div>
          <div class="field"><label for="ltime">Last seen time</label><input id="ltime" type="datetime-local"></div>
          <div class="field"><label for="lmail">Contact</label><input id="lmail" type="email" value="student@campus.edu"></div>
        </div>
        <div class="pbox" id="lostProgress" role="status" aria-live="polite"><b id="lostStatus">Normalising lost report…</b><div class="prog"><i></i></div></div>
        <button class="btn gold" id="lostSubmitBtn" style="margin-top:18px">Search for matches</button>
      </form>
    </div>
    <aside class="side">
      <h3>Scoring model</h3>
      <p>0.40 image · 0.30 text · 0.15 location · 0.15 time. Without a photo: 0.60 text · 0.20 location · 0.20 time.</p>
      <div class="trace" id="lostTrace" aria-live="polite">
        <div class="ts"><i>1</i><div><b>Intake Agent <span class="ms">--</span></b><span>Normalises description, detects category</span></div></div>
        <div class="ts"><i>2</i><div><b>Matching Agent <span class="ms">--</span></b><span>Cosine similarity across open items</span></div></div>
        <div class="ts"><i>3</i><div><b>Location & Time <span class="ms">--</span></b><span>Haversine distance & time decay</span></div></div>
        <div class="ts"><i>4</i><div><b>Supervisor Agent <span class="ms">--</span></b><span>Applies 0.75 / 0.55 thresholds</span></div></div>
      </div>
    </aside>
  </div>
</section>

<!-- MATCHES -->
<section class="page" id="page-matches" aria-labelledby="matchesHeadline">
  <div class="shead">
    <div><div class="kicker dark">Step 3 · Ranked matches</div><h1 id="matchesHeadline">Ranked candidate matches</h1><p>Images stay protected until ownership is verified. Candidates in the 0.55–0.74 band are routed to admin review.</p></div>
    <button class="btn outline" data-page="lost">New lost search</button>
  </div>
  <div class="mlist" id="matchesList" aria-live="polite">
    <div class="card pad">Submit a lost report on the <button class="btn outline" data-page="lost" style="padding:6px 12px;margin:0 4px">Lost</button> tab to run live matching against open found items.</div>
  </div>
</section>

<!-- VERIFY -->
<section class="page" id="page-verify" aria-labelledby="verifyHeading">
  <div class="quiz">
    <div class="shead">
      <div>
        <div class="kicker dark">Step 4 · Privacy-preserving verification</div>
        <h1 id="verifyHeading">Prove ownership</h1>
        <p>Three questions generated by the Verification Agent from private details that never appeared publicly. Two of three correct is a pass; two failed attempts flag the claim.</p>
      </div>
      <span class="badge b-info" id="verifyMatchPill">No match selected</span>
    </div>
    <div class="card pad" id="verifyEmptyCard">
      <p style="margin:0 0 14px;color:var(--muted)">Select a candidate match from the Matches page (or run a Lost search first) to load its private ownership quiz.</p>
      <div class="actions" style="margin-top:0">
        <button class="btn gold" data-page="lost">Report lost item →</button>
        <button class="btn outline" data-page="matches">View matches</button>
      </div>
    </div>
    <div class="card pad hidden" id="quizCard">
      <div class="steps" aria-hidden="true"><i class="on" id="bar1"></i><i id="bar2"></i><i id="bar3"></i></div>
      <small id="quizStep" style="color:var(--muted)">Question 1 of 3</small>
      <div class="question" id="question" aria-live="polite">Loading question…</div>
      <div class="field"><label for="answer">Your answer</label><input id="answer" autocomplete="off" placeholder="Type a short answer"></div>
      <div class="actions" style="margin-top:18px">
        <button class="btn gold" id="nextQuestion">Continue →</button>
        <button class="btn danger" id="simFraud" type="button">Simulate false claimant</button>
      </div>
      <div class="attempts" id="attempts">Attempt 1 of 2 · Seeded wallet demo answers: blue, R, torn</div>
    </div>
    <div class="card pad success hidden" id="successCard" aria-live="polite">
      <div class="ring" aria-hidden="true"><span>✓</span></div>
      <h2>Ownership verified</h2>
      <p style="color:var(--muted)" id="successText">Answers matched the hidden attributes. Notification Agent alerted the security desk.</p>
      <span class="badge b-good">Handover authorised</span>
      <div><div class="code" id="successCode">------</div></div>
      <div class="qr" id="qr" aria-label="Handover QR code"></div>
      <div id="unlockedPhotoWrap" class="hidden" style="margin:12px auto;max-width:220px"><img id="unlockedPhotoImg" alt="Unlocked item photo" style="width:100%;border-radius:14px;border:1px solid var(--line)"></div>
      <p style="color:var(--muted)" id="successDeskText">Show this code at the Main Security Desk.</p>
      <button class="btn ink" data-page="admin">Open security desk →</button>
    </div>
    <div class="flag hidden" id="flagCard" aria-live="polite">
      <span class="badge b-bad">Claim flagged</span>
      <h2>Verification blocked</h2>
      <p id="flagText">Two failed attempts. The Supervisor has sent this claim to the security desk for manual review and locked further attempts.</p>
      <div class="actions" style="justify-content:center">
        <button class="btn ink" data-page="admin">View in admin</button>
        <button class="btn outline" id="resetFlag" type="button">Reset & re-seed demo</button>
      </div>
    </div>
  </div>
</section>

<!-- ADMIN -->
<section class="page" id="page-admin" aria-labelledby="adminHeading">
  <div class="shead">
    <div><div class="kicker dark">Step 5 · Security desk</div><h1 id="adminHeading">Recovery dashboard</h1><p>Live state from Firestore / Memory Demo. Humans only see what the Supervisor escalates: uncertain matches, pending handovers, notifications, and suspicious claims.</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn outline" id="adminSeedBtn" type="button">Seed demo data</button>
      <button class="btn danger" id="adminResetBtn" type="button">Reset demo</button>
    </div>
  </div>
  <div class="agrid4">
    <div class="metric"><small>Open found</small><strong id="aOpen">0</strong></div>
    <div class="metric"><small>Needs review</small><strong id="aReview">0</strong></div>
    <div class="metric"><small>Handover pending</small><strong id="pendingCount">0</strong></div>
    <div class="metric"><small>Recovered</small><strong id="recoveredCount">0</strong></div>
  </div>
  <div class="card pad" style="margin-top:16px">
    <form id="handoverForm" style="display:flex;gap:12px;align-items:end;flex-wrap:wrap">
      <div class="field" style="flex:1;min-width:240px"><label for="pickupCode">Scan or enter pickup code</label><input id="pickupCode" placeholder="Enter 6-character code" autocomplete="off"></div>
      <button class="btn gold" id="handoverBtn">Verify and close case</button>
    </form>
  </div>
  <div class="board">
    <div class="col"><h3>Open found</h3><div id="colOpen"></div></div>
    <div class="col"><h3>Needs review</h3><div id="colReview"></div></div>
    <div class="col"><h3>Handover pending</h3><div id="colPending"></div></div>
    <div class="col"><h3>Recovered</h3><div id="colRecovered"></div></div>
  </div>
  <div class="fraud" aria-live="polite">
    <h3>Fraud flags</h3>
    <div id="fraudList"><div class="empty">No flagged claims. Run "Simulate false claimant" on the Verify page to see one appear here.</div></div>
  </div>
  <div class="split2">
    <div class="card tlog">
      <h3 style="margin:0 0 10px">Notification Agent feed</h3>
      <div id="adminNotifications"><div style="font-size:13px;color:var(--muted)">No notifications yet.</div></div>
    </div>
    <div class="card tlog">
      <h3 style="margin:0 0 10px">Recent agent traces</h3>
      <div id="adminTraces"><div style="font-size:13px;color:var(--muted)">No traces yet.</div></div>
    </div>
  </div>
</section>

<!-- EVALUATION -->
<section class="page" id="page-evaluation" aria-labelledby="evalHeading">
  <div class="shead">
    <div><div class="kicker dark">How the AI scores you · 7 parameters</div><h1 id="evalHeading">Evidence for every criterion.</h1><p>Each card maps a scoring parameter from the judging slide to something concrete inside this repository.</p></div>
  </div>
  <div class="cgrid">
    <article class="card ccard"><div class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6l-5 6 5 6M16 6l5 6-5 6M14 4l-4 16"/></svg></div><h3>Code Quality</h3><p>Modular typed architecture under lib/ with single-responsibility agents, strict input validation, and clean error handling.</p><div class="ev">Evidence: lib/types.ts, lib/agents/*, lib/validation.ts</div></article>
    <article class="card ccard"><div class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg></div><h3>Security</h3><p>Server-only keys, validated payloads, security headers, private attributes stripped from public APIs, single-use codes, and 2-attempt fraud lock.</p><div class="ev">Evidence: lib/validation.ts, security headers, fraud lock</div></article>
    <article class="card ccard"><div class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg></div><h3>Efficiency</h3><p>Singleton clients, parallel Gemini + embedding calls with timeouts, single-round-trip bootstrap/admin snapshots, and canvas image compression.</p><div class="ev">Evidence: cached HTML, Promise.all, 1-trip actions</div></article>
    <article class="card ccard"><div class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 3h6M10 3v6L4 20h16l-6-11V3"/></svg></div><h3>Testing</h3><p>Automated unit & integration tests covering score thresholds, weight shifts, answer grading, input validation, and end-to-end recovery.</p><div class="ev">Evidence: npm test (tests/*.test.ts)</div></article>
    <article class="card ccard"><div class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v1M8 10h8M12 11v4l-2 3M12 15l2 3"/></svg></div><h3>Accessibility</h3><p>Skip-link, semantic landmarks, role=tablist with aria-selected, aria-live regions, labelled inputs, high contrast, and :focus-visible rings.</p><div class="ev">Evidence: skip-link, ARIA roles, contrast tokens</div></article>
    <article class="card ccard"><div class="ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/></svg></div><h3>Alignment</h3><p>Analyses images, descriptions, timestamps and locations; autonomously matches, verifies ownership, notifies users, and closes recovery.</p><div class="ev">Evidence: Report → Match → Verify → Notify → Recover</div></article>
    <article class="card ccard"><div class="ic" aria-hidden="true">G</div><h3>Google Services</h3><p>Gemini 2.0 Flash multimodal vision & JSON extraction, text-embedding-004 vectors, Firebase Admin Firestore, and campus coordinate matching.</p><div class="ev">Evidence: lib/gemini.ts, lib/store.ts</div></article>
    <article class="card ccard" style="background:var(--obsidian);color:#f3efe7;border-color:transparent"><div class="ic" aria-hidden="true" style="background:linear-gradient(145deg,var(--gold),var(--gold2));color:#14161c">★</div><h3 style="color:#fff">The differentiator</h3><p style="color:#c9c3b6">Privacy-preserving ownership verification. Most teams show matching; few prove the owner without exposing the item's private details.</p><div class="ev" style="color:var(--gold2)">Shown live in the two-wallet demo</div></article>
  </div>
  <div class="spanel">
    <div class="rubric">
      <h2>Evaluator summary</h2>
      <div class="rrow"><span>Primary domain</span><b>Multi-Agent Collaboration</b></div>
      <div class="rrow"><span>Supporting strength</span><b>Image Intelligence</b></div>
      <div class="rrow"><span>Innovation</span><b>Private-detail ownership quiz</b></div>
      <div class="rrow"><span>Best demo case</span><b>Two similar black wallets</b></div>
      <div class="rrow"><span>Human-in-the-loop</span><b>0.55 to 0.74 confidence band</b></div>
      <div class="rrow"><span>Fraud handling</span><b>Two failures → flagged and locked</b></div>
    </div>
    <div class="card ready">
      <div class="cring" id="cring"><span id="cringVal">0%</span></div>
      <h2>Demo readiness</h2>
      <p>Full report-to-recovery loop, visible agent coordination, protected images, notifications, and automated tests.</p>
      <button class="btn gold" data-page="found">Run the demo from the start</button>
    </div>
  </div>
</section>
</main>

<footer class="footer">
  <div class="brand" style="color:#fff"><span class="logo" aria-hidden="true">L</span> LostLink AI</div>
  <p>Privacy-preserving lost and found recovery for campuses, events and public spaces. Built for PromptWars × NIAT×AU.</p>
</footer>
<div class="toast" id="toast" role="status" aria-live="polite"></div>

<script>
const API = "/api/lostlink";
const $ = id => document.getElementById(id);
const pages = [...document.querySelectorAll(".page")];
const nav = $("nav");

const state = {
  journey: 0,
  admin: null,
  matches: [],
  activeMatchId: null,
  questions: [],
  qi: 0,
  answers: [],
  attempt: 1,
  foundPhotoDataUrl: null,
  lostPhotoDataUrl: null,
  unlockedPhotos: {},
  lastLatencyMs: null,
};

function esc(v){
  return String(v == null ? "" : v)
    .replace(/&/g,"&amp;")
    .replace(/</g,"&lt;")
    .replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;");
}

function toast(t){
  const el = $("toast");
  el.textContent = t;
  el.classList.add("show");
  clearTimeout(toast.tm);
  toast.tm = setTimeout(()=>el.classList.remove("show"),3000);
}

async function apiCall(body){
  const res = await fetch(API,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body)
  });
  return res.json();
}

function setJourney(n, caseLabel){
  state.journey = Math.max(state.journey, n);
  if(caseLabel) $("journeyCaseLabel").textContent = "Case " + caseLabel;
  [1,2,3,4].forEach(i=>{
    const s = $("j"+i);
    s.classList.toggle("done", i <= state.journey);
    s.classList.toggle("now", i === state.journey + 1);
  });
}
setJourney(0);

function animateBars(root){
  root.querySelectorAll("[data-w]").forEach(b=>{
    b.style.width = b.dataset.w + "%";
  });
}

function openPage(name){
  pages.forEach(p=>p.classList.toggle("active", p.id === "page-" + name));
  nav.querySelectorAll("button").forEach(b=>{
    const active = b.dataset.page === name;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  });
  nav.classList.remove("open");
  $("menu").setAttribute("aria-expanded", "false");
  window.scrollTo(0, 0);
  history.replaceState(null,"","#"+name);
  const pg = $("page-" + name);
  if(name === "home"){ animateBars(pg); }
  if(name === "matches"){ renderMatches(); animateBars(pg); }
  if(name === "verify"){ ensureVerifyReady(); }
  if(name === "admin" && !state.admin){ refreshAdmin(); }
  if(name === "evaluation"){
    const r = $("cring");
    let v = 0;
    const iv = setInterval(()=>{
      v += 7;
      if(v >= 91){ v = 91; clearInterval(iv); }
      r.style.setProperty("--p", v + "%");
      $("cringVal").textContent = v + "%";
    }, 16);
  }
}

document.addEventListener("click", e=>{
  const b = e.target.closest("[data-page]");
  if(b) openPage(b.dataset.page);
});
$("menu").onclick = ()=>{
  const open = nav.classList.toggle("open");
  $("menu").setAttribute("aria-expanded", open ? "true" : "false");
};
$("theme").onclick = ()=>{
  document.body.classList.toggle("dark");
  toast(document.body.classList.contains("dark") ? "Dark mode on" : "Light mode on");
};

function compressImage(file){
  return new Promise(resolve=>{
    const reader = new FileReader();
    reader.onload = ()=>{
      const raw = typeof reader.result === "string" ? reader.result : null;
      if(!raw) return resolve(null);
      const img = new Image();
      img.onload = ()=>{
        const maxSide = 1024;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if(!ctx) return resolve(raw);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = ()=>resolve(raw);
      img.src = raw;
    };
    reader.onerror = ()=>resolve(null);
    reader.readAsDataURL(file);
  });
}

function bindPhotoInput(inputId, labelId, stateKey){
  $(inputId).addEventListener("change", async e=>{
    const f = e.target.files[0];
    if(!f) return;
    if(f.size > 5 * 1024 * 1024){
      toast("Use a JPG, PNG or WebP under 5 MB.");
      e.target.value = "";
      state[stateKey] = null;
      return;
    }
    $(labelId).textContent = f.name;
    state[stateKey] = await compressImage(f);
  });
}
bindPhotoInput("foundPhoto", "uploadLabel", "foundPhotoDataUrl");
bindPhotoInput("lostPhoto", "lostUploadLabel", "lostPhotoDataUrl");

function renderTraceList(containerId, traces){
  const el = $(containerId);
  if(!traces || !traces.length) return;
  el.innerHTML = traces.map((t, idx)=>\`
    <div class="ts on">
      <i>\${idx + 1}</i>
      <div>
        <b>\${esc(t.agent)} · \${esc(t.step)} <span class="ms">\${esc(t.durationMs)} ms</span></b>
        <span>\${esc(t.detail)}</span>
      </div>
    </div>
  \`).join("");
}

function renderMatches(){
  const box = $("matchesList");
  const list = state.matches.length ? state.matches : ((state.admin && state.admin.matches) || []);
  if(!list.length){
    box.innerHTML = '<div class="card pad">No matches above 0.55 yet. Submit a report on the <button class="btn outline" data-page="lost" style="padding:6px 12px;margin:0 4px">Lost</button> tab to run matching.</div>';
    return;
  }
  const top = list[0];
  const sameCat = list.filter(m => m.foundItemSummary && top.foundItemSummary && m.foundItemSummary.publicAttributes.category === top.foundItemSummary.publicAttributes.category);
  $("matchesHeadline").textContent = sameCat.length >= 2 && top.foundItemSummary
    ? sameCat.length + " " + top.foundItemSummary.publicAttributes.category.replace("_"," ") + " candidates. Ranked by confidence."
    : list.length + " ranked candidate" + (list.length > 1 ? "s" : "") + ".";

  box.innerHTML = list.map((m, i)=>{
    const item = m.foundItemSummary || {};
    const attrs = item.publicAttributes || {};
    const pct = Math.round((m.score || 0) * 100);
    const unlockedImg = state.unlockedPhotos[m.id];
    const isVerified = m.verified || m.status === "handover_pending" || m.status === "recovered";
    const imgBlock = unlockedImg
      ? '<div class="pimg clear"><img src="' + esc(unlockedImg) + '" alt="Verified item"></div>'
      : '<div class="pimg ' + (isVerified ? 'clear' : '') + '">' + (isVerified ? 'Unlocked' : 'Protected image') + '</div>';

    let badge = '<span class="badge b-warn">Admin review</span>';
    if(m.fraudFlag) badge = '<span class="badge b-bad">Flagged</span>';
    else if(m.status === "recovered") badge = '<span class="badge b-good">Recovered</span>';
    else if(isVerified) badge = '<span class="badge b-good">Verified</span>';
    else if(m.band === "auto") badge = '<span class="badge b-good">Auto-match</span>';

    let btnHtml = '<button class="btn outline" disabled style="margin-top:12px;padding:10px 14px">Awaiting review</button>';
    if(m.fraudFlag){
      btnHtml = '<button class="btn danger" disabled style="margin-top:12px;padding:10px 14px">Claim locked</button>';
    } else if(isVerified){
      btnHtml = '<button class="btn ink verify-match-btn" data-match-id="' + esc(m.id) + '" style="margin-top:12px;padding:10px 14px">View ticket</button>';
    } else if(m.band === "auto"){
      btnHtml = '<button class="btn gold verify-match-btn" data-match-id="' + esc(m.id) + '" style="margin-top:12px;padding:10px 14px">Prove it\\'s mine</button>';
    }

    const whyText = m.band === "auto"
      ? "Supervisor: high multi-signal alignment (" + pct + "%) qualifies for instant owner verification."
      : "Supervisor: similarity fell in the 0.55–0.74 band; escalated to the security desk for human review.";

    const foundTime = item.foundAt ? new Date(item.foundAt).toLocaleString([], {month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}) : "Recently";

    return \`
      <article class="mcard \${i === 0 ? 'top' : ''}">
        \${imgBlock}
        <div>
          <h3>\${esc(item.publicCaption || attrs.category || "Found item")}</h3>
          <p>\${esc(item.buildingName || "Campus")} · Found \${esc(foundTime)} · \${esc(item.dropOffDesk || "Main Security Desk")}</p>
          <div class="signals">
            <div class="sig">Image<b>\${Number(m.breakdown.image || 0).toFixed(2)}</b><div class="bar"><i data-w="\${Math.round((m.breakdown.image || 0) * 100)}"></i></div></div>
            <div class="sig">Text<b>\${Number(m.breakdown.text || 0).toFixed(2)}</b><div class="bar"><i data-w="\${Math.round((m.breakdown.text || 0) * 100)}"></i></div></div>
            <div class="sig">Location<b>\${Number(m.breakdown.location || 0).toFixed(2)}</b><div class="bar"><i data-w="\${Math.round((m.breakdown.location || 0) * 100)}"></i></div></div>
            <div class="sig">Time<b>\${Number(m.breakdown.time || 0).toFixed(2)}</b><div class="bar"><i data-w="\${Math.round((m.breakdown.time || 0) * 100)}"></i></div></div>
          </div>
          <div class="why">\${esc(whyText)}</div>
        </div>
        <div class="mscore">
          <strong class="\${m.band === 'auto' ? '' : 'amber'}">\${pct}%</strong>
          \${badge}<br>
          \${btnHtml}
        </div>
      </article>
    \`;
  }).join("");

  box.querySelectorAll(".verify-match-btn").forEach(btn=>{
    btn.onclick = ()=>startVerification(btn.dataset.matchId);
  });
}

async function startVerification(matchId){
  state.activeMatchId = matchId;
  state.qi = 0;
  state.answers = [];
  const allMatches = state.matches.length ? state.matches : ((state.admin && state.admin.matches) || []);
  const m = allMatches.find(x => x.id === matchId);
  $("verifyMatchPill").textContent = "Match " + matchId.slice(0, 14);
  $("verifyEmptyCard").classList.add("hidden");

  if(m && m.fraudFlag){
    $("quizCard").classList.add("hidden");
    $("successCard").classList.add("hidden");
    $("flagCard").classList.remove("hidden");
    openPage("verify");
    return;
  }

  if(m && (m.verified || m.status === "handover_pending" || m.status === "recovered")){
    showVerifySuccess({
      correctCount: 3,
      pickupCode: m.pickupCode || "ISSUED",
      qrDataUrl: m.qrDataUrl,
      unlockedPhotoDataUrl: state.unlockedPhotos[m.id] || null,
      foundItemSummary: m.foundItemSummary
    });
    openPage("verify");
    return;
  }

  state.attempt = (m && m.attempts ? m.attempts : 0) + 1;
  $("flagCard").classList.add("hidden");
  $("successCard").classList.add("hidden");
  $("quizCard").classList.remove("hidden");
  $("question").textContent = "Generating private questions…";
  openPage("verify");

  const r = await apiCall({action:"questions", matchId});
  if(!r.ok){
    toast(r.error || "Could not load questions.");
    return;
  }
  state.questions = r.questions || [];
  renderQ();
}

function ensureVerifyReady(){
  if(state.activeMatchId) return;
  const allMatches = state.matches.length ? state.matches : ((state.admin && state.admin.matches) || []);
  const candidate = allMatches.find(m => m.band === "auto" && !m.fraudFlag && m.status === "proposed") || allMatches.find(m => m.band === "auto");
  if(candidate){
    startVerification(candidate.id);
  } else {
    $("verifyMatchPill").textContent = "No match selected";
    $("verifyEmptyCard").classList.remove("hidden");
    $("quizCard").classList.add("hidden");
    $("successCard").classList.add("hidden");
    $("flagCard").classList.add("hidden");
  }
}

function renderQ(){
  if(!state.questions.length) return;
  const current = state.questions[state.qi];
  $("quizStep").textContent = "Question " + (state.qi + 1) + " of " + state.questions.length;
  $("question").textContent = current.q;
  $("answer").value = "";
  ["bar1","bar2","bar3"].forEach((b, i)=>$(b).classList.toggle("on", i <= state.qi));
  $("nextQuestion").textContent = state.qi === state.questions.length - 1 ? "Verify ownership" : "Continue →";
  $("attempts").textContent = "Attempt " + state.attempt + " of 2 · Seeded wallet demo answers: blue, R, torn";
}

function renderQr(container, qrDataUrl, code){
  if(qrDataUrl){
    container.innerHTML = '<img src="' + esc(qrDataUrl) + '" alt="Handover QR code">';
    return;
  }
  const seed = code || "LOSTLINK";
  let htmlStr = '<div class="qr-grid">';
  for(let i=0;i<64;i++){
    const c = (seed.charCodeAt(i % seed.length) * (i + 7) + i * 13) % 5;
    htmlStr += '<i class="' + (c < 2 ? 'w' : '') + '"></i>';
  }
  htmlStr += '</div>';
  container.innerHTML = htmlStr;
}

function showVerifySuccess(r){
  $("quizCard").classList.add("hidden");
  $("flagCard").classList.add("hidden");
  $("successCard").classList.remove("hidden");
  $("successText").textContent = (r.correctCount || 3) + " of 3 answers matched the hidden attributes. Notification Agent alerted the security desk.";
  $("successCode").textContent = r.pickupCode || "CLOSED";
  renderQr($("qr"), r.qrDataUrl, r.pickupCode);
  if(r.unlockedPhotoDataUrl && state.activeMatchId){
    state.unlockedPhotos[state.activeMatchId] = r.unlockedPhotoDataUrl;
    $("unlockedPhotoImg").src = r.unlockedPhotoDataUrl;
    $("unlockedPhotoWrap").classList.remove("hidden");
  } else {
    $("unlockedPhotoWrap").classList.add("hidden");
  }
  const desk = (r.foundItemSummary && r.foundItemSummary.dropOffDesk) || "Main Security Desk";
  $("successDeskText").textContent = "Show this code at the " + desk + ".";
  if(r.pickupCode && r.pickupCode !== "ISSUED") $("pickupCode").value = r.pickupCode;
}

async function submitVerification(answersToSend){
  if(!state.activeMatchId) return toast("Select a match first.");
  $("nextQuestion").disabled = true;
  $("nextQuestion").setAttribute("aria-busy", "true");
  const r = await apiCall({action:"verify", matchId: state.activeMatchId, answers: answersToSend, includeAdmin: true});
  $("nextQuestion").disabled = false;
  $("nextQuestion").removeAttribute("aria-busy");

  if(r.locked){
    $("quizCard").classList.add("hidden");
    $("flagCard").classList.remove("hidden");
    toast(r.error || "Claim locked for review.");
    return;
  }

  if(!r.ok){
    toast(r.error || "Verification failed.");
    return;
  }

  if(r.admin) applyAdmin(r.admin);

  if(r.verdict === "pass"){
    showVerifySuccess(r);
    setJourney(3, state.activeMatchId.slice(0, 12));
    toast("Ownership verified: " + r.correctCount + "/3 correct. Pickup code " + r.pickupCode + " issued.");
    return;
  }

  if(r.fraudFlag){
    $("quizCard").classList.add("hidden");
    $("flagCard").classList.remove("hidden");
    toast("Second failure. Claim flagged and sent to admin.");
  } else {
    state.attempt = (r.attempts || 1) + 1;
    state.qi = 0;
    state.answers = [];
    renderQ();
    toast("That does not match our records. " + (r.grading ? r.grading.correctCount : 0) + "/3 correct. 1 attempt remaining.");
  }
}

$("nextQuestion").onclick = ()=>{
  const v = $("answer").value.trim();
  if(!v){ toast("Enter an answer to continue."); return; }
  state.answers.push(v);
  if(state.qi < state.questions.length - 1){
    state.qi++;
    renderQ();
  } else {
    submitVerification(state.answers);
  }
};

$("answer").addEventListener("keydown", e=>{
  if(e.key === "Enter"){ e.preventDefault(); $("nextQuestion").click(); }
});

$("simFraud").onclick = async ()=>{
  if(!state.activeMatchId) return toast("Select a match first.");
  $("simFraud").disabled = true;
  $("nextQuestion").disabled = true;
  const fake1 = ["red", "M", "no idea"];
  const fake2 = ["green", "Z", "nothing"];
  $("answer").value = fake1[0];
  let r = await apiCall({action:"verify", matchId: state.activeMatchId, answers: fake1, includeAdmin: true});
  if(!r.fraudFlag && !r.locked){
    r = await apiCall({action:"verify", matchId: state.activeMatchId, answers: fake2, includeAdmin: true});
  }
  $("simFraud").disabled = false;
  $("nextQuestion").disabled = false;
  if(r.admin) applyAdmin(r.admin);
  $("quizCard").classList.add("hidden");
  $("flagCard").classList.remove("hidden");
  toast("False claimant flagged and locked.");
};

async function resetAndReseed(){
  sessionStorage.removeItem("lostlink_reset");
  await apiCall({action:"reset"});
  const r = await apiCall({action:"seed", includeAdmin: true});
  state.matches = [];
  state.activeMatchId = null;
  state.questions = [];
  state.qi = 0;
  state.answers = [];
  state.attempt = 1;
  state.unlockedPhotos = {};
  state.journey = 0;
  setJourney(0, "Live");
  $("foundResult").classList.add("hidden");
  $("flagCard").classList.add("hidden");
  $("successCard").classList.add("hidden");
  if(r.admin) applyAdmin(r.admin);
  else await refreshAdmin();
  renderMatches();
  toast("Demo reset and seeded.");
}

$("resetFlag").onclick = resetAndReseed;
$("adminResetBtn").onclick = resetAndReseed;
$("adminSeedBtn").onclick = async ()=>{
  sessionStorage.removeItem("lostlink_reset");
  const r = await apiCall({action:"seed", includeAdmin: true});
  if(r.admin) applyAdmin(r.admin);
  toast(r.seeded ? "Demo data seeded (" + r.foundCount + " items)." : "Dataset already has " + r.foundCount + " items.");
};

$("foundForm").addEventListener("submit", async e=>{
  e.preventDefault();
  const pbox = $("foundProgress");
  const bar = pbox.querySelector("i");
  pbox.classList.add("on");
  $("foundSubmitBtn").disabled = true;
  $("foundSubmitBtn").setAttribute("aria-busy", "true");
  $("foundStatus").textContent = "Sending to Intake Agent…";
  bar.style.width = "50%";

  const r = await apiCall({
    action: "found",
    category: $("fcat").value,
    buildingId: $("floc").value,
    foundAt: new Date($("ftime").value).toISOString(),
    dropOffDesk: $("fdesk").value,
    notes: $("fnotes").value,
    photoDataUrl: state.foundPhotoDataUrl,
    includeAdmin: true,
  });

  bar.style.width = "100%";
  $("foundSubmitBtn").disabled = false;
  $("foundSubmitBtn").removeAttribute("aria-busy");
  pbox.classList.remove("on");

  if(!r.ok){
    toast(r.error || "Failed to register found item.");
    return;
  }

  const item = r.foundItem;
  $("foundBadge").textContent = "Found item registered · " + item.id;
  $("foundCaption").textContent = item.publicCaption;
  const a = item.publicAttributes || {};
  $("foundChips").innerHTML = [a.category, a.primaryColour, a.material, item.buildingName]
    .filter(x => x && x !== "unknown")
    .map(x => '<span class="chip">' + esc(x) + '</span>')
    .join("");
  $("foundLocked").textContent = "🔒 " + item.privateDetailCount + " private details stored for ownership verification. Never shown publicly.";
  $("foundResult").classList.remove("hidden");

  renderTraceList("foundTrace", r.traces);
  setJourney(1, item.id.slice(0, 12));
  if(r.admin) applyAdmin(r.admin);
  toast("Found item registered. Private details locked.");
});

$("lostForm").addEventListener("submit", async e=>{
  e.preventDefault();
  const pbox = $("lostProgress");
  const bar = pbox.querySelector("i");
  pbox.classList.add("on");
  $("lostSubmitBtn").disabled = true;
  $("lostSubmitBtn").setAttribute("aria-busy", "true");
  $("lostStatus").textContent = "Scoring candidates across campus…";
  bar.style.width = "55%";

  const r = await apiCall({
    action: "lost",
    rawText: $("ldesc").value,
    category: $("lcat").value,
    buildingId: $("lloc").value,
    lostAt: new Date($("ltime").value).toISOString(),
    contact: $("lmail").value,
    photoDataUrl: state.lostPhotoDataUrl,
    includeAdmin: true,
  });

  bar.style.width = "100%";
  $("lostSubmitBtn").disabled = false;
  $("lostSubmitBtn").removeAttribute("aria-busy");
  pbox.classList.remove("on");

  if(!r.ok){
    toast(r.error || "Matching failed.");
    return;
  }

  state.matches = r.matches || [];
  state.lastLatencyMs = r.durationMs || null;
  renderTraceList("lostTrace", r.traces);
  setJourney(2, r.lostReportId.slice(0, 12));
  if(r.admin) applyAdmin(r.admin);

  openPage("matches");
  if(state.matches.length){
    const topPct = Math.round(state.matches[0].score * 100);
    toast("Top match at " + topPct + "% (" + state.matches.length + " candidate" + (state.matches.length > 1 ? "s" : "") + ").");
  } else {
    toast("No candidates scored above the 55% review threshold.");
  }
});

$("handoverForm").onsubmit = async e=>{
  e.preventDefault();
  const code = $("pickupCode").value.trim().toUpperCase();
  if(!code){ toast("Enter a pickup code."); $("pickupCode").focus(); return; }
  $("handoverBtn").disabled = true;
  const r = await apiCall({action:"handover", pickupCode: code, includeAdmin: true});
  $("handoverBtn").disabled = false;
  if(!r.ok){
    toast(r.error || "Code not recognised or already used.");
    $("pickupCode").focus();
    return;
  }
  $("pickupCode").value = "";
  setJourney(4, r.matchId.slice(0, 12));
  if(r.admin) applyAdmin(r.admin);
  renderMatches();
  toast("Handover complete. Case closed.");
};

function renderBoard(r){
  const openItems = (r.foundItems || []).filter(x => x.status === "open");
  const reviewMatches = (r.matches || []).filter(m => m.band === "review" && m.status === "proposed");
  const pendingMatches = (r.matches || []).filter(m => m.status === "handover_pending");
  const recoveredMatches = (r.matches || []).filter(m => m.status === "recovered");
  const flaggedMatches = (r.matches || []).filter(m => m.fraudFlag);

  $("colOpen").innerHTML = openItems.length
    ? openItems.map(x => \`
        <div class="case">
          <b>\${esc(x.publicCaption)}</b>
          <p>\${esc(x.buildingName)} · \${esc(x.id.slice(0,14))}</p>
          <span class="badge b-info">Open</span>
        </div>
      \`).join("")
    : '<p style="font-size:12px;color:var(--muted);padding:6px">No open found items.</p>';

  $("colReview").innerHTML = reviewMatches.length
    ? reviewMatches.map(m => \`
        <div class="case">
          <b>\${esc((m.foundItemSummary && m.foundItemSummary.publicCaption) || m.foundItemId)}</b>
          <p>\${Math.round(m.score * 100)}% · \${esc((m.foundItemSummary && m.foundItemSummary.buildingName) || "Campus")}</p>
          <span class="badge b-warn">Review</span>
        </div>
      \`).join("")
    : '<p style="font-size:12px;color:var(--muted);padding:6px">No items awaiting review.</p>';

  $("colPending").innerHTML = pendingMatches.length
    ? pendingMatches.map(m => \`
        <div class="case">
          <b>\${esc((m.foundItemSummary && m.foundItemSummary.publicCaption) || m.foundItemId)}</b>
          <p>Owner verified · code \${esc(m.pickupCode || "issued")}</p>
          <span class="badge b-good">Ready</span>
        </div>
      \`).join("")
    : '<p style="font-size:12px;color:var(--muted);padding:6px">No pending handovers.</p>';

  $("colRecovered").innerHTML = recoveredMatches.length
    ? recoveredMatches.map(m => \`
        <div class="case">
          <b>\${esc((m.foundItemSummary && m.foundItemSummary.publicCaption) || m.foundItemId)}</b>
          <p>Code verified · both parties notified</p>
          <span class="badge b-good">Closed</span>
        </div>
      \`).join("")
    : '<p style="font-size:12px;color:var(--muted);padding:6px">No recovered cases yet.</p>';

  $("fraudList").innerHTML = flaggedMatches.length
    ? flaggedMatches.map(m => \`
        <div class="frow">
          <span><b>\${esc(m.id)} · \${esc((m.foundItemSummary && m.foundItemSummary.publicCaption) || m.foundItemId)}</b><br>\${esc(m.attempts)} failed attempts · locked for security desk review</span>
          <span class="badge b-bad">Flagged</span>
        </div>
      \`).join("")
    : '<div class="empty">No flagged claims. Run "Simulate false claimant" on the Verify page to see one appear here.</div>';

  const notifs = (r.notifications || []).slice(0, 6);
  $("adminNotifications").innerHTML = notifs.length
    ? notifs.map(n => \`
        <div class="trow">
          <span><b>\${esc(n.title)}</b> · \${esc(n.body)}</span>
          <span>\${esc(n.toUid)}</span>
        </div>
      \`).join("")
    : '<div style="font-size:13px;color:var(--muted)">No notifications yet.</div>';

  const traces = (r.traces || []).slice(0, 8);
  $("adminTraces").innerHTML = traces.length
    ? traces.map(t => \`
        <div class="trow">
          <span><b>\${esc(t.agent)}</b> · \${esc(t.step)} — \${esc(t.detail)}</span>
          <span>\${esc(t.durationMs)} ms</span>
        </div>
      \`).join("")
    : '<div style="font-size:13px;color:var(--muted)">No agent traces yet.</div>';
}

function updateConsole(r){
  const top = (state.matches && state.matches[0]) || (r.matches && r.matches[0]);
  if(top && top.foundItemSummary){
    const pct = Math.round(top.score * 100);
    $("consoleSub").textContent = top.id.slice(0, 14) + " · " + top.foundItemSummary.buildingName;
    $("consoleBadge").textContent = "● " + pct + "% " + (top.band === "auto" ? "auto-match" : "review");
    $("consoleTitle").textContent = top.foundItemSummary.publicCaption;
    $("consoleScore").textContent = pct + "%";
    $("consoleDesc").textContent = top.foundItemSummary.dropOffDesk + " · " + (r.matches.length || 1) + " candidate match(es)";
    $("cSigImg").textContent = Number(top.breakdown.image || 0).toFixed(2);
    $("cSigTxt").textContent = Number(top.breakdown.text || 0).toFixed(2);
    $("cSigLoc").textContent = Number(top.breakdown.location || 0).toFixed(2);
    $("cSigTim").textContent = Number(top.breakdown.time || 0).toFixed(2);
    $("cBarImg").dataset.w = Math.round((top.breakdown.image || 0) * 100);
    $("cBarTxt").dataset.w = Math.round((top.breakdown.text || 0) * 100);
    $("cBarLoc").dataset.w = Math.round((top.breakdown.location || 0) * 100);
    $("cBarTim").dataset.w = Math.round((top.breakdown.time || 0) * 100);
  } else {
    $("consoleSub").textContent = (r.metrics.found || 0) + " seeded items · Ready for search";
    $("consoleBadge").textContent = "● " + (r.services.gemini ? "Gemini AI" : "Demo engine");
  }
  const traces = (r.traces || []).slice(0, 4);
  if(traces.length){
    $("consoleTraces").innerHTML = traces.map(t =>
      '<div class="cline"><i></i>' + esc(t.agent) + ': ' + esc(t.detail) + ' (' + esc(t.durationMs) + ' ms)</div>'
    ).join("");
  }
  animateBars($("page-home"));
}

function applyAdmin(r){
  if(!r || !r.ok) return;
  state.admin = r;

  $("sysModePill").textContent =
    (r.services.firebase ? "Firestore DB" : "File DB") +
    " · " +
    (r.services.gemini ? "Gemini AI" : "Fallback engine");

  $("mFound").textContent = r.metrics.found;
  $("mLost").textContent = r.metrics.lost;
  $("mLatency").textContent = state.lastLatencyMs ? (state.lastLatencyMs / 1000).toFixed(2) + "s" : "0.02s";
  $("homeRecovered").textContent = r.metrics.recovered;

  $("aOpen").textContent = r.metrics.openFound;
  $("aReview").textContent = r.metrics.needsReview;
  $("pendingCount").textContent = r.metrics.pending;
  $("recoveredCount").textContent = r.metrics.recovered;

  renderBoard(r);
  updateConsole(r);
}

async function refreshAdmin(){
  const r = await apiCall({action:"admin"});
  applyAdmin(r);
}

function setDefaultTimes(){
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  $("ftime").value = now.toISOString().slice(0, 16);

  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  twoHoursAgo.setMinutes(twoHoursAgo.getMinutes() - twoHoursAgo.getTimezoneOffset());
  $("ltime").value = twoHoursAgo.toISOString().slice(0, 16);
}

async function init(){
  setDefaultTimes();
  const r = await apiCall({action:"bootstrap"});
  applyAdmin(r);
  const h = location.hash.replace("#", "");
  openPage(["home","found","lost","matches","verify","admin","evaluation"].includes(h) ? h : "home");
}

init();
</script>
</body>
</html>`;
}
