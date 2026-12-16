// Some mobile browsers require fullscreen for orientation locks. A rotation
// must leave the current route, calendar and task selection intact.
export function createLandscapeToggle({ orientation, page, onChange, onUnavailable }){
    let locked = false;
    let pending = false;
    let ownsFullscreen = false;

    async function release(){
        if(locked){
            locked = false;
            try { orientation.unlock(); } catch { /* The browser may already have unlocked. */ }
        }
        const shouldExit = ownsFullscreen && page.fullscreenElement === page.documentElement;
        ownsFullscreen = false;
        if(shouldExit){
            try { await page.exitFullscreen(); } catch { /* Fullscreen ended during the transition. */ }
        }
    }

    page.addEventListener('fullscreenchange', () => {
        if(ownsFullscreen && page.fullscreenElement !== page.documentElement && !pending){
            release();
            onChange();
        }
    });

    async function toggle(){
        if(pending) return;
        if(!orientation?.lock) return onUnavailable();
        pending = true;
        try {
            if(locked) return await release();
            try {
                await orientation.lock('landscape');
            } catch(error){
                if(error.name === 'NotSupportedError' || page.fullscreenElement ||
                    !page.documentElement.requestFullscreen || page.fullscreenEnabled === false) throw error;
                await page.documentElement.requestFullscreen({ navigationUI:'hide' });
                ownsFullscreen = true;
                await orientation.lock('landscape');
            }
            locked = true;
            if(ownsFullscreen && page.fullscreenElement !== page.documentElement) await release();
        } catch {
            await release();
            onUnavailable();
        } finally {
            pending = false;
            onChange();
        }
    }

    return { toggle, get locked(){ return locked; }, get pending(){ return pending; } };
}
