export function createControls({render,isBusy=()=>false,setTimer=setTimeout,clearTimer=clearTimeout}) {
  let enabled=false,visible=true,timer=null,revision=0;
  const clear=()=>{++revision;if(timer!==null)clearTimer(timer);timer=null;};
  function schedule(){
    clear(); if(!enabled||!visible)return;
    const ticket=revision;
    timer=setTimer(()=>{if(ticket!==revision)return;timer=null;if(isBusy())schedule();else hide();},2000);
  }
  function show(){visible=true;render(true);schedule();}
  function hide(){clear();if(!enabled)return;visible=false;render(false);}
  function enable(value){enabled=value;if(!enabled)show();else schedule();}
  return {show,hide,enable,toggle:()=>visible?hide():show(),dispose:clear,get visible(){return visible;}};
}
