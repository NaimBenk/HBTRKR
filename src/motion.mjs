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
export function animateOrder(parent, update){
    if(reduced.matches || !parent.getClientRects().length) return update();
    const key = el => el.dataset.id || el.dataset.taskId || el.dataset.habitName || el;
    const before = new Map(Array.from(parent.children, el => [key(el),el.getBoundingClientRect()]));
    update();
    // Read geometry together; avoid running animations for long offscreen lists.
    const positions = Array.from(parent.children, el => [el,el.getBoundingClientRect()]);
    for(const [el,rect] of positions){
        if(rect.bottom < 0 || rect.top > innerHeight) continue;
        const previous = before.get(key(el));
        if(previous === undefined){ enter(el); continue; }
        const dy = previous.top - rect.top, dx = previous.left - rect.left;
        if(dy || dx) move(el,[{transform:'translate('+dx+'px,'+dy+'px)'},{transform:'none'}],235);
    }
}
