// Both ends of a click must land outside. Dragging out of an editor keeps it open.
export function dismissOutside(dialog,dismiss=()=>dialog.close()){
    function outside(event){
        if(event.target!==dialog) return false;
        const box=dialog.getBoundingClientRect();
        return event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom;
    }
    let startedOutside=false;
    dialog.onpointerdown=event=>{ startedOutside=outside(event); };
    dialog.onclick=event=>{
        if(startedOutside && outside(event)) dismiss();
        startedOutside=false;
    };
}
