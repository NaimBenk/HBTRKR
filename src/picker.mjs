import {icon} from './icons.mjs';

let counter = 0;
const menus = new WeakMap();
const actionIcons = {delete:'trash',flag:'flag',edit:'edit',none:'off',yes:'check',no:'cross'};
function button(cls,label){
    const el = document.createElement('button');
    el.className = cls;
    el.type = 'button';
    if(label) el.setAttribute('aria-label',label);
    return el;
}

// Keep the form control as the source of truth and as a native fallback.
// A top-layer popover avoids clipping inside a scrollable dialog or menu.
export function stylePicker(field,label,calendar){
    if(!('showPopover' in HTMLElement.prototype)) return;
    if(menus.has(field)) return menus.get(field)(label);
    const trigger = button('choice-trigger');
    const panel = document.createElement('div');
    panel.className = 'choice-panel';
    panel.popover = 'auto';
    // Link the invoker so light-dismiss doesn't close and immediately reopen on the same tap.
    trigger.popoverTargetElement = panel;
    const list = document.createElement('div');
    list.id = 'choice-'+ (++counter);
    list.setAttribute('role','listbox');
    panel.append(list);
    trigger.setAttribute('aria-haspopup','listbox');
    trigger.setAttribute('aria-controls',list.id);
    trigger.setAttribute('aria-expanded','false');
    field.hidden = true;
    field.required = false;
    field.after(trigger,panel);
    function refresh(name = label){
        label = name;
        const text = calendar ? calendar.label(field.value) : field.selectedOptions[0]?.textContent;
        const glyph = calendar ? 'calendar' : actionIcons[field.value];
        trigger.setAttribute('aria-label',label+' · '+text);
        list.setAttribute('aria-label',label);
        const value = document.createElement('span');
        value.textContent = text;
        trigger.replaceChildren(...(glyph ? [icon(glyph)] : []),value,icon('chevron'));
    }
    menus.set(field,refresh);
    refresh();
    field.addEventListener('change',()=>refresh());
    const options = () => [...list.querySelectorAll('button:enabled')];
    function close(){
        panel.hidePopover();
        trigger.focus({preventScroll:true});
    }
    function option(value,text,disabled=false){
        const item = button('choice-item');
        item.dataset.value = value;
        item.setAttribute('role','option');
        item.setAttribute('aria-selected',String(field.value === value));
        item.disabled = disabled;
        item.tabIndex = -1;
        if(!calendar && actionIcons[value]) item.append(icon(actionIcons[value]));
        item.append(text);
        if(!calendar && field.value === value) item.append(icon('check'));
        item.onclick = ()=>{
            close();
            if(value === field.value) return;
            field.value = value;
            field.dispatchEvent(new Event('change',{bubbles:true}));
        };
        return item;
    }
    let year;
    function populate(){
        list.replaceChildren();
        if(calendar){
            const first = Number(field.min.slice(0,4)), last = Number(field.max.slice(0,4));
            panel.classList.add('month-choices');
            const head = document.createElement('div');
            head.className = 'choice-year';
            const arrow = delta=>{
                const next = button('note-action',calendar.t(delta < 0 ? 'Année précédente' : 'Année suivante'));
                next.append(icon('next'));
                next.disabled = year+delta < first || year+delta > last;
                next.onclick = ()=>{
                    year += delta;
                    populate();
                    position();
                    const target = panel.querySelector(delta < 0 ? '.choice-year button:first-child' : '.choice-year button:last-child');
                    (target.disabled ? options()[0] : target)?.focus({preventScroll:true});
                };
                return next;
            };
            head.append(arrow(-1),String(year),arrow(1));
            panel.replaceChildren(head,list);
            for(let i=1;i<=12;i++){
                const key = year+'-'+String(i).padStart(2,'0');
                list.append(option(key,calendar.month(i-1),key > field.max || key < field.min));
            }
        } else {
            for(const item of field.options) list.append(option(item.value,item.textContent,item.disabled));
        }
    }
    function position(){
        const r = trigger.getBoundingClientRect();
        const width = Math.min(innerWidth-24,Math.max(r.width,calendar ? 330 : 200));
        panel.style.width = width+'px';
        const below = innerHeight-r.bottom;
        const above = r.top;
        const limit = Math.min(innerHeight*.44,320);
        const showBelow = below >= Math.min(limit,panel.scrollHeight)+18 || below >= above;
        panel.style.maxHeight = Math.max(48,Math.min(limit,(showBelow ? below : above)-18))+'px';
        const height = panel.offsetHeight;
        const left = calendar ? r.left+(r.width-width)/2 : document.dir==='rtl' ? r.left : r.right-width;
        panel.style.left = Math.max(12,Math.min(innerWidth-width-12,left))+'px';
        const y = showBelow ? r.bottom+6 : r.top-height-6;
        panel.style.top = Math.max(12,Math.min(innerHeight-height-12,y))+'px';
    }
    const previews = field.id==='fontChoice' && typeof IntersectionObserver==='function'
        ? new IntersectionObserver(items=>{
            for(const item of items) if(item.isIntersecting){
                item.target.classList.remove('pending-preview');
                previews.unobserve(item.target);
            }
        },{root:panel,rootMargin:'32px'}) : null;
    function open(){
        if(panel.matches(':popover-open')) return close();
        year = Number(field.value.slice(0,4));
        populate();
        if(previews) for(const item of options()){
            item.classList.add('pending-preview');
            previews.observe(item);
        }
        panel.showPopover({source:trigger});
        trigger.setAttribute('aria-expanded','true');
        position();
        const selected = list.querySelector('[aria-selected=true]:enabled') || options()[0];
        selected?.focus({preventScroll:true});
        if(selected) panel.scrollTop = Math.max(0,selected.offsetTop-(panel.clientHeight-selected.offsetHeight)/2);
    }
    trigger.onclick = event=>{
        event.preventDefault();
        open();
    };
    trigger.onkeydown = event=>{
        if(!['ArrowDown','ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        open();
    };
    panel.ontoggle = ()=>{
        const opened = panel.matches(':popover-open');
        if(!opened) previews?.disconnect();
        trigger.setAttribute('aria-expanded',String(opened));
        if(opened){
            const life = new AbortController();
            const dismiss = ()=>{ if(panel.isConnected && panel.matches(':popover-open')) panel.hidePopover(); };
            window.addEventListener('resize',dismiss,{signal:life.signal});
            window.addEventListener('scroll',event=>{
                if(!panel.contains(event.target)) dismiss();
            },{capture:true,signal:life.signal});
            panel.addEventListener('beforetoggle',()=>life.abort(),{once:true});
        }
    };
    panel.onkeydown = event=>{
        if(['Escape','Tab'].includes(event.key)){
            event.stopPropagation();
            if(event.key === 'Escape') event.preventDefault();
            close();
            return;
        }
        if(calendar && ['PageUp','PageDown'].includes(event.key)){
            event.preventDefault();
            const ix = options().indexOf(event.target);
            panel.querySelector(event.key === 'PageUp' ? '.choice-year button:first-child' : '.choice-year button:last-child').click();
            const cells = options();
            cells[Math.max(0,Math.min(ix,cells.length-1))]?.focus({preventScroll:true});
            return;
        }
        const all = options();
        const ix = all.indexOf(event.target);
        const direction = document.dir==='rtl' ? -1 : 1;
        const row = calendar ? 3 : 1;
        const moves = {ArrowDown:ix+row,ArrowUp:ix-row,ArrowRight:ix+direction,ArrowLeft:ix-direction,Home:0,End:all.length-1};
        if(!Object.hasOwn(moves,event.key)) return;
        event.preventDefault();
        const next = all[Math.max(0,Math.min(all.length-1,moves[event.key]))];
        next?.focus({preventScroll:true});
        next?.scrollIntoView({block:'nearest'});
    };
}
