import { glide, trackVelocity } from './calendar-pan.mjs';
import { timeText } from './work.mjs';

const clamp = (n,min,max)=>Math.max(min,Math.min(n,max));
const quarter = value=>Math.round(value/15)*15;
const scroll = (wrap,left,top)=>wrap.scrollBy({left,top,behavior:'instant'});
const edgeSpeed = (p,low,high)=>clamp((p-low-30)/30,-1,0)+clamp((p-high+30)/30,0,1);

// One gesture owns the pointer, from a tap through to a pan, range or move.
export function bindScheduleGestures(wrap,{create,move,changeDay,entries}){
    let press, timer, frame, suppress=false;
    const columns=[...wrap.querySelectorAll('.schedule-column')];
    function reset(){
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        press?.item?.classList.remove('lifted');
        press?.preview?.remove();
        press=null;
    }
    function draw(){
        const {x,y,column,slot,grab,preview}=press;
        const target = slot ? columns.find(node=>{
            const rect=node.getBoundingClientRect();
            return x>=rect.left && x<rect.right;
        }) || press.target : column;
        const rect=target.getBoundingClientRect();
        const minute=(y-rect.top)*1440/rect.height;
        if(slot){
            const length=slot.end-slot.start;
            press.low=clamp(quarter(minute-grab),0,1440-length);
            press.high=press.low+length;
        } else {
            const end=clamp(quarter(minute),0,1440);
            press.low=Math.min(press.start,end);
            press.high=end===press.start ? end+15 : Math.max(press.start,end);
        }
        press.target=target;
        if(preview.parentNode!==target) target.append(preview);
        preview.textContent=timeText(press.low)+' – '+timeText(press.high)+(slot?'\n'+slot.name:'');
        preview.style.top=press.low/14.4+'%';
        preview.style.height=(press.high-press.low)/14.4+'%';
    }
    function followEdge(now){
        if(!wrap.isConnected || !press) return reset();
        const bounds=wrap.getBoundingClientRect();
        const dx=press.slot ? edgeSpeed(press.x,bounds.left,bounds.right) : 0;
        const dy=edgeSpeed(press.y,bounds.top+wrap.querySelector('.schedule-date').offsetHeight,bounds.bottom);
        if(!dx && !dy) return;
        const dt=clamp(now-press.lastFrame,0,32);
        press.lastFrame=now;
        scroll(wrap,dx*dt*.5,dy*dt*.5);
        draw();
        frame=requestAnimationFrame(followEdge);
    }
    wrap.addEventListener('pointerdown',event=>{
        reset();
        suppress=false;
        if(!event.isPrimary || event.button!==0) return;
        const item=event.target.closest('.schedule-slot');
        const column=event.target.closest('.schedule-column');
        const slot=item && entries.get(item.dataset.key);
        const touch=event.pointerType==='touch';
        if(!touch && !slot && event.target!==column) return;
        const x=event.clientX, y=event.clientY;
        press={id:event.pointerId,x,y,x0:x,y0:y,column,target:column,item,slot,touch,
            vx:0,vy:0,time:event.timeStamp,canEdit:!!slot || event.target===column};
        if(!press.canEdit) return;
        const rect=column.getBoundingClientRect();
        const minute=(y-rect.top)*1440/rect.height;
        press.start=clamp(quarter(minute),0,1425);
        if(slot) press.grab=minute-slot.start;
        else column.setPointerCapture(event.pointerId);
        timer=setTimeout(()=>{
            press.held=true;
            item?.classList.add('lifted');
        },240);
    });
    wrap.addEventListener('contextmenu',event=>{
        if(event.target.closest('.schedule-column')) event.preventDefault();
    });
    wrap.addEventListener('pointermove',event=>{
        if(press?.id!==event.pointerId) return;
        const x=event.clientX, y=event.clientY;
        if(!press.mode){
            if(Math.hypot(x-press.x0,y-press.y0)<6) return;
            clearTimeout(timer);
            suppress=true;
            wrap.setPointerCapture(press.id);
            press.mode=press.canEdit && (!press.touch || press.held) ? 'edit' : 'pan';
            if(press.mode==='edit'){
                press.item?.classList.add('lifted');
                press.preview=document.createElement('div');
                press.preview.className='range-preview';
            }
        }
        const dx=press.x-x, dy=press.y-y;
        press.x=x;
        press.y=y;
        if(press.mode==='pan'){
            trackVelocity(press,dx,dy,event.timeStamp);
            scroll(wrap,dx,dy);
        } else {
            draw();
            cancelAnimationFrame(frame);
            press.lastFrame=performance.now();
            frame=requestAnimationFrame(followEdge);
        }
    });
    wrap.addEventListener('pointerup',event=>{
        if(press?.id!==event.pointerId) return;
        const drag=press;
        reset();
        const {mode,slot,item,column,target,start,low,high}=drag;
        if(mode==='pan'){
            const dx=drag.x0-event.clientX, dy=drag.y0-event.clientY;
            if(changeDay && Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.4) changeDay(Math.sign(dx));
            else glide(wrap,drag,event.timeStamp,scroll);
        } else if(mode==='edit' && slot){
            move(item.dataset.key,slot,column.dataset.date,target.dataset.date,low);
        } else if(!slot && drag.canEdit){
            create(column.dataset.date,low ?? start,high);
        }
    });
    for(const type of ['pointercancel','lostpointercapture']) wrap.addEventListener(type,event=>{
        if(press?.id===event.pointerId && (type==='pointercancel' || !wrap.hasPointerCapture(press.id))) reset();
    });
    wrap.addEventListener('click',event=>{
        if(suppress && event.detail){ event.preventDefault(); event.stopPropagation(); }
    },true);
}
