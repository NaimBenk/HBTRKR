// Animate direct interactions only. Receiving a snapshot must never replay entrances.
const query = '(prefers-reduced-motion: reduce)';
let systemMotion;
export const reduced = {
    get matches(){
        const mode = globalThis.document?.documentElement?.dataset?.motion;
        return mode ? mode === 'reduced' : globalThis.matchMedia?.(query).matches ?? true;
    }
};

// Before the first tap Chrome refuses to vibrate, and reports the attempt as an error.
export const vibrate = ms => { if(navigator.userActivation?.hasBeenActive ?? true) navigator.vibrate?.(ms); };

function followSystem(){
    document.documentElement.dataset.motion = systemMotion.matches ? 'reduced' : 'full';
}

export function setMotionPreference(mode){
    systemMotion ??= matchMedia(query);
    systemMotion.removeEventListener('change',followSystem);
    if(mode === 'auto'){
        followSystem();
        systemMotion.addEventListener('change',followSystem);
    } else {
        document.documentElement.dataset.motion = mode;
    }
}
const playing = new WeakMap();

// Measure in ticks so both the compact dial and the wide wheel settle alike.
export function trackDial(drag,position,time){
    const elapsed=Math.max(8,time-drag.time);
    drag.speed=(drag.speed || 0)*.35 + (position-(drag.position || 0))/elapsed*.65;
    drag.position=position;
    drag.time=time;
}

export function dialMomentum(drag,time){
    if(reduced.matches || time-drag.time>70 || !drag.speed) return 0;
    return Math.max(-.32,Math.min(.32,drag.speed*48));
}

export function move(element, frames, duration = 190, easing = 'cubic-bezier(.2,.8,.25,1)'){
    if(!element?.animate || reduced.matches || document.hidden) return;
    playing.get(element)?.cancel();
    const animation = element.animate(frames,{duration,easing});
    playing.set(element, animation);
    return animation;
}
// One gesture for every menu that belongs to a button: the button itself grows until
// it holds the whole panel, and shrinks back to its place on close.
const morphs = new WeakMap();
export function morphPanel(panel,button,open,content=[]){
    // Interrupted halfway, the movement turns back from where it is.
    const running = morphs.get(panel)?.playState === 'running';
    const live = running && {transform:getComputedStyle(panel).transform,opacity:getComputedStyle(panel).opacity};
    const shown = running && content[0] ? getComputedStyle(content[0]).opacity : open ? 0 : 1;
    morphs.get(panel)?.cancel();
    if(reduced.matches) return;
    const from = button.getBoundingClientRect();
    const to = panel.getBoundingClientRect();
    if(!from.width || !to.width) return;
    // Shape and place of the button, then of the panel: a transform alone, so the
    // graphics card replays one picture instead of drawing the panel at every frame.
    const closed = {opacity:open ? .6 : 0,
        transform:`translate(${from.left-to.left}px,${from.top-to.top}px) scale(${from.width/to.width},${from.height/to.height})`};
    const opened = {opacity:1,transform:'none'};
    const duration = open ? 230 : 170;
    for(const node of content) move(node,open ? [{opacity:shown},{opacity:shown,offset:running ? 0 : .3},{opacity:1}] :
        [{opacity:shown},{opacity:0,offset:.4},{opacity:0}],duration);
    // Closing speeds up towards the button and is gone when it gets there.
    const frames = open ? [live || closed,opened] : [live || opened,closed];
    const morph = move(panel,frames.map(frame=>({transformOrigin:'0 0',...frame})),duration,open ? undefined : 'cubic-bezier(.5,0,.8,.4)');
    morphs.set(panel,morph);
    return morph;
}
// A title that says the same thing stays still: only a new date or a new page moves it.
const titles = new WeakMap();
export function slidePage(list,title,step,vertical=false,fresh=false){
    const text = title?.textContent;
    if(fresh || text === undefined || titles.get(title) !== text){
        enter(title,Math.sign(step),vertical);
        if(fresh) enter(title.nextElementSibling,Math.sign(step),vertical);
    }
    titles.set(title,text);
    cascade(list,Math.sign(step),vertical);
}
// What closes goes back towards its button before it leaves the page.
export function leave(element,transform = 'scale(.9)',from = {opacity:1,transform:'none'}){
    const out = move(element,[from,{opacity:0,transform}],120,'ease-in');
    if(!out) return element.remove();
    element.inert = true;
    out.effect.updateTiming({fill:'forwards'});
    out.onfinish = out.oncancel = ()=>element.remove();
}
// For a bar that is emptied and used again: a picture of it leaves instead.
export function leaveCopy(element){
    if(reduced.matches || document.hidden || !element.offsetWidth || !element.animate) return;
    const box = element.getBoundingClientRect(), copy = element.cloneNode(true);
    copy.removeAttribute('id');
    copy.setAttribute('aria-hidden','true');
    for(const part of copy.querySelectorAll('*')) part.style.animation = 'none';
    Object.assign(copy.style,{position:'fixed',inset:'auto',left:'0',top:'0',margin:'0',translate:'none',width:box.width+'px',height:box.height+'px',animation:'none',pointerEvents:'none'});
    element.after(copy);
    const placed = copy.getBoundingClientRect();
    copy.style.left = box.left-placed.left+'px';
    copy.style.top = box.top-placed.top+'px';
    leave(copy,'translateY(8px) scale(.97)');
}
// The calendar arrives week by week, on the days one can see.
export function enterWeeks(card){
    enter(card);
    const days = [...(card?.querySelectorAll('.compact-day') || [])];
    if(reduced.matches || document.hidden || !days.length) return;
    const seen = days.map(day=>[day,day.getBoundingClientRect()])
        .filter(([,box])=>box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth);
    const weeks = [...new Set(seen.map(([,box])=>box.top))];
    // A busy week can fill the screen on its own: its days then follow one another.
    seen.forEach(([day,box],index)=>enter(day,0,false,weeks.length > 1 ? weeks.indexOf(box.top)*32 : index*17));
}

// The rows on screen follow one another instead of moving as one block. Those further
// down are simply there: nobody sees them arrive, so they cost nothing.
function rows(element,depth = 0){
    const list = [...(element.children || [])].filter(child=>!child.hidden);
    return list.flatMap(child=>depth < 3 && child.children.length > 2 && child.offsetHeight > innerHeight*.45 && !child.matches('.schedule-frame,.is-whole') ? rows(child,depth+1) : child);
}
export function cascade(element,direction = 0,vertical = false){
    if(!element || reduced.matches || document.hidden) return;
    const list = rows(element);
    if(!list.length) return enter(element,direction,vertical);
    const seen = list.map(row=>[row,row.getBoundingClientRect()])
        .filter(([,box])=>box.height && box.bottom > 0 && box.top < innerHeight);
    seen.forEach(([row],index)=>enter(row,direction,vertical,Math.min(index,12)*17));
}

// Keep the list legible when the next tick arrives before the previous one settles.
export function pullDay(list,title,step,{daily=false,vertical=false,elapsed=Infinity}){
    if(reduced.matches || document.hidden) return;
    // Chronological navigation is physical, including in an RTL interface.
    const rtl=document.documentElement.dir==='rtl';
    if(daily) return slidePage(list,title,rtl ? -step : step);
    const sign = Math.sign(step) * (!vertical && rtl ? -1 : 1);
    const speed = Math.abs(step)>1 ? 1 : Math.max(0,1-elapsed/210);
    const distance = (vertical ? 22 : 32) + speed*(vertical ? 12 : 18);
    const translate = n=>vertical ? 'translate3d(0,'+sign*n+'px,0)' : 'translate3d('+sign*n+'px,0,0)';
    titles.set(title,title?.textContent);
    move(title,[{transform:translate(9),opacity:1},{transform:'none',opacity:1}],145);
    // One surface: every row moves, however long the list, for the price of one layer.
    move(list,[
        {transform:translate(distance),opacity:.86},
        {transform:translate(-1.25),opacity:1,offset:.9},
        {transform:'none',opacity:1}
    ],205-speed*35);
}

export function enter(element, direction = 0, vertical = false, delay = 0){
    if(!element || reduced.matches || document.hidden) return;
    const x = direction * (document.documentElement.dir === 'rtl' ? -1 : 1);
    const from = vertical ? 'translate3d(0,'+direction*22+'px,0)' :
        x ? 'translate3d('+x*26+'px,0,0)' : 'translate3d(0,10px,0)';
    const motion = move(element,[{opacity:0,transform:from},{opacity:1,transform:'none'}],210);
    if(delay) motion?.effect.updateTiming({delay,fill:'backwards'});
}

// The date strip leaves the mode wheel like a drop: it stretches, a neck holds it
// for an instant, then it lets go. On the way back the wheel swallows it.
export function dropStrip(strip,wheel,open){
    if(reduced.matches || document.hidden || !strip?.animate) return;
    const from = wheel.getBoundingClientRect(), to = strip.getBoundingClientRect();
    if(!from.width || !to.width) return;
    const fall = from.top+from.height/2-to.top-to.height/2;
    const at = (share,x,y)=>'translateY('+Math.round(fall*share)+'px) scale('+x+','+y+')';
    const swell = 'cubic-bezier(.45,0,.4,1)', settle = 'ease-in-out';
    const buttons = [...strip.children];
    if(!open){
        move(strip,[{transform:'none',opacity:1,easing:swell},{transform:at(.38,.78,1.2),opacity:1,offset:.5,easing:swell},{transform:at(.96,.5,.8),opacity:1,offset:.92},{transform:at(1,.5,.7),opacity:0}],230,'linear');
        for(const button of buttons) move(button,[{opacity:1},{opacity:0,offset:.4},{opacity:0}],230);
        move(wheel,[{transform:'none'},{transform:'none',offset:.55,easing:settle},{transform:'scale(1.03,1.09)',offset:.76,easing:settle},{transform:'none'}],360,'linear');
        return;
    }
    move(strip,[
        {transform:at(1,.45,.7),opacity:0},
        {transform:at(.9,.5,.85),opacity:1,offset:.1,easing:swell},
        {transform:at(.36,.62,1.24),opacity:1,offset:.46,easing:swell},
        {transform:at(-.1,.97,1.04),offset:.72,easing:settle},
        {transform:at(.02,1.02,.97),offset:.87,easing:settle},
        {transform:'none',opacity:1}
    ],440,'linear');
    buttons.forEach((button,index)=>move(button,[{opacity:0,transform:'scale(.7)'},{opacity:1,transform:'none'}],170)
        ?.effect.updateTiming({delay:235+index*35,fill:'backwards'}));
    move(wheel,[{transform:'none',easing:settle},{transform:'scale(1.02,1.1)',offset:.26,easing:settle},{transform:'scale(.985,.95)',offset:.68,easing:settle},{transform:'none'}],440,'linear');
    strip.parentElement.animate([
        {opacity:0,transform:'scale(1,.4)'},{opacity:0,transform:'scale(1.15,.8)',offset:.28},{opacity:1,transform:'scale(1,1)',offset:.44},
        {opacity:1,transform:'scale(.3,1.15)',offset:.7},{opacity:0,transform:'scale(.04,1)',offset:.78},{opacity:0,transform:'scale(0,1)'}
    ],{duration:440,pseudoElement:'::before'});
}
// The column under the thumb: what stays slides to its new place, what arrives comes in
// from the edge, one after the other from the thumb upwards, and its labels follow.
// Notes, pay and the schedule each bring a switch and an action. They take the same seat:
// the control stays, resizes if it must, and only what is written inside changes.
const seats = {noteScope:'switch',workFilter:'switch',workScope:'scope'};
const seatOf = item=>seats[item.id] || (item.matches('.share-pay,.expand-schedule,.erase-notes') ? 'action' : item);
// The highlight of a switch, in pixels from its own start.
function thumb(shell,flat,side){
    const style = shell.style, size = ((flat ? shell.clientWidth : shell.clientHeight)-6.4)/(Number(style.getPropertyValue('--mode-count')) || 1);
    const at = size*(Number(style.getPropertyValue('--mode-position')) || 0);
    return flat ? {width:size+'px',transform:'translate3d('+side*at+'px,0,0)'} : {height:size+'px',transform:'translate3d(0,'+at+'px,0)'};
}
// `flat` lays the same movements along the bar of a computer: places count from its end
// instead of from the thumb, and controls come and go by the top edge.
export function createDock(dock,{flat = false,content = ()=>[...dock.children]} = {}){
    const seen = new Map();
    let frame = 0, resizing = [];
    function play(){
        frame = 0;
        const side = document.documentElement.dir === 'rtl' ? -1 : 1, size = flat ? 'width' : 'height';
        const off = share=>flat ? 'translateY('+-130*share+'%)' : 'translateX('+side*130*share+'%)';
        // Interrupted, everything starts again from where it is seen, not from where it was going.
        for(const state of seen.values()){
            const shift = getComputedStyle(state.item).transform;
            if(shift.startsWith('matrix')) state.low -= flat ? new DOMMatrix(shift).m41*side : new DOMMatrix(shift).m42;
        }
        for(const animation of resizing) animation.cancel();
        resizing = [];
        const items = content().filter(item=>item.offsetWidth && !item.inert && getComputedStyle(item).visibility !== 'hidden');
        const now = new Map(items.map(item=>{
            // The bar holds one switch at a time: notes, jobs and plans share its seat.
            const seat = flat && seats[item.id] ? 'switch' : seatOf(item), shell = ['switch','scope'].includes(seat) ? item.querySelector('.work-tabs') || item : null;
            // Distance to the thumb and length, whatever movement is still playing.
            const length = flat ? item.offsetWidth : item.offsetHeight;
            const low = !flat ? dock.offsetHeight-item.offsetTop-length : side < 0 ? item.offsetLeft : dock.offsetWidth-item.offsetLeft-length;
            return [seat,{item,shell,low,length,top:item.offsetTop,host:item.parentElement,picture:item.cloneNode(true),display:getComputedStyle(item).display,key:shell ? [...shell.children].map(item=>item.title || item.ariaLabel || item.textContent).join() : seat === 'action' ? item.className : '',thumb:shell && thumb(shell,flat,side)}];
        }));
        // What leaves goes out by the edge it came from: a picture of it, the control is already gone.
        if(!reduced.matches && !document.hidden) for(const [seat,{item,picture,display,low,length,top,host,came}] of seen){
            if(now.has(seat)) continue;
            // Already hidden, an arrival cut short only tells how far it had come: it leaves from there.
            const done = came ? playing.get(item)?.effect.getComputedTiming().progress ?? 1 : 1;
            const copy = item.innerHTML ? item.cloneNode(true) : picture;
            copy.hidden = false;
            copy.setAttribute('aria-hidden','true');
            copy.classList.add('is-leaving');
            Object.assign(copy.style,{display,position:'absolute',pointerEvents:'none',...flat ? {insetInlineEnd:low+'px',top:top+'px',width:length+'px',maxWidth:'none',margin:'0'}
                : {bottom:low+'px',height:length+'px',maxHeight:'none'}});
            host.append(copy);
            leave(copy,off(1)+' scale(.86)',{transform:off(1-done)+' scale('+(.86+.14*done)+')',opacity:Math.min(1,done/.35)});
        }
        // A switch that starts from its former height pushes what stands above it.
        let arrived = 0, lift = 0;
        for(const [seat,{item,shell,low,length,key,thumb}] of [...now].sort(([,a],[,b])=>a.low-b.low)){
            const before = seen.get(seat), glide = 'cubic-bezier(.3,1.1,.4,1)';
            if(before){
                const shift = low-before.low+lift, grown = before.length-length;
                if(shift) move(item,[{transform:flat ? 'translateX('+side*shift+'px)' : 'translateY('+shift+'px)'},{transform:'none'}],280,glide);
                if(before.key === key) continue;
                if(!shell){ move(item.querySelector('svg'),[{opacity:0},{opacity:1}],200); continue; }
                if(reduced.matches || document.hidden) continue;
                if(grown){
                    lift += grown;
                    const end = flat ? shell.offsetWidth : shell.offsetHeight, start = flat ? before.length : end+grown;
                    // Its narrowest width would hold it back on the way.
                    const at = value=>({[size]:value+'px',...flat ? {minWidth:'0px'} : {}});
                    resizing.push(shell.animate([at(start),at(end)],{duration:280,easing:glide}));
                }
                resizing.push(shell.animate([before.thumb,thumb],{duration:280,easing:glide,pseudoElement:'::before'}));
                for(const label of shell.children) move(label,[{opacity:0},{opacity:1}],220);
                continue;
            }
            now.get(seat).came = true;
            const delay = arrived++*45;
            const enter = (node,frames,duration,wait)=>move(node,frames,duration,'cubic-bezier(.25,1.2,.4,1)')?.effect.updateTiming({delay:wait,fill:'backwards'});
            enter(item,[{transform:off(1)+' scale(.86)',opacity:0},{opacity:1,offset:.35},{transform:'none',opacity:1}],320,delay);
            [...item.querySelectorAll('.mobile-mode-option,.work-tabs button,.day-nav-pill > button')].reverse().forEach((label,index)=>
                enter(label,[{transform:'translateY(.7rem)',opacity:0},{transform:'none',opacity:1}],240,delay+90+index*40));
        }
        seen.clear();
        for(const [seat,state] of now) seen.set(seat,state);
    }
    return {
        // Several changes in the same frame make one movement.
        sync(){ frame ||= requestAnimationFrame(play); },
        replay(){ seen.clear(); this.sync(); }
    };
}
// Every switch answers the press. Its bar glides to the choice, barely stretched; when the choice
// was already made, it only leans a little towards its neighbour.
export function slideBar(toggle,from,to,vertical,live,gap = '0px'){
    if(reduced.matches || document.hidden || !toggle.offsetWidth) return;
    const side = vertical || toggle.matches(':dir(ltr)') ? 1 : -1;
    const at = (place,along = 1,across = 1)=>{
        const shift = `calc(${side*place}*(100% + ${gap}))`;
        return vertical ? `translate3d(0,${shift},0) scale(${across},${along})` : `translate3d(${shift},0,0) scale(${along},${across})`;
    };
    const lean = to ? -.05 : .05;
    toggle.animate(from===to ? [{transform:at(to)},{transform:at(to+lean),offset:.4},{transform:at(to)}]
        : [{transform:live},{transform:at(from+(to-from)*.6,1.06,.97),offset:.4},{transform:at(to)}],
        {duration:from===to ? 220 : 280,easing:'ease-out',pseudoElement:'::before'});
}
export function feedback(element){
    move(element,[{transform:'scale(.96)'},{transform:'scale(1.015)',offset:.6},{transform:'none'}],230);
}
// The tick is drawn while its label moves over; clearing sends the label back. The row
// takes its final layout at once and only transforms play, so nothing is measured twice.
function markDraw(button,checked){
    if(reduced.matches || document.hidden || !button.animate) return;
    const mark = button.querySelector('.task-status-mark');
    // A cross takes the place of the tick: nothing has to move.
    if(mark && !checked){ move(mark,[{opacity:0,transform:'scale(.6) rotate(-45deg)'},{opacity:1,transform:'none'}],200); return; }
    // The tick of a monthly goal sits apart and never moves its label.
    const habit = button.querySelector('.compact-habit-name');
    if(!mark && !habit && button.classList.contains('is-goal')) return;
    const label = habit || button.querySelector('.task-name,.goal-text') || (mark ? mark.nextElementSibling : null);
    const style = getComputedStyle(habit || button), size = parseFloat(style.fontSize)*1.45;
    const centred = ['center','-webkit-center'].includes(style.textAlign) || style.justifyContent === 'center';
    const shift = size*(centred ? .5 : 1)*(document.documentElement.dir === 'rtl' ? -1 : 1);
    const easing = 'cubic-bezier(.3,.7,.2,1)';
    move(label,[{transform:'translateX('+(checked ? -shift : shift)+'px)'},{transform:'none'}],200,easing);
    if(!checked) return;
    const drawn = [{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 -10% 0 0)'}];
    if(mark) mark.animate(drawn,{duration:210,delay:40,easing,fill:'backwards'});
}
export function markChange(button,checked,record=false){
    markDraw(button,checked);
    button.classList.remove('record-pulse');
    if(record && !reduced.matches){
        button.classList.add('record-pulse');
        button.addEventListener('animationend',()=>button.classList.remove('record-pulse'),{once:true});
        feedback(button.querySelector('.compact-habit-streak') || button.querySelector('.habit-goal-badge'));
    }
    // A mouse press already scales the button through :active. Let it return
    // directly to rest without starting a second press on click.
    if(globalThis.matchMedia?.('(hover:hover) and (pointer:fine)').matches) return;
    move(button,[
        {transform:'scale(.966)'},
        {transform:'scale('+(record ? 1.04 : checked ? 1.018 : 1)+')',offset:.52},
        {transform:'none'}
    ],record ? 380 : 240);
}
export function revealMonth(card,expanded){
    // Avoid animating the height of weeks of content while scrolling to today.
    move(card,[
        {opacity:.28,transform:expanded ? 'translateY(18px) scale(.97)' : 'translateY(-10px) scale(1.045)'},
        {opacity:1,transform:'none'}
    ],expanded ? 350 : 275);
    if(!expanded || reduced.matches) return;
    const panel = card.querySelector('.compact-calendar-wrap,.month-notes');
    move(panel,[{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],310)
        ?.effect.updateTiming({delay:40,fill:'backwards'});
}

export function animateOrder(parent, update, selector){
    if(reduced.matches || !parent.getClientRects().length) return update();
    const key = el => el.dataset.motionKey || el.dataset.id || el.dataset.taskId || el.dataset.habitName || el;
    const measure = () => Array.from(selector ? parent.querySelectorAll(selector) : parent.children)
        .filter(el=>!el.hidden).map(el=>[el,el.getBoundingClientRect()]);
    const before = new Map(measure().map(([el,rect])=>[key(el),rect]));
    update();
    // Batch reads before playing a single frame, even when crossing day columns.
    const positions = measure();
    let added = 0;
    for(const [el,rect] of positions){
        if(rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) continue;
        const previous = before.get(key(el));
        if(!previous){
            if(key(el) === el) continue;
            move(el,[
                {opacity:0,transform:'translateY(10px) scale(.98)'},
                {opacity:1,transform:'none'}
            ],260)?.effect.updateTiming({delay:Math.min(added++,5)*24,fill:'backwards'});
            continue;
        }
        const dy = previous.top - rect.top, dx = previous.left - rect.left;
        if(dy || dx) move(el,[{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],235);
    }
}
export function swipeBounds(width){
    return {
        revealThreshold:Math.min(38,Math.max(26,width*.09)),
        activationThreshold:Math.min(96,Math.max(68,width*.25)),
        thresholdReady:false
    };
}

export async function swipeExit(row,surface,dx){
    row.classList.remove('is-swiping');
    row.classList.add('is-swipe-committing');
    const exit = Math.sign(dx)*Math.max(innerWidth,row.offsetWidth*1.35);
    surface.style.transform = 'translate3d('+exit+'px,0,0)';
    surface.style.opacity = '0';
    if(!reduced.matches) await new Promise(resolve=>setTimeout(resolve,150));
}
