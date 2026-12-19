(()=>{
  let toast,timer;
  window.shopNotice=(message,{type='info',actionLabel='',onAction=null,duration=2800}={})=>{
    if(!toast){
      toast=document.createElement('div');
      toast.className='shop-toast';
      toast.setAttribute('role','status');
      toast.setAttribute('aria-live','polite');
      toast.innerHTML='<span class="toast-mark" aria-hidden="true"></span><span class="toast-message"></span><button class="toast-action" type="button" hidden></button><button class="toast-close" type="button" aria-label="Đóng thông báo">×</button>';
      document.body.append(toast);
      toast.querySelector('.toast-close').onclick=()=>toast.classList.remove('show');
    }
    clearTimeout(timer);
    toast.className=`shop-toast toast-${type}`;
    toast.querySelector('.toast-mark').textContent=type==='success'?'✓':type==='warning'?'!':'i';
    toast.querySelector('.toast-message').textContent=message;
    const action=toast.querySelector('.toast-action');
    action.hidden=!actionLabel;
    action.textContent=actionLabel;
    action.onclick=()=>{toast.classList.remove('show');onAction?.();};
    requestAnimationFrame(()=>toast.classList.add('show'));
    if(duration>0)timer=setTimeout(()=>toast.classList.remove('show'),duration);
  };
})();
