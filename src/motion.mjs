// Animate direct interactions only. Receiving a snapshot must never replay entrances.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const playing = new WeakMap();
export function move(element, frames, duration = 190){
    if(!element?.animate || reduced.matches || document.hidden) return;
    playing.get(element)?.cancel();
    const animation = element.animate(frames,{duration,easing:'cubic-bezier(.2,.8,.25,1)'});
    playing.set(element, animation);
    return animation;
}
export function enter(element, direction = 0){
    const x = direction * (document.documentElement.dir === 'rtl' ? -1 : 1);
    move(element,[{opacity:.25,transform:x ? 'translateX('+x*14+'px)' : 'translateY(7px)'},
        {opacity:1,transform:'none'}],245);
}
export function feedback(element){
    move(element,[{transform:'scale(.96)'},{transform:'scale(1.015)',offset:.6},{transform:'none'}],230);
}
export function markChange(button,checked,record=false){
    const peak = record ? 1.045 : checked ? 1.022 : 1;
    move(button,[
        {transform:'scale(.966)',filter:'brightness(.97)'},
        {transform:'scale('+peak+')',filter:record ? 'brightness(1.22)' : 'brightness(1.07)',offset:.52},
        {transform:'none',filter:'none'}
    ],record ? 380 : 230);
    const mark = button.querySelector('.task-status-mark');
    if(mark) move(mark,[{opacity:0,transform:'scale(.64) rotate(-12deg)'},{opacity:1,transform:'none'}],210);
    if(record) feedback(button.querySelector('.compact-habit-streak') || button.querySelector('.habit-goal-badge'));
}
export function revealMonth(card,expanded){
    // Avoid animating the height of weeks of content while scrolling to today.
    move(card,[
        {opacity:.55,transform:expanded ? 'translateY(12px) scale(.978)' : 'translateY(-8px) scale(1.06)'},
        {opacity:1,transform:'none'}
    ],expanded ? 320 : 260);
}

export function animateOrder(parent, update, selector){
    if(reduced.matches || !parent.getClientRects().length) return update();
    const key = el => el.dataset.motionKey || el.dataset.id || el.dataset.taskId || el.dataset.habitName || el;
    const measure = () => Array.from(selector ? parent.querySelectorAll(selector) : parent.children,
        el => [el,el.getBoundingClientRect()]);
    const before = new Map(measure().map(([el,rect])=>[key(el),rect]));
    update();
    // Batch reads before playing a single frame, even when crossing day columns.
    const positions = measure();
    let added = 0;
    for(const [el,rect] of positions){
        if(rect.bottom < 0 || rect.top > innerHeight || rect.right < 0 || rect.left > innerWidth) continue;
        const previous = before.get(key(el));
        if(!previous){
            if(key(el) === el || added++ >= 12) continue;
            move(el,[
                {opacity:0,transform:'translateY(10px) scale(.98)'},
                {opacity:1,transform:'none'}
            ],260)?.effect.updateTiming({delay:Math.min(added-1,5)*24,fill:'backwards'});
            continue;
        }
        const dy = previous.top - rect.top, dx = previous.left - rect.left;
        if(dy || dx) move(el,[{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],235);
    }
}
