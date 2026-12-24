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

export function move(element, frames, duration = 190){
    if(!element?.animate || reduced.matches || document.hidden) return;
    playing.get(element)?.cancel();
    const animation = element.animate(frames,{duration,easing:'cubic-bezier(.2,.8,.25,1)'});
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
    const duration = open ? 260 : 175;
    for(const node of content) move(node,open ? [{opacity:0},{opacity:0,offset:.55},{opacity:1}] :
        [{opacity:1},{opacity:0,offset:.28},{opacity:0}],duration);
    const morph = move(panel,open ? [closed,opened] : [opened,closed],duration);
    morphs.set(panel,morph);
    return morph;
}
function dayRows(list){
    const rows=list.querySelector('.notes-list:not(:empty)')?.children || list.children;
    const visible=[];
    for(let i=0;i<rows.length && visible.length<12;i++){
        if(!rows[i].hidden) visible.push(rows[i]);
    }
    return visible;
}

export function slidePage(list,title,step,vertical=false){
    enter(list,Math.sign(step),vertical);
    enter(title,Math.sign(step),vertical);
}

// Keep the list legible when the next tick arrives before the previous one settles.
// A short, capped offset between rows suggests momentum without trailing the dial.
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
    const rows = dayRows(list);
    const stagger = Math.min(5,32/Math.max(1,rows.length-1));
    const stretch = vertical ? ' scaleY(1.015)' : ' scaleX(1.025)';
    const frames = [
        {transform:translate(distance)+stretch,opacity:.88},
        {transform:translate(-1.25),opacity:1,offset:.9},
        {transform:'none',opacity:1}
    ];
    for(let i=0;i<rows.length;i++){
        move(rows[i],frames,205-speed*35)?.effect.updateTiming({delay:i*stagger,fill:'backwards'});
    }
}

export function enter(element, direction = 0, vertical = false){
    if(!element || reduced.matches || document.hidden) return;
    const x = direction * (document.documentElement.dir === 'rtl' ? -1 : 1);
    const from = vertical ? 'translate3d(0,'+direction*22+'px,0)' :
        x ? 'translate3d('+x*22+'px,0,0)' : 'translate3d(0,10px,0)';
    if(element.id === 'dayHabitsList'){
        const rows = dayRows(element);
        // Keep stagger and compositor work bounded on large notebooks.
        if(rows.length){
            const step = Math.min(16,150/Math.max(1,rows.length-1));
            for(let i=0;i<rows.length;i++){
                move(rows[i],[{opacity:.08,transform:from+' scale(.988)'},{opacity:1,transform:'none'}],260)
                    ?.effect.updateTiming({delay:i*step,fill:'backwards'});
            }
            return;
        }
    }
    move(element,[{opacity:.15,transform:from},{opacity:1,transform:'none'}],255);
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
