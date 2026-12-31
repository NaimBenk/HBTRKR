// npm run test:ui — the gestures no unit test can see, played in an installed browser on the local preview.
// BROWSER=<path> picks another Chromium than the one found.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const wait = ms=>new Promise(done=>setTimeout(done,ms));
const browser = [process.env.BROWSER,
    ...[process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA].filter(Boolean).flatMap(root=>
        ['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe','BraveSoftware/Brave-Browser/Application/brave.exe'].map(name=>join(root,name))),
    '/usr/bin/google-chrome','/usr/bin/chromium','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(path=>path && existsSync(path));
let server, port, chrome, profile, address, control, turn = 0;
const asked = new Map();
const command = (method,params={})=>new Promise(done=>{ asked.set(++turn,done); control.send(JSON.stringify({id:turn,method,params})); });

before(async()=>{
    if(!browser) return;
    // A free port: two runs at once must not share, nor stop, the same server.
    port = await new Promise(done=>{ const probe = createServer().listen(0,'127.0.0.1',()=>{ const {port} = probe.address(); probe.close(()=>done(port)); }); });
    server = spawn(process.execPath,[fileURLToPath(new URL('serve.mjs',import.meta.url))],{env:{...process.env,PORT:port},stdio:'ignore'});
    profile = mkdtempSync(join(tmpdir(),'hbtrk-ui-'));
    chrome = spawn(browser,['--headless=new','--remote-debugging-port=0','--no-first-run','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
    address = await new Promise(done=>{
        let text = '';
        chrome.stderr.on('data',part=>{ text += part; const found=/ws:\/\/([^/]+)\/\S+/.exec(text); if(found) done(found); });
    }).then(([url,host])=>{ control = new WebSocket(url); return new Promise(done=>{ control.onopen=()=>done(host); }); });
    control.onmessage = ({data})=>{ const {id,result} = JSON.parse(data); if(id){ asked.get(id)(result); asked.delete(id); } };
});
after(async()=>{
    chrome?.kill();
    server?.kill();
    await wait(400);
    if(profile) try { rmSync(profile,{recursive:true,force:true}); } catch { /* still held by the browser */ }
});

// Firebase played in the page: nothing leaves the computer, the account and its document are made up.
const cloud = `const fake = globalThis.fakeCloud ??= {files:new Map(),users:null,user:null};
const shot = ref=>({exists:()=>fake.files.has(ref),data:()=>structuredClone(fake.files.get(ref)),metadata:{fromCache:false,hasPendingWrites:false}});
const become = user=>{ fake.auth.currentUser = fake.user = user; return fake.users?.(user); };
export const initializeApp = ()=>({}), initializeFirestore = ()=>({}), memoryLocalCache = ()=>({}), deleteField = ()=>null;
export const browserLocalPersistence = {}, indexedDBLocalPersistence = {};
export const initializeAuth = ()=>fake.auth = {currentUser:null};
export const onAuthStateChanged = (auth,tell)=>{ fake.users = tell; queueMicrotask(()=>tell(null)); };
export const signInWithEmailAndPassword = async(auth,email)=>{ become({uid:'demo',email}); };
export const createUserWithEmailAndPassword = signInWithEmailAndPassword, sendPasswordResetEmail = async()=>{};
export const signOut = async()=>{ become(null); };
export const doc = (db,...path)=>path.join('/');
export const getDocFromServer = async ref=>shot(ref);
export const onSnapshot = (ref,options,tell)=>{ queueMicrotask(()=>tell(shot(ref))); return ()=>{}; };
export const runTransaction = async(db,work)=>work({get:async ref=>shot(ref),set:(ref,value)=>fake.files.set(ref,value),update:(ref,value)=>fake.files.set(ref,{...fake.files.get(ref),...value})});`;

const sample = readFileSync(new URL('preview-data.mjs',import.meta.url),'utf8');
// A fresh page, as on a phone or a computer, with the errors it reports.
async function page({phone=true,welcome=false,motion='no-preference',account=false,habit='',day=''}={}){
    // One private context each: pages running side by side never share their storage.
    const {browserContextId} = await command('Target.createBrowserContext');
    const {targetId} = await command('Target.createTarget',{url:'about:blank',browserContextId});
    const socket = new WebSocket('ws://'+address+'/devtools/page/'+targetId), waiting = new Map(), errors = [];
    await new Promise(done=>{ socket.onopen=done; });
    socket.onmessage = ({data})=>{
        const {id,result,method,params} = JSON.parse(data);
        if(id){ waiting.get(id)(result); waiting.delete(id); }
        if(method==='Fetch.requestPaused') send('Fetch.fulfillRequest',{requestId:params.requestId,responseCode:200,body:Buffer.from(habit ? sample.replaceAll('Hydratation',habit) : cloud).toString('base64'),
            responseHeaders:[{name:'Content-Type',value:'text/javascript'},{name:'Access-Control-Allow-Origin',value:'*'}]});
        if(method==='Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description);
        if(method==='Runtime.consoleAPICalled' && ['error','warning'].includes(params.type)) errors.push(params.args.map(part=>part.description || part.value).join(' '));
        if(method==='Audits.issueAdded') errors.push(JSON.stringify(params.issue));
    };
    let last = 0;
    const send = (method,params={})=>new Promise(done=>{ waiting.set(++last,done); socket.send(JSON.stringify({id:last,method,params})); });
    const run = async source=>{
        const {result,exceptionDetails} = await send('Runtime.evaluate',{expression:'(async()=>{'+source+'})()',awaitPromise:true,returnByValue:true,userGesture:true});
        if(exceptionDetails) throw new Error(exceptionDetails.exception?.description);
        return result.value;
    };
    const until = async(source,label=source)=>{
        for(let tries=0;tries<80;tries++){ if(await run('return !!('+source+')').catch(()=>false)) return; await wait(100); }
        assert.fail('never happened: '+label);
    };
    await send('Page.enable'); await send('Runtime.enable'); await send('Audits.enable');
    // Several pages run side by side: each must believe it is the one in front.
    await send('Emulation.setFocusEmulationEnabled',{enabled:true});
    await send('Emulation.setDeviceMetricsOverride',{width:phone?390:1440,height:phone?844:900,deviceScaleFactor:1,mobile:phone});
    await send('Emulation.setTouchEmulationEnabled',{enabled:phone});
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:(welcome?'':"localStorage.setItem('hbtrk:welcome','1')")});
    // Another day than today, for what only happens at some time of the year.
    if(day) await send('Page.addScriptToEvaluateOnNewDocument',{source:"{ const Real=Date, shift=new Real('"+day+"T12:00')-Real.now(); globalThis.Date=class extends Real{ constructor(...parts){ parts.length ? super(...parts) : super(Real.now()+shift); } static now(){ return Real.now()+shift; } }; }"});
    if(account) await send('Fetch.enable',{patterns:[{urlPattern:'https://www.gstatic.com/firebasejs/*'}]});
    if(habit) await send('Fetch.enable',{patterns:[{urlPattern:'*/preview-data.mjs'}]});
    await send('Page.navigate',{url:'http://127.0.0.1:'+port+(account ? '/' : '/?preview=1')});
    await until(account ? "document.querySelector('#authModal').classList.contains('flex')" : "document.querySelector('#menuRecap svg') && !document.documentElement.classList.contains('opening') && document.querySelector('.month-task-card,#dayHabitsList > *')");
    const touch = (type,...points)=>send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y])=>({x,y}))});
    return {run,until,errors,send,touch,
        async key(key,code){ for(const type of ['keyDown','keyUp']) await send('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:code}); await wait(450); },
        mode:async name=>{ await run("document.querySelector('#mobileDayModeToggle button').click()"); await wait(400); await run("document.querySelector('.wheel-menu [data-mode="+name+"]').click()"); await until("document.documentElement.dataset.mode==='"+name+"'"); await wait(200); await run(settle); },
        // Asked to the browser, not to the page: a page may be gone before it answers.
        close:()=>command('Target.disposeBrowserContext',{browserContextId})};
}
const ui = (name,options,body)=>test(name,{skip:!browser && 'no Chromium found'},async()=>{
    const view = await page(options);
    await body(view);
    assert.deepEqual(view.errors,[]);
    await view.close();
});
// Measured on the final picture, not halfway through an entrance.
const settle = "for(let turn=0;turn<4;turn++){ await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))); for(const a of document.getAnimations()) if(Number.isFinite(a.effect.getComputedTiming().endTime)) a.finish(); }";
const shut = "document.querySelector('#modalMonth').classList.contains('hidden')";

describe('in a browser',{concurrency:3,timeout:120000},()=>{

// Escape reaches the page as the back gesture of a phone does: through CloseWatcher alone.
const backOnly = "addEventListener('keydown',event=>{ if(event.key==='Escape') event.stopImmediatePropagation(); },true)";

ui('back leaves the options, the presentation, then the report, one step at a time',{},async({run,until,key})=>{
    await run(backOnly);
    await run("document.querySelector('#burgerBtn').click()"); await wait(400);
    await run("document.querySelector('#menuOptions').click()"); await wait(300);
    await key('Escape',27);
    assert.equal(await run("return document.querySelector('#optionsPane').hidden && document.querySelector('#navPanel').ariaHidden"),'false');
    await run("document.querySelector('#menuRecap').click()"); await until('!'+shut);
    await wait(400);
    await run("document.querySelector('#monthPrettyBtn').click()"); await until("document.querySelector('.episode-dialog[open]')");
    await run("document.querySelector('.episode-dialog form').requestSubmit()"); await until("document.querySelector('.stage-sheet')");
    await key('Escape',27);
    assert.equal(await run("return document.querySelector('#modalMonth').classList.contains('is-presenting')"),false);
    assert.equal(await run('return '+shut),false);
    await key('Escape',27);
    assert.equal(await run('return '+shut),true);
});

for(const motion of ['no-preference','reduce']) ui('every page of the presentation holds in its frame, upright and lying · motion '+motion,{motion},async({run,until,key,send})=>{
    await run("document.querySelector('#menuRecap').click()"); await until('!'+shut); await wait(400);
    await run("document.querySelector('#monthPrettyBtn').click()"); await until("document.querySelector('.episode-dialog[open]')");
    await run("document.querySelector('.episode-dialog form').requestSubmit()"); await until("document.querySelector('.stage-sheet')");
    for(const [width,height] of [[390,844],[844,390]]){
        await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true}); await wait(700);
        for(let more=true;more;){
            await run(settle);
            // The page at rest: a finished entrance still counts in the scrollable size for a frame.
            const state = await run("const s=document.querySelector('.stage-sheet'); s.classList.remove('is-entering'); const b=s.querySelector('.stage-content'); return {title:s.querySelector('h2').textContent,over:Math.max(b.scrollHeight-b.clientHeight,b.scrollWidth-b.clientWidth),sheets:document.querySelectorAll('.stage-sheet').length,said:s.closest('.summary-card').querySelector('[role=status]').textContent,last:document.querySelector('.stage-next').disabled}");
            assert.equal(state.sheets,1);
            assert.ok(state.over<=2,width+' '+state.title+' overflows by '+state.over);
            assert.ok(state.said.startsWith(state.title));
            more = !state.last;
            if(more) await run("document.querySelector('.stage-next').click()");
        }
        await run("while(!document.querySelector('.stage-prev').disabled) document.querySelector('.stage-prev').click()");
    }
    await key('Escape',27);
});

ui('back gives up a new habit, pressing beside a slot keeps its colour',{},async({run,until,key,touch,mode})=>{
    await run(backOnly);
    await mode('habits');
    const habits = "return document.querySelectorAll('#dayHabitsList [data-habit-row]').length";
    const count = await run(habits);
    await run("document.querySelector('#addHabitBtn,#dayAdd').click()"); await until("!document.querySelector('#modalAddHabit').classList.contains('hidden')");
    await run("document.querySelector('#habitNameInput').value='Essai'");
    await key('Escape',27);
    assert.equal(await run("return document.querySelector('#modalAddHabit').classList.contains('hidden')"),true);
    assert.equal(await run(habits),count);
    // A list of tasks left by mistake is found again, Cancel really drops it.
    await mode('tasks');
    const add = "document.querySelector('#dayAdd').click()", list = "document.querySelector('#textInputMultiline').value";
    await run(add); await run(list+"='Pain\\nLait'"); await key('Escape',27);
    assert.equal(await run("return document.querySelector('#textInputModal').classList.contains('hidden')"),true);
    await run(add); assert.equal(await run('return '+list),'Pain\nLait');
    await run("document.querySelector('#textInputCancel').click()");
    await run(add); assert.equal(await run('return '+list),'');
    await key('Escape',27);
    await mode('schedule');
    const open = "document.querySelector('.schedule-slot:not(.is-shift)').click()";
    const colour = "return [...document.querySelectorAll('.slot-colors button')].findIndex(button=>button.ariaPressed==='true')";
    await run(open); await until("document.querySelector('.slot-colors')");
    const before = await run(colour);
    await run("document.querySelectorAll('.slot-colors button')["+((before+1)%6)+"].click()");
    // Sent together: on a busy computer, a wait in between turns the tap into a long press.
    await Promise.all([touch('touchStart',[195,8]),touch('touchEnd')]);
    await until("!document.querySelector('.work-dialog[open]')"); await wait(400);
    await run(open); await until("document.querySelector('.slot-colors')");
    assert.equal(await run(colour),(before+1)%6);
});

ui('the right-hand column keeps its seats from one mode to the next',{},async({run,mode})=>{
    const seats = "return [...document.querySelectorAll('#actionDock > *')].filter(x=>x.offsetWidth).map(x=>{const r=x.getBoundingClientRect();return Math.round(r.bottom)+' '+Math.round(r.right)}).sort()";
    const bottom = {};
    for(const name of ['notes','badging','schedule']){ await mode(name); await run(settle); bottom[name] = await run(seats); }
    assert.deepEqual(bottom.schedule,bottom.badging);
    // The column stands on the same foot, and the menu always crowns it.
    const foot = name=>Math.max(...bottom[name].map(seat=>Number(seat.split(' ')[0])));
    assert.equal(foot('notes'),foot('badging'));
    for(const name of ['notes','badging','schedule','tasks','habits']){
        await mode(name); await run(settle);
        assert.ok(await run("const top=node=>node.getBoundingClientRect().top; const menu=document.querySelector('#burgerBtn'); return [...document.querySelectorAll('#actionDock > *')].every(x=>!x.offsetWidth || x===menu || top(x)>top(menu) || x.getBoundingClientRect().right<menu.getBoundingClientRect().left+1)"),name);
        assert.ok(await run("return [...document.querySelectorAll('#actionDock .mobile-mode-toggle')].every(x=>x.offsetWidth<=60)"),name);
    }
    assert.equal(await run("return document.querySelectorAll('#actionDock .is-leaving').length"),0);
});

ui('a backup brings every task back, whatever the account holds since',{},async({run,until,key,mode})=>{
    // The account has a habit chosen as a goal, the file knows neither.
    await mode('habits');
    await run("document.querySelector('.habit-day-button:not(.is-goal)').focus()");
    await run("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',shiftKey:true,bubbles:true}))"); await wait(300);
    await run("[...document.querySelectorAll('.selection-tools [data-action=star]')].find(button=>button.offsetWidth).click()"); await wait(500);
    await key('Escape',27);
    assert.ok(await run("return document.querySelectorAll('.habit-day-button.is-goal').length"));
    const tasks = ['Simple','Reportée'].map((name,i)=>({id:'back-'+i,name,date:'2026-01-0'+(i+1),kind:'task',status:'pending',...(i ? {rolloverFromId:'gone',rolloverRootId:'gone'} : {})}));
    const backup = {habits:[],completions:{},tasks};
    await run("const input=document.querySelector('input[type=file]'), box=new DataTransfer(); box.items.add(new File(["+JSON.stringify(JSON.stringify(backup))+"],'b.json',{type:'application/json'})); input.files=box.files; input.dispatchEvent(new Event('change',{bubbles:true}))");
    await until("document.querySelector('.confirm-dialog[open]')");
    await run("[...document.querySelectorAll('.confirm-dialog button')].at(-1).click()"); await wait(2500);
    await run("location.hash='#/day/2026-01-02'"); await wait(700);
    if(await run("return document.documentElement.dataset.mode")!=='tasks') await mode('tasks');
    assert.match(await run("return document.querySelector('#dayHabitsList').innerText"),/Reportée/);
    assert.doesNotMatch(await run('return document.body.innerText'),/concurrente/);
});

ui('the column holds on a short phone, undo and redo included',{},async({run,mode,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:601,deviceScaleFactor:1,mobile:true});
    await mode('tasks');
    for(const press of ['.mobile-task-button','.mobile-task-button','#undoButton']){ await run("document.querySelector('"+press+"').click()"); await wait(400); }
    for(const name of ['badging','schedule']){
        await mode(name); await run(settle);
        const seats = await run("return [...document.querySelectorAll('#actionDock > *')].filter(x=>x.offsetWidth).map(x=>{const r=x.getBoundingClientRect();return [r.top,r.bottom]}).sort((a,b)=>a[0]-b[0])");
        assert.ok(seats[0][0]>=0 && seats.at(-1)[1]<=601,JSON.stringify(seats));
        for(let i=1;i<seats.length;i++) assert.ok(seats[i][0]>=seats[i-1][1]-1,JSON.stringify(seats));
    }
});

ui('the show tells habits, looks back and never lists a task',{day:'2026-11-20'},async({run,until})=>{
    await run("document.querySelector('#menuRecap').click()"); await until('!'+shut); await wait(400);
    assert.doesNotMatch(await run("return document.querySelector('#monthSummary').textContent"),/Tâche/);
    await run("document.querySelector('#monthPrettyBtn').click()"); await until("document.querySelector('.episode-dialog[open]')");
    await run("const form=document.querySelector('.episode-dialog form'); for(const [name,text] of [['worked','Me lever tôt'],['failed','Le téléphone']]) [...form.elements].find(field=>field.name.split('.')[1]===name).value=text; form.dispatchEvent(new Event('change'))");
    // A photo stays in the browser and gets its page. The place for it comes once their store is open.
    await until("document.querySelector('.episode-photo-add input')");
    await run("const canvas=document.createElement('canvas'); canvas.width=2400; canvas.height=1200; canvas.getContext('2d').fillRect(0,0,2400,1200); const blob=await new Promise(done=>canvas.toBlob(done,'image/png')); const box=new DataTransfer(); box.items.add(new File([blob],'a.png',{type:'image/png'})); box.items.add(new File(['x'],'b.png',{type:'image/png'})); const input=document.querySelector('.episode-photo-add input'); input.files=box.files; input.dispatchEvent(new Event('change',{bubbles:true}))");
    await until("document.querySelector('.episode-photos img')?.naturalWidth");
    assert.equal(await run("return document.querySelector('.episode-photos img').naturalWidth"),1600);
    assert.match(await run("return document.querySelector('.episode-help').textContent"),/^1 photo/);
    await run("document.querySelector('.episode-dialog form').requestSubmit()"); await until("document.querySelector('.stage-sheet')");
    const titles = [];
    for(let more=true;more;){
        titles.push(await run("return document.querySelector('.stage-sheet').innerText"));
        more = await run("const next=document.querySelector('.stage-next'); if(next.disabled) return false; next.click(); return true");
    }
    const all = titles.join('\n');
    assert.match(all,/Me lever tôt[^]*Le téléphone/); assert.match(all,/Le mois en photos/); assert.match(all,/Synthèse/);
    assert.doesNotMatch(all,/Tâche|Régularité/);
});

ui('December looks back on the year in one frame, its draft is never shown',{day:'2026-12-29'},async({run,until})=>{
    const open = async()=>{ await run("document.querySelector('#monthPrettyBtn').click()"); await until("document.querySelector('.episode-dialog[open] .episode-year')"); };
    await run("document.querySelector('#menuRecap').click()"); await until('!'+shut); await wait(400);
    await open();
    assert.deepEqual(await run("return [...document.querySelector('.episode-dialog form').elements].map(x=>x.name).filter(name=>/worked|failed|lesson|draft/.test(name))"),['2026.draft']);
    const draft = 'Le téléphone, tous les soirs. '.repeat(20)+'\n👨‍👩‍👦 fin';
    await run("const {elements}=document.querySelector('.episode-dialog form'); elements['2026.draft'].value="+JSON.stringify(draft)+"; for(let at=1;at<15;at++){ const line=elements['2026.win'+at]; line.value=at>1 ? 'Une réussite racontée sur toute la longueur permise par le champ '+at : 'Réparer le vélo'; line.dispatchEvent(new Event('input')); } document.querySelector('.episode-dialog form').requestSubmit()");
    await until("document.querySelector('.stage-sheet')");
    const pages = [];
    for(let more=true;more;){
        pages.push(await run("return [document.querySelector('.stage-sheet').innerText,[...document.querySelectorAll('.stage-look section')].map(x=>x.className+' '+x.querySelectorAll('li').length),(({scrollHeight,clientHeight})=>scrollHeight-clientHeight)(document.querySelector('.stage-content')),document.querySelector('.stage-sheet h2').textContent]"));
        more = await run("const next=document.querySelector('.stage-next'); if(next.disabled) return false; next.click(); return true");
    }
    assert.doesNotMatch(pages.map(([text])=>text).join(),/téléphone|brouillon/i);
    // The goals of the year, reached then missed, have their page; what was never planned has the next one.
    const look = pages.filter(([,bands])=>bands.length);
    assert.deepEqual(look[0][1].map(band=>band.split(' ')[0]),['is-reached','is-missed']);
    // Long lines take more pages, never the place of the footer.
    assert.ok(look.length>2 && look.slice(1).every(([,bands])=>bands.length===1 && bands[0].startsWith('is-extra')));
    assert.equal(look.slice(1).reduce((sum,[,[band]])=>sum+Number(band.split(' ')[1]),0),14);
    for(const [,,over,title] of look) assert.ok(over<=2,title+' overflows by '+over);
    assert.match(look[0][0],/Objectifs 2026[^]*Courir 10 km[^]*Dormir 8 h/);
    assert.match(look[1][0],/Réparer le vélo/);
    await run("document.querySelector('.stage-sheet').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await wait(400);
    await open();
    assert.equal(await run("return document.querySelector('.episode-year textarea').value"),draft);
});

ui('the yearly report is the end of the December episode, with nothing to fill in again',{},async({run,until})=>{
    const titles = "const titles=[]; for(;;){ titles.push(document.querySelector('.stage-sheet h2').textContent); const next=document.querySelector('.stage-next'); if(next.disabled) return titles; next.click(); }";
    await run("document.querySelector('#menuYearRecap').click()"); await until("!document.querySelector('#modalYear').classList.contains('hidden')"); await wait(400);
    await run("document.querySelector('#yearPrettyBtn').click()"); await until("document.querySelector('.stage-sheet')");
    assert.equal(await run("return !!document.querySelector('.episode-dialog')"),false);
    const alone = await run(titles);
    assert.ok(alone.some(title=>/^Habitudes/.test(title)));
    assert.equal(await run("return new Set([...document.querySelectorAll('.stage-ranks.is-year .stage-months')].map(row=>row.children.length)).size<2"),true);
});

ui('a dragged task says where it lands, a step keeps the selection, picked is not done',{},async({run,touch,mode})=>{
    await mode('tasks');
    const rows = "[...document.querySelectorAll('#dayHabitsList [data-task-id]')]", face = "querySelector('button:not(.tree-toggle)')";
    const at = (text,part=.5)=>run("const box="+rows+".find(row=>row.innerText.includes('"+text+"'))."+face+".getBoundingClientRect(); return [box.x+box.width/2,box.y+box.height*"+part+"]");
    const parent = text=>run("const all="+rows+", id=all.find(row=>row.innerText.includes('"+text+"')).dataset.parentId; return all.find(row=>row.dataset.taskId===id)?."+face+".innerText.trim() || ''");
    const drag = async(from,to,part,dx=0)=>{
        await run(rows+".find(row=>row.innerText.includes('"+from+"')).scrollIntoView({block:'center',behavior:'instant'})"); await run(settle);
        const [x,y] = await at(from);
        await touch('touchStart',[x,y]); await wait(560);
        // The bar of actions may have moved the list.
        const [,end] = await at(to,part);
        for(let step=1;step<6;step++){ await touch('touchMove',[x+dx*step/5,y+(end-y)*step/5]); await wait(30); }
        await wait(80);
        const said = await run("return document.querySelector('.task-drag-badge span').textContent");
        await touch('touchEnd'); await wait(400); await run(settle);
        assert.equal(await run("return document.querySelectorAll('.task-drag-badge,.drop-line,.is-drop-parent,.is-task-drag-source').length"),0);
        return said;
    };
    // On the heart of a row that holds others: inside it. Straight down past a plain row: out, beside it.
    assert.match(await drag('Envoyer le dossier','Relire le montage',.5),/^Dans · Relire/);
    assert.match(await parent('Envoyer le dossier'),/Relire le montage/);
    await drag('Envoyer le dossier','Appeler Mamie',.95);
    assert.equal(await parent('Envoyer le dossier'),'');
    assert.match(await drag('Envoyer le dossier','Appeler Mamie',.95,40),/Dans · Appeler Mamie/);
    assert.match(await parent('Envoyer le dossier'),/Appeler Mamie/);
    const pick = text=>run("const button="+rows+".find(row=>row.innerText.includes('"+text+"'))."+face+"; button.focus(); button.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',shiftKey:true,bubbles:true}))");
    await pick('Préparer');
    for(let step=0;step<2;step++){ await run("document.querySelector('.selection-tools:not([hidden]) [data-action=down]').click()"); await run(settle); }
    assert.equal(await run("return "+rows+".findIndex(row=>row.matches('.is-task-selected'))>1"),true);
    assert.ok(await run("return document.querySelector('.selection-tools:not([hidden]) [data-action=check]')"));
    assert.ok(await run("const css=node=>getComputedStyle(node), row=document.querySelector('.is-task-selected'); return css(row."+face+").backgroundColor!==css(document.querySelector('.mobile-task-button[data-status=done]')).backgroundColor"));
});

ui('the installed application takes the colours of the theme, the pay slip hides the daily amounts',{day:'2026-11-20'},async({run,until,mode})=>{
    const links = "return ['manifest','apple-touch-icon'].map(rel=>document.querySelector('link[rel='+rel+']').getAttribute('href'))";
    await until("document.querySelector('link[rel=manifest]').getAttribute('href').startsWith('/icons/theme/')");
    const [manifest,icon] = await run(links);
    assert.equal(manifest.slice(0,26),icon.slice(0,26));
    assert.equal(await run("const {icons}=await (await fetch('"+manifest+"')).json(); return (await Promise.all(icons.map(({src})=>createImageBitmap ? fetch(src).then(r=>r.blob()).then(createImageBitmap).then(({width})=>width) : 0))).join()"),'192,512,192,512');
    await run("document.querySelector('.theme-slider [data-mode=light],[data-mode=light]').click()");
    await until("document.querySelector('link[rel=manifest]').getAttribute('href')!=='"+manifest+"'");
    await mode('badging');
    await run("document.querySelector('.share-pay').click()"); await until("document.querySelector('.time-report')");
    assert.match(await run("return document.querySelector('.report-lead').textContent"),/€/);
    assert.doesNotMatch(await run("return document.querySelector('.time-report table').textContent"),/€|Montant/);
});

ui('the bar of a computer moves like the column of the phone, the shared pay slip says the breaks',{day:'2026-11-20',phone:false},async({run,until})=>{
    const go = async name=>{ await run("document.querySelector('.mode-rail [data-mode="+name+"]').click()"); await until("document.documentElement.dataset.mode==='"+name+"'"); };
    // Seen as it happens: what leaves is a picture that goes, what stays keeps its place in the end.
    await run("window.left=[]; new MutationObserver(list=>{ for(const {addedNodes} of list) for(const node of addedNodes) if(node.classList?.contains('is-leaving')) left.push([node.id,Math.round(node.getBoundingClientRect().right)]); }).observe(document.querySelector('#deskTools'),{childList:true,subtree:true})");
    await go('badging'); await wait(700);
    await run("window.arrivals=0; const seen=new Set(), {animate}=Element.prototype; Element.prototype.animate=function(...args){ if(this.closest('#deskTools')) arrivals++; return animate.apply(this,args); }");
    await go('notes'); await wait(700);
    assert.ok(await run('return arrivals')>3);
    await go('schedule'); await wait(700);
    assert.ok((await run('return left')).some(([id])=>id==='dockCapsule'));
    await go('badging'); await wait(700);
    assert.equal(await run("return document.querySelectorAll('#deskTools .is-leaving').length"),0);
    const seats = await run("return [...document.querySelectorAll('#deskTools > *')].filter(x=>x.offsetWidth).map(x=>{const r=x.getBoundingClientRect();return [r.left,r.right]})");
    for(let i=1;i<seats.length;i++) assert.ok(seats[i][0]>=seats[i-1][1],JSON.stringify(seats));

    await run("Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{ window.shared=data; }}); document.querySelector('.share-pay').click()");
    await until("document.querySelector('.report-actions')");
    await run("document.querySelector('.report-actions .app-button--primary').click()");
    assert.match(await run('return shared.text'),/16:00 – 23:30 · Pause 30 min · 07 h 00/);
});

ui('a slanted swipe moves nothing, a new slot is not pressed by the finger that made it',{},async({run,until,touch,mode})=>{
    await mode('tasks');
    const order = "return [...document.querySelectorAll('.mobile-task-row')].map(x=>x.dataset.taskId).join()";
    const before = await run(order);
    const [x,y] = await run("const r=document.querySelectorAll('.mobile-task-button')[1].getBoundingClientRect(); return [r.left+r.width/2,r.top+r.height/2]");
    // Start and first move leave together: on a busy machine a pause would be a real long press.
    touch('touchStart',[x-50,y]); touch('touchMove',[x-36,y-14]);
    for(let i=3;i<=12;i++){ await wait(50); await touch('touchMove',[x-50+i*8,y-i*8]); }
    await touch('touchEnd'); await wait(500);
    assert.equal(await run(order),before);
    await mode('schedule');
    const [a,b] = await run("const r=document.querySelector('.schedule-scroll').getBoundingClientRect(); return [r.left+r.width/2,r.top+r.height*.6]");
    touch('touchStart',[a,b]); await touch('touchEnd');
    await until("document.querySelector('.work-dialog[open]')"); await wait(500);
    assert.equal(await run("return document.activeElement.tagName"),'TEXTAREA');
});

ui('the tutorial holds on a small phone and keeps the modes that were ticked',{welcome:true},async({run,until,send})=>{
    await send('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:1,mobile:true});
    await until("document.querySelector('#welcome[open]')");
    await run("document.querySelectorAll('#welcome [data-mode]').forEach((button,i)=>{ if(i<2) button.click(); })");
    await run(settle);
    let steps = 0;
    while(await run("return !!document.querySelector('#welcome[open]')") && steps<20){
        assert.ok(await run("const d=document.querySelector('#welcome'); return d.scrollWidth<=d.clientWidth+1 && d.getBoundingClientRect().bottom<=innerHeight+1 && d.scrollHeight<=d.clientHeight+1"),'step '+steps);
        await run("document.querySelector('#nextWelcome').click()"); await run(settle);
        steps++;
    }
    assert.ok(steps>2 && steps<20);
    assert.equal(await run("return JSON.parse(localStorage.getItem('hbtrk:appearance')).modes.length"),2);
});

ui('the day still changes, and says so, after a visit to the calendar',{},async({run,until})=>{
    for(const view of ['home','day']){ await run("document.querySelector('#menuCalendar').click()"); await until("document.documentElement.dataset.view==='"+view+"'"); await wait(500); }
    const before = await run('return location.hash');
    await run("document.querySelector('#nextDay').click()"); await wait(500);
    assert.notEqual(await run('return location.hash'),before);
    assert.ok(await run("const status=document.querySelector('#viewStatus'); return status.getClientRects().length && status.textContent"));
});

ui('the calendar comes back on the same day after the phone was turned during the show',{},async({run,until,key,send})=>{
    const turn = async(width,height)=>{ await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true,
        screenOrientation:width>height ? {type:'landscapePrimary',angle:90} : {type:'portraitPrimary',angle:0}}); await wait(700); };
    const today = "const day=document.querySelector('.compact-day.is-focused-day,.compact-day.is-today'); const {top,bottom}=day.getBoundingClientRect(); return bottom>0 && top<innerHeight";
    await run("document.querySelector('#menuCalendar').click()"); await wait(1100);
    assert.ok(await run(today),'start');
    await run("document.querySelector('#menuRecap').click()"); await wait(800);
    await run("document.querySelector('#monthPrettyBtn').click()"); await until("document.querySelector('.episode-dialog[open]')");
    await run("document.querySelector('.episode-dialog form').requestSubmit()"); await until("document.querySelector('.stage-sheet')"); await wait(600);
    await turn(844,390); await key('Escape',27); await wait(400); await key('Escape',27); await wait(400);
    assert.ok(await run(today),'lying');
    await turn(390,844);
    assert.ok(await run(today),'upright');
});

ui('emptying a list from the selection bar leaves the keyboard on the page',{},async({run,mode})=>{
    for(const [name,row] of [['tasks','.mobile-task-button'],['habits','.habit-day-button']]){
        await mode(name);
        for(let left=9;left && await run("return !!document.querySelector('"+row+"')");left--){
            await run("const button=document.querySelector('"+row+"'); button.focus(); button.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' ',shiftKey:true,bubbles:true}))"); await wait(200);
            await run("const trash=[...document.querySelectorAll('.selection-tools [data-action=trash]')].find(button=>button.offsetWidth); trash.focus(); trash.click()"); await wait(500);
            const confirm = "document.querySelector('.confirm-dialog[open] button:last-of-type')";
            if(await run('return !!'+confirm)){ await run("[...document.querySelectorAll('.confirm-dialog[open] button')].at(-1).click()"); await wait(500); }
            assert.notEqual(await run('return document.activeElement.tagName'),'BODY',name);
        }
        assert.equal(await run("return document.querySelectorAll('"+row+"').length"),0);
    }
});

ui('a title folds what is indented below it and nothing else, touching a note opens it unless it is such a title',{},async({run,until,mode})=>{
    await mode('tasks');
    await run("document.querySelector('#dayAdd').click(); document.querySelector('#textInputMultiline').value='.Maison\\n-Dépoussiérer\\n-Balayer\\n--Le salon\\nPoster la lettre'; document.querySelector('#textInputForm').requestSubmit()");
    const named = text=>"[...document.querySelectorAll('.mobile-task-row')].find(row=>row.textContent.includes('"+text+"'))";
    await until(named('Poster'));
    await run(settle);
    // At the full width like the goals of the year, the task that follows a little apart.
    const seat = text=>run("const r="+named(text)+".querySelector('.mobile-task-main').getBoundingClientRect(); return [r.left,r.width].map(Math.round)");
    assert.deepEqual(await seat('Dépoussiérer'),await seat('Poster'));
    assert.ok((await seat('Le salon'))[0]>(await seat('Balayer'))[0]);
    await run(named('Maison')+".querySelector('.tree-toggle').click()"); await wait(400);
    assert.deepEqual(await run("return ['Dépoussiérer','Balayer','Le salon','Poster'].map(text=>[...document.querySelectorAll('.mobile-task-row')].find(row=>row.textContent.includes(text)).hidden)"),[true,true,true,false]);

    await mode('notes');
    const note = text=>"[...document.querySelectorAll('.note-row')].find(row=>row.textContent.includes('"+text+"'))";
    await until(note('Lyon'));
    const touch = async text=>{ await run(note(text)+".querySelector('.note-copy').click()"); await wait(350); };
    const opened = "document.querySelector('.note-dialog[open]')";
    await run("document.querySelector('#dayAdd').click()"); await until(opened);
    await run("const area=document.querySelector('.note-dialog textarea'); area.value='.Voyage\\n-Billets\\nCourses'; area.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('.note-dialog form').requestSubmit()");
    await until(note('Billets')); await until('!'+opened); await wait(400);
    for(const folded of [true,false]){
        await touch('Voyage');
        assert.deepEqual(await run('return ['+note('Billets')+'.hidden,'+note('Courses')+'.hidden,!!'+opened+']'),[folded,false,false]);
    }
    // A note opens even with others below it, and so does a title with nothing to fold.
    for(const text of ['Courses','Lyon','Anecdotes']){
        await touch(text);
        assert.ok(await run("return "+opened+"?.querySelector('textarea').value.includes('"+text+"')"),text);
        assert.equal(await run('return '+note('nouveau contact')+'.hidden'),false);
        await run(opened+'.close()'); await until('!'+opened); await wait(300);
    }
});

ui('the column of the phone is back after signing out from the menu and in again',{account:true},async({run,until})=>{
    const signIn = async()=>{
        await run("document.querySelector('#authEmail').value='demo@example.test'; document.querySelector('#authPassword').value='demo'; document.querySelector('#authForm').requestSubmit()");
        await until("document.querySelector('#authModal').classList.contains('hidden') && !document.documentElement.classList.contains('opening')"); await wait(600);
        await run(settle);
    };
    const column = "return ['actionDock','burgerBtn','dayAdd'].map(id=>{ const e=document.getElementById(id); return e.checkVisibility({opacityProperty:true,visibilityProperty:true}) && e.getBoundingClientRect().width>0; })";
    await signIn();
    const first = await run(column);
    assert.equal(first[0] && first[1],true);
    for(let turn=0;turn<2;turn++){
        await run("document.querySelector('#burgerBtn').click()"); await wait(500);
        await run("document.querySelector('#menuLogout').click()");
        await until("document.querySelector('#authModal').classList.contains('flex')"); await wait(400);
        await signIn();
        assert.deepEqual(await run(column),first);
        // An empty account is asked for the goals of the month.
        await run("document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close())"); await wait(400);
        assert.equal(await run("return document.elementFromPoint(...(r=>[r.left+r.width/2,r.top+r.height/2])(document.querySelector('#burgerBtn').getBoundingClientRect())).closest('button')?.id"),'burgerBtn');
    }
});

ui('a shift added in the pay page writes its task of the day, both leave with one undo',{},async({run,until,mode})=>{
    await mode('badging');
    await run("[...document.querySelectorAll('.mobile-mode-option')].find(b=>b.textContent==='Tous les jours').click()"); await until("document.querySelector('.empty-shift')");
    await run("document.querySelector('.empty-shift').click()"); await until("document.querySelector('.work-dialog[open] input[type=time]')");
    await run("const now=new Date(); document.querySelector('.work-dialog input[type=date]').value=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(part=>String(part).padStart(2,'0')).join('-')");
    await run("const [from,to]=document.querySelectorAll('.work-dialog input[type=time]'); from.value='12:30'; to.value='20:00'; document.querySelector('.work-dialog form').requestSubmit()");
    await until("!document.querySelector('.work-dialog[open]')"); await wait(400);
    await mode('tasks');
    const line = "[...document.querySelectorAll('.mobile-task-row')].some(row=>row.textContent.includes(' : 12h30 - 20h00'))";
    await until(line);
    await run("document.querySelector('#undoButton').click()");
    await until('!'+line);
});

ui('the bar of the computer is dragged, the hours of a task live in the planning',{phone:false},async({run,until,send})=>{
    const mouse = (type,[x,y])=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased' ? 0 : 1,clickCount:1});
    const drag = async ([x,y],[a,b])=>{
        await mouse('mousePressed',[x,y]);
        for(let i=1;i<=6;i++){ await mouse('mouseMoved',[x+(a-x)*i/6,y+(b-y)*i/6]); await wait(16); }
        await mouse('mouseReleased',[a,b]); await wait(100);
    };
    const middle = node=>run('const r='+node+'.getBoundingClientRect(); return [r.left+r.width/2,r.top+r.height/2,r.top,r.bottom,r.width]');
    const rail = name=>"document.querySelector('.mode-rail [data-mode="+name+"]')";
    const go = async name=>{ await run(rail(name)+'.click()'); await until("document.documentElement.dataset.mode==='"+name+"'"); await run(settle); };
    await go('habits');
    await drag(await middle(rail('habits')),await middle(rail('tasks')));
    await until("document.documentElement.dataset.mode==='tasks'"); await run(settle);
    if(await run("return document.documentElement.dataset.view==='home'")){ await run("document.querySelector('#sideRail > .rail-switch').click()"); await until("document.querySelector('.mobile-task-row')"); }
    await run("document.querySelector('#dayAdd').click(); document.querySelector('#textInputMultiline').value='Boulot 10h00 - 12h20\\nCourir 2h'; document.querySelector('#textInputConfirm').click()");
    const row = "[...document.querySelectorAll('.mobile-task-row')].find(row=>row.textContent.includes('Boulot'))?.textContent.trim()";
    await until(row);
    await go('schedule');
    const block = "document.querySelector('.schedule-task')", said = 'return '+block+"?.querySelector('small').textContent";
    assert.equal(await run("return document.querySelectorAll('.schedule-task').length"),1);
    assert.equal(await run(said),'10:00 – 12:20');
    await run("const wrap=document.querySelector('.schedule-scroll'); wrap.scrollTop=wrap.querySelector('.schedule-column').offsetHeight/24*8.5");
    const hour = await run("return document.querySelector('.schedule-column').offsetHeight/24");
    let [x,y,,bottom] = await middle(block);
    await drag([x,y],[x,y+hour]);
    await until("document.querySelector('.schedule-task small').textContent==='11:00 – 13:20'");
    [x,y,,bottom] = await middle(block);
    await drag([x,bottom-3],[x,bottom-3+hour*2/3]);
    await until("document.querySelector('.schedule-task small').textContent==='11:00 – 14:00'");
    await go('tasks');
    assert.equal(await run('return '+row),'Boulot 11h00 - 14h00');
    await go('schedule');
    await run(block+'.click()'); await until("document.querySelector('.work-dialog[open] .work-danger')");
    await run("document.querySelector('.work-dialog .work-danger').click()"); await until('!'+block);
    await run("document.querySelector('#nextDay').click()"); await until("!document.querySelector('.schedule-date[aria-current]')");
    await run("document.querySelector('#todayBtn').click()"); await until("document.querySelector('.schedule-date[aria-current]')");
    await go('tasks');
    assert.equal(await run('return '+row),'Boulot');
    await run("document.querySelector('#undoButton').click()"); await until(row+".includes('11h00 - 14h00')");
});

ui('every template of the studio leaves its two sources in sight and is found again',{phone:false},async({run,until,send})=>{
    const open = async()=>{ await send('Page.navigate',{url:'http://127.0.0.1:'+port+'/src/studio.html?month=2026-09&turn='+Math.random()}); await until("document.querySelectorAll('#templates [aria-pressed]').length===5"); };
    await open();
    await run("HTMLAnchorElement.prototype.click=function(){ window.exported=this.href; }");
    const {templates} = await import('../src/studio-templates.mjs');
    for(const [id,{screen,camera}] of Object.entries(templates)){
        await run("document.querySelector('#templates [data-value="+id+"]').click()");
        for(const [scene,places] of [['duo',[screen,id==='float' ? [56,300,400,250] : camera]],['solo',[[600,200,700,400]]]]){
            await run("document.querySelector('#"+scene+"').click(); window.exported=null; document.querySelector('#save').click()"); await until('window.exported');
            // Words lie over the camera of « float »: only its face is tested. The middle of each source, and a point near each side, show what is under the picture.
            const points = places.flatMap(([x,y,w,h])=>[[.5,.5],[.04,.5],[.96,.5],[.5,.04],[.5,.9]].map(([a,b])=>[x+w*a,y+h*b]));
            const alpha = await run("const image=new Image(); image.src=exported; await image.decode(); const c=Object.assign(document.createElement('canvas'),{width:1920,height:1080}).getContext('2d'); c.drawImage(image,0,0); return "+JSON.stringify(points)+".map(([x,y])=>c.getImageData(x,y,1,1).data[3])");
            assert.ok(alpha.every(value=>value<8),id+' '+scene+' '+alpha);
        }
        assert.ok((await run("return document.querySelector('#places').textContent")).includes('('+screen[0]+', '+screen[1]+')'),id);
    }
    await open();
    assert.equal(await run("return document.querySelector('#templates [aria-pressed=true]').dataset.value"),'agenda');
});

ui('a long name never runs over the next habit of the year',{phone:false,habit:'Boire deux litres par jour'},async({run,until})=>{
    await run("document.documentElement.dataset.font='mono'; document.querySelector('#menuYearRecap').click()");
    await until("!document.querySelector('#modalYear').classList.contains('hidden')"); await wait(300);
    await run("document.querySelector('#yearPrettyBtn').click()"); await until("document.querySelector('.stage-sheet')");
    for(let turn=0;turn<12 && !await run("return !!document.querySelector('.stage-ranks')");turn++){ await run("document.querySelector('#modalYear .stage-next').click()"); await run(settle); }
    const rows = await run("return [...document.querySelectorAll('.stage-rank')].map(row=>{ const parts=[...row.querySelectorAll('*')].map(part=>part.getBoundingClientRect()); return [Math.min(...parts.map(r=>r.top)),Math.max(...parts.map(r=>r.bottom))]; })");
    assert.ok(rows.length>1);
    for(let i=1;i<rows.length;i++) assert.ok(rows[i][0]>=rows[i-1][1]-1,JSON.stringify(rows));
});

ui('a habit confirmed over another page leaves that page as it is',{},async({run,until,mode})=>{
    await mode('habits');
    await run("document.querySelector('#dayAdd').click()"); await until("!document.querySelector('#modalAddHabit').classList.contains('hidden')");
    await run("location.hash='#/notes/'+location.hash.split('/').pop()"); await until("document.querySelector('#dayHabitsList .month-notes')");
    await run("document.querySelector('#habitNameInput').value='Essai'; document.querySelector('#confirmAddHabit').click()");
    await until("document.querySelector('#modalAddHabit').classList.contains('hidden')"); await wait(300);
    await run("document.querySelector('#dayAdd').click()"); await until("document.querySelector('.note-dialog[open]')");
});

ui('the shifts saved before have their task, outside the undo history',{},async({run,until,mode})=>{
    await mode('tasks');
    assert.equal(await run("return document.querySelector('#undoButton').disabled"),true);
    await run("const now=new Date(), past=new Date(now.getFullYear(),now.getMonth()-1,2); location.hash='#/day/'+[past.getFullYear(),past.getMonth()+1,past.getDate()].map(part=>String(part).padStart(2,'0')).join('-')");
    const line = "[...document.querySelectorAll('.mobile-task-row')].filter(row=>row.textContent.includes('Café du Port : 16h00 - 23h30'))";
    await until(line+'.length');
    assert.equal(await run('return '+line+'.length'),1);
});

ui('a goal holding others is a title and refuses the flag, the notes of the year open on the flagged ones',{},async({run,until,send})=>{
    await run("document.querySelector('#menuYearGoals').click()");
    const goal = text=>"[...document.querySelectorAll('.goal-notes .mobile-task-row')].find(row=>row.textContent.includes('"+text+"'))";
    await until(goal('Santé')); await run(settle);
    const flagged = text=>run('return '+goal(text)+".classList.contains('is-important')");
    const key = (type,more)=>"new KeyboardEvent('"+type+"',{bubbles:true,"+more+"})";
    for(const [text,title] of [['Santé',true],['Lire 20',false]]){
        // The second press keeps the title without its group.
        for(let press=title ? 2 : 1;press;press--){ await run(goal(text)+".querySelector('.goal-copy').dispatchEvent("+key('keydown',"code:'Space',key:' ',shiftKey:true")+")"); await wait(200); }
        assert.equal(await run("return [...document.querySelectorAll('.note-tools button')].find(item=>item.ariaLabel==='Marquer comme important').disabled"),title,text);
        await run('document.dispatchEvent('+key('keydown',"key:'Escape'")+')'); await wait(200);
        const [x,y] = await run('const r='+goal(text)+".querySelector('.goal-copy').getBoundingClientRect(); return [r.right-30,r.top+r.height/2]");
        const touch = (type,at)=>send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd' ? [] : [{x:at,y}]});
        await touch('touchStart',x);
        for(let step=1;step<=8;step++){ await touch('touchMove',x-step*25); await wait(16); }
        await touch('touchEnd'); await wait(500);
        assert.equal(await flagged(text),!title,text);
    }
    await run("document.querySelector('#menuYearRecap').click()"); await until("document.querySelector('#modalYear .recap-moments')");
    assert.match(await run("return document.querySelector('#modalYear .recap-stories').firstElementChild.textContent"),/^Les moments de l’année.*Le train raté de Lyon/);
    // A goal still checks while the picture of the report, a plain copy, is being drawn.
    const box = "document.querySelector('#modalYear .year-summary')";
    await run('document.body.append('+box+'.cloneNode(true))');
    const count = () => run('return '+box+".querySelector('header bdi').textContent");
    const before = await count();
    await run(box+".querySelector('button[data-status=pending]').click()"); await wait(300);
    assert.notEqual(await count(),before);
});

ui('the size of the text resizes the page and is found again at once',{},async({run,until,send,mode})=>{
    const size = "return parseFloat(getComputedStyle(document.documentElement).fontSize)";
    assert.equal(await run(size),16);
    await run("document.querySelector('#sizeSlider [data-mode=huge]').click()");
    assert.equal(await run(size),20);
    for(const name of ['habits','tasks','notes','schedule','badging']){
        await mode(name);
        for(const width of [390,320]){
            await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true}); await wait(150);
            assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth'),name+' overflows at '+width);
        }
        await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true}); await wait(150);
    }
    await run("document.querySelector('#menuRecap').click()"); await until('!'+shut); await wait(300);
    for(const width of [390,345,320]) for(const step of ['small','normal','large','huge']){
        await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});
        await run("document.querySelector('#sizeSlider [data-mode="+step+"]').click()"); await run(settle);
        // The title of the report never runs under the buttons beside it.
        const crossed = await run("const bar=document.querySelector('#modalMonth .summary-toolbar'),range=document.createRange(); range.selectNodeContents(bar.querySelector('h2')); const h=range.getBoundingClientRect(); return [...bar.querySelectorAll('button')].filter(b=>{ const r=b.getBoundingClientRect(); return r.width && r.left<h.right-1 && r.right>h.left+1 && r.top<h.bottom-1 && r.bottom>h.top+1; }).map(b=>b.ariaLabel||b.textContent)");
        assert.deepEqual(crossed,[],step+' at '+width);
    }
    await send('Page.reload'); await wait(500);
    await until("document.querySelector('#menuRecap svg')");
    assert.equal(await run(size),20);
});

ui('a computer opens the report from the side bar',{phone:false},async({run,until})=>{
    await run("document.querySelector('#sideRail .rail-group button').click()"); await until('!'+shut);
    assert.ok(await run("return document.documentElement.scrollWidth<=innerWidth"));
});
});
