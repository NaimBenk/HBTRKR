import { reduced } from './motion.mjs';

// A native nested scroller locks the gesture to either the grid or the page.
// Track the finger over both surfaces, leaving pinch zoom and long presses intact.
let momentum = 0;
const stop = () => cancelAnimationFrame(momentum);
window.addEventListener('pointerdown',stop,true);
window.addEventListener('wheel',stop,{passive:true});
window.addEventListener('keydown',stop,true);

function scroll(wrap,x,y){
    wrap.scrollBy({left:x,behavior:'instant'});
    window.scrollBy({top:y,behavior:'instant'});
}

export function trackVelocity(drag,x,y,time){
    const dt = Math.max(8,time-drag.time);
    drag.vx = drag.vx*.48 + x/dt*.52;
    drag.vy = drag.vy*.48 + y/dt*.52;
    drag.time = time;
}

export function glide(wrap,{vx,vy,time},released,apply=scroll){
    const speed=Math.hypot(vx,vy);
    if(released-time>=75 || speed<.12 || reduced.matches) return;
    stop();
    const limit=Math.min(1,2.4/speed);
    vx*=limit;
    vy*=limit;
    let last = performance.now();
    function frame(time){
        if(!wrap.isConnected || !wrap.offsetWidth || time-last > 90) return;
        const dt = Math.max(0,time-last);
        const decay = Math.exp(-dt/175);
        last = time;
        const distance=175*(1-decay);
        apply(wrap,vx*distance,vy*distance);
        vx *= decay;
        vy *= decay;
        if(Math.hypot(vx,vy) > .05) momentum = requestAnimationFrame(frame);
    }
    momentum = requestAnimationFrame(frame);
}

export function bindCalendarPan(wrap){
    let drag, suppressClick = false;
    wrap.addEventListener('pointerdown',event=>{
        suppressClick = false;
        drag = null;
        if(!event.isPrimary || event.pointerType !== 'touch' || wrap.scrollWidth <= wrap.clientWidth) return;
        // Leave native scrolling alone in browsers without container queries.
        if(getComputedStyle(wrap.firstElementChild).touchAction !== 'pinch-zoom') return;
        drag = {id:event.pointerId,target:event.target,x:Math.round(event.clientX),y:Math.round(event.clientY),time:event.timeStamp,vx:0,vy:0};
    },true);
    wrap.addEventListener('pointermove',event=>{
        if(event.pointerId !== drag?.id) return;
        if(event.defaultPrevented || drag.target.closest('.is-task-selected,.is-habit-selected,.is-dragging,.is-swiping')){
            drag = null;
            return;
        }
        // Round positions rather than individual deltas so slow gestures don't drift.
        const x = drag.x-Math.round(event.clientX);
        const y = drag.y-Math.round(event.clientY);
        if(!suppressClick && Math.hypot(x,y) <= 8) return;
        suppressClick = true;
        trackVelocity(drag,x,y,event.timeStamp);
        drag.x -= x;
        drag.y -= y;
        scroll(wrap,x,y);
    });
    wrap.addEventListener('pointercancel',()=>{ drag = null; });
    wrap.addEventListener('pointerup',event=>{
        if(event.pointerId !== drag?.id) return;
        if(suppressClick) glide(wrap,drag,event.timeStamp);
        drag = null;
    });
    wrap.addEventListener('click',event=>{
        if(suppressClick && event.detail){
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    },true);
}
