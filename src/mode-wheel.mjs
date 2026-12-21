import { icon } from './icons.mjs';

const labels = {badging:'Salaire',schedule:'Planning',habits:'Habitudes',tasks:'Tâches',notes:'Notes'};
const symbols = {badging:'clock',schedule:'calendar',habits:'rhythm',tasks:'list',notes:'notes'};

function button(symbol,label){
    const node = document.createElement('button');
    node.type = 'button';
    node.title = label;
    node.setAttribute('aria-label',label);
    node.append(icon(symbol));
    return node;
}

export function bindWheel(root,preferences,t,select,phone,bindDial){
    const reel = document.createElement('div');
    reel.className = 'mode-reel';
    reel.setAttribute('aria-hidden','true');
    for(let i=0;i<5;i++) reel.append(document.createElement('span'));
    const previous = button('next',''), next = button('next',''), current = button('list','');
    current.setAttribute('aria-haspopup','true');
    current.setAttribute('aria-expanded','false');
    current.setAttribute('aria-live','polite');
    root.replaceChildren(previous,current,next,reel);
    const menu = document.createElement('div');
    menu.className = 'wheel-menu glass-toolbar';
    menu.popover = 'manual';
    const close = ()=>menu.hidePopover();
    document.addEventListener('pointerdown',event=>{
        if(!root.contains(event.target) && !menu.contains(event.target)) close();
    });
    document.addEventListener('focusin',event=>{
        if(!root.contains(event.target) && !menu.contains(event.target)) close();
    });
    window.addEventListener('resize',close);
    document.addEventListener('keydown',event=>{
        if(event.key==='Escape' && menu.matches(':popover-open')){
            close();
            current.focus({preventScroll:true});
        }
    });
    document.body.append(menu);
    menu.ontoggle = () => current.setAttribute('aria-expanded',String(menu.matches(':popover-open')));
    let pointer, ignoreClick = false, lastWheel = 0;
    const modes = () => preferences.modes;
    const rtl = () => document.documentElement.dir === 'rtl' ? -1 : 1;
    const at = delta => {
        const list = modes();
        return list[(list.indexOf(root.dataset.selectedMode)+delta%list.length+list.length)%list.length];
    };
    const label = mode => t(labels[mode]);
    const choose = mode => {
        menu.hidePopover();
        select(mode);
        current.focus({preventScroll:true});
    };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const strip = document.createElement('span');
    const drum = document.createElement('b');
    drum.className = 'mode-drum';
    drum.setAttribute('aria-hidden','true');
    strip.append(drum);
    for(let i=0;i<3;i++) drum.append(document.createElement('b'));
    let snap;
    function preview(offset,finish=false){
        snap?.cancel();
        if(reduced.matches) offset=0;
        const previous = drum.style.transform;
        drum.style.transform='translateY('+(-100*offset)+'%)';
        if(finish && previous && previous!=='translateY(0%)' && !reduced.matches){
            snap=drum.animate([{transform:previous},{transform:'none'}],{duration:150,easing:'ease-out'});
        }
    }
    // Slide the whole strip across the fixed selection, including both edge labels.
    let travel;
    function stopTravel(){
        travel?.cancel();
        travel=null;
        root.classList.remove('travelling');
    }
    function slideTo(step){
        stopTravel();
        const count = modes().length;
        const left = count===2 ? 0 : -1;
        const width = 100/(2-left);
        const start = Math.min(0,-step)+left;
        const axis = rtl();
        for(const [i,item] of [...reel.children].entries()){
            const index = start+i;
            item.textContent=label(at(index));
            const position = axis===1 ? index-left : 1-index;
            item.style.transform='translateX('+position*100+'%)';
            item.style.opacity='';
            item.classList.toggle('centered',index===0);
        }
        root.style.setProperty('--label-width',width+'%');
        root.classList.add('travelling');
        travel=reel.animate([{transform:'translateX('+step*axis*width+'%)'},{transform:'none'}],
            {duration:280+Math.abs(step)*40,easing:'cubic-bezier(.2,.75,.22,1)'});
        travel.onfinish=stopTravel;
    }
    root.renderMode = mode => {
        const list=modes();
        const delta=list.indexOf(mode)-list.indexOf(root.dataset.selectedMode);
        const direction=Math.abs(delta)>list.length/2 ? delta-Math.sign(delta)*list.length : delta;
        const changed = root.dataset.selectedMode !== mode;
        root.dataset.selectedMode = mode;
        for(const [item,key] of [[previous,at(-1)],[next,at(1)],[current,mode]]){
            item.setAttribute('aria-label',label(key));
            item.title = label(key);
        }
        previous.hidden = modes().length<3;
        for(const [item,key] of [[previous,at(-1)],[current,mode],[next,at(1)]]){
            item.setAttribute('aria-pressed',String(item===current));
            if(phone() && item===current){
                if(strip.parentElement!==current) current.replaceChildren(strip);
                for(const [i,node] of [...drum.children].entries()){
                    const value=label(at(i-1));
                    if(node.textContent!==value) node.textContent=value;
                }
                if(changed && !root.classList.contains('is-scrubbing') && !reduced.matches){
                    preview(Math.sign(direction));
                    preview(0,true);
                }
                continue;
            }
            if(item.firstChild!==strip && item.textContent===label(key)) continue;
            const text = document.createElement('span');
            text.textContent = label(key);
            item.replaceChildren(text);
        }
        if(phone() || reduced.matches) stopTravel();
        else if(changed && !root.classList.contains('rolling') && root.offsetWidth) slideTo(direction);
    };
    function open(focus=false){
        const bounds = root.getBoundingClientRect();
        menu.replaceChildren(...modes().map(mode=>{
            const item = button(symbols[mode],label(mode));
            item.dataset.mode = mode;
            item.setAttribute('aria-pressed',String(mode===root.dataset.selectedMode));
            item.append(label(mode));
            item.onclick = ()=>choose(mode);
            return item;
        }));
        menu.showPopover();
        const top = bounds.top > menu.offsetHeight+12 ? bounds.top-menu.offsetHeight-8 : bounds.bottom+8;
        menu.style.top = Math.max(4,Math.min(innerHeight-menu.offsetHeight-4,top))+'px';
        menu.style.left = Math.max(4,Math.min(innerWidth-menu.offsetWidth-4,bounds.left+(bounds.width-menu.offsetWidth)/2))+'px';
        if(focus) menu.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    }
    function keyboard(event){
        const delta = {ArrowLeft:-rtl(),ArrowRight:rtl(),ArrowUp:-1,ArrowDown:1}[event.key];
        if(!delta && !['Home','End'].includes(event.key)) return;
        event.preventDefault();
        const list = modes(), index = list.indexOf(event.target.dataset.mode || root.dataset.selectedMode);
        const mode = delta ? list[(index+delta+list.length)%list.length] : list.at(event.key==='Home'?0:-1);
        if(menu.contains(event.target)) menu.querySelector('[data-mode='+mode+']').focus();
        else choose(mode);
    }
    root.onkeydown = menu.onkeydown = keyboard;
    root.onclick = event=>{
        if(ignoreClick && event.detail) return;
        const target = event.target.closest('button');
        if(phone() || target===current) menu.matches(':popover-open') ? close() : open(true);
        else if(target) choose(at(target===next?1:-1));
    };
    bindDial(root,step=>{
        const mode = at(step);
        if(mode!==root.dataset.selectedMode) choose(mode);
    },preview);
    root.onwheel = event=>{
        if(phone()) return;
        event.preventDefault();
        const delta = Math.abs(event.deltaX)>Math.abs(event.deltaY) ? event.deltaX*rtl() : event.deltaY;
        if(!delta || performance.now()-lastWheel<230) return;
        lastWheel = performance.now();
        choose(at(Math.sign(delta)));
    };
    // Recycle five labels around the centre so the wheel can wrap in either direction.
    function slide(dx){
        const position = -dx*rtl()/pointer.step;
        const nearest = Math.round(position);
        for(let i=0;i<reel.children.length;i++){
            const item = reel.children[i];
            const index = nearest+i-2;
            const distance = (index-position)*rtl();
            const text = label(at(index));
            if(item.textContent!==text) item.textContent=text;
            item.style.transform='translateX('+distance*100+'%) rotateY('+distance*22+'deg)';
            item.style.opacity=Math.max(0,1-Math.abs(distance)*.35);
            item.classList.toggle('centered',index===nearest);
        }
        return nearest;
    }
    function stopRolling(){
        root.classList.remove('rolling');
        pointer = null;
    }
    root.onpointerdown = event=>{
        if(!event.isPrimary || event.button!==0) return;
        ignoreClick = false;
        if(phone()) return;
        pointer = {id:event.pointerId,x:event.clientX,y:event.clientY,step:root.clientWidth/3};
    };
    root.onpointermove = event=>{
        if(pointer?.id!==event.pointerId) return;
        const dx = event.clientX-pointer.x, dy = event.clientY-pointer.y;
        if(!pointer.axis && Math.max(Math.abs(dx),Math.abs(dy))>6){
            pointer.axis = Math.abs(dy)>Math.abs(dx) ? 'y' : 'x';
            root.setPointerCapture(event.pointerId);
            ignoreClick = true;
        }
        if(pointer.axis==='x'){
            stopTravel();
            root.classList.add('rolling');
            slide(dx);
            return;
        }
        if(pointer.axis!=='y' || dy>-18) return;
        if(!menu.matches(':popover-open')) open();
        if(event.clientY>root.getBoundingClientRect().top-50) return;
        for(const item of menu.children){
            const rect = item.getBoundingClientRect();
            item.classList.toggle('aimed',event.clientX>=rect.left && event.clientX<=rect.right &&
                event.clientY>=rect.top && event.clientY<=rect.bottom);
        }
    };
    root.onpointerup = event=>{
        if(pointer?.id!==event.pointerId) return;
        const dx = event.clientX-pointer.x;
        const axis = pointer.axis;
        if(axis==='x'){
            const step = slide(dx);
            const mode = at(step);
            if(step && mode!==root.dataset.selectedMode) choose(mode);
        }
        stopRolling();
        if(axis==='y' && menu.matches(':popover-open')){
            const item = menu.querySelector('.aimed');
            if(item && event.clientY<root.getBoundingClientRect().top-50) choose(item.dataset.mode);
        }
    };
    root.onlostpointercapture = stopRolling;
    root.onpointercancel = ()=>{ stopRolling(); close(); };
}

export function modeOrderControls(checks,preferences,t,save){
    const group = checks[0].parentElement.parentElement;
    for(const input of checks){
        const row = document.createElement('div');
        row.append(input.parentElement);
        for(const [symbol,delta] of [['up',-1],['down',1]]){
            const move = button(symbol,'');
            move.onclick = ()=>{
                const order = preferences.modeOrder.slice();
                const index = order.indexOf(input.value);
                order.splice(index,1);
                order.splice(index+delta,0,input.value);
                save('modeOrder',order);
                move.focus({preventScroll:true});
            };
            row.append(move);
        }
        group.append(row);
    }
    return ()=>{
        const order = preferences.modeOrder;
        for(const [index,mode] of order.entries()){
            const row = checks.find(input=>input.value===mode).parentElement.parentElement;
            group.append(row);
            row.querySelectorAll('button').forEach((item,i)=>{
                item.disabled = i ? index===order.length-1 : index===0;
                item.title = t(i?'Descendre':'Monter')+' · '+t(labels[mode]);
                item.setAttribute('aria-label',item.title);
            });
        }
    };
}
