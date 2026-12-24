// Small differences of iPhone and iPad that CSS alone cannot absorb.
export function saveFile(blob,filename){
    // A home-screen app on iOS has no download manager: a link opens a preview
    // with no way back. The share sheet offers "Save to Files" and "Save Image".
    const file = typeof File==='function' ? new File([blob],filename,{type:blob.type}) : null;
    if(navigator.standalone===true && file && navigator.canShare?.({files:[file]})){
        return navigator.share({files:[file]}).then(()=>true,error=>{
            if(error.name==='AbortError') return false;
            return download(blob,filename);
        });
    }
    return Promise.resolve(download(blob,filename));
}

function download(blob,filename){
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    // Safari reads the blob after the click has returned.
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    return true;
}

export function bindDevice(){
    // iOS only applies :active once the page listens to touches.
    document.addEventListener('touchstart',()=>{},{passive:true});

    // Safari slides the keyboard over the page without resizing it. Expose its
    // height so that dialogs stay entirely above it. Android already resizes.
    const view = window.visualViewport;
    if(!view) return;
    let frame, shown = 0;
    function measure(){
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(()=>{
            const typing = document.activeElement?.matches?.('input,textarea,select,[contenteditable=true]');
            const gap = Math.round(window.innerHeight-view.height*view.scale);
            const height = typing && view.scale<1.05 && gap>120 ? gap : 0;
            if(height===shown) return;
            shown = height;
            document.documentElement.style.setProperty('--keyboard',height+'px');
            document.documentElement.classList.toggle('keyboard-open',height>0);
            if(height) document.activeElement.scrollIntoView({block:'nearest'});
        });
    }
    view.addEventListener('resize',measure);
    document.addEventListener('focusout',measure);
}
