import { glide, trackVelocity } from './calendar-pan.mjs';
import { timeText, slotRange } from './work.mjs';

const clamp = (n,min,max)=>Math.max(min,Math.min(n,max));
const quarter = value=>Math.round(value/15)*15;
const scroll = (wrap,left,top)=>wrap.scrollBy({left,top,behavior:'instant'});
const edgeSpeed = (p,low,high)=>clamp((p-low-30)/30,-1,0)+clamp((p-high+30)/30,0,1);

export function positionSlot(item,start,end){
    item.style.top=start/1440*100+'%';
    item.style.height=(end-start)/1440*100+'%';
    item.classList.toggle('short',end-start<45);
}

// One gesture owns the pointer, from a tap through to a pan, range, move or resize.
export function bindScheduleGestures(wrap,{create,move,changeDay,entries,select}){
    let press, timer, frame, suppress=false, armed;
    function disarm(){
        armed?.classList.remove('show-grips');
        armed=null;
    }
    const columns=[...wrap.querySelectorAll('.schedule-column')];
    function reset(){
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        if(press?.edge && press.preview) positionSlot(press.item,press.slot.start,press.slot.end);
        press?.item?.classList.remove('lifted','resizing');
        wrap.classList.remove('is-resizing');
        press?.preview?.remove();
        press=null;
    }
    function draw(){
        const {x,y,column,slot,edge,grab,preview}=press;
        const target = slot && !edge ? columns.find(node=>{
            const rect=node.getBoundingClientRect();
            return x>=rect.left && x<rect.right;
        }) || press.target : column;
        const rect=target.getBoundingClientRect();
        const minute=(y-rect.top)*1440/rect.height;
        if(slot){
            [press.low,press.high]=slotRange(slot,edge,minute-grab);
        } else {
            const end=clamp(quarter(minute),0,1440);
            press.low=Math.min(press.start,end);
            press.high=end===press.start ? end+15 : Math.max(press.start,end);
        }
        press.target=target;
        if(preview.parentNode!==target) target.append(preview);
        const range=timeText(press.low)+' – '+timeText(press.high);
        if(edge){
            const at=edge==='start' ? press.low : press.high;
            const bounds=wrap.getBoundingClientRect();
            const top=rect.top+at*rect.height/1440;
            const item=press.item.getBoundingClientRect();
            if(preview.textContent!==range) preview.textContent=range;
            const inset=press.inset ??= preview.offsetWidth/2+6;
            const center=clamp(item.left+item.width/2,bounds.left+inset,bounds.right-inset);
            preview.style.left=center-rect.left-target.clientLeft+'px';
            preview.style.top=at/1440*100+'%';
            preview.classList.toggle('below',top<bounds.top+wrap.querySelector('.schedule-date').offsetHeight+52);
            positionSlot(press.item,press.low,press.high);
        } else {
            preview.textContent=range+(slot?'\n'+slot.name:'');
            preview.style.top=press.low/1440*100+'%';
            preview.style.height=(press.high-press.low)/1440*100+'%';
        }
    }
    function followEdge(now){
        if(!wrap.isConnected || !press) return reset();
        const bounds=wrap.getBoundingClientRect();
        const dx=press.slot && !press.edge ? edgeSpeed(press.x,bounds.left,bounds.right) : 0;
        const dy=edgeSpeed(press.y,bounds.top+wrap.querySelector('.schedule-date').offsetHeight,bounds.bottom);
        if(!dx && !dy) return;
        const dt=clamp(now-press.lastFrame,0,32);
        press.lastFrame=now;
        const {scrollLeft,scrollTop}=wrap;
        scroll(wrap,dx*dt*.5,dy*dt*.5);
        if(dt>=5 && wrap.scrollLeft===scrollLeft && wrap.scrollTop===scrollTop) return;
        draw();
        frame=requestAnimationFrame(followEdge);
    }
    let opened=false;
    wrap.addEventListener('pointerdown',event=>{
        reset();
        suppress=false;
        if(!event.isPrimary || event.button!==0) return;
        const item=event.target.closest('.schedule-slot');
        const grip=item && item===armed && event.target.dataset.edge;
        disarm();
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
        if(slot){
            press.edge=event.target.dataset.edge;
            press.grab=minute-slot[press.edge || 'start'];
            if(grip){
                press.held=true;
                wrap.setPointerCapture(event.pointerId);
                return;
            }
        }
        else column.setPointerCapture(event.pointerId);
        timer=setTimeout(()=>{
            press.held=true;
            item?.classList.add(press.edge?'resizing':'lifted');
            if(slot && item.offsetHeight<44){
                armed=item;
                item.classList.add('show-grips');
            }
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
            disarm();
            suppress=true;
            wrap.setPointerCapture(press.id);
            press.mode=press.canEdit && (!press.touch || press.held) ? 'edit' : 'pan';
            if(press.mode==='edit'){
                if(press.edge){
                    press.item.classList.add('resizing');
                    wrap.classList.add('is-resizing');
                } else press.item?.classList.add('lifted');
                press.preview=document.createElement('div');
                press.preview.className=press.edge ? 'resize-time' : 'range-preview';
            }
        }
        const dx=press.x-x, dy=press.y-y;
        press.x=x;
        press.y=y;
        if(press.mode==='pan'){
            trackVelocity(press,dx,dy,event.timeStamp);
            scroll(wrap,dx,dy);
        } else {
            cancelAnimationFrame(frame);
            press.lastFrame=performance.now();
            frame=requestAnimationFrame(now=>{
                if(!press?.preview) return;
                draw();
                followEdge(now);
            });
        }
    });
    wrap.addEventListener('pointerup',event=>{
        if(press?.id!==event.pointerId) return;
        if(press.mode==='edit'){
            press.x=event.clientX;
            press.y=event.clientY;
            draw();
        }
        const drag=press;
        reset();
        const {mode,slot,item,column,target,start,low,high}=drag;
        if(!mode && slot?.plan!==undefined && drag.held && !drag.edge && select){
            suppress=true;
            select(item,column.dataset.date);
            if(armed) { item.focus({preventScroll:true}); item.onblur=disarm; }
        } else if(armed && item===armed){
            suppress=true;
            item.focus({preventScroll:true});
            item.onblur=disarm;
        } else if(mode==='pan'){
            const dx=drag.x0-event.clientX, dy=drag.y0-event.clientY;
            if(changeDay && Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.4) changeDay(Math.sign(dx));
            else glide(wrap,drag,event.timeStamp,scroll);
        } else if(mode==='edit' && slot){
            move(item.dataset.key,slot,column.dataset.date,target.dataset.date,low,high);
        } else if(!slot && drag.canEdit){
            opened=drag.touch;
            create(column.dataset.date,low ?? start,high);
        }
    });
    // The window opens under the finger: the click that follows must not press what is in it.
    wrap.addEventListener('touchend',event=>{
        if(opened && event.cancelable) event.preventDefault();
        opened=false;
    },{passive:false});
    for(const type of ['pointercancel','lostpointercapture']) wrap.addEventListener(type,event=>{
        if(press?.id===event.pointerId && (type==='pointercancel' || !wrap.hasPointerCapture(press.id))){
            disarm();
            reset();
        }
    });
    wrap.addEventListener('click',event=>{
        if(suppress && event.detail){ event.preventDefault(); event.stopPropagation(); }
    },true);
}
