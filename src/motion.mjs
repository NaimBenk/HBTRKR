// Animate direct interactions only. Receiving a snapshot must never replay entrances.
const query = '(prefers-reduced-motion: reduce)';
let systemMotion;
export const reduced = {
    get matches(){
        const mode = globalThis.document?.documentElement?.dataset?.motion;
        return mode ? mode === 'reduced' : globalThis.matchMedia?.(query).matches ?? true;
    }
};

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
// One gesture for every menu that belongs to a button: the button's own background
// grows until it holds the whole panel, and shrinks back to it on close.
const morphs = new WeakMap();
export function morphPanel(panel,button,open,content=[]){
    morphs.get(panel)?.cancel();
    if(reduced.matches) return;
    const from = button.getBoundingClientRect();
    const to = panel.getBoundingClientRect();
    if(!from.width || !to.width) return;
    // Reveal the surface at its final scale so its blur and tint stay constant.
    const left = Math.min(to.width-from.width,Math.max(0,from.left-to.left));
    const top = Math.min(to.height-from.height,Math.max(0,from.top-to.top));
    const closed = {
        clipPath:`inset(${top}px ${to.width-left-from.width}px ${to.height-top-from.height}px ${left}px round 2rem)`,
        transform:`translate(${from.left-to.left-left}px,${from.top-to.top-top}px)`
    };
    const opened = {clipPath:'inset(0px 0px 0px 0px round var(--panel-radius))',transform:'none'};
    const duration = open ? 230 : 160;
    for(const node of content) move(node,open ? [{opacity:0},{opacity:0,offset:.55},{opacity:1}] :
        [{opacity:1},{opacity:0,offset:.28},{opacity:0}],duration);
    const morph = move(panel,open ? [closed,opened] : [opened,closed],duration);
    morphs.set(panel,morph);
    return morph;
}
export function slidePage(list,title,step,vertical=false){
    enter(title,Math.sign(step),vertical);
    cascade(list,Math.sign(step),vertical);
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
export function feedback(element){
    move(element,[{transform:'scale(.96)'},{transform:'scale(1.015)',offset:.6},{transform:'none'}],230);
}
// The tick is drawn and its label moves over with it; clearing plays it backwards.
function markDraw(button,checked){
    for(const ghost of button.querySelectorAll('.is-leaving')) ghost.remove();
    if(reduced.matches || document.hidden || !button.animate) return;
    const mark = button.querySelector('.task-status-mark');
    // A cross takes the place of the tick: nothing has to move.
    if(mark && !checked){ move(mark,[{opacity:0,transform:'scale(.6) rotate(-45deg)'},{opacity:1,transform:'none'}],210); return; }
    const habit = button.classList.contains('habit-toggle-button');
    const host = (habit && button.querySelector('.compact-habit-name')) || button;
    const style = getComputedStyle(host);
    const closed = {width:0,marginInlineEnd:style.display.includes('flex') ? '-'+(parseFloat(style.columnGap) || 0)+'px' : 0,clipPath:'inset(0 100% 0 0)'};
    const easing = 'cubic-bezier(.3,.7,.2,1)';
    if(checked){
        const drawn = [closed,{clipPath:'inset(0 60% 0 0)',offset:.4},{clipPath:'inset(0)'}];
        if(mark) move(mark,drawn,260);
        else if(habit) host.animate(drawn,{duration:260,easing,pseudoElement:'::before'});
        return;
    }
    // The tick of a monthly goal sits apart and never moves its label.
    if(button.classList.contains('is-goal') && host === button) return;
    const ghost = document.createElement('span');
    ghost.className = 'task-status-mark is-leaving';
    ghost.setAttribute('aria-hidden','true');
    host.prepend(ghost);
    ghost.animate([{clipPath:'inset(0)',opacity:1},{...closed,opacity:.4}],{duration:190,easing,fill:'forwards'});
    setTimeout(()=>ghost.remove(),190);
}
export function markChange(button,checked,record=false){
    markDraw(button,checked);
    if(checked) move(button.parentElement,[{boxShadow:'0 0 0 0 rgba(var(--accent-rgb),.45)'},{boxShadow:'0 0 0 .5rem rgba(var(--accent-rgb),0)'}],420);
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
